import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { VoxelWorld } from '../../src/world/World';

function digest(world: VoxelWorld) {
  const hash = createHash('sha256');
  for (const c of world.chunks.values()) {
    hash.update(c.skyLight).update(c.blockLight).update(c.skyFilterHeights).update(c.skyStoredHeights);
    hash.update(JSON.stringify([c.lightVersion, c.blockLightTop, c.skyReady, c.lightingReady]));
  }
  return hash.digest('hex');
}

it.each(['overworld', 'nether'] as const)('preserves %s light after spill, growth and source changes', dimension => {
  const control = new VoxelWorld('columns', dimension);
  const indexed = new VoxelWorld('columns', dimension);
  indexed.indexLightColumns = true;
  function compare(edit: (world: VoxelWorld) => void) {
    edit(control);
    edit(indexed);
    expect(digest(indexed)).toEqual(digest(control));
  }
  compare(w => {
    for (const x of [-1, 0, 1]) w.ensureChunkLighting(w.getChunk(x, 0, true)!);
    w.getChunk(0, -1, true);
  });
  compare(w => w.setBlock(-1, 120, 0, BlockId.Furnace));
  for (const burning of [true, false, true]) {
    compare(w => w.applyFurnaceLit(-1, 120, 0, burning));
    compare(w => w.setBlock(0, 120, 0, burning ? BlockId.Stone : BlockId.Air));
  }
  compare(w => w.ensureChunkLighting(w.getChunk(0, -1, true)!));
  for (const y of [255, 254, 121, 93, 60, 5, 0]) {
    compare(w => w.setBlock(15, y, 0, BlockId.Torch));
    compare(w => w.setBlock(16, y, 0, BlockId.Glass));
    compare(w => w.setBlock(15, y, 0, BlockId.Stone));
    compare(w => w.setBlock(15, y, 0, BlockId.Air));
  }
}, 30000);

it('keeps indexed regional light identical across reordered chunk boundaries and sparse imports', () => {
  const reference = new VoxelWorld('region');
  const indexed = new VoxelWorld('region');
  indexed.indexLightColumns = true;
  for (const w of [reference, indexed]) {
    for (const x of [1, -1, 0]) {
      for (const z of [1, -1, 0]) w.ensureChunkLighting(w.getChunk(x, z, true)!);
    }
  }
  for (const block of [BlockId.Stone, BlockId.Glass, BlockId.Torch, BlockId.Air]) {
    for (const w of [reference, indexed]) {
      w.applyBlockBatch([{ x: -1, y: 120, z: -1, block }, { x: 0, y: 121, z: 0, block }]);
      w.applyBlockBatch([{ x: -16, y: 75, z: 15, block }, { x: 30, y: 74, z: -16, block }]);
    }
    expect(digest(indexed)).toEqual(digest(reference));
  }
}, 30000);

it('matches the unindexed pass for filtered interior sky and late boundary donors', () => {
  const reference = new VoxelWorld('sky-donors');
  const indexed = new VoxelWorld('sky-donors');
  indexed.indexLightColumns = true;
  for (const x of [0, -1, 1]) {
    for (const w of [reference, indexed]) {
      const c = w.getChunk(x, 0, true)!;
      for (let z = 0; z < 16; z++) {
        for (let local = 0; local < 16; local++) {
          if ((local + z) % 7 === 0) continue;
          c.set(local, 112 + z % 3, z, local % 2 ? BlockId.Stone : BlockId.Water);
        }
      }
      w.ensureChunkLighting(c);
    }
    expect(digest(indexed)).toEqual(digest(reference));
  }
  for (const block of [BlockId.Stone, BlockId.Glass, BlockId.Air]) {
    for (const w of [reference, indexed]) w.setBlock(7, 113, 7, block);
    expect(digest(indexed)).toEqual(digest(reference));
  }
});
