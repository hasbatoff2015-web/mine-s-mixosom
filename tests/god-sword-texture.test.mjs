import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { decodeRgbaPng } from '../scripts/png-rgba.mjs';

const IRON = 'public/textures/item/iron_sword.png';
const TITANIUM = 'public/textures/item/titanium_sword.png';
const GOD = 'public/textures/item/god_sword.png';

const RED = new Set([
  '74,8,18',
  '122,16,32',
  '196,20,44',
  '255,36,56',
  '255,90,98',
  '255,232,226',
]);
const CORE = '255,232,226';
const GRIP = new Set(['9,12,17', '17,23,32', '27,36,46', '44,57,69']);

function luminance(red, green, blue) {
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function keyAt(data, index) {
  return `${data[index]},${data[index + 1]},${data[index + 2]}`;
}

describe('God Sword texture', () => {
  it('keeps the blade and grip, with a unique swept guard', async () => {
    const god = decodeRgbaPng(await readFile(GOD));
    const iron = decodeRgbaPng(await readFile(IRON));
    const titanium = decodeRgbaPng(await readFile(TITANIUM));
    expect([god.width, god.height]).toEqual([32, 32]);
    expect(god.data.length).toBe(32 * 32 * 4);

    // Pin the reviewed RGBA instead of reconstructing it from a retired sword.
    expect(createHash('sha256').update(god.data).digest('hex')).toBe(
      '61cfa2ba8b9ea7f70d98fa2e2ec7b245fe86a62c667f4d596e093187d75b4a58',
    );
    let grip = 0;
    let opaque = 0;
    let red = 0;
    let core = 0;
    const metalColors = new Set();
    const godMetal = [];
    const titaniumMetal = [];
    const at = (x, y) => (y * 32 + x) * 4;
    const mask = image => image.data.filter((_, i) => i % 4 === 3);
    expect(mask(god)).not.toEqual(mask(titanium));
    expect(mask(god)).not.toEqual(mask(iron));
    for (const [x, y] of [[7, 11], [20, 24]]) {
      expect(god.data[at(x, y) + 3]).toBe(255);
    }
    for (let index = 0; index < iron.data.length; index += 4) {
      if (!god.data[index + 3]) continue;
      opaque += 1;
      const godKey = keyAt(god.data, index);
      if (RED.has(godKey)) {
        red += 1;
        if (godKey === CORE) core += 1;
        continue;
      }
      if (GRIP.has(godKey)) {
        grip += 1;
        continue;
      }
      metalColors.add(godKey);
      godMetal.push(luminance(god.data[index], god.data[index + 1], god.data[index + 2]));
      if (titanium.data[index + 3]) titaniumMetal.push(luminance(titanium.data[index], titanium.data[index + 1], titanium.data[index + 2]));
    }
    // The 24–29 red cap and the 6–9 grey-ridge cap described the previous outline.
    // The reference needs a glowing edge, an inner vein, and guard/pommel cores.
    expect(grip).toBe(22);
    expect(red).toBeGreaterThanOrEqual(60);
    expect(red).toBeLessThan(opaque / 2);
    expect(core).toBeGreaterThanOrEqual(6);
    expect(keyAt(god.data, at(28, 0))).toBe(CORE);
    expect(keyAt(god.data, at(22, 9))).toBe(CORE);
    expect(keyAt(god.data, at(8, 18))).toBe(CORE);
    expect(keyAt(god.data, at(1, 29))).toBe(CORE);
    expect(metalColors.size).toBeGreaterThanOrEqual(4);
    const godMean = godMetal.reduce((sum, value) => sum + value, 0) / godMetal.length;
    const titaniumMean = titaniumMetal.reduce((sum, value) => sum + value, 0) / titaniumMetal.length;
    expect(godMean).toBeGreaterThan(titaniumMean * 0.28);
    expect(godMean).toBeLessThan(titaniumMean * 0.85);
  });
});
