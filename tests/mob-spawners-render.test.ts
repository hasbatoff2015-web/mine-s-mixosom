import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { createMobModel } from '../src/entities/mobModels';
import { VoxelVisualFactory } from '../src/entities/voxelVisuals';
import { ChunkMesher } from '../src/rendering/ChunkMesher';
import { MobSpawnerRenderer } from '../src/rendering/MobSpawnerRenderer';
import {
  SPAWNER_HELD_PREVIEW_MAX_HEIGHT,
  SPAWNER_PREVIEW_MAX_HEIGHT,
  fitSpawnerPreview,
} from '../src/rendering/mobSpawnerGeometry';
import type { TextureAtlas } from '../src/rendering/TextureAtlas';
import { Chunk } from '../src/world/Chunk';
import { VoxelWorld } from '../src/world/World';

const atlasStub = {
  tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }),
} as unknown as TextureAtlas;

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
    renderer.sync([{ x: 2, y: 10, z: 3, block: BlockId.ZombieSpawner, delayTicks: 400, delaySpan: 400 }], 0.05);
    expect(renderer.instanceCount).toBe(1);
    renderer.sync([{ x: 2, y: 10, z: 3, block: BlockId.SpiderSpawner, delayTicks: 10, delaySpan: 400 }], 0.05);
    expect(renderer.instanceCount).toBe(1);
    renderer.sync([], 0.05);
    expect(renderer.instanceCount).toBe(0);
    renderer.dispose();
    expect(renderer.instanceCount).toBe(0);
  });

  it('fits thin humanoid previews to a readable cage height', () => {
    const visuals = new VoxelVisualFactory();
    for (const kind of ['zombie', 'skeleton', 'nether_skeleton'] as const) {
      const model = createMobModel(visuals, kind);
      const root = model.root as unknown as THREE.Object3D;
      fitSpawnerPreview(root, SPAWNER_HELD_PREVIEW_MAX_HEIGHT, 0.56);
      root.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      expect(size.y, kind).toBeGreaterThan(0.50);
      expect(size.y, kind).toBeLessThanOrEqual(SPAWNER_HELD_PREVIEW_MAX_HEIGHT + 1e-4);
      fitSpawnerPreview(root, SPAWNER_PREVIEW_MAX_HEIGHT, 0.50);
      root.updateMatrixWorld(true);
      const worldSize = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      expect(worldSize.y, kind).toBeGreaterThan(0.42);
    }
    visuals.dispose();
  });
});
