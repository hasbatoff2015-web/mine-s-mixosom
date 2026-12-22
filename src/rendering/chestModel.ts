import * as THREE from 'three';
import { BlockId, type HorizontalFacing } from '../blocks';

/** Chest entity atlas. UV math is in 64×64 logical pixels. */
export const CHEST_TEXTURE_KEY = 'entity/chest/normal';
export const PORTAL_CHEST_TEXTURE_KEY = 'entity/chest/portal';
export const EVENT_CHEST_TEXTURE_KEY = 'entity/chest/event';

export const CHEST_ATLAS_LOGICAL = 64;
export const CHEST_INSET = 1 / 16;
export const CHEST_BODY_HEIGHT = 9 / 16;
export const CHEST_LID_HEIGHT = 5 / 16;
export const CHEST_OPEN_ANGLE = Math.PI / 2;
/** Exponential lid follow per 20 TPS tick, matching vanilla ~0.1 lerp. */
export const CHEST_LID_TICK_LERP = 0.1;
/**
 * Lift the lid off the body top by a sub-pixel so closed body-top and lid-bottom
 * are not coplanar. Large polygonOffset is not used.
 */
export const CHEST_LID_SEAM = 1 / 1024;

export interface ChestCuboid {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

/** The corner feet stand half a pixel proud of the walls. */
export const CHEST_BODY_BOX: ChestCuboid = Object.freeze({
  minX: 0.5 / 16, minY: 0, minZ: 0.5 / 16,
  maxX: 15.5 / 16, maxY: CHEST_BODY_HEIGHT, maxZ: 15.5 / 16,
});

export const CHEST_LID_BOX: ChestCuboid = Object.freeze({
  minX: CHEST_INSET, minY: CHEST_BODY_HEIGHT + CHEST_LID_SEAM, minZ: CHEST_INSET,
  maxX: 1 - CHEST_INSET, maxY: CHEST_BODY_HEIGHT + CHEST_LID_HEIGHT, maxZ: 1 - CHEST_INSET,
});

export const CHEST_LATCH_BOX: ChestCuboid = Object.freeze({
  minX: 7 / 16, minY: 7 / 16, minZ: 0,
  maxX: 9 / 16, maxY: 11 / 16, maxZ: 1 / 16,
});

export const CHEST_LID_PIVOT = Object.freeze({
  x: 0.5,
  y: CHEST_BODY_HEIGHT,
  z: 1 - CHEST_INSET,
});

export function defaultChestFacing(facing?: HorizontalFacing): HorizontalFacing {
  return facing ?? 'north';
}

/** Yaw so the authored north lock faces `facing`. */
export function chestYaw(facing: HorizontalFacing): number {
  switch (facing) {
    case 'north': return 0;
    case 'south': return Math.PI;
    case 'west': return Math.PI / 2;
    case 'east': return -Math.PI / 2;
  }
}

export function chestLidAngle(openProgress: number): number {
  const t = Math.max(0, Math.min(1, openProgress));
  if (t === 0) return 0;
  return t * CHEST_OPEN_ANGLE;
}

/** Authored latch/front is −Z. After `chestYaw(facing)` this equals `facing`. */
export function chestLatchWorldNormal(facing: HorizontalFacing): readonly [number, number, number] {
  const yaw = chestYaw(facing);
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return [-sin, 0, -cos];
}

export function chestTextureKeyForBlock(block: BlockId): string {
  if (block === BlockId.PortalChest) return PORTAL_CHEST_TEXTURE_KEY;
  if (block === BlockId.EventChest) return EVENT_CHEST_TEXTURE_KEY;
  return CHEST_TEXTURE_KEY;
}

export function isChestEntityTextureKey(key: string): boolean {
  return key === CHEST_TEXTURE_KEY
    || key === PORTAL_CHEST_TEXTURE_KEY
    || key === EVENT_CHEST_TEXTURE_KEY
    || key.endsWith('/chest/normal')
    || key.endsWith('/chest/portal')
    || key.endsWith('/chest/event');
}

function lidShoulder(textureKey: string): number {
  if (textureKey.endsWith('/chest/portal')) return 13;
  if (textureKey.endsWith('/chest/event')) return 12;
  return 12.5;
}

/** Y of the front edge above the latch after hinge rotation (block-local). */
export function chestLidFrontTopY(openProgress: number, textureKey = CHEST_TEXTURE_KEY): number {
  const angle = chestLidAngle(openProgress);
  const py = lidShoulder(textureKey) / 16 - CHEST_LID_PIVOT.y;
  const pz = CHEST_LID_BOX.minZ - CHEST_LID_PIVOT.z;
  return CHEST_LID_PIVOT.y + py * Math.cos(angle) - pz * Math.sin(angle);
}

/** Frame-rate independent approach of `current` toward `target` (0/1). */
export function stepChestOpenProgress(current: number, target: number, dtSeconds: number): number {
  const blend = 1 - Math.pow(1 - CHEST_LID_TICK_LERP, Math.max(0, dtSeconds) / 0.05);
  return current + (target - current) * blend;
}

type Point = readonly [number, number, number];
type Rect = readonly [u: number, v: number, width: number, height: number];
type Panels = Partial<Record<'east' | 'west' | 'up' | 'down' | 'south' | 'north', Rect>>;

function sides(panel: Rect): Panels {
  return { north: panel, south: panel, west: panel, east: panel };
}

/** Sheet islands are in 64×64 logical pixels; bounds in 16ths of the block. */
function chestGeometry(textureKey: string, part: 'body' | 'lid' | 'closed'): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const portal = textureKey.endsWith('/chest/portal');
  const event = textureKey.endsWith('/chest/event');
  const origin = part === 'lid' ? CHEST_LID_PIVOT : part === 'closed'
    ? { x: 0.5, y: 0.5, z: 0.5 } : { x: 0, y: 0, z: 0 };

  function face(rect: Rect, corners: readonly Point[]): void {
    const base = positions.length / 3;
    for (const [x, y, z] of corners) positions.push(x / 16 - origin.x, y / 16 - origin.y, z / 16 - origin.z);
    const [u, v, w, h] = rect;
    const u0 = u / CHEST_ATLAS_LOGICAL, u1 = (u + w) / CHEST_ATLAS_LOGICAL;
    const v0 = 1 - (v + h) / CHEST_ATLAS_LOGICAL, v1 = 1 - v / CHEST_ATLAS_LOGICAL;
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // The lining uses the opposite wall at each edge.
  function box([x0, y0, z0]: Point, [x1, y1, z1]: Point, p: Panels): void {
    if (p.east) face(p.east, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
    if (p.west) face(p.west, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    if (p.up) face(p.up, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
    if (p.down) face(p.down, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
    if (p.south) face(p.south, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
    if (p.north) face(p.north, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
  }

  const seam = CHEST_BODY_HEIGHT * 16;
  const gold: Rect = [0, 1, 1, 4];
  const edge: Rect = [0, 14, 14, 1];
  if (part !== 'lid') {
    box([1, 0.5, 1], [15, seam, 15], {
      north: [42, 33, 14, 10], south: [14, 33, 14, 10],
      east: [28, 33, 14, 10], west: [0, 33, 14, 10], down: [14, 19, 14, 14],
    });
    // An open well with a continuous lip, not a solid plate under the lid.
    const inside: Rect = [28, 19, 14, 14];
    const lining: Rect = [29, 20, 12, 7];
    const lo = portal ? 3 : 2.5;
    const hi = 16 - lo;
    box([lo, 0, lo], [hi, 1.5, hi], { up: inside });
    box([lo, 1.5, 1], [hi, seam, lo], { south: lining });
    box([lo, 1.5, hi], [hi, seam, 15], { north: lining });
    box([1, 1.5, lo], [lo, seam, hi], { east: lining });
    box([hi, 1.5, lo], [15, seam, hi], { west: lining });
    for (const [a, b] of [[1, lo], [hi, 15]] as const) {
      box([1, 0, a], [15, seam, b], { up: edge });
      box([a, 0, lo], [b, seam, hi], { up: [0, 33, 1, 10] });
    }

    const post: Rect = portal ? [1, 34, 2, 8] : event ? gold : [0, 33, 2, 10];
    const foot = portal ? 2.5 : event ? 2 : 1.5;
    for (const x of [CHEST_BODY_BOX.minX * 16, CHEST_BODY_BOX.maxX * 16 - foot]) {
      for (const z of [CHEST_BODY_BOX.minZ * 16, CHEST_BODY_BOX.maxZ * 16 - foot]) {
        box([x, 0, z], [x + foot, portal ? 3 : seam - 0.5, z + foot], {
          ...sides(post), up: post, down: post,
        });
      }
    }
  }

  if (part !== 'body') {
    const y = CHEST_LID_BOX.minY * 16;
    const top: Rect = [28, 0, 14, 14];
    const crown = lidShoulder(textureKey);
    box([1, y, 1], [15, crown, 15], {
      north: [42, 14, 14, 5], south: [14, 14, 14, 5],
      east: [28, 14, 14, 5], west: [0, 14, 14, 5],
      down: [14, 0, 14, 14], up: top,
    });
    if (portal) {
      // Four proud caps around the uninterrupted portal sigil.
      for (const x of [1, 12]) for (const z of [1, 12]) {
        box([x, crown, z], [x + 3, 14, z + 3], {
          ...sides([1, 14, 3, 2]), up: [27 + x, z - 1, 3, 3],
        });
      }
    } else if (event) {
      // The gold-framed crest uses the central diamond, without repeating it.
      box([2, crown, 2], [14, 13, 14], { ...sides(gold), up: [29, 1, 12, 12] });
      box([3, 13, 3], [13, 14, 13], { ...sides(edge), up: [30, 2, 10, 10] });
    } else {
      box([1, crown, 3], [15, 14, 13], { ...sides([0, 15, 14, 2]), up: [28, 2, 14, 10] });
    }
    // The clasp travels with the lid. Its back becomes visible when raised.
    const lock = CHEST_LATCH_BOX;
    const extra = portal ? 0.5 : event ? 1 : 0;
    box([lock.minX * 16 - extra, lock.minY * 16, lock.minZ * 16], [lock.maxX * 16 + extra, lock.maxY * 16, lock.maxZ * 16], {
      north: event ? [1, 1, 4, 4] : [4, 1, 2, 4], south: [1, 1, 2, 4],
      east: [3, 1, 1, 4], west: [0, 1, 1, 4], up: [3, 0, 2, 1], down: [1, 0, 2, 1],
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.userData = { chestModel: true, chestPart: part, textureKey };
  if (part === 'closed') geometry.userData.specialHeldModel = true;
  return geometry;
}

export function createChestBodyGeometry(textureKey = CHEST_TEXTURE_KEY): THREE.BufferGeometry {
  return chestGeometry(textureKey, 'body');
}

export function createChestLidGeometry(textureKey = CHEST_TEXTURE_KEY): THREE.BufferGeometry {
  return chestGeometry(textureKey, 'lid');
}

/** Closed chest as one mesh, origin at block centre for held/icon use. */
export function createClosedChestGeometry(textureKey = CHEST_TEXTURE_KEY): THREE.BufferGeometry {
  return chestGeometry(textureKey, 'closed');
}

export function chestCollisionBox(x: number, y: number, z: number): {
  minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number;
} {
  return {
    minX: x + CHEST_INSET,
    minY: y,
    minZ: z + CHEST_INSET,
    maxX: x + 1 - CHEST_INSET,
    maxY: y + 14 / 16,
    maxZ: z + 1 - CHEST_INSET,
  };
}

export function chestGeometryHasCoplanarBodyLidOverlap(): boolean {
  return CHEST_LID_BOX.minY <= CHEST_BODY_BOX.maxY;
}

/** Lid underside is a real `down` face (FrontSide), not a missing/culled interior. */
export function chestLidIncludesInteriorFace(geometry: THREE.BufferGeometry): boolean {
  const normals = geometry.getAttribute('normal');
  if (!normals) return false;
  for (let index = 0; index < normals.count; index += 1) {
    if (normals.getX(index) === 0 && normals.getY(index) < -0.5 && normals.getZ(index) === 0) {
      return true;
    }
  }
  return false;
}
