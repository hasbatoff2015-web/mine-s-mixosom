import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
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
    return { world, player };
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
      expect(getItemEnchantment(player.craftSlots[0])).toBe('sharpness');
      expect(countStorageItem(player.inventory, ItemId.EnchantmentShard)).toBe(10);
      expect(countStorageItem(player.inventory, ItemId.EnchantmentFlower)).toBe(5);
      enchant(world, player, 'durability', '33333333-3333-4333-8333-333333333333');
      expect(getItemEnchantment(player.craftSlots[0])).toBe('sharpness');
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
});
