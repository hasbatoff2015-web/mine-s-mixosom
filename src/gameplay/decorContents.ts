import { getItemEnchantment } from '../enchanting/metadata';
import { tryGetItemDefinition } from '../items';
import { decorOf, pottable } from '../blocks/decor';
import type { UseSimulationContext } from './useInteraction';
import type { VoxelHit } from '../world/World';

/** Synchronous server/SP transaction. The chest slots own the stacks. Only a
 * compact, non-authoritative projection goes into public block state. */
export function useDecorContents(ctx: UseSimulationContext, hit: VoxelHit) {
  const entry = decorOf(hit.block);
  if (!entry?.display) return false;
  if (ctx.gamemode === 'spectator') return true;
  const { x, z } = hit;
  const y = entry.tall && ctx.world.getBlockState(x, hit.y, z)?.half === 'upper' ? hit.y - 1 : hit.y;
  if (ctx.world.getBlock(x, y, z, false) !== hit.block) return true;
  const stack = ctx.inventory.getSlot(ctx.selectedSlot);
  const item = stack && tryGetItemDefinition(stack.itemId);
  let index = 0;
  if (entry.kind === 'armor_stand') {
    if (stack && item?.kind !== 'armor') return true;
    const h = hit.point.y - y;
    index =
      item?.kind === 'armor'
        ? ['head', 'chest', 'legs', 'feet'].indexOf(item.slot)
        : h > 1.41
          ? 0
          : h > 0.88
            ? 1
            : h > 0.43
              ? 2
              : 3;
  } else if (entry.kind === 'tool_rack') {
    if (stack && item?.kind !== 'weapon' && item?.kind !== 'tool') return true;
  } else if (stack && !pottable(stack.itemId)) return true;
  const slots = ctx.world.getChest(x, y, z).slots;
  const old = slots[index] ?? null;
  if (!stack && !old) return true;
  if (stack && old && stack.count > 1) return true;
  ctx.inventory.setSlot(ctx.selectedSlot, stack && stack.count > 1 ? { ...stack, count: stack.count - 1 } : old);
  slots[index] = stack ? { ...stack, count: 1 } : null;
  ctx.world.bumpContainerRevision('chest', x, y, z);
  ctx.world.setBlockState(x, y, z, {
    ...ctx.world.getBlockState(x, y, z),
    display: slots.slice(0, 4).map((s) => (s ? (getItemEnchantment(s) ? '*' : '') + s.itemId : '')),
  });
  ctx.effects?.onInventoryChanged?.();
  ctx.effects?.swing?.();
  return true;
}
