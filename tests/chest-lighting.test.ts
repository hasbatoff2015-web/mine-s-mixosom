import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BlockId } from '../src/blocks';
import { CHUNK_SIZE, floorDiv, positiveMod } from '../src/core/constants';
import { daylightFactor } from '../src/gameplay/daylight';
import { ChestRenderer } from '../src/rendering/ChestRenderer';
import {
  CHEST_TEXTURE_KEY,
  EVENT_CHEST_TEXTURE_KEY,
  PORTAL_CHEST_TEXTURE_KEY,
} from '../src/rendering/chestModel';
import { setWorldDaylight } from '../src/rendering/worldLighting';
import { recomputeChunkSky, seedChunkBlockLight } from '../src/world/LightEngine';
import { VoxelWorld } from '../src/world/World';

function writeBlock(world: VoxelWorld, x: number, y: number, z: number, block: BlockId): void {
  const chunk = world.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE))!;
  chunk.set(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE), block);
}

function unlitSurface(world: VoxelWorld): void {
  world.deferredLighting = true;
  const chunk = world.getChunk(0, 0)!;
  chunk.blocks.fill(BlockId.Air);
  for (let x = 4; x <= 10; x += 1) {
    for (let z = 4; z <= 10; z += 1) writeBlock(world, x, 40, z, BlockId.GrassBlock);
  }
}

function lightSurface(world: VoxelWorld): void {
  const chunk = world.getChunk(0, 0)!;
  recomputeChunkSky(world, chunk);
  seedChunkBlockLight(world, chunk);
}

function chestRoot(renderer: ChestRenderer, key: string): THREE.Object3D {
  const root = renderer.group.children.find((child) => child.name === `chest:${key}`);
  if (!root) throw new Error(`missing chest ${key}`);
  return root;
}

function luminance(root: THREE.Object3D): number {
  const light = root.userData.entityLight as THREE.Vector3 | undefined;
  expect(light).toBeInstanceOf(THREE.Vector3);
  return ((light as THREE.Vector3).x + (light as THREE.Vector3).y + (light as THREE.Vector3).z) / 3;
}

describe('chest entity light', () => {
  afterEach(() => {
    setWorldDaylight(1);
  });

  it('writes sampled light on the chest root instead of leaving the uniform at identity', () => {
    const world = new VoxelWorld('chest-light-unlit');
    unlitSurface(world);
    const renderer = new ChestRenderer();
    renderer.sync([{ x: 6, y: 41, z: 6, facing: 'north' }], 0.05, world);
    const root = chestRoot(renderer, '6,41,6');
    const light = root.userData.entityLight as THREE.Vector3;
    expect(light).toBeInstanceOf(THREE.Vector3);
    expect(light.x).not.toBe(1);
    expect(light.y).not.toBe(1);
    expect(light.z).not.toBe(1);
    expect(luminance(root)).toBeLessThan(0.25);
    expect(root.children[0]?.userData.entityLight).toBeUndefined();
    renderer.dispose();
  });

  it('brightens a surface chest after the chunk is lit and darkens it at night', () => {
    const world = new VoxelWorld('chest-light-day-night');
    unlitSurface(world);
    const renderer = new ChestRenderer();
    renderer.sync([{ x: 6, y: 41, z: 6 }], 0.05, world);
    expect(luminance(chestRoot(renderer, '6,41,6'))).toBeLessThan(0.25);

    lightSurface(world);
    setWorldDaylight(1);
    renderer.sync([{ x: 6, y: 41, z: 6 }], 0.05, world);
    const day = luminance(chestRoot(renderer, '6,41,6'));

    setWorldDaylight(daylightFactor(18_000));
    renderer.sync([{ x: 6, y: 41, z: 6 }], 0.05, world);
    const night = luminance(chestRoot(renderer, '6,41,6'));

    expect(day).toBeGreaterThan(0.7);
    expect(night).toBeGreaterThan(0.08);
    expect(night).toBeLessThan(day * 0.5);
    renderer.dispose();
  });

  it('samples normal, portal, and event chests on the same path', () => {
    const world = new VoxelWorld('chest-light-kinds');
    unlitSurface(world);
    lightSurface(world);
    const renderer = new ChestRenderer();
    const cells = [
      { x: 5, y: 41, z: 6, textureKey: CHEST_TEXTURE_KEY },
      { x: 7, y: 41, z: 6, textureKey: PORTAL_CHEST_TEXTURE_KEY },
      { x: 9, y: 41, z: 6, textureKey: EVENT_CHEST_TEXTURE_KEY },
    ] as const;
    renderer.sync(cells, 0.05, world);
    const lights = cells.map((cell) => chestRoot(renderer, `${cell.x},41,6`).userData.entityLight as THREE.Vector3);
    for (const light of lights) {
      expect(light).toBeInstanceOf(THREE.Vector3);
      expect((light.x + light.y + light.z) / 3).toBeGreaterThan(0.7);
    }
    expect(lights[0]).not.toBe(lights[1]);
    expect(lights[1]).not.toBe(lights[2]);
    renderer.dispose();
  });

  it('uses block light in a sealed pocket and leaves a separate pocket dark', () => {
    const world = new VoxelWorld('chest-light-block');
    world.deferredLighting = true;
    const chunk = world.getChunk(0, 0)!;
    chunk.blocks.fill(BlockId.Stone);
    writeBlock(world, 4, 10, 4, BlockId.Air);
    writeBlock(world, 5, 10, 4, BlockId.Glowstone);
    writeBlock(world, 12, 10, 12, BlockId.Air);
    recomputeChunkSky(world, chunk);
    seedChunkBlockLight(world, chunk);

    const renderer = new ChestRenderer();
    renderer.sync([
      { x: 4, y: 10, z: 4, textureKey: CHEST_TEXTURE_KEY },
      { x: 12, y: 10, z: 12, textureKey: PORTAL_CHEST_TEXTURE_KEY },
    ], 0.05, world);
    const lit = luminance(chestRoot(renderer, '4,10,4'));
    const dark = luminance(chestRoot(renderer, '12,10,12'));
    expect(lit).toBeGreaterThan(dark + 0.2);
    expect(dark).toBeLessThan(0.25);
    renderer.dispose();
  });
});
