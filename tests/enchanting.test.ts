import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition, miningProgressPerTick } from '../src/blocks';
import {
  armorHasFireproofing,
  canEnchantItem,
  deliverHarvestStacks,
  effectiveMaxDurability,
  scaleRemainingDurability,
  enchantPanelView,
  enchantmentCost,
  enchantedMeleeDamage,
  fireAspectIgniteTicks,
  getEnchantableCategory,
  getItemEnchantment,
  hasEnchantment,
  miningProgressForStack,
  protectionDamageMultiplier,
} from '../src/enchanting';
import { applyEnchantmentToInput, countStorageItem } from '../src/enchanting/transaction';
import { Inventory, canStacksMerge, createItemStack, damageItem, parseSerializedItemStack, repairItemLostDurability, type ItemStack } from '../src/inventory';
import { applyInventoryUiAction } from '../src/inventory/inventoryUiAction';
import { slotDurabilityBarHtml } from '../src/ui/inventoryLayout';
import { ItemId, getItemDefinition } from '../src/items';
import { matchCraftingRecipe } from '../src/crafting';
import { SurvivalSystem } from '../src/survival/SurvivalSystem';
import { parseClientMessage } from '../shared/protocol';

const REQUEST = '11111111-1111-4111-8111-111111111111';

function sword(enchantment?: string) {
  return createItemStack(ItemId.WoodenSword, 1, enchantment ? { metadata: { enchantment } } : {});
}

function pay(inventory: Inventory, shards: number, flowers: number) {
  inventory.add(createItemStack(ItemId.EnchantmentShard, shards));
  inventory.add(createItemStack(ItemId.EnchantmentFlower, flowers));
}

describe('enchantment data', () => {
  it('keeps a plain item plain and stores one id', () => {
    expect(getItemEnchantment(sword())).toBeUndefined();
    expect(canEnchantItem(sword())).toBe(true);
    const sharp = sword('sharpness');
    expect(getItemEnchantment(sharp)).toBe('sharpness');
    expect(hasEnchantment(sharp, 'sharpness')).toBe(true);
    expect(canEnchantItem(sharp)).toBe(false);
  });

  it('rejects a second enchantment, an unknown id, and the wrong category', () => {
    expect(() => sword('not_real')).toThrow(/Unknown enchantment/);
    expect(() => createItemStack(ItemId.WoodenPickaxe, 1, { metadata: { enchantment: 'sharpness' } })).toThrow(/cannot carry/);
    expect(() => createItemStack(ItemId.GodSword, 1, { metadata: { enchantment: 'sharpness' } })).toThrow(/cannot carry/);
    expect(getEnchantableCategory(sword())).toBe('sword');
    expect(getEnchantableCategory(createItemStack(ItemId.IronPickaxe))).toBe('tool');
    expect(getEnchantableCategory(createItemStack(ItemId.LeatherHelmet))).toBe('armor');
    expect(getEnchantableCategory(createItemStack(ItemId.GodSword))).toBeUndefined();
    expect(canEnchantItem(createItemStack('dirt'))).toBe(false);
  });

  it('keeps other metadata and refuses to merge different enchantments', () => {
    const left = createItemStack(ItemId.DiamondSword, 1, { metadata: { enchantment: 'sharpness', itemInstanceId: 'abc' } });
    const restored = parseSerializedItemStack(left);
    expect(restored?.metadata).toEqual({ enchantment: 'sharpness', itemInstanceId: 'abc' });
    expect(canStacksMerge(left, createItemStack(ItemId.DiamondSword, 1, { metadata: { enchantment: 'durability', itemInstanceId: 'abc' } }))).toBe(false);
    expect(canStacksMerge(left, parseSerializedItemStack(left)!)).toBe(true);
  });
});

describe('durability enchantment', () => {
  it('raises the maximum by half and still breaks and repairs', () => {
    const plain = createItemStack(ItemId.WoodenPickaxe);
    const base = getItemDefinition(ItemId.WoodenPickaxe);
    if (!('durability' in base) || base.durability === undefined) throw new Error('pickaxe has no durability');
    const baseDurability = base.durability;
    expect(effectiveMaxDurability(plain)).toBe(baseDurability);
    const enchanted = createItemStack(ItemId.WoodenPickaxe, 1, { metadata: { enchantment: 'durability' } });
    const raised = Math.round(baseDurability * 1.5);
    expect(effectiveMaxDurability(enchanted)).toBe(raised);
    const worn = damageItem(enchanted, 1);
    expect(worn?.durability).toBe(raised - 1);
    const saved = parseSerializedItemStack(worn);
    expect(saved?.durability).toBe(raised - 1);
    expect(effectiveMaxDurability(saved!)).toBe(raised);
    const broken = damageItem(enchanted, raised);
    expect(broken).toBeNull();
    const damaged = createItemStack(ItemId.WoodenPickaxe, 1, {
      durability: 10,
      metadata: { enchantment: 'durability' },
    });
    const repaired = repairItemLostDurability(damaged, 1);
    expect(repaired.durability).toBeUndefined();
    expect(slotDurabilityBarHtml(worn)).toContain('width:');
    expect(slotDurabilityBarHtml(enchanted)).toBe('');
  });

  it('still accepts an old save at the base maximum', () => {
    const base = getItemDefinition(ItemId.WoodenSword);
    if (!('durability' in base) || base.durability === undefined) throw new Error('sword has no durability');
    expect(parseSerializedItemStack({
      itemId: ItemId.WoodenSword,
      count: 1,
      durability: base.durability,
    })?.durability).toBe(base.durability);
  });
});

describe('enchantment effects', () => {
  it('scales sword damage after the crit and leaves a plain sword alone', () => {
    expect(enchantedMeleeDamage(5, sword())).toBe(5);
    expect(enchantedMeleeDamage(5, sword('sharpness'))).toBeCloseTo(6);
    expect(enchantedMeleeDamage(7.5, sword('sharpness'))).toBeCloseTo(9);
    expect(fireAspectIgniteTicks(sword('fire_aspect'))).toBe(100);
    expect(fireAspectIgniteTicks(sword())).toBe(0);
  });

  it('multiplies mining progress by 1.7 without changing harvest rules', () => {
    const stone = getBlockDefinition(BlockId.Stone);
    const pick = createItemStack(ItemId.WoodenPickaxe);
    const fast = createItemStack(ItemId.WoodenPickaxe, 1, { metadata: { enchantment: 'efficiency' } });
    expect(miningProgressForStack(stone, fast)).toBeCloseTo(miningProgressPerTick(stone, getItemDefinition(ItemId.WoodenPickaxe)) * 1.7);
    expect(miningProgressForStack(stone, pick)).toBeCloseTo(miningProgressPerTick(stone, getItemDefinition(ItemId.WoodenPickaxe)));
    expect(miningProgressForStack(getBlockDefinition(BlockId.DiamondOre), fast)).toBeGreaterThan(0);
  });

  it('reduces damage by 4 percent per protection piece and ignores bypass', () => {
    const pieces = (count: number) => ({
      getSlot(ref: { slot: string }) {
        const order = ['head', 'chest', 'legs', 'feet'];
        return order.indexOf(ref.slot) < count
          ? createItemStack(ItemId.LeatherHelmet, 1, { metadata: { enchantment: 'protection' } })
          : null;
      },
    });
    expect(protectionDamageMultiplier(pieces(0))).toBe(1);
    expect(protectionDamageMultiplier(pieces(1))).toBeCloseTo(0.96);
    expect(protectionDamageMultiplier(pieces(4))).toBeCloseTo(0.84);
    const plainArmor = new Inventory();
    plainArmor.setSlot({ section: 'armor', slot: 'head' }, createItemStack(ItemId.LeatherHelmet));
    const inventory = new Inventory();
    inventory.setSlot({ section: 'armor', slot: 'head' }, createItemStack(ItemId.LeatherHelmet, 1, {
      metadata: { enchantment: 'protection' },
    }));
    const protectedHit = new SurvivalSystem({ health: 20 }).damage(10, 'melee', { armor: inventory, ignoreInvulnerability: true });
    const plainHit = new SurvivalSystem({ health: 20 }).damage(10, 'melee', { armor: plainArmor, ignoreInvulnerability: true });
    expect(protectedHit.dealt).toBeCloseTo(plainHit.dealt * 0.96);
    const bypass = new SurvivalSystem({ health: 20 });
    const bypassHit = bypass.damage(10, 'void', { armor: inventory, ignoreInvulnerability: true });
    expect(bypassHit.dealt).toBe(10);
  });

  it('blocks ordinary fire damage and still takes lava', () => {
    const inventory = new Inventory();
    inventory.setSlot({ section: 'armor', slot: 'chest' }, createItemStack(ItemId.IronChestplate, 1, {
      metadata: { enchantment: 'fireproofing' },
    }));
    expect(armorHasFireproofing(inventory)).toBe(true);
    const proof = new SurvivalSystem({ health: 20 });
    proof.ignite(100);
    const fire = proof.damage(1, 'fire', { armor: inventory, ignoreInvulnerability: true });
    expect(fire.dealt).toBe(0);
    expect(fire.accepted).toBe(false);
    expect(proof.fireTicks).toBe(100);
    const lava = proof.damage(4, 'lava', { armor: inventory, ignoreInvulnerability: true });
    expect(lava.dealt).toBeGreaterThan(0);
    const potion = new SurvivalSystem({ health: 20 });
    potion.applyEffect({ id: 'fire_resistance', amplifier: 0, durationTicks: 40 });
    expect(potion.damage(4, 'lava', { ignoreInvulnerability: true }).dealt).toBe(0);
  });
});

describe('harvest magnetism', () => {
  it('fills the inventory and drops only the overflow once', () => {
    const inventory = new Inventory();
    for (let index = 0; index < Inventory.SLOT_COUNT; index += 1) {
      inventory.setSlot(index, createItemStack('cobblestone', 64));
    }
    inventory.setSlot(0, createItemStack('cobblestone', 62));
    const spawned: Array<{ itemId: string; count: number }> = [];
    let authorizations = 0;
    const produced = deliverHarvestStacks([
      createItemStack('cobblestone', 3),
      createItemStack(ItemId.Diamond, 5),
    ], {
      magnetism: true,
      authorize: (stack) => {
        authorizations += 1;
        return stack;
      },
      insert: (stack) => inventory.add(stack),
      spawn: (stack) => spawned.push({ itemId: stack.itemId, count: stack.count }),
    });
    expect(authorizations).toBe(2);
    expect(inventory.count('cobblestone')).toBe(62 + 35 * 64 + 2);
    expect(inventory.count(ItemId.Diamond)).toBe(0);
    expect(spawned).toEqual([
      { itemId: 'cobblestone', count: 1 },
      { itemId: ItemId.Diamond, count: 5 },
    ]);
    expect(produced.get('cobblestone')).toBe(3);
    expect(produced.get(ItemId.Diamond)).toBe(5);
  });

  it('spawns everything when the tool is not magnetic and drops nothing when forbidden', () => {
    const inventory = new Inventory();
    const spawned: number[] = [];
    deliverHarvestStacks([createItemStack('dirt', 2)], {
      magnetism: false,
      authorize: (stack) => stack,
      insert: (stack) => inventory.add(stack),
      spawn: (stack) => spawned.push(stack.count),
    });
    expect(inventory.count('dirt')).toBe(0);
    expect(spawned).toEqual([2]);
    const blocked = deliverHarvestStacks([createItemStack('dirt', 2)], {
      magnetism: true,
      authorize: () => null,
      insert: (stack) => inventory.add(stack),
      spawn: () => { throw new Error('forbidden drop was spawned'); },
    });
    expect(blocked.size).toBe(0);
    expect(inventory.count('dirt')).toBe(0);
  });
});

describe('enchanting table recipe and transaction', () => {
  it('crafts one table from one mithrite ingot, five shards and five obsidian', () => {
    const grid = [
      createItemStack(ItemId.MithriteIngot),
      createItemStack(ItemId.EnchantmentShard, 5),
      createItemStack('obsidian', 5),
      null, null, null, null, null, null,
    ];
    const match = matchCraftingRecipe(grid, 3, 3);
    expect(match?.recipe.id).toBe('enchanting_table');
    expect(match?.output).toMatchObject({ itemId: 'enchanting_table', count: 1 });
    expect(match?.consumption.slice(0, 3)).toEqual([1, 5, 5]);
    expect(matchCraftingRecipe([
      createItemStack(ItemId.MithriteIngot),
      createItemStack(ItemId.EnchantmentShard, 4),
      createItemStack('obsidian', 5),
      null, null, null, null, null, null,
    ], 3, 3)?.recipe.id).not.toBe('enchanting_table');
    expect(getBlockDefinition(BlockId.EnchantingTable).drop).toMatchObject({ item: 'enchanting_table', count: 1 });
  });

  it('charges the fixed price once and refuses a second enchantment', () => {
    const inventory = new Inventory();
    pay(inventory, 20, 10);
    const state = {
      inventory,
      cursor: null,
      craftSlots: [sword()] as Array<ReturnType<typeof sword> | null>,
      window: { kind: 'enchanting-table' as const, x: 1, y: 2, z: 3 },
      gamemode: 'survival' as const,
    };
    const first = applyInventoryUiAction(state, {
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'sharpness',
      requestId: REQUEST,
      expectedInventoryRevision: 0,
    });
    expect(first.ok).toBe(true);
    expect(state.craftSlots[0]).toBeNull();
    expect(getItemEnchantment(state.craftSlots[1])).toBe('sharpness');
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(10);
    expect(countStorageItem(inventory, ItemId.EnchantmentFlower)).toBe(5);
    const again = applyInventoryUiAction(state, {
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'durability',
      requestId: '33333333-3333-4333-8333-333333333333',
      expectedInventoryRevision: 0,
    });
    expect(again.ok).toBe(false);
    expect(getItemEnchantment(state.craftSlots[1])).toBe('sharpness');
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(10);
    expect(enchantmentCost('sword', 'fire_aspect')).toEqual({ shards: 15, flowers: 7 });
  });

  it('does not spend resources for a spectator, a bad offer, or a closed window', () => {
    const inventory = new Inventory();
    pay(inventory, 15, 7);
    expect(applyEnchantmentToInput({
      inventory,
      inputStack: sword(),
      enchantmentId: 'sharpness',
      gamemode: 'spectator',
      windowKind: 'enchanting-table',
    }).reason).toBe('spectator');
    expect(applyEnchantmentToInput({
      inventory,
      inputStack: sword(),
      enchantmentId: 'efficiency',
      gamemode: 'creative',
      windowKind: 'enchanting-table',
    }).reason).toBe('offer');
    expect(applyEnchantmentToInput({
      inventory,
      inputStack: sword(),
      enchantmentId: 'sharpness',
      gamemode: 'creative',
      windowKind: 'inventory',
    }).reason).toBe('window');
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(15);
  });
});

describe('enchanting panel', () => {
  it('shows the three sword offers and marks only the missing resource', () => {
    const inventory = new Inventory();
    pay(inventory, 10, 2);
    const view = enchantPanelView({
      stack: sword(),
      inventory,
      selectedIndex: 1,
      gamemode: 'survival',
    });
    expect(view.offers.map((offer) => offer.id)).toEqual(['durability', 'sharpness', 'fire_aspect']);
    expect(view.selectedId).toBe('sharpness');
    expect(view.shardCost).toBe(10);
    expect(view.flowerCost).toBe(5);
    expect(view.shardsShort).toBe(false);
    expect(view.flowersShort).toBe(true);
    expect(view.canConfirm).toBe(false);
    expect(view.preview && getItemEnchantment(view.preview)).toBe('sharpness');
  });

  it('keeps an enchanted item visible and blocks another choice', () => {
    const inventory = new Inventory();
    pay(inventory, 30, 20);
    const view = enchantPanelView({
      stack: sword('sharpness'),
      inventory,
      selectedIndex: 2,
      gamemode: 'survival',
    });
    expect(view.alreadyEnchanted).toBe(true);
    expect(view.canConfirm).toBe(false);
    expect(view.message).toBe('Этот предмет уже зачарован');
    expect(view.selectedId).toBe('sharpness');
    expect(enchantPanelView({
      stack: createItemStack('dirt'),
      inventory,
      selectedIndex: 0,
      gamemode: 'survival',
    }).message).toBe('Этот предмет нельзя зачаровать');
  });
});

describe('enchantment transaction atomicity', () => {
  it('leaves the inventory unchanged when the enchanted stack cannot be built', () => {
    const inventory = new Inventory();
    pay(inventory, 10, 5);
    const broken = { itemId: ItemId.WoodenSword, count: 1, durability: 99999 } as ItemStack;
    const result = applyEnchantmentToInput({
      inventory,
      inputStack: broken,
      enchantmentId: 'sharpness',
      gamemode: 'survival',
      windowKind: 'enchanting-table',
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('rejected');
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(10);
    expect(countStorageItem(inventory, ItemId.EnchantmentFlower)).toBe(5);
  });
});

describe('enchant protocol', () => {
  it('accepts only an enchantment id plus the inventory request', () => {
    const parsed = parseClientMessage({
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'efficiency',
      requestId: REQUEST,
      expectedInventoryRevision: 4,
      count: 99,
    });
    expect(parsed).toMatchObject({
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'efficiency',
      requestId: REQUEST,
      expectedInventoryRevision: 4,
    });
    expect(parsed).not.toHaveProperty('count');
    expect(parseClientMessage({
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'made_up',
      requestId: REQUEST,
      expectedInventoryRevision: 1,
    })).toEqual({ error: 'inventory_action.enchantment invalid' });
  });
});

describe('enchanting output slot', () => {
  function table() {
    const inventory = new Inventory();
    return {
      inventory,
      cursor: null as ItemStack | null,
      craftSlots: [null, null] as Array<ItemStack | null>,
      window: { kind: 'enchanting-table' as 'enchanting-table' | 'crafting-table', x: 1, y: 2, z: 3 },
      gamemode: 'survival' as const,
    };
  }

  function click(state: ReturnType<typeof table>, key: string, extra: { shift?: boolean } = {}) {
    return applyInventoryUiAction(state, {
      type: 'inventory_action',
      action: 'click',
      key,
      button: 'left',
      shift: extra.shift === true,
    });
  }

  it('moves a successful enchant to the result and lets only that key take it', () => {
    const state = table();
    state.inventory.add(createItemStack(ItemId.EnchantmentShard, 20));
    state.inventory.add(createItemStack(ItemId.EnchantmentFlower, 10));
    state.craftSlots[0] = createItemStack(ItemId.IronPickaxe);
    expect(applyInventoryUiAction(state, {
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'efficiency',
      requestId: REQUEST,
      expectedInventoryRevision: 0,
    }).ok).toBe(true);
    expect(state.craftSlots[0]).toBeNull();
    expect(getItemEnchantment(state.craftSlots[1])).toBe('efficiency');

    expect(click(state, 'craft-1').ok).toBe(false);
    expect(getItemEnchantment(state.craftSlots[1])).toBe('efficiency');
    expect(applyInventoryUiAction(state, {
      type: 'inventory_action', action: 'drop_slot', key: 'craft-1', all: true,
    }).ok).toBe(false);
    expect(applyInventoryUiAction(state, {
      type: 'inventory_action', action: 'move_stack', sourceKey: 'craft-1', targetKey: 'inventory-0',
    }).ok).toBe(false);
    expect(applyInventoryUiAction(state, {
      type: 'inventory_action', action: 'split_stack', key: 'craft-1', count: 1,
    }).ok).toBe(false);
    expect(state.craftSlots[1]).not.toBeNull();

    state.cursor = createItemStack(ItemId.Stick, 1);
    expect(click(state, 'result').ok).toBe(false);
    expect(state.craftSlots[1]).not.toBeNull();
    state.cursor = null;
    expect(click(state, 'result').ok).toBe(true);
    expect(state.craftSlots[1]).toBeNull();
    expect(getItemEnchantment(state.cursor)).toBe('efficiency');
    expect(state.inventory.slots.filter((stack) => stack?.itemId === ItemId.IronPickaxe)).toHaveLength(0);
  });

  it('keeps the result when a shift-click does not fit and still crafts on a crafting table', () => {
    const state = table();
    state.craftSlots[1] = createItemStack(ItemId.DiamondChestplate, 1, { metadata: { enchantment: 'protection' } });
    for (let index = 0; index < 36; index += 1) state.inventory.setSlot(index, createItemStack('dirt', 64));
    expect(click(state, 'result', { shift: true }).ok).toBe(false);
    expect(getItemEnchantment(state.craftSlots[1])).toBe('protection');

    const crafting = table();
    crafting.window = { kind: 'crafting-table', x: 1, y: 2, z: 3 };
    crafting.craftSlots = Array.from({ length: 9 }, () => null);
    crafting.craftSlots[0] = createItemStack('oak_log', 1);
    const crafted = applyInventoryUiAction(crafting, {
      type: 'inventory_action', action: 'click', key: 'result', button: 'left',
    });
    expect(crafted.ok).toBe(true);
    expect(crafting.cursor?.itemId).toBe('oak_planks');
    expect(crafting.craftSlots[0]).toBeNull();
  });
});

describe('durability ratio when enchanting', () => {
  function baseOf(itemId: string): number {
    const definition = getItemDefinition(itemId);
    if (!('durability' in definition) || typeof definition.durability !== 'number') {
      throw new Error(`${itemId} has no durability`);
    }
    return definition.durability;
  }

  function enchant(itemId: string, enchantmentId: string, durability?: number) {
    const inventory = new Inventory();
    pay(inventory, 30, 20);
    const input = createItemStack(itemId, 1, durability === undefined ? {} : { durability });
    const result = applyEnchantmentToInput({
      inventory,
      inputStack: input,
      enchantmentId,
      gamemode: 'survival',
      windowKind: 'enchanting-table',
    });
    return { inventory, input, result };
  }

  it('keeps the 1.5 ratio for the published 100-point table', () => {
    const raised = Math.round(100 * 1.5);
    expect(raised).toBe(150);
    expect(scaleRemainingDurability(100, 100, raised)).toBe(150);
    expect(scaleRemainingDurability(75, 100, raised)).toBe(113);
    expect(scaleRemainingDurability(50, 100, raised)).toBe(75);
    expect(scaleRemainingDurability(20, 100, raised)).toBe(30);
    expect(scaleRemainingDurability(1, 100, raised)).toBe(2);
    expect(scaleRemainingDurability(1, 1000, 100)).toBe(1);
  });

  it('keeps a full item full, including an explicit maximum and several real bases', () => {
    for (const itemId of [
      ItemId.WoodenSword,
      ItemId.GoldenSword,
      ItemId.IronSword,
      ItemId.DiamondSword,
      ItemId.TitaniumShovel,
      ItemId.LeatherLeggings,
      ItemId.TitaniumLeggings,
    ]) {
      const base = baseOf(itemId);
      const raised = Math.round(base * 1.5);
      const omitted = enchant(itemId, 'durability');
      expect(omitted.result.ok, itemId).toBe(true);
      expect(omitted.result.stack?.durability, itemId).toBeUndefined();
      expect(effectiveMaxDurability(omitted.result.stack!), itemId).toBe(raised);

      const explicit = enchant(itemId, 'durability', base);
      expect(explicit.result.stack?.durability, itemId).toBe(raised);
      expect(explicit.result.stack?.durability, itemId).toBe(effectiveMaxDurability(explicit.result.stack!));
    }
  });

  it('scales damaged swords, tools, and armor, and still breaks only at zero', () => {
    const legs = enchant(ItemId.LeatherLeggings, 'durability', 50);
    expect(legs.result.stack?.durability).toBe(75);
    const worn = enchant(ItemId.TitaniumLeggings, 'durability', 20);
    const titaniumBase = baseOf(ItemId.TitaniumLeggings);
    const titaniumMax = Math.round(titaniumBase * 1.5);
    expect(worn.result.stack?.durability).toBe(scaleRemainingDurability(20, titaniumBase, titaniumMax));
    const almost = enchant(ItemId.IronSword, 'durability', 1);
    const ironBase = baseOf(ItemId.IronSword);
    const ironMax = Math.round(ironBase * 1.5);
    expect(almost.result.stack?.durability).toBe(scaleRemainingDurability(1, ironBase, ironMax));
    expect(almost.result.stack?.durability).toBeGreaterThanOrEqual(1);
    expect(damageItem(almost.result.stack!, almost.result.stack!.durability! - 1)?.durability).toBe(1);
    expect(damageItem(almost.result.stack!, almost.result.stack!.durability!)).toBeNull();

    const half = enchant(ItemId.WoodenSword, 'durability', Math.round(baseOf(ItemId.WoodenSword) / 2));
    const woodenBase = baseOf(ItemId.WoodenSword);
    expect(half.result.stack?.durability).toBe(scaleRemainingDurability(
      Math.round(woodenBase / 2),
      woodenBase,
      Math.round(woodenBase * 1.5),
    ));
  });

  it('does not change durability for any other enchantment', () => {
    const cases: Array<[string, string, number]> = [
      [ItemId.IronSword, 'sharpness', 40],
      [ItemId.IronSword, 'fire_aspect', 40],
      [ItemId.IronPickaxe, 'efficiency', 40],
      [ItemId.IronPickaxe, 'magnetism', 40],
      [ItemId.LeatherLeggings, 'protection', 40],
      [ItemId.LeatherLeggings, 'fireproofing', 40],
    ];
    for (const [itemId, enchantmentId, durability] of cases) {
      const { result } = enchant(itemId, enchantmentId, durability);
      expect(result.ok, `${itemId}:${enchantmentId}`).toBe(true);
      expect(result.stack?.durability, `${itemId}:${enchantmentId}`).toBe(durability);
    }
  });

  it('leaves durability and resources untouched when payment is short or the stack is rejected', () => {
    const inventory = new Inventory();
    inventory.add(createItemStack(ItemId.EnchantmentShard, 1));
    const input = createItemStack(ItemId.LeatherLeggings, 1, { durability: 20 });
    const short = applyEnchantmentToInput({
      inventory,
      inputStack: input,
      enchantmentId: 'durability',
      gamemode: 'survival',
      windowKind: 'enchanting-table',
    });
    expect(short.ok).toBe(false);
    expect(short.reason).toBe('resources');
    expect(input.durability).toBe(20);
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(1);
    expect(countStorageItem(inventory, ItemId.EnchantmentFlower)).toBe(0);

    pay(inventory, 30, 20);
    const beforeShards = countStorageItem(inventory, ItemId.EnchantmentShard);
    const beforeFlowers = countStorageItem(inventory, ItemId.EnchantmentFlower);
    const broken = { itemId: ItemId.WoodenSword, count: 1, durability: Number.NaN } as ItemStack;
    const rejected = applyEnchantmentToInput({
      inventory,
      inputStack: broken,
      enchantmentId: 'durability',
      gamemode: 'survival',
      windowKind: 'enchanting-table',
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.reason).toBe('rejected');
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(beforeShards);
    expect(countStorageItem(inventory, ItemId.EnchantmentFlower)).toBe(beforeFlowers);
  });

  it('scales once through the inventory action and ignores the same request', () => {
    const inventory = new Inventory();
    pay(inventory, 5, 3);
    const state = {
      inventory,
      cursor: null as ItemStack | null,
      craftSlots: [createItemStack(ItemId.LeatherLeggings, 1, { durability: 50 }), null] as Array<ItemStack | null>,
      window: { kind: 'enchanting-table' as const, x: 1, y: 2, z: 3 },
      gamemode: 'survival' as const,
    };
    const message = {
      type: 'inventory_action' as const,
      action: 'enchant' as const,
      enchantment: 'durability',
      requestId: '99999999-9999-4999-8999-999999999999',
      expectedInventoryRevision: 0,
    };
    expect(applyInventoryUiAction(state, message).ok).toBe(true);
    expect(state.craftSlots[1]?.durability).toBe(75);
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(0);
    expect(applyInventoryUiAction(state, message).ok).toBe(false);
    expect(state.craftSlots[1]?.durability).toBe(75);
    expect(countStorageItem(inventory, ItemId.EnchantmentShard)).toBe(0);
    const saved = parseSerializedItemStack(state.craftSlots[1]);
    expect(saved?.durability).toBe(75);
    expect(effectiveMaxDurability(saved!)).toBe(Math.round(baseOf(ItemId.LeatherLeggings) * 1.5));
  });
});
