import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PART8_DIRECT,
  PART8_ZOMBIE,
  decodePng,
  importSoftNaturalTexturesPart8,
} from '../scripts/import-soft-natural-textures-part8.mjs';

function alpha(bytes) {
  const image = decodePng(bytes);
  return Buffer.from(image.data.filter((_, index) => index % 4 === 3));
}

describe('soft natural hostile mob textures', () => {
  it('keeps the six sheet sizes and their original alpha masks', () => {
    const report = importSoftNaturalTexturesPart8();
    expect(report.integrated).toBe(6);
    expect(report.records.map((record) => record.id)).toEqual([
      ...PART8_DIRECT.map((entry) => entry.target),
      PART8_ZOMBIE,
    ]);
    for (const record of report.records) {
      const current = readFileSync(`public/textures/entity/${record.id}`);
      const before = readFileSync(`docs/artifacts/soft-natural-textures/part8-before/entity/${record.id}`);
      expect(current.readUInt32BE(16), record.id).toBe(record.width);
      expect(current.readUInt32BE(20), record.id).toBe(record.height);
      expect(alpha(current).equals(alpha(before)), record.id).toBe(true);
      expect(createHash('sha256').update(current).digest('hex'), record.id).toBe(record.sha256);
    }
    const eyes = readFileSync('public/textures/entity/spider_eyes.png');
    expect(eyes.readUInt32BE(16)).toBe(128);
    expect(eyes.readUInt32BE(20)).toBe(64);
  });

  it('lights exactly the red pixels on the Night Spider face', () => {
    const face = decodePng(readFileSync('public/textures/entity/spider.png'));
    const glow = decodePng(readFileSync('public/textures/entity/spider_eyes.png'));
    const expected = Buffer.alloc(face.data.length);
    for (let y = 24; y < 40; y++) {
      for (let x = 80; x < 96; x++) {
        const i = (y * face.width + x) * 4;
        if (face.data[i] - face.data[i + 1] > 60) face.data.copy(expected, i, i, i + 4);
      }
    }
    expect(expected.some(value => value > 0)).toBe(true);
    expect(glow.data.equals(expected)).toBe(true);
  });
});