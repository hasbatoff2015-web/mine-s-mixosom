import { getBlockDefinition } from '../blocks';
import { tryGetItemDefinition } from './registry';

export const AUCTION_CATEGORY_IDS = [
  'all',
  'blocks',
  'resources',
  'gear',
  'tools',
  'food',
  'potions',
  'decor',
] as const;

export type AuctionCategoryId = (typeof AUCTION_CATEGORY_IDS)[number];

export interface AuctionCategoryInfo {
  readonly id: AuctionCategoryId;
  readonly label: string;
  readonly iconItemId: string;
}

export const AUCTION_CATEGORIES: readonly AuctionCategoryInfo[] = [
  { id: 'all', label: 'Все предметы', iconItemId: 'chest' },
  { id: 'blocks', label: 'Блоки', iconItemId: 'stone' },
  { id: 'resources', label: 'Ресурсы', iconItemId: 'diamond' },
  { id: 'gear', label: 'Оружие и броня', iconItemId: 'iron_sword' },
  { id: 'tools', label: 'Инструменты', iconItemId: 'iron_pickaxe' },
  { id: 'food', label: 'Еда и ферма', iconItemId: 'bread' },
  { id: 'potions', label: 'Зелья', iconItemId: 'potion_regeneration' },
  { id: 'decor', label: 'Декор', iconItemId: 'white_wool' },
];

const FARM_IDS = new Set([
  'wheat', 'wheat_seeds', 'carrot', 'potato', 'beetroot', 'beetroot_seeds',
  'melon_seeds', 'pumpkin_seeds', 'bone_meal', 'sugar_cane', 'cactus', 'egg',
]);

export function isAuctionCategoryId(value: string | undefined): value is AuctionCategoryId {
  return (AUCTION_CATEGORY_IDS as readonly string[]).includes(value ?? '');
}

/**
 * Every known item lands in exactly one category besides «Все предметы».
 * An id the registry does not know yet stays visible under «Ресурсы» and «Все предметы».
 */
export function auctionCategoryOf(itemId: string): Exclude<AuctionCategoryId, 'all'> {
  if (itemId.startsWith('potion_')) return 'potions';
  if (itemId.startsWith('painting_') || itemId === 'announcement_board') return 'decor';
  const definition = tryGetItemDefinition(itemId);
  if (!definition) return 'resources';
  if (definition.kind === 'weapon' || definition.kind === 'armor') return 'gear';
  if (definition.kind === 'tool') return 'tools';
  if (definition.kind === 'food' || FARM_IDS.has(itemId)) return 'food';
  if (definition.tags?.some((tag) => tag === 'flower' || tag === 'wool' || tag === 'decor')) return 'decor';
  if (definition.kind === 'block') {
    const block = getBlockDefinition(definition.blockId);
    if (block.category === 'decoration') return 'decor';
    return 'blocks';
  }
  return 'resources';
}

export function auctionSorts() {
  return [
    { id: 'newest', label: 'Сначала новые' },
    { id: 'oldest', label: 'Сначала старые' },
    { id: 'price_asc', label: 'Сначала дешёвые' },
    { id: 'price_desc', label: 'Сначала дорогие' },
  ] as const;
}

export type AuctionSortId = ReturnType<typeof auctionSorts>[number]['id'];

export function isAuctionSortId(value: string | undefined): value is AuctionSortId {
  return value === 'newest' || value === 'oldest' || value === 'price_asc' || value === 'price_desc';
}

export function auctionUnitPrice(price: number, count: number): number {
  const units = Math.max(1, Math.floor(count));
  return price / units;
}

/**
 * Per-item display only. The lot total stays an integer coin amount.
 * 100 coins for 64 items is 1,56, not 1 and not 2.
 */
export function formatAuctionUnitPrice(price: number, count: number): string {
  const unit = auctionUnitPrice(price, count);
  if (!Number.isFinite(unit) || unit < 0) return '0';
  const rounded = Math.round(unit * 100) / 100;
  const [whole, frac] = rounded.toFixed(2).split('.');
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  if (!frac || frac === '00') return grouped;
  return `${grouped},${frac.endsWith('0') ? frac[0] : frac}`;
}
