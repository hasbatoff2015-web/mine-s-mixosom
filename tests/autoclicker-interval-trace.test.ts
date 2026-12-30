import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import {
  AUTOCLICKER_TRACE_LIMIT,
  AUTOCLICKER_TRACE_MAX_SESSIONS,
  AUTOCLICKER_TRACE_TTL_MS,
  AutoclickerIntervalTraceStore,
  autoclickerIntervalTraceEnabled,
  replayTraceIntervals,
} from '../server/anticheat/autoclicker/intervalTrace';
import { median, modeNeighborhoodRatio } from '../server/anticheat/autoclicker/intervalStats';
import { robustRhythmSnapshot } from '../server/anticheat/autoclicker/robustRhythm';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';
import { AutoclickerTracker } from '../server/anticheat/autoclicker/tracker';

function tracker(): AutoclickerTracker {
  return new AutoclickerTracker(new AutoclickerStore(undefined, 'memory', 'anarchy', 'anarchy'));
}

function record(ac: AutoclickerTracker, seq: number, at: number, client: number | null = at): void {
  ac.record({
    playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
    connectionId: 'c1', actionSeq: seq, commandSeq: seq, selectedSlot: 0,
    ...(client == null ? {} : { clientClickAtMs: client }),
    receivedAtMonotonicMs: at, receivedServerTick: seq, targetId: 'p2',
  });
}

function row(seq: number) {
  return {
    seq,
    clientIntervalMs: seq === 1 ? null : 50,
    serverIntervalMs: seq === 1 ? null : 50,
    clientAccepted: seq !== 1,
    serverAccepted: seq !== 1,
    clientReason: seq === 1 ? 'segment_start' : 'accepted',
    serverReason: seq === 1 ? 'segment_start' : 'accepted',
    batch: false,
    segmentStart: seq === 1,
    evaluation: false,
  };
}

describe('autoclicker interval trace store', () => {
  it('stays off unless deployment is exactly dev and the flag is set', () => {
    expect(autoclickerIntervalTraceEnabled({})).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_AUTOCLICKER_INTERVAL_TRACE: '1' })).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_DEPLOYMENT_ID: 'prod', FC_AUTOCLICKER_INTERVAL_TRACE: '1' })).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_DEPLOYMENT_ID: 'dev' })).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_DEPLOYMENT_ID: 'dev', FC_AUTOCLICKER_INTERVAL_TRACE: '1' })).toBe(true);
  });

  it('does not collect when disabled and keeps sessions isolated', () => {
    const disabled = new AutoclickerIntervalTraceStore(false);
    disabled.record('p1\0c1', row(1), 10);
    expect(disabled.snapshot('p1\0c1', 10)).toHaveLength(0);

    const store = new AutoclickerIntervalTraceStore(true);
    store.record('p1\0c1', row(1), 10);
    store.record('p1\0c2', row(1), 11);
    store.record('p1\0c1', row(2), 12);
    expect(store.snapshot('p1\0c1', 12).map((item) => item.seq)).toEqual([1, 2]);
    expect(store.snapshot('p1\0c2', 12)).toHaveLength(1);
    store.clearSession('p1\0c1');
    expect(store.snapshot('p1\0c1', 12)).toHaveLength(0);
    expect(store.snapshot('p1\0c2', 12)).toHaveLength(1);
  });

  it('enforces row, session and TTL bounds', () => {
    const store = new AutoclickerIntervalTraceStore(true);
    for (let i = 1; i <= AUTOCLICKER_TRACE_LIMIT + 5; i += 1) store.record('s', row(i), i);
    expect(store.snapshot('s', AUTOCLICKER_TRACE_LIMIT + 5)).toHaveLength(AUTOCLICKER_TRACE_LIMIT);
    expect(store.snapshot('s', AUTOCLICKER_TRACE_LIMIT + 5)[0]?.seq).toBe(6);

    for (let i = 0; i < AUTOCLICKER_TRACE_MAX_SESSIONS + 2; i += 1) store.record(`s${i}`, row(1), 100 + i);
    expect(store.sessionCount()).toBe(AUTOCLICKER_TRACE_MAX_SESSIONS);

    const ttl = new AutoclickerIntervalTraceStore(true);
    ttl.record('live', row(1), 1);
    expect(ttl.snapshot('live', 1 + AUTOCLICKER_TRACE_TTL_MS + 1)).toHaveLength(0);
  });

  it('keeps marker order, rejects duplicates, and works on an empty buffer', () => {
    const store = new AutoclickerIntervalTraceStore(true);
    expect(store.mark('s', 'manual_start', 0, 5)).toBe(true);
    expect(store.mark('s', 'manual_start', 0, 6)).toBe(false);
    store.record('s', row(1), 10);
    expect(store.mark('s', 'automation_start', 1, 20)).toBe(true);
    store.record('s', row(2), 30);
    expect(store.mark('s', 'automation_end', 2, 40)).toBe(true);
    const exported = store.exportSession('s', 40, { mode: 'anarchy', world: 'anarchy' });
    expect(exported?.markers.map((marker) => marker.label)).toEqual(['manual_start', 'automation_start', 'automation_end']);
    expect(exported?.markers[0]).toMatchObject({ seq: 0, elapsedMs: 0 });
    expect(exported?.markers[1]?.seq).toBe(1);
    expect(exported?.rows[1]?.clientIntervalMs).toBe(50);
    expect(exported?.rows[0]?.clientIntervalMs).toBeNull();
    expect(JSON.stringify(exported)).not.toMatch(/playerId|connectionId|uuid|token|nickname/i);
    expect(replayTraceIntervals(exported?.rows ?? []).serverIntervals).toEqual([50]);
  });
});

describe('autoclicker evaluation markers from tracker', () => {
  it('creates the first evaluation on event 21 and then every 8 events', () => {
    const ac = tracker();
    const marks: number[] = [];
    let t = 1_000;
    for (let seq = 1; seq <= 45; seq += 1) {
      record(ac, seq, t);
      const view = ac.sessionView('p1', 'c1')!;
      if (view.lastEvaluationRecordedEventCount === view.recordedEventCount) marks.push(view.recordedEventCount);
      const again = ac.sessionView('p1', 'c1')!;
      if (again.lastEvaluationRecordedEventCount === again.recordedEventCount && marks.at(-1) !== again.recordedEventCount) {
        marks.push(again.recordedEventCount);
      }
      t += 50;
    }
    expect(AUTOCLICKER_CONFIG.minIntervals + 1).toBe(21);
    expect(AUTOCLICKER_CONFIG.windowStepIntervals).toBe(8);
    expect(marks).toEqual([21, 29, 37, 45]);
  });

  it('keeps evaluation identity after the ring buffer fills and after a broken segment', () => {
    const ac = tracker();
    let t = 1_000;
    const marks: number[] = [];
    for (let seq = 1; seq <= AUTOCLICKER_CONFIG.maxEventsPerSession + 16; seq += 1) {
      record(ac, seq, t);
      const view = ac.sessionView('p1', 'c1')!;
      if (view.lastEvaluationRecordedEventCount === view.recordedEventCount) marks.push(view.recordedEventCount);
      t += 40;
    }
    expect(ac.sessionEventCount('p1', 'c1')).toBe(AUTOCLICKER_CONFIG.maxEventsPerSession);
    expect(marks[0]).toBe(21);
    expect(marks.every((value, index) => index === 0 || value - marks[index - 1]! === 8)).toBe(true);

    const broken = tracker();
    t = 1_000;
    for (let seq = 1; seq <= 21; seq += 1) {
      record(broken, seq, t, seq === 10 ? null : t);
      t += 50;
    }
    const view = broken.sessionView('p1', 'c1')!;
    expect(view.lastEvaluationRecordedEventCount).toBe(21);
  });
});

describe('autoclicker robust metric names', () => {
  it('measures nearMedianShare against the median, not the mode', () => {
    const values = [10, 10, 10, 30, 30, 40];
    expect(median(values)).toBe(20);
    const snapshot = robustRhythmSnapshot(values);
    expect(snapshot?.nearMedianShare).toBe(0);
    expect(modeNeighborhoodRatio(values)).toBeGreaterThan(0);
    expect(snapshot).not.toHaveProperty('nearModeShare');
    expect(snapshot?.trimmedStdevMs).toBeGreaterThanOrEqual(0);
  });

  it('keeps rare tails from changing the documented median share', () => {
    const values = [50, 50, 50, 50, 50, 50, 50, 80];
    const snapshot = robustRhythmSnapshot(values);
    expect(median(values)).toBe(50);
    expect(snapshot?.nearMedianShare).toBe(7 / 8);
  });
});
