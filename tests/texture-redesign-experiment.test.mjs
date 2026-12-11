import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { decodeRgbaPng } from '../scripts/png-rgba.mjs';

const assets = [
  ['block/grass_block_top.png', true],
  ['block/dirt.png', true],
  ['block/stone.png', true],
  ['block/cobblestone.png', true],
  ['block/sand.png', true],
  ['block/oak_log.png', true],
  ['block/oak_planks.png', true],
  ['block/oak_leaves.png', false],
  ['block/coal_ore.png', true],
  ['block/iron_ore.png', true],
  ['block/diamond_ore.png', true],
  ['item/diamond.png', false],
  ['item/iron_ingot.png', false],
  ['item/apple.png', false],
  ['item/bread.png', false],
  ['item/diamond_sword.png', false],
  ['item/diamond_pickaxe.png', false],
  ['item/diamond_axe.png', false],
];

describe('texture redesign experiment', () => {
  it('keeps every pilot texture at 32×32 PNG and distinct from its baseline', async () => {
    for (const [path] of assets) {
      const current = await readFile(`public/textures/${path}`);
      const baseline = await readFile(`docs/artifacts/texture-redesign-experiment/before/textures/${path}`);
      const decoded = decodeRgbaPng(current);
      expect([decoded.width, decoded.height], path).toEqual([32, 32]);
      expect(current.equals(baseline), path).toBe(false);
    }
  });

  it('preserves opaque tiles and transparent cutout sprites', async () => {
    for (const [path, opaque] of assets) {
      const decoded = decodeRgbaPng(await readFile(`public/textures/${path}`));
      let visible = 0;
      let transparent = 0;
      for (let offset = 3; offset < decoded.data.length; offset += 4) {
        if (decoded.data[offset] === 0) transparent += 1;
        else visible += 1;
      }
      if (opaque) {
        expect(transparent, path).toBe(0);
      } else {
        expect(transparent, path).toBeGreaterThan(0);
        expect(visible, path).toBeGreaterThan(24);
      }
    }
  });

  it('keeps vegetation sources grayscale for runtime biome tinting', async () => {
    for (const path of ['block/grass_block_top.png', 'block/oak_leaves.png']) {
      const decoded = decodeRgbaPng(await readFile(`public/textures/${path}`));
      for (let offset = 0; offset < decoded.data.length; offset += 4) {
        if (decoded.data[offset + 3] === 0) continue;
        expect(decoded.data[offset], path).toBe(decoded.data[offset + 1]);
        expect(decoded.data[offset + 1], path).toBe(decoded.data[offset + 2]);
      }
    }
  });
});
