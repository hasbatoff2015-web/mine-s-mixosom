/**
 * Rendering wrappers over simulation block geometry: Three.js matrices,
 * selection outlines, torch tilt, and lantern/chain mesh UVs.
 *
 * Collision, selection AABBs, placement normals, and neighbor shapes live in
 * `src/world/blockGeometry.ts`. Re-exports keep meshers on one definition set.
 */

import * as THREE from 'three';
import { BED_SHEET_KEY, BED_SHEET_SIZE, SIGN_SHEET_KEY } from './TextureAtlas';

export type BedFaceDirection = 'east' | 'west' | 'up' | 'down' | 'south' | 'north';
export interface BedFaceTexture {
  readonly uv: readonly [number, number, number, number];
  readonly rotation: 0 | 90 | 180 | 270;
}
export interface BedVisualPart {
  readonly texture: typeof BED_SHEET_KEY;
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly faces: Partial<Record<BedFaceDirection, BedFaceTexture>>;
}

// Source pixels, top left origin. On both halves the four outer columns of
// each side strip are timber, and the eight inner columns are fabric.
function bedFace(u0: number, v0: number, u1: number, v1: number, rotation: BedFaceTexture['rotation'] = 0): BedFaceTexture {
  const size = BED_SHEET_SIZE;
  return { uv: [u0 / size, 1 - v1 / size, u1 / size, 1 - v0 / size], rotation };
}

function bedLeg(x: number, z: number, row: number, north: number): BedVisualPart {
  const side = (offset: number) => {
    const u = 100 + ((north + offset) % 4) * 6;
    return bedFace(u, row + 6, u + 6, row + 12);
  };
  return {
    texture: BED_SHEET_KEY, center: [x / 16, 1.5 / 16, z / 16], size: [3 / 16, 3 / 16, 3 / 16],
    faces: { north: side(0), west: side(1), south: side(2), east: side(3), down: bedFace(112, row, 118, row + 6) },
  };
}

/** Both the timber rim and the inset quilt run through the seam without end faces. */
function buildBedHalf(head: boolean): readonly BedVisualPart[] {
  const v = head ? 12 : 56;
  const frame: BedVisualPart = {
    texture: BED_SHEET_KEY, center: [0, 4 / 16, 0], size: [1, 2 / 16, 1],
    faces: {
      up: bedFace(56, v, 88, v + 32), down: bedFace(56, v, 88, v + 32),
      west: bedFace(0, v, 4, v + 32, 270), east: bedFace(52, v, 56, v + 32, 90),
      ...(head ? { north: bedFace(12, 0, 44, 4, 180) } : { south: bedFace(44, 44, 76, 48, 180) }),
    },
  };
  const start = head ? 28 : 56;
  const quilt: BedVisualPart = {
    texture: BED_SHEET_KEY, center: [0, 7 / 16, (head ? 4 : -0.25) / 16],
    size: [15 / 16, 4 / 16, (head ? 8 : 15.5) / 16],
    faces: {
      up: bedFace(12, start, 44, v + 32),
      west: bedFace(4, start, 12, v + 32, 270), east: bedFace(44, start, 52, v + 32, 90),
      ...(head ? { north: bedFace(12, 28, 44, 32, 180) } : { south: bedFace(44, 48, 76, 56, 180) }),
    },
  };
  if (!head) return [frame, quilt, bedLeg(-6, 6, 36, 2), bedLeg(6, 6, 24, 3)];

  // The pillow's painted outline is wholly inside the raised cushion footprint.
  // Its sides and the exposed sheet use only fabric, never the wood stripe.
  const sheet: BedVisualPart = {
    texture: BED_SHEET_KEY, center: [0, 6.25 / 16, -3.75 / 16], size: [15 / 16, 2.5 / 16, 7.5 / 16],
    faces: {
      up: bedFace(12, 12, 44, 28), north: bedFace(12, 4, 44, 12, 180),
      west: bedFace(4, 12, 12, 28, 270), east: bedFace(44, 12, 52, 28, 90),
    },
  };
  const pillow: BedVisualPart = {
    texture: BED_SHEET_KEY, center: [0, 8.25 / 16, -3.75 / 16], size: [11.5 / 16, 1.5 / 16, 6.5 / 16],
    faces: {
      up: bedFace(16, 13, 40, 27), north: bedFace(16, 13, 40, 16), south: bedFace(16, 24, 40, 27),
      west: bedFace(16, 13, 19, 27, 270), east: bedFace(37, 13, 40, 27, 90),
    },
  };
  return [frame, quilt, bedLeg(-6, -6, 0, 1), bedLeg(6, -6, 12, 0), sheet, pillow];
}

const BED_HEAD = buildBedHalf(true);
const BED_FOOT = buildBedHalf(false);

export function bedVisualParts(part: 'head' | 'foot'): readonly BedVisualPart[] {
  return part === 'head' ? BED_HEAD : BED_FOOT;
}

/** Full two-cell bed for inventory/held preview, centered on the origin. */
export function bedItemVisualParts(): readonly BedVisualPart[] {
  return [
    ...bedVisualParts('head').map((part) => ({
      ...part,
      center: [part.center[0], part.center[1], part.center[2] - 0.5] as const,
    })),
    ...bedVisualParts('foot').map((part) => ({
      ...part,
      center: [part.center[0], part.center[1], part.center[2] + 0.5] as const,
    })),
  ];
}

export interface SignVisualPart {
  readonly texture: typeof SIGN_SHEET_KEY;
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly faces: Partial<Record<BedFaceDirection, BedFaceTexture>>;
}

// sign.png: 128×64, in 2× logical texels. The darker post grain runs vertically.
function signFace(u0: number, v0: number, u1: number, v1: number, rotation: BedFaceTexture['rotation'] = 0): BedFaceTexture {
  return { uv: [u0 / 64, 1 - v1 / 32, u1 / 64, 1 - v0 / 32], rotation };
}

const SIGN_BOARD: SignVisualPart['faces'] = {
  south: signFace(2, 2, 26, 14), // front, same +Z face as SignRenderer text
  north: signFace(28, 2, 52, 14),
  west: signFace(0, 2, 2, 14),
  east: signFace(26, 2, 28, 14),
  up: signFace(2, 0, 26, 2),
  down: signFace(26, 0, 50, 2),
};
const SIGN_POST: SignVisualPart['faces'] = {
  south: signFace(2, 16, 4, 30),
  north: signFace(6, 16, 8, 30),
  west: signFace(0, 16, 2, 30),
  east: signFace(4, 16, 6, 30),
};

const SIGN_TRIM: SignVisualPart['faces'] = {
  south: signFace(2, 16, 3.5, 30, 90),
  up: signFace(2, 0, 26, 1), down: signFace(26, 1, 50, 2),
  west: signFace(2, 14, 3, 16), east: signFace(4, 14, 5, 16),
};
const SIGN_CLEAT: SignVisualPart['faces'] = {
  west: signFace(0, 16, 1, 24), east: signFace(4, 16, 5, 24),
  up: signFace(2, 14, 4, 15), down: signFace(4, 15, 6, 16),
};

function buildSign(wall: boolean): readonly SignVisualPart[] {
  const y = wall ? 8 : 12;
  const z = wall ? -7 : 0;
  // SignRenderer anchors all four lines to part zero's +Z face (90% × 72%).
  // Raised rails begin outside that area. Rear cleats alone touch the wall.
  const parts: SignVisualPart[] = [{
    texture: SIGN_SHEET_KEY, center: [0, y / 16, z / 16], size: [1, 8 / 16, 1 / 16], faces: SIGN_BOARD,
  }];
  for (const dy of [-3.5, 3.5]) parts.push({
    texture: SIGN_SHEET_KEY, center: [0, (y + dy) / 16, (z + 0.75) / 16],
    size: [15 / 16, 0.75 / 16, 0.5 / 16], faces: SIGN_TRIM,
  });
  if (wall) {
    for (const x of [-6, 6]) parts.push({
      texture: SIGN_SHEET_KEY, center: [x / 16, y / 16, -7.75 / 16],
      size: [2 / 16, 6 / 16, 0.5 / 16], faces: SIGN_CLEAT,
    });
  } else {
    parts.push({
      texture: SIGN_SHEET_KEY, center: [0, 4.75 / 16, 0], size: [1.5 / 16, 6.5 / 16, 1 / 16], faces: SIGN_POST,
    }, {
      texture: SIGN_SHEET_KEY, center: [0, 0.75 / 16, 0], size: [2 / 16, 1.5 / 16, 2 / 16],
      faces: { up: signFace(2, 14, 4, 16), south: signFace(2, 27, 4, 30), north: signFace(6, 27, 8, 30),
        west: signFace(0, 27, 2, 30), east: signFace(4, 27, 6, 30) },
    });
  }
  return parts;
}

const FLOOR_SIGN = buildSign(false);
const WALL_SIGN = buildSign(true);

export function signVisualParts(attachment: 'floor' | 'wall'): readonly SignVisualPart[] {
  return attachment === 'wall' ? WALL_SIGN : FLOOR_SIGN;
}
import type {
  BlockAttachment,
  BlockDefinition,
  BlockRenderState,
  HorizontalFacing,
  StairShape,
} from '../blocks';
import { occupiedDoorFacing } from '../blocks';
import {
  ENCHANTING_TABLE_BOX,
  DOOR_THICKNESS,
  LADDER_DEPTH,
  TORCH_HEIGHT,
  TORCH_WALL_INSET,
  TORCH_WIDTH,
  attachmentNormal as simAttachmentNormal,
  defaultRailShape,
  defaultSlabType,
  defaultStairFacing,
  defaultStairHalf,
  facingVector as simFacingVector,
  fenceConnections,
  fenceLocalBoxes,
  ladderPlaneLocal,
  lanternSelectionLocalBox,
  chainSelectionLocalBox,
  leverHandleAngle,
  railLocalBoxes,
  resolveRailShape,
  resolveStairShape,
  signLocalBoxes,
  slabLocalBoxes,
  stairLocalBoxes,
  type BlockNeighborView,
  type LocalBox,
} from '../world/blockGeometry';
import { paintingSelectionLocalBox } from '../world/painting';
import { announcementOutlineLocalBox } from '../world/announcementGeometry';

export type { BlockNeighborView, GeometryVec3, LocalBox } from '../world/blockGeometry';

export {
  CACTUS_BOX,
  CHEST_BOX,
  CROSS_BOX,
  COBWEB_BOX,
  DOOR_THICKNESS,
  FARMLAND_BOX,
  FIRE_BOX,
  FULL_BLOCK,
  LADDER_DEPTH,
  LADDER_PLANE,
  TORCH_HEIGHT,
  TORCH_WALL_INSET,
  TORCH_WIDTH,
  WIRE_BOX,
  ENCHANTING_TABLE_BOX,
  blockOccludesFaces,
  buttonLocalBoxes,
  chainSelectionLocalBox,
  controlLocalBoxes,
  defaultRailShape,
  defaultSlabType,
  defaultStairFacing,
  defaultStairHalf,
  doorLocalBox,
  signLocalBoxes,
  fenceConnects,
  fenceConnections,
  fenceLocalBoxes,
  isolatedRailShapeFromYaw,
  isHangingLantern,
  isRailAt,
  ladderPlaneLocal,
  lanternSelectionLocalBox,
  leverHandleAngle,
  leverLocalBoxes,
  railConnectsToward,
  railEndDirections,
  railLocalBoxes,
  railRunsEastWest,
  railTextureYaw,
  resolveRailShape,
  resolveStairShape,
  selectionLocalBoxes,
  selectionShapeKey,
  slabLocalBoxes,
  stairLocalBoxes,
} from '../world/blockGeometry';

export type TextureUvRect = readonly [u0: number, v0: number, u1: number, v1: number];

export function doorHalfTexture(
  half: BlockRenderState['half'],
  textures: Pick<BlockDefinition, 'textures'>['textures'],
): string {
  return half === 'upper'
    ? (textures.top ?? 'block/oak_door_upper')
    : (textures.bottom ?? textures.all ?? 'block/oak_door');
}

export interface OrientedSelectionBox {
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly matrix: THREE.Matrix4;
}

const _wall = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _axis = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _rotation = new THREE.Matrix4();
const _offset = new THREE.Matrix4();
const _scale = new THREE.Matrix4();

/** Flame tilts away from the supporting wall. Positive used to pitch the flame into the wall. */
export const TORCH_WALL_TILT = -0.40;
/** Authored 2× torch texture regions, in atlas-tile space with v=0 at the image bottom. */
export const TORCH_SIDE_UV = [14 / 32, 0, 18 / 32, 16 / 32] as const;
export const TORCH_TOP_UV = [14 / 32, 16 / 32, 18 / 32, 20 / 32] as const;
export const TORCH_BOTTOM_UV = [14 / 32, 0, 18 / 32, 4 / 32] as const;

export function facingVector(facing: HorizontalFacing, target = new THREE.Vector3()): THREE.Vector3 {
  const v = simFacingVector(facing);
  return target.set(v.x, v.y, v.z);
}

export function torchOrigin(
  x: number,
  y: number,
  z: number,
  attachment: BlockAttachment,
  facing: HorizontalFacing,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  target.set(x + 0.5, y + (attachment === 'wall' ? 0.2 : 0), z + 0.5);
  if (attachment === 'wall') {
    target.addScaledVector(facingVector(facing, _wall), -0.5 + TORCH_WALL_INSET);
  }
  return target;
}

export function torchTiltAxis(
  attachment: BlockAttachment,
  facing: HorizontalFacing,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  if (attachment !== 'wall') return target.set(1, 0, 0);
  return target.crossVectors(facingVector(facing, _wall), _up).normalize();
}

/**
 * Maps local torch space (base at y=0, flame at y=TORCH_HEIGHT, XZ centered)
 * into the voxel cell. Wall torches offset by half-width along facing so the
 * back face sits on the supporting wall instead of centering in the cell.
 */
export function torchLocalMatrix(
  x: number,
  y: number,
  z: number,
  attachment: BlockAttachment,
  facing: HorizontalFacing,
  extraYaw = 0,
): THREE.Matrix4 {
  torchOrigin(x, y, z, attachment, facing, _origin);
  const tilt = attachment === 'wall' ? TORCH_WALL_TILT : 0;
  torchTiltAxis(attachment, facing, _axis);
  const matrix = new THREE.Matrix4().makeTranslation(_origin.x, _origin.y, _origin.z);
  matrix.multiply(_rotation.makeRotationAxis(_axis, tilt));
  if (attachment === 'wall') {
    facingVector(facing, _wall);
    matrix.multiply(_offset.makeTranslation(
      _wall.x * TORCH_WIDTH * 0.5,
      0,
      _wall.z * TORCH_WIDTH * 0.5,
    ));
  }
  if (extraYaw !== 0) matrix.multiply(new THREE.Matrix4().makeRotationY(extraYaw));
  return matrix;
}

export function torchEndpoints(
  x: number,
  y: number,
  z: number,
  attachment: BlockAttachment,
  facing: HorizontalFacing,
): { base: THREE.Vector3; flame: THREE.Vector3 } {
  const matrix = torchLocalMatrix(x, y, z, attachment, facing);
  return {
    base: new THREE.Vector3(0, 0.02, 0).applyMatrix4(matrix),
    flame: new THREE.Vector3(0, TORCH_HEIGHT - 0.04, 0).applyMatrix4(matrix),
  };
}

export function attachmentNormal(
  attachment: BlockAttachment,
  facing: HorizontalFacing,
): THREE.Vector3 {
  const v = simAttachmentNormal(attachment, facing);
  return new THREE.Vector3(v.x, v.y, v.z);
}

function surfaceBasis(attachment: BlockAttachment, facing: HorizontalFacing): THREE.Matrix4 {
  const normal = attachmentNormal(attachment, facing);
  const localZ = attachment === 'wall' ? new THREE.Vector3(0, 1, 0) : facingVector(facing);
  const localX = new THREE.Vector3().crossVectors(normal, localZ);
  if (localX.lengthSq() < 1e-6) localX.set(1, 0, 0);
  localX.normalize();
  return new THREE.Matrix4().makeBasis(localX, normal, localZ);
}

function boxFromSize(
  center: THREE.Vector3,
  size: readonly [number, number, number],
  basis?: THREE.Matrix4,
): OrientedSelectionBox {
  const matrix = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z);
  if (basis) matrix.multiply(basis);
  matrix.multiply(_scale.makeScale(size[0], size[1], size[2]));
  return { center: [center.x, center.y, center.z], size, matrix };
}

function selectionBoxesFromLocal(x: number, y: number, z: number, boxes: readonly LocalBox[]): OrientedSelectionBox[] {
  return boxes.map((box) => boxFromSize(
    new THREE.Vector3(
      x + (box.minX + box.maxX) / 2,
      y + (box.minY + box.maxY) / 2,
      z + (box.minZ + box.maxZ) / 2,
    ),
    [
      Math.max(0.01, box.maxX - box.minX) + 0.008,
      Math.max(0.01, box.maxY - box.minY) + 0.008,
      Math.max(0.01, box.maxZ - box.minZ) + 0.008,
    ],
  ));
}

/** Pixel rectangles within one animation frame, v measured from the top. */
function lanternMcUv(u0: number, vTop: number, u1: number, vBottom: number): TextureUvRect {
  return [u0 / 16, 1 - vBottom / 16, u1 / 16, 1 - vTop / 16];
}

export const LANTERN_BODY_SIDE_UV = lanternMcUv(0.5, 3, 5.5, 8);
export const LANTERN_BODY_END_UV = lanternMcUv(0, 9, 6, 15);
/** Backwards-compatible name for consumers that only need the body's U extent. */
export const LANTERN_BODY_UV = LANTERN_BODY_END_UV;
export const LANTERN_CAP_SIDE_UV = lanternMcUv(1, 0, 5, 2);
export const LANTERN_CAP_END_UV = lanternMcUv(1, 10, 5, 14);
export const LANTERN_STANDING_HANGER_UV = lanternMcUv(11, 1, 14, 3);
export const LANTERN_HANGING_HANGER_UV = lanternMcUv(11, 1, 14, 5);
export const LANTERN_HANGING_CHAIN_UV = lanternMcUv(11, 6, 14, 12);
export const CHAIN_PLANE_A_UV: TextureUvRect = [0, 0, 3 / 16, 1];
export const CHAIN_PLANE_B_UV: TextureUvRect = [3 / 16, 0, 6 / 16, 1];

export interface LanternMeshCuboid {
  readonly box: LocalBox;
  readonly uvDown?: TextureUvRect;
  readonly uvUp?: TextureUvRect;
  readonly uvSide: TextureUvRect;
}

export interface LanternMeshPlane {
  readonly corners: readonly (readonly [number, number, number])[];
  readonly uv: TextureUvRect;
}

/** A recessed glass chamber between projecting iron rims. The cap carries the bail. */
export function lanternMeshCuboids(state: BlockRenderState | undefined): readonly LanternMeshCuboid[] {
  const y = state?.attachment === 'ceiling' ? 1 : 0;
  const layer = (width: number, lo: number, hi: number): LocalBox => {
    const edge = (16 - width) / 32;
    return { minX: edge, minY: (y + lo) / 16, minZ: edge, maxX: 1 - edge, maxY: (y + hi) / 16, maxZ: 1 - edge };
  };
  return [
    {
      box: layer(6, 0, 1),
      uvDown: LANTERN_BODY_END_UV,
      uvUp: LANTERN_BODY_END_UV,
      uvSide: lanternMcUv(0, 8, 6, 9),
    },
    { box: layer(5, 1, 6), uvSide: LANTERN_BODY_SIDE_UV },
    {
      box: layer(6, 6, 7),
      uvDown: LANTERN_BODY_END_UV,
      uvUp: LANTERN_BODY_END_UV,
      uvSide: lanternMcUv(0, 2, 6, 3),
    },
    {
      box: layer(4, 7, 9),
      uvUp: LANTERN_CAP_END_UV,
      uvSide: LANTERN_CAP_SIDE_UV,
    },
  ];
}

// Fold each link slightly around its middle. A flat link viewed edge-on
// disappears entirely, leaving the two neighbouring links suspended in air.
function linkPlanes(
  uv: TextureUvRect, bottom: number, top: number, across: boolean,
): LanternMeshPlane[] {
  const point = (u: number, y: number): readonly [number, number, number] => {
    const v = u * 0.42 + (u === 0 ? 0.5 : 0);
    return across ? [(8 + u) / 16, y / 16, (8 + v) / 16] : [(8 - v) / 16, y / 16, (8 + u) / 16];
  };
  const mid = (uv[0] + uv[2]) / 2;
  return [-1.5, 0].map((u) => ({
    corners: [point(u, bottom), point(u + 1.5, bottom), point(u + 1.5, top), point(u, top)],
    uv: [u < 0 ? uv[0] : mid, uv[1], u < 0 ? mid : uv[2], uv[3]],
  }));
}

const HANGING_LINKS = [
  ...linkPlanes(LANTERN_HANGING_HANGER_UV, 11, 15, true),
  ...linkPlanes(LANTERN_HANGING_CHAIN_UV, 10, 16, false),
];
const CHAIN_LINKS = [
  ...linkPlanes(CHAIN_PLANE_A_UV, 0, 16, true),
  ...linkPlanes(CHAIN_PLANE_B_UV, 0, 16, false),
];

/** The hanging bail meets the chain above at exactly the same cross-section. */
export function lanternHangerPlanes(state: BlockRenderState | undefined): readonly LanternMeshPlane[] {
  const hang = state?.attachment === 'ceiling';
  const mid = 8 / 16;
  const half = 1.5 / 16;
  if (!hang) {
    const y0 = 9 / 16;
    const y1 = 11 / 16;
    return [
      {
        corners: [[mid - half, y0, mid], [mid + half, y0, mid], [mid + half, y1, mid], [mid - half, y1, mid]],
        uv: LANTERN_STANDING_HANGER_UV,
      },
      {
        corners: [[mid, y0, mid - half], [mid, y0, mid + half], [mid, y1, mid + half], [mid, y1, mid - half]],
        uv: LANTERN_STANDING_HANGER_UV,
      },
    ];
  }
  return HANGING_LINKS;
}

export { railRenderQuads, RAIL_SURFACE_EPSILON, RAIL_CORNER_UV, type RailRenderQuad } from './trackGeometry';

export interface ChainMeshPlane {
  readonly corners: readonly (readonly [number, number, number])[];
  readonly uv: TextureUvRect;
}

export function chainMeshPlanes(): readonly ChainMeshPlane[] {
  return CHAIN_LINKS;
}

export function selectionBoxesForBlock(
  definition: Pick<BlockDefinition, 'renderShape'>,
  state?: BlockRenderState,
  x = 0,
  y = 0,
  z = 0,
  world?: BlockNeighborView,
  stairShape: StairShape = 'straight',
): OrientedSelectionBox[] {
  switch (definition.renderShape) {
    case 'torch': return [torchSelectionBox(x, y, z, state)];
    case 'button': return [buttonSelectionBox(x, y, z, state)];
    case 'lever': return leverSelectionBoxes(x, y, z, state);
    case 'pressure_plate': return [pressurePlateSelectionBox(x, y, z, state)];
    case 'wire': return [wireSelectionBox(x, y, z)];
    case 'door': return [doorSelectionBox(x, y, z, state)];
    case 'ladder': return [ladderSelectionBox(x, y, z, state)];
    case 'cross': return [crossSelectionBox(x, y, z)];
    case 'fire': return [crossSelectionBox(x, y, z)];
    case 'portal': return [crossSelectionBox(x, y, z)];
    case 'stairs': {
      const shape = world ? resolveStairShape(world, x, y, z, state) : stairShape;
      return selectionBoxesFromLocal(
        x, y, z,
        stairLocalBoxes(defaultStairFacing(state), defaultStairHalf(state), shape),
      );
    }
    case 'slab':
      return selectionBoxesFromLocal(x, y, z, slabLocalBoxes(defaultSlabType(state)));
    case 'chest':
      return selectionBoxesFromLocal(x, y, z, [{
        minX: 1 / 16, minY: 0, minZ: 1 / 16,
        maxX: 15 / 16, maxY: 14 / 16, maxZ: 15 / 16,
      }]);
    case 'fence': {
      const connections = world
        ? fenceConnections(world, x, y, z)
        : { north: false, south: false, east: false, west: false };
      return selectionBoxesFromLocal(x, y, z, fenceLocalBoxes(connections, 1));
    }
    case 'rail':
      return selectionBoxesFromLocal(
        x, y, z,
        railLocalBoxes(world ? resolveRailShape(world, x, y, z) : defaultRailShape(state)),
      );
    case 'lantern':
      return selectionBoxesFromLocal(x, y, z, [lanternSelectionLocalBox(state)]);
    case 'chain':
      return selectionBoxesFromLocal(x, y, z, [chainSelectionLocalBox()]);
    case 'farmland':
      return selectionBoxesFromLocal(x, y, z, [{
        minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 15 / 16, maxZ: 1,
      }]);
    case 'enchanting_table':
      return selectionBoxesFromLocal(x, y, z, [ENCHANTING_TABLE_BOX]);
    case 'bed':
      return selectionBoxesFromLocal(x, y, z, [{
        minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 9 / 16, maxZ: 1,
      }]);
    case 'sign':
      return selectionBoxesFromLocal(x, y, z, signLocalBoxes(state));
    case 'painting':
      return selectionBoxesFromLocal(x, y, z, [paintingSelectionLocalBox(state?.facing ?? 'south')]);
    case 'announcement':
      return selectionBoxesFromLocal(x, y, z, [announcementOutlineLocalBox(
        state?.facing ?? 'south',
        state?.boardU ?? 0,
        state?.boardV ?? 0,
      )]);
    case 'cube': return [cubeSelectionBox(x, y, z)];
  }
}

function cubeSelectionBox(x: number, y: number, z: number): OrientedSelectionBox {
  return boxFromSize(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5), [1.008, 1.008, 1.008]);
}

function torchSelectionBox(
  x: number,
  y: number,
  z: number,
  state: BlockRenderState | undefined,
): OrientedSelectionBox {
  const attachment = state?.attachment ?? 'floor';
  const facing = state?.facing ?? 'north';
  const local = torchLocalMatrix(x, y, z, attachment, facing);
  const center = new THREE.Vector3(0, TORCH_HEIGHT * 0.5, 0).applyMatrix4(local);
  const matrix = local
    .multiply(_offset.makeTranslation(0, TORCH_HEIGHT * 0.5, 0))
    .multiply(_scale.makeScale(TORCH_WIDTH, TORCH_HEIGHT, TORCH_WIDTH));
  return {
    center: [center.x, center.y, center.z],
    size: [TORCH_WIDTH, TORCH_HEIGHT, TORCH_WIDTH],
    matrix,
  };
}

export function buttonSelectionBox(
  x: number,
  y: number,
  z: number,
  state: BlockRenderState | undefined,
): OrientedSelectionBox {
  const attachment = state?.attachment ?? 'wall';
  const facing = state?.facing ?? 'south';
  const depth = state?.powered ? 0.06 : 0.125;
  const normal = attachmentNormal(attachment, facing);
  const basis = surfaceBasis(attachment, facing);
  const surface = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5).addScaledVector(normal, -0.5);
  const center = surface.clone().addScaledVector(normal, depth / 2);
  return boxFromSize(center, [0.375, depth, 0.22], basis);
}

export function leverSelectionBoxes(
  x: number,
  y: number,
  z: number,
  state: BlockRenderState | undefined,
): OrientedSelectionBox[] {
  const attachment = state?.attachment ?? 'floor';
  const facing = state?.facing ?? 'north';
  const normal = attachmentNormal(attachment, facing);
  const basis = surfaceBasis(attachment, facing);
  const surface = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5).addScaledVector(normal, -0.5);
  const baseThickness = 0.125;
  const baseCenter = surface.clone().addScaledVector(normal, baseThickness / 2);
  const handleLength = 0.625;
  const pivot = surface.clone().addScaledVector(normal, baseThickness);
  const handleMatrix = new THREE.Matrix4()
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(basis)
    .multiply(new THREE.Matrix4().makeRotationX(leverHandleAngle(state?.powered === true)))
    .multiply(new THREE.Matrix4().makeTranslation(0, handleLength / 2, 0))
    .multiply(_scale.makeScale(0.125, handleLength, 0.125));
  return [
    boxFromSize(baseCenter, [0.5, baseThickness, 0.375], basis),
    { center: [pivot.x, pivot.y, pivot.z], size: [0.125, handleLength, 0.125], matrix: handleMatrix },
  ];
}

function pressurePlateSelectionBox(
  x: number,
  y: number,
  z: number,
  state: BlockRenderState | undefined,
): OrientedSelectionBox {
  const height = state?.powered ? 0.03125 : 0.0625;
  return boxFromSize(new THREE.Vector3(x + 0.5, y + height / 2, z + 0.5), [0.875, height, 0.875]);
}

function wireSelectionBox(x: number, y: number, z: number): OrientedSelectionBox {
  return boxFromSize(new THREE.Vector3(x + 0.5, y + 0.02, z + 0.5), [0.9, 0.04, 0.9]);
}

function doorSelectionBox(
  x: number,
  y: number,
  z: number,
  state: BlockRenderState | undefined,
): OrientedSelectionBox {
  const occupied = occupiedDoorFacing(
    state?.facing ?? 'north',
    state?.open === true,
    state?.hinge ?? 'left',
  );
  const thickness = DOOR_THICKNESS;
  switch (occupied) {
    case 'north':
      return boxFromSize(new THREE.Vector3(x + 0.5, y + 0.5, z + thickness / 2), [1, 1, thickness]);
    case 'south':
      return boxFromSize(new THREE.Vector3(x + 0.5, y + 0.5, z + 1 - thickness / 2), [1, 1, thickness]);
    case 'west':
      return boxFromSize(new THREE.Vector3(x + thickness / 2, y + 0.5, z + 0.5), [thickness, 1, 1]);
    case 'east':
      return boxFromSize(new THREE.Vector3(x + 1 - thickness / 2, y + 0.5, z + 0.5), [thickness, 1, 1]);
  }
}

function ladderSelectionBox(
  x: number,
  y: number,
  z: number,
  state: BlockRenderState | undefined,
): OrientedSelectionBox {
  const plane = ladderPlaneLocal(state?.facing ?? 'north');
  if (plane.axis === 'x') {
    return boxFromSize(
      new THREE.Vector3(x + (plane.min + plane.max) / 2, y + 0.5, z + 0.5),
      [LADDER_DEPTH, 1, 1],
    );
  }
  return boxFromSize(
    new THREE.Vector3(x + 0.5, y + 0.5, z + (plane.min + plane.max) / 2),
    [1, 1, LADDER_DEPTH],
  );
}

function crossSelectionBox(x: number, y: number, z: number): OrientedSelectionBox {
  return boxFromSize(new THREE.Vector3(x + 0.5, y + 0.45, z + 0.5), [0.45, 0.9, 0.45]);
}

export function createSelectionGeometry(boxes: readonly OrientedSelectionBox[]): THREE.BufferGeometry {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(unit);
  const source = edges.getAttribute('position');
  const positions = new Float32Array(source.count * 3 * boxes.length);
  const vertex = new THREE.Vector3();
  let offset = 0;
  for (const box of boxes) {
    for (let index = 0; index < source.count; index += 1) {
      vertex.fromBufferAttribute(source, index).applyMatrix4(box.matrix);
      positions[offset] = vertex.x;
      positions[offset + 1] = vertex.y;
      positions[offset + 2] = vertex.z;
      offset += 3;
    }
  }
  unit.dispose();
  edges.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}
