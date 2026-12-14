import {VoxelWorld} from './src/world/World'
import {BlockId} from './src/blocks'
import {createHash} from 'node:crypto'
const cases=[]
for(const seed of ['warmup','alpha','sky']){
 const world=new VoxelWorld(seed);
 world.indexLightColumns=process.env.INDEX==='1';
 for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++)world.ensureChunkLighting(world.getChunk(x,z,true)!)
 const digests=[],times=[];
 for(let i=0;i<120;i++){
  const n=i>>1;
  const x=[-1,0,15,16,7,10][n%6],z=[0,15,16,7,-1][n%5],y=[101,75,31,255,90,54,104][n%7]
  const block=i%2?BlockId.Air:[BlockId.Dirt,BlockId.Torch,BlockId.Glass,BlockId.Stone][n%4]
  if(block===undefined)throw Error('block')
  const t=performance.now();world.setBlock(x,y,z,block);times.push(performance.now()-t);
  const digest=createHash('sha256');
  for(const c of world.chunks.values()){
    digest.update(c.skyLight);digest.update(c.blockLight);digest.update(new Uint8Array(c.skyStoredHeights.buffer));digest.update(new Uint8Array(c.skyFilterHeights.buffer));
    digest.update(JSON.stringify([c.lightVersion,c.blockLightTop,c.skyReady,c.lightingReady]));
  }
  digests.push(digest.digest('hex'))
 }
 cases.push({seed,times,digests})
}
console.log(JSON.stringify(cases))
