import type { BlockAttachment, BlockRenderShape, DoorHinge, HorizontalFacing } from './types';
import { BlockId } from './types';

export interface OrientedPlacement {
  readonly attachment: BlockAttachment;
  readonly facing: HorizontalFacing;
}

export function horizontalFacingFromXZ(x: number, z: number): HorizontalFacing {
  return Math.abs(x) > Math.abs(z)
    ? (x >= 0 ? 'east' : 'west')
    : (z >= 0 ? 'south' : 'north');
}

export function doorFacingFromYaw(yaw: number): HorizontalFacing {
  return horizontalFacingFromXZ(-Math.sin(yaw), -Math.cos(yaw));
}

export function oppositeHorizontalFacing(facing: HorizontalFacing): HorizontalFacing {
  switch (facing) {
    case 'north': return 'south';
    case 'south': return 'north';
    case 'east': return 'west';
    case 'west': return 'east';
  }
}

/** World-space unit normal for a horizontal facing (north = −Z). */
export function horizontalFacingNormal(facing: HorizontalFacing): readonly [number, number, number] {
  switch (facing) {
    case 'north': return [0, 0, -1];
    case 'south': return [0, 0, 1];
    case 'east': return [1, 0, 0];
    case 'west': return [-1, 0, 0];
  }
}

/**
 * Vanilla chest `facing` is the latch/front. Java places with
 * `player.getHorizontalFacing().getOpposite()`, so the latch faces the player.
 */
export function chestFacingFromYaw(yaw: number): HorizontalFacing {
  return oppositeHorizontalFacing(doorFacingFromYaw(yaw));
}

/**
 * Vanilla furnace `facing` is the front (lit opening). Same opposite-of-look
 * convention as chests. Doors use `doorOutsideFacingFromYaw` instead of look.
 */
export function furnaceFacingFromYaw(yaw: number): HorizontalFacing {
  return oppositeHorizontalFacing(doorFacingFromYaw(yaw));
}

/**
 * Closed-door `facing` is the outward normal of the occupied edge, opposite
 * the player's look. Standing outside looking north stores south.
 */
export function doorOutsideFacingFromYaw(yaw: number): HorizontalFacing {
  return oppositeHorizontalFacing(doorFacingFromYaw(yaw));
}

/** Missing block-state facing: cube front already lives on −Z (north). */
export const DEFAULT_FURNACE_FACING: HorizontalFacing = 'north';

export function furnaceCubeFaceSlot(
  nx: number,
  ny: number,
  nz: number,
  facing: HorizontalFacing,
): 'top' | 'bottom' | 'side' | 'front' {
  if (ny > 0.5) return 'top';
  if (ny < -0.5) return 'bottom';
  const [fx, , fz] = horizontalFacingNormal(facing);
  if (nx === fx && nz === fz) return 'front';
  return 'side';
}

export function furnaceFaceTextureKey(
  textures: { front?: string; litFront?: string; side?: string; all?: string; top?: string; bottom?: string },
  slot: 'top' | 'bottom' | 'side' | 'front',
  burning: boolean,
): string {
  if (slot === 'top') return textures.top ?? textures.all ?? textures.side ?? 'block/missing';
  if (slot === 'bottom') return textures.bottom ?? textures.all ?? textures.side ?? 'block/missing';
  if (slot === 'front') {
    if (burning && textures.litFront) return textures.litFront;
    return textures.front ?? textures.side ?? textures.all ?? 'block/missing';
  }
  return textures.side ?? textures.all ?? textures.top ?? 'block/missing';
}

/**
 * 2D inventory/hotbar tile for a cube block. Prefer the authored FRONT
 * (furnace opening, crafting-table tools) over the side/back.
 * UV-atlas shapes (lantern/chain) use the authored item sprite, not the block sheet.
 */
export function blockItemIconTexture(
  textures: { front?: string; all?: string; side?: string; top?: string },
  fallbackKey: string,
  renderShape?: BlockRenderShape,
): string {
  if (renderShape === 'lantern' || renderShape === 'chain' || renderShape === 'mob_spawner') {
    return `item/${fallbackKey}`;
  }
  if (renderShape === 'bed') return textures.all ?? `block/${fallbackKey}`;
  if (renderShape === 'sign') return `item/${fallbackKey}`;
  if (renderShape === 'door') return `item/${fallbackKey}`;
  if (renderShape === 'farmland') return textures.top ?? `block/${fallbackKey}`;
  if (fallbackKey === 'sugar_cane') return `item/${fallbackKey}`;
  return textures.front
    ?? textures.all
    ?? textures.side
    ?? textures.top
    ?? `block/${fallbackKey}`;
}

export function attachmentFromHitNormal(_nx: number, ny: number, _nz: number): BlockAttachment {
  if (ny > 0.5) return 'floor';
  if (ny < -0.5) return 'ceiling';
  return 'wall';
}

export function facingFromHit(
  attachment: BlockAttachment,
  nx: number,
  _ny: number,
  nz: number,
  viewX: number,
  viewZ: number,
): HorizontalFacing {
  if (attachment === 'wall') return horizontalFacingFromXZ(nx, nz);
  return horizontalFacingFromXZ(viewX, viewZ);
}

/** Java 1.9 torches attach to floor or wall, never the ceiling. */
export function torchPlacementFromHit(
  nx: number,
  ny: number,
  nz: number,
  viewX: number,
  viewZ: number,
): OrientedPlacement | undefined {
  const attachment = attachmentFromHitNormal(nx, ny, nz);
  if (attachment === 'ceiling') return undefined;
  return {
    attachment,
    facing: facingFromHit(attachment, nx, ny, nz, viewX, viewZ),
  };
}

/** Java 1.8/1.9 stone buttons attach to wall, floor and ceiling. */
export function buttonPlacementFromHit(
  nx: number,
  ny: number,
  nz: number,
  viewX: number,
  viewZ: number,
): OrientedPlacement {
  const attachment = attachmentFromHitNormal(nx, ny, nz);
  return {
    attachment,
    facing: facingFromHit(attachment, nx, ny, nz, viewX, viewZ),
  };
}

/**
 * Ladder attaches only to a vertical face. `facing` is the clicked-face
 * normal (same convention as wall torch): support is opposite that direction.
 */
export function ladderPlacementFromHit(
  nx: number,
  ny: number,
  nz: number,
): OrientedPlacement | undefined {
  if (Math.abs(ny) >= 0.5) return undefined;
  return {
    attachment: 'wall',
    facing: horizontalFacingFromXZ(nx, nz),
  };
}

/**
 * Physical hinge edge as viewed from outside (`facing` = closed-door outward normal).
 * North/left → east, north/right → west, and the matching 90° turns for the other sides.
 */
export function doorHingeEdge(facing: HorizontalFacing, hinge: DoorHinge): HorizontalFacing {
  switch (facing) {
    case 'north': return hinge === 'left' ? 'east' : 'west';
    case 'south': return hinge === 'left' ? 'west' : 'east';
    case 'east': return hinge === 'left' ? 'south' : 'north';
    case 'west': return hinge === 'left' ? 'north' : 'south';
  }
}

/**
 * Closed door occupies `facing` (outside). Open door occupies the physical hinge
 * edge, not a generic 90° swing toward the handle.
 */
export function occupiedDoorFacing(
  facing: HorizontalFacing,
  open: boolean,
  hinge: DoorHinge = 'left',
): HorizontalFacing {
  return open ? doorHingeEdge(facing, hinge) : facing;
}

/**
 * Hinge from the click on the door cell: left/right as seen from outside (`facing`).
 */
export function doorHingeFromPlacement(
  facing: HorizontalFacing,
  point: { readonly x: number; readonly z: number },
  cellX: number,
  cellZ: number,
): DoorHinge {
  const lx = point.x - cellX;
  const lz = point.z - cellZ;
  switch (facing) {
    case 'south': return lx < 0.5 ? 'left' : 'right';
    case 'north': return lx > 0.5 ? 'left' : 'right';
    case 'east': return lz > 0.5 ? 'left' : 'right';
    case 'west': return lz < 0.5 ? 'left' : 'right';
  }
}

export function oppositeFacing(facing: HorizontalFacing): HorizontalFacing {
  switch (facing) {
    case 'north': return 'south';
    case 'south': return 'north';
    case 'east': return 'west';
    case 'west': return 'east';
  }
}

export function counterClockwiseFacing(facing: HorizontalFacing): HorizontalFacing {
  switch (facing) {
    case 'north': return 'west';
    case 'west': return 'south';
    case 'south': return 'east';
    case 'east': return 'north';
  }
}

export function facingAxis(facing: HorizontalFacing): 'x' | 'z' {
  return facing === 'east' || facing === 'west' ? 'x' : 'z';
}

export const HORIZONTAL_OFFSET: Readonly<Record<HorizontalFacing, readonly [number, number, number]>> = {
  north: [0, 0, -1],
  south: [0, 0, 1],
  west: [-1, 0, 0],
  east: [1, 0, 0],
};

export interface SlabPlacement {
  readonly slabType: 'bottom' | 'top';
}

/**
 * Vanilla-like slab half from the clicked face and hit height on that block.
 * Top face → bottom slab in the adjacent cell; bottom face → top slab;
 * side faces use whether the hit was above the midline.
 */
export function slabsCanMerge(existing: BlockId, placing: BlockId): boolean {
  return existing === placing;
}

export function slabTypeFromHit(nx: number, ny: number, nz: number, localY: number): 'bottom' | 'top' {
  void nx;
  void nz;
  if (ny > 0.5) return 'bottom';
  if (ny < -0.5) return 'top';
  return localY > 0.5 ? 'top' : 'bottom';
}

export interface StairPlacement {
  readonly facing: HorizontalFacing;
  readonly stairHalf: 'bottom' | 'top';
}

/**
 * Vanilla stairs: facing is the player's horizontal look. Half is bottom unless
 * the clicked face is the underside or a side hit above the midline.
 */
/** Lantern attaches to a floor (standing) or ceiling/chain (hanging). No wall lantern. */
export function lanternPlacementFromHit(
  nx: number,
  ny: number,
  nz: number,
): OrientedPlacement | undefined {
  void nx;
  void nz;
  if (ny > 0.5) return { attachment: 'floor', facing: 'north' };
  if (ny < -0.5) return { attachment: 'ceiling', facing: 'north' };
  return undefined;
}

/** Chains are vertical only: top face continues up, bottom face continues down. */
export function chainPlacementFromHit(nx: number, ny: number, nz: number): boolean {
  void nx;
  void nz;
  return Math.abs(ny) > 0.5;
}

export function stairPlacementFromHit(
  nx: number,
  ny: number,
  nz: number,
  localY: number,
  viewX: number,
  viewZ: number,
): StairPlacement {
  void nx;
  void nz;
  const facing = horizontalFacingFromXZ(viewX, viewZ);
  if (ny < -0.5) return { facing, stairHalf: 'top' };
  if (ny > 0.5) return { facing, stairHalf: 'bottom' };
  return { facing, stairHalf: localY > 0.5 ? 'top' : 'bottom' };
}
