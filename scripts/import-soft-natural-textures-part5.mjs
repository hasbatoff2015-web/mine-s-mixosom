#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodeRgbaPng } from './png-rgba.mjs';
export { decodePng } from './import-soft-natural-textures-part4.mjs';
import { decodePng } from './import-soft-natural-textures-part4.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SOURCE_ROOT = join(ROOT, 'assets/texture-packs/soft-natural/part5');
const ARTIFACT_ROOT = join(ROOT, 'docs/artifacts/soft-natural-textures');
const BEFORE_ROOT = join(ARTIFACT_ROOT, 'part5-before/textures');

export const PART5_ALPHA_MIN = 150;
export const PART5_LONG_SIDE = Object.freeze({ 16: 14, 32: 28 });
export const PART5_OUTPUT_SIZE = Object.freeze({
  fire_arrow: 16,
  flint_and_steel: 16,
});

/** Separate grains and seeds stay. One-pixel noise does not. */
const MULTIPART = new Set([
  'wheat_seeds', 'pumpkin_seeds', 'melon_seeds',
  'redstone_dust', 'gunpowder', 'bone_meal',
]);

const RESOURCES = ['iron_ingot', 'gold_ingot', 'diamond', 'coal', 'charcoal', 'redstone_dust', 'flint', 'gunpowder'];
// Keep the empty sheet cell so clay_ball retains its original pixels.
const MATERIALS = ['stick', 'string', 'feather', 'leather', 'paper', 'book', null, 'clay_ball'];
const SEEDS = ['wheat', 'wheat_seeds', 'pumpkin_seeds', 'melon_seeds', 'bone', 'bone_meal'];
const BUCKETS = ['bucket', 'water_bucket', 'lava_bucket', 'milk_bucket'];
const POTIONS = ['glass_bottle', 'potion_invisibility', 'potion_regeneration', 'potion_repair'];
const BOWS = ['bow', 'bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2'];

/** Part six replaces these icons. Re-running part five must leave the new files in place. */
export const PART5_SUPERSEDED = Object.freeze([
  'glass_bottle', 'potion_invisibility', 'potion_regeneration', 'potion_repair', 'fire_arrow',
]);

export const PART5_ITEM_IDS = Object.freeze([
  ...RESOURCES, ...MATERIALS.filter(Boolean), ...SEEDS, ...BUCKETS, ...POTIONS, ...BOWS,
  'arrow', 'fire_arrow', 'melon_slice', 'flint_and_steel', 'minecart', 'firework_rocket',
  'totem_of_undying',
]);

export const PART5_ENTITY_IDS = Object.freeze(['entity/minecart']);
export const PART5_TARGETS = Object.freeze([...PART5_ITEM_IDS, ...PART5_ENTITY_IDS]);

const SHEETS = Object.freeze({
  resources: ['resources.png', 1774, 887],
  materials: ['materials.png', 1774, 887],
  seeds: ['seeds.png', 1774, 887],
  buckets: ['buckets.png', 1254, 1254],
  potions: ['potions.png', 1254, 1254],
  bows: ['bows.png', 1536, 1024],
  melon: ['melon-slice.png', 1254, 1254],
  lighter: ['flint-and-steel.png', 1254, 1254],
  row: ['cart-row.png', 1536, 1024],
  totems: ['totems.png', 1536, 1024],
  minecart: ['minecart-uv.png', 128, 64],
});

function roundHalfEven(value) {
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction > 0.5) return floor + 1;
  if (fraction < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

function outputSize(id) {
  return PART5_OUTPUT_SIZE[id] ?? 32;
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

function gridRect(width, height, columns, rows, index) {
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    x0: Math.floor(column * width / columns),
    x1: Math.floor((column + 1) * width / columns),
    y0: Math.floor(row * height / rows),
    y1: Math.floor((row + 1) * height / rows),
  };
}

function componentsOf(mask, width, height) {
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
      const next = [
        [x - 1, y, current - 1],
        [x + 1, y, current + 1],
        [x, y - 1, current - width],
        [x, y + 1, current + width],
      ];
      for (const [nx, ny, neighbor] of next) {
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

function maskInRect(image, rect, minimum) {
  const width = rect.x1 - rect.x0;
  const height = rect.y1 - rect.y0;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = image.data[(((rect.y0 + y) * image.width) + (rect.x0 + x)) * 4 + 3];
      if (alpha >= PART5_ALPHA_MIN) mask[y * width + x] = 1;
    }
  }
  const keep = new Uint8Array(width * height);
  const kept = [];
  for (const pixels of componentsOf(mask, width, height)) {
    if (pixels.length < minimum) continue;
    kept.push(pixels);
    for (const index of pixels) keep[index] = 1;
  }
  if (!kept.length) throw new Error(`No foreground in cell ${rect.x0},${rect.y0}`);
  return { mask: keep, width, height, groups: kept };
}

function boundsOf(mask, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      count += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error('Empty sprite mask');
  return { minX, minY, maxX, maxY, boxW: maxX - minX + 1, boxH: maxY - minY + 1, count };
}

function blank(size) {
  return Buffer.alloc(size * size * 4);
}

function paint(dest, size, image, originX, originY, mask, maskW, localX, localY, destX, destY) {
  if (destX < 0 || destY < 0 || destX >= size || destY >= size) return;
  if (localX < 0 || localY < 0 || !mask[localY * maskW + localX]) return;
  const from = ((originY + localY) * image.width + (originX + localX)) * 4;
  const to = (destY * size + destX) * 4;
  dest[to] = image.data[from];
  dest[to + 1] = image.data[from + 1];
  dest[to + 2] = image.data[from + 2];
  dest[to + 3] = 255;
}

function sampleBox(dest, size, destX, destY, fittedW, fittedH, image, originX, originY, mask, maskW, box, cover = false) {
  for (let y = 0; y < fittedH; y += 1) {
    for (let x = 0; x < fittedW; x += 1) {
      if (!cover) {
        const sy = Math.min(box.boxH - 1, Math.floor((y + 0.5) * box.boxH / fittedH));
        const sx = Math.min(box.boxW - 1, Math.floor((x + 0.5) * box.boxW / fittedW));
        paint(
          dest, size, image, originX, originY, mask, maskW,
          box.minX + sx, box.minY + sy, destX + x, destY + y,
        );
        continue;
      }
      const sx0 = Math.floor(x * box.boxW / fittedW);
      const sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * box.boxW / fittedW));
      const sy0 = Math.floor(y * box.boxH / fittedH);
      const sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * box.boxH / fittedH));
      const centerX = (sx0 + sx1 - 1) / 2;
      const centerY = (sy0 + sy1 - 1) / 2;
      let bestX = -1;
      let bestY = -1;
      let bestDistance = Infinity;
      for (let sy = sy0; sy < sy1 && sy < box.boxH; sy += 1) {
        for (let sx = sx0; sx < sx1 && sx < box.boxW; sx += 1) {
          if (!mask[(box.minY + sy) * maskW + (box.minX + sx)]) continue;
          const distance = (sx - centerX) ** 2 + (sy - centerY) ** 2;
          if (distance < bestDistance) {
            bestDistance = distance;
            bestX = sx;
            bestY = sy;
          }
        }
      }
      if (bestX < 0) continue;
      paint(
        dest, size, image, originX, originY, mask, maskW,
        box.minX + bestX, box.minY + bestY, destX + x, destY + y,
      );
    }
  }
}

function pruneAndFill(data, size, multipart) {
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4 + 3] ? 1 : 0;
  const minimum = multipart ? 2 : 3;
  const keep = new Uint8Array(mask.length);
  for (const pixels of componentsOf(mask, size, size)) {
    if (pixels.length < minimum) continue;
    for (const index of pixels) keep[index] = 1;
  }
  for (let i = 0; i < mask.length; i += 1) {
    if (!keep[i]) data.fill(0, i * 4, i * 4 + 4);
  }
  if (multipart) return;
  const holes = new Uint8Array(size * size);
  for (let i = 0; i < holes.length; i += 1) holes[i] = data[i * 4 + 3] ? 0 : 1;
  for (const pixels of componentsOf(holes, size, size)) {
    const touchesBorder = pixels.some((index) => {
      const x = index % size;
      const y = (index - x) / size;
      return x === 0 || y === 0 || x === size - 1 || y === size - 1;
    });
    if (touchesBorder || pixels.length > 2) continue;
    for (const index of pixels) {
      const x = index % size;
      const y = (index - x) / size;
      let red = 0;
      let green = 0;
      let blue = 0;
      let count = 0;
      for (const [nx, ny] of [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]]) {
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const neighbor = (ny * size + nx) * 4;
        if (!data[neighbor + 3]) continue;
        red += data[neighbor];
        green += data[neighbor + 1];
        blue += data[neighbor + 2];
        count += 1;
      }
      if (!count) continue;
      const to = index * 4;
      data[to] = Math.round(red / count);
      data[to + 1] = Math.round(green / count);
      data[to + 2] = Math.round(blue / count);
      data[to + 3] = 255;
    }
  }
}

function fitCentered(image, rect, extracted, id) {
  const size = outputSize(id);
  const box = boundsOf(extracted.mask, extracted.width, extracted.height);
  const longSide = PART5_LONG_SIDE[size];
  const scale = longSide / Math.max(box.boxW, box.boxH);
  const fittedW = Math.min(longSide, Math.max(1, roundHalfEven(box.boxW * scale)));
  const fittedH = Math.min(longSide, Math.max(1, roundHalfEven(box.boxH * scale)));
  const data = blank(size);
  sampleBox(
    data, size,
    Math.floor((size - fittedW) / 2), Math.floor((size - fittedH) / 2),
    fittedW, fittedH, image, rect.x0, rect.y0, extracted.mask, extracted.width, box,
  );
  pruneAndFill(data, size, MULTIPART.has(id));
  return { width: size, height: size, data, fitted: [fittedW, fittedH] };
}

function fitSameScale(image, entries) {
  const prepared = entries.map((entry) => {
    const extracted = maskInRect(image, entry.rect, entry.minimum);
    const box = boundsOf(extracted.mask, extracted.width, extracted.height);
    return { ...entry, extracted, box };
  });
  const maxDim = Math.max(...prepared.map((entry) => Math.max(entry.box.boxW, entry.box.boxH)));
  const scale = PART5_LONG_SIDE[32] / maxDim;
  return prepared.map((entry) => {
    const fittedW = Math.min(28, Math.max(1, roundHalfEven(entry.box.boxW * scale)));
    const fittedH = Math.min(28, Math.max(1, roundHalfEven(entry.box.boxH * scale)));
    const data = blank(32);
    sampleBox(
      data, 32,
      Math.floor((32 - fittedW) / 2), Math.floor((32 - fittedH) / 2),
      fittedW, fittedH, image, entry.rect.x0, entry.rect.y0,
      entry.extracted.mask, entry.extracted.width, entry.box,
    );
    pruneAndFill(data, 32, false);
    return { id: entry.id, width: 32, height: 32, data, fitted: [fittedW, fittedH] };
  });
}

function fitShared(image, entries) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  const prepared = entries.map((entry) => {
    const extracted = maskInRect(image, entry.rect, entry.minimum);
    const box = boundsOf(extracted.mask, extracted.width, extracted.height);
    minX = Math.min(minX, box.minX);
    minY = Math.min(minY, box.minY);
    maxX = Math.max(maxX, box.maxX);
    maxY = Math.max(maxY, box.maxY);
    return { ...entry, extracted, box };
  });
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const size = 32;
  const scale = PART5_LONG_SIDE[32] / Math.max(boxW, boxH);
  const fittedW = Math.min(28, Math.max(1, roundHalfEven(boxW * scale)));
  const fittedH = Math.min(28, Math.max(1, roundHalfEven(boxH * scale)));
  const destX = Math.floor((size - fittedW) / 2);
  const destY = Math.floor((size - fittedH) / 2);
  return prepared.map((entry) => {
    const data = blank(size);
    const local = {
      minX, minY, boxW, boxH,
    };
    // Sample the shared window, but only pixels this item owns.
    for (let y = 0; y < fittedH; y += 1) {
      const sy = Math.min(boxH - 1, Math.floor((y + 0.5) * boxH / fittedH));
      for (let x = 0; x < fittedW; x += 1) {
        const sx = Math.min(boxW - 1, Math.floor((x + 0.5) * boxW / fittedW));
        paint(
          data, size, image, entry.rect.x0, entry.rect.y0,
          entry.extracted.mask, entry.extracted.width,
          minX + sx, minY + sy, destX + x, destY + y,
        );
      }
    }
    pruneAndFill(data, size, false);
    return {
      id: entry.id,
      width: size,
      height: size,
      data,
      fitted: [fittedW, fittedH],
      window: local,
    };
  });
}

function componentsInImage(image, minimum) {
  const mask = new Uint8Array(image.width * image.height);
  for (let i = 0; i < mask.length; i += 1) {
    if (image.data[i * 4 + 3] >= PART5_ALPHA_MIN) mask[i] = 1;
  }
  return componentsOf(mask, image.width, image.height)
    .filter((pixels) => pixels.length >= minimum)
    .map((pixels) => {
      let minX = image.width;
      let minY = image.height;
      let maxX = -1;
      let maxY = -1;
      for (const index of pixels) {
        const x = index % image.width;
        const y = (index - x) / image.width;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      const width = maxX - minX + 1;
      const height = maxY - minY + 1;
      const boxed = new Uint8Array(width * height);
      for (const index of pixels) {
        const x = index % image.width;
        const y = (index - x) / image.width;
        boxed[(y - minY) * width + (x - minX)] = 1;
      }
      return {
        minX, minY, maxX, maxY, width, height, mask: boxed, count: pixels.length,
        centerY: (minY + maxY) / 2,
      };
    });
}

function fitFromBox(image, sprite, id, placement, cover = false) {
  const size = outputSize(id);
  const data = blank(size);
  sampleBox(
    data, size, placement.destX, placement.destY, placement.fittedW, placement.fittedH,
    image, sprite.minX, sprite.minY, sprite.mask, sprite.width,
    { minX: 0, minY: 0, boxW: sprite.width, boxH: sprite.height },
    cover,
  );
  pruneAndFill(data, size, false);
  return { id, width: size, height: size, data, fitted: [placement.fittedW, placement.fittedH] };
}

function fitBows(image) {
  const bows = componentsInImage(image, 5000)
    .filter((sprite) => sprite.centerY < 620)
    .sort((a, b) => a.minX - b.minX);
  if (bows.length !== 4) throw new Error(`Expected 4 bows, found ${bows.length}`);
  const maxH = Math.max(...bows.map((sprite) => sprite.height));
  const maxW = Math.max(...bows.map((sprite) => sprite.width));
  let scale = PART5_LONG_SIDE[32] / maxH;
  if (roundHalfEven(maxW * scale) > 32) scale = 32 / maxW;
  const widest = Math.max(1, roundHalfEven(maxW * scale));
  const tallest = Math.max(1, roundHalfEven(maxH * scale));
  const left = Math.floor((32 - widest) / 2);
  return bows.map((sprite, index) => {
    const fittedW = Math.max(1, roundHalfEven(sprite.width * scale));
    const fittedH = Math.max(1, roundHalfEven(sprite.height * scale));
    const destY = Math.floor((32 - tallest) / 2) + Math.floor((tallest - fittedH) / 2);
    return {
      ...fitFromBox(image, sprite, BOWS[index], { destX: left, destY, fittedW, fittedH }, true),
      id: BOWS[index],
    };
  });
}

function fitArrows(image) {
  const arrows = componentsInImage(image, 1000)
    .filter((sprite) => sprite.centerY > 620)
    .sort((a, b) => a.minX - b.minX);
  if (arrows.length !== 2) throw new Error(`Expected 2 arrows, found ${arrows.length}`);
  return [
    ['arrow', arrows[0]],
    ['fire_arrow', arrows[1]],
  ].map(([id, sprite]) => ({
    ...fitCentered(
      image,
      { x0: sprite.minX, y0: sprite.minY, x1: sprite.minX + sprite.width, y1: sprite.minY + sprite.height },
      { mask: sprite.mask, width: sprite.width, height: sprite.height },
      id,
    ),
    id,
  }));
}

function unionSprites(sprites) {
  const minX = Math.min(...sprites.map((sprite) => sprite.minX));
  const minY = Math.min(...sprites.map((sprite) => sprite.minY));
  const maxX = Math.max(...sprites.map((sprite) => sprite.maxX));
  const maxY = Math.max(...sprites.map((sprite) => sprite.maxY));
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const mask = new Uint8Array(width * height);
  for (const sprite of sprites) {
    for (let y = 0; y < sprite.height; y += 1) {
      for (let x = 0; x < sprite.width; x += 1) {
        if (!sprite.mask[y * sprite.width + x]) continue;
        mask[((sprite.minY - minY + y) * width) + (sprite.minX - minX + x)] = 1;
      }
    }
  }
  return { minX, minY, maxX, maxY, width, height, mask, count: mask.reduce((sum, bit) => sum + bit, 0) };
}

function clusterByX(sprites, gap = 40) {
  const clusters = [];
  for (const sprite of [...sprites].sort((a, b) => a.minX - b.minX)) {
    const last = clusters[clusters.length - 1];
    if (last && sprite.minX <= last.maxX + gap) {
      last.members.push(sprite);
      last.maxX = Math.max(last.maxX, sprite.maxX);
    } else {
      clusters.push({ maxX: sprite.maxX, members: [sprite] });
    }
  }
  return clusters.map((cluster) => unionSprites(cluster.members));
}

function fitIndexedRow(image, indexes) {
  const row = clusterByX(componentsInImage(image, 2000));
  if (row.length !== 4) {
    const detail = row.map((sprite) => `${sprite.width}x${sprite.height}@${sprite.minX},${sprite.minY}`).join(' | ');
    throw new Error(`Expected 4 items in the cart row, found ${row.length}: ${detail}`);
  }
  return indexes.map((index) => {
    const sprite = row[index.position];
    return {
      ...fitCentered(
        image,
        { x0: sprite.minX, y0: sprite.minY, x1: sprite.minX + sprite.width, y1: sprite.minY + sprite.height },
        { mask: sprite.mask, width: sprite.width, height: sprite.height },
        index.id,
      ),
      id: index.id,
    };
  });
}

function fitWhole(image, id, minimum) {
  const extracted = maskInRect(image, {
    x0: 0, y0: 0, x1: image.width, y1: image.height,
  }, minimum);
  return fitCentered(image, { x0: 0, y0: 0 }, extracted, id);
}

function copyMinecart(source, before) {
  if (source.width !== 128 || source.height !== 64 || before.width !== 128 || before.height !== 64) {
    throw new Error('Minecart UV must stay 128x64');
  }
  for (let i = 3; i < source.data.length; i += 4) {
    if (source.data[i] !== before.data[i]) {
      throw new Error('Minecart UV alpha does not match the existing sheet');
    }
  }
  return {
    id: 'entity/minecart',
    width: 128,
    height: 64,
    data: Buffer.from(source.data),
    fitted: [128, 64],
  };
}

function pointFit(image, tile) {
  const scale = Math.min(tile / image.width, tile / image.height);
  const fittedW = Math.max(1, Math.round(image.width * scale));
  const fittedH = Math.max(1, Math.round(image.height * scale));
  const data = Buffer.alloc(fittedW * fittedH * 4);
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
  const tile = 48;
  const gap = 6;
  const columns = 7;
  const rows = Math.ceil(records.length / columns);
  const cellW = tile;
  const cellH = tile * 2 + gap;
  const width = columns * cellW + (columns - 1) * gap;
  const height = rows * cellH + (rows - 1) * gap;
  const data = Buffer.alloc(width * height * 4, 16);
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
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = column * (cellW + gap);
    const y = row * (cellH + gap);
    blit(record.beforeImage, x, y);
    blit(record.afterImage, x, y + tile + gap);
  });
  return encodeRgbaPng({ width, height, data });
}

function minimumFor(id) {
  return MULTIPART.has(id) ? 40 : 160;
}

function cellJobs(image, ids, columns, rows) {
  return ids.map((id, index) => ({
    id,
    rect: gridRect(image.width, image.height, columns, rows, index),
    minimum: minimumFor(id),
  }));
}

export function importSoftNaturalTexturesPart5() {
  if (new Set(PART5_TARGETS).size !== 41) throw new Error('Part 5 must name 41 unique outputs');
  const resources = loadSheet('resources');
  const materials = loadSheet('materials');
  const seeds = loadSheet('seeds');
  const buckets = loadSheet('buckets');
  const potions = loadSheet('potions');
  const bows = loadSheet('bows');
  const melon = loadSheet('melon');
  const lighter = loadSheet('lighter');
  const row = loadSheet('row');
  const totems = loadSheet('totems');
  const minecart = loadSheet('minecart');

  const sprites = [
    ...cellJobs(resources, RESOURCES, 4, 2).map((job) => ({
      ...fitCentered(resources, job.rect, maskInRect(resources, job.rect, job.minimum), job.id),
      id: job.id,
    })),
    ...cellJobs(materials, MATERIALS, 4, 2).filter(job => job.id).map((job) => ({
      ...fitCentered(materials, job.rect, maskInRect(materials, job.rect, job.minimum), job.id),
      id: job.id,
    })),
    ...cellJobs(seeds, SEEDS, 4, 2).map((job) => ({
      ...fitCentered(seeds, job.rect, maskInRect(seeds, job.rect, job.minimum), job.id),
      id: job.id,
    })),
    ...fitSameScale(buckets, cellJobs(buckets, BUCKETS, 2, 2)),
    ...fitShared(potions, cellJobs(potions, POTIONS, 2, 2)),
    ...fitBows(bows),
    ...fitArrows(bows),
    { ...fitWhole(melon, 'melon_slice', 300), id: 'melon_slice' },
    { ...fitWhole(lighter, 'flint_and_steel', 160), id: 'flint_and_steel' },
    ...fitIndexedRow(row, [
      { position: 0, id: 'minecart' },
      { position: 2, id: 'firework_rocket' },
    ]),
    {
      ...fitCentered(
        totems,
        gridRect(totems.width, totems.height, 4, 2, 3),
        maskInRect(totems, gridRect(totems.width, totems.height, 4, 2, 3), 160),
        'totem_of_undying',
      ),
      id: 'totem_of_undying',
    },
  ];

  const byId = new Map(sprites.map((sprite) => [sprite.id, sprite]));
  if (byId.size !== 40) throw new Error(`Expected 40 item sprites, built ${byId.size}`);
  const beforeMinecartPath = join(BEFORE_ROOT, 'entity/minecart.png');
  const minecartSprite = copyMinecart(minecart, readImage(beforeMinecartPath));

  const records = [];
  for (const id of PART5_ITEM_IDS) {
    const sprite = byId.get(id);
    if (!sprite) throw new Error(`Missing sprite ${id}`);
    const output = join(ROOT, 'public/textures/item', `${id}.png`);
    mkdirSync(dirname(output), { recursive: true });
    const superseded = PART5_SUPERSEDED.includes(id);
    const encoded = superseded && existsSync(output) ? readFileSync(output) : encodeRgbaPng(sprite);
    if (!superseded) writeFileSync(output, encoded);
    const beforePath = join(BEFORE_ROOT, 'item', `${id}.png`);
    records.push({
      id,
      output: relative(ROOT, output),
      before: relative(ROOT, beforePath),
      width: sprite.width,
      height: sprite.height,
      fitted: sprite.fitted,
      sha256: createHash('sha256').update(encoded).digest('hex'),
      beforeImage: readImage(beforePath),
      afterImage: sprite,
    });
  }
  const encodedCart = encodeRgbaPng(minecartSprite);
  const cartOutput = join(ROOT, 'public/textures/entity/minecart.png');
  writeFileSync(cartOutput, encodedCart);
  records.push({
    id: 'entity/minecart',
    output: relative(ROOT, cartOutput),
    before: relative(ROOT, beforeMinecartPath),
    width: 128,
    height: 64,
    fitted: [128, 64],
    sha256: createHash('sha256').update(encodedCart).digest('hex'),
    beforeImage: readImage(beforeMinecartPath),
    afterImage: minecartSprite,
  });

  mkdirSync(ARTIFACT_ROOT, { recursive: true });
  writeFileSync(join(ARTIFACT_ROOT, 'part5-before-after.png'), buildContactSheet(records));
  const report = {
    integrated: records.length,
    itemTextures: PART5_ITEM_IDS.length,
    entityTextures: PART5_ENTITY_IDS.length,
    alphaMaskChangedForItems: true,
    minecartAlphaPreserved: true,
    rendererUnchanged: true,
    records: records.map(({ beforeImage, afterImage, ...record }) => record),
  };
  writeFileSync(join(ARTIFACT_ROOT, 'part5-import-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const report = importSoftNaturalTexturesPart5();
  console.log(`Integrated ${report.integrated}/41 part-five textures.`);
  for (const record of report.records) {
    console.log(`${record.id} ${record.width}x${record.height} ${record.fitted.join('x')} ${record.sha256.slice(0, 12)}`);
  }
}
