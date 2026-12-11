import type { HorizontalFacing } from '../blocks';
import { horizontalFacingNormal } from '../blocks/placement';
import {
  ANNOUNCEMENT_HEIGHT,
  ANNOUNCEMENT_WIDTH,
} from '../../shared/announcementBoard';
import {
  PAINTING_OUTER,
  PAINTING_RAIL,
  PAINTING_SELECTION_DEPTH,
  PAINTING_SELECTION_INSET,
  paintingRotateLocal,
  paintingViewerLeft,
  type PaintingAabb,
} from './painting';

export interface AnnouncementCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly u: number;
  readonly v: number;
}

/** Viewer's right when looking at the front. Opposite of `paintingViewerLeft`. */
export function announcementViewerRight(facing: HorizontalFacing): { readonly x: number; readonly z: number } {
  const left = paintingViewerLeft(facing);
  return { x: -left.x, z: -left.z };
}

/** Anchor is the viewer's lower-left cell. `u` grows to the viewer's right, `v` grows up. */
export function announcementCells(
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  facing: HorizontalFacing,
): AnnouncementCell[] {
  const right = announcementViewerRight(facing);
  const cells: AnnouncementCell[] = [];
  for (let v = 0; v < ANNOUNCEMENT_HEIGHT; v += 1) {
    for (let u = 0; u < ANNOUNCEMENT_WIDTH; u += 1) {
      cells.push({
        x: anchorX + right.x * u,
        y: anchorY + v,
        z: anchorZ + right.z * u,
        u,
        v,
      });
    }
  }
  return cells;
}

export function announcementAnchorFromCell(
  x: number,
  y: number,
  z: number,
  facing: HorizontalFacing,
  u: number,
  v: number,
): { readonly x: number; readonly y: number; readonly z: number } {
  const right = announcementViewerRight(facing);
  return { x: x - right.x * u, y: y - v, z: z - right.z * u };
}

/** Wall cell directly behind this occupancy cell. */
export function announcementSupportOf(
  x: number,
  y: number,
  z: number,
  facing: HorizontalFacing,
): { readonly x: number; readonly y: number; readonly z: number } {
  const [nx, , nz] = horizontalFacingNormal(facing);
  return { x: x - nx, y, z: z - nz };
}

export function announcementCenter(
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  facing: HorizontalFacing,
): { readonly x: number; readonly y: number; readonly z: number } {
  const right = announcementViewerRight(facing);
  return {
    x: anchorX + 0.5 + right.x * (ANNOUNCEMENT_WIDTH - 1) / 2,
    y: anchorY + 0.5 + (ANNOUNCEMENT_HEIGHT - 1) / 2,
    z: anchorZ + 0.5 + right.z * (ANNOUNCEMENT_WIDTH - 1) / 2,
  };
}

/** Outer wooden frame in blocks. Same inset and rail thickness as a collectible painting. */
export function announcementFrameSize(): {
  readonly width: number;
  readonly height: number;
  readonly artWidth: number;
  readonly artHeight: number;
} {
  const width = ANNOUNCEMENT_WIDTH - (1 - PAINTING_OUTER);
  const height = ANNOUNCEMENT_HEIGHT - (1 - PAINTING_OUTER);
  return {
    width,
    height,
    artWidth: width - PAINTING_RAIL * 2,
    artHeight: height - PAINTING_RAIL * 2,
  };
}

/** One cell of the surface, with no gap between neighbours, so any part of the board can be used. */
export function announcementCellHitLocalBox(facing: HorizontalFacing): PaintingAabb {
  const depth = PAINTING_SELECTION_DEPTH;
  const corners: Array<readonly [number, number]> = [[0, 0], [1, 0], [0, depth], [1, depth]];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of corners) {
    const point = paintingRotateLocal(x, z, facing);
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  return { minX, maxX, minY: 0, maxY: 1, minZ, maxZ };
}

/**
 * Highlight of the whole 4×3 frame, expressed in the hit cell's local coordinates.
 * Raycasts keep the per-cell box so neighbouring air is not selected.
 */
export function announcementOutlineLocalBox(
  facing: HorizontalFacing,
  u: number,
  v: number,
): PaintingAabb {
  const inset = PAINTING_SELECTION_INSET;
  const depth = PAINTING_SELECTION_DEPTH;
  const xs = [inset, ANNOUNCEMENT_WIDTH - inset];
  const zs = [0, depth];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const x of xs) {
    for (const z of zs) {
      const point = paintingRotateLocal(x, z, facing);
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minZ = Math.min(minZ, point.z);
      maxZ = Math.max(maxZ, point.z);
    }
  }
  const right = announcementViewerRight(facing);
  return {
    minX: minX - right.x * u,
    maxX: maxX - right.x * u,
    minY: inset - v,
    maxY: ANNOUNCEMENT_HEIGHT - inset - v,
    minZ: minZ - right.z * u,
    maxZ: maxZ - right.z * u,
  };
}
