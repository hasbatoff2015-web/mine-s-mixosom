import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PART9_DIRECT,
  decodePng,
  importSoftNaturalTexturesPart9,
} from '../scripts/import-soft-natural-textures-part9.mjs';

function alpha(bytes) {
  const image = decodePng(bytes);
  return Buffer.from(image.data.filter((_, index) => index % 4 === 3));
}

describe('soft natural peaceful mob textures', () => {
  it('keeps sheet sizes and original alpha for every imported animal', () => {
    const report = importSoftNaturalTexturesPart9();
    expect(report.integrated).toBe(15);
    const direct = new Map(PART9_DIRECT.map((entry) => [entry.target, entry]));
    for (const record of report.records) {
      const current = readFileSync(`public/textures/entity/${record.id}`);
      expect(current.readUInt32BE(16), record.id).toBe(record.width);
      expect(current.readUInt32BE(20), record.id).toBe(record.height);
      expect(createHash('sha256').update(current).digest('hex'), record.id).toBe(record.sha256);
      const beforeName = direct.get(record.id)?.target
        ?? (record.id.startsWith('wolf/') ? 'wolf/wolf.png' : record.id);
      const before = readFileSync(`docs/artifacts/soft-natural-textures/part9-before/entity/${beforeName}`);
      expect(alpha(current).equals(alpha(before)), record.id).toBe(true);
    }
  });
});