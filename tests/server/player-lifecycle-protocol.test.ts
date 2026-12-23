import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { PROTOCOL_VERSION } from '../../shared/config';
import { SIMULATION_REVISION } from '../../shared/compatibility';
import { AFK_AFTER_MS } from '../../shared/playerLifecycle';
import { parseServerMessage, type ClientInputMessage, type ServerMessage } from '../../shared/protocol';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { AnarchyServer } from '../../server/AnarchyServer';
import { loadServerConfig } from '../../server/config';
import type { ServerPlayer } from '../../server/WorldInstance';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-lifecycle-proto-'));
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
      SERVER_MODE: 'anarchy',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: false,
    operators: [],
    serverMode: 'anarchy' as const,
  };
}

class TestClient {
  readonly messages: ServerMessage[] = [];
  socket: WebSocket | undefined;

  async connect(url: string, name: string): Promise<Extract<ServerMessage, { type: 'welcome' }>> {
    const socket = new WebSocket(url);
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    });
    socket.on('message', (data) => {
      const parsed = parseServerMessage(JSON.parse(String(data)));
      if (!('error' in parsed)) this.messages.push(parsed);
    });
    this.send({
      type: 'join',
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION,
      name,
    });
    return this.waitFor('welcome');
  }

  send(payload: unknown): void {
    this.socket?.send(JSON.stringify(payload));
  }

  async waitFor<T extends ServerMessage['type']>(type: T, timeoutMs = 5000): Promise<Extract<ServerMessage, { type: T }>> {
    const existing = this.messages.find((message) => message.type === type);
    if (existing) return existing as Extract<ServerMessage, { type: T }>;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`timed out waiting for ${type}`)), timeoutMs);
      const timer = setInterval(() => {
        const found = this.messages.find((message) => message.type === type);
        if (!found) return;
        clearInterval(timer);
        clearTimeout(timeout);
        resolve(found as Extract<ServerMessage, { type: T }>);
      }, 10);
    });
  }

  close(): void {
    this.socket?.close();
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

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

describe('anarchy AFK activity protocol', { timeout: 20_000 }, () => {
  const servers: AnarchyServer[] = [];
  const dirs: string[] = [];
  const clients: TestClient[] = [];

  afterEach(async () => {
    for (const client of clients.splice(0)) client.close();
    for (const server of servers.splice(0)) await server.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot() {
    const dir = await tempDir();
    dirs.push(dir);
    let now = 1_700_000_000_000;
    const server = new AnarchyServer(testConfig(dir), { nowMs: () => now });
    servers.push(server);
    await server.start();
    const client = new TestClient();
    clients.push(client);
    const welcome = await client.connect(server.wsUrl(), 'Ada');
    const player = [...server.world.players.values()][0]!;
    player.lastActivityAt = now;
    return {
      server,
      client,
      player,
      welcome,
      now: () => now,
      advance(ms: number) { now += ms; },
    };
  }

  async function markAfk(ctx: Awaited<ReturnType<typeof boot>>): Promise<void> {
    ctx.player.lastActivityAt = ctx.now();
    ctx.advance(AFK_AFTER_MS);
    ctx.server.world.tick();
    expect(ctx.player.afk).toBe(true);
  }

  it('does not clear AFK for idle input, ping, pose_resync, auth_link or rewarded packets', async () => {
    const ctx = await boot();
    await markAfk(ctx);
    const before = ctx.player.lastActivityAt;

    ctx.client.send(idleInput(1, ctx.player.lastLookYaw, ctx.player.lastLookPitch));
    ctx.client.send({ type: 'ping', t: 1 });
    ctx.client.send({ type: 'pose_resync' });
    ctx.client.send({ type: 'view', cx: 0, cz: 0, radius: 1 });
    ctx.client.send({ type: 'auth_link', proof: 'not-a-real-proof', requestId: 'auth-1' });
    ctx.client.send({ type: 'rewarded_tool', action: 'cancel', requestId: 'req-tool-xx' });
    ctx.client.send({ type: 'rewarded_tool', action: 'claim', requestId: 'req-tool-xx' });
    await waitFor(() => ctx.client.messages.some((message) => message.type === 'pong'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(before);
  });

  it('clears AFK for look, movement, mining and chat, and ignores an invalid break', async () => {
    const ctx = await boot();
    await markAfk(ctx);
    ctx.client.send(idleInput(2, 0.4, 0));
    await waitFor(() => ctx.player.afk === false);

    await markAfk(ctx);
    ctx.client.send({ ...idleInput(3, 0.4, 0), forward: 1 });
    await waitFor(() => ctx.player.afk === false);

    await markAfk(ctx);
    ctx.client.send({ ...idleInput(4, 0.4, 0), mining: true });
    await waitFor(() => ctx.player.afk === false);

    await markAfk(ctx);
    ctx.client.send({ type: 'chat', text: 'я тут' });
    await waitFor(() => ctx.player.afk === false);

    await markAfk(ctx);
    const before = ctx.player.lastActivityAt;
    ctx.client.send({
      type: 'break_block',
      x: 0,
      y: 0,
      z: 0,
      actionSeq: 1,
      targetX: 9,
      targetY: 9,
      targetZ: 9,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(before);

    ctx.client.send({
      type: 'action',
      kind: 'attack',
      actionSeq: 2,
      commandSeq: 0,
      selectedSlot: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(before);
  });

  it('does not clear AFK for rejected chat, unknown commands, stale auction views or future bow ticks', async () => {
    const ctx = await boot();
    await markAfk(ctx);
    const before = ctx.player.lastActivityAt;

    ctx.client.send({ type: 'chat', text: '/definitely-missing-command' });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(before);

    ctx.server.world.openAuction(ctx.player.id, 'browse');
    ctx.client.send({ type: 'auction_action', action: 'search', search: 'keep', viewSeq: 4 });
    await waitFor(() => ctx.player.afk === false);
    await markAfk(ctx);
    const staleBefore = ctx.player.lastActivityAt;
    ctx.client.send({ type: 'auction_action', action: 'search', search: 'old', viewSeq: 3 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(staleBefore);

    ctx.client.send({
      type: 'bow_release',
      actionSeq: 21,
      commandSeq: 0,
      selectedSlot: 0,
      yaw: 0,
      pitch: 0,
      renderTick: ctx.server.world.tickNumber + 4,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(staleBefore);

    ctx.client.send({ type: 'chat', text: 'снова тут' });
    await waitFor(() => ctx.player.afk === false);
  });

  it('does not clear AFK for an empty pickup packet', async () => {
    const ctx = await boot();
    await markAfk(ctx);
    const before = ctx.player.lastActivityAt;
    ctx.client.send({ type: 'pickup' });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(ctx.player.afk).toBe(true);
    expect(ctx.player.lastActivityAt).toBe(before);
  });

  it('does not AFK-kick an active chatter during ordinary play packets', async () => {
    const ctx = await boot();
    ctx.client.send({ type: 'chat', text: 'играем' });
    await waitFor(() => ctx.player.lastActivityAt === ctx.now());
    ctx.advance(AFK_AFTER_MS - 1);
    ctx.server.world.tick();
    expect(ctx.player.afk).toBe(false);
    expect(ctx.player.connected).toBe(true);
  });
});

export type { ServerPlayer };
