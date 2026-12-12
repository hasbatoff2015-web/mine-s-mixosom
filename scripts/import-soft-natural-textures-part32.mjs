#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { encodeRgbaPng } from './png-rgba.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part32');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'part32-before');

export const PART32_TARGETS = Object.freeze([
  'entity/chest/normal',
  'block/glowstone',
]);

/** Source pixels per logical 64-space chest texel. The runtime sheet is 2× that grid. */
export const CHEST_SOURCE_SCALE = 22;
/** Top-left of the vanilla chest grid inside the 1254² oak sheet. */
export const CHEST_SAMPLE_ORIGIN = Object.freeze({ x: 12, y: 146 });
/** Latch sprite in the 128×128 sheet. Lid and body UV islands start outside this corner. */
export const CHEST_LOCK_RECT = Object.freeze({ x: 0, y: 0, width: 12, height: 10 });

const SOURCES = Object.freeze({
  chest: ['chest-oak.png', 1254, 1254],
  glowstone: ['glowstone-amber.png', 1254, 1254],
});

function pngChunks(bytes) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Not a PNG');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const color = bytes[25];
  if (bytes[24] !== 8 || bytes[28] !== 0 || (color !== 2 && color !== 6)) {
    throw new Error(`Unsupported PNG ${width}x${height} color ${color}`);
  }
  const idat = [];
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT') idat.push(bytes.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  return { width, height, color, raw: inflateSync(Buffer.concat(idat)) };
}

export function decodePng(bytes) {
  const { width, height, color, raw } = pngChunks(bytes);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error('Invalid PNG scanlines');
  return decodeScanlines(width, height, channels, raw);
}

function decodeScanlines(width, height, channels, raw) {
  const stride = width * channels;
  const src = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error('Unknown PNG filter');
    for (let x = 0; x < stride; x += 1) {
      const i = y * stride + x;
      const a = x >= channels ? src[i - channels] : 0;
      const b = y ? src[i - stride] : 0;
      const c = y && x >= channels ? src[i - stride - channels] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const predictor = filter === 0 ? 0
        : filter === 1 ? a
          : filter === 2 ? b
            : filter === 3 ? Math.floor((a + b) / 2)
              : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      src[i] = (raw[y * (stride + 1) + 1 + x] + predictor) & 255;
    }
  }
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0, o = 0; i < width * height; i += 1, o += channels) {
    data[i * 4] = src[o];
    data[i * 4 + 1] = src[o + 1];
    data[i * 4 + 2] = src[o + 2];
    data[i * 4 + 3] = channels === 4 ? src[o + 3] : 255;
  }
  return { width, height, data };
}

function readImage(path) {
  if (!existsSync(path)) throw new Error(`Missing ${relative(ROOT, path)}`);
  return decodePng(readFileSync(path));
}

function expectSize(image, width, height, label) {
  if (image.width !== width || image.height !== height) {
    throw new Error(`${label}: expected ${width}x${height}, got ${image.width}x${image.height}`);
  }
}

function sampleChest(source, px, py) {
  const sx = CHEST_SAMPLE_ORIGIN.x
    + Math.floor((px * CHEST_SOURCE_SCALE) / 2)
    + Math.floor(CHEST_SOURCE_SCALE / 4);
  const sy = CHEST_SAMPLE_ORIGIN.y
    + Math.floor((py * CHEST_SOURCE_SCALE) / 2)
    + Math.floor(CHEST_SOURCE_SCALE / 4);
  if (sx < 0 || sy < 0 || sx >= source.width || sy >= source.height) return [0, 0, 0];
  const i = (sy * source.width + sx) * 4;
  return [source.data[i], source.data[i + 1], source.data[i + 2]];
}

function sampleGlowstone(source, px, py) {
  const sx = Math.min(source.width - 1, Math.floor((px + 0.5) * source.width / 32));
  const sy = Math.min(source.height - 1, Math.floor((py + 0.5) * source.height / 32));
  const i = (sy * source.width + sx) * 4;
  return [source.data[i], source.data[i + 1], source.data[i + 2]];
}

function inLock(px, py) {
  return px >= CHEST_LOCK_RECT.x
    && py >= CHEST_LOCK_RECT.y
    && px < CHEST_LOCK_RECT.x + CHEST_LOCK_RECT.width
    && py < CHEST_LOCK_RECT.y + CHEST_LOCK_RECT.height;
}

function composite(width, height, before, colorAt, preserveLock) {
  expectSize(before, width, height, 'baseline');
  const data = Buffer.alloc(width * height * 4);
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const i = (py * width + px) * 4;
      const keep = preserveLock && inLock(px, py);
      const rgb = keep
        ? [before.data[i], before.data[i + 1], before.data[i + 2]]
        : colorAt(px, py);
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = before.data[i + 3];
    }
  }
  return { width, height, data };
}

function pointScale(image, size) {
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * image.width / size));
      const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * image.height / size));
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

function buildContactSheet(chestBefore, chestAfter, glowBefore, glowAfter) {
  const tile = 128;
  const gap = 8;
  const width = tile * 2 + gap;
  const height = tile * 2 + gap;
  const data = Buffer.alloc(width * height * 4, 16);
  const blit = (image, dx, dy) => {
    const scaled = image.width === tile ? image : pointScale(image, tile);
    for (let y = 0; y < tile; y += 1) {
      for (let x = 0; x < tile; x += 1) {
        const from = (y * tile + x) * 4;
        const to = ((dy + y) * width + (dx + x)) * 4;
        data[to] = scaled.data[from];
        data[to + 1] = scaled.data[from + 1];
        data[to + 2] = scaled.data[from + 2];
        data[to + 3] = 255;
      }
    }
  };
  blit(chestBefore, 0, 0);
  blit(chestAfter, tile + gap, 0);
  blit(glowBefore, 0, tile + gap);
  blit(glowAfter, tile + gap, tile + gap);
  return encodeRgbaPng({ width, height, data });
}

export function importSoftNaturalTexturesPart32() {
  if (new Set(PART32_TARGETS).size !== 2) throw new Error('Part 3.2 manifest must contain 2 unique targets');
  for (const [name, [file, width, height]] of Object.entries(SOURCES)) {
    const image = readImage(join(SOURCE_ROOT, file));
    expectSize(image, width, height, `${name} source ${file}`);
  }

  const chestSource = readImage(join(SOURCE_ROOT, SOURCES.chest[0]));
  const glowSource = readImage(join(SOURCE_ROOT, SOURCES.glowstone[0]));
  const chestBefore = readImage(join(BEFORE_ROOT, 'textures/entity/chest/normal.png'));
  const glowBefore = readImage(join(BEFORE_ROOT, 'textures/block/glowstone.png'));
  const chest = composite(128, 128, chestBefore, (px, py) => sampleChest(chestSource, px, py), true);
  const glow = composite(32, 32, glowBefore, (px, py) => sampleGlowstone(glowSource, px, py), false);

  const outputs = {
    'entity/chest/normal': chest,
    'block/glowstone': glow,
  };
  const records = [];
  for (const target of PART32_TARGETS) {
    const output = join(ROOT, 'public/textures', `${target}.png`);
    const before = join(BEFORE_ROOT, 'textures', `${target}.png`);
    const encoded = encodeRgbaPng(outputs[target]);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, encoded);
    records.push({
      target,
      output: relative(ROOT, output),
      before: relative(ROOT, before),
      width: outputs[target].width,
      height: outputs[target].height,
      sha256: createHash('sha256').update(encoded).digest('hex'),
    });
  }

  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const contact = buildContactSheet(chestBefore, chest, glowBefore, glow);
  writeFileSync(join(ARTIFACT_ROOT, 'part32-before-after.png'), contact);
  const report = {
    integrated: records.length,
    chest: {
      scale: CHEST_SOURCE_SCALE,
      origin: CHEST_SAMPLE_ORIGIN,
      lockRect: CHEST_LOCK_RECT,
      alphaFrom: 'part32-before/textures/entity/chest/normal.png',
    },
    glowstone: {
      size: 32,
      emissionUnchanged: true,
      alphaFrom: 'part32-before/textures/block/glowstone.png',
    },
    records,
  };
  writeFileSync(join(ARTIFACT_ROOT, 'part32-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart32();
  console.log(`Integrated ${report.integrated}/2 part-3.2 textures.`);
  for (const record of report.records) console.log(`${record.target} ${record.sha256}`);
}
