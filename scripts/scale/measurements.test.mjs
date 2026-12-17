import assert from 'node:assert/strict';
import { combine, ranges, pooled, hostUsage } from './measurements.mjs';

// The lab also runs directly with node --test on generator machines.
const { test } = process.env.VITEST ? await import('vitest') : await import('node:test');

test('cover each bot exactly once, keeping pairs and the final odd bot', () => {
  for (const n of [1, 2, 7, 25, 50, 100, 150, 200, 300]) {
    for (const count of [1, 2, 4, 13, 32]) {
      const partition = ranges(n, count);
      assert.equal(partition.length, Math.min(count, Math.ceil(n / 2)));
      let next = 0;
      for (const { offset, size } of partition) {
        assert.equal(offset, next);
        assert.equal(offset % 2, 0);
        assert.ok(size > 0);
        next += size;
      }
      assert.equal(next, n);
    }
  }
  for (const pair of [
    [0, 1],
    [301, 2],
    [5, 0],
    [1, 1.5],
    [1, 33],
  ])
    assert.throws(() => ranges(...pair));
});

test('nearest rank across unequal windows, including an empty one', () => {
  const r = pooled([[], Array(95).fill(10), Array(5).fill(1000)]);
  assert.deepEqual(r, { count: 100, mean: 59.5, p50: 10, p95: 10, p99: 1000, max: 1000 });
  assert.equal(pooled([[]]).max, 0);
});

test('merge counters and normalize rates by actual player time', () => {
  const parts = ranges(5, 2);
  const ready = parts.map((p) => ({ ...p, elapsed: 100, samples: [2] }));
  const done = parts.map((p, i) => ({
    ...p,
    connected: p.size,
    clientMs: 1000 * (i + 1),
    cpu: { user: 300000, system: 20000 },
    rss: 10000,
    inputs: p.size * 20 * (i + 1),
    states: p.size * 15 * (i + 1),
    steps: 20 * (i + 1),
    active: p.size,
    recentAck: p.size,
    closed: 0,
    rejoins: 0,
    invalid: 0,
    held: 0,
    blockRows: 0,
    negotiated: p.size,
    upPackets: 4,
    poses: 3,
    entities: 1,
    sent: 1,
    up: 10,
    blocks: 2,
    peakUp: 8,
    peakDown: 40,
    loopP99: 1,
    types: {},
    packets: {},
    outcomes: { hit: 1 },
    samples: { ack: [i], decode: [], action: [] },
  }));
  const server = {
    n: 5,
    ms: 1500,
    cpu: { user: 1000000, system: 20000 },
    profile: 'daily',
    step: { count: 24 },
    loop: { empty: 2, catchUp: 5, overBudget: 4, discardedMs: 0, lateness: { p95: 8 } },
    ticks: 30,
    trend: [{ online: 5, rss: 1, high: 35, q: 2 }],
    calls: { bytes: 1000 },
    gc: {},
  };
  const r = combine(server, ready, done);
  assert.equal(r.summary.inputHz, 20);
  assert.equal(r.summary.stateHz, 15);
  assert.equal(r.summary.flushHz, 16);
  assert.equal(r.summary.mergedSteps, 6);
  assert.equal(r.summary.maxBufferedBytes, 35);
  assert.equal(r.summary.maxCommandQueue, 2);
  assert.equal(r.summary.hits, 2);
  assert.equal(r.summary.complete, true);
  assert.equal(r.client.cpu.user, 600000);
  assert.equal(r.workers[0].samples, undefined);
  done[0].invalid++;
  assert.equal(combine(server, ready, done).summary.complete, false);
  assert.throws(() => combine(server, ready, [done[0], done[0]]));
});

test('exclude guest, idle and steal from VPS busy time', () => {
  assert.deepEqual(
    hostUsage([
      { phase: 'go', cpu: 'cpu 1 1 1 1 1 1 1 1 0 0' },
      { phase: 'end', cpu: 'cpu 41 1 21 21 11 1 1 11 5 0' },
    ]),
    { hostBusyPct: 60, hostStealPct: 10 },
  );
  assert.equal(hostUsage([]).hostBusyPct, null);
});
