import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { ChunkMesher, disposeMeshedChunk } from '../src/rendering/ChunkMesher';
import type { TextureAtlas } from '../src/rendering/TextureAtlas';
import { Chunk } from '../src/world/Chunk';
import { VoxelWorld } from '../src/world/World';

const atlas = {
  tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }),
} as unknown as TextureAtlas;

describe('farming chunk rendering', () => {
  it.each([1, 2, 3, 6])('keeps %i cane cells continuous in the vegetation batch at a chunk corner', (height) => {
    const world = new VoxelWorld('cane-joints');
    const chunk = new Chunk(-1, 0);
    world.chunks.set('-1,0', chunk);
    const mesher = new ChunkMesher(atlas);
    for (let y = 63; y < 63 + height; y++) {
      chunk.set(15, y, 0, BlockId.SugarCane);
      chunk.skyLight[Chunk.index(15, y, 0)] = y - 60;
      chunk.blockLight[Chunk.index(15, y, 0)] = 75 - y;
    }
    const result = mesher.build(chunk, world);
    const mesh = result.vegetation;
    expect(mesh.groups).toHaveLength(0);
    expect(result.opaque.getAttribute('position').count).toBe(0);
    expect(result.faces).toBe(height * 4); // original cross-plant triangle budget
    expect(mesh.index?.count).toBe(result.faces * 6);
    const pos = mesh.getAttribute('position');
    const uv = mesh.getAttribute('uv');
    expect(pos.count).toBe(height * 8);
    for (let i = 0; i < pos.count; i += 4) {
      const indices = Array.from(mesh.index!.array.slice(i * 3, i * 3 + 12), index => index - i);
      expect(indices).toEqual([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
    }
    // Distinct centres and a wide angle keep the second pair visible edge-on.
    const dx = (i: number) => pos.getX(i + 1) - pos.getX(i);
    const dz = (i: number) => pos.getZ(i + 1) - pos.getZ(i);
    expect(Math.abs(dx(0) * dz(4) - dz(0) * dx(4))).toBeGreaterThan(0.8);
    expect(pos.getZ(0) + pos.getZ(1)).not.toBe(pos.getZ(4) + pos.getZ(5));
    mesh.computeBoundingBox();
    expect(mesh.boundingBox!.min.y).toBe(63);
    expect(mesh.boundingBox!.max.y).toBe(63 + height);
    expect(mesh.boundingBox!.min.x).toBeGreaterThan(-1);
    expect(mesh.boundingBox!.max.x).toBeLessThan(0);
    expect(mesh.boundingBox!.min.z).toBeGreaterThan(0);
    expect(mesh.boundingBox!.max.z).toBeLessThan(1);
    // Both planes must meet at the same positions, U and light on every seam.
    for (let y = 64; y < 63 + height; y++) {
      const sides: string[][] = [[], []];
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) !== y) continue;
        const v = uv.getY(i);
        const point = [pos.getX(i), pos.getZ(i), uv.getX(i),
          mesh.getAttribute('skyLight').getX(i), mesh.getAttribute('blockLight').getX(i)];
        sides[v]!.push(point.join(','));
      }
      expect(new Set(sides[0]).size).toBe(4);
      expect(sides[0]!.sort()).toEqual(sides[1]!.sort());
    }
    expect(world.chunks.size).toBe(1);
    disposeMeshedChunk(result);
  });

  it('rebuilds the tip below a section boundary on extension and removal', () => {
    const world = new VoxelWorld('cane-remesh');
    const chunk = new Chunk(0, 0);
    world.chunks.set('0,0', chunk);
    const mesher = new ChunkMesher(atlas);
    chunk.set(0, 63, 15, BlockId.SugarCane);
    for (const next of [BlockId.SugarCane, BlockId.Air]) {
      chunk.dirty = false;
      world.acknowledgeMeshed(chunk);
      expect(world.setBlock(0, 64, 15, next)).toBe(true);
      expect(chunk.dirty).toBe(true);
      expect(chunk.meshSectionRange()).toMatchObject({ minSection: 3, maxSection: 4 });
      const lower = mesher.build(chunk, world, { minY: 48, maxY: 63 });
      const upper = mesher.build(chunk, world, { minY: 64, maxY: 79 });
      expect([lower.faces, upper.faces]).toEqual(next === BlockId.Air ? [4, 0] : [4, 4]);
      const pos = lower.vegetation.getAttribute('position');
      const heights = Array.from({ length: pos.count }, (_, i) => pos.getY(i)).filter(y => y > 63);
      expect(heights.sort()).toEqual(next === BlockId.Air ? [63.875, 63.875, 64, 64] : [64, 64, 64, 64]);
      disposeMeshedChunk(lower);
      disposeMeshedChunk(upper);
    }
  });

  it.each([BlockId.MelonStem, BlockId.PumpkinStem])('roots stem %i at soil and reaches its fruit across chunks', (stem) => {
    const world = new VoxelWorld('stem-attachment');
    const chunk = new Chunk(0, 0);
    const neighbor = new Chunk(1, 0);
    world.chunks.set('0,0', chunk);
    world.chunks.set('1,0', neighbor);
    chunk.set(15, 40, 0, BlockId.Farmland);
    chunk.set(15, 41, 0, stem);
    const mesher = new ChunkMesher(atlas, (x, y, z) => world.getBlockState(x, y, z));
    let previous = 0;
    for (let age = 0; age <= 7; age++) {
      world.replaceBlockState(15, 41, 0, { age });
      const result = mesher.build(chunk, world);
      result.vegetation.computeBoundingBox();
      const bounds = result.vegetation.boundingBox!;
      expect(bounds.min.y).toBe(40 + 15 / 16);
      expect(bounds.max.y).toBeGreaterThan(previous);
      previous = bounds.max.y;
      disposeMeshedChunk(result);
    }
    neighbor.set(0, 41, 0, stem === BlockId.MelonStem ? BlockId.Melon : BlockId.Pumpkin);
    const attached = mesher.build(chunk, world);
    attached.vegetation.computeBoundingBox();
    expect(attached.vegetation.boundingBox!.min.y).toBe(40 + 15 / 16);
    expect(attached.vegetation.boundingBox!.max.x).toBe(16);
    disposeMeshedChunk(attached);
  });

  it('batches hundreds of crop cells into one vegetation BufferGeometry', () => {
    const world = new VoxelWorld('farming-render-batch');
    const chunk = new Chunk(0, 0);
    world.chunks.set('0,0', chunk);
    for (let z = 0; z < 16; z += 1) for (let x = 0; x < 16; x += 1) {
      chunk.set(x, 40, z, BlockId.WheatCrop);
      world.replaceBlockState(x, 40, z, { age: (x + z) % 8 });
    }
    const mesher = new ChunkMesher(atlas, (x, y, z) => world.getBlockState(x, y, z));
    const result = mesher.build(chunk, world);
    expect(result.vegetation.getAttribute('position').count).toBe(256 * 2 * 4);
    expect(result.vegetation.getIndex()!.count).toBe(256 * 4 * 6);
    expect(result.faces).toBe(256 * 4);
    expect(result.vegetation.groups).toHaveLength(0);
    disposeMeshedChunk(result);
  });

  it('renders wet/dry farmland in chunk geometry at 15/16 height', () => {
    const world = new VoxelWorld('farming-render-farmland');
    const chunk = new Chunk(0, 0);
    world.chunks.set('0,0', chunk);
    chunk.set(4, 40, 4, BlockId.Farmland);
    world.replaceBlockState(4, 40, 4, { hydrated: true });
    const result = new ChunkMesher(atlas, (x, y, z) => world.getBlockState(x, y, z)).build(chunk, world);
    const positions = result.opaque.getAttribute('position');
    let maxY = -Infinity;
    for (let index = 0; index < positions.count; index += 1) maxY = Math.max(maxY, positions.getY(index));
    expect(maxY).toBe(40 + 15 / 16);
    disposeMeshedChunk(result);
  });
});
