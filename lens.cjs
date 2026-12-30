#!/usr/bin/env node
// macOS continuous snapshots via LLVM. A build never launches the target.
'use strict'
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),http=require('node:http'),os=require('node:os')
const {promisify}=require('node:util')
const launch=promisify(cp.execFile),file=s=>path.join(__dirname,s)
function decode(bytes,mod){
 const api=new WebAssembly.Instance(mod,{}).exports
 api.__wasm_call_ctors?.()
 const cap=Math.max(bytes.length*2,8192)
 const p=api.blood_alloc(bytes.length,16),q=api.blood_alloc(cap,16)
 new Uint8Array(api.memory.buffer,p,bytes.length).set(bytes)
 const n=api.love_counters(p,bytes.length,q,cap)
 if(!n) throw Error('Unable to decode counters')
 return JSON.parse(Buffer.from(api.memory.buffer,q,n).toString())
}
function readMap(program){
 const m=JSON.parse(fs.readFileSync(program+'.love-map.json','utf8'))
 if(m.format!=='love-map/1'||!Array.isArray(m.units))throw Error('Expected compiler-generated Love map')
 return m
}
function html(data,live=false){
 const payload=JSON.stringify({...data,live}).replaceAll('<','\\u003c')
 return fs.readFileSync(file('lens.html'),'utf8').replace('/*RUNTIME*/',()=>fs.readFileSync(file('runtime.js'),'utf8')).replace('/*DATA*/',()=>payload)
}
function save(dest,data){
 const temp=dest+'.'+process.pid+'.partial'
 fs.writeFileSync(temp,html(data),{flag:'wx',mode:0o600})
 fs.renameSync(temp,dest)
}
async function inspect(program,args,dest,port){
 const m=readMap(program)
 const data={map:m,samples:[],mode:'native',done:false,exit:null,misses:0}
 if(program.endsWith('.wasm')){
  const bytes=fs.readFileSync(program)
  const mod=new WebAssembly.Module(bytes)
  if(WebAssembly.Module.imports(mod).length)throw Error('Use observeInstance on the instance created by your host. This module requires host imports.')
  data.mode='wasm';data.module=bytes.toString('base64')
  save(dest,data);console.log(dest);return
 }
 const mod=new WebAssembly.Module(fs.readFileSync(file('lens.wasm')))
 const symbols=new Map(m.units.flatMap((u,i)=>u.symbol?[[u.symbol.slice(0,32),i]]:[]))
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'love-watch-'))
 const raw=path.join(tmp,'run.profraw')
 const demand=process.env.LOVE_ON_DEMAND==='1'
 let asked=null
 const api=http.createServer(async(req,res)=>{
  const local='127.0.0.1:'+api.address().port
  if(req.method!=='GET'||req.headers.host!==local||!['/','/samples'].includes(req.url)){res.writeHead(404);res.end();return}
  const page=req.url==='/'
  if(demand&&!page&&!data.done&&asked)await asked()
  res.writeHead(200,{'cache-control':'no-store','content-type':page?'text/html; charset=utf-8':'application/json','x-frame-options':'DENY','cross-origin-resource-policy':'same-origin','x-content-type-options':'nosniff'})
  res.end(page?html(data,true):JSON.stringify({samples:data.samples,done:data.done,exit:data.exit,misses:data.misses}))
 })
 try{
  if(port!=='off'){
   await new Promise((ok,no)=>{api.once('error',no);api.listen(Number(port)||0,'127.0.0.1',ok)})
   console.log('Love Lens  http://127.0.0.1:'+api.address().port+'/')
  }
  const start=performance.now()
  const child=cp.spawn(program,args,{stdio:'inherit',env:{...process.env,LLVM_PROFILE_FILE:process.platform==='darwin'?raw.replace('.profraw','%c.profraw'):raw}})
  const forward=s=>{if(child.exitCode===null&&!child.signalCode)child.kill(s)}
  process.on('SIGINT',forward);process.on('SIGTERM',forward)
  let pending
  async function sample(){
   if(!fs.existsSync(raw))return
   try{
    const {stdout}=await launch(process.env.LOVE_PROFDATA||'llvm-profdata',['show','--all-functions','--counts',raw],{encoding:'buffer',maxBuffer:48*1024*1024,timeout:5000})
    const rows=decode(stdout,mod),counts={}
    for(const r of rows){const ix=symbols.get(r.symbol);if(ix!==undefined)counts[ix]=(counts[ix]||0)+r.blocks}
    data.samples.push({ms:Math.round(performance.now()-start),counts})
    if(data.samples.length>240)data.samples.shift()
   }catch(e){if(!data.misses)console.error('Profile sample unavailable',e.code||e.message.slice(0,90));data.misses++}
  }
  let last=-Infinity
  asked=()=>{
   const now=performance.now()
   if(!pending&&now-last>=330){
    last=now
    pending=sample().finally(()=>{pending=null})
   }
   return pending
  }
  const tick=demand?null:setInterval(asked,350)
  try{
   data.exit=await new Promise((ok,no)=>{child.once('error',no);child.once('exit',(code,signal)=>ok(code??signal))})
  }finally{
   asked=null;if(tick)clearInterval(tick);process.off('SIGINT',forward);process.off('SIGTERM',forward)
  }
  if(pending)await pending
  await sample()
  data.done=true
  save(dest,data)
  console.log(dest,'·',data.samples.length,'snapshots')
  if(!data.samples.some(s=>Object.keys(s.counts).length))throw Error('No mapped counters observed. Build with --release --pgo=generate and verify llvm-profdata.')
  if(data.exit!==0)process.exitCode=typeof data.exit==='number'?data.exit:1
  if(api.listening)await new Promise(ok=>setTimeout(ok,1100))
 }finally{
  if(api.listening)api.close()
  fs.rmSync(tmp,{recursive:true,force:true})
 }
}
module.exports={decode,readMap,html,inspect}
if(require.main===module){
 const [arg,...args]=process.argv.slice(2)
 if(!arg)throw Error('Use love observe ./program [args...] or love observe ./module.wasm')
 const program=path.resolve(arg),dest=path.resolve(process.env.LOVE_REPORT||program+'.love.html')
 if(!dest.endsWith('.html')||dest===program)throw Error('Use a separate .html report path')
 inspect(program,args,dest,process.env.LOVE_PORT).catch(e=>{console.error(e.message);process.exitCode=1})
}
