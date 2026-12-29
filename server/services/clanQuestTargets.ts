import { BlockId, getBlockDefinition } from '../../src/blocks';
import { CLAN_AVAILABLE_BIOME_COUNT } from '../../shared/clanQuests';

const LOGS = new Set(['oak_log', 'birch_log', 'spruce_log']);
const COMMON_STONE = new Set(['stone', 'cobblestone']);
const IRON = new Set(['iron_ore', 'iron_ingot']);
const GOLD = new Set(['gold_ore', 'gold_ingot']);
const ORES = new Set([
  'coal', 'coal_ore',
  'iron_ore', 'iron_ingot',
  'gold_ore', 'gold_ingot',
  'diamond', 'diamond_ore',
  'redstone_dust', 'redstone_ore',
  'titanium_ore', 'titanium_ingot',
  'mythril_ore', 'mithrite_ingot',
]);
const BUILDING = new Set([
  'oak_log', 'birch_log', 'spruce_log',
  'oak_planks', 'birch_planks', 'spruce_planks',
  'stone', 'cobblestone', 'sandstone',
  'oak_slab', 'birch_slab', 'spruce_slab', 'stone_slab', 'cobblestone_slab',
]);
const PASSIVE = new Set(['cow', 'pig', 'chicken', 'sheep']);
const HOSTILE = new Set(['zombie', 'skeleton', 'creeper', 'spider', 'nether_skeleton', 'mega_zombie']);
const SKELETON = new Set(['skeleton', 'nether_skeleton']);
const SPIDER = new Set(['spider']);
const ZOMBIE = new Set(['zombie', 'mega_zombie']);
const PETS = new Set(['wolf', 'cat', 'pet_bee', 'pet_creeper']);
const ANY_MOB = new Set([...PASSIVE, ...HOSTILE]);
const WOOD_BLOCKS = new Set<number>([
  BlockId.OakLog, BlockId.BirchLog, BlockId.SpruceLog,
  BlockId.OakPlanks, BlockId.BirchPlanks, BlockId.SprucePlanks,
  BlockId.OakSlab, BlockId.BirchSlab, BlockId.SpruceSlab,
]);
const STONE_BLOCKS = new Set<number>([
  BlockId.Stone, BlockId.Cobblestone, BlockId.Sandstone,
]);

export function clanQuestItemMatches(targetKey: string, itemId: string): boolean {
  if (targetKey === 'logs') return LOGS.has(itemId);
  if (targetKey === 'common_stone' || targetKey === 'stone_and_cobble') return COMMON_STONE.has(itemId);
  if (targetKey === 'coal') return itemId === 'coal';
  if (targetKey === 'iron_ingot_or_ore') return IRON.has(itemId);
  if (targetKey === 'gold_ingot_or_ore') return GOLD.has(itemId);
  if (targetKey === 'redstone') return itemId === 'redstone_dust';
  if (targetKey === 'any_registered_ore') return ORES.has(itemId);
  if (targetKey === 'obsidian') return itemId === 'obsidian';
  if (targetKey === 'building_materials') return BUILDING.has(itemId) || LOGS.has(itemId) || COMMON_STONE.has(itemId);
  if (targetKey === 'mixed_resources') return BUILDING.has(itemId) || ORES.has(itemId) || itemId === 'obsidian';
  return false;
}

export function clanQuestResourceGroup(itemId: string): string | undefined {
  if (LOGS.has(itemId) || itemId.endsWith('_planks')) return 'wood';
  if (COMMON_STONE.has(itemId) || itemId.includes('stone')) return 'stone';
  if (ORES.has(itemId)) return 'ore';
  if (itemId === 'obsidian') return 'obsidian';
  return undefined;
}

export function clanQuestMobMatches(targetKey: string, mobKind: string): boolean {
  if (PETS.has(mobKind)) return false;
  if (targetKey === 'any_supported_mob' || targetKey === 'common_mob_families') return ANY_MOB.has(mobKind);
  if (targetKey === 'passive_animals') return PASSIVE.has(mobKind);
  if (targetKey === 'common_hostile' || targetKey === 'hostile_or_special_mobs') return HOSTILE.has(mobKind);
  if (targetKey === 'skeleton_family') return SKELETON.has(mobKind);
  if (targetKey === 'spider_family') return SPIDER.has(mobKind);
  if (targetKey === 'zombie_family') return ZOMBIE.has(mobKind);
  return false;
}

export function clanQuestBlockMatches(targetKey: string, blockId: number): boolean {
  if (!Number.isInteger(blockId) || blockId === BlockId.Air) return false;
  const definition = getBlockDefinition(blockId as BlockId);
  if (!definition || definition.breakable === false) return false;
  if (targetKey === 'any_buildable') return definition.category !== 'air';
  if (targetKey === 'wood_family') return WOOD_BLOCKS.has(blockId) || definition.key.includes('planks') || definition.key.includes('log');
  if (targetKey === 'stone_family') return STONE_BLOCKS.has(blockId) || definition.key.includes('stone') || definition.key.includes('cobble');
  if (targetKey === 'decorative_family') {
    return definition.renderShape === 'torch'
      || definition.key.includes('glass')
      || definition.key.includes('wool')
      || definition.key === 'torch'
      || definition.key.includes('lantern');
  }
  if (targetKey === 'mixed_building_materials') return clanQuestBlockGroup(blockId) !== undefined;
  return false;
}

export function clanQuestBlockGroup(blockId: number): string | undefined {
  const definition = getBlockDefinition(blockId as BlockId);
  if (!definition) return undefined;
  if (WOOD_BLOCKS.has(blockId) || definition.key.includes('log') || definition.key.includes('planks')) return 'wood';
  if (STONE_BLOCKS.has(blockId) || definition.key.includes('stone') || definition.key.includes('cobble')) return 'stone';
  if (definition.key.includes('sand') || definition.key.includes('dirt') || definition.key.includes('gravel')) return 'earth';
  if (definition.category === 'building' || definition.category === 'decoration') return 'decor';
  return 'other';
}

export function clanQuestResolvedBiomeTarget(baseTarget: number): number {
  return Math.max(1, Math.min(baseTarget, CLAN_AVAILABLE_BIOME_COUNT));
}

export function isConvertibleOre(itemId: string): 'iron' | 'gold' | undefined {
  if (itemId === 'iron_ore' || itemId === 'iron_ingot') return 'iron';
  if (itemId === 'gold_ore' || itemId === 'gold_ingot') return 'gold';
  return undefined;
}
