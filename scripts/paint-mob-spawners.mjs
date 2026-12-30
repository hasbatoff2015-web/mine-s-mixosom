/**
 * Original 32×32 MegaCraft spawner tiles and fallback item icons.
 * Nearest-neighbor pixel art; does not read or rewrite existing textures.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 32;

function png() {
  const image = new PNG({ width: SIZE, height: SIZE });
  image.data.fill(0);
  return image;
}

function set(image, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  image.data[i] = r;
  image.data[i + 1] = g;
  image.data[i + 2] = b;
  image.data[i + 3] = a;
}

function fill(image, x0, y0, x1, y1, color) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) set(image, x, y, ...color);
  }
}

function write(rel, image) {
  const path = join(ROOT, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, PNG.sync.write(image));
}

/** Clean dark graphite. Five tones, no noise, dirt or random flecks. */
const METAL = {
  dark: [36, 40, 46],
  main: [53, 57, 64],
  mid: [65, 70, 80],
  hi: [85, 93, 104],
  accent: [104, 113, 125],
};

function paintDarkMetal(kind) {
  const image = png();
  const topHi = kind === 'top' ? METAL.accent : METAL.hi;
  const sideHi = kind === 'base' ? METAL.mid : METAL.hi;
  const fill = kind === 'base' ? METAL.dark : METAL.main;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      set(image, x, y, fill[0], fill[1], fill[2]);
    }
  }
  for (let i = 0; i < SIZE; i += 1) {
    set(image, i, 0, topHi[0], topHi[1], topHi[2]);
    set(image, 0, i, sideHi[0], sideHi[1], sideHi[2]);
    set(image, i, SIZE - 1, METAL.dark[0], METAL.dark[1], METAL.dark[2]);
    set(image, SIZE - 1, i, METAL.dark[0], METAL.dark[1], METAL.dark[2]);
  }
  for (let i = 1; i < SIZE - 1; i += 1) {
    set(image, i, 1, METAL.mid[0], METAL.mid[1], METAL.mid[2]);
    set(image, 1, i, METAL.mid[0], METAL.mid[1], METAL.mid[2]);
    set(image, i, SIZE - 2, METAL.dark[0], METAL.dark[1], METAL.dark[2]);
    set(image, SIZE - 2, i, METAL.dark[0], METAL.dark[1], METAL.dark[2]);
  }
  if (kind === 'top') {
    for (let i = 2; i < SIZE - 2; i += 2) {
      set(image, i, 1, METAL.hi[0], METAL.hi[1], METAL.hi[2]);
    }
  }
  return image;
}

const SPAWNER_ICONS = [
  'zombie_spawner',
  'skeleton_spawner',
  'nether_skeleton_spawner',
  'creeper_spawner',
  'spider_spawner',
  'cow_spawner',
  'pig_spawner',
  'chicken_spawner',
  'sheep_spawner',
  'wolf_spawner',
  'cat_spawner',
];

function paintCage(image) {
  const metal = [38, 42, 48];
  const metalHi = [70, 76, 84];
  const metalLo = [18, 20, 24];
  fill(image, 4, 4, 27, 27, [12, 13, 16, 255]);
  for (let i = 4; i <= 27; i += 1) {
    set(image, i, 4, metalHi[0], metalHi[1], metalHi[2]);
    set(image, i, 27, metalLo[0], metalLo[1], metalLo[2]);
    set(image, 4, i, metalHi[0], metalHi[1], metalHi[2]);
    set(image, 27, i, metalLo[0], metalLo[1], metalLo[2]);
  }
  for (const x of [9, 15, 21]) fill(image, x, 5, x, 26, [...metal, 255]);
  for (const y of [9, 15, 21]) fill(image, 5, y, 26, y, [...metal, 255]);
  set(image, 12, 18, 196, 112, 36);
  set(image, 18, 13, 168, 86, 28);
  set(image, 16, 20, 220, 156, 48);
}

function paintMob(image, itemId) {
  if (itemId === 'zombie_spawner') {
    fill(image, 12, 8, 19, 14, [78, 118, 62, 255]);
    fill(image, 13, 9, 14, 10, [28, 36, 24, 255]);
    fill(image, 17, 9, 18, 10, [28, 36, 24, 255]);
    fill(image, 11, 14, 20, 21, [62, 92, 78, 255]);
    fill(image, 9, 15, 11, 20, [78, 118, 62, 255]);
    fill(image, 20, 15, 22, 20, [78, 118, 62, 255]);
    fill(image, 12, 21, 14, 23, [48, 62, 86, 255]);
    fill(image, 17, 21, 19, 23, [48, 62, 86, 255]);
    return;
  }
  if (itemId === 'skeleton_spawner') {
    fill(image, 12, 8, 19, 14, [214, 214, 206, 255]);
    fill(image, 13, 10, 14, 11, [36, 32, 28, 255]);
    fill(image, 17, 10, 18, 11, [36, 32, 28, 255]);
    fill(image, 14, 13, 17, 13, [168, 92, 42, 255]);
    fill(image, 14, 15, 17, 21, [196, 196, 188, 255]);
    fill(image, 11, 15, 13, 20, [186, 186, 178, 255]);
    fill(image, 18, 15, 20, 20, [186, 186, 178, 255]);
    fill(image, 13, 21, 14, 23, [176, 176, 168, 255]);
    fill(image, 17, 21, 18, 23, [176, 176, 168, 255]);
    return;
  }
  if (itemId === 'nether_skeleton_spawner') {
    fill(image, 12, 8, 19, 14, [52, 46, 44, 255]);
    fill(image, 12, 8, 19, 9, [148, 42, 36, 255]);
    fill(image, 13, 10, 14, 11, [232, 92, 48, 255]);
    fill(image, 17, 10, 18, 11, [232, 92, 48, 255]);
    fill(image, 14, 15, 17, 21, [64, 56, 52, 255]);
    fill(image, 11, 15, 13, 20, [58, 50, 48, 255]);
    fill(image, 18, 15, 20, 20, [58, 50, 48, 255]);
    fill(image, 13, 21, 14, 23, [48, 42, 40, 255]);
    fill(image, 17, 21, 18, 23, [48, 42, 40, 255]);
    return;
  }
  if (itemId === 'creeper_spawner') {
    fill(image, 12, 8, 19, 15, [58, 132, 52, 255]);
    fill(image, 13, 10, 14, 12, [18, 28, 22, 255]);
    fill(image, 17, 10, 18, 12, [18, 28, 22, 255]);
    fill(image, 14, 13, 17, 14, [18, 28, 22, 255]);
    fill(image, 13, 15, 18, 21, [46, 112, 48, 255]);
    set(image, 15, 11, 72, 196, 188);
    set(image, 16, 16, 72, 196, 188);
    fill(image, 12, 21, 14, 23, [40, 92, 42, 255]);
    fill(image, 17, 21, 19, 23, [40, 92, 42, 255]);
    return;
  }
  if (itemId === 'spider_spawner') {
    fill(image, 11, 14, 20, 20, [48, 40, 42, 255]);
    fill(image, 13, 12, 18, 15, [62, 50, 48, 255]);
    set(image, 14, 13, 196, 42, 36);
    set(image, 17, 13, 196, 42, 36);
    fill(image, 8, 15, 11, 16, [42, 36, 38, 255]);
    fill(image, 20, 15, 23, 16, [42, 36, 38, 255]);
    fill(image, 8, 18, 11, 19, [42, 36, 38, 255]);
    fill(image, 20, 18, 23, 19, [42, 36, 38, 255]);
    fill(image, 9, 20, 11, 22, [42, 36, 38, 255]);
    fill(image, 20, 20, 22, 22, [42, 36, 38, 255]);
    return;
  }
  if (itemId === 'cow_spawner') {
    fill(image, 10, 12, 21, 20, [96, 68, 42, 255]);
    fill(image, 12, 13, 15, 16, [214, 206, 190, 255]);
    fill(image, 18, 16, 21, 19, [214, 206, 190, 255]);
    fill(image, 19, 10, 23, 14, [108, 76, 48, 255]);
    fill(image, 21, 12, 22, 13, [28, 24, 20, 255]);
    fill(image, 11, 20, 13, 23, [72, 50, 32, 255]);
    fill(image, 18, 20, 20, 23, [72, 50, 32, 255]);
    return;
  }
  if (itemId === 'pig_spawner') {
    fill(image, 10, 13, 21, 20, [196, 132, 124, 255]);
    fill(image, 19, 12, 23, 16, [186, 118, 112, 255]);
    fill(image, 21, 14, 23, 15, [168, 96, 96, 255]);
    set(image, 20, 13, 36, 28, 28);
    fill(image, 11, 20, 13, 23, [168, 108, 104, 255]);
    fill(image, 18, 20, 20, 23, [168, 108, 104, 255]);
    return;
  }
  if (itemId === 'chicken_spawner') {
    fill(image, 12, 12, 19, 20, [226, 222, 208, 255]);
    fill(image, 17, 9, 21, 13, [226, 222, 208, 255]);
    fill(image, 18, 8, 20, 9, [196, 48, 42, 255]);
    fill(image, 21, 11, 23, 12, [214, 148, 42, 255]);
    set(image, 19, 10, 28, 24, 22);
    fill(image, 13, 20, 14, 23, [214, 148, 42, 255]);
    fill(image, 17, 20, 18, 23, [214, 148, 42, 255]);
    return;
  }
  if (itemId === 'sheep_spawner') {
    fill(image, 10, 12, 20, 20, [220, 216, 208, 255]);
    fill(image, 18, 11, 23, 16, [214, 186, 164, 255]);
    set(image, 21, 13, 36, 28, 28);
    fill(image, 11, 20, 13, 23, [196, 168, 148, 255]);
    fill(image, 17, 20, 19, 23, [196, 168, 148, 255]);
    return;
  }
  if (itemId === 'wolf_spawner') {
    fill(image, 10, 13, 20, 20, [156, 156, 160, 255]);
    fill(image, 18, 10, 23, 15, [176, 176, 180, 255]);
    fill(image, 19, 9, 20, 11, [132, 132, 136, 255]);
    fill(image, 22, 9, 23, 11, [132, 132, 136, 255]);
    set(image, 21, 12, 28, 24, 22);
    fill(image, 8, 15, 10, 17, [148, 148, 152, 255]);
    fill(image, 11, 20, 13, 23, [120, 120, 124, 255]);
    fill(image, 17, 20, 19, 23, [120, 120, 124, 255]);
    return;
  }
  fill(image, 11, 14, 20, 20, [72, 64, 58, 255]);
  fill(image, 18, 11, 23, 16, [86, 74, 64, 255]);
  fill(image, 19, 9, 20, 12, [64, 56, 50, 255]);
  fill(image, 22, 9, 23, 12, [64, 56, 50, 255]);
  set(image, 20, 13, 214, 186, 72);
  set(image, 22, 13, 214, 186, 72);
  fill(image, 8, 16, 11, 18, [72, 64, 58, 255]);
  fill(image, 12, 20, 13, 23, [58, 52, 48, 255]);
  fill(image, 17, 20, 18, 23, [58, 52, 48, 255]);
}

function paintIcon(itemId) {
  const image = png();
  paintCage(image);
  paintMob(image, itemId);
  return image;
}

write('public/textures/block/mob_spawner_base.png', paintDarkMetal('base'));
write('public/textures/block/mob_spawner_metal.png', paintDarkMetal('metal'));
write('public/textures/block/mob_spawner_top.png', paintDarkMetal('top'));
for (const itemId of SPAWNER_ICONS) {
  write(`public/textures/item/${itemId}.png`, paintIcon(itemId));
}
console.log('wrote spawner textures');
