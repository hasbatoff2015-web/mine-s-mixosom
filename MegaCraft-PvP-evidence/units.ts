import {mkdtempSync,writeFileSync} from "node:fs"
import {loadServerConfig} from './mc-audit/server/config'
import {WorldInstance} from './mc-audit/server/WorldInstance'
import {ANARCHY_WORLD_SEED} from './mc-audit/src/world/import/anarchy'
import {BlockId} from './mc-audit/src/blocks'
import {Game} from './mc-audit/src/core/Game'
import {PlayerController} from './mc-audit/src/player/PlayerController'
import {viewDirectionFromLook,lookFromDirection} from './mc-audit/src/player/localAim'
import {InputManager} from './mc-audit/src/input/InputManager'
import {LocalPlayerRenderState} from './mc-audit/src/core/localPlayerRenderState'
import {advanceFixedStep} from './mc-audit/src/core/fixedStep'
import {createPredictionBuffer,predictedMoveFromInput,predictLocalMove,reconcilePredictedPlayer} from './mc-audit/src/net/localPlayerPrediction'
import {RemoteInterpolationBuffer,remoteSampleFromSnapshot} from './mc-audit/src/net/remotePlayerInterpolation'
import {captureAttack} from './mc-audit/src/net/actionIntent'
import {attackMessageFromAttack} from './mc-audit/src/net/onlineActionMessages'
import {parseClientMessage} from './mc-audit/shared/protocol'
import {combatPoseAtTick} from './mc-audit/server/combatPoseHistory'
import {Vec3} from './mc-audit/src/math/vec3'
import {VoxelWorld} from './mc-audit/src/world/World'
import {SurvivalSystem} from './mc-audit/src/survival'
import {MOBILE_SNEAK_IDLE,sprintFromStick} from './mc-audit/src/input/mobileTouch'
import {applyExtraKnockback} from './mc-audit/src/combat/CombatSystem'
import {rayAabbDistance} from './mc-audit/src/world/collision'
import {RemotePlayerView} from './mc-audit/src/net/RemotePlayerView'
import {MinecraftSkinRegistry} from './mc-audit/src/rendering/player/MinecraftSkin'
import {ItemVisualFactory} from './mc-audit/src/rendering/ItemVisualFactory'
import {PlayerSkinGeometryCache} from './mc-audit/src/rendering/player/PlayerSkinGeometry'
import {PlayerVisual} from './mc-audit/src/rendering/player/PlayerVisual'
import {DEFAULT_PLAYER_APPEARANCE} from './mc-audit/src/player/appearance/PlayerAppearance'
import * as THREE from './mc-audit/node_modules/three/build/three.module.js'
const results={}
const env=new VoxelWorld('flat')
env.getBlock=(x,y)=>y<=0?BlockId.Stone:BlockId.Air
const p=()=>{let player=new PlayerController([0,1,0]);player.onGround=true;return player}
const adv=(q,forward=0,right=0,jump=false,sprint=false)=>{q.tick(env,{yaw:0,pitch:0,movement:()=>({forward,right,jump,sprint,sneak:false})},.05);return q.captureMovementState()}
for(const key of ['walk','sprint','strafe','diagonal','stop','reverse','airReverse','jump','kb','kbExtra']){
 let q=p(),out=[]
 if(['stop','reverse','airReverse'].includes(key))for(let j=0;j<20;j++)adv(q,1,0,false,true)
 if(key==='airReverse')adv(q,1,0,true)
 if(key.startsWith('kb')){q.receiveMeleeKnockback({x:0,z:-1});if(key==='kbExtra')applyExtraKnockback(q.velocity,0,1)}
 for(let j=0;j<15;j++){
 let state=adv(q, key==='sprint'||key==='walk'?1:key==='diagonal'?Math.SQRT1_2:key.toLowerCase().includes('reverse')?-1:0,key==='strafe'?1:key==='diagonal'?Math.SQRT1_2:0,key==='jump'&&j===0,key==='sprint')
 out.push({speed:Math.hypot(state.vx,state.vz),vz:state.vz,x:state.x,z:state.z,y:state.y})
 }
 results[key]=out
}
const i=Object.assign(Object.create(InputManager.prototype),{keys:new Set(['ControlLeft','KeyW']),sneak:MOBILE_SNEAK_IDLE,touchSprint:false,touchForward:0,touchRight:0,jumpLockAllowed:false})
results.input=[i.movement(),sprintFromStick(0,1)]
const a=p(),b=p(),c=p()
a.receiveMeleeKnockback({x:0,z:-1});let s=a.captureMovementState()
b.applyMovementState?.({...s,meleeKnockback:false});c.applyMovementState?.(s)
results.ab=[]
for(let j=0;j<10;j++)results.ab.push([adv(a).z,adv(b).z,adv(c).z])
for(const k of ['projectile','fire','fall','absorption','blocked']){
 let u=new SurvivalSystem(),list=[]
 if(k==='absorption')u.absorption=8
 if(['fire','fall','projectile'].includes(k))list.push(u.damage(k==='fire'?1:8,k))
 list.push(u.damage(8,'melee',{swordBlocking:k==='blocked'}),u.damage(12,'melee'))
 results[k]=list
}
results.fps=[]
for(let fps of [12,20,30,60,90,120,144]){
 const lag=[],display=[],dist=[],hist=[]
 for(let phase=0;phase<50;phase++){
 let acc=0,steps=0,prev=0,ticks=[],physical=[]
 for(let f=1;f<=fps*3;f++){
  const t=f*1000/fps,step=advanceFixedStep(acc,1/fps);acc=step.nextAccumulator
  for(let n=0;n<step.ticks;n++){
    steps++
    if(t>=1000&&t<2000){
      if(phase===0){dist.push((steps-(prev-1))*.35);ticks.push(t);physical.push(steps*50)}
      const gap=t-(f-1)*1000/fps
      const rr=[0,30,60,100,120,130,140,150,160,180,200,300].map(r=>{
       const rt=((f-1)*1000/fps-phase-r/2-100)/50
       return Math.floor((t+r/2-phase)/50+1e-10)-rt>5+1e-9?1:0
      });hist.push(rr)
    }
  }
  prev=steps+acc/.05
 }
 if(phase===0)for(let ms=1000;ms<1800;ms++){
  const f=ticks.findIndex(t=>t>=ms+.5)
  lag.push(ticks[f]-ms-.5)
  let after=Math.max(Math.round(ticks[f]*fps/1000),Math.floor(physical[f]*fps/1000+1e-8)+1)
  display.push(after*1000/fps-ms-.5)
 }
 }
 const stats=ar=>[Math.min(...ar),ar.reduce((x,y)=>x+y,0)/ar.length,Math.max(...ar)]
 results.fps.push({fps,lag:stats(lag),display:stats(display),gap:stats(dist),stale:hist[0].map((_,k)=>hist.reduce((n,r)=>n+r[k],0)/hist.length)})
}
const box={minX:-.3,maxX:.3,minY:1,maxY:2.8,minZ:-2.7,maxZ:-2.1}
results.faces=[.29,.3,.31,.35,.45].map(x=>[x,rayAabbDistance({x,y:2.62,z:0},{x:0,y:0,z:-1},box)?.distance])
const visual=new PlayerVisual(new MinecraftSkinRegistry(),new PlayerSkinGeometryCache(),new ItemVisualFactory(),DEFAULT_PLAYER_APPEARANCE)
const base={id:'remote',name:'remote',x:0,y:1,z:0,yaw:0,pitch:0,vx:0,vy:0,vz:0,onGround:true,health:20,gamemode:'survival',sprinting:false,selectedSlot:0}
const view=new RemotePlayerView(base,{visual,world:env})
results.rig=[]
for(let tick=1;tick<=24;tick++){
 view.applySnapshot({...base,sneaking:tick>12},tick*50,tick)
 view.interpolate(tick*50,.05);view.group.updateMatrixWorld(true)
 if(tick===12||tick===24){
 const bounds=new THREE.Box3()
 view.group.traverse(m=>{if(m.name.startsWith('player:')&&m.name.endsWith(':base')&&m.isMesh&&m.visible)bounds.expandByObject(m,true)})
 results.rig.push({tick,bounds,root:view.group.position,rt:view.lastRenderTick})
 }
}
writeFileSync('../units.json',JSON.stringify(results))
import {Window} from './mc-audit/node_modules/happy-dom/lib/index.js'
const win=new Window()
for(const key of ['window','location','document','navigator','HTMLElement','HTMLInputElement','HTMLTextAreaElement','matchMedia'])Object.defineProperty(globalThis,key,{value:key==='window'?win:win[key],configurable:true})
const canvas=document.createElement('canvas');document.body.appendChild(canvas)
const controls=new InputManager(canvas,{canCapture:()=>true})
const msgs=[],game=Object.create(Game.prototype)
const session={player:p(),world:env,online:{inputSeq:77,actionSeq:0,remotes:new Map([['A',{group:{position:{x:0,y:1,z:-2}},lastRenderTick:50.5}],['B',{group:{position:{x:-2,y:1,z:0}},lastRenderTick:50.5}]]),client:{send:x=>msgs.push(x)}},selectedSlot:0,combat:{setHeldItem(){}},worldRenderer:{setTarget(){}},minecarts:{raycast(){}},mobs:{raycastRendered(){}}}
Object.assign(game,{session,input:controls,localAimOrigin:new Vec3(),localAimDirection:new Vec3(),selectedStack(){return null}})
function click(yaw){controls.yaw=yaw;controls.pitch=0;canvas.dispatchEvent(new win.MouseEvent('mousedown',{button:0}));win.dispatchEvent(new win.MouseEvent('mouseup',{button:0}))}
click(0);click(Math.PI/2);game.updateTargetAndActions()
results.mouse=msgs
for(const [x,name] of [[.35,'strafe'],[.4666666667,'renderGap'],[0,'center']]){
  session.player.position.x=x
  results['pick'+name]=!!game.refreshLocalCrosshair(session,{origin:session.player.eyePosition(),direction:viewDirectionFromLook(0,0)}).remoteTarget
}
results.edge=[0,.67].map(delta=>rayAabbDistance({x:0,y:1.62,z:0},viewDirectionFromLook(0,Math.atan2(-delta,3.24)),{minX:-.3,maxX:.3,minY:0,maxY:1.8,minZ:-3.54,maxZ:-2.94})?.distance)
writeFileSync('../units.json',JSON.stringify(results))
await win.happyDOM.close()
