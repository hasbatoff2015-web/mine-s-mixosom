import { randomBytes, randomUUID } from 'node:crypto';
import { connect, createServer } from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readBan, upsertBan } from '../../server/admin/banAuthority';
import { AdminPanelHost } from '../../server/admin/panelHost';
import { AUTOCLICKER_ENFORCEMENT_DEFAULTS } from '../../server/anticheat/autoclicker/enforcementConfig';
import { TemporaryBanService } from '../../server/anticheat/autoclicker/temporaryBan';
import { loadServerConfig } from '../../server/config';
import { PostgresDatabase } from '../../server/db/database';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { createItemStack } from '../../src/inventory';
import { Vec3 } from '../../src/math/vec3';
import type { AttackAction } from '../../shared/playerActions';
import type { ClientInputMessage } from '../../shared/protocol';

const databaseUrl = process.env.FC_TEST_DATABASE_URL?.trim() ?? '';
const policy = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };
const evidence = {
  policyVersion: 'autoclicker-enforcement-v1',
  observationDurationMs: 7_000,
  validIntervalCount: 80,
  coefficientOfVariation: 0,
  madOverMedian: 0,
  repeatedIntervalRatio: 1,
  modeNeighborhoodRatio: 1,
  standardDeviationMs: 0,
  clientEvidenceQuality: 'good',
  serverEvidenceQuality: 'good',
  score: 90,
  triggeredFeatures: ['client:low_cv'],
  episodeStartedAtMonotonicMs: 1_000,
  decisionAtMonotonicMs: 8_000,
};

function assertSafeTestUrl(value: string): void {
  const parsed = new URL(value);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (name === '' || /prod/i.test(name) || name === 'template0' || name === 'template1') {
    throw new Error(`refusing database "${name}"`);
  }
}

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('invalid schema name');
  return `"${name}"`;
}

class MemorySink implements ConnectedSink {
  send(): void {}
}

function input(seq: number, yaw = 0, pitch = 0): ClientInputMessage {
  return {
    type: 'input', seq, clientTick: seq, forward: 0, right: 0, jump: false,
    sneak: false, sprint: false, descend: false, flySprint: false,
    yaw, pitch, selectedSlot: 0,
  };
}

function lookAt(attacker: ServerPlayer, target: ServerPlayer) {
  const origin = attacker.controller.eyePosition();
  const point = new Vec3(
    target.controller.position.x,
    target.controller.position.y + 0.9,
    target.controller.position.z,
  );
  const direction = point.sub(origin).normalize();
  return {
    yaw: Math.atan2(-direction.x, -direction.z),
    pitch: Math.asin(direction.y),
  };
}

function attack(
  actionSeq: number,
  commandSeq: number,
  target: ServerPlayer,
  look: { yaw: number; pitch: number },
  movementEpoch: number,
): AttackAction {
  return {
    kind: 'attack',
    actionSeq,
    commandSeq,
    selectedSlot: 0,
    yaw: look.yaw,
    pitch: look.pitch,
    targetId: target.id,
    targetRenderTick: commandSeq - 0.5,
    eyeAlpha: 0.4,
    movementEpoch,
    clientClickAtMs: 1_000 + (actionSeq - 4) * 50,
  };
}

describe.skipIf(databaseUrl === '')('autoclicker temporary ban postgres integration', () => {
  const schemas: string[] = [];
  const opened: PostgresDatabase[] = [];
  const worlds: WorldInstance[] = [];
  let admin: pg.Client | undefined;

  async function makeSchema(): Promise<string> {
    if (!admin) throw new Error('admin client missing');
    const name = `fc_ac_${randomBytes(8).toString('hex')}`;
    await admin.query(`CREATE SCHEMA ${quoteIdent(name)}`);
    schemas.push(name);
    return name;
  }

  function open(searchPath: string): PostgresDatabase {
    const database = new PostgresDatabase({
      url: databaseUrl,
      deploymentId: 'ac-temp-ban',
      poolMax: 4,
      searchPath,
    });
    opened.push(database);
    return database;
  }

  async function boot(database: PostgresDatabase, dataDir?: string, nowMonotonicMs?: () => number): Promise<WorldInstance> {
    const dir = dataDir ?? await mkdtemp(join(tmpdir(), 'fc-ac-pg-'));
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1',
        PORT: '0',
        WORLD: 'anarchy',
        SERVER_MODE: 'anarchy',
        WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8',
        CHUNK_VIEW_RADIUS: '1',
        TICK_RATE: '20',
        PERSIST_INTERVAL_MS: '60000',
        FC_AUTOCLICKER_ENFORCEMENT: '1',
      }),
      dataDir: dir,
      port: 0,
      loadBuiltinPlugins: false,
      pluginDir: join(dir, 'plugins'),
      adminIdentity: { enabled: true, ids: ['admin-owner', 'admin-colleague'] },
    }, { database, ...(nowMonotonicMs ? { nowMonotonicMs } : {}) });
    worlds.push(world);
    await world.initialize();
    return world;
  }

  beforeAll(async () => {
    assertSafeTestUrl(databaseUrl);
    admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
  }, 30_000);

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop().catch(() => undefined);
  });

  afterAll(async () => {
    for (const database of opened.splice(0)) await database.close().catch(() => undefined);
    if (!admin) return;
    try {
      for (const name of schemas) await admin.query(`DROP SCHEMA IF EXISTS ${quoteIdent(name)} CASCADE`);
    } finally {
      await admin.end().catch(() => undefined);
      admin = undefined;
    }
  }, 30_000);

  it('applies migration 0015 and keeps concurrent episode writes idempotent', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    await database.start();
    expect(database.appliedMigrations).toContain('0015');
    const columns = await database.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = 'admin_player_bans' AND column_name = 'expires_at'`,
      [schema],
    );
    expect(columns.rows).toHaveLength(1);

    const service = new TemporaryBanService(database, 'ac-temp-ban');
    const playerId = randomUUID();
    const input = {
      playerId,
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: `${playerId}:c:1`,
      durationMs: 1_800_000,
      evidence,
      policy,
    };
    const [first, second] = await Promise.all([service.apply(input), service.apply(input)]);
    expect([first.outcome, second.outcome]).toEqual(['committed', 'committed']);
    expect(first.replayed || second.replayed).toBe(true);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', playerId);
    expect(row?.banned).toBe(true);
    expect(row?.expiresAt).not.toBeNull();
    const audits = await database.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM admin_audit_log
       WHERE action = 'autoclicker_temp_ban' AND target_id = $1`,
      [playerId],
    );
    expect(audits.rows[0]?.count).toBe('1');
  });

  it('does not overwrite a permanent manual ban with a temporary ban', async () => {
    const database = open(await makeSchema());
    await database.start();
    const playerId = randomUUID();
    await upsertBan(database, {
      deploymentId: 'ac-temp-ban',
      worldId: 'anarchy',
      playerId,
      reason: 'manual',
      adminId: 'admin-owner',
    });
    const service = new TemporaryBanService(database, 'ac-temp-ban');
    const result = await service.apply({
      playerId,
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: `${playerId}:c:perm`,
      durationMs: 1_800_000,
      evidence,
      policy,
    });
    expect(result.outcome).toBe('committed');
    expect(result.skipped).toBe(true);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', playerId);
    expect(row?.banned).toBe(true);
    expect(row?.expiresAt).toBeNull();
    expect(row?.adminId).toBe('admin-owner');
  });

  it('restores a live temporary ban and its audit evidence after world restart', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-pg-'));
    const world = await boot(database, dir);
    const joined = world.join({ sink: new MemorySink(), name: 'Ada' });
    if ('error' in joined) throw new Error(joined.error);
    await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, `${joined.player.id}:c:restart`, evidence);
    const before = world.adminAutoclickerEnforcementView();
    expect(before.enabled).toBe(true);
    expect(before.postgres).toBe(true);
    expect(before.banCacheSynced).toBe(true);
    expect(before.activeTemporaryBans[0]?.appliedAt).toBeTruthy();
    const appliedAt = before.activeTemporaryBans[0]?.appliedAt;
    await world.stop();
    worlds.splice(worlds.indexOf(world), 1);

    const restarted = await boot(open(schema), dir);
    expect(restarted.isPlayerBanned(joined.player.id)).toBe(true);
    const after = restarted.adminAutoclickerEnforcementView();
    expect(after.activeTemporaryBans[0]?.appliedAt).toBe(appliedAt);
    expect(after.activeTemporaryBans[0]?.evidence).toMatchObject({ validIntervalCount: 80, score: 90 });
    const blocked = restarted.join({
      sink: new MemorySink(),
      name: 'Ada',
      sessionToken: joined.player.sessionToken,
    });
    expect(blocked).toEqual({ error: 'banned' });
  });

  it('restores v2 high-confidence evidence after world restart', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-pg-'));
    const world = await boot(database, dir);
    const joined = world.join({ sink: new MemorySink(), name: 'Ada' });
    if ('error' in joined) throw new Error(joined.error);
    await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, `${joined.player.id}:c:v2`, {
      ...evidence,
      evidenceFormat: 'autoclicker-high-confidence-v2',
      validClientIntervals: 80,
      validServerIntervals: 80,
      consideredServerIntervals: 80,
      validServerIntervalCoverage: 1,
      ingressBurstCount: 0,
      excludedServerIntervals: 0,
      detectorObservation: {
        status: 'observing',
        score: 0,
        triggeredFeatures: ['insufficient_samples'],
        note: 'Дополнительное наблюдение detector. Это не основание автоматической санкции.',
      },
      score: undefined,
      triggeredFeatures: undefined,
    });
    await world.stop();
    worlds.splice(worlds.indexOf(world), 1);

    const restarted = await boot(open(schema), dir);
    expect(restarted.isPlayerBanned(joined.player.id)).toBe(true);
    const after = restarted.adminAutoclickerEnforcementView();
    expect(after.activeTemporaryBans[0]?.evidence).toMatchObject({
      evidenceFormat: 'autoclicker-high-confidence-v2',
      validServerIntervalCoverage: 1,
      detectorObservation: { status: 'observing', score: 0 },
    });
  });

  it('writes a real PostgreSQL temporary ban from a live PvP click stream and blocks reconnect', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    let mono = 10_000;
    const world = await boot(database, undefined, () => mono);
    const attackerJoin = world.join({ sink: new MemorySink(), name: 'Attacker' });
    const victimJoin = world.join({ sink: new MemorySink(), name: 'Victim' });
    if ('error' in attackerJoin || 'error' in victimJoin) throw new Error('join failed');
    const attacker = attackerJoin.player;
    const victim = victimJoin.player;
    attacker.controller.teleport([20.5, 100, 20.5]);
    victim.controller.teleport([20.5, 100, 18.5]);
    world.world.setBlock(20, 99, 20, BlockId.Stone);
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    attacker.inventory.clear();
    attacker.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    const look = lookAt(attacker, victim);
    for (let seq = 1; seq <= 3; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
    }
    for (let seq = 4; seq <= 180; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
      world.attackSequenced(attacker, attack(seq, seq, victim, look, attacker.movementEpoch));
      mono += 50;
      if (world.storedBan(attacker.id)) break;
    }
    const started = Date.now();
    while (!world.storedBan(attacker.id) && Date.now() - started < 3_000) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(world.storedBan(attacker.id)).toBe(true);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', attacker.id);
    expect(row?.banned).toBe(true);
    expect(row?.adminId).toBe('system:autoclicker');
    expect(row?.expiresAt).toBeTruthy();
    const view = world.adminAutoclickerEnforcementView();
    expect(view.lastDecisions[0]?.reason).toBe('ban_committed');
    expect(view.activeTemporaryBans[0]?.evidence).toMatchObject({
      evidenceFormat: 'autoclicker-high-confidence-v2',
    });
    expect((view.activeTemporaryBans[0]?.evidence as { score?: number } | undefined)?.score).toBeUndefined();
    const blocked = world.join({
      sink: new MemorySink(),
      name: 'Attacker',
      sessionToken: attacker.sessionToken,
    });
    expect(blocked).toEqual({ error: 'banned' });
  }, 30_000);

  it('writes a PostgreSQL ban from 30 ms clicks that reuse commandSeq', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    let mono = 10_000;
    const world = await boot(database, undefined, () => mono);
    const attackerJoin = world.join({ sink: new MemorySink(), name: 'Attacker' });
    const victimJoin = world.join({ sink: new MemorySink(), name: 'Victim' });
    if ('error' in attackerJoin || 'error' in victimJoin) throw new Error('join failed');
    const attacker = attackerJoin.player;
    const victim = victimJoin.player;
    attacker.controller.teleport([20.5, 100, 20.5]);
    victim.controller.teleport([20.5, 100, 18.5]);
    world.world.setBlock(20, 99, 20, BlockId.Stone);
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    attacker.inventory.clear();
    attacker.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    const look = lookAt(attacker, victim);
    for (let seq = 1; seq <= 3; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
    }
    let actionSeq = 4;
    let commandSeq = 3;
    let sinceTick = 50;
    for (let step = 0; step < 280; step += 1) {
      if (sinceTick >= 50) {
        commandSeq += 1;
        world.applyInput(attacker, input(commandSeq, look.yaw, look.pitch));
        world.applyInput(victim, input(commandSeq));
        world.tick();
        sinceTick = 0;
      }
      world.attackSequenced(attacker, {
        ...attack(actionSeq, commandSeq, victim, look, attacker.movementEpoch),
        clientClickAtMs: 1_000 + step * 30,
      });
      actionSeq += 1;
      mono += 30;
      sinceTick += 30;
      if (world.storedBan(attacker.id)) break;
    }
    const events = world.autoclicker.sessionEvents(attacker.id, attacker.connectionId);
    expect(events.some((event, index) => index > 0 && event.commandSeq === events[index - 1]!.commandSeq)).toBe(true);
    expect(events.every((event) => event.batch === false)).toBe(true);
    const started = Date.now();
    while (!world.storedBan(attacker.id) && Date.now() - started < 3_000) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(world.storedBan(attacker.id)).toBe(true);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', attacker.id);
    expect(row?.banned).toBe(true);
    expect(row?.adminId).toBe('system:autoclicker');
    const blocked = world.join({
      sink: new MemorySink(),
      name: 'Attacker',
      sessionToken: attacker.sessionToken,
    });
    expect(blocked).toEqual({ error: 'banned' });
  }, 30_000);

  it('lets the existing unban action clear an automatic temporary ban', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    const world = await boot(database);
    const joined = world.join({ sink: new MemorySink(), name: 'Ada' });
    if ('error' in joined) throw new Error(joined.error);
    await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, `${joined.player.id}:c:unban`, evidence);
    expect(world.storedBan(joined.player.id)).toBe(true);
    const host = new AdminPanelHost(world, () => undefined, database, 'ac-temp-ban');
    const cleared = await host.unban('admin-owner', joined.player.id, 'ошибка детектора', randomUUID());
    expect(cleared).toMatchObject({ ok: true, banned: false });
    expect(world.storedBan(joined.player.id)).toBe(false);
    expect(world.adminAutoclickerEnforcementView().activeTemporaryBans).toHaveLength(0);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', joined.player.id);
    expect(row?.banned).toBe(false);
  });

  it('treats a dropped PostgreSQL connection during COMMIT as unknown and reconciles', async () => {
    const schema = await makeSchema();
    const proxy = await startCommitDropProxy(databaseUrl);
    try {
      const database = new PostgresDatabase({
        url: proxy.url,
        deploymentId: 'ac-temp-ban',
        poolMax: 2,
        searchPath: schema,
      });
      opened.push(database);
      await database.start();
      proxy.dropCommit = true;
      const service = new TemporaryBanService(database, 'ac-temp-ban');
      const playerId = randomUUID();
      const input = {
        playerId,
        serverMode: 'anarchy',
        worldId: 'anarchy',
        caseId: 'case',
        episodeKey: `${playerId}:c:drop`,
        durationMs: 1_800_000,
        evidence,
        policy,
      };
      const unknown = await service.apply(input);
      expect(unknown.outcome).toBe('outcome_unknown');
      await database.close();
      proxy.dropCommit = false;
      const recovered = open(schema);
      await recovered.start();
      const reconciled = await new TemporaryBanService(recovered, 'ac-temp-ban').reconcile(input);
      expect(reconciled.outcome).toBe('committed');
      expect(reconciled.row?.banned).toBe(true);
      const row = await readBan(recovered, 'ac-temp-ban', 'anarchy', playerId);
      expect(row?.banned).toBe(true);
      expect(row?.adminId).toBe('system:autoclicker');
      expect(row?.expiresAt).not.toBeNull();
    } finally {
      await proxy.close();
    }
  });

  it('lets a short temporary ban expire without restarting the world', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    const world = await boot(database);
    const playerId = randomUUID();
    const service = new TemporaryBanService(database, 'ac-temp-ban');
    const applied = await service.apply({
      playerId,
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: `${playerId}:c:expire`,
      durationMs: 1_500,
      evidence,
      policy,
    });
    expect(applied.outcome).toBe('committed');
    expect(applied.row?.banned).toBe(true);
    expect(world.syncBanCache(playerId, applied.row)).toBe(true);
    expect(world.isPlayerBanned(playerId)).toBe(true);
    expect(world.banView(playerId).banned).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 1_800));
    expect(world.isPlayerBanned(playerId)).toBe(false);
    expect(world.banView(playerId).banned).toBe(false);
    expect(world.adminAutoclickerEnforcementView().activeTemporaryBans).toHaveLength(0);
  });
});

async function startCommitDropProxy(targetUrl: string): Promise<{
  url: string;
  dropCommit: boolean;
  close: () => Promise<void>;
}> {
  const target = new URL(targetUrl);
  const state = { dropCommit: false };
  const server = createServer((socket) => {
    const upstream = connect({
      host: target.hostname,
      port: Number(target.port || 5432),
    });
    const dropIfCommit = (chunk: Buffer, fromClient: boolean) => {
      if (fromClient && state.dropCommit && chunk.toString('utf8').includes('COMMIT')) {
        socket.destroy();
        upstream.destroy();
        return true;
      }
      return false;
    };
    socket.on('data', (chunk) => {
      if (!dropIfCommit(chunk, true)) upstream.write(chunk);
    });
    upstream.on('data', (chunk: Buffer) => socket.write(chunk));
    socket.on('error', () => undefined);
    upstream.on('error', () => undefined);
    socket.on('close', () => upstream.destroy());
    upstream.on('close', () => socket.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('proxy failed to bind');
  const user = encodeURIComponent(decodeURIComponent(target.username));
  const password = encodeURIComponent(decodeURIComponent(target.password));
  const dbName = target.pathname.replace(/^\//, '');
  return {
    get dropCommit() { return state.dropCommit; },
    set dropCommit(value: boolean) { state.dropCommit = value; },
    url: `postgresql://${user}:${password}@127.0.0.1:${address.port}/${dbName}`,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}
