// Per-instance API used by the browser host. Importing a program through this
// host makes its callable surface discoverable without editing the program.
function observeInstance(raw,opts={}){
 const names=Object.keys(raw).filter(k=>typeof raw[k]==='function'&&!/^(blood_|__)/.test(k)&&!opts.skip?.includes(k))
 const api={...raw},stats=new Float64Array(3*names.length)
 let enabled=true,timed=false
 const seen=new Set()
 let capture=null
 names.forEach((name,i)=>{
  const f=raw[name],p=3*i
  stats[p]=opts.group?.(name)??0
  api[name]=function(){
   if(!enabled)return f.apply(null,arguments)
   if(capture){if(capture.size<capture.ids.length)capture.ids[capture.size]=i;capture.size++}
   stats[p+1]++
   seen.add(name)
   if(!timed)return f.apply(null,arguments)
   const start=performance.now()
   try{return f.apply(null,arguments)}finally{stats[p+2]+=performance.now()-start}
  }
 })
 return {api,names,stats,seen,capture(run){capture=run},enable(v){enabled=v},precision(v){timed=v},
  reset(){for(let i=0;i<names.length;i++)stats[i*3+1]=stats[i*3+2]=0;seen.clear()}}
}
if(typeof module!=='undefined')module.exports={observeInstance}
