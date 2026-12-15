import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { WORLD_HEIGHT } from '../src/core/constants';
import { Chunk } from '../src/world/Chunk';
import type { CaveChamber } from '../src/world/caves';
import { TerrainGenerator } from '../src/world/Generator';

// Captured from main d90c3a0b. Include all block IDs (ores and deposits),
// heights and biomes, with the origin seam in both horizontal directions.
it.each([
  ['alpha', '83241b01adf68cee246ce1c03ed8f9e10ecb401e6ed4378c30fa5461a94afece'],
  ['bravo', '81b2b217282012ef480b5a2ef6e11aa027a374ceed171f29bab1ba5d358d49ca'],
  ['delta', '4a582ff7b5ea84c03b6e6f11ca3fd7d2244d9c0ca2c4ca00a5ebad13930e7f70'],
] as const)('preserves V4 terrain for %s across cache collisions and interleaved jobs', (seed, reference) => {
  const generator = new TerrainGenerator(seed);
  const chunks = [new Chunk(-1, -1), new Chunk(0, -1), new Chunk(-1, 0), new Chunk(0, 0), new Chunk(2, 2)];
  const jobs = chunks.map(chunk => generator.beginGenerate(chunk));
  jobs.push(generator.beginGenerate(new Chunk(8, 8)));
  while (jobs.length) {
    for (let i = jobs.length - 1; i >= 0; i--) {
      if (generator.advanceGenerate(jobs[i]!, 7)) jobs.splice(i, 1);
    }
  }
  const digest = createHash('sha256');
  for (const chunk of chunks) {
    digest.update(chunk.blocks).update(chunk.surfaceHeights).update(chunk.biomeCodes);
  }
  expect(digest.digest('hex')).toBe(reference);
});

it('matches individual cave queries at seams and through chambers when reusing the column mask', () => {
  const { caves } = new TerrainGenerator('chamber-census');
  // census reports counts only. Use actual geometry from the seeded plans.
  const chambers: CaveChamber[] = [];
  for (let cx = -10; cx <= 10; cx++) {
    for (let cz = -10; cz <= 10; cz++) {
      for (let cy = 0; cy <= 2; cy++) chambers.push(...caves.planAt(cx, cy, cz).chambers);
    }
  }
  const sample = (['small', 'medium', 'large'] as const).flatMap(kind => {
    const matches = chambers.filter(chamber => chamber.kind === kind);
    expect(matches.length).toBeGreaterThan(0);
    return matches.slice(0, 3);
  });
  expect(sample.some(chamber => chamber.pillars.length > 0)).toBe(true);
  const mask = new Uint8Array(WORLD_HEIGHT).fill(1);
  function checkColumn(x: number, z: number) {
    caves.fillCarvedColumn(x, z, mask);
    const expected = Uint8Array.from(mask, (_, y) => Number(caves.isCarved(x, y, z)));
    expect(mask, `column ${x},${z}`).toEqual(expected);
  }
  for (const x of [-129, -128, -1, 0, 15, 16, 127, 128]) {
    for (const z of [-17, -16, -1, 0, 127, 128]) checkColumn(x, z);
  }
  for (const chamber of sample) {
    const z = Math.floor(chamber.z);
    for (let x = chamber.minX; x <= chamber.maxX; x++) checkColumn(x, z);
    for (const pillar of chamber.pillars) checkColumn(Math.floor(pillar.x), Math.floor(pillar.z));
  }
});
