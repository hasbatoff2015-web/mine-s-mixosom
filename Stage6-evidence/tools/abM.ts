import {mkdtempSync,writeFileSync} from "node:fs"
import {loadServerConfig} from './server/config'
import {WorldInstance} from './server/WorldInstance'
import {ANARCHY_WORLD_SEED} from './src/world/import/anarchy'
import {BlockId} from './src/blocks'
import {Game} from './src/core/Game'
import {PlayerController} from './src/player/PlayerController'
import {viewDirectionFromLook,lookFromDirection} from './src/player/localAim'
import {InputManager} from './src/input/InputManager'
import {LocalPlayerRenderState} from './src/core/localPlayerRenderState'
import {advanceFixedStep} from './src/core/fixedStep'
import {createPredictionBuffer,predictedMoveFromInput,predictLocalMove,reconcilePredictedPlayer} from './src/net/localPlayerPrediction'
import {RemoteInterpolationBuffer,remoteSampleFromSnapshot} from './src/net/remotePlayerInterpolation'
import {captureAttack} from './src/net/actionIntent'
import {attackMessageFromAttack} from './src/net/onlineActionMessages'
import {parseClientMessage} from './shared/protocol'
import {combatPoseAtTick} from './server/combatPoseHistory'
import {Vec3} from './src/math/vec3'
import {VoxelWorld} from './src/world/World'
import {SurvivalSystem} from './src/survival'
import {MOBILE_SNEAK_IDLE,sprintFromStick} from './src/input/mobileTouch'
import {applyExtraKnockback} from './src/combat/CombatSystem'
import {rayAabbDistance} from './src/world/collision'
import {RemotePlayerView} from './src/net/RemotePlayerView'
import {MinecraftSkinRegistry} from './src/rendering/player/MinecraftSkin'
import {ItemVisualFactory} from './src/rendering/ItemVisualFactory'
import {PlayerSkinGeometryCache} from './src/rendering/player/PlayerSkinGeometry'
import {PlayerVisual} from './src/rendering/player/PlayerVisual'
import {DEFAULT_PLAYER_APPEARANCE} from './src/player/appearance/PlayerAppearance'
import * as THREE from './node_modules/three/build/three.module.js'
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
import {Window} from './node_modules/happy-dom/lib/index.js'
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
writeFileSync(process.env.E+'/checks/unitsM.json',JSON.stringify(results))
await win.happyDOM.close()
