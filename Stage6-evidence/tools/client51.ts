import {RemoteInterpolationBuffer,remoteSampleFromSnapshot} from './src/net/remotePlayerInterpolation'
import {PlayerVisualAnimator} from './src/rendering/player/PlayerVisualAnimator'
import {writeFileSync} from 'node:fs'
import {PvpDiagnosticsCollector} from './src/net/pvpDiagnostics'
let rows=[],guard=0
for(let round=0;round<3;round++)for(const n of [2,10,20,25,50,100])for(const mode of (process.env.VER==='M'?['legacy']:round%2?['on','off']:['off','on'])){
 const diag=mode==='on'?new PvpDiagnosticsCollector({enabled:true}):null
 const buffer=Array.from({length:n},()=>new RemoteInterpolationBuffer()),animators=buffer.map(()=>new PlayerVisualAnimator())
 const times=[],poses=[],begin=process.cpuUsage()
 for(let f=0;f<360;f++){
  const t=f*1000/60,start=performance.now(),p=[]
  for(let i=0;i<n;i++){
   const b=buffer[i],phase=f*.022+i
   if(f%3===0)b.push(remoteSampleFromSnapshot({x:3*Math.sin(phase),y:64,z:i,vx:3.96*Math.cos(phase),vy:0,vz:0,yaw:.5,pitch:0,onGround:true},f/3,t))
   let s=b.sample(t)
   if(mode==='legacy')guard+=b.diagnostics(t).renderDelayMs
   if(diag)diag.noteRemoteInterpSample(b.diagnostics(t))
   p.push(s)
  }
  let mid=performance.now()
  for(let i=0;i<n;i++){
   let s=p[i],a=animators[i]
   if(f%6===0)a.triggerSwing()
   const v=a.advance(1/60,{viewYaw:s.yaw,viewPitch:0,onGround:true,velocityX:s.vx,velocityZ:s.vz,verticalVelocity:0,movementSpeed:Math.hypot(s.vx,s.vz),sneaking:false,sprinting:false,mining:false,swordBlocking:false,bowCharge:0,foodUseProgress:0,hurtFlash:0,invisible:false,deathProgress:0})
   guard+=v.rightLegX
  }
  let end=performance.now()
  if(f>=60){times.push(end-start);poses.push(end-mid)}
 }
 const cpu=process.cpuUsage(begin)
 rows.push({round,n,mode,times,poses,cpuMs:(cpu.user+cpu.system)/1000,rss:process.memoryUsage().rss,buffer:buffer[0].snapshots().length})
}
console.log(guard);writeFileSync(process.env.E+'/bench/client51'+process.env.VER+'.json',JSON.stringify(rows))
