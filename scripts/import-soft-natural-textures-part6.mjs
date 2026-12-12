#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodeRgbaPng } from './png-rgba.mjs';
import { decodePng } from './import-soft-natural-textures-part4.mjs';
import { tuneSoftNaturalGrass } from './lighten-soft-natural-grass.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part6');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'part6-before/textures');

export const PART6_BOW_ICON = 'item/bow_icon';
export const PART6_POTIONS = Object.freeze([
  'glass_bottle', 'potion_invisibility', 'potion_regeneration', 'potion_repair',
]);
export const PART6_TARGETS = Object.freeze([
  PART6_BOW_ICON,
  ...PART6_POTIONS.map((id) => `item/${id}`),
  'item/ruby_ingot',
  'item/titanium_ingot',
  'item/fire_arrow',
  'item/wh_arrow',
  'block/grass_block_top',
  'block/tall_grass',
  'block/cobweb',
  'entity/chest/normal',
]);

const SHEETS = Object.freeze({
  bow: ['bow-icon.png', 1254, 1254],
  potions: ['potions-atlas.png', 64, 64],
  ruby: ['ruby-pair.png', 1774, 887],
  titanium: ['titanium-pair.png', 1774, 887],
  arrows: ['arrows.png', 1774, 887],
  grass: ['grass-top.png', 1254, 1254],
  tall: ['tall-grass.png', 1312, 1199],
  cobweb: ['cobweb-source.png', 1247, 1261],
});

function roundHalfEven(value) {
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction > 0.5) return floor + 1;
  if (fraction < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

function readImage(path) {
  if (!existsSync(path)) throw new Error(`Missing ${relative(ROOT, path)}`);
  return decodePng(readFileSync(path));
}

function loadSheet(key) {
  const [file, width, height] = SHEETS[key];
  const image = readImage(join(SOURCE_ROOT, file));
  if (image.width !== width || image.height !== height) {
    throw new Error(`${file}: expected ${width}x${height}, got ${image.width}x${image.height}`);
  }
  return image;
}

function blank(width, height = width) {
  return Buffer.alloc(width * height * 4);
}

function nearestCanvas(image, size) {
  const data = blank(size);
  for (let y = 0; y < size; y += 1) {
    const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * image.height / size));
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * image.width / size));
      const from = (sy * image.width + sx) * 4;
      const to = (y * size + x) * 4;
      data[to] = image.data[from];
      data[to + 1] = image.data[from + 1];
      data[to + 2] = image.data[from + 2];
      data[to + 3] = image.data[from + 3];
    }
  }
  return { width: size, height: size, data };
}

function crop(image, x0, y0, width, height) {
  const data = blank(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = ((y0 + y) * image.width + (x0 + x)) * 4;
      const to = (y * width + x) * 4;
      data[to] = image.data[from];
      data[to + 1] = image.data[from + 1];
      data[to + 2] = image.data[from + 2];
      data[to + 3] = image.data[from + 3];
    }
  }
  return { width, height, data };
}

function components(mask, width, height) {
  const seen = new Uint8Array(width * height);
  const groups = [];
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] || seen[index]) continue;
    const stack = [index];
    seen[index] = 1;
    const pixels = [];
    while (stack.length) {
      const current = stack.pop();
      pixels.push(current);
      const x = current % width;
      const y = (current - x) / width;
      for (const [nx, ny, neighbor] of [
        [x - 1, y, current - 1],
        [x + 1, y, current + 1],
        [x, y - 1, current - width],
        [x, y + 1, current + width],
      ]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (seen[neighbor] || !mask[neighbor]) continue;
        seen[neighbor] = 1;
        stack.push(neighbor);
      }
    }
    groups.push(pixels);
  }
  return groups;
}

function foregroundMask(image, alphaMin) {
  const mask = new Uint8Array(image.width * image.height);
  for (let i = 0; i < mask.length; i += 1) {
    if (image.data[i * 4 + 3] >= alphaMin) mask[i] = 1;
  }
  return mask;
}

function bounds(mask, width) {
  let minX = width;
  let minY = mask.length / width;
  let maxX = -1;
  let maxY = -1;
  const height = mask.length / width;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error('Empty sprite');
  return { minX, minY, maxX, maxY, boxW: maxX - minX + 1, boxH: maxY - minY + 1 };
}

function keepLarge(image, alphaMin, minimum) {
  const mask = foregroundMask(image, alphaMin);
  const keep = new Uint8Array(mask.length);
  for (const pixels of components(mask, image.width, image.height)) {
    if (pixels.length < minimum) continue;
    for (const index of pixels) keep[index] = 1;
  }
  if (!keep.some(Boolean)) throw new Error('No foreground');
  return keep;
}

function fitSprite(image, mask, size, longSide, anchor) {
  const box = bounds(mask, image.width);
  const scale = longSide / Math.max(box.boxW, box.boxH);
  const fittedW = Math.min(longSide, Math.max(1, roundHalfEven(box.boxW * scale)));
  const fittedH = Math.min(longSide, Math.max(1, roundHalfEven(box.boxH * scale)));
  const destX = Math.floor((size - fittedW) / 2);
  const destY = anchor === 'bottom'
    ? size - fittedH
    : Math.floor((size - fittedH) / 2);
  const data = blank(size);
  for (let y = 0; y < fittedH; y += 1) {
    const sy = Math.min(box.boxH - 1, Math.floor((y + 0.5) * box.boxH / fittedH));
    for (let x = 0; x < fittedW; x += 1) {
      const sx = Math.min(box.boxW - 1, Math.floor((x + 0.5) * box.boxW / fittedW));
      const local = (box.minY + sy) * image.width + (box.minX + sx);
      if (!mask[local]) continue;
      const from = local * 4;
      const to = ((destY + y) * size + (destX + x)) * 4;
      data[to] = image.data[from];
      data[to + 1] = image.data[from + 1];
      data[to + 2] = image.data[from + 2];
      data[to + 3] = 255;
    }
  }
  return { width: size, height: size, data, fitted: [fittedW, fittedH] };
}

function halfSprite(image, side) {
  const x0 = side === 'left' ? 0 : Math.floor(image.width / 2);
  const width = side === 'left' ? Math.floor(image.width / 2) : image.width - Math.floor(image.width / 2);
  return crop(image, x0, 0, width, image.height);
}

function luminance(r, g, b) {
  return Math.round(r * 0.299 + g * 0.587 + b * 0.114);
}

function liftGrass(value, inMin, inMax, outMin, outMax) {
  const t = Math.max(0, Math.min(1, (value - inMin) / (inMax - inMin)));
  return Math.round(outMin + t * (outMax - outMin));
}

function grassTop(image) {
  const size = 32;
  const gray = Array.from({ length: size }, () => new Uint8Array(size));
  for (let y = 0; y < size; y += 1) {
    const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * image.height / size));
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * image.width / size));
      const i = (sy * image.width + sx) * 4;
      gray[y][x] = luminance(image.data[i], image.data[i + 1], image.data[i + 2]);
    }
  }
  for (let x = 0; x < size; x += 1) {
    const average = Math.round((gray[0][x] + gray[size - 1][x]) / 2);
    gray[0][x] = average;
    gray[size - 1][x] = average;
  }
  for (let y = 0; y < size; y += 1) {
    const average = Math.round((gray[y][0] + gray[y][size - 1]) / 2);
    gray[y][0] = average;
    gray[y][size - 1] = average;
  }
  const data = blank(size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const to = (y * size + x) * 4;
      data[to] = data[to + 1] = data[to + 2] = liftGrass(gray[y][x], 92, 138, 175, 240);
      data[to + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

function tallGrass(image) {
  const mask = keepLarge(image, 170, 80);
  const fitted = fitSprite(image, mask, 32, 30, 'bottom');
  for (let i = 0; i < fitted.data.length; i += 4) {
    if (!fitted.data[i + 3]) continue;
    const gray = luminance(fitted.data[i], fitted.data[i + 1], fitted.data[i + 2]);
    const lifted = liftGrass(gray, 55, 188, 140, 240);
    fitted.data[i] = fitted.data[i + 1] = fitted.data[i + 2] = lifted;
  }
  return fitted;
}

function line(set, x0, y0, x1, y1) {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let error = dx - dy;
  for (;;) {
    set(x, y);
    if (x === x1 && y === y1) break;
    const twice = 2 * error;
    if (twice > -dy) {
      error -= dy;
      x += sx;
    }
    if (twice < dx) {
      error += dx;
      y += sy;
    }
  }
}

/**
 * The supplied sheet is a solid lattice with a chromatic fringe. The block is two
 * crossed full-cell planes, so the tile is a 1px radial web that reaches every edge.
 */
function cobwebTexture() {
  const size = 32;
  const data = blank(size);
  const set = (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 196;
    data[i + 3] = 255;
  };
  const center = 15;
  line(set, 0, center, size - 1, center);
  line(set, center, 0, center, size - 1);
  line(set, 0, 0, size - 1, size - 1);
  line(set, 0, size - 1, size - 1, 0);
  for (const [ex, ey] of [[0, 8], [0, 23], [31, 8], [31, 23], [8, 0], [23, 0], [8, 31], [23, 31]]) {
    line(set, center, center, ex, ey);
  }
  for (let degree = 0; degree < 360; degree += 8) {
    const radians = degree * Math.PI / 180;
    for (const radius of [8, 13]) {
      set(Math.round(center + Math.cos(radians) * radius), Math.round(center + Math.sin(radians) * radius));
    }
  }
  return { width: size, height: size, data };
}

function repairChestLid(image) {
  if (image.width !== 128 || image.height !== 128) throw new Error('Chest sheet must stay 128x128');
  const data = Buffer.from(image.data);
  const copyRgb = (sx, sy, dx, dy) => {
    const from = (sy * image.width + sx) * 4;
    const to = (dy * image.width + dx) * 4;
    data[to] = data[from];
    data[to + 1] = data[from + 1];
    data[to + 2] = data[from + 2];
  };
  // Lid top UV is x 56..83, y 0..27. Left column and bottom row are already the dark trim.
  for (let y = 0; y < 28; y += 1) copyRgb(56, y, 83, y);
  for (let x = 56; x < 84; x += 1) copyRgb(x, 27, x, 0);
  return { width: 128, height: 128, data };
}

function grayscaleSprite(sprite) {
  for (let i = 0; i < sprite.data.length; i += 4) {
    if (!sprite.data[i + 3]) continue;
    const gray = luminance(sprite.data[i], sprite.data[i + 1], sprite.data[i + 2]);
    sprite.data[i] = sprite.data[i + 1] = sprite.data[i + 2] = gray;
  }
  return sprite;
}

function outputPath(id) {
  return join(ROOT, 'public/textures', `${id}.png`);
}

function pointFit(image, tile) {
  const scale = Math.min(tile / image.width, tile / image.height);
  const fittedW = Math.max(1, Math.round(image.width * scale));
  const fittedH = Math.max(1, Math.round(image.height * scale));
  const data = blank(fittedW, fittedH);
  for (let y = 0; y < fittedH; y += 1) {
    const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * image.height / fittedH));
    for (let x = 0; x < fittedW; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * image.width / fittedW));
      const from = (sy * image.width + sx) * 4;
      const to = (y * fittedW + x) * 4;
      data[to] = image.data[from];
      data[to + 1] = image.data[from + 1];
      data[to + 2] = image.data[from + 2];
      data[to + 3] = image.data[from + 3] ? 255 : 0;
    }
  }
  return { width: fittedW, height: fittedH, data };
}

function buildContactSheet(records) {
  const tile = 64;
  const gap = 8;
  const columns = 4;
  const rows = Math.ceil(records.length / columns);
  const cellH = tile * 2 + gap;
  const width = columns * tile + (columns - 1) * gap;
  const height = rows * cellH + (rows - 1) * gap;
  const data = blank(width, height);
  data.fill(16);
  const blit = (image, dx, dy) => {
    const scaled = pointFit(image, tile);
    const ox = dx + Math.floor((tile - scaled.width) / 2);
    const oy = dy + Math.floor((tile - scaled.height) / 2);
    for (let y = 0; y < scaled.height; y += 1) {
      for (let x = 0; x < scaled.width; x += 1) {
        const from = (y * scaled.width + x) * 4;
        if (!scaled.data[from + 3]) continue;
        const to = ((oy + y) * width + (ox + x)) * 4;
        data[to] = scaled.data[from];
        data[to + 1] = scaled.data[from + 1];
        data[to + 2] = scaled.data[from + 2];
        data[to + 3] = 255;
      }
    }
  };
  records.forEach((record, index) => {
    const x = (index % columns) * (tile + gap);
    const y = Math.floor(index / columns) * (cellH + gap);
    blit(record.beforeImage, x, y);
    blit(record.afterImage, x, y + tile + gap);
  });
  return encodeRgbaPng({ width, height, data });
}

export function importSoftNaturalTexturesPart6() {
  if (new Set(PART6_TARGETS).size !== 13) throw new Error('Part 6 must name 13 unique outputs');
  const bow = loadSheet('bow');
  const potions = loadSheet('potions');
  const ruby = loadSheet('ruby');
  const titanium = loadSheet('titanium');
  const arrows = loadSheet('arrows');
  const grass = loadSheet('grass');
  const tall = loadSheet('tall');
  loadSheet('cobweb');
  const sprites = new Map();

  sprites.set(PART6_BOW_ICON, nearestCanvas(bow, 32));
  PART6_POTIONS.forEach((id, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    sprites.set(`item/${id}`, crop(potions, column * 32, row * 32, 32, 32));
  });
  sprites.set('item/ruby_ingot', fitSprite(halfSprite(ruby, 'left'), keepLarge(halfSprite(ruby, 'left'), 150, 200), 32, 28, 'center'));
  sprites.set('item/titanium_ingot', fitSprite(halfSprite(titanium, 'right'), keepLarge(halfSprite(titanium, 'right'), 150, 200), 32, 28, 'center'));
  sprites.set('item/fire_arrow', fitSprite(halfSprite(arrows, 'left'), keepLarge(halfSprite(arrows, 'left'), 140, 200), 16, 14, 'center'));
  sprites.set('item/wh_arrow', fitSprite(halfSprite(arrows, 'right'), keepLarge(halfSprite(arrows, 'right'), 140, 200), 32, 28, 'center'));
  sprites.set('block/grass_block_top', grassTop(grass));
  sprites.set('block/tall_grass', tallGrass(tall));
  sprites.set('block/cobweb', cobwebTexture());

  const chestPath = join(ROOT, 'public/textures/entity/chest/normal.png');
  const chestBefore = readImage(join(BEFORE_ROOT, 'entity/chest/normal.png'));
  sprites.set('entity/chest/normal', repairChestLid(chestBefore));

  const records = [];
  for (const id of PART6_TARGETS) {
    const sprite = sprites.get(id);
    if (!sprite) throw new Error(`Missing ${id}`);
    const encoded = encodeRgbaPng(sprite);
    const output = outputPath(id);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, encoded);
    const beforePath = join(BEFORE_ROOT, `${id}.png`);
    records.push({
      id,
      output: relative(ROOT, output),
      before: relative(ROOT, beforePath),
      width: sprite.width,
      height: sprite.height,
      sha256: createHash('sha256').update(encoded).digest('hex'),
      beforeImage: id === 'entity/chest/normal' ? chestBefore : readImage(beforePath),
      afterImage: sprite,
    });
  }
  // Part six owns the grayscale grass sprites. Reapply the accepted final tone
  // here as well so a later import cannot restore the over-bright side fringe.
  tuneSoftNaturalGrass();
  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  writeFileSync(join(ARTIFACT_ROOT, 'part6-before-after.png'), buildContactSheet(records));
  const report = {
    integrated: records.length,
    bowIconSeparateFromHeldModel: true,
    potionCellsCopiedWithoutRefit: true,
    grassTopGrayscaleForBiomeTint: true,
    tallGrassGrayscaleForBiomeTint: true,
    grassSideFringeRetuned: true,
    cobwebFullCellCross: true,
    chestLightUnchanged: true,
    rendererPoseUnchanged: true,
    inventoryUiNeedsClarification: true,
    records: records.map(({ beforeImage, afterImage, ...record }) => record),
  };
  writeFileSync(join(ARTIFACT_ROOT, 'part6-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart6();
  console.log(`Integrated ${report.integrated}/13 part-six textures.`);
  for (const record of report.records) console.log(`${record.id} ${record.width}x${record.height} ${record.sha256.slice(0, 12)}`);
}
