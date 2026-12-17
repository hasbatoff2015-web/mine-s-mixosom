import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { CHUNK_SIZE, chunkKey } from '../src/core/constants';
import { Chunk } from '../src/world/Chunk';
import { VoxelWorld } from '../src/world/World';

function chamber(indexed: boolean) {
  const world = new VoxelWorld('sealed');
  world.indexLightColumns = indexed;
  for (const cx of [-1, 0]) {
    const chunk = new Chunk(cx, 0);
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) chunk.set(x, 70, z, BlockId.Stone);
    }
    chunk.generated = true;
    world.chunks.set(chunkKey(cx, 0), chunk);
    world.ensureChunkLighting(chunk);
  }
  return world;
}

function digest(world: VoxelWorld) {
  const hash = createHash('sha256');
  for (const c of world.chunks.values()) {
    hash.update(c.blocks).update(c.skyLight).update(c.blockLight).update(c.skyFilterHeights).update(c.skyStoredHeights);
  }
  return hash.digest('hex');
}

const lava = { x: -1, y: 58, z: 8, block: BlockId.Lava };
const options = { deferLighting: true, scheduleNeighbors: false };
it.each([false, true])('matches a full relight for a dark lava addition across a seam, indexed=%s', indexed => {
  const world = chamber(indexed);
  const reference = chamber(indexed);
  const batch = [lava, { ...lava, x: 0 }];
  expect(world.skyLightAt(-1, 58, 8)).toBe(0);
  world.applyBlockBatch(batch, options);
  expect(world.lightQueueMarks).toBe(0);
  expect(world.pendingLightJobs).toBeGreaterThan(0);
  world.flushLighting();
  reference.applyBlockBatch(batch, { ...options, updateLighting: false });
  reference.queueLight({ minX: -16, maxX: 15, minZ: 0, maxZ: 15, minY: 0, maxY: 255 }, true, true);
  reference.flushLighting();
  expect(world.blockLightAt(1, 58, 8)).toBe(14);
  expect(digest(world)).toBe(digest(reference));
  for (const w of [world, reference]) {
    w.applyBlockBatch([{ ...lava, block: BlockId.Air }], options);
    w.flushLighting();
  }
  expect(world.blockLightAt(-1, 58, 8)).toBe(14);
  expect(digest(world)).toBe(digest(reference));
});

it('relights exposed lava, mixed edits and a shaft opened before a queued lava addition', () => {
  const world = chamber(true);
  world.applyBlockBatch([{ ...lava, y: 73 }], options);
  expect(world.lightQueueMarks).toBe(1);
  world.flushLighting();
  expect(world.skyLightAt(-1, 72, 8)).toBeLessThan(15);
  world.applyBlockBatch([{ ...lava, y: 70, block: BlockId.Air }], options);
  world.applyBlockBatch([lava], options);
  expect(world.lightQueueMarks).toBe(3);
  world.flushLighting();
  expect(world.skyLightAt(-1, 58, 8)).toBeGreaterThan(0);
  world.applyBlockBatch([{ ...lava, x: 12 }, { ...lava, x: 11, block: BlockId.Stone }], options);
  expect(world.lightQueueMarks).toBe(4);
});
