import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PART3_ANIMATION_FRAMES,
  PART3_SPECIAL_CELLS,
  PART3_TARGETS,
} from '../scripts/import-soft-natural-textures-part3.mjs';
import { BLOCKS } from '../src/blocks/index.ts';

const REPORT = JSON.parse(readFileSync(
  'docs/artifacts/soft-natural-textures/part3-import-report.json',
  'utf8',
));

function pngSize(path) {
  const bytes = readFileSync(path);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function alpha(path) {
  return execFileSync('magick', [path, '-alpha', 'extract', '-depth', '8', 'gray:-'], {
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

describe('soft natural texture pack part three', () => {
  it('maps exactly ten existing runtime paths and excludes the special-sheet fire preview', () => {
    expect(PART3_TARGETS).toHaveLength(10);
    expect(new Set(PART3_TARGETS).size).toBe(10);
    expect(PART3_SPECIAL_CELLS).toHaveLength(8);
    expect(PART3_SPECIAL_CELLS[4]).toBeNull();
    expect(REPORT.integrated).toBe(10);
    expect(REPORT.unusedSpecialFireCell).toBe(true);
    expect(REPORT.fireSources).toEqual(['fire-layer-a.png', 'fire-layer-b.png']);
  });

  it('preserves every existing path and image dimension', () => {
    expect(REPORT.records).toHaveLength(10);
    for (const record of REPORT.records) {
      expect(existsSync(record.output), record.target).toBe(true);
      expect(existsSync(record.before), record.target).toBe(true);
      if (record.target !== 'block/cobweb') {
        expect(pngSize(record.output), record.target).toEqual(pngSize(record.before));
      }
      expect(readFileSync(record.output).equals(readFileSync(record.before)), record.target).toBe(false);
    }
  });

  it('keeps the original alpha masks except for the intentionally new fire silhouettes', () => {
    for (const record of REPORT.records.filter((entry) => entry.target !== 'block/fire' && entry.target !== 'block/cobweb')) {
      expect(alpha(record.output).equals(alpha(record.before)), record.target).toBe(true);
    }
  });

  it('keeps the expected vertical-strip contracts and eight distinct fire frames', () => {
    for (const [target, frames] of Object.entries(PART3_ANIMATION_FRAMES)) {
      const record = REPORT.records.find((entry) => entry.target === target);
      expect(record, target).toBeTruthy();
      expect(record.frames, target).toBe(frames);
      expect(record.size.height, target).toBe(record.size.width * frames);
    }
    expect(REPORT.records.find((entry) => entry.target === 'block/fire')?.distinctFrames).toBe(8);
    expect(REPORT.records.find((entry) => entry.target === 'block/water')?.distinctFrames).toBe(32);
  });

  it('keeps all part-three block paths in the existing block registry', () => {
    const registered = new Set(BLOCKS.flatMap((block) => Object.values(block.textures)));
    for (const target of PART3_TARGETS.filter((entry) => entry.startsWith('block/'))) {
      expect(registered.has(target), target).toBe(true);
    }
  });
});
