import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseClientMessage } from '../../shared/protocol';
import { loadServerConfig } from '../../server/config';
import { WorldInstance } from '../../server/WorldInstance';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { createItemStack, Inventory } from '../../src/inventory';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-craft-'));
}

function testConfig(dataDir: string) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1',
      PORT: '0',
      WORLD: 'anarchy',
      WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8',
      CHUNK_VIEW_RADIUS: '1',
      TICK_RATE: '20',
      PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
  };
}

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

describe('craft_recipe protocol and authority', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('accepts recipeId-only craft_recipe and drops forged extra fields', () => {
    expect(parseClientMessage({
      type: 'inventory_action',
      action: 'craft_recipe',
      recipeId: 'oak_planks_from_log',
      count: 64,
      slot: 3,
      inventory: { slots: [] },
      result: { itemId: 'diamond', count: 64 },
      requestId: '11111111-1111-4111-8111-111111111111',
      expectedInventoryRevision: 0,
    })).toEqual({
      type: 'inventory_action',
      action: 'craft_recipe',
      recipeId: 'oak_planks_from_log',
      requestId: '11111111-1111-4111-8111-111111111111',
      expectedInventoryRevision: 0,
    });
    expect(parseClientMessage({
      type: 'inventory_action',
      action: 'craft_recipe',
    })).toEqual({ error: 'inventory_action.recipeId invalid' });
    expect(parseClientMessage({
      type: 'inventory_action',
      action: 'recipe',
      recipeId: 'crafting_table',
      requestId: '11111111-1111-4111-8111-111111111111',
      expectedInventoryRevision: 0,
    })).toMatchObject({ type: 'inventory_action', action: 'recipe', recipeId: 'crafting_table' });
  });

  it('crafts one recipe on the server and updates availability after each craft', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ sink, name: 'Crafter' });
    if ('error' in joined) throw new Error(joined.error);
    joined.player.inventory.clear();
    joined.player.inventory.addItem('oak_log', 2);
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'craft_recipe',
      recipeId: 'oak_planks_from_log',
    });
    expect(joined.player.inventory.count('oak_planks')).toBe(4);
    expect(joined.player.inventory.count('oak_log')).toBe(1);
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'craft_recipe',
      recipeId: 'oak_planks_from_log',
    });
    expect(joined.player.inventory.count('oak_planks')).toBe(8);
    expect(joined.player.inventory.count('oak_log')).toBe(0);
    const before = joined.player.inventory.serialize();
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'craft_recipe',
      recipeId: 'oak_planks_from_log',
    });
    expect(joined.player.inventory.serialize()).toEqual(before);
  });

  it('debits a table TNT craft exactly once and rejects another without resources', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const joined = world.join({ sink: new MemorySink(), name: 'Table' });
    if ('error' in joined) throw new Error(joined.error);
    const { player } = joined;
    player.window = { kind: 'crafting-table' };
    player.craftSlots = Array.from({ length: 9 }, () => null);
    const inv = player.inventory;
    inv.clear();
    inv.addItem('sand', 5);
    inv.addItem('gunpowder', 5);
    inv.addItem('redstone_dust', 9);
    const craft = () => world.applyInventoryAction(player, {
      type: 'inventory_action', action: 'craft_recipe', recipeId: 'tnt',
    });
    const short = inv.serialize();
    craft();
    expect(inv.serialize()).toEqual(short);
    inv.addItem('redstone_dust', 1);
    craft();
    expect(inv.count('tnt')).toBe(1);
    for (const id of ['sand', 'gunpowder', 'redstone_dust']) expect(inv.count(id)).toBe(0);
    const done = inv.serialize();
    craft();
    expect(inv.serialize()).toEqual(done);
  });

  it('uses the catalog costs for clay and brick blocks without a second payout', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const joined = world.join({ sink: new MemorySink(), name: 'Builder' });
    if ('error' in joined) throw new Error(joined.error);
    const { player } = joined;
    const inv = player.inventory;
    inv.clear();
    inv.addItem('clay_ball', 6);
    inv.addItem('cobblestone', 4);
    for (const recipeId of ['clay', 'clay', 'bricks', 'bricks']) {
      world.applyInventoryAction(player, { type: 'inventory_action', action: 'craft_recipe', recipeId });
    }
    expect(inv.count('bricks')).toBe(4);
    expect(inv.count('clay')).toBe(1);
    expect(inv.count('clay_ball') + inv.count('cobblestone')).toBe(0);
  });

  it('rejects the old diamond recipe and charges exactly one table per request', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const joined = world.join({ sink: new MemorySink(), name: 'Enchanter' });
    if ('error' in joined) throw new Error(joined.error);
    const { inventory } = joined.player;
    inventory.clear();
    inventory.addItem('diamond', 2);
    inventory.addItem('obsidian', 5);
    inventory.addItem('enchantment_shard', 5);
    const craft = () => world.applyInventoryAction(joined.player, {
      type: 'inventory_action', action: 'craft_recipe', recipeId: 'enchanting_table',
    });
    const before = inventory.serialize();
    craft();
    expect(inventory.serialize()).toEqual(before);

    inventory.addItem('mithrite_ingot', 1);
    craft();
    expect(inventory.count('enchanting_table')).toBe(1);
    expect(inventory.count('diamond')).toBe(2);
    for (const id of ['mithrite_ingot', 'obsidian', 'enchantment_shard']) {
      expect(inventory.count(id)).toBe(0);
    }
    craft();
    expect(inventory.count('enchanting_table')).toBe(1);
  });

  it('does not consume ingredients when the result cannot fully fit', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ sink, name: 'Full' });
    if ('error' in joined) throw new Error(joined.error);
    joined.player.inventory.clear();
    for (let slot = 0; slot < Inventory.SLOT_COUNT; slot += 1) {
      joined.player.inventory.setSlot(slot, createItemStack('dirt', 64));
    }
    joined.player.inventory.setSlot({ section: 'offhand' }, createItemStack('oak_log', 1));
    const before = joined.player.inventory.serialize();
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'craft_recipe',
      recipeId: 'oak_planks_from_log',
    });
    expect(joined.player.inventory.serialize()).toEqual(before);
  });
});
