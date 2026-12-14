import { replicatePlayers } from './server/playerReplication';
import { DEFAULT_PLAYER_APPEARANCE } from './src/player/appearance/PlayerAppearance';

function actor(id: string, x: number, stream = true) {
  const packets: any[] = [];
  const position = { x, y: 80, z: 0 };
  const fields: any = {
    id,
    name: id,
    health: 20,
    movementEpoch: 0,
    gamemode: 'survival',
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    sneaking: false,
    sprinting: false,
    selectedSlot: 0,
    ackCommandSeq: 13,
    session: { tokenFp: id },
    hunger: 16,
    netTiming: {},
    appliedTicks: [{}],
    queueSkippedRanges: [{ fromCommandSeq: 1, toCommandSeq: 2 }],
    queueSkippedOverflow: { fromCommandSeq: 7, toCommandSeq: 9 },
  };
  return {
    id,
    packets,
    fields,
    controller: { position },
    dimension: 'overworld',
    viewRadius: 1,
    appearance: DEFAULT_PLAYER_APPEARANCE,
    gamemode: 'survival',
    snapshot: () => ({ ...fields, ...position }),
    commandQueue: { clearNotifiedSkips() {} },
    sink: {
      stateStream: stream ? 1 : undefined,
      sendEncoded(s: string) {
        packets.push(JSON.parse(s));
      },
    },
  };
}
import {createHash} from 'node:crypto'
const results=[]
for (const n of [100,300]){
 const frames=[]
 const a=Array.from({length:n},(_,i)=>{
 const p=actor('Проверка🍀'+i,i%16)
 Object.assign(p.sink,{poseCodec:1,sendFrame:(data:Uint8Array)=>{frames[i]=data}})
 return p
 })
 const bytes=createHash('sha256')
 let total=0,cpu=0,ms=0
 for(let tick=1;tick<=210;tick++){
   for(let i=0;i<n;i++) {
     const p=a[i]
     p.controller.position.z=3*Math.sin((tick+i)*.05)
     p.fields.yaw=Math.PI*(i+tick)*.01
     p.fields.appliedTicks=[{tick,seq:tick,dt:.05}]
     p.fields.ackCommandSeq=tick
     p.fields.presentation={swingSeq:Math.floor((i+tick)/5),hurtSeq:Math.floor((i+tick)/40)}
   }
   const clock={physicsTps:20,snapGen:19,snapSent:20,droppedTicks:0,elapsedMs:50.33,accumulatorMs:1.021,physicsTicksThisLoop:1,latenessMs:2.141,callbackMs:1.231,eldMean:1.2345,eldP95:2,eldP99:4,eldMax:9,tickWallMs:7.1234,entities:150,blockChanges:0,chunkSends:14,chunkGens:4,inputGapMs:58,inputPackets:3}
   const start=performance.now(),u=process.cpuUsage()
   replicatePlayers(a,{type:'player_state',tick,physicsTicks:1,tickClock:clock})
   const delta=process.cpuUsage(u)
   if(tick>50){cpu+=delta.user+delta.system;ms+=performance.now()-start}
   if(tick<=3||tick%10===0)for(const f of frames){bytes.update(f);total+=f.length}
 }
 results.push({n,ms,cpuMs:cpu/1000,samples:160,bytes:total,digest:bytes.digest('hex')})
}
console.log(JSON.stringify(results))
