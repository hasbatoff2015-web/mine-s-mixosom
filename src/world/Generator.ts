import { BlockId, getBlockDefinition } from '../blocks';
import { CHUNK_SIZE, MAX_GENERATED_SURFACE, SEA_LEVEL, WORLD_HEIGHT } from '../core/constants';
import { Chunk } from './Chunk';
import { decorateWildGourds } from './gourdDecorations';
import {
  applyHydrologyHeight,
  hydrologyAt,
  LAND_MIN_SURFACE,
  waterBiomeAt,
  type HydrologyRegion,
  type WaterBiome,
} from './hydrology';
import { CaveField } from './caves';
import { fbm2D, hashCoords, mulberry32, random01, smoothstep, valueNoise2D } from './noise';
import { ORE_RULES, planOreBlocks, type OreBlock, type OreRule } from './ores';
import { treeCells, type TreeKind } from './trees';

export type { HydrologyRegion, WaterBiome };

/** Independent of ore/tree/plant/cane streams. */
const SUBMERGED_SURFACE_SALT = 7129;

export type Biome = 'plains' | 'forest' | 'desert' | 'snowy_plains';

export const BIOME_CODES: Readonly<Record<Biome, number>> = {
  plains: 0,
  forest: 1,
  desert: 2,
  snowy_plains: 3,
};

export const DESERT_THRESHOLD = 0.24;
export const FOREST_THRESHOLD = -0.14;
/** Calibrated over eight 2048×2048 samples: ~9.1% of above-sea land. */
export const SNOWY_THRESHOLD = -0.36;

export function biomeCode(biome: Biome): number {
  return BIOME_CODES[biome];
}

export { TREE_BLOCKS, treeCells, type TreeKind } from './trees';

const BIOME_SPAWN_PENALTY: Readonly<Record<Biome, number>> = {
  plains: 0,
  forest: 18,
  snowy_plains: 42,
  desert: 80,
};

export type { OreBlock, OreRule } from './ores';
export { ORE_RULES, planOreBlocks, sampleOreY } from './ores';

/**
 * Ordinary cave carving stops this many blocks below the local (3×3 min) terrain roof.
 * Intentional 1×1 surface mouths are disabled; underground networks stay intact.
 */
export const CAVE_ROOF_DEPTH = 4;

/** Solid Stone that always sits on top of Bedrock and cannot be carved or replaced by lava. */
export const BEDROCK_COVER_DEPTH = 1;
/** Inclusive Y of the world-wide Stone cap. Bedrock stays at Y 0–2. */
export const STONE_CAP_TOP_Y = 3;

export function stoneCapY(_bedrockTop: number): number {
  return STONE_CAP_TOP_Y;
}

export function minCaveY(_bedrockTop: number): number {
  return STONE_CAP_TOP_Y + 1;
}

/** Deepest Y a generated cave-lava pond surface may occupy. */
export const LAVA_POND_MAX_SURFACE_Y = 12;

/** Ordinary generated ponds are 1–3 source layers, never a tall lava wall. */
export const LAVA_POND_MAX_DEPTH = 3;

/** World-space lattice for pond attempts. Ponds may straddle chunk borders. */
export const LAVA_POND_CELL = 16;

/** Skip tiny fragments that would look like the old scatter. */
const LAVA_POND_MIN_COLUMNS = 4;

/** Cave deposits use a separate world-space lattice and never consume ore RNG. */
export const CAVE_DEPOSIT_CELL_XZ = 12;
export const CAVE_DEPOSIT_CELL_Y = 10;
export const CAVE_DEPOSIT_MIN_Y = 14;
export const CAVE_DEPOSIT_MAX_Y = 54;
const CAVE_DEPOSIT_MAX_RADIUS_XZ = 3.9;
const CAVE_DEPOSIT_MAX_RADIUS_Y = 2.2;
const CAVE_DEPOSIT_CHANCE = 0.20;

type CaveDepositKind = 'gravel' | 'clay';

interface CaveDepositPlan {
  readonly cellX: number;
  readonly cellY: number;
  readonly cellZ: number;
  readonly kind: CaveDepositKind;
  readonly block: BlockId.Gravel | BlockId.Clay;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly radiusZ: number;
}

interface CaveDepositVoxel {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const HORIZONTAL_NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

interface LavaPondPlan {
  readonly cx: number;
  readonly cz: number;
  readonly radius: number;
  readonly depth: number;
}

interface LavaPondColumn {
  readonly x: number;
  readonly z: number;
  readonly depth: number;
}

export interface ColumnInfo {
  biome: Biome;
  /** Mask-classified basin. Dry coasts may still be lake/ocean. */
  hydrologyRegion: HydrologyRegion;
  /** Wet columns only: `none` whenever `height >= SEA_LEVEL`. */
  waterBiome: WaterBiome;
  height: number;
  legacyHeight: number;
  base: number;
  hills: number;
  mountain: number;
  climate: number;
  dryness: number;
  waterMask: number;
}

export interface SpawnColumn {
  readonly x: number;
  readonly z: number;
  readonly biome: Biome;
  readonly height: number;
  readonly mountain: number;
}

/** Lower is better: plains, low mountains, closer to origin. */
export function spawnColumnScore(column: SpawnColumn, originX = 0, originZ = 0): number {
  return BIOME_SPAWN_PENALTY[column.biome]
    + column.mountain * 3.2
    + Math.hypot(column.x - originX, column.z - originZ) * 0.04;
}

/**
 * Rank nearby grass columns for a new-world spawn. Uses column noise and the entrance plan,
 * so it does not generate chunks during menu/create.
 */
export function collectSpawnColumns(
  generator: TerrainGenerator,
  originX = 0,
  originZ = 0,
  radius = 192,
  step = 8,
): SpawnColumn[] {
  const columns: SpawnColumn[] = [];
  for (let z = originZ - radius; z <= originZ + radius; z += step) {
    for (let x = originX - radius; x <= originX + radius; x += step) {
      if (!generator.isSafeSpawnColumn(x, z)) continue;
      const column = generator.columnAt(x, z);
      columns.push({
        x,
        z,
        biome: column.biome,
        height: column.height,
        mountain: column.mountain,
      });
    }
  }
  columns.sort((a, b) => spawnColumnScore(a, originX, originZ) - spawnColumnScore(b, originX, originZ));
  return columns;
}

const MIN_SURFACE = LAND_MIN_SURFACE;
const BASE_HEIGHT = 66;
const MAX_SURFACE = MAX_GENERATED_SURFACE;

export const WORLDGEN_HEIGHT_ROWS_PER_SLICE = 6;
export const WORLDGEN_COLUMNS_PER_SLICE = 16;

export type TerrainGenPhase =
  | 'heights'
  | 'columns'
  | 'remnants'
  | 'lava'
  | 'ores'
  | 'deposits'
  | 'decorate'
  | 'cane'
  | 'gourds';

export interface TerrainGenJob {
  readonly chunk: Chunk;
  phase: TerrainGenPhase;
  remnants?: Array<[number, number, number]>;
  cursor: number;
  readonly heights: Int16Array;
  readonly biomes: Uint8Array;
  readonly halo: number;
  elapsedMs: number;
}

const FACE_OFFSETS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

export class TerrainGenerator {
  readonly numericSeed: number;
  readonly caves: CaveField;
  private readonly carved = new Uint8Array(WORLD_HEIGHT);
  private readonly caveDepositCache = new Map<string, readonly CaveDepositVoxel[] | null>();
  // Shared by the height halo and deposits. Each slot is tagged with both
  // coordinates, so eviction and traversal order cannot change terrain.
  private readonly caveColumnCache = new Array<{ x: number; z: number; column: ColumnInfo; roof?: number } | undefined>(8192);
  private readonly orePlanCache = new Map<string, readonly OreBlock[]>();

  constructor(readonly seed: string) {
    this.numericSeed = hashCoords(0x51f15e, ...this.seedParts(seed));
    this.caves = new CaveField(this.numericSeed, (x, z) => this.caveColumnAt(x, z).height);
  }

  columnAt(x: number, z: number): ColumnInfo {
    const climate = fbm2D(this.numericSeed + 301, x / 150, z / 150, 3);
    const dryness = fbm2D(this.numericSeed + 733, x / 210, z / 210, 3);
    const biome: Biome = dryness > DESERT_THRESHOLD
      ? 'desert'
      : climate < SNOWY_THRESHOLD
        ? 'snowy_plains'
        : climate < FOREST_THRESHOLD
          ? 'forest'
          : 'plains';
    const broad = fbm2D(this.numericSeed + 17, x / 120, z / 120, 4);
    const detail = fbm2D(this.numericSeed + 47, x / 36, z / 36, 3);
    // Snow is carved out of the former cold forest range, so it deliberately
    // keeps the exact old forest terrain multiplier.
    const biomeDetail = biome === 'desert' ? 0.75 : biome === 'forest' || biome === 'snowy_plains' ? 1.05 : 0.9;
    const base = BASE_HEIGHT + broad * 4 + detail * 1.5 * biomeDetail;
    const hillField = fbm2D(this.numericSeed + 91, x / 72, z / 72, 3);
    const hills = Math.max(0, hillField - 0.12) * 8;
    const mountainField = fbm2D(this.numericSeed + 201, x / 260, z / 260, 3);
    const mountainMask = smoothstep(0.16, 0.46, mountainField);
    const mountainAmp = 10 + (fbm2D(this.numericSeed + 277, x / 180, z / 180, 2) + 1) * 5;
    const mountain = mountainMask * mountainAmp;
    const legacyHeight = Math.max(MIN_SURFACE, Math.min(MAX_SURFACE, Math.floor(base + hills + mountain)));
    const hydro = hydrologyAt(this.numericSeed, x, z);
    const height = applyHydrologyHeight(legacyHeight, hydro);
    return {
      biome,
      hydrologyRegion: hydro.hydrologyRegion,
      waterBiome: waterBiomeAt(height, hydro.hydrologyRegion),
      height,
      legacyHeight,
      base,
      hills,
      mountain,
      climate,
      dryness,
      waterMask: hydro.waterMask,
    };
  }

  generate(chunk: Chunk): void {
    const job = this.beginGenerate(chunk);
    while (!this.advanceGenerate(job, CHUNK_SIZE * CHUNK_SIZE)) {
      // finish every remaining phase; tests and the server still need a complete chunk.
    }
  }

  beginGenerate(chunk: Chunk): TerrainGenJob {
    const halo = 1;
    const stride = CHUNK_SIZE + halo * 2;
    return {
      chunk,
      phase: 'heights',
      cursor: 0,
      heights: new Int16Array(stride * stride),
      biomes: new Uint8Array(stride * stride),
      halo,
      elapsedMs: 0,
    };
  }

  /**
   * One bounded generation slice. Heights are filled a few halo rows at a time,
   * terrain columns in batches, then each feature pass is its own slice.
   * Returns true when the chunk is fully generated (not yet inserted into the world).
   */
  advanceGenerate(job: TerrainGenJob, columnBudget = WORLDGEN_COLUMNS_PER_SLICE): boolean {
    if (job.phase === 'heights') {
      const stride = CHUNK_SIZE + job.halo * 2;
      const rows = Math.max(1, Math.min(WORLDGEN_HEIGHT_ROWS_PER_SLICE, stride - job.cursor));
      for (let i = 0; i < rows; i += 1) this.fillHeightRow(job, job.cursor + i);
      job.cursor += rows;
      if (job.cursor >= stride) {
        job.phase = 'columns';
        job.cursor = 0;
      }
      return false;
    }
    if (job.phase === 'columns') {
      const total = CHUNK_SIZE * CHUNK_SIZE;
      const limit = Math.max(1, Math.min(columnBudget, total - job.cursor));
      for (let i = 0; i < limit; i += 1) {
        const index = job.cursor + i;
        const localZ = Math.floor(index / CHUNK_SIZE);
        const localX = index - localZ * CHUNK_SIZE;
        this.fillTerrainColumn(job, localX, localZ);
      }
      job.cursor += limit;
      if (job.cursor >= total) {
        job.phase = 'remnants';
        job.cursor = 0;
      }
      return false;
    }
    if (job.phase === 'remnants') {
      // Defer all removals until every row has read the same carved terrain.
      const end = Math.min(CHUNK_SIZE, job.cursor + Math.max(1, Math.floor(columnBudget / CHUNK_SIZE)));
      const pending = job.remnants ??= [];
      this.collectEnclosedRemnants(job.chunk, job.cursor, end, pending);
      job.cursor = end;
      if (end === CHUNK_SIZE) {
        for (const [x, y, z] of pending) job.chunk.set(x, y, z, BlockId.Air);
        job.remnants = undefined;
        job.cursor = 0;
        job.phase = 'lava';
      }
      return false;
    }
    if (job.phase === 'lava') {
      this.placeLavaLakes(job.chunk, job.heights, job.halo);
      job.phase = 'ores';
      return false;
    }
    if (job.phase === 'ores') {
      // A cold vein plan can cross multiple columns. Yield between rules,
      // preserving their order and the full synchronous generation path.
      const end = columnBudget >= CHUNK_SIZE * CHUNK_SIZE ? ORE_RULES.length : job.cursor + 1;
      this.generateOres(job.chunk, job.cursor, end);
      job.cursor = end;
      if (end === ORE_RULES.length) {
        job.cursor = 0;
        job.phase = 'deposits';
      }
      return false;
    }
    if (job.phase === 'deposits') {
      this.generateCaveDeposits(job.chunk);
      job.phase = 'decorate';
      return false;
    }
    if (job.phase === 'decorate') {
      this.decorate(job.chunk);
      job.phase = 'cane';
      return false;
    }
    if (job.phase === 'cane') {
      this.decorateSugarCane(job.chunk);
      job.phase = 'gourds';
      return false;
    }
    this.decorateGourds(job.chunk);
    job.chunk.generated = true;
    job.chunk.dirty = true;
    return true;
  }

  private solidForRemnant(block: number): boolean {
    return block !== BlockId.Air && block !== BlockId.Water && block !== BlockId.Lava;
  }

  /** Drop fully enclosed 1–4 block stone remnants after the column carve. */
  private collectEnclosedRemnants(
    chunk: Chunk, firstRow: number, endRow: number, pending: Array<[number, number, number]>,
  ): void {
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    for (let z = firstRow; z < endRow; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        if (!this.caves.mayCarve(worldX + x, worldZ + z)) continue;
        const height = chunk.surfaceHeights[z * CHUNK_SIZE + x] ?? 0;
        const cap = stoneCapY(this.bedrockHeight(worldX + x, worldZ + z));
        for (let y = cap + 1; y < height; y += 1) {
          // Two vertical supports already rule out an isolated fragment.
          // Only potential tips need horizontal or cross-border queries.
          if (!this.solidForRemnant(chunk.get(x, y, z))) continue;
          if (this.solidForRemnant(chunk.get(x, y - 1, z))
            && this.solidForRemnant(chunk.get(x, y + 1, z))) continue;
          if (!this.isRemnantCandidate(chunk, x, y, z)) continue;
          const remnant = this.enclosedRemnant(worldX + x, y, worldZ + z, chunk);
          if (remnant) {
            for (const cell of remnant) {
              const localX = cell[0] - worldX;
              const localZ = cell[2] - worldZ;
              if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) continue;
              pending.push([localX, cell[1], localZ]);
            }
          }
        }
      }
    }
  }

  private isRemnantCandidate(chunk: Chunk, x: number, y: number, z: number): boolean {
    let solid = 0;
    let air = false;
    for (const [dx, dy, dz] of FACE_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE) {
        if (this.baseCaveAir(chunk.x * CHUNK_SIZE + nx, ny, chunk.z * CHUNK_SIZE + nz)) air = true;
        else solid++;
      } else {
        const block = chunk.get(nx, ny, nz);
        if (block === BlockId.Air) air = true;
        else if (this.solidForRemnant(block)) solid++;
      }
      if (solid > 1) return false;
    }
    return air;
  }

  private fillHeightRow(job: TerrainGenJob, hz: number): void {
    const worldX = job.chunk.x * CHUNK_SIZE;
    const worldZ = job.chunk.z * CHUNK_SIZE;
    const stride = CHUNK_SIZE + job.halo * 2;
    for (let hx = 0; hx < stride; hx += 1) {
      const column = this.caveColumnAt(worldX + hx - job.halo, worldZ + hz - job.halo);
      const index = hz * stride + hx;
      job.heights[index] = column.height;
      job.biomes[index] = biomeCode(column.biome);
    }
  }

  private fillTerrainColumn(job: TerrainGenJob, localX: number, localZ: number): void {
    const chunk = job.chunk;
    const halo = job.halo;
    const heights = job.heights;
    const biomes = job.biomes;
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    const stride = CHUNK_SIZE + halo * 2;
    const x = worldX + localX;
    const z = worldZ + localZ;
    const hx = localX + halo;
    const hz = localZ + halo;
    const height = heights[hz * stride + hx]!;
    const code = biomes[hz * stride + hx]!;
    const desert = code === BIOME_CODES.desert;
    const snowy = code === BIOME_CODES.snowy_plains;
    const columnIndex = localZ * CHUNK_SIZE + localX;
    chunk.surfaceHeights[columnIndex] = height;
    chunk.biomeCodes[columnIndex] = code;
    let roof = height;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        roof = Math.min(roof, heights[(hz + dz) * stride + hx + dx]!);
      }
    }
    roof -= CAVE_ROOF_DEPTH;
    this.terrainEntry(x, z).roof = roof;
    const floor = this.bedrockHeight(x, z);
    const cap = stoneCapY(floor);
    const fillTop = Math.max(height, SEA_LEVEL);
    this.caves.fillCarvedColumn(x, z, this.carved);
    const first = Math.max(cap + 1, minCaveY(floor));
    for (let y = 0; y <= fillTop; y += 1) {
      let block = BlockId.Air;
      if (y <= floor) block = BlockId.Bedrock;
      else if (y <= cap) block = BlockId.Stone;
      else if (y < height - (desert ? 4 : 3)) block = BlockId.Stone;
      else if (y < height) block = desert ? BlockId.Sandstone : BlockId.Dirt;
      else if (y === height) {
        block = height < SEA_LEVEL
          ? this.submergedSurfaceBlock(x, z, desert, snowy)
          : desert ? BlockId.Sand : snowy ? BlockId.SnowBlock : BlockId.GrassBlock;
      } else if (y <= SEA_LEVEL) block = snowy && y === SEA_LEVEL ? BlockId.Ice : BlockId.Water;

      if (y >= first && this.carved[y] && (y <= roof || this.canOpenRamp(x, y, z, roof))) {
        block = BlockId.Air;
      }
      chunk.set(localX, y, localZ, block);
    }
  }

  private submergedSurfaceBlock(x: number, z: number, desert: boolean, snowy: boolean): BlockId {
    if (desert) return BlockId.Sand;
    const roll = random01(this.numericSeed + SUBMERGED_SURFACE_SALT, x, 3, z);
    if (snowy) {
      if (roll < 0.50) return BlockId.Dirt;
      if (roll < 0.82) return BlockId.Gravel;
      return BlockId.Stone;
    }
    if (roll < 0.46) return BlockId.Dirt;
    if (roll < 0.72) return BlockId.Gravel;
    if (roll < 0.88) return BlockId.Clay;
    return BlockId.Sand;
  }

  bedrockHeight(x: number, z: number): number {
    return Math.floor(random01(this.numericSeed + 9001, x, 0, z) * 3);
  }

  isCave(x: number, y: number, z: number, surfaceY: number): boolean {
    const floor = this.bedrockHeight(x, z);
    if (y < minCaveY(floor) || y > surfaceY || y > MAX_GENERATED_SURFACE) return false;
    return this.baseCaveAir(x, y, z);
  }

  /** Local 3×3 terrain roof minus {@link CAVE_ROOF_DEPTH}, cached per column. */
  private carveRoof(x: number, z: number): number {
    const entry = this.terrainEntry(x, z);
    if (entry.roof !== undefined) return entry.roof;
    let roof = entry.column.height;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        roof = Math.min(roof, this.caveColumnAt(x + dx, z + dz).height);
      }
    }
    roof -= CAVE_ROOF_DEPTH;
    entry.roof = roof;
    return roof;
  }

  // Keep the entire 3×3 apron dry so no sea or lake drains into a ramp.
  private canOpenRamp(x: number, y: number, z: number, roof: number): boolean {
    if (roof + CAVE_ROOF_DEPTH < SEA_LEVEL || !this.caves.isEntrance(x, y, z)) return false;
    const top = this.caveColumnAt(x, z).height;
    if (y !== top) return y < top;
    // At the rim, keep only cells belonging to a complete 2×2 opening.
    // Test the raw plan across chunk borders, without recursive cleanup.
    for (const dx of [-1, 1]) {
      if (!this.rawOpening(x + dx, z)) continue;
      for (const dz of [-1, 1]) {
        if (this.rawOpening(x, z + dz) && this.rawOpening(x + dx, z + dz)) return true;
      }
    }
    return false;
  }

  private rawOpening(x: number, z: number): boolean {
    return this.caves.isEntrance(x, this.caveColumnAt(x, z).height, z)
      && this.carveRoof(x, z) + CAVE_ROOF_DEPTH >= SEA_LEVEL;
  }

  /** Cave air from the carver only. Does not include singleton cleanup. */
  private baseCaveAir(x: number, y: number, z: number): boolean {
    // Exposure queries are mostly solid. Resolve the 3x3 roof only when
    // the carver actually hits. The roof includes the center's height.
    if (y <= STONE_CAP_TOP_Y || !this.caves.isCarved(x, y, z)) return false;
    const roof = this.carveRoof(x, z);
    return y <= roof || this.canOpenRamp(x, y, z, roof);
  }

  /**
   * Stone component of at most four blocks whose every outside face is cave
   * air. Curved tunnels can pinch off a one- to three-block remnant. Anything
   * that connects to the cap, the roof, or a larger stone mass stays.
   */
  private enclosedRemnant(x: number, y: number, z: number, chunk?: Chunk): Array<[number, number, number]> | undefined {
    if (!this.caves.mayCarve(x, z)) return undefined;
    const cells: Array<[number, number, number]> = [[x, y, z]];
    const open = (nx: number, ny: number, nz: number): boolean => {
      if (!chunk) return this.baseCaveAir(nx, ny, nz);
      const localX = nx - chunk.x * CHUNK_SIZE;
      const localZ = nz - chunk.z * CHUNK_SIZE;
      if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) {
        return this.baseCaveAir(nx, ny, nz);
      }
      const block = chunk.get(localX, ny, localZ);
      return block === BlockId.Air || block === BlockId.Water;
    };
    for (let index = 0; index < cells.length; index += 1) {
      const [cx, cy, cz] = cells[index]!;
      for (const [dx, dy, dz] of FACE_OFFSETS) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nz = cz + dz;
        if (open(nx, ny, nz)) continue;
        if (ny <= STONE_CAP_TOP_Y || ny >= WORLD_HEIGHT || ny > this.carveRoof(nx, nz)) return undefined;
        if (cells.some(([sx, sy, sz]) => sx === nx && sy === ny && sz === nz)) continue;
        cells.push([nx, ny, nz]);
        if (cells.length > 4) return undefined;
      }
    }
    return cells;
  }

  /** Exact terrain-pass cave Air query, including the local 3×3 roof guard. */
  isNaturalCaveAir(x: number, y: number, z: number): boolean {
    if (y <= STONE_CAP_TOP_Y || y >= WORLD_HEIGHT) return false;
    if (this.baseCaveAir(x, y, z)) return true;
    if (y > this.carveRoof(x, z)) return false;
    return this.enclosedRemnant(x, y, z) !== undefined;
  }

  private caveColumnAt(x: number, z: number): ColumnInfo {
    return this.terrainEntry(x, z).column;
  }

  private terrainEntry(x: number, z: number) {
    const slot = (z & 63) * 128 + (x & 127);
    const cached = this.caveColumnCache[slot];
    if (cached && cached.x === x && cached.z === z) return cached;
    const entry = { x, z, column: this.columnAt(x, z), roof: undefined };
    this.caveColumnCache[slot] = entry;
    return entry;
  }

  isSafeSpawnColumn(x: number, z: number): boolean {
    const column = this.columnAt(x, z);
    if (column.biome === 'desert' || column.height <= SEA_LEVEL) return false;
    return !this.caves.isEntrance(x, column.height, z);
  }

  /** Lowest deep-cave stone floor in the lava band, or undefined if none. */
  caveFloorStoneY(x: number, z: number): number | undefined {
    const surface = this.columnAt(x, z).height;
    const cap = stoneCapY(this.bedrockHeight(x, z));
    const maxY = Math.min(LAVA_POND_MAX_SURFACE_Y, surface - 8);
    if (maxY <= cap + 1) return undefined;
    for (let y = cap + 2; y <= maxY; y += 1) {
      if (!this.isCave(x, y, z, surface) || this.isCave(x, y - 1, z, surface)) continue;
      const stoneY = y - 1;
      if (stoneY <= cap) continue;
      return stoneY;
    }
    return undefined;
  }

  private pondPlan(cellX: number, cellZ: number): LavaPondPlan | undefined {
    if (random01(this.numericSeed + 8128, cellX, 3, cellZ) > 0.48) return undefined;
    const jitterX = random01(this.numericSeed + 8129, cellX, 4, cellZ);
    const jitterZ = random01(this.numericSeed + 8130, cellX, 5, cellZ);
    const sizeRoll = random01(this.numericSeed + 8131, cellX, 6, cellZ);
    const depthRoll = random01(this.numericSeed + 8132, cellX, 7, cellZ);
    const radius = sizeRoll < 0.62
      ? 1.7 + (sizeRoll / 0.62) * 0.9
      : sizeRoll < 0.9
        ? 2.6 + ((sizeRoll - 0.62) / 0.28) * 1.4
        : 4.0 + ((sizeRoll - 0.9) / 0.1) * 2.0;
    return {
      cx: cellX * LAVA_POND_CELL + 2 + Math.floor(jitterX * (LAVA_POND_CELL - 4)),
      cz: cellZ * LAVA_POND_CELL + 2 + Math.floor(jitterZ * (LAVA_POND_CELL - 4)),
      radius,
      depth: 1 + Math.floor(depthRoll * LAVA_POND_MAX_DEPTH),
    };
  }

  private inPondFootprint(x: number, z: number, pond: LavaPondPlan): boolean {
    const dx = x - pond.cx;
    const dz = z - pond.cz;
    const warp = valueNoise2D(this.numericSeed + 9041, x / 5.5, z / 5.5);
    const radius = pond.radius * (0.84 + warp * 0.28);
    return dx * dx + dz * dz <= radius * radius;
  }

  private placeLavaLakes(chunk: Chunk, heights: Int16Array, halo: number): void {
    void heights;
    void halo;
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    const minCellX = Math.floor(worldX / LAVA_POND_CELL) - 1;
    const maxCellX = Math.floor((worldX + CHUNK_SIZE - 1) / LAVA_POND_CELL) + 1;
    const minCellZ = Math.floor(worldZ / LAVA_POND_CELL) - 1;
    const maxCellZ = Math.floor((worldZ + CHUNK_SIZE - 1) / LAVA_POND_CELL) + 1;
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        const pond = this.pondPlan(cellX, cellZ);
        if (!pond) continue;
        const reach = Math.ceil(pond.radius + 2);
        if (pond.cx + reach < worldX || pond.cx - reach >= worldX + CHUNK_SIZE) continue;
        if (pond.cz + reach < worldZ || pond.cz - reach >= worldZ + CHUNK_SIZE) continue;
        const centerFloor = this.caveFloorStoneY(pond.cx, pond.cz);
        if (centerFloor === undefined) continue;
        const enclosed = this.enclosedPondColumns(pond, centerFloor);
        if (!enclosed) continue;
        this.fillPondInChunk(chunk, enclosed, centerFloor);
      }
    }
  }

  /**
   * Deterministic solid query in world coordinates. Does not treat an
   * ungenerated neighbor chunk as a wall — cave air on the other side of a
   * chunk border is still Air.
   */
  terrainSolid(x: number, y: number, z: number): boolean {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const surface = this.columnAt(x, z).height;
    const floor = this.bedrockHeight(x, z);
    if (y <= floor) return true;
    if (y <= stoneCapY(floor)) return true;
    if (y > surface) return false;
    return !this.isCave(x, y, z, surface);
  }

  /**
   * Flat cave-floor columns inside the irregular ellipse. Columns on a drop
   * (different `caveFloorStoneY`) are excluded instead of being filled.
   */
  private collectFlatPondColumns(pond: LavaPondPlan, centerFloor: number): LavaPondColumn[] {
    const reach = Math.ceil(pond.radius + 2);
    const columns: LavaPondColumn[] = [];
    for (let wz = pond.cz - reach; wz <= pond.cz + reach; wz += 1) {
      for (let wx = pond.cx - reach; wx <= pond.cx + reach; wx += 1) {
        if (!this.inPondFootprint(wx, wz, pond)) continue;
        if (this.caveFloorStoneY(wx, wz) !== centerFloor) continue;
        const cap = stoneCapY(this.bedrockHeight(wx, wz));
        const depth = Math.min(pond.depth, centerFloor - (cap + 1), LAVA_POND_MAX_DEPTH);
        if (depth < 1) continue;
        const bottom = centerFloor - depth;
        if (!this.terrainSolid(wx, centerFloor, wz)) continue;
        if (!this.terrainSolid(wx, bottom - 1, wz)) continue;
        columns.push({ x: wx, z: wz, depth });
      }
    }
    return columns;
  }

  private pondColumnLeaks(
    column: LavaPondColumn,
    centerFloor: number,
    depths: ReadonlyMap<string, number>,
  ): boolean {
    const lavaTop = centerFloor - 1;
    const lavaBottom = centerFloor - column.depth;
    if (!this.terrainSolid(column.x, lavaBottom - 1, column.z)) return true;
    for (let y = lavaBottom; y <= lavaTop; y += 1) {
      for (const [dx, dz] of HORIZONTAL_NEIGHBORS) {
        const nx = column.x + dx;
        const nz = column.z + dz;
        const neighborDepth = depths.get(`${nx},${nz}`);
        if (neighborDepth !== undefined) {
          const neighborBottom = centerFloor - neighborDepth;
          if (y >= neighborBottom && y <= lavaTop) continue;
        }
        if (!this.terrainSolid(nx, y, nz)) return true;
      }
    }
    for (const [dx, dz] of HORIZONTAL_NEIGHBORS) {
      const nx = column.x + dx;
      const nz = column.z + dz;
      if (depths.has(`${nx},${nz}`)) continue;
      if (!this.terrainSolid(nx, centerFloor, nz)) return true;
    }
    return false;
  }

  private largestPondComponent(columns: readonly LavaPondColumn[]): LavaPondColumn[] {
    if (columns.length === 0) return [];
    const byKey = new Map<string, LavaPondColumn>(
      columns.map((column) => [`${column.x},${column.z}`, column]),
    );
    const seen = new Set<string>();
    let best: LavaPondColumn[] = [];
    for (const start of columns) {
      const startKey = `${start.x},${start.z}`;
      if (seen.has(startKey)) continue;
      const stack = [start];
      const component: LavaPondColumn[] = [];
      seen.add(startKey);
      while (stack.length > 0) {
        const cur = stack.pop()!;
        component.push(cur);
        for (const [dx, dz] of HORIZONTAL_NEIGHBORS) {
          const key = `${cur.x + dx},${cur.z + dz}`;
          if (seen.has(key) || !byKey.has(key)) continue;
          seen.add(key);
          stack.push(byKey.get(key)!);
        }
      }
      if (component.length > best.length) best = component;
    }
    return best;
  }

  /**
   * Shrink leaking perimeter cells until the remaining footprint is a closed
   * Stone basin, or reject the candidate. Never builds an artificial box.
   */
  private enclosedPondColumns(pond: LavaPondPlan, centerFloor: number): LavaPondColumn[] | undefined {
    let remaining = this.collectFlatPondColumns(pond, centerFloor);
    if (remaining.length < LAVA_POND_MIN_COLUMNS) return undefined;
    for (let iter = 0; iter < 24; iter += 1) {
      const depths = new Map<string, number>(
        remaining.map((column) => [`${column.x},${column.z}`, column.depth]),
      );
      const kept = remaining.filter((column) => !this.pondColumnLeaks(column, centerFloor, depths));
      if (kept.length === remaining.length) {
        const connected = this.largestPondComponent(kept);
        return connected.length >= LAVA_POND_MIN_COLUMNS ? connected : undefined;
      }
      remaining = kept;
      if (remaining.length < LAVA_POND_MIN_COLUMNS) return undefined;
    }
    return undefined;
  }

  private fillPondInChunk(chunk: Chunk, columns: readonly LavaPondColumn[], centerFloor: number): void {
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    const capY = STONE_CAP_TOP_Y;
    for (const column of columns) {
      const lx = column.x - worldX;
      const lz = column.z - worldZ;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
      const above = chunk.get(lx, centerFloor + 1, lz);
      const floor = chunk.get(lx, centerFloor, lz);
      if (above !== BlockId.Air && above !== BlockId.Lava) continue;
      if (!this.carvableBasinBlock(floor)) continue;
      const stack: number[] = [];
      for (let d = 1; d <= column.depth; d += 1) {
        const y = centerFloor - d;
        if (y <= capY) break;
        const here = chunk.get(lx, y, lz);
        if (!this.carvableBasinBlock(here)) break;
        stack.push(y);
      }
      if (stack.length === 0) continue;
      const bottom = stack[stack.length - 1]!;
      const support = chunk.get(lx, bottom - 1, lz);
      if (!this.solidSupportBlock(support)) continue;
      let otherLava = false;
      for (let y = 1; y <= LAVA_POND_MAX_SURFACE_Y + 1; y += 1) {
        if (y === centerFloor || stack.includes(y)) continue;
        if (chunk.get(lx, y, lz) === BlockId.Lava) otherLava = true;
      }
      if (otherLava) continue;
      chunk.set(lx, centerFloor, lz, BlockId.Air);
      for (const y of stack) chunk.set(lx, y, lz, BlockId.Lava);
    }
  }

  private carvableBasinBlock(block: BlockId): boolean {
    if (block === BlockId.Lava) return true;
    if (block === BlockId.Air || block === BlockId.Water || block === BlockId.Bedrock) return false;
    const definition = getBlockDefinition(block);
    return definition.solid === true && definition.liquid !== true;
  }

  private solidSupportBlock(block: BlockId): boolean {
    if (block === BlockId.Air || block === BlockId.Water || block === BlockId.Lava) return false;
    return getBlockDefinition(block).solid === true && getBlockDefinition(block).liquid !== true;
  }

  private orePlan(rule: OreRule, originChunkX: number, originChunkZ: number): readonly OreBlock[] {
    const key = `${rule.salt}:${originChunkX}:${originChunkZ}`;
    const cached = this.orePlanCache.get(key);
    if (cached) return cached;
    const planned = planOreBlocks(this, rule, originChunkX, originChunkZ);
    if (this.orePlanCache.size > 8_000) {
      const oldest = this.orePlanCache.keys().next().value as string | undefined;
      if (oldest !== undefined) this.orePlanCache.delete(oldest);
    }
    this.orePlanCache.set(key, planned);
    return planned;
  }

  private generateOres(chunk: Chunk, start: number, end: number): void {
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    for (let i = start; i < end; i++) {
      const rule = ORE_RULES[i]!;
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const planned = this.orePlan(rule, chunk.x + dx, chunk.z + dz);
          for (const block of planned) {
            if (block.x < worldX || block.x >= worldX + CHUNK_SIZE) continue;
            if (block.z < worldZ || block.z >= worldZ + CHUNK_SIZE) continue;
            const localX = block.x - worldX;
            const localZ = block.z - worldZ;
            // Check the material after carving, remnant cleanup and lava.
            // Protect the stone cap and submerged surface stone as before.
            if (block.y <= STONE_CAP_TOP_Y || chunk.get(localX, block.y, localZ) !== BlockId.Stone) continue;
            const column = localZ * CHUNK_SIZE + localX;
            const soil = chunk.biomeCodes[column] === BIOME_CODES.desert ? 4 : 3;
            if (block.y >= chunk.surfaceHeights[column]! - soil) continue;
            chunk.set(localX, block.y, localZ, rule.block);
          }
        }
      }
    }
  }

  private caveDepositPlan(cellX: number, cellY: number, cellZ: number): CaveDepositPlan | undefined {
    if (random01(this.numericSeed + 12_101, cellX, cellY, cellZ) > CAVE_DEPOSIT_CHANCE) return undefined;
    const cx = cellX * CAVE_DEPOSIT_CELL_XZ
      + Math.floor(random01(this.numericSeed + 12_102, cellX, cellY, cellZ) * CAVE_DEPOSIT_CELL_XZ);
    const cy = cellY * CAVE_DEPOSIT_CELL_Y
      + Math.floor(random01(this.numericSeed + 12_103, cellX, cellY, cellZ) * CAVE_DEPOSIT_CELL_Y);
    const cz = cellZ * CAVE_DEPOSIT_CELL_XZ
      + Math.floor(random01(this.numericSeed + 12_104, cellX, cellY, cellZ) * CAVE_DEPOSIT_CELL_XZ);
    if (cy < CAVE_DEPOSIT_MIN_Y || cy > CAVE_DEPOSIT_MAX_Y) return undefined;
    const gravel = random01(this.numericSeed + 12_105, cellX, cellY, cellZ) < 0.64;
    const size = random01(this.numericSeed + 12_106, cellX, cellY, cellZ);
    const stretch = random01(this.numericSeed + 12_107, cellX, cellY, cellZ);
    const baseRadius = gravel ? 2.35 + size * 1.05 : 1.85 + size * 0.85;
    return {
      cellX,
      cellY,
      cellZ,
      kind: gravel ? 'gravel' : 'clay',
      block: gravel ? BlockId.Gravel : BlockId.Clay,
      cx,
      cy,
      cz,
      radiusX: baseRadius * (0.86 + stretch * 0.26),
      radiusY: gravel ? 1.25 + size * 0.85 : 1.15 + size * 0.65,
      radiusZ: baseRadius * (1.12 - stretch * 0.26),
    };
  }

  /** Ores run first; this pass can replace only remaining natural Stone. */
  private generateCaveDeposits(chunk: Chunk): void {
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    const minCellX = Math.floor((worldX - CAVE_DEPOSIT_MAX_RADIUS_XZ) / CAVE_DEPOSIT_CELL_XZ);
    const maxCellX = Math.floor((worldX + CHUNK_SIZE - 1 + CAVE_DEPOSIT_MAX_RADIUS_XZ) / CAVE_DEPOSIT_CELL_XZ);
    const minCellY = Math.floor((CAVE_DEPOSIT_MIN_Y - CAVE_DEPOSIT_MAX_RADIUS_Y) / CAVE_DEPOSIT_CELL_Y);
    const maxCellY = Math.floor((CAVE_DEPOSIT_MAX_Y + CAVE_DEPOSIT_MAX_RADIUS_Y) / CAVE_DEPOSIT_CELL_Y);
    const minCellZ = Math.floor((worldZ - CAVE_DEPOSIT_MAX_RADIUS_XZ) / CAVE_DEPOSIT_CELL_XZ);
    const maxCellZ = Math.floor((worldZ + CHUNK_SIZE - 1 + CAVE_DEPOSIT_MAX_RADIUS_XZ) / CAVE_DEPOSIT_CELL_XZ);
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
        for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
          const plan = this.caveDepositPlan(cellX, cellY, cellZ);
          if (!plan) continue;
          if (plan.cx + plan.radiusX < worldX || plan.cx - plan.radiusX >= worldX + CHUNK_SIZE) continue;
          if (plan.cz + plan.radiusZ < worldZ || plan.cz - plan.radiusZ >= worldZ + CHUNK_SIZE) continue;
          this.placeCaveDeposit(chunk, plan);
        }
      }
    }
  }

  private placeCaveDeposit(chunk: Chunk, plan: CaveDepositPlan): void {
    const worldX = chunk.x * CHUNK_SIZE;
    const worldZ = chunk.z * CHUNK_SIZE;
    const voxels = this.caveDepositVoxels(plan);
    for (const voxel of voxels) {
      const localX = voxel.x - worldX;
      const localZ = voxel.z - worldZ;
      if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) continue;
      if (chunk.get(localX, voxel.y, localZ) !== BlockId.Stone) continue;
      if (this.touchesFluidInChunk(chunk, localX, voxel.y, localZ)) continue;
      if (plan.kind === 'gravel') {
        const below = chunk.get(localX, voxel.y - 1, localZ) as BlockId;
        if (!this.solidSupportBlock(below)) continue;
      }
      chunk.set(localX, voxel.y, localZ, plan.block);
    }
  }

  private caveDepositVoxels(plan: CaveDepositPlan): readonly CaveDepositVoxel[] {
    const cacheKey = `${plan.cellX},${plan.cellY},${plan.cellZ}`;
    const cached = this.caveDepositCache.get(cacheKey);
    if (cached !== undefined) return cached ?? [];
    const minX = Math.floor(plan.cx - plan.radiusX);
    const maxX = Math.ceil(plan.cx + plan.radiusX);
    const minY = Math.max(CAVE_DEPOSIT_MIN_Y, Math.floor(plan.cy - plan.radiusY));
    const maxY = Math.min(CAVE_DEPOSIT_MAX_Y, Math.ceil(plan.cy + plan.radiusY));
    const minZ = Math.floor(plan.cz - plan.radiusZ);
    const maxZ = Math.ceil(plan.cz + plan.radiusZ);
    // The ellipsoid and its six face neighbours fit in a one-cell halo.
    // Roof minima need a second halo. Index both in the same row-major grid.
    const stride = maxX - minX + 5;
    const index = (x: number, z: number) => (z - minZ + 2) * stride + x - minX + 2;
    const columns: ColumnInfo[] = [];
    for (let z = minZ - 2; z <= maxZ + 2; z += 1) {
      for (let x = minX - 2; x <= maxX + 2; x += 1) columns.push(this.caveColumnAt(x, z));
    }
    const roofs = new Int16Array(columns.length);
    const caps = new Int16Array(columns.length);
    for (let z = minZ - 1; z <= maxZ + 1; z += 1) {
      for (let x = minX - 1; x <= maxX + 1; x += 1) {
        const at = index(x, z);
        let roof = columns[at]!.height;
        for (let dz = -1; dz <= 1; dz += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            roof = Math.min(roof, columns[at + dz * stride + dx]!.height);
          }
        }
        roofs[at] = roof - CAVE_ROOF_DEPTH;
        caps[at] = stoneCapY(this.bedrockHeight(x, z));
      }
    }
    const naturalAir = (x: number, y: number, z: number): boolean => {
      const at = index(x, z);
      return y > caps[at]! && y <= roofs[at]! && this.caves.isCarved(x, y, z);
    };
    const naturalStone = (x: number, y: number, z: number): boolean => {
      const at = index(x, z);
      const column = columns[at]!;
      const soilDepth = column.biome === 'desert' ? 4 : 3;
      return y > caps[at]! && y < column.height - soilDepth && !naturalAir(x, y, z);
    };
    const candidates: CaveDepositVoxel[] = [];
    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const dx = (x - plan.cx) / plan.radiusX;
          const dy = (y - plan.cy) / plan.radiusY;
          const dz = (z - plan.cz) / plan.radiusZ;
          const warp = 0.88 + random01(this.numericSeed + 12_108, x, y, z) * 0.24;
          if (dx * dx + dy * dy + dz * dz > warp || !naturalStone(x, y, z)) continue;
          const caveSurface = ([
            [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
          ] as const).some(([ox, oy, oz]) => naturalAir(x + ox, y + oy, z + oz));
          if (!caveSurface) continue;
          if (plan.kind === 'gravel' && !naturalStone(x, y - 1, z)) continue;
          candidates.push({ x, y, z });
        }
      }
    }
    const largest = this.largestVoxelComponent(candidates);
    const minimum = plan.kind === 'gravel' ? 6 : 4;
    const maximum = plan.kind === 'gravel' ? 18 : 10;
    const result = largest.length < minimum ? [] : this.connectedVoxelSubset(largest, plan, maximum);
    if (this.caveDepositCache.size >= 512) {
      const oldest = this.caveDepositCache.keys().next().value as string | undefined;
      if (oldest !== undefined) this.caveDepositCache.delete(oldest);
    }
    this.caveDepositCache.set(cacheKey, result.length > 0 ? result : null);
    return result;
  }

  private largestVoxelComponent(voxels: readonly CaveDepositVoxel[]): CaveDepositVoxel[] {
    const byKey = new Map(voxels.map((voxel) => [`${voxel.x},${voxel.y},${voxel.z}`, voxel]));
    const seen = new Set<string>();
    let largest: CaveDepositVoxel[] = [];
    for (const voxel of voxels) {
      const start = `${voxel.x},${voxel.y},${voxel.z}`;
      if (seen.has(start)) continue;
      const stack = [voxel];
      const component: CaveDepositVoxel[] = [];
      seen.add(start);
      while (stack.length > 0) {
        const current = stack.pop()!;
        component.push(current);
        for (const [dx, dy, dz] of [
          [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
        ] as const) {
          const key = `${current.x + dx},${current.y + dy},${current.z + dz}`;
          if (seen.has(key) || !byKey.has(key)) continue;
          seen.add(key);
          stack.push(byKey.get(key)!);
        }
      }
      if (component.length > largest.length) largest = component;
    }
    return largest;
  }

  private connectedVoxelSubset(
    component: readonly CaveDepositVoxel[],
    plan: CaveDepositPlan,
    maximum: number,
  ): CaveDepositVoxel[] {
    if (component.length <= maximum) return [...component];
    const byKey = new Map(component.map((voxel) => [`${voxel.x},${voxel.y},${voxel.z}`, voxel]));
    const start = [...component].sort((a, b) => {
      const da = (a.x - plan.cx) ** 2 + (a.y - plan.cy) ** 2 + (a.z - plan.cz) ** 2;
      const db = (b.x - plan.cx) ** 2 + (b.y - plan.cy) ** 2 + (b.z - plan.cz) ** 2;
      return da - db || random01(this.numericSeed + 12_109, a.x, a.y, a.z)
        - random01(this.numericSeed + 12_109, b.x, b.y, b.z);
    })[0]!;
    const queue = [start];
    const selected: CaveDepositVoxel[] = [];
    const seen = new Set([`${start.x},${start.y},${start.z}`]);
    while (queue.length > 0 && selected.length < maximum) {
      const current = queue.shift()!;
      selected.push(current);
      const neighbors: CaveDepositVoxel[] = [];
      for (const [dx, dy, dz] of [
        [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
      ] as const) {
        const key = `${current.x + dx},${current.y + dy},${current.z + dz}`;
        const neighbor = byKey.get(key);
        if (!neighbor || seen.has(key)) continue;
        seen.add(key);
        neighbors.push(neighbor);
      }
      neighbors.sort((a, b) => random01(this.numericSeed + 12_110, a.x, a.y, a.z)
        - random01(this.numericSeed + 12_110, b.x, b.y, b.z));
      queue.push(...neighbors);
    }
    return selected;
  }

  private touchesFluidInChunk(chunk: Chunk, x: number, y: number, z: number): boolean {
    for (const [dx, dy, dz] of [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    ] as const) {
      const block = chunk.get(x + dx, y + dy, z + dz);
      if (block === BlockId.Lava || block === BlockId.Water) return true;
    }
    return false;
  }

  private decorate(chunk: Chunk): void {
    const rng = mulberry32(hashCoords(this.numericSeed + 1601, chunk.x, 0, chunk.z));
    const attempts = 10;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const x = 2 + Math.floor(rng() * (CHUNK_SIZE - 4));
      const z = 2 + Math.floor(rng() * (CHUNK_SIZE - 4));
      const worldX = chunk.x * CHUNK_SIZE + x;
      const worldZ = chunk.z * CHUNK_SIZE + z;
      const column = this.caveColumnAt(worldX, worldZ);
      if (column.height <= SEA_LEVEL || column.height >= WORLD_HEIGHT - 8) continue;
      if (chunk.get(x, column.height, z) === BlockId.Air) continue;
      if (column.biome === 'desert') {
        if (chunk.get(x, column.height, z) !== BlockId.Sand || rng() > 0.05) continue;
        const height = 2 + Math.floor(rng() * 2);
        for (let y = 1; y <= height; y += 1) chunk.set(x, column.height + y, z, BlockId.Cactus);
      } else {
        const expectedSurface = column.biome === 'snowy_plains' ? BlockId.SnowBlock : BlockId.GrassBlock;
        if (chunk.get(x, column.height, z) !== expectedSurface) continue;
        if (column.biome === 'forest' && rng() > 0.55) continue;
        if (column.biome === 'plains' && rng() > 0.10) continue;
        if (column.biome === 'snowy_plains' && rng() > 0.02) continue;
        const grove = fbm2D(this.numericSeed + 1703, worldX / 42, worldZ / 42, 2);
        if (column.biome === 'forest' && grove < -0.35 && rng() > 0.5) continue;
        const kind: TreeKind = column.biome === 'snowy_plains'
          ? 'spruce'
          : column.biome === 'plains'
            ? 'oak'
            : this.forestTreeKind(rng());
        const height = kind === 'oak'
          ? 4 + Math.floor(rng() * 2)
          : kind === 'birch'
            ? 5 + Math.floor(rng() * 3)
            : 6 + Math.floor(rng() * 3);
        this.placeTree(chunk, x, column.height + 1, z, kind, height);
      }
    }
    this.decoratePlants(chunk, rng);
  }

  private decoratePlants(chunk: Chunk, rng: () => number): void {
    for (let attempt = 0; attempt < 52; attempt += 1) {
      const x = Math.floor(rng() * CHUNK_SIZE);
      const z = Math.floor(rng() * CHUNK_SIZE);
      const worldX = chunk.x * CHUNK_SIZE + x;
      const worldZ = chunk.z * CHUNK_SIZE + z;
      const column = this.caveColumnAt(worldX, worldZ);
      if (column.height <= SEA_LEVEL || column.height >= WORLD_HEIGHT - 2) continue;
      const plantY = column.height + 1;
      if (chunk.get(x, plantY, z) !== BlockId.Air) continue;
      const roll = rng();
      if (column.biome === 'desert') {
        if (chunk.get(x, column.height, z) === BlockId.Sand && roll < 0.08) {
          chunk.set(x, plantY, z, BlockId.DeadBush);
        }
        continue;
      }
      if (column.biome === 'snowy_plains') continue;
      if (chunk.get(x, column.height, z) !== BlockId.GrassBlock) continue;
      const density = column.biome === 'forest' ? 0.76 : 0.50;
      if (roll >= density) continue;
      const kind = rng();
      if (column.biome === 'forest' && kind < 0.34) chunk.set(x, plantY, z, BlockId.Fern);
      else if (kind < 0.82) chunk.set(x, plantY, z, BlockId.TallGrass);
      else if (kind < 0.89) chunk.set(x, plantY, z, BlockId.Dandelion);
      else if (kind < 0.96) chunk.set(x, plantY, z, BlockId.Poppy);
      else chunk.set(x, plantY, z, BlockId.OxeyeDaisy);
    }
  }

  private decorateGourds(chunk: Chunk): void {
    decorateWildGourds(chunk, this);
  }

  /** Separate deterministic namespace: old ore, tree, and flower RNG streams are unchanged. */
  private decorateSugarCane(chunk: Chunk): void {
    const rng = mulberry32(hashCoords(this.numericSeed + 26183, chunk.x, 0, chunk.z));
    const shore: Array<readonly [number, number]> = [];
    for (let z = 1; z < CHUNK_SIZE - 1; z += 1) for (let x = 1; x < CHUNK_SIZE - 1; x += 1) {
      const soil = chunk.get(x, SEA_LEVEL, z);
      if (soil !== BlockId.GrassBlock && soil !== BlockId.Sand) continue;
      if (chunk.get(x, SEA_LEVEL + 1, z) !== BlockId.Air) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) =>
        chunk.get(x + dx!, SEA_LEVEL, z + dz!) === BlockId.Water)) continue;
      shore.push([x, z]);
    }
    // At most one small stand per shoreline chunk, without depending on other decorator RNG streams.
    if (shore.length > 0 && rng() < 0.55) {
      const [x, z] = shore[Math.floor(rng() * shore.length)]!;
      const height = 1 + Math.floor(rng() * 3);
      for (let segment = 1; segment <= height; segment += 1) {
        if (chunk.get(x, SEA_LEVEL + segment, z) !== BlockId.Air) break;
        chunk.set(x, SEA_LEVEL + segment, z, BlockId.SugarCane);
      }
    }
  }

  private forestTreeKind(roll: number): TreeKind {
    return roll < 1 / 3 ? 'oak' : roll < 2 / 3 ? 'birch' : 'spruce';
  }

  private placeTree(chunk: Chunk, x: number, y: number, z: number, kind: TreeKind, height: number): boolean {
    const shape = treeCells(kind, x, y, z, height);
    for (const entry of shape) {
      if (entry.y < 0 || entry.y >= WORLD_HEIGHT) return false;
      const existing = chunk.get(entry.x, entry.y, entry.z) as BlockId;
      if (existing !== BlockId.Air && getBlockDefinition(existing).replaceable !== true) return false;
    }
    for (const entry of shape) chunk.set(entry.x, entry.y, entry.z, entry.block);
    return true;
  }

  private seedParts(seed: string): [number, number, number] {
    let a = 0x811c9dc5;
    let b = 0x9e3779b9;
    let c = 0x85ebca6b;
    for (let index = 0; index < seed.length; index += 1) {
      const code = seed.charCodeAt(index);
      a = Math.imul(a ^ code, 16777619);
      b = Math.imul(b ^ (code + index), 2246822519);
      c = Math.imul(c ^ (code * 31), 3266489917);
    }
    return [a | 0, b | 0, c | 0];
  }
}
