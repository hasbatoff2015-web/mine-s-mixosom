import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';

it('keeps the TNT label and changes only the casing', () => {
  const tile = suffix => PNG.sync.read(readFileSync('public/textures/block/tnt' + suffix + '.png'));
  const original = tile('');
  for (const suffix of ['_powerful', '_destructive']) {
    const { width, height, data } = tile(suffix);
    expect([width, height]).toEqual([32, 32]);
    expect(data.subarray(1280, 2816)).toEqual(original.data.subarray(1280, 2816));
    expect(data[2]).toBeGreaterThan(data[0]);
    expect(data[2] - data[1] > 20).toBe(suffix === '_destructive');
  }
});
