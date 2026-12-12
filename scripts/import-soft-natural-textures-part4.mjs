#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { encodeRgbaPng } from './png-rgba.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part4');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'part4-before/textures/item');

/** Eight-item sheet, row-major. */
export const PART4_SHEET_A = Object.freeze([
  'apple', 'bread', 'beef', 'cooked_beef',
  'porkchop', 'cooked_porkchop', 'chicken', 'cooked_chicken',
]);

/** Six-item sheet, row-major. */
export const PART4_SHEET_B = Object.freeze([
  'carrot', 'potato', 'baked_potato',
  'melon_slice', 'pumpkin_pie', 'golden_apple',
]);

export const PART4_TARGETS = Object.freeze([...PART4_SHEET_A, ...PART4_SHEET_B]);
/** Part five replaces this icon. Re-running part four must not restore the old slice. */
export const PART4_SUPERSEDED = Object.freeze(['melon_slice']);

export const PART4_OUTPUT_SIZE = 32;
/** Longest side of the fitted sprite. The rest of the 32² tile stays transparent. */
export const PART4_LONG_SIDE = 28;
/** Sheet A keeps texels at or above this straight alpha. Glow and soft fringe drop out. */
export const PART4_ALPHA_MIN = 140;
/** Sheet B is RGB on black. Near-black shadow and bloom drop out; dark food outlines stay. */
export const PART4_RGB_MIN = 28;
/** Source-pixel components smaller than this are stray specks, not the item. */
export const PART4_MIN_SOURCE_COMPONENT = 200;
/** Output specks below this size are sampling noise. */
export const PART4_MIN_OUTPUT_COMPONENT = 3;
/** Enclosed sampling gaps of this size are filled. Larger silhouette gaps stay. */
export const PART4_FILL_HOLE_MAX = 2;

const SHEETS = Object.freeze({
  eight: { file: 'food-eight.png', width: 1448, height: 1086, columns: 4, rows: 2, mode: 'alpha' },
  warm: { file: 'food-warm.png', width: 1536, height: 1024, columns: 3, rows: 2, mode: 'rgb' },
});

function roundHalfEven(value) {
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction > 0.5) return floor + 1;
  if (fraction < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

function readChunks(bytes) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Not a PNG');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const bit = bytes[24];
  const color = bytes[25];
  const interlace = bytes[28];
  if (bit !== 8 || interlace !== 0) throw new Error(`Unsupported PNG ${width}x${height}`);
  const idat = [];
  let palette = null;
  let transparency = null;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + size);
    if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') palette = Buffer.from(data);
    else if (type === 'tRNS') transparency = Buffer.from(data);
    offset += size + 12;
  }
  return { width, height, color, palette, transparency, raw: inflateSync(Buffer.concat(idat)) };
}

function unfilter(raw, width, height, channels) {
  const stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error('Invalid PNG scanlines');
  const src = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error('Unknown PNG filter');
    for (let x = 0; x < stride; x += 1) {
      const i = y * stride + x;
      const left = x >= channels ? src[i - channels] : 0;
      const up = y ? src[i - stride] : 0;
      const upLeft = y && x >= channels ? src[i - stride - channels] : 0;
      const estimate = left + up - upLeft;
      const predictor = filter === 0 ? 0
        : filter === 1 ? left
          : filter === 2 ? up
            : filter === 3 ? Math.floor((left + up) / 2)
              : Math.abs(estimate - left) <= Math.abs(estimate - up)
                && Math.abs(estimate - left) <= Math.abs(estimate - upLeft) ? left
                : Math.abs(estimate - up) <= Math.abs(estimate - upLeft) ? up : upLeft;
      src[i] = (raw[y * (stride + 1) + 1 + x] + predictor) & 255;
    }
  }
  return src;
}

export function decodePng(bytes) {
  const { width, height, color, palette, transparency, raw } = readChunks(bytes);
  if (color === 2 || color === 6) {
    const channels = color === 6 ? 4 : 3;
    const src = unfilter(raw, width, height, channels);
    const data = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      const o = i * channels;
      data[i * 4] = src[o];
      data[i * 4 + 1] = src[o + 1];
      data[i * 4 + 2] = src[o + 2];
      data[i * 4 + 3] = channels === 4 ? src[o + 3] : 255;
    }
    return { width, height, data };
  }
  if (color !== 3 || !palette) throw new Error(`Unsupported PNG color ${color}`);
  const src = unfilter(raw, width, height, 1);
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const index = src[i];
    const o = index * 3;
    data[i * 4] = palette[o];
    data[i * 4 + 1] = palette[o + 1];
    data[i * 4 + 2] = palette[o + 2];
    data[i * 4 + 3] = transparency && index < transparency.length ? transparency[index] : 255;
  }
  return { width, height, data };
}

function readImage(path) {
  if (!existsSync(path)) throw new Error(`Missing ${relative(ROOT, path)}`);
  return decodePng(readFileSync(path));
}

function foreground(mode, r, g, b, a) {
  if (mode === 'alpha') return a >= PART4_ALPHA_MIN;
  return Math.max(r, g, b) >= PART4_RGB_MIN;
}

function components(mask, width, height) {
  const seen = new Uint8Array(width * height);
  const groups = [];
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    const pixels = [];
    while (stack.length) {
      const index = stack.pop();
      pixels.push(index);
      const x = index % width;
      const y = (index - x) / width;
      const neighbors = [index - 1, index + 1, index - width, index + width];
      const xs = [x - 1, x + 1, x, x];
      const ys = [y, y, y - 1, y + 1];
      for (let n = 0; n < 4; n += 1) {
        if (xs[n] < 0 || ys[n] < 0 || xs[n] >= width || ys[n] >= height) continue;
        const next = neighbors[n];
        if (seen[next] || !mask[next]) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    groups.push(pixels);
  }
  return groups;
}

function keepLarge(mask, width, height, minimum) {
  const keep = new Uint8Array(width * height);
  const sizes = [];
  for (const pixels of components(mask, width, height)) {
    sizes.push(pixels.length);
    if (pixels.length < minimum) continue;
    for (const index of pixels) keep[index] = 1;
  }
  return { keep, sizes };
}

function extractCell(image, cell, mode) {
  const { x0, y0, width, height } = cell;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = ((y0 + y) * image.width + (x0 + x)) * 4;
      if (foreground(mode, image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3])) {
        mask[y * width + x] = 1;
      }
    }
  }
  const { keep, sizes } = keepLarge(mask, width, height, PART4_MIN_SOURCE_COMPONENT);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!keep[y * width + x]) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error('Food cell has no foreground');
  return { keep, width, height, minX, minY, boxW: maxX - minX + 1, boxH: maxY - minY + 1, sizes };
}

function fitSprite(image, originX, originY, cell) {
  const scale = PART4_LONG_SIDE / Math.max(cell.boxW, cell.boxH);
  const fittedW = Math.min(PART4_LONG_SIDE, Math.max(1, roundHalfEven(cell.boxW * scale)));
  const fittedH = Math.min(PART4_LONG_SIDE, Math.max(1, roundHalfEven(cell.boxH * scale)));
  const data = Buffer.alloc(PART4_OUTPUT_SIZE * PART4_OUTPUT_SIZE * 4);
  const offsetX = Math.floor((PART4_OUTPUT_SIZE - fittedW) / 2);
  const offsetY = Math.floor((PART4_OUTPUT_SIZE - fittedH) / 2);
  for (let y = 0; y < fittedH; y += 1) {
    const sy = Math.min(cell.boxH - 1, Math.floor((y + 0.5) * cell.boxH / fittedH));
    for (let x = 0; x < fittedW; x += 1) {
      const sx = Math.min(cell.boxW - 1, Math.floor((x + 0.5) * cell.boxW / fittedW));
      if (!cell.keep[(cell.minY + sy) * cell.width + (cell.minX + sx)]) continue;
      const from = ((originY + cell.minY + sy) * image.width + (originX + cell.minX + sx)) * 4;
      const to = ((offsetY + y) * PART4_OUTPUT_SIZE + (offsetX + x)) * 4;
      data[to] = image.data[from];
      data[to + 1] = image.data[from + 1];
      data[to + 2] = image.data[from + 2];
      data[to + 3] = 255;
    }
  }
  pruneSpecks(data);
  fillTinyHoles(data);
  return {
    width: PART4_OUTPUT_SIZE,
    height: PART4_OUTPUT_SIZE,
    data,
    fittedW,
    fittedH,
  };
}

function pruneSpecks(data) {
  const size = PART4_OUTPUT_SIZE;
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4 + 3] ? 1 : 0;
  const { keep } = keepLarge(mask, size, size, PART4_MIN_OUTPUT_COMPONENT);
  for (let i = 0; i < mask.length; i += 1) {
    if (!keep[i]) data.fill(0, i * 4, i * 4 + 4);
  }
}

function fillTinyHoles(data) {
  const size = PART4_OUTPUT_SIZE;
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4 + 3] ? 0 : 1;
  for (const pixels of components(mask, size, size)) {
    const touchesBorder = pixels.some((index) => {
      const x = index % size;
      const y = (index - x) / size;
      return x === 0 || y === 0 || x === size - 1 || y === size - 1;
    });
    if (touchesBorder || pixels.length > PART4_FILL_HOLE_MAX) continue;
    for (const index of pixels) {
      const x = index % size;
      const y = (index - x) / size;
      const neighbors = [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]];
      const color = [0, 0, 0];
      let count = 0;
      for (const [nx, ny] of neighbors) {
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const n = (ny * size + nx) * 4;
        if (!data[n + 3]) continue;
        color[0] += data[n];
        color[1] += data[n + 1];
        color[2] += data[n + 2];
        count += 1;
      }
      if (!count) continue;
      const to = index * 4;
      data[to] = Math.round(color[0] / count);
      data[to + 1] = Math.round(color[1] / count);
      data[to + 2] = Math.round(color[2] / count);
      data[to + 3] = 255;
    }
  }
}

function pointScale(image, size) {
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * image.height / size));
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * image.width / size));
      const from = (sy * image.width + sx) * 4;
      const to = (y * size + x) * 4;
      data[to] = image.data[from];
      data[to + 1] = image.data[from + 1];
      data[to + 2] = image.data[from + 2];
      data[to + 3] = image.data[from + 3] ? 255 : 0;
    }
  }
  return { width: size, height: size, data };
}

function buildContactSheet(records) {
  const tile = 48;
  const gap = 4;
  const columns = PART4_TARGETS.length;
  const width = columns * tile + (columns - 1) * gap;
  const height = tile * 2 + gap;
  const data = Buffer.alloc(width * height * 4, 18);
  const blit = (image, dx, dy) => {
    const scaled = pointScale(image, tile);
    for (let y = 0; y < tile; y += 1) {
      for (let x = 0; x < tile; x += 1) {
        const from = (y * tile + x) * 4;
        if (!scaled.data[from + 3]) continue;
        const to = ((dy + y) * width + (dx + x)) * 4;
        data[to] = scaled.data[from];
        data[to + 1] = scaled.data[from + 1];
        data[to + 2] = scaled.data[from + 2];
        data[to + 3] = 255;
      }
    }
  };
  records.forEach((record, index) => {
    const x = index * (tile + gap);
    blit(record.beforeImage, x, 0);
    blit(record.afterImage, x, tile + gap);
  });
  return encodeRgbaPng({ width, height, data });
}

function loadSheet(spec) {
  const image = readImage(join(SOURCE_ROOT, spec.file));
  if (image.width !== spec.width || image.height !== spec.height) {
    throw new Error(`${spec.file}: expected ${spec.width}x${spec.height}, got ${image.width}x${image.height}`);
  }
  if (image.width % spec.columns || image.height % spec.rows) {
    throw new Error(`${spec.file}: grid does not divide the sheet`);
  }
  return image;
}

export function importSoftNaturalTexturesPart4() {
  if (new Set(PART4_TARGETS).size !== 14) throw new Error('Part 4 must name 14 unique foods');
  const eight = loadSheet(SHEETS.eight);
  const warm = loadSheet(SHEETS.warm);
  const jobs = [
    ...PART4_SHEET_A.map((id, index) => ({ id, image: eight, spec: SHEETS.eight, index })),
    ...PART4_SHEET_B.map((id, index) => ({ id, image: warm, spec: SHEETS.warm, index })),
  ];
  const records = [];
  for (const job of jobs) {
    const cellW = job.spec.width / job.spec.columns;
    const cellH = job.spec.height / job.spec.rows;
    const column = job.index % job.spec.columns;
    const row = Math.floor(job.index / job.spec.columns);
    const extracted = extractCell(job.image, {
      x0: column * cellW,
      y0: row * cellH,
      width: cellW,
      height: cellH,
    }, job.spec.mode);
    const sprite = fitSprite(job.image, column * cellW, row * cellH, extracted);
    const encoded = encodeRgbaPng(sprite);
    const output = join(ROOT, 'public/textures/item', `${job.id}.png`);
    const superseded = PART4_SUPERSEDED.includes(job.id);
    mkdirSync(dirname(output), { recursive: true });
    if (!superseded) writeFileSync(output, encoded);
    const beforePath = join(BEFORE_ROOT, `${job.id}.png`);
    const written = superseded && existsSync(output) ? readFileSync(output) : encoded;
    records.push({
      id: job.id,
      output: relative(ROOT, output),
      before: relative(ROOT, beforePath),
      width: sprite.width,
      height: sprite.height,
      fitted: [sprite.fittedW, sprite.fittedH],
      sha256: createHash('sha256').update(written).digest('hex'),
      status: superseded ? 'superseded' : 'integrated',
      beforeImage: readImage(beforePath),
      afterImage: sprite,
    });
  }
  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  writeFileSync(join(ARTIFACT_ROOT, 'part4-before-after.png'), buildContactSheet(records));
  const report = {
    integrated: records.filter((record) => record.status !== 'superseded').length,
    superseded: PART4_SUPERSEDED,
    outputSize: PART4_OUTPUT_SIZE,
    longSide: PART4_LONG_SIDE,
    alphaMaskChanged: true,
    rendererUnchanged: true,
    records: records.map(({ beforeImage, afterImage, ...record }) => record),
  };
  writeFileSync(join(ARTIFACT_ROOT, 'part4-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart4();
  console.log(`Integrated ${report.integrated}/14 food textures.`);
  for (const record of report.records) console.log(`${record.id} ${record.fitted.join('x')} ${record.sha256}`);
}
