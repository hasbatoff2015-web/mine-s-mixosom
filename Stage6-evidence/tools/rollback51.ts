import {WorldInstance} from './server/WorldInstance'
import {loadServerConfig} from './server/config'
import {ANARCHY_WORLD_SEED} from './src/world/import/anarchy'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {BlockId} from './src/blocks'
import {createItemStack} from './src/inventory'
import {ItemId} from './src/items'
const cfg={...loadServerConfig({HOST:'127.0.0.1',PORT:'0',WORLD:'anarchy',WORLD_SEED:ANARCHY_WORLD_SEED,MAX_PLAYERS:'8',CHUNK_VIEW_RADIUS:'1',TICK_RATE:'20',PERSIST_INTERVAL_MS:'60000'},process.cwd()),port:0,chunkViewRadius:1,loadExamplePlugin:false,loadBuiltinPlugins:true}
import {readFileSync,appendFileSync} from 'node:fs'
const where=process.env.STORE,k=Number(process.argv[2])
const w=new WorldInstance({...cfg,dataDir:where});await w.initialize();await w.loadPlugins();await w.plugins.enableAll()
const p=w.join({name:'Rollback',sessionToken:k?readFileSync(where+'/tmp-id','utf8'):undefined,sink:{send(){}}}).player
if(!k)writeFileSync(where+'/tmp-id',p.sessionToken,{mode:0o600})
const state=()=>({block:w.world.getBlock(13,100,14),slot:p.inventory.getSlot(4)?.id??p.inventory.getSlot(4)?.itemId,health:p.survival.health})
const before=state()
if(k<2){
 w.world.setBlock(13,100,14,k?BlockId.Dirt:BlockId.Cobblestone)
 p.inventory.setSlot(4,createItemStack(k?ItemId.IronSword:ItemId.DiamondSword))
 p.survival.health=17-k
}
const after=state()
await w.stop()
appendFileSync(process.env.E+'/checks51/rollback.jsonl',JSON.stringify({k,before,after})+'\n')
