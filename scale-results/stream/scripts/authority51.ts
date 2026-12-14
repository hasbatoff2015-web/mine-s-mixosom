import {WorldInstance} from './server/WorldInstance'
import {loadServerConfig} from './server/config'
import {ANARCHY_WORLD_SEED} from './src/world/import/anarchy'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {BlockId} from './src/blocks'
import {createItemStack} from './src/inventory'
import {ItemId} from './src/items'
import {parseClientMessage} from './shared/protocol'
import {AttackFeedbackTracker,shouldPlayAuthoritativeHurt} from './src/net/combatFeedback'
import {PvpDiagnosticsCollector} from './src/net/pvpDiagnostics'
import {Game} from './src/core/Game'
const out={}
const cfg={...loadServerConfig({HOST:'127.0.0.1',PORT:'0',WORLD:'anarchy',WORLD_SEED:ANARCHY_WORLD_SEED,MAX_PLAYERS:'8',CHUNK_VIEW_RADIUS:'1',TICK_RATE:'20',PERSIST_INTERVAL_MS:'60000'},process.cwd()),port:0,chunkViewRadius:1,loadExamplePlugin:false,loadBuiltinPlugins:true}
const input=(seq,extra={})=>({type:'input',seq,clientTick:seq,forward:0,right:0,jump:false,sneak:false,sprint:false,descend:false,flySprint:false,yaw:0,pitch:0,selectedSlot:0,...extra})
for(const name of ['overkill','totem','absorb','duplicates','slot','wall','moved','beforeEpoch','earlyBurst','exchange','past','future','sprint','turn','walk','air','block','partial','lowfood','critical','critSprint','critBlock']){
 const w=new WorldInstance({...cfg,dataDir:mkdtempSync('/tmp/auth6-')});await w.initialize();await w.loadPlugins();await w.plugins.enableAll()
 const acks=[],victim=[],dmg=[]
 const join=(name,arr)=>w.join({name,sink:{send:m=>{if(['action_result','health','world_sound','sound','totem_activate'].includes(m.type))arr.push(m)}}}).player
 const a=join('Alpha',acks),b=join('Beta',victim)
 const floor=[];for(let x=14;x<=26;x++)for(let z=12;z<=25;z++)floor.push({x,y:99,z,block:BlockId.Stone})
 w.world.applyBlockBatch(floor,{updateLighting:false})
 for(const p of [a,b]){p.controller.teleport([20.5,100,p===a?20.5:18.5]);p.inventory.clear();p.survival.hunger=12}
 b.survival.addDamageListener(d=>{if(d.accepted)dmg.push({before:d.healthBefore,after:d.healthAfter,raw:d.requested,absorbed:d.absorbed,dealt:d.dealt,killed:d.killed})})
 a.inventory.setSlot(0,createItemStack(ItemId.DiamondSword))
 if(['overkill','totem'].includes(name))b.survival.health=1
 if(name==='totem')b.inventory.setSlot({section:'offhand'},createItemStack(ItemId.TotemOfUndying))
 if(name==='absorb')b.survival.applyEffect({id:'absorption',amplifier:2,durationTicks:20})
 for(let i=1;i<=7;i++){w.applyInput(a,input(i));w.applyInput(b,input(i,name==='moved'&&i>=4?{right:1}:{}));w.tick()}
 if(['critical','critSprint','critBlock','air'].includes(name)){a.controller.position.y+=.50;a.controller.velocity.y=name==='air'?2:-3;a.controller.fallDistance=name==='air'?0:1;a.controller.onGround=false}
 if(name==='lowfood')a.survival.hunger=3
 if(['block','critBlock'].includes(name))b.inventory.setSlot(0,createItemStack(ItemId.IronSword))
 if(name==='partial')b.survival.damage(3,'melee')
 const base={type:'action',kind:'attack',actionSeq:1,commandSeq:8,selectedSlot:0,yaw:0,pitch:0,targetId:b.id,targetRenderTick:name==='past'?1.999:name==='future'?7.01:name==='moved'?2:7,eyeAlpha:.5,movementEpoch:a.movementEpoch,beforeInput:true}
 const send=(patch={})=>{const m=parseClientMessage({...base,...patch});if(m.error)throw Error(m.error);w.handleSequencedAttack(a,m)}
 send()
 if(name==='duplicates'){send();send({actionSeq:2,eyeAlpha:.1})}
 if(name==='earlyBurst')for(let j=2;j<=100;j++)send({actionSeq:j})
 if(name==='beforeEpoch')b.movementEpoch++
 if(name==='exchange')a.inventory.setSlot(0,createItemStack(ItemId.DiamondSword))
 if(name==='wall'){w.world.setBlock(20,101,19,BlockId.Stone)}
 w.applyInput(a,input(8,name==='slot'?{selectedSlot:1}:['walk','sprint','critSprint','lowfood'].includes(name)?{sprint:name!=='walk',forward:1}:name==='turn'?{yaw:Math.PI}:{}))
 if(['block','critBlock'].includes(name))w.applyInput(b,input(8,{use:true}))
 const pending=a.pendingAttacks.length
 w.tick()
 const list=acks.filter(m=>m.type==='action_result')
 const m=list.at(-1),combat=m?.combat
 const counts={};for(const r of list){let k=r.combat?.staleReason??r.combat?.result??r.reason;counts[k]=(counts[k]??0)+1}
 out[name]={velocity:b.controller.velocity.clone(),sprinting:a.controller.sprinting,critical:combat?.critical,full:combat?.fullHurt,blocked:combat?.swordBlocked,pending,counts,damage:dmg,remaining:b.survival.health,absorption:b.survival.absorption,seq:b.survival.hurtSeq,reported:combat?.damageDealt,killed:combat?.killed,ack:m?.reason,liveDx:b.controller.position.x-a.controller.position.x,contact:combat?.distance}
 if(name==='overkill'){
  const diag=new PvpDiagnosticsCollector({enabled:true}), tracker=new AttackFeedbackTracker(), sounds=[]
  const game=Object.assign(Object.create(Game.prototype),{attackFeedback:tracker,pvpDiag:diag,playLocal:k=>sounds.push(k),playWorld:k=>sounds.push(k)})
  const session={online:{remotes:new Map()}}
  tracker.trackSent({actionSeq:1,sentAtMs:0,targetId:b.id})
  game.handleOnlineActionResult(session,m)
  const snap=diag.snapshot()
  game.handleOnlineActionResult(session,m)
  out.feedback={sounds,single:snap.gameFeel??snap.feel,duplicate:diag.snapshot().gameFeel??diag.snapshot().feel,firstHurt:shouldPlayAuthoritativeHurt(undefined,1)}
 }
 await w.stop()
 writeFileSync(process.env.E+'/checks51/authority.json',JSON.stringify(out,null,2))
}
