import { Inventory } from '../inventory/inventory';
import { createItemStack } from '../inventory/stack';
import type { ItemStack } from '../inventory/types';
import type { GameMode } from '../save/types';
import { ItemId } from '../items';
import {
  canEnchantItem,
  enchantmentCost,
  getEnchantableCategory,
  getItemEnchantment,
  metadataWithEnchantment,
} from './metadata';
import { effectiveMaxDurability, scaleRemainingDurability } from './durability';
import { DURABILITY_MULTIPLIER, isEnchantmentId, type EnchantmentCost, type EnchantmentId } from './types';

export type EnchantRejectReason =
  | 'window'
  | 'spectator'
  | 'empty'
  | 'category'
  | 'enchanted'
  | 'offer'
  | 'resources'
  | 'rejected';

export interface EnchantTransactionResult {
  readonly ok: boolean;
  readonly reason?: EnchantRejectReason;
  readonly cost?: EnchantmentCost;
  readonly enchantmentId?: EnchantmentId;
}

export function countStorageItem(inventory: Inventory, itemId: string): number {
  let count = 0;
  for (let index = 0; index < Inventory.SLOT_COUNT; index += 1) {
    const stack = inventory.getSlot(index);
    if (stack?.itemId === itemId) count += stack.count;
  }
  return count;
}

function consumeStorageItem(inventory: Inventory, itemId: string, count: number): void {
  let remaining = count;
  for (let index = Inventory.SLOT_COUNT - 1; index >= 0 && remaining > 0; index -= 1) {
    const stack = inventory.getSlot(index);
    if (stack?.itemId !== itemId) continue;
    const removed = Math.min(stack.count, remaining);
    const nextCount = stack.count - removed;
    inventory.setSlot(index, nextCount === 0 ? null : { ...stack, count: nextCount });
    remaining -= removed;
  }
  if (remaining !== 0) throw new Error(`Enchantment payment for ${itemId} was short after the check`);
}

/**
 * Durability enchantment keeps the remaining-HP ratio. An omitted `durability`
 * stays omitted, which still means the item is fully intact at the new maximum.
 * Every other enchantment copies the field unchanged.
 */
function durabilityAfterEnchantment(stack: ItemStack, enchantmentId: EnchantmentId): number | undefined {
  if (enchantmentId !== 'durability' || stack.durability === undefined) return stack.durability;
  const oldMaximum = effectiveMaxDurability(stack);
  if (oldMaximum === undefined) return stack.durability;
  const newMaximum = Math.round(oldMaximum * DURABILITY_MULTIPLIER);
  return scaleRemainingDurability(stack.durability, oldMaximum, newMaximum);
}

/**
 * Pays from the 36 storage slots only, then writes one enchantment onto the
 * input stack. A failure returns before either side changes.
 */
export function applyEnchantmentToInput(input: {
  readonly inventory: Inventory;
  readonly inputStack: ItemStack | null;
  readonly enchantmentId: string | undefined;
  readonly gamemode: GameMode;
  readonly windowKind: string;
}): EnchantTransactionResult & { readonly stack?: ItemStack } {
  if (input.windowKind !== 'enchanting-table') return { ok: false, reason: 'window' };
  if (input.gamemode === 'spectator') return { ok: false, reason: 'spectator' };
  const stack = input.inputStack;
  if (!stack) return { ok: false, reason: 'empty' };
  if (getItemEnchantment(stack)) return { ok: false, reason: 'enchanted' };
  const category = getEnchantableCategory(stack);
  if (!category || !canEnchantItem(stack)) return { ok: false, reason: 'category' };
  if (!isEnchantmentId(input.enchantmentId)) return { ok: false, reason: 'offer' };
  const cost = enchantmentCost(category, input.enchantmentId);
  if (!cost) return { ok: false, reason: 'offer' };
  if (countStorageItem(input.inventory, ItemId.EnchantmentShard) < cost.shards
    || countStorageItem(input.inventory, ItemId.EnchantmentFlower) < cost.flowers) {
    return { ok: false, reason: 'resources', cost, enchantmentId: input.enchantmentId };
  }
  let enchanted: ItemStack;
  try {
    const durability = durabilityAfterEnchantment(stack, input.enchantmentId);
    enchanted = createItemStack(stack.itemId, stack.count, {
      ...(durability === undefined ? {} : { durability }),
      metadata: metadataWithEnchantment(stack.metadata, input.enchantmentId),
    });
  } catch {
    return { ok: false, reason: 'rejected', cost, enchantmentId: input.enchantmentId };
  }
  const copy = input.inventory.clone();
  try {
    consumeStorageItem(copy, ItemId.EnchantmentShard, cost.shards);
    consumeStorageItem(copy, ItemId.EnchantmentFlower, cost.flowers);
  } catch {
    return { ok: false, reason: 'resources', cost, enchantmentId: input.enchantmentId };
  }
  input.inventory.restore(copy.serialize());
  return { ok: true, stack: enchanted, cost, enchantmentId: input.enchantmentId };
}
