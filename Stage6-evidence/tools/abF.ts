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
import { CLICK_TTL_MS, MAX_MELEE_CLICKS, MeleeClicks } from './src/net/meleeClicks';
import { PvpDiagnosticsCollector } from './src/net/pvpDiagnostics';
const frame = { frame: 17, command: 4, epoch: 2, fraction: 0.6, presentedAt: 0, x: 0, y: 1.62, z: 0, yaw: 0, pitch: 0 };
  function fixture() {
    const sent: ClientActionMessage[] = [];
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    const clicks = new MeleeClicks(diag);
    const game = Object.create(Game.prototype);
    const a = { group: { position: new Vec3(0, 0, -2) }, lastRenderTick: 1.5, diagnostics: () => undefined };
    const b = { group: { position: new Vec3(-2, 0, 0) }, lastRenderTick: 1.75, diagnostics: () => undefined };
    const session = {
      online: {
        client: { send: (msg: ClientActionMessage) => { sent.push(msg); return true; } },
        remotes: new Map([['A', a], ['B', b]]), inputSeq: 5, movementEpoch: 2, actionSeq: 8,
      },
      world: { raycast: () => undefined }, minecarts: { raycast: () => undefined },
      mobs: { raycastRendered: () => undefined }, inventory: { getSlot: () => null }, selectedSlot: 1,
    };
    Object.assign(game, { session, meleeClicks: clicks, pvpDiag: diag, camera: { position: new Vec3(10, 4, 6) } });
    const now = performance.now();
    clicks.view = { ...frame, presentedAt: now };
    const select = () => clicks.select(c => game.pickMeleeClick(session, c));
    const flush = () => game.sendMeleeClicks(session, { yaw: -1, pitch: 0, origin: new Vec3(0.467, 1.62, 0) });
    return { game, a, b, clicks, diag, now, sent, select, flush };
  }
import {AttackFeedbackTracker,shouldPlayAuthoritativeHurt} from './src/net/combatFeedback'
for(const source of ['mouse','touch']){
    const { clicks, diag, a, b, now, sent, select, flush } = fixture();
    clicks.press('mouse', { yaw: 0, pitch: 0 }, 1, undefined, now);
    const input = Object.create(InputManager.prototype);
    input.callbacks = { onAttackPress(source: 'touch', look: AimLook) { clicks.press(source, look, 1, undefined, now); } };
    if (source === 'touch') input.applyWorldDecision({ intent: 'attack', yaw: Math.PI / 2, pitch: 0 }, 'tap');
    else clicks.press('mouse', { yaw: Math.PI / 2, pitch: 0 }, 1, undefined, now);
    select();
    a.group.position.x = 100;
    b.lastRenderTick = 10;
    input.dismissTapAim();
    select();
    flush();
 results[source]=sent
}
const healthProbe=new SurvivalSystem()
results.hurt=[healthProbe.hurtSeq]
for(const damage of [2,2,6,9,25]){
 const r=healthProbe.damage(damage,'melee')
 results.hurt.push([r.accepted,r.fullHurt,healthProbe.hurtSeq,healthProbe.health])
}
results.baseline=[[undefined,1],[0,2],[2,2],[2,1],[1,2]].map(e=>[...e,shouldPlayAuthoritativeHurt(...e)])
for(const scenario of ['dupFirst','outOfOrder','epoch','hidden','gone','reset']){
 const events=[],tracker=new AttackFeedbackTracker(),diag=new PvpDiagnosticsCollector({enabled:true})
 const game=Object.assign(Object.create(Game.prototype),{attackFeedback:tracker,pvpDiag:diag,playLocal:k=>events.push(k),playWorld:(k,x)=>events.push([k,x])})
 const remote={group:{position:{x:0,y:0,z:0}},showsSpatialCombatFeedback:scenario!=='hidden',movementEpoch:1}
 const session={online:{remotes:new Map([['A',remote]])},combatParticles:{burst:x=>events.push(['crit',x])}}
 for(const actionSeq of [1,2])tracker.trackSent({actionSeq,sentAtMs:performance.now()-3000,targetId:'A'})
 const ack=(seq,ok=true)=>game.handleOnlineActionResult(session,{type:'action_result',kind:'attack',actionSeq:seq,ok,...(ok?{combat:{targetKind:'player',targetId:'A',critical:true,fullHurt:true,result:'hit',damageDealt:2}}:{reason:'duplicate'})})
 if(scenario==='dupFirst')ack(1,false)
 if(scenario==='epoch'){remote.movementEpoch=2;remote.group.position.x=80}
 if(scenario==='gone')session.online.remotes.clear()
 if(scenario==='reset')tracker.reset()
 if(scenario==='outOfOrder')ack(2)
 ack(1);ack(1)
 results[scenario]=events
}
writeFileSync(process.env.E+'/checks/unitsF.json',JSON.stringify(results))
