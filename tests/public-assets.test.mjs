import { existsSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { checkPublicAssets } from '../scripts/check-public-assets.mjs';
import { ITEMS } from '../src/items/index.ts';
import { MOB_MODEL_DESCRIPTORS } from '../src/entities/mobModels.ts';
import { BLOCKS } from '../src/blocks/index.ts';
import { breakingStagePixels } from '../src/rendering/breakingOverlayPixels.ts';

it('rejects retired sources, matching PNGs and ID3 metadata', () => checkPublicAssets('public'));

function plant(key) {
  const { width, height, data } = PNG.sync.read(readFileSync(`public/textures/${key}.png`));
  expect([width, height], key).toEqual([32, 32]);
  const alpha = data.filter((_, i) => i % 4 === 3);
  expect(new Set(alpha), key).toEqual(new Set([0, 255]));
  return { data, alpha };
}

it('keeps the three tintable canopies dense and free of large holes, including wrapped edges', () => {
  const masks = new Set();
  for (const name of ['oak', 'birch', 'spruce']) {
    const { data, alpha } = plant(`block/${name}_leaves`);
    masks.add(alpha.toString('hex'));
    expect(data.every((v, i) => i % 4 === 3 || v === data[i - i % 4])).toBe(true);
    const coverage = alpha.filter(Boolean).length / alpha.length;
    expect(coverage).toBeGreaterThan(0.65);
    expect(coverage).toBeLessThan(0.87);
    let smallestPatch = 16;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      let pixels = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        if (alpha[((y + j) % 32) * 32 + (x + i) % 32]) pixels++;
      }
      smallestPatch = Math.min(smallestPatch, pixels);
    }
    expect(smallestPatch).toBeGreaterThan(0);
  }
  expect(masks.size).toBe(3);
});

it.each([['wheat', 8], ['carrots', 4], ['potatoes', 4]])('grows %s without moving its roots', (name, stages) => {
  let roots;
  let previousArea = 0;
  let previousTop = 32;
  for (let i = 0; i < stages; i++) {
    const { alpha } = plant(`block/${name}_stage${i}`);
    const top = Math.floor(alpha.indexOf(255) / 32);
    const area = alpha.filter(Boolean).length;
    roots ??= alpha.subarray(-32);
    expect(roots.includes(255)).toBe(true);
    expect(alpha.subarray(-32)).toEqual(roots);
    expect(top).toBeLessThan(previousTop);
    expect(area).toBeGreaterThan(previousArea);
    previousTop = top;
    previousArea = area;
  }
});

it('wraps two continuous stalks vertically and uses an independent cane item icon', () => {
  const { data, alpha } = plant('block/sugar_cane');
  expect(data.subarray(0, 2 * 128)).toEqual(data.subarray(-2 * 128));
  const stalks = Array.from({ length: 32 }, (_, x) => (x >= 7 && x < 12) || (x >= 20 && x < 25));
  expect(Array.from(alpha.subarray(0, 32), Boolean)).toEqual(stalks);
  expect(alpha.every((a, i) => !stalks[i % 32] || a === 255)).toBe(true);
  expect(plant('item/sugar_cane').alpha).not.toEqual(alpha);
});

it('keeps retired images out of generator inputs and documentation', () => {
  for (const root of ['scripts', 'assets', 'docs', 'tests']) checkPublicAssets(root, { checkAudio: false });
});

it('resolves every atlas entry except the two generated tiles', () => {
  for (const block of BLOCKS) {
    for (const key of Object.values(block.textures)) {
      if (!key || key === 'block/air' || key === 'block/missing') continue;
      expect(existsSync('public/textures/' + key + '.png'), key).toBe(true);
    }
  }
});

it('ships the exact procedural fracture stages with monotonically growing coverage', () => {
  let previous = Buffer.alloc(4096);
  for (let i = 0; i < 10; i++) {
    const { width, height, data } = PNG.sync.read(readFileSync('public/textures/gui/destroy/destroy_stage_' + i + '.png'));
    expect([width, height]).toEqual([32, 32]);
    expect(data.equals(Buffer.from(breakingStagePixels(i)))).toBe(true);
    expect(data.equals(previous)).toBe(false);
    expect(data.every((v, j) => v >= previous[j])).toBe(true);
    previous = data;
  }
});

it('resolves all inventory and mob textures including preloaded overlays', () => {
  const keys = new Set(ITEMS.map(item => item.texture));
  for (const mob of Object.values(MOB_MODEL_DESCRIPTORS)) {
    keys.add(mob.texturePath);
    for (const layer of mob.overlayTexturePaths ?? []) keys.add(layer);
  }
  for (const key of keys) expect(existsSync('public/textures/' + key + '.png'), key).toBe(true);
});

it('keeps eight legible cutout frames on the rune strip', () => {
  const { width, height, data } = PNG.sync.read(readFileSync('public/textures/particle/runes.png'));
  expect([width, height]).toEqual([128, 16]);
  const area = Array(8).fill(0);
  for (let i = 3; i < data.length; i += 4) area[Math.floor(i / 64) % 8] += data[i] / 255;
  expect(Math.min(...area)).toBeGreaterThan(4);
  expect(Math.max(...area)).toBeLessThan(45);
  expect(area.reduce((a, b) => a + b)).toBeCloseTo(206, -2);
});
