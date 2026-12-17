import { decodeBlocks } from '../../shared/blockFrame';
import { decodeScene } from '../../shared/sceneFrame';
import { PoseFrameDecoder } from '../../shared/poseFrame';
import { lookFromDirection } from '../../src/player/localAim';
import { shouldHoldMovementCommand } from '../../shared/playerCommand';
import { SIMULATION_REVISION, joinIsCompatible } from '../../shared/compatibility';
import { PlayerStreamDecoder } from '../../shared/playerStream';
// Distributed runs use the same lab via IPC, never a public server address.
import { execFileSync, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { PerformanceObserver, monitorEventLoopDelay } from 'node:perf_hooks';
import WebSocket from 'ws';
import { AnarchyServer } from '../../server/AnarchyServer';
import { loadServerConfig } from '../../server/config';
import type { PlayerSnapshot } from '../../shared/protocol';
import { PROTOCOL_VERSION } from '../../shared/config';
import { Vec3 } from '../../src/math/vec3';
import { createItemStack } from '../../src/inventory';
import { BlockId } from '../../src/blocks';

const [profile = 'spawn', count = '10', seconds = '10', file = 'scale.json', mode = 'anarchy'] =
  process.argv.slice(2);
const n = Number(count),
  duration = Number(seconds) * 1000,
  env = process.env;
const radius = Number(env.RADIUS ?? 1),
  rtt = Number(env.RTT ?? 0),
  jitter = Number(env.JITTER ?? 0);
// Allocate pairs together for reciprocal combat. The stride spreads roles
// across both near and distant lanes; record actual counts after rounding.
const mixes = {
  construction: [0, 100, 0, 0, 0],
  daily: [30, 20, 20, 15, 15],
  town: [15, 40, 10, 10, 25],
  raid: [15, 10, 15, 45, 15],
};
const mix = Object.hasOwn(mixes, profile) ? mixes[profile as keyof typeof mixes] : undefined;
function role(i: number) {
  if (!mix) return '';
  let v = ((i >> 1) * 37 + 3) % 100;
  for (const [j, kind] of ['mine', 'build', 'roam', 'fight', 'social'].entries()) {
    v -= mix[j]!;
    if (v < 0) return kind;
  }
  return '';
}
function site(i: number) {
  const pair = i >> 1;
  const packed = ['social', 'fight'].includes(role(i));
  return {
    x: (packed ? -90 : 10) + (pair % 10) * (packed ? 5 : 24),
    z: 10 + Math.floor(pair / 10) * (packed ? 7 : 24),
  };
}
function resource(i: number) {
  const { x, z } = site(i);
  return { x: x + (i % 2 ? 1 : -1), y: 101, z: z + (i % 2 ? 0 : 2) };
}
const supported = [
  ...Object.keys(mixes),
  'spawn',
  'join',
  'pvp',
  'stress',
  'spread',
  'mixed',
  'explore',
  'farm',
  'slow',
];
if (!supported.includes(profile) || !Number.isInteger(radius) || radius < 1 || radius > 8)
  throw Error('invalid scenario or radius');
const period = Number(env.PERIOD ?? (profile === 'stress' ? 1 : 5));
if (!Number.isInteger(n) || n < 1 || n > 350 || !(duration >= 1000) || !(period >= 1))
  throw Error('invalid lab parameters');
const now = () => performance.now();
function stats(a: number[]) {
  a.sort((x, y) => x - y);
  const p = (q: number) => a[Math.ceil(a.length * q) - 1] ?? 0;
  return {
    count: a.length,
    mean: a.reduce((x, y) => x + y, 0) / (a.length || 1),
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
  };
}
// Only the coordinator can start the split roles, via a private fork IPC channel.
const remote = process.send && env.LAB_ROLE === 'server';
const shard = process.send && env.LAB_ROLE === 'worker';
function clients(port: number) {
  const offset = shard ? Number(env.LAB_OFFSET) : 0;
  const size = shard ? Number(env.LAB_SIZE) : n;
  if (!Number.isInteger(offset) || !Number.isInteger(size) || offset < 0 || size < 1 || offset + size > n)
    throw Error('invalid bot range');
  const endpoint = shard ? 'ws+unix://' + env.LAB_SOCKET + ':/' : 'ws://127.0.0.1:' + port;
  const delay = monitorEventLoopDelay({ resolution: 10 });
  // On dedicated Linux hosts move all client threads off server cores.
  if (env.LAB_CLIENT_CPUS) {
    execFileSync('taskset', ['-apc', env.LAB_CLIENT_CPUS, String(process.pid)]);
  }
  const started = now(),
    bots: any[] = [],
    outcomes: Record<string, number> = {},
    types: Record<string, number> = {};
  const regularAck: number[] = [],
    delayedAck: number[] = [],
    ack: number[] = [],
    action: number[] = [],
    joinMs: number[] = [],
    decode: number[] = [];
  let held = 0,
    invalid = 0,
    connected = 0,
    closed = 0,
    states = 0,
    sent = 0,
    up = 0,
    steps = 0,
    blocks = 0,
    measuring = false;
  let cpu = process.cpuUsage(),
    seed = 12345;
  function sample(a: number[], value: number) {
    // Bounded latency windows, including long soaks.
    if (a.length >= 100000) a.splice(0, 10000);
    a.push(value);
  }
  const packets: Record<string, number> = {};
  let blockRows = 0,
    peakUp = 0,
    peakDown = 0,
    negotiated = 0,
    poses = 0,
    rejoins = 0,
    inputs = 0,
    began = 0,
    clientMs = 0,
    upPackets = 0,
    entities = 0;
  function launch(i: number, previous?: any) {
    const start = now(),
      ws = new WebSocket(endpoint);
    const stream = new PlayerStreamDecoder();
    const binary = new PoseFrameDecoder();
    let blockCodec = false,
      scenes = false,
      accepted = false,
      second = -1,
      rx = 0,
      tx = 0;
    function traffic(down: number, upload: number) {
      const epoch = Math.floor((now() - began) / 1000);
      if (second !== epoch) {
        second = epoch;
        rx = tx = 0;
      }
      peakDown = Math.max(peakDown, (rx += down));
      peakUp = Math.max(peakUp, (tx += upload));
    }
    function send(data: string) {
      if (measuring) {
        const size = Buffer.byteLength(data);
        up += size;
        upPackets++;
        traffic(0, size);
      }
      ws.send(data);
    }
    const b = {
      send,
      token: '',
      role: role(i),
      ws,
      i,
      seq: previous?.seq ?? 0,
      id: '',
      tick: -1,
      clock: new Map(),
      attacks: new Map(),
      local: null,
      other: null,
      last: 0,
      states: 0,
      lastAck: 0,
      requestedRespawn: false,
    };
    bots[i - offset] = b;
    ws.on('error', () => invalid++);
    ws.on('close', () => closed++);
    ws.on('open', () =>
      send(
        JSON.stringify({
          type: 'join',
          protocol: PROTOCOL_VERSION,
          simulationRevision: SIMULATION_REVISION,
          buildId: 'lab',
          sessionToken: previous?.token,
          blockCodec: env.LEGACY || env.JSON_ONLY ? undefined : 1,
          sceneCodec: env.LEGACY || env.JSON_ONLY ? undefined : 1,
          poseCodec: env.LEGACY || env.JSON_ONLY ? undefined : 1,
          name: 'Load' + i,
          stateStream: env.LEGACY ? undefined : 1,
        }),
      ),
    );
    ws.on('message', (raw, isBinary) => {
      const t = now();
      let m;
      // ws delivers text messages as a Buffer in the Node client.
      if (!Buffer.isBuffer(raw)) {
        invalid++;
        return;
      }
      try {
        m = isBinary ? accepted && binary.decode(raw) : JSON.parse(String(raw));
        if (Array.isArray(m)) {
          if (blockCodec && m[0] !== 'scene1') {
            const updates = decodeBlocks(m);
            if (!updates) throw Error('invalid blocks');
            m = updates[0];
            if (measuring) blockRows += m?.type === 'block_batch' ? m.changes.length : updates.length;
          } else m = scenes && decodeScene(m)?.snapshot;
        }
        if (!m) throw Error('invalid frame');
      } catch {
        invalid++;
        return;
      }
      if (isBinary || m.type === 'player_patch') {
        if (!isBinary) m = stream.decode(m);
        if (
          !m ||
          m.players.some(
            (p: PlayerSnapshot) =>
              p.id !== b.id && (p.session || p.appliedTicks || p.ackCommandSeq !== undefined),
          )
        ) {
          invalid++;
          return;
        }
      }
      if (m.type === 'welcome') {
        if (!joinIsCompatible(m)) {
          invalid++;
          return;
        }
        blockCodec = m.blockCodec === 1;
        scenes = m.sceneCodec === 1;
        accepted = m.poseCodec === 1;
        if (accepted) negotiated++;
        b.token = m.sessionToken;
        if (previous) {
          if (previous.id !== m.playerId) invalid++;
          else rejoins++;
        } else connected++;
        joinMs.push(now() - start);
        b.id = m.playerId;
        b.local = m.you;
        if (!previous && connected === size)
          process.send!({
            ready: true,
            joinMs: stats(joinMs),
            elapsed: now() - started,
            ...(shard ? { offset, size, samples: joinMs.slice() } : {}),
          });
      }
      if (!measuring) return;
      traffic(raw.length, 0);
      packets[m.type] = (packets[m.type] ?? 0) + 1;
      if (m.type === 'entity_snapshot') entities += m.entities?.length ?? 0;
      types[m.type] = (types[m.type] ?? 0) + raw.length;
      if (m.type === 'error') invalid++;
      if (m.type === 'block_result' && m.ok) blocks++;
      if (m.type === 'action_result' && b.attacks.has(m.actionSeq)) {
        sample(action, now() - b.attacks.get(m.actionSeq));
        b.attacks.delete(m.actionSeq);
        const k = m.combat?.staleReason ?? m.combat?.result ?? m.reason ?? 'other';
        outcomes[k] = (outcomes[k] ?? 0) + 1;
      }
      if (m.type !== 'player_state') return;
      sample(decode, now() - t);
      const local = m.players.find((p: PlayerSnapshot) => p.id === b.id);
      if (!local || m.tick <= b.tick || !Number.isFinite(local.x + local.y + local.z)) {
        invalid++;
        return;
      }
      if (m.holdRemotes) held++;
      else b.other = m.players.find((p: PlayerSnapshot) => p.name === 'Load' + (i ^ 1));
      b.tick = m.tick;
      b.local = local;
      b.states++;
      states++;
      poses += m.players.length;
      const seq = local.ackCommandSeq;
      if (b.clock.has(seq)) {
        b.lastAck = now();
        const latency = b.lastAck - b.clock.get(seq);
        sample(ack, latency);
        if (profile === 'slow') sample(i % 10 === 0 ? delayedAck : regularAck, latency);
        b.clock.delete(seq);
      }
    });
  }
  // Keep the original global cadence of ten joins every 80 ms across shards.
  let launched = 0;
  function launchBatch() {
    const end = Math.min(n, launched + (profile === 'join' ? n : 10));
    for (let i = Math.max(launched, offset); i < Math.min(end, offset + size); i++) launch(i);
    launched = end;
    if (launched < offset + size) setTimeout(launchBatch, 80);
  }
  if (shard) process.send!({ armed: true });
  else launchBatch();
  function frame() {
    steps++;
    for (const b of bots) {
      if (!b.local || b.ws.readyState !== 1 || b.ws.bufferedAmount > 1048576) continue;
      const i = b.i,
        slow = profile === 'slow' && i % 10 === 0,
        a = b.local;
      if (a.dead) {
        if (!b.requestedRespawn) {
          const message = JSON.stringify({ type: 'respawn' });
          b.send(message);
          b.requestedRespawn = true;
        }
        continue;
      }
      b.requestedRespawn = false;
      const jump = (steps + i) % 53 === 0;
      if (
        shouldHoldMovementCommand({
          serverQueueDepth: a.session?.commandQueue ?? 0,
          jumpEdge: jump,
          useEdge: false,
          slotChanged: false,
        })
      )
        continue;
      const seq = ++b.seq;
      if (slow && steps % 160 === 10) {
        b.ws.pause();
        setTimeout(() => b.ws.resume(), Number(env.PAUSE ?? 3500));
      }
      const active = !mix || (steps + 13 * i) % 240 < 205;
      const miner = b.role === 'mine' && active;
      const builder = mix
        ? b.role === 'build' && active
        : ['mixed', 'spread'].includes(profile) && Math.floor(i / 2) % 10 === 0;
      const fight = mix
        ? b.role === 'fight' && active
        : !builder && ['pvp', 'stress', 'mixed'].includes(profile);
      const target = builder || miner ? resource(i) : null;
      const { yaw, pitch } = target
        ? lookFromDirection(target.x + 0.5 - a.x, target.y + 0.5 - a.y - 1.62, target.z + 0.5 - a.z)
        : fight && b.other
          ? lookFromDirection(b.other.x - a.x, b.other.y - 0.67 - a.y, b.other.z - a.z)
          : { yaw: i * 2.4, pitch: 0 };
      const moving = profile === 'explore' || (b.role === 'roam' && active);
      const idle = !!mix && (!active || b.role === 'social');
      const batch: any[] = [
        {
          type: 'input',
          clientTick: seq,
          seq,
          selectedSlot: 0,
          forward: moving ? 1 : 0,
          mining: miner || undefined,
          right: target || idle ? 0 : (seq + i) % 20 < 10 ? 1 : -1,
          yaw,
          pitch,
          jump: !target && !idle && jump,
          sprint: false,
          descend: false,
          sneak: false,
          flySprint: false,
          movementEpoch: a.movementEpoch,
        },
      ];
      if (seq % 10 === 1)
        batch.push({ type: 'view', cx: Math.floor(a.x / 16), cz: Math.floor(a.z / 16), radius });
      if (fight && b.other && (seq + i) % period === 0) {
        batch.push({
          type: 'action',
          kind: 'attack',
          actionSeq: seq,
          commandSeq: seq,
          selectedSlot: 0,
          yaw,
          pitch,
          targetId: b.other.id,
          targetRenderTick: b.tick,
          eyeAlpha: 0.5,
          movementEpoch: a.movementEpoch,
        });
        sent++;
        b.attacks.set(seq, now());
      }
      if (profile === 'spawn' && seq % 100 === i % 100) batch.push({ type: 'chat', text: 'Hi ' + i });
      if (b.role === 'social' && active && (seq + 7 * i) % 60 === 10) {
        const msg = ['/balance', '/pay Load' + ((i ^ 1) < n ? i ^ 1 : 0) + ' 1', 'Hi ' + i][
          (Math.floor((seq + 7 * i) / 60) + i) % 3
        ];
        batch.push({ type: 'chat', text: msg });
      }
      if (miner && target && (seq + i) % 10 === 2)
        batch.push({
          type: 'action',
          kind: 'block_break_start',
          actionSeq: seq,
          commandSeq: seq,
          selectedSlot: 0,
          ...target,
          targetBlockId: BlockId.Dirt,
          faceX: i % 2 ? -1 : 1,
          faceY: 0,
          faceZ: 0,
          hitX: target.x + (i % 2 ? 0 : 1),
          hitY: target.y + 0.56,
          hitZ: target.z + 0.5,
        });
      if (builder && target && (seq + i) % 20 === 0)
        batch.push({
          type: Math.floor((seq + i) / 20) % 2 ? 'place_block' : 'break_block',
          ...target,
          blockId: BlockId.Dirt,
        });
      b.clock.set(seq, now());
      b.clock.delete(seq - 256);
      b.attacks.delete(seq - 256);
      const transmit = () => {
        if (b.ws.readyState !== 1) return;
        for (const m of batch) {
          const s = JSON.stringify(m);
          if (m.type === 'input') inputs++;
          b.send(s);
        }
      };
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const wait = (slow ? 150 : rtt) + (seed / 2147483648 - 1) * jitter;
      b.last = Math.max(b.last, now() + wait);
      if (b.last > now()) setTimeout(transmit, Math.max(0, b.last - now()));
      else transmit();
    }
  }
  let timer: ReturnType<typeof setInterval> | undefined;
  process.on('message', (m) => {
    if (shard && m === 'join') launchBatch();
    if (m === 'begin') {
      delay.enable();
      began = now();
      if (mix && duration >= 12000)
        setTimeout(() => {
          for (const b of bots)
            if (b.role === 'social' && b.i % 4 === 0) {
              b.ws.once('close', () => setTimeout(() => launch(b.i, b), 400));
              b.ws.close();
            }
        }, duration * 0.45);
      measuring = true;
      cpu = process.cpuUsage();
      timer = setInterval(frame, 50);
    }
    if (m === 'end') {
      clientMs = now() - began;
      delay.disable();
      const usage = process.cpuUsage(cpu);
      const rss = process.memoryUsage().rss;
      clearInterval(timer);
      measuring = false;
      process.send!(
        {
          done: true,
          held,
          blockRows,
          negotiated,
          rejoins,
          inputs,
          clientMs,
          packets,
          upPackets,
          peakUp,
          peakDown,
          poses,
          entities,
          connected,
          closed,
          invalid,
          states,
          active: bots.filter((b) => b.states > 0 && b.seq > 0 && b.local?.ackCommandSeq > 0).length,
          recentAck: bots.filter((b) => b.lastAck > 0 && now() - b.lastAck <= 2000).length,
          ...(profile === 'slow' ? { regularAck: stats(regularAck), delayedAck: stats(delayedAck) } : {}),
          ack: stats(ack),
          action: stats(action),
          decode: stats(decode),
          sent,
          outcomes,
          types,
          up,
          blocks,
          steps,
          cpu: usage,
          rss,
          ...(shard
            ? {
                offset,
                size,
                loopP95: delay.percentile(95) / 1e6,
                loopP99: delay.percentile(99) / 1e6,
                // Advanced fork serialization keeps the bounded samples on the
                // generator host. Never average worker percentiles.
                samples: { ack, action, decode, regularAck, delayedAck },
              }
            : {}),
        },
        () => process.exit(),
      );
    }
  });
}
// Parent sends only control messages over inherited IPC. No test RPC is
// registered on the game socket. Register each waiter before signalling.
function control(expected: string, limit: number) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(expected + ' timeout')), limit);
    process.once('message', (message) => {
      clearTimeout(timer);
      if (message !== expected) reject(Error('unexpected controller message'));
      else resolve();
    });
  });
}

async function run() {
  const dataDir = mkdtempSync(join(tmpdir(), 'mc-scale-'));
  const config = {
    ...loadServerConfig(
      {
        HOST: '127.0.0.1',
        SERVER_MODE: mode,
        WORLD: mode,
        MAX_PLAYERS: String(n),
        CHUNK_VIEW_RADIUS: String(radius),
        PERSIST_INTERVAL_MS: '60000',
      },
      dataDir,
    ),
    port: 0,
    dataDir,
  };
  if (config.host !== '127.0.0.1' || config.database.enabled || config.adminHttp.enabled)
    throw Error('lab requires isolated loopback configuration');
  const server = new AnarchyServer(config),
    w: any = server.world;
  const hist = monitorEventLoopDelay({ resolution: 10 }),
    gc: number[] = [],
    rows: any[] = [],
    trend: any[] = [];
  const costs: Record<string, number> = {};
  let metrics: Record<string, number> = {},
    high = 0,
    q = 0,
    pending = 0,
    measuring = false;
  new PerformanceObserver((list) => {
    if (measuring) for (const e of list.getEntries()) gc.push(e.duration);
  }).observe({ entryTypes: ['gc'] });
  function wrap(o: any, key: string) {
    const orig = o[key];
    if (typeof orig !== 'function') return;
    o[key] = function (...args: any[]) {
      if (!measuring) return orig.apply(this, args);
      const t = now();
      try {
        return orig.apply(this, args);
      } finally {
        costs[key] = (costs[key] ?? 0) + 1;
        metrics[key] = (metrics[key] ?? 0) + now() - t;
      }
    };
  }
  await server.start();
  // Observe every callback, including those with no physics and no flush.
  // The legacy dropped counter rounds per callback after MAX_FRAME_DELTA.
  // Raw wall time minus simulated time and carry also captures longer stalls.
  const loop = { empty: 0, catchUp: 0, overBudget: 0, discardedMs: 0 };
  const lateness: number[] = [];
  let previousWall = w.lastTickWall;
  let previousCarry = w.lastLoopAccumulatorMs;
  const note = w.noteTpsWindow.bind(w);
  w.noteTpsWindow = (steps: number, at: number) => {
    if (measuring) {
      if (!steps) loop.empty++;
      if (steps > 1) loop.catchUp++;
      if (now() - at > w.dt * 1000) loop.overBudget++;
      const lost = at - previousWall + previousCarry - w.lastLoopAccumulatorMs - steps * w.dt * 1000;
      if (lost > 1e-6) loop.discardedMs += lost;
      lateness.push(w.lastLoopLatenessMs);
    }
    previousWall = at;
    previousCarry = w.lastLoopAccumulatorMs;
    note(steps, at);
  };
  for (const key of [
    'tickConnectedPlayers',
    'simulateGameplayTick',
    'flushTickNetwork',
    'syncChunksFor',
    'ensureChunk',
    'resolveSequencedAttack',
    'handleSequencedAttack',
    'flushBlockChanges',
    'recordCombatPoses',
    'flushPlayerInventory',
  ])
    wrap(w, key);
  for (const name of ['applyBlockBatch', 'ensureChunkLighting', 'serializeModifications'])
    wrap(w.world, name);
  for (const name of ['saveNether', 'flushWorldSnapshot', 'writeCanonicalSnapshot']) wrap(w, name);
  wrap(w.worldStore, 'save');
  wrap(w.gameplay, 'snapshotsNear');
  wrap(w.gameplay, 'snapshotIndex');
  wrap(w.gameplay.mobs, 'update');
  wrap(w.gameplay.farming, 'tick');

  wrap(w.gameplay, 'updateRedstone');
  for (const name of ['processLighting', 'takeDueFluids']) wrap(w.world, name);
  const lanes = new Map<string, [number, number, number]>();
  let respawns = 0;
  // Restart another round on the same training lane only AFTER normal client respawn.
  const respawn = w.respawn.bind(w);
  w.respawn = (p: any) => {
    if (!respawn(p)) return false;
    respawns++;
    const lane = lanes.get(p.id);
    if (lane && !w.hardRelocatePlayer(p, ...lane)) throw Error('cannot re-enter arena');
    return true;
  };
  const saveMs: number[] = [];
  const save = w.save.bind(w);
  w.save = async () => {
    const t = now();
    await save();
    if (measuring) saveMs.push(now() - t);
  };
  const calls = { bytes: 0, packets: 0, maxMessage: 0 };
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data: any, ...args: any[]) {
    if (measuring) {
      const size = typeof data === 'string' ? Buffer.byteLength(data) : data.length;
      calls.bytes += size;
      calls.packets++;
      calls.maxMessage = Math.max(calls.maxMessage, size);
    }
    return send.apply(this, [data, ...args] as any);
  };
  let farms = 0,
    animals = 0;
  for (const key of ['tick', 'tickCatchUp']) {
    const orig = w[key];
    w[key] = function (ticks = 1) {
      const t = now();
      orig.call(w, ticks);
      if (!measuring) return;
      rows.push([
        Math.round(t),
        now() - t,
        ticks,
        w.lastChunkGens,
        w.lastChunkSends,
        w.lastTickMetrics.entities,
      ]);
      for (const player of w.connectedPlayers()) {
        high = Math.max(high, player.sink?.socket?.bufferedAmount ?? 0);
        q = Math.max(q, player.commandQueue.length);
        pending = Math.max(pending, player.pendingAttacks.length);
      }
    };
  }
  const child = remote
    ? undefined
    : fork(fileURLToPath(import.meta.url), process.argv.slice(2), {
        execArgv: [],
        env: { ...env, LAB_CHILD: String(server.port) },
      });
  function result(key: string, limit: number) {
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(key + ' timeout')), limit);
      child!.once('message', (m) => {
        clearTimeout(timer);
        if (m && typeof m === 'object' && key in m && (m as Record<string, unknown>)[key]) resolve(m);
        else reject(Error('bad IPC'));
      });
    });
  }
  try {
    let joins;
    if (remote) {
      const prepared = control('prepare', 300000);
      process.send!({ event: 'listening', port: server.port });
      await prepared;
      if (w.onlineCount() !== n) throw Error('incomplete server roster');
    } else joins = await result('ready', 180000);
    const activity = { mined: 0, transfers: 0, teleports: 0 };
    const roles: Record<string, number> = {};
    const nodes: ReturnType<typeof resource>[] = [];
    const arena = mix || ['farm', 'spread', 'mixed', 'pvp', 'stress', 'explore'].includes(profile);
    if (arena) {
      const floor = new Map(),
        add = (x: number, y: number, z: number) =>
          floor.set([x, y, z].join(','), { x, y, z, block: BlockId.Stone });
      for (const p of w.connectedPlayers()) {
        const i = Number(p.name.slice(4)),
          pair = i >> 1;
        const dense = profile === 'pvp' || profile === 'stress';
        const { x, z } = dense ? { x: 10 + (pair % 10) * 4, z: 10 + Math.floor(pair / 10) * 6 } : site(i);
        const kind = role(i);
        roles[kind] = (roles[kind] ?? 0) + 1;
        if (kind === 'mine') nodes.push(resource(i));
        for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 4; dz++) add(x + dx, 99, z + dz);
        if (profile !== 'explore' && kind !== 'roam')
          for (let dx = -2; dx <= 2; dx++)
            for (const dz of [-1, 3]) for (let y = 100; y <= 102; y++) add(x + dx, y, z + dz);
        if (kind === 'build' || (['mixed', 'spread'].includes(profile) && pair % 10 === 0))
          w.setGameMode(p, 'creative');
        if (profile !== 'explore' && kind !== 'roam')
          for (const dx of [-2, 2])
            for (let dz = 0; dz < 3; dz++) for (let y = 100; y <= 102; y++) add(x + dx, y, z + dz);
        const lane: [number, number, number] = [x + 0.5, 100, z + (i % 2 ? 0.31 : 2.69)];
        if (dense || profile === 'mixed' || (mix && kind !== 'roam')) lanes.set(p.id, lane);
        if (!w.hardRelocatePlayer(p, ...lane)) throw Error('arena out of bounds');
        w.setView(p, Math.floor(x / 16), Math.floor(z / 16), radius);
      }
      w.world.applyBlockBatch([...floor.values()], { updateLighting: false });
      if (profile === 'farm') {
        for (let i = 0; i < Math.ceil(n / 2); i++) {
          const x = 10 + (i % 10) * 24,
            z = 10 + Math.floor(i / 10) * 24;
          for (let dx = 3; dx <= 7; dx++)
            for (let dz = 0; dz < 4; dz++) w.world.setBlock(x + dx, 99, z + dz, BlockId.Stone);
          w.world.setBlock(x + 3, 99, z, BlockId.Farmland);
          w.world.setBlock(x + 3, 100, z, BlockId.WheatCrop);
          w.world.setBlock(x + 4, 99, z, BlockId.Water);
          w.world.setBlock(x + 5, 100, z, BlockId.RedstoneTorch);
          w.world.setBlock(x + 6, 100, z, BlockId.RedstoneWire);
          for (const kind of ['cow', 'sheep', 'zombie']) {
            if (w.gameplay.mobs.spawn(kind, new Vec3(x + 5, 100, z + 2), { force: true })) animals++;
          }
          w.gameplay.drops.spawn(createItemStack('dirt'), new Vec3(x + 4, 101, z + 2));
          farms++;
        }
      }
    }
    if (mix) {
      const pay = w.economy.transfer.bind(w.economy);
      w.economy.transfer = (...args: any[]) => {
        const res = pay(...args);
        if (res.ok) activity.transfers++;
        return res;
      };
      for (const { x, y, z } of nodes) w.world.setBlock(x, y, z, BlockId.Dirt);
    }
    await sleep(Number(env.WARM ?? 1500));
    // Optional rendezvous for independent loopback worlds. The driver
    // provides a fresh temporary directory for each simultaneous run.
    if (env.LAB_BARRIER) {
      const modes = ['anarchy', 'survival', 'peaceful'];
      if (!modes.includes(mode)) throw Error('unknown barrier participant');
      writeFileSync(join(env.LAB_BARRIER, mode), 'ready', { flag: 'wx' });
      const deadline = now() + 120000;
      while (!modes.every((m) => existsSync(join(env.LAB_BARRIER!, m)))) {
        if (now() > deadline) throw Error('world barrier timeout');
        await sleep(20);
      }
    }
    const session = env.LAB_PROFILE ? new (await import('node:inspector/promises')).Session() : undefined;
    if (session) {
      session.connect();
      await session.post('Profiler.enable');
      await session.post('Profiler.setSamplingInterval', { interval: 1500 });
      await session.post('Profiler.start');
    }
    if (remote) {
      const go = control('go', 300000);
      process.send!({ event: 'prepared' });
      await go;
    }
    const startUtc = Date.now();
    const cpu = process.cpuUsage(),
      start = now(),
      drops = w.droppedTicksTotal;
    hist.enable();
    measuring = true;
    if (remote) process.send!({ event: 'begin' });
    else child!.send('begin');
    const previous = new Map<string, number>();
    function record() {
      let advanced = 0,
        living = 0,
        poses = 0,
        compacted = 0;
      for (const p of w.connectedPlayers()) {
        if (p.appliedCommandSeq > (previous.get(p.id) ?? 0)) advanced++;
        previous.set(p.id, p.appliedCommandSeq);
        if (!p.survival.dead) living++;
        poses += p.combatPoseHistory.length;
        compacted += p.commandQueue.compactedCommands;
      }
      trend.push({
        ms: now() - start,
        tick: w.tickNumber,
        dropped: w.droppedTicksTotal,
        ...process.memoryUsage(),
        online: w.onlineCount(),
        living,
        advanced,
        poses,
        compacted,
        respawns,
        columns: w.chunkMemory('overworld').size,
        high,
        q,
        pending,
        rows: rows.length,
        gc: gc.length,
      });
      if (duration > 60000) console.log('PROGRESS', JSON.stringify(trend[trend.length - 1]));
      high = q = pending = 0;
    }
    let round = 0;
    const cycle = mix
      ? setInterval(() => {
          round++;
          for (const { x, y, z } of nodes)
            if (w.world.getBlock(x, y, z) === BlockId.Air) {
              activity.mined++;
              w.world.setBlock(x, y, z, BlockId.Dirt);
            }
          if (round % 8 === 0)
            for (const p of w.connectedPlayers()) {
              const i = Number(p.name.slice(4));
              if (
                role(i) === 'roam' &&
                ((i >> 1) + round / 8) % 4 === 0 &&
                w.hardRelocatePlayer(p, 500 + round * 4 + i, 100, 10 + i * 2)
              )
                activity.teleports++;
            }
        }, 500)
      : undefined;
    const timer = setInterval(record, 5000);
    await sleep(duration);
    clearInterval(timer);
    clearInterval(cycle);
    record();
    const ms = now() - start,
      usage = process.cpuUsage(cpu);
    hist.disable();
    measuring = false;
    const dropped = w.droppedTicksTotal - drops;
    const end = remote ? control('release', 120000) : result('done', 30000);
    if (remote) process.send!({ event: 'end' });
    else child!.send('end');
    if (session) {
      const sample = await session.post('Profiler.stop');
      session.disconnect();
      writeFileSync(file + '.cpuprofile', JSON.stringify(sample.profile));
    }
    const ticks = rows.reduce((s, r) => s + r[2], 0);
    const output = {
      profile,
      startUtc,
      clientCpus: env.LAB_CLIENT_CPUS,
      roles,
      activity,
      n,
      mode,
      costs,
      calls,
      farms,
      animals,
      saveMs,
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION,
      radius,
      seed: config.worldSeed,
      rtt,
      jitter,
      period,
      ms,
      joins,
      cpu: usage,
      model: cpus()[0]?.model,
      node: process.version,
      ticks,
      tps: (ticks * 1000) / ms,
      dropped,
      loop: { ...loop, lateness: stats(lateness) },
      step: stats(rows.map((r) => r[1])),
      metrics,
      trend,
      gc: stats(gc),
      eld: [50, 95, 99, 100].map((p) => hist.percentile(p) / 1e6),
      rows,
      client: await end,
    };
    if (remote) {
      process.send!({ event: 'result', output });
      return;
    }
    writeFileSync(file, JSON.stringify(output));
    console.log('RESULT', file, output.tps, output.step, output.client.active, output.client.invalid);
    if (output.client.active !== n || output.client.invalid || output.client.closed !== output.client.rejoins)
      process.exitCode = 2;
  } finally {
    child?.kill();
    WebSocket.prototype.send = send;
    await server.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
}
const orphaned = () => process.exit(1);
if (remote || shard) process.on('disconnect', orphaned);
if (shard) clients(0);
else if (process.send && env.LAB_CHILD) clients(Number(env.LAB_CHILD));
else {
  try {
    await run();
  } finally {
    if (remote && process.connected) {
      process.off('disconnect', orphaned);
      process.disconnect();
    }
  }
}
