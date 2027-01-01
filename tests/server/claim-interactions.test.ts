import {decor,interactiveDecor} from '../../src/blocks/decor';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { createItemStack } from '../../src/inventory';
import { dimensionWorldId } from '../../src/world/dimension';
import { loadServerConfig } from '../../server/config';
import {
  CLAIM_BREAK_DENIED_MESSAGE,
  CLAIM_INTERACT_DENIED_MESSAGE,
  CLAIM_PLACE_DENIED_MESSAGE,
  migrateClaimStore,
  type Claim,
} from '../../server/services/claims';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-claim-interactions-'));
}

function testConfig(dataDir: string) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1',
      PORT: '0',
      WORLD: 'anarchy',
      WORLD_SEED: 'claim-interactions',
      MAX_PLAYERS: '8',
      CHUNK_VIEW_RADIUS: '1',
      TICK_RATE: '20',
      PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: true,
    operators: ['Op'],
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

interface Joined {
  readonly player: ServerPlayer;
  readonly sink: MemorySink;
}

function joinPlayer(world: WorldInstance, name: string): Joined {
  const sink = new MemorySink();
  const result = world.join({ sink, name });
  if ('error' in result) throw new Error(result.error);
  bindNamedOperatorFixture(world, result.player);
  return { player: result.player, sink };
}

function chatErrors(sink: MemorySink): Array<{ text: string; kind?: string }> {
  return sink.payloads.flatMap((payload) => {
    const message = payload as { type?: string; text?: string; kind?: string };
    return message.type === 'chat' && message.text ? [{ text: message.text, kind: message.kind }] : [];
  });
}

function claim(
  owner: string,
  worldId: string,
  volume: Claim['volume'],
  members: string[] = [],
  id = `${worldId}:${owner}`,
): Claim {
  return {
    id,
    name: id,
    owner,
    worldId,
    volume,
    members,
    priority: 0,
    flags: {},
  };
}

describe('authoritative claim interaction protection', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(): Promise<WorldInstance> {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    await world.loadPlugins();
    await world.plugins.enableAll();
    return world;
  }

  it('protects every implemented interactive block and both cells of multi-block objects', async () => {
    const world = await boot();
    const owner = joinPlayer(world, 'Owner');
    const member = joinPlayer(world, 'Member');
    const outsider = joinPlayer(world, 'Outsider');
    const op = joinPlayer(world, 'Op');
    const volume = { minX: 30, minY: 70, minZ: 30, maxX: 40, maxY: 80, maxZ: 40 };
    world.pluginStore.save('claims/claims', {
      claims: [claim(owner.player.id, world.worldId, volume, [member.player.id], 'protected')],
    });
    outsider.player.controller.teleport([10.5, 80, 10.5]);

    const blocks = [
      ...decor.filter(e=>interactiveDecor(e.id)).map(e=>e.id),
      BlockId.Lantern,
      BlockId.CraftingTable,
      BlockId.Chest,
      BlockId.EventChest,
      BlockId.PortalChest,
      BlockId.Furnace,
      BlockId.Lever,
      BlockId.StoneButton,
      BlockId.OakDoor,
      BlockId.WhiteBed,
      BlockId.OakSign,
    ];
    for (const block of blocks) {
      const event = world.events.createPlayerInteract(outsider.player.id, 32, 72, 32, block, block);
      world.events.emit('playerInteract', event);
      expect(event.cancelled, `block ${block}`).toBe(true);
    }
    expect(chatErrors(outsider.sink)).toContainEqual({ text: CLAIM_INTERACT_DENIED_MESSAGE, kind: 'error' });

    const doorFromLower = world.events.createPlayerInteract(
      outsider.player.id,
      32,
      69,
      32,
      BlockId.OakDoor,
      1_000,
      [{ x: 32, y: 70, z: 32 }],
    );
    world.events.emit('playerInteract', doorFromLower);
    expect(doorFromLower.cancelled).toBe(true);

    for (const allowed of [owner.player, member.player, op.player]) {
      const event = world.events.createPlayerInteract(allowed.id, 32, 72, 32, BlockId.Chest, 2_000);
      world.events.emit('playerInteract', event);
      expect(event.cancelled).toBe(false);
    }

    world.pluginStore.save('claims/claims', {
      claims: [
        claim(owner.player.id, world.worldId, volume, [member.player.id], 'protected'),
        claim(outsider.player.id, world.worldId, volume, [], 'overlapping-foreign'),
      ],
    });
    const overlapping = world.events.createPlayerInteract(owner.player.id, 32, 72, 32, BlockId.Chest, 3_000);
    world.events.emit('playerInteract', overlapping);
    expect(overlapping.cancelled).toBe(true);
  }, 60_000);

  it('rejects forged opens and closes an existing container as soon as access is lost', async () => {
    const world = await boot();
    const owner = joinPlayer(world, 'Owner');
    const member = joinPlayer(world, 'Member');
    const outsider = joinPlayer(world, 'Outsider');
    const x = 20;
    const y = 90;
    const z = 20;
    const volume = { minX: x, minY: y, minZ: z, maxX: x + 3, maxY: y + 2, maxZ: z + 3 };
    const protectedClaim = claim(owner.player.id, world.worldId, volume, [member.player.id], 'container-zone');
    world.pluginStore.save('claims/claims', { claims: [protectedClaim] });
    world.world.setBlock(x, y, z, BlockId.Chest);
    const chest = world.world.getChest(x, y, z);
    chest.slots[0] = createItemStack('diamond', 3);

    outsider.sink.payloads.length = 0;
    world.applyInventoryAction(outsider.player, {
      type: 'inventory_action', action: 'open', kind: 'chest', x, y, z,
    });
    expect(outsider.player.window.kind).toBe('inventory');
    expect(chatErrors(outsider.sink)).toContainEqual({ text: CLAIM_INTERACT_DENIED_MESSAGE, kind: 'error' });

    world.applyInventoryAction(member.player, {
      type: 'inventory_action', action: 'open', kind: 'chest', x, y, z,
    });
    expect(member.player.window.kind).toBe('chest');
    const beforeInventory = member.player.inventory.serialize();
    protectedClaim.members = [];
    world.pluginStore.save('claims/claims', { claims: [protectedClaim] });
    member.sink.payloads.length = 0;
    world.applyInventoryAction(member.player, {
      type: 'inventory_action', action: 'click', key: 'container-0', button: 'left',
    });
    expect(member.player.window.kind).toBe('inventory');
    expect(member.player.inventory.serialize()).toEqual(beforeInventory);
    expect(chest.slots[0]).toMatchObject({ itemId: 'diamond', count: 3 });
    expect(chatErrors(member.sink)).toEqual([
      expect.objectContaining({ text: CLAIM_INTERACT_DENIED_MESSAGE, kind: 'error' }),
    ]);

    world.applyInventoryAction(owner.player, {
      type: 'inventory_action', action: 'open', kind: 'chest', x, y, z,
    }, 'client');
    expect(owner.player.window.kind).toBe('inventory');
  }, 60_000);

  it('keeps same-coordinate claims and container state independent across dimensions', async () => {
    const world = await boot();
    const ada = joinPlayer(world, 'Ada');
    const bob = joinPlayer(world, 'Bob');
    const x = 12;
    const y = 80;
    const z = 12;
    const volume = { minX: x, minY: y, minZ: z, maxX: x + 1, maxY: y + 1, maxZ: z + 1 };
    const netherWorldId = dimensionWorldId(world.worldId, 'nether');
    world.pluginStore.save('claims/claims', {
      claims: [
        claim(ada.player.id, world.worldId, volume, [], 'overworld-claim'),
        claim(bob.player.id, netherWorldId, volume, [], 'nether-claim'),
      ],
    });

    let event = world.events.createPlayerInteract(bob.player.id, x, y, z, BlockId.Chest, 1);
    world.events.emit('playerInteract', event);
    expect(event.cancelled).toBe(true);
    event = world.events.createPlayerInteract(ada.player.id, x, y, z, BlockId.Chest, 1);
    world.events.emit('playerInteract', event);
    expect(event.cancelled).toBe(false);

    world.netherWorld.setBlock(x, y, z, BlockId.Chest);
    world.netherWorld.getChest(x, y, z).slots[0] = createItemStack('diamond', 2);
    world.world.setBlock(x, y, z, BlockId.Chest);
    world.world.getChest(x, y, z).slots[0] = createItemStack('dirt', 7);
    world.selection.set(bob.player.id, 1, { x: 1, y: 2, z: 3 });
    world.selection.set(bob.player.id, 2, { x: 4, y: 5, z: 6 });
    world.enterDimension(bob.player, 'nether', x + 0.5, y, z + 1.5);
    expect(world.selection.volume(bob.player.id)).toBeUndefined();
    event = world.events.createPlayerInteract(bob.player.id, x, y, z, BlockId.Chest, 2);
    world.events.emit('playerInteract', event);
    expect(event.cancelled).toBe(false);
    world.applyInventoryAction(bob.player, {
      type: 'inventory_action', action: 'open', kind: 'chest', x, y, z,
    });
    expect(bob.player.window.kind).toBe('chest');
    world.enterDimension(bob.player, 'overworld', x + 0.5, y, z + 1.5);
    expect(bob.player.window.kind).toBe('inventory');
    expect(world.netherWorld.getChest(x, y, z).slots[0]).toMatchObject({ itemId: 'diamond', count: 2 });
    expect(world.world.getChest(x, y, z).slots[0]).toMatchObject({ itemId: 'dirt', count: 7 });
  }, 60_000);

  it('removes an exploded claim anchor only in the authoritative explosion dimension', async () => {
    const world = await boot();
    const x = 18;
    const y = 75;
    const z = 18;
    const volume = { minX: x - 10, minY: y - 10, minZ: z - 10, maxX: x + 10, maxY: y + 10, maxZ: z + 10 };
    const overworld = {
      ...claim('over-owner', world.worldId, volume, [], 'over-anchor'),
      anchor: { x, y, z, block: 'iron_block' as const },
    };
    const nether = {
      ...claim('nether-owner', dimensionWorldId(world.worldId, 'nether'), volume, [], 'nether-anchor'),
      anchor: { x, y, z, block: 'iron_block' as const },
    };
    world.pluginStore.save('claims/claims', { claims: [overworld, nether] });

    world.events.emit('blockBroken', {
      x, y, z, blockId: BlockId.IronBlock, dimension: 'nether',
    });
    let stored = migrateClaimStore(
      world.pluginStore.load('claims/claims', { claims: [] }),
      world.worldId,
    );
    expect(stored.claims.map((entry) => entry.id)).toEqual(['over-anchor']);

    world.events.emit('blockBroken', {
      x, y, z, blockId: BlockId.IronBlock, dimension: 'overworld',
    });
    stored = migrateClaimStore(world.pluginStore.load('claims/claims', { claims: [] }), world.worldId);
    expect(stored.claims).toEqual([]);
  }, 60_000);

  it('deduplicates one held attempt, permits a new attempt, and sends exact red messages', async () => {
    const world = await boot();
    const owner = joinPlayer(world, 'Owner');
    const outsider = joinPlayer(world, 'Outsider');
    const volume = { minX: 6, minY: 70, minZ: 6, maxX: 8, maxY: 72, maxZ: 8 };
    world.pluginStore.save('claims/claims', {
      claims: [claim(owner.player.id, world.worldId, volume, [], 'spam-zone')],
    });
    outsider.sink.payloads.length = 0;
    for (let repeat = 0; repeat < 5; repeat += 1) {
      const denied = world.events.createBlockBreak(outsider.player.id, 7, 71, 7, BlockId.Dirt, 10);
      world.events.emit('blockBreak', denied);
      expect(denied.cancelled).toBe(true);
    }
    const nextBreak = world.events.createBlockBreak(outsider.player.id, 7, 71, 7, BlockId.Dirt, 11);
    world.events.emit('blockBreak', nextBreak);
    const breakMessages = chatErrors(outsider.sink).filter((entry) => entry.text === CLAIM_BREAK_DENIED_MESSAGE);
    expect(breakMessages).toEqual([
      { text: CLAIM_BREAK_DENIED_MESSAGE, kind: 'error' },
      { text: CLAIM_BREAK_DENIED_MESSAGE, kind: 'error' },
    ]);

    outsider.sink.payloads.length = 0;
    for (let repeat = 0; repeat < 5; repeat += 1) {
      const denied = world.events.createPlayerInteract(outsider.player.id, 7, 71, 7, BlockId.Lever, 20);
      world.events.emit('playerInteract', denied);
      expect(denied.cancelled).toBe(true);
    }
    const nextUse = world.events.createPlayerInteract(outsider.player.id, 7, 71, 7, BlockId.Lever, 21);
    world.events.emit('playerInteract', nextUse);
    expect(chatErrors(outsider.sink).filter((entry) => entry.text === CLAIM_INTERACT_DENIED_MESSAGE)).toEqual([
      { text: CLAIM_INTERACT_DENIED_MESSAGE, kind: 'error' },
      { text: CLAIM_INTERACT_DENIED_MESSAGE, kind: 'error' },
    ]);

    outsider.sink.payloads.length = 0;
    const place = world.events.createBlockPlace(outsider.player.id, 7, 71, 7, BlockId.Dirt, 30);
    world.events.emit('blockPlace', place);
    expect(place.cancelled).toBe(true);
    expect(chatErrors(outsider.sink)).toContainEqual({ text: CLAIM_PLACE_DENIED_MESSAGE, kind: 'error' });
  }, 60_000);

  it('loads legacy claims without worldId into the overworld fallback', () => {
    const migrated = migrateClaimStore({
      claims: [{
        id: 'legacy',
        name: 'legacy',
        owner: 'legacy-owner',
        volume: { minX: 1, minY: 2, minZ: 3, maxX: 4, maxY: 5, maxZ: 6 },
        members: [],
        flags: {},
      }],
    }, 'anarchy');
    expect(migrated.claims).toHaveLength(1);
    expect(migrated.claims[0]?.worldId).toBe('anarchy');
  });
});
