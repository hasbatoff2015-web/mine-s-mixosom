import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition } from '../src/blocks/index.ts';
import { CHUNK_SIZE, positiveMod } from '../src/core/constants.ts';
import { itemIconDescriptor } from '../src/items/itemIcons.ts';
import { FIRST_PERSON_SPRITE_POSE, generatedHeldTexturePath } from '../src/items/itemRenderProfiles.ts';
import { ChunkMesher } from '../src/rendering/ChunkMesher.ts';
import { biomeFoliageTint, biomeGrassTint } from '../src/rendering/vegetationTint.ts';
import { VoxelWorld } from '../src/world/World.ts';
import { decodePng } from '../scripts/import-soft-natural-textures-part4.mjs';
import {
  PART5_SUPERSEDED,
  importSoftNaturalTexturesPart5,
} from '../scripts/import-soft-natural-textures-part5.mjs';
import {
  PART6_BOW_ICON,
  PART6_POTIONS,
  PART6_TARGETS,
  importSoftNaturalTexturesPart6,
} from '../scripts/import-soft-natural-textures-part6.mjs';

const REPORT = JSON.parse(readFileSync(
  'docs/artifacts/soft-natural-textures/part6-import-report.json',
  'utf8',
));

function sha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function image(id) {
  return decodePng(readFileSync(`public/textures/${id}.png`));
}

function alphaBytes(decoded) {
  return Buffer.from(decoded.data.filter((_, index) => index % 4 === 3));
}

describe('soft natural texture pack part six', () => {
  it('keeps the held bow on the pull-stage sheet and the inventory icon separate', () => {
    expect(generatedHeldTexturePath('bow')).toBe('item/bow');
    expect(itemIconDescriptor('bow')).toEqual({ kind: 'texture', texturePath: PART6_BOW_ICON });
    expect(FIRST_PERSON_SPRITE_POSE.scale).toBe(0.6);
    expect(FIRST_PERSON_SPRITE_POSE.rotationDeg).toEqual([1, -90, 34]);
    const icon = image(PART6_BOW_ICON);
    expect(icon.width).toBe(32);
    expect(icon.height).toBe(32);
    expect(alphaBytes(icon).some((value) => value === 0)).toBe(true);
  });

  it('copies the four potion cells without refitting and keeps one silhouette', () => {
    const masks = PART6_POTIONS.map((id) => alphaBytes(image(`item/${id}`)));
    expect(masks).toHaveLength(4);
    for (const mask of masks) {
      expect(mask.length).toBe(32 * 32);
      expect(mask.equals(masks[0])).toBe(true);
    }
  });

  it('stores grayscale grass for one biome tint and plants the tall grass on the ground', () => {
    const plains = biomeGrassTint(0);
    expect(plains).toEqual([0.5394, 0.846, 0.24]);
    expect(biomeFoliageTint(0)).toEqual([0.62, 0.94, 0.30]);
    expect(plains[2]).toBeLessThan(plains[0]);
    const top = image('block/grass_block_top');
    expect(top.width).toBe(32);
    for (let i = 0; i < top.data.length; i += 4) {
      expect(top.data[i]).toBe(top.data[i + 1]);
      expect(top.data[i + 1]).toBe(top.data[i + 2]);
    }
    const row = (y) => Array.from({ length: 32 }, (_, x) => top.data[(y * 32 + x) * 4]);
    const column = (x) => Array.from({ length: 32 }, (_, y) => top.data[(y * 32 + x) * 4]);
    expect(row(0)).toEqual(row(31));
    expect(column(0)).toEqual(column(31));
    const tall = image('block/tall_grass');
    let bottom = 0;
    for (let x = 0; x < 32; x += 1) if (tall.data[((31 * 32) + x) * 4 + 3]) bottom += 1;
    expect(bottom).toBeGreaterThan(0);
    for (let i = 0; i < tall.data.length; i += 4) {
      if (!tall.data[i + 3]) continue;
      expect(tall.data[i]).toBe(tall.data[i + 1]);
      expect(tall.data[i + 1]).toBe(tall.data[i + 2]);
    }
    expect(getBlockDefinition(BlockId.TallGrass).biomeTint).toBe('grass');
    expect(getBlockDefinition(BlockId.GrassBlock).textures.side).toBe('block/grass_block_side');
    expect(getBlockDefinition(BlockId.GrassBlock).textures.bottom).toBe('block/dirt');
  });

  it('draws the cobweb as thin threads on a full-cell cross', () => {
    const web = image('block/cobweb');
    expect(web.width).toBe(32);
    expect(web.height).toBe(32);
    const opaque = alphaBytes(web).filter((value) => value === 255).length;
    expect(opaque).toBeGreaterThan(40);
    expect(opaque).toBeLessThan(400);
    const touchesEdge = [0, 31].some((edge) => {
      for (let i = 0; i < 32; i += 1) {
        if (web.data[(edge * 32 + i) * 4 + 3] || web.data[(i * 32 + edge) * 4 + 3]) return true;
      }
      return false;
    });
    expect(touchesEdge).toBe(true);
    const world = new VoxelWorld('part6-cobweb');
    const chunk = world.getChunk(0, 0);
    chunk.blocks.fill(BlockId.Air);
    const x = 4;
    const y = 12;
    const z = 4;
    chunk.set(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE), BlockId.Cobweb);
    const meshed = new ChunkMesher({ tile: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }) }).build(chunk, world);
    const positions = meshed.cutout.getAttribute('position');
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let index = 0; index < positions.count; index += 1) {
      minX = Math.min(minX, positions.getX(index));
      maxX = Math.max(maxX, positions.getX(index));
      minY = Math.min(minY, positions.getY(index));
      maxY = Math.max(maxY, positions.getY(index));
    }
    expect(minX).toBe(x);
    expect(maxX).toBe(x + 1);
    expect(minY).toBe(y);
    expect(maxY).toBe(y + 1);
    meshed.opaque.dispose();
    meshed.cutout.dispose();
    meshed.vegetation.dispose();
    meshed.translucent.dispose();
    meshed.water.dispose();
    meshed.fire.dispose();
  });

  it('uses the tool face on every crafting-table side and restores the chest lid trim', () => {
    const table = getBlockDefinition(BlockId.CraftingTable).textures;
    expect(table.front).toBe('block/crafting_table');
    expect(table.side).toBe('block/crafting_table');
    expect(table.top).toBe('block/crafting_table_top');
    expect(table.bottom).toBe('block/oak_planks');
    const chest = image('entity/chest/normal');
    const before = decodePng(readFileSync(REPORT.records.find((record) => record.id === 'entity/chest/normal').before));
    expect(alphaBytes(chest).equals(alphaBytes(before))).toBe(true);
    const dark = (x, y) => {
      const i = (y * 128 + x) * 4;
      return (chest.data[i] + chest.data[i + 1] + chest.data[i + 2]) / 3 < 70;
    };
    expect(Array.from({ length: 28 }, (_, y) => dark(56, y)).every(Boolean)).toBe(true);
    expect(Array.from({ length: 28 }, (_, y) => dark(83, y)).every(Boolean)).toBe(true);
    expect(Array.from({ length: 28 }, (_, x) => dark(56 + x, 0)).every(Boolean)).toBe(true);
    expect(Array.from({ length: 28 }, (_, x) => dark(56 + x, 27)).every(Boolean)).toBe(true);
  });

  it('imports the same bytes again and leaves them in place when part five reruns', () => {
    const before = Object.fromEntries(REPORT.records.map((record) => [record.id, sha(record.output)]));
    const sideBefore = sha('public/textures/block/grass_block_side.png');
    const again = importSoftNaturalTexturesPart6();
    expect(again.integrated).toBe(13);
    expect(again.grassSideFringeRetuned).toBe(true);
    expect(sha('public/textures/block/grass_block_side.png')).toBe(sideBefore);
    for (const record of again.records) {
      expect(record.sha256, record.id).toBe(before[record.id]);
      expect(sha(record.output), record.id).toBe(before[record.id]);
    }
    const kept = PART5_SUPERSEDED.map((id) => sha(`public/textures/item/${id}.png`));
    importSoftNaturalTexturesPart5();
    PART5_SUPERSEDED.forEach((id, index) => {
      expect(sha(`public/textures/item/${id}.png`), id).toBe(kept[index]);
    });
  });
});
