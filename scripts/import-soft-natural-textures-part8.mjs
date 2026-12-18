#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { encodeRgbaPng } from './png-rgba.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part8');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'part8-before/entity');

/** Prepared UV sheets copied when their alpha matches the runtime original. */
export const PART8_DIRECT = Object.freeze([
  { source: 'creeper.png', target: 'creeper.png', width: 128, height: 64 },
  { source: 'skeleton.png', target: 'skeleton.png', width: 128, height: 64 },
  { source: 'spider.png', target: 'spider.png', width: 128, height: 64 },
  { source: 'nether_skeleton.png', target: 'nether_skeleton.png', width: 64, height: 32 },
  { source: 'mutant_zombie.png', target: 'mutant_zombie.png', width: 128, height: 128 },
]);

export const PART8_ZOMBIE = 'zombie.png';

/**
 * Infected-zombie source crosses, measured on the 1254² sheet.
 * Each middle row is left, front, right, back in vanilla UV order.
 * Physical zombie.png is 128²; logical UV space is 64², so rects are doubled.
 */
const ZOMBIE_CROSSES = Object.freeze([
  {
    name: 'head',
    offset: [0, 0],
    size: [8, 8, 8],
    x: 22,
    y: 215,
    face: 196,
    splits: [1, 1, 1, 1],
    top: { x: 218, y: 19, w: 196, h: 196 },
    bottom: { x: 218, y: 411, w: 196, h: 74 },
  },
  {
    name: 'body',
    offset: [16, 16],
    size: [8, 12, 4],
    x: 360,
    y: 583,
    w: 475,
    h: 244,
    splits: [4, 8, 4, 8],
    top: { x: 470, y: 497, w: 228, h: 86 },
    bottom: { x: 470, y: 827, w: 228, h: 46 },
  },
  {
    name: 'arm',
    offset: [40, 16],
    size: [4, 12, 4],
    x: 23,
    y: 583,
    w: 342,
    h: 244,
    splits: [1, 1, 1, 1],
    top: { x: 95, y: 497, w: 108, h: 86 },
    bottomFromFront: true,
  },
  {
    name: 'leg',
    offset: [0, 16],
    size: [4, 12, 4],
    x: 28,
    y: 958,
    w: 372,
    h: 274,
    splits: [1, 1, 1, 1],
    top: { x: 113, y: 873, w: 96, h: 85 },
    bottomFromFront: true,
  },
]);

export function decodePng(bytes) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Invalid PNG');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (bytes[24] !== 8 || bytes[28] !== 0) throw new Error('Expected 8-bit non-interlaced PNG');
  const color = bytes[25];
  let palette = null;
  let transparency = null;
  const idat = [];
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const chunk = bytes.subarray(offset + 8, offset + 8 + size);
    if (type === 'IDAT') idat.push(chunk);
    else if (type === 'PLTE') palette = chunk;
    else if (type === 'tRNS') transparency = chunk;
    else if (type === 'IEND') break;
    offset += size + 12;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  if (!channels) throw new Error(`Unsupported PNG color ${color}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const src = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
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
      src[i] = (row[x] + predictor) & 255;
    }
  }
  const data = Buffer.alloc(width * height * 4);
  if (color === 6) data.set(src);
  else if (color === 2) {
    for (let i = 0; i < width * height; i += 1) {
      data[i * 4] = src[i * 3];
      data[i * 4 + 1] = src[i * 3 + 1];
      data[i * 4 + 2] = src[i * 3 + 2];
      data[i * 4 + 3] = 255;
    }
  } else if (color === 3) {
    const alpha = new Array(256).fill(255);
    if (transparency) for (let i = 0; i < transparency.length; i += 1) alpha[i] = transparency[i];
    for (let i = 0; i < width * height; i += 1) {
      const index = src[i];
      data[i * 4] = palette[index * 3];
      data[i * 4 + 1] = palette[index * 3 + 1];
      data[i * 4 + 2] = palette[index * 3 + 2];
      data[i * 4 + 3] = alpha[index];
    }
  } else if (color === 4) {
    for (let i = 0; i < width * height; i += 1) {
      const gray = src[i * 2];
      data[i * 4] = gray;
      data[i * 4 + 1] = gray;
      data[i * 4 + 2] = gray;
      data[i * 4 + 3] = src[i * 2 + 1];
    }
  } else {
    for (let i = 0; i < width * height; i += 1) {
      const gray = src[i];
      data[i * 4] = gray;
      data[i * 4 + 1] = gray;
      data[i * 4 + 2] = gray;
      data[i * 4 + 3] = 255;
    }
  }
  return { width, height, data };
}

function alphaBytes(image) {
  const alpha = Buffer.alloc(image.width * image.height);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = image.data[i * 4 + 3];
  return alpha;
}

function readImage(path) {
  return decodePng(readFileSync(path));
}

function vanillaFaces(offset, size) {
  const [u, v] = offset;
  const [width, height, depth] = size;
  return {
    left: { u, v: v + depth, width: depth, height },
    front: { u: u + depth, v: v + depth, width, height },
    right: { u: u + depth + width, v: v + depth, width: depth, height },
    back: { u: u + depth + width + depth, v: v + depth, width, height },
    top: { u: u + depth, v, width, height: depth },
    bottom: { u: u + depth + width, v, width, height: depth },
  };
}

function sample(image, x, y) {
  const sx = Math.max(0, Math.min(image.width - 1, x));
  const sy = Math.max(0, Math.min(image.height - 1, y));
  const i = (sy * image.width + sx) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2]];
}

function blitNearest(src, rect, dst, logical, scale) {
  const dx = logical.u * scale;
  const dy = logical.v * scale;
  const dw = logical.width * scale;
  const dh = logical.height * scale;
  for (let y = 0; y < dh; y += 1) {
    const sy = rect.y + Math.min(rect.h - 1, Math.floor((y + 0.5) * rect.h / dh));
    for (let x = 0; x < dw; x += 1) {
      const sx = rect.x + Math.min(rect.w - 1, Math.floor((x + 0.5) * rect.w / dw));
      const di = ((dy + y) * dst.width + (dx + x)) * 4;
      if (!dst.data[di + 3]) continue;
      const [r, g, b] = sample(src, sx, sy);
      dst.data[di] = r;
      dst.data[di + 1] = g;
      dst.data[di + 2] = b;
    }
  }
}

function rowSlices(cross) {
  if (cross.face) {
    return [0, 1, 2, 3].map((index) => ({
      x: cross.x + index * cross.face,
      y: cross.y,
      w: cross.face,
      h: cross.face,
    }));
  }
  const total = cross.splits.reduce((sum, value) => sum + value, 0);
  const slices = [];
  let cursor = 0;
  for (const units of cross.splits) {
    const x = cross.x + Math.round(cursor * cross.w / total);
    const next = cross.x + Math.round((cursor + units) * cross.w / total);
    slices.push({ x, y: cross.y, w: next - x, h: cross.h });
    cursor += units;
  }
  return slices;
}

function buildZombie(source, original) {
  if (original.width !== 128 || original.height !== 128) {
    throw new Error(`zombie.png must be 128×128, got ${original.width}×${original.height}`);
  }
  const data = Buffer.from(original.data);
  const dst = { width: original.width, height: original.height, data };
  for (const cross of ZOMBIE_CROSSES) {
    const faces = vanillaFaces(cross.offset, cross.size);
    const [left, front, right, back] = rowSlices(cross);
    blitNearest(source, left, dst, faces.left, 2);
    blitNearest(source, front, dst, faces.front, 2);
    blitNearest(source, right, dst, faces.right, 2);
    blitNearest(source, back, dst, faces.back, 2);
    blitNearest(source, cross.top, dst, faces.top, 2);
    if (cross.bottom) blitNearest(source, cross.bottom, dst, faces.bottom, 2);
    else if (cross.bottomFromFront) {
      const sole = {
        x: front.x,
        y: front.y + Math.floor(front.h * 0.82),
        w: front.w,
        h: Math.max(1, front.h - Math.floor(front.h * 0.82)),
      };
      blitNearest(source, sole, dst, faces.bottom, 2);
    }
  }
  if (!alphaBytes(dst).equals(alphaBytes(original))) {
    throw new Error('zombie alpha changed');
  }
  return dst;
}

function paperDoll(image) {
  const scale = 4;
  const faces = {
    head: vanillaFaces([0, 0], [8, 8, 8]),
    body: vanillaFaces([16, 16], [8, 12, 4]),
    arm: vanillaFaces([40, 16], [4, 12, 4]),
    leg: vanillaFaces([0, 16], [4, 12, 4]),
  };
  const cell = 8 * scale;
  const width = cell * 6;
  const height = cell * 8;
  const data = Buffer.alloc(width * height * 4, 24);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const paint = (logical, dx, dy) => {
    const sx0 = logical.u * 2;
    const sy0 = logical.v * 2;
    const sw = logical.width * 2;
    const sh = logical.height * 2;
    const dw = logical.width * scale;
    const dh = logical.height * scale;
    for (let y = 0; y < dh; y += 1) {
      for (let x = 0; x < dw; x += 1) {
        const rgb = sample(
          image,
          sx0 + Math.floor((x + 0.5) * sw / dw),
          sy0 + Math.floor((y + 0.5) * sh / dh),
        );
        const di = ((dy + y) * width + (dx + x)) * 4;
        data[di] = rgb[0];
        data[di + 1] = rgb[1];
        data[di + 2] = rgb[2];
        data[di + 3] = 255;
      }
    }
  };
  const ox = cell;
  paint(faces.head.front, ox + 16, 8);
  paint(faces.body.front, ox + 16, 8 + 36);
  paint(faces.arm.front, ox + 16 - 20, 8 + 36);
  paint(faces.arm.front, ox + 16 + 36, 8 + 36);
  paint(faces.leg.front, ox + 16, 8 + 36 + 52);
  paint(faces.leg.front, ox + 16 + 18, 8 + 36 + 52);
  paint(faces.head.right, ox + cell * 3, 8);
  paint(faces.body.right, ox + cell * 3 + 8, 8 + 36);
  paint(faces.head.back, ox + cell * 4 + 16, 8);
  paint(faces.body.back, ox + cell * 4 + 16, 8 + 36);
  return encodeRgbaPng({ width, height, data });
}

export function importSoftNaturalTexturesPart8() {
  const records = [];
  for (const entry of PART8_DIRECT) {
    const sourcePath = join(SOURCE_ROOT, entry.source);
    const targetPath = join(ROOT, 'public/textures/entity', entry.target);
    const beforePath = join(BEFORE_ROOT, entry.target);
    const sourceBytes = readFileSync(sourcePath);
    const source = decodePng(sourceBytes);
    const before = readImage(beforePath);
    if (source.width !== entry.width || source.height !== entry.height) {
      throw new Error(`${entry.target}: source is ${source.width}×${source.height}`);
    }
    if (before.width !== entry.width || before.height !== entry.height) {
      throw new Error(`${entry.target}: original is ${before.width}×${before.height}`);
    }
    if (!alphaBytes(source).equals(alphaBytes(before))) {
      throw new Error(`${entry.target}: alpha does not match the original sheet`);
    }
    mkdirSync(dirname(targetPath), { recursive: true });
    copyFileSync(sourcePath, targetPath);
    records.push({
      id: entry.target,
      width: entry.width,
      height: entry.height,
      copied: true,
      sha256: createHash('sha256').update(sourceBytes).digest('hex'),
    });
  }

  // The emissive overlay has its own alpha mask tied to the authored spider face.
  copyFileSync(join(SOURCE_ROOT, 'spider_eyes.png'), join(ROOT, 'public/textures/entity/spider_eyes.png'));

  const zombieSource = readImage(join(SOURCE_ROOT, 'zombie-infected.png'));
  const zombieBefore = readImage(join(BEFORE_ROOT, PART8_ZOMBIE));
  const zombie = buildZombie(zombieSource, zombieBefore);
  const zombieBytes = encodeRgbaPng(zombie);
  const zombiePath = join(ROOT, 'public/textures/entity', PART8_ZOMBIE);
  writeFileSync(zombiePath, zombieBytes);
  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  writeFileSync(join(ARTIFACT_ROOT, 'part8-zombie-doll.png'), paperDoll(zombie));
  records.push({
    id: PART8_ZOMBIE,
    width: 128,
    height: 128,
    copied: false,
    sha256: createHash('sha256').update(zombieBytes).digest('hex'),
  });
  if (records.length !== 6) throw new Error(`Expected 6 mob textures, wrote ${records.length}`);
  const report = { integrated: records.length, records };
  writeFileSync(join(ARTIFACT_ROOT, 'part8-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart8();
  for (const record of report.records) {
    console.log(`${record.id} ${record.width}×${record.height} ${record.sha256.slice(0, 12)}`);
  }
}
