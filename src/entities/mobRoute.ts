import { BlockId, getBlockDefinition } from '../blocks';
import { CHUNK_SIZE, floorDiv } from '../core/constants';
import type { Vec3Like } from '../math/vec3';
import { Vec3 } from '../math/vec3';
import type { VoxelWorld } from '../world/World';
import type { MobKind } from './mobDefinitions';
import type { VoxelBodyShape } from './voxelPhysics';

/** How long a hostile keeps a last-seen position after line of sight breaks. */
export const MOB_AGGRO_MEMORY_SECONDS = 5;
/** Chase is abandoned when the goal distance does not fall for this long. */
export const MOB_UNREACHABLE_SECONDS = 4;
/** Ground route probes are reused for this long instead of running every tick. */
export const MOB_ROUTE_RECHECK_SECONDS = 0.45;
/** One-block steps and drops stay legal. Deeper holes do not. */
export const MOB_SAFE_STEP_BLOCKS = 1;

const CARDINALS: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

const DIAGONALS: readonly (readonly [number, number])[] = [
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

const YAW_OFFSETS = [0, 0.55, -0.55, 1.1, -1.1, 1.7, -1.7, Math.PI];

let routeProbes = 0;

export function consumeMobRouteProbes(): number {
  const value = routeProbes;
  routeProbes = 0;
  return value;
}

/**
 * No current mob is lava-immune. A future strider-like kind returns true here
 * and is then allowed to treat lava as ordinary ground.
 */
export function mobIgnoresLava(kind: MobKind): boolean {
  void kind;
  return false;
}

export function mobUsesGroundRoute(kind: MobKind): boolean {
  return kind !== 'pet_bee';
}

function chunkReady(world: VoxelWorld, x: number, z: number): boolean {
  return world.getChunk(floorDiv(Math.floor(x), CHUNK_SIZE), floorDiv(Math.floor(z), CHUNK_SIZE), false) !== undefined;
}

function blockAt(world: VoxelWorld, x: number, y: number, z: number): BlockId | 'unloaded' {
  if (!chunkReady(world, x, z)) return 'unloaded';
  return world.getBlock(x, y, z, false);
}

function isLava(block: BlockId | 'unloaded'): boolean {
  return block === BlockId.Lava;
}

function isStandableFloor(block: BlockId): boolean {
  if (block === BlockId.Lava) return false;
  const definition = getBlockDefinition(block);
  return definition.solid && definition.liquid !== true;
}

function isBodyPassable(block: BlockId): boolean {
  if (block === BlockId.Lava) return false;
  const definition = getBlockDefinition(block);
  if (definition.liquid) return true;
  return !definition.solid;
}

export type StepVerdict = 'clear' | 'hazard' | 'blocked' | 'unloaded';

/**
 * Eye-to-eye visibility for acquiring a target.
 * Opaque blocks and closed doors block sight. Glass and leaves do not.
 * Unloaded chunks block sight and are not generated.
 */
export function hasMobVisibility(world: VoxelWorld, from: Vec3Like, to: Vec3Like): boolean {
  const direction = new Vec3(to.x - from.x, to.y - from.y, to.z - from.z);
  const distance = direction.length();
  if (distance <= 1e-5) return true;
  const hit = world.raycast(
    new Vec3(from.x, from.y, from.z),
    direction,
    distance,
    { geometry: 'collision', generate: false, occludersOnly: true },
  );
  return hit === undefined || hit.distance >= distance - 0.05;
}

function bodyFits(world: VoxelWorld, x: number, y: number, z: number, height: number): boolean {
  const cells = Math.max(1, Math.ceil(height - 0.05));
  for (let index = 0; index < cells; index += 1) {
    const block = blockAt(world, x, y + index, z);
    if (block === 'unloaded') return false;
    if (!isBodyPassable(block)) return false;
  }
  return true;
}

/**
 * Support under one column relative to the mob's feet.
 * `ok` allows the current level, one block up, or one block down.
 */
function columnStand(
  world: VoxelWorld,
  x: number,
  feetY: number,
  z: number,
  height: number,
): StepVerdict {
  const base = Math.floor(feetY + 0.01);
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  if (!chunkReady(world, bx, bz)) return 'unloaded';

  let feetBlocked = false;
  for (const dy of [0, 1, -1]) {
    const y = base + dy;
    const floor = blockAt(world, bx, y - 1, bz);
    if (floor === 'unloaded') return 'unloaded';
    if (isLava(floor)) continue;
    if (!isStandableFloor(floor)) continue;
    if (!bodyFits(world, bx, y, bz, height)) {
      if (dy === 0) feetBlocked = true;
      continue;
    }
    return 'clear';
  }
  if (feetBlocked) return 'blocked';

  for (let dy = -2; dy >= -4; dy -= 1) {
    const block = blockAt(world, bx, base + dy, bz);
    if (block === 'unloaded') return 'unloaded';
    if (isLava(block)) return 'hazard';
    if (typeof block === 'number' && isStandableFloor(block)) return 'hazard';
  }
  return 'hazard';
}

export function footprintTouchesLava(
  world: VoxelWorld,
  x: number,
  feetY: number,
  z: number,
  shape: VoxelBodyShape,
): boolean {
  routeProbes += 1;
  const half = shape.width * 0.5;
  const minX = Math.floor(x - half + 0.001);
  const maxX = Math.floor(x + half - 0.001);
  const minZ = Math.floor(z - half + 0.001);
  const maxZ = Math.floor(z + half - 0.001);
  const minY = Math.floor(feetY - 0.02);
  const maxY = Math.floor(feetY + Math.max(shape.height, 0.2) - 0.001);
  for (let y = minY; y <= maxY; y += 1) {
    for (let zz = minZ; zz <= maxZ; zz += 1) {
      for (let xx = minX; xx <= maxX; xx += 1) {
        if (isLava(blockAt(world, xx, y, zz))) return true;
      }
    }
  }
  return false;
}

export function forwardStepVerdict(
  world: VoxelWorld,
  position: Vec3Like,
  shape: VoxelBodyShape,
  dirX: number,
  dirZ: number,
  distance = 0.8,
): StepVerdict {
  routeProbes += 1;
  const length = Math.hypot(dirX, dirZ);
  if (length <= 1e-6) return 'clear';
  const nx = dirX / length;
  const nz = dirZ / length;
  const destX = position.x + nx * distance;
  const destZ = position.z + nz * distance;
  if (!chunkReady(world, position.x, position.z)) return 'clear';
  if (!chunkReady(world, destX, destZ)) return 'unloaded';
  if (footprintTouchesLava(world, destX, position.y, destZ, shape)) return 'hazard';
  // Leading edge, so a wide body stops before its center crosses a hole.
  const lead = Math.max(0, shape.width * 0.5 - 0.05);
  const leadX = destX + nx * lead;
  const leadZ = destZ + nz * lead;
  const center = columnStand(world, destX, position.y, destZ, shape.height);
  if (center !== 'clear') return center;
  if (lead > 0.2) {
    const ahead = columnStand(world, leadX, position.y, leadZ, shape.height);
    if (ahead === 'hazard' || ahead === 'unloaded') return ahead;
  }
  return 'clear';
}

export interface SafeDirection {
  readonly x: number;
  readonly z: number;
}

export function pickSafeDirection(
  world: VoxelWorld,
  position: Vec3Like,
  shape: VoxelBodyShape,
  dirX: number,
  dirZ: number,
): SafeDirection | null {
  const length = Math.hypot(dirX, dirZ);
  if (length <= 1e-6) return null;
  const base = Math.atan2(dirX, dirZ);
  for (const offset of YAW_OFFSETS) {
    const yaw = base + offset;
    const x = Math.sin(yaw);
    const z = Math.cos(yaw);
    const verdict = forwardStepVerdict(world, position, shape, x, z);
    if (verdict === 'clear') return { x, z };
  }
  return null;
}

export function lavaEscapeDirection(
  world: VoxelWorld,
  position: Vec3Like,
  shape: VoxelBodyShape,
): SafeDirection | null {
  let best: SafeDirection | null = null;
  let bestLava = Number.POSITIVE_INFINITY;
  const base = Math.atan2(position.x, position.z);
  for (let index = 0; index < 8; index += 1) {
    const yaw = base + index * Math.PI / 4;
    const x = Math.sin(yaw);
    const z = Math.cos(yaw);
    const verdict = forwardStepVerdict(world, position, shape, x, z, 0.9);
    if (verdict === 'clear') return { x, z };
    const aheadX = position.x + x * 0.9;
    const aheadZ = position.z + z * 0.9;
    const lava = footprintTouchesLava(world, aheadX, position.y, aheadZ, shape) ? 1 : 0;
    if (verdict !== 'unloaded' && lava < bestLava) {
      bestLava = lava;
      best = { x, z };
    }
  }
  return bestLava === 0 ? best : null;
}

/**
 * A mob already in a hole: at least three cardinals are blocked and one
 * remaining step is walkable (same level or a single block up).
 */
export function trappedExitDirection(
  world: VoxelWorld,
  position: Vec3Like,
  shape: VoxelBodyShape,
): SafeDirection | null {
  let blocked = 0;
  let exit: SafeDirection | null = null;
  for (const [x, z] of CARDINALS) {
    const verdict = forwardStepVerdict(world, position, shape, x, z, 0.85);
    if (verdict === 'clear') {
      if (!exit) exit = { x, z };
    } else {
      blocked += 1;
    }
  }
  if (blocked >= 3 && !exit) {
    for (const [x, z] of DIAGONALS) {
      if (forwardStepVerdict(world, position, shape, x, z, 0.85) === 'clear') return { x, z };
    }
  }
  if (blocked < 3 || !exit) return null;
  return exit;
}
