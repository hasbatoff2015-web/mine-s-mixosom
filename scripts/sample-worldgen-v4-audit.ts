/**
 * Compare a 20-seed × 5×5 chunk sample of the current generator.
 * Usage: npx vite-node scripts/sample-worldgen-v4-audit.ts
 */
import { TerrainGenerator } from '../src/world/Generator';
import { valueNoise3D } from '../src/world/noise';
import {
  WORLDGEN_PINHOLE_SEEDS,
  generateChunkGrid,
  measureCaveStructure,
  measureLavaPonds,
  measureOreSpread,
} from '../src/world/worldgenMetrics';

function legacyMask(seed: number, x: number, y: number, z: number): { any: boolean; slowOnly: boolean } {
  const main = Math.abs(valueNoise3D(seed + 191, x / 52, y / 22, z / 52));
  const slow = valueNoise3D(seed + 419, x / 78, y / 26, z / 78);
  const mainHit = main < 0.10 + Math.max(0, slow) * 0.02;
  let branchHit = false;
  if (slow > 0.12) {
    const branch = Math.abs(valueNoise3D(seed + 811, x / 34, y / 18, z / 34));
    branchHit = branch < 0.07;
  }
  const slowWide = slow > 0.50 && main < 0.18;
  return { any: mainHit || branchHit || slowWide, slowOnly: !mainHit && !branchHit && slowWide };
}

let maskSamples = 0;
let maskAny = 0;
let maskSlowOnly = 0;
{
  const seed = new TerrainGenerator('alpha').numericSeed;
  for (let z = -40; z < 40; z += 2) {
    for (let x = -40; x < 40; x += 2) {
      for (let y = 6; y <= 60; y += 2) {
        maskSamples += 1;
        const hit = legacyMask(seed, x, y, z);
        if (hit.any) maskAny += 1;
        if (hit.slowOnly) maskSlowOnly += 1;
      }
    }
  }
}

const caves = [];
const ores = {
  coal: 0, iron: 0, gold: 0, redstone: 0, diamond: 0, titanium: 0,
};
let diamondChunks = 0;
let titaniumChunks = 0;
let chunks = 0;
const exposed = {
  coal: { open: 0, total: 0 },
  diamond: { open: 0, total: 0 },
  titanium: { open: 0, total: 0 },
};
const meanY = { coal: 0, iron: 0, gold: 0, redstone: 0, diamond: 0, titanium: 0 };
let lavaPonds = 0;
let lavaCells = 0;
let genMs = 0;
const t0 = performance.now();
const timed: number[] = [];

for (const seed of WORLDGEN_PINHOLE_SEEDS) {
  const generator = new TerrainGenerator(seed);
  const start = performance.now();
  const grid = generateChunkGrid(generator, 2);
  const elapsed = performance.now() - start;
  genMs += elapsed;
  timed.push(elapsed / grid.size);
  const structure = measureCaveStructure(grid, generator);
  caves.push({
    seed,
    ratio: Number(structure.undergroundCaveRatio.toFixed(4)),
    air: structure.caveAir,
    components: structure.components,
    closed: structure.closedComponents,
    border: structure.borderComponents,
    p50: structure.median,
    p90: structure.p90,
    p95: structure.p95,
    p99: structure.p99,
    largest: structure.largest,
    closedLargest: structure.closedLargest,
    meanWidth: Number(structure.meanWidth.toFixed(3)),
    widthP50: structure.widthP50,
    widthP95: structure.widthP95,
    chamberShare: Number(structure.chamberSampleShare.toFixed(4)),
    largeChamberShare: Number(structure.largeChamberSampleShare.toFixed(4)),
    floating: structure.floatingComponents,
    floatingBlocks: structure.floatingBlocks,
    pillars: structure.intentionalPillars,
    tunnels: structure.plannedTunnels,
    noodles: structure.plannedNoodles,
    branches: structure.plannedBranches,
    small: structure.plannedSmallChambers,
    medium: structure.plannedMediumChambers,
    large: structure.plannedLargeChambers,
  });
  const lava = measureLavaPonds(grid);
  lavaPonds += lava.count;
  lavaCells += lava.sourceCells;
  const spread = measureOreSpread(grid);
  for (const name of Object.keys(ores) as Array<keyof typeof ores>) {
    ores[name] += spread.totals[name];
    meanY[name] += spread.meanY[name] * spread.totals[name];
  }
  diamondChunks += spread.chunksWithDiamond;
  titaniumChunks += spread.chunksWithTitanium;
  chunks += spread.chunks;
  exposed.coal.open += spread.exposed.coal.open;
  exposed.coal.total += spread.exposed.coal.total;
  exposed.diamond.open += spread.exposed.diamond.open;
  exposed.diamond.total += spread.exposed.diamond.total;
  exposed.titanium.open += spread.exposed.titanium.open;
  exposed.titanium.total += spread.exposed.titanium.total;
}

timed.sort((a, b) => a - b);
const avg = (pick: (row: typeof caves[number]) => number) =>
  caves.reduce((sum, row) => sum + pick(row), 0) / caves.length;

console.log(JSON.stringify({
  seeds: WORLDGEN_PINHOLE_SEEDS.length,
  chunks,
  genMs: Number(genMs.toFixed(1)),
  avgChunkMs: Number((genMs / chunks).toFixed(3)),
  p95ChunkMs: Number((timed[Math.ceil(timed.length * 0.95) - 1] ?? 0).toFixed(3)),
  wallMs: Number((performance.now() - t0).toFixed(1)),
  caves: {
    avgRatio: avg((row) => row.ratio),
    avgAir: avg((row) => row.air),
    avgComponents: avg((row) => row.components),
    avgLargest: avg((row) => row.largest),
    avgWidth: avg((row) => row.meanWidth),
    avgP95: avg((row) => row.p95),
    avgClosed: avg((row) => row.closed),
    avgBorder: avg((row) => row.border),
    avgChamberShare: avg((row) => row.chamberShare),
    avgLargeChamberShare: avg((row) => row.largeChamberShare),
    floating: caves.reduce((sum, row) => sum + row.floating, 0),
    perSeed: caves,
  },
  ores: {
    totals: ores,
    perChunk: Object.fromEntries(Object.entries(ores).map(([name, total]) => [name, total / chunks])),
    meanY: Object.fromEntries(Object.entries(meanY).map(([name, sum]) => [name, sum / Math.max(1, ores[name as keyof typeof ores])])),
    diamondChunks,
    titaniumChunks,
    exposed,
  },
  lava: { ponds: lavaPonds, cells: lavaCells },
  legacyMask: {
    samples: maskSamples,
    anyShare: maskAny / maskSamples,
    slowWideOnly: maskSlowOnly,
    slowWideShareOfCaves: maskSlowOnly / Math.max(1, maskAny),
  },
}, null, 2));
