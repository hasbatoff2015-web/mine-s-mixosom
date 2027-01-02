import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { Vec3 } from '../../src/math/vec3';
import { createItemStack } from '../../src/inventory';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import type { AttackAction } from '../../shared/playerActions';
import type { ClientInputMessage } from '../../shared/protocol';
import { MIGRATIONS, migrationChecksum } from '../../server/db/migrationManifest';
import type { Database, DbQueryResult, Queryable } from '../../server/db/types';

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function testConfig(dataDir: string, mode: 'anarchy' | 'peaceful' = 'anarchy') {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1', PORT: '0', WORLD: mode, SERVER_MODE: mode, WORLD_SEED: ANARCHY_WORLD_SEED,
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

function input(seq: number, yaw = 0, pitch = 0): ClientInputMessage {
  return {
    type: 'input', seq, clientTick: seq, forward: 0, right: 0, jump: false,
    sneak: false, sprint: false, descend: false, flySprint: false,
    yaw, pitch, selectedSlot: 0,
  };
}

function attack(actionSeq: number, commandSeq: number, target: ServerPlayer, extra: Partial<AttackAction> = {}): AttackAction {
  return {
    kind: 'attack', actionSeq, commandSeq, selectedSlot: 0,
    yaw: 0, pitch: 0, targetId: target.id, targetRenderTick: commandSeq - 0.5,
    eyeAlpha: 0.4, movementEpoch: 0,
    ...extra,
  };
}

describe('autoclicker world integration', { timeout: 30_000 }, () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(mode: 'anarchy' | 'peaceful' = 'anarchy') {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-'));
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir, mode));
    worlds.push(world);
    await world.initialize();
    const attackerSink = new MemorySink();
    const victimSink = new MemorySink();
    const a = world.join({ sink: attackerSink, name: 'Attacker' });
    const b = world.join({ sink: victimSink, name: 'Victim' });
    if ('error' in a || 'error' in b) throw new Error('join failed');
    a.player.controller.teleport([20.5, 100, 20.5]);
    b.player.controller.teleport([20.5, 100, 18.5]);
    world.world.setBlock(20, 99, 20, BlockId.Stone);
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    a.player.inventory.clear();
    a.player.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    for (let seq = 1; seq <= 3; seq += 1) {
      world.applyInput(a.player, input(seq));
      world.applyInput(b.player, input(seq));
      world.tick();
    }
    return { world, attacker: a.player, victim: b.player };
  }

  it('records a confirmed PvP attempt once, including misses, and ignores duplicates', async () => {
    const { world, attacker, victim } = await boot();
    const first = world.attackSequenced(attacker, attack(1, 3, victim, { clientClickAtMs: 1000, yaw: 3, pitch: 0 }));
    expect(first.status === 'resolved' || first.status === 'pending').toBe(true);
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBe(1);
    world.attackSequenced(attacker, attack(1, 3, victim, { clientClickAtMs: 1000 }));
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBe(1);
    const recorded = world.autoclicker.sessionEvents(attacker.id, attacker.connectionId)[0];
    expect(recorded?.targetId).toBe(victim.id);
    expect(recorded?.clientClickAtMs).toBe(1000);
  });

  it('does not record mobs, carts, air swings, peaceful mode, or spectator attackers', async () => {
    const pvp = await boot();
    pvp.world.attackSequenced(pvp.attacker, {
      kind: 'attack', actionSeq: 1, commandSeq: 3, selectedSlot: 0, yaw: 0, pitch: 0,
      eyeAlpha: 0.4, movementEpoch: pvp.attacker.movementEpoch,
    });
    expect(pvp.world.autoclicker.sessionEventCount(pvp.attacker.id, pvp.attacker.connectionId)).toBe(0);

    const mob = pvp.world.gameplay.mobs.spawn('zombie', new Vec3(20.5, 100, 18.5), { force: true });
    expect(mob).toBeTruthy();
    pvp.world.attackSequenced(pvp.attacker, {
      kind: 'attack', actionSeq: 2, commandSeq: 3, selectedSlot: 0, yaw: 0, pitch: 0,
      targetId: mob!.id, targetRenderTick: 2.5, eyeAlpha: 0.4, movementEpoch: pvp.attacker.movementEpoch,
    });
    expect(pvp.world.autoclicker.sessionEventCount(pvp.attacker.id, pvp.attacker.connectionId)).toBe(0);

    pvp.world.world.setBlock(20, 100, 18, BlockId.Rail);
    const cart = pvp.world.gameplay.minecarts.spawn(20, 100, 18);
    expect(cart).toBeTruthy();
    pvp.world.attackSequenced(pvp.attacker, {
      kind: 'attack', actionSeq: 3, commandSeq: 3, selectedSlot: 0, yaw: 0, pitch: 0,
      cartId: cart!.id, eyeAlpha: 0.4, movementEpoch: pvp.attacker.movementEpoch,
    });
    expect(pvp.world.autoclicker.sessionEventCount(pvp.attacker.id, pvp.attacker.connectionId)).toBe(0);

    pvp.attacker.gamemode = 'spectator';
    pvp.world.attackSequenced(pvp.attacker, attack(4, 3, pvp.victim, { movementEpoch: pvp.attacker.movementEpoch }));
    expect(pvp.world.autoclicker.sessionEventCount(pvp.attacker.id, pvp.attacker.connectionId)).toBe(0);

    const peaceful = await boot('peaceful');
    peaceful.world.attackSequenced(peaceful.attacker, attack(1, 3, peaceful.victim, {
      movementEpoch: peaceful.attacker.movementEpoch,
    }));
    expect(peaceful.world.autoclicker.sessionEventCount(peaceful.attacker.id, peaceful.attacker.connectionId)).toBe(0);
  });

  it('does not mark separate same-commandSeq PvP attempts as a transport batch', async () => {
    const { world, attacker, victim } = await boot();
    world.attackSequenced(attacker, attack(1, 3, victim, {
      movementEpoch: attacker.movementEpoch, clientClickAtMs: 1000,
    }));
    world.attackSequenced(attacker, attack(2, 3, victim, {
      movementEpoch: attacker.movementEpoch, clientClickAtMs: 1050,
    }));
    const events = world.autoclicker.sessionEvents(attacker.id, attacker.connectionId);
    expect(events).toHaveLength(2);
    expect(events[0]?.batch).toBe(false);
    expect(events[1]?.batch).toBe(false);
    expect(events[0]?.commandSeq).toBe(events[1]?.commandSeq);
    expect(events[0]?.actionSeq).not.toBe(events[1]?.actionSeq);
  });

  it('does not change hit resolution when telemetry is present', async () => {
    const withStamp = await boot();
    const without = await boot();
    const hpA = withStamp.victim.survival.health;
    const hpB = without.victim.survival.health;
    withStamp.world.attackSequenced(withStamp.attacker, attack(1, 3, withStamp.victim, {
      movementEpoch: withStamp.attacker.movementEpoch, clientClickAtMs: 50,
    }));
    without.world.attackSequenced(without.attacker, attack(1, 3, without.victim, {
      movementEpoch: without.attacker.movementEpoch,
    }));
    expect(withStamp.victim.survival.health).toBe(without.victim.survival.health);
    expect(hpA - withStamp.victim.survival.health).toBe(hpB - without.victim.survival.health);
  });

  it('records pending attacks at capture time and not again on resolve', async () => {
    const { world, attacker, victim } = await boot();
    world.applyInput(attacker, input(4));
    const pending = world.attackSequenced(attacker, attack(1, 4, victim, {
      movementEpoch: attacker.movementEpoch, beforeInput: true, targetRenderTick: 2.5,
    }));
    const afterCapture = world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId);
    world.tick();
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBe(afterCapture);
    expect(pending.status === 'pending' || pending.status === 'resolved').toBe(true);
  });

  it('clears the session on disconnect and keeps memory storage without postgres', async () => {
    const { world, attacker, victim } = await boot();
    world.attackSequenced(attacker, attack(1, 3, victim, { movementEpoch: attacker.movementEpoch }));
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBe(1);
    world.disconnect(attacker.id);
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBe(0);
    expect(world.adminAutoclickerIncidents().persistent).toBe(false);
    expect(world.adminAutoclickerIncidents().storage).toBe('memory');
  });

  it('stops recording before the final flush and closes the database after that save', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-stop-'));
    dirs.push(dir);
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    let writeStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      writeStarted = resolve;
    });
    const events: string[] = [];
    let armed = false;
    const database: Database = {
      enabled: true,
      deploymentId: 'dev',
      appliedMigrations: [],
      async start() {},
      async close() {
        events.push('close');
      },
      async query<T = Record<string, unknown>>(sql: string): Promise<DbQueryResult<T>> {
        if (sql.includes('INSERT INTO autoclicker_cases')) {
          events.push('write');
          if (armed) {
            writeStarted();
            await hold;
          }
        }
        return { rows: [], rowCount: 0 };
      },
      async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
        return fn(this);
      },
    };
    const world = new WorldInstance(testConfig(dir), { database });
    worlds.push(world);
    await world.initialize();
    const attackerSink = new MemorySink();
    const victimSink = new MemorySink();
    const a = world.join({ sink: attackerSink, name: 'Attacker' });
    const b = world.join({ sink: victimSink, name: 'Victim' });
    if ('error' in a || 'error' in b) throw new Error('join failed');
    a.player.controller.teleport([20.5, 100, 20.5]);
    b.player.controller.teleport([20.5, 100, 18.5]);
    world.world.setBlock(20, 99, 20, BlockId.Stone);
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    a.player.inventory.clear();
    a.player.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    for (let seq = 1; seq <= 3; seq += 1) {
      world.applyInput(a.player, input(seq));
      world.applyInput(b.player, input(seq));
      world.tick();
    }
    world.autoclicker.store.upsert({
      playerId: a.player.id,
      playerName: a.player.name,
      status: 'watch',
      score: 50,
      sampleCount: 20,
      evidence: { note: 'shutdown' } as never,
      nowIso: '2026-12-27T00:00:00.000Z',
    });
    await world.autoclicker.flush();
    armed = true;
    world.autoclicker.store.upsert({
      playerId: a.player.id,
      playerName: a.player.name,
      status: 'suspicious',
      score: 80,
      sampleCount: 40,
      evidence: { note: 'latest' } as never,
      nowIso: '2026-12-27T00:00:01.000Z',
    });
    const stopping = world.stop();
    await started;
    world.attackSequenced(a.player, attack(1, 3, b.player, { movementEpoch: a.player.movementEpoch }));
    expect(world.autoclicker.sessionEventCount(a.player.id, a.player.connectionId)).toBe(0);
    release();
    await stopping;
    expect(events.at(-1)).toBe('close');
    expect(events.lastIndexOf('write')).toBeLessThan(events.lastIndexOf('close'));
    expect(world.autoclicker.store.pendingPersistCount()).toBe(0);
  });

  it('keeps migration 0013 checksum-stable and isolated by name', () => {
    const migration = MIGRATIONS.find((row) => row.version === '0013');
    expect(migration?.name).toBe('autoclicker_cases');
    expect(migrationChecksum(migration!)).toMatch(/^[0-9a-f]{64}$/);
    expect(migration?.statements.join('\n')).toContain('autoclicker_cases');
    expect(migration?.statements.join('\n')).toContain('deployment_id, server_mode, world_id, last_seen_at');
  });
});
