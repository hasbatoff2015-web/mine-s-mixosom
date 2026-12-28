import { BlockId } from '../src/blocks';
import { applyNetworkBlockChanges, applyNetworkChunkMetadata } from '../src/world/networkBlockUpdates';
import { describe, expect, it } from 'vitest';
import { Chunk } from '../src/world/Chunk';
import { TerrainGenerator } from '../src/world/Generator';
import { VoxelWorld } from '../src/world/World';

describe('staged terrain generation', () => {
  it('matches a monolithic generate() for the same seed and chunk', () => {
    const seed = 'stage-identity-4,-2';
    const generator = new TerrainGenerator(seed);
    const full = new Chunk(4, -2);
    generator.generate(full);

    const staged = new Chunk(4, -2);
    const job = generator.beginGenerate(staged);
    let slices = 0;
    while (!generator.advanceGenerate(job, 16)) {
      slices += 1;
      expect(slices).toBeLessThan(80);
    }
    expect(slices).toBeGreaterThan(5);
    expect(staged.generated).toBe(true);
    expect([...staged.blocks]).toEqual([...full.blocks]);
    expect([...staged.surfaceHeights]).toEqual([...full.surfaceHeights]);
    expect([...staged.biomeCodes]).toEqual([...full.biomeCodes]);
    expect(staged.occupancyTop).toBe(full.occupancyTop);
  });

  it('keeps an in-progress chunk off the world map until the job commits', () => {
    const world = new VoxelWorld('stage-world');
    let t = 0;
    const now = () => {
      t += 1;
      return t;
    };
    const first = world.continueGeneration(3, 1, 2, { maxColumns: 16, now });
    expect(first.done).toBe(false);
    expect(first.advanced).toBe(true);
    expect(world.getChunk(3, 1, false)).toBeUndefined();
    expect(world.pendingGenerationJobs).toBe(1);

    let guard = 0;
    let result = first;
    while (!result.done && guard < 80) {
      result = world.continueGeneration(3, 1, 2, { maxColumns: 16, now });
      guard += 1;
    }
    expect(result.done).toBe(true);
    expect(world.getChunk(3, 1, false)?.generated).toBe(true);
    expect(world.pendingGenerationJobs).toBe(0);

    const control = new VoxelWorld('stage-world');
    const expected = control.getChunk(3, 1)!;
    const got = world.getChunk(3, 1, false)!;
    expect([...got.blocks]).toEqual([...expected.blocks]);
  });
});

it('keeps network metadata and live edits ordered without completing a distant generation job', () => {
  const world = new VoxelWorld('network-stage');
  world.setViewCenter(0, 0, 4);
  let t = 0;
  world.continueGeneration(-3, 0, 1, { now: () => ++t });
  const sign = { x: -47, y: 100, z: 2 };
  const furnace = { x: -46, y: 100, z: 2 };
  applyNetworkBlockChanges(world, [
    { ...sign, blockId: BlockId.OakSign, state: { facing: 'west' } },
    { ...furnace, blockId: BlockId.Furnace },
  ]);
  applyNetworkChunkMetadata(world, {
    type: 'chunk_data', cx: -3, cz: 0, modifications: {},
    furnacesLit: [{ ...furnace, burning: true }],
    signs: { '-47,100,2': ['first', '', '', ''] },
  });
  expect(world.getChunk(-3, 0, false)).toBeUndefined();
  expect(world.pendingGenerationJobs).toBe(1);
  expect(world.setSignText(-47, 100, 2, ['second', '', '', ''], true)).toBe(true);
  world.applyFurnaceLit(-46, 100, 2, false);
  while (!world.continueGeneration(-3, 0, 2, { now: () => ++t }).done) { /* drain slices */ }
  expect(world.getBlock(-47, 100, 2, false)).toBe(BlockId.OakSign);
  expect(world.getBlockState(-47, 100, 2)?.facing).toBe('west');
  expect(world.signText(-47, 100, 2)?.[0]).toBe('second');
  expect(world.getBlock(-46, 100, 2, false)).toBe(BlockId.Furnace);
  expect(world.isFurnaceBurning(-46, 100, 2)).toBe(false);
  applyNetworkBlockChanges(world, [{ x: 0, y: 100, z: 0, blockId: BlockId.Stone }]);
  expect(world.getBlock(0, 100, 0, false)).toBe(BlockId.Stone);
});
