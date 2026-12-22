import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  MINECART_FLOOR_TOP, MINECART_HEIGHT, MINECART_LENGTH, MINECART_TEXTURE_KEY,
  MINECART_TNT_CARGO_NAME, MINECART_TNT_SEAT, MINECART_WIDTH, RAIL_STRIP_HEIGHT,
  MinecartVisualFactory,
} from '../src/rendering/minecartGeometry';

describe('minecart model', () => {
  it('keeps the open well, four wheel contacts and rolled rim inside the visual envelope', () => {
    const factory = new MinecartVisualFactory();
    const cart = factory.create();
    cart.updateMatrixWorld(true);
    const shell = cart.children.filter(mesh => mesh.name !== MINECART_TNT_CARGO_NAME);
    const bounds = new THREE.Box3();
    for (const mesh of shell) bounds.expandByObject(mesh);
    expect(bounds.min.y).toBeGreaterThan(1 / 16);
    expect(bounds.min.y).toBeLessThanOrEqual(RAIL_STRIP_HEIGHT * Math.SQRT1_2);
    expect(bounds.max.y).toBeCloseTo(MINECART_HEIGHT);
    expect(bounds.max.x - bounds.min.x).toBeCloseTo(MINECART_LENGTH);
    expect(bounds.max.z - bounds.min.z).toBeCloseTo(MINECART_WIDTH);
    const fromBelow = (x: number, z: number) => new THREE.Raycaster(
      new THREE.Vector3(x / 16, 0, z / 16), new THREE.Vector3(0, 1, 0),
    ).intersectObjects(shell)[0]!.point.y;
    for (const z of [-6, 6]) {
      for (const x of [-6, 6]) expect(fromBelow(x, z)).toBeCloseTo(bounds.min.y);
      expect(fromBelow(0, z)).toBeGreaterThan(RAIL_STRIP_HEIGHT);
    }
    const above = new THREE.Raycaster(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, -1, 0));
    expect(above.intersectObjects(shell)[0]!.point.y).toBeCloseTo(MINECART_FLOOR_TOP);
    factory.dispose();
  });

  it('uses only painted panel texels and shares every mesh buffer, including the cargo', () => {
    const factory = new MinecartVisualFactory();
    const first = factory.create(), second = factory.create();
    const sheet = PNG.sync.read(readFileSync(`public/textures/${MINECART_TEXTURE_KEY}.png`));
    for (const [index, mesh] of (first.children as THREE.Mesh[]).entries()) {
      expect(mesh.geometry).toBe((second.children[index] as THREE.Mesh).geometry);
      if (mesh.name === MINECART_TNT_CARGO_NAME) continue;
      const uv = mesh.geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i += 4) {
        const left = uv.getX(i) * sheet.width, right = uv.getX(i + 2) * sheet.width;
        const top = (1 - uv.getY(i + 2)) * sheet.height, bottom = (1 - uv.getY(i)) * sheet.height;
        expect(right).toBeGreaterThan(left);
        expect(bottom).toBeGreaterThan(top);
        for (let x = left; x < right; x++) for (let y = top; y < bottom; y++) {
          if (sheet.data[(y * sheet.width + x) * 4 + 3] !== 255) throw new Error(`empty cart UV ${x},${y}`);
        }
      }
    }
    factory.dispose();
  });

  it('seats even fully pulsing TNT without intersecting the floor or either wall', () => {
    const factory = new MinecartVisualFactory();
    const cart = factory.create();
    factory.setVariant(cart, 'tnt');
    const cargo = cart.getObjectByName(MINECART_TNT_CARGO_NAME)!;
    for (const fuse of [1, 0.75, 0.5, 0]) {
      factory.pulsePrimed(cart, fuse);
      const bounds = new THREE.Box3().setFromObject(cargo);
      expect(bounds.min.y).toBeCloseTo(MINECART_FLOOR_TOP + MINECART_TNT_SEAT);
      // The wheels extend inwards under the cargo, so check actual triangles, not mesh AABBs.
      for (const mesh of cart.children as THREE.Mesh[]) {
        if (mesh === cargo) continue;
        mesh.updateMatrixWorld();
        const p = mesh.geometry.getAttribute('position');
        const index = mesh.geometry.getIndex()!;
        const point = (i: number) => new THREE.Vector3().fromBufferAttribute(p, index.getX(i)).applyMatrix4(mesh.matrixWorld);
        for (let i = 0; i < index.count; i += 3) {
          expect(bounds.intersectsTriangle(new THREE.Triangle(point(i), point(i + 1), point(i + 2)))).toBe(false);
        }
      }
    }
    factory.dispose();
  });
});
