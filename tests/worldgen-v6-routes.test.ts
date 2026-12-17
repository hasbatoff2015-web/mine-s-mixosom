import { expect, it } from 'vitest';
import { sampleCaves } from '../scripts/ore-audit/caveRoutes';

it('connects dry entrances to deep caves and supports ordinary movement both ways', () => {
  // Large enough to include several junctions per level. Walking on the
  // surface cannot be used to connect separate underground components.
  const region = sampleCaves('alpha', 8, true);
  expect(region.tiny).toBe(0);
  expect(region.deepMouths).toBeGreaterThan(1);
  expect(region.largest / region.feet).toBeGreaterThan(0.9);
  expect(region.fromSurface / region.feet).toBeGreaterThan(0.9);
  expect(region.deepToUpper / region.feet).toBeGreaterThan(0.9);
  expect(region.longest).toBeGreaterThan(500);
  expect(region.route?.down).toMatch(/^ok@/);
  expect(region.route?.up).toMatch(/^ok@/);
  expect(region.route?.end[1]).toBeLessThanOrEqual(12);
}, 30_000);
