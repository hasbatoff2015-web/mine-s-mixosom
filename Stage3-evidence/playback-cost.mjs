import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const root='../Stage3-evidence/'
const results=[],modules=[]
for(const p of [root+'stage2-interp.ts','src/net/remotePlayerInterpolation.ts']){
 const out=await build({stdin:{contents:readFileSync(p,'utf8'),resolveDir:resolve('src/net'),loader:'ts'},bundle:true,format:'esm',write:false})
 modules.push(await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64')))
}
let guard=0
for(let round=0;round<10;round++) for(const mode of (round%2?[2,1,0]:[0,1,2])){
 const {RemoteInterpolationBuffer,remoteSampleFromSnapshot}=modules[mode===2?1:0], b=new RemoteInterpolationBuffer(), start=performance.now()
 for(let n=0;n<24000;n++){
  const t=n*1000/60
  if(n%3===0)b.push(remoteSampleFromSnapshot({x:n*.1,y:70,z:0,vx:6,vy:0,vz:0,yaw:0,pitch:0},n/3,t))
  guard+=b.sample(t).x
  if(mode===0)guard+=b.diagnostics(t).renderDelayMs
 }
 results.push({round,mode:['oldView','oldBuffer','newView'][mode],us:(performance.now()-start)/24})
}
writeFileSync(root+'cost.json',JSON.stringify(results,null,2))
for(const m of ['oldView','oldBuffer','newView']){
 const a=results.filter(d=>d.round>=2&&d.mode===m).map(d=>d.us).sort((a,b)=>a-b)
 console.log(m,a[3],a[4])
}
console.log(guard)
