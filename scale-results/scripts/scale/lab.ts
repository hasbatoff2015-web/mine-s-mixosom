import { lookFromDirection } from '../../src/player/localAim';
import { shouldHoldMovementCommand } from '../../shared/playerCommand';
import { SIMULATION_REVISION, joinIsCompatible } from '../../shared/compatibility';
import { PlayerStreamDecoder } from '../../shared/playerStream';
// Only runs against the temporary, loopback-only server in this process.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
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
const supported = ['spawn', 'join', 'pvp', 'stress', 'spread', 'mixed', 'explore', 'farm', 'slow'];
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
function clients(port: number) {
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
  function launch(i: number) {
    const start = now(),
      ws = new WebSocket('ws://127.0.0.1:' + port);
    const stream = new PlayerStreamDecoder();
    const b = {
      ws,
      i,
      seq: 0,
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
    bots.push(b);
    ws.on('error', () => invalid++);
    ws.on('close', () => closed++);
    ws.on('open', () =>
      ws.send(
        JSON.stringify({
          type: 'join',
          protocol: PROTOCOL_VERSION,
          simulationRevision: SIMULATION_REVISION,
          buildId: 'lab',
          name: 'Load' + i,
          stateStream: env.LEGACY ? undefined : 1,
        }),
      ),
    );
    ws.on('message', (raw) => {
      const t = now();
      let m;
      // ws delivers text messages as a Buffer in the Node client.
      if (!Buffer.isBuffer(raw)) {
        invalid++;
        return;
      }
      try {
        m = JSON.parse(String(raw));
      } catch {
        invalid++;
        return;
      }
      if (m.type === 'player_patch') {
        m = stream.decode(m);
        if (
          !m ||
          m.players.some(
            (p) => p.id !== b.id && (p.session || p.appliedTicks || p.ackCommandSeq !== undefined),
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
        connected++;
        joinMs.push(now() - start);
        b.id = m.playerId;
        b.local = m.you;
        if (connected === n) process.send!({ ready: true, joinMs: stats(joinMs), elapsed: now() - started });
      }
      if (!measuring) return;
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
  let launched = 0;
  const launchBatch = () => {
    for (let k = 0; k < (profile === 'join' ? n : 10) && launched < n; k++) launch(launched++);
    if (launched < n) setTimeout(launchBatch, 80);
  };
  launchBatch();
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
          b.ws.send(message);
          up += Buffer.byteLength(message);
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
      const builder = ['mixed', 'spread'].includes(profile) && Math.floor(i / 2) % 10 === 0;
      const fight = !builder && ['pvp', 'stress', 'mixed'].includes(profile);
      const target = builder
        ? {
            x: 10 + (Math.floor(i / 2) % 10) * 24 + (i % 2 ? 1 : -1),
            y: 101,
            z: 10 + Math.floor(i / 20) * 24 + (i % 2 ? 0 : 2),
          }
        : null;
      const { yaw, pitch } = target
        ? lookFromDirection(target.x + 0.5 - a.x, target.y + 0.5 - a.y - 1.62, target.z + 0.5 - a.z)
        : fight && b.other
          ? lookFromDirection(b.other.x - a.x, b.other.y - 0.67 - a.y, b.other.z - a.z)
          : { yaw: i * 2.4, pitch: 0 };
      const moving = profile === 'explore';
      const batch: any[] = [
        {
          type: 'input',
          clientTick: seq,
          seq,
          selectedSlot: 0,
          forward: moving ? 1 : 0,
          right: builder ? 0 : (seq + i) % 20 < 10 ? 1 : -1,
          yaw,
          pitch,
          jump: !builder && jump,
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
      if (target && (seq + i) % 20 === 0)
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
          up += Buffer.byteLength(s);
          b.ws.send(s);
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
    if (m === 'begin') {
      measuring = true;
      cpu = process.cpuUsage();
      timer = setInterval(frame, 50);
    }
    if (m === 'end') {
      clearInterval(timer);
      measuring = false;
      process.send!(
        {
          done: true,
          held,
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
          cpu: process.cpuUsage(cpu),
          rss: process.memoryUsage().rss,
        },
        () => process.exit(),
      );
    }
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
      process.cwd(),
    ),
    port: 0,
    dataDir,
  };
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
  wrap(w.gameplay, 'snapshotsNear');
  wrap(w.gameplay.mobs, 'update');
  wrap(w.gameplay.farming, 'tick');

  wrap(w.gameplay, 'updateRedstone');
  for (const name of ['processLighting', 'ensureChunkLighting', 'takeDueFluids']) wrap(w.world, name);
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
  const child = fork(fileURLToPath(import.meta.url), process.argv.slice(2), {
    execArgv: [],
    env: { ...env, LAB_CHILD: String(server.port) },
  });
  function result(key: string, limit: number) {
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(key + ' timeout')), limit);
      child.once('message', (m) => {
        clearTimeout(timer);
        if (m && typeof m === 'object' && key in m && (m as Record<string, unknown>)[key]) resolve(m);
        else reject(Error('bad IPC'));
      });
    });
  }
  try {
    const joins = await result('ready', 180000);
    const arena = ['farm', 'spread', 'mixed', 'pvp', 'stress', 'explore'].includes(profile);
    if (arena) {
      const floor = new Map(),
        add = (x: number, y: number, z: number) =>
          floor.set([x, y, z].join(','), { x, y, z, block: BlockId.Stone });
      for (const p of w.connectedPlayers()) {
        const i = Number(p.name.slice(4)),
          pair = i >> 1;
        const dense = profile === 'pvp' || profile === 'stress';
        const x = 10 + (pair % 10) * (dense ? 4 : 24),
          z = 10 + Math.floor(pair / 10) * (dense ? 6 : 24);
        for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 4; dz++) add(x + dx, 99, z + dz);
        if (profile !== 'explore')
          for (let dx = -2; dx <= 2; dx++)
            for (const dz of [-1, 3]) for (let y = 100; y <= 102; y++) add(x + dx, y, z + dz);
        if (['mixed', 'spread'].includes(profile) && pair % 10 === 0) w.setGameMode(p, 'creative');
        if (profile !== 'explore')
          for (const dx of [-2, 2])
            for (let dz = 0; dz < 3; dz++) for (let y = 100; y <= 102; y++) add(x + dx, y, z + dz);
        const lane: [number, number, number] = [x + 0.5, 100, z + (i % 2 ? 0.31 : 2.69)];
        if (dense || profile === 'mixed') lanes.set(p.id, lane);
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
    await sleep(Number(env.WARM ?? 1500));
    const cpu = process.cpuUsage(),
      start = now(),
      drops = w.droppedTicksTotal;
    hist.enable();
    measuring = true;
    child.send('begin');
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
    const timer = setInterval(record, 5000);
    await sleep(duration);
    clearInterval(timer);
    record();
    const ms = now() - start,
      usage = process.cpuUsage(cpu);
    hist.disable();
    measuring = false;
    const end = result('done', 30000);
    child.send('end');
    const ticks = rows.reduce((s, r) => s + r[2], 0);
    const output = {
      profile,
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
      dropped: w.droppedTicksTotal - drops,
      step: stats(rows.map((r) => r[1])),
      metrics,
      trend,
      gc: stats(gc),
      eld: [50, 95, 99, 100].map((p) => hist.percentile(p) / 1e6),
      rows,
      client: await end,
    };
    writeFileSync(file, JSON.stringify(output));
    console.log('RESULT', file, output.tps, output.step, output.client.active, output.client.invalid);
    if (output.client.active !== n || output.client.invalid || output.client.closed) process.exitCode = 2;
  } finally {
    child.kill();
    WebSocket.prototype.send = send;
    await server.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
}
if (process.send && env.LAB_CHILD) clients(Number(env.LAB_CHILD));
else await run();
