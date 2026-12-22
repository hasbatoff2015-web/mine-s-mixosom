import type { HorizontalFacing } from '../blocks';
import type { LocalBox } from '../world/blockGeometry';

/** Render-only joinery in sixteenths. Never use these profiles for collision. */
export interface FixtureBox extends LocalBox {
  readonly omit?: readonly (HorizontalFacing | 'up' | 'down')[];
}

function box(
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
  omit?: FixtureBox['omit'],
): FixtureBox {
  return {
    minX: x0 / 16, minY: y0 / 16, minZ: z0 / 16,
    maxX: x1 / 16, maxY: y1 / 16, maxZ: z1 / 16,
    omit,
  };
}

/** Local +Y points away from the support. The bezel stays put during travel. */
export function buttonVisualBoxes(depth: number): readonly FixtureBox[] {
  return [
    box(5, 0, 6, 11, 0.5, 10),
    box(5.5, 0.5, 6.5, 10.5, depth * 16, 9.5, ['down']),
  ];
}

export function plateVisualBoxes(powered: boolean): readonly FixtureBox[] {
  return [
    box(1, 0, 1, 15, 0.25, 15),
    box(1.5, 0.25, 2, 14.5, powered ? 0.5 : 1, 14, ['down']),
  ];
}

/** Capped posts and three spaced rails. Only item models expose the outer ends. */
export function fenceVisualBoxes(
  connections: Readonly<Record<HorizontalFacing, boolean>>,
  standalone = false,
): readonly FixtureBox[] {
  const boxes = [
    box(6, 0, 6, 10, 14, 10, ['up']),
    box(5.5, 14, 5.5, 10.5, 16, 10.5),
  ];
  const endsX = standalone ? undefined : ['west', 'east'] as const;
  const endsZ = standalone ? undefined : ['north', 'south'] as const;
  for (const lo of [3, 7, 11]) {
    const hi = lo + 2;
    if (connections.north) boxes.push(box(7, lo, 0, 9, hi, 6, endsZ ?? ['south']));
    if (connections.south) boxes.push(box(7, lo, 10, 9, hi, 16, endsZ ?? ['north']));
    if (connections.west) boxes.push(box(0, lo, 7, 6, hi, 9, endsX ?? ['east']));
    if (connections.east) boxes.push(box(10, lo, 7, 16, hi, 9, endsX ?? ['west']));
  }
  return boxes;
}
