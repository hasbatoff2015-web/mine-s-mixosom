import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeRgbaPng } from '../scripts/png-rgba.mjs';
import panels from '../src/rendering/player/armorPanels.json';

const materials = ['iron', 'gold', 'diamond', 'ruby', 'titanium'];

describe('equipment pixel art', () => {
  it.each([...materials, 'chainmail'])('%s has isolated UV islands with matching gutters', material => {
    const { width, height, data } = decodeRgbaPng(readFileSync('assets/megacraft/armor/' + material + '.png'));
    expect([width, height]).toEqual([128, 64]);
    const used = new Set();
    for (const [name, [u, v, w, h]] of Object.entries(panels)) {
      for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
        const index = (v + y) * width + u + x;
        if (used.has(index)) throw new Error('Overlapping island ' + name);
        used.add(index);
        const source = (v + Math.max(0, Math.min(h - 1, y))) * width + u + Math.max(0, Math.min(w - 1, x));
        if (data.readUInt32LE(index * 4) !== data.readUInt32LE(source * 4)) throw new Error('UV bleed in ' + name);
        if (!['clear', 'visor', 'temple', 'chest'].includes(name) && data[index * 4 + 3] !== 255) {
          throw new Error('Missing texel in ' + name);
        }
      }
    }
  });

  it.each(['helmet', 'chestplate', 'leggings', 'boots'])('%s has two distinct transparent silhouettes', item => {
    const masks = materials.map(material => {
      const { width, height, data } = decodeRgbaPng(readFileSync('public/textures/item/' + material + '_' + item + '.png'));
      expect([width, height]).toEqual([32, 32]);
      const alpha = data.filter((_, i) => i % 4 === 3);
      expect(new Set(alpha)).toEqual(new Set([0, 255]));
      return alpha.toString('hex');
    });
    expect(new Set(masks.slice(0, 4)).size).toBe(1);
    expect(masks[4]).not.toBe(masks[0]);
  });
});
