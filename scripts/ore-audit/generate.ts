// Bundle this file against each reference revision. Keep generation separate
// from route finding so exactly the same observations can be analysed again.
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { TerrainGenerator } from '../../src/world/Generator';
import { Chunk } from '../../src/world/Chunk';
import { WORLDGEN_PINHOLE_SEEDS } from '../../src/world/worldgenMetrics';

const [dir, count, start] = process.argv.slice(2);
if (!dir || !Number.isInteger(Number(count))) throw Error('Expected output directory and number of regions');
mkdirSync(dir, { recursive: true });
for (let i = Number(start ?? 0); i < Number(count); i++) {
  const seed = WORLDGEN_PINHOLE_SEEDS[i] ?? 'ore-route-' + i;
  const g = new TerrainGenerator(seed);
  const bytes = Buffer.alloc(80 * 80 * 81 * 2);
  const data = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
  const cpu = process.cpuUsage();
  const t = performance.now();
  for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) {
    const chunk = new Chunk(x, z);
    g.generate(chunk);
    for (let j = 0; j < 256; j++) {
      const col = (z * 16 + 32 + (j >> 4)) * 80 + x * 16 + 32 + (j & 15);
      for (let y = 0; y < 80; y++) data[y * 6400 + col] = chunk.blocks[y * 256 + j]!;
      data[80 * 6400 + col] = chunk.surfaceHeights[j]!;
    }
  }
  const elapsed = process.cpuUsage(cpu);
  console.log([i, seed, g.numericSeed, (elapsed.user + elapsed.system) / 25000, (performance.now() - t) / 25].join(','));
  writeFileSync(dir + '/' + i + '.gz', gzipSync(bytes, { level: 1 }));
}
