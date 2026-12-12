#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { encodeRgbaPng } from './png-rgba.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part9');
const BEFORE_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures/part9-before/entity');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');

export const PART9_DIRECT = Object.freeze([
  { source: 'cow.png', target: 'cow.png', width: 128, height: 64 },
  { source: 'pig.png', target: 'pig.png', width: 128, height: 64 },
  { source: 'sheep.png', target: 'sheep.png', width: 128, height: 64 },
  { source: 'sheep_fur.png', target: 'sheep_fur.png', width: 128, height: 64 },
  { source: 'cat-black.png', target: 'cat/black.png', width: 128, height: 64 },
  { source: 'cat-red.png', target: 'cat/red.png', width: 128, height: 64 },
  { source: 'cat-siamese.png', target: 'cat/siamese.png', width: 128, height: 64 },
  { source: 'bee.png', target: 'bee.png', width: 64, height: 64 },
]);

export const PART9_WOLF_COATS = Object.freeze(['snowy', 'ginger']);
export const PART9_WOLF_STATES = Object.freeze(['', '_angry', '_tame']);

export function decodePng(bytes) {
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const color = bytes[25];
  let palette = null;
  let transparency = null;
  const idat = [];
  for (let offset = 8; offset + 8 <= bytes.length;) {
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
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const src = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const i = y * stride + x;
      const left = x >= channels ? src[i - channels] : 0;
      const up = y ? src[i - stride] : 0;
      const upLeft = y && x >= channels ? src[i - stride - channels] : 0;
      const paeth = left + up - upLeft;
      const predictor = filter === 0 ? 0
        : filter === 1 ? left
          : filter === 2 ? up
            : filter === 3 ? Math.floor((left + up) / 2)
              : Math.abs(paeth - left) <= Math.abs(paeth - up) && Math.abs(paeth - left) <= Math.abs(paeth - upLeft)
                ? left : Math.abs(paeth - up) <= Math.abs(paeth - upLeft) ? up : upLeft;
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
  return { width, height, data, color };
}

function alphaOf(image) {
  const alpha = Buffer.alloc(image.width * image.height);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = image.data[i * 4 + 3];
  return alpha;
}

function isPaint(image, x, y) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return false;
  const i = (y * image.width + x) * 4;
  if (image.color === 2) return image.data[i] + image.data[i + 1] + image.data[i + 2] > 36;
  return image.data[i + 3] >= 180;
}

function samplePaint(image, rect, u, v) {
  const x = rect.x + Math.min(rect.w - 1, Math.max(0, Math.floor(u * rect.w)));
  const y = rect.y + Math.min(rect.h - 1, Math.max(0, Math.floor(v * rect.h)));
  for (let radius = 0; radius < 6; radius += 1) {
    for (let oy = -radius; oy <= radius; oy += 1) {
      for (let ox = -radius; ox <= radius; ox += 1) {
        const sx = x + ox;
        const sy = y + oy;
        if (!isPaint(image, sx, sy)) continue;
        const i = (sy * image.width + sx) * 4;
        return [image.data[i], image.data[i + 1], image.data[i + 2]];
      }
    }
  }
  return [180, 170, 160];
}

function paintFace(src, rect, dst, face, scale = 2) {
  const dx = face.u * scale;
  const dy = face.v * scale;
  const dw = face.width * scale;
  const dh = face.height * scale;
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const di = ((dy + y) * dst.width + (dx + x)) * 4;
      if (!dst.data[di + 3]) continue;
      const [r, g, b] = samplePaint(src, rect, (x + 0.5) / dw, (y + 0.5) / dh);
      dst.data[di] = r;
      dst.data[di + 1] = g;
      dst.data[di + 2] = b;
    }
  }
}

function faces(offset, size) {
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

function sliceRow(rect, weights) {
  const total = weights.reduce((sum, value) => sum + value, 0);
  const slices = [];
  let cursor = 0;
  for (const weight of weights) {
    const x = rect.x + Math.round(cursor * rect.w / total);
    const next = rect.x + Math.round((cursor + weight) * rect.w / total);
    slices.push({ x, y: rect.y, w: Math.max(1, next - x), h: rect.h });
    cursor += weight;
  }
  return slices;
}

function buildChicken(source, original) {
  const data = Buffer.from(original.data);
  const dst = { width: original.width, height: original.height, data, color: 6 };
  const head = faces([0, 0], [4, 6, 3]);
  // The source head is a cross: side arms, a center face with both eyes, and a comb above.
  // It is not a 3+4+3+4 box strip. Slicing that strip pushed one eye onto the right face.
  const side = { x: 112, y: 153, w: 200, h: 182 };
  const face = { x: 313, y: 153, w: 208, h: 252 };
  const otherSide = { x: 521, y: 153, w: 205, h: 182 };
  paintFace(source, side, dst, head.left);
  paintFace(source, face, dst, head.front);
  paintFace(source, otherSide, dst, head.right);
  paintFace(source, side, dst, head.back);
  paintFace(source, { x: 313, y: 10, w: 207, h: 143 }, dst, head.top);
  paintFace(source, { x: 313, y: 405, w: 207, h: 70 }, dst, head.bottom);
  const beak = faces([14, 0], [4, 2, 2]);
  const wattle = faces([14, 4], [2, 2, 2]);
  const beakSrc = { x: 349, y: 229, w: 139, h: 65 };
  const wattleSrc = { x: 382, y: 294, w: 70, h: 74 };
  for (const part of Object.values(beak)) paintFace(source, beakSrc, dst, part);
  for (const part of Object.values(wattle)) paintFace(source, wattleSrc, dst, part);
  const body = faces([0, 9], [6, 8, 6]);
  const bodyRow = { x: 86, y: 511, w: 1157, h: 256 };
  const [bLeft, bFront, bRight, bBack] = sliceRow(bodyRow, [1, 1, 1, 1]);
  paintFace(source, bLeft, dst, body.left);
  paintFace(source, bFront, dst, body.front);
  paintFace(source, bRight, dst, body.right);
  paintFace(source, bBack, dst, body.back);
  paintFace(source, { x: 548, y: 478, w: 229, h: 33 }, dst, body.top);
  paintFace(source, { x: 548, y: 767, w: 229, h: 107 }, dst, body.bottom);
  const leg = faces([29, 0], [3, 5, 3]);
  const legSrc = { x: 823, y: 145, w: 142, h: 248 };
  for (const face of Object.values(leg)) paintFace(source, legSrc, dst, face);
  const wing = faces([24, 13], [1, 4, 6]);
  const wingSrc = { x: 1194, y: 157, w: 244, h: 236 };
  for (const face of Object.values(wing)) paintFace(source, wingSrc, dst, face);
  if (!alphaOf(dst).equals(alphaOf(original))) throw new Error('chicken alpha changed');
  return dst;
}

function buildWolf(source, original) {
  const data = Buffer.from(original.data);
  const dst = { width: original.width, height: original.height, data, color: 6 };
  const head = faces([0, 0], [6, 6, 4]);
  const headSrc = { x: 40, y: 160, w: 460, h: 400 };
  for (const face of Object.values(head)) paintFace(source, headSrc, dst, face);
  const ear = faces([16, 14], [2, 2, 1]);
  const earSrc = { x: 90, y: 14, w: 340, h: 150 };
  for (const face of Object.values(ear)) paintFace(source, earSrc, dst, face);
  const snout = faces([0, 10], [3, 3, 4]);
  const snoutSrc = { x: 40, y: 430, w: 280, h: 180 };
  for (const face of Object.values(snout)) paintFace(source, snoutSrc, dst, face);
  const body = faces([18, 14], [6, 9, 6]);
  const bodySrc = { x: 500, y: 140, w: 900, h: 420 };
  for (const face of Object.values(body)) paintFace(source, bodySrc, dst, face);
  paintFace(source, { x: 700, y: 140, w: 400, h: 180 }, dst, { u: 30, v: 14, width: 6, height: 6 });
  const mane = faces([21, 0], [8, 6, 7]);
  for (const face of Object.values(mane)) paintFace(source, { x: 420, y: 160, w: 360, h: 280 }, dst, face);
  const leg = faces([0, 18], [2, 8, 2]);
  const legSrc = { x: 483, y: 551, w: 250, h: 318 };
  for (const face of Object.values(leg)) paintFace(source, legSrc, dst, face);
  const tail = faces([9, 18], [2, 8, 2]);
  const tailSrc = { x: 1552, y: 138, w: 198, h: 420 };
  for (const face of Object.values(tail)) paintFace(source, tailSrc, dst, face);
  if (!alphaOf(dst).equals(alphaOf(original))) throw new Error('wolf alpha changed');
  return dst;
}

function deriveWolfState(coat, wildOld, stateOld) {
  const data = Buffer.from(coat.data);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    if (wildOld.data[i] === stateOld.data[i]
      && wildOld.data[i + 1] === stateOld.data[i + 1]
      && wildOld.data[i + 2] === stateOld.data[i + 2]) continue;
    const sr = stateOld.data[i];
    const sg = stateOld.data[i + 1];
    const sb = stateOld.data[i + 2];
    if (sr > sg + 25 && sr > sb + 25) {
      const lum = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
      data[i] = Math.min(255, Math.round(lum * 1.35 + 40));
      data[i + 1] = Math.round(lum * 0.22);
      data[i + 2] = Math.round(lum * 0.18);
      continue;
    }
    const wildLum = Math.max(1, 0.3 * wildOld.data[i] + 0.59 * wildOld.data[i + 1] + 0.11 * wildOld.data[i + 2]);
    const stateLum = 0.3 * sr + 0.59 * sg + 0.11 * sb;
    const scale = stateLum / wildLum;
    data[i] = Math.max(0, Math.min(255, Math.round(data[i] * scale)));
    data[i + 1] = Math.max(0, Math.min(255, Math.round(data[i + 1] * scale)));
    data[i + 2] = Math.max(0, Math.min(255, Math.round(data[i + 2] * scale)));
  }
  return { width: coat.width, height: coat.height, data, color: 6 };
}

function targetPath(relativePath) {
  return join(ROOT, 'public/textures/entity', relativePath);
}

export function importSoftNaturalTexturesPart9() {
  const records = [];
  for (const entry of PART9_DIRECT) {
    const sourceBytes = readFileSync(join(SOURCE_ROOT, entry.source));
    const source = decodePng(sourceBytes);
    const before = decodePng(readFileSync(join(BEFORE_ROOT, entry.target)));
    if (source.width !== entry.width || source.height !== entry.height) {
      throw new Error(`${entry.target} source size`);
    }
    if (!alphaOf(source).equals(alphaOf(before))) throw new Error(`${entry.target} alpha`);
    const output = targetPath(entry.target);
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(join(SOURCE_ROOT, entry.source), output);
    records.push({
      id: entry.target,
      width: entry.width,
      height: entry.height,
      sha256: createHash('sha256').update(sourceBytes).digest('hex'),
    });
  }

  const chickenBefore = decodePng(readFileSync(join(BEFORE_ROOT, 'chicken.png')));
  const chicken = buildChicken(decodePng(readFileSync(join(SOURCE_ROOT, 'chicken-atlas.png'))), chickenBefore);
  const chickenBytes = encodeRgbaPng(chicken);
  writeFileSync(targetPath('chicken.png'), chickenBytes);
  records.push({
    id: 'chicken.png',
    width: 128,
    height: 64,
    sha256: createHash('sha256').update(chickenBytes).digest('hex'),
  });

  const wolfBefore = decodePng(readFileSync(join(BEFORE_ROOT, 'wolf/wolf.png')));
  const wolfAngry = decodePng(readFileSync(join(BEFORE_ROOT, 'wolf/wolf_angry.png')));
  const wolfTame = decodePng(readFileSync(join(BEFORE_ROOT, 'wolf/wolf_tame.png')));
  const coats = {
    snowy: decodePng(readFileSync(join(SOURCE_ROOT, 'wolf-snowy.png'))),
    ginger: decodePng(readFileSync(join(SOURCE_ROOT, 'wolf-ginger.png'))),
  };
  for (const coat of PART9_WOLF_COATS) {
    const base = buildWolf(coats[coat], wolfBefore);
    const states = {
      '': base,
      _angry: deriveWolfState(base, wolfBefore, wolfAngry),
      _tame: deriveWolfState(base, wolfBefore, wolfTame),
    };
    for (const suffix of PART9_WOLF_STATES) {
      const image = states[suffix];
      if (!alphaOf(image).equals(alphaOf(wolfBefore))) throw new Error(`${coat}${suffix} alpha`);
      const bytes = encodeRgbaPng(image);
      const relativePath = `wolf/${coat}${suffix}.png`;
      const output = targetPath(relativePath);
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, bytes);
      records.push({
        id: relativePath,
        width: 128,
        height: 64,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      });
    }
  }
  const report = { integrated: records.length, records };
  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  writeFileSync(join(ARTIFACT_ROOT, 'part9-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart9();
  console.log(`Integrated ${report.integrated} textures.`);
  for (const record of report.records) console.log(`${record.id} ${record.sha256.slice(0, 12)}`);
}
