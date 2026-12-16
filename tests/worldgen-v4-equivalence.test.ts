import { BlockId } from '../src/blocks';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { WORLD_HEIGHT } from '../src/core/constants';
import { Chunk } from '../src/world/Chunk';
import type { CaveChamber } from '../src/world/caves';
import { TerrainGenerator } from '../src/world/Generator';

// V4 reference (0afdbf18) for geometry, fluids, heights and biomes.
// V5 reference for material IDs. Generated sequentially, verified interleaved.
it.each([
  ['alpha', '5a1f9f41bc6feef7e30953021b107e8fdc1fbf2276207110968755330510708c', 'd1096e65728ebb5859a942358768f86a31ba03094692caca80cfce5db1f02757'],
  ['bravo', 'a759fbd7419cd04ac28ecd5425e966d61fcbbf40c5e0d7fea986485bc76cb0a3', '380ac66099327d4915459843266d4fa25953501c97d2b91a7897c2399afdd4ca'],
  ['delta', '71f7c5b0823ccc46de2ce3c707f718e8502fe51bf1397b645c51cf30753ba915', 'a7939b2d182f38b61acbd09041996fc0e42c946eee8c1fe8db8249527a8bc437'],
] as const)('preserves V4 geometry and V5 materials for %s across cache collisions and interleaved jobs', (seed, reference, geometry) => {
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
