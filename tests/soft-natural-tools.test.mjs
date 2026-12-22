import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createGeneratedItemGeometry,
  countGeneratedBoundaryEdges,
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

  it('joins every tool face edge-to-edge and samples only its own opaque texel', () => {
    const ids = TOOL_MATERIALS.flatMap(m => TOOL_KINDS.map(k => `${m}_${k}`));
    for (const id of [...ids, 'god_sword']) {
      const alpha = alphaOf(decodeRgbaPng(readFileSync(`public/textures/item/${id}.png`)));
      const mask = { width: 32, height: 32, alpha };
      const geometry = createGeneratedItemGeometry(mask, { contourFaces: true });
      const { position, uv, uv1 } = geometry.attributes;
      const pixels = alpha.filter(Boolean).length;
      expect(uv1.count, id).toBe(4 * (2 * pixels + countGeneratedBoundaryEdges(mask).total));
      const edges = new Map();
      const point = i => [position.getX(i), position.getY(i), position.getZ(i)].join(',');
      for (let i = 0; i < position.count; i += 4) {
        const x = uv1.getX(i) * 32 - 0.5;
        const y = (1 - uv1.getY(i)) * 32 - 0.5;
        if (!Number.isInteger(x) || !Number.isInteger(y) || alpha[y * 32 + x] !== 255) {
          throw new Error(`${id} invalid UV at ${x},${y}`);
        }
        for (let j = 0; j < 4; j++) {
          const v = i + j;
          if (uv1.getX(v) !== uv1.getX(i) || uv1.getY(v) !== uv1.getY(i)) throw new Error(id);
          if (i < pixels * 8 && (uv.getX(v) !== position.getX(v) + 0.5 || uv.getY(v) !== position.getY(v) + 0.5)) {
            throw new Error(`${id} glint UV offset`);
          }
          const a = point(v);
          const b = point(i + (j + 1) % 4);
          const edge = a < b ? a + ':' + b : b + ':' + a;
          edges.set(edge, (edges.get(edge) ?? 0) + (a < b ? 1 : -1));
        }
      }
      expect([...edges.values()].every(balance => balance === 0), id).toBe(true);
      geometry.dispose();
    }
  });
});
