import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId, chestFacingFromYaw, doorFacingFromYaw, furnaceFacingFromYaw, getBlockDefinition } from '../src/blocks';
import { CHUNK_SIZE, floorDiv, positiveMod } from '../src/core/constants';
import { itemHeldMeshKind, itemIconDescriptor } from '../src/items';
import { ChunkMesher } from '../src/rendering/ChunkMesher';
import {
  CHEST_TEXTURE_KEY,
  EVENT_CHEST_TEXTURE_KEY,
  PORTAL_CHEST_TEXTURE_KEY,
  chestLatchWorldNormal,
  chestLidAngle,
  chestLidFrontTopY,
  chestLidIncludesInteriorFace,
  chestYaw,
  createChestLidGeometry,
  createClosedChestGeometry,
  defaultChestFacing,
  isChestEntityTextureKey,
  stepChestOpenProgress,
} from '../src/rendering/chestModel';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import { ChestRenderer } from '../src/rendering/ChestRenderer';
import type { TextureAtlas } from '../src/rendering/TextureAtlas';
import { VoxelWorld } from '../src/world/World';
import { blockCollisionBoxes } from '../src/world/collision';
import { createItemStack } from '../src/inventory';
import { Inventory } from '../src/inventory';
import { shiftMoveStack, showsCreativeCatalog } from '../src/ui/containerInteractions';

const atlasStub = {
  tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }),
} as unknown as TextureAtlas;

function writeBlock(world: VoxelWorld, x: number, y: number, z: number, block: BlockId): void {
  const chunk = world.getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE))!;
  chunk.set(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE), block);
}

describe('chest world model', () => {
  it('is not an oak full cube and uses the entity chest texture', () => {
    expect(getBlockDefinition(BlockId.Chest).renderShape).toBe('chest');
    expect(getBlockDefinition(BlockId.Chest).renderShape).not.toBe('cube');
    expect(getBlockDefinition(BlockId.Chest).textures.all).not.toBe('block/oak_planks');
    expect(CHEST_TEXTURE_KEY).toBe('entity/chest/normal');
    expect(isChestEntityTextureKey(CHEST_TEXTURE_KEY)).toBe(true);
    expect(itemHeldMeshKind('chest')).toBe('special_model');
    expect(itemIconDescriptor('chest')).toEqual({ kind: 'special_preview', category: 'chest' });
  });

  it('does not emit chunk cube faces for a placed chest', () => {
    const world = new VoxelWorld('chest-mesh');
    const chunk = world.getChunk(0, 0)!;
    chunk.blocks.fill(BlockId.Air);
    writeBlock(world, 3, 10, 4, BlockId.Chest);
    const meshed = new ChunkMesher(atlasStub).build(chunk, world);
    expect(meshed.chests).toEqual([{ x: 3, y: 10, z: 4 }]);
    expect(meshed.faces).toBe(0);
    meshed.opaque.dispose();
    meshed.cutout.dispose();
    meshed.vegetation.dispose();
    meshed.translucent.dispose();
    meshed.water.dispose();
    meshed.fire.dispose();
  });

  it('faces the player lock-forward and defaults legacy chests to north', () => {
    expect(defaultChestFacing(undefined)).toBe('north');
    expect(doorFacingFromYaw(0)).toBe('north');
    expect(chestFacingFromYaw(0)).toBe('south');
    expect(furnaceFacingFromYaw(0)).toBe('south');
    expect(chestFacingFromYaw(0)).not.toBe(doorFacingFromYaw(0));
    expect(chestYaw('east')).toBeCloseTo(-Math.PI / 2, 8);
    expect(chestYaw('south')).toBeCloseTo(Math.PI, 8);
    expect(chestLatchWorldNormal('north')[0]).toBeCloseTo(0, 8);
    expect(chestLatchWorldNormal('north')[2]).toBeCloseTo(-1, 8);
    expect(chestLatchWorldNormal('south')[2]).toBeCloseTo(1, 8);
    expect(chestLatchWorldNormal('west')[0]).toBeCloseTo(-1, 8);
    expect(chestLatchWorldNormal('east')[0]).toBeCloseTo(1, 8);
  });

  it('opens the lid up around the rear hinge, not down', () => {
    expect(chestLidAngle(0)).toBe(0);
    expect(chestLidAngle(1)).toBeCloseTo(Math.PI / 2, 8);
    expect(chestLidFrontTopY(1)).toBeGreaterThan(chestLidFrontTopY(0));
    const lid = createChestLidGeometry();
    expect(chestLidIncludesInteriorFace(lid)).toBe(true);
    expect(lid.getIndex()!.count).toBeGreaterThan(36);
    lid.dispose();
  });

  it.each([
    ['chest', CHEST_TEXTURE_KEY],
    ['portal_chest', PORTAL_CHEST_TEXTURE_KEY],
    ['event_chest', EVENT_CHEST_TEXTURE_KEY],
  ])('shares the %s panels across held, preview and both world meshes', (id, textureKey) => {
    const renderer = new ChestRenderer();
    const cells = [{ x: 0, y: 0, z: 0, textureKey }, { x: 1, y: 0, z: 0, textureKey }];
    renderer.sync(cells, 0);
    const factory = new ItemVisualFactory();
    const held = (factory.createItemModel(id).children[0] as THREE.Mesh).geometry;
    expect(held.userData.textureKey).toBe(textureKey);
    const root = renderer.group.children[0]!;
    const parts = root.children as THREE.Mesh[];
    expect(parts).toHaveLength(2);
    const positions: number[] = [];
    const uvs: number[] = [];
    for (const [index, mesh] of parts.entries()) {
      expect(mesh.geometry).toBe((renderer.group.children[1]!.children[index] as THREE.Mesh).geometry);
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        positions.push(p.getX(i) + mesh.position.x, p.getY(i) + mesh.position.y - 0.5, p.getZ(i) + mesh.position.z);
      }
      uvs.push(...mesh.geometry.getAttribute('uv').array);
    }
    expect(positions).toEqual(Array.from(held.getAttribute('position').array));
    expect(uvs).toEqual(Array.from(held.getAttribute('uv').array));

    // Every texel covered by each rectangular island must be painted, including trim.
    const sheet = PNG.sync.read(readFileSync(`public/textures/${textureKey}.png`));
    for (let i = 0; i < uvs.length; i += 8) {
      const left = uvs[i]! * sheet.width, right = uvs[i + 4]! * sheet.width;
      const top = (1 - uvs[i + 5]!) * sheet.height, bottom = (1 - uvs[i + 1]!) * sheet.height;
      expect(right).toBeGreaterThan(left);
      expect(bottom).toBeGreaterThan(top);
      for (let x = left; x < right; x++) for (let y = top; y < bottom; y++) {
        if (sheet.data[(y * sheet.width + x) * 4 + 3] !== 255) throw new Error(`${textureKey} empty at ${x},${y}`);
      }
    }

    renderer.group.updateMatrixWorld(true);
    const lidY = (x: number, z: number) => new THREE.Raycaster(
      new THREE.Vector3(x / 16, 2, z / 16), new THREE.Vector3(0, -1, 0),
    ).intersectObject(root)[0]!.point.y * 16;
    const profile = [lidY(1.5, 1.5), lidY(2.5, 2.5), lidY(8, 8)];
    if (id === 'chest') expect(profile).toEqual([14, 14, 14]);
    if (id === 'portal_chest') expect(profile).toEqual([14, 14, 13]);
    if (id === 'event_chest') expect(profile).toEqual([12, 13, 14]);

    const lid = parts[1]!;
    const seam = id === 'chest' ? 13 : 9;
    const body = new THREE.Box3().setFromObject(parts[0]!);
    expect(body.max.y).toBe(seam / 16);
    expect(body.min.x).toBe((id === 'portal_chest' ? 0.5 : 1) / 16);
    expect(lid.position.y).toBe(body.max.y);
    const underside = new THREE.Raycaster(
      new THREE.Vector3(0.5, 0.4, 0.5), new THREE.Vector3(0, 1, 0),
    ).intersectObject(lid)[0]!.point.y;
    expect(underside).toBeGreaterThan(body.max.y);
    expect(underside - body.max.y).toBeLessThan(1 / 512);
    if (id === 'chest') expect(new THREE.Box3().setFromObject(lid).min.y).toBe(10 / 16);

    renderer.setOpenTarget('0,0,0');
    renderer.sync(cells, 5);
    renderer.group.updateMatrixWorld(true);
    expect(lidY(8, 8)).toBeCloseTo(1.5);
    const top = new THREE.Box3().setFromObject(lid).max.y;
    expect(top).toBeCloseTo((seam + 15) / 16);
    renderer.dispose();
    factory.dispose();
  });

  it('interpolates lid progress without teleporting and keeps animation FPS-independent', () => {
    expect(chestLidAngle(0)).toBe(0);
    expect(chestLidAngle(1)).toBeCloseTo(Math.PI / 2, 8);
    const slow = stepChestOpenProgress(0, 1, 0.05);
    const fast = stepChestOpenProgress(0, 1, 0.2);
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(1);
    expect(fast).toBeGreaterThan(slow);
    expect(stepChestOpenProgress(1, 1, 1)).toBe(1);
  });

  it('held/icon geometry is a chest model, not a 24-vertex cube', () => {
    const geometry = createClosedChestGeometry();
    expect(geometry.userData.chestModel).toBe(true);
    expect(geometry.getAttribute('position').count).toBeGreaterThan(24);
    geometry.dispose();
    const factory = new ItemVisualFactory();
    const model = factory.createItemModel('chest');
    expect(model.userData.heldMeshKind).toBe('special_model');
    expect((model.children[0] as { name: string }).name).toContain(':special');
    factory.dispose();
  });

  it('keeps 27-slot contents through save restore and uses inset collision', () => {
    const world = new VoxelWorld('chest-save');
    world.getChest(2, 8, -4).slots[3] = createItemStack('diamond', 7);
    const restored = new VoxelWorld('chest-save');
    restored.restore({
      timeOfDay: 1000,
      modifications: {},
      chests: Object.fromEntries(world.chests),
      furnaces: {},
    });
    expect(restored.getChest(2, 8, -4).slots).toHaveLength(27);
    expect(restored.getChest(2, 8, -4).slots[3]).toEqual(createItemStack('diamond', 7));
    const box = blockCollisionBoxes({
      getBlock: () => BlockId.Chest,
      getBlockState: () => undefined,
    }, 0, 0, 0)[0]!;
    expect(box.minX).toBeCloseTo(1 / 16, 8);
    expect(box.maxY).toBeCloseTo(14 / 16, 8);
  });

  it('does not mount the Creative catalog inside a chest screen', () => {
    expect(showsCreativeCatalog('chest', 'creative')).toBe(false);
    expect(showsCreativeCatalog('portal-chest', 'creative')).toBe(false);
    expect(showsCreativeCatalog('furnace', 'creative')).toBe(false);
    expect(showsCreativeCatalog('crafting-table', 'creative')).toBe(false);
    expect(showsCreativeCatalog('inventory', 'creative')).toBe(true);
    expect(showsCreativeCatalog('inventory', 'survival')).toBe(false);
  });

  it('shift-transfers between chest and inventory without duplicating', () => {
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack('cobblestone', 7));
    const chest = Array.from({ length: 27 }, () => null as ReturnType<typeof createItemStack> | null);
    const moved = shiftMoveStack(inventory.getSlot(0)!, chest);
    inventory.setSlot(0, moved.remainder);
    expect(inventory.getSlot(0)).toBeNull();
    expect(moved.targets[0]).toEqual(createItemStack('cobblestone', 7));
    const back = shiftMoveStack(moved.targets[0]!, inventory.slots as Array<ReturnType<typeof createItemStack> | null>);
    expect(back.remainder).toBeNull();
  });
});

describe('chest open target', () => {
  it('tracks a single open chest key and clears it on close', () => {
    const renderer = new ChestRenderer();
    renderer.setOpenTarget('1,2,3');
    renderer.sync([
      { x: 1, y: 2, z: 3, facing: 'north' },
      { x: 4, y: 2, z: 3, facing: 'east' },
    ], 0.05);
    expect(renderer.getOpenTarget()).toBe('1,2,3');
    expect(renderer.targetFor('1,2,3')).toBe(1);
    expect(renderer.targetFor('4,2,3')).toBe(0);
    expect(renderer.progressFor('1,2,3')).toBeGreaterThan(0);
    expect(renderer.progressFor('4,2,3')).toBe(0);
    renderer.setOpenTarget(undefined);
    renderer.sync([
      { x: 1, y: 2, z: 3, facing: 'north' },
      { x: 4, y: 2, z: 3, facing: 'east' },
    ], 1);
    expect(renderer.targetFor('1,2,3')).toBe(0);
    expect(renderer.getOpenTarget()).toBeUndefined();
    renderer.dispose();
  });
});
