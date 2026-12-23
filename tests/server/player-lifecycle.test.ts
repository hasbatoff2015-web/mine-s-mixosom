import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { AFK_AFTER_MS, AFK_KICK_AFTER_MS, DISCONNECT_GRACE_MS, REWARDED_GOLDEN_PICKAXE_ENABLED, REWARDED_PICKAXE_PREPARE_TTL_MS } from '../../shared/playerLifecycle';
import { parseClientMessage } from '../../shared/protocol';
import { PVP_DURATION_MS, TELEPORT_PVP_MESSAGE } from '../../shared/playerRules';
import { ItemId } from '../../src/items';
import { PLAYER_EYE_HEIGHT } from '../../src/core/constants';
import { BlockId } from '../../src/blocks';
import { lightNetherPortal } from '../../src/world/netherPortal';
import type { ClientInputMessage } from '../../shared/protocol';
import type { PlayerView } from '../../server/PluginManager';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-lifecycle-'));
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
    pluginDir: join(dataDir, 'no-plugins'),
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

  it('rejects rewarded pickaxe prepare and claim without creating an item', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    expect(REWARDED_GOLDEN_PICKAXE_ENABLED).toBe(false);
    expect(parseClientMessage({ type: 'rewarded_pickaxe', action: 'cancel', requestId: 'req-gold-1' })).toEqual({
      type: 'rewarded_pickaxe',
      action: 'cancel',
      requestId: 'req-gold-1',
    });
    ctx.world.handleRewardedPickaxe(ada.player, 'prepare', 'req-gold-1');
    ctx.world.handleRewardedPickaxe(ada.player, 'claim', 'req-gold-1');
    ctx.world.handleRewardedPickaxe(ada.player, 'claim', 'req-gold-1');
    const held = ada.player.heldReturns.some((stack) => stack.itemId === ItemId.GoldenPickaxe);
    const stored = ada.player.inventory.slots.some((stack) => stack?.itemId === ItemId.GoldenPickaxe);
    expect(held || stored).toBe(false);
    expect(ada.player.rewardedPickaxeReceipts.has('req-gold-1')).toBe(false);
    expect(ada.sink.payloads.filter((payload) => (
      (payload as { type?: string; reason?: string }).type === 'rewarded_pickaxe'
      && (payload as { reason?: string }).reason === 'disabled'
    )).length).toBeGreaterThanOrEqual(3);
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

  it('clears leftover rewarded pickaxe pending on cancel, expiry, and disconnect', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();

    ada.player.pendingRewardedPickaxe = { requestId: 'req-old-1', preparedAt: ctx.now() };
    ctx.world.handleRewardedPickaxe(ada.player, 'cancel', 'req-old-1');
    expect(ada.player.pendingRewardedPickaxe).toBeUndefined();
    ctx.world.handleRewardedPickaxe(ada.player, 'claim', 'req-old-1');
    expect(ada.player.inventory.slots.some((stack) => stack?.itemId === ItemId.GoldenPickaxe)).toBe(false);

    ada.player.pendingRewardedPickaxe = { requestId: 'req-new-2', preparedAt: ctx.now() };
    ctx.world.handleRewardedPickaxe(ada.player, 'cancel', 'req-old-1');
    ctx.world.handleRewardedPickaxe(ada.player, 'cancel', 'req-old-1');
    expect(ada.player.pendingRewardedPickaxe?.requestId).toBe('req-new-2');

    ada.player.pendingRewardedPickaxe = { requestId: 'req-ttl-3', preparedAt: ctx.now() };
    ctx.advance(REWARDED_PICKAXE_PREPARE_TTL_MS);
    ctx.world.handleRewardedPickaxe(ada.player, 'claim', 'req-ttl-3');
    expect(ada.player.pendingRewardedPickaxe).toBeUndefined();
    expect(ada.player.inventory.slots.some((stack) => stack?.itemId === ItemId.GoldenPickaxe)).toBe(false);

    ctx.world.handleRewardedPickaxe(ada.player, 'prepare', 'req-retry-4');
    ctx.world.handleRewardedPickaxe(ada.player, 'prepare', 'req-retry-5');
    expect(ada.player.pendingRewardedPickaxe).toBeUndefined();
    expect(ada.sink.payloads.some((payload) => (payload as { reason?: string }).reason === 'disabled')).toBe(true);

    ada.player.pendingRewardedPickaxe = { requestId: 'req-drop-6', preparedAt: ctx.now() };
    const token = ada.player.sessionToken;
    ctx.world.disconnect(ada.player.id, true, ada.player.connectionId, 'connection_lost');
    expect(ada.player.pendingRewardedPickaxe).toBeUndefined();
    const resumed = ctx.world.join({ sink: new MemorySink(), sessionToken: token, name: 'Ada' });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.pendingRewardedPickaxe).toBeUndefined();
    ctx.world.handleRewardedPickaxe(resumed.player, 'claim', 'req-drop-6');
    expect(resumed.player.inventory.slots.some((stack) => stack?.itemId === ItemId.GoldenPickaxe)).toBe(false);
  });
});
