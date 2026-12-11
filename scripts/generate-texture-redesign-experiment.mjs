#!/usr/bin/env node

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { deflateSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/texture-redesign-experiment');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'before');
const captureBaseline = process.argv.includes('--capture-baseline');

const rgba = (hex, alpha = 255) => {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha];
};

const transparent = [0, 0, 0, 0];

function makeCanvas(fill = transparent) {
  return Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => [...fill]));
}

function pixel(canvas, x, y, color) {
  if (x >= 0 && x < 16 && y >= 0 && y < 16) canvas[y][x] = [...color];
}

function rect(canvas, x, y, width, height, color) {
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) pixel(canvas, px, py, color);
  }
}

function pixels(canvas, color, points) {
  for (const [x, y] of points) pixel(canvas, x, y, color);
}

function line(canvas, x0, y0, x1, y1, color, thickness = 1) {
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  let x = x0;
  let y = y0;
  while (true) {
    rect(canvas, x, y, thickness, thickness, color);
    if (x === x1 && y === y1) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}

function polygon(canvas, points, color) {
  const minY = Math.max(0, Math.min(...points.map(([, y]) => y)));
  const maxY = Math.min(15, Math.max(...points.map(([, y]) => y)));
  for (let y = minY; y <= maxY; y += 1) {
    const intersections = [];
    for (let i = 0; i < points.length; i += 1) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        intersections.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    intersections.sort((a, b) => a - b);
    for (let i = 0; i + 1 < intersections.length; i += 2) {
      for (let x = Math.ceil(intersections[i]); x <= Math.floor(intersections[i + 1]); x += 1) {
        pixel(canvas, x, y, color);
      }
    }
  }
}

function clusteredBase(palette, clusters) {
  const canvas = makeCanvas(palette[1]);
  for (const [shade, points] of clusters) pixels(canvas, palette[shade], points);
  return canvas;
}

const stonePalette = [rgba('#59616a'), rgba('#737b83'), rgba('#8b9298'), rgba('#454c54')];

function stoneBase() {
  const c = clusteredBase(stonePalette, [
    [0, [[0, 2], [1, 2], [4, 1], [5, 1], [9, 3], [10, 3], [14, 1], [15, 1], [3, 7], [4, 7], [11, 6], [12, 6], [0, 12], [1, 12], [7, 11], [8, 11], [13, 14], [14, 14]]],
    [2, [[2, 0], [3, 0], [7, 2], [8, 2], [12, 0], [5, 5], [6, 5], [14, 7], [15, 7], [1, 9], [9, 9], [10, 9], [4, 13], [5, 13], [11, 12], [12, 12]]],
    [3, [[0, 6], [8, 0], [15, 4], [6, 8], [12, 10], [2, 15], [9, 14]]],
  ]);
  pixels(c, stonePalette[1], [[1, 3], [5, 2], [10, 4], [13, 2], [2, 6], [7, 6], [12, 7], [4, 10], [8, 12], [15, 12]]);
  return c;
}

function grassTop() {
  const p = [rgba('#5d5d5d'), rgba('#777777'), rgba('#929292'), rgba('#aaaaaa'), rgba('#454545')];
  const c = clusteredBase(p, [
    [0, [[0, 1], [1, 1], [5, 0], [9, 2], [10, 2], [14, 0], [3, 5], [4, 5], [12, 5], [13, 5], [1, 9], [7, 8], [8, 8], [15, 10], [4, 13], [5, 13], [11, 12], [12, 12]]],
    [2, [[2, 0], [6, 2], [7, 2], [12, 1], [15, 3], [0, 6], [8, 5], [9, 5], [14, 7], [3, 10], [4, 10], [10, 9], [6, 14], [7, 14], [13, 15]]],
    [3, [[4, 2], [11, 4], [2, 7], [6, 7], [13, 9], [1, 13], [9, 15]]],
    [4, [[15, 0], [0, 10], [8, 3], [5, 11], [14, 13]]],
  ]);
  pixels(c, p[2], [[5, 4], [5, 3], [6, 4], [10, 7], [10, 6], [9, 7], [2, 12], [2, 11], [3, 12], [13, 3], [13, 2]]);
  return c;
}

function dirt() {
  const p = [rgba('#5b3425'), rgba('#754832'), rgba('#925d3d'), rgba('#ad744d'), rgba('#42271f')];
  const c = clusteredBase(p, [
    [0, [[0, 0], [1, 0], [6, 1], [7, 1], [13, 0], [14, 0], [3, 4], [4, 4], [10, 3], [11, 3], [0, 7], [1, 7], [7, 6], [8, 6], [14, 8], [15, 8], [4, 11], [5, 11], [10, 12], [11, 12], [1, 15], [8, 15]]],
    [2, [[2, 1], [3, 1], [9, 0], [15, 2], [1, 4], [6, 4], [12, 5], [13, 5], [3, 8], [4, 8], [9, 8], [10, 8], [0, 11], [7, 11], [13, 13], [14, 13]]],
    [3, [[5, 2], [11, 1], [2, 6], [9, 5], [15, 6], [6, 9], [12, 10], [3, 13], [9, 14]]],
    [4, [[8, 3], [0, 5], [5, 6], [11, 7], [2, 10], [8, 12], [15, 15]]],
  ]);
  rect(c, 12, 1, 2, 1, p[2]);
  rect(c, 5, 14, 3, 1, p[0]);
  return c;
}

function cobblestone() {
  const mortar = rgba('#343a40');
  const c = makeCanvas(mortar);
  const stones = [
    [[0, 0], [5, 0], [6, 2], [4, 5], [0, 4]],
    [[7, 0], [12, 0], [13, 3], [11, 5], [7, 4]],
    [[14, 0], [15, 0], [15, 5], [14, 5]],
    [[0, 6], [3, 5], [6, 7], [5, 10], [0, 10]],
    [[7, 6], [12, 6], [14, 8], [12, 11], [7, 10]],
    [[14, 6], [15, 6], [15, 11], [14, 10]],
    [[0, 12], [4, 11], [7, 13], [6, 15], [0, 15]],
    [[8, 12], [13, 12], [15, 14], [15, 15], [8, 15]],
  ];
  for (let i = 0; i < stones.length; i += 1) {
    polygon(c, stones[i], stonePalette[(i % 2) + 1]);
  }
  pixels(c, stonePalette[2], [[1, 1], [2, 1], [8, 1], [9, 1], [1, 7], [2, 7], [8, 7], [9, 7], [1, 13], [2, 13], [9, 13], [10, 13]]);
  pixels(c, stonePalette[0], [[4, 4], [11, 4], [4, 9], [12, 10], [5, 14], [14, 14]]);
  return c;
}

function sand() {
  const p = [rgba('#c9a95f'), rgba('#dfc276'), rgba('#efd894'), rgba('#f7e6ac'), rgba('#b7924d')];
  const c = clusteredBase(p, [
    [0, [[0, 2], [1, 2], [6, 0], [12, 3], [13, 3], [3, 6], [4, 6], [9, 5], [15, 7], [0, 11], [7, 10], [8, 10], [13, 13], [14, 13], [4, 15]]],
    [2, [[2, 0], [3, 0], [9, 1], [15, 1], [1, 5], [6, 4], [11, 7], [12, 7], [3, 9], [9, 9], [10, 9], [1, 14], [7, 13], [15, 15]]],
    [3, [[5, 2], [13, 0], [4, 8], [14, 10], [10, 14]]],
    [4, [[8, 3], [0, 7], [7, 7], [12, 11], [2, 12]]],
  ]);
  return c;
}

function oakLog() {
  const p = [rgba('#3c281c'), rgba('#594027'), rgba('#795735'), rgba('#9a7144'), rgba('#b28755')];
  const c = makeCanvas(p[2]);
  const bands = [[0, 2, 1], [3, 5, 3], [6, 8, 1], [9, 11, 3], [12, 15, 1]];
  for (const [x0, x1, shade] of bands) rect(c, x0, 0, x1 - x0 + 1, 16, p[shade]);
  rect(c, 1, 0, 1, 16, p[0]); rect(c, 7, 0, 1, 16, p[0]); rect(c, 13, 0, 1, 16, p[0]);
  pixels(c, p[4], [[4, 1], [4, 2], [10, 3], [10, 4], [15, 1], [3, 8], [4, 8], [9, 10], [10, 10], [15, 12], [5, 14]]);
  pixels(c, p[0], [[2, 5], [5, 6], [11, 7], [14, 4], [0, 11], [6, 12], [12, 14]]);
  return c;
}

function oakPlanks() {
  const p = [rgba('#6d4726'), rgba('#8c6031'), rgba('#ad7b3d'), rgba('#cd9950'), rgba('#e0b56d')];
  const c = makeCanvas(p[2]);
  for (const y of [0, 4, 8, 12]) rect(c, 0, y, 16, 1, p[0]);
  rect(c, 7, 1, 1, 3, p[0]); rect(c, 12, 5, 1, 3, p[0]); rect(c, 5, 9, 1, 3, p[0]); rect(c, 10, 13, 1, 3, p[0]);
  rect(c, 0, 1, 16, 1, p[3]); rect(c, 0, 5, 16, 1, p[3]); rect(c, 0, 9, 16, 1, p[3]); rect(c, 0, 13, 16, 1, p[3]);
  pixels(c, p[4], [[2, 2], [3, 2], [10, 2], [14, 6], [15, 6], [3, 10], [8, 10], [13, 14], [14, 14]]);
  pixels(c, p[1], [[5, 3], [11, 3], [2, 7], [8, 7], [14, 11], [2, 15], [7, 15]]);
  return c;
}

function oakLeaves() {
  const p = [rgba('#3f3f3f'), rgba('#626262'), rgba('#7d7d7d'), rgba('#9b9b9b'), rgba('#b4b4b4')];
  const c = makeCanvas(p[1]);
  const holes = [[0, 0], [7, 0], [15, 2], [3, 3], [11, 4], [5, 7], [14, 8], [1, 10], [9, 11], [4, 14], [12, 15]];
  for (const [x, y] of holes) pixel(c, x, y, transparent);
  pixels(c, p[0], [[1, 1], [2, 1], [8, 1], [12, 2], [4, 4], [5, 4], [9, 5], [14, 5], [1, 7], [7, 8], [8, 8], [12, 9], [3, 11], [6, 12], [14, 12], [0, 15], [10, 14]]);
  pixels(c, p[2], [[4, 0], [5, 0], [10, 1], [1, 4], [7, 3], [13, 4], [3, 7], [10, 7], [15, 10], [5, 10], [11, 12], [2, 14], [8, 15]]);
  pixels(c, p[3], [[2, 2], [6, 1], [12, 6], [4, 9], [9, 9], [14, 14]]);
  pixels(c, p[4], [[13, 1], [0, 6], [8, 5], [6, 14]]);
  return c;
}

function ore(orePalette, clusters) {
  const c = stoneBase();
  for (const cluster of clusters) {
    for (const [x, y, shade = 1] of cluster) pixel(c, x, y, orePalette[shade]);
  }
  return c;
}

function coalOre() {
  const p = [rgba('#15191d'), rgba('#242a2f'), rgba('#3a4248'), rgba('#596168')];
  return ore(p, [
    [[2, 2, 2], [3, 2, 1], [2, 3, 1], [3, 3, 0], [4, 3, 1], [3, 4, 2]],
    [[10, 1, 1], [11, 1, 0], [11, 2, 1], [12, 2, 2]],
    [[7, 7, 2], [8, 7, 1], [9, 7, 1], [7, 8, 1], [8, 8, 0], [8, 9, 2]],
    [[1, 11, 1], [2, 11, 0], [3, 11, 1], [2, 12, 1], [3, 12, 2]],
    [[12, 12, 2], [13, 12, 1], [14, 12, 0], [13, 13, 1], [14, 13, 2]],
  ]);
}

function ironOre() {
  const p = [rgba('#7a4937'), rgba('#a76648'), rgba('#cf8d67'), rgba('#f0b994')];
  return ore(p, [
    [[2, 2, 1], [3, 2, 2], [4, 2, 1], [3, 3, 3], [4, 3, 2]],
    [[11, 1, 1], [12, 1, 2], [12, 2, 3]],
    [[7, 6, 1], [8, 6, 2], [9, 6, 1], [6, 7, 2], [7, 7, 3], [8, 7, 2], [7, 8, 1]],
    [[1, 11, 2], [2, 11, 3], [3, 11, 2], [2, 12, 1]],
    [[11, 12, 1], [12, 12, 2], [13, 12, 3], [14, 12, 2], [13, 13, 1]],
  ]);
}

function diamondOre() {
  const p = [rgba('#087f88'), rgba('#08b7bd'), rgba('#31dce0'), rgba('#b5ffff')];
  return ore(p, [
    [[2, 2, 1], [3, 2, 2], [3, 3, 3], [4, 3, 1]],
    [[11, 1, 1], [12, 1, 3], [12, 2, 2]],
    [[7, 6, 1], [8, 6, 2], [9, 6, 1], [7, 7, 3], [8, 7, 2], [8, 8, 1]],
    [[1, 11, 2], [2, 11, 3], [3, 11, 1], [2, 12, 1]],
    [[11, 12, 1], [12, 12, 2], [13, 12, 3], [14, 12, 1], [13, 13, 2]],
  ]);
}

const itemOutline = rgba('#123a3b');
const diamondPalette = [rgba('#087f83'), rgba('#0fb8b9'), rgba('#38dddd'), rgba('#bfffff'), rgba('#ffffff')];
const woodPalette = [rgba('#3e2818'), rgba('#67431f'), rgba('#94642c'), rgba('#c18b43')];

function diamond() {
  const c = makeCanvas();
  polygon(c, [[3, 5], [6, 2], [11, 2], [14, 5], [12, 11], [8, 14], [4, 11]], itemOutline);
  polygon(c, [[4, 5], [7, 3], [10, 3], [13, 5], [11, 10], [8, 13], [5, 10]], diamondPalette[1]);
  polygon(c, [[4, 5], [7, 3], [8, 5], [5, 9]], diamondPalette[3]);
  polygon(c, [[8, 5], [12, 5], [11, 9], [8, 12]], diamondPalette[2]);
  pixels(c, diamondPalette[4], [[6, 4], [7, 4], [5, 6], [6, 6]]);
  pixels(c, diamondPalette[0], [[5, 10], [8, 13], [11, 10], [12, 7]]);
  return c;
}

function ironIngot() {
  const c = makeCanvas();
  const outline = rgba('#53575e');
  polygon(c, [[2, 7], [5, 4], [12, 4], [14, 7], [12, 11], [4, 11]], outline);
  polygon(c, [[3, 7], [6, 5], [11, 5], [13, 7], [11, 10], [5, 10]], rgba('#b9bdc2'));
  polygon(c, [[3, 7], [6, 5], [12, 5], [10, 7]], rgba('#f5f6f3'));
  rect(c, 5, 8, 7, 2, rgba('#d7d9db'));
  pixels(c, rgba('#ffffff'), [[6, 5], [7, 5], [4, 7]]);
  pixels(c, rgba('#8c9299'), [[5, 10], [10, 10], [12, 8]]);
  return c;
}

function apple() {
  const c = makeCanvas();
  const outline = rgba('#65171b');
  polygon(c, [[4, 4], [7, 3], [9, 4], [11, 3], [14, 6], [14, 11], [11, 14], [5, 14], [2, 11], [2, 6]], outline);
  polygon(c, [[4, 5], [7, 4], [9, 5], [11, 4], [13, 6], [13, 11], [10, 13], [5, 13], [3, 10], [3, 6]], rgba('#c9272d'));
  polygon(c, [[4, 5], [7, 4], [8, 6], [6, 11], [3, 10], [3, 6]], rgba('#ef3940'));
  pixels(c, rgba('#ff9b83'), [[5, 5], [4, 6], [4, 7]]);
  pixels(c, rgba('#8d1d25'), [[10, 12], [11, 11], [12, 9]]);
  rect(c, 8, 1, 1, 4, rgba('#4a2a19'));
  pixels(c, rgba('#5e9d32'), [[9, 2], [10, 1], [11, 1], [10, 2]]);
  return c;
}

function bread() {
  const c = makeCanvas();
  const outline = rgba('#704318');
  polygon(c, [[2, 7], [4, 4], [8, 2], [12, 3], [14, 6], [14, 10], [11, 13], [5, 14], [2, 11]], outline);
  polygon(c, [[3, 7], [5, 5], [8, 3], [11, 4], [13, 6], [13, 10], [10, 12], [5, 13], [3, 10]], rgba('#c88325'));
  polygon(c, [[3, 7], [5, 5], [8, 3], [11, 4], [12, 6], [9, 10], [4, 11], [3, 10]], rgba('#e3a23b'));
  pixels(c, rgba('#f7cc68'), [[5, 6], [6, 5], [8, 4], [4, 8]]);
  line(c, 8, 5, 10, 7, rgba('#9f5d1c'));
  line(c, 6, 7, 8, 9, rgba('#9f5d1c'));
  pixels(c, rgba('#8b5018'), [[10, 11], [12, 9], [6, 12]]);
  return c;
}

function diamondSword() {
  const c = makeCanvas();
  line(c, 3, 13, 12, 4, itemOutline, 3);
  line(c, 3, 13, 12, 4, diamondPalette[2]);
  pixels(c, diamondPalette[3], [[11, 4], [12, 3], [10, 5], [9, 6], [8, 7], [7, 8]]);
  pixels(c, diamondPalette[0], [[5, 10], [6, 9], [7, 8], [8, 7]]);
  line(c, 2, 11, 5, 14, itemOutline, 2);
  line(c, 2, 11, 5, 14, diamondPalette[0]);
  line(c, 2, 14, 5, 11, woodPalette[0], 2);
  line(c, 2, 14, 5, 11, woodPalette[2]);
  pixel(c, 2, 14, woodPalette[3]);
  return c;
}

function diamondPickaxe() {
  const c = makeCanvas();
  line(c, 4, 14, 10, 5, woodPalette[0], 3);
  line(c, 4, 14, 10, 5, woodPalette[2]);
  pixel(c, 4, 14, woodPalette[3]);
  polygon(c, [[2, 3], [8, 2], [13, 4], [14, 6], [13, 7], [11, 5], [8, 4], [4, 5], [2, 5]], itemOutline);
  polygon(c, [[3, 3], [8, 3], [12, 4], [13, 5], [12, 5], [8, 4], [4, 4], [3, 5]], diamondPalette[1]);
  pixels(c, diamondPalette[3], [[4, 3], [5, 3], [8, 3], [12, 4]]);
  pixels(c, diamondPalette[0], [[3, 5], [9, 4], [12, 5]]);
  return c;
}

function diamondAxe() {
  const c = makeCanvas();
  line(c, 4, 14, 10, 5, woodPalette[0], 3);
  line(c, 4, 14, 10, 5, woodPalette[2]);
  pixel(c, 4, 14, woodPalette[3]);
  polygon(c, [[7, 2], [12, 2], [14, 4], [13, 8], [10, 9], [8, 7], [6, 7], [5, 5]], itemOutline);
  polygon(c, [[8, 3], [11, 3], [13, 4], [12, 7], [10, 8], [9, 6], [7, 6], [6, 5]], diamondPalette[1]);
  polygon(c, [[8, 3], [11, 3], [12, 4], [8, 5], [6, 5]], diamondPalette[3]);
  pixels(c, diamondPalette[4], [[9, 3], [10, 3]]);
  pixels(c, diamondPalette[0], [[10, 8], [12, 7], [7, 6]]);
  return c;
}

const assets = [
  ['Grass top', 'public/textures/block/grass_block_top.png', grassTop],
  ['Dirt', 'public/textures/block/dirt.png', dirt],
  ['Stone', 'public/textures/block/stone.png', stoneBase],
  ['Cobblestone', 'public/textures/block/cobblestone.png', cobblestone],
  ['Sand', 'public/textures/block/sand.png', sand],
  ['Oak log', 'public/textures/block/oak_log.png', oakLog],
  ['Oak planks', 'public/textures/block/oak_planks.png', oakPlanks],
  ['Oak leaves', 'public/textures/block/oak_leaves.png', oakLeaves],
  ['Coal ore', 'public/textures/block/coal_ore.png', coalOre],
  ['Iron ore', 'public/textures/block/iron_ore.png', ironOre],
  ['Diamond ore', 'public/textures/block/diamond_ore.png', diamondOre],
  ['Diamond', 'public/textures/item/diamond.png', diamond],
  ['Iron ingot', 'public/textures/item/iron_ingot.png', ironIngot],
  ['Apple', 'public/textures/item/apple.png', apple],
  ['Bread', 'public/textures/item/bread.png', bread],
  ['Diamond sword', 'public/textures/item/diamond_sword.png', diamondSword],
  ['Diamond pickaxe', 'public/textures/item/diamond_pickaxe.png', diamondPickaxe],
  ['Diamond axe', 'public/textures/item/diamond_axe.png', diamondAxe],
];

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function pngFromCanvas(canvas) {
  const width = 32;
  const height = 32;
  const rows = [];
  for (let y = 0; y < 16; y += 1) {
    const row = [];
    for (let repeatY = 0; repeatY < 2; repeatY += 1) {
      row.push(0);
      for (let x = 0; x < 16; x += 1) {
        for (let repeatX = 0; repeatX < 2; repeatX += 1) row.push(...canvas[y][x]);
      }
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngDimensions(file) {
  const data = readFileSync(file);
  if (!data.subarray(1, 4).equals(Buffer.from('PNG'))) throw new Error(`${file} is not PNG`);
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

for (const [label, targetPath, draw] of assets) {
  const target = join(ROOT, targetPath);
  const before = join(BEFORE_ROOT, targetPath.replace(/^public\//, ''));
  const [width, height] = pngDimensions(target);
  if (width !== 32 || height !== 32) throw new Error(`${targetPath} must remain 32x32, got ${width}x${height}`);
  mkdirSync(dirname(before), { recursive: true });
  if (captureBaseline) {
    if (existsSync(before)) throw new Error(`Baseline already exists: ${relative(ROOT, before)}`);
    copyFileSync(target, before);
  } else if (!existsSync(before)) {
    throw new Error(`Missing baseline ${relative(ROOT, before)}; run once with --capture-baseline`);
  }
  writeFileSync(target, pngFromCanvas(draw()));
  console.log(`${label}: ${targetPath}`);
}

const montageArgs = ['montage'];
for (const [label, targetPath] of assets) {
  const before = join(BEFORE_ROOT, targetPath.replace(/^public\//, ''));
  montageArgs.push('-label', `${label}\nBEFORE`, before, '-label', `${label}\nAFTER`, join(ROOT, targetPath));
}
montageArgs.push(
  '-filter', 'point', '-resize', '192x192',
  '-background', '#10151a', '-fill', '#f4f6f7', '-stroke', 'none',
  '-font', 'DejaVu-Sans', '-pointsize', '18',
  '-bordercolor', '#34414b', '-border', '2',
  '-tile', '6x6', '-geometry', '+16+18', join(ARTIFACT_ROOT, 'before-after.png'),
);
mkdirSync(ARTIFACT_ROOT, { recursive: true });
const montage = spawnSync('magick', montageArgs, { encoding: 'utf8' });
if (montage.status !== 0) {
  console.warn('Contact sheet was not generated:', montage.stderr.trim());
} else {
  console.log(`Contact sheet: ${relative(ROOT, join(ARTIFACT_ROOT, 'before-after.png'))}`);
}
