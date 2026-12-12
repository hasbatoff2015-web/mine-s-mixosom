import type { Inventory } from '../inventory/inventory';
import type { ItemStack } from '../inventory/types';
import type { GameMode } from '../save/types';
import { ItemId } from '../items';
import {
  enchantmentCost,
  getEnchantableCategory,
  getItemEnchantment,
  offersForCategory,
} from './metadata';
import { countStorageItem } from './transaction';
import { ENCHANTMENT_COSTS, type EnchantmentId } from './types';

export const ENCHANTMENT_COPY: Readonly<Record<EnchantmentId, { readonly name: string; readonly description: string }>> = Object.freeze({
  durability: Object.freeze({ name: 'Прочность', description: 'Максимальная прочность +50%' }),
  sharpness: Object.freeze({ name: 'Острота', description: 'Урон меча +20%' }),
  fire_aspect: Object.freeze({ name: 'Заговор огня', description: 'Поджигает цель на 5 секунд' }),
  magnetism: Object.freeze({ name: 'Магнетизм', description: 'Добыча сразу попадает в инвентарь' }),
  efficiency: Object.freeze({ name: 'Эффективность', description: 'Скорость добычи +70%' }),
  protection: Object.freeze({ name: 'Защита', description: '−4% урона за каждую надетую часть' }),
  fireproofing: Object.freeze({ name: 'Огнеупорность', description: 'Нет урона от огня. Лава обжигает' }),
});

export interface EnchantOfferView {
  readonly id: EnchantmentId;
  readonly name: string;
  readonly description: string;
  readonly shards: number;
  readonly flowers: number;
  readonly selected: boolean;
}

export interface EnchantPanelView {
  readonly offers: readonly EnchantOfferView[];
  readonly selectedId?: EnchantmentId;
  readonly preview?: ItemStack;
  readonly shardCost: number;
  readonly flowerCost: number;
  readonly shardsShort: boolean;
  readonly flowersShort: boolean;
  readonly canConfirm: boolean;
  readonly alreadyEnchanted: boolean;
  readonly unsupported: boolean;
  readonly message?: string;
}

export function enchantmentDisplayName(id: EnchantmentId): string {
  return ENCHANTMENT_COPY[id].name;
}

/** First letter only. The rest of the display name stays as written. */
export function enchantmentTooltipHint(id: EnchantmentId): string {
  const name = enchantmentDisplayName(id);
  if (name.length === 0) return name;
  return name.charAt(0).toLocaleUpperCase('ru-RU') + name.slice(1);
}

export function enchantPanelView(input: {
  readonly stack: ItemStack | null;
  readonly inventory: Inventory;
  readonly selectedIndex: number | null;
  readonly gamemode: GameMode;
}): EnchantPanelView {
  const existing = getItemEnchantment(input.stack);
  const category = input.stack ? getEnchantableCategory({ ...input.stack, metadata: undefined }) : undefined;
  const alreadyEnchanted = existing !== undefined;
  const unsupported = Boolean(input.stack) && !category;
  const offerIds: readonly EnchantmentId[] = category ? offersForCategory(category) : [];
  const lockedIndex = existing ? offerIds.indexOf(existing) : -1;
  const selectedIndex = alreadyEnchanted
    ? (lockedIndex >= 0 ? lockedIndex : null)
    : input.selectedIndex !== null
      && input.selectedIndex >= 0
      && input.selectedIndex < offerIds.length
      ? input.selectedIndex
      : null;
  const selectedId = selectedIndex === null ? undefined : offerIds[selectedIndex];
  const offers = offerIds.map((id, index) => {
    const cost = ENCHANTMENT_COSTS[index]!;
    const copy = ENCHANTMENT_COPY[id];
    return {
      id,
      name: copy.name,
      description: copy.description,
      shards: cost.shards,
      flowers: cost.flowers,
      selected: index === selectedIndex,
    };
  });
  const selectedCost = selectedId && category ? enchantmentCost(category, selectedId) : undefined;
  const shardCost = selectedCost?.shards ?? 0;
  const flowerCost = selectedCost?.flowers ?? 0;
  const storedShards = countStorageItem(input.inventory, ItemId.EnchantmentShard);
  const storedFlowers = countStorageItem(input.inventory, ItemId.EnchantmentFlower);
  const shardsShort = Boolean(selectedCost) && storedShards < shardCost;
  const flowersShort = Boolean(selectedCost) && storedFlowers < flowerCost;
  const preview = input.stack && selectedId
    ? {
      ...input.stack,
      metadata: { ...input.stack.metadata, enchantment: selectedId },
    }
    : input.stack ?? undefined;
  let message: string | undefined;
  if (alreadyEnchanted && existing) message = 'Этот предмет уже зачарован';
  else if (unsupported) message = 'Этот предмет нельзя зачаровать';
  const canConfirm = Boolean(
    input.stack
    && selectedId
    && selectedCost
    && !alreadyEnchanted
    && !unsupported
    && input.gamemode !== 'spectator'
    && !shardsShort
    && !flowersShort,
  );
  return {
    offers,
    ...(selectedId ? { selectedId } : {}),
    ...(preview ? { preview } : {}),
    shardCost,
    flowerCost,
    shardsShort,
    flowersShort,
    canConfirm,
    alreadyEnchanted,
    unsupported,
    ...(message ? { message } : {}),
  };
}
