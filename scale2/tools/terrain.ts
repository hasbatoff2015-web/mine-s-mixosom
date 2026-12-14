import {Chunk} from './src/world/Chunk';
import {TerrainGenerator} from './src/world/Generator';
import {createHash} from 'node:crypto';
const out=[];
for(const seed of ['warmup','alpha','sky','rivers']){
 const g=new TerrainGenerator(seed);
 const t=performance.now(),u=process.cpuUsage(),hash=createHash('sha256');
 for(let i=0;i<100;i++){
   const c=new Chunk((i%10-5)*3,(Math.floor(i/10)-5)*7);
   g.generate(c);
   hash.update(new Uint8Array(c.blocks.buffer));hash.update(c.surfaceHeights);hash.update(c.biomeCodes);
 }
 out.push({seed,ms:performance.now()-t,cpu:process.cpuUsage(u),digest:hash.digest('hex')});
}
console.log(JSON.stringify(out))
