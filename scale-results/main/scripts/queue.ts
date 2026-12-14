import {WorldInstance} from './server/WorldInstance'
import {loadServerConfig} from './server/config'
import {ANARCHY_WORLD_SEED} from './src/world/import/anarchy'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {BlockId} from './src/blocks'
import {parseClientMessage} from './shared/protocol'
const cfg={...loadServerConfig({HOST:'127.0.0.1',PORT:'0',WORLD:'anarchy',WORLD_SEED:ANARCHY_WORLD_SEED,MAX_PLAYERS:'8',CHUNK_VIEW_RADIUS:'1',TICK_RATE:'20',PERSIST_INTERVAL_MS:'60000'},process.cwd()),port:0,chunkViewRadius:1,loadExamplePlugin:false,loadBuiltinPlugins:true}
import {PlayerController} from './src/player/PlayerController'
import {PlayerController as OldPlayer} from '/tmp/a6/7bc361fc/src/player/PlayerController'
import * as newNet from './src/net/localPlayerPrediction'
import * as oldNet from '/tmp/a6/7bc361fc/src/net/localPlayerPrediction'
import {PROTOCOL_VERSION as pv} from './shared/config'
import {PROTOCOL_VERSION as oldpv} from '/tmp/a6/7bc361fc/shared/config'
import {PvpDiagnosticsCollector} from './src/net/pvpDiagnostics'
const out={pv,oldpv}
for(const mode of ['mixed','clean','equal','delay','phase','burst5','both','swap']){
 const w=new WorldInstance({...cfg,dataDir:mkdtempSync('/tmp/q51-')});await w.initialize();await w.loadPlugins();await w.plugins.enableAll()
 let t=0,k=0
 const events=[],acks=[],samples=[],depth=[]
 const at=(time,fn)=>events.push({time,fn,k:k++})
 const floor=[]
 for(let x=14;x<=26;x++)for(let z=12;z<=26;z++)floor.push({x,y:99,z,block:BlockId.Stone})
 for(let z of [17,21])for(let y=100;y<=104;y++)floor.push({x:20,y,z,block:BlockId.Stone})
 w.world.applyBlockBatch(floor,{updateLighting:false})
 let physic=['mixed','clean'].includes(mode)
 let clients=[0,1].map(i=>{
  let legacy=i===1&&mode==='mixed',c={i,net:legacy?oldNet:newNet,avatar:legacy?new OldPlayer():new PlayerController(),as:0,waiting:new Map()}
  c.buf=c.net.createPredictionBuffer()
  const sink={send(m){
    if(m.type==='player_state'&&physic)c.snapshot={s:m.players.find(p=>p.id===c.p.id),tick:m.tick,n:m.physicsTicks}
    if(m.type==='action_result'){
     let r=c.waiting.get(m.actionSeq)
     acks.push({...r,i,status:m.combat?.result??m.reason,pending:m.combat?.pendingTicks,elapsed:t-r.at,clickAck:t-r.at+60,received:m.combat?.receivedServerTick,resolved:m.combat?.resolvedServerTick,reason:m.combat?.staleReason,rewind:m.combat?.rewindTicks})
    }
  }}
  c.p=w.join({name:i?'Second':'First',sink}).player
  c.p.inventory.clear()
  const pos=[20.5,100,i?18.31:20.69]
  c.p.controller.teleport(pos);c.avatar.teleport(pos)
  return c
 })
 for(let j=1;j<=125;j++){
  for(let c of clients){
   let i=c.i,affected=(mode==='swap'?!i:mode==='both'||i)&&!['equal','phase','mixed','clean'].includes(mode)
   let phase=i&&mode==='phase'?48:5
   let clock=50*(j-1)+phase,arrive=affected&&j>=6?Math.max(clock,(mode==='burst5'?10:9)*50+phase):clock
   let move={forward:0,right:physic&&j>3?(Math.floor(j/13)%2===0?1:-1):0,jump:false,sprint:false,sneak:false,descend:false,flySprint:false},look={yaw:i?Math.PI:0,pitch:0}
   const send=(early)=>{
    let as=++c.as,p=c.p
    c.waiting.set(as,{j,early,at:t,depth:p.commandQueue.length,applied:p.appliedCommandSeq})
    w.handleSequencedAttack(p,parseClientMessage({type:'action',kind:'attack',actionSeq:as,commandSeq:j,selectedSlot:0,...look,targetId:clients[1-i].p.id,targetRenderTick:w.tickNumber-2.25,eyeAlpha:.5,movementEpoch:p.movementEpoch,...(early?{beforeInput:true}:{})}))
   }
   if(!physic&&j>16&&j<116&&j%4===0)at(arrive-25,()=>send(true))
   at(arrive,()=>{
    if(physic)c.net.predictLocalMove(c.avatar,w.world,c.buf,c.net.predictedMoveFromInput(j,move,look,true))
    w.applyInput(c.p,parseClientMessage({type:'input',clientTick:j,seq:j,selectedSlot:0,...move,...look,movementEpoch:c.p.movementEpoch}))
    if(!physic&&j>16&&j<116&&j%4===2)send(false)
   })
  }
  at(50*j,()=>{
   w.tick()
   for(let c of clients){
    let p=c.p
    depth.push({j,i:c.i,queue:p.commandQueue.length,compacted:p.commandQueue.compactedCommands,applied:p.appliedCommandSeq})
    if(physic){
     let {s,tick,n}=c.snapshot
     let r=c.net.reconcilePredictedPlayer(c.avatar,w.world,c.buf,s,undefined,{serverTick:tick,physicsTicks:n})
     samples.push({j,i:c.i,kind:r.kind,why:r.rejectReason,xz:r.error.xz,speed:r.error.speed})
    }
   }
  })
 }
 for(let e of events.sort((a,b)=>a.time-b.time||a.k-b.k)){t=e.time;e.fn()}
 out[mode]={acks,depth,samples}
 await w.stop()
 writeFileSync(process.env.E+'/checks51/queue.json',JSON.stringify(out))
}
