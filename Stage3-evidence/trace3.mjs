import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const root='../Stage3-evidence/'
const results=[]
const quant=(a,p=.5)=>a.length?+a.slice().sort((x,y)=>x-y)[Math.floor((a.length-1)*p)].toFixed(5):null
for (const base of ['old',50,55,60,70,80,100]){
 const code=readFileSync(base==='old'?root+'stage2-interp.ts':'src/net/remotePlayerInterpolation.ts','utf8').replace(/REMOTE_INTERP_DELAY_MIN_MS = \d+;/,'REMOTE_INTERP_DELAY_MIN_MS = '+(base==='old'?80:base)+';')
 const out=await build({stdin:{contents:code,resolveDir:resolve('src/net'),loader:'ts'},bundle:true,format:'esm',write:false})
 const {RemoteInterpolationBuffer,remoteSampleFromSnapshot}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'))
 for(const profile of ['steady','light','noisy','batch','pause','slow'])for(const motion of ['strafe','orbit','jump','impulse','brake']){
 const buffer=new RemoteInterpolationBuffer(), path=[],fps=60
 let seed=78,tail=0
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 for(let tick=0;tick<450;tick++){
   const prev=path.at(-1), ms=(prev?.ms??-50)+(profile==='slow'&&tick>100&&tick<160?100:50)
   let lag=60+(rand()*2-1)*(profile==='light'?9:profile==='noisy'?48:0)
   if(profile==='batch'&&tick%4!==0)lag+=50*(4-tick%4)
   if(profile==='pause'&&ms%2000<300)lag+=300-ms%2000
   tail=Math.max(tail,ms+lag)
   const z=motion==='orbit'?2.4*Math.cos(tick*.14):0
   const x=motion==='orbit'?2.4*Math.sin(tick*.14):motion==='impulse'?Math.floor(tick/20)*2+2*(1-Math.pow(.72,tick%20)):motion==='brake'?Math.floor(tick/32)*4+Math.min(4,tick%32*.25):motion==='jump'?tick*.22:Math.abs(tick%16-8)*.3
   const h=Math.min(tick%25,12),y=motion==='jump'?h*(12-h)*.036:0
   path.push({x,y,z,ms,tick,at:tail,vx:prev?(x-prev.x)*20:0,vy:prev?(y-prev.y)*20:0,vz:prev?(z-prev.z)*20:0,yaw:0,pitch:0,sneaking:tick%20<8})
 }
 const steps=[],ages=[],errors=[],durations=[],freezes=[],speeds=[],delays=[],anchorErrors=[]
 let j=0,prev,start,frozen,recovery=0,extrap=0,cap=0,n=0,dir=0,lastChange=0,unmatched=0
 for(let f=0;f<1200;f++){
   const t=f*1000/fps
   while(path[j]?.at<=t){const p=path[j++];buffer.push(remoteSampleFromSnapshot(p,p.tick,p.at))}
   const v=buffer.sample(t); if(!v)continue
   if(prev&&t>=1500){
     n++
     const step=Math.hypot(v.x-prev.x,v.y-prev.y,v.z-prev.z);steps.push(step)
     const stalled=step<1e-6
     if(stalled)frozen??=t
     else if(frozen!==undefined){freezes.push(t-frozen);frozen=undefined}
     if(v.mode==='extrapolate'){start??=t;extrap++}
     else if(start!==undefined){durations.push(t-start);start=undefined}
     if(v.mode==='capped')cap++
     if(buffer.diagnostics(t).recovering)recovery++
     const hist=(tick)=>{const a=path[Math.floor(tick)],b=path[Math.ceil(tick)],q=tick%1
       return {x:a.x+(b.x-a.x)*q,y:a.y+(b.y-a.y)*q,z:a.z+(b.z-a.z)*q,ms:a.ms+(b.ms-a.ms)*q}}
     const p=hist(v.renderTick);ages.push(t-p.ms)
     errors.push(Math.hypot(v.x-p.x,v.y-p.y,v.z-p.z))
     const combat=hist(v.combatAnchor?.tick??v.renderTick)
     anchorErrors.push(Math.hypot(v.x-combat.x,v.y-combat.y,v.z-combat.z))
     if(motion==='strafe'){
       const sign=Math.sign(v.x-prev.x)
       if(sign&&dir&&sign!==dir){
          const k=Math.round(v.renderTick/8)*8
          if(k>lastChange && t>=path[k].ms){delays.push(t-path[k].ms);lastChange=k}else unmatched++
       }
       if(sign)dir=sign
     }
   }
   prev=v
 }
 results.push({base,profile,motion,n,age:quant(ages),age95:quant(ages,.95),direction:quant(delays),direction95:quant(delays,.95),changes:delays.length,unmatched,extrap,episodes:durations.length,extra95:quant(durations,.95),cap,recovery,freeze:freezes.length,freezeMs:Math.round(freezes.reduce((a,b)=>a+b,0)),step95:quant(steps,.95),maxStep:quant(steps,1),large:steps.filter(v=>v>.20).length,error:quant(errors),error95:quant(errors,.95),errorMax:quant(errors,1),anchor95:quant(anchorErrors,.95)})
 }
}
writeFileSync(root+'traces.json',JSON.stringify(results,null,2))
for(const row of results.filter(r=>r.motion==='strafe'&&['old',50,60,80].includes(r.base)))console.log(row.base,row.profile,row.age,row.direction,row.extrap,row.freezeMs,row.step95,row.maxStep,row.large,row.error95)
