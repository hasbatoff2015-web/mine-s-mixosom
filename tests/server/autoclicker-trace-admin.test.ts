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

  async function boot(env: Record<string, string>) {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-trace-'));
    dirs.push(dir);
    let mono = 10_000;
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', SERVER_MODE: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
        ...env,
      }, process.cwd()),
      dataDir: dir,
      port: 0,
      pluginDir: join(dir, 'no-plugins'),
      loadExamplePlugin: false,
      loadBuiltinPlugins: false,
      adminIdentity: { enabled: true, ids: ['admin-owner', 'admin-colleague'] },
    }, { database: new DisabledDb(), nowMonotonicMs: () => mono });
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
    return { world, server, owner, tick: (ms: number) => { mono += ms; } };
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

  async function fight(world: WorldInstance, clicks: number, tick: (ms: number) => void) {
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
      const attack: AttackAction = {
        kind: 'attack', actionSeq: seq, commandSeq: seq, selectedSlot: 0,
        yaw: look.yaw, pitch: look.pitch, targetId: victim.id, targetRenderTick: seq - 0.5,
        eyeAlpha: 0.4, movementEpoch: attacker.movementEpoch, clientClickAtMs: 1_000 + (seq - 4) * 50,
      };
      world.attackSequenced(attacker, attack);
      tick(50);
    }
    return attacker;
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
