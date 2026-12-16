import { TerrainGenerator } from '../../src/world/Generator';
import { Chunk } from '../../src/world/Chunk';
import { WORLDGEN_PINHOLE_SEEDS } from '../../src/world/worldgenMetrics';

function region(seed: string): void {
  const generator = new TerrainGenerator(seed);
  for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) {
    generator.generate(new Chunk(x, z));
  }
}

for (const seed of WORLDGEN_PINHOLE_SEEDS.slice(0, 4)) region(seed);
for (const seed of WORLDGEN_PINHOLE_SEEDS) {
  const start = process.cpuUsage();
  const t = performance.now();
  region(seed);
  const wall = performance.now() - t;
  const cpu = process.cpuUsage(start);
  console.log([process.argv[2], seed, (cpu.user + cpu.system) / 25000, wall / 25].join(','));
}
