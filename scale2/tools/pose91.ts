import {PoseFrameDecoder} from '../shared/poseFrame'
import {playerHitboxAabbAt} from '../src/player/playerHitbox'
import {rayAabbDistance} from '../src/world/collision'
import {readFileSync,mkdtempSync,writeFileSync} from "node:fs"
import {loadServerConfig} from '../server/config'
import {WorldInstance} from '../server/WorldInstance'
import {ANARCHY_WORLD_SEED} from '../src/world/import/anarchy'
import {BlockId} from '../src/blocks'
import {MeleeClicks} from '../src/net/meleeClicks'
import {PvpDiagnosticsCollector} from '../src/net/pvpDiagnostics'
import {Game} from '../src/core/Game'
import {PlayerController} from '../src/player/PlayerController'
import {viewDirectionFromLook,lookFromDirection} from '../src/player/localAim'
import {InputManager} from '../src/input/InputManager'
import {LocalPlayerRenderState} from '../src/core/localPlayerRenderState'
import {advanceFixedStep} from '../src/core/fixedStep'
import {coalesceLocalSnapshot,createPredictionBuffer,predictedMoveFromInput,predictLocalMove,reconcilePredictedPlayer} from '../src/net/localPlayerPrediction'
import {RemoteInterpolationBuffer,remoteSampleFromSnapshot} from '../src/net/remotePlayerInterpolation'
import {captureAttack} from '../src/net/actionIntent'
import {attackMessageFromAttack} from '../src/net/onlineActionMessages'
import {parseClientMessage} from '../shared/protocol'
import {combatPoseAtTick} from '../server/combatPoseHistory'
import {Vec3} from '../src/math/vec3'
const cfg=()=>({...loadServerConfig({HOST:'127.0.0.1',PORT:'0',WORLD:'anarchy',WORLD_SEED:ANARCHY_WORLD_SEED,MAX_PLAYERS:'8',CHUNK_VIEW_RADIUS:'1',TICK_RATE:'20',PERSIST_INTERVAL_MS:'60000'},process.cwd()),dataDir:mkdtempSync('/tmp/arena-'),port:0,chunkViewRadius:1,loadExamplePlugin:false,loadBuiltinPlugins:true})
const quant=(a,p=.5)=>a.length?+a.slice().sort((x,y)=>x-y)[Math.floor((a.length-1)*p)].toFixed(4):null
const len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const counts=a=>a.reduce((r,k)=>(r[k]=(r[k]??0)+1,r),{})
async function run(name,{fps=60,up=30,down=up,bnet=up,kind='pin',cps=10,jitter=0,phase=21,stall=false,slow=false,span=5000,burst=false}={}){
 const started=performance.now(); let wire=0, simMs=0, framesMs=0; const w=new WorldInstance(cfg());await w.initialize();await w.loadPlugins();await w.plugins.enableAll()
 let t=0,seed=78; const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 const replay=JSON.parse(readFileSync(process.env.E+'/runs/old91/'+name+'.json')).draws;const draws={};const events=[];let k=0
 function at(time,fn){events.push({time,fn,k:k++})}
 const A=[],F=[],C=[],T=[],state=[],hits=[],flip=[],sv=[],env=w.world
 const log=(...x)=>console.error(...x)
 const clients=[0,1].map(i=>{
  let tail=[0,0],arrivals={}
  const send=(d,fn,tag='input')=>{
   const key=i+tag;const draw=replay[key][draws[key]?.length??0];if(draw==null)throw Error(key);(draws[key]??=[]).push(draw);let lag=(i?bnet:(d?down:up))+(draw-.5)*2*jitter
   if(burst && t%1300>=880 && t%1300<1160 && d)lag+=1160-t%1300
   tail[d]=Math.max(t,tail[d],t+lag)
   at(tail[d],fn)
  }
  const c={arrivals,queue:new MeleeClicks(new PvpDiagnosticsCollector({enabled:true})),i,send,cmd:0,p:new PlayerController(),buf:createPredictionBuffer(),render:new LocalPlayerRenderState(),remote:new RemoteInterpolationBuffer(),src:{actionSeq:0,inputSeq:0,selectedSlot:0},clicks:[],input:Object.assign(Object.create(InputManager.prototype),{attackPresses:0}),acc:0}
  const decoder=new PoseFrameDecoder()
  const sink={stateStream:1,poseCodec:1,sendEncoded(text){this.send(JSON.parse(text))},sendFrame(bytes){
   let msg=decoder.decode(bytes);if(!msg)throw Error('baseline')
   this.send(msg)
  },send(m){
    if(m.type==='player_state'||m.type==='action_result'){
     let data=JSON.parse(JSON.stringify(m)); wire+=Buffer.byteLength(JSON.stringify(m));const born=t
     if(data.type==='action_result'){
      let r=A.find(r=>r.i===i&&r.a===data.actionSeq)
      Object.assign(r,{done:t,ok:data.ok,reason:data.combat?.staleReason,distance:data.combat?.distance,status:data.combat?.result??data.reason,pending:data.combat?.pendingTicks,rew:data.combat?.rewindTicks})
     }
     send(1,()=>{
      if(data.type==='action_result'){let r=A.find(r=>r.i===i&&r.a===data.actionSeq);r.ack=t;r.f3=c.src.actionSeq===r.a;return}
      const s=coalesceLocalSnapshot(c.buf,c.local?.s,data.players.find(s=>s.id===c.player.id))
      c.local={s,tick:data.tick,n:data.physicsTicks}
      arrivals[data.tick]={born,at:t}
      let o=data.players.find(s=>s.id!==c.player.id)
      c.remote.push(remoteSampleFromSnapshot(o,data.tick,t))
      if(!i)state.push({t,tick:data.tick,x:o.x,z:o.z,y:o.y,h:o.presentation.hurtSeq})
     },data.type)
    }
  }}
  const player=w.join({name:i?'Second':'First',sink}).player
  c.player=player;player.inventory.clear(); if(name==="lethal"){player.survival.health=1;player.survival.hunger=12}
  const z=i?(kind==='pin'?17.3:kind==='edge'?17.26:18.1):20.5
  const p=[20.5,100,z];player.controller.teleport(p);c.p.teleport(p);c.render.reset(c.p.position);c.cam={...c.p.position}
  player.survival.addDamageListener(d=>{if(d.accepted)hits.push({t,v:i,hp:d.dealt,...(name==="lethal"?{before:d.healthBefore,after:d.healthAfter}:{}),full:d.fullHurt,src:d.source})})
  return c
 })
 const floor=[]; for(let x=10;x<=30;x++)for(let z=(name==="combo"?-25:8);z<=32;z++)floor.push({x,y:99,z,block:BlockId.Stone}); env.applyBlockBatch(floor,{updateLighting:false})
 if(kind==='corner'){env.setBlock(21,101,19,BlockId.Stone);env.setBlock(21,100,19,BlockId.Stone)}
 if(kind==='pin')for(let h=100;h<=103;h++)env.setBlock(20,h,17-1,BlockId.Stone)
 function frame(c,f){
  const ts=performance.now(); const i=c.i,o=clients[1-i],p=c.p
  if(c.pose) c.queue.select(click=>{
   const v=c.pose
   const session={world:env,online:{remotes:new Map([[o.player.id,{group:{position:v},lastRenderTick:v.renderTick,combatAnchor:v.combatAnchor,renderedHitboxHeight:v.hitboxHeight}]])},worldRenderer:{setTarget(){}},minecarts:{raycast(){}},mobs:{raycastRendered(){}}}
   return Game.prototype.pickMeleeClick.call({},session,click)
  })
  c.queue.consumeVisualSwings()
  const step=advanceFixedStep(c.acc,1/fps);c.acc=step.nextAccumulator
  function dispatch(cmd,aim,early=false){
    const v=c.pose
    c.src.inputSeq=cmd
    const session={world:env,online:{remotes:new Map([[o.player.id,{group:{position:v},lastRenderTick:v.renderTick,combatAnchor:v.combatAnchor,renderedHitboxHeight:v.hitboxHeight}]])},worldRenderer:{setTarget(){}},minecarts:{raycast(){}},mobs:{raycastRendered(){}}}
    const pick=origin=>Game.prototype.refreshLocalCrosshair.call({},session,{...aim,origin,direction:viewDirectionFromLook(aim.yaw,aim.pitch)}).remoteTarget
    const old=aim&&pick(p.eyePosition())
    c.queue.drain(t,cmd,c.player.movementEpoch,0,undefined,(event,{target:hint})=>{
     const {view}=event
     let click=c.clicks.shift(),msg=attackMessageFromAttack(captureAttack(c.src,event,hint,{...(early?{beforeInput:true}:{}),eyeAlpha:view.fraction,movementEpoch:view.epoch}))
     const r={i,early,a:msg.actionSeq,cmd,click,send:t,screen:c.screens.shift(),hint:!!hint,old:!!old,originGap:len(view,p.eyePosition()),rt:hint?.renderTick??v.renderTick,mode:v.mode,bytes:JSON.stringify(msg).length}
     const origin=event.view
     Object.assign(r,{frameAt:origin.presentedAt,renderMode:origin.mode,srcTick:origin.src,visibleTick:origin.shown,delivery:origin.delivery,framePose:origin.remote})
     wire+=r.bytes; A.push(r)
     c.send(0,()=>{
      r.recv=t;r.age=w.tickNumber-r.rt
      r.serverTick=w.tickNumber; const hist=combatPoseAtTick(o.player.combatPoseHistory,r.rt)?.aabb
      if(hist)r.diff=len(origin.remote,{x:hist.minX+.3,y:hist.minY,z:hist.minZ+.3})
      let parsed=parseClientMessage(msg);if(parsed.error)throw new Error(parsed.error)
      w.handleSequencedAttack(c.player,parsed)
     },'attack')
    },early)
   }
  if(!step.ticks&&c.cmd>=2&&c.queue.canSendBeforeInput(id=>id===o.player.id))dispatch(c.cmd+1,undefined,true)
  for(let n=0;n<step.ticks;n++){
   if(c.local){const {s,tick,n:nt}=c.local;c.local=null
    let before=p.position.clone()
    const res=reconcilePredictedPlayer(p,env,c.buf,s,undefined,{serverTick:tick,physicsTicks:nt})
    C.push({i,t,tick,kind:res.kind,err:Math.sqrt(res.error.distSq),shift:len(before,p.position),replayed:res.replayed,why:res.rejectReason})
   }
   const v=c.pose
   const aim=v?lookFromDirection(v.x-c.cam.x,v.y+(kind==='crouch'?1.62:0.95)-c.cam.y-1.62,v.z-c.cam.z):{yaw:i?Math.PI:0,pitch:0}
   const age=t-1000, on=age>=0&&age<span, alt=Math.floor(age/350)%2?-1:1
   const m={forward:0,right:0,jump:false,sprint:false,sneak:false,descend:false,flySprint:false}
   if(kind==='crouch'&&i&&t>300&&name==='guard')m.sneak=true
   if(on){
    if(i&&kind==='crouch')m.sneak=true
    if(i&&kind==='movingCrouch'){m.sneak=age%800<400;m.right=alt;aim.yaw=Math.PI}
    if(i&&kind==='corner'){m.right=age<700?-1:age<1400?1:0;aim.yaw=Math.PI}
    if(kind==='meeting'){m.forward=age%1200<600?1:-1;aim.yaw=i?Math.PI:0}
    if(kind==='jitterOrbit'&&!i){m.right=1;m.forward=Math.max(-.55,Math.min(.55,.21+(len(p.position,v)-2.4)*.68));let norm=Math.hypot(m.right,m.forward);m.right/=norm;m.forward/=norm}
    if(i&&['strafe','track','both','duel'].includes(kind)){m.right=alt; if(kind!=='duel')aim.yaw=Math.PI}
    if(!i&&['both','duel','circle','self'].includes(kind))m.right=kind==='circle'?1:alt
    if(kind==='orbit'&&!i){m.right=1;m.forward=Math.max(-.55,Math.min(.55,.21+(len(p.position,v)-2.4)*.68));let norm=Math.hypot(m.right,m.forward);m.right/=norm;m.forward/=norm}
    if(kind==='shuffle'&&i){m.right=Math.floor((age+100)/200)%2?-1:1;aim.yaw=Math.PI}
    if(kind==='approach'&&!i){m.forward=age%1200<600?1:-1;m.sprint=true}
    if(kind==='combo'&&!i){m.forward=age<350||v&&len(v,c.cam)>2?1:0;m.jump=age%1250<60;m.sprint=true}
    if(kind==='reverse'&&i){m.forward=age<600?1:age<1200?-1:0;m.sprint=age<600;aim.yaw=Math.PI}
    if(kind==='kbjump'&&i)m.jump=age>=100&&age<220
    if(kind==='flick')aim.yaw+=0.45
   }
   const cmd=++c.cmd;c.src.inputSeq=cmd
   let input={type:'input',seq:cmd,clientTick:cmd,...m,...aim,selectedSlot:0,movementEpoch:c.player.movementEpoch}
   wire+=JSON.stringify(input).length; c.send(0,()=>w.applyInput(c.player,parseClientMessage(input)))
   const pred=predictLocalMove(p,env,c.buf,predictedMoveFromInput(cmd,m,aim,true))
   const num=c.input.consumeAttackPresses()
   c.queue.consumeDispatchedSwings()
   if(num&&v&&c.queue.pending)dispatch(cmd,aim)
   c.queue.consumePendingFixedSwings()
   c.render.pushAfterTick(pred)
  }
  c.cam=c.render.sample(c.acc)
  c.queue.view={frame:f,presentedAt:t,command:c.cmd,epoch:c.player.movementEpoch,fraction:c.cam.alpha,x:c.cam.x,y:c.cam.y+p.eyeHeight,z:c.cam.z,yaw:0,pitch:0}
  const prev=c.pose,v=c.pose=c.remote.sample(t)
  if(v) Object.assign(c.queue.view,{mode:v.recovering?'recovery':v.mode,src:v.toTick,shown:v.renderTick,delivery:c.arrivals[c.remote.latestServerTick],remote:{x:v.x,y:v.y,z:v.z}})
  framesMs+=performance.now()-ts
  if(v&&prev&&t>=1000&&t<1000+span&&!i){
    const h=combatPoseAtTick(o.player.combatPoseHistory,v.renderTick)?.aabb
    const diff=h?len(v,{x:h.minX+.3,y:h.minY,z:h.minZ+.3}):null
    F.push({t,rt:v.renderTick,extra:v.extrapolationMs,recovery:v.recovering,source:v.combatAnchor?.tick??v.renderTick,age:t-v.renderTick*50-phase,ageTicks:w.tickNumber-v.renderTick,mode:v.mode,delay:c.remote.diagnostics(t).renderDelayMs,step:len(prev,v),diff,x:v.x,y:v.y,z:v.z,camX:c.cam.x,camZ:c.cam.z})
  }
 }
 const end=1000+span+1400
 for(let f=1;f*1000/fps<=end;f++)at(f*1000/fps,()=>clients.forEach(c=>frame(c,f)))
 for(let i=0;i<clients.length;i++)if(i===0||['trade','duel'].includes(kind)){
  let c=clients[i]
  for(let n=0;n<Math.round(span*cps/1000);n++)at(1007+n*1000/cps,()=>{c.input.attackPressed=true;c.clicks.push(t)
   const v=c.pose, eye=c.queue.view
   const aim=lookFromDirection(v.x-eye.x,v.y+(kind==='crouch'?1.62:0.95)-eye.y,v.z-eye.z)
   c.queue.press('mouse',aim,0,undefined,t)
   const hit=rayAabbDistance(eye,viewDirectionFromLook(aim.yaw,aim.pitch),playerHitboxAabbAt(v,v.hitboxHeight))
   ;(c.screens??=[]).push(!!hit && hit.distance>=0 && hit.distance<=3)})
 }
 for(let ms=50+phase;ms<=end;ms+=50){
  if(stall&&ms%1000<150)continue
  if(slow&&ms>=2000&&ms<4000&&ms%100<50)continue
  at(ms,()=>{let start=performance.now();if(stall&&ms%1000<200)w.tickCatchUp(4);else w.tick()
   simMs+=performance.now()-start; const [a,b]=clients.map(c=>c.player.controller)
   sv.push({t,tick:w.tickNumber,ax:a.position.x,az:a.position.z,x:b.position.x,y:b.position.y,z:b.position.z,d:len(a.position,b.position),vx:b.velocity.x,vy:b.velocity.y,vz:b.velocity.z,kb:b.captureMovementState().meleeKnockback,queue:clients[0].player.commandQueue.length})
  })
 }
 while(events.length){events.sort((a,b)=>a.time-b.time||a.k-b.k);let event=events.shift();t=event.time;event.fn()}
 const summary={name,clicks:clients.reduce((s,c)=>s+c.clicks.length,0)+A.length,sent:A.length,recv:A.filter(a=>a.recv).length,visible:A.filter(a=>a.screen).length,hints:A.filter(a=>a.hint).length,results:counts(A.map(a=>a.status)),hp:hits.filter(a=>a.hp>0).length,ack:quant(A.map(a=>a.ack-a.click)),f3:A.filter(a=>a.f3).length,age:quant(A.map(a=>a.age)),diffMax:quant(F.map(a=>a.diff??0),1),frame:counts(F.map(a=>a.mode)),shift:quant(C.map(a=>a.shift),1)}
 log(JSON.stringify(summary))
 writeFileSync(process.env.E+'/runs/new91/'+name+'.json',JSON.stringify({draws,name,summary,wire,simMs,framesMs,elapsed:performance.now()-started,params:{fps,cps,span,phase,up,down,bnet,kind,jitter},clicks:clients.map(c=>c.queue.diag.snapshot().clicks),A,C,F,sv,state,hits}))
 await w.stop()
}
const cases=[['orbit',{kind:'orbit',span:3200}],['both',{kind:'both'}],['duel',{kind:'duel'}],['approach',{kind:'approach'}],['guard',{kind:'crouch'}],['edge',{kind:'edge'}],['trade',{kind:'trade',span:2000,cps:.5}],['jitter',{up:60,jitter:48}],['freeze',{stall:true}],['tps',{slow:true}],['burst',{burst:true}],...[12,20,30,60,120,144].map(fps=>['fps'+fps,{fps,cps:20}]),...[0,30,60,100,150,200,300].map(r=>['rtt'+r,{up:r/2}]),...Array.from({length:20},(_,i)=>['cps'+(i+1),{cps:i+1}])]
cases.push(['rtt120',{up:60}],['asymUp',{up:90,down:10}],['asymDown',{up:10,down:90}],['lowVsHigh',{kind:'trade',up:15,bnet:90,span:2000,cps:2}],['highVsLow',{kind:'trade',up:90,bnet:15,span:2000,cps:2}],['corner',{kind:'corner'}],['movingCrouch',{kind:'movingCrouch'}],['combo',{kind:'combo',span:2000,cps:8}],['jump',{kind:'kbjump',span:2000,cps:.5}],['reverse',{kind:'reverse',span:2000}])
for(const phase of [3,16,32,46]) for(const rtt of [0,30,60,100,120,150,200,300])cases.push(['phase'+phase+'rtt'+rtt,{up:rtt/2,phase,span:2000,cps:13,fps:phase===3?144:phase===16?30:phase===32?60:120}])
cases.push(['meeting',{kind:'meeting'}],['jitterOrbit',{kind:'jitterOrbit',up:60,jitter:36}],['pauseOrbit',{kind:'orbit',burst:true}],['tpsOrbit',{kind:'orbit',slow:true}],['noisyBoth',{kind:'both',up:50,jitter:30}])
for(const [name,opts] of cases) if(!process.env.ONLY||name===process.env.ONLY)await run(name,opts)
