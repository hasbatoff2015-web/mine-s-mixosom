import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition } from '../src/blocks';
import { CRAFTING_RECIPES, ingredientItemIds, craftCatalogEntries, craftOnceByRecipeId, findPrimaryRecipeForItem } from '../src/crafting';
import { Inventory } from '../src/inventory';
import { getItemsWithTag } from '../src/items';
import { itemSourceHint } from '../src/ui/itemSources';

describe('catalog costs and sources', () => {
  const cases: [string, Record<string, number>, number][] = [
    ['ruby_ingot', { diamond: 3, gold_ingot: 3, iron_ingot: 3 }, 1],
    ['tnt', { gunpowder: 5, sand: 5, redstone_dust: 10 }, 1],
    ['tnt_powerful', { tnt: 1, gold_block: 1, coal: 5 }, 1],
    ['tnt_destructive', { tnt: 1, coal: 10 }, 1],
    ['bucket', { stick: 1, iron_ingot: 2 }, 1],
    ['wh_arrow', { arrow: 4, glowstone: 1, redstone_dust: 3 }, 4],
    ['flint_and_steel', { coal: 5, flint: 2, gold_ingot: 1 }, 1],
    ['bookshelf', { oak_log: 2, birch_log: 1, spruce_log: 2, book: 1 }, 1],
    ['cobweb', { string: 5 }, 1],
    ['white_bed', { oak_planks: 1, spruce_planks: 1, white_wool: 2 }, 1],
  ];
  it.each(cases)('requires and debits the entire cost of %s', (id, inputs, amount) => {
    const inv = new Inventory();
    const first = Object.keys(inputs)[0]!;
    for (const [item, count] of Object.entries(inputs)) inv.addItem(item, count);
    inv.remove(first, 1);
    const before = inv.serialize();
    expect(craftOnceByRecipeId(inv, id)).toEqual({ ok: false, reason: 'missing' });
    expect(inv.serialize()).toEqual(before);
    inv.addItem(first, 1);
    expect(craftOnceByRecipeId(inv, id).ok).toBe(true);
    for (const item of Object.keys(inputs)) expect(inv.count(item)).toBe(0);
    expect(inv.count(id)).toBe(amount);
  });

  it('selects each wool color by recipe id without creating additional wool', () => {
    const colors = getItemsWithTag('wool').filter(item => item.id !== 'white_wool');
    expect(colors).toHaveLength(15);
    for (const { id } of colors) {
      const inv = new Inventory();
      inv.addItem('white_wool', 1);
      inv.addItem('cactus', 1);
      expect(craftOnceByRecipeId(inv, id).ok).toBe(true);
      expect(inv.count(id)).toBe(1);
      expect(inv.count('white_wool') + inv.count('cactus')).toBe(0);
    }
    expect(findPrimaryRecipeForItem('white_wool')).toBeUndefined();
  });

  it('does not multiply books when breaking a crafted shelf', () => {
    expect(getBlockDefinition(BlockId.Bookshelf).drop).toMatchObject({ item: 'book', count: 1 });
  });

  it('keeps the selected rocket flight on the actual inventory stack', () => {
    const inv = new Inventory();
    inv.addItem('paper', 1);
    inv.addItem('gunpowder', 3);
    expect(craftOnceByRecipeId(inv, 'firework_rocket_flight_3').ok).toBe(true);
    expect(inv.slots.find(Boolean)?.metadata).toMatchObject({ firework: { flight: 3 } });
  });

  it('has no cyclic ingredient dependencies, including alternatives', () => {
    const done = new Set<string>();
    const visit = (item: string, path: string[]) => {
      if (done.has(item)) return;
      expect(path).not.toContain(item);
      for (const recipe of CRAFTING_RECIPES.filter(r => r.output.item === item)) {
        const ingredients = recipe.type === 'shaped' ? Object.values(recipe.key) : recipe.ingredients;
        for (const input of ingredients) {
          for (const id of ingredientItemIds(input)) visit(id, [...path, item]);
        }
      }
      done.add(item);
    };
    for (const recipe of CRAFTING_RECIPES) visit(recipe.output.item, []);
  });

  it('has a source for every catalog item without a recipe', () => {
    const missing = craftCatalogEntries(new Inventory()).filter(row => !row.recipeId && !itemSourceHint(row.itemId));
    expect(missing).toEqual([]);
  });
});
