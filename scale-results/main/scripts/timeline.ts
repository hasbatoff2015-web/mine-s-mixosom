import {RemotePlayerView} from './src/net/RemotePlayerView'
import {IDLE_PLAYER_PRESENTATION as idle} from './shared/playerPresentation'
import {PlayerVisualAnimator} from './src/rendering/player/PlayerVisualAnimator'
import {Group} from 'three'
import {writeFileSync} from 'node:fs'
let result=[]
for(let mode of ['steady','epoch','death','gap']){
 const animator=new PlayerVisualAnimator()
 let event=[],held,frame,pose
 const visual={root:new Group(),animator,update(dt,f){frame=f;return pose=animator.advance(dt,f)},setHeldItem(x){held=x},setOffhandItem(){},setArmor(){},swing(){animator.triggerSwing();event.push('swing')},triggerHurtFlash(){event.push('hurt')},applyWorldLight(){},updateWorldParticles(){},dispose(){}}
 const base={id:'a',name:'A',x:0,y:70,z:0,yaw:0,pitch:0,movementEpoch:1,onGround:true,presentation:{...idle,heldItemId:'iron_sword'}}
 const view=new RemotePlayerView(base,{visual,world:{getBlock(){return 1}},onMining(){},onRemove(){}},0)
 for(let f=0;f<=145;f++){
  const t=f*1000/60,k=f/3
  event=[]
  if(Number.isInteger(k)&&(k<=30||mode==='gap'&&k>=40)){
   const change=mode==='epoch'&&k>=23||mode==='death'&&k>=27
   const dead=mode==='death'&&k>=23&&k<27
   view.applySnapshot({...base,movementEpoch:change?2:1,dead,x:change?50:Math.max(0,k-21)*.3,vx:k>=21&&!change?6:0,vy:0,vz:0,meleeKnockback:k>=21&&k<24&&!change,presentation:k>=21?{...idle,swingSeq:1,hurtSeq:1,heldItemId:'diamond_sword'}:base.presentation},t,k)
  }
  let p=view.interpolate(t,1/60)
  if(f>=57)result.push({mode,t,f,render:p.renderTick,x:p.x,kind:p.mode,held,kb:frame.knocked,v:frame.movementSpeed,leg:pose.rightLegX,swing:pose.swingProgress,death:frame.deathProgress,event,feedback:view.showsSpatialCombatFeedback})
 }
 view.dispose()
}
writeFileSync(process.env.E+'/checks/timeline.json',JSON.stringify(result))
