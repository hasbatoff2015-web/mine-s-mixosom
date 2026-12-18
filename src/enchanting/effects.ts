import { miningProgressPerTick, miningToolFromItemId } from '../blocks/mining';
import type { BlockDefinition } from '../blocks/types';
import type { ItemMetadata, ItemStack } from '../inventory/types';
import { getItemEnchantment, hasEnchantment } from './metadata';
import {
  EFFICIENCY_MULTIPLIER,
  FIRE_ASPECT_TICKS,
  PROTECTION_PER_PIECE,
  SHARPNESS_MULTIPLIER,
} from './types';

type ArmorReader = {
  getSlot(ref: { readonly section: 'armor'; readonly slot: 'head' | 'chest' | 'legs' | 'feet' }): {
    readonly metadata?: ItemMetadata;
  } | null;
};

const ARMOR_SLOTS = ['head', 'chest', 'legs', 'feet'] as const;

function armorStacks(armor: unknown): readonly ({ readonly metadata?: ItemMetadata } | null | undefined)[] {
  if (!armor || typeof armor !== 'object' || !('getSlot' in armor)) return [];
  const reader = armor as ArmorReader;
  return ARMOR_SLOTS.map((slot) => reader.getSlot({ section: 'armor', slot }));
}

export function enchantedMeleeDamage(damage: number, stack: ItemStack | null | undefined): number {
  if (!hasEnchantment(stack, 'sharpness')) return damage;
  return damage * SHARPNESS_MULTIPLIER;
}

export function fireAspectIgniteTicks(stack: ItemStack | null | undefined): number {
  return hasEnchantment(stack, 'fire_aspect') ? FIRE_ASPECT_TICKS : 0;
}

export function miningProgressForStack(definition: BlockDefinition, stack: ItemStack | null | undefined): number {
  const scale = hasEnchantment(stack, 'efficiency') ? EFFICIENCY_MULTIPLIER : 1;
  return miningProgressPerTick(definition, miningToolFromItemId(stack?.itemId), scale);
}

export function toolHasMagnetism(stack: ItemStack | null | undefined): boolean {
  return hasEnchantment(stack, 'magnetism');
}

/** Extra multiplier applied after ordinary armor points. 1 means no change. */
export function protectionDamageMultiplier(armor: unknown): number {
  let pieces = 0;
  for (const stack of armorStacks(armor)) {
    if (hasEnchantment(stack, 'protection')) pieces += 1;
  }
  return 1 - PROTECTION_PER_PIECE * Math.min(4, pieces);
}

/** Any worn fireproofing piece. Does not look at the fire resistance potion. */
export function armorHasFireproofing(armor: unknown): boolean {
  return armorStacks(armor).some((stack) => hasEnchantment(stack, 'fireproofing'));
}

export function stackIsEnchanted(stack: ItemStack | null | undefined): boolean {
  return getItemEnchantment(stack) !== undefined;
}
