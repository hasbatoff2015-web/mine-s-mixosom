import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { createMobModel } from '../src/entities/mobModels';
import { VoxelVisualFactory } from '../src/entities/voxelVisuals';
import { ChunkMesher } from '../src/rendering/ChunkMesher';
import { MobSpawnerRenderer, SPAWNER_PARTICLE_CAP } from '../src/rendering/MobSpawnerRenderer';
import {
  MOB_SPAWNER_CUBOIDS,
  SPAWNER_BAR,
  SPAWNER_HELD_PREVIEW_MAX_HEIGHT,
  SPAWNER_HELD_PREVIEW_MAX_WIDTH,
  SPAWNER_PREVIEW_CENTER_Y,
  SPAWNER_PREVIEW_MAX_HEIGHT,
  SPAWNER_PREVIEW_MAX_WIDTH,
  cuboidAabb,
  cuboidOccupies,
  fitSpawnerPreview,
} from '../src/rendering/mobSpawnerGeometry';
import { SPAWNER_MOB_KINDS } from '../src/spawners';
import type { TextureAtlas } from '../src/rendering/TextureAtlas';
import { Chunk } from '../src/world/Chunk';
import { VoxelWorld } from '../src/world/World';
import { blockKey } from '../src/core/constants';

const atlasStub = {
  tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }),
} as unknown as TextureAtlas;

function barsNear(axis: 'x' | 'y' | 'z', face: 0 | 1): number {
  return MOB_SPAWNER_CUBOIDS.filter((part) => {
    const box = cuboidAabb(part);
    if (axis === 'x') return face === 0 ? box.minX < 0.08 : box.maxX > 0.92;
    if (axis === 'y') return face === 0 ? box.minY < 0.08 : box.maxY > 0.92;
    return face === 0 ? box.minZ < 0.08 : box.maxZ > 0.92;
  }).length;
}

describe('mob spawner rendering', () => {
  it('keeps the cage out of the cube mesh and records the cell for the special renderer', () => {
    const world = new VoxelWorld('spawner-mesh');
    world.chunks.set('0,0', new Chunk(0, 0));
    world.setBlock(4, 20, 4, BlockId.Stone);
    const stoneOnly = new ChunkMesher(atlasStub).build(world.getChunk(0, 0)!, world);
    const stoneFaces = stoneOnly.faces;
    world.setBlock(4, 21, 4, BlockId.ZombieSpawner);
    const meshed = new ChunkMesher(atlasStub).build(world.getChunk(0, 0)!, world);
    expect(meshed.spawners).toEqual([{ x: 4, y: 21, z: 4, block: BlockId.ZombieSpawner }]);
    expect(meshed.faces).toBe(stoneFaces);
  });

  it('creates, updates and releases preview instances without leaving leftovers', () => {
    const renderer = new MobSpawnerRenderer();
    renderer.sync([{ x: 2, y: 10, z: 3, block: BlockId.ZombieSpawner }], 0.05);
    expect(renderer.instanceCount).toBe(1);
    renderer.sync([{ x: 2, y: 10, z: 3, block: BlockId.SpiderSpawner }], 0.05);
    expect(renderer.instanceCount).toBe(1);
    renderer.sync([], 0.05);
    expect(renderer.instanceCount).toBe(0);
    renderer.dispose();
    expect(renderer.instanceCount).toBe(0);
  });

  it('builds a thin lattice on all six faces without a solid platform', () => {
    expect(MOB_SPAWNER_CUBOIDS.length).toBeGreaterThan(40);
    for (const part of MOB_SPAWNER_CUBOIDS) {
      const box = cuboidAabb(part);
      expect(box.minX).toBeGreaterThanOrEqual(-1e-6);
      expect(box.minY).toBeGreaterThanOrEqual(-1e-6);
      expect(box.minZ).toBeGreaterThanOrEqual(-1e-6);
      expect(box.maxX).toBeLessThanOrEqual(1 + 1e-6);
      expect(box.maxY).toBeLessThanOrEqual(1 + 1e-6);
      expect(box.maxZ).toBeLessThanOrEqual(1 + 1e-6);
      const thin = [part.size[0], part.size[1], part.size[2]].filter((value) => value <= SPAWNER_BAR + 1e-6);
      expect(thin.length).toBeGreaterThanOrEqual(2);
    }
    expect(MOB_SPAWNER_CUBOIDS.some((part) => part.size[0] > 0.8 && part.size[2] > 0.8 && part.size[1] > 0.08)).toBe(false);
    expect(barsNear('x', 0)).toBeGreaterThan(6);
    expect(barsNear('x', 1)).toBeGreaterThan(6);
    expect(barsNear('y', 0)).toBeGreaterThan(6);
    expect(barsNear('y', 1)).toBeGreaterThan(6);
    expect(barsNear('z', 0)).toBeGreaterThan(6);
    expect(barsNear('z', 1)).toBeGreaterThan(6);
    expect(cuboidOccupies(0.5, 0.5, 0.5)).toBe(false);
    expect(cuboidOccupies(0.5, 0.5, 0.04)).toBe(true);
    expect(cuboidOccupies(0.5, 0.04, 0.5)).toBe(true);
    expect(cuboidOccupies(0.04, 0.5, 0.5)).toBe(true);
    expect(cuboidOccupies(0.5, 0.96, 0.5)).toBe(true);
  });

  it('floats every supported preview in the cage centre without touching the bars', () => {
    const visuals = new VoxelVisualFactory();
    for (const kind of SPAWNER_MOB_KINDS) {
      const model = createMobModel(visuals, kind);
      const root = model.root as unknown as THREE.Object3D;
      fitSpawnerPreview(root, SPAWNER_PREVIEW_MAX_HEIGHT, SPAWNER_PREVIEW_MAX_WIDTH);
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      expect(Math.max(size.x, size.y, size.z), kind).toBeGreaterThan(0.34);
      expect(size.y, kind).toBeLessThanOrEqual(SPAWNER_PREVIEW_MAX_HEIGHT + 1e-4);
      expect(Math.max(size.x, size.z), kind).toBeLessThanOrEqual(SPAWNER_PREVIEW_MAX_WIDTH + 1e-4);
      expect(center.y, kind).toBeCloseTo(SPAWNER_PREVIEW_CENTER_Y, 2);
      expect(box.min.y, kind).toBeGreaterThan(0.12);
      expect(box.max.y, kind).toBeLessThan(0.88);
      expect(box.min.x, kind).toBeGreaterThan(-0.46);
      expect(box.max.x, kind).toBeLessThan(0.46);
      expect(box.min.z, kind).toBeGreaterThan(-0.46);
      expect(box.max.z, kind).toBeLessThan(0.46);
      fitSpawnerPreview(root, SPAWNER_HELD_PREVIEW_MAX_HEIGHT, SPAWNER_HELD_PREVIEW_MAX_WIDTH);
      root.updateMatrixWorld(true);
      const held = new THREE.Box3().setFromObject(root);
      const heldSize = held.getSize(new THREE.Vector3());
      expect(heldSize.y, kind).toBeLessThanOrEqual(SPAWNER_HELD_PREVIEW_MAX_HEIGHT + 1e-4);
      expect(Math.max(heldSize.x, heldSize.z), kind).toBeLessThanOrEqual(SPAWNER_HELD_PREVIEW_MAX_WIDTH + 1e-4);
    }
    visuals.dispose();
  });

  it('keeps flame particles inside the cage volume', () => {
    const renderer = new MobSpawnerRenderer();
    for (let i = 0; i < 24; i += 1) {
      renderer.sync([{ x: 2, y: 10, z: 3, block: BlockId.ZombieSpawner }], 0.05);
    }
    expect(renderer.particleCount).toBeGreaterThanOrEqual(6);
    expect(renderer.particleCountFor(blockKey(2, 10, 3))).toBeGreaterThanOrEqual(6);
    for (const particle of renderer.particleWorldPositions()) {
      expect(particle.x).toBeGreaterThan(2.08);
      expect(particle.x).toBeLessThan(2.92);
      expect(particle.y).toBeGreaterThan(10.08);
      expect(particle.y).toBeLessThan(10.92);
      expect(particle.z).toBeGreaterThan(3.08);
      expect(particle.z).toBeLessThan(3.92);
    }
    const bounds = renderer.previewBounds(blockKey(2, 10, 3));
    expect(bounds).toBeDefined();
    expect(bounds!.min.y).toBeGreaterThan(10.12);
    expect(bounds!.max.y).toBeLessThan(10.88);
    renderer.dispose();
    expect(renderer.particleCount).toBe(0);
  });

  it('shares the particle budget across several cages', () => {
    const renderer = new MobSpawnerRenderer();
    const cells = [
      { x: 2, y: 10, z: 3, block: BlockId.ZombieSpawner },
      { x: 4, y: 10, z: 3, block: BlockId.SkeletonSpawner },
      { x: 6, y: 10, z: 3, block: BlockId.SpiderSpawner },
    ];
    renderer.sync(cells, 0.05);
    expect(renderer.particleCount).toBeLessThanOrEqual(SPAWNER_PARTICLE_CAP);
    for (const cell of cells) {
      expect(renderer.particleCountFor(blockKey(cell.x, cell.y, cell.z)), blockKey(cell.x, cell.y, cell.z)).toBeGreaterThanOrEqual(4);
    }
    renderer.dispose();
  });

  it('keeps a fair particle share when many cages are active', () => {
    const renderer = new MobSpawnerRenderer();
    const cells = Array.from({ length: 16 }, (_, index) => ({
      x: 2 + index * 2,
      y: 10,
      z: 3,
      block: BlockId.ZombieSpawner,
    }));
    renderer.sync(cells, 0.05);
    expect(renderer.particleCount).toBeLessThanOrEqual(SPAWNER_PARTICLE_CAP);
    const counts = cells.map((cell) => renderer.particleCountFor(blockKey(cell.x, cell.y, cell.z)));
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    renderer.dispose();
    expect(renderer.particleCount).toBe(0);
  });
});
