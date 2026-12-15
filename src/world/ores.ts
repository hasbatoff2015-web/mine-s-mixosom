import { BlockId } from '../blocks';
import { hashCoords, mulberry32 } from './noise';

/**
 * Each ore keeps its own salt. Adding coal veins consumes only the coal
 * stream, so iron, gold, redstone, diamond and titanium stay where they were.
 */

export const COAL_ORE_SALT = 41_011;
export const IRON_ORE_SALT = 41_022;
export const GOLD_ORE_SALT = 41_033;
export const REDSTONE_ORE_SALT = 41_044;
export const DIAMOND_ORE_SALT = 41_055;
export const TITANIUM_ORE_SALT = 41_066;

export interface OreRule {
  readonly block: BlockId;
  readonly minY: number;
  readonly maxY: number;
  readonly veins: number;
  /** Placement attempts along the vein. Not a guaranteed block count. */
  readonly size: number;
  readonly salt: number;
  /** Inclusive Y where the triangular weight peaks. */
  readonly peakY: number;
  /**
   * Added to the triangle so a band is not empty away from the peak.
   * 0 is a strict triangle. 1 is uniform.
   */
  readonly weightFloor: number;
  /** Chance to skip a block that touches cave air. 0 disables the roll. */
  readonly exposureSkip: number;
  readonly extraVeinChance?: number;
  readonly spawnChance?: number;
}

/**
 * Starting point for the V4 pass. Counts below are placed blocks, measured
 * on 20 seeds × 5×5 chunks, not these attempt budgets.
 */
export const ORE_RULES: readonly OreRule[] = [
  {
    block: BlockId.CoalOre, minY: 28, maxY: 61, veins: 12, size: 6,
    salt: COAL_ORE_SALT, peakY: 52, weightFloor: 0.28, exposureSkip: 0.4,
  },
  {
    block: BlockId.IronOre, minY: 8, maxY: 52, veins: 10, size: 5,
    salt: IRON_ORE_SALT, peakY: 34, weightFloor: 0.55, exposureSkip: 0,
  },
  {
    block: BlockId.GoldOre, minY: 4, maxY: 32, veins: 4, size: 4,
    salt: GOLD_ORE_SALT, peakY: 14, weightFloor: 0.22, exposureSkip: 0,
  },
  {
    block: BlockId.RedstoneOre, minY: 3, maxY: 18, veins: 5, size: 4,
    salt: REDSTONE_ORE_SALT, peakY: 8, weightFloor: 0.18, exposureSkip: 0,
  },
  {
    block: BlockId.DiamondOre, minY: 3, maxY: 12, veins: 1, size: 4,
    salt: DIAMOND_ORE_SALT, peakY: 5, weightFloor: 0.08, exposureSkip: 0.75,
    spawnChance: 0.25, extraVeinChance: 0.08,
  },
  {
    block: BlockId.TitaniumOre, minY: 4, maxY: 10, veins: 1, size: 3,
    salt: TITANIUM_ORE_SALT, peakY: 6, weightFloor: 0.04, exposureSkip: 0.9,
    spawnChance: 0.12,
  },
];

export interface OreHost {
  readonly numericSeed: number;
  isReplaceableStone(x: number, y: number, z: number): boolean;
  isExposedToCave(x: number, y: number, z: number): boolean;
}

export interface OreBlock {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const weightTables = new Map<string, Float64Array>();

function weightAt(rule: OreRule, y: number): number {
  if (y <= rule.peakY) {
    const span = Math.max(1, rule.peakY - rule.minY);
    const rise = (y - rule.minY + 1) / (span + 1);
    return rule.weightFloor + (1 - rule.weightFloor) * rise;
  }
  const span = Math.max(1, rule.maxY - rule.peakY);
  const fall = (rule.maxY - y + 1) / (span + 1);
  return rule.weightFloor + (1 - rule.weightFloor) * fall;
}

function weightTable(rule: OreRule): Float64Array {
  const key = `${rule.block}:${rule.minY}:${rule.maxY}:${rule.peakY}:${rule.weightFloor}`;
  const cached = weightTables.get(key);
  if (cached) return cached;
  const table = new Float64Array(rule.maxY - rule.minY + 1);
  let sum = 0;
  for (let y = rule.minY; y <= rule.maxY; y += 1) {
    sum += weightAt(rule, y);
    table[y - rule.minY] = sum;
  }
  weightTables.set(key, table);
  return table;
}

export function sampleOreY(rule: OreRule, rng: () => number): number {
  const table = weightTable(rule);
  const target = rng() * table[table.length - 1]!;
  let lo = 0;
  let hi = table.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (table[mid]! < target) lo = mid + 1;
    else hi = mid;
  }
  return rule.minY + lo;
}

/**
 * World-space vein for one origin chunk. Callers that own a different chunk
 * must ignore blocks outside it. The walk is not clamped to the chunk, so a
 * vein can cross a border without being regenerated from the far side's RNG.
 */
export function planOreBlocks(
  host: OreHost,
  rule: OreRule,
  originChunkX: number,
  originChunkZ: number,
): readonly OreBlock[] {
  const rng = mulberry32(hashCoords(host.numericSeed + rule.salt, originChunkX, 0, originChunkZ));
  if (rule.spawnChance !== undefined && rng() > rule.spawnChance) return [];
  let veins = rule.veins;
  if ((rule.extraVeinChance ?? 0) > 0 && rng() < (rule.extraVeinChance ?? 0)) veins += 1;
  const placed: OreBlock[] = [];
  const baseX = originChunkX * 16;
  const baseZ = originChunkZ * 16;
  for (let vein = 0; vein < veins; vein += 1) {
    let x = baseX + Math.floor(rng() * 16);
    let y = sampleOreY(rule, rng);
    let z = baseZ + Math.floor(rng() * 16);
    for (let step = 0; step < rule.size; step += 1) {
      const stone = host.isReplaceableStone(x, y, z);
      const exposed = stone && rule.exposureSkip > 0 && host.isExposedToCave(x, y, z);
      const skipped = exposed && rng() < rule.exposureSkip;
      if (stone && !skipped) placed.push({ x, y, z });
      x += Math.floor(rng() * 3) - 1;
      const nextY = y + Math.floor(rng() * 3) - 1;
      y = Math.max(rule.minY, Math.min(rule.maxY, nextY));
      z += Math.floor(rng() * 3) - 1;
    }
  }
  return placed;
}
