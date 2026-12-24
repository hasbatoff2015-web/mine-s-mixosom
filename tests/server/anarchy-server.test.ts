import { VoxelWorld } from '../../src/world/World';
import { SIMULATION_REVISION } from '../../shared/compatibility';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { DUEL_COUNTDOWN_MS } from '../../shared/duels';
import { PROTOCOL_VERSION } from '../../shared/config';
import { parseClientMessage, parseServerMessage, type ClientInputMessage, type ServerMessage } from '../../shared/protocol';
import { BlockId } from '../../src/blocks';
import { PLAYER_EYE_HEIGHT, PLAYER_NET_REACH } from '../../src/core/constants';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { SaveService } from '../../src/save/SaveService';
import { AnarchyServer } from '../../server/AnarchyServer';
import { loadServerConfig } from '../../server/config';
import { WorldInstance } from '../../server/WorldInstance';
import { createItemStack } from '../../src/inventory';
import { ItemId } from '../../src/items';
import { blockTargetFromHit } from '../../src/net/actionIntent';
import { Vec3 } from '../../src/math/vec3';
import type { Plugin, ServerAPI } from '../../server/PluginManager';
import { inputSeqAfterReconnect } from '../../src/core/onlineSession';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-anarchy-'));
}

function testConfig(dataDir: string, port = 0) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1',
      PORT: String(port),
      WORLD: 'anarchy',
      WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8',
      CHUNK_VIEW_RADIUS: '1',
      TICK_RATE: '20',
      PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    operators: ['Ada', 'Builder'],
  };
}

class TestClient {
  readonly messages: ServerMessage[] = [];
  private socket: WebSocket | undefined;

  async connect(url: string, extra?: { name?: string; sessionToken?: string }): Promise<Extract<ServerMessage, { type: 'welcome' }>> {
    const socket = new WebSocket(url);
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    });
    socket.on('message', (data) => {
      this.messages.push(JSON.parse(String(data)) as ServerMessage);
    });
    this.send({
      type: 'join',
      protocol: PROTOCOL_VERSION, simulationRevision: SIMULATION_REVISION,
      ...(extra?.name ? { name: extra.name } : {}),
      ...(extra?.sessionToken ? { sessionToken: extra.sessionToken } : {}),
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

  async waitForMatch<T extends ServerMessage['type']>(
    type: T,
    match: (message: Extract<ServerMessage, { type: T }>) => boolean,
    timeoutMs = 5000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const existing = this.messages.find((message) => message.type === type && match(message as Extract<ServerMessage, { type: T }>));
    if (existing) return existing as Extract<ServerMessage, { type: T }>;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`timed out waiting for ${type}`)), timeoutMs);
      const timer = setInterval(() => {
        const found = this.messages.find((message) => message.type === type && match(message as Extract<ServerMessage, { type: T }>));
        if (!found) return;
        clearInterval(timer);
        clearTimeout(timeout);
        resolve(found as Extract<ServerMessage, { type: T }>);
      }, 10);
    });
  }

  latest<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return [...this.messages].reverse().find((message) => message.type === type) as Extract<ServerMessage, { type: T }> | undefined;
  }

  close(): void {
    this.socket?.close();
  }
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

function moveInput(seq: number, extra: Partial<ClientInputMessage> = {}): ClientInputMessage {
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
    yaw: 0,
    pitch: 0,
    selectedSlot: 0,
    ...extra,
  };
}

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

describe('protocol validation', () => {
  it('rejects a stale protocol join', () => {
    expect(parseClientMessage({ type: 'join', protocol: 1, name: 'old' })).toEqual({
      error: 'incompatible_build',
    });
    expect(parseClientMessage({ type: 'join', protocol: 2, name: 'v2' })).toEqual({
      error: 'incompatible_build',
    });
    expect(parseClientMessage({ type: 'join', protocol: 3, name: 'v3' })).toEqual({
      error: 'incompatible_build',
    });
    expect(parseClientMessage({ type: 'join', protocol: PROTOCOL_VERSION, simulationRevision: SIMULATION_REVISION, name: 'ok' })).toMatchObject({
      type: 'join',
      protocol: PROTOCOL_VERSION, simulationRevision: SIMULATION_REVISION,
    });
  });
  it('rejects unknown message types and non-integer block coords', () => {
    expect(parseClientMessage({ type: 'explode_world' })).toEqual({ error: 'unknown message type explode_world' });
    expect(parseClientMessage({ type: 'break_block', x: 1.5, y: 2, z: 3 })).toEqual({
      error: 'block coordinates must be integers',
    });
    expect(parseClientMessage({ type: 'inventory_action', action: 'yeet' })).toEqual({ error: 'inventory_action.action invalid' });
    expect(parseClientMessage({ type: 'attack' })).toEqual({ type: 'attack' });
    expect(parseClientMessage({ type: 'input', seq: 1, forward: 99, right: 0, jump: false, sneak: false, sprint: false, descend: false, flySprint: false, yaw: 0, pitch: 0, selectedSlot: 3 })).toMatchObject({
      type: 'input',
      forward: 1,
      selectedSlot: 3,
    });
  });

  it('rejects unknown and malformed server messages instead of swallowing them', () => {
    expect(parseServerMessage({ type: 'teleport_all' })).toEqual({ error: 'unknown message type teleport_all' });
    expect(parseServerMessage({ type: 'player_state', tick: 1.5, players: [] })).toEqual({ error: 'player_state invalid' });
    expect(parseServerMessage({ type: 'block_result', ok: true, action: 'break', x: 1.2, y: 2, z: 3 })).toEqual({
      error: 'block_result coordinates invalid',
    });
    expect(parseServerMessage({ type: 'block_result', ok: false, action: 'break', x: 1, y: 2, z: 3, reason: 'reach' })).toEqual({
      type: 'block_result',
      ok: false,
      action: 'break',
      x: 1,
      y: 2,
      z: 3,
      reason: 'reach',
    });
    expect(parseServerMessage({
      type: 'claim_boundary',
      claimId: 'ada:spawn:1',
      name: 'spawn',
      worldId: 'anarchy',
      minX: 0,
      minY: 1,
      minZ: 2,
      maxX: 10,
      maxY: 20,
      maxZ: 30,
      durationMs: 10_000,
    })).toMatchObject({
      type: 'claim_boundary',
      claimId: 'ada:spawn:1',
      name: 'spawn',
      minX: 0,
      maxZ: 30,
      durationMs: 10_000,
    });
    expect(parseServerMessage({ type: 'claim_boundary', claimId: 'x' })).toEqual({ error: 'claim_boundary invalid' });
  });
});

describe('local authoritative Anarchy server', { timeout: 20_000 }, () => {
  const servers: AnarchyServer[] = [];
  const dirs: string[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await server.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(): Promise<AnarchyServer> {
    const dir = await tempDir();
    dirs.push(dir);
    const server = new AnarchyServer(testConfig(dir));
    servers.push(server);
    await server.start();
    return server;
  }

  it('rejects a V5 client before welcome and agrees on natural terrain with a current client', async () => {
    const server = await boot();
    const old = new WebSocket(server.wsUrl());
    const messages: unknown[] = [];
    await new Promise<void>((resolve, reject) => {
      old.once('error', reject);
      old.once('open', () => old.send(JSON.stringify({ type: 'join', protocol: 5, simulationRevision: 3, name: 'Old' })));
      old.on('message', data => messages.push(JSON.parse(String(data))));
      old.once('close', () => resolve());
    });
    expect(messages).toEqual([expect.objectContaining({ type: 'error', code: 'client_outdated' })]);
    expect(server.world.players.size).toBe(0);
    const client = new TestClient();
    try {
      const welcome = await client.connect(server.wsUrl(), { name: 'Current' });
      expect(welcome.simulationRevision).toBe(SIMULATION_REVISION);
      const local = new VoxelWorld(welcome.seed);
      local.restore({ timeOfDay: welcome.timeOfDay, modifications: welcome.modifications, chests: {}, furnaces: {} });
      for (const cx of [-4, -3]) {
        const a = local.getChunk(cx, -3)!;
        const b = server.world.world.getChunk(cx, -3)!;
        expect(a.blocks).toEqual(b.blocks);
      }
    } finally {
      client.close();
    }
  });

  it('starts, loads Anarchy, and serves status', async () => {
    const server = await boot();
    expect(server.world.readyState).toBe('READY');
    expect(server.world.seed).toBe(ANARCHY_WORLD_SEED);
    const response = await fetch(`http://127.0.0.1:${server.port}/status`);
    const status = await response.json() as { ready: boolean; world: string; mode: string; online: number };
    expect(status.ready).toBe(true);
    expect(status.world).toBe('anarchy');
    expect(status.mode).toBe('anarchy');
    expect(status.online).toBe(0);
  });

  it('sends active mining in a second client welcome and deduplicates accepted/rejected attack presentation on the wire', async () => {
    const server = await boot();
    const actor = new TestClient();
    const first = await actor.connect(server.wsUrl(), { name: 'Actor' });
    const player = server.world.connectedPlayers().find(p => p.id === first.playerId)!;
    player.controller.teleport([8.5, 100, 8.5]);
    player.inventory.setSlot(0, createItemStack('iron_pickaxe'));
    server.world.world.setBlock(8, 101, 5, BlockId.Stone);
    server.world.applyInput(player, moveInput(1, { mining: true }));
    const eye = player.controller.eyePosition();
    const hit = server.world.world.raycast(eye, new Vec3(8.5, 101.5, 5.5).sub(eye).normalize(), 5)!;
    expect(server.world.beginMining(player, blockTargetFromHit(hit), 1).ok).toBe(true);
    const observer = new TestClient();
    const welcome = await observer.connect(server.wsUrl(), { name: 'Observer' });
    const remote = welcome.players.find(p => p.id === player.id)!;
    expect(remote.presentation).toMatchObject({ heldItemId: 'iron_pickaxe', mining: { x: 8, y: 101, z: 5, blockId: BlockId.Stone } });
    expect(remote).not.toHaveProperty('inventory');
    actor.send({ type: 'attack', actionSeq: 2 });
    await observer.waitForMatch('player_state', message => message.players.some(p => p.id === player.id && p.presentation?.swingSeq === 1));
    actor.send({ type: 'attack', actionSeq: 2 });
    await actor.waitForMatch('action_result', message => message.actionSeq === 2 && !message.ok);
    expect(player.presentation().swingSeq).toBe(1);
    actor.send({ type: 'action', kind: 'attack', actionSeq: 3, commandSeq: 1, selectedSlot: 0, yaw: 0, pitch: 0 });
    await actor.waitForMatch('action_result', message => message.actionSeq === 3 && message.reason === 'invalid');
    expect(player.presentation().swingSeq).toBe(1);
    actor.send({ type: 'action', kind: 'block_break_abort', actionSeq: 4, commandSeq: 1 });
    await observer.waitForMatch('player_state', message => message.players.some(p => p.id === player.id && p.presentation?.mining === null));
    actor.close();
    await observer.waitForMatch('player_presence', message => message.playerId === player.id && message.connectionLost === true);
    observer.close();
  });

  it('clears observer Connection Lost after the same player reconnects and keeps snapshots moving', async () => {
    const server = await boot();
    const actor = new TestClient();
    const observer = new TestClient();
    const joined = await actor.connect(server.wsUrl(), { name: 'Returner' });
    await observer.connect(server.wsUrl(), { name: 'Watcher' });
    await observer.waitForMatch('player_state', (message) => message.players.some((player) => player.id === joined.playerId));

    actor.close();
    await observer.waitForMatch('player_presence', (message) => (
      message.playerId === joined.playerId && message.connectionLost === true
    ));
    expect(server.world.players.get(joined.playerId)?.connectionLost).toBe(true);

    const resumed = new TestClient();
    const welcome = await resumed.connect(server.wsUrl(), { name: 'Returner', sessionToken: joined.sessionToken });
    expect(welcome.playerId).toBe(joined.playerId);
    expect(server.world.onlineCount()).toBe(2);
    expect(server.world.players.size).toBe(2);
    expect(server.world.players.get(joined.playerId)?.connected).toBe(true);
    expect(server.world.players.get(joined.playerId)?.connectionLost).toBe(false);

    const cleared = await observer.waitForMatch('player_presence', (message) => (
      message.playerId === joined.playerId && message.connectionLost === false
    ));
    expect(cleared.afk).toBe(false);

    const origin = server.world.players.get(joined.playerId)!.controller.position.clone();
    resumed.send({
      type: 'input',
      seq: 1,
      forward: 1,
      right: 0,
      jump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      yaw: 0,
      pitch: 0,
      selectedSlot: 0,
    });
    await observer.waitForMatch('player_state', (message) => message.players.some((player) => (
      player.id === joined.playerId
      && player.connectionLost !== true
      && Math.hypot(player.x - origin.x, player.z - origin.z) > 0.05
    )));

    const live = new TestClient();
    const liveWelcome = await live.connect(server.wsUrl(), { name: 'Returner', sessionToken: joined.sessionToken });
    expect(liveWelcome.playerId).toBe(joined.playerId);
    await resumed.waitForMatch('error', (message) => message.code === 'session_taken');
    const afterResume = server.world.players.get(joined.playerId)!.controller.position.clone();
    resumed.send({
      type: 'input',
      seq: 2,
      forward: 1,
      right: 0,
      jump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      yaw: 0,
      pitch: 0,
      selectedSlot: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(server.world.players.get(joined.playerId)!.controller.position.distanceTo(afterResume)).toBeLessThan(0.05);
    expect(server.world.players.get(joined.playerId)?.connectionLost).toBe(false);
    expect(observer.messages.filter((message) => (
      message.type === 'player_presence'
      && message.playerId === joined.playerId
      && message.connectionLost === true
    ))).toHaveLength(1);

    live.close();
    observer.close();
  });

  it.each([false, true])('binds a framed attack (early=%s) over WebSocket and ignores forged coordinates and bare damage', async early => {
    const server = await boot();
    const actor = new TestClient();
    const observer = new TestClient();
    const welcome = await actor.connect(server.wsUrl(), { name: 'Actor' });
    const target = await observer.connect(server.wsUrl(), { name: 'Target' });
    const attacker = server.world.players.get(welcome.playerId)!;
    const victim = server.world.players.get(target.playerId)!;
    attacker.controller.teleport([20.5, 100, 20.5]);
    victim.controller.teleport([20.5, 100, 18.5]);
    for (const z of [18, 20]) server.world.world.setBlock(20, 99, z, BlockId.Stone);
    attacker.inventory.clear();
    const hp = victim.survival.health;
    const initial = server.world.tickNumber;
    await actor.waitForMatch('player_state', state => state.tick > initial);
    actor.send({ type: 'attack', actionSeq: 1 });
    await actor.waitForMatch('action_result', r => r.actionSeq === 1 && r.reason === 'invalid');
    expect(victim.survival.health).toBe(hp);
    for (const seq of early ? [1, 2] : [1, 2, 3]) actor.send(moveInput(seq));
    actor.send({
      type: 'action', kind: 'attack', actionSeq: 2, commandSeq: 3, selectedSlot: 0, yaw: 0, pitch: 0,
      targetId: target.playerId, targetRenderTick: server.world.tickNumber,
      ...(early ? { beforeInput: true } : {}),
      eyeAlpha: 0.5, movementEpoch: attacker.movementEpoch, eyeX: 97, eyeY: 97, eyeZ: 97,
    });
    if (early) actor.send(moveInput(3));
    const response = await actor.waitForMatch('action_result', r => r.actionSeq === 2);
    expect(response.combat?.result).toBe('hit');
    expect(victim.survival.health).toBeLessThan(hp);
    actor.close();
    observer.close();
  });

  it('assigns authoritative spawn on join and resumes without duplicates', async () => {
    const server = await boot();
    const client = new TestClient();
    const welcome = await client.connect(server.wsUrl(), { name: 'Alpha' });
    expect(welcome.you.x).toBeCloseTo(server.world.spawn[0], 5);
    expect(welcome.you.y).toBeCloseTo(server.world.spawn[1], 5);
    expect(welcome.you.z).toBeCloseTo(server.world.spawn[2], 5);
    expect(welcome.seed).toBe(ANARCHY_WORLD_SEED);
    expect(server.world.onlineCount()).toBe(1);
    client.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.world.onlineCount()).toBe(0);
    const resumed = new TestClient();
    const second = await resumed.connect(server.wsUrl(), { name: 'Alpha', sessionToken: welcome.sessionToken });
    expect(second.playerId).toBe(welcome.playerId);
    expect(server.world.onlineCount()).toBe(1);
    resumed.close();
  });

  it('live resume kicks the old socket and ignores its movement', async () => {
    const server = await boot();
    const first = new TestClient();
    const welcome = await first.connect(server.wsUrl(), { name: 'Alpha' });
    const second = new TestClient();
    const resumed = await second.connect(server.wsUrl(), { name: 'Alpha', sessionToken: welcome.sessionToken });
    expect(resumed.playerId).toBe(welcome.playerId);
    expect(server.world.onlineCount()).toBe(1);
    expect(server.activeSocketCount(welcome.playerId)).toBe(1);
    await first.waitForMatch('error', (message) => message.code === 'session_taken');

    const origin = server.world.players.get(welcome.playerId)!.controller.position.clone();
    first.send({
      type: 'input',
      seq: 1,
      forward: 1,
      right: 0,
      jump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      yaw: 0,
      pitch: 0,
      selectedSlot: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const afterStale = server.world.players.get(welcome.playerId)!.controller.position.clone();
    expect(afterStale.distanceTo(origin)).toBeLessThan(0.01);

    second.send({
      type: 'input',
      seq: 1,
      forward: 1,
      right: 0,
      jump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      yaw: 0,
      pitch: 0,
      selectedSlot: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const afterLive = server.world.players.get(welcome.playerId)!.controller.position.clone();
    expect(afterLive.distanceTo(origin)).toBeGreaterThan(0.05);

    first.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.world.onlineCount()).toBe(1);
    expect(server.activeSocketCount(welcome.playerId)).toBe(1);
    second.close();
  });

  it('lets two clients see each other, movement, break and place', async () => {
    const server = await boot();
    const a = new TestClient();
    const b = new TestClient();
    const welcomeA = await a.connect(server.wsUrl(), { name: 'Ada' });
    server.world.permissions.op(welcomeA.playerId);
    const welcomeB = await b.connect(server.wsUrl(), { name: 'B' });
    expect(welcomeB.players.some((player) => player.id === welcomeA.playerId)).toBe(true);
    await a.waitFor('player_joined');
    expect(a.latest('player_joined')?.player.id).toBe(welcomeB.playerId);

    const start = { x: welcomeA.you.x, z: welcomeA.you.z };
    a.send({
      type: 'input',
      seq: 1,
      forward: 1,
      right: 0,
      jump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      yaw: 0,
      pitch: 0,
      selectedSlot: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const moved = b.latest('player_state')?.players.find((player) => player.id === welcomeA.playerId);
    expect(moved).toBeDefined();
    expect(Math.hypot((moved?.x ?? 0) - start.x, (moved?.z ?? 0) - start.z)).toBeGreaterThan(0.05);

    a.send({ type: 'chat', text: '/gamemode creative' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const origin = [Math.floor(welcomeA.you.x), Math.floor(welcomeA.you.y), Math.floor(welcomeA.you.z)] as const;
    let placedAt: readonly [number, number, number] | undefined;
    let seq = 2;
    for (let dz = 1; dz <= 4 && !placedAt; dz += 1) {
      for (let dx = -2; dx <= 2 && !placedAt; dx += 1) {
        const x = origin[0] + dx;
        const y = origin[1] + 3;
        const z = origin[2] + dz;
        if (server.world.world.getBlock(x, y, z) !== BlockId.Air) continue;
        const look = lookAngles(welcomeA.you, x, y, z);
        a.send(moveInput(seq, look));
        seq += 1;
        a.send({ type: 'place_block', x, y, z, blockId: BlockId.Dirt });
        try {
          await a.waitForMatch('block_result', (message) => message.ok && message.action === 'place' && message.x === x && message.y === y && message.z === z, 400);
          placedAt = [x, y, z];
        } catch {
          /* try next cell */
        }
      }
    }
    expect(placedAt).toBeDefined();
    const [px, py, pz] = placedAt!;
    expect(server.world.world.getBlock(px, py, pz)).toBe(BlockId.Dirt);
    expect(a.messages.some((message) => message.type === 'block_update' && message.x === px && message.y === py && message.z === pz && message.blockId === BlockId.Dirt)).toBe(true);
    expect(b.messages.some((message) => message.type === 'block_update' && message.x === px && message.y === py && message.z === pz && message.blockId === BlockId.Dirt)).toBe(true);

    a.send({ type: 'break_block', x: px, y: py, z: pz });
    await a.waitForMatch('block_result', (message) => message.ok && message.action === 'break' && message.x === px && message.y === py && message.z === pz);
    expect(server.world.world.getBlock(px, py, pz)).toBe(BlockId.Air);
    expect(b.messages.some((message) => message.type === 'block_update' && message.x === px && message.y === py && message.z === pz && message.blockId === BlockId.Air)).toBe(true);

    const updatesBeforeReject = b.messages.filter((message) => message.type === 'block_update').length;
    a.send({ type: 'break_block', x: px + 80, y: py, z: pz });
    const rejection = await a.waitForMatch('block_result', (message) =>
      message.action === 'break' && message.x === px + 80 && message.y === py && message.z === pz);
    expect(rejection).toMatchObject({ ok: false, action: 'break', reason: 'reach' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(b.messages.filter((message) => message.type === 'block_update').length).toBe(updatesBeforeReject);

    a.send({ type: 'chat', text: 'hello anarchy' });
    await b.waitForMatch('chat', (message) => message.text === 'hello anarchy');

    a.close();
    b.close();
  });

  it('persists block changes across restart', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const first = new AnarchyServer(testConfig(dir));
    servers.push(first);
    await first.start();
    const client = new TestClient();
    const welcome = await client.connect(first.wsUrl(), { name: 'Builder' });
    first.world.permissions.op(welcome.playerId);
    client.send({ type: 'chat', text: '/gamemode creative' });
    await new Promise((resolve) => setTimeout(resolve, 40));
    const x = Math.floor(welcome.you.x) + 1;
    const y = Math.floor(welcome.you.y) + 3;
    const z = Math.floor(welcome.you.z) + 1;
    if (first.world.world.getBlock(x, y, z) !== BlockId.Air) {
      first.world.world.setBlock(x, y, z, BlockId.Air);
    }
    const look = lookAngles(welcome.you, x, y, z);
    client.send(moveInput(1, look));
    client.send({ type: 'place_block', x, y, z, blockId: BlockId.Cobblestone });
    await client.waitForMatch('block_result', (message) => message.ok && message.action === 'place' && message.x === x && message.y === y && message.z === z);
    expect(first.world.world.getBlock(x, y, z)).toBe(BlockId.Cobblestone);
    client.close();
    await first.stop();
    servers.pop();

    const second = new AnarchyServer(testConfig(dir));
    servers.push(second);
    await second.start();
    expect(second.world.world.getBlock(x, y, z)).toBe(BlockId.Cobblestone);
    const again = new TestClient();
    const restored = await again.connect(second.wsUrl());
    const keyMods = Object.values(restored.modifications).some((chunk) => Object.values(chunk).includes(BlockId.Cobblestone));
    expect(keyMods).toBe(true);
    again.close();
  });

  it('exposes a plugin API without leaking the runtime', async () => {
    const server = await boot();
    let loaded: ServerAPI | undefined;
    const plugin: Plugin = {
      name: 'test-kit',
      onLoad(api) {
        loaded = api;
      },
      onEnable(api) {
        api.registerCommand({
          name: 'ping-plugin',
          usage: '/ping-plugin',
          description: 'plugin ping',
          execute: () => ({ ok: true, lines: ['pong'] }),
        });
      },
    };
    server.world.plugins.register(plugin);
    expect(loaded).toBeDefined();
    expect(Reflect.ownKeys(loaded!)).toEqual([
      'apiVersion',
      'getStatus',
      'getWorld',
      'getPlayers',
      'getPlayer',
      'broadcast',
      'registerCommand',
      'registerEvent',
      'scheduleOnce',
      'scheduleRepeating',
      'log',
      'hasPermission',
      'isOperator',
      'teleport',
      'lastTeleport',
      'consumeLastTeleport',
      'loadData',
      'saveData',
      'loadConfig',
      'getConfig',
      'setConfig',
      'formatHelp',
    ]);
    expect(loaded!.apiVersion).toBe(1);
    await server.world.plugins.whenReady();
    expect((loaded as unknown as { world?: unknown }).world).toBeUndefined();
    expect((loaded as unknown as { runtime?: unknown }).runtime).toBeUndefined();
    const client = new TestClient();
    await client.connect(server.wsUrl());
    client.send({ type: 'chat', text: '/ping-plugin' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(client.messages.some((message) => message.type === 'chat' && message.text === 'pong')).toBe(true);
    const spawn = server.world.spawn;
    const tx = Math.floor(spawn[0]) + 3;
    const ty = Math.floor(spawn[1]);
    const tz = Math.floor(spawn[2]) + 3;
    expect(loaded!.getWorld().setBlock(tx, ty, tz, BlockId.Stone)).toBe(true);
    expect(server.world.world.getBlock(tx, ty, tz)).toBe(BlockId.Stone);
    client.close();
  });

  it('does not treat IndexedDB Anarchy as the online authority', async () => {
    const saves = new SaveService();
    await saves.saveWorld({
      schemaVersion: 1,
      summary: {
        id: 'anarchy',
        name: 'Анархия',
        seed: 'client-only',
        mode: 'survival',
        kind: 'server',
        createdAt: 1,
        updatedAt: 1,
        playTimeSeconds: 0,
      },
      timeOfDay: 0,
      weather: 'clear',
      player: {
        position: [1, 2, 3],
        velocity: [0, 0, 0],
        yaw: 0,
        pitch: 0,
        health: 20,
        hunger: 20,
        saturation: 5,
        selectedSlot: 0,
        inventory: { version: 1, slots: Array.from({ length: 36 }, () => null), armor: { head: null, chest: null, legs: null, feet: null }, offhand: null },
      },
      modifications: { '0,0': { '1': BlockId.DiamondBlock } },
      chests: {},
      furnaces: {},
      droppedItems: [],
    });
    await saves.saveWorld({
      schemaVersion: 1,
      summary: {
        id: 'sp-keep',
        name: 'Одиночный',
        seed: 'sp',
        mode: 'survival',
        createdAt: 1,
        updatedAt: 1,
        playTimeSeconds: 0,
      },
      timeOfDay: 0,
      weather: 'clear',
      player: {
        position: [0.5, 70, 0.5],
        velocity: [0, 0, 0],
        yaw: 0,
        pitch: 0,
        health: 20,
        hunger: 20,
        saturation: 5,
        selectedSlot: 0,
        inventory: { version: 1, slots: Array.from({ length: 36 }, () => null), armor: { head: null, chest: null, legs: null, feet: null }, offhand: null },
      },
      modifications: {},
      chests: {},
      furnaces: {},
      droppedItems: [],
    });
    const server = await boot();
    expect(server.world.seed).toBe(ANARCHY_WORLD_SEED);
    expect(server.world.world.serializeModifications()['0,0']?.['1']).not.toBe(BlockId.DiamondBlock);
    const list = await saves.listWorlds();
    expect(list.some((world) => world.id === 'sp-keep')).toBe(true);
    expect(list.some((world) => world.id === 'anarchy')).toBe(false);
  });

  it('does not forfeit an active duel when the server stops', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const server = new AnarchyServer(testConfig(dir));
    servers.push(server);
    await server.start();
    const adaClient = new TestClient();
    const bobClient = new TestClient();
    const adaWelcome = await adaClient.connect(server.wsUrl(), { name: 'Ada' });
    const bobWelcome = await bobClient.connect(server.wsUrl(), { name: 'Bob' });
    const ada = server.world.players.get(adaWelcome.playerId);
    const bob = server.world.players.get(bobWelcome.playerId);
    if (!ada || !bob) throw new Error('players missing');
    expect(ada.gamemode).toBe('survival');
    expect(bob.gamemode).toBe('survival');

    let now = 1_000_000;
    server.world.duels.setNow(() => now);
    const preA = { x: 8.5, y: 80, z: 8.5, yaw: 1.25, pitch: -0.4 };
    const preB = { x: 10.5, y: 80, z: 8.5, yaw: -0.8, pitch: 0.3 };
    ada.controller.teleport([preA.x, preA.y, preA.z]);
    ada.controller.yaw = preA.yaw;
    ada.controller.pitch = preA.pitch;
    ada.controller.velocity.set(0, 0, 0);
    bob.controller.teleport([preB.x, preB.y, preB.z]);
    bob.controller.yaw = preB.yaw;
    bob.controller.pitch = preB.pitch;
    bob.controller.velocity.set(0, 0, 0);
    ada.inventory.setSlot(8, createItemStack(ItemId.Diamond, 13));
    const arena1 = { worldId: server.world.worldId, x: 48.5, y: 100, z: 48.5, yaw: 0, pitch: 0 };
    const arena2 = { worldId: server.world.worldId, x: 48.5, y: 100, z: 50.5, yaw: 0, pitch: 0 };
    expect(server.world.duels.setSpawn(1, arena1).ok).toBe(true);
    expect(server.world.duels.setSpawn(2, arena2).ok).toBe(true);
    server.world.world.setBlock(48, 99, 48, BlockId.Stone);
    server.world.world.setBlock(48, 99, 50, BlockId.Stone);
    expect(server.world.duels.challenge(ada.id, bob.id).ok).toBe(true);
    const requestId = server.world.duels.menu(bob.id).incoming[0]?.requestId;
    if (!requestId) throw new Error('missing invite');
    expect(server.world.duels.accept(bob.id, requestId).ok).toBe(true);
    expect(server.world.duels.phaseKind()).toBe('countdown');
    now += DUEL_COUNTDOWN_MS;
    server.world.duels.tick();
    expect(server.world.duels.phaseKind()).toBe('fighting');
    expect(ada.controller.position.x).toBeCloseTo(arena1.x, 3);
    expect(bob.controller.position.x).toBeCloseTo(arena2.x, 3);

    await server.stop();
    const stoppedIndex = servers.indexOf(server);
    if (stoppedIndex >= 0) servers.splice(stoppedIndex, 1);

    expect(server.world.duels.phaseKind()).toBe('idle');
    expect(server.world.duels.statsOf(ada.id)).toMatchObject({ wins: 0, losses: 0 });
    expect(server.world.duels.statsOf(bob.id)).toMatchObject({ wins: 0, losses: 0 });
    expect(ada.inventory.count(ItemId.Diamond)).toBe(13);
    expect(ada.controller.position.x).toBeCloseTo(preA.x, 3);
    expect(ada.controller.position.y).toBeCloseTo(preA.y, 3);
    expect(ada.controller.position.z).toBeCloseTo(preA.z, 3);
    expect(ada.controller.yaw).toBeCloseTo(preA.yaw, 5);
    expect(ada.controller.pitch).toBeCloseTo(preA.pitch, 5);
    expect(bob.controller.position.x).toBeCloseTo(preB.x, 3);
    expect(bob.controller.position.z).toBeCloseTo(preB.z, 3);
    expect(bob.controller.yaw).toBeCloseTo(preB.yaw, 5);
    expect(server.world.gameplay.drops.serialize().some((entry) => entry.stack.itemId === ItemId.Diamond)).toBe(false);

    const restarted = new AnarchyServer(testConfig(dir));
    servers.push(restarted);
    await restarted.start();
    expect(restarted.world.duels.statsOf(ada.id)).toMatchObject({ wins: 0, losses: 0 });
    expect(restarted.world.duels.statsOf(bob.id)).toMatchObject({ wins: 0, losses: 0 });
    const adaAgain = new TestClient();
    const bobAgain = new TestClient();
    const adaResumed = await adaAgain.connect(restarted.wsUrl(), { name: 'Ada', sessionToken: adaWelcome.sessionToken });
    const bobResumed = await bobAgain.connect(restarted.wsUrl(), { name: 'Bob', sessionToken: bobWelcome.sessionToken });
    const adaLive = restarted.world.players.get(adaResumed.playerId);
    const bobLive = restarted.world.players.get(bobResumed.playerId);
    if (!adaLive || !bobLive) throw new Error('resumed players missing');
    expect(adaResumed.playerId).toBe(ada.id);
    expect(bobResumed.playerId).toBe(bob.id);
    expect(adaLive.inventory.count(ItemId.Diamond)).toBe(13);
    expect(bobLive.inventory.count(ItemId.Diamond)).toBe(0);
    expect(adaLive.controller.position.x).toBeCloseTo(preA.x, 2);
    expect(adaLive.controller.position.z).toBeCloseTo(preA.z, 2);
    expect(Math.abs(adaLive.controller.position.x - arena1.x)).toBeGreaterThan(10);
    expect(bobLive.controller.position.x).toBeCloseTo(preB.x, 2);
    expect(bobLive.controller.position.z).toBeCloseTo(preB.z, 2);
    expect(adaLive.controller.yaw).toBeCloseTo(preA.yaw, 4);
    expect(bobLive.controller.yaw).toBeCloseTo(preB.yaw, 4);
    expect(restarted.world.gameplay.drops.serialize().some((entry) => entry.stack.itemId === ItemId.Diamond)).toBe(false);
    adaAgain.close();
    bobAgain.close();
  }, 60_000);
});

describe('WorldInstance foundation simulation', () => {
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
    return world.join({ sink: new MemorySink(), name });
  }

  it('applies one input once per tick and ignores duplicate or stale seq', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const start = player.controller.position.clone();
    expect(world.applyInput(player, moveInput(1, { forward: 1 }))).toBe(true);
    world.tick();
    const afterFirst = player.controller.position.clone();
    expect(Math.hypot(afterFirst.x - start.x, afterFirst.z - start.z)).toBeGreaterThan(0.05);

    expect(world.applyInput(player, moveInput(1, { forward: 0 }))).toBe(false);
    expect(player.lastInput.forward).toBe(1);
    expect(world.applyInput(player, moveInput(0, { forward: 0 }))).toBe(false);
    expect(player.lastInputSeq).toBe(1);

    const beforeHeld = player.controller.position.clone();
    world.tick();
    expect(player.lastInput.seq).toBe(1);
    expect(Math.hypot(
      player.controller.position.x - beforeHeld.x,
      player.controller.position.z - beforeHeld.z,
    )).toBeGreaterThan(0.01);

    expect(world.applyInput(player, moveInput(2, { forward: 0 }))).toBe(true);
    expect(player.lastInput.forward).toBe(0);
    expect(player.lastInputSeq).toBe(2);
    world.tick();
    expect(player.lastInputSeq).toBe(2);
    expect(player.snapshot().inputSeq).toBe(2);
  });

  it('applies one queued command per tick; extra packets wait in FIFO', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const start = player.controller.position.clone();
    expect(world.applyInput(player, moveInput(1, { forward: 1 }))).toBe(true);
    expect(world.applyInput(player, moveInput(2, { forward: 1 }))).toBe(true);
    expect(world.applyInput(player, moveInput(3, { forward: 1 }))).toBe(true);
    expect(player.lastInputSeq).toBe(3);

    world.tick();
    expect(player.snapshot().inputSeq).toBe(1);
    expect(player.snapshot().ackCommandSeq).toBe(1);
    const afterBurst = player.controller.position.clone();
    const firstStep = Math.hypot(afterBurst.x - start.x, afterBurst.z - start.z);
    expect(firstStep).toBeGreaterThan(0.05);
    expect(firstStep).toBeLessThan(0.35);

    world.tick();
    expect(player.snapshot().inputSeq).toBe(2);
    world.tick();
    expect(player.snapshot().inputSeq).toBe(3);
    expect(Math.hypot(
      player.controller.position.x - afterBurst.x,
      player.controller.position.z - afterBurst.z,
    )).toBeGreaterThan(0.05);
  });

  it('catch-up simulates two physics ticks but broadcasts one player_state', async () => {
    const world = await bootWorld();
    const sink = new MemorySink();
    const joined = world.join({ sink, name: 'Sim' });
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const start = player.controller.position.clone();
    world.applyInput(player, moveInput(1, { forward: 1 }));
    const beforeStates = sink.payloads.filter((payload) => (payload as { type?: string }).type === 'player_state').length;
    world.tickCatchUp(2);
    const after = Math.hypot(
      player.controller.position.x - start.x,
      player.controller.position.z - start.z,
    );
    expect(after).toBeGreaterThan(0.12);
    expect(after).toBeLessThan(0.55);
    const states = sink.payloads.filter((payload) => (payload as { type?: string }).type === 'player_state');
    expect(states.length - beforeStates).toBe(1);
    const last = states[states.length - 1] as {
      tick: number;
      physicsTicks?: number;
      players: Array<{ inputSeq: number }>;
    };
    expect(last.players[0]?.inputSeq).toBe(1);
    expect(last.physicsTicks).toBe(2);
    const lastPlayer = last.players[0] as { appliedSteps?: Array<{ serverTick: number; commandSeq: number }> };
    expect(lastPlayer.appliedSteps?.length).toBe(2);
    expect(lastPlayer.appliedSteps?.[0]?.commandSeq).toBe(1);
    expect(lastPlayer.appliedSteps?.[1]?.commandSeq).toBe(1);
  });

  it('predsim reports identical lockstep controllers and a coalesce gap', async () => {
    const world = await bootWorld();
    const sink = new MemorySink();
    const joined = world.join({ sink, name: 'Sim' });
    if ('error' in joined) throw new Error(joined.error);
    world.permissions.op(joined.player.id);
    world.handleChat(joined.player, '/predsim 5');
    const result = [...sink.payloads].reverse().find((payload) => (
      payload as { type?: string }).type === 'command_result'
    ) as { ok: boolean; lines: string[] } | undefined;
    expect(result?.ok).toBe(true);
    expect(result?.lines.some((line) => line.includes('identical=yes'))).toBe(true);
    expect(result?.lines.some((line) => line.includes('coalesce clientTicks=2'))).toBe(true);
  });

  it('bounds a 64-packet burst and applies one command per tick', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const start = player.controller.position.clone();
    for (let seq = 1; seq <= 64; seq += 1) {
      expect(world.applyInput(player, moveInput(seq, { forward: 1 }))).toBe(true);
    }
    world.tick();
    const applied = player.snapshot().inputSeq ?? -1;
    expect(applied).toBeGreaterThanOrEqual(1);
    expect(applied).toBeLessThanOrEqual(64);
    expect(player.commandQueue.length).toBeLessThanOrEqual(32);
    const afterOne = Math.hypot(
      player.controller.position.x - start.x,
      player.controller.position.z - start.z,
    );
    expect(afterOne).toBeGreaterThan(0.05);
    expect(afterOne).toBeLessThan(0.35);
  });

  it('drains leftover walk commands before a later idle command', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    for (let seq = 1; seq <= 8; seq += 1) {
      world.applyInput(player, moveInput(seq, { forward: 1 }));
      world.tick();
    }
    for (let seq = 9; seq <= 20; seq += 1) {
      world.applyInput(player, moveInput(seq, { forward: seq === 20 ? 0 : 1 }));
    }
    world.tick();
    // Continuous seq 9..20 compacts to the latency budget, so the next tick applies 17.
    expect(player.snapshot().inputSeq).toBe(17);
    for (let i = 0; i < 11; i += 1) world.tick();
    expect(player.lastInput.forward).toBe(0);
    expect(player.snapshot().inputSeq).toBe(20);
    const before = player.controller.position.clone();
    world.tick();
    expect(Math.hypot(
      player.controller.position.x - before.x,
      player.controller.position.z - before.z,
    )).toBeLessThan(0.08);
  });

  it('latches a jump pulse that arrives before later non-jump packets in the same window', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const startY = player.controller.position.y;
    expect(world.applyInput(player, moveInput(1, { jump: true }))).toBe(true);
    expect(world.applyInput(player, moveInput(2, { jump: false, forward: 1 }))).toBe(true);
    world.tick();
    expect(player.controller.position.y).toBeGreaterThan(startY + 0.2);
  });

  it('fires a charged bow from captured release aim, not use:false falling edge', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    world.setGameMode(player, 'creative');
    player.inventory.setSlot(0, createItemStack('bow', 1));
    player.inventory.setSlot(1, createItemStack('arrow', 16));
    player.selectedSlot = 0;
    player.bowUseTicks = 1;
    for (let seq = 1; seq <= 8; seq += 1) {
      world.applyInput(player, moveInput(seq, { use: true }));
      world.tick();
    }
    expect(player.bowUseTicks).toBeGreaterThan(3);
    const arrowsBefore = world.gameplay.arrows.count;
    for (let seq = 9; seq <= 48; seq += 1) {
      world.applyInput(player, moveInput(seq, { forward: 1, use: seq < 48 }));
    }
    world.tick();
    expect(world.gameplay.arrows.count).toBe(arrowsBefore);
    const fired = world.releaseBow(player, { actionSeq: 1, commandSeq: 48, yaw: 0.4, pitch: -0.2 });
    expect(fired.ok).toBe(true);
    expect(player.bowUseTicks).toBe(0);
    expect(world.gameplay.arrows.count).toBeGreaterThan(arrowsBefore);
    const later = world.releaseBow(player, { actionSeq: 1, commandSeq: 49, yaw: 1.2, pitch: 0.5 });
    expect(later.ok).toBe(false);
  });

  it('starts bow charge on interact immediately, before the next movement tick', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    world.setGameMode(player, 'creative');
    player.inventory.setSlot(0, createItemStack('bow', 1));
    player.selectedSlot = 0;
    player.controller.pitch = -Math.PI / 2;
    for (let seq = 1; seq <= 12; seq += 1) {
      world.applyInput(player, moveInput(seq, { forward: 1, use: false }));
      world.tick();
    }
    expect(player.bowUseTicks).toBe(0);
    world.interact(player);
    expect(player.bowUseTicks).toBeGreaterThan(0);
    const charged = player.bowUseTicks;
    world.applyInput(player, moveInput(13, { forward: 1, use: true }));
    expect(player.bowUseTicks).toBe(charged);
    world.tick();
    expect(player.bowUseTicks).toBe(charged + 1);
    expect(player.snapshot().inputSeq).toBe(13);
  });

  it('applies latest creative flight and SHIFT descend once per tick', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    world.setGameMode(player, 'creative');
    world.applyInput(player, moveInput(1, { jump: true }));
    world.tick();
    world.applyInput(player, moveInput(2, { jump: false }));
    world.tick();
    world.applyInput(player, moveInput(3, { jump: true }));
    world.tick();
    expect(player.controller.isFlying).toBe(true);
    const startY = player.controller.position.y;
    for (let seq = 4; seq <= 11; seq += 1) {
      world.applyInput(player, moveInput(seq, { forward: 1, jump: true }));
      world.tick();
    }
    expect(player.snapshot().inputSeq).toBe(11);
    expect(player.controller.isFlying).toBe(true);
    const afterUp = player.controller.position.clone();
    expect(afterUp.y).toBeGreaterThan(startY + 0.05);

    for (let seq = 12; seq <= 19; seq += 1) {
      world.applyInput(player, moveInput(seq, { forward: 1, descend: true }));
      world.tick();
    }
    expect(player.snapshot().inputSeq).toBe(19);
    const afterFirstDescend = player.controller.position.y;
    world.tick();
    expect(player.snapshot().inputSeq).toBe(19);
    expect(player.controller.position.y).toBeLessThan(afterFirstDescend);
  });

  it('accepts a valid break, mutates the world, and rejects air/reach/bounds', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const origin = [
      Math.floor(player.controller.position.x),
      Math.floor(player.controller.position.y),
      Math.floor(player.controller.position.z),
    ] as const;
    let target: readonly [number, number, number] | undefined;
    for (let y = origin[1]; y >= origin[1] - 4 && !target; y -= 1) {
      for (let dx = -2; dx <= 2 && !target; dx += 1) {
        for (let dz = -2; dz <= 2 && !target; dz += 1) {
          const x = origin[0] + dx;
          const z = origin[2] + dz;
          const block = world.world.getBlock(x, y, z);
          if (block !== BlockId.Air) target = [x, y, z];
        }
      }
    }
    expect(target).toBeDefined();
    const [x, y, z] = target!;
    world.setGameMode(player, 'creative');
    const before = world.world.getBlock(x, y, z);
    expect(world.tryBreak(player, x, y, z)).toEqual({ ok: true });
    expect(world.world.getBlock(x, y, z)).toBe(BlockId.Air);
    expect(before).not.toBe(BlockId.Air);

    expect(world.tryBreak(player, x, y, z)).toEqual({ ok: false, reason: 'empty' });
    expect(world.tryBreak(player, x + 80, y, z)).toEqual({ ok: false, reason: 'reach' });
    expect(world.tryBreak(player, x, -1, z)).toEqual({ ok: false, reason: 'bounds' });
    expect(PLAYER_NET_REACH).toBeGreaterThan(5);
  });

  it('places in creative, consumes in survival, and rejects occupied/inventory/invalid', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    const ox = Math.floor(player.controller.position.x);
    const oy = Math.floor(player.controller.position.y) + 3;
    const oz = Math.floor(player.controller.position.z) + 2;
    if (world.world.getBlock(ox, oy, oz) !== BlockId.Air) world.world.setBlock(ox, oy, oz, BlockId.Air);
    const look = lookAngles(
      { x: player.controller.position.x, y: player.controller.position.y, z: player.controller.position.z },
      ox, oy, oz,
    );
    player.controller.yaw = look.yaw;
    player.controller.pitch = look.pitch;

    world.setGameMode(player, 'creative');
    expect(world.tryPlace(player, ox, oy, oz, BlockId.Cobblestone)).toEqual({ ok: true });
    expect(world.world.getBlock(ox, oy, oz)).toBe(BlockId.Cobblestone);
    expect(world.tryPlace(player, ox, oy, oz, BlockId.Dirt)).toEqual({ ok: false, reason: 'occupied' });

    world.world.setBlock(ox, oy, oz, BlockId.Air);
    world.setGameMode(player, 'survival');
    player.inventory.setSlot(0, createItemStack('dirt', 16));
    const beforeCount = player.inventory.getSlot(0)?.count ?? 0;
    expect(beforeCount).toBeGreaterThan(0);
    expect(world.tryPlace(player, ox, oy, oz)).toEqual({ ok: true });
    expect(world.world.getBlock(ox, oy, oz)).toBe(BlockId.Dirt);
    expect(player.inventory.getSlot(0)?.count).toBe(beforeCount - 1);

    player.inventory.setSlot(0, null);
    world.world.setBlock(ox, oy + 1, oz, BlockId.Air);
    const lookUp = lookAngles(
      { x: player.controller.position.x, y: player.controller.position.y, z: player.controller.position.z },
      ox, oy + 1, oz,
    );
    player.controller.yaw = lookUp.yaw;
    player.controller.pitch = lookUp.pitch;
    expect(world.tryPlace(player, ox, oy + 1, oz)).toEqual({ ok: false, reason: 'inventory' });
    expect(world.tryPlace(player, ox, -4, oz)).toEqual({ ok: false, reason: 'bounds' });
  });

  it('two simulated clients coexist and reconnect does not duplicate', async () => {
    const world = await bootWorld();
    const a = join(world, 'A');
    const b = join(world, 'B');
    if ('error' in a || 'error' in b) throw new Error('join failed');
    expect(world.onlineCount()).toBe(2);
    expect(a.player.id).not.toBe(b.player.id);
    world.disconnect(a.player.id);
    expect(world.onlineCount()).toBe(1);
    const resumed = world.join({ sink: new MemorySink(), name: 'A', sessionToken: a.player.sessionToken });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.resumed).toBe(true);
    expect(resumed.player.id).toBe(a.player.id);
    expect(world.onlineCount()).toBe(2);
    expect(world.players.size).toBe(2);
  });

  it('resume after disconnect accepts WASD seq restarting at 1', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    expect(world.applyInput(player, moveInput(1, { forward: 1 }))).toBe(true);
    world.tick();
    expect(world.applyInput(player, moveInput(40, { forward: 1 }))).toBe(true);
    expect(player.lastInputSeq).toBe(40);
    world.disconnect(player.id);
    expect(player.lastInputSeq).toBe(inputSeqAfterReconnect());
    expect(player.lastInput.forward).toBe(0);

    const resumed = world.join({ sink: new MemorySink(), name: 'Sim', sessionToken: player.sessionToken });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.resumed).toBe(true);
    expect(resumed.player.id).toBe(player.id);
    expect(resumed.player.lastInputSeq).toBe(inputSeqAfterReconnect());
    const origin = resumed.player.controller.position.clone();
    expect(world.applyInput(resumed.player, moveInput(1, { forward: 1, yaw: 0.5 }))).toBe(true);
    world.tick();
    expect(resumed.player.controller.position.distanceTo(origin)).toBeGreaterThan(0.01);
  });

  it('reconnect clears mining and bow hold so a stale draw cannot fire', async () => {
    const world = await bootWorld();
    const joined = join(world);
    if ('error' in joined) throw new Error(joined.error);
    const player = joined.player;
    player.bowUseTicks = 12;
    player.miningTarget = { x: 3, y: 4, z: 5 };
    player.miningProgress = 0.8;
    player.foodUseTicks = 5;
    player.useStartCommandSeq = 1;
    player.useSelectedSlot = 3;
    player.useItemId = ItemId.Apple;
    player.foodUseBoundaryCommandConfirmed = true;
    player.lastUse = true;
    player.lastActionSeq = 9;
    expect(world.applyInput(player, moveInput(1, { forward: 1, use: true }))).toBe(true);
    world.disconnect(player.id);
    expect(player.bowUseTicks).toBe(0);
    expect(player.miningTarget).toBeUndefined();
    expect(player.miningProgress).toBe(0);
    expect(player.foodUseTicks).toBe(0);
    expect(player.useStartCommandSeq).toBeUndefined();
    expect(player.useSelectedSlot).toBeUndefined();
    expect(player.useItemId).toBeUndefined();
    expect(player.foodUseBoundaryCommandConfirmed).toBeUndefined();
    expect(player.lastUse).toBe(false);
    expect(player.lastActionSeq).toBe(-1);
    expect(player.commandQueue.length).toBe(0);

    player.bowUseTicks = 12;
    player.miningTarget = { x: 1, y: 2, z: 3 };
    const resumed = world.join({ sink: new MemorySink(), name: 'Sim', sessionToken: player.sessionToken });
    if ('error' in resumed) throw new Error(resumed.error);
    expect(resumed.player.bowUseTicks).toBe(0);
    expect(resumed.player.miningTarget).toBeUndefined();
    expect(resumed.player.lastActionSeq).toBe(-1);
    expect(resumed.player.lastInput.use).toBe(false);
  });

  it('multiple disconnect/resume cycles keep accepting seq 1', async () => {
    const world = await bootWorld();
    const joined = join(world, 'Loop');
    if ('error' in joined) throw new Error(joined.error);
    const token = joined.player.sessionToken;
    let seqOwner = joined.player;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      expect(world.applyInput(seqOwner, moveInput(8 + cycle, { forward: 1 }))).toBe(true);
      world.disconnect(seqOwner.id);
      const again = world.join({ sink: new MemorySink(), name: 'Loop', sessionToken: token });
      if ('error' in again) throw new Error(again.error);
      expect(again.player.lastInputSeq).toBe(inputSeqAfterReconnect());
      const origin = again.player.controller.position.clone();
      expect(world.applyInput(again.player, moveInput(1, { forward: 1, yaw: cycle * 0.4 }))).toBe(true);
      world.tick();
      expect(again.player.controller.position.distanceTo(origin)).toBeGreaterThan(0.01);
      seqOwner = again.player;
    }
  });

  it('resuming a live player rejects the old connectionId and snapshots only the new sink', async () => {
    const world = await bootWorld();
    const sinkA = new MemorySink();
    const first = world.join({ sink: sinkA, name: 'Solo' });
    if ('error' in first) throw new Error(first.error);
    const connA = first.player.connectionId;
    expect(world.applyInput(first.player, moveInput(1, { forward: 1 }), { connectionId: connA })).toBe(true);
    world.tick();
    const sinkABefore = sinkA.payloads.filter((payload) => (payload as { type?: string }).type === 'player_state').length;

    const sinkB = new MemorySink();
    const second = world.join({ sink: sinkB, name: 'Solo', sessionToken: first.player.sessionToken });
    if ('error' in second) throw new Error(second.error);
    expect(second.resumed).toBe(true);
    expect(second.player.id).toBe(first.player.id);
    expect(second.player.connectionId).not.toBe(connA);
    expect(second.previousConnectionId).toBe(connA);
    expect(world.applyInput(second.player, moveInput(1, { forward: 0 }), { connectionId: connA })).toBe(false);
    expect(world.applyInput(second.player, moveInput(1, { forward: 1 }), { connectionId: second.player.connectionId })).toBe(true);
    const origin = second.player.controller.position.clone();
    world.tick();
    expect(second.player.controller.position.distanceTo(origin)).toBeGreaterThan(0.01);
    const afterA = sinkA.payloads.filter((payload) => (payload as { type?: string }).type === 'player_state').length;
    const afterB = sinkB.payloads.filter((payload) => (payload as { type?: string }).type === 'player_state').length;
    expect(afterA).toBe(sinkABefore);
    expect(afterB).toBeGreaterThan(0);
    world.disconnect(second.player.id, true, connA);
    expect(second.player.connected).toBe(true);
    world.disconnect(second.player.id, true, second.player.connectionId);
    expect(second.player.connected).toBe(false);
  });
});

