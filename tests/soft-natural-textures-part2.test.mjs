import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TARGETS } from '../scripts/import-soft-natural-textures.mjs';
import {
  PART2_SPRITE_SHEETS,
  PART2_TARGETS,
} from '../scripts/import-soft-natural-textures-part2.mjs';
import { BLOCKS } from '../src/blocks/index.ts';

const REPORT = JSON.parse(readFileSync(
  'docs/artifacts/soft-natural-textures/part2-import-report.json',
  'utf8',
));

function pngSize(path) {
  const bytes = readFileSync(path);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function rgba(path) {
  return execFileSync('magick', [path, '-depth', '8', 'rgba:-'], {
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

function expectGrayscale(path) {
  const bytes = rgba(path);
  let visible = 0;
  for (let offset = 0; offset < bytes.length; offset += 4) {
    if (bytes[offset + 3] === 0) continue;
    visible += 1;
    expect(bytes[offset], path).toBe(bytes[offset + 1]);
    expect(bytes[offset + 1], path).toBe(bytes[offset + 2]);
  }
  expect(visible, path).toBeGreaterThan(0);
}

describe('soft natural texture pack part two', () => {
  it('maps all 39 supplied cells once to 36 block, 2 item, and 1 entity targets', () => {
    expect(PART2_SPRITE_SHEETS).toHaveLength(6);
    expect(PART2_TARGETS).toHaveLength(39);
    expect(new Set(PART2_TARGETS).size).toBe(39);
    expect(PART2_TARGETS.filter((target) => target.startsWith('block/'))).toHaveLength(36);
    expect(PART2_TARGETS.filter((target) => target.startsWith('item/'))).toHaveLength(2);
    expect(PART2_TARGETS.filter((target) => target.startsWith('entity/'))).toHaveLength(1);
  });

  it('integrates every part-two target and preserves its original dimensions and alpha bytes', () => {
    expect(REPORT.integrated).toBe(39);
    expect(REPORT.skipped).toBe(0);
    expect(REPORT.records).toHaveLength(39);
    for (const record of REPORT.records) {
      expect(existsSync(record.output), record.target).toBe(true);
      expect(existsSync(record.mainBefore), record.target).toBe(true);
      expect(existsSync(record.part2Before), record.target).toBe(true);
      expect(pngSize(record.output), record.target).toEqual(pngSize(record.mainBefore));
      if (record.target !== 'block/tall_grass') {
        expect(alpha(record.output).equals(alpha(record.mainBefore)), record.target).toBe(true);
      }
      expect(readFileSync(record.output).equals(readFileSync(record.part2Before)), record.target).toBe(false);
      expect(record.alphaDifferentBytes, record.target).toBe(0);
    }
  });

  it('leaves exactly 110 supplied runtime PNGs changed relative to the main baseline', () => {
    const allTargets = new Set([
      ...TARGETS.map((target) => `block/${target}`),
      ...PART2_TARGETS,
    ]);
    expect(allTargets.size).toBe(110);
    const changed = [...allTargets].filter((target) => {
      const current = readFileSync(`public/textures/${target}.png`);
      const baseline = readFileSync(`docs/artifacts/soft-natural-textures/before/textures/${target}.png`);
      return !current.equals(baseline);
    });
    expect(changed).toHaveLength(110);
  });

  it('keeps every part-two block texture registered for atlas construction', () => {
    const registered = new Set(BLOCKS.flatMap((block) => Object.values(block.textures)));
    for (const target of PART2_TARGETS.filter((entry) => entry.startsWith('block/'))) {
      expect(registered.has(target), target).toBe(true);
    }
  });

  it('uses the approved stone blob and the same stone base for all six ores', () => {
    expect(execFileSync('git', ['hash-object', 'public/textures/block/stone.png'], {
      encoding: 'utf8',
    }).trim()).toBe('8d5b027579aff350e756964d03ae5c73ed75435d');
    const ores = REPORT.records.filter((record) => record.source === 'ores.png');
    expect(ores).toHaveLength(6);
    for (const ore of ores) expect(ore.stoneMatchingPixels, ore.target).toBeGreaterThan(700);
  });

  it('keeps the neutral albedo required by biome and redstone runtime tinting', () => {
    for (const target of ['birch_leaves', 'spruce_leaves', 'tall_grass', 'fern', 'redstone_wire']) {
      expectGrayscale(`public/textures/block/${target}.png`);
    }
  });

  it('preserves sign UV dimensions and torch model UV constants through existing contracts', () => {
    expect(pngSize('public/textures/entity/sign.png')).toEqual([128, 64]);
    expect(pngSize('public/textures/block/torch.png')).toEqual([32, 32]);
    expect(pngSize('public/textures/block/redstone_torch.png')).toEqual([32, 32]);
  });
});
