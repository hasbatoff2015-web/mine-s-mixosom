import { BlockId } from '../blocks';
import { CHUNK_SIZE } from '../core/constants';
import { hashCoords, hashString, mulberry32, valueNoise2D } from './noise';
import type { ColumnInfo } from './Generator';
import type { Chunk } from './Chunk';
import type { TerrainGenJob } from './Generator';

const NETHER_SALT = 0x4e455448;
const MIN_SURFACE = 48;
const BASE_HEIGHT = 64;
const MAX_SURFACE = 96;

/**
 * Deterministic Nether terrain. Same world seed as the overworld, different salt.
 * Two equal biomes plus local obsidian and gold zones. No caves.
 */
export type NetherBiome = 'hell' | 'corrupted';

export interface NetherZone {
  readonly cellX: number;
  readonly cellZ: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

const BIOME_SALT = 0x42494f4d;
const OBSIDIAN_SALT = 0x4f425349;
const GOLD_SALT = 0x474f4c44;
const OBSIDIAN_CELL = 240;
const GOLD_CELL = 176;
const OBSIDIAN_RADIUS_MIN = 50;
const OBSIDIAN_RADIUS_SPAN = 51;
const GOLD_RADIUS_MIN = 26;
const GOLD_RADIUS_SPAN = 9;

export class NetherGenerator {
  readonly numericSeed: number;

  constructor(readonly seed: string) {
    this.numericSeed = (hashString(seed) ^ NETHER_SALT) >>> 0;
  }

  columnAt(x: number, z: number): ColumnInfo {
    const broad = valueNoise2D(this.numericSeed + 17, x / 140, z / 140);
    const detail = valueNoise2D(this.numericSeed + 91, x / 48, z / 48);
    const hill = Math.max(0, valueNoise2D(this.numericSeed + 201, x / 72, z / 72) - 0.08) * 16;
    const height = Math.max(
      MIN_SURFACE,
      Math.min(MAX_SURFACE, Math.floor(BASE_HEIGHT + broad * 6 + detail * 3 + hill)),
    );
    return {
      biome: 'plains',
      hydrologyRegion: 'none',
      waterBiome: 'none',
      height,
      legacyHeight: height,
      base: BASE_HEIGHT,
      hills: hill,
      mountain: 0,
      climate: 0,
      dryness: 1,
      waterMask: 0,
    };
  }

  bedrockHeight(_x: number, _z: number): number {
    return 0;
  }

  isCave(_x: number, _y: number, _z: number, _surfaceY: number): boolean {
    return false;
  }

  isSafeSpawnColumn(x: number, z: number): boolean {
    return this.columnAt(x, z).height >= MIN_SURFACE;
  }

  /** Equal coins on a coarse grid, warped so the border is a curve rather than salt-and-pepper. */
  biomeAt(x: number, z: number): NetherBiome {
    const cell = 192;
    const warpX = valueNoise2D(this.numericSeed + BIOME_SALT, x / 72, z / 72) * 36;
    const warpZ = valueNoise2D(this.numericSeed + BIOME_SALT + 19, x / 72, z / 72) * 36;
    const cellX = Math.floor((x + warpX) / cell);
    const cellZ = Math.floor((z + warpZ) / cell);
    return hashCoords(this.numericSeed + BIOME_SALT, cellX, 0, cellZ) % 2 === 0 ? 'corrupted' : 'hell';
  }

  /** Material of the whole column, from y=1 through the surface. Bedrock stays at y=0. */
  columnBlock(x: number, z: number): BlockId {
    return this.biomeAt(x, z) === 'corrupted' ? BlockId.CorruptedStone : BlockId.Netherrack;
  }

  obsidianZoneAt(x: number, z: number): NetherZone | undefined {
    return this.zoneContaining(x, z, OBSIDIAN_CELL, OBSIDIAN_SALT, OBSIDIAN_RADIUS_MIN, OBSIDIAN_RADIUS_SPAN, 100);
  }

  goldZoneAt(x: number, z: number): NetherZone | undefined {
    return this.zoneContaining(x, z, GOLD_CELL, GOLD_SALT, GOLD_RADIUS_MIN, GOLD_RADIUS_SPAN, 36);
  }

  goldBlocks(zone: NetherZone): readonly { x: number; z: number }[] {
    const count = 1 + (hashCoords(this.numericSeed + GOLD_SALT, zone.cellX, 2, zone.cellZ) % 3);
    return this.scatter(zone, count, 4, 8, 70);
  }

  goldTorches(zone: NetherZone): readonly { x: number; z: number }[] {
    const count = 5 + (hashCoords(this.numericSeed + GOLD_SALT, zone.cellX, 3, zone.cellZ) % 4);
    const blocked = new Set(this.goldBlocks(zone).map((spot) => `${spot.x},${spot.z}`));
    return this.scatter(zone, count + 12, 3, 14, 140)
      .filter((spot) => !blocked.has(`${spot.x},${spot.z}`)
        && !this.goldLava(zone, spot.x, spot.z)
        && this.lavaEnclosed(spot.x, spot.z, this.columnAt(spot.x, spot.z).height))
      .slice(0, count);
  }

  /** Even-column seeds, extended one block east only when the next seed is absent. */
  goldLava(zone: NetherZone, x: number, z: number): boolean {
    if (!this.insideZone(zone, x, z)) return false;
    if (this.goldBlocks(zone).some((spot) => spot.x === x && spot.z === z)) return false;
    const seedAt = (column: number, row: number) => Math.abs(column) % 2 === 0
      && Math.abs(row) % 2 === 0
      && hashCoords(this.numericSeed + GOLD_SALT, column, 11, row) % 4 === 0;
    if (Math.abs(x) % 2 === 0) return seedAt(x, z);
    const prev = x - 1;
    return seedAt(prev, z)
      && !seedAt(prev + 2, z)
      && hashCoords(this.numericSeed + GOLD_SALT, x, 12, z) % 2 === 0;
  }

  terrainSolid(x: number, y: number, z: number): boolean {
    if (y <= 0) return true;
    return y <= this.columnAt(x, z).height;
  }

  generate(chunk: Chunk): void {
    const job = this.beginGenerate(chunk);
    while (!this.advanceGenerate(job, CHUNK_SIZE * CHUNK_SIZE)) {
      // Tests and the server need a finished column.
    }
  }

  beginGenerate(chunk: Chunk): TerrainGenJob {
    return {
      chunk,
      phase: 'heights',
      cursor: 0,
      heights: new Int16Array(CHUNK_SIZE * CHUNK_SIZE),
      biomes: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE),
      halo: 0,
      elapsedMs: 0,
    };
  }

  advanceGenerate(job: TerrainGenJob, columnBudget = 16): boolean {
    const chunk = job.chunk;
    if (job.phase === 'heights') {
      const total = CHUNK_SIZE * CHUNK_SIZE;
      const limit = Math.max(1, Math.min(columnBudget, total - job.cursor));
      for (let i = 0; i < limit; i += 1) {
        const index = job.cursor + i;
        const localZ = Math.floor(index / CHUNK_SIZE);
        const localX = index - localZ * CHUNK_SIZE;
        const column = this.columnAt(chunk.x * CHUNK_SIZE + localX, chunk.z * CHUNK_SIZE + localZ);
        job.heights[index] = column.height;
        const biome = this.biomeAt(chunk.x * CHUNK_SIZE + localX, chunk.z * CHUNK_SIZE + localZ);
        job.biomes[index] = biome === 'corrupted' ? 1 : 0;
        chunk.biomeCodes[index] = biome === 'corrupted' ? 1 : 0;
        chunk.surfaceHeights[index] = column.height;
      }
      job.cursor += limit;
      if (job.cursor >= total) {
        job.phase = 'columns';
        job.cursor = 0;
      }
      return false;
    }
    if (job.phase === 'columns') {
      const total = CHUNK_SIZE * CHUNK_SIZE;
      const limit = Math.max(1, Math.min(columnBudget, total - job.cursor));
      for (let i = 0; i < limit; i += 1) this.fillColumn(job, job.cursor + i);
      job.cursor += limit;
      if (job.cursor >= total) {
        job.phase = 'lava';
        job.cursor = 0;
      }
      return false;
    }
    if (job.phase === 'lava') {
      this.placeLavaLakes(chunk, job.heights);
      job.phase = 'ores';
      return false;
    }
    if (job.phase === 'ores') {
      this.placeMythril(chunk, job.heights);
      job.phase = 'deposits';
      return false;
    }
    if (job.phase === 'deposits') {
      this.placeGlowstone(chunk, job.heights);
      job.phase = 'decorate';
      return false;
    }
    if (job.phase === 'decorate') {
      this.placeObsidianZones(chunk, job.heights);
      this.placeGoldZones(chunk);
      this.placeSoulSandAndFlowers(chunk, job.heights);
      this.placeBiomeFire(chunk, job.heights);
      this.placeMushrooms(chunk, job.heights);
      this.placeSurfaceVariants(chunk);
      job.phase = 'cane';
      return false;
    }
    job.phase = 'gourds';
    return true;
  }

  private fillColumn(job: TerrainGenJob, index: number): void {
    const chunk = job.chunk;
    const localZ = Math.floor(index / CHUNK_SIZE);
    const localX = index - localZ * CHUNK_SIZE;
    const height = job.heights[index] ?? BASE_HEIGHT;
    const worldX = chunk.x * CHUNK_SIZE + localX;
    const worldZ = chunk.z * CHUNK_SIZE + localZ;
    chunk.set(localX, 0, localZ, BlockId.Bedrock);
    const material = this.columnBlock(worldX, worldZ);
    for (let y = 1; y <= height; y += 1) chunk.set(localX, y, localZ, material);
  }

  private placeLavaLakes(chunk: Chunk, heights: Int16Array): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    for (let cellZ = Math.floor(originZ / 48) - 1; cellZ <= Math.floor((originZ + 15) / 48) + 1; cellZ += 1) {
      for (let cellX = Math.floor(originX / 48) - 1; cellX <= Math.floor((originX + 15) / 48) + 1; cellX += 1) {
        if (hashCoords(this.numericSeed + 41, cellX, 0, cellZ) % 5 !== 0) continue;
        const centerX = cellX * 48 + 24;
        const centerZ = cellZ * 48 + 24;
        const columns: Array<{ x: number; z: number; depth: number }> = [];
        for (let dz = -7; dz <= 7; dz += 1) {
          for (let dx = -7; dx <= 7; dx += 1) {
            const x = centerX + dx;
            const z = centerZ + dz;
            const nx = dx / 6.2;
            const nz = dz / 6.2;
            const edge = valueNoise2D(this.numericSeed + 77, x / 5, z / 5);
            if (nx * nx + nz * nz > 1 + edge * 0.35) continue;
            const depth = hashCoords(this.numericSeed + 13, x, 2, z) % 2 === 0 ? 1 : 2;
            columns.push({ x, z, depth });
          }
        }
        if (columns.length < 8) continue;
        const inside = new Set(columns.map((column) => `${column.x},${column.z}`));
        let enclosed = true;
        for (const column of columns) {
          const surface = this.columnAt(column.x, column.z).height;
          const lavaY = surface - column.depth;
          if (lavaY <= 1) {
            enclosed = false;
            break;
          }
          for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const neighbor = `${column.x + ox},${column.z + oz}`;
            if (inside.has(neighbor)) continue;
            if (this.columnAt(column.x + ox, column.z + oz).height < lavaY) enclosed = false;
          }
          if (!enclosed) break;
        }
        if (!enclosed) continue;
        for (const column of columns) {
          if (!this.inChunk(chunk, column.x, column.z)) continue;
          if (this.obsidianZoneAt(column.x, column.z) || this.goldZoneAt(column.x, column.z)) continue;
          if (this.columnReservedForGold(column.x, column.z)) continue;
          const localX = column.x - originX;
          const localZ = column.z - originZ;
          const index = localZ * CHUNK_SIZE + localX;
          const surface = heights[index] ?? this.columnAt(column.x, column.z).height;
          const lavaY = surface - column.depth;
          for (let y = lavaY + 1; y <= surface; y += 1) chunk.set(localX, y, localZ, BlockId.Air);
          chunk.set(localX, lavaY, localZ, BlockId.Lava);
          heights[index] = lavaY - 1;
          chunk.surfaceHeights[index] = lavaY - 1;
        }
      }
    }
  }

  private placeMythril(chunk: Chunk, heights: Int16Array): void {
    const random = mulberry32(hashCoords(this.numericSeed + 503, chunk.x, 0, chunk.z));
    const veins = random() < 0.22 ? 1 : 0;
    for (let vein = 0; vein < veins; vein += 1) {
      const localX = Math.floor(random() * CHUNK_SIZE);
      const localZ = Math.floor(random() * CHUNK_SIZE);
      const surface = heights[localZ * CHUNK_SIZE + localX] ?? BASE_HEIGHT;
      const y = 4 + Math.floor(random() * Math.max(1, surface - 8));
      const size = 1 + Math.floor(random() * 3);
      let x = localX;
      let zy = y;
      let z = localZ;
      for (let step = 0; step < size; step += 1) {
        this.replaceColumnStone(chunk, x, zy, z);
        x = Math.max(0, Math.min(CHUNK_SIZE - 1, x + Math.floor(random() * 3) - 1));
        z = Math.max(0, Math.min(CHUNK_SIZE - 1, z + Math.floor(random() * 3) - 1));
        zy = Math.max(2, Math.min(surface - 2, zy + Math.floor(random() * 3) - 1));
      }
    }
    if (random() < 0.04) {
      const localX = Math.floor(random() * CHUNK_SIZE);
      const localZ = Math.floor(random() * CHUNK_SIZE);
      const surface = heights[localZ * CHUNK_SIZE + localX] ?? BASE_HEIGHT;
      if (this.isColumnMaterial(chunk.get(localX, surface, localZ))) {
        chunk.set(localX, surface, localZ, BlockId.MythrilOre);
      }
    }
  }

  private placeGlowstone(chunk: Chunk, heights: Int16Array): void {
    const random = mulberry32(hashCoords(this.numericSeed + 809, chunk.x, 3, chunk.z));
    if (random() > 0.28) return;
    const count = 3 + Math.floor(random() * 6);
    let x = Math.floor(random() * CHUNK_SIZE);
    let z = Math.floor(random() * CHUNK_SIZE);
    const placed: Array<[number, number]> = [];
    for (let i = 0; i < count; i += 1) {
      const surface = heights[z * CHUNK_SIZE + x] ?? BASE_HEIGHT;
      const above = surface + 1 < 256 ? chunk.get(x, surface + 1, z) : BlockId.Air;
      if (this.isColumnMaterial(chunk.get(x, surface, z)) && above !== BlockId.Lava) {
        chunk.set(x, surface, z, BlockId.Glowstone);
        placed.push([x, z]);
      }
      x = Math.max(0, Math.min(CHUNK_SIZE - 1, x + Math.floor(random() * 3) - 1));
      z = Math.max(0, Math.min(CHUNK_SIZE - 1, z + Math.floor(random() * 3) - 1));
    }
    if (placed.length < 3) {
      for (const [px, pz] of placed) {
        const surface = heights[pz * CHUNK_SIZE + px] ?? BASE_HEIGHT;
        if (chunk.get(px, surface, pz) === BlockId.Glowstone) {
          chunk.set(px, surface, pz, this.columnBlock(chunk.x * CHUNK_SIZE + px, chunk.z * CHUNK_SIZE + pz));
        }
      }
    }
  }

  private placeSoulSandAndFlowers(chunk: Chunk, heights: Int16Array): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    for (let cellZ = Math.floor(originZ / 96) - 1; cellZ <= Math.floor((originZ + 15) / 96) + 1; cellZ += 1) {
      for (let cellX = Math.floor(originX / 96) - 1; cellX <= Math.floor((originX + 15) / 96) + 1; cellX += 1) {
        if (hashCoords(this.numericSeed + 1201, cellX, 4, cellZ) % 4 !== 0) continue;
        const size = hashCoords(this.numericSeed + 1202, cellX, 5, cellZ) % 2 === 0 ? 3 : 4;
        const startX = cellX * 96 + 40;
        const startZ = cellZ * 96 + 40;
        for (let dz = 0; dz < size; dz += 1) {
          for (let dx = 0; dx < size; dx += 1) {
            const x = startX + dx;
            const z = startZ + dz;
            if (!this.inChunk(chunk, x, z)) continue;
            const localX = x - originX;
            const localZ = z - originZ;
            const index = localZ * CHUNK_SIZE + localX;
            const surface = heights[index] ?? this.columnAt(x, z).height;
            if (surface < 2 || surface + 1 >= 255) continue;
            if (!this.isColumnMaterial(chunk.get(localX, surface, localZ))) continue;
            if (this.obsidianZoneAt(x, z) || this.goldZoneAt(x, z)) continue;
            if (chunk.get(localX, surface + 1, localZ) !== BlockId.Air) continue;
            chunk.set(localX, surface, localZ, BlockId.SoulSand);
            chunk.set(localX, surface + 1, localZ, BlockId.EnchantmentFlower);
          }
        }
      }
    }
  }

  private placeBiomeFire(chunk: Chunk, heights: Int16Array): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
      for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
        const x = originX + localX;
        const z = originZ + localZ;
        // One column in 57. The previous gate was 19, so this is exactly one third as often.
        if (hashCoords(this.numericSeed + 1601, x, 6, z) % 57 !== 0) continue;
        if (this.obsidianZoneAt(x, z) || this.goldZoneAt(x, z)) continue;
        const surface = heights[localZ * CHUNK_SIZE + localX] ?? BASE_HEIGHT;
        const support = chunk.get(localX, surface, localZ);
        if (surface + 1 >= 255 || chunk.get(localX, surface + 1, localZ) !== BlockId.Air) continue;
        if (support === BlockId.SoulSand) {
          chunk.set(localX, surface + 1, localZ, BlockId.SoulFire);
          continue;
        }
        if (support === BlockId.Netherrack && this.biomeAt(x, z) === 'hell') {
          chunk.set(localX, surface + 1, localZ, BlockId.Fire);
        } else if (support === BlockId.CorruptedStone && this.biomeAt(x, z) === 'corrupted') {
          chunk.set(localX, surface + 1, localZ, BlockId.CorruptedFire);
        }
      }
    }
  }

  private placeMushrooms(chunk: Chunk, heights: Int16Array): void {
    const random = mulberry32(hashCoords(this.numericSeed + 1901, chunk.x, 7, chunk.z));
    const count = random() < 0.45 ? 1 : 0;
    for (let i = 0; i < count; i += 1) {
      const localX = 2 + Math.floor(random() * (CHUNK_SIZE - 4));
      const localZ = 2 + Math.floor(random() * (CHUNK_SIZE - 4));
      const surface = heights[localZ * CHUNK_SIZE + localX] ?? BASE_HEIGHT;
      const worldX = chunk.x * CHUNK_SIZE + localX;
      const worldZ = chunk.z * CHUNK_SIZE + localZ;
      if (this.obsidianZoneAt(worldX, worldZ) || this.goldZoneAt(worldX, worldZ)) continue;
      const biome = this.biomeAt(worldX, worldZ);
      const support = chunk.get(localX, surface, localZ);
      const cap = biome === 'corrupted' ? BlockId.CorruptedMushroomCap : BlockId.NetherMushroomCap;
      const stemBlock = biome === 'corrupted' ? BlockId.CorruptedMushroomStem : BlockId.NetherMushroomStem;
      if (biome === 'hell' && support !== BlockId.Netherrack) continue;
      if (biome === 'corrupted' && support !== BlockId.CorruptedStone) continue;
      const stem = 2 + Math.floor(random() * 2);
      const capY = surface + stem;
      if (capY + 1 >= 250) continue;
      const cells: Array<[number, number, number, BlockId]> = [];
      let clear = true;
      for (let y = 1; y <= stem; y += 1) {
        if (chunk.get(localX, surface + y, localZ) !== BlockId.Air) clear = false;
        cells.push([localX, surface + y, localZ, stemBlock]);
      }
      for (let dz = -1; dz <= 1 && clear; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (Math.abs(dx) + Math.abs(dz) > 2) continue;
          const x = localX + dx;
          const z = localZ + dz;
          if (x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE) {
            clear = false;
            break;
          }
          if (chunk.get(x, capY, z) !== BlockId.Air) clear = false;
          cells.push([x, capY, z, cap]);
        }
      }
      if (!clear) continue;
      if (chunk.get(localX, capY + 1, localZ) !== BlockId.Air) continue;
      cells.push([localX, capY + 1, localZ, cap]);
      for (const [x, y, z, block] of cells) chunk.set(x, y, z, block);
    }
  }

  /** Top block only. The column underneath stays the plain biome stone. */
  private placeSurfaceVariants(chunk: Chunk): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
      for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
        const x = originX + localX;
        const z = originZ + localZ;
        if (this.obsidianZoneAt(x, z) || this.goldZoneAt(x, z)) continue;
        const y = this.columnAt(x, z).height;
        const block = chunk.get(localX, y, localZ);
        const flecked = hashCoords(this.numericSeed + 0x53555246, x, 8, z) % 2 === 0;
        if (!flecked) continue;
        if (block === BlockId.Netherrack && this.biomeAt(x, z) === 'hell') {
          chunk.set(localX, y, localZ, BlockId.EmberNetherrack);
        } else if (block === BlockId.CorruptedStone && this.biomeAt(x, z) === 'corrupted') {
          chunk.set(localX, y, localZ, BlockId.VeinedCorruptedStone);
        }
      }
    }
  }

  private isColumnMaterial(block: BlockId): boolean {
    return block === BlockId.Netherrack || block === BlockId.CorruptedStone;
  }

  private zoneAtCell(
    cellX: number,
    cellZ: number,
    cell: number,
    salt: number,
    minRadius: number,
    span: number,
  ): NetherZone | undefined {
    if (hashCoords(this.numericSeed + salt, cellX, 1, cellZ) % 2 !== 0) return undefined;
    const jitterX = (hashCoords(this.numericSeed + salt, cellX, 4, cellZ) % 81) - 40;
    const jitterZ = (hashCoords(this.numericSeed + salt, cellX, 5, cellZ) % 81) - 40;
    const radius = minRadius + (hashCoords(this.numericSeed + salt, cellX, 6, cellZ) % span);
    return {
      cellX,
      cellZ,
      x: cellX * cell + Math.floor(cell / 2) + jitterX,
      z: cellZ * cell + Math.floor(cell / 2) + jitterZ,
      radius,
    };
  }

  private insideZone(zone: NetherZone, x: number, z: number): boolean {
    const dx = x - zone.x;
    const dz = z - zone.z;
    const wobble = valueNoise2D(this.numericSeed + zone.cellX * 13 + zone.cellZ, x / 22, z / 22);
    const radius = zone.radius * (0.8 + (wobble + 1) * 0.1);
    return dx * dx + dz * dz <= radius * radius;
  }

  private zoneContaining(
    x: number,
    z: number,
    cell: number,
    salt: number,
    minRadius: number,
    span: number,
    maxRadius: number,
  ): NetherZone | undefined {
    const minX = Math.floor((x - maxRadius) / cell);
    const maxX = Math.floor((x + maxRadius) / cell);
    const minZ = Math.floor((z - maxRadius) / cell);
    const maxZ = Math.floor((z + maxRadius) / cell);
    for (let cellZ = minZ; cellZ <= maxZ; cellZ += 1) {
      for (let cellX = minX; cellX <= maxX; cellX += 1) {
        const zone = this.zoneAtCell(cellX, cellZ, cell, salt, minRadius, span);
        if (zone && this.insideZone(zone, x, z)) return zone;
      }
    }
    return undefined;
  }

  private scatter(
    zone: NetherZone,
    count: number,
    spacing: number,
    salt: number,
    attempts: number,
  ): { x: number; z: number }[] {
    const spots: { x: number; z: number }[] = [];
    for (let attempt = 0; attempt < attempts && spots.length < count; attempt += 1) {
      const span = zone.radius * 2 + 1;
      const dx = (hashCoords(this.numericSeed + GOLD_SALT, zone.cellX, salt + attempt, zone.cellZ) % span) - zone.radius;
      const dz = (hashCoords(this.numericSeed + GOLD_SALT, zone.cellX, salt + 50 + attempt, zone.cellZ) % span) - zone.radius;
      if (dx * dx + dz * dz > (zone.radius - 2) * (zone.radius - 2)) continue;
      const x = zone.x + dx;
      const z = zone.z + dz;
      if (!this.insideZone(zone, x, z)) continue;
      if (spots.some((spot) => Math.abs(spot.x - x) + Math.abs(spot.z - z) < spacing)) continue;
      spots.push({ x, z });
    }
    if (spots.length === 0) spots.push({ x: zone.x, z: zone.z });
    return spots;
  }

  private placeObsidianZones(chunk: Chunk, heights: Int16Array): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    const rare = this.rareObsidianLocal(chunk, heights);
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
      for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
        const x = originX + localX;
        const z = originZ + localZ;
        if (!this.obsidianZoneAt(x, z)) continue;
        const index = localZ * CHUNK_SIZE + localX;
        const surface = heights[index] ?? BASE_HEIGHT;
        if (!this.isColumnMaterial(chunk.get(localX, surface, localZ))) continue;
        const mixed = hashCoords(this.numericSeed + OBSIDIAN_SALT, x, 9, z) % 2 === 0
          ? BlockId.CorruptedObsidian
          : BlockId.SoulSand;
        const block = rare?.localX === localX && rare.localZ === localZ ? BlockId.Obsidian : mixed;
        chunk.set(localX, surface, localZ, block);
      }
    }
  }

  /**
   * One ordinary obsidian column per chunk, chosen from world chunk coordinates.
   * Overlapping zones cannot add a second block inside the same chunk.
   */
  private rareObsidianLocal(
    chunk: Chunk,
    heights: Int16Array,
  ): { localX: number; localZ: number } | undefined {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    const total = CHUNK_SIZE * CHUNK_SIZE;
    const start = hashCoords(this.numericSeed + OBSIDIAN_SALT, chunk.x, 21, chunk.z) % total;
    for (let step = 0; step < total; step += 1) {
      const index = (start + step) % total;
      const localZ = Math.floor(index / CHUNK_SIZE);
      const localX = index - localZ * CHUNK_SIZE;
      const x = originX + localX;
      const z = originZ + localZ;
      if (!this.obsidianZoneAt(x, z) || this.goldZoneAt(x, z)) continue;
      const surface = heights[index] ?? BASE_HEIGHT;
      if (!this.isColumnMaterial(chunk.get(localX, surface, localZ))) continue;
      return { localX, localZ };
    }
    return undefined;
  }

  private placeGoldZones(chunk: Chunk): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    const seen = new Set<string>();
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
      for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
        const x = originX + localX;
        const z = originZ + localZ;
        const zone = this.goldZoneAt(x, z);
        if (!zone) continue;
        seen.add(`${zone.cellX},${zone.cellZ}`);
        if (this.columnReservedForGold(x, z)) continue;
        const surface = this.columnAt(x, z).height;
        const current = chunk.get(localX, surface, localZ);
        if (current === BlockId.Air || current === BlockId.Lava) continue;
        if (this.goldLava(zone, x, z) && this.lavaEnclosed(x, z, surface)) {
          chunk.set(localX, surface, localZ, BlockId.Lava);
          continue;
        }
        const brick = hashCoords(this.numericSeed + GOLD_SALT, x, 15, z) % 2 === 0
          ? BlockId.NetherBrick
          : BlockId.GildedNetherBrick;
        chunk.set(localX, surface, localZ, brick);
      }
    }
    for (const key of seen) {
      const [cellX, cellZ] = key.split(',').map(Number) as [number, number];
      const zone = this.zoneAtCell(cellX!, cellZ!, GOLD_CELL, GOLD_SALT, GOLD_RADIUS_MIN, GOLD_RADIUS_SPAN);
      if (!zone) continue;
      for (const spot of this.goldBlocks(zone)) {
        if (!this.inChunk(chunk, spot.x, spot.z)) continue;
        this.placeVisibleGold(chunk, spot.x, spot.z);
      }
    }
  }

  /** Gold columns stay solid so a lava depression cannot erase the block. */
  private columnReservedForGold(x: number, z: number): boolean {
    const zone = this.goldZoneAt(x, z);
    if (!zone) return false;
    return this.goldBlocks(zone).some((spot) => spot.x === x && spot.z === z);
  }

  /**
   * Last step of the gold zone. Replaces the visible top, including a lava
   * source that would otherwise hide the block at the bottom of a cut.
   */
  private placeVisibleGold(chunk: Chunk, x: number, z: number): void {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    const localX = x - originX;
    const localZ = z - originZ;
    let y = this.columnAt(x, z).height;
    while (y > 1 && chunk.get(localX, y, localZ) === BlockId.Air) y -= 1;
    if (y <= 1) return;
    chunk.set(localX, y, localZ, BlockId.GoldBlock);
  }

  private lavaEnclosed(x: number, z: number, surface: number): boolean {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (this.columnAt(x + dx, z + dz).height < surface) return false;
    }
    return true;
  }

  private replaceColumnStone(chunk: Chunk, x: number, y: number, z: number): void {
    if (x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE || y <= 1) return;
    if (this.isColumnMaterial(chunk.get(x, y, z))) chunk.set(x, y, z, BlockId.MythrilOre);
  }

  private inChunk(chunk: Chunk, x: number, z: number): boolean {
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    return x >= originX && z >= originZ && x < originX + CHUNK_SIZE && z < originZ + CHUNK_SIZE;
  }
}
