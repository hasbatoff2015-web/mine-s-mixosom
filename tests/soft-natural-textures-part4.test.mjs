import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FIRST_PERSON_SPRITE_POSE,
  THIRD_PERSON_ITEM_POSES,
  classifyItemForRendering,
  classifyThirdPersonItemPose,
  itemHeldMeshKind,
} from '../src/items/itemRenderProfiles.ts';
import {
  VANILLA_GENERATED_DEPTH,
  createGeneratedItemGeometry,
  generatedItemInfo,
} from '../src/rendering/GeneratedItemGeometry.ts';
import {
  PART4_LONG_SIDE,
  PART4_OUTPUT_SIZE,
  PART4_SHEET_A,
  PART4_SHEET_B,
  PART4_TARGETS,
  decodePng,
  importSoftNaturalTexturesPart4,
} from '../scripts/import-soft-natural-textures-part4.mjs';

const REPORT = JSON.parse(readFileSync(
  'docs/artifacts/soft-natural-textures/part4-import-report.json',
  'utf8',
));

function sha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function foregroundComponents(image) {
  const count = image.width * image.height;
  const mask = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    const alpha = image.data[i * 4 + 3];
    expect(alpha === 0 || alpha === 255, 'binary alpha').toBe(true);
    mask[i] = alpha === 255 ? 1 : 0;
  }
  const seen = new Uint8Array(count);
  const groups = [];
  for (let i = 0; i < count; i += 1) {
    if (!mask[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    let size = 0;
    while (stack.length) {
      const index = stack.pop();
      size += 1;
      const x = index % image.width;
      const y = (index - x) / image.width;
      const next = [
        [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1],
      ];
      for (const [nx, ny] of next) {
        if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) continue;
        const neighbor = ny * image.width + nx;
        if (seen[neighbor] || !mask[neighbor]) continue;
        seen[neighbor] = 1;
        stack.push(neighbor);
      }
    }
    groups.push(size);
  }
  return groups;
}

describe('soft natural texture pack part four', () => {
  it('maps the two sheets onto the fourteen existing food paths', () => {
    expect(PART4_SHEET_A).toEqual([
      'apple', 'bread', 'beef', 'cooked_beef',
      'porkchop', 'cooked_porkchop', 'chicken', 'cooked_chicken',
    ]);
    expect(PART4_SHEET_B).toEqual([
      'carrot', 'potato', 'baked_potato',
      'melon_slice', 'pumpkin_pie', 'golden_apple',
    ]);
    expect(PART4_TARGETS).toHaveLength(14);
    expect(new Set(PART4_TARGETS).size).toBe(14);
    expect(REPORT.integrated).toBe(13);
    expect(REPORT.superseded).toEqual(['melon_slice']);
    expect(REPORT.outputSize).toBe(PART4_OUTPUT_SIZE);
    expect(REPORT.longSide).toBe(PART4_LONG_SIDE);
    expect(REPORT.alphaMaskChanged).toBe(true);
    expect(REPORT.rendererUnchanged).toBe(true);
    expect(REPORT.records.map((record) => record.id)).toEqual([...PART4_TARGETS]);
  });

  it('writes 32×32 binary sprites that differ from the previous food art', () => {
    for (const record of REPORT.records) {
      if (record.status === 'superseded') continue;
      const output = decodePng(readFileSync(record.output));
      expect(output.width, record.id).toBe(32);
      expect(output.height, record.id).toBe(32);
      expect(record.fitted[0], record.id).toBeLessThanOrEqual(PART4_LONG_SIDE);
      expect(record.fitted[1], record.id).toBeLessThanOrEqual(PART4_LONG_SIDE);
      expect(Math.max(...record.fitted), record.id).toBe(PART4_LONG_SIDE);
      const groups = foregroundComponents(output);
      expect(groups, record.id).toHaveLength(1);
      expect(groups[0], record.id).toBeGreaterThan(250);
      expect(groups[0], record.id).toBeLessThan(700);
      expect(readFileSync(record.output).equals(readFileSync(record.before)), record.id).toBe(false);
    }
  });

  it('keeps food on the shared generated mesh, pose, and thickness', () => {
    expect(FIRST_PERSON_SPRITE_POSE.scale).toBe(0.6);
    expect(FIRST_PERSON_SPRITE_POSE.position).toEqual([0.67, -0.29, -0.70]);
    expect(FIRST_PERSON_SPRITE_POSE.rotationDeg).toEqual([1, -90, 34]);
    expect(THIRD_PERSON_ITEM_POSES.generic.scale).toEqual([0.4, 0.4, 0.4]);
    for (const id of PART4_TARGETS) {
      expect(classifyItemForRendering(id), id).toBe('generated');
      expect(itemHeldMeshKind(id), id).toBe('generated');
      expect(classifyThirdPersonItemPose(id), id).toBe('generic');
      const image = decodePng(readFileSync(`public/textures/item/${id}.png`));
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
      expect(info.sideSpans, id).toBeGreaterThan(20);
      expect(info.sideSpans, id).toBeLessThan(120);
      expect(info.rawEdgesByFacing.total, id).toBeLessThan(180);
    }
  });

  it('imports the same bytes on a second run', () => {
    const before = Object.fromEntries(REPORT.records.map((record) => [record.id, sha(record.output)]));
    const again = importSoftNaturalTexturesPart4();
    expect(again.integrated).toBe(13);
    for (const record of again.records) {
      if (record.status === 'superseded') {
        expect(sha(record.output), record.id).toBe(before[record.id]);
        continue;
      }
      expect(record.sha256, record.id).toBe(before[record.id]);
      expect(sha(record.output), record.id).toBe(before[record.id]);
    }
  });
});
