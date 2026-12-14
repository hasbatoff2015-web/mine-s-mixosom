export function ranges(n, workers) {
  if (!Number.isInteger(n) || n < 1 || n > 300 || !Number.isInteger(workers) || workers < 1 || workers > 32)
    throw Error('expected 1..300 players and 1..32 workers');
  const pairs = Math.ceil(n / 2);
  const count = Math.min(workers, pairs);
  const boundary = (k) => Math.min(n, 2 * Math.floor((pairs * k) / count));
  return Array.from({ length: count }, (_, k) => ({
    offset: boundary(k),
    size: boundary(k + 1) - boundary(k),
  }));
}

export function pooled(windows) {
  // Identical nearest-rank rule to lab.ts. Each worker already bounds its windows.
  const count = windows.reduce((n, a) => n + a.length, 0);
  const all = new Float64Array(count);
  let at = 0;
  for (const window of windows) {
    all.set(window, at);
    at += window.length;
  }
  all.sort();
  const p = (q) => all[Math.ceil(count * q) - 1] ?? 0;
  return {
    count,
    mean: all.reduce((a, b) => a + b, 0) / (count || 1),
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
  };
}

const sum = (rows, key) => rows.reduce((v, r) => v + r[key], 0);
const cores = (cpu, ms) => (cpu.user + cpu.system) / 1000 / ms;
export function combine(output, ready, done) {
  const { n, profile, ms } = output;
  const expected = ranges(n, done.length);
  if (
    ready.length !== expected.length ||
    done.some(
      (r, i) =>
        [r, ready[i]].some((row) => row.size !== expected[i].size || row.offset !== expected[i].offset) ||
        r.connected !== r.size ||
        !(r.clientMs > 0),
    )
  )
    throw Error('missing or duplicate worker');
  const workers = done.map(({ samples, ...r }) => ({
    ...r,
    cpuCores: cores(r.cpu, r.clientMs),
    frameHz: (r.steps * 1000) / r.clientMs,
    inputHz: (r.inputs * 1000) / r.clientMs / r.size,
    stateHz: (r.states * 1000) / r.clientMs / r.size,
  }));
  const client = {
    done: true,
    clientMs:
      sum(
        workers.map((r) => ({ weighted: r.clientMs * r.size })),
        'weighted',
      ) / n,
    cpu: {
      user: sum(
        workers.map((r) => r.cpu),
        'user',
      ),
      system: sum(
        workers.map((r) => r.cpu),
        'system',
      ),
    },
  };
  for (const key of [
    'held',
    'blockRows',
    'negotiated',
    'rejoins',
    'inputs',
    'upPackets',
    'poses',
    'entities',
    'connected',
    'closed',
    'invalid',
    'states',
    'active',
    'recentAck',
    'sent',
    'up',
    'blocks',
    'rss',
  ])
    client[key] = sum(done, key);
  for (const key of ['peakUp', 'peakDown']) client[key] = Math.max(...done.map((r) => r[key]));
  client.steps = Math.min(...done.map((r) => r.steps));
  for (const key of ['types', 'outcomes', 'packets']) {
    client[key] = Object.create(null);
    for (const row of done)
      for (const [k, v] of Object.entries(row[key])) client[key][k] = (client[key][k] ?? 0) + v;
  }
  for (const key of ['ack', 'action', 'decode', ...(profile === 'slow' ? ['regularAck', 'delayedAck'] : [])])
    client[key] = pooled(done.map((r) => r.samples[key]));
  const joins = {
    ready: true,
    joinMs: pooled(ready.map((r) => r.samples)),
    elapsed: Math.max(...ready.map((r) => r.elapsed)),
  };
  const complete =
    client.active === n &&
    !client.invalid &&
    client.closed === client.rejoins &&
    output.trend.at(-1).online === n &&
    output.ticks > 0;
  const summary = {
    mode: output.mode,
    profile,
    n,
    workers: workers.length,
    complete,
    tps: output.tps,
    dropped: output.dropped,
    flushHz: (1000 * output.step.count) / ms,
    mergedSteps: output.ticks - output.step.count,
    emptyLoops: output.loop.empty,
    catchUpLoops: output.loop.catchUp,
    overBudget: output.loop.overBudget,
    discardedMs: output.loop.discardedMs,
    lateP95: output.loop.lateness.p95,
    maxBufferedBytes: Math.max(...output.trend.map((r) => r.high)),
    maxCommandQueue: Math.max(...output.trend.map((r) => r.q)),
    held: client.held,
    cycleP95: output.step.p95,
    cycleP99: output.step.p99,
    ackP95: client.ack.p95,
    ackP99: client.ack.p99,
    inputHz: (client.inputs * 1000) / client.clientMs / n,
    stateHz: (client.states * 1000) / client.clientMs / n,
    minWorkerHz: Math.min(...workers.map((r) => r.frameHz)),
    worstWorkerLoopP99: Math.max(...workers.map((r) => r.loopP99)),
    serverCpu: cores(output.cpu, ms),
    clientCpu: sum(workers, 'cpuCores'),
    serverMiB: Math.max(...output.trend.map((r) => r.rss)) / 1048576,
    clientMiB: client.rss / 1048576,
    downMbps: (output.calls.bytes * 0.008) / ms,
    upMbps: (client.up * 0.008) / client.clientMs,
    gcP95: output.gc.p95,
    active: client.active,
    recentAck: client.recentAck,
    invalid: client.invalid,
    attempts: client.sent,
    hits: client.outcomes.hit ?? 0,
    blocks: client.blocks,
    serverMs: ms,
    clientMs: client.clientMs,
  };
  return { ...output, joins, client, workers, summary };
}

// Linux /proc/stat counters are cumulative ticks. Guest times are already
// included in user/nice and must not be added again.
export function hostUsage(samples) {
  const ticks = (phase) =>
    samples
      .find((s) => s.phase === phase)
      ?.cpu.trim()
      .split(/\s+/)
      .slice(1, 9)
      .map(Number);
  const a = ticks('go'),
    b = ticks('end');
  const missing = { hostBusyPct: null, hostStealPct: null };
  if (a?.length !== 8 || b?.length !== 8) return missing;
  const delta = b.map((v, i) => v - a[i]);
  const total = delta.reduce((x, y) => x + y, 0);
  if (!(total > 0) || delta.some((x) => x < 0)) return missing;
  return {
    hostBusyPct: (100 * (total - delta[3] - delta[4] - delta[7])) / total,
    hostStealPct: (100 * delta[7]) / total,
  };
}
