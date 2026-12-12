import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { encodeRgbaPng } from '../scripts/png-rgba.mjs';
import {
  TOOL_KINDS,
  TOOL_MATERIALS,
  recolorSoftNaturalTools,
} from '../scripts/recolor-soft-natural-tools.mjs';

function alphaOf(image) {
  return Buffer.from(image.data.filter((_, index) => index % 4 === 3));
}

describe('soft natural tool textures', () => {
  it('keeps every tool silhouette and reproduces the approved recolor', () => {
    expect(TOOL_MATERIALS).toEqual(['diamond', 'wooden', 'stone', 'iron', 'golden', 'ruby', 'titanium']);
    expect(TOOL_KINDS).toEqual(['sword', 'pickaxe', 'axe', 'shovel', 'hoe']);
    const { records } = recolorSoftNaturalTools();
    expect(records).toHaveLength(35);
    for (const record of records) {
      expect(alphaOf(record.after).equals(alphaOf(record.before)), record.id).toBe(true);
      const current = readFileSync(`public/textures/item/${record.id}.png`);
      expect(current.equals(encodeRgbaPng(record.after)), record.id).toBe(true);
    }
  });
});
