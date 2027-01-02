import { getBlockDefinition } from './registry';
import { candleOffsets, decorOf, flowers } from './decor';
import { type BlockRenderState, type HorizontalFacing } from './types';
import type { BlockNeighborView, LocalBox } from '../world/blockGeometry';

export interface DecorBox extends LocalBox {
  texture: string;
  /** Horizontal end caps internal to a pane intersection. */
  hiddenSides?: number;
}
const turns = { south: 0, west: 1, north: 2, east: 3 };
function rotate(x: number, z: number, facing: HorizontalFacing) {
  for (let i = 0; i < turns[facing]; i++) [x, z] = [-z, x];
  return [x, z] as const;
}

/** One 16-unit model for chunk meshes, held/GUI previews, raycasts and collision.
 * Local +Z is the front. Connectivity is evaluated only on demand. */
export function decorBoxes(
  id: number,
  state?: BlockRenderState,
  world?: BlockNeighborView,
  x = 0,
  y = 0,
  z = 0,
): DecorBox[] {
  const entry = decorOf(id);
  if (!entry) return [];
  const { kind, texture } = entry;
  const facing = state?.facing ?? 'south';
  const boxes: DecorBox[] = [];
  function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t = texture) {
    const [a, b] = rotate(x0 - 8, z0 - 8, facing),
      [c, d] = rotate(x1 - 8, z1 - 8, facing);
    boxes.push({
      minX: (8 + Math.min(a, c)) / 16,
      minY: y0 / 16,
      minZ: (8 + Math.min(b, d)) / 16,
      maxX: (8 + Math.max(a, c)) / 16,
      maxY: y1 / 16,
      maxZ: (8 + Math.max(b, d)) / 16,
      texture: 'block/' + t,
    });
  }
  function joins(i: number, j: number, dy = 0) {
    const [dx, dz] = rotate(i, j, facing);
    return (
      world?.getBlock(x + dx, y + dy, z + dz, false) === id &&
      (kind === 'table' || (world.getBlockState?.(x + dx, y + dy, z + dz)?.facing ?? 'south') === facing)
    );
  }
  const oak = 'oak_planks',
    dark = 'spruce_planks',
    gold = 'gold_block',
    iron = 'iron_block';
  switch (kind) {
    case 'trophy':
      box(3, 0, 3, 13, 2, 13, 'obsidian');
      box(4, 2, 4, 12, 3, 12, dark);
      box(6, 1, 13, 10, 2, 13.3);
      box(5, 3, 5, 11, 4, 11);
      box(7, 4, 7, 9, 7, 9);
      box(5, 7, 5, 11, 9, 11);
      box(4, 9, 4, 12, 13, 12);
      box(3.5, 13, 3.5, 12.5, 14, 12.5);
      box(5, 14, 5, 11, 14.1, 11, dark);
      for (const i of [1, 12]) {
        box(i, 9, 7, i + 3, 10, 9);
        box(i, 12, 7, i + 3, 13, 9);
        const j = i === 1 ? i : i + 2;
        box(j, 10, 7, j + 1, 12, 9);
      }
      break;
    case 'aquarium':
      box(0, 0, 0, 16, 2, 16, dark);
      box(1, 2, 1, 15, 3, 15, 'sand');
      for (const i of [0, 15]) for (const j of [0, 15]) box(i, 2, j, i + 1, 14, j + 1, iron);
      for (const i of [0, 15]) {
        box(i, 14, 0, i + 1, 15, 16, dark);
        box(1, 14, i, 15, 15, i + 1, dark);
      }
      for (const i of [2, 4, 11]) {
        box(i, 3, 3, i + 1, 8 + (i % 4), 4, 'green_wool');
        box(i + 1, 5, 3, i + 2, 7 + (i % 3), 4, 'lime_wool');
      }
      box(3, 3, 10, 6, 5, 13, 'cobblestone');
      box(10, 3, 7, 14, 6, 10, 'stone');
      if (world) {
        box(0.55, 3, 0.55, 15.45, 12.8, 15.45, 'water');
        box(0.25, 2, 0.25, 15.75, 14, 15.75, 'glass');
      } else {
        box(1, 3, 1, 15, 12, 2, 'cyan_wool');
        box(5, 7, 10, 10, 10, 12, 'orange_wool');
        box(3, 7, 10, 5, 9, 11, 'red_wool');
      }
      break;
    case 'barrel':
      box(1, 0, 1, 15, 15.9, 15);
      for (const h of [2, 12]) box(0.5, h, 0.5, 15.5, h + 2, 15.5, iron);
      box(2, 16 - 0.1, 2, 14, 16, 14, oak);
      box(7, 7, 15, 9, 9, 16, oak);
      break;
    case 'tool_rack':
      box(1, 3, 0, 15, 13, 1.5);
      for (const i of [2, 12]) {
        box(i, 4, 1.5, i + 2, 6, 5, iron);
        box(i, 6, 4, i + 2, 8, 5, iron);
      }
      break;
    case 'armor_stand':
      if (state?.half === 'upper') {
        box(6, 0, 6, 10, 9, 10);
        box(2, 4, 6, 14, 6, 10);
        box(5, 9, 5, 11, 11, 11, dark);
        for (const i of [2, 12]) box(i, 0, 7, i + 2, 4, 9);
      } else {
        box(1, 0, 2, 15, 2, 14, 'stone_bricks');
        box(3, 2, 4, 13, 3, 12, dark);
        for (const i of [5, 9]) box(i, 3, 7, i + 2, 13, 9);
        box(4, 12, 6, 12, 14, 10);
        box(6, 14, 6, 10, 16, 10);
      }
      break;
    case 'glass_pane':
    case 'iron_bars': {
      const connected = (i: number, j: number) => {
        const [dx, dz] = rotate(i, j, facing);
        const adjacent = world?.getBlock(x + dx, y, z + dz, false);
        if (!adjacent) return false;
        const def = getBlockDefinition(adjacent);
        return adjacent === id || (def.solid && def.renderShape === 'cube');
      };
      const l = connected(-1, 0),
        r = connected(1, 0),
        n = connected(0, -1),
        s = connected(0, 1);
      const isolated = !(l || r || n || s);
      const a = l || isolated ? 0 : 7,
        b = r || isolated ? 16 : 9;
      if (kind === 'glass_pane') {
        if (!n && !s) box(a, 0, 7, b, 16, 9);
        else if (!l && !r) box(7, 0, n ? 0 : 7, 9, 16, s ? 16 : 9);
        else {
          box(7, 0, 7, 9, 16, 9);
          const center = boxes[0]!;
          center.hiddenSides = 0;
          for (const [join, i, j] of [
            [l, -1, 0],
            [r, 1, 0],
            [n, 0, -1],
            [s, 0, 1],
          ] as const) {
            if (!join) continue;
            const [dx, dz] = rotate(i, j, facing);
            center.hiddenSides |= paneSide(dx, dz);
            box(
              i < 0 ? 0 : i > 0 ? 9 : 7,
              0,
              j < 0 ? 0 : j > 0 ? 9 : 7,
              i < 0 ? 7 : i > 0 ? 16 : 9,
              16,
              j < 0 ? 7 : j > 0 ? 16 : 9,
            );
            boxes[boxes.length - 1]!.hiddenSides = paneSide(-dx, -dz);
          }
        }
      } else {
        box(7, 0, 7, 9, 16, 9);
        for (const h of [2, 12]) {
          if (a === 0) box(0, h, 7, 7, h + 2, 9);
          if (b === 16) box(9, h, 7, 16, h + 2, 9);
          if (n) box(7, h, 0, 9, h + 2, 7);
          if (s) box(7, h, 9, 9, h + 2, 16);
        }
        for (const i of [3, 11]) {
          if (i === 3 ? a === 0 : b === 16) box(i, 0, 7.25, i + 2, 16, 8.75);
          if (i === 3 ? n : s) box(7.25, 0, i, 8.75, 16, i + 2);
        }
      }
      break;
    }
    case 'vertical':
      box(0, 0, 8, 16, 16, 16);
      break;
    case 'trapdoor': {
      const h = state?.slabType === 'top' ? 13 : 0;
      const board = (a: number, b: number, c: number, d: number, t = texture) => {
        if (state?.open) box(a, c, 0, b, d, 3, t);
        else box(a, h, c, b, h + 3, d, t);
      };
      for (const i of [0, 13]) board(0, 16, i, i + 3);
      for (const i of [0, 7, 14]) board(i, i + 2, 3, 13);
      for (const i of [2, 11]) board(i, i + 3, 3, 5, iron);
      break;
    }
    case 'column':
    case 'chimney': {
      const end = (dy: number) => world?.getBlock(x, y + dy, z, false) !== id;
      if (kind === 'column') {
        box(3, 0, 3, 13, 16, 13);
        if (end(-1)) {
          box(1, 0, 1, 15, 2, 15);
          box(2, 2, 2, 14, 4, 14);
        }
        if (end(1)) {
          box(1, 14, 1, 15, 16, 15);
          box(2, 12, 2, 14, 14, 14);
        }
      } else {
        box(2, 0, 2, 14, end(1) ? 13 : 16, 14);
        if (end(1)) {
          box(1, 13, 1, 15, 15, 15, 'stone');
          box(4, 15, 4, 12, 15.2, 12, 'black_wool');
          for (const i of [1, 12]) box(1, 15, i, 15, 16, i + 3);
          for (const i of [1, 12]) box(i, 15, 4, i + 3, 16, 12);
        }
      }
      break;
    }
    case 'flower_pot':
    case 'flower': {
      const pot = kind === 'flower_pot';
      if (pot) {
        box(5, 0, 5, 11, 4, 11);
        box(4, 4, 4, 12, 6, 12);
        box(5, 6, 5, 11, 6.2, 11, 'dirt');
      }
      const key = pot ? state?.display?.[0] : entry.key;
      if (!key) break;
      const color =
        flowers.find((f) => f[0] === key)?.[2] ??
        (key === 'poppy' ? 'red_wool' : key === 'dandelion' ? 'yellow_wool' : 'white_wool');
      const scale = pot ? 0.57 : 1,
        base = pot ? 6 : 0;
      const leaf = 'green_wool';
      const sprig = (
        u: number,
        h: number,
        v: number,
        width: number,
        height: number,
        depth: number,
        tex: string,
      ) => {
        box(
          8 + (u - width / 2) * scale,
          base + h * scale,
          8 + (v - depth / 2) * scale,
          8 + (u + width / 2) * scale,
          base + (h + height) * scale,
          8 + (v + depth / 2) * scale,
          tex,
        );
      };
      if (key.endsWith('_sapling') || key === 'fern') {
        sprig(0, 0, 0, 1.5, 8, 1.5, key === 'fern' ? leaf : oak);
        for (let i = 0; i < 3; i++)
          sprig(0, 4 + i * 3, 0, 10 - i * 3, 3, 10 - i * 3, i === 2 ? 'lime_wool' : leaf);
        break;
      }
      const bush = key === 'rose_bush' || key === 'heather',
        spike = key === 'lavender' || key === 'heather';
      if (bush) {
        sprig(0, 0, 0, 12, 6, 10, leaf);
        sprig(-1, 5, 0, 8, 4, 8, 'lime_wool');
      }
      const count = bush ? 5 : spike ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const u = [0, -4, 4, 2, -3][i]!,
          v = [0, 2, -1, 4, -4][i]!;
        const h = (spike ? 11 : key === 'sunflower' ? 12 : 10) + (i === 0 ? 1 : -(i % 3));
        sprig(u, 0, v, 1, h, 1, leaf);
        if (!bush) {
          sprig(u - 1.6, 4, v, 3, 1.5, 2, 'lime_wool');
          sprig(u + 1.6, 6, v, 3, 2, 2, leaf);
        }
        if (spike) {
          sprig(u, h - 3, v, 2, 5, 2, color);
          sprig(u, h + 2, v, 1, 1, 1, 'pink_wool');
        } else if (key === 'sunflower') {
          sprig(0, 10, 0, 7, 5, 2, color);
          sprig(0, 9, 0, 5, 7, 2, color);
          sprig(0, 11, 1.5, 3, 3, 1, 'brown_wool');
        } else {
          sprig(u, h, v, 4, 2, 2, color);
          sprig(u, h, v, 2, 2, 4, color);
          sprig(u, h + 1, v, 2, 2, 2, bush ? 'red_wool' : 'yellow_wool');
        }
      }
      break;
    }
    case 'candle':
      for (const [u, v, h] of candleOffsets(entry.candles)) {
        box(5 + u, 0, 5 + v, 11 + u, 1, 11 + v, gold);
        box(6.5 + u, 1, 6.5 + v, 9.5 + u, h, 9.5 + v);
        box(7.5 + u, h, 7.5 + v, 8.5 + u, h + 1, 8.5 + v, 'black_wool');
      }
      break;
    case 'fireplace':
      box(0, 0, 0, 16, 2, 16);
      box(0, 2, 0, 16, 12, 3, 'obsidian');
      for (const i of [0, 13]) box(i, 2, 3, i + 3, 12, 14, 'bricks');
      box(0, 12, 0, 16, 14, 14);
      box(0, 14, 0, 16, 16, 16, 'stone');
      box(3, 2, 6, 13, 5, 9, 'oak_log');
      box(3, 2, 9, 13, 4, 12, 'spruce_log');
      for (const i of [4, 7.5, 11]) box(i, 2, 12, i + 1, 5, 13, iron);
      break;
    case 'campfire':
      for (const i of [2, 10]) {
        box(1, 0, i, 15, 3, i + 4);
        box(i, 3, 1, i + 4, 6, 15, 'spruce_log');
      }
      box(6, 1, 5, 10, 5, 11, 'black_wool');
      break;
    case 'crystal_lamp':
      box(2, 0, 2, 14, 2, 14, 'obsidian');
      box(3, 2, 3, 13, 3, 13, gold);
      box(4, 3, 4, 12, 4, 12, 'mythril_ore');
      for (const i of [3, 11]) for (const j of [3, 11]) box(i, 3, j, i + 2, 7, j + 2, iron);
      if (!world || !entry.light) {
        box(6, 5, 6, 10, 10, 10, entry.light ? texture : 'blue_wool');
        box(7, 4, 7, 9, 11, 9, entry.light ? texture : 'cyan_wool');
      }
      break;
    case 'carpet':
      box(0, 0, 0, 16, 1, 16);
      break;
    case 'table':
      box(0, 13, 0, 16, 16, 16);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          if (joins(i, 0) || joins(0, j)) continue;
          const px = i === 1 ? 12 : 1,
            pz = j === 1 ? 12 : 1;
          box(px, 0, pz, px + 3, 13, pz + 3);
          box(px - 0.5, 10, pz - 0.5, px + 3.5, 12, pz + 3.5, dark);
        }
      break;
    case 'chair':
      box(2, 6, 2, 14, 8, 14);
      for (const i of [2, 12]) {
        box(i, 0, 2, i + 2, 6, 4);
        box(i, 0, 12, i + 2, 6, 14);
        box(i, 8, 2, i + 2, 16, 4);
        box(i + 0.5, 2, 4, i + 1.5, 3, 12);
      }
      box(4, 13, 2, 12, 16, 4);
      box(7, 8, 2, 9, 13, 4);
      break;
    case 'bench':
      for (const p of [2, 6, 10]) box(0, 6, p, 16, 8, p + 3.75);
      box(0, 3, 7, 16, 5, 9, dark);
      for (const i of [1, 12])
        if (!joins(i === 1 ? -1 : 1, 0)) {
          box(i, 0, 3, i + 3, 6, 13);
          box(i, 8, 3, i + 3, 13, 5);
        }
      box(0, 10, 1, 16, 13, 3);
      break;
    case 'sofa': {
      const l = joins(-1, 0) ? 0 : 3,
        r = joins(1, 0) ? 16 : 13;
      box(1, 0, 2, 15, 2, 14, dark);
      box(0, 2, 1, 16, 5, 15);
      box(l, 5, 5, r, 8, 15.5);
      box(0, 5, 0.5, 16, 14, 5);
      box(0, 14, 1, 16, 15, 4);
      for (const i of [0, 13])
        if (i === 0 ? l : r < 16) {
          box(i, 5, 5, i + 3, 10, 15);
          box(i, 10, 5, i + 3, 11, 14);
        }
      break;
    }
    case 'throne':
      if (state?.half === 'upper') {
        box(2, 0, 1, 14, 7, 3);
        box(3, 0, 3, 13, 6, 4, 'red_wool');
        box(3, 6, 1, 13, 8, 4, gold);
        for (const i of [1, 13]) box(i, 0, 1, i + 2, 9, 4, gold);
        box(6, 8, 1, 10, 10, 4, gold);
        box(7, 9, 2, 9, 12, 4, 'diamond_block');
        break;
      }
      box(1, 0, 1, 15, 2, 15);
      box(2, 2, 2, 14, 5, 14);
      box(1, 5, 1, 15, 6, 15, gold);
      box(3, 6, 4, 13, 8, 14, 'red_wool');
      box(2, 6, 1, 14, 15, 3);
      box(3, 8, 3, 13, 15, 4, 'red_wool');
      box(3, 15, 1, 13, 16, 4, gold);
      for (const i of [1, 13]) {
        box(i, 6, 1, i + 2, 16, 4, gold);
        box(i, 6, 11, i + 2, 10, 14);
        box(i, 10, 4, i + 2, 11, 15, gold);
      }
      break;
  }
  if (entry.tall && !world && !state?.half) {
    const lower = decorBoxes(id, { facing, half: 'lower' });
    const upper = decorBoxes(id, { facing, half: 'upper' }).map((b) => ({
      ...b,
      minY: b.minY + 1,
      maxY: b.maxY + 1,
    }));
    return [...lower, ...upper].map((b) => ({
      ...b,
      minX: b.minX * 0.5 + 0.25,
      maxX: b.maxX * 0.5 + 0.25,
      minY: b.minY * 0.5,
      maxY: b.maxY * 0.5,
      minZ: b.minZ * 0.5 + 0.25,
      maxZ: b.maxZ * 0.5 + 0.25,
    }));
  }
  return boxes;
}

export function paneSide(x: number, z: number) {
  return x < 0 ? 1 : x > 0 ? 2 : z < 0 ? 4 : z > 0 ? 8 : 0;
}

// Static shapes share selection boxes independently of their world position.
// Connected shapes are resolved against the current neighbours on demand.
const targets = new Map<string, { key: string; boxes: LocalBox[] }>();
const connected = new Set(['table', 'bench', 'sofa', 'glass_pane', 'iron_bars', 'column', 'chimney']);
export function decorTarget(
  id: number,
  state?: BlockRenderState,
  world?: BlockNeighborView,
  x = 0,
  y = 0,
  z = 0,
) {
  const entry = decorOf(id);
  const dynamic = connected.has(entry?.kind ?? '') || entry?.kind === 'flower_pot' || !world;
  const key = [id, state?.facing, state?.half, state?.open, state?.slabType].join('/');
  const cached = !dynamic && targets.get(key);
  if (cached) return cached;
  const boxes: LocalBox[] = decorBoxes(id, state, world, x, y, z);
  if (world && entry?.kind === 'crystal_lamp' && entry.light) {
    boxes.push({ minX: 5 / 16, minY: 6 / 16, minZ: 5 / 16, maxX: 11 / 16, maxY: 14 / 16, maxZ: 11 / 16 });
  }
  const shape = {
    get key() {
      return dynamic ? JSON.stringify(boxes) : key;
    },
    boxes,
  };
  if (!dynamic) targets.set(key, shape);
  return shape;
}
