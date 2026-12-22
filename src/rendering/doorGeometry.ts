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
  function vertical(x: number, y: number, h: number, from: number, to: number, u: number) {
    quad(point(x, y, from), point(x, y, to), point(x, y + h, to), point(x, y + h, from), u, y, Math.abs(to - from), h);
  }
  function horizontal(x: number, w: number, y: number, from: number, to: number, v: number) {
    quad(point(x, y, from), point(x + w, y, from), point(x + w, y, to), point(x, y, to), x, v, w, Math.abs(to - from));
  }
  function panel(x: number, end: number, y: number, top: number, inset = 0) {
    const back = depth - inset;
    quad(point(x, y, inset), point(end, y, inset), point(end, top, inset), point(x, top, inset), x, y, end - x, top - y);
    quad(point(end, y, back), point(x, y, back), point(x, top, back), point(end, top, back), end, y, x - end, top - y);
  }
  vertical(0, 0, 32, depth, 0, 0);
  // Cut the free edge from uninterrupted grain, away from the handle.
  vertical(32, 0, 32, 0, depth, 17);
  if (upper) horizontal(0, 32, 32, 0, depth, 32 - depth);
  else horizontal(0, 32, 0, depth, 0, 0);

  // Solid oak boarding inside a stepped arch. Both faces follow the same
  // outline; only the sill and the shoulders need horizontal returns.
  const inset = 1.5;
  const rows = upper ? [[0, 21, 4], [21, 25, 7], [25, 28, 10]] as const : [[5, 32, 4]] as const;
  panel(0, 32, upper ? 28 : 0, upper ? 32 : 5);
  for (const [i, [y, top, x]] of rows.entries()) {
    panel(0, x, y, top);
    panel(32 - x, 32, y, top);
    panel(x, 32 - x, y, top, inset);
    for (const [front, back] of [[0, inset], [depth - inset, depth]] as const) {
      vertical(x, y, top - y, front, back, x - inset);
      vertical(32 - x, y, top - y, back, front, 32 - x);
      const next = rows[i + 1]?.[2];
      if (!next) {
        if (upper) horizontal(x, 32 - 2 * x, top, back, front, top);
        else horizontal(x, 32 - 2 * x, y, front, back, y - inset);
      } else {
        horizontal(x, next - x, top, back, front, top);
        horizontal(32 - next, next - x, top, back, front, top);
      }
    }
  }
  return quads;
}
