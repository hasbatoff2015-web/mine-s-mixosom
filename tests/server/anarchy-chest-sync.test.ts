import { colors } from '../../src/blocks/decor';
import { getBlockByKey } from '../../src/blocks';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { PLAYER_EYE_HEIGHT } from '../../src/core/constants';
import { Inventory, createItemStack } from '../../src/inventory';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ServerPlayer } from '../../server/WorldInstance';
import { applyAuthoritativeContainerSlots } from '../../src/net/onlineContainerSync';
import { VoxelWorld } from '../../src/world/World';
import type { ServerInventoryMessage } from '../../shared/protocol';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-chest-sync-'));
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

function lookAngles(
  from: { x: number; y: number; z: number },
  x: number,
  y: number,
  z: number,
): { yaw: number; pitch: number } {
  const dx = x + 0.5 - from.x;
  const dy = y + 0.5 - (from.y + PLAYER_EYE_HEIGHT);
  const dz = z + 0.5 - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

function isInventoryMessage(payload: unknown): payload is ServerInventoryMessage {
  return Boolean(payload && typeof payload === 'object' && (payload as { type?: string }).type === 'inventory');
}

function inventoryMessages(sink: MemorySink): ServerInventoryMessage[] {
  return sink.payloads.filter(isInventoryMessage);
}

function lastInventory(sink: MemorySink): ServerInventoryMessage | undefined {
  const messages = inventoryMessages(sink);
  return messages[messages.length - 1];
}

function windowSlot(message: ServerInventoryMessage | undefined, index: number): { itemId?: string; count?: number } | null {
  const slots = message?.window?.slots;
  if (!Array.isArray(slots)) return null;
  const slot = slots[index];
  if (!slot || typeof slot !== 'object') return null;
  return slot as { itemId?: string; count?: number };
}

describe('Anarchy online chest sync', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function bootWorld(): Promise<WorldInstance> {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    return world;
  }

  function join(world: WorldInstance, name = 'Sim') {
    const sink = new MemorySink();
    const result = world.join({ sink, name });
    if ('error' in result) return result;
    return { ...result, sink };
  }

  function placeChest(world: WorldInstance, player: ServerPlayer, block=BlockId.Chest): { x: number; y: number; z: number } {
    world.setGameMode(player, 'creative');
    const x = Math.floor(player.controller.position.x) + 1;
    const y = Math.floor(player.controller.position.y);
    const z = Math.floor(player.controller.position.z) + 1;
    world.world.setBlock(x, y, z, BlockId.Air);
    const look = lookAngles(player.controller.position, x, y, z);
    player.controller.yaw = look.yaw;
    player.controller.pitch = look.pitch;
    expect(world.tryPlace(player, x, y, z, block)).toEqual({ ok: true });
    return { x, y, z };
  }

  function openChest(world: WorldInstance, player: ServerPlayer, x: number, y: number, z: number): void {
    world.applyInventoryAction(player, {
      type: 'inventory_action',
      action: 'open',
      kind: 'chest',
      x,
      y,
      z,
    });
  }

  it.each([BlockId.Chest,BlockId.Barrel])('put syncs block %i for the actor and a second viewer', async (block) => {
    const world = await bootWorld();
    const a = join(world, 'A');
    const b = join(world, 'B');
    if ('error' in a || 'error' in b) throw new Error('join failed');
    const { x, y, z } = placeChest(world, a.player, block);
    b.player.controller.teleport([a.player.controller.position.x, a.player.controller.position.y, a.player.controller.position.z]);
    openChest(world, a.player, x, y, z);
    openChest(world, b.player, x, y, z);
    a.player.inventory.clear();
    a.player.inventory.addItem('diamond', 1);
    world.applyInventoryAction(a.player, { type: 'inventory_action', action: 'click', key: 'inventory-0', button: 'left' });
    world.applyInventoryAction(a.player, { type: 'inventory_action', action: 'click', key: 'container-0', button: 'left' });

    expect(world.world.getChest(x, y, z).slots[0]?.itemId).toBe('diamond');
    expect(a.player.inventory.has('diamond', 1)).toBe(false);
    expect(windowSlot(lastInventory(a.sink), 0)?.itemId).toBe('diamond');
    expect(windowSlot(lastInventory(b.sink), 0)?.itemId).toBe('diamond');
    expect(lastInventory(a.sink)?.inventory).toBeTruthy();
    expect(lastInventory(b.sink)?.window?.kind).toBe('chest');

    const clientWorld = new VoxelWorld('viewer-gui');
    const openGuiChest = clientWorld.getChest(x, y, z);
    applyAuthoritativeContainerSlots(clientWorld, lastInventory(b.sink)?.window);
    expect(openGuiChest.slots[0]?.itemId).toBe('diamond');
  });

  it('serializes competing seat and rack actions and validates wool recipes on two clients', async () => {
    const world = await bootWorld();
    const a = join(world, 'First'),
      b = join(world, 'Second');
    if ('error' in a || 'error' in b) throw Error('join failed');
    const x = 8,
      y = 110,
      z = 8;
    const aim = (p: ServerPlayer, tx: number) => {
      p.controller.teleport([tx + 0.5, y, z + 2.5]);
      p.controller.yaw = 0;
      p.controller.pitch = Math.atan2(0.45 - PLAYER_EYE_HEIGHT, 2);
    };
    for (const tx of [x, x + 1]) {
      world.world.setBlock(tx, y - 1, z, BlockId.Stone);
      world.world.setBlock(tx, y, z, getBlockByKey('oak_bench')!.id);
      world.world.setBlockState(tx, y, z, { facing: 'south' });
    }
    for (const p of [a.player, b.player]) {
      p.inventory.clear();
      aim(p, x);
    }
    expect(world.interact(a.player)).toEqual({ ok: true });
    expect(a.player.restingBed?.x).toBe(x);
    expect(world.interact(b.player)).toMatchObject({ ok: false, reason: 'occupied' });
    aim(b.player, x + 1);
    expect(world.interact(b.player).ok).toBe(true);
    expect(b.player.restingBed?.x).toBe(x + 1);
    world.world.setBlock(x, y, z, BlockId.Air);
    world.world.setBlock(x + 1, y, z, BlockId.Air);
    world.tick();
    expect(a.player.restingBed).toBeUndefined();
    expect(b.player.restingBed).toBeUndefined();
    world.world.setBlock(x, y, z - 1, BlockId.Stone);
    world.world.setBlock(x, y, z, BlockId.ToolRack);
    world.world.setBlockState(x, y, z, { facing: 'south' });
    for (const p of [a.player, b.player]) aim(p, x);
    a.player.inventory.setSlot(0, createItemStack('diamond_sword'));
    expect(world.interact(a.player).ok).toBe(true);
    expect(world.world.getChest(x, y, z).slots[0]?.itemId).toBe('diamond_sword');
    world.interact(b.player);
    world.interact(a.player);
    expect(a.player.inventory.count('diamond_sword') + b.player.inventory.count('diamond_sword')).toBe(1);
    expect(world.world.getChest(x, y, z).slots[0]).toBeNull();
    for (const color of colors.slice(1)) {
      const p = a.player;
      p.inventory.clear();
      p.inventory.addItem('white_wool', 1);
      p.inventory.addItem('cactus', 1);
      const recipeId = color + '_wool';
      world.applyInventoryAction(p, { type: 'inventory_action', action: 'craft_recipe', recipeId });
      expect(p.inventory.count(recipeId)).toBe(1);
      expect(p.inventory.count('white_wool') + p.inventory.count('cactus')).toBe(0);
    }
  }, 60000);
  it('take updates open window.slots for both clients and the actor inventory', async () => {
    const world = await bootWorld();
    const a = join(world, 'A');
    const b = join(world, 'B');
    if ('error' in a || 'error' in b) throw new Error('join failed');
    const { x, y, z } = placeChest(world, a.player);
    b.player.controller.teleport([a.player.controller.position.x, a.player.controller.position.y, a.player.controller.position.z]);
    world.world.getChest(x, y, z).slots[0] = createItemStack('diamond', 1);
    openChest(world, a.player, x, y, z);
    openChest(world, b.player, x, y, z);
    a.player.inventory.clear();
    world.applyInventoryAction(a.player, { type: 'inventory_action', action: 'click', key: 'container-0', button: 'left' });
    world.applyInventoryAction(a.player, { type: 'inventory_action', action: 'click', key: 'inventory-0', button: 'left' });

    expect(world.world.getChest(x, y, z).slots[0]).toBeNull();
    expect(a.player.inventory.has('diamond', 1)).toBe(true);
    expect(windowSlot(lastInventory(a.sink), 0)).toBeNull();
    expect(windowSlot(lastInventory(b.sink), 0)).toBeNull();
  });

  it('reopen snapshot matches the mutated chest', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const { x, y, z } = placeChest(world, joined.player);
    openChest(world, joined.player, x, y, z);
    joined.player.inventory.clear();
    joined.player.inventory.addItem('gold_ingot', 1);
    world.applyInventoryAction(joined.player, { type: 'inventory_action', action: 'click', key: 'inventory-0', button: 'left' });
    world.applyInventoryAction(joined.player, { type: 'inventory_action', action: 'click', key: 'container-0', button: 'left' });
    world.applyInventoryAction(joined.player, { type: 'inventory_action', action: 'close' });
    openChest(world, joined.player, x, y, z);
    expect(windowSlot(lastInventory(joined.sink), 0)?.itemId).toBe('gold_ingot');
    expect(world.world.getChest(x, y, z).slots[0]?.itemId).toBe('gold_ingot');
  });

  it('grants each trophy to the operator only and consumes it on creative placement', async () => {
    const world = await bootWorld();
    const op = join(world, 'Awarder');
    const guest = join(world, 'Guest');
    if ('error' in op || 'error' in guest) throw new Error('join failed');
    world.permissions.op(op.player.id);
    world.setGameMode(op.player, 'creative');
    op.player.inventory.clear();
    op.player.controller.teleport([8.5, 110, 10.5]);
    for (const [i, metal] of ['bronze', 'silver', 'gold'].entries()) {
      const key = metal + '_trophy';
      world.handleChat(guest.player, '/give ' + key + ' 1');
      expect(guest.player.inventory.count(key)).toBe(0);
      world.handleChat(op.player, '/give ' + key + ' 1');
      expect(op.player.inventory.count(key)).toBe(1);
      const x = 7 + i;
      const block = getBlockByKey(key)!.id;
      world.world.setBlock(x, 109, 8, BlockId.Stone);
      expect(world.tryPlace(op.player, x, 110, 8, block).ok).toBe(true);
      expect(op.player.inventory.count(key)).toBe(0);
      expect(world.world.getBlock(x, 110, 8)).toBe(block);
    }
  });

  it.each([BlockId.Chest, BlockId.Barrel])('concurrent take from %i cannot duplicate the item', async (block) => {
    const world = await bootWorld();
    const a = join(world, 'A');
    const b = join(world, 'B');
    if ('error' in a || 'error' in b) throw new Error('join failed');
    const { x, y, z } = placeChest(world, a.player, block);
    b.player.controller.teleport([a.player.controller.position.x, a.player.controller.position.y, a.player.controller.position.z]);
    world.world.getChest(x, y, z).slots[0] = createItemStack('diamond', 1);
    openChest(world, a.player, x, y, z);
    openChest(world, b.player, x, y, z);
    a.player.inventory.clear();
    b.player.inventory.clear();
    world.applyInventoryAction(a.player, { type: 'inventory_action', action: 'click', key: 'container-0', button: 'left' });
    world.applyInventoryAction(b.player, { type: 'inventory_action', action: 'click', key: 'container-0', button: 'left' });

    const withA = a.player.cursor?.itemId === 'diamond' ? 1 : 0;
    const withB = b.player.cursor?.itemId === 'diamond' ? 1 : 0;
    expect(withA + withB).toBe(1);
    expect(world.world.getChest(x, y, z).slots[0]).toBeNull();
    expect(windowSlot(lastInventory(a.sink), 0)).toBeNull();
    expect(windowSlot(lastInventory(b.sink), 0)).toBeNull();
  });

  it('rejected closed-chest click does not mutate and still sends current state', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const { x, y, z } = placeChest(world, joined.player);
    world.world.getChest(x, y, z).slots[0] = createItemStack('diamond', 1);
    joined.player.window = { kind: 'inventory' };
    const before = inventoryMessages(joined.sink).length;
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'click',
      key: 'container-0',
      button: 'left',
    });
    expect(world.world.getChest(x, y, z).slots[0]?.itemId).toBe('diamond');
    expect(joined.player.cursor).toBeNull();
    expect(inventoryMessages(joined.sink).length).toBeGreaterThan(before);
    expect(lastInventory(joined.sink)?.window?.kind).toBe('inventory');
  });

  it('full inventory shift-take leaves the chest item and refreshes window.slots', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const { x, y, z } = placeChest(world, joined.player);
    for (let slot = 0; slot < Inventory.SLOT_COUNT; slot += 1) {
      joined.player.inventory.setSlot(slot, createItemStack('dirt', 64));
    }
    world.world.getChest(x, y, z).slots[0] = createItemStack('diamond', 1);
    openChest(world, joined.player, x, y, z);
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'click',
      key: 'container-0',
      button: 'left',
      shift: true,
    });
    expect(world.world.getChest(x, y, z).slots[0]?.itemId).toBe('diamond');
    expect(joined.player.inventory.has('diamond', 1)).toBe(false);
    expect(windowSlot(lastInventory(joined.sink), 0)?.itemId).toBe('diamond');
  });

  it('invalid slot click refreshes GUI state without stealing the item', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const { x, y, z } = placeChest(world, joined.player);
    world.world.getChest(x, y, z).slots[0] = createItemStack('diamond', 1);
    openChest(world, joined.player, x, y, z);
    world.applyInventoryAction(joined.player, {
      type: 'inventory_action',
      action: 'click',
      key: 'container-99',
      button: 'left',
    });
    expect(world.world.getChest(x, y, z).slots[0]?.itemId).toBe('diamond');
    expect(windowSlot(lastInventory(joined.sink), 0)?.itemId).toBe('diamond');
  });

  it.each([BlockId.Chest,BlockId.Barrel])('persists container %i and displays across server restart', async (block) => {
    const dir = await tempDir();
    dirs.push(dir);
    const first = new WorldInstance(testConfig(dir));
    worlds.push(first);
    await first.initialize();
    const joined = first.join({ sink: new MemorySink(), name: 'Keeper' });
    if ('error' in joined) throw new Error(joined.error);
    const { x, y, z } = placeChest(first, joined.player, block);
    openChest(first, joined.player, x, y, z);
    joined.player.inventory.clear();
    joined.player.inventory.addItem('diamond', 1);
    first.applyInventoryAction(joined.player, { type: 'inventory_action', action: 'click', key: 'inventory-0', button: 'left' });
    first.applyInventoryAction(joined.player, { type: 'inventory_action', action: 'click', key: 'container-0', button: 'left' });
    first.world.setBlock(x - 1, y + 5, z, BlockId.Stone);
    first.world.setBlock(x, y + 5, z, BlockId.ToolRack);
    first.world.getChest(x, y + 5, z).slots[0] = createItemStack('iron_sword', 1, {
      durability: 35,
      metadata: { enchantment: 'sharpness' },
    });
    first.world.setBlockState(x, y + 5, z, { facing: 'east', display: ['*iron_sword'] });
    first.world.setBlock(x, y + 7, z, BlockId.Stone);
    first.world.setBlock(x, y + 6, z, BlockId.LanternOff);
    first.world.setBlockState(x, y + 6, z, { attachment: 'ceiling' });
    await first.save();
    await first.stop();
    worlds.pop();

    const second = new WorldInstance(testConfig(dir));
    worlds.push(second);
    await second.initialize();
    expect(second.world.getChest(x, y, z).slots[0]?.itemId).toBe('diamond');
    expect(second.world.getBlock(x, y + 6, z)).toBe(BlockId.LanternOff);
    expect(second.world.getBlockState(x, y + 5, z)?.display).toEqual(['*iron_sword']);
    expect(second.world.getChest(x, y + 5, z).slots[0]).toMatchObject({
      durability: 35,
      metadata: { enchantment: 'sharpness' },
    });
    const resumeSink = new MemorySink();
    const resumed = second.join({
      sink: resumeSink,
      name: 'Keeper',
      sessionToken: joined.player.sessionToken,
    });
    if ('error' in resumed) throw new Error(resumed.error);
    openChest(second, resumed.player, x, y, z);
    expect(windowSlot(lastInventory(resumeSink), 0)?.itemId).toBe('diamond');
  });
});
