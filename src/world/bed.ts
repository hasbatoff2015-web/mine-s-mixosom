import { PLAYER_HEIGHT, PLAYER_WIDTH, WORLD_HEIGHT } from '../core/constants';
import { isInsidePlayableBlock } from './worldBorder';
import { decorOf, isBed } from '../blocks/decor';
import { BlockId, horizontalFacingNormal, type BlockRenderState, type HorizontalFacing } from '../blocks';
import type { VoxelWorld } from './World';
import { blockCollisionBoxes } from './collision';

export interface BedCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export interface BedRestState extends BedCell {
  readonly seat?: BlockId;
  readonly facing: HorizontalFacing;
}
export const BED_REST_ANCHOR_HEIGHT = 0.81;

export function bedOtherCell(x: number, y: number, z: number, state: BlockRenderState): BedCell | undefined {
  if (!state.bedPart || !state.facing) return undefined;
  const [dx, , dz] = horizontalFacingNormal(state.facing);
  const sign = state.bedPart === 'foot' ? 1 : -1;
  return { x: x + dx * sign, y, z: z + dz * sign };
}

export function isMatchingBedHalf(
  world: VoxelWorld,
  x: number,
  y: number,
  z: number,
  state: BlockRenderState,
): boolean {
  const other = bedOtherCell(x, y, z, state);
  if (!other || world.getBlock(other.x, other.y, other.z, false) !== world.getBlock(x, y, z, false))
    return false;
  const otherState = world.getBlockState(other.x, other.y, other.z);
  return (
    otherState?.facing === state.facing &&
    otherState?.bedPart === (state.bedPart === 'foot' ? 'head' : 'foot')
  );
}

/** Removes the one or two related cells in a single world mutation. */
export function clearBedBlocks(world: VoxelWorld, x: number, y: number, z: number): number {
  const state = world.getBlockState(x, y, z);
  const other = state && isMatchingBedHalf(world, x, y, z, state) ? bedOtherCell(x, y, z, state) : undefined;
  const changes = [{ x, y, z, block: BlockId.Air }];
  if (other) changes.push({ ...other, block: BlockId.Air });
  return world.applyBlockBatch(changes, { deferLighting: true }).applied;
}

export function bedHeadCell(x: number, y: number, z: number, facing: HorizontalFacing): BedCell {
  const [dx, , dz] = horizontalFacingNormal(facing);
  return { x: x + dx, y, z: z + dz };
}

function seatAt(
  world: VoxelWorld,
  x: number,
  y: number,
  z: number,
  block: BlockId,
): BedRestState | undefined {
  const state = world.getBlockState(x, y, z);
  if (decorOf(block)?.tall) {
    if (
      state?.half !== 'lower' ||
      world.getBlock(x, y + 1, z, false) !== block ||
      world.getBlockState(x, y + 1, z)?.half !== 'upper'
    )
      return undefined;
  } else if (blockCollisionBoxes(world, x, y + 1, z).length) return undefined;
  return { x, y, z, seat: block, facing: state?.facing ?? 'south' };
}

/** A bed is identified by its head, a seat by its bottom cell. */
export function resolveBedRest(world: VoxelWorld, x: number, y: number, z: number): BedRestState | undefined {
  const block = world.getBlock(x, y, z, false);
  if (decorOf(block)?.seat) {
    const seat = seatAt(world, x, y, z, block);
    return seat && findSeatExit(world, seat) ? seat : undefined;
  }
  if (!isBed(block)) return undefined;
  const state = world.getBlockState(x, y, z);
  if (!state?.facing || !state.bedPart || !isMatchingBedHalf(world, x, y, z, state)) return undefined;
  const head = state.bedPart === 'head' ? { x, y, z } : bedHeadCell(x, y, z, state.facing);
  return { ...head, facing: state.facing };
}

/** Canonical identity is the HEAD cell from `resolveBedRest` / `BedRestState`. */
export function isSameBed(
  a: Pick<BedRestState, 'x' | 'y' | 'z'>,
  b: Pick<BedRestState, 'x' | 'y' | 'z'>,
): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

export interface BedOccupantCandidate {
  readonly id: string;
  readonly connected?: boolean;
  readonly restingBed?: BedRestState;
  readonly survival?: { readonly dead: boolean };
}

/** Occupancy is derived from live players' `restingBed`; no second map. */
export function findBedOccupant<T extends BedOccupantCandidate>(
  players: Iterable<T>,
  rest: BedRestState,
  requesterId: string,
): T | undefined {
  for (const player of players) {
    if (player.id === requesterId || player.connected === false || player.survival?.dead) continue;
    const occupied = player.restingBed;
    if (occupied && isSameBed(occupied, rest)) return player;
  }
  return undefined;
}

export function isBedRestValid(world: VoxelWorld, rest: BedRestState): boolean {
  // The exit search is only needed on entry and departure, never on every tick.
  if (rest.seat) {
    const { x, y, z, seat } = rest;
    return world.getBlock(x, y, z, false) === seat && seatAt(world, x, y, z, seat)?.facing === rest.facing;
  }
  const current = resolveBedRest(world, rest.x, rest.y, rest.z);
  return current?.facing === rest.facing && current.seat === rest.seat;
}

export function bedRestPosition(rest: BedRestState): readonly [number, number, number] {
  const [dx, , dz] = horizontalFacingNormal(rest.facing);
  if (rest.seat) return [rest.x + 0.5 + dx * 0.06, rest.y, rest.z + 0.5 + dz * 0.06];
  return [rest.x - dx * 1.5 + 0.5, rest.y + BED_REST_ANCHOR_HEIGHT, rest.z - dz * 1.5 + 0.5];
}

export function bedRestCameraPosition(rest: BedRestState): readonly [number, number, number] {
  if (rest.seat) return [rest.x + 0.5, rest.y + 1.43, rest.z + 0.5];
  return [rest.x + 0.5, rest.y + 0.95, rest.z + 0.5];
}

// Prefer an adjacent floor at the current level. A slab or a carpet can
// change the actual foot height. Test the standing player's entire footprint,
// including high obstacles in the cell below (e.g. fences).
function findSeatExit(world: VoxelWorld, rest: BedRestState): readonly [number, number, number] | undefined {
  const [dx, , dz] = horizontalFacingNormal(rest.facing);
  const candidates = [
    [dx, dz],
    [-dz, dx],
    [dz, -dx],
    [-dx, -dz],
    [0, 0],
  ] as const;
  const half = PLAYER_WIDTH / 2;
  for (const dy of [0, -1, 1]) {
    if (dy === 1 && blockCollisionBoxes(world, rest.x, rest.y + 2, rest.z).length) continue;
    for (const [i, j] of candidates) {
      const x = rest.x + i,
        y = rest.y + dy,
        z = rest.z + j;
      if (!isInsidePlayableBlock(x, z) || y < 1 || y + PLAYER_HEIGHT > WORLD_HEIGHT) continue;
      // A seat on a narrow pier may have no adjacent floor. Stand on the
      // cushion, a little forward of the backrest, if there is headroom.
      const onSeat = dy === 1 && i === 0 && j === 0;
      if (dy === 1 && !onSeat && decorOf(world.getBlock(x, y - 1, z, false))?.seat) continue;
      const cx = x + 0.5 + (onSeat ? dx * 0.15 : 0);
      const cz = z + 0.5 + (onSeat ? dz * 0.15 : 0);
      const floor = blockCollisionBoxes(world, x, y - 1, z);
      let surface = -Infinity;
      for (const b of floor) {
        if (b.minX <= cx && b.maxX >= cx && b.minZ <= cz && b.maxZ >= cz && b.maxY <= y)
          surface = Math.max(surface, b.maxY);
      }
      if (!Number.isFinite(surface) || surface < rest.y - 1) continue;
      const carpet = decorOf(world.getBlock(x, y, z, false))?.kind === 'carpet';
      const feet = (carpet ? y + 1 / 16 : surface) + 0.01;
      const overlaps = (b: (typeof floor)[number]) =>
        b.maxX > cx - half &&
        b.minX < cx + half &&
        b.maxZ > cz - half &&
        b.minZ < cz + half &&
        b.maxY > feet &&
        b.minY < feet + PLAYER_HEIGHT;
      if (
        floor.some(overlaps) ||
        blockCollisionBoxes(world, x, y, z).some(overlaps) ||
        blockCollisionBoxes(world, x, y + 1, z).some(overlaps)
      )
        continue;
      return [cx, feet, cz];
    }
  }
}

/** Side exits first; never place standing feet in either bed half. */
export function bedExitPosition(world: VoxelWorld, rest: BedRestState): readonly [number, number, number] {
  const [dx, , dz] = horizontalFacingNormal(rest.facing);
  if (rest.seat) {
    const nearby = findSeatExit(world, rest);
    if (nearby) return nearby;
    // The player could have been walled in after sitting. Keep a last-resort
    // evacuation for forced releases, including disconnect and support loss.
    let y = rest.y + 1;
    while (
      blockCollisionBoxes(world, rest.x, y, rest.z).length ||
      blockCollisionBoxes(world, rest.x, y + 1, rest.z).length
    )
      y++;
    return [rest.x + 0.5, y + 0.01, rest.z + 0.5];
  }
  const footX = rest.x - dx;
  const footZ = rest.z - dz;
  const sideX = -dz;
  const sideZ = dx;
  const cells = [
    [footX + sideX, footZ + sideZ],
    [footX - sideX, footZ - sideZ],
    [rest.x + sideX, rest.z + sideZ],
    [rest.x - sideX, rest.z - sideZ],
    [footX - dx, footZ - dz],
    [rest.x + dx, rest.z + dz],
  ];
  for (const [x, z] of cells) {
    if (x === undefined || z === undefined) continue;
    if (!world.isSolid(x, rest.y - 1, z)) continue;
    if (
      blockCollisionBoxes(world, x, rest.y, z).length ||
      blockCollisionBoxes(world, x, rest.y + 1, z).length
    )
      continue;
    return [x + 0.5, rest.y + 0.01, z + 0.5];
  }
  return [footX + 0.5, rest.y + 1.01, footZ + 0.5];
}
