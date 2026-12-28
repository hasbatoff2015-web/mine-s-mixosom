import { ItemId } from '../items';
import {
  MEGA_ZOMBIE_ATTACK_COOLDOWN_SECONDS,
  MEGA_ZOMBIE_ATTACK_DAMAGE,
  MEGA_ZOMBIE_ATTACK_RANGE,
  MEGA_ZOMBIE_EYE_HEIGHT,
  MEGA_ZOMBIE_HEIGHT,
  MEGA_ZOMBIE_MAX_HEALTH,
  MEGA_ZOMBIE_SPEED,
  MEGA_ZOMBIE_WIDTH,
} from './megaZombie';
import {
  BEE_BODY_HEIGHT, BEE_BODY_WIDTH, CREEPER_MODEL_WIDTH, CREEPER_MODEL_HEIGHT, CREEPER_EYE_HEIGHT,
  PET_CREEPER_HEIGHT, PET_CREEPER_WIDTH, PET_CREEPER_MODEL_SCALE,
} from './cosmeticPets';
import { CAT_MAX_HEALTH, WOLF_ATTACK_DAMAGE, WOLF_MAX_HEALTH } from './petConstants';
import { spawnerLootEntry, type SpawnerMobKind } from '../spawners/spawnerRegistry';

export type MobKind =
  | 'cow'
  | 'pig'
  | 'chicken'
  | 'sheep'
  | 'wolf'
  | 'cat'
  | 'zombie'
  | 'skeleton'
  | 'nether_skeleton'
  | 'creeper'
  | 'spider'
  | 'mega_zombie'
  | 'pet_bee'
  | 'pet_creeper';

export type MobDisposition = 'passive' | 'hostile';
export type MobState = 'idle' | 'wander' | 'chase' | 'attack' | 'hurt' | 'die';

export interface MobLootEntry {
  readonly itemId: string;
  readonly min: number;
  readonly max: number;
  readonly chance?: number;
}

function withSpawnerLoot(kind: SpawnerMobKind, loot: readonly MobLootEntry[]): readonly MobLootEntry[] {
  return Object.freeze([...loot, spawnerLootEntry(kind)]);
}

export interface MobDefinition {
  readonly kind: MobKind;
  readonly disposition: MobDisposition;
  readonly maxHealth: number;
  readonly width: number;
  readonly height: number;
  readonly eyeHeight: number;
  readonly speed: number;
  readonly detectionRange: number;
  readonly attackRange: number;
  readonly attackDamage: number;
  readonly attackCooldownSeconds: number;
  readonly loot: readonly MobLootEntry[];
}

export const MOB_DEFINITIONS: Readonly<Record<MobKind, MobDefinition>> = Object.freeze({
  cow: Object.freeze({
    kind: 'cow', disposition: 'passive', maxHealth: 10, width: 0.9, height: 1.4,
    eyeHeight: 1.25, speed: 2.1, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: withSpawnerLoot('cow', [
      { itemId: ItemId.Beef, min: 1, max: 3 },
      { itemId: ItemId.Leather, min: 0, max: 2 },
    ]),
  }),
  pig: Object.freeze({
    kind: 'pig', disposition: 'passive', maxHealth: 10, width: 0.9, height: 1.15,
    eyeHeight: 1, speed: 2, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: withSpawnerLoot('pig', [{ itemId: ItemId.Porkchop, min: 1, max: 3 }]),
  }),
  chicken: Object.freeze({
    kind: 'chicken', disposition: 'passive', maxHealth: 4, width: 0.45, height: 0.75,
    eyeHeight: 0.68, speed: 1.8, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: withSpawnerLoot('chicken', [
      { itemId: ItemId.Chicken, min: 1, max: 1 },
      { itemId: ItemId.Feather, min: 0, max: 2 },
    ]),
  }),
  sheep: Object.freeze({
    kind: 'sheep', disposition: 'passive', maxHealth: 8, width: 0.9, height: 1.35,
    eyeHeight: 1.2, speed: 2, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    // Deliberately white only: coloured wool remains creative-only in this alpha.
    loot: withSpawnerLoot('sheep', [{ itemId: 'white_wool', min: 1, max: 1 }]),
  }),
  wolf: Object.freeze({
    kind: 'wolf', disposition: 'passive', maxHealth: WOLF_MAX_HEALTH, width: 0.6, height: 0.85,
    eyeHeight: 0.68, speed: 2.45, detectionRange: 16, attackRange: 1.4,
    attackDamage: WOLF_ATTACK_DAMAGE, attackCooldownSeconds: 1,
    loot: withSpawnerLoot('wolf', []),
  }),
  cat: Object.freeze({
    kind: 'cat', disposition: 'passive', maxHealth: CAT_MAX_HEALTH, width: 0.6, height: 0.7,
    eyeHeight: 0.5, speed: 2.55, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: withSpawnerLoot('cat', []),
  }),
  zombie: Object.freeze({
    kind: 'zombie', disposition: 'hostile', maxHealth: 20, width: 0.6, height: 1.8,
    eyeHeight: 1.62, speed: 2.3, detectionRange: 16, attackRange: 1.45,
    attackDamage: 1.5, attackCooldownSeconds: 1.5,
    loot: withSpawnerLoot('zombie', [
      { itemId: ItemId.IronIngot, min: 1, max: 1, chance: 0.025 },
      { itemId: ItemId.Carrot, min: 1, max: 1, chance: 0.0125 },
      { itemId: ItemId.Potato, min: 1, max: 1, chance: 0.0125 },
    ]),
  }),
  skeleton: Object.freeze({
    kind: 'skeleton', disposition: 'hostile', maxHealth: 20, width: 0.6, height: 1.8,
    eyeHeight: 1.62, speed: 2.35, detectionRange: 18, attackRange: 14,
    attackDamage: 2, attackCooldownSeconds: 2.4,
    loot: withSpawnerLoot('skeleton', [
      { itemId: ItemId.Arrow, min: 0, max: 2 },
      { itemId: ItemId.Bone, min: 0, max: 2 },
      { itemId: ItemId.Bow, min: 1, max: 1, chance: 0.04 },
    ]),
  }),
  nether_skeleton: Object.freeze({
    kind: 'nether_skeleton', disposition: 'hostile', maxHealth: 20, width: 0.6, height: 1.8,
    eyeHeight: 1.62, speed: 2.35, detectionRange: 18, attackRange: 1.45,
    attackDamage: 3, attackCooldownSeconds: 1.5,
    loot: withSpawnerLoot('nether_skeleton', [
      { itemId: ItemId.FireArrow, min: 1, max: 1, chance: 0.2 },
      { itemId: ItemId.EnchantmentShard, min: 1, max: 1, chance: 1 },
    ]),
  }),
  creeper: Object.freeze({
    kind: 'creeper', disposition: 'hostile', maxHealth: 20, width: CREEPER_MODEL_WIDTH, height: CREEPER_MODEL_HEIGHT,
    eyeHeight: CREEPER_EYE_HEIGHT, speed: 2.15, detectionRange: 16, attackRange: 3,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: withSpawnerLoot('creeper', [{ itemId: ItemId.Gunpowder, min: 0, max: 2 }]),
  }),
  spider: Object.freeze({
    kind: 'spider', disposition: 'hostile', maxHealth: 16, width: 1.4, height: 0.9,
    eyeHeight: 0.65, speed: 3.2, detectionRange: 16, attackRange: 1.55,
    attackDamage: 1, attackCooldownSeconds: 1.35,
    loot: withSpawnerLoot('spider', [{ itemId: ItemId.String, min: 0, max: 2 }]),
  }),
  mega_zombie: Object.freeze({
    kind: 'mega_zombie', disposition: 'hostile', maxHealth: MEGA_ZOMBIE_MAX_HEALTH,
    width: MEGA_ZOMBIE_WIDTH, height: MEGA_ZOMBIE_HEIGHT,
    eyeHeight: MEGA_ZOMBIE_EYE_HEIGHT, speed: MEGA_ZOMBIE_SPEED, detectionRange: 0,
    attackRange: MEGA_ZOMBIE_ATTACK_RANGE,
    attackDamage: MEGA_ZOMBIE_ATTACK_DAMAGE,
    attackCooldownSeconds: MEGA_ZOMBIE_ATTACK_COOLDOWN_SECONDS,
    loot: Object.freeze([]),
  }),
  pet_bee: Object.freeze({
    kind: 'pet_bee', disposition: 'passive', maxHealth: 20, width: BEE_BODY_WIDTH, height: BEE_BODY_HEIGHT,
    eyeHeight: 0.45, speed: 9.2, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: Object.freeze([]),
  }),
  pet_creeper: Object.freeze({
    kind: 'pet_creeper', disposition: 'passive', maxHealth: 20,
    width: PET_CREEPER_WIDTH, height: PET_CREEPER_HEIGHT,
    eyeHeight: CREEPER_EYE_HEIGHT * PET_CREEPER_MODEL_SCALE, speed: 4.4, detectionRange: 0, attackRange: 0,
    attackDamage: 0, attackCooldownSeconds: 1,
    loot: Object.freeze([]),
  }),
});

export function getMobDefinition(kind: MobKind): MobDefinition {
  return MOB_DEFINITIONS[kind];
}

export function isHostileMob(kind: MobKind): boolean {
  return MOB_DEFINITIONS[kind].disposition === 'hostile';
}
