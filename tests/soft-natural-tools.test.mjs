import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createGeneratedItemGeometry,
  countGeneratedBoundaryEdges,
  collectGeneratedItemSpans,
} from '../src/rendering/GeneratedItemGeometry';
import { decodeRgbaPng, encodeRgbaPng } from '../scripts/png-rgba.mjs';
import {
  TOOL_KINDS,
  TOOL_MATERIALS,
  recolorSoftNaturalTools,
} from '../scripts/recolor-soft-natural-tools.mjs';

function alphaOf(image) {
  return Buffer.from(image.data.filter((_, index) => index % 4 === 3));
}

describe('soft natural tool textures', () => {
  it('keeps the material colors and reproduces the shaped sprites', () => {
    expect(TOOL_MATERIALS).toEqual(['diamond', 'wooden', 'stone', 'iron', 'golden', 'ruby', 'titanium']);
    expect(TOOL_KINDS).toEqual(['sword', 'pickaxe', 'axe', 'shovel', 'hoe']);
    const { records } = recolorSoftNaturalTools();
    expect(records).toHaveLength(35);
    for (const record of records) {
      const { before, after, id } = record;
      expect([after.width, after.height], id).toEqual([32, 32]);
      expect(new Set(alphaOf(after)), id).toEqual(new Set([0, 255]));
      const palette = new Set();
      for (let i = 0; i < before.data.length; i += 4) palette.add(before.data.readUInt32LE(i));
      for (let i = 0; i < after.data.length; i += 4) {
        if (after.data[i + 3] && !palette.has(after.data.readUInt32LE(i))) throw new Error(id + ' changed palette');
      }
      expect(alphaOf(after).equals(alphaOf(before)), id).toBe(false);
      const current = readFileSync(`public/textures/item/${record.id}.png`);
      expect(current.equals(encodeRgbaPng(record.after)), record.id).toBe(true);
    }
  });

  it.each(TOOL_KINDS)('%s has one common outline and a heavier titanium version', kind => {
    const masks = TOOL_MATERIALS.map(material =>
      alphaOf(decodeRgbaPng(readFileSync(`public/textures/item/${material}_${kind}.png`))));
    const heavy = masks.pop();
    for (const mask of masks) expect(mask).toEqual(masks[0]);
    expect(heavy.filter(Boolean).length).toBeGreaterThan(masks[0].filter(Boolean).length);
  });

  it('keeps both sides of the blade straight and the point centered', () => {
    for (const material of [...TOOL_MATERIALS, 'god']) {
      const alpha = alphaOf(decodeRgbaPng(readFileSync(`public/textures/item/${material}_sword.png`)));
      const tapered = material !== 'titanium' && material !== 'god';
      for (let y = 0; y < 10; y++) {
        for (let x = 22; x < 32; x++) {
          const bevel = tapered && ((x === 28 && y === 0) || (x === 31 && y === 3));
          const inside = !bevel && x + y >= 28 && x + y <= 34;
          expect(alpha[y * 32 + x], material).toBe(inside ? 255 : 0);
          expect(alpha[y * 32 + x], material).toBe(alpha[(31 - x) * 32 + 31 - y]);
        }
      }
    }
  });

  it('covers every contour with side faces sampled at opaque texel centers', () => {
    const ids = TOOL_MATERIALS.flatMap(m => TOOL_KINDS.map(k => `${m}_${k}`));
    for (const id of [...ids, 'god_sword']) {
      const alpha = alphaOf(decodeRgbaPng(readFileSync(`public/textures/item/${id}.png`)));
      const mask = { width: 32, height: 32, alpha };
      const geometry = createGeneratedItemGeometry(mask);
      const spans = collectGeneratedItemSpans(mask);
      const length = spans.reduce((sum, span) => sum + span.max - span.min + 1, 0);
      expect(length, id).toBe(countGeneratedBoundaryEdges(mask).total);
      const uv = geometry.getAttribute('uv');
      expect(uv.count, id).toBe(8 + 4 * spans.length);
      for (let i = 8; i < uv.count; i++) {
        const x = uv.getX(i) * 32 - 0.5;
        const y = (1 - uv.getY(i)) * 32 - 0.5;
        if (!Number.isInteger(x) || !Number.isInteger(y) || alpha[y * 32 + x] !== 255) {
          throw new Error(`${id} invalid side UV at ${x},${y}`);
        }
      }
      geometry.dispose();
    }
  });
});
