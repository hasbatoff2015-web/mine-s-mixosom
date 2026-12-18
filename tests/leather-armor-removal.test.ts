import { describe, expect, it } from 'vitest';
import { CRAFTING_RECIPES, craftOnceByRecipeId } from '../src/crafting';
import { createItemStack, Inventory, normalizePortalChestSlots } from '../src/inventory';
import { creativeCatalogItems, isKnownItemId } from '../src/items';
import { restoreBucketInventory } from '../src/items/bucketInteraction';
import { resolveArmorVisual } from '../src/rendering/player/PlayerArmorVisual';
import { VoxelWorld } from '../src/world/World';

const armor = {
  head: 'leather_helmet', chest: 'leather_chestplate',
  legs: 'leather_leggings', feet: 'leather_boots',
};
const retired = Object.values(armor);
const legacy = (itemId: string) => ({ itemId, count: 1, durability: 12 });

describe('retiring leather equipment', () => {
  it.each(retired)('excludes %s from gameplay, creative, rendering and crafting', (id) => {
    expect(isKnownItemId(id)).toBe(false);
    expect(creativeCatalogItems().some(item => item.id === id)).toBe(false);
    expect(resolveArmorVisual(id)).toBeUndefined();
    expect(CRAFTING_RECIPES.some(recipe => recipe.output.item === id)).toBe(false);
    expect(craftOnceByRecipeId(new Inventory(), id)).toEqual({ ok: false, reason: 'unknown' });
  });

  it('clears equipped and carried pieces without shifting slots or discarding valid equipment', () => {
    const base = new Inventory().serialize();
    const slots = [...base.slots];
    slots.splice(0, 4, ...retired.map(legacy));
    slots[4] = createItemStack('leather', 6);
    slots[9] = createItemStack('iron_helmet', 1, { durability: 55, metadata: { name: 'keep' } });
    const saved = { ...base, slots, offhand: legacy(armor.feet),
      armor: Object.fromEntries(Object.entries(armor).map(([slot, id]) => [slot, legacy(id)])) };
    const restored = restoreBucketInventory(saved).inventory;
    expect(restored.armor).toEqual(base.armor);
    expect(restored.offhand).toBeNull();
    expect(restored.slots.slice(0, 4)).toEqual([null, null, null, null]);
    expect(restored.slots.slice(4)).toEqual(slots.slice(4));
    expect(Inventory.deserialize(restored.serialize()).serialize()).toEqual(restored.serialize());
    expect(Inventory.deserialize({ ...saved, armor: { ...saved.armor, head: slots[9] } }).armor.head).toEqual(slots[9]);
    expect(saved.slots[0]).toEqual(legacy(armor.head));
    expect(() => Inventory.deserialize({ ...saved, offhand: legacy('leather_unknown') })).toThrow();
    restored.addItem('paper', 3);
    expect(craftOnceByRecipeId(restored, 'book').ok).toBe(true);
    expect(restored.count('leather')).toBe(5);
  });

  it('removes old stacks from both chest types and keeps adjacent resources', () => {
    const slots = [legacy(armor.legs), createItemStack('leather', 3)];
    const world = new VoxelWorld('old-armor');
    world.restore({ timeOfDay: 0, modifications: {}, chests: { '1,40,1': { slots } }, furnaces: {} });
    expect(world.chests.get('1,40,1')?.slots).toEqual([null, slots[1]]);
    expect(normalizePortalChestSlots(slots).slice(0, 2)).toEqual([null, slots[1]]);
  });
});
