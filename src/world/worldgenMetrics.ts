import { BlockId } from '../blocks';
import { CHUNK_SIZE, WORLD_HEIGHT } from '../core/constants';
import { Chunk } from './Chunk';
import { CAVE_ROOF_DEPTH, stoneCapY, type TerrainGenerator } from './Generator';

export const WORLDGEN_QA_SEEDS = [
  'alpha', 'bravo', 'charlie', 'delta', 'echo',
  'foxtrot', 'golf', 'hotel', 'india', 'juliet',
] as const;

export const WORLDGEN_PINHOLE_SEEDS = [
  ...WORLDGEN_QA_SEEDS,
  'kilo', 'lima', 'mike', 'november', 'oscar',
  'papa', 'quebec', 'romeo', 'sierra', 'tango',
] as const;

export interface WorldgenRegionStats {
  readonly columns: number;
  readonly minHeight: number;
  readonly avgHeight: number;
  readonly p95Height: number;
  readonly maxHeight: number;
  readonly maxMountain: number;
  readonly elevatedShare: number;
  readonly trees: number;
  readonly oakTrees: number;
  readonly birchTrees: number;
  readonly spruceTrees: number;
  readonly snowyTrees: number;
  readonly cactus: number;
  readonly forestChunks: number;
  readonly desertChunks: number;
  readonly snowyChunks: number;
  readonly caveAir: number;
  readonly stone: number;
  readonly caveRatio: number;
  readonly caveComponents: number;
  readonly caveAvgSize: number;
  readonly caveP95Size: number;
  readonly caveLargest: number;
  readonly caveMeanWidth: number;
  readonly bedrockBroken: number;
  readonly maxBedrockY: number;
  readonly surfaceHoles: number;
  readonly pinholeOpenings: number;
  readonly tinyOpenings: number;
  readonly thinRoofCells: number;
  readonly hillsideExposures: number;
}

function percentile(sorted: readonly number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.max(0, Math.ceil(sorted.length * ratio) - 1)]!;
}

export function generateChunkGrid(generator: TerrainGenerator, radius: number): Map<string, Chunk> {
  const chunks = new Map<string, Chunk>();
  for (let z = -radius; z <= radius; z += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      const chunk = new Chunk(x, z);
      generator.generate(chunk);
      chunks.set(`${x},${z}`, chunk);
    }
  }
  return chunks;
}

function blockAt(chunks: Map<string, Chunk>, x: number, y: number, z: number): number {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const chunk = chunks.get(`${cx},${cz}`);
  if (!chunk) return BlockId.Air;
  const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return chunk.get(lx, y, lz);
}

function surfaceAt(chunks: Map<string, Chunk>, x: number, z: number): number {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const chunk = chunks.get(`${cx},${cz}`);
  if (!chunk) return 0;
  const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return chunk.surfaceHeights[lz * CHUNK_SIZE + lx] ?? 0;
}

export function measureWorldgenRegion(
  generator: TerrainGenerator,
  radius: number,
): WorldgenRegionStats {
  const chunks = generateChunkGrid(generator, radius);
  const heights: number[] = [];
  let trees = 0;
  let oakTrees = 0;
  let birchTrees = 0;
  let spruceTrees = 0;
  let snowyTrees = 0;
  let cactus = 0;
  let forestChunks = 0;
  let desertChunks = 0;
  let snowyChunks = 0;
  let caveAir = 0;
  let stone = 0;
  let bedrockBroken = 0;
  let maxBedrockY = 0;
  let maxMountain = 0;
  let elevated = 0;
  const caveCells: Array<{ x: number; y: number; z: number }> = [];

  for (const chunk of chunks.values()) {
    const center = generator.columnAt(chunk.x * CHUNK_SIZE + 8, chunk.z * CHUNK_SIZE + 8);
    if (center.biome === 'forest') forestChunks += 1;
    if (center.biome === 'desert') desertChunks += 1;
    if (center.biome === 'snowy_plains') snowyChunks += 1;
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.x * CHUNK_SIZE + lx;
        const z = chunk.z * CHUNK_SIZE + lz;
        const column = generator.columnAt(x, z);
        const h = chunk.surfaceHeights[lz * CHUNK_SIZE + lx]!;
        heights.push(h);
        maxMountain = Math.max(maxMountain, column.mountain);
        if (column.mountain >= 10) elevated += 1;
        for (let y = 0; y <= h + 6; y += 1) {
          const block = chunk.get(lx, y, lz);
          if (block === BlockId.Bedrock) {
            maxBedrockY = Math.max(maxBedrockY, y);
            if (y > 3) bedrockBroken += 1;
          } else if (y <= generator.bedrockHeight(x, z) && block !== BlockId.Bedrock) {
            bedrockBroken += 1;
          }
          if (y === h + 1 && column.biome === 'forest') {
            if (block === BlockId.OakLog) { trees += 1; oakTrees += 1; }
            if (block === BlockId.BirchLog) { trees += 1; birchTrees += 1; }
            if (block === BlockId.SpruceLog) { trees += 1; spruceTrees += 1; }
          }
          if (block === BlockId.SpruceLog && y === h + 1 && column.biome === 'snowy_plains') snowyTrees += 1;
          if (block === BlockId.Cactus && y === h + 1 && column.biome === 'desert') cactus += 1;
          if (block === BlockId.Stone || block === BlockId.CoalOre || block === BlockId.IronOre
            || block === BlockId.GoldOre || block === BlockId.RedstoneOre || block === BlockId.DiamondOre
            || block === BlockId.TitaniumOre || block === BlockId.Gravel || block === BlockId.Clay) {
            stone += 1;
          }
          if (block === BlockId.Air && y > 0 && y < h) {
            caveAir += 1;
            caveCells.push({ x, y, z });
          }
        }
      }
    }
  }

  const components = caveComponentSizes(chunks, caveCells);
  const widthSamples = caveWidthSamples(chunks, caveCells);
  heights.sort((a, b) => a - b);
  components.sort((a, b) => a - b);
  const avgHeight = heights.reduce((sum, value) => sum + value, 0) / Math.max(1, heights.length);
  const integrity = measureSurfaceIntegrity(chunks, generator);
  return {
    columns: heights.length,
    minHeight: heights[0] ?? 0,
    avgHeight,
    p95Height: percentile(heights, 0.95),
    maxHeight: heights.at(-1) ?? 0,
    maxMountain,
    elevatedShare: elevated / Math.max(1, heights.length),
    trees,
    oakTrees,
    birchTrees,
    spruceTrees,
    snowyTrees,
    cactus,
    forestChunks,
    desertChunks,
    snowyChunks,
    caveAir,
    stone,
    caveRatio: caveAir / Math.max(1, caveAir + stone),
    caveComponents: components.length,
    caveAvgSize: components.reduce((sum, value) => sum + value, 0) / Math.max(1, components.length),
    caveP95Size: percentile(components, 0.95),
    caveLargest: components.at(-1) ?? 0,
    caveMeanWidth: widthSamples.reduce((sum, value) => sum + value, 0) / Math.max(1, widthSamples.length),
    bedrockBroken,
    maxBedrockY,
    surfaceHoles: integrity.surfaceHoles,
    pinholeOpenings: integrity.pinholeOpenings,
    tinyOpenings: integrity.tinyOpenings,
    thinRoofCells: integrity.thinRoofCells,
    hillsideExposures: integrity.hillsideExposures,
  };
}

function caveComponentSizes(
  chunks: Map<string, Chunk>,
  cells: Array<{ x: number; y: number; z: number }>,
): number[] {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const air = new Set(cells.map((cell) => key(cell.x, cell.y, cell.z)));
  const seen = new Set<string>();
  const sizes: number[] = [];
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
  for (const cell of cells) {
    const start = key(cell.x, cell.y, cell.z);
    if (seen.has(start)) continue;
    let size = 0;
    const stack = [cell];
    seen.add(start);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      size += 1;
      for (const [dx, dy, dz] of dirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nz = cur.z + dz;
        const nKey = key(nx, ny, nz);
        if (seen.has(nKey) || !air.has(nKey)) continue;
        seen.add(nKey);
        stack.push({ x: nx, y: ny, z: nz });
      }
    }
    sizes.push(size);
  }
  void chunks;
  return sizes;
}

function caveWidthSamples(
  chunks: Map<string, Chunk>,
  cells: Array<{ x: number; y: number; z: number }>,
): number[] {
  const samples: number[] = [];
  const step = Math.max(1, Math.floor(cells.length / 4000));
  for (let i = 0; i < cells.length; i += step) {
    const cell = cells[i]!;
    let open = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (blockAt(chunks, cell.x + dx, cell.y, cell.z + dz) === BlockId.Air) open += 1;
    }
    samples.push(open);
  }
  return samples;
}

export function maxNeighborHeightDelta(generator: TerrainGenerator, samples = 400): number {
  let max = 0;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 17) % 240 - 120;
    const z = (i * 29) % 240 - 120;
    const h = generator.columnAt(x, z).height;
    max = Math.max(
      max,
      Math.abs(h - generator.columnAt(x + 1, z).height),
      Math.abs(h - generator.columnAt(x, z + 1).height),
    );
  }
  return max;
}

export function surfaceAtWorld(chunks: Map<string, Chunk>, x: number, z: number): number {
  return surfaceAt(chunks, x, z);
}

export interface SurfaceIntegrity {
  readonly unplannedOpenings: number;
  readonly surfaceHoles: number;
  readonly pinholeOpenings: number;
  readonly tinyOpenings: number;
  readonly largestOpening: number;
  readonly thinRoofCells: number;
  readonly hillsideExposures: number;
}

const SURFACE_HOLE_BLOCKS = new Set<number>([BlockId.Air, BlockId.Lava, BlockId.Water]);

export function measureSurfaceIntegrity(
  chunks: Map<string, Chunk>,
  generator: TerrainGenerator,
): SurfaceIntegrity {
  const holes = new Set<string>();
  let unplannedOpenings = 0;
  let thinRoofCells = 0;
  let hillsideExposures = 0;
  const holeKey = (x: number, z: number) => `${x},${z}`;

  for (const chunk of chunks.values()) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.x * CHUNK_SIZE + lx;
        const z = chunk.z * CHUNK_SIZE + lz;
        const height = chunk.surfaceHeights[lz * CHUNK_SIZE + lx]!;
        const surface = chunk.get(lx, height, lz);
        if (SURFACE_HOLE_BLOCKS.has(surface)) {
          holes.add(holeKey(x, z));
          if (surface !== BlockId.Air || !generator.caves.isEntrance(x, height, z)) unplannedOpenings++;
        }

        let localMin = height;
        for (let dz = -1; dz <= 1; dz += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dz === 0) continue;
            const neighbor = surfaceAt(chunks, x + dx, z + dz);
            if (neighbor > 0) localMin = Math.min(localMin, neighbor);
            if (neighbor > 0 && neighbor < height) {
              const exposedY = neighbor + 1;
              const exposed = chunk.get(lx, exposedY, lz);
              if (exposedY < height && (exposed === BlockId.Air || exposed === BlockId.Lava)) {
                if (!generator.caves.isEntrance(x, exposedY, z)) hillsideExposures += 1;
              }
            }
          }
        }
        for (let y = generator.bedrockHeight(x, z) + 1; y < height; y += 1) {
          const block = chunk.get(lx, y, lz);
          if (block !== BlockId.Air && block !== BlockId.Lava) continue;
          if (localMin - y < CAVE_ROOF_DEPTH && !generator.caves.isEntrance(x, y, z)) thinRoofCells += 1;
        }
      }
    }
  }

  const surfaceHoles = holes.size;
  // Include the real neighbouring rim when an opening clips the sample.
  for (const key of [...holes]) {
    const [x, z] = key.split(',').map(Number) as [number, number];
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
      const nx = x + dx, nz = z + dz;
      if (surfaceAt(chunks, nx, nz)) continue;
      const top = generator.columnAt(nx, nz).height;
      if (generator.isNaturalCaveAir(nx, top, nz)) holes.add(holeKey(nx, nz));
    }
  }
  const sizes = openingComponentSizes(holes);
  return {
    surfaceHoles,
    unplannedOpenings,
    pinholeOpenings: sizes.filter((size) => size === 1).length,
    tinyOpenings: sizes.filter((size) => size > 0 && size <= 2).length,
    largestOpening: sizes.length === 0 ? 0 : Math.max(...sizes),
    thinRoofCells,
    hillsideExposures,
  };
}

function openingComponentSizes(holes: Set<string>): number[] {
  const seen = new Set<string>();
  const sizes: number[] = [];
  for (const start of holes) {
    if (seen.has(start)) continue;
    let size = 0;
    const stack = [start];
    seen.add(start);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      size += 1;
      const [sx, sz] = cur.split(',').map(Number) as [number, number];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = `${sx + dx},${sz + dz}`;
        if (seen.has(next) || !holes.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    sizes.push(size);
  }
  return sizes;
}

export interface LavaPondRecord {
  readonly cells: number;
  readonly width: number;
  readonly length: number;
  readonly depth: number;
  readonly minY: number;
  readonly maxY: number;
  readonly support: number;
  readonly hanging: number;
  readonly bboxArea: number;
  readonly fillRatio: number;
}

export interface LavaPondStats {
  readonly ponds: readonly LavaPondRecord[];
  readonly count: number;
  readonly sourceCells: number;
  readonly p50: number;
  readonly p95: number;
  readonly max: number;
  readonly widthP95: number;
  readonly widthMax: number;
  readonly depthP50: number;
  readonly depthMax: number;
  readonly maxFillRatioLarge: number;
  readonly hangingCells: number;
}

export interface OreCounts {
  readonly coal: number;
  readonly iron: number;
  readonly gold: number;
  readonly redstone: number;
  readonly diamond: number;
  readonly titanium: number;
}

function pct(sorted: readonly number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.max(0, Math.ceil(sorted.length * ratio) - 1)]!;
}

export function measureLavaPonds(chunks: Map<string, Chunk>): LavaPondStats {
  const seen = new Set<string>();
  const ponds: LavaPondRecord[] = [];
  for (const chunk of chunks.values()) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        for (let y = 0; y <= chunk.scanMaxY(); y += 1) {
          if (chunk.get(x, y, z) !== BlockId.Lava) continue;
          const startX = chunk.x * CHUNK_SIZE + x;
          const startZ = chunk.z * CHUNK_SIZE + z;
          const key = `${startX},${y},${startZ}`;
          if (seen.has(key)) continue;
          ponds.push(floodLavaPond(chunks, startX, y, startZ, seen));
        }
      }
    }
  }
  const sizes = ponds.map((pond) => pond.cells).sort((a, b) => a - b);
  const widths = ponds.map((pond) => Math.max(pond.width, pond.length)).sort((a, b) => a - b);
  const depths = ponds.map((pond) => pond.depth).sort((a, b) => a - b);
  let maxFillRatioLarge = 0;
  let hangingCells = 0;
  for (const pond of ponds) {
    hangingCells += pond.hanging;
    if (Math.max(pond.width, pond.length) < 10) continue;
    maxFillRatioLarge = Math.max(maxFillRatioLarge, pond.fillRatio);
  }
  return {
    ponds,
    count: ponds.length,
    sourceCells: ponds.reduce((sum, pond) => sum + pond.cells, 0),
    p50: pct(sizes, 0.5),
    p95: pct(sizes, 0.95),
    max: sizes.at(-1) ?? 0,
    widthP95: pct(widths, 0.95),
    widthMax: widths.at(-1) ?? 0,
    depthP50: pct(depths, 0.5),
    depthMax: depths.at(-1) ?? 0,
    maxFillRatioLarge,
    hangingCells,
  };
}

function floodLavaPond(
  chunks: Map<string, Chunk>,
  x: number,
  y: number,
  z: number,
  seen: Set<string>,
): LavaPondRecord {
  const stack: Array<[number, number, number]> = [[x, y, z]];
  seen.add(`${x},${y},${z}`);
  let cells = 0;
  let supported = 0;
  let floorCells = 0;
  let hanging = 0;
  let minx = x;
  let maxx = x;
  let minz = z;
  let maxz = z;
  let miny = y;
  let maxy = y;
  while (stack.length > 0) {
    const [cx, cy, cz] = stack.pop()!;
    cells += 1;
    minx = Math.min(minx, cx);
    maxx = Math.max(maxx, cx);
    minz = Math.min(minz, cz);
    maxz = Math.max(maxz, cz);
    miny = Math.min(miny, cy);
    maxy = Math.max(maxy, cy);
    const below = blockAt(chunks, cx, cy - 1, cz);
    if (below !== BlockId.Lava) {
      floorCells += 1;
      if (isSolidSupport(below)) supported += 1;
      else if (below === BlockId.Air) hanging += 1;
    }
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nz = cz + dz;
      const key = `${nx},${ny},${nz}`;
      if (seen.has(key) || blockAt(chunks, nx, ny, nz) !== BlockId.Lava) continue;
      seen.add(key);
      stack.push([nx, ny, nz]);
    }
  }
  const width = maxx - minx + 1;
  const length = maxz - minz + 1;
  const bboxArea = width * length;
  return {
    cells,
    width,
    length,
    depth: maxy - miny + 1,
    minY: miny,
    maxY: maxy,
    support: supported / Math.max(1, floorCells),
    hanging,
    bboxArea,
    fillRatio: cells / Math.max(1, bboxArea),
  };
}

export function measureOreComponentSizes(chunks: Map<string, Chunk>, ore: number): number[] {
  const seen = new Set<string>();
  const sizes: number[] = [];
  for (const chunk of chunks.values()) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        for (let y = 0; y <= chunk.scanMaxY(); y += 1) {
          if (chunk.get(x, y, z) !== ore) continue;
          const sx = chunk.x * CHUNK_SIZE + x;
          const sz = chunk.z * CHUNK_SIZE + z;
          const key = `${sx},${y},${sz}`;
          if (seen.has(key)) continue;
          let cells = 0;
          const stack: Array<[number, number, number]> = [[sx, y, sz]];
          seen.add(key);
          while (stack.length > 0) {
            const [cx, cy, cz] = stack.pop()!;
            cells += 1;
            for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
              const nx = cx + dx;
              const ny = cy + dy;
              const nz = cz + dz;
              const next = `${nx},${ny},${nz}`;
              if (seen.has(next) || blockAt(chunks, nx, ny, nz) !== ore) continue;
              seen.add(next);
              stack.push([nx, ny, nz]);
            }
          }
          sizes.push(cells);
        }
      }
    }
  }
  return sizes;
}

function isSolidSupport(block: number): boolean {
  return block !== BlockId.Air && block !== BlockId.Water && block !== BlockId.Lava;
}

function chunkExists(chunks: Map<string, Chunk>, x: number, z: number): boolean {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  return chunks.has(`${cx},${cz}`);
}

export interface LavaContainmentStats {
  readonly lavaCells: number;
  readonly exposedCells: number;
  readonly unsupportedCells: number;
  readonly hangingCells: number;
}

/**
 * Voxel containment for generated lava. Neighbors outside the sampled grid
 * are ignored (unknown), matching runtime fluid activation.
 */
export function measureLavaContainment(chunks: Map<string, Chunk>): LavaContainmentStats {
  const hangingCells = measureLavaPonds(chunks).hangingCells;
  let lavaCells = 0;
  let exposedCells = 0;
  let unsupportedCells = 0;
  for (const chunk of chunks.values()) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        for (let y = 0; y <= chunk.scanMaxY(); y += 1) {
          if (chunk.get(x, y, z) !== BlockId.Lava) continue;
          lavaCells += 1;
          const wx = chunk.x * CHUNK_SIZE + x;
          const wz = chunk.z * CHUNK_SIZE + z;
          const below = blockAt(chunks, wx, y - 1, wz);
          if (below === BlockId.Air || below === BlockId.Water) unsupportedCells += 1;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nx = wx + dx;
            const nz = wz + dz;
            if (!chunkExists(chunks, nx, nz)) continue;
            const neighbor = blockAt(chunks, nx, y, nz);
            if (neighbor === BlockId.Air || neighbor === BlockId.Water || neighbor === BlockId.Fire) {
              exposedCells += 1;
              break;
            }
          }
        }
      }
    }
  }
  return { lavaCells, exposedCells, unsupportedCells, hangingCells };
}

export function countExposedBedrock(chunks: Map<string, Chunk>, generator: TerrainGenerator): number {
  let exposed = 0;
  for (const chunk of chunks.values()) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const wx = chunk.x * CHUNK_SIZE + x;
        const wz = chunk.z * CHUNK_SIZE + z;
        const cap = stoneCapY(generator.bedrockHeight(wx, wz));
        for (let y = 0; y <= cap; y += 1) {
          const block = chunk.get(x, y, z);
          if (block === BlockId.Air || block === BlockId.Lava) exposed += 1;
        }
        for (let y = 0; y <= chunk.scanMaxY(); y += 1) {
          if (chunk.get(x, y, z) !== BlockId.Bedrock) continue;
          for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) {
            const nx = wx + dx;
            const ny = y + dy;
            const nz = wz + dz;
            if (ny < 0 || ny >= WORLD_HEIGHT) continue;
            const neighbor = chunks.get(`${Math.floor(nx / CHUNK_SIZE)},${Math.floor(nz / CHUNK_SIZE)}`);
            if (!neighbor) continue;
            const lx = ((nx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
            const lz = ((nz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
            const next = neighbor.get(lx, ny, lz);
            if (next === BlockId.Air || next === BlockId.Lava) exposed += 1;
          }
        }
      }
    }
  }
  return exposed;
}

export interface CaveStructureStats {
  readonly caveAir: number;
  readonly undergroundCaveRatio: number;
  readonly components: number;
  readonly closedComponents: number;
  readonly borderComponents: number;
  readonly median: number;
  readonly p90: number;
  readonly p95: number;
  readonly p99: number;
  readonly largest: number;
  readonly closedLargest: number;
  readonly meanWidth: number;
  readonly widthP50: number;
  readonly widthP95: number;
  /** Share of width samples whose narrower horizontal run is at least 8. */
  readonly chamberSampleShare: number;
  /** Share of width samples whose narrower horizontal run is at least 12. */
  readonly largeChamberSampleShare: number;
  readonly floatingComponents: number;
  readonly floatingBlocks: number;
  readonly floatingSizes: readonly number[];
  readonly intentionalPillars: number;
  readonly plannedSmallChambers: number;
  readonly plannedMediumChambers: number;
  readonly plannedLargeChambers: number;
  readonly plannedTunnels: number;
  readonly plannedNoodles: number;
  readonly plannedBranches: number;
}

const CAVE_SOLID = new Set<number>([
  BlockId.Stone, BlockId.CoalOre, BlockId.IronOre, BlockId.GoldOre,
  BlockId.RedstoneOre, BlockId.DiamondOre, BlockId.TitaniumOre,
  BlockId.Dirt, BlockId.Gravel, BlockId.Clay, BlockId.Sandstone, BlockId.Bedrock,
  BlockId.Sand, BlockId.GrassBlock, BlockId.SnowBlock,
]);

/**
 * Connected cave-air structure for one generated region.
 * Components that touch the XZ edge are reported separately and are not the
 * closed-cavern median. Floating stone is a 6-connected solid mass that cannot
 * reach the stone cap, the surface shell, or the sample border.
 */
export function measureCaveStructure(
  chunks: Map<string, Chunk>,
  generator: TerrainGenerator,
): CaveStructureStats {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const air: Array<[number, number, number]> = [];
  let stoneLike = 0;
  for (const chunk of chunks.values()) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.x * CHUNK_SIZE + lx;
        const z = chunk.z * CHUNK_SIZE + lz;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
        const height = chunk.surfaceHeights[lz * CHUNK_SIZE + lx] ?? 0;
        minY = Math.min(minY, 1);
        maxY = Math.max(maxY, height);
        for (let y = 1; y < height; y += 1) {
          const block = chunk.get(lx, y, lz);
          if (block === BlockId.Air) air.push([x, y, z]);
          else if (CAVE_SOLID.has(block)) stoneLike += 1;
        }
      }
    }
  }
  const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const airSet = new Set(air.map(([x, y, z]) => keyOf(x, y, z)));
  const seen = new Set<string>();
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
  const sizes: number[] = [];
  const closed: number[] = [];
  const widths: number[] = [];
  let chamberSamples = 0;
  let largeChamberSamples = 0;
  let borderComponents = 0;
  for (const start of air) {
    const startKey = keyOf(start[0], start[1], start[2]);
    if (seen.has(startKey)) continue;
    const stack = [start];
    seen.add(startKey);
    let size = 0;
    let touches = false;
    while (stack.length > 0) {
      const [x, y, z] = stack.pop()!;
      size += 1;
      if (x === minX || x === maxX || z === minZ || z === maxZ) touches = true;
      if ((size & 15) === 1) {
        let xRun = 1;
        for (let dx = 1; dx < 24 && airSet.has(keyOf(x + dx, y, z)); dx += 1) xRun += 1;
        for (let dx = 1; dx < 24 && airSet.has(keyOf(x - dx, y, z)); dx += 1) xRun += 1;
        let zRun = 1;
        for (let dz = 1; dz < 24 && airSet.has(keyOf(x, y, z + dz)); dz += 1) zRun += 1;
        for (let dz = 1; dz < 24 && airSet.has(keyOf(x, y, z - dz)); dz += 1) zRun += 1;
        const width = Math.min(xRun, zRun);
        widths.push(width);
        if (width >= 8) chamberSamples += 1;
        if (width >= 12) largeChamberSamples += 1;
      }
      for (const [dx, dy, dz] of dirs) {
        const next = keyOf(x + dx, y + dy, z + dz);
        if (seen.has(next) || !airSet.has(next)) continue;
        seen.add(next);
        stack.push([x + dx, y + dy, z + dz]);
      }
    }
    sizes.push(size);
    if (touches) borderComponents += 1;
    else closed.push(size);
  }
  sizes.sort((a, b) => a - b);
  closed.sort((a, b) => a - b);
  widths.sort((a, b) => a - b);

  const reachable = new Set<string>();
  const queue: Array<[number, number, number]> = [];
  const pushSolid = (x: number, y: number, z: number) => {
    if (x < minX || x > maxX || z < minZ || z > maxZ || y < 0 || y >= WORLD_HEIGHT) return;
    const id = keyOf(x, y, z);
    if (reachable.has(id) || !CAVE_SOLID.has(blockAt(chunks, x, y, z))) return;
    reachable.add(id);
    queue.push([x, y, z]);
  };
  for (const chunk of chunks.values()) {
    for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
      for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
        const x = chunk.x * CHUNK_SIZE + lx;
        const z = chunk.z * CHUNK_SIZE + lz;
        const height = chunk.surfaceHeights[lz * CHUNK_SIZE + lx] ?? 0;
        const border = x === minX || x === maxX || z === minZ || z === maxZ;
        for (let y = 0; y <= height; y += 1) {
          if (y <= 3 || y >= height - 1 || border) pushSolid(x, y, z);
        }
      }
    }
  }
  while (queue.length > 0) {
    const [x, y, z] = queue.pop()!;
    for (const [dx, dy, dz] of dirs) pushSolid(x + dx, y + dy, z + dz);
  }
  const floatingSeen = new Set<string>();
  let floatingComponents = 0;
  let floatingBlocks = 0;
  const floatingSizes: number[] = [];
  for (const [x, y, z] of air) {
    for (const [dx, dy, dz] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      const id = keyOf(nx, ny, nz);
      if (reachable.has(id) || floatingSeen.has(id)) continue;
      if (nx <= minX || nx >= maxX || nz <= minZ || nz >= maxZ) continue;
      if (!CAVE_SOLID.has(blockAt(chunks, nx, ny, nz))) continue;
      floatingComponents += 1;
      const stack: Array<[number, number, number]> = [[nx, ny, nz]];
      floatingSeen.add(id);
      let component = 0;
      while (stack.length > 0) {
        const [cx, cy, cz] = stack.pop()!;
        floatingBlocks += 1;
        component += 1;
        for (const [ox, oy, oz] of dirs) {
          const mx = cx + ox;
          const my = cy + oy;
          const mz = cz + oz;
          const next = keyOf(mx, my, mz);
          if (reachable.has(next) || floatingSeen.has(next)) continue;
          if (mx <= minX || mx >= maxX || mz <= minZ || mz >= maxZ) continue;
          if (!CAVE_SOLID.has(blockAt(chunks, mx, my, mz))) continue;
          floatingSeen.add(next);
          stack.push([mx, my, mz]);
        }
      }
      floatingSizes.push(component);
    }
  }

  const planned = chunks.size === 0
    ? { tunnels: 0, branches: 0, noodles: 0, small: 0, medium: 0, large: 0, pillars: 0 }
    : generator.caves.census(minX, 4, minZ, maxX, Math.max(maxY, 4), maxZ);
  const caveAir = air.length;
  return {
    caveAir,
    undergroundCaveRatio: caveAir / Math.max(1, caveAir + stoneLike),
    components: sizes.length,
    closedComponents: closed.length,
    borderComponents,
    median: pct(sizes, 0.5),
    p90: pct(sizes, 0.9),
    p95: pct(sizes, 0.95),
    p99: pct(sizes, 0.99),
    largest: sizes.at(-1) ?? 0,
    closedLargest: closed.at(-1) ?? 0,
    meanWidth: widths.reduce((sum, value) => sum + value, 0) / Math.max(1, widths.length),
    widthP50: pct(widths, 0.5),
    widthP95: pct(widths, 0.95),
    chamberSampleShare: chamberSamples / Math.max(1, widths.length),
    largeChamberSampleShare: largeChamberSamples / Math.max(1, widths.length),
    floatingComponents,
    floatingBlocks,
    floatingSizes,
    intentionalPillars: planned.pillars,
    plannedSmallChambers: planned.small,
    plannedMediumChambers: planned.medium,
    plannedLargeChambers: planned.large,
    plannedTunnels: planned.tunnels,
    plannedNoodles: planned.noodles,
    plannedBranches: planned.branches,
  };
}

export interface OreSpread {
  readonly totals: OreCounts;
  readonly perChunk: Readonly<Record<keyof OreCounts, { avg: number; p50: number; p90: number; p95: number; max: number }>>;
  readonly chunksWithDiamond: number;
  readonly chunksWithTitanium: number;
  readonly chunks: number;
  readonly exposed: Readonly<Record<keyof OreCounts, { open: number; total: number }>>;
  readonly meanY: Readonly<Record<keyof OreCounts, number>>;
  readonly largestVein: Readonly<Record<keyof OreCounts, number>>;
}

type MutableOreCounts = { -readonly [K in keyof OreCounts]: number };

const oreNames = new Map<number, keyof OreCounts>([
  [BlockId.CoalOre, 'coal'], [BlockId.IronOre, 'iron'], [BlockId.GoldOre, 'gold'],
  [BlockId.RedstoneOre, 'redstone'], [BlockId.DiamondOre, 'diamond'], [BlockId.TitaniumOre, 'titanium'],
]);

export function measureOreSpread(chunks: Map<string, Chunk>): OreSpread {
  const totals: MutableOreCounts = { coal: 0, iron: 0, gold: 0, redstone: 0, diamond: 0, titanium: 0 };
  const ySum: Record<keyof OreCounts, number> = { coal: 0, iron: 0, gold: 0, redstone: 0, diamond: 0, titanium: 0 };
  const perChunk: Record<keyof OreCounts, number[]> = {
    coal: [], iron: [], gold: [], redstone: [], diamond: [], titanium: [],
  };
  const exposed = {
    coal: { open: 0, total: 0 },
    iron: { open: 0, total: 0 },
    gold: { open: 0, total: 0 },
    redstone: { open: 0, total: 0 },
    diamond: { open: 0, total: 0 },
    titanium: { open: 0, total: 0 },
  };
  let chunksWithDiamond = 0;
  let chunksWithTitanium = 0;
  for (const chunk of chunks.values()) {
    const counts: MutableOreCounts = { coal: 0, iron: 0, gold: 0, redstone: 0, diamond: 0, titanium: 0 };
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const wx = chunk.x * CHUNK_SIZE + x;
        const wz = chunk.z * CHUNK_SIZE + z;
        for (let y = 0; y <= chunk.scanMaxY(); y += 1) {
          const block = chunk.get(x, y, z);
          const name = oreNames.get(block);
          if (!name) continue;
          counts[name] += 1;
          ySum[name] += y;
          exposed[name].total += 1;
          if (touchesUndergroundAir(chunks, wx, y, wz)) exposed[name].open += 1;
        }
      }
    }
    if (counts.diamond > 0) chunksWithDiamond += 1;
    if (counts.titanium > 0) chunksWithTitanium += 1;
    for (const name of Object.keys(counts) as Array<keyof OreCounts>) perChunk[name].push(counts[name]);
  }
  const summarize = (values: readonly number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      avg: values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length),
      p50: pct(sorted, 0.5),
      p90: pct(sorted, 0.9),
      p95: pct(sorted, 0.95),
      max: sorted.at(-1) ?? 0,
    };
  };
  const meanY = {} as Record<keyof OreCounts, number>;
  const largestVein = {} as Record<keyof OreCounts, number>;
  for (const name of Object.keys(totals) as Array<keyof OreCounts>) {
    totals[name] = perChunk[name].reduce((sum, value) => sum + value, 0);
    meanY[name] = ySum[name] / Math.max(1, totals[name]);
    const id = name === 'coal' ? BlockId.CoalOre
      : name === 'iron' ? BlockId.IronOre
        : name === 'gold' ? BlockId.GoldOre
          : name === 'redstone' ? BlockId.RedstoneOre
            : name === 'diamond' ? BlockId.DiamondOre
              : BlockId.TitaniumOre;
    const veins = measureOreComponentSizes(chunks, id);
    largestVein[name] = veins.reduce((max, value) => Math.max(max, value), 0);
  }
  return {
    totals,
    perChunk: {
      coal: summarize(perChunk.coal),
      iron: summarize(perChunk.iron),
      gold: summarize(perChunk.gold),
      redstone: summarize(perChunk.redstone),
      diamond: summarize(perChunk.diamond),
      titanium: summarize(perChunk.titanium),
    },
    chunksWithDiamond,
    chunksWithTitanium,
    chunks: chunks.size,
    exposed,
    meanY,
    largestVein,
  };
}

const oreFaces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

function touchesUndergroundAir(chunks: Map<string, Chunk>, x: number, y: number, z: number): boolean {
  for (const [dx, dy, dz] of oreFaces) {
    // surfaceAt returns zero outside the sample. Missing neighbours are not air.
    if (y + dy <= surfaceAt(chunks, x + dx, z + dz) - CAVE_ROOF_DEPTH
      && blockAt(chunks, x + dx, y + dy, z + dz) === BlockId.Air) return true;
  }
  return false;
}

export function measureOreCounts(chunks: Map<string, Chunk>, exposedOnly = false): OreCounts {
  const counts = { coal: 0, iron: 0, gold: 0, redstone: 0, diamond: 0, titanium: 0 };
  for (const chunk of chunks.values()) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        for (let y = 0; y <= chunk.scanMaxY(); y += 1) {
          const block = chunk.get(x, y, z);
          const name = oreNames.get(block);
          if (!name) continue;
          if (!exposedOnly || touchesUndergroundAir(chunks, chunk.x * CHUNK_SIZE + x, y, chunk.z * CHUNK_SIZE + z)) {
            counts[name] += 1;
          }
        }
      }
    }
  }
  return counts;
}
