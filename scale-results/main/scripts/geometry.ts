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
import {presentedAttackPose,combatPoseForCommand} from './server/combatPoseHistory'
for(const [depth,kb,offset,lag,early] of [[0,0,0,2,true],[1,1,0,2,true],[2,1,0,2,true],[3,1,0,2,true],[3,0,0,2,true],[3,0,.29,2,true],[3,0,.31,2,false],[3,0,0,11.981295688878163,true],[3,0,0,5,true],[3,1,0,2,false],[0,0,0,2,false]]){
 const w=new WorldInstance({...cfg,dataDir:mkdtempSync('/tmp/ge51-')});await w.initialize();await w.loadPlugins();await w.plugins.enableAll()
 const acks=[],join=(name)=>w.join({name,sink:{send:m=>{if(m.type==='action_result')acks.push(m)}}}).player
 const a=join('Alpha'),b=join('Beta'),env=w.world
 const floor=[];for(let x=14;x<=26;x++)for(let z=12;z<=25;z++)floor.push({x,y:99,z,block:BlockId.Stone})
 env.applyBlockBatch(floor,{updateLighting:false})
 for(const p of [a,b]){p.controller.teleport([20.5+(p===b?offset:0),100,p===a?20.5:18.5]);p.inventory.clear()}
 const input=(seq,yaw=0)=>({type:'input',seq,clientTick:seq,forward:0,right:0,jump:false,sneak:false,sprint:false,descend:false,flySprint:false,yaw,pitch:0,selectedSlot:0})
 for(let i=1;i<=16;i++){w.applyInput(a,input(i));w.applyInput(b,input(i));w.tick()}
 const rt=w.tickNumber-lag,C=17+depth
 const session={world:env,online:{remotes:new Map([[b.id,{group:{position:b.controller.position},lastRenderTick:rt,combatAnchor:{...b.controller.position,tick:rt,hitboxHeight:1.8},renderedHitboxHeight:1.8}]])},worldRenderer:{setTarget(){}},minecarts:{raycast(){}},mobs:{raycastRendered(){}}}
 const eye={x:20.5,y:101.62,z:20.5}
 const pick=Game.prototype.pickMeleeClick.call({},session,{view:eye,yaw:0,pitch:0})
 for(let i=17;i<C;i++)w.applyInput(a,input(i))
 if(!early)w.applyInput(a,input(C,offset>.3?-.20:Math.PI))
 const m=parseClientMessage({type:'action',kind:'attack',actionSeq:1,commandSeq:C,selectedSlot:0,yaw:0,pitch:0,...(pick.target?{targetId:b.id,targetRenderTick:rt}:{}),eyeAlpha:.5,movementEpoch:a.movementEpoch,...(early?{beforeInput:true}:{})})
 w.handleSequencedAttack(a,m)
 if(kb)a.controller.receiveMeleeKnockback({x:1,z:0})
 if(early)w.applyInput(a,input(C,Math.PI))
 for(let i=0;i<=depth;i++)w.tick()
 const used=presentedAttackPose(a.combatPoseHistory,combatPoseForCommand(a.combatPoseHistory,C),.5,a)
 const {targetId,...combat}=acks[0].combat??{}
 const diag=new PvpDiagnosticsCollector({enabled:true})
 diag.noteAttackResponse(acks[0])
 out[Object.keys(out).length]={depth,kb,offset,lag,early,hint:!!pick.target,eye,actual:[used?.eyeX,used?.eyeY,used?.eyeZ],combat,reported:diag.snapshot().timing.rewindMs.max}
 await w.stop()
 writeFileSync(process.env.E+'/checks51/geometry.json',JSON.stringify(out,null,1))
}
