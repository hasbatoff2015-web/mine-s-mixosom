import { describe, expect, it } from 'vitest';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';

interface WriteRow {
  readonly sql: string;
  readonly params?: readonly unknown[];
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function caseInput(playerId: string, status: 'watch' | 'suspicious' | 'observing', score: number, nowIso: string) {
  return {
    playerId,
    playerName: playerId,
    status,
    score,
    sampleCount: 20,
    evidence: { note: `${playerId}:${status}` } as never,
    nowIso,
  };
}

async function settlePersist(store: AutoclickerStore): Promise<void> {
  await store.flush();
  expect(store.pendingPersistCount()).toBe(0);
}

describe('autoclicker flush races', () => {
  it('writes an updated case that changes while flush is in progress', async () => {
    const writes: WriteRow[] = [];
    const firstDone = deferred();
    const hold = deferred();
    let armed = false;
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        writes.push({ sql, params });
        if (armed) {
          firstDone.resolve();
          await hold.promise;
        }
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    armed = true;
    store.upsert(caseInput('p1', 'suspicious', 80, '2026-12-27T00:00:01.000Z'));
    const flushing = store.flush();
    await firstDone.promise;
    store.upsert(caseInput('p1', 'observing', 10, '2026-12-27T00:00:02.000Z'));
    hold.resolve();
    await flushing;
    expect(store.pendingPersistCount()).toBe(0);
    expect(writes.at(-1)?.params?.[6]).toBe('observing');
    expect(writes.at(-1)?.params?.[7]).toBe(10);
  });

  it('writes a new dirty case created while flush is in progress', async () => {
    const writes: WriteRow[] = [];
    const firstDone = deferred();
    const hold = deferred();
    let armed = false;
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        writes.push({ sql, params });
        if (armed) {
          firstDone.resolve();
          await hold.promise;
        }
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    armed = true;
    store.upsert(caseInput('p1', 'suspicious', 70, '2026-12-27T00:00:01.000Z'));
    const flushing = store.flush();
    await firstDone.promise;
    store.upsert(caseInput('p2', 'watch', 55, '2026-12-27T00:00:02.000Z'));
    hold.resolve();
    await flushing;
    expect(store.pendingPersistCount()).toBe(0);
    expect(writes.some((row) => row.params?.[4] === 'p2' && row.params?.[6] === 'watch')).toBe(true);
  });

  it('runs another pass until dirty cases are gone', async () => {
    const writes: WriteRow[] = [];
    const gates = [deferred(), deferred(), deferred()];
    const started = [deferred(), deferred(), deferred()];
    let armed = false;
    let held = 0;
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        writes.push({ sql, params });
        if (armed) {
          const index = held;
          held += 1;
          started[index]?.resolve();
          await gates[index]?.promise;
        }
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    armed = true;
    store.upsert(caseInput('p1', 'suspicious', 80, '2026-12-27T00:00:01.000Z'));
    const flushing = store.flush();
    await started[0]!.promise;
    store.upsert(caseInput('p2', 'watch', 51, '2026-12-27T00:00:02.000Z'));
    gates[0]!.resolve();
    await started[1]!.promise;
    store.upsert(caseInput('p3', 'watch', 52, '2026-12-27T00:00:03.000Z'));
    gates[1]!.resolve();
    await started[2]!.promise;
    gates[2]!.resolve();
    await flushing;
    expect(store.pendingPersistCount()).toBe(0);
    expect(held).toBeGreaterThanOrEqual(3);
    expect(writes.some((row) => row.params?.[4] === 'p1' && row.params?.[6] === 'suspicious')).toBe(true);
    expect(writes.some((row) => row.params?.[4] === 'p2')).toBe(true);
    expect(writes.some((row) => row.params?.[4] === 'p3')).toBe(true);
  });

  it('rejects flush when the second pass fails and keeps the remaining dirty case', async () => {
    const firstDone = deferred();
    const hold = deferred();
    let armed = false;
    let armedWrites = 0;
    const database = {
      enabled: true,
      async query() {
        if (armed) {
          armedWrites += 1;
          if (armedWrites === 1) {
            firstDone.resolve();
            await hold.promise;
            return { rows: [], rowCount: 0 };
          }
          throw new Error('write failed');
        }
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    armed = true;
    store.upsert(caseInput('p1', 'suspicious', 80, '2026-12-27T00:00:01.000Z'));
    const flushing = store.flush();
    await firstDone.promise;
    store.upsert(caseInput('p2', 'watch', 55, '2026-12-27T00:00:02.000Z'));
    hold.resolve();
    await expect(flushing).rejects.toThrow('autoclicker flush failed');
    expect(store.pendingPersistCount()).toBeGreaterThan(0);
    expect(store.getByPlayer('p2')?.status).toBe('watch');
  });

  it('retries flush after a failed pass and persists the leftover case', async () => {
    let fail = false;
    const writes: WriteRow[] = [];
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        if (fail) throw new Error('write failed');
        writes.push({ sql, params });
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    fail = true;
    store.upsert(caseInput('p1', 'suspicious', 80, '2026-12-27T00:00:01.000Z'));
    await expect(store.flush()).rejects.toThrow('autoclicker flush failed');
    expect(store.pendingPersistCount()).toBe(1);
    fail = false;
    await store.flush();
    expect(store.pendingPersistCount()).toBe(0);
    expect(writes.at(-1)?.params?.[6]).toBe('suspicious');
  });

  it('joins parallel flush calls onto one serialized write sequence', async () => {
    const writes: WriteRow[] = [];
    const started = deferred();
    const hold = deferred();
    let armed = false;
    let inFlight = 0;
    let maxInFlight = 0;
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        writes.push({ sql, params });
        if (armed) {
          started.resolve();
          await hold.promise;
        }
        inFlight -= 1;
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    armed = true;
    store.upsert(caseInput('p1', 'suspicious', 80, '2026-12-27T00:00:01.000Z'));
    const first = store.flush();
    const second = store.flush();
    await started.promise;
    expect(maxInFlight).toBe(1);
    hold.resolve();
    await Promise.all([first, second]);
    expect(maxInFlight).toBe(1);
    expect(store.pendingPersistCount()).toBe(0);
  });

  it('does not let a stale in-flight snapshot overwrite a newer case', async () => {
    const writes: WriteRow[] = [];
    const started = deferred();
    const hold = deferred();
    let armed = false;
    const database = {
      enabled: true,
      async query(sql: string, params?: readonly unknown[]) {
        if (armed) {
          started.resolve();
          await hold.promise;
        }
        writes.push({ sql, params });
        return { rows: [], rowCount: 0 };
      },
    };
    const store = new AutoclickerStore(database as never, 'dep', 'anarchy', 'anarchy');
    store.upsert(caseInput('p1', 'watch', 50, '2026-12-27T00:00:00.000Z'));
    await settlePersist(store);
    armed = true;
    store.upsert(caseInput('p1', 'watch', 60, '2026-12-27T00:00:01.000Z'));
    const flushing = store.flush();
    await started.promise;
    store.upsert(caseInput('p1', 'suspicious', 90, '2026-12-27T00:00:02.000Z'));
    hold.resolve();
    await flushing;
    expect(writes.at(-1)?.params?.[6]).toBe('suspicious');
    expect(writes.at(-1)?.params?.[7]).toBe(90);
    expect(store.getByPlayer('p1')?.score).toBe(90);
    expect(store.pendingPersistCount()).toBe(0);
  });
});
