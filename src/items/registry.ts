import {isTrophy} from '../blocks/decor';
import { BLOCKS, BlockId, type BlockDefinition } from '../blocks';
import { requiredDisplayName, itemDescriptionFor, itemSpecialHintFor } from '../i18n';
import { blockItemIconTexture } from '../blocks/placement';
import {
  COLLECTIBLE_PAINTING_IDS,
  collectiblePaintingTag,
  collectiblePaintingTexture,
} from './collectiblePaintings';
import {
  ItemId,
  type ArmorItemDefinition,
  type ArmorSlot,
  type BaseItemDefinition,
  type FoodItemDefinition,
  type ItemDefinition,
  type ItemTier,
  type ItemToolType,
  type ResourceItemDefinition,
  type ToolItemDefinition,
  type WeaponItemDefinition,
} from './types';

/** Invisibility potion: 3 minutes at 20 TPS. */
export const POTION_INVISIBILITY_DURATION_TICKS = 3600;
/** Regeneration potion: 1 minute at 20 TPS. Golden apple regen stays separate. */
export const POTION_REGENERATION_DURATION_TICKS = 1200;
/** Repair potion restores this fraction of each item's maximum durability. */
export const REPAIR_POTION_RESTORE_FRACTION = 0.5;
/** @deprecated Same value as `REPAIR_POTION_RESTORE_FRACTION`; kept for existing imports. */
export const REPAIR_POTION_LOST_FRACTION = REPAIR_POTION_RESTORE_FRACTION;

type ResourceOptions = Partial<Pick<BaseItemDefinition, 'maxStack' | 'tags' | 'placesBlockId'>> & {
  readonly durability?: number;
};

function itemTooltipFields(id: string): Pick<BaseItemDefinition, 'description' | 'specialHint'> {
  const description = itemDescriptionFor(id);
  const specialHint = itemSpecialHintFor(id);
  return {
    ...(description === undefined ? {} : { description }),
    ...(specialHint === undefined ? {} : { specialHint }),
  };
}

function blockTags(definition: BlockDefinition): readonly string[] {
  const tags = ['block'];
  if (definition.key.endsWith('_log')) tags.push('log');
  if (definition.key.endsWith('_planks')) tags.push('planks');
  if (definition.key.endsWith('_wool')) tags.push('wool');
  if (definition.key.endsWith('_slab')) tags.push('slab');
  if (definition.key.endsWith('_stairs')) tags.push('stairs');
  if (definition.key.endsWith('_fence')) tags.push('fence');
  return Object.freeze(tags);
}

const blockItems: ItemDefinition[] = BLOCKS
  .filter((definition) => definition.hasItem !== false)
  .map((definition) => Object.freeze({
    id: definition.key,
    name: definition.name,
    kind: 'block' as const,
    maxStack: 64 as const,
    texture: blockItemIconTexture(definition.textures, definition.key, definition.renderShape),
    blockId: definition.id,
    placesBlockId: definition.id,
    tags: blockTags(definition),
    ...(definition.hiddenFromGameplay === true ? { hiddenFromGameplay: true } : {}),
    ...itemTooltipFields(definition.key),
  }));

function resource(id: string, options: ResourceOptions = {}): ResourceItemDefinition {
  return Object.freeze({
    id,
    name: requiredDisplayName(id),
    kind: 'resource',
    maxStack: options.durability !== undefined ? 1 : (options.maxStack ?? 64),
    texture: `item/${id}`,
    ...(options.tags === undefined ? {} : { tags: Object.freeze([...options.tags]) }),
    ...(options.placesBlockId === undefined ? {} : { placesBlockId: options.placesBlockId }),
    ...(options.durability === undefined ? {} : { durability: options.durability }),
    ...itemTooltipFields(id),
  });
}

function food(
  id: string,
  nutrition: number,
  saturation: number,
  extra: {
    alwaysEdible?: boolean;
    returnsItem?: string;
    effects?: FoodItemDefinition['food']['effects'];
    clearsEffects?: boolean;
    maxStack?: number;
    repairLostDurabilityFraction?: number;
  } = {},
): FoodItemDefinition {
  return Object.freeze({
    id,
    name: requiredDisplayName(id),
    kind: 'food',
    maxStack: extra.maxStack ?? 64,
    texture: `item/${id}`,
    ...itemTooltipFields(id),
    food: Object.freeze({
      nutrition,
      saturation,
      ...(extra.alwaysEdible ? { alwaysEdible: true } : {}),
      ...(extra.returnsItem ? { returnsItem: extra.returnsItem } : {}),
      ...(extra.effects ? { effects: extra.effects } : {}),
      ...(extra.clearsEffects ? { clearsEffects: true } : {}),
      ...(extra.repairLostDurabilityFraction === undefined
        ? {}
        : { repairLostDurabilityFraction: extra.repairLostDurabilityFraction }),
    }),
  });
}

interface TierStats {
  readonly tier: ItemTier;
  readonly prefix: 'wooden' | 'stone' | 'iron' | 'golden' | 'diamond' | 'ruby' | 'titanium';
  readonly durability: number;
  readonly miningSpeed: number;
  readonly damageBonus: number;
}

const tiers: readonly TierStats[] = [
  { tier: 'wood', prefix: 'wooden', durability: 59, miningSpeed: 2, damageBonus: 0 },
  { tier: 'stone', prefix: 'stone', durability: 131, miningSpeed: 4, damageBonus: 1 },
  { tier: 'iron', prefix: 'iron', durability: 250, miningSpeed: 6, damageBonus: 2 },
  { tier: 'gold', prefix: 'golden', durability: 32, miningSpeed: 12, damageBonus: 0 },
  { tier: 'diamond', prefix: 'diamond', durability: 1561, miningSpeed: 8, damageBonus: 3 },
  { tier: 'ruby', prefix: 'ruby', durability: 2100, miningSpeed: 10, damageBonus: 4 },
  { tier: 'titanium', prefix: 'titanium', durability: 2800, miningSpeed: 12, damageBonus: 5 },
];

const toolDamage: Readonly<Record<ItemToolType, number>> = {
  pickaxe: 3,
  axe: 4,
  shovel: 2,
  hoe: 1,
};

const tools: ItemDefinition[] = tiers.flatMap((stats) =>
  (['pickaxe', 'axe', 'shovel'] as const).map((tool): ToolItemDefinition => {
    const id = `${stats.prefix}_${tool}`;
    return Object.freeze({
      id,
      name: requiredDisplayName(id),
      kind: 'tool',
      maxStack: 1,
      texture: `item/${id}`,
      tags: Object.freeze(['tool', tool, `tier:${stats.tier}`]),
      tool,
      tier: stats.tier,
      durability: stats.durability,
      miningSpeed: stats.miningSpeed,
      attackDamage: toolDamage[tool] + stats.damageBonus,
      ...itemTooltipFields(id),
    });
  }),
);

const hoes: ItemDefinition[] = tiers.map((stats): ToolItemDefinition => Object.freeze({
  id: `${stats.prefix}_hoe`, name: requiredDisplayName(`${stats.prefix}_hoe`),
  kind: 'tool', maxStack: 1, texture: `item/${stats.prefix}_hoe`,
  tags: Object.freeze(['tool', 'hoe', `tier:${stats.tier}`]),
  tool: 'hoe', tier: stats.tier, durability: stats.durability,
  miningSpeed: stats.miningSpeed, attackDamage: 1 + stats.damageBonus,
  ...itemTooltipFields(`${stats.prefix}_hoe`),
}));

const swords: ItemDefinition[] = tiers.map((stats): WeaponItemDefinition => {
  const id = `${stats.prefix}_sword`;
  return Object.freeze({
    id,
    name: requiredDisplayName(id),
    kind: 'weapon',
    maxStack: 1,
    texture: `item/${id}`,
    tags: Object.freeze(['weapon', 'sword', `tier:${stats.tier}`]),
    weapon: 'sword',
    tier: stats.tier,
    durability: stats.durability,
    attackDamage: 5 + stats.damageBonus,
    ...itemTooltipFields(id),
  });
});

const godSword: WeaponItemDefinition = Object.freeze({
  id: ItemId.GodSword,
  name: requiredDisplayName(ItemId.GodSword),
  kind: 'weapon',
  maxStack: 1,
  texture: 'item/god_sword',
  tags: Object.freeze(['weapon', 'sword', 'special', 'god_sword']),
  weapon: 'sword',
  durability: 1,
  attackDamage: 10,
  hiddenFromGameplay: true,
  creativeCatalog: true,
  ...itemTooltipFields(ItemId.GodSword),
});

const armorStats = {
  iron: {
    durability: { head: 165, chest: 240, legs: 225, feet: 195 },
    defense: { head: 2, chest: 6, legs: 5, feet: 2 },
    toughness: 0,
  },
  gold: {
    durability: { head: 77, chest: 112, legs: 105, feet: 91 },
    defense: { head: 2, chest: 5, legs: 3, feet: 1 },
    toughness: 0,
  },
  diamond: {
    durability: { head: 363, chest: 528, legs: 495, feet: 429 },
    defense: { head: 3, chest: 7, legs: 5, feet: 2 },
    toughness: 2,
  },
  ruby: {
    durability: { head: 500, chest: 720, legs: 675, feet: 585 },
    defense: { head: 3, chest: 7, legs: 5, feet: 3 },
    toughness: 0,
  },
  titanium: {
    durability: { head: 650, chest: 940, legs: 880, feet: 760 },
    defense: { head: 3, chest: 8, legs: 6, feet: 3 },
    toughness: 0,
  },
} as const;

const armorNames: Readonly<Record<ArmorSlot, string>> = {
  head: 'helmet',
  chest: 'chestplate',
  legs: 'leggings',
  feet: 'boots',
};

const armor: ItemDefinition[] = (Object.keys(armorStats) as Array<keyof typeof armorStats>).flatMap((material) =>
  (Object.keys(armorNames) as ArmorSlot[]).map((slot): ArmorItemDefinition => {
    const id = `${material}_${armorNames[slot]}`;
    const stats = armorStats[material];
    return Object.freeze({
      id,
      name: requiredDisplayName(id),
      kind: 'armor',
      maxStack: 1,
      texture: `item/${id}`,
      tags: Object.freeze(['armor', `armor:${slot}`]),
      slot,
      material,
      durability: stats.durability[slot],
      defense: stats.defense[slot],
      toughness: stats.toughness,
      ...itemTooltipFields(id),
    });
  }),
);

const resources: readonly ItemDefinition[] = [
  resource(ItemId.Stick, { tags: ['stick'] }),
  resource(ItemId.Coal, { tags: ['coal'] }),
  resource(ItemId.Charcoal, { tags: ['coal'] }),
  resource(ItemId.IronIngot, { tags: ['iron_ingot'] }),
  resource(ItemId.GoldIngot, { tags: ['gold_ingot'] }),
  resource(ItemId.Diamond, { tags: ['diamond'] }),
  resource(ItemId.RubyIngot, { tags: ['ruby_ingot'] }),
  resource(ItemId.TitaniumIngot, { tags: ['titanium_ingot'] }),
  resource(ItemId.MithriteIngot, { tags: ['mithrite_ingot'] }),
  resource(ItemId.RedstoneDust, { placesBlockId: BlockId.RedstoneWire }),
  resource(ItemId.Flint), resource(ItemId.ClayBall),
  resource(ItemId.String), resource(ItemId.Feather), resource(ItemId.Leather),
  resource(ItemId.Gunpowder), resource(ItemId.Book), resource(ItemId.Paper),
  resource(ItemId.FireworkRocket),
  resource(ItemId.Arrow, { tags: ['arrow'] }),
  resource(ItemId.FireArrow, { tags: ['arrow'] }),
  resource(ItemId.WHArrow, { tags: ['arrow'] }),
  resource(ItemId.TotemOfUndying, { maxStack: 1 }),
  resource(ItemId.FlintAndSteel, { durability: 64 }),
  resource(ItemId.EnchantmentFlower),
  resource(ItemId.EnchantmentShard),
  resource(ItemId.GlassBottle),
  resource(ItemId.Bucket, { maxStack: 16 }),
  resource(ItemId.WaterBucket, { placesBlockId: BlockId.Water, maxStack: 1 }),
  resource(ItemId.LavaBucket, { placesBlockId: BlockId.Lava, maxStack: 1 }),
  resource(ItemId.Minecart),
  resource(ItemId.WheatSeeds), resource(ItemId.Wheat),
  resource(ItemId.MelonSeeds), resource(ItemId.PumpkinSeeds),
  resource(ItemId.Bone), resource(ItemId.BoneMeal),
];

const foods: readonly ItemDefinition[] = [
  food(ItemId.MilkBucket, 0, 0, { maxStack: 1, alwaysEdible: true, returnsItem: ItemId.Bucket, clearsEffects: true }),
  food(ItemId.Apple, 4, 2.4),
  food(ItemId.Bread, 5, 6),
  food(ItemId.Carrot, 3, 3.6),
  food(ItemId.Potato, 1, 0.6),
  food(ItemId.BakedPotato, 5, 6),
  food(ItemId.MelonSlice, 2, 1.2),
  food(ItemId.PumpkinPie, 8, 4.8),
  food(ItemId.Beef, 3, 1.8),
  food(ItemId.CookedBeef, 8, 12.8),
  food(ItemId.Porkchop, 3, 1.8),
  food(ItemId.CookedPorkchop, 8, 12.8),
  food(ItemId.Chicken, 2, 1.2),
  food(ItemId.CookedChicken, 6, 7.2),
  food(ItemId.GoldenApple, 4, 9.6, {
    alwaysEdible: true,
    effects: [
      { id: 'absorption', amplifier: 0, durationTicks: 2400 },
      { id: 'regeneration', amplifier: 1, durationTicks: 100 },
    ],
  }),
  food(ItemId.PotionInvisibility, 0, 0, {
    alwaysEdible: true,
    returnsItem: ItemId.GlassBottle,
    effects: [{ id: 'invisibility', amplifier: 0, durationTicks: POTION_INVISIBILITY_DURATION_TICKS }],
  }),
  food(ItemId.PotionRegeneration, 0, 0, {
    alwaysEdible: true,
    returnsItem: ItemId.GlassBottle,
    effects: [{ id: 'regeneration', amplifier: 0, durationTicks: POTION_REGENERATION_DURATION_TICKS }],
  }),
  food(ItemId.PotionRepair, 0, 0, {
    alwaysEdible: true,
    returnsItem: ItemId.GlassBottle,
    repairLostDurabilityFraction: REPAIR_POTION_RESTORE_FRACTION,
  }),
];

const equipment: readonly ItemDefinition[] = [
  ...tools,
  ...hoes,
  ...swords,
  godSword,
  Object.freeze({
    id: ItemId.Bow, name: requiredDisplayName(ItemId.Bow), kind: 'weapon', maxStack: 1, texture: 'item/bow',
    tags: Object.freeze(['weapon', 'bow']), weapon: 'bow', durability: 384, attackDamage: 0,
    ...itemTooltipFields(ItemId.Bow),
  } satisfies WeaponItemDefinition),
  ...armor,
];

const collectiblePaintings: readonly ResourceItemDefinition[] = COLLECTIBLE_PAINTING_IDS.map((id) => {
  const texture = collectiblePaintingTexture(id);
  if (!texture) throw new Error(`Missing collectible painting texture for ${id}`);
  return Object.freeze({
    id,
    name: requiredDisplayName(id),
    kind: 'resource' as const,
    maxStack: 1,
    texture,
    tags: Object.freeze(['collectible', 'painting', 'collectible_painting', collectiblePaintingTag(id)]),
    placesBlockId: BlockId.CollectiblePainting,
    hiddenFromGameplay: true,
    creativeCatalog: true,
    ...itemTooltipFields(id),
  });
});

const announcementBoard = Object.freeze({
  id: ItemId.AnnouncementBoard,
  name: requiredDisplayName(ItemId.AnnouncementBoard),
  kind: 'resource' as const,
  maxStack: 1,
  texture: 'item/announcement_board',
  tags: Object.freeze(['announcement_board']),
  placesBlockId: BlockId.AnnouncementBoard,
  hiddenFromGameplay: true,
  ...itemTooltipFields(ItemId.AnnouncementBoard),
});

export const ITEMS: readonly ItemDefinition[] = Object.freeze([
  ...blockItems,
  ...resources,
  ...foods,
  ...equipment,
  ...collectiblePaintings,
  announcementBoard,
]);

const itemRegistry = new Map<string, ItemDefinition>();
for (const definition of ITEMS) {
  if (!Number.isInteger(definition.maxStack) || definition.maxStack < 1) {
    throw new Error(`Invalid maximum stack size for item ${definition.id}`);
  }
  if (itemRegistry.has(definition.id)) throw new Error(`Duplicate item id: ${definition.id}`);
  itemRegistry.set(definition.id, definition);
}

export const ITEM_REGISTRY: ReadonlyMap<string, ItemDefinition> = itemRegistry;
export const ITEMS_BY_ID = ITEM_REGISTRY;

export function getItemDefinition(id: string): ItemDefinition {
  const definition = ITEM_REGISTRY.get(id);
  if (definition === undefined) throw new RangeError(`Unknown item id: ${id}`);
  return definition;
}

export function tryGetItemDefinition(id: string): ItemDefinition | undefined {
  return ITEM_REGISTRY.get(id);
}

/** Swords only (`kind: 'weapon'` + `weapon: 'sword'`). Tools/axes/bows are not swords. */
export function isSwordItem(itemOrId: string | ItemDefinition | null | undefined): boolean {
  if (itemOrId == null) return false;
  const item = typeof itemOrId === 'string' ? tryGetItemDefinition(itemOrId) : itemOrId;
  return item?.kind === 'weapon' && item.weapon === 'sword';
}

export function isKnownItemId(id: string): boolean {
  return ITEM_REGISTRY.has(id);
}

export function itemHasTag(itemId: string, tag: string): boolean {
  return ITEM_REGISTRY.get(itemId)?.tags?.includes(tag) ?? false;
}

export function getItemsWithTag(tag: string): readonly ItemDefinition[] {
  return ITEMS.filter((definition) => definition.tags?.includes(tag) ?? false);
}

export function getBlockItemId(blockId: BlockId): string | undefined {
  return ITEMS.find((definition) => definition.kind === 'block' && definition.blockId === blockId)?.id;
}

/**
 * Tools and ordinary weapons lose one durability when they break a block.
 * God Sword is a single combat use and is not spent on mining.
 */
export function losesDurabilityWhenBreakingBlocks(item: ItemDefinition | undefined): boolean {
  if (!item || (item.kind !== 'tool' && item.kind !== 'weapon')) return false;
  return item.id !== ItemId.GodSword;
}

export function isItemObtainable(itemOrId: string | ItemDefinition): boolean {
  const item = typeof itemOrId === 'string' ? ITEM_REGISTRY.get(itemOrId) : itemOrId;
  return item !== undefined && item.hiddenFromGameplay !== true;
}

export function obtainableItems(): readonly ItemDefinition[] {
  return ITEMS.filter((item) => item.hiddenFromGameplay !== true);
}

/** Creative catalog order. Hidden items stay out unless they opt in. */
export function creativeCatalogItems(): readonly ItemDefinition[] {
  return ITEMS.filter(item=>(item.hiddenFromGameplay !== true || item.creativeCatalog === true)
    && !(item.kind==='block' && isTrophy(item.blockId)));
}
