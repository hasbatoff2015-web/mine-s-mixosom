import {WorldInstance} from './server/WorldInstance'
import {loadServerConfig} from './server/config'
import {ANARCHY_WORLD_SEED} from './src/world/import/anarchy'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {BlockId} from './src/blocks'
import {parseClientMessage,encodeMessage} from './shared/protocol'
import {setTimeout as pause} from 'node:timers/promises'
const ver=process.env.VER
const cfg={...loadServerConfig({HOST:'127.0.0.1',PORT:'0',WORLD:'anarchy',WORLD_SEED:ANARCHY_WORLD_SEED,MAX_PLAYERS:'350',CHUNK_VIEW_RADIUS:'1',TICK_RATE:'20',PERSIST_INTERVAL_MS:'60000'},process.cwd()),port:0,chunkViewRadius:1,loadExamplePlugin:false,loadBuiltinPlugins:true}
const n=Number(process.argv[2]),samples=Number(process.env.SAMPLES??100),out=[]
const w=new WorldInstance({...cfg,dataDir:mkdtempSync('/tmp/load6-')});await w.initialize();await w.loadPlugins();await w.plugins.enableAll()
let byType={},resolveMs=0,resolved=0,encodeMs=0
const resolve=w.resolveSequencedAttack.bind(w)
w.resolveSequencedAttack=(...args)=>{let t=performance.now();try{return resolve(...args)} finally{resolveMs+=performance.now()-t;resolved++}}
let frameMs=0;let down=0,up=0,results={},sent=0,enabled=false,snaps=0
const sink={send(m){if(!enabled)return
 let start=performance.now(),bytes=Buffer.byteLength(encodeMessage(m));encodeMs+=performance.now()-start;down+=bytes;byType[m.type]=(byType[m.type]||0)+bytes
 if(m.type==='player_state')snaps++
 if(m.type==='action_result'){let k=m.combat?.staleReason??m.combat?.result??m.reason;results[k]=(results[k]||0)+1}
}}
const P=[],slots=[],floor=[]
for(let i=0;i<n;i++){
 let row=Math.floor(i/20),x=11+4*(Math.floor(i/2)%10),z=10+row*6
 let r=w.join({name:'Arena'+i,sink:{...sink, stateStream:1,poseCodec:1,sceneCodec:1,sendFrame(bytes){if(enabled){snaps++;down+=bytes.length;byType.player_state=(byType.player_state||0)+bytes.length}},sendEncoded(text){
 if(!enabled)return
 const size=Buffer.byteLength(text);const kind=text.startsWith('[')?'scene':'block';down+=size;byType[kind]=(byType[kind]||0)+size
}}});if(!r.player)throw Error(r.error)
 P.push(r.player);slots.push([x+.5,100,z+(i%2?.31:2.69)])
 r.player.inventory.clear()
 if(i%2===0)for(let y=100;y<=103;y++)for(const dz of [-1,3])floor.push({x,y,z:z+dz,block:BlockId.Stone})
}
for(let x=6;x<54;x++)for(let z=6;z<122;z++)floor.push({x,y:99,z,block:BlockId.Stone})
w.world.applyBlockBatch(floor,{updateLighting:false})
const flush=w.flushTickNetwork.bind(w)
w.flushTickNetwork=()=>{let t=performance.now();flush();frameMs+=performance.now()-t}
let seq=0,as=0
function packet(m){const s=encodeMessage(m);up+=Buffer.byteLength(s);const v=parseClientMessage(JSON.parse(s));if(v.error)throw Error(v.error);return v}
function step(mode,j){
 let t=performance.now(),reps=mode==='burst'&&j%10===0?10:1
 for(let r=0;r<reps;r++){
  seq++
  for(let i=0;i<n;i++)w.applyInput(P[i],packet({type:'input',clientTick:seq,seq,selectedSlot:0,forward:0,right:mode==='run'?(j%16<8?1:-1):0,yaw:i%2?Math.PI:0,pitch:0,jump:false,sprint:false,descend:false,sneak:false,flySprint:false,movementEpoch:P[i].movementEpoch}))
 }
 const start=performance.now()
 if(mode==='fight'||mode==='burst'){
  as++
  for(let i=0;i<n-n%2;i++){sent++;w.handleSequencedAttack(P[i],packet({type:'action',kind:'attack',actionSeq:as,commandSeq:seq,selectedSlot:0,yaw:i%2?Math.PI:0,pitch:0,targetId:P[i^1].id,targetRenderTick:w.tickNumber,...(ver==='F'?{eyeAlpha:.5,movementEpoch:P[i].movementEpoch}:{})}))}
 }
 let t1=performance.now(),queue=Math.max(...P.map(p=>p.commandQueue.length)),pending=Math.max(...P.map(p=>p.pendingAttacks.length));const sim=performance.now()
 w.tick()
 let end=performance.now()
 return {total:end-t,tick:end-sim,ingress:t1-start,queue,pending}
}
for(const mode of ['fight']){
 enabled=false
 P.forEach((p,i)=>{p.controller.teleport(slots[i]);p.controller.velocity.set(0,0,0);p.survival.health=20})
 for(let i=0;i<8;i++)step('warm',i)
 const rows=[],cpu=process.cpuUsage(),mem=()=>process.memoryUsage().rss/1048576,startRss=mem()
 let peak=startRss
 frameMs=down=up=sent=snaps=0;byType={};resolveMs=resolved=encodeMs=0;results={};enabled=true
 const begin=performance.now()
 for(let j=0;j<samples;j++){
  rows.push(step(mode,j));peak=Math.max(peak,mem())
  if(process.env.PACE==='1'){let dt=begin+50*(j+1)-performance.now();if(dt>=1)await pause(dt)}
 }
 const ms=performance.now()-begin,delta=process.cpuUsage(cpu)
 out.push({mode,n,ver,ms,rows,byType,frameMs,encodeMs,resolveMs,resolved,results,up,down,snaps,sent,cpuMs:(delta.user+delta.system)/1000,startRss,peak,endRss:mem(),afterPending:P.reduce((v,p)=>v+p.pendingAttacks.length,0),retained:Math.max(...P.map(p=>p.combatPoseHistory.length)),dead:P.filter(p=>p.survival.dead).length})
 writeFileSync(process.env.E+'/bench/'+(process.env.TAG??'load')+ver+n+'.json',JSON.stringify(out))
}
enabled=false
await w.stop()
