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
