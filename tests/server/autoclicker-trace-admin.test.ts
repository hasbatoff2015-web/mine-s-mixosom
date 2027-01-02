import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { createItemStack } from '../../src/inventory';
import { Vec3 } from '../../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { AdminHttpServer } from '../../server/admin/http';
import { AdminPanelHost } from '../../server/admin/panelHost';
import { digestAdminSecret, generateAdminSecret, type AdminCredential } from '../../server/admin/credentials';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { AUTOCLICKER_CONFIG } from '../../server/anticheat/autoclicker/config';
import { extractIntervalSeries } from '../../server/anticheat/autoclicker/detector';
import { AUTOCLICKER_TRACE_MAX_SESSIONS, AUTOCLICKER_TRACE_TTL_MS, replayTraceIntervals } from '../../server/anticheat/autoclicker/intervalTrace';
import { usableInterval } from '../../server/anticheat/autoclicker/intervalStats';
import type { AttackAction } from '../../shared/playerActions';
import type { ClientInputMessage } from '../../shared/protocol';
import type { Database, DbQueryResult, Queryable } from '../../server/db/types';

class MemorySink implements ConnectedSink {
  send(): void {}
}

class DisabledDb implements Database {
  enabled = false;
  deploymentId = 'dev';
  appliedMigrations: readonly string[] = [];
  async start(): Promise<void> {}
  async close(): Promise<void> {}
  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> { return fn(this); }
  async query<T = Record<string, unknown>>(): Promise<DbQueryResult<T>> { return { rows: [], rowCount: 0 }; }
}

function credentials(owner: string, colleague: string): readonly [AdminCredential, AdminCredential] {
  return [
    { adminId: 'admin-owner', digest: digestAdminSecret(owner) },
    { adminId: 'admin-colleague', digest: digestAdminSecret(colleague) },
  ];
}

function raw(options: {
  port: number;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const payload = options.body === undefined ? undefined : Buffer.from(options.body);
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1',
      port: options.port,
      method: options.method ?? 'GET',
      path: options.path ?? '/admin/',
      headers: {
        Host: `127.0.0.1:${options.port}`,
        ...(payload ? { 'Content-Length': String(payload.length) } : {}),
        ...(options.headers ?? {}),
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode ?? 0,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end(payload);
  });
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
  const point = new Vec3(target.controller.position.x, target.controller.position.y + 0.9, target.controller.position.z);
  const direction = point.sub(origin).normalize();
  return { yaw: Math.atan2(-direction.x, -direction.z), pitch: Math.asin(direction.y) };
}

describe('autoclicker DEV trace admin api', { timeout: 30_000 }, () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];
  const servers: AdminHttpServer[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await server.stop().catch(() => undefined);
    for (const world of worlds.splice(0)) await world.stop().catch(() => undefined);
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(env: Record<string, string>, extras: { maxPlayers?: string; nowMs?: () => number } = {}) {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-trace-'));
    dirs.push(dir);
    let mono = 10_000;
    let wall = 1_000_000;
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', SERVER_MODE: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: extras.maxPlayers ?? '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
        ...env,
      }, process.cwd()),
      dataDir: dir,
      port: 0,
      pluginDir: join(dir, 'no-plugins'),
      loadExamplePlugin: false,
      loadBuiltinPlugins: false,
      adminIdentity: { enabled: true, ids: ['admin-owner', 'admin-colleague'] },
    }, {
      database: new DisabledDb(),
      nowMonotonicMs: () => mono,
      nowMs: extras.nowMs ?? (() => wall),
    });
    worlds.push(world);
    await world.initialize();
    const root = await mkdtemp(join(tmpdir(), 'fc-admin-trace-'));
    dirs.push(root);
    await mkdir(join(root, 'assets'), { recursive: true });
    await writeFile(join(root, 'index.html'), '<!doctype html><title>Панель</title>');
    const owner = generateAdminSecret();
    const server = new AdminHttpServer({
      port: 0,
      credentials: credentials(owner, generateAdminSecret()),
      assetsRoot: root,
      panel: new AdminPanelHost(world, () => undefined, world.database, 'dev'),
      inspect: () => null,
      describe: () => ({ serverMode: 'anarchy', worldId: 'anarchy' }),
    });
    servers.push(server);
    await server.start();
    return {
      world,
      server,
      owner,
      tick: (ms: number) => { mono += ms; },
      advanceWall: (ms: number) => { wall += ms; },
    };
  }

  async function login(server: AdminHttpServer, owner: string) {
    const origin = `http://127.0.0.1:${server.port}`;
    const response = await raw({
      port: server.port,
      method: 'POST',
      path: '/admin/api/login',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: owner }),
    });
    const cookie = String(response.headers['set-cookie']?.[0] ?? response.headers['set-cookie']);
    const session = cookie.slice(0, cookie.indexOf(';'));
    const csrf = JSON.parse(response.body).csrfToken as string;
    return { origin, session, csrf };
  }

  async function fight(
    world: WorldInstance,
    clicks: number,
    tick: (ms: number) => void,
    clientAt: (index: number) => number | undefined = (index) => 1_000 + index * 50,
  ) {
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
    for (let seq = 4; seq < 4 + clicks; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
      const stamp = clientAt(seq - 4);
      const attack: AttackAction = {
        kind: 'attack', actionSeq: seq, commandSeq: seq, selectedSlot: 0,
        yaw: look.yaw, pitch: look.pitch, targetId: victim.id, targetRenderTick: world.tickNumber - 0.5,
        eyeAlpha: 0.4, movementEpoch: attacker.movementEpoch,
        ...(stamp === undefined ? {} : { clientClickAtMs: stamp }),
      };
      world.attackSequenced(attacker, attack);
      tick(50);
    }
    return attacker;
  }

  async function mark(
    server: AdminHttpServer,
    auth: { origin: string; session: string; csrf: string },
    playerId: string,
    label: string,
    extras: { csrf?: boolean } = {},
  ) {
    return raw({
      port: server.port,
      method: 'POST',
      path: '/admin/api/autoclicker/trace/mark',
      headers: {
        Origin: auth.origin,
        Cookie: auth.session,
        ...(extras.csrf === false ? {} : { 'X-CSRF-Token': auth.csrf }),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ playerId, label }),
    });
  }

  it('rejects unauthenticated export and hides traces when capture is off', async () => {
    const { world, server, owner, tick } = await boot({ FC_DEPLOYMENT_ID: 'dev' });
    const attacker = await fight(world, 8, tick);
    const denied = await raw({ port: server.port, path: `/admin/api/autoclicker/trace?playerId=${attacker.id}` });
    expect(denied.status).toBe(401);
    const auth = await login(server, owner);
    const hidden = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(hidden.status).toBe(404);
    expect(hidden.body).not.toContain('clientIntervalMs');
  });

  it('exports only the selected DEV session and accepts fixed markers', async () => {
    const { world, server, owner, tick } = await boot({
      FC_DEPLOYMENT_ID: 'dev',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    });
    const attacker = await fight(world, 45, tick);
    const auth = await login(server, owner);
    const marked = await raw({
      port: server.port,
      method: 'POST',
      path: '/admin/api/autoclicker/trace/mark',
      headers: { Origin: auth.origin, Cookie: auth.session, 'X-CSRF-Token': auth.csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: attacker.id, label: 'manual_start' }),
    });
    expect(marked.status).toBe(200);
    const bad = await raw({
      port: server.port,
      method: 'POST',
      path: '/admin/api/autoclicker/trace/mark',
      headers: { Origin: auth.origin, Cookie: auth.session, 'X-CSRF-Token': auth.csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: attacker.id, label: 'free text' }),
    });
    expect(bad.status).toBe(400);
    const exported = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(exported.status).toBe(200);
    const body = JSON.parse(exported.body) as {
      format: string;
      rows: Array<{ seq: number; evaluation: boolean; clientIntervalMs: number | null }>;
      markers: Array<{ label: string }>;
    };
    expect(body.format).toBe('autoclicker-interval-trace-v1');
    expect(body.rows.length).toBe(45);
    expect(body.rows.filter((row) => row.evaluation).map((row) => row.seq)).toEqual([21, 29, 37, 45]);
    expect(body.rows[0]?.clientIntervalMs).toBeNull();
    expect(body.markers.map((marker) => marker.label)).toEqual(['manual_start']);
    expect(exported.body).not.toContain(attacker.id);
    expect(exported.body).not.toContain(attacker.connectionId);
    expect(exported.body).not.toContain('Attacker');

    world.disconnect(attacker.id);
    const after = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(after.status).toBe(200);
    expect(JSON.parse(after.body).rows.length).toBe(45);
    expect(JSON.parse(after.body).rows[0].clientReason).toBe('segment_start');
    expect(JSON.parse(after.body).rows[1].clientAccepted).toBe(true);
    expect(JSON.parse(after.body).rows[1].clientTelemetryValid).toBe(true);
  });

  it('records detector-usable client bounds and replays the same intervals', async () => {
    const { world, server, owner, tick } = await boot({
      FC_DEPLOYMENT_ID: 'dev',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    });
    const stamps = [1_000, 1_050, 1_050 + 1_499, 1_050 + 1_499 + 1_500, 1_050 + 1_499 + 1_500 + 1_501, 1_050 + 1_499 + 1_500 + 1_501 + 5_000];
    const attacker = await fight(world, stamps.length, tick, (index) => stamps[index]);
    const auth = await login(server, owner);
    const exported = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(exported.status).toBe(200);
    const body = JSON.parse(exported.body) as {
      rows: Array<{
        clientIntervalMs: number | null;
        clientAccepted: boolean;
        clientTelemetryValid: boolean;
        clientReason: string;
      }>;
    };
    expect(body.rows[0]?.clientReason).toBe('segment_start');
    expect(body.rows[0]?.clientReason).not.toBe('ok');
    const byDelta = new Map(body.rows.filter((row) => row.clientIntervalMs != null).map((row) => [row.clientIntervalMs, row]));
    expect(byDelta.get(1_499)).toMatchObject({ clientAccepted: true, clientTelemetryValid: true, clientReason: 'accepted' });
    expect(byDelta.get(1_500)).toMatchObject({ clientAccepted: true, clientTelemetryValid: true, clientReason: 'accepted' });
    expect(byDelta.get(1_501)).toMatchObject({ clientAccepted: false, clientTelemetryValid: true, clientReason: 'above_max_interval' });
    expect(byDelta.get(5_000)).toMatchObject({ clientAccepted: false, clientTelemetryValid: true, clientReason: 'above_max_interval' });
    const events = world.autoclicker.sessionEvents(attacker.id, attacker.connectionId);
    const detector = extractIntervalSeries(events).clientIntervals.filter((interval) => usableInterval(interval));
    expect(replayTraceIntervals(body.rows as never).clientIntervals).toEqual(detector);
    expect(AUTOCLICKER_CONFIG.maxIntervalMs).toBe(1_500);
  });

  it('covers pairwise client rejection reasons on the live world path', async () => {
    const { world, server, owner, tick } = await boot({
      FC_DEPLOYMENT_ID: 'dev',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    });
    const attacker = await fight(world, 6, tick, (index) => {
      if (index === 1) return undefined;
      if (index === 2) return 1_000;
      if (index === 3) return 1_004;
      if (index === 4) return -5;
      return 1_000 + index * 50;
    });
    const auth = await login(server, owner);
    const exported = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    const rows = JSON.parse(exported.body).rows as Array<{ clientReason: string; clientIntervalMs: number | null }>;
    expect(rows[0]?.clientReason).toBe('segment_start');
    expect(rows[1]?.clientReason).toBe('current_missing');
    expect(rows[2]?.clientReason).toBe('previous_missing');
    expect(rows[3]?.clientReason).toBe('below_min_interval');
    expect(rows[4]?.clientReason).toBe('current_invalid');
    expect(rows[5]?.clientReason).toBe('previous_invalid');
    expect(rows.every((row) => row.clientIntervalMs != null || row.clientReason !== 'accepted')).toBe(true);
  });

  it('runs the full marker cycle over HTTP and rejects illegal order, CSRF, and auth', async () => {
    const { world, server, owner, tick } = await boot({
      FC_DEPLOYMENT_ID: 'dev',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    });
    const attacker = await fight(world, 8, tick);
    const denied = await raw({
      port: server.port,
      method: 'POST',
      path: '/admin/api/autoclicker/trace/mark',
      headers: { Origin: `http://127.0.0.1:${server.port}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: attacker.id, label: 'manual_start' }),
    });
    expect(denied.status).toBe(401);
    const auth = await login(server, owner);
    expect((await mark(server, auth, attacker.id, 'automation_end')).status).toBe(400);
    expect((await mark(server, auth, attacker.id, 'manual_start', { csrf: false })).status).toBe(403);
    expect((await mark(server, auth, attacker.id, 'manual_start')).status).toBe(200);
    expect((await mark(server, auth, attacker.id, 'automation_start')).status).toBe(200);
    expect((await mark(server, auth, attacker.id, 'manual_start')).status).toBe(400);
    expect((await mark(server, auth, attacker.id, 'automation_start')).status).toBe(400);
    expect((await mark(server, auth, attacker.id, 'automation_end')).status).toBe(200);
    expect((await mark(server, auth, attacker.id, 'automation_end')).status).toBe(400);
    const exported = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(JSON.parse(exported.body).markers.map((marker: { label: string }) => marker.label)).toEqual([
      'manual_start', 'automation_start', 'automation_end',
    ]);
    expect(exported.body).not.toContain(attacker.id);
    expect(exported.body).not.toContain(attacker.connectionId);
  });

  it('keeps disconnected traces until TTL, hides them after reconnect, and bounds sessions', async () => {
    const { world, server, owner, tick, advanceWall } = await boot({
      FC_DEPLOYMENT_ID: 'dev',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    }, { maxPlayers: '32' });
    const attacker = await fight(world, 8, tick);
    const auth = await login(server, owner);
    const token = attacker.sessionToken;
    world.disconnect(attacker.id);
    const afterDisconnect = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(afterDisconnect.status).toBe(200);

    const resumed = world.join({ sink: new MemorySink(), name: 'Attacker', sessionToken: token });
    if ('error' in resumed) throw new Error(resumed.error);
    const duringReconnect = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(duringReconnect.status).toBe(404);

    world.disconnect(attacker.id);
    advanceWall(300_001);
    world.tick();
    const afterSweep = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(afterSweep.status).toBe(200);
    expect(JSON.parse(afterSweep.body).rows.length).toBe(8);

    tick(AUTOCLICKER_TRACE_TTL_MS + 1);
    const expired = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(expired.status).toBe(404);
  });

  it('evicts old disconnected sessions without leaving a stale export', async () => {
    const { world, server, owner, tick } = await boot({
      FC_DEPLOYMENT_ID: 'dev',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    }, { maxPlayers: '32' });
    const auth = await login(server, owner);
    const ids: string[] = [];
    for (let i = 0; i < AUTOCLICKER_TRACE_MAX_SESSIONS + 1; i += 1) {
      const next = await fight(world, 2, tick);
      ids.push(next.id);
      world.disconnect(next.id);
    }
    expect(world.autoclickerIntervalTrace.sessionCount()).toBe(AUTOCLICKER_TRACE_MAX_SESSIONS);
    const evicted = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${ids[0]}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(evicted.status).toBe(404);
    const kept = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${ids.at(-1)}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(kept.status).toBe(200);
    expect(JSON.parse(kept.body).rows.length).toBe(2);
  });

  it('refuses production export even if the trace flag is set', async () => {
    const { world, server, owner, tick } = await boot({
      FC_DEPLOYMENT_ID: 'prod',
      FC_AUTOCLICKER_INTERVAL_TRACE: '1',
    });
    expect(world.config.autoclickerIntervalTrace).toBe(false);
    const attacker = await fight(world, 8, tick);
    const auth = await login(server, owner);
    const hidden = await raw({
      port: server.port,
      path: `/admin/api/autoclicker/trace?playerId=${attacker.id}`,
      headers: { Origin: auth.origin, Cookie: auth.session },
    });
    expect(hidden.status).toBe(404);
    expect(hidden.body).not.toContain('rows');
  });
});
