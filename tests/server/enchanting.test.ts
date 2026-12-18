import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { effectiveMaxDurability } from '../../src/enchanting/durability';
import { getItemEnchantment } from '../../src/enchanting/metadata';
import { countStorageItem } from '../../src/enchanting/transaction';
import { createItemStack } from '../../src/inventory';
import { ItemId } from '../../src/items';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';

const REQUEST = '22222222-2222-4222-8222-222222222222';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-enchant-'));
}

function testConfig(dataDir: string) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: false,
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

describe('server enchanting table', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot() {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const joined = world.join({ sink: new MemorySink(), name: 'Enchanter' });
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    player.controller.teleport([20.5, 80, 20.5]);
    player.gamemode = 'survival';
    player.inventory.clear();
    world.world.setBlock(20, 80, 19, BlockId.EnchantingTable);
    world.world.setBlock(20, 79, 19, BlockId.Stone);
    player.window = { kind: 'enchanting-table', x: 20, y: 80, z: 19 };
    return { world, player, dir };
  }

  function enchant(world: WorldInstance, player: ServerPlayer, enchantment: string, requestId = REQUEST) {
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'enchant',
      enchantment,
      requestId,
      expectedInventoryRevision: player.inventoryRevision,
    });
  }

  it('checks the table in the player dimension, even at matching coordinates', async () => {
    const { world, player } = await boot();
    player.dimension = 'nether';
    player.craftSlots = [createItemStack(ItemId.IronSword), null];
    player.inventory.addItem(ItemId.EnchantmentShard, 10);
    player.inventory.addItem(ItemId.EnchantmentFlower, 5);
    enchant(world, player, 'sharpness');
    expect(player.window.kind).toBe('inventory');
    expect(player.inventory.count(ItemId.IronSword)).toBe(1);
    expect(player.inventory.count(ItemId.EnchantmentShard)).toBe(10);

    world.world.setBlock(20, 80, 19, BlockId.Air);
    world.netherWorld.setBlock(20, 80, 19, BlockId.EnchantingTable);
    world.applyInventoryAction(player, {
      type: 'inventory_action', action: 'open', kind: 'enchanting-table', x: 20, y: 80, z: 19,
    });
    expect(player.window.kind).toBe('enchanting-table');
    world.tick();
    expect(player.window.kind).toBe('enchanting-table');
  });

  it('enchants the input once and ignores a repeated request', () => {
    return boot().then(({ world, player }) => {
      player.craftSlots = [createItemStack(ItemId.IronSword)];
      player.inventory.add(createItemStack(ItemId.EnchantmentShard, 20));
      player.inventory.add(createItemStack(ItemId.EnchantmentFlower, 10));
      const revision = player.inventoryRevision;
      const message = {
        type: 'inventory_action' as const,
        action: 'enchant' as const,
        enchantment: 'sharpness',
        requestId: REQUEST,
        expectedInventoryRevision: revision,
      };
      world.applyInventoryAction(player, message);
      world.applyInventoryAction(player, message);
      expect(player.craftSlots[0]).toBeNull();
      expect(getItemEnchantment(player.craftSlots[1])).toBe('sharpness');
      expect(countStorageItem(player.inventory, ItemId.EnchantmentShard)).toBe(10);
      expect(countStorageItem(player.inventory, ItemId.EnchantmentFlower)).toBe(5);
      enchant(world, player, 'durability', '33333333-3333-4333-8333-333333333333');
      expect(player.craftSlots[0]).toBeNull();
      expect(getItemEnchantment(player.craftSlots[1])).toBe('sharpness');
      expect(countStorageItem(player.inventory, ItemId.EnchantmentShard)).toBe(10);
    });
  });

  it('pulls a magnetism break into the inventory', async () => {
    const { world, player } = await boot();
    player.window = { kind: 'inventory' };
    player.inventory.setSlot(0, createItemStack(ItemId.WoodenPickaxe, 1, { metadata: { enchantment: 'magnetism' } }));
    player.selectedSlot = 0;
    const eye = player.controller.eyePosition();
    const x = Math.floor(eye.x);
    const y = Math.floor(eye.y);
    const z = Math.floor(eye.z) - 1;
    world.world.setBlock(x, y, z, BlockId.Stone);
    player.miningTarget = { x, y, z, blockId: BlockId.Stone };
    player.miningProgress = 1;
    const result = world.tryBreak(player, x, y, z);
    expect(result.ok).toBe(true);
    expect(player.inventory.count('cobblestone')).toBe(1);
  });

  it('leaves a plain pickaxe break on the ground', async () => {
    const { world, player } = await boot();
    player.window = { kind: 'inventory' };
    player.inventory.setSlot(0, createItemStack(ItemId.WoodenPickaxe));
    player.selectedSlot = 0;
    const eye = player.controller.eyePosition();
    const x = Math.floor(eye.x);
    const y = Math.floor(eye.y);
    const z = Math.floor(eye.z) - 1;
    world.world.setBlock(x, y, z, BlockId.Stone);
    player.miningTarget = { x, y, z, blockId: BlockId.Stone };
    player.miningProgress = 1;
    expect(world.tryBreak(player, x, y, z).ok).toBe(true);
    expect(player.inventory.count('cobblestone')).toBe(0);
  });

  it('returns the input when the table is broken', async () => {
    const { world, player } = await boot();
    player.craftSlots = [createItemStack(ItemId.StoneSword)];
    world.world.setBlock(20, 80, 19, BlockId.Air);
    world.tick();
    expect(player.window.kind).toBe('inventory');
    expect(player.inventory.slots.some((stack) => stack?.itemId === ItemId.StoneSword)).toBe(true);
    expect(player.craftSlots.every((stack) => stack === null)).toBe(true);
  });

  it('keeps the input and cursor once across disconnect and a later save', async () => {
    const { world, player, dir } = await boot();
    const sword = createItemStack(ItemId.DiamondSword, 1, {
      metadata: { enchantment: 'sharpness', itemInstanceId: 'sword-keep' },
    });
    player.window = { kind: 'enchanting-table', x: 20, y: 80, z: 19 };
    player.craftSlots = [sword];
    player.cursor = createItemStack(ItemId.EnchantmentShard, 4);
    const token = player.sessionToken;
    world.disconnect(player.id);
    const resumed = world.join({ sink: new MemorySink(), name: 'Enchanter', sessionToken: token });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.inventory.slots.filter((stack) => stack?.metadata && 'itemInstanceId' in (stack.metadata as object) && (stack.metadata as { itemInstanceId?: string }).itemInstanceId === 'sword-keep')).toHaveLength(1);
    expect(getItemEnchantment(resumed.player.inventory.slots.find((stack) => stack?.itemId === ItemId.DiamondSword) ?? null)).toBe('sharpness');
    expect(resumed.player.craftSlots.every((stack) => stack === null)).toBe(true);
    expect(resumed.player.heldReturns).toEqual([]);
    expect(resumed.player.cursor).toMatchObject({ itemId: ItemId.EnchantmentShard, count: 4 });
    expect(resumed.player.window.kind).toBe('inventory');

    resumed.player.window = { kind: 'enchanting-table', x: 20, y: 80, z: 19 };
    resumed.player.craftSlots = [createItemStack(ItemId.IronSword, 1, { metadata: { enchantment: 'durability' } })];
    await world.save();
    const index = worlds.indexOf(world);
    await world.stop();
    if (index >= 0) worlds.splice(index, 1);
    const reloaded = new WorldInstance(testConfig(dir));
    worlds.push(reloaded);
    await reloaded.initialize();
    const loaded = reloaded.join({ sink: new MemorySink(), name: 'Enchanter', sessionToken: token });
    if ('error' in loaded) throw new Error(loaded.error);
    const swords = loaded.player.inventory.slots.filter((stack) => stack?.itemId === ItemId.IronSword || stack?.itemId === ItemId.DiamondSword);
    expect(swords).toHaveLength(2);
    expect(getItemEnchantment(swords.find((stack) => stack?.itemId === ItemId.IronSword) ?? null)).toBe('durability');
    expect(loaded.player.craftSlots.every((stack) => stack === null)).toBe(true);
    expect(loaded.player.heldReturns.filter((stack) => stack.itemId === ItemId.IronSword)).toEqual([]);
  });

  it('parks the input in heldReturns when the inventory is full', async () => {
    const { world, player } = await boot();
    for (let index = 0; index < 36; index += 1) {
      player.inventory.setSlot(index, createItemStack('dirt', 64));
    }
    player.window = { kind: 'enchanting-table', x: 20, y: 80, z: 19 };
    player.craftSlots = [createItemStack(ItemId.DiamondSword, 1, { metadata: { enchantment: 'fire_aspect' } })];
    const token = player.sessionToken;
    world.disconnect(player.id);
    const resumed = world.join({ sink: new MemorySink(), name: 'Enchanter', sessionToken: token });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.inventory.count(ItemId.DiamondSword)).toBe(0);
    expect(resumed.player.heldReturns.filter((stack) => stack.itemId === ItemId.DiamondSword)).toHaveLength(1);
    expect(getItemEnchantment(resumed.player.heldReturns[0] ?? null)).toBe('fire_aspect');
    expect(resumed.player.craftSlots.every((stack) => stack === null)).toBe(true);
  });

  it('returns the input when the window closes or another container opens', async () => {
    const { world, player } = await boot();
    player.craftSlots = [createItemStack(ItemId.StoneSword, 1, { metadata: { enchantment: 'sharpness' } })];
    world.applyInventoryAction(player, { type: 'inventory_action', action: 'close' });
    expect(player.inventory.slots.filter((stack) => stack?.itemId === ItemId.StoneSword)).toHaveLength(1);
    expect(getItemEnchantment(player.inventory.slots.find((stack) => stack?.itemId === ItemId.StoneSword) ?? null)).toBe('sharpness');
    expect(player.craftSlots.every((stack) => stack === null)).toBe(true);

    player.window = { kind: 'enchanting-table', x: 20, y: 80, z: 19 };
    player.craftSlots = [createItemStack(ItemId.IronSword)];
    world.world.setBlock(21, 80, 19, BlockId.Chest);
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'open',
      kind: 'chest',
      x: 21,
      y: 80,
      z: 19,
    });
    expect(player.window.kind).toBe('chest');
    expect(player.inventory.slots.filter((stack) => stack?.itemId === ItemId.IronSword)).toHaveLength(1);
    expect(player.craftSlots.every((stack) => stack === null)).toBe(true);
  });

  it('refuses an enchant from too far away or with a stale revision', async () => {
    const { world, player } = await boot();
    player.inventory.add(createItemStack(ItemId.EnchantmentShard, 20));
    player.inventory.add(createItemStack(ItemId.EnchantmentFlower, 10));
    player.craftSlots = [createItemStack(ItemId.IronSword)];
    const revision = player.inventoryRevision;
    player.controller.teleport([80.5, 80, 80.5]);
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'sharpness',
      requestId: '44444444-4444-4444-8444-444444444444',
      expectedInventoryRevision: player.inventoryRevision,
    });
    expect(getItemEnchantment(player.craftSlots[0] ?? null)).toBeUndefined();
    expect(player.inventory.count(ItemId.EnchantmentShard)).toBe(20);
    player.controller.teleport([20.5, 80, 20.5]);
    player.inventory.setSlot(8, createItemStack('dirt', 1));
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'enchant',
      enchantment: 'sharpness',
      requestId: '55555555-5555-4555-8555-555555555555',
      expectedInventoryRevision: revision,
    });
    expect(getItemEnchantment(player.craftSlots[0] ?? null)).toBeUndefined();
    expect(player.inventory.count(ItemId.EnchantmentShard)).toBe(20);
  });

  it('publishes enchantment flags for each worn armor piece', async () => {
    const { world, player } = await boot();
    const other = world.join({ sink: new MemorySink(), name: 'Watcher' });
    if ('error' in other) throw new Error(other.error);
    player.inventory.setSlot({ section: 'armor', slot: 'head' }, createItemStack(ItemId.DiamondHelmet));
    player.inventory.setSlot({ section: 'armor', slot: 'chest' }, createItemStack(ItemId.DiamondChestplate, 1, {
      metadata: { enchantment: 'protection' },
    }));
    player.inventory.setSlot({ section: 'armor', slot: 'legs' }, createItemStack(ItemId.DiamondLeggings, 1, {
      metadata: { enchantment: 'fireproofing' },
    }));
    player.inventory.setSlot({ section: 'armor', slot: 'feet' }, createItemStack(ItemId.DiamondBoots));
    const seen = player.remoteInfo();
    expect(seen.presentation?.armor?.enchanted).toEqual({
      head: false,
      chest: true,
      legs: true,
      feet: false,
    });
    expect(seen.equipment?.enchanted).toEqual({
      head: false,
      chest: true,
      legs: true,
      feet: false,
    });
    expect(seen.equipment?.chest).toBe(ItemId.DiamondChestplate);
    player.inventory.setSlot({ section: 'armor', slot: 'chest' }, createItemStack(ItemId.DiamondChestplate));
    expect(player.remoteInfo().equipment?.enchanted?.chest).toBe(false);
    expect(player.remoteInfo().presentation?.armor?.enchanted?.chest).toBe(false);
    player.inventory.setSlot({ section: 'armor', slot: 'chest' }, null);
    expect(player.remoteInfo().equipment?.chest).toBeNull();
    expect(player.remoteInfo().presentation?.armor?.enchanted?.chest).toBe(false);
  });

  it('gives the result only through the result key and returns both slots once', async () => {
    const { world, player } = await boot();
    player.inventory.add(createItemStack(ItemId.EnchantmentShard, 20));
    player.inventory.add(createItemStack(ItemId.EnchantmentFlower, 10));
    player.craftSlots = [createItemStack(ItemId.IronSword), null];
    const revision = player.inventoryRevision;
    enchant(world, player, 'sharpness');
    expect(player.craftSlots[0]).toBeNull();
    expect(getItemEnchantment(player.craftSlots[1])).toBe('sharpness');
    const take = {
      type: 'inventory_action' as const,
      action: 'click' as const,
      key: 'result',
      button: 'left' as const,
      requestId: '66666666-6666-4666-8666-666666666666',
      expectedInventoryRevision: player.inventoryRevision,
    };
    world.applyInventoryAction(player, take);
    world.applyInventoryAction(player, take);
    expect(getItemEnchantment(player.cursor)).toBe('sharpness');
    expect(player.craftSlots[1]).toBeNull();
    expect(player.inventory.slots.filter((stack) => stack?.itemId === ItemId.IronSword)).toHaveLength(0);
    expect(countStorageItem(player.inventory, ItemId.EnchantmentShard)).toBe(10);

    player.cursor = null;
    player.craftSlots = [
      createItemStack(ItemId.StoneSword),
      createItemStack(ItemId.IronSword, 1, { metadata: { enchantment: 'sharpness' } }),
    ];
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'click',
      key: 'craft-1',
      button: 'left',
      requestId: '77777777-7777-4777-8777-777777777777',
      expectedInventoryRevision: player.inventoryRevision,
    });
    expect(player.cursor).toBeNull();
    expect(getItemEnchantment(player.craftSlots[1])).toBe('sharpness');
    player.controller.teleport([80.5, 80, 80.5]);
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'click',
      key: 'result',
      button: 'left',
      requestId: '88888888-8888-4888-8888-888888888888',
      expectedInventoryRevision: player.inventoryRevision,
    });
    expect(getItemEnchantment(player.craftSlots[1])).toBe('sharpness');
    expect(player.cursor).toBeNull();
    player.controller.teleport([20.5, 80, 20.5]);
    world.applyInventoryAction(player, { type: 'inventory_action', action: 'close' });
    const returned = player.inventory.slots.filter((stack) => stack?.itemId === ItemId.IronSword || stack?.itemId === ItemId.StoneSword);
    expect(returned).toHaveLength(2);
    expect(player.craftSlots.every((stack) => stack === null)).toBe(true);
    expect(revision).toBeGreaterThanOrEqual(0);
  });

  it('keeps scaled leggings durability across replay, disconnect, and reload', async () => {
    const { world, player, dir } = await boot();
    player.craftSlots = [createItemStack(ItemId.LeatherLeggings, 1, { durability: 50 })];
    player.inventory.add(createItemStack(ItemId.EnchantmentShard, 5));
    player.inventory.add(createItemStack(ItemId.EnchantmentFlower, 3));
    const requestId = '99999999-9999-4999-8999-999999999999';
    enchant(world, player, 'durability', requestId);
    enchant(world, player, 'durability', requestId);
    expect(player.craftSlots[1]?.durability).toBe(75);
    expect(countStorageItem(player.inventory, ItemId.EnchantmentShard)).toBe(0);
    expect(countStorageItem(player.inventory, ItemId.EnchantmentFlower)).toBe(0);
    const token = player.sessionToken;
    world.disconnect(player.id);
    const resumed = world.join({ sink: new MemorySink(), name: 'Enchanter', sessionToken: token });
    if ('error' in resumed) throw new Error(resumed.error);
    const carried = resumed.player.inventory.slots.find((stack) => stack?.itemId === ItemId.LeatherLeggings);
    expect(carried?.durability).toBe(75);
    expect(getItemEnchantment(carried)).toBe('durability');
    await world.save();
    const index = worlds.indexOf(world);
    await world.stop();
    if (index >= 0) worlds.splice(index, 1);
    const reloaded = new WorldInstance(testConfig(dir));
    worlds.push(reloaded);
    await reloaded.initialize();
    const loaded = reloaded.join({ sink: new MemorySink(), name: 'Enchanter', sessionToken: token });
    if ('error' in loaded) throw new Error(loaded.error);
    const restored = loaded.player.inventory.slots.find((stack) => stack?.itemId === ItemId.LeatherLeggings);
    expect(restored?.durability).toBe(75);
    expect(effectiveMaxDurability(restored!)).toBe(113);
  });
});
