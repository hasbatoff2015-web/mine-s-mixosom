import { BlockId } from '../blocks/types';
import type { MobKind } from '../entities/mobDefinitions';

/** Ordinary naturally spawning MegaCraft mobs that can drop a matching cage. */
export const SPAWNER_MOB_KINDS = [
  'zombie',
  'skeleton',
  'nether_skeleton',
  'creeper',
  'spider',
  'cow',
  'pig',
  'chicken',
  'sheep',
  'wolf',
  'cat',
] as const;

export type SpawnerMobKind = (typeof SPAWNER_MOB_KINDS)[number];

export const SPAWNER_DROP_CHANCE = 0.001;

export interface SpawnerBinding {
  readonly kind: SpawnerMobKind;
  readonly blockId: BlockId;
  readonly itemId: string;
  readonly blockKey: string;
}

const BINDINGS: readonly SpawnerBinding[] = Object.freeze([
  { kind: 'zombie', blockId: BlockId.ZombieSpawner, itemId: 'zombie_spawner', blockKey: 'zombie_spawner' },
  { kind: 'skeleton', blockId: BlockId.SkeletonSpawner, itemId: 'skeleton_spawner', blockKey: 'skeleton_spawner' },
  { kind: 'nether_skeleton', blockId: BlockId.NetherSkeletonSpawner, itemId: 'nether_skeleton_spawner', blockKey: 'nether_skeleton_spawner' },
  { kind: 'creeper', blockId: BlockId.CreeperSpawner, itemId: 'creeper_spawner', blockKey: 'creeper_spawner' },
  { kind: 'spider', blockId: BlockId.SpiderSpawner, itemId: 'spider_spawner', blockKey: 'spider_spawner' },
  { kind: 'cow', blockId: BlockId.CowSpawner, itemId: 'cow_spawner', blockKey: 'cow_spawner' },
  { kind: 'pig', blockId: BlockId.PigSpawner, itemId: 'pig_spawner', blockKey: 'pig_spawner' },
  { kind: 'chicken', blockId: BlockId.ChickenSpawner, itemId: 'chicken_spawner', blockKey: 'chicken_spawner' },
  { kind: 'sheep', blockId: BlockId.SheepSpawner, itemId: 'sheep_spawner', blockKey: 'sheep_spawner' },
  { kind: 'wolf', blockId: BlockId.WolfSpawner, itemId: 'wolf_spawner', blockKey: 'wolf_spawner' },
  { kind: 'cat', blockId: BlockId.CatSpawner, itemId: 'cat_spawner', blockKey: 'cat_spawner' },
]);

const BY_KIND = new Map<MobKind, SpawnerBinding>(BINDINGS.map((entry) => [entry.kind, entry]));
const BY_BLOCK = new Map<BlockId, SpawnerBinding>(BINDINGS.map((entry) => [entry.blockId, entry]));
const BY_ITEM = new Map<string, SpawnerBinding>(BINDINGS.map((entry) => [entry.itemId, entry]));
const SPAWNER_BLOCK_IDS = new Set<BlockId>(BINDINGS.map((entry) => entry.blockId));

export const SPAWNER_BINDINGS: readonly SpawnerBinding[] = BINDINGS;

export function isSpawnerMobKind(kind: string): kind is SpawnerMobKind {
  return BY_KIND.has(kind as MobKind);
}

export function isSpawnerBlock(id: BlockId | number): boolean {
  return SPAWNER_BLOCK_IDS.has(id as BlockId);
}

export function spawnerBindingForKind(kind: MobKind): SpawnerBinding | undefined {
  return BY_KIND.get(kind);
}

export function spawnerBindingForBlock(id: BlockId | number): SpawnerBinding | undefined {
  return BY_BLOCK.get(id as BlockId);
}

export function spawnerBindingForItem(itemId: string): SpawnerBinding | undefined {
  return BY_ITEM.get(itemId);
}

export function spawnerMobKindForBlock(id: BlockId | number): SpawnerMobKind | undefined {
  return BY_BLOCK.get(id as BlockId)?.kind;
}

export function spawnerLootEntry(kind: SpawnerMobKind): {
  readonly itemId: string;
  readonly min: 1;
  readonly max: 1;
  readonly chance: typeof SPAWNER_DROP_CHANCE;
} {
  const binding = BY_KIND.get(kind);
  if (!binding) throw new Error(`No spawner binding for ${kind}`);
  return { itemId: binding.itemId, min: 1, max: 1, chance: SPAWNER_DROP_CHANCE };
}
