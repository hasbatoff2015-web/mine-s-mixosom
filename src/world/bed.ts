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

/** A rest is always identified by its head, regardless of the half clicked. */
export function resolveBedRest(world: VoxelWorld, x: number, y: number, z: number): BedRestState | undefined {
  const block = world.getBlock(x, y, z, false);
  if (decorOf(block)?.seat) {
    if (!decorOf(block)?.tall && blockCollisionBoxes(world, x, y + 1, z).length) return undefined;
    return { x, y, z, seat: block, facing: world.getBlockState(x, y, z)?.facing ?? 'south' };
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

/** Side exits first; never place standing feet in either bed half. */
export function bedExitPosition(world: VoxelWorld, rest: BedRestState): readonly [number, number, number] {
  const [dx, , dz] = horizontalFacingNormal(rest.facing);
  if (rest.seat) {
    for (const dy of [0, 1, -1, 2])
      for (const [i, j] of [
        [dx, dz],
        [-dz, dx],
        [dz, -dx],
        [-dx, -dz],
        [0, 0],
      ] as const) {
        const x = rest.x + i,
          y = rest.y + dy,
          z = rest.z + j;
        const floor = blockCollisionBoxes(world, x, y - 1, z).filter(
          (b) => b.minX <= x + 0.3 && b.maxX >= x + 0.7 && b.minZ <= z + 0.3 && b.maxZ >= z + 0.7,
        );
        if (!floor.length || Math.max(...floor.map((b) => b.maxY)) > y) continue;
        const carpet = decorOf(world.getBlock(x, y, z, false))?.kind === 'carpet';
        if (
          (carpet || !blockCollisionBoxes(world, x, y, z).length) &&
          !blockCollisionBoxes(world, x, y + 1, z).length
        )
          return [x + 0.5, y + 0.01 + (carpet ? 1 / 16 : 0), z + 0.5];
      }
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
