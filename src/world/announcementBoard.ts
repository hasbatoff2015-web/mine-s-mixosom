import { BlockId, getBlockDefinition, type HorizontalFacing } from '../blocks';
import { isValidWorldY } from '../core/constants';
import { isAnnouncementBoardId } from '../../shared/announcementBoard';
import { gameplayMayMutateBlock } from './worldBorder';
import { canAttachToFace } from './placement';
import type { VoxelWorld } from './World';
import {
  announcementAnchorFromCell,
  announcementCells,
  announcementSupportOf,
  type AnnouncementCell,
} from './announcementGeometry';

export {
  announcementAnchorFromCell,
  announcementCellHitLocalBox,
  announcementCells,
  announcementCenter,
  announcementFrameSize,
  announcementOutlineLocalBox,
  announcementSupportOf,
  announcementViewerRight,
} from './announcementGeometry';
export type { AnnouncementCell } from './announcementGeometry';

function cellAcceptsBoard(world: VoxelWorld, x: number, y: number, z: number): boolean {
  const block = world.getBlock(x, y, z, false);
  if (block === BlockId.Air) return true;
  if (block === BlockId.AnnouncementBoard || block === BlockId.CollectiblePainting || block === BlockId.OakSign) {
    return false;
  }
  const definition = getBlockDefinition(block);
  if (definition.liquid === true) return false;
  return definition.replaceable === true;
}

export function planAnnouncementBoard(
  world: VoxelWorld,
  x: number,
  y: number,
  z: number,
  normal: { readonly x: number; readonly y: number; readonly z: number },
):
  | { ok: true; facing: HorizontalFacing; cells: readonly AnnouncementCell[] }
  | { ok: false; reason: 'no-anchor' | 'announcement-space' | 'occupied' } {
  const vertical = Math.abs(normal.y) <= 0.5 && (Math.abs(normal.x) > 0.5 || Math.abs(normal.z) > 0.5);
  if (!vertical) return { ok: false, reason: 'no-anchor' };
  const facing = normal.z > 0.5 ? 'south' : normal.z < -0.5 ? 'north' : normal.x > 0.5 ? 'east' : 'west';
  const cells = announcementCells(x, y, z, facing);
  for (const cell of cells) {
    if (!isValidWorldY(cell.y) || !gameplayMayMutateBlock(cell.x, cell.z)) {
      return { ok: false, reason: 'announcement-space' };
    }
    if (!cellAcceptsBoard(world, cell.x, cell.y, cell.z)) return { ok: false, reason: 'occupied' };
    const support = announcementSupportOf(cell.x, cell.y, cell.z, facing);
    if (!canAttachToFace(world, support.x, support.y, support.z, normal)) {
      return { ok: false, reason: 'no-anchor' };
    }
  }
  return { ok: true, facing, cells };
}

/**
 * Remove every occupancy cell of the board that contains this coordinate.
 * Reads state before the cells become air. Returns undefined when the cell is not a board.
 */
export function clearAnnouncementOccupancy(
  world: VoxelWorld,
  x: number,
  y: number,
  z: number,
): { readonly id: string; readonly facing: HorizontalFacing; readonly x: number; readonly y: number; readonly z: number } | undefined {
  const state = world.getBlockState(x, y, z);
  const id = state?.announcementBoardId;
  if (!isAnnouncementBoardId(id)) return undefined;
  const facing = state?.facing ?? 'south';
  const u = state?.boardU ?? 0;
  const v = state?.boardV ?? 0;
  const anchor = announcementAnchorFromCell(x, y, z, facing, u, v);
  const cells = announcementCells(anchor.x, anchor.y, anchor.z, facing);
  const mutations = cells
    .filter((cell) => world.getBlock(cell.x, cell.y, cell.z, false) === BlockId.AnnouncementBoard)
    .map((cell) => ({ x: cell.x, y: cell.y, z: cell.z, block: BlockId.Air as BlockId }));
  if (mutations.length > 0) world.applyBlockBatch(mutations, { deferLighting: true });
  return { id: id.toLowerCase(), facing, x: anchor.x, y: anchor.y, z: anchor.z };
}
