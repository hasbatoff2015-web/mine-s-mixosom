import { existsSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { checkPublicAssets } from '../scripts/check-public-assets.mjs';
import { BLOCKS } from '../src/blocks/index.ts';
import { breakingStagePixels } from '../src/rendering/breakingOverlayPixels.ts';

it('rejects retired sources, matching PNGs and ID3 metadata', () => checkPublicAssets('public'));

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
