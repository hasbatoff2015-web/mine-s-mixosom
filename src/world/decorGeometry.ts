import { decorOf } from '../blocks/decor';
import { type BlockRenderState, type HorizontalFacing } from '../blocks/types';
import type { BlockNeighborView, LocalBox } from './blockGeometry';

export interface DecorBox extends LocalBox { texture:string }
const turns = {south:0, west:1, north:2, east:3};
function rotate(x:number,z:number,facing:HorizontalFacing) {
  for(let i=0;i<turns[facing];i++) [x,z]=[-z,x];
  return [x,z] as const;
}

/** One 16-unit model for chunk meshes, held/GUI previews, raycasts and collision.
 * Local +Z is the front. Connectivity is evaluated only on demand. */
export function decorBoxes(id:number, state?:BlockRenderState, world?:BlockNeighborView, x=0,y=0,z=0):DecorBox[] {
  const entry=decorOf(id);
  if(!entry) return [];
  const {kind,texture}=entry;
  const facing=state?.facing ?? 'south';
  const boxes:DecorBox[]=[];
  function box(x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,t=texture) {
    const [a,b]=rotate(x0-8,z0-8,facing), [c,d]=rotate(x1-8,z1-8,facing);
    boxes.push({minX:(8+Math.min(a,c))/16,minY:y0/16,minZ:(8+Math.min(b,d))/16,
      maxX:(8+Math.max(a,c))/16,maxY:y1/16,maxZ:(8+Math.max(b,d))/16, texture:'block/'+t});
  }
  function joins(i:number,j:number,dy=0) {
    const [dx,dz]=rotate(i,j,facing);
    return world?.getBlock(x+dx,y+dy,z+dz,false)===id &&
      (kind==='table'||(world.getBlockState?.(x+dx,y+dy,z+dz)?.facing??'south')===facing);
  }
  const oak='oak_planks', dark='spruce_planks', gold='gold_block', iron='iron_block';
  switch(kind) {
    case 'candle':
      box(5,0,6,11,1,12,gold); box(6.5,1,7.5,9.5,8,10.5);
      box(7.5,8,8.5,8.5,9,9.5,'black_wool');
      break;
    case 'fireplace':
      box(0,0,0,16,2,16); box(0,2,0,16,12,3,'obsidian');
      for(const i of [0,13]) box(i,2,3,i+3,12,14,'bricks');
      box(0,12,0,16,14,14); box(0,14,0,16,16,16,'stone');
      box(3,2,6,13,5,9,'oak_log'); box(3,2,9,13,4,12,'spruce_log');
      for(const i of [4,7.5,11]) box(i,2,12,i+1,5,13,iron);
      break;
    case 'campfire':
      for(const i of [2,10]){
        box(1,0,i,15,3,i+4); box(i,3,1,i+4,6,15,'spruce_log');
      }
      box(6,1,5,10,5,11,'black_wool');
      break;
    case 'crystal_lamp':
      box(2,0,2,14,2,14,'obsidian'); box(3,2,3,13,3,13,gold);
      box(4,3,4,12,4,12,'mythril_ore');
      for(const i of [3,11]) for(const j of [3,11]) box(i,3,j,i+2,7,j+2,iron);
      if(!world || !entry.light) {
        box(6,5,6,10,10,10,entry.light?texture:'blue_wool');
        box(7,4,7,9,11,9,entry.light?texture:'cyan_wool');
      }
      break;
    case 'carpet': box(0,0,0,16,1,16); break;
    case 'table':
      box(0,13,0,16,16,16);
      for(const i of [-1,1]) for(const j of [-1,1]) {
        if(joins(i,0)||joins(0,j)) continue;
        const px=i===1?12:1,pz=j===1?12:1;
        box(px,0,pz,px+3,13,pz+3);
        box(px-.5,10,pz-.5,px+3.5,12,pz+3.5,dark);
      }
      break;
    case 'chair':
      box(2,6,2,14,8,14);
      for(const i of [2,12]) {
        box(i,0,2,i+2,6,4); box(i,0,12,i+2,6,14);
        box(i,8,2,i+2,16,4);
        box(i+.5,2,4,i+1.5,3,12);
      }
      box(4,13,2,12,16,4); box(7,8,2,9,13,4);
      break;
    case 'bench':
      for(const p of [2,6,10]) box(0,6,p,16,8,p+3.75);
      box(0,3,7,16,5,9,dark);
      for(const i of [1,12]) if(!joins(i===1?-1:1,0)) {
        box(i,0,3,i+3,6,13); box(i,8,3,i+3,13,5);
      }
      box(0,10,1,16,13,3);
      break;
    case 'sofa': {
      const l=joins(-1,0)?0:3,r=joins(1,0)?16:13;
      box(1,0,2,15,2,14,dark);
      box(0,2,1,16,5,15); box(l,5,5,r,8,15.5);
      box(0,5,.5,16,14,5); box(0,14,1,16,15,4);
      for(const i of [0,13]) if(i===0?l:r<16) {
        box(i,5,5,i+3,10,15); box(i,10,5,i+3,11,14);
      }
      break;
    }
    case 'throne':
      box(1,0,1,15,2,15); box(2,2,2,14,5,14);
      box(1,5,1,15,6,15,gold); box(3,6,4,13,8,14,'red_wool');
      box(2,6,1,14,15,3); box(3,8,3,13,15,4,'red_wool');
      box(3,15,1,13,16,4,gold);
      for(const i of [1,13]) {
        box(i,6,1,i+2,16,4,gold); box(i,6,11,i+2,10,14);
        box(i,10,4,i+2,11,15,gold);
      }
      break;
  }
  return boxes;
}
