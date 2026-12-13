import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BLOCKS } from '../src/blocks';
import { itemHeldMeshKind, tryGetItemDefinition } from '../src/items';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import type { AtlasTile } from '../src/rendering/TextureAtlas';
import { ENCHANTING_TABLE_BOX, ENCHANTING_TABLE_HEIGHT } from '../src/world/blockGeometry';

const tiles: Record<string, AtlasTile> = {
  'block/enchanting_table_top': { u0: 0.1, v0: 0.2, u1: 0.3, v1: 0.4 },
  'block/enchanting_table_bottom': { u0: 0.5, v0: 0.6, u1: 0.7, v1: 0.8 },
  'block/enchanting_table_side': { u0: 0, v0: 0.25, u1: 0.5, v1: 0.75 },
};

interface FaceSample {
  readonly normal: readonly [number, number, number];
  readonly positions: Array<readonly [number, number, number]>;
  readonly uvs: Array<readonly [number, number]>;
}

function facesOf(geometry: THREE.BufferGeometry): FaceSample[] {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const faces: FaceSample[] = [];
  for (let index = 0; index < position.count; index += 4) {
    const positions = [];
    const uvs = [];
    for (let corner = 0; corner < 4; corner += 1) {
      positions.push([
        position.getX(index + corner),
        position.getY(index + corner),
        position.getZ(index + corner),
      ] as const);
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

function meshOf(model: THREE.Object3D): THREE.Mesh {
  const mesh = model.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  if (!mesh) throw new Error('item model has no mesh');
  return mesh;
}

describe('enchanting table inventory icon', () => {
  it('keeps special blocks on their models and crops only the table icon', () => {
    expect(itemHeldMeshKind('oak_stairs')).toBe('special_model');
    expect(itemHeldMeshKind('oak_slab')).toBe('special_model');
    expect(itemHeldMeshKind('chest')).toBe('special_model');
    expect(itemHeldMeshKind('enchanting_table')).toBe('block_cube');
    expect(itemHeldMeshKind('stone')).toBe('block_cube');
    expect(itemHeldMeshKind('stone_button')).toBe('special_model');
    expect(itemHeldMeshKind('oak_pressure_plate')).toBe('special_model');
    expect(itemHeldMeshKind('oak_fence')).toBe('special_model');
    expect(itemHeldMeshKind('rail')).toBe('special_model');
    expect(itemHeldMeshKind('lantern')).toBe('special_model');
    expect(itemHeldMeshKind('chain')).toBe('special_model');
    expect(itemHeldMeshKind('farmland')).toBe('special_model');
    expect(itemHeldMeshKind('white_bed')).toBe('special_model');
    const generated = new Set(['torch', 'lever', 'ladder', 'door', 'cross', 'fire', 'portal', 'wire', 'sign', 'painting']);
    for (const block of BLOCKS) {
      const item = tryGetItemDefinition(block.key);
      if (!item || item.kind !== 'block') continue;
      const kind = itemHeldMeshKind(item);
      const expected = block.renderShape === 'cube' || block.renderShape === 'enchanting_table'
        ? 'block_cube'
        : generated.has(block.renderShape) ? 'generated' : 'special_model';
      expect(kind, block.key).toBe(expected);
    }
    expect(ENCHANTING_TABLE_BOX).toMatchObject({
      minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: ENCHANTING_TABLE_HEIGHT, maxZ: 1,
    });
  });

  it('builds a 12/16 icon and leaves the transparent side rows off the mesh', () => {
    const factory = new ItemVisualFactory({
      atlas: { texture: new THREE.Texture(), tile: (key) => tiles[key] ?? { u0: 0, v0: 0, u1: 1, v1: 1 } },
    });
    const table = factory.createItemModel('enchanting_table');
    const geometry = meshOf(table).geometry;
    const box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(1);
    expect(size.z).toBeCloseTo(1);
    expect(size.y).toBeCloseTo(ENCHANTING_TABLE_HEIGHT);
    const faces = facesOf(geometry);
    expect(faces).toHaveLength(6);
    const top = faces.find((face) => face.normal[1] > 0.5)!;
    const bottom = faces.find((face) => face.normal[1] < -0.5)!;
    const sides = faces.filter((face) => Math.abs(face.normal[1]) < 0.5);
    expect(sides).toHaveLength(4);
    const topVs = top.uvs.map((corner) => corner[1]);
    const bottomVs = bottom.uvs.map((corner) => corner[1]);
    expect(Math.min(...topVs)).toBeCloseTo(0.2);
    expect(Math.max(...topVs)).toBeCloseTo(0.4);
    expect(Math.min(...bottomVs)).toBeCloseTo(0.6);
    expect(Math.max(...bottomVs)).toBeCloseTo(0.8);
    const sideTile = tiles['block/enchanting_table_side']!;
    const sideTop = sideTile.v0 + (sideTile.v1 - sideTile.v0) * ENCHANTING_TABLE_HEIGHT;
    for (const side of sides) {
      const vs = side.uvs.map((corner) => corner[1]);
      expect(Math.min(...vs)).toBeCloseTo(sideTile.v0);
      expect(Math.max(...vs)).toBeCloseTo(sideTop);
      expect(Math.max(...vs)).toBeLessThan(sideTile.v1 - 1e-4);
    }
    factory.dispose();
  });

  it('keeps an ordinary cube at 16/16 with the full tile', () => {
    const factory = new ItemVisualFactory();
    const stone = factory.createItemModel('stone');
    const geometry = meshOf(stone).geometry;
    const box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(1);
    expect(size.y).toBeCloseTo(1);
    expect(size.z).toBeCloseTo(1);
    const sides = facesOf(geometry).filter((face) => Math.abs(face.normal[1]) < 0.5);
    for (const side of sides) {
      const vs = side.uvs.map((corner) => corner[1]);
      expect(Math.min(...vs)).toBeCloseTo(0);
      expect(Math.max(...vs)).toBeCloseTo(1);
    }
    factory.dispose();
  });
});
