import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks/types';
import { ChunkMesher } from '../src/rendering/ChunkMesher';
import { selectionBoxesForBlock } from '../src/rendering/specialBlockGeometry';
import type { TextureAtlas } from '../src/rendering/TextureAtlas';
import { ENCHANTING_TABLE_HEIGHT, selectionLocalBoxes } from '../src/world/blockGeometry';
import { blockCollisionBoxes } from '../src/world/collision';
import { VoxelWorld } from '../src/world/World';

const atlasStub = {
  tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }),
} as unknown as TextureAtlas;

interface FaceSample {
  readonly normal: readonly [number, number, number];
  readonly positions: Array<readonly [number, number, number]>;
  readonly uvs: Array<readonly [number, number]>;
}

function facesOf(geometry: { getAttribute(name: string): { getX(i: number): number; getY(i: number): number; getZ(i: number): number; count: number } }): FaceSample[] {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const faces: FaceSample[] = [];
  for (let index = 0; index < position.count; index += 4) {
    const positions = [];
    const uvs = [];
    for (let corner = 0; corner < 4; corner += 1) {
      positions.push([position.getX(index + corner), position.getY(index + corner), position.getZ(index + corner)] as const);
      uvs.push([uv.getX(index + corner), uv.getY(index + corner)] as const);
    }
    faces.push({
      normal: [normal.getX(index), normal.getY(index), normal.getZ(index)] as const,
      positions,
      uvs,
    });
  }
  return faces;
}

function near(value: number, expected: number): boolean {
  return Math.abs(value - expected) < 1e-4;
}

function clearCell(world: VoxelWorld, x: number, y: number, z: number): void {
  for (let dy = -1; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) world.setBlock(x + dx, y + dy, z + dz, BlockId.Air);
    }
  }
}

describe('enchanting table world geometry', () => {
  it('builds a 12/16 block and crops the side texture to the painted rows', () => {
    const world = new VoxelWorld('enchant-table-shape');
    const x = 4;
    const y = 30;
    const z = 4;
    clearCell(world, x, y, z);
    world.setBlock(x, y, z, BlockId.EnchantingTable);
    const meshed = new ChunkMesher(atlasStub).build(world.getChunk(0, 0)!, world);
    const faces = facesOf(meshed.opaque);
    const table = faces.filter((face) => face.positions.every((corner) =>
      corner[0] >= x - 1e-4 && corner[0] <= x + 1 + 1e-4
      && corner[2] >= z - 1e-4 && corner[2] <= z + 1 + 1e-4
      && corner[1] >= y - 1e-4 && corner[1] <= y + ENCHANTING_TABLE_HEIGHT + 1e-4));
    const top = table.find((face) => face.normal[1] > 0.5);
    const bottom = table.find((face) => face.normal[1] < -0.5);
    const sides = table.filter((face) => Math.abs(face.normal[1]) < 0.5);
    expect(top).toBeTruthy();
    expect(bottom).toBeTruthy();
    expect(sides).toHaveLength(4);
    expect(top!.positions.every((corner) => near(corner[1], y + ENCHANTING_TABLE_HEIGHT))).toBe(true);
    expect(bottom!.positions.every((corner) => near(corner[1], y))).toBe(true);
    for (const side of sides) {
      const ys = side.positions.map((corner) => corner[1]);
      expect(Math.min(...ys)).toBeCloseTo(y);
      expect(Math.max(...ys)).toBeCloseTo(y + ENCHANTING_TABLE_HEIGHT);
      const vs = side.uvs.map((corner) => corner[1]);
      expect(Math.min(...vs)).toBeCloseTo(0);
      expect(Math.max(...vs)).toBeCloseTo(ENCHANTING_TABLE_HEIGHT);
    }
    const topVs = top!.uvs.map((corner) => corner[1]);
    expect(Math.min(...topVs)).toBeCloseTo(0);
    expect(Math.max(...topVs)).toBeCloseTo(1);
    meshed.opaque.dispose();
  });

  it('keeps the strip above a neighbouring table and hides the shared wall', () => {
    const world = new VoxelWorld('enchant-table-cull');
    const x = 6;
    const y = 28;
    const z = 6;
    clearCell(world, x, y, z);
    world.setBlock(x, y - 1, z, BlockId.Stone);
    world.setBlock(x, y, z, BlockId.EnchantingTable);
    world.setBlock(x + 1, y, z, BlockId.Stone);
    world.setBlock(x - 1, y, z, BlockId.EnchantingTable);
    world.setBlock(x, y + 1, z, BlockId.Stone);
    const faces = facesOf(new ChunkMesher(atlasStub).build(world.getChunk(0, 0)!, world).opaque);
    const eastStrip = faces.filter((face) => face.normal[0] < -0.5
      && face.positions.every((corner) => near(corner[0], x + 1)
        && corner[2] >= z - 1e-4 && corner[2] <= z + 1 + 1e-4
        && corner[1] >= y - 1e-4 && corner[1] <= y + 1 + 1e-4));
    expect(eastStrip).toHaveLength(1);
    const ys = eastStrip[0]!.positions.map((corner) => corner[1] - y);
    expect(Math.min(...ys)).toBeCloseTo(ENCHANTING_TABLE_HEIGHT);
    expect(Math.max(...ys)).toBeCloseTo(1);
    const shared = faces.filter((face) => Math.abs(face.normal[0]) > 0.5
      && face.positions.every((corner) => near(corner[0], x)
        && corner[2] >= z - 1e-4 && corner[2] <= z + 1 + 1e-4
        && corner[1] >= y - 1e-4 && corner[1] <= y + ENCHANTING_TABLE_HEIGHT + 1e-4));
    expect(shared).toHaveLength(0);
    const aboveBottom = faces.filter((face) => face.normal[1] < -0.5
      && face.positions.every((corner) => near(corner[1], y + 1)
        && corner[0] >= x - 1e-4 && corner[0] <= x + 1 + 1e-4
        && corner[2] >= z - 1e-4 && corner[2] <= z + 1 + 1e-4));
    expect(aboveBottom.length).toBeGreaterThan(0);
    const tableBottom = faces.filter((face) => face.normal[1] < -0.5
      && face.positions.every((corner) => near(corner[1], y)
        && corner[0] >= x - 1e-4 && corner[0] <= x + 1 + 1e-4
        && corner[2] >= z - 1e-4 && corner[2] <= z + 1 + 1e-4));
    expect(tableBottom).toHaveLength(0);
  });

  it('uses the same 12/16 box for collision and selection', () => {
    const world = new VoxelWorld('enchant-table-hit');
    world.setBlock(3, 20, 3, BlockId.EnchantingTable);
    expect(blockCollisionBoxes(world, 3, 20, 3)).toEqual([{
      minX: 3, minY: 20, minZ: 3, maxX: 4, maxY: 20 + ENCHANTING_TABLE_HEIGHT, maxZ: 4,
    }]);
    expect(selectionLocalBoxes(BlockId.EnchantingTable, undefined)).toEqual([{
      minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: ENCHANTING_TABLE_HEIGHT, maxZ: 1,
    }]);
    const outline = selectionBoxesForBlock({ renderShape: 'enchanting_table' }, undefined, 3, 20, 3)[0]!;
    expect(outline.center[1] + outline.size[1] / 2).toBeCloseTo(20 + ENCHANTING_TABLE_HEIGHT);
    expect(selectionLocalBoxes(BlockId.Stone, undefined)).toEqual([{
      minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1,
    }]);
  });
});
