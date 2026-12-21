import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition } from '../src/blocks';
import { CRAFTING_RECIPES, SMELTING_RECIPES, craftCatalogEntries, craftOnceByRecipeId } from '../src/crafting';
import { rollBrokenBlockDrops } from '../src/gameplay/random';
import { displayNameFor } from '../src/i18n';
import { Inventory, createItemStack, normalizePortalChestSlots } from '../src/inventory';
import {
  COLLECTIBLE_PAINTING_IDS, collectiblePaintingTexture, creativeCatalogItems, isKnownItemId,
} from '../src/items';
import { itemSourceHint } from '../src/ui/itemSources';
import { Chunk } from '../src/world/Chunk';
import { VoxelWorld } from '../src/world/World';

const removed = [
  'painting_03_sunset_cat',
  'painting_06_golden_cat',
  'painting_08_smirk',
  'painting_13_gucci_character',
  'painting_17_troll_smile',
  'painting_19_burning_mask',
  'painting_20_tiger_musya',
  'painting_01_villager_hmm', 'painting_02_night_guardian', 'painting_04_grass_cat',
  'painting_05_dark_steve', 'painting_07_sunny_bee', 'painting_09_rainbow_ghast',
  'painting_10_giant_zombie', 'painting_11_crowd_scream', 'painting_12_underwater_patrick',
  'painting_14_minecraft_portrait', 'painting_15_confident_beard', 'painting_16_grass_steve', 'brick',
];

describe('catalog and save compatibility', () => {
  it('resolves both localized names, the unchanged table id and the smelting hint', () => {
    expect(BlockId.EnchantingTable).toBe(189);
    expect(getBlockDefinition(BlockId.EnchantingTable).name).toBe('Стол чар');
    const inv = new Inventory();
    for (const [id, ru, en] of [
      ['enchanting_table', 'Стол чар', 'Table of Charms'],
      ['golden_apple', 'Янтарное яблоко', 'Amber Apple'],
      ['wh_arrow', 'Стрела метки', 'Marking Arrow'],
      ['totem_of_undying', 'Тотем Пекла', 'Inferno Totem'],
      ['gilded_nether_brick', 'Позолоченный багровый кирпич', 'Gilded Crimson Brick'],
    ] as const) {
      expect(displayNameFor(id)).toBe(ru);
      expect(displayNameFor(id, 'en')).toBe(en);
      for (const term of [ru, en]) {
        expect(craftCatalogEntries(inv, term.toUpperCase()).some(row => row.itemId === id)).toBe(true);
      }
    }
    expect(itemSourceHint('mithrite_ingot')).toContain('переплавке мифритовой руды');
    expect(itemSourceHint('enchantment_shard')).toContain('Стража Пекла');
    expect(itemSourceHint('enchantment_flower')).toContain('пепельном песке');
  });

  it('keeps one stable designs and never resolves retired ids to new textures', () => {
    expect(COLLECTIBLE_PAINTING_IDS.map(id => id.split('_')[1])).toEqual(['18']);
    const catalog = creativeCatalogItems().map(item => item.id);
    for (const id of removed) {
      expect(isKnownItemId(id)).toBe(false);
      expect(catalog).not.toContain(id);
      expect(collectiblePaintingTexture(id)).toBeUndefined();
      expect(() => createItemStack(id)).toThrow();
      expect([...CRAFTING_RECIPES, ...SMELTING_RECIPES].some(r => r.output.item === id)).toBe(false);
    }
    for (const id of ['bricks', 'brick_stairs', 'brick_slab', 'nether_brick', 'announcement_board']) {
      expect(isKnownItemId(id)).toBe(true);
    }
  });

  it('preserves adjacent stacks, metadata and original slot numbers', () => {
    const base = new Inventory().serialize();
    const slots = [...base.slots];
    const keep = createItemStack('painting_18_lynx_rabbit', 1, { metadata: { itemInstanceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } });
    removed.forEach((itemId, index) => { slots[index] = { itemId, count: 1 }; });
    slots[17] = keep;
    const saved = { ...base, slots };
    const inv = Inventory.deserialize(saved);
    expect(inv.slots.filter(Boolean)).toEqual([keep]);
    expect(inv.getSlot(17)).toEqual(keep);
    expect(Inventory.deserialize(inv.serialize()).serialize()).toEqual(inv.serialize());
    expect(normalizePortalChestSlots(slots).filter(Boolean)).toEqual([keep]);
    const world = new VoxelWorld('retirement');
    world.restore({ timeOfDay: 0, modifications: {}, furnaces: {}, chests: { '0,40,0': { slots } } });
    expect(world.chests.get('0,40,0')?.slots.filter(Boolean)).toEqual([keep]);
    expect(slots[0]?.itemId).toBe(removed[0]);
  });

  it('clears only retired wall art in an unloaded negative chunk without creating drops', () => {
    const a = Chunk.index(15, 50, 0), b = Chunk.index(14, 50, 0);
    const keep = { paintingItemId: 'painting_18_lynx_rabbit', paintingInstanceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
    const data = {
      timeOfDay: 1, chests: {}, furnaces: {},
      modifications: { '-1,0': { [a]: BlockId.CollectiblePainting, [b]: BlockId.CollectiblePainting } },
      blockStates: { '-1,50,0': { paintingItemId: removed[0] }, '-2,50,0': keep },
    };
    const world = new VoxelWorld('old-gallery');
    world.restore(data);
    expect(world.chunks.size).toBe(0);
    expect(world.serializeModifications()['-1,0']).toEqual({ [a]: BlockId.Air, [b]: BlockId.CollectiblePainting });
    expect(world.serializeBlockStates()).toEqual({ '-2,50,0': keep });
    expect(data.modifications['-1,0'][a]).toBe(BlockId.CollectiblePainting);
    const second = new VoxelWorld('old-gallery');
    second.restore({ ...data, modifications: world.serializeModifications(), blockStates: world.serializeBlockStates() });
    expect(second.serializeModifications()).toEqual(world.serializeModifications());
    expect(second.serializeBlockStates()).toEqual(world.serializeBlockStates());
  });

  it('round-trips clay without profit and charges both brick ingredients', () => {
    const inv = new Inventory();
    inv.addItem('clay_ball', 4);
    for (let i = 0; i < 10; i++) {
      expect(craftOnceByRecipeId(inv, 'clay').ok).toBe(true);
      expect(inv.count('clay_ball')).toBe(0);
      expect(inv.remove('clay', 1)).toBe(1);
      const drops = rollBrokenBlockDrops(getBlockDefinition(BlockId.Clay).drop!, () => 0.999);
      for (const { item, count } of drops) inv.addItem(item, count);
      expect(inv.count('clay_ball')).toBe(4);
    }
    inv.addItem('cobblestone', 3);
    const before = inv.serialize();
    expect(craftOnceByRecipeId(inv, 'bricks').ok).toBe(false);
    expect(inv.serialize()).toEqual(before);
    inv.addItem('cobblestone', 1);
    expect(craftOnceByRecipeId(inv, 'bricks').ok).toBe(true);
    expect(inv.count('cobblestone')).toBe(0);
    expect(inv.count('clay_ball')).toBe(2);
    expect(inv.count('bricks')).toBe(4);
    expect(craftOnceByRecipeId(inv, 'bricks').ok).toBe(false);
  });
});
