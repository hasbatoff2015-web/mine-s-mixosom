import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
const decodePng = PNG.sync.read;
import { biomeGrassTint } from '../src/rendering/vegetationTint.ts';

function darkEyes(image, x, y, width, height) {
  let count = 0;
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const index = (py * image.width + px) * 4;
      if (image.data[index + 3] < 200) continue;
      if (image.data[index] < 80 && image.data[index + 1] < 70 && image.data[index + 2] < 70) count += 1;
    }
  }
  return count;
}

function alpha(image) {
  return Buffer.from(image.data.filter((_, index) => index % 4 === 3));
}

describe('chicken face and grass tone', () => {
  it('puts both chicken eyes on the front face and checks cutout alpha', () => {
    const current = decodePng(readFileSync('public/textures/entity/hen.png'));
    expect(current.width).toBe(128);
    expect(current.height).toBe(64);
    expect(new Set(alpha(current))).toEqual(new Set([0, 255]));
    expect(darkEyes(current, 10, 10, 12, 10)).toBeGreaterThanOrEqual(4);
    expect(darkEyes(current, 0, 10, 10, 10)).toBe(0);
    expect(darkEyes(current, 22, 10, 10, 10)).toBe(0);
  });

  it('keeps grass-block alpha and applies the natural-green tone to a new tall-grass silhouette', () => {
    for (const name of ['grass_block_top.png', 'tall_grass.png', 'grass_block_side.png']) {
      const current = decodePng(readFileSync(`public/textures/block/${name}`));
      const before = decodePng(readFileSync(`docs/artifacts/soft-natural-textures/grass-tone-before/block/${name}`));
      expect(current.width, name).toBe(before.width);
      expect(current.height, name).toBe(before.height);
      expect(alpha(current).equals(alpha(before)), name).toBe(name !== 'tall_grass.png');
      if (name === 'tall_grass.png') {
        expect(new Set(alpha(current))).toEqual(new Set([0, 255]));
        expect(alpha(current).subarray(-32).includes(255)).toBe(true);
      }
    }
    const top = decodePng(readFileSync('public/textures/block/grass_block_top.png'));
    const tall = decodePng(readFileSync('public/textures/block/tall_grass.png'));
    let topSum = 0;
    let tallSum = 0;
    let tallCount = 0;
    for (let i = 0; i < top.data.length; i += 4) {
      expect(top.data[i]).toBe(top.data[i + 1]);
      expect(top.data[i + 1]).toBe(top.data[i + 2]);
      topSum += top.data[i];
    }
    for (let i = 0; i < tall.data.length; i += 4) {
      if (!tall.data[i + 3]) continue;
      expect(tall.data[i]).toBe(tall.data[i + 1]);
      expect(tall.data[i + 1]).toBe(tall.data[i + 2]);
      tallSum += tall.data[i];
      tallCount += 1;
    }
    expect(topSum / (32 * 32)).toBeGreaterThan(170);
    expect(tallSum / tallCount).toBeGreaterThan(150);
    const rendered = biomeGrassTint(0).map((channel) => Math.round(channel * topSum / (32 * 32)));
    expect(rendered).toEqual([107, 169, 48]);

    const side = decodePng(readFileSync('public/textures/block/grass_block_side.png'));
    const sideBefore = decodePng(readFileSync(
      'docs/artifacts/soft-natural-textures/grass-tone-before/block/grass_block_side.png',
    ));
    let fringePixels = 0;
    for (let i = 0; i < side.data.length; i += 4) {
      const r = sideBefore.data[i];
      const g = sideBefore.data[i + 1];
      const b = sideBefore.data[i + 2];
      const fringe = g > r + 8 && g > b + 8 && g > 70;
      if (!fringe) {
        expect(side.data.subarray(i, i + 4).equals(sideBefore.data.subarray(i, i + 4))).toBe(true);
        continue;
      }
      fringePixels += 1;
      expect(side.data[i]).toBe(Math.min(255, Math.round(r + 2)));
      expect(side.data[i + 1]).toBe(Math.min(255, Math.round(g * 1.15 + 3)));
      expect(side.data[i + 2]).toBe(Math.min(255, Math.round(b * 0.92)));
    }
    expect(fringePixels).toBeGreaterThan(0);
  });
});
