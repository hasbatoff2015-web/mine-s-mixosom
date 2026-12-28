import * as THREE from 'three';

export interface SpawnerCuboid {
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly texture: 'base' | 'metal' | 'top';
}

const POST = 2 / 16;
const BASE_H = 2 / 16;
const RAIL = 1.5 / 16;
const INSET = 0.5 / 16;

/** Shared cage pieces. All stay inside the 1×1×1 block cell. */
export const MOB_SPAWNER_CUBOIDS: readonly SpawnerCuboid[] = Object.freeze([
  { center: [0.5, BASE_H / 2, 0.5], size: [1 - INSET * 2, BASE_H, 1 - INSET * 2], texture: 'base' },
  { center: [POST / 2 + INSET, 0.5, POST / 2 + INSET], size: [POST, 1 - BASE_H, POST], texture: 'metal' },
  { center: [1 - POST / 2 - INSET, 0.5, POST / 2 + INSET], size: [POST, 1 - BASE_H, POST], texture: 'metal' },
  { center: [POST / 2 + INSET, 0.5, 1 - POST / 2 - INSET], size: [POST, 1 - BASE_H, POST], texture: 'metal' },
  { center: [1 - POST / 2 - INSET, 0.5, 1 - POST / 2 - INSET], size: [POST, 1 - BASE_H, POST], texture: 'metal' },
  { center: [0.5, BASE_H + RAIL / 2, POST / 2 + INSET], size: [1 - POST * 2, RAIL, POST], texture: 'metal' },
  { center: [0.5, BASE_H + RAIL / 2, 1 - POST / 2 - INSET], size: [1 - POST * 2, RAIL, POST], texture: 'metal' },
  { center: [POST / 2 + INSET, BASE_H + RAIL / 2, 0.5], size: [POST, RAIL, 1 - POST * 2], texture: 'metal' },
  { center: [1 - POST / 2 - INSET, BASE_H + RAIL / 2, 0.5], size: [POST, RAIL, 1 - POST * 2], texture: 'metal' },
  { center: [0.5, 1 - RAIL / 2, POST / 2 + INSET], size: [1 - POST * 2, RAIL, POST], texture: 'top' },
  { center: [0.5, 1 - RAIL / 2, 1 - POST / 2 - INSET], size: [1 - POST * 2, RAIL, POST], texture: 'top' },
  { center: [POST / 2 + INSET, 1 - RAIL / 2, 0.5], size: [POST, RAIL, 1 - POST * 2], texture: 'top' },
  { center: [1 - POST / 2 - INSET, 1 - RAIL / 2, 0.5], size: [POST, RAIL, 1 - POST * 2], texture: 'top' },
]);

export function createSpawnerCuboidGeometry(part: SpawnerCuboid): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2]);
  geometry.translate(part.center[0] - 0.5, part.center[1], part.center[2] - 0.5);
  return geometry;
}

export function mergeSpawnerGeometries(parts: readonly SpawnerCuboid[]): THREE.BufferGeometry {
  const geometries = parts.map((part) => createSpawnerCuboidGeometry(part));
  const merged = mergeBufferGeometries(geometries);
  for (const geometry of geometries) geometry.dispose();
  return merged;
}

function mergeBufferGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i += 1) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const index = geometry.getIndex();
    if (index) {
      for (let i = 0; i < index.count; i += 1) indices.push(index.getX(i) + vertexOffset);
    }
    vertexOffset += position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  return merged;
}

export const SPAWNER_PREVIEW_MAX_HEIGHT = 0.56;
export const SPAWNER_PREVIEW_MAX_WIDTH = 0.50;
export const SPAWNER_HELD_PREVIEW_MAX_HEIGHT = 0.66;
export const SPAWNER_HELD_PREVIEW_MAX_WIDTH = 0.54;
export const SPAWNER_PREVIEW_FLOOR_Y = 2 / 16 + 0.01;

/** Fit a mob preview to the cage using the mesh bounds, not the hitbox. */
export function fitSpawnerPreview(
  root: THREE.Object3D,
  maxHeight: number,
  maxWidth: number,
): void {
  root.scale.setScalar(1);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(root);
  const size = raw.getSize(new THREE.Vector3());
  const scale = Math.min(
    maxHeight / Math.max(size.y, 0.01),
    maxWidth / Math.max(size.x, size.z, 0.01),
  );
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(root);
  const center = fitted.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y += SPAWNER_PREVIEW_FLOOR_Y - fitted.min.y;
}

export function spawnerPreviewScale(width: number, height: number): number {
  return Math.min(SPAWNER_PREVIEW_MAX_HEIGHT / Math.max(height, 0.01), SPAWNER_PREVIEW_MAX_WIDTH / Math.max(width, 0.01));
}

export function spawnerHeldPreviewScale(width: number, height: number): number {
  return Math.min(
    SPAWNER_HELD_PREVIEW_MAX_HEIGHT / Math.max(height, 0.01),
    SPAWNER_HELD_PREVIEW_MAX_WIDTH / Math.max(width, 0.01),
  );
}
