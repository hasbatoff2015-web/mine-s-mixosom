/** One enchantment per item. The id is a single metadata string, never a list. */
export const ENCHANTMENT_IDS = [
  'durability',
  'sharpness',
  'fire_aspect',
  'magnetism',
  'efficiency',
  'protection',
  'fireproofing',
] as const;

export type EnchantmentId = (typeof ENCHANTMENT_IDS)[number];

export type EnchantableCategory = 'sword' | 'tool' | 'armor';

/** Fixed offer order. Index 0 is the cheapest. */
export const ENCHANTMENT_OFFERS: Readonly<Record<EnchantableCategory, readonly [EnchantmentId, EnchantmentId, EnchantmentId]>> = Object.freeze({
  sword: ['durability', 'sharpness', 'fire_aspect'],
  tool: ['durability', 'magnetism', 'efficiency'],
  armor: ['durability', 'protection', 'fireproofing'],
});

export interface EnchantmentCost {
  readonly shards: number;
  readonly flowers: number;
}

export const ENCHANTMENT_COSTS: readonly [EnchantmentCost, EnchantmentCost, EnchantmentCost] = Object.freeze([
  Object.freeze({ shards: 5, flowers: 3 }),
  Object.freeze({ shards: 10, flowers: 5 }),
  Object.freeze({ shards: 15, flowers: 7 }),
]);

export const DURABILITY_MULTIPLIER = 1.5;
export const SHARPNESS_MULTIPLIER = 1.2;
export const EFFICIENCY_MULTIPLIER = 1.7;
export const PROTECTION_PER_PIECE = 0.04;
export const FIRE_ASPECT_TICKS = 100;

export function isEnchantmentId(value: unknown): value is EnchantmentId {
  return typeof value === 'string' && (ENCHANTMENT_IDS as readonly string[]).includes(value);
}
