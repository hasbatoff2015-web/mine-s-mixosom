import { WORLDGEN_PINHOLE_SEEDS } from '../../src/world/worldgenMetrics';
import { sampleCaves } from './caveRoutes';

const radius = Number(process.argv[2] ?? 8);
const selected = process.argv.find(arg => arg.startsWith('--seed='))?.slice(7);
const seeds = selected ? [selected] : WORLDGEN_PINHOLE_SEEDS.slice(0, Number(process.argv[3] ?? 8));
const simulate = process.argv.includes('--walk');
for (const seed of seeds) {
  const { route, ...metrics } = sampleCaves(seed, radius, simulate);
  if (seed === seeds[0]) console.log(Object.keys(metrics).join(','));
  console.log(Object.values(metrics).join(','));
  if (!simulate) continue;
  if (!route) {
    console.error(seed, metrics.width, 'no-surface-route');
    continue;
  }
  console.error(seed, metrics.width, route.steps, route.down, route.up, route.start.join(','), route.end.join(','));
  if (!route.down.startsWith('ok@') || !route.up.startsWith('ok@')) process.exitCode = 1;
}
