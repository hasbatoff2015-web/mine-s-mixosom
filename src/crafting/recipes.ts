import {decorRecipes} from './decorRecipes';
import { ItemId, getItemDefinition, getItemsWithTag } from '../items';
import { craftingNeedCounts } from './needs';
import type { Ingredient, Recipe, SmeltingRecipe } from './types';

const exact = (item: string, count = 1): Ingredient => count === 1 ? { item } : { item, count };
const tag = (name: string): Ingredient => ({ tag: name });

const recipes: Recipe[] = [
  {
    id: 'oak_planks_from_log', type: 'shapeless',
    ingredients: [exact('oak_log')], output: { item: 'oak_planks', count: 4 }, gridSize: 2,
  },
  {
    id: 'birch_planks_from_log', type: 'shapeless',
    ingredients: [exact('birch_log')], output: { item: 'birch_planks', count: 4 }, gridSize: 2,
  },
  {
    id: 'spruce_planks_from_log', type: 'shapeless',
    ingredients: [exact('spruce_log')], output: { item: 'spruce_planks', count: 4 }, gridSize: 2,
  },
  {
    id: 'sticks', type: 'shaped', pattern: ['P', 'P'], key: { P: tag('planks') },
    output: { item: ItemId.Stick, count: 4 }, gridSize: 2,
  },
  {
    id: 'crafting_table', type: 'shaped', pattern: ['PP', 'PP'], key: { P: tag('planks') },
    output: { item: 'crafting_table', count: 1 }, gridSize: 2,
  },
  {
    id: 'chest', type: 'shaped', pattern: ['PPP', 'P P', 'PPP'], key: { P: tag('planks') },
    output: { item: 'chest', count: 1 }, gridSize: 3,
  },
  {
    id: 'portal_chest', type: 'shaped', pattern: [' R ', ' C ', 'OOO'],
    key: {
      R: exact(ItemId.RedstoneDust),
      C: exact('chest'),
      O: exact('obsidian'),
    },
    output: { item: 'portal_chest', count: 1 }, gridSize: 3,
  },
  {
    id: 'diamond_block', type: 'shaped', pattern: ['DDD', 'DDD', 'DDD'],
    key: { D: exact(ItemId.Diamond) },
    output: { item: 'diamond_block', count: 1 }, gridSize: 3,
  },
  {
    id: 'gold_block', type: 'shaped', pattern: ['GGG', 'GGG', 'GGG'],
    key: { G: exact(ItemId.GoldIngot) },
    output: { item: 'gold_block', count: 1 }, gridSize: 3,
  },
  {
    id: 'iron_block', type: 'shaped', pattern: ['III', 'III', 'III'],
    key: { I: exact(ItemId.IronIngot) },
    output: { item: 'iron_block', count: 1 }, gridSize: 3,
  },
  {
    id: 'furnace', type: 'shaped', pattern: ['CCC', 'C C', 'CCC'], key: { C: exact('cobblestone') },
    output: { item: 'furnace', count: 1 }, gridSize: 3,
  },
  {
    id: 'torch', type: 'shaped', pattern: ['C ', 'SS'],
    key: { C: { anyOf: [ItemId.Coal, ItemId.Charcoal] }, S: exact(ItemId.Stick) },
    output: { item: 'torch', count: 4 }, gridSize: 2,
  },
  {
    id: 'ladder', type: 'shaped', pattern: ['SSS', 'SSS', 'S S'], key: { S: exact(ItemId.Stick) },
    output: { item: 'ladder', count: 3 }, gridSize: 3,
  },
  {
    id: 'white_bed', type: 'shaped', pattern: ['WW', 'PP'],
    key: { W: exact('white_wool'), P: tag('planks') },
    output: { item: 'white_bed', count: 1 }, gridSize: 3,
  },
  {
    id: 'paper', type: 'shaped', pattern: ['CCC'], key: { C: exact('sugar_cane') },
    output: { item: ItemId.Paper, count: 3 }, gridSize: 3,
  },
  {
    id: 'book', type: 'shapeless',
    ingredients: [exact(ItemId.Paper), exact(ItemId.Paper), exact(ItemId.Paper), exact(ItemId.Leather)],
    output: { item: ItemId.Book, count: 1 }, gridSize: 2,
  },
  {
    id: 'oak_sign', type: 'shaped', pattern: ['PPP', 'PPP', 'S S'],
    key: { P: tag('planks'), S: exact(ItemId.Stick) },
    output: { item: 'oak_sign', count: 3 }, gridSize: 3,
  },
  {
    id: 'oak_door', type: 'shaped', pattern: ['PP ', 'PPS', 'PP '], key: { P: tag('planks'), S: exact(ItemId.Stick) },
    output: { item: 'oak_door', count: 3 }, gridSize: 3,
  },
  {
    id: 'bow', type: 'shaped', pattern: [' ST', 'S T', ' ST'],
    key: { S: exact(ItemId.Stick), T: exact(ItemId.String) }, mirrored: true,
    output: { item: ItemId.Bow, count: 1 }, gridSize: 3,
  },
  {
    id: 'arrows', type: 'shaped', pattern: ['F', 'S', 'E'],
    key: { F: exact(ItemId.Flint), S: exact(ItemId.Stick), E: exact(ItemId.Feather) },
    output: { item: ItemId.Arrow, count: 4 }, gridSize: 3,
  },
  {
    id: 'stone_bricks', type: 'shaped', pattern: ['SS', 'SS'], key: { S: exact('stone') },
    output: { item: 'stone_bricks', count: 4 }, gridSize: 2,
  },
  {
    id: 'redstone_torch', type: 'shaped', pattern: ['R ', 'SS'],
    key: { R: exact(ItemId.RedstoneDust), S: exact(ItemId.Stick) },
    output: { item: 'redstone_torch', count: 1 }, gridSize: 2,
  },
  {
    id: 'lever', type: 'shaped', pattern: ['S ', 'CC'],
    key: { S: exact(ItemId.Stick), C: exact('cobblestone') },
    output: { item: 'lever', count: 1 }, gridSize: 2,
  },
  {
    id: 'stone_button', type: 'shapeless', ingredients: [exact('stone'), exact('cobblestone')],
    output: { item: 'stone_button', count: 1 }, gridSize: 2,
  },
  {
    id: 'oak_pressure_plate', type: 'shaped', pattern: ['PP', 'S '], key: { P: tag('planks'), S: exact(ItemId.Stick) },
    output: { item: 'oak_pressure_plate', count: 1 }, gridSize: 2,
  },
  {
    id: 'stone_pressure_plate', type: 'shaped', pattern: ['SS', 'P '], key: { S: exact('stone'), P: exact(ItemId.Stick) },
    output: { item: 'stone_pressure_plate', count: 1 }, gridSize: 2,
  },
  {
    id: 'tnt', type: 'shapeless',
    ingredients: [exact(ItemId.Gunpowder, 5), exact('sand', 5), exact(ItemId.RedstoneDust, 10)],
    output: { item: 'tnt', count: 1 }, gridSize: 3,
  },
  {
    id: 'tnt_powerful', type: 'shapeless',
    ingredients: [exact('tnt'), exact('gold_block'), exact(ItemId.Coal, 5)],
    output: { item: 'tnt_powerful', count: 1 }, gridSize: 3,
  },
  {
    id: 'tnt_destructive', type: 'shapeless',
    ingredients: [exact('tnt'), exact(ItemId.Coal, 10)],
    output: { item: 'tnt_destructive', count: 1 }, gridSize: 3,
  },
  {
    id: 'fire_arrow', type: 'shapeless',
    ingredients: [{ item: ItemId.Arrow, count: 8 }, exact(ItemId.LavaBucket)],
    output: { item: ItemId.FireArrow, count: 8 },
    remainders: { [ItemId.LavaBucket]: ItemId.Bucket },
    gridSize: 2,
  },
  {
    id: 'golden_apple', type: 'shaped', pattern: ['GGG', 'GAG', 'GGG'],
    key: { G: exact(ItemId.GoldIngot), A: exact(ItemId.Apple) },
    output: { item: ItemId.GoldenApple, count: 1 }, gridSize: 3,
  },
  {
    id: 'wh_arrow', type: 'shapeless', gridSize: 3,
    ingredients: [
      exact(ItemId.Arrow, 4), exact('glowstone'), exact(ItemId.RedstoneDust, 3),
    ],
    output: { item: ItemId.WHArrow, count: 4 },
  },
  ...([1, 2, 3] as const).map((flight) => ({
    id: `firework_rocket_flight_${flight}`,
    type: 'shapeless' as const,
    ingredients: [exact(ItemId.Paper), ...Array.from({ length: flight }, () => exact(ItemId.Gunpowder))],
    output: { item: ItemId.FireworkRocket, count: 3, metadata: { firework: { flight } } },
    gridSize: 2 as const,
  })),
  {
    id: 'oak_fence', type: 'shaped', pattern: ['PSP', 'PSP', ' S '],
    key: { P: exact('oak_planks'), S: exact(ItemId.Stick) },
    output: { item: 'oak_fence', count: 3 }, gridSize: 3,
  },
  {
    id: 'birch_fence', type: 'shaped', pattern: ['PSP', 'PSP', ' S '],
    key: { P: exact('birch_planks'), S: exact(ItemId.Stick) },
    output: { item: 'birch_fence', count: 3 }, gridSize: 3,
  },
  {
    id: 'spruce_fence', type: 'shaped', pattern: ['PSP', 'PSP', ' S '],
    key: { P: exact('spruce_planks'), S: exact(ItemId.Stick) },
    output: { item: 'spruce_fence', count: 3 }, gridSize: 3,
  },
  {
    id: 'rails', type: 'shaped', pattern: ['I I', 'ISI', 'I I'],
    key: { I: exact(ItemId.IronIngot), S: exact(ItemId.Stick) },
    output: { item: 'rail', count: 16 }, gridSize: 3,
  },
  {
    id: 'minecart', type: 'shaped', pattern: ['I I', 'III'],
    key: { I: exact(ItemId.IronIngot) },
    output: { item: ItemId.Minecart, count: 1 }, gridSize: 3,
  },
  {
    id: 'glowstone', type: 'shapeless',
    ingredients: [exact('torch'), exact(ItemId.GoldIngot)],
    output: { item: 'glowstone', count: 1 }, gridSize: 2,
  },
  {
    id: 'lantern', type: 'shapeless',
    ingredients: [exact('torch'), exact(ItemId.IronIngot)],
    output: { item: 'lantern', count: 1 }, gridSize: 2,
  },
  {
    id: 'chain', type: 'shaped', pattern: ['ISI', 'ISI', 'ISI'],
    key: { I: exact(ItemId.IronIngot), S: exact(ItemId.Stick) },
    output: { item: 'chain', count: 16 }, gridSize: 3,
  },
  {
    id: 'bricks', type: 'shapeless', gridSize: 3,
    ingredients: [exact('cobblestone', 4), exact(ItemId.ClayBall, 2)],
    output: { item: 'bricks', count: 4 },
  },
  {
    id: 'clay', type: 'shapeless', gridSize: 2,
    ingredients: [exact(ItemId.ClayBall, 4)],
    output: { item: 'clay', count: 1 },
  },
  {
    id: 'bucket', type: 'shapeless', gridSize: 2,
    ingredients: [exact(ItemId.Stick), exact(ItemId.IronIngot, 2)],
    output: { item: ItemId.Bucket, count: 1 },
  },
  {
    id: 'flint_and_steel', type: 'shapeless', gridSize: 3,
    ingredients: [exact(ItemId.Coal, 5), exact(ItemId.Flint, 2), exact(ItemId.GoldIngot)],
    output: { item: ItemId.FlintAndSteel, count: 1 },
  },
  {
    id: 'bookshelf', type: 'shapeless', gridSize: 3,
    ingredients: [{ tag: 'log', count: 5 }, exact(ItemId.Book)],
    output: { item: 'bookshelf', count: 1 },
  },
  {
    id: 'cobweb', type: 'shapeless', gridSize: 3,
    ingredients: [exact(ItemId.String, 5)], output: { item: 'cobweb', count: 1 },
  },
  {
    id: 'ruby_ingot', type: 'shapeless',
    ingredients: [
      exact(ItemId.Diamond, 3),
      { item: ItemId.GoldIngot, count: 3 },
      { item: ItemId.IronIngot, count: 3 },
    ],
    output: { item: ItemId.RubyIngot, count: 1 }, gridSize: 3,
  },
];

// The catalog sends the selected color's recipe id. A grid alone cannot express the color.
for (const wool of getItemsWithTag('wool')) {
  if (wool.id === 'white_wool') continue;
  recipes.push({
    id: wool.id, type: 'shapeless', gridSize: 2,
    ingredients: [exact('white_wool'), exact('cactus')],
    output: { item: wool.id, count: 1 },
  });
}

const toolMaterials = [
  { prefix: 'wooden', ingredient: tag('planks') },
  { prefix: 'stone', ingredient: exact('cobblestone') },
  { prefix: 'iron', ingredient: exact(ItemId.IronIngot) },
  { prefix: 'golden', ingredient: exact(ItemId.GoldIngot) },
  { prefix: 'diamond', ingredient: exact(ItemId.Diamond) },
  { prefix: 'ruby', ingredient: exact(ItemId.RubyIngot) },
] as const;

for (const material of toolMaterials) {
  const M = material.ingredient;
  recipes.push(
    {
      id: `${material.prefix}_pickaxe`, type: 'shaped', pattern: ['MMM', ' S ', ' S '],
      key: { M, S: exact(ItemId.Stick) }, output: { item: `${material.prefix}_pickaxe`, count: 1 }, gridSize: 3,
    },
    {
      id: `${material.prefix}_axe`, type: 'shaped', pattern: ['MM ', 'MS ', ' S '], mirrored: true,
      key: { M, S: exact(ItemId.Stick) }, output: { item: `${material.prefix}_axe`, count: 1 }, gridSize: 3,
    },
    {
      id: `${material.prefix}_shovel`, type: 'shaped', pattern: ['M', 'S', 'S'],
      key: { M, S: exact(ItemId.Stick) }, output: { item: `${material.prefix}_shovel`, count: 1 }, gridSize: 3,
    },
    {
      id: `${material.prefix}_sword`, type: 'shaped', pattern: ['M', 'M', 'S'],
      key: { M, S: exact(ItemId.Stick) }, output: { item: `${material.prefix}_sword`, count: 1 }, gridSize: 3,
    },
  );
}

for (const material of toolMaterials) {
  recipes.push({
    id: `${material.prefix}_hoe`, type: 'shaped', pattern: ['MM', ' S', ' S'], mirrored: true,
    key: { M: material.ingredient, S: exact(ItemId.Stick) },
    output: { item: `${material.prefix}_hoe`, count: 1 }, gridSize: 3,
  });
}

recipes.push(
  {
    id: 'bread', type: 'shaped', pattern: ['WWW'], key: { W: exact(ItemId.Wheat) },
    output: { item: ItemId.Bread, count: 1 }, gridSize: 3,
  },
  {
    id: 'bone_meal', type: 'shapeless', ingredients: [exact(ItemId.Bone)],
    output: { item: ItemId.BoneMeal, count: 3 }, gridSize: 2,
  },
  {
    id: 'melon_seeds', type: 'shapeless', ingredients: [exact(ItemId.MelonSlice)],
    output: { item: ItemId.MelonSeeds, count: 1 }, gridSize: 2,
  },
  {
    id: 'pumpkin_seeds', type: 'shapeless', ingredients: [exact('pumpkin')],
    output: { item: ItemId.PumpkinSeeds, count: 4 }, gridSize: 2,
  },
  {
    id: 'melon_block', type: 'shaped', pattern: ['MMM', 'MMM', 'MMM'],
    key: { M: exact(ItemId.MelonSlice) }, output: { item: 'melon', count: 1 }, gridSize: 3,
  },
  {
    id: 'pumpkin_pie', type: 'shapeless', ingredients: [exact(ItemId.Bread), exact('pumpkin')],
    output: { item: ItemId.PumpkinPie, count: 1 }, gridSize: 2,
  },
);

const armorMaterials = [
  { prefix: 'iron', ingredient: exact(ItemId.IronIngot) },
  { prefix: 'gold', ingredient: exact(ItemId.GoldIngot) },
  { prefix: 'diamond', ingredient: exact(ItemId.Diamond) },
  { prefix: 'ruby', ingredient: exact(ItemId.RubyIngot) },
] as const;

for (const material of armorMaterials) {
  const M = material.ingredient;
  recipes.push(
    {
      id: `${material.prefix}_helmet`, type: 'shaped', pattern: ['MMM', 'M M'],
      key: { M }, output: { item: `${material.prefix}_helmet`, count: 1 }, gridSize: 3,
    },
    {
      id: `${material.prefix}_chestplate`, type: 'shaped', pattern: ['M M', 'MMM', 'MMM'],
      key: { M }, output: { item: `${material.prefix}_chestplate`, count: 1 }, gridSize: 3,
    },
    {
      id: `${material.prefix}_leggings`, type: 'shaped', pattern: ['MMM', 'M M', 'M M'],
      key: { M }, output: { item: `${material.prefix}_leggings`, count: 1 }, gridSize: 3,
    },
    {
      id: `${material.prefix}_boots`, type: 'shaped', pattern: ['M M', 'M M'],
      key: { M }, output: { item: `${material.prefix}_boots`, count: 1 }, gridSize: 3,
    },
  );
}

const titaniumUpgrades = [
  'helmet', 'chestplate', 'leggings', 'boots',
  'sword', 'pickaxe', 'axe', 'shovel', 'hoe',
] as const;

for (const equipment of titaniumUpgrades) {
  const ruby = recipes.find((recipe) => recipe.id === `ruby_${equipment}`);
  const cost = ruby && craftingNeedCounts(ruby, new Map()).get(ItemId.RubyIngot);
  if (!cost) throw new Error(`Missing ruby cost for ${equipment}`);
  recipes.push({
    id: `titanium_${equipment}`, type: 'shapeless',
    ingredients: [exact(ruby.output.item), exact(ItemId.TitaniumIngot, cost)],
    output: { item: `titanium_${equipment}`, count: 1 }, gridSize: 2,
  });
}

const buildingRecipes = [
  { key: 'oak', material: 'oak_planks', stairs: true },
  { key: 'birch', material: 'birch_planks', stairs: true },
  { key: 'spruce', material: 'spruce_planks', stairs: true },
  { key: 'stone', material: 'stone', stairs: false },
  { key: 'cobblestone', material: 'cobblestone', stairs: true },
  { key: 'brick', material: 'bricks', stairs: true },
  { key: 'stone_brick', material: 'stone_bricks', stairs: true },
] as const;

for (const building of buildingRecipes) {
  recipes.push({
    id: `${building.key}_slab`, type: 'shaped', pattern: ['MM'], key: { M: exact(building.material) },
    output: { item: `${building.key}_slab`, count: 4 }, gridSize: 3,
  });
  if (building.stairs) {
    recipes.push({
      id: `${building.key}_stairs`, type: 'shaped', pattern: ['M  ', 'MM ', 'M M'], mirrored: true,
      key: { M: exact(building.material) }, output: { item: `${building.key}_stairs`, count: 4 }, gridSize: 3,
    });
  }
}

recipes.push({
  id: 'enchanting_table',
  type: 'shapeless',
  gridSize: 3,
  ingredients: [
    { item: ItemId.MithriteIngot, count: 1 },
    { item: ItemId.EnchantmentShard, count: 5 },
    { item: 'obsidian', count: 5 },
  ],
  output: { item: 'enchanting_table', count: 1 },
});

recipes.push(...decorRecipes());

function ingredientsOf(recipe: Recipe): readonly Ingredient[] {
  return recipe.type === 'shapeless' ? recipe.ingredients : Object.values(recipe.key);
}

const seenRecipeIds = new Set<string>();
for (const recipe of recipes) {
  if (seenRecipeIds.has(recipe.id)) throw new Error(`Duplicate crafting recipe id: ${recipe.id}`);
  seenRecipeIds.add(recipe.id);
  getItemDefinition(recipe.output.item);
  if (!Number.isInteger(recipe.output.count) || recipe.output.count < 1) {
    throw new Error(`Invalid output count for recipe ${recipe.id}`);
  }
  for (const ingredient of ingredientsOf(recipe)) {
    if (typeof ingredient === 'string') getItemDefinition(ingredient);
    else if ('item' in ingredient) getItemDefinition(ingredient.item);
    else if ('anyOf' in ingredient) ingredient.anyOf.forEach((item) => getItemDefinition(item));
    else if (getItemsWithTag(ingredient.tag).length === 0) {
      throw new Error(`Recipe ${recipe.id} uses empty item tag ${ingredient.tag}`);
    }
  }
}

export const CRAFTING_RECIPES: readonly Recipe[] = Object.freeze(
  recipes.map((recipe): Recipe => Object.freeze(recipe)),
);
export const RECIPES = CRAFTING_RECIPES;

const smeltingRecipes: SmeltingRecipe[] = [
  { id: 'iron_ingot', input: exact('iron_ore'), output: { item: ItemId.IronIngot, count: 1 }, cookingTimeTicks: 200 },
  { id: 'gold_ingot', input: exact('gold_ore'), output: { item: ItemId.GoldIngot, count: 1 }, cookingTimeTicks: 200 },
  { id: 'titanium_ingot', input: exact('titanium_ore'), output: { item: ItemId.TitaniumIngot, count: 1 }, cookingTimeTicks: 200 },
  { id: 'mithrite_ingot', input: exact('mythril_ore'), output: { item: ItemId.MithriteIngot, count: 1 }, cookingTimeTicks: 200 },
  { id: 'glass', input: exact('sand'), output: { item: 'glass', count: 1 }, cookingTimeTicks: 200 },
  { id: 'charcoal', input: tag('log'), output: { item: ItemId.Charcoal, count: 1 }, cookingTimeTicks: 200 },
  { id: 'cooked_beef', input: exact(ItemId.Beef), output: { item: ItemId.CookedBeef, count: 1 }, cookingTimeTicks: 200 },
  { id: 'cooked_porkchop', input: exact(ItemId.Porkchop), output: { item: ItemId.CookedPorkchop, count: 1 }, cookingTimeTicks: 200 },
  { id: 'cooked_chicken', input: exact(ItemId.Chicken), output: { item: ItemId.CookedChicken, count: 1 }, cookingTimeTicks: 200 },
  { id: 'baked_potato', input: exact(ItemId.Potato), output: { item: ItemId.BakedPotato, count: 1 }, cookingTimeTicks: 200 },
  { id: 'stone', input: exact('cobblestone'), output: { item: 'stone', count: 1 }, cookingTimeTicks: 200 },
];

export const SMELTING_RECIPES: readonly SmeltingRecipe[] = Object.freeze(
  smeltingRecipes.map((recipe): SmeltingRecipe => Object.freeze(recipe)),
);

/** Furnace burn duration at 20 ticks per second. Coal is the reference unit. */
const COAL_BURN_TICKS = 1_600;

/** Furnace burn duration at 20 ticks per second. */
export const FUEL_BURN_TICKS: Readonly<Record<string, number>> = Object.freeze({
  [ItemId.Coal]: COAL_BURN_TICKS,
  [ItemId.Charcoal]: COAL_BURN_TICKS,
  /** One lava bucket burns as long as ten coal. The empty bucket is a remainder, not fuel. */
  [ItemId.LavaBucket]: COAL_BURN_TICKS * 10,
  oak_log: 300,
  birch_log: 300,
  spruce_log: 300,
  oak_planks: 300,
  birch_planks: 300,
  spruce_planks: 300,
  oak_slab: 150,
  birch_slab: 150,
  spruce_slab: 150,
  oak_stairs: 300,
  birch_stairs: 300,
  spruce_stairs: 300,
  [ItemId.Stick]: 100,
});

/**
 * Item left in the fuel slot when a single fuel item is consumed.
 * Only max-stack-1 fuels may have a remainder, so the slot can hold it
 * without a second inventory insert (full player inventories cannot drop it).
 */
export const FUEL_REMAINDERS: Readonly<Record<string, string>> = Object.freeze({
  [ItemId.LavaBucket]: ItemId.Bucket,
});

for (const [itemId, ticks] of Object.entries(FUEL_BURN_TICKS)) {
  getItemDefinition(itemId);
  if (!Number.isInteger(ticks) || ticks < 1) throw new Error(`Invalid fuel duration for ${itemId}`);
}
for (const [itemId, remainderId] of Object.entries(FUEL_REMAINDERS)) {
  if ((FUEL_BURN_TICKS[itemId] ?? 0) < 1) throw new Error(`Fuel remainder without burn time: ${itemId}`);
  getItemDefinition(remainderId);
  if (getItemDefinition(itemId).maxStack !== 1) {
    throw new Error(`Fuel remainder requires max stack 1: ${itemId}`);
  }
}
