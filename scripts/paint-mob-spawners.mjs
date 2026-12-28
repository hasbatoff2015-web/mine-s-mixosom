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

function noise(x, y, salt) {
  return ((x * 17 + y * 31 + salt * 13) ^ (x * y + salt * 7)) & 7;
}

function write(rel, image) {
  const path = join(ROOT, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, PNG.sync.write(image));
}

function paintBase() {
  const image = png();
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const n = noise(x, y, 3);
      const brickX = x % 8;
      const brickY = y % 8;
      const mortar = brickX === 0 || brickY === 0;
      const chip = ((x * 13 + y * 7) & 15) === 0;
      if (mortar) set(image, x, y, 42 + n, 40 + n, 38 + n);
      else if (chip) set(image, x, y, 78 + n, 74 + n, 68 + n);
      else set(image, x, y, 62 + n, 58 + n, 54 + n);
    }
  }
  for (let i = 0; i < SIZE; i += 1) {
    set(image, i, 0, 36, 34, 32);
    set(image, i, 31, 86, 82, 76);
    set(image, 0, i, 38, 36, 34);
    set(image, 31, i, 80, 76, 70);
  }
  return image;
}

function paintMetal() {
  const image = png();
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const n = noise(x, y, 9);
      const rivet = (x % 8 === 2 || x % 8 === 5) && (y % 8 === 2 || y % 8 === 5);
      const seam = x % 8 === 0 || y % 8 === 0;
      if (rivet) set(image, x, y, 148 + n, 150 + n, 154 + n);
      else if (seam) set(image, x, y, 78 + n, 80 + n, 84 + n);
      else set(image, x, y, 104 + n, 106 + n, 110 + n);
    }
  }
  for (let i = 0; i < SIZE; i += 1) {
    set(image, i, 0, 158, 160, 164);
    set(image, i, 1, 132, 134, 138);
    set(image, 0, i, 146, 148, 152);
    set(image, 31, i, 62, 64, 68);
    set(image, i, 31, 56, 58, 62);
  }
  set(image, 11, 18, 156, 92, 38);
  set(image, 12, 18, 132, 74, 32);
  set(image, 20, 9, 148, 86, 36);
  return image;
}

function paintTop() {
  const image = png();
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const edge = x < 4 || y < 4 || x > 27 || y > 27;
      const inner = x >= 5 && x <= 26 && y >= 5 && y <= 26;
      if (!edge && inner) {
        set(image, x, y, 0, 0, 0, 0);
        continue;
      }
      const n = noise(x, y, 5);
      const rivet = (x === 2 || x === 29 || y === 2 || y === 29) && ((x + y) % 6 === 0);
      if (rivet) set(image, x, y, 156 + n, 158 + n, 162 + n);
      else if (edge) set(image, x, y, 112 + n, 114 + n, 118 + n);
      else set(image, x, y, 86 + n, 88 + n, 92 + n);
    }
  }
  for (let i = 0; i < SIZE; i += 1) {
    set(image, i, 0, 154, 156, 160);
    set(image, 0, i, 146, 148, 152);
    set(image, i, 31, 58, 60, 64);
    set(image, 31, i, 62, 64, 68);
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
  const metal = [126, 130, 136];
  const metalHi = [168, 172, 178];
  const metalLo = [72, 74, 80];
  const stone = [68, 64, 58];
  const stoneHi = [92, 86, 78];
  const mortar = [42, 40, 36];
  fill(image, 4, 24, 27, 29, [...stone, 255]);
  fill(image, 4, 24, 27, 24, [...stoneHi, 255]);
  fill(image, 4, 29, 27, 29, [...mortar, 255]);
  for (let x = 6; x <= 25; x += 4) set(image, x, 27, mortar[0], mortar[1], mortar[2]);
  fill(image, 5, 5, 8, 24, [...metal, 255]);
  fill(image, 23, 5, 26, 24, [...metal, 255]);
  fill(image, 5, 5, 8, 5, [...metalHi, 255]);
  fill(image, 23, 5, 26, 5, [...metalHi, 255]);
  fill(image, 5, 23, 26, 24, [...metalLo, 255]);
  fill(image, 5, 4, 26, 6, [...metal, 255]);
  fill(image, 5, 4, 26, 4, [...metalHi, 255]);
  fill(image, 15, 6, 16, 23, [...metalLo, 255]);
  fill(image, 8, 13, 23, 14, [...metalLo, 255]);
  set(image, 6, 5, metalHi[0], metalHi[1], metalHi[2]);
  set(image, 25, 5, metalHi[0], metalHi[1], metalHi[2]);
  set(image, 14, 18, 168, 92, 38);
  set(image, 17, 20, 132, 74, 32);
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

write('public/textures/block/mob_spawner_base.png', paintBase());
write('public/textures/block/mob_spawner_metal.png', paintMetal());
write('public/textures/block/mob_spawner_top.png', paintTop());
for (const itemId of SPAWNER_ICONS) {
  write(`public/textures/item/${itemId}.png`, paintIcon(itemId));
}
console.log('wrote spawner textures');
