import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PART2_SUPERSEDED_TARGETS,
  SPRITE_SHEETS,
  TARGETS,
} from '../scripts/import-soft-natural-textures.mjs';
import { BLOCKS } from '../src/blocks/index.ts';

const ROOT = process.cwd();
const REPORT = JSON.parse(readFileSync('docs/artifacts/soft-natural-textures/import-report.json', 'utf8'));

function pngSize(path) {
  const bytes = readFileSync(path);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function raw(path, format) {
  return execFileSync('magick', [path, '-depth', '8', `${format}:-`], {
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function alpha(path) {
  return execFileSync('magick', [path, '-alpha', 'extract', '-depth', '8', 'gray:-'], {
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

describe('soft natural texture pack', () => {
  it('maps all 86 archive cells to unique existing runtime targets', () => {
    expect(SPRITE_SHEETS).toHaveLength(9);
    expect(TARGETS).toHaveLength(86);
    expect(new Set(TARGETS).size).toBe(86);
    for (const target of TARGETS) {
      expect(existsSync(`public/textures/block/${target}.png`), target).toBe(true);
      expect(existsSync(`docs/artifacts/soft-natural-textures/before/textures/block/${target}.png`), target).toBe(true);
    }
  });

  it('keeps every mapped target registered for the runtime texture atlas', () => {
    const registered = new Set(BLOCKS.flatMap((block) => Object.values(block.textures)));
    const retiredByLaterParts = new Set(['crafting_table_side']);
    for (const target of TARGETS) {
      if (retiredByLaterParts.has(target)) continue;
      expect(registered.has(`block/${target}`), target).toBe(true);
    }
  });

  it('integrates 71 first-part textures and delegates 15 corrected paths to part two', () => {
    expect(REPORT.integrated).toBe(71);
    expect(REPORT.skipped).toBe(0);
    expect(REPORT.superseded).toBe(15);
    expect(PART2_SUPERSEDED_TARGETS).toHaveLength(15);
    for (const record of REPORT.records) {
      const current = readFileSync(record.output);
      const before = readFileSync(record.before);
      expect(current.equals(before), record.target).toBe(false);
      if (record.status === 'superseded') {
        expect(PART2_SUPERSEDED_TARGETS).toContain(record.target);
        expect(record.reason).toContain('part-two');
      }
    }
  });

  it('keeps every runtime texture at its original dimensions and with byte-identical alpha', () => {
    for (const record of REPORT.records) {
      expect(pngSize(record.output), record.target).toEqual(pngSize(record.before));
      if (record.target === 'tall_grass') continue;
      expect(alpha(record.output).equals(alpha(record.before)), record.target).toBe(true);
    }
  });

  it('keeps supplied wheat, carrot, and potato alpha exact before applying the baseline mask', () => {
    const cropRecords = REPORT.records.filter((record) => (
      record.target.startsWith('wheat_')
      || record.target.startsWith('carrots_')
      || record.target.startsWith('potatoes_')
    ));
    expect(cropRecords).toHaveLength(16);
    for (const record of cropRecords) expect(record.sourceAlpha?.different, record.target).toBe(0);
  });

  it('retains the first-part mismatch measurements for vegetation now superseded by part two', () => {
    const supersededVegetation = REPORT.records.filter((record) => (
      record.status === 'superseded' && record.sourceAlpha
    ));
    expect(supersededVegetation).toHaveLength(10);
    for (const record of supersededVegetation) {
      expect(record.reason).toContain('part-two');
      expect(record.sourceAlpha.different, record.target).toBeGreaterThan(0);
      expect(record.sourceAlpha.originalMissingPercent, record.target).toBeGreaterThan(20);
    }
  });

  it('normalizes only grass top and oak leaves to grayscale for runtime biome tint', () => {
    for (const target of ['grass_block_top', 'oak_leaves']) {
      const bytes = raw(`${ROOT}/public/textures/block/${target}.png`, 'rgba');
      for (let offset = 0; offset < bytes.length; offset += 4) {
        if (bytes[offset + 3] === 0) continue;
        expect(bytes[offset], target).toBe(bytes[offset + 1]);
        expect(bytes[offset + 1], target).toBe(bytes[offset + 2]);
      }
    }
    const side = raw(`${ROOT}/public/textures/block/grass_block_side.png`, 'rgba');
    expect(Array.from({ length: side.length / 4 }, (_, index) => {
      const offset = index * 4;
      return side[offset] !== side[offset + 1] || side[offset + 1] !== side[offset + 2];
    }).some(Boolean)).toBe(true);
  });
});
