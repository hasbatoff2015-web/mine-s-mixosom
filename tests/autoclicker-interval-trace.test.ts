import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import { extractIntervalSeries } from '../server/anticheat/autoclicker/detector';
import {
  AUTOCLICKER_TRACE_LIMIT,
  AUTOCLICKER_TRACE_MAX_SESSIONS,
  AUTOCLICKER_TRACE_TTL_MS,
  AutoclickerIntervalTraceStore,
  autoclickerIntervalTraceEnabled,
  autoclickerTraceSessionKey,
  buildIntervalTraceRow,
  classifyClientTraceInterval,
  replayTraceIntervals,
} from '../server/anticheat/autoclicker/intervalTrace';
import { median, modeNeighborhoodRatio, usableInterval } from '../server/anticheat/autoclicker/intervalStats';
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
    clientTelemetryValid: true,
    clientAccepted: seq !== 1,
    serverAccepted: seq !== 1,
    clientReason: seq === 1 ? 'segment_start' : 'accepted',
    serverReason: seq === 1 ? 'segment_start' : 'accepted',
    batch: false,
    segmentStart: seq === 1,
    evaluation: false,
  };
}

function click(at: number, extras: { client?: number | null; telemetry?: 'ok' | 'missing' | 'invalid'; batch?: boolean } = {}) {
  return {
    ...(extras.client === null || extras.telemetry === 'missing' || extras.telemetry === 'invalid'
      ? {}
      : { clientClickAtMs: extras.client ?? at }),
    clientTelemetry: extras.telemetry ?? (extras.client === null ? 'missing' : 'ok'),
    receivedAtMonotonicMs: at,
    batch: extras.batch === true,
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
    expect(store.mark('s', 'manual_start', 0, 5)).toEqual({ ok: true });
    expect(store.mark('s', 'manual_start', 0, 6)).toEqual({ ok: false, reason: 'duplicate_marker' });
    store.record('s', row(1), 10);
    expect(store.mark('s', 'automation_start', 1, 20)).toEqual({ ok: true });
    store.record('s', row(2), 30);
    expect(store.mark('s', 'automation_end', 2, 40)).toEqual({ ok: true });
    const exported = store.exportSession('s', 40, { mode: 'anarchy', world: 'anarchy' });
    expect(exported?.markers.map((marker) => marker.label)).toEqual(['manual_start', 'automation_start', 'automation_end']);
    expect(exported?.markers[0]).toMatchObject({ seq: 0, elapsedMs: 0 });
    expect(exported?.markers[1]?.seq).toBe(1);
    expect(exported?.rows[1]?.clientIntervalMs).toBe(50);
    expect(exported?.rows[0]?.clientIntervalMs).toBeNull();
    expect(JSON.stringify(exported)).not.toMatch(/playerId|connectionId|uuid|token|nickname/i);
    expect(replayTraceIntervals(exported?.rows ?? []).serverIntervals).toEqual([50]);
  });

  it('allows automation without manual_start and rejects every illegal marker order', () => {
    const allowed = new AutoclickerIntervalTraceStore(true);
    expect(allowed.mark('s', 'automation_start', 0, 1)).toEqual({ ok: true });
    expect(allowed.mark('s', 'automation_end', 1, 2)).toEqual({ ok: true });

    const endFirst = new AutoclickerIntervalTraceStore(true);
    expect(endFirst.mark('s', 'automation_end', 0, 1)).toEqual({ ok: false, reason: 'marker_order' });

    const repeatStart = new AutoclickerIntervalTraceStore(true);
    expect(repeatStart.mark('s', 'automation_start', 0, 1)).toEqual({ ok: true });
    expect(repeatStart.mark('s', 'automation_start', 1, 2)).toEqual({ ok: false, reason: 'duplicate_marker' });

    const lateManual = new AutoclickerIntervalTraceStore(true);
    expect(lateManual.mark('s', 'automation_start', 0, 1)).toEqual({ ok: true });
    expect(lateManual.mark('s', 'manual_start', 1, 2)).toEqual({ ok: false, reason: 'marker_order' });

    const repeatEnd = new AutoclickerIntervalTraceStore(true);
    expect(repeatEnd.mark('s', 'automation_start', 0, 1)).toEqual({ ok: true });
    expect(repeatEnd.mark('s', 'automation_end', 1, 2)).toEqual({ ok: true });
    expect(repeatEnd.mark('s', 'automation_end', 2, 3)).toEqual({ ok: false, reason: 'duplicate_marker' });
    expect(repeatEnd.mark('s', 'manual_start', 3, 4)).toEqual({ ok: false, reason: 'experiment_complete' });
  });
});

describe('autoclicker client interval semantics', () => {
  it('keeps raw intervals and accepts only detector-usable bounds', () => {
    expect(AUTOCLICKER_CONFIG.minIntervalMs).toBe(8);
    expect(AUTOCLICKER_CONFIG.maxIntervalMs).toBe(1_500);
    expect(AUTOCLICKER_CONFIG.maxClientJumpMs).toBe(5_000);

    const previous = click(1_000, { client: 1_000 });
    const cases = [
      { delta: 1_499, accepted: true, reason: 'accepted' },
      { delta: 1_500, accepted: true, reason: 'accepted' },
      { delta: 1_501, accepted: false, reason: 'above_max_interval' },
      { delta: 5_000, accepted: false, reason: 'above_max_interval' },
    ] as const;
    for (const item of cases) {
      const current = click(1_000 + item.delta, { client: 1_000 + item.delta });
      const classified = classifyClientTraceInterval(previous, current);
      expect(classified.clientIntervalMs).toBe(item.delta);
      expect(classified.clientTelemetryValid).toBe(true);
      expect(classified.clientAccepted).toBe(item.accepted);
      expect(classified.clientReason).toBe(item.reason);
      expect(usableInterval(item.delta)).toBe(item.accepted);
    }
  });

  it('classifies pairwise client reasons from both events', () => {
    const valid = click(1_050, { client: 1_050 });
    expect(classifyClientTraceInterval(undefined, valid).clientReason).toBe('segment_start');
    expect(classifyClientTraceInterval(click(1_000, { client: 1_000 }), valid)).toMatchObject({
      clientIntervalMs: 50,
      clientAccepted: true,
      clientReason: 'accepted',
    });
    expect(classifyClientTraceInterval(click(1_000, { client: null }), valid).clientReason).toBe('previous_missing');
    expect(classifyClientTraceInterval(click(1_000, { telemetry: 'invalid' }), valid).clientReason).toBe('previous_invalid');
    expect(classifyClientTraceInterval(click(1_000, { client: 1_000 }), click(1_050, { client: null })).clientReason).toBe('current_missing');
    expect(classifyClientTraceInterval(click(1_000, { client: 1_000 }), click(1_050, { telemetry: 'invalid' })).clientReason).toBe('current_invalid');
    expect(classifyClientTraceInterval(click(1_000, { client: 1_000 }), click(1_004, { client: 1_004 }))).toMatchObject({
      clientIntervalMs: 4,
      clientAccepted: false,
      clientReason: 'below_min_interval',
    });
    expect(classifyClientTraceInterval(click(1_000, { client: 1_000 }), click(2_501, { client: 2_501 }))).toMatchObject({
      clientIntervalMs: 1_501,
      clientAccepted: false,
      clientReason: 'above_max_interval',
    });
    expect(classifyClientTraceInterval(undefined, valid).clientReason).not.toBe('ok');
    expect(classifyClientTraceInterval(click(1_000, { client: null }), valid).clientReason).not.toBe('accepted');
  });

  it('replays the same usable client intervals the detector keeps', () => {
    const ac = tracker();
    const stamps: Array<number | null> = [1_000, 1_050, 1_100, null, 1_200, 1_204, 2_704, 4_204, 9_204];
    let serverAt = 1_000;
    stamps.forEach((stamp, index) => {
      record(ac, index + 1, serverAt, stamp);
      serverAt += 50;
    });
    const events = ac.sessionEvents('p1', 'c1');
    const detectorIntervals = extractIntervalSeries(events).clientIntervals.filter((interval) => usableInterval(interval));
    const store = new AutoclickerIntervalTraceStore(true);
    events.forEach((event, index) => {
      store.record('s', buildIntervalTraceRow(index === 0 ? undefined : events[index - 1], event, {
        seq: index + 1,
        evaluation: false,
      }), 10 + index);
    });
    const replay = replayTraceIntervals(store.snapshot('s', 30));
    expect(replay.clientIntervals).toEqual(detectorIntervals);
    expect(store.snapshot('s', 30)[0]?.clientReason).toBe('segment_start');
    expect(store.snapshot('s', 30).some((item) => item.clientReason === 'ok')).toBe(false);
    expect(store.snapshot('s', 30).some((item) => item.clientIntervalMs === 5_000 && item.clientAccepted)).toBe(false);
    expect(store.snapshot('s', 30).some((item) => item.clientIntervalMs === 5_000 && item.clientReason === 'above_max_interval')).toBe(true);
  });
});

describe('autoclicker trace session lookup bounds', () => {
  it('keeps player lookup inside the bounded session store', () => {
    const store = new AutoclickerIntervalTraceStore(true);
    for (let i = 0; i < AUTOCLICKER_TRACE_MAX_SESSIONS + 4; i += 1) {
      store.record(autoclickerTraceSessionKey(`p${i}`, `c${i}`), row(1), 100 + i);
    }
    expect(store.sessionCount()).toBe(AUTOCLICKER_TRACE_MAX_SESSIONS);
    expect(store.latestSessionKeyForPlayer('p0', 200)).toBeUndefined();
    expect(store.latestSessionKeyForPlayer(`p${AUTOCLICKER_TRACE_MAX_SESSIONS + 3}`, 200)).toBe(
      autoclickerTraceSessionKey(`p${AUTOCLICKER_TRACE_MAX_SESSIONS + 3}`, `c${AUTOCLICKER_TRACE_MAX_SESSIONS + 3}`),
    );

    const ttl = new AutoclickerIntervalTraceStore(true);
    ttl.record(autoclickerTraceSessionKey('live', 'c1'), row(1), 1);
    expect(ttl.latestSessionKeyForPlayer('live', 1)).toBe(autoclickerTraceSessionKey('live', 'c1'));
    expect(ttl.latestSessionKeyForPlayer('live', 1 + AUTOCLICKER_TRACE_TTL_MS + 1)).toBeUndefined();
    expect(ttl.sessionCount()).toBe(0);

    const reconnect = new AutoclickerIntervalTraceStore(true);
    reconnect.record(autoclickerTraceSessionKey('p1', 'old'), row(1), 10);
    reconnect.record(autoclickerTraceSessionKey('p1', 'new'), row(1), 20);
    expect(reconnect.latestSessionKeyForPlayer('p1', 20)).toBe(autoclickerTraceSessionKey('p1', 'new'));
    expect(reconnect.sessionCount()).toBe(2);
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
