import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { AFK_AFTER_MS, AFK_KICK_AFTER_MS, DISCONNECT_GRACE_MS } from '../../shared/playerLifecycle';
import { PVP_DURATION_MS } from '../../shared/playerRules';
import { ItemId } from '../../src/items';
import { PLAYER_EYE_HEIGHT } from '../../src/core/constants';
import type { ClientInputMessage } from '../../shared/protocol';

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

  it('grants one golden pickaxe per request and keeps it when the inventory is full', async () => {
    const ctx = await boot();
    const ada = join(ctx.world, 'Ada');
    ada.player.inventory.clear();
    for (let slot = 0; slot < ada.player.inventory.slots.length; slot += 1) {
      ada.player.inventory.setSlot(slot, { itemId: 'cobblestone', count: 64 });
    }
    ctx.world.handleRewardedPickaxe(ada.player, 'prepare', 'req-gold-1');
    ctx.world.handleRewardedPickaxe(ada.player, 'claim', 'req-gold-1');
    ctx.world.handleRewardedPickaxe(ada.player, 'claim', 'req-gold-1');
    const held = ada.player.heldReturns.some((stack) => stack.itemId === ItemId.GoldenPickaxe);
    const stored = ada.player.inventory.slots.some((stack) => stack?.itemId === ItemId.GoldenPickaxe);
    expect(held || stored).toBe(true);
    expect(ada.player.rewardedPickaxeReceipts.has('req-gold-1')).toBe(true);

    ctx.world.playerRules.acceptPvp(ada.player.id, 'bob', ctx.now());
    ctx.world.handleRewardedPickaxe(ada.player, 'prepare', 'req-gold-2');
    expect(ada.sink.payloads.some((payload) => (
      (payload as { type?: string; reason?: string }).type === 'rewarded_pickaxe'
      && (payload as { reason?: string }).reason === 'combat'
    ))).toBe(true);
  });
});
