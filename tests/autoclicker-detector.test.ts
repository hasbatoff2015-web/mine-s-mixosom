import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import { evaluateWindow, extractIntervalSeries } from '../server/anticheat/autoclicker/detector';
import { computeIntervalStats } from '../server/anticheat/autoclicker/intervalStats';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';
import { AutoclickerTracker } from '../server/anticheat/autoclicker/tracker';
import type { AutoclickerClickEvent } from '../server/anticheat/autoclicker/types';

function event(partial: Partial<AutoclickerClickEvent> & Pick<AutoclickerClickEvent, 'actionSeq' | 'commandSeq' | 'receivedAtMonotonicMs'>): AutoclickerClickEvent {
  return {
    playerId: 'p1',
    playerName: 'Ada',
    serverMode: 'anarchy',
    worldId: 'anarchy',
    connectionId: 'c1',
    selectedSlot: 0,
    receivedServerTick: partial.actionSeq,
    targetId: 'p2',
    batch: false,
    ...partial,
  };
}

function tracker(): AutoclickerTracker {
  return new AutoclickerTracker(new AutoclickerStore(undefined, 'memory', 'anarchy', 'anarchy'));
}

function feed(
  target: AutoclickerTracker,
  count: number,
  intervalMs: number,
  options: {
    jitter?: (index: number) => number;
    client?: boolean;
    commandSeq?: (index: number) => number;
    connectionId?: string;
    start?: number;
  } = {},
): void {
  const start = options.start ?? 1_000;
  for (let i = 0; i < count; i += 1) {
    const jitter = options.jitter?.(i) ?? 0;
    const at = start + i * intervalMs + jitter;
    target.record({
      playerId: 'p1',
      playerName: 'Ada',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      connectionId: options.connectionId ?? 'c1',
      actionSeq: i + 1,
      commandSeq: options.commandSeq?.(i) ?? i + 1,
      selectedSlot: 0,
      ...(options.client === false ? {} : { clientClickAtMs: at }),
      receivedAtMonotonicMs: at,
      receivedServerTick: i + 1,
      targetId: 'p2',
    });
  }
}

describe('autoclicker interval math', () => {
  it('computes CV, MAD and repeated ratios for a flat rhythm', () => {
    const stats = computeIntervalStats('clientReportedIntervals', Array.from({ length: 20 }, () => 50), 1_000);
    expect(stats?.coefficientOfVariation).toBe(0);
    expect(stats?.madMs).toBe(0);
    expect(stats?.repeatedIntervalRatio).toBe(1);
    expect(stats?.cps).toBeGreaterThan(15);
  });
});

describe('autoclicker detector', () => {
  it('flags uniform autoclicker-like intervals after sustained windows', () => {
    const ac = tracker();
    feed(ac, 72, 50);
    const incidents = ac.listIncidents().incidents;
    expect(incidents.length).toBe(1);
    expect(incidents[0]?.status).toBe('suspicious');
    expect(incidents[0]?.evidence.triggeredFeatures.some((feature) => feature.includes('low_cv'))).toBe(true);
    expect(incidents[0]?.score).toBeGreaterThanOrEqual(AUTOCLICKER_CONFIG.suspiciousScore);
  });

  it('keeps near-uniform jitter as watch or suspicious, not a clean observe', () => {
    const ac = tracker();
    feed(ac, 72, 50, { jitter: (index) => (index % 2 === 0 ? 1.5 : -1.5) });
    const status = ac.listIncidents().incidents[0]?.status;
    expect(status === 'watch' || status === 'suspicious').toBe(true);
  });

  it('does not open a case for irregular human clicks', () => {
    const ac = tracker();
    const human = [90, 140, 70, 180, 110, 65, 200, 95, 130, 75, 160, 88, 175, 102, 69, 190, 120, 84, 150, 77];
    let t = 1_000;
    for (let i = 0; i < 72; i += 1) {
      t += human[i % human.length]!;
      ac.record({
        playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
        connectionId: 'c1', actionSeq: i + 1, commandSeq: i + 1, selectedSlot: 0,
        clientClickAtMs: t, receivedAtMonotonicMs: t, receivedServerTick: i + 1, targetId: 'p2',
      });
    }
    expect(ac.listIncidents().incidents).toEqual([]);
  });

  it('does not treat high CPS without periodicity as an autoclicker', () => {
    const ac = tracker();
    feed(ac, 72, 50, { jitter: (index) => ((index * 17) % 23) - 11 });
    const incident = ac.listIncidents().incidents[0];
    expect(incident?.status === 'suspicious').toBeFalsy();
  });

  it('ignores a short burst of fast clicks', () => {
    const ac = tracker();
    feed(ac, 10, 40);
    expect(ac.listIncidents().incidents).toEqual([]);
    const series = extractIntervalSeries(ac.sessionEvents('p1', 'c1'));
    const evaluation = evaluateWindow(series, [], 2_000);
    expect(evaluation.status).toBe('observing');
  });

  it('requires several consecutive suspicious windows', () => {
    const ac = tracker();
    feed(ac, 44, 50);
    expect(ac.listIncidents().incidents[0]?.status ?? 'observing').not.toBe('suspicious');
    for (let i = 44; i < 72; i += 1) {
      const at = 1_000 + i * 50;
      ac.record({
        playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
        connectionId: 'c1', actionSeq: i + 1, commandSeq: i + 1, selectedSlot: 0,
        clientClickAtMs: at, receivedAtMonotonicMs: at, receivedServerTick: i + 1, targetId: 'p2',
      });
    }
    expect(ac.listIncidents().incidents[0]?.status).toBe('suspicious');
  });

  it('stays observing when there are too few events', () => {
    const ac = tracker();
    feed(ac, 6, 50);
    expect(ac.sessionEventCount('p1', 'c1')).toBe(6);
    expect(ac.listIncidents().incidents).toEqual([]);
  });

  it('drops non-monotonic and invalid client timestamps', () => {
    const ac = tracker();
    ac.record({
      playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
      connectionId: 'c1', actionSeq: 1, commandSeq: 1, selectedSlot: 0,
      clientClickAtMs: 100, receivedAtMonotonicMs: 100, receivedServerTick: 1, targetId: 'p2',
    });
    ac.record({
      playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
      connectionId: 'c1', actionSeq: 2, commandSeq: 2, selectedSlot: 0,
      clientClickAtMs: 90, receivedAtMonotonicMs: 150, receivedServerTick: 2, targetId: 'p2',
    });
    ac.record({
      playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
      connectionId: 'c1', actionSeq: 3, commandSeq: 3, selectedSlot: 0,
      clientClickAtMs: Number.NaN, receivedAtMonotonicMs: 200, receivedServerTick: 3, targetId: 'p2',
    });
    const events = ac.sessionEvents('p1', 'c1');
    expect(events[1]?.clientClickAtMs).toBeUndefined();
    expect(events[2]?.clientClickAtMs).toBeUndefined();
  });

  it('resets session statistics when the connection changes', () => {
    const ac = tracker();
    feed(ac, 20, 50, { connectionId: 'c1' });
    expect(ac.sessionEventCount('p1', 'c1')).toBe(20);
    ac.record({
      playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
      connectionId: 'c2', actionSeq: 1, commandSeq: 1, selectedSlot: 0,
      clientClickAtMs: 10, receivedAtMonotonicMs: 10, receivedServerTick: 1, targetId: 'p2',
    });
    expect(ac.sessionEventCount('p1', 'c1')).toBe(0);
    expect(ac.sessionEventCount('p1', 'c2')).toBe(1);
  });

  it('caps the ring buffer', () => {
    const ac = tracker();
    feed(ac, AUTOCLICKER_CONFIG.maxEventsPerSession + 20, 40);
    expect(ac.sessionEventCount('p1', 'c1')).toBe(AUTOCLICKER_CONFIG.maxEventsPerSession);
  });

  it('groups identical commandSeq values as a batch and drops distorted server intervals', () => {
    const events = [
      event({ actionSeq: 1, commandSeq: 1, receivedAtMonotonicMs: 0, clientClickAtMs: 0 }),
      event({ actionSeq: 2, commandSeq: 2, receivedAtMonotonicMs: 50, clientClickAtMs: 50 }),
      event({ actionSeq: 3, commandSeq: 3, receivedAtMonotonicMs: 100, clientClickAtMs: 100, batch: true }),
      event({ actionSeq: 4, commandSeq: 3, receivedAtMonotonicMs: 101, clientClickAtMs: 150, batch: true }),
      event({ actionSeq: 5, commandSeq: 4, receivedAtMonotonicMs: 200, clientClickAtMs: 200 }),
    ];
    const series = extractIntervalSeries(events);
    expect(series.batchGroupsCount).toBe(1);
    expect(series.serverIntervals).toEqual([50]);
    expect(series.clientIntervals).toEqual([50, 50, 50, 50]);
  });

  it('does not register the same actionSeq twice', () => {
    const ac = tracker();
    const input = {
      playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
      connectionId: 'c1', actionSeq: 7, commandSeq: 3, selectedSlot: 0,
      clientClickAtMs: 10, receivedAtMonotonicMs: 10, receivedServerTick: 1, targetId: 'p2',
    };
    expect(ac.record(input)).toBeTruthy();
    expect(ac.record(input)).toBeUndefined();
    expect(ac.sessionEventCount('p1', 'c1')).toBe(1);
  });

  it('clears observation on disconnect', () => {
    const ac = tracker();
    feed(ac, 8, 50);
    ac.disconnect('p1', 'c1');
    expect(ac.sessionEventCount('p1', 'c1')).toBe(0);
  });
});

describe('autoclicker store persistence', () => {
  it('writes aggregates instead of one row per click', async () => {
    const writes: string[] = [];
    const database = {
      enabled: true,
      async query(sql: string) {
        writes.push(sql);
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    const ac = new AutoclickerTracker(store);
    feed(ac, 72, 50);
    await store.flush();
    const inserts = writes.filter((sql) => sql.includes('INSERT INTO autoclicker_cases'));
    expect(ac.listIncidents().incidents.length).toBe(1);
    expect(inserts.length).toBeGreaterThan(0);
    expect(inserts.length).toBeLessThan(10);
    expect(writes.some((sql) => sql.includes('INSERT INTO autoclicker_cases') && sql.includes('$1'))).toBe(true);
  });

  it('flushes the latest throttled aggregate on shutdown', async () => {
    const writes: Array<{ sql: string; params?: readonly unknown[] }> = [];
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        writes.push({ sql, params });
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert({
      playerId: 'p1', playerName: 'Ada', status: 'watch', score: 50, sampleCount: 20,
      evidence: { note: 'first' } as never, nowIso: '2026-12-27T00:00:00.000Z',
    });
    store.upsert({
      playerId: 'p1', playerName: 'Ada', status: 'suspicious', score: 80, sampleCount: 40,
      evidence: { note: 'latest' } as never, nowIso: '2026-12-27T00:00:01.000Z',
    });
    await store.flush();
    const inserts = writes.filter((row) => row.sql.includes('INSERT INTO autoclicker_cases'));
    expect(inserts.length).toBeGreaterThan(0);
    expect(inserts.length).toBeLessThan(4);
    expect(inserts.at(-1)?.params?.[6]).toBe('suspicious');
    expect(inserts.at(-1)?.params?.[7]).toBe(80);
  });
});
