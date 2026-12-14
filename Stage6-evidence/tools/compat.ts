import {AnarchyServer} from './server/AnarchyServer'
import {loadServerConfig} from './server/config'
import {ANARCHY_WORLD_SEED} from './src/world/import/anarchy'
import {WebSocket} from 'ws'
import {PROTOCOL_VERSION} from './shared/config'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {BlockId} from './src/blocks'
import {createItemStack} from './src/inventory'
import {ItemId} from './src/items'
const cfg={...loadServerConfig({HOST:'127.0.0.1',PORT:'0',WORLD:'anarchy',WORLD_SEED:ANARCHY_WORLD_SEED,MAX_PLAYERS:'8',CHUNK_VIEW_RADIUS:'1',TICK_RATE:'20',PERSIST_INTERVAL_MS:'60000'},process.cwd()),port:0,chunkViewRadius:1,dataDir:mkdtempSync('/tmp/compat-')}
const s=new AnarchyServer(cfg), v=process.env.VER
const delay=n=>new Promise(r=>setTimeout(r,n))
const clients=[]
async function join(name,token?) {
 const c=new WebSocket(s.wsUrl()), messages=[]
 c.on('message',x=>messages.push(JSON.parse(x.toString())))
 await new Promise(r=>c.once('open',r))
 const send=x=>c.send(JSON.stringify(x))
 const get=async (type,filter=x=>true)=>{for(let i=0;i<500;i++){let x=messages.find(x=>x.type===type&&filter(x));if(x)return x;await delay(12)}throw Error(type)}
 send({type:'join',protocol:4,name,sessionToken:token})
 const w=await get('welcome'); clients.push(c)
 return {w,c,messages,get,send,p:s.world.players.get(w.playerId)}
}
try{
 await s.start()
 const a=await join('Alpha'),b=await join('Beta')
 const input=seq=>({type:'input',seq,clientTick:seq,forward:0,right:0,jump:false,sneak:false,sprint:false,descend:false,flySprint:false,yaw:0,pitch:0,selectedSlot:0,movementEpoch:a.p.movementEpoch})
 const out={server:v,protocol:PROTOCOL_VERSION,joinOk:!!a.w.playerId,welcomeHurt:a.w.you.hurtSeq??null,actions:[]}
 const floor=[]
 for(let z=12;z<=24;z++)floor.push({x:20,y:99,z,block:BlockId.Stone})
 s.world.world.applyBlockBatch(floor,{updateLighting:false})
 a.p.inventory.clear();a.p.controller.teleport([20.5,100,20.5]);b.p.controller.teleport([20.5,100,18.5])
 await b.get('health');await delay(180)
 let seq=0
 for(const form of ['legacy','normal','early']){
  a.send(input(++seq));a.send(input(++seq))
  const actionSeq=seq+1
  const msg={type:'action',kind:'attack',actionSeq,commandSeq:seq+1,selectedSlot:0,yaw:0,pitch:0,targetId:b.p.id,targetRenderTick:s.world.tickNumber,...(form==='legacy'?{}:{eyeAlpha:.5,movementEpoch:a.p.movementEpoch}),...(form==='early'?{beforeInput:true}:{})}
  if(form==='early')a.send(msg)
  a.send(input(++seq));if(form!=='early')a.send(msg)
  const r=await a.get('action_result',r=>r.actionSeq===actionSeq)
  out.actions.push({form,ok:r.ok,reason:r.reason,result:r.combat?.result,damage:r.combat?.damageDealt??null})
  await delay(120)
 }
 const c=await join('Gamma')
 c.p.survival.hunger=12
 await c.get('health'); await delay(180)
 const prev=c.p.survival.hurtSeq
 c.c.close();await delay(160)
 const resumed=await join('Gamma',c.w.sessionToken)
 await delay(180)
 const before=resumed.messages.filter(x=>x.type==='health').map(x=>x.hurtSeq)
 const hit=resumed.p.survival.damage(1,'melee')
 await delay(200)
 Object.assign(out,{resumedSame:resumed.p===c.p,prev,preHitPackets:before,firstAccepted:hit.accepted,healthSeqs:resumed.messages.filter(x=>x.type==='health').map(x=>x.hurtSeq)})
 writeFileSync(process.env.E+'/checks/ws-'+v+'.json',JSON.stringify(out,null,2))
}finally{for(const c of clients)c.close();await s.stop()}
