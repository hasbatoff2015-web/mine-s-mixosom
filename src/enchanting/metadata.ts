import { getItemDefinition, isSwordItem, ItemId } from '../items';
import type { ItemMetadata, ItemStack } from '../inventory/types';
import {
  ENCHANTMENT_COSTS,
  ENCHANTMENT_OFFERS,
  type EnchantableCategory,
  type EnchantmentCost,
  type EnchantmentId,
  isEnchantmentId,
} from './types';

const METADATA_KEY = 'enchantment';

export function readEnchantmentId(metadata: ItemMetadata | undefined): EnchantmentId | undefined {
  const value = metadata?.[METADATA_KEY];
  return isEnchantmentId(value) ? value : undefined;
}

/** The one enchantment on this stack, or undefined when the item is plain. */
export function getItemEnchantment(
  stack: { readonly metadata?: ItemMetadata } | null | undefined,
): EnchantmentId | undefined {
  if (!stack) return undefined;
  return readEnchantmentId(stack.metadata);
}

export function hasEnchantment(
  stack: { readonly metadata?: ItemMetadata } | null | undefined,
  enchantmentId: EnchantmentId,
): boolean {
  return getItemEnchantment(stack) === enchantmentId;
}

/**
 * Swords, ordinary tools, and armor. God Sword stays out so its lethal
 * behavior is not mixed with a second combat rule.
 */
export function getEnchantableCategory(stack: ItemStack | null | undefined): EnchantableCategory | undefined {
  if (!stack || stack.count !== 1) return undefined;
  if (stack.itemId === ItemId.GodSword) return undefined;
  let definition;
  try {
    definition = getItemDefinition(stack.itemId);
  } catch {
    return undefined;
  }
  if (isSwordItem(definition)) return 'sword';
  if (definition.kind === 'tool') return 'tool';
  if (definition.kind === 'armor') return 'armor';
  return undefined;
}

/** True only for a plain item whose category has offers. An enchanted item stays false forever. */
export function canEnchantItem(stack: ItemStack | null | undefined): boolean {
  if (!stack || getItemEnchantment(stack) !== undefined) return false;
  return getEnchantableCategory(stack) !== undefined;
}

export function offersForCategory(category: EnchantableCategory): readonly [EnchantmentId, EnchantmentId, EnchantmentId] {
  return ENCHANTMENT_OFFERS[category];
}

export function enchantmentOfferIndex(category: EnchantableCategory, enchantmentId: EnchantmentId): number {
  return offersForCategory(category).indexOf(enchantmentId);
}

/** Server-owned price. Unknown or off-category ids have no price. */
export function enchantmentCost(category: EnchantableCategory, enchantmentId: EnchantmentId): EnchantmentCost | undefined {
  const index = enchantmentOfferIndex(category, enchantmentId);
  if (index < 0) return undefined;
  return ENCHANTMENT_COSTS[index];
}

/**
 * Rejects a metadata enchantment that is not a single known id for this item.
 * Missing enchantment is valid. Call this before durability bounds.
 */
export function assertEnchantmentMetadata(stack: ItemStack): void {
  if (stack.metadata === undefined || !Object.prototype.hasOwnProperty.call(stack.metadata, METADATA_KEY)) return;
  const value = stack.metadata[METADATA_KEY];
  if (!isEnchantmentId(value)) {
    throw new TypeError(`Unknown enchantment on ${stack.itemId}`);
  }
  const category = getEnchantableCategory({ ...stack, metadata: undefined });
  if (!category || enchantmentOfferIndex(category, value) < 0) {
    throw new TypeError(`${stack.itemId} cannot carry enchantment ${value}`);
  }
}

export function metadataWithEnchantment(metadata: ItemMetadata | undefined, enchantmentId: EnchantmentId): ItemMetadata {
  return { ...metadata, [METADATA_KEY]: enchantmentId };
}
