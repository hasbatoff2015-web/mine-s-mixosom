import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
// @ts-expect-error Shared build-time PNG decoder has no TypeScript declarations.
import { decodeRgbaPng } from '../scripts/png-rgba.mjs';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks/types';
import { getBlockDefinition } from '../src/blocks/registry';

const SIDE = 'public/textures/block/enchanting_table_side.png';
const TOP = 'public/textures/block/enchanting_table_top.png';
const BOTTOM = 'public/textures/block/enchanting_table_bottom.png';
const INGOT = 'public/textures/item/mithrite_ingot.png';

describe('enchanting textures', () => {
  it.each([
    [TOP, 'f9b4311ba1a378c00cd13e10378e4c6eebf068ce26abd37fca57360e5df1273c'],
    [SIDE, '8f8addc76fd47478546a8b123be423daf36c606a580c70767f2213d7bb7aefcb'],
    [BOTTOM, '829ccb0ac30fd7e2bf6a17775226940058d3ad611056b15e5df020d46179ebbf'],
    [INGOT, '7bcb843cc9869f48482ec18902de60ec31b8bc11da66f2098addbfcc6a8dc2ac'],
  ])('preserves the supplied 32px texture and table alpha mask for %s', (path, hash) => {
    const bytes = readFileSync(path);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(hash);
    const { width, height, data } = decodeRgbaPng(bytes);
    expect([width, height]).toEqual([32, 32]);
    if (path === INGOT) return;
    const alpha = Buffer.alloc(width * height, 255);
    if (path === SIDE) alpha.fill(0, 0, 8 * width);
    expect(data.filter((_: number, i: number) => i % 4 === 3)).toEqual(alpha);
  });

  it('keeps the table opaque with the original face textures', () => {
    const table = getBlockDefinition(BlockId.EnchantingTable);
    expect(table.opaque).toBe(true);
    expect(table.occludesFaces).toBe(true);
    expect(table.renderLayer).toBe('opaque');
    expect(table.renderShape).toBe('enchanting_table');
    expect(table.textures).toEqual({
      top: 'block/enchanting_table_top',
      bottom: 'block/enchanting_table_bottom',
      side: 'block/enchanting_table_side',
      front: 'block/enchanting_table_side',
    });
    expect(getBlockDefinition(BlockId.CraftingTable).textures).toEqual({
      top: 'block/crafting_table_top',
      bottom: 'block/oak_planks',
      side: 'block/crafting_table_side',
      front: 'block/crafting_table',
    });
    expect(getBlockDefinition(BlockId.Furnace).textures).toMatchObject({
      top: 'block/furnace_top',
      bottom: 'block/furnace_top',
      side: 'block/furnace_side',
      front: 'block/furnace_front',
    });
    expect(getBlockDefinition(BlockId.Furnace).renderLayer).toBe('opaque');
  });
});
