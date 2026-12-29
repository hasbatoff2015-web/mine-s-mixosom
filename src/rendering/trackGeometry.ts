import { BlockId, type HorizontalFacing, type RailShape } from '../blocks';
import { isRailAt, LADDER_DEPTH, railConnectsToward, resolveRailShape, type BlockNeighborView } from '../world/blockGeometry';
import type { TextureUvRect } from './specialBlockGeometry';

type Point = readonly [number, number, number];
export interface TrackQuad {
  readonly corners: readonly [Point, Point, Point, Point];
  readonly uv: TextureUvRect;
  /** Offset to the adjoining cell; for rails dy denotes the height of the joint. */
  readonly cap?: Point;
}

export interface RailRenderQuad extends TrackQuad {
  readonly texture: 'straight' | 'corner';
}

// Both 32px sheets have continuous uprights at x=4..7 and 24..27.
// Their end rows close both exposed ends with one cutout quad.
const END_UV: TextureUvRect = [4 / 32, 0, 28 / 32, 2 / 32];
export const RAIL_SURFACE_EPSILON = 1 / 32;
const RAIL_HEIGHT = 4 / 32;

/** The corner PNG connects bottom + right. V starts at the image bottom. */
export const RAIL_CORNER_UV = {
  south_east: [0, 0, 1, 1],
  south_west: [1, 0, 0, 1],
  north_east: [0, 1, 1, 0],
  north_west: [1, 1, 0, 0],
} as const satisfies Record<'north_east' | 'north_west' | 'south_east' | 'south_west', TextureUvRect>;

function orient(x: number, y: number, z: number, facing: HorizontalFacing): Point {
  switch (facing) {
    case 'south': return [x, y, z];
    case 'west': return [1 - z, y, x];
    case 'north': return [1 - x, y, 1 - z];
    case 'east': return [z, y, 1 - x];
  }
}

// Cross sections in PNG (x,z) coordinates, from the south edge towards
// north or east. Shared sections give the two bends gapless mitred joints.
type Section = readonly [leftX: number, leftZ: number, rightX: number, rightZ: number];
const OUTER_ARC: Section[] = [[4, 32, 8, 32], [8, 18, 11, 20], [18, 8, 20, 11], [32, 4, 32, 8]];
const INNER_ARC: Section[] = [[24, 32, 28, 32], [26, 26, 29, 29], [32, 24, 32, 28]];

function buildRail(
  facing: HorizontalFacing,
  rise: -1 | 0 | 1 = 0,
  corner?: TextureUvRect,
): RailRenderQuad[] {
  const point = (x: number, z: number, height = RAIL_SURFACE_EPSILON): Point => {
    const y = rise === 1 ? 1 - z / 32 : rise === -1 ? z / 32 : 0;
    return orient(x / 32, y + height, z / 32, facing);
  };
  const lo = RAIL_SURFACE_EPSILON;
  // The double-sided cutout material also shows the sleeper sheet from below.
  const quads: RailRenderQuad[] = [corner ? {
    texture: 'corner', uv: corner,
    corners: [[0, lo, 1], [1, lo, 1], [1, lo, 0], [0, lo, 0]],
  } : {
    texture: 'straight', uv: [0, 0, 1, 1],
    corners: [point(0, 32), point(32, 32), point(32, 0), point(0, 0)],
  }];
  // Use the straight sheet's opaque steel strips even around corners:
  // rectangular UVs over the painted arc would cut holes in the metal.
  function strip(sections: Section[], u: number): void {
    for (let i = 1; i < sections.length; i++) {
      const [ax, az, bx, bz] = sections[i - 1]!;
      const [dx, dz, cx, cz] = sections[i]!;
      // Crop to the section length, instead of squeezing an entire rail
      // onto each short segment of the inner bend.
      const length = Math.hypot(dx + cx - ax - bx, dz + cz - az - bz) / 2;
      const v = Math.min(32, Math.round(length)) / 32;
      const top: TextureUvRect = [(u + 0.5) / 32, 0, (u + 3.5) / 32, v];
      const side: TextureUvRect = [5 / 32, 0, 7.5 / 32, v];
      const a = point(ax, az, RAIL_HEIGHT);
      const b = point(bx, bz, RAIL_HEIGHT);
      const c = point(cx, cz, RAIL_HEIGHT);
      const d = point(dx, dz, RAIL_HEIGHT);
      quads.push(
        { texture: 'straight', corners: [a, b, c, d], uv: top },
        { texture: 'straight', corners: [point(ax, az), a, d, point(dx, dz)], uv: side },
        { texture: 'straight', corners: [b, point(bx, bz), point(cx, cz), c], uv: side },
      );
    }
  }
  strip(corner ? OUTER_ARC : [[4, 32, 8, 32], [4, 0, 8, 0]], 4);
  strip(corner ? INNER_ARC : [[24, 32, 28, 32], [24, 0, 28, 0]], 24);
  function cap(ax: number, az: number, bx: number, bz: number): void {
    const a = point(ax, az);
    const b = point(bx, bz);
    quads.push({
      texture: 'straight', uv: END_UV,
      corners: [a, b, point(bx, bz, RAIL_HEIGHT), point(ax, az, RAIL_HEIGHT)],
      // The midpoint of each end is half a cell from the track centre.
      cap: [a[0] + b[0] - 1, a[1] - lo, a[2] + b[2] - 1],
    });
  }
  cap(4, 32, 28, 32);
  if (corner) cap(32, 28, 32, 4);
  else cap(28, 0, 4, 0);
  return quads;
}

const RAILS: Record<RailShape, readonly RailRenderQuad[]> = {
  north_south: buildRail('south'),
  east_west: buildRail('west'),
  ascending_north: buildRail('south', 1),
  ascending_south: buildRail('south', -1),
  ascending_east: buildRail('west', 1),
  ascending_west: buildRail('west', -1),
  south_east: buildRail('south', 0, RAIL_CORNER_UV.south_east),
  south_west: buildRail('west', 0, RAIL_CORNER_UV.south_west),
  north_west: buildRail('north', 0, RAIL_CORNER_UV.north_west),
  north_east: buildRail('east', 0, RAIL_CORNER_UV.north_east),
};

export function railRenderQuads(shape: RailShape): readonly RailRenderQuad[] {
  return RAILS[shape];
}

export function railCapHidden(
  world: BlockNeighborView, x: number, y: number, z: number, quad: RailRenderQuad,
): boolean {
  if (!quad.cap) return false;
  const [dx, dy, dz] = quad.cap;
  const nx = x + dx;
  const nz = z + dz;
  // A matching end can be level with the joint or rise from one cell below.
  // Resolve it just like the mesher: a nearby branch need not connect back.
  for (let rise = 0; rise <= 1; rise++) {
    const ny = y + dy - rise;
    if (isRailAt(world, nx, ny, nz)
      && railConnectsToward(resolveRailShape(world, nx, ny, nz), -dx, rise, -dz)) return true;
  }
  return false;
}

function buildLadder(facing: HorizontalFacing): TrackQuad[] {
  const front = (x: number, y: number) => orient(x / 32, y / 32, LADDER_DEPTH, facing);
  const back = (x: number, y: number) => orient(x / 32, y / 32, 0, facing);
  // Crop the overhanging rung tips flush with the posts. The front is
  // a single cutout; only the edges visible through the slots need depth.
  const quads: TrackQuad[] = [{
    corners: [front(4, 0), front(28, 0), front(28, 32), front(4, 32)],
    uv: [4 / 32, 0, 28 / 32, 1],
  }];
  for (const x of [4, 24]) {
    const uv: TextureUvRect = [(x + 0.5) / 32, 0, (x + 3.5) / 32, 1];
    quads.push(
      { corners: [back(x, 0), front(x, 0), front(x, 32), back(x, 32)], uv },
      { corners: [front(x + 4, 0), back(x + 4, 0), back(x + 4, 32), front(x + 4, 32)], uv },
    );
  }
  function edge(x0: number, x1: number, y: number, up: boolean, uv: TextureUvRect, cap?: Point): void {
    quads.push({
      corners: up ? [front(x0, y), front(x1, y), back(x1, y), back(x0, y)]
        : [back(x0, y), back(x1, y), front(x1, y), front(x0, y)],
      uv, cap,
    });
  }
  edge(4, 28, 0, false, END_UV, [0, -1, 0]);
  edge(4, 28, 32, true, END_UV, [0, 1, 0]);
  for (let y = 2; y < 32; y += 8) {
    edge(8, 24, y, false, [8 / 32, (y + 0.5) / 32, 24 / 32, (y + 1.5) / 32]);
    edge(8, 24, y + 4, true, [8 / 32, (y + 2.5) / 32, 24 / 32, (y + 3.5) / 32]);
  }
  return quads;
}

const LADDERS: Record<HorizontalFacing, readonly TrackQuad[]> = {
  north: buildLadder('north'), south: buildLadder('south'),
  east: buildLadder('east'), west: buildLadder('west'),
};

export function ladderRenderQuads(facing: HorizontalFacing): readonly TrackQuad[] {
  return LADDERS[facing];
}

export function ladderCapHidden(
  world: BlockNeighborView, x: number, y: number, z: number, quad: TrackQuad, facing: HorizontalFacing,
): boolean {
  if (!quad.cap) return false;
  const ny = y + quad.cap[1];
  return world.getBlock(x, ny, z, false) === BlockId.Ladder
    && (world.getBlockState?.(x, ny, z)?.facing ?? 'north') === facing;
}
