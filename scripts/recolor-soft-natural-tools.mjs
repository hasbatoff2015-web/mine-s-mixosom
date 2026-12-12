#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { encodeRgbaPng } from './png-rgba.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const ATLAS = join(ROOT, 'assets/texture-packs/soft-natural/tools/megacraft_diamond_tools_atlas.png');
const PREVIEW = join(ROOT, 'docs/artifacts/soft-natural-textures/tool-preview');
const BEFORE = join(ROOT, 'docs/artifacts/soft-natural-textures/tools-before');

/** Columns of the review grid, in the order requested for approval. */
export const TOOL_MATERIALS = Object.freeze([
  'diamond', 'wooden', 'stone', 'iron', 'golden', 'ruby', 'titanium',
]);
/** Rows of the review grid. */
export const TOOL_KINDS = Object.freeze(['sword', 'pickaxe', 'axe', 'shovel', 'hoe']);

const APPROVED_CELL = Object.freeze({
  sword: 0,
  pickaxe: 1,
  axe: 2,
  shovel: 3,
  hoe: 4,
});

const METAL = Object.freeze({
  iron: { shadow: 0.34, highlight: 0.9 },
  golden: { shadow: 0.5, highlight: 0.84, yellowBias: true },
  ruby: { shadow: 0.32, highlight: 0.55 },
  titanium: { shadow: 0.4, highlight: 0.4 },
});

const GRAIN = Object.freeze({
  wooden: { path: 'block/oak_planks.png', dark: 0.56, light: 0.58, contrast: 1.8 },
  stone: { path: 'block/stone.png', dark: 0.58, light: 0.62, contrast: 3.4 },
});

function decodePng(bytes) {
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
  if (!channels) throw new Error(`Unsupported PNG color type ${color}`);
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

function readTexture(relativePath) {
  return decodePng(readFileSync(join(ROOT, 'public/textures', relativePath)));
}

function readOriginal(file) {
  const baseline = join(BEFORE, `${file}.png`);
  return decodePng(readFileSync(existsSync(baseline) ? baseline : join(ROOT, 'public/textures/item', `${file}.png`)));
}

function luminance(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isHandle(r, g, b) {
  return r > g && r > b;
}

function sliceApproved(atlas) {
  if (atlas.width !== 160 || atlas.height !== 32) {
    throw new Error(`Diamond atlas must be 160x32, got ${atlas.width}x${atlas.height}`);
  }
  const cells = {};
  for (const [kind, column] of Object.entries(APPROVED_CELL)) {
    const data = Buffer.alloc(32 * 32 * 4);
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const from = (y * atlas.width + column * 32 + x) * 4;
        const to = (y * 32 + x) * 4;
        data[to] = atlas.data[from];
        data[to + 1] = atlas.data[from + 1];
        data[to + 2] = atlas.data[from + 2];
        data[to + 3] = atlas.data[from + 3];
      }
    }
    cells[kind] = { width: 32, height: 32, data };
  }
  return cells;
}

function medianColor(image) {
  const colors = [];
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] < 200) continue;
    colors.push([image.data[i], image.data[i + 1], image.data[i + 2], luminance(image.data[i], image.data[i + 1], image.data[i + 2])]);
  }
  colors.sort((a, b) => a[3] - b[3]);
  const mid = colors[Math.floor(colors.length / 2)];
  return [mid[0], mid[1], mid[2]];
}

function lerp(a, b, t) {
  return a.map((value, index) => Math.round(value + (b[index] - value) * t));
}

/** Soft 2px mottling. Keeps the shade bands and only breaks flat fills. */
const HEAD_GRAIN = Object.freeze({
  diamond: [14, 18, 22],
  iron: [16, 16, 18],
  golden: [18, 15, 5],
  ruby: [20, 8, 7],
  titanium: [12, 14, 20],
});

function hashUnit(x, y) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n % 1000) / 999) * 2 - 1;
}

function softenHead(rgb, x, y, material) {
  const bias = HEAD_GRAIN[material];
  const fine = hashUnit(Math.floor(x / 2), Math.floor(y / 2));
  const broad = hashUnit(Math.floor(x / 4) + 3, Math.floor(y / 4) + 1);
  const noise = fine * 0.7 + broad * 0.3;
  return rgb.map((value, index) => Math.max(0, Math.min(255, Math.round(value + noise * bias[index]))));
}

function metalRgb(base, t, options) {
  const shadow = base.map((value) => value * options.shadow);
  if (options.yellowBias) {
    shadow[1] = Math.min(shadow[0], shadow[1] + (shadow[0] - shadow[1]) * 0.45);
    shadow[2] *= 0.35;
  }
  const highlight = base.map((value) => value + (255 - value) * options.highlight);
  if (t < 0.5) return lerp(shadow, base, t / 0.5);
  return lerp(base, highlight, (t - 0.5) / 0.5);
}

function meanColor(image) {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] < 200) continue;
    r += image.data[i];
    g += image.data[i + 1];
    b += image.data[i + 2];
    count += 1;
  }
  return [r / count, g / count, b / count];
}

function grainRgb(image, x, y, t, options) {
  const sx = (x * 13 + y * 5) % image.width;
  const sy = (y * 11 + x * 7) % image.height;
  const i = (sy * image.width + sx) * 4;
  const gain = options.dark + t * options.light;
  return [0, 1, 2].map((channel) => {
    const contrasted = options.mean[channel] + (image.data[i + channel] - options.mean[channel]) * options.contrast;
    return Math.max(0, Math.min(255, Math.round(contrasted * gain)));
  });
}

function alphaEquals(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 3; i < a.length; i += 4) if (a[i] !== b[i]) return false;
  return true;
}

function recolorTool(original, approved, material, references) {
  if (original.width !== 32 || original.height !== 32) {
    throw new Error(`${material} tool is ${original.width}x${original.height}, expected 32x32`);
  }
  if (!alphaEquals(original.data, approved.data)) {
    throw new Error(`${material} alpha does not match the approved diamond silhouette`);
  }
  const data = Buffer.from(original.data);
  if (material === 'diamond') {
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const i = (y * 32 + x) * 4;
        if (!data[i + 3]) continue;
        const rgb = isHandle(approved.data[i], approved.data[i + 1], approved.data[i + 2])
          ? [approved.data[i], approved.data[i + 1], approved.data[i + 2]]
          : softenHead([approved.data[i], approved.data[i + 1], approved.data[i + 2]], x, y, 'diamond');
        data[i] = rgb[0];
        data[i + 1] = rgb[1];
        data[i + 2] = rgb[2];
      }
    }
    return { width: 32, height: 32, data };
  }
  let lmin = 255;
  let lmax = 0;
  for (let i = 0; i < approved.data.length; i += 4) {
    if (!approved.data[i + 3]) continue;
    if (isHandle(approved.data[i], approved.data[i + 1], approved.data[i + 2])) continue;
    const value = luminance(approved.data[i], approved.data[i + 1], approved.data[i + 2]);
    if (value < lmin) lmin = value;
    if (value > lmax) lmax = value;
  }
  const span = Math.max(1, lmax - lmin);
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      const i = (y * 32 + x) * 4;
      if (!data[i + 3]) continue;
      const r = approved.data[i];
      const g = approved.data[i + 1];
      const b = approved.data[i + 2];
      if (isHandle(r, g, b)) {
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        continue;
      }
      const noise = hashUnit(Math.floor(x / 2), Math.floor(y / 2)) * 0.7
        + hashUnit(Math.floor(x / 4) + 3, Math.floor(y / 4) + 1) * 0.3;
      const t = Math.min(1, Math.max(0, (luminance(r, g, b) - lmin) / span + (METAL[material] ? noise * 0.1 : 0)));
      const rgb = METAL[material]
        ? softenHead(metalRgb(references[material], t, METAL[material]), x, y, material)
        : grainRgb(references[material], x, y, t, GRAIN[material]);
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
    }
  }
  return { width: 32, height: 32, data };
}

function blit(target, image, dx, dy, scale, width) {
  for (let y = 0; y < image.height * scale; y += 1) {
    const sy = Math.floor(y / scale);
    for (let x = 0; x < image.width * scale; x += 1) {
      const sx = Math.floor(x / scale);
      const from = (sy * image.width + sx) * 4;
      if (!image.data[from + 3]) continue;
      const to = ((dy + y) * width + (dx + x)) * 4;
      target[to] = image.data[from];
      target[to + 1] = image.data[from + 1];
      target[to + 2] = image.data[from + 2];
      target[to + 3] = 255;
    }
  }
}

function sheet(images, columns, rows, scale, stacked) {
  const tile = 32 * scale;
  const gap = 8;
  const cellW = stacked ? tile * 2 + 4 : tile;
  const cellH = tile;
  const width = columns * cellW + (columns - 1) * gap;
  const height = rows * cellH + (rows - 1) * gap;
  const data = Buffer.alloc(width * height * 4, 28);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  images.forEach((image, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = column * (cellW + gap);
    const y = row * (cellH + gap);
    if (stacked) {
      blit(data, image.before, x, y, scale, width);
      blit(data, image.after, x + tile + 4, y, scale, width);
    } else {
      blit(data, image.after, x, y, scale, width);
    }
  });
  return encodeRgbaPng({ width, height, data });
}

export function recolorSoftNaturalTools() {
  const approved = sliceApproved(decodePng(readFileSync(ATLAS)));
  const references = {
    iron: medianColor(readTexture('item/iron_ingot.png')),
    golden: medianColor(readTexture('item/gold_ingot.png')),
    ruby: medianColor(readTexture('item/ruby_ingot.png')),
    titanium: medianColor(readTexture('item/titanium_ingot.png')),
    wooden: readTexture(GRAIN.wooden.path),
    stone: readTexture(GRAIN.stone.path),
  };
  GRAIN.wooden.mean = meanColor(references.wooden);
  GRAIN.stone.mean = meanColor(references.stone);
  const records = [];
  for (const kind of TOOL_KINDS) {
    for (const material of TOOL_MATERIALS) {
      const file = material === 'wooden' ? `wooden_${kind}` : `${material}_${kind}`;
      const original = readOriginal(file);
      const after = recolorTool(original, approved[kind], material, references);
      if (!alphaEquals(original.data, after.data)) {
        throw new Error(`${file}: alpha changed`);
      }
      let rgbChanged = 0;
      for (let i = 0; i < original.data.length; i += 4) {
        if (!original.data[i + 3]) {
          if (original.data[i] !== after.data[i]
            || original.data[i + 1] !== after.data[i + 1]
            || original.data[i + 2] !== after.data[i + 2]) {
            throw new Error(`${file}: transparent pixel RGB changed`);
          }
          continue;
        }
        if (original.data[i] !== after.data[i]
          || original.data[i + 1] !== after.data[i + 1]
          || original.data[i + 2] !== after.data[i + 2]) rgbChanged += 1;
      }
      records.push({
        id: file,
        material,
        kind,
        width: 32,
        height: 32,
        rgbChanged,
        before: original,
        after,
      });
    }
  }
  if (records.length !== 35) throw new Error(`Expected 35 tools, built ${records.length}`);
  return { records, references };
}

function main() {
  const { records } = recolorSoftNaturalTools();
  const ordered = [];
  for (const kind of TOOL_KINDS) {
    for (const material of TOOL_MATERIALS) {
      ordered.push(records.find((record) => record.kind === kind && record.material === material));
    }
  }
  mkdirSync(PREVIEW, { recursive: true });
  writeFileSync(join(PREVIEW, 'tools-before-after.png'), sheet(ordered, 7, 5, 4, true));
  writeFileSync(join(PREVIEW, 'tools-grid.png'), sheet(ordered, 7, 5, 4, false));
  const apply = process.argv.includes('--apply');
  for (const record of records) {
    const encoded = encodeRgbaPng(record.after);
    const preview = join(PREVIEW, 'items', `${record.id}.png`);
    mkdirSync(dirname(preview), { recursive: true });
    writeFileSync(preview, encoded);
    if (apply) writeFileSync(join(ROOT, 'public/textures/item', `${record.id}.png`), encoded);
  }
  console.log(`${apply ? 'Integrated' : 'Prepared'} ${records.length} tools. Alpha masks match the originals.`);
  for (const record of records) console.log(`${record.id} rgb-changed ${record.rgbChanged}`);
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) main();
