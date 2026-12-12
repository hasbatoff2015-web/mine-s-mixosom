#!/usr/bin/env node

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePng } from './import-soft-natural-textures-part9.mjs';
import { encodeRgbaPng } from './png-rgba.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const BEFORE = join(ROOT, 'docs/artifacts/soft-natural-textures/grass-tone-before');

function lift(value, inMin, inMax, outMin, outMax) {
  const t = Math.max(0, Math.min(1, (value - inMin) / (inMax - inMin)));
  return Math.round(outMin + t * (outMax - outMin));
}

function alpha(image) {
  return Buffer.from(image.data.filter((_, index) => index % 4 === 3));
}

function rewriteGray(relativePath, inMin, inMax, outMin, outMax) {
  const before = decodePng(readFileSync(join(BEFORE, relativePath)));
  const data = Buffer.from(before.data);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const tone = lift(data[i], inMin, inMax, outMin, outMax);
    data[i] = tone;
    data[i + 1] = tone;
    data[i + 2] = tone;
  }
  const next = { width: before.width, height: before.height, data };
  if (!alpha(next).equals(alpha(before))) throw new Error(`${relativePath} alpha`);
  writeFileSync(join(ROOT, 'public/textures', relativePath), encodeRgbaPng(next));
}

function rewriteSideFringe() {
  const relativePath = 'block/grass_block_side.png';
  const before = decodePng(readFileSync(join(BEFORE, relativePath)));
  const data = Buffer.from(before.data);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (!(g > r + 8 && g > b + 8 && g > 70)) continue;
    data[i] = Math.min(255, Math.round(r + 2));
    data[i + 1] = Math.min(255, Math.round(g * 1.15 + 3));
    data[i + 2] = Math.min(255, Math.round(b * 0.92));
  }
  const next = { width: before.width, height: before.height, data };
  if (!alpha(next).equals(alpha(before))) throw new Error('grass side alpha');
  writeFileSync(join(ROOT, 'public/textures', relativePath), encodeRgbaPng(next));
}

export function tuneSoftNaturalGrass() {
  rewriteGray('block/grass_block_top.png', 92, 138, 175, 240);
  rewriteGray('block/tall_grass.png', 55, 188, 140, 240);
  rewriteSideFringe();
}

/** Backwards-compatible name used by the original correction workflow. */
export const lightenSoftNaturalGrass = tuneSoftNaturalGrass;

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  tuneSoftNaturalGrass();
  console.log('Retuned grass top, tall grass, and the side fringe.');
}

export function snapshotGrassBefore(files) {
  for (const relativePath of files) {
    const output = join(BEFORE, relativePath);
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(join(ROOT, 'public/textures', relativePath), output);
  }
}
