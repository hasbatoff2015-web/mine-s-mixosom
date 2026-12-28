import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { BLOCKS, BlockId, getBlockDefinition } from '../src/blocks';
import { MOB_DEFINITIONS, type MobKind } from '../src/entities/mobDefinitions';
import { EN_DISPLAY_NAMES, RU_DISPLAY_NAMES, RU_ITEM_DESCRIPTIONS } from '../src/i18n';
import { creativeCatalogItems, getItemDefinition, ITEMS } from '../src/items';
import { itemHeldMeshKind, usesBlockModelIcon } from '../src/items';
import {
  SPAWNER_BINDINGS,
  SPAWNER_DROP_CHANCE,
  SPAWNER_MOB_KINDS,
  isSpawnerBlock,
  spawnerBindingForBlock,
  spawnerBindingForItem,
  spawnerBindingForKind,
} from '../src/spawners';

const ROOT = process.cwd();
const EXCLUDED: readonly MobKind[] = ['mega_zombie', 'pet_bee', 'pet_creeper'];

function pngSize(relative: string): { width: number; height: number } {
  const png = PNG.sync.read(readFileSync(join(ROOT, relative)));
  return { width: png.width, height: png.height };
}

describe('mob spawner registry', () => {
  it('binds every naturally spawning ordinary mob to a unique BlockId and ItemId', () => {
    expect(SPAWNER_MOB_KINDS).toEqual([
      'zombie', 'skeleton', 'nether_skeleton', 'creeper', 'spider',
      'cow', 'pig', 'chicken', 'sheep', 'wolf', 'cat',
    ]);
    const blockIds = new Set<number>();
    const itemIds = new Set<string>();
    for (const binding of SPAWNER_BINDINGS) {
      expect(spawnerBindingForKind(binding.kind)).toEqual(binding);
      expect(spawnerBindingForBlock(binding.blockId)).toEqual(binding);
      expect(spawnerBindingForItem(binding.itemId)).toEqual(binding);
      expect(isSpawnerBlock(binding.blockId)).toBe(true);
      expect(blockIds.has(binding.blockId)).toBe(false);
      expect(itemIds.has(binding.itemId)).toBe(false);
      blockIds.add(binding.blockId);
      itemIds.add(binding.itemId);
      const block = getBlockDefinition(binding.blockId);
      expect(block.key).toBe(binding.blockKey);
      expect(block.renderShape).toBe('mob_spawner');
      expect(block.drop).toEqual({ item: binding.itemId, count: 1, requiresCorrectTool: true });
      const item = getItemDefinition(binding.itemId);
      expect(item.kind).toBe('block');
      expect(item.placesBlockId).toBe(binding.blockId);
      expect(item.hiddenFromGameplay).toBeUndefined();
      expect(RU_DISPLAY_NAMES[binding.itemId]).toMatch(/[А-Яа-яЁё]/);
      expect(EN_DISPLAY_NAMES[binding.itemId]).toBeTruthy();
      expect(RU_ITEM_DESCRIPTIONS[binding.itemId]).toBeTruthy();
      expect(itemHeldMeshKind(item)).toBe('special_model');
      expect(item.texture).toBe(`item/${binding.itemId}`);
      expect(usesBlockModelIcon(item)).toBe(false);
      expect(creativeCatalogItems().some((entry) => entry.id === binding.itemId)).toBe(true);
    }
    expect(BlockId.ZombieSpawner).toBe(190);
    expect(BlockId.CatSpawner).toBe(200);
    expect(new Set(BLOCKS.map((block) => block.id)).size).toBe(BLOCKS.length);
    expect(new Set(ITEMS.map((item) => item.id)).size).toBe(ITEMS.length);
  });

  it('does not create spawners for bosses, pets, or unknown kinds', () => {
    for (const kind of EXCLUDED) {
      expect(spawnerBindingForKind(kind)).toBeUndefined();
      expect(MOB_DEFINITIONS[kind].loot.some((entry) => entry.itemId.endsWith('_spawner'))).toBe(false);
    }
    expect(isSpawnerBlock(BlockId.Stone)).toBe(false);
  });

  it('ships 32×32 cage tiles and fallback icons for every spawner type', () => {
    for (const key of ['block/mob_spawner_base', 'block/mob_spawner_metal', 'block/mob_spawner_top']) {
      expect(pngSize(`public/textures/${key}.png`)).toEqual({ width: 32, height: 32 });
    }
    for (const binding of SPAWNER_BINDINGS) {
      expect(pngSize(`public/textures/item/${binding.itemId}.png`)).toEqual({ width: 32, height: 32 });
    }
  });

  it('keeps the drop chance at 0.001 on the existing loot tables', () => {
    expect(SPAWNER_DROP_CHANCE).toBe(0.001);
    for (const kind of SPAWNER_MOB_KINDS) {
      const loot = MOB_DEFINITIONS[kind].loot;
      const spawners = loot.filter((entry) => entry.itemId === `${kind}_spawner`);
      expect(spawners).toEqual([{ itemId: `${kind}_spawner`, min: 1, max: 1, chance: 0.001 }]);
    }
    expect(MOB_DEFINITIONS.zombie.loot.slice(0, 3)).toEqual([
      { itemId: 'iron_ingot', min: 1, max: 1, chance: 0.025 },
      { itemId: 'carrot', min: 1, max: 1, chance: 0.0125 },
      { itemId: 'potato', min: 1, max: 1, chance: 0.0125 },
    ]);
  });
});
