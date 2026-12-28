import * as THREE from 'three';

export interface SpawnerCuboid {
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly texture: 'base' | 'metal' | 'top';
}

/** Thin lattice bars, about 1/16 of a block. */
export const SPAWNER_BAR = 1 / 16;
const INNER_BAR = 0.78 / 16;
const INSET = 0.35 / 16;
const FACE_INSET = 0.55 / 16;
const GRID = [0, 0.25, 0.5, 0.75, 1] as const;

function onFace(t: number): boolean {
  return t <= 0 || t >= 1;
}

function barCoord(t: number, thickness: number, inset: number): number {
  if (t <= 0) return inset + thickness / 2;
  if (t >= 1) return 1 - inset - thickness / 2;
  return t;
}

function addBar(
  bars: SpawnerCuboid[],
  seen: Set<string>,
  center: [number, number, number],
  size: [number, number, number],
  texture: SpawnerCuboid['texture'],
): void {
  const key = `${center.map((value) => value.toFixed(4)).join(',')}|${size.map((value) => value.toFixed(4)).join(',')}`;
  if (seen.has(key)) return;
  seen.add(key);
  bars.push({ center, size, texture });
}

function buildCageCuboids(): SpawnerCuboid[] {
  const bars: SpawnerCuboid[] = [];
  const seen = new Set<string>();

  const place = (
    axis: 'x' | 'y' | 'z',
    a: number,
    b: number,
    texture: SpawnerCuboid['texture'],
  ): void => {
    const frame = onFace(a) && onFace(b);
    const thickness = frame ? SPAWNER_BAR : INNER_BAR;
    const inset = frame ? INSET : FACE_INSET;
    const span = 1 - inset * 2;
    const ca = barCoord(a, thickness, inset);
    const cb = barCoord(b, thickness, inset);
    if (axis === 'x') addBar(bars, seen, [0.5, ca, cb], [span, thickness, thickness], texture);
    else if (axis === 'y') addBar(bars, seen, [ca, 0.5, cb], [thickness, span, thickness], texture);
    else addBar(bars, seen, [ca, cb, 0.5], [thickness, thickness, span], texture);
  };

  // Bars live on the six faces only. Interior volume stays empty for the miniature.
  for (const y of GRID) {
    for (const z of GRID) {
      if (!onFace(y) && !onFace(z)) continue;
      const texture = y <= 0 ? 'base' : y >= 1 ? 'top' : 'metal';
      place('x', y, z, texture);
    }
  }
  for (const x of GRID) {
    for (const z of GRID) {
      if (!onFace(x) && !onFace(z)) continue;
      const texture = x <= 0 || x >= 1 || z <= 0 || z >= 1 ? 'metal' : 'base';
      place('y', x, z, texture);
    }
  }
  for (const x of GRID) {
    for (const y of GRID) {
      if (!onFace(x) && !onFace(y)) continue;
      const texture = y <= 0 ? 'base' : y >= 1 ? 'top' : 'metal';
      place('z', x, y, texture);
    }
  }
  return bars;
}

/** Shared cage pieces. All stay inside the 1×1×1 block cell. */
export const MOB_SPAWNER_CUBOIDS: readonly SpawnerCuboid[] = Object.freeze(buildCageCuboids());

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

export const SPAWNER_PREVIEW_MAX_HEIGHT = 0.46;
export const SPAWNER_PREVIEW_MAX_WIDTH = 0.40;
export const SPAWNER_HELD_PREVIEW_MAX_HEIGHT = 0.50;
export const SPAWNER_HELD_PREVIEW_MAX_WIDTH = 0.42;
export const SPAWNER_PREVIEW_CENTER_Y = 0.5;
export const SPAWNER_PREVIEW_BOB = 0.028;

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
  root.position.y += SPAWNER_PREVIEW_CENTER_Y - center.y;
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

export function cuboidAabb(part: SpawnerCuboid): {
  minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number;
} {
  return {
    minX: part.center[0] - part.size[0] / 2,
    minY: part.center[1] - part.size[1] / 2,
    minZ: part.center[2] - part.size[2] / 2,
    maxX: part.center[0] + part.size[0] / 2,
    maxY: part.center[1] + part.size[1] / 2,
    maxZ: part.center[2] + part.size[2] / 2,
  };
}

export function cuboidOccupies(x: number, y: number, z: number): boolean {
  return MOB_SPAWNER_CUBOIDS.some((part) => {
    const box = cuboidAabb(part);
    return x >= box.minX && x <= box.maxX
      && y >= box.minY && y <= box.maxY
      && z >= box.minZ && z <= box.maxZ;
  });
}
