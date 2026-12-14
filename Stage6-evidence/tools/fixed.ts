import {readFileSync,writeFileSync} from 'node:fs'
import {presentedAttackPose} from './server/combatPoseHistory'
import {Game} from './src/core/Game'
import {Vec3} from './src/math/vec3'
import {lookFromDirection, viewDirectionFromLook} from './src/player/localAim'
import {rayAabbDistance} from './src/world/collision'
import {playerHitboxAabbAt} from './src/player/playerHitbox'
const {F,sv,A}=JSON.parse(readFileSync(process.env.E+'/runs/old91/orbit.json','utf8'))
const identity={movementEpoch:0,connectionId:'test',dimension:'overworld',lifeEpoch:0,gamemodeEpoch:0}
const pose=(v,commandSeq)=>({...identity,commandSeq,commandBoundary:true,serverTick:v.tick,positionX:v.ax,positionY:100,positionZ:v.az,eyeX:v.ax,eyeY:101.62,eyeZ:v.az,dead:false})
function replay(alpha) {
  const rows=[]
  for(const a of A){
    const c=sv.findIndex(v=>v.t===a.done)
    const history=sv.slice(c-2,c+1).map((v,i)=>pose(v,a.cmd+i-2))
    const [from,to,now]=history
    const frame=F.filter(f=>f.t<=(alpha===0?a.click:a.send-0.1)).at(-1)
    const {x,y,z,camX,camZ}=frame
    const view=new Vec3(camX,101.62,camZ)
    const look=lookFromDirection(x-camX,y+0.95-view.y,z-camZ)
    const dir=viewDirectionFromLook(look.yaw,look.pitch)
    const session={world:{raycast(){}},online:{remotes:new Map([['victim',{group:{position:frame},lastRenderTick:frame.t/50}]])},worldRenderer:{setTarget(){}},minecarts:{raycast(){}},mobs:{raycastRendered(){}}}
    const ray=o=>{
      const hit=rayAabbDistance(o,dir,playerHitboxAabbAt(frame))
      return !!hit && hit.distance>=0 && hit.distance<=3
    }
    const oldEye=new Vec3(now.eyeX,now.eyeY,now.eyeZ)
    const old=Game.prototype.refreshLocalCrosshair.call({},session,{...look,origin:oldEye,direction:dir}).remoteTarget
    const picked=Game.prototype.pickMeleeClick.call({},session,{...look,view}).target
    const p=presentedAttackPose(history,now,alpha,identity)
    const eye=new Vec3(p.eyeX,p.eyeY,p.eyeZ)
    rows.push({command:a.cmd,control:ray(view),old:!!old,oldServer:ray(oldEye),next:!!picked,server:ray(eye),
      beforeError:Math.hypot(view.x-oldEye.x,view.z-oldEye.z),afterError:Math.hypot(view.x-eye.x,view.z-eye.z)})
  }
  const count=fn=>rows.filter(fn).length
  const report={alpha,control:count(r=>r.control),old:count(r=>r.old),new:count(r=>r.next),server:count(r=>r.server),newOnly:count(r=>r.next&&r.server&&!(r.old&&r.oldServer)),oldOnly:count(r=>r.old&&r.oldServer&&!(r.next&&r.server)),maxOld:Math.max(...rows.map(r=>r.beforeError)),maxNew:Math.max(...rows.map(r=>r.afterError))}
  console.log(report)
  return {report,rows}
}
writeFileSync(process.env.E+'/checks51/fixed.json',JSON.stringify([replay(0),replay(2/3)],null,2))
