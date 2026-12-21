import { existsSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { checkPublicAssets } from '../scripts/check-public-assets.mjs';
import { ITEMS } from '../src/items/index.ts';
import { MOB_MODEL_DESCRIPTORS } from '../src/entities/mobModels.ts';
import { BLOCKS } from '../src/blocks/index.ts';
import { breakingStagePixels } from '../src/rendering/breakingOverlayPixels.ts';

it('rejects retired sources, matching PNGs and ID3 metadata', () => checkPublicAssets('public'));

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
