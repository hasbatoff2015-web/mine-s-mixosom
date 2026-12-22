import { occupiedDoorFacing, type BlockRenderState } from '../blocks';
import { DOOR_THICKNESS } from '../world/blockGeometry';
import type { TextureUvRect } from './specialBlockGeometry';

type Point = readonly [number, number, number];
interface DoorQuad {
  readonly corners: readonly Point[];
  readonly uv: TextureUvRect;
}

/** Author in 32 px sheet coordinates, Y up and Z inward from the outer face.
 * Turning the leaf exchanges the outside and inside relative to the cell. */
export function doorRenderQuads(state?: BlockRenderState): DoorQuad[] {
  const hinge = state?.hinge ?? 'left';
  const side = occupiedDoorFacing(state?.facing ?? 'north', !!state?.open, hinge);
  const mirror = (hinge === 'right') !== !!state?.open;
  const upper = state?.half === 'upper';
  const depth = DOOR_THICKNESS * 32;
  const point = (x: number, y: number, z: number): Point => {
    const u = mirror ? 1 - x / 32 : x / 32;
    const v = y / 32;
    const d = z / 32;
    switch (side) {
      case 'south': return [u, v, 1 - d];
      case 'north': return [1 - u, v, d];
      case 'east': return [1 - d, v, 1 - u];
      case 'west': return [d, v, u];
    }
  };
  const quads: DoorQuad[] = [];
  function quad(a: Point, b: Point, c: Point, d: Point, u: number, v: number, w: number, h: number) {
    const corners = mirror ? [b, a, d, c] : [a, b, c, d];
    quads.push({ corners, uv: [(mirror ? u + w : u) / 32, v / 32, (mirror ? u : u + w) / 32, (v + h) / 32] });
  }
  // Edges sample the adjacent opaque timber, never the transparent window.
  function vertical(x: number, y: number, h: number, from: number, to: number, u: number, width = Math.abs(to - from)) {
    quad(point(x, y, from), point(x, y, to), point(x, y + h, to), point(x, y + h, from), u, y, width, h);
  }
  function horizontal(x: number, w: number, y: number, from: number, to: number, v: number) {
    quad(point(x, y, from), point(x + w, y, from), point(x + w, y, to), point(x, y, to), x, v, w, Math.abs(to - from));
  }
  for (const [x, end, inset] of [[0, 5, 0], [5, 27, 1], [27, 32, 0]] as const) {
    const back = depth - inset;
    quad(point(x, 0, inset), point(end, 0, inset), point(end, 32, inset), point(x, 32, inset), x, 0, end - x, 32);
    quad(point(end, 0, back), point(x, 0, back), point(x, 32, back), point(end, 32, back), end, 0, x - end, 32);
    if (upper) horizontal(x, end - x, 32, inset, back, 32 - (back - inset));
    else horizontal(x, end - x, 0, back, inset, 0);
  }
  vertical(0, 0, 32, depth, 0, 0);
  vertical(32, 0, 32, 0, depth, 2, 4);
  for (const [front, back] of [[0, 1], [depth - 1, depth]] as const) {
    vertical(5, 0, 32, front, back, 4);
    vertical(27, 0, 32, back, front, 27);
  }
  if (upper) {
    // The four openings are exactly the transparent rectangles in oak_door_upper.
    for (const x of [6, 18]) for (const y of [10, 20]) {
      vertical(x, y, 6, 1, depth - 1, x - 4);
      vertical(x + 8, y, 6, depth - 1, 1, x + 8);
      horizontal(x, 8, y, 1, depth - 1, y - 4);
      horizontal(x, 8, y + 6, depth - 1, 1, y + 6);
    }
  }
  return quads;
}
