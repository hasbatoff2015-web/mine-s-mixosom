import { BlockId } from '../src/blocks';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { WORLD_HEIGHT } from '../src/core/constants';
import { Chunk } from '../src/world/Chunk';
import type { CaveChamber } from '../src/world/caves';
import { TerrainGenerator } from '../src/world/Generator';

// Sequential V6 reference. Verify materials and the independent carve mask
// with cache collisions and interleaved generation jobs.
it.each([
  ['alpha', 'af70a7c6c525fafbad41444986c30cefea726e31ab8f5f912bd8b7e32d5bb3bf', '7005c29db72a4b9f84c6c52dad68a1f290349505704d04fd8876b5a9e46283d8'],
  ['bravo', '75f4e5df519b1bd2d8aec33f22106cf1621ab171b0606a635bedba6e20728101', '59142861070a690dfc82c8501d389f32582f3177107b8a35d43d92eafe62450f'],
  ['delta', '67b68c2622ccdd93d13972d0db6d38204de9e02407e54b99a52f2e86814f5ef7', '9921644a0c1b2e07ad91d38d249877bd6fd3edbbb1ebb657a61f9206d38ee347'],
] as const)('preserves V6 geometry and materials for %s across cache collisions and interleaved jobs', (seed, reference, geometry) => {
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
  const shape = createHash('sha256');
  for (const chunk of chunks) {
    const mask = Uint8Array.from(chunk.blocks, id =>
      id === BlockId.Air ? 0 : id === BlockId.Water || id === BlockId.Lava ? id : 1);
    shape.update(mask).update(chunk.surfaceHeights).update(chunk.biomeCodes);
    digest.update(chunk.blocks).update(chunk.surfaceHeights).update(chunk.biomeCodes);
  }
  expect(shape.digest('hex')).toBe(geometry);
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
