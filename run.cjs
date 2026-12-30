// Keep compilation, command-line parsing, signals and the application in
// the compiler's run path. No polling until a viewer requests a sample.
'use strict'
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process')
const {promisify}=require('node:util')
const {html}=require('./lens.cjs')
const exec=promisify(cp.execFile)
const compiler=cp.spawn(path.join(__dirname,'lovec'),process.argv.slice(2),{stdio:'inherit'})
const start=performance.now(),samples=[]
let ended=false,trace=null,busy=null,last=0
const ps=(file,args)=>exec(file,args,{timeout:1000,maxBuffer:64*1024,env:{LANG:'C',PATH:'/usr/bin:/bin'}})
async function sample(){
 if(ended||!compiler.pid)return
 const ids=await ps('/usr/bin/pgrep',['-P',String(compiler.pid)])
 for(const id of ids.stdout.trim().split(/\s+/)){
  if(!/^\d+$/.test(id))continue
  const {stdout}=await ps('/bin/ps',['-ww','-p',id,'-o','ppid=,rss=,%cpu=,comm='])
  const row=stdout.trim().match(/^(\d+)\s+(\d+)\s+([.\d]+)\s+(.+)$/)
  if(!row||Number(row[1])!==compiler.pid||ended)continue
  // Use only the compiler's own cache staging path for this invocation.
  const loc=row[4].match(/^(.*\/run\/[0-9a-f]{64})(?:\.[0-9a-f]{32}\.(\d+)\.\d+)?$/)
  if(!loc||loc[2]&&Number(loc[2])!==compiler.pid)continue
  if(!trace){
   const file=loc[1]+'.love-map.json'
   const h=await fs.promises.open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
   try{
    const stat=await h.stat()
    if(!stat.isFile()||stat.size>16000000||stat.uid!==process.getuid())return
    const map=JSON.parse(await h.readFile('utf8'))
    if(map.format!=='love-map/1'||!Array.isArray(map.units)||ended)return
    trace={mode:'process',map,samples,done:false}
   }finally{await h.close()}
  }
  last=performance.now()
  samples.push({ms:Math.round(last-start),rss:+row[2],cpu:+row[3]})
  if(samples.length>240)samples.shift()
  break
 }
}
function refresh(){
 if(!busy&&(!trace||performance.now()-last>=250))busy=sample().catch(()=>{}).finally(()=>{busy=null})
 return busy
}
const waiting='<!doctype html><html><meta charset=utf-8><title>Love Lens</title><meta http-equiv=refresh content="0.5"><body style="font:16px system-ui;background:#f6f5ee;color:#152f2e;padding:8vw"><h1>Love Lens</h1>Waiting for a running workspace program with a compiler map.</body></html>'
const api=http.createServer(async(req,res)=>{
 const host='127.0.0.1:'+api.address()?.port
 if(req.method!=='GET'||req.headers.host!==host||!['/','/samples'].includes(req.url)||['cross-site','same-site'].includes(req.headers['sec-fetch-site'])){res.writeHead(404);res.end();return}
 const page=req.url==='/'
 await refresh()
 res.writeHead(200,{'cache-control':'no-store','content-type':page?'text/html; charset=utf-8':'application/json','x-frame-options':'DENY','cross-origin-resource-policy':'same-origin','x-content-type-options':'nosniff'})
 res.end(page?(trace?html(trace,true):waiting):JSON.stringify({samples,done:ended}))
})
function stop(code){
 if(ended)return
 ended=true
 api.close()
 api.closeAllConnections?.()
 process.exitCode=code
}
compiler.once('error',()=>stop(127))
compiler.once('exit',(code,signal)=>stop(code??128+(require('node:os').constants.signals[signal]||1)))
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,()=>{if(!ended)compiler.kill(signal)})
api.on('error',()=>{}) // Observation must never interrupt the application.
const port=Number(process.env.LOVE_PORT)||0
if(Number.isInteger(port)&&port>=0&&port<=65535)api.listen(port,'127.0.0.1',()=>{
 if(process.stderr.isTTY||process.env.LOVE_PORT)console.error('Love Lens  http://127.0.0.1:'+api.address().port+'/')
})
