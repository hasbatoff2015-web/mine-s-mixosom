import {getItemEnchantment} from '../enchanting/metadata';
import {tryGetItemDefinition} from '../items';
import {decorOf, pottable} from '../blocks/decor';
import type {UseSimulationContext} from './useInteraction';
import type {VoxelHit} from '../world/World';

/** Synchronous server/SP transaction. The chest slots own the stacks. Only a
 * compact, non-authoritative projection goes into public block state. */
export function useDecorContents(ctx:UseSimulationContext,hit:VoxelHit){
  const entry=decorOf(hit.block);
  if(!entry?.display)return false;
  if(ctx.gamemode==='spectator')return true;
  const {x,y,z}=hit;
  const stack=ctx.inventory.getSlot(ctx.selectedSlot);
  const item=stack && tryGetItemDefinition(stack.itemId);
  let index=0;
  if(stack && !pottable(stack.itemId))return true;
  const slots=ctx.world.getChest(x,y,z).slots;
  const old=slots[index]??null;
  if(!stack&&!old)return true;
  if(stack && old && stack.count>1)return true;
  ctx.inventory.setSlot(ctx.selectedSlot,stack && stack.count>1 ? {...stack,count:stack.count-1}:old);
  slots[index]=stack?{...stack,count:1}:null;
  ctx.world.bumpContainerRevision('chest',x,y,z);
  ctx.world.setBlockState(x,y,z,{...ctx.world.getBlockState(x,y,z),
    display:slots.slice(0,4).map(s=>s?(getItemEnchantment(s)?'*':'')+s.itemId:'')});
  ctx.effects?.onInventoryChanged?.();
  ctx.effects?.swing?.();
  return true;
}
