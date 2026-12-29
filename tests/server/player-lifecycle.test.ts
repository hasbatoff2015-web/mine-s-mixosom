import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import {
  AFK_AFTER_MS,
  AFK_KICK_AFTER_MS,
  DISCONNECT_GRACE_MS,
  GOLDEN_TOOL_ITEM_IDS,
  REWARDED_TOOL_CLAIM_TTL_MS,
  REWARDED_TOOL_OFFER_ACCEPT_MS,
  REWARDED_TOOL_OFFER_INTERVAL_MS,
} from '../../shared/playerLifecycle';
import { parseClientMessage } from '../../shared/protocol';
import { PVP_DURATION_MS, TELEPORT_PVP_MESSAGE } from '../../shared/playerRules';
import { ItemId } from '../../src/items';
import { createItemStack } from '../../src/inventory';
import { PLAYER_EYE_HEIGHT } from '../../src/core/constants';
import { BlockId } from '../../src/blocks';
import { lightNetherPortal } from '../../src/world/netherPortal';
import type { ClientInputMessage } from '../../shared/protocol';
import type { PlayerView } from '../../server/PluginManager';

async function tempDir(): Promise<string> {
  return mkdtemp(pathJoin(tmpdir(), 'fc-lifecycle-'));
}

function testConfig(dataDir: string, mode: 'anarchy' | 'survival' | 'peaceful' = 'anarchy') {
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
      SERVER_MODE: mode,
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: pathJoin(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: false,
    operators: [],
    serverMode: mode,
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

function idleInput(seq: number, yaw = 0, pitch = 0): ClientInputMessage {
  return {
    type: 'input',
    seq,
    forward: 0,
    right: 0,
    jump: false,
    sneak: false,
    sprint: false,
    descend: false,
    flySprint: false,
    yaw,
    pitch,
    selectedSlot: 0,
  };
}

describe('player lifecycle server behavior', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(mode: 'anarchy' | 'survival' | 'peaceful' = 'anarchy') {
    const dir = await tempDir();
    dirs.push(dir);
    let now = 1_700_000_000_000;
    const world = new WorldInstance(testConfig(dir, mode), { nowMs: () => now });
    worlds.push(world);
    await world.initialize();
    return {
      dir,
      world,
      now: () => now,
      advance(ms: number) { now += ms; },
    };
  }

  function join(world: WorldInstance, name: string) {
    const sink = new MemorySink();
    const result = world.join({ sink, name });
    if ('error' in result) throw new Error(result.error);
    return { ...result, sink };
  }

  function place(player: ServerPlayer, x: number, z: number) {
    player.controller.teleport([x, 100, z]);
  }

  function aim(attacker: ServerPlayer, victim: ServerPlayer) {
    const dx = victim.controller.position.x - attacker.controller.position.x;
    const dy = victim.controller.position.y + 0.9 - (attacker.controller.position.y + PLAYER_EYE_HEIGHT);
    const dz = victim.controller.position.z - attacker.controller.position.z;
    attacker.controller.yaw = Math.atan2(-dx, -dz);
    attacker.controller.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    attacker.inventory.clear();
    attacker.inventory.addItem('diamond_sword', 1);
    attacker.selectedSlot = 0;
  }

  it('marks AFK at 4:00, ignores idle packets and damage, then kicks at 10:00', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    const bob = join(ctx.world, 'Bob');
    ada.player.lastActivityAt = ctx.now();
    ctx.advance(AFK_AFTER_MS - 1);
    ctx.world.tick();
    expect(ada.player.afk).toBe(false);
    ctx.advance(1);
    ctx.world.tick();
    expect(ada.player.afk).toBe(true);
    expect(bob.sink.payloads.some((payload) => (
      (payload as { type?: string; afk?: boolean }).type === 'player_presence'
      && (payload as { afk?: boolean }).afk === true
    ))).toBe(true);

    ctx.world.applyInput(ada.player, idleInput(1, ada.player.lastLookYaw, ada.player.lastLookPitch));
    ctx.world.tick();
    expect(ada.player.afk).toBe(true);

    place(ada.player, 20, 20);
    place(bob.player, 20, 21.4);
    aim(bob.player, ada.player);
    ctx.world.attack(bob.player);
    expect(ada.player.afk).toBe(true);

    ctx.world.applyInput(ada.player, idleInput(2, 0.4, 0));
    expect(ada.player.afk).toBe(false);

    ada.player.lastActivityAt = ctx.now();
    ctx.advance(AFK_KICK_AFTER_MS - 1);
    ctx.world.tick();
    expect(ada.player.connected).toBe(true);
    ctx.advance(1);
    ctx.world.tick();
    expect(ada.player.connected).toBe(false);
    expect(ada.player.connectionLost).toBe(false);
    expect(ada.sink.payloads.some((payload) => (payload as { code?: string }).code === 'afk_kick')).toBe(true);
  });

  it('keeps a normal disconnect visible, immune and restored inside the grace window', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    const bob = join(ctx.world, 'Bob');
    place(ada.player, 12, 12);
    const pose = { ...ada.player.controller.position };
    const health = ada.player.survival.health;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    expect(ada.player.connected).toBe(false);
    expect(ada.player.connectionLost).toBe(true);
    expect(ctx.world.connectedPlayers().some((player) => player.id === ada.player.id)).toBe(false);
    expect(ctx.world.visiblePlayers().some((player) => player.id === ada.player.id)).toBe(true);
    expect(bob.sink.payloads.some((payload) => (payload as { type?: string }).type === 'player_left')).toBe(false);
    expect(bob.sink.payloads.some((payload) => (
      (payload as { type?: string; connectionLost?: boolean }).type === 'player_presence'
      && (payload as { connectionLost?: boolean }).connectionLost === true
    ))).toBe(true);

    place(bob.player, 12, 13.4);
    aim(bob.player, ada.player);
    ctx.world.attack(bob.player);
    expect(ada.player.survival.health).toBe(health);
    ctx.world.tick();
    expect(ada.player.controller.position.x).toBeCloseTo(pose.x, 5);

    const token = ada.player.sessionToken;
    const resumed = ctx.world.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.id).toBe(ada.player.id);
    expect(resumed.player.connectionLost).toBe(false);
    expect(resumed.player.controller.position.x).toBeCloseTo(pose.x, 5);
    expect(resumed.player.survival.health).toBe(health);
  });

  it('expires a ghost after five minutes and restores saved coordinates later', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    place(ada.player, 14, 15);
    const token = ada.player.sessionToken;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId);
    ctx.advance(DISCONNECT_GRACE_MS + 1);
    ctx.world.tick();
    expect(ctx.world.players.has(ada.player.id)).toBe(false);
    const resumed = ctx.world.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.controller.position.x).toBeCloseTo(14, 1);
    expect(resumed.player.connectionLost).toBe(false);
  });

  it('kills an Anarchy combat logout and hides a Survival combat logout without a ghost', async () => {
    const anarchy = await boot('anarchy');
    const a = join(anarchy.world, 'Ann');
    const b = join(anarchy.world, 'Ben');
    place(a.player, 30, 10);
    place(b.player, 30, 11.4);
    aim(a.player, b.player);
    anarchy.world.attack(a.player);
    expect(anarchy.world.playerRules.pvpUntil(a.player.id, anarchy.now())).toBe(anarchy.now() + PVP_DURATION_MS);
    anarchy.world.disconnect(a.player.id, true, a.player.connectionId, 'connection_lost');
    expect(a.player.survival.dead).toBe(true);
    expect(a.player.connectionLost).toBe(false);
    expect(b.sink.payloads.some((payload) => (payload as { type?: string }).type === 'player_left')).toBe(true);

    const survival = await boot('survival');
    const c = join(survival.world, 'Cara');
    const d = join(survival.world, 'Dan');
    place(c.player, 30, 10);
    place(d.player, 30, 11.4);
    const saved = { ...c.player.controller.position };
    aim(c.player, d.player);
    survival.world.attack(c.player);
    const tag = survival.world.playerRules.pvpUntil(c.player.id, survival.now());
    survival.world.disconnect(c.player.id, true, c.player.connectionId, 'connection_lost');
    expect(c.player.survival.dead).toBe(false);
    expect(c.player.connectionLost).toBe(false);
    expect(d.sink.payloads.some((payload) => (payload as { type?: string }).type === 'player_left')).toBe(true);
    const back = survival.world.join({ sink: new MemorySink(), sessionToken: c.player.sessionToken, name: 'Cara' });
    if ('error' in back) throw new Error(back.error);
    expect(back.player.controller.position.x).toBeCloseTo(saved.x, 4);
    expect(survival.world.playerRules.pvpUntil(back.player.id, survival.now())).toBe(tag);
  });

  it('does not punish combat logout on planned shutdown or Peaceful', async () => {
    const peaceful = await boot('peaceful');
    const a = join(peaceful.world, 'Pia');
    peaceful.world.playerRules.acceptPvp(a.player.id, 'other', peaceful.now());
    peaceful.world.disconnect(a.player.id, true, a.player.connectionId, 'connection_lost');
    expect(a.player.survival.dead).toBe(false);
    expect(a.player.connectionLost).toBe(true);

    const anarchy = await boot('anarchy');
    const b = join(anarchy.world, 'Quin');
    const c = join(anarchy.world, 'Rae');
    place(b.player, 30, 10);
    place(c.player, 30, 11.4);
    aim(b.player, c.player);
    anarchy.world.attack(b.player);
    anarchy.world.disconnect(b.player.id, true, b.player.connectionId, 'shutdown');
    expect(b.player.survival.dead).toBe(false);
    expect(b.player.connectionLost).toBe(false);
  });

  it('rejects a forged rewarded tool claim without creating an item', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    expect(parseClientMessage({
      type: 'rewarded_tool',
      action: 'claim',
      requestId: 'req-gold-1',
      itemId: 'diamond_sword',
    })).toEqual({
      type: 'rewarded_tool',
      action: 'claim',
      requestId: 'req-gold-1',
    });
    ctx.world.handleRewardedTool(ada.player, 'claim', 'req-gold-1');
    ctx.world.handleRewardedTool(ada.player, 'accept', 'req-gold-1');
    expect(countGoldenTools(ada.player)).toBe(0);
    expect(ada.player.rewardedToolReceipts.has('req-gold-1')).toBe(false);
  });

  it('keeps combat-logout bodies and ghosts out of simulation and damage', async () => {
    const anarchy = await boot('anarchy');
    const hidden = join(anarchy.world, 'Hidden');
    const foe = join(anarchy.world, 'Foe');
    place(hidden.player, 30, 10);
    place(foe.player, 30, 11.4);
    aim(hidden.player, foe.player);
    anarchy.world.attack(hidden.player);
    anarchy.world.disconnect(hidden.player.id, true, hidden.player.connectionId, 'connection_lost');
    expect(hidden.player.survival.dead).toBe(true);
    const hiddenHealth = hidden.player.survival.health;
    hidden.player.survival.igniteFromArrow();
    anarchy.world.tick();
    expect(hidden.player.survival.health).toBe(hiddenHealth);
    expect(anarchy.world.connectedPlayers().some((player) => player.id === hidden.player.id)).toBe(false);

    const survival = await boot('survival');
    const logged = join(survival.world, 'Logged');
    const hunter = join(survival.world, 'Hunter');
    place(logged.player, 30, 10);
    place(hunter.player, 30, 11.4);
    aim(logged.player, hunter.player);
    survival.world.attack(logged.player);
    survival.world.disconnect(logged.player.id, true, logged.player.connectionId, 'connection_lost');
    const loggedHealth = logged.player.survival.health;
    survival.world.gameplay.mobs.spawn('zombie', logged.player.controller.position, { force: true });
    for (let i = 0; i < 40; i += 1) survival.world.tick();
    expect(logged.player.survival.health).toBe(loggedHealth);

    const ghostWorld = await boot('anarchy');
    const ghost = join(ghostWorld.world, 'Ghost');
    const shooter = join(ghostWorld.world, 'Shooter');
    place(ghost.player, 18, 18);
    ghostWorld.world.disconnect(ghost.player.id, true, ghost.player.connectionId, 'connection_lost');
    const ghostHealth = ghost.player.survival.health;
    ghost.player.controller.teleport([18, 120, 18]);
    ghost.player.survival.igniteFromArrow();
    ghostWorld.world.world.setBlock(18, 119, 18, BlockId.Lava);
    place(shooter.player, 18, 19.4);
    aim(shooter.player, ghost.player);
    ghostWorld.world.attack(shooter.player);
    ghostWorld.world.world.setBlock(18, 120, 19, BlockId.Tnt);
    ghostWorld.world.gameplay.mobs.spawn('creeper', ghost.player.controller.position, { force: true });
    for (let i = 0; i < 40; i += 1) ghostWorld.world.tick();
    expect(ghost.player.survival.health).toBe(ghostHealth);
    expect(ghost.player.connectionLost).toBe(true);
  });

  it('blocks nether portal, spawn, and PlayerView.teleport during Combat Tag', async () => {
    const ctx = await boot('anarchy');
    vi.spyOn(Date, 'now').mockImplementation(() => ctx.now());
    const ada = join(ctx.world, 'Ada');
    const bob = join(ctx.world, 'Bob');
    place(ada.player, 30, 10);
    place(bob.player, 30, 11.4);
    aim(ada.player, bob.player);
    ctx.world.attack(ada.player);
    expect(ctx.world.playerRules.pvpUntil(ada.player.id, ctx.now())).toBeGreaterThan(ctx.now());

    const base = 220;
    const placeBlock = (x: number, y: number, z: number) => ctx.world.world.setBlock(x, y, z, BlockId.Obsidian);
    for (let y = base + 1; y <= base + 3; y += 1) {
      placeBlock(0, y, 0);
      placeBlock(3, y, 0);
    }
    placeBlock(1, base, 0);
    placeBlock(2, base, 0);
    placeBlock(1, base + 4, 0);
    placeBlock(2, base + 4, 0);
    expect(lightNetherPortal(ctx.world.world, 1, base + 2, 0)?.cells.length).toBe(6);
    ada.player.controller.teleport([1.5, base + 1, 0.5]);
    ada.player.portalChannelStartedAt = ctx.now() - 3_000;
    ctx.world.tick();
    expect(ada.player.dimension).toBe('overworld');
    expect(ada.sink.payloads.some((payload) => (
      (payload as { text?: string }).text === TELEPORT_PVP_MESSAGE
    ))).toBe(true);

    const spawn = ctx.world.teleports.now(ada.player.id, { x: 0.5, y: 70, z: 0.5 }, 'spawn');
    expect(spawn.ok).toBe(false);
    expect(spawn.error).toBe(TELEPORT_PVP_MESSAGE);

    const view = (ctx.world as unknown as { createPluginPlayer(player: typeof ada.player): PlayerView })
      .createPluginPlayer(ada.player);
    const before = ada.player.controller.position.x;
    expect(view.teleport(8, 80, 8)).toBe(false);
    expect(ada.player.controller.position.x).toBeCloseTo(before, 5);
  });

  it('syncs AFK through presence, and look or chat clears it', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.lastActivityAt = ctx.now();
    ctx.advance(AFK_AFTER_MS);
    ctx.world.tick();
    expect(ada.player.afk).toBe(true);
    expect(ada.sink.payloads.some((payload) => (
      (payload as { type?: string; playerId?: string; afk?: boolean }).type === 'player_presence'
      && (payload as { playerId?: string }).playerId === ada.player.id
      && (payload as { afk?: boolean }).afk === true
    ))).toBe(true);
    ctx.world.applyInput(ada.player, idleInput(1, 0.5, 0));
    expect(ada.player.afk).toBe(false);
    ada.player.lastActivityAt = ctx.now();
    ctx.advance(AFK_AFTER_MS);
    ctx.world.tick();
    expect(ada.player.afk).toBe(true);
    ctx.world.handleChat(ada.player, 'я тут');
    expect(ada.player.afk).toBe(false);
  });

  it('does not clear AFK for rejected chat, commands, auction, bow, menu or inventory actions', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    const mark = () => {
      ada.player.lastActivityAt = ctx.now();
      ctx.advance(AFK_AFTER_MS);
      ctx.world.tick();
      expect(ada.player.afk).toBe(true);
      return ada.player.lastActivityAt;
    };

    let before = mark();
    ctx.world.handleChat(ada.player, '   ');
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    before = mark();
    ctx.world.handleChat(ada.player, '/definitely-missing-command');
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    ctx.world.handleChat(ada.player, 'первое');
    expect(ada.player.afk).toBe(false);
    const afterChat = ada.player.lastActivityAt;
    ctx.advance(500);
    ctx.world.handleChat(ada.player, 'повтор слишком рано');
    expect(ada.player.lastActivityAt).toBe(afterChat);

    before = mark();
    ctx.world.openAuction(ada.player.id, 'browse');
    ctx.world.handleAuctionAction(ada.player, { type: 'auction_action', action: 'search', search: 'a', viewSeq: 2 });
    expect(ada.player.afk).toBe(false);
    before = mark();
    ctx.world.handleAuctionAction(ada.player, { type: 'auction_action', action: 'search', search: 'b', viewSeq: 1 });
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    before = mark();
    ctx.world.handleSequencedBowRelease(ada.player, {
      kind: 'bow_release',
      actionSeq: 11,
      commandSeq: 0,
      selectedSlot: 0,
      yaw: 0,
      pitch: 0,
      renderTick: ctx.world.tickNumber + 3,
    });
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    before = mark();
    ctx.world.handleMenuAction(ada.player, { type: 'menu_action', action: 'home_teleport', name: 'missing-home' });
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    before = mark();
    ctx.world.handleMenuAction(ada.player, { type: 'menu_action', action: 'close' });
    expect(ada.player.afk).toBe(false);

    before = mark();
    ctx.world.applyInventoryAction(ada.player, { type: 'inventory_action', action: 'select', slot: 99 }, 'client');
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    ctx.world.applyInventoryAction(ada.player, { type: 'inventory_action', action: 'select', slot: 1 }, 'client');
    expect(ada.player.afk).toBe(false);

    before = mark();
    ada.player.inventory.addItem('cobblestone', 2);
    const revision = ada.player.inventoryRevision;
    ctx.world.applyInventoryAction(ada.player, {
      type: 'inventory_action',
      action: 'drop_selected',
      slot: 0,
      requestId: 'inv-dup-1',
      expectedInventoryRevision: revision,
    }, 'client');
    expect(ada.player.afk).toBe(false);
    before = mark();
    ctx.world.applyInventoryAction(ada.player, {
      type: 'inventory_action',
      action: 'drop_selected',
      slot: 0,
      requestId: 'inv-dup-1',
      expectedInventoryRevision: ada.player.inventoryRevision,
    }, 'client');
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    before = mark();
    ctx.world.handleDirectMessage(ada.player, {
      type: 'direct_message_action',
      action: 'send',
      friendId: 'nobody',
      text: '',
    });
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    before = mark();
    ctx.world.handleChat(ada.player, '/help');
    expect(ada.player.afk).toBe(false);
  });

  it('clears AFK only after a successful pickup', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    const mark = () => {
      ada.player.lastActivityAt = ctx.now();
      ctx.advance(AFK_AFTER_MS);
      ctx.world.tick();
      expect(ada.player.afk).toBe(true);
      return ada.player.lastActivityAt;
    };

    let before = mark();
    ctx.world.pickup(ada.player);
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    fillInventory(ada.player);
    const fullCount = ada.player.inventory.count('cobblestone');
    before = mark();
    ctx.world.gameplay.drops.spawn(createItemStack('cobblestone', 2), ada.player.controller.position, { pickupDelaySeconds: 0 });
    ctx.world.pickup(ada.player);
    expect(ada.player.inventory.count('cobblestone')).toBe(fullCount);
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    ada.player.inventory.clear();
    const stopCancel = ctx.world.events.on('itemPickup', (event) => event.cancel());
    before = mark();
    ctx.world.gameplay.drops.spawn(createItemStack('dirt', 2), ada.player.controller.position, { pickupDelaySeconds: 0 });
    ctx.world.pickup(ada.player);
    expect(ada.player.inventory.count('dirt')).toBe(0);
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);
    stopCancel();
    for (const drop of [...ctx.world.gameplay.drops.entities]) ctx.world.gameplay.drops.remove(drop.id);

    before = mark();
    ctx.world.gameplay.drops.spawn(createItemStack('dirt', 2), ada.player.controller.position, { pickupDelaySeconds: 0 });
    ctx.world.pickup(ada.player);
    expect(ada.player.inventory.count('dirt')).toBe(2);
    expect(ada.player.afk).toBe(false);

    ada.player.inventory.clear();
    for (let slot = 0; slot < ada.player.inventory.slots.length; slot += 1) {
      ada.player.inventory.setSlot(slot, createItemStack('cobblestone', 64));
    }
    ada.player.inventory.setSlot(0, createItemStack('dirt', 63));
    before = mark();
    ctx.world.gameplay.drops.spawn(createItemStack('dirt', 4), ada.player.controller.position, { pickupDelaySeconds: 0 });
    ctx.world.pickup(ada.player);
    expect(ada.player.inventory.count('dirt')).toBe(64);
    expect(ada.player.afk).toBe(false);
  });

  it('clears AFK only after a successful clan action', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    const mark = () => {
      ada.player.lastActivityAt = ctx.now();
      ctx.advance(AFK_AFTER_MS);
      ctx.world.tick();
      expect(ada.player.afk).toBe(true);
      return ada.player.lastActivityAt;
    };

    ctx.world.openClan(ada.player.id, 'ranking');
    let before = mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    expect(ada.player.afk).toBe(false);

    before = mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);

    ctx.world.permissions.removeRolePermission('default', 'clan.create');
    before = mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'set_name', name: 'Nope' });
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);
    ctx.world.permissions.addRolePermission('default', 'clan.create');

    const original = ctx.world.clan.handleAction.bind(ctx.world.clan);
    ctx.world.clan.handleAction = () => Promise.reject(new Error('clan backend down'));
    before = mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    await Promise.resolve();
    await Promise.resolve();
    expect(ada.player.afk).toBe(true);
    expect(ada.player.lastActivityAt).toBe(before);
    ctx.world.clan.handleAction = original;

    before = mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'close' });
    expect(ada.player.afk).toBe(false);
  });

  it('keeps concurrent clan AFK results tied to each request', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    const mark = () => {
      ada.player.lastActivityAt = ctx.now();
      ctx.advance(AFK_AFTER_MS);
      ctx.world.tick();
      expect(ada.player.afk).toBe(true);
    };
    const flush = async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    };
    const settle = async () => {
      await flush();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await flush();
    };
    ctx.world.openClan(ada.player.id, 'ranking');

    const original = ctx.world.clan.handleAction.bind(ctx.world.clan);
    type PendingClan = { resolve: (ok: boolean) => void; reject: (error: Error) => void };
    const pending: PendingClan[] = [];
    ctx.world.clan.handleAction = (_playerId, message) => {
      const session = ctx.world.clan.session(ada.player.id);
      session.lastActionOk = false;
      if (message.action === 'close') {
        session.lastActionOk = true;
        return true;
      }
      return new Promise<boolean>((resolve, reject) => {
        pending.push({
          resolve: (ok) => {
            session.lastActionOk = ok;
            resolve(ok);
          },
          reject,
        });
      });
    };

    mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    pending[1]!.resolve(false);
    await flush();
    expect(ada.player.afk).toBe(true);
    pending[0]!.resolve(true);
    await flush();
    expect(ada.player.afk).toBe(false);

    pending.length = 0;
    mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    pending[0]!.resolve(false);
    await flush();
    expect(ada.player.afk).toBe(true);
    pending[1]!.resolve(true);
    await flush();
    expect(ada.player.afk).toBe(false);

    pending.length = 0;
    mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    pending[0]!.resolve(true);
    await flush();
    expect(ada.player.afk).toBe(false);
    pending[1]!.resolve(false);
    await flush();
    expect(ada.player.afk).toBe(false);

    pending.length = 0;
    mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'invite_by_name' });
    pending[0]!.resolve(false);
    pending[1]!.resolve(false);
    await flush();
    expect(ada.player.afk).toBe(true);

    pending.length = 0;
    mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    pending[1]!.reject(new Error('clan backend down'));
    await flush();
    expect(ada.player.afk).toBe(true);
    pending[0]!.resolve(true);
    await flush();
    expect(ada.player.afk).toBe(false);

    pending.length = 0;
    mark();
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'close' });
    expect(ada.player.afk).toBe(false);
    pending[0]!.resolve(false);
    await flush();
    expect(ada.player.afk).toBe(false);

    ctx.world.clan.handleAction = original;

    ctx.world.economy.deposit(ada.player.id, 20_000, 'ADMIN_GIVE');
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'set_name', name: 'RaceClan' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'select_icon', icon: 'swords' });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    expect(ctx.world.clan.playerClan(ada.player.id)?.name).toBe('RaceClan');

    mark();
    ctx.world.handleClanAction(ada.player, {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 100,
      clientRequestId: 'race-deposit-ok',
    });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    await settle();
    expect(ada.player.afk).toBe(false);

    mark();
    ctx.world.handleClanAction(ada.player, {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 0,
      clientRequestId: 'race-deposit-bad',
    });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    await settle();
    expect(ada.player.afk).toBe(false);

    mark();
    ctx.world.handleClanAction(ada.player, {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 0,
      clientRequestId: 'race-deposit-bad-2',
    });
    ctx.world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    await settle();
    expect(ada.player.afk).toBe(true);
  });

  it('issues one server-random gold tool after 10 minutes of active play', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS - 1);
    expect(offerMessage(ada.sink)).toBeUndefined();
    await advanceActive(ctx, ada.player, 1);
    const offer = offerMessage(ada.sink);
    expect(offer).toBeDefined();
    expect(GOLDEN_TOOL_ITEM_IDS).toContain(offer!.itemId);
    expect(offer!.expiresAt - offer!.serverNow).toBe(REWARDED_TOOL_OFFER_ACCEPT_MS);
    expect(ada.player.pendingRewardedToolOffer?.itemId).toBe(offer!.itemId);
    ada.sink.payloads.length = 0;
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS - 1);
    expect(offerMessage(ada.sink)).toBeUndefined();
  });

  it('does not accumulate offer time while AFK, dead, creative, spectator or disconnected', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.lastActivityAt = ctx.now() - AFK_AFTER_MS;
    ctx.world.tick();
    expect(ada.player.afk).toBe(true);
    ctx.advance(REWARDED_TOOL_OFFER_INTERVAL_MS);
    ctx.world.tick();
    expect(ada.player.pendingRewardedToolOffer).toBeUndefined();

    const bob = join(ctx.world, 'Bob');
    bob.player.survival.health = 0;
    bob.player.survival.dead = true;
    await advanceActive(ctx, bob.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    expect(bob.player.pendingRewardedToolOffer).toBeUndefined();

    const cara = join(ctx.world, 'Cara');
    cara.player.gamemode = 'creative';
    await advanceActive(ctx, cara.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    expect(cara.player.pendingRewardedToolOffer).toBeUndefined();

    const dan = join(ctx.world, 'Dan');
    dan.player.gamemode = 'spectator';
    await advanceActive(ctx, dan.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    expect(dan.player.pendingRewardedToolOffer).toBeUndefined();

    const eve = join(ctx.world, 'Eve');
    ctx.world.disconnect(eve.player.id, true, eve.player.connectionId, 'connection_lost');
    ctx.advance(REWARDED_TOOL_OFFER_INTERVAL_MS);
    ctx.world.tick();
    expect(eve.player.pendingRewardedToolOffer).toBeUndefined();
    expect(eve.player.rewardedToolOfferActiveMs).toBe(0);
  });

  it('accepts before expiry, rejects late or repeated accept, and grants once from server itemId', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const offer = ada.player.pendingRewardedToolOffer!;
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);

    ctx.world.handleRewardedTool(ada.player, 'accept', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('accepted');
    const claimExpiresAt = ada.player.pendingRewardedToolOffer?.claimExpiresAt;
    ctx.advance(1_000);
    ctx.world.handleRewardedTool(ada.player, 'accept', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('accepted');
    expect(ada.player.pendingRewardedToolOffer?.claimExpiresAt).toBe(claimExpiresAt);
    expect(ada.sink.payloads.filter((payload) => (
      (payload as { type?: string; action?: string; ok?: boolean }).type === 'rewarded_tool'
      && (payload as { action?: string }).action === 'accept'
      && (payload as { ok?: boolean }).ok === true
    )).length).toBeGreaterThanOrEqual(2);

    ctx.advance(REWARDED_TOOL_OFFER_ACCEPT_MS + 1);
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(1);
    expect(ada.player.rewardedToolReceipts.has(offer.requestId)).toBe(true);
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(1);

    const late = join(ctx.world, 'Late');
    late.player.inventory.clear();
    await advanceActive(ctx, late.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const lateOffer = late.player.pendingRewardedToolOffer!;
    ctx.advance(REWARDED_TOOL_OFFER_ACCEPT_MS);
    ctx.world.tick();
    ctx.world.handleRewardedTool(late.player, 'accept', lateOffer.requestId);
    expect(late.player.pendingRewardedToolOffer).toBeUndefined();
    expect(countGoldenTools(late.player)).toBe(0);
  });

  it('keeps a full inventory reward in heldReturns and persists receipts plus cooldown', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    fillInventory(ada.player);
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const offer = ada.player.pendingRewardedToolOffer!;
    ctx.world.handleRewardedTool(ada.player, 'accept', offer.requestId);
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(ada.player.heldReturns.some((stack) => stack.itemId === offer.itemId)).toBe(true);
    expect(ada.player.rewardedToolReceipts.has(offer.requestId)).toBe(true);

    const token = ada.player.sessionToken;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    const resumed = ctx.world.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.rewardedToolReceipts.has(offer.requestId)).toBe(true);
    ctx.world.handleRewardedTool(resumed.player, 'claim', offer.requestId);
    expect(countGoldenTools(resumed.player)).toBe(1);
    await advanceActive(ctx, resumed.player, REWARDED_TOOL_OFFER_INTERVAL_MS - 1);
    expect(resumed.player.pendingRewardedToolOffer).toBeUndefined();
  });

  it('does not let a late cancel clear a newer offer, and keeps an accepted request across a short reconnect', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const firstId = ada.player.pendingRewardedToolOffer!.requestId;
    ctx.world.handleRewardedTool(ada.player, 'cancel', firstId);
    ada.player.rewardedToolOfferActiveMs = REWARDED_TOOL_OFFER_INTERVAL_MS;
    ctx.world.tick();
    const secondId = ada.player.pendingRewardedToolOffer?.requestId;
    expect(secondId).toBeDefined();
    expect(secondId).not.toBe(firstId);
    ctx.world.handleRewardedTool(ada.player, 'cancel', firstId);
    expect(ada.player.pendingRewardedToolOffer?.requestId).toBe(secondId);

    ctx.world.handleRewardedTool(ada.player, 'accept', secondId!);
    const token = ada.player.sessionToken;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('accepted');
    const resumed = ctx.world.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    ctx.advance(REWARDED_TOOL_CLAIM_TTL_MS - 1);
    ctx.world.handleRewardedTool(resumed.player, 'claim', secondId!);
    expect(countGoldenTools(resumed.player)).toBe(1);
  });

  it('accepts on the last second, rejects a late claim after 120s, and never grants twice', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const offer = ada.player.pendingRewardedToolOffer!;
    ctx.advance(REWARDED_TOOL_OFFER_ACCEPT_MS - 1);
    ctx.world.handleRewardedTool(ada.player, 'accept', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('accepted');
    expect(ada.player.pendingRewardedToolOffer?.claimExpiresAt).toBe(ctx.now() + REWARDED_TOOL_CLAIM_TTL_MS);

    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);

    const resumeSink = new MemorySink();
    const resumed = ctx.world.join({ sink: resumeSink, sessionToken: ada.player.sessionToken, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    ctx.advance(REWARDED_TOOL_CLAIM_TTL_MS);
    ctx.world.handleRewardedTool(resumed.player, 'claim', offer.requestId);
    expect(countGoldenTools(resumed.player)).toBe(0);
    expect(resumeSink.payloads.some((payload) => (
      (payload as { type?: string; action?: string; ok?: boolean; reason?: string }).type === 'rewarded_tool'
      && (payload as { action?: string }).action === 'claim'
      && (payload as { ok?: boolean }).ok === false
    ))).toBe(true);

    resumed.player.rewardedToolOfferActiveMs = REWARDED_TOOL_OFFER_INTERVAL_MS;
    ctx.world.tick();
    const next = resumed.player.pendingRewardedToolOffer!;
    ctx.world.handleRewardedTool(resumed.player, 'accept', next.requestId);
    ctx.world.handleRewardedTool(resumed.player, 'claim', next.requestId);
    expect(countGoldenTools(resumed.player)).toBe(1);
    ctx.world.handleRewardedTool(resumed.player, 'claim', next.requestId);
    expect(countGoldenTools(resumed.player)).toBe(1);
  });

  it('replays an accepted offer, recovers a lost claim reply, and never grants twice', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const offer = ada.player.pendingRewardedToolOffer!;
    ctx.advance(REWARDED_TOOL_OFFER_ACCEPT_MS - 1_000);
    ctx.world.handleRewardedTool(ada.player, 'accept', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('accepted');

    ada.sink.payloads.length = 0;
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(1);
    expect(ada.player.rewardedToolGrantItems.get(offer.requestId)).toBe(offer.itemId);

    ada.sink.payloads.length = 0;
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(1);
    expect(ada.sink.payloads.some((payload) => (
      (payload as { type?: string; action?: string; ok?: boolean; itemId?: string; reason?: string }).type === 'rewarded_tool'
      && (payload as { action?: string }).action === 'claim'
      && (payload as { ok?: boolean }).ok === true
      && (payload as { itemId?: string }).itemId === offer.itemId
      && (payload as { reason?: string }).reason === 'already_claimed'
    ))).toBe(true);

    ctx.world.handleRewardedTool(ada.player, 'cancel', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(1);

    const token = ada.player.sessionToken;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    const resumeSink = new MemorySink();
    const resumed = ctx.world.join({ sink: resumeSink, sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    ctx.world.handleRewardedTool(resumed.player, 'claim', offer.requestId);
    expect(countGoldenTools(resumed.player)).toBe(1);

    resumed.player.rewardedToolOfferActiveMs = REWARDED_TOOL_OFFER_INTERVAL_MS;
    ctx.world.tick();
    const next = resumed.player.pendingRewardedToolOffer!;
    ctx.world.handleRewardedTool(resumed.player, 'accept', next.requestId);
    ctx.world.disconnect(resumed.player.id, true, resumed.player.connectionId, 'connection_lost');
    const againSink = new MemorySink();
    const again = ctx.world.join({ sink: againSink, sessionToken: token, name: 'Ada' });
    if ('error' in again) throw new Error(again.error);
    expect(againSink.payloads.some((payload) => (
      (payload as { type?: string; action?: string; ok?: boolean; requestId?: string }).type === 'rewarded_tool'
      && (payload as { action?: string }).action === 'accept'
      && (payload as { ok?: boolean }).ok === true
      && (payload as { requestId?: string }).requestId === next.requestId
    ))).toBe(true);
    ctx.world.handleRewardedTool(again.player, 'cancel', offer.requestId);
    expect(again.player.pendingRewardedToolOffer?.requestId).toBe(next.requestId);
    ctx.world.handleRewardedTool(again.player, 'claim', next.requestId);
    expect(countGoldenTools(again.player)).toBe(2);
  });

  it('rejects a claim before accept, cancels an accepted offer, and ignores a stale cancel after a newer offer', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const offer = ada.player.pendingRewardedToolOffer!;

    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('offered');

    ctx.world.handleRewardedTool(ada.player, 'accept', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer?.state).toBe('accepted');
    ctx.world.handleRewardedTool(ada.player, 'cancel', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer).toBeUndefined();
    ctx.world.handleRewardedTool(ada.player, 'claim', offer.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);

    ada.player.rewardedToolOfferActiveMs = REWARDED_TOOL_OFFER_INTERVAL_MS;
    ctx.world.tick();
    const next = ada.player.pendingRewardedToolOffer!;
    expect(next.requestId).not.toBe(offer.requestId);
    ctx.world.handleRewardedTool(ada.player, 'cancel', offer.requestId);
    expect(ada.player.pendingRewardedToolOffer?.requestId).toBe(next.requestId);
    ctx.world.handleRewardedTool(ada.player, 'accept', next.requestId);
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    ctx.world.handleRewardedTool(ada.player, 'accept', next.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);
    ctx.world.handleRewardedTool(ada.player, 'claim', next.requestId);
    expect(countGoldenTools(ada.player)).toBe(0);
  });

  it('loads legacy rewardedPickaxeReceipts and does not accept an expired offer after reconnect', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.rewardedToolReceipts.add('legacy-receipt-1');
    ada.player.inventory.clear();
    await advanceActive(ctx, ada.player, REWARDED_TOOL_OFFER_INTERVAL_MS);
    const offer = ada.player.pendingRewardedToolOffer!;
    ctx.advance(REWARDED_TOOL_OFFER_ACCEPT_MS);
    const token = ada.player.sessionToken;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    const resumed = ctx.world.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    ctx.world.handleRewardedTool(resumed.player, 'accept', offer.requestId);
    expect(resumed.player.pendingRewardedToolOffer).toBeUndefined();
    resumed.player.rewardedToolOfferActiveMs = 90_000;

    await ctx.world.save();
    await ctx.world.stop();
    const restarted = new WorldInstance(testConfig(ctx.dir), { nowMs: () => ctx.now() });
    worlds.push(restarted);
    await restarted.initialize();
    const stored = (restarted as unknown as { storedPlayers: Record<string, { rewardedToolReceipts?: string[]; rewardedPickaxeReceipts?: string[]; rewardedToolOfferActiveMs?: number }> }).storedPlayers[ada.player.id];
    expect(stored?.rewardedToolReceipts ?? stored?.rewardedPickaxeReceipts).toContain('legacy-receipt-1');
    const cold = restarted.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in cold) throw new Error(cold.error);
    expect(cold.player.rewardedToolReceipts.has('legacy-receipt-1')).toBe(true);
    expect(cold.player.rewardedToolOfferActiveMs).toBeGreaterThan(0);
    expect(cold.player.pendingRewardedToolOffer).toBeUndefined();
  });

  it('loads a save that still has only rewardedPickaxeReceipts', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    const token = ada.player.sessionToken;
    const playerId = ada.player.id;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    await ctx.world.save();
    await ctx.world.stop();
    const playersPath = pathJoin(ctx.dir, 'anarchy', 'players.json');
    const file = JSON.parse(await readFile(playersPath, 'utf8')) as { players: Record<string, Record<string, unknown>> };
    file.players[playerId] = {
      ...file.players[playerId],
      rewardedPickaxeReceipts: ['legacy-pickaxe-1'],
    };
    delete file.players[playerId]!.rewardedToolReceipts;
    await writeFile(playersPath, JSON.stringify(file));
    const restarted = new WorldInstance(testConfig(ctx.dir), { nowMs: () => ctx.now() });
    worlds.push(restarted);
    await restarted.initialize();
    const cold = restarted.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in cold) throw new Error(cold.error);
    expect(cold.player.rewardedToolReceipts.has('legacy-pickaxe-1')).toBe(true);
  });
});

function countGoldenTools(player: ServerPlayer): number {
  const bag = player.inventory.slots.filter((stack) => stack && (GOLDEN_TOOL_ITEM_IDS as readonly string[]).includes(stack.itemId)).length;
  const held = player.heldReturns.filter((stack) => (GOLDEN_TOOL_ITEM_IDS as readonly string[]).includes(stack.itemId)).length;
  return bag + held;
}

function offerMessage(sink: MemorySink): { itemId: string; expiresAt: number; serverNow: number; requestId: string } | undefined {
  return sink.payloads.find((payload) => (payload as { type?: string }).type === 'rewarded_tool_offer') as
    | { itemId: string; expiresAt: number; serverNow: number; requestId: string }
    | undefined;
}

async function advanceActive(
  ctx: { world: WorldInstance; now: () => number; advance(ms: number): void },
  player: ServerPlayer,
  ms: number,
): Promise<void> {
  let left = ms;
  while (left > 0) {
    const step = Math.min(left, 30_000);
    player.lastActivityAt = ctx.now();
    player.afk = false;
    ctx.advance(step);
    player.lastActivityAt = ctx.now();
    ctx.world.tick();
    left -= step;
  }
}

function fillInventory(player: ServerPlayer): void {
  player.inventory.clear();
  for (let i = 0; i < 80; i += 1) player.inventory.addItem('cobblestone', 64);
}
