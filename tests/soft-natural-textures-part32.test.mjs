import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition } from '../src/blocks/index.ts';
import { CHEST_ATLAS_LOGICAL, CHEST_LATCH_BOX, CHEST_TEXTURE_KEY } from '../src/rendering/chestModel.ts';
import {
  CHEST_LOCK_RECT,
  CHEST_SAMPLE_ORIGIN,
  CHEST_SOURCE_SCALE,
  PART32_TARGETS,
  importSoftNaturalTexturesPart32,
} from '../scripts/import-soft-natural-textures-part32.mjs';
import { decodeRgbaPng } from '../scripts/png-rgba.mjs';

const REPORT = JSON.parse(readFileSync(
  'docs/artifacts/soft-natural-textures/part32-import-report.json',
  'utf8',
));

function image(path) {
  return decodeRgbaPng(readFileSync(path));
}

function alpha(path) {
  const decoded = image(path);
  const out = Buffer.alloc(decoded.width * decoded.height);
  for (let i = 0; i < out.length; i += 1) out[i] = decoded.data[i * 4 + 3];
  return out;
}

function sha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('soft natural texture pack part 3.2', () => {
  it('replaces only the chest sheet and glowstone', () => {
    expect(PART32_TARGETS).toEqual(['entity/chest/normal', 'block/glowstone']);
    expect(REPORT.integrated).toBe(2);
    expect(REPORT.records.map((record) => record.target)).toEqual([...PART32_TARGETS]);
    expect(REPORT.glowstone).toMatchObject({ size: 32, emissionUnchanged: true });
    expect(REPORT.chest.scale).toBe(CHEST_SOURCE_SCALE);
    expect(REPORT.chest.origin).toEqual(CHEST_SAMPLE_ORIGIN);
    expect(REPORT.chest.lockRect).toEqual(CHEST_LOCK_RECT);
  });

  it('keeps the chest UV grid, alpha mask, and 12×10 lock', () => {
    expect(CHEST_ATLAS_LOGICAL).toBe(64);
    expect(CHEST_TEXTURE_KEY).toBe('entity/chest/normal');
    expect(CHEST_LATCH_BOX).toMatchObject({
      minX: 7 / 16, minY: 7 / 16, minZ: 0,
      maxX: 9 / 16, maxY: 11 / 16, maxZ: 1 / 16,
    });
    const record = REPORT.records.find((entry) => entry.target === 'entity/chest/normal');
    const output = image(record.output);
    const before = image(record.before);
    expect(output.width).toBe(128);
    expect(output.height).toBe(128);
    expect(alpha(record.output).equals(alpha(record.before))).toBe(true);
    expect(readFileSync(record.output).equals(readFileSync(record.before))).toBe(false);
    const { x, y, width, height } = CHEST_LOCK_RECT;
    for (let py = y; py < y + height; py += 1) {
      for (let px = x; px < x + width; px += 1) {
        const i = (py * 128 + px) * 4;
        expect(output.data.subarray(i, i + 4)).toEqual(before.data.subarray(i, i + 4));
      }
    }
  });

  it('resizes glowstone to 32×32 without changing its emission', () => {
    const record = REPORT.records.find((entry) => entry.target === 'block/glowstone');
    const output = image(record.output);
    expect(output.width).toBe(32);
    expect(output.height).toBe(32);
    expect(alpha(record.output).equals(alpha(record.before))).toBe(true);
    expect(readFileSync(record.output).equals(readFileSync(record.before))).toBe(false);
    expect(getBlockDefinition(BlockId.Glowstone).emission).toBe(15);
    expect(getBlockDefinition(BlockId.Glowstone).textures.all).toBe('block/glowstone');
  });

  it('imports the same bytes on a second run', () => {
    const before = Object.fromEntries(REPORT.records.map((record) => [record.target, sha(record.output)]));
    const shippedChest = readFileSync('public/textures/entity/chest/normal.png');
    const again = importSoftNaturalTexturesPart32();
    try {
      expect(again.integrated).toBe(2);
      for (const record of again.records) {
        if (record.target === 'entity/chest/normal') continue;
        expect(record.sha256, record.target).toBe(before[record.target]);
        expect(sha(record.output), record.target).toBe(before[record.target]);
      }
    } finally {
      // Part 6 paints the lid trim onto the chest. Part 3.2 rebuilds the sheet
      // before that trim, so the shipped file has to be put back.
      writeFileSync('public/textures/entity/chest/normal.png', shippedChest);
    }
    expect(sha('public/textures/entity/chest/normal.png')).toBe(before['entity/chest/normal']);
  });
});
