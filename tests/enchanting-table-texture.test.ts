import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks/types';
import { getBlockDefinition } from '../src/blocks/registry';

const SIDE = 'public/textures/block/enchanting_table_side.png';
const TOP = 'public/textures/block/enchanting_table_top.png';
const BOTTOM = 'public/textures/block/enchanting_table_bottom.png';
const KEPT_ROWS = 'e4903e07929b67407d8bac24d7a684c660984569669530e93c6f54e1fff816b3';

function decodeIndexed8(bytes: Buffer): { width: number; height: number; indices: Buffer; alpha: Uint8Array } {
  if (bytes.readUInt32BE(16) === 0) throw new Error('empty png');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  expect(bytes[24]).toBe(8);
  expect(bytes[25]).toBe(3);
  const idat: Buffer[] = [];
  let trns = Buffer.alloc(0);
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + size);
    if (type === 'tRNS') trns = Buffer.from(data);
    if (type === 'IDAT') idat.push(Buffer.from(data));
    offset += size + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const indices = Buffer.alloc(width * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (width + 1)];
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const left = x > 0 ? indices[i - 1]! : 0;
      const up = y > 0 ? indices[i - width]! : 0;
      const upperLeft = y > 0 && x > 0 ? indices[i - width - 1]! : 0;
      const estimate = left + up - upperLeft;
      const predictor = filter === 0 ? 0
        : filter === 1 ? left
          : filter === 2 ? up
            : filter === 3 ? Math.floor((left + up) / 2)
              : Math.abs(estimate - left) <= Math.abs(estimate - up)
                && Math.abs(estimate - left) <= Math.abs(estimate - upperLeft) ? left
                : Math.abs(estimate - up) <= Math.abs(estimate - upperLeft) ? up
                  : upperLeft;
      indices[i] = (raw[y * (width + 1) + 1 + x]! + predictor) & 255;
    }
  }
  const alpha = new Uint8Array(256).fill(255);
  for (let index = 0; index < trns.length; index += 1) alpha[index] = trns[index]!;
  return { width, height, indices, alpha };
}

describe('enchanting table side texture', () => {
  it('fills the former transparent cap without touching the painted rows or the other faces', () => {
    const side = decodeIndexed8(readFileSync(SIDE));
    expect(side.width).toBe(32);
    expect(side.height).toBe(32);
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < side.width; x += 1) {
        expect(side.alpha[side.indices[y * side.width + x]!]).toBe(255);
      }
      expect(side.indices.subarray(y * side.width, (y + 1) * side.width))
        .toEqual(side.indices.subarray(8 * side.width, 9 * side.width));
    }
    expect(createHash('sha256').update(side.indices.subarray(8 * side.width)).digest('hex')).toBe(KEPT_ROWS);
    expect(createHash('sha256').update(readFileSync(TOP)).digest('hex'))
      .toBe('627b644ec31566578b47d0ea4006b713a0f65d5d3ae8b68cf92e2b2f54e91cfb');
    expect(createHash('sha256').update(readFileSync(BOTTOM)).digest('hex'))
      .toBe('99786c5049d698eff2bb5617be72b26c9b5aada4d54aa52705482a778b04bb81');
  });

  it('keeps the table an opaque cube with the original face textures', () => {
    const table = getBlockDefinition(BlockId.EnchantingTable);
    expect(table.opaque).toBe(true);
    expect(table.occludesFaces).toBe(true);
    expect(table.renderLayer).toBe('opaque');
    expect(table.renderShape).toBe('cube');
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
