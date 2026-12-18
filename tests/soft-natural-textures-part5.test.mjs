import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FIRST_PERSON_SPRITE_POSE,
  classifyItemForRendering,
  classifyThirdPersonItemPose,
  itemHeldMeshKind,
} from '../src/items/itemRenderProfiles.ts';
import {
  VANILLA_GENERATED_DEPTH,
  createGeneratedItemGeometry,
  generatedItemInfo,
} from '../src/rendering/GeneratedItemGeometry.ts';
import { MINECART_TEXTURE_KEY } from '../src/rendering/minecartGeometry.ts';
import {
  PART5_ENTITY_IDS,
  PART5_ITEM_IDS,
  PART5_TARGETS,
  decodePng,
  importSoftNaturalTexturesPart5,
} from '../scripts/import-soft-natural-textures-part5.mjs';

const historical = JSON.parse(readFileSync(
  'docs/artifacts/soft-natural-textures/part5-import-report.json',
  'utf8',
));

// The original art report predates retirement of the single brick.
const REPORT = { ...historical, records: historical.records.filter(record => record.id !== 'brick') };

const BOWS = ['bow', 'bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2'];
const BUCKETS = ['bucket', 'water_bucket', 'lava_bucket', 'milk_bucket'];

function sha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function imageOf(record) {
  return decodePng(readFileSync(record.output));
}

function opaqueBox(image) {
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  const groups = [];
  const seen = new Uint8Array(image.width * image.height);
  const mask = new Uint8Array(image.width * image.height);
  for (let i = 0; i < mask.length; i += 1) {
    const alpha = image.data[i * 4 + 3];
    expect(alpha === 0 || alpha === 255).toBe(true);
    if (!alpha) continue;
    mask[i] = 1;
    count += 1;
    const x = i % image.width;
    const y = (i - x) / image.width;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    let size = 0;
    while (stack.length) {
      const index = stack.pop();
      size += 1;
      const x = index % image.width;
      const y = (index - x) / image.width;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) continue;
        const neighbor = ny * image.width + nx;
        if (seen[neighbor] || !mask[neighbor]) continue;
        seen[neighbor] = 1;
        stack.push(neighbor);
      }
    }
    groups.push(size);
  }
  return { count, groups, box: [minX, minY, maxX - minX + 1, maxY - minY + 1] };
}

function leftOpaque(image, y) {
  for (let x = 0; x < image.width; x += 1) {
    if (image.data[(y * image.width + x) * 4 + 3]) return x;
  }
  return -1;
}

describe('soft natural texture pack part five', () => {
  it('replaces exactly 40 item icons and the minecart UV', () => {
    expect(PART5_ITEM_IDS).toHaveLength(40);
    expect(PART5_ENTITY_IDS).toEqual(['entity/minecart']);
    expect(PART5_TARGETS).toHaveLength(41);
    expect(new Set(PART5_TARGETS).size).toBe(41);
    expect(PART5_TARGETS).not.toContain('entity/arrow');
    expect(PART5_TARGETS).not.toContain('entity/spectral_arrow');
    expect(PART5_TARGETS).not.toContain('brick');
    expect(REPORT.minecartAlphaPreserved).toBe(true);
    expect(REPORT.rendererUnchanged).toBe(true);
    expect(REPORT.records.map((record) => record.id)).toEqual([...PART5_TARGETS]);
    expect(MINECART_TEXTURE_KEY).toBe('entity/minecart');
  });

  it('keeps native sizes, binary alpha, and the minecart silhouette', () => {
    for (const record of REPORT.records) {
      const image = imageOf(record);
      const stats = opaqueBox(image);
      if (record.id === 'entity/minecart') {
        expect(image.width).toBe(128);
        expect(image.height).toBe(64);
        const before = decodePng(readFileSync(record.before));
        for (let i = 3; i < image.data.length; i += 4) {
          expect(image.data[i]).toBe(before.data[i]);
        }
        expect(readFileSync(record.output).equals(readFileSync(record.before))).toBe(false);
        continue;
      }
      const size = record.id === 'fire_arrow' || record.id === 'flint_and_steel' ? 16 : 32;
      expect(image.width, record.id).toBe(size);
      expect(image.height, record.id).toBe(size);
      expect(stats.count, record.id).toBeGreaterThan(size === 16 ? 20 : 80);
      expect(stats.count, record.id).toBeLessThan(size * size * 0.85);
      expect(readFileSync(record.output).equals(readFileSync(record.before)), record.id).toBe(false);
    }
    for (const id of ['wheat_seeds', 'pumpkin_seeds', 'melon_seeds']) {
      const record = REPORT.records.find((entry) => entry.id === id);
      expect(opaqueBox(imageOf(record)).groups.length, id).toBeGreaterThan(1);
    }
  });

  it('aligns bow grips and gives every bucket the same footprint', () => {
    const grips = BOWS.map((id) => {
      const record = REPORT.records.find((entry) => entry.id === id);
      const image = imageOf(record);
      return leftOpaque(image, 16);
    });
    expect(new Set(grips).size).toBe(1);
    expect(grips[0]).toBeGreaterThan(0);
    const boxes = BUCKETS.map((id) => {
      const record = REPORT.records.find((entry) => entry.id === id);
      return opaqueBox(imageOf(record)).box;
    });
    expect(boxes.every((box) => box.join(',') === boxes[0].join(','))).toBe(true);
  });

  it('builds generated meshes without changing poses or projectile sheets', () => {
    expect(FIRST_PERSON_SPRITE_POSE.scale).toBe(0.6);
    expect(classifyItemForRendering('bow')).toBe('bow');
    expect(classifyItemForRendering('stick')).toBe('handheld');
    expect(classifyItemForRendering('flint_and_steel')).toBe('handheld');
    expect(classifyItemForRendering('fire_arrow')).toBe('handheld');
    expect(classifyItemForRendering('arrow')).toBe('generated');
    expect(classifyItemForRendering('totem_of_undying')).toBe('generated');
    expect(classifyThirdPersonItemPose('bow')).toBe('bow');
    expect(itemHeldMeshKind('diamond')).toBe('generated');
    for (const id of ['bow', 'bow_pulling_0', 'arrow', 'fire_arrow', 'totem_of_undying', 'flint_and_steel', 'melon_slice']) {
      const record = REPORT.records.find((entry) => entry.id === id);
      const image = imageOf(record);
      const alpha = new Uint8Array(image.width * image.height);
      for (let index = 0; index < alpha.length; index += 1) alpha[index] = image.data[index * 4 + 3];
      const info = generatedItemInfo(createGeneratedItemGeometry({
        width: image.width,
        height: image.height,
        alpha,
      }));
      expect(info.frontQuads, id).toBe(1);
      expect(info.backQuads, id).toBe(1);
      expect(info.depth, id).toBe(VANILLA_GENERATED_DEPTH);
      expect(info.bounds.min[2], id).toBeCloseTo(-VANILLA_GENERATED_DEPTH / 2, 5);
      expect(info.bounds.max[2], id).toBeCloseTo(VANILLA_GENERATED_DEPTH / 2, 5);
      expect(info.sideSpans, id).toBeGreaterThan(4);
      expect(info.sideSpans, id).toBeLessThan(160);
    }
  });

  it('imports the same bytes on a second run', () => {
    const before = Object.fromEntries(REPORT.records.map((record) => [record.id, sha(record.output)]));
    const again = importSoftNaturalTexturesPart5();
    expect(again.integrated).toBe(41);
    for (const record of again.records) {
      expect(record.sha256, record.id).toBe(before[record.id]);
      expect(sha(record.output), record.id).toBe(before[record.id]);
    }
  });
});
