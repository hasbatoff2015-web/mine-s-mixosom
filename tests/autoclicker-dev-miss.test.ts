import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import { formatEnforcementLog, formatEvaluationLog } from '../server/anticheat/autoclicker/diagnostics';
import { AutoclickerEnforcementPolicy } from '../server/anticheat/autoclicker/enforcement';
import { AUTOCLICKER_ENFORCEMENT_DEFAULTS } from '../server/anticheat/autoclicker/enforcementConfig';
import { computeIntervalStats } from '../server/anticheat/autoclicker/intervalStats';
import {
  AutoclickerIntervalTraceStore,
  autoclickerIntervalTraceEnabled,
  replayTraceIntervals,
} from '../server/anticheat/autoclicker/intervalTrace';
import { diagnosticRobustDecision } from '../server/anticheat/autoclicker/robustRhythm';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';
import { AutoclickerTracker } from '../server/anticheat/autoclicker/tracker';

const enabled = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };

function tracker(): AutoclickerTracker {
  return new AutoclickerTracker(new AutoclickerStore(undefined, 'memory', 'anarchy', 'anarchy'));
}

function record(ac: AutoclickerTracker, seq: number, at: number): void {
  ac.record({
    playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
    connectionId: 'c1', actionSeq: seq, commandSeq: Math.floor((seq - 1) / 2) + 1, selectedSlot: 0,
    clientClickAtMs: at, receivedAtMonotonicMs: at, receivedServerTick: seq, targetId: 'p2',
  });
}

function decide(ac: AutoclickerTracker, enforce: AutoclickerEnforcementPolicy, extras: { targetIsPlayer?: boolean; now?: number } = {}) {
  const view = ac.sessionView('p1', 'c1');
  const last = view?.events[view.events.length - 1];
  return enforce.consider({
    playerId: 'p1',
    connectionId: 'c1',
    events: view?.events ?? [],
    windows: view?.windows ?? [],
    missingClientTelemetry: view?.missingClientTelemetry ?? 0,
    invalidClientTelemetry: view?.invalidClientTelemetry ?? 0,
    recordedEventCount: view?.recordedEventCount ?? 0,
    nowMonotonicMs: extras.now ?? last?.receivedAtMonotonicMs ?? 0,
    player: { connected: true, dead: false, spectator: false, connectionId: 'c1' },
    targetIsPlayer: extras.targetIsPlayer ?? true,
  });
}

function feed(intervals: readonly number[]) {
  const ac = tracker();
  const enforce = new AutoclickerEnforcementPolicy(enabled);
  let t = 1_000;
  record(ac, 1, t);
  let last = decide(ac, enforce);
  for (let i = 0; i < intervals.length; i += 1) {
    t += intervals[i]!;
    record(ac, i + 2, t);
    last = decide(ac, enforce);
  }
  return { ac, enforce, last };
}

/** Tight core plus tails: reproduces the DEV miss shape without using 45.3 as a rule. */
function tailHeavyRhythm(count: number, medianMs: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (i % 25 < 18) out.push(medianMs + ((i % 3) - 1) * 0.2);
    else if (i % 25 < 22) out.push(medianMs + 5.5);
    else out.push(medianMs + 9);
  }
  return out;
}

describe('autoclicker DEV miss reproduction', () => {
  it('keeps refusing a tight-core tailed rhythm under the old sanction gates', () => {
    const intervals = tailHeavyRhythm(180, 47);
    const stats = computeIntervalStats('serverIngressIntervals', intervals.slice(0, 150), 7_050);
    expect(stats?.madOverMedian).toBeLessThan(0.04);
    expect(stats?.modeNeighborhoodRatio).toBeGreaterThanOrEqual(0.88);
    expect(stats?.standardDeviationMs).toBeLessThanOrEqual(3.5);
    expect(stats?.coefficientOfVariation).toBeGreaterThan(0.035);
    expect(stats?.repeatedIntervalRatio).toBeLessThan(0.90);
    const { last } = feed(intervals);
    expect(last.action).not.toBe('high_confidence');
    expect(last.reason).toBe('metrics_not_strict');
    expect(last.diagnostics.consecutiveWindows).toBe(0);
    expect(last.diagnostics.episodeDurationMs).toBe(0);
    expect(last.diagnostics.failedGates).toEqual(expect.arrayContaining(['client.cv', 'server.cv', 'client.repeated', 'server.repeated']));
    expect(last.diagnostics.sanctionState).toBe('none');
  });

  it('lets the diagnostic robust model observe the same series without granting a ban', () => {
    const intervals = tailHeavyRhythm(180, 47);
    const { last } = feed(intervals);
    const diagnostic = diagnosticRobustDecision({
      clientIntervals: intervals.slice(-150),
      serverIntervals: intervals.slice(-150),
      client: computeIntervalStats('clientReportedIntervals', intervals.slice(-150), 7_050),
      server: computeIntervalStats('serverIngressIntervals', intervals.slice(-150), 7_050),
      durationMs: 7_050,
      serverCoverage: 1,
      rhythmAgreement: 0,
      config: AUTOCLICKER_ENFORCEMENT_DEFAULTS,
    });
    expect(last.action).not.toBe('high_confidence');
    expect(typeof last.diagnostics.diagnosticMetricsWouldPass).toBe('boolean');
    expect('diagnosticWouldConfirm' in last.diagnostics).toBe(false);
    expect(last.diagnostics.diagnosticReason.length).toBeGreaterThan(0);
    expect(typeof diagnostic.wouldConfirm).toBe('boolean');
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceCv).toBe(0.035);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceRepeatedRatio).toBe(0.90);
  });

  it('still bans a flat 50 ms stream and a lightly jittered stream', () => {
    expect(feed(Array.from({ length: 180 }, () => 50)).last.action).toBe('high_confidence');
    expect(feed(Array.from({ length: 180 }, (_, i) => 47 + ((i % 5) - 2) * 0.8)).last.action).toBe('high_confidence');
  });

  it('does not ban ordinary or fast irregular manual-like clicks', () => {
    const human = Array.from({ length: 180 }, (_, i) => 45 + ((i * 17) % 23) - 11);
    expect(feed(human).last.action).not.toBe('high_confidence');
    const slow = Array.from({ length: 80 }, (_, i) => 180 + ((i * 13) % 40));
    expect(feed(slow).last.action).not.toBe('high_confidence');
  });
});

describe('autoclicker confirmation identity', () => {
  it('does not increment strict windows when the same evaluation is reused', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    for (let i = 0; i < 161; i += 1) {
      record(ac, i + 1, t);
      decide(ac, enforce);
      t += 50;
    }
    const first = decide(ac, enforce);
    const second = decide(ac, enforce);
    expect(first.diagnostics.consecutiveWindows).toBe(second.diagnostics.consecutiveWindows);
  });

  it('requires new recorded events between counted confirmations', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    let last = decide(ac, enforce);
    for (let i = 0; i < 150; i += 1) {
      record(ac, i + 1, t);
      last = decide(ac, enforce);
      t += 50;
    }
    const before = last.diagnostics.consecutiveWindows;
    record(ac, 151, t);
    last = decide(ac, enforce);
    expect(last.diagnostics.consecutiveWindows).toBe(before);
  });

  it('keeps recordedEventCount increasing after the ring buffer fills', () => {
    const ac = tracker();
    let t = 1_000;
    for (let i = 0; i < AUTOCLICKER_CONFIG.maxEventsPerSession + 20; i += 1) {
      record(ac, i + 1, t);
      t += 40;
    }
    expect(ac.sessionEventCount('p1', 'c1')).toBe(AUTOCLICKER_CONFIG.maxEventsPerSession);
    expect(ac.sessionView('p1', 'c1')?.recordedEventCount).toBe(AUTOCLICKER_CONFIG.maxEventsPerSession + 20);
  });
});

describe('autoclicker evaluation diagnostics and DEV trace', () => {
  it('prints per-source pass/fail gates without secrets', () => {
    const { last } = feed(tailHeavyRhythm(180, 47));
    const line = formatEnforcementLog({
      ...last.diagnostics,
      playerId: 'player-abcdefghijklmnopqrstuvwxyz',
      connectionId: 'connection-abcdefghijklmnopqrstuvwxyz',
    });
    const evaluation = formatEvaluationLog(last.diagnostics);
    expect(line).toContain('failedGates=');
    expect(line).toContain('sanction=none');
    expect(evaluation).toContain('source=client');
    expect(evaluation).toContain('source=server');
    expect(evaluation).toContain('result=fail');
    expect(evaluation).not.toContain('abcdefghijklmnopqrstuvwxyz');
  });

  it('keeps interval capture off unless deployment is exactly dev', () => {
    expect(autoclickerIntervalTraceEnabled({})).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_AUTOCLICKER_INTERVAL_TRACE: '1' })).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_DEPLOYMENT_ID: 'prod', FC_AUTOCLICKER_INTERVAL_TRACE: '1' })).toBe(false);
    expect(autoclickerIntervalTraceEnabled({ FC_DEPLOYMENT_ID: 'dev', FC_AUTOCLICKER_INTERVAL_TRACE: '1' })).toBe(true);
    const store = new AutoclickerIntervalTraceStore(false);
    store.record('s', {
      seq: 1, clientIntervalMs: 50, serverIntervalMs: 50, clientTelemetryValid: true, clientAccepted: true, serverAccepted: true,
      clientReason: 'accepted', serverReason: 'accepted', batch: false, segmentStart: false, evaluation: false,
    }, 1);
    expect(store.snapshot('s', 1)).toHaveLength(0);
  });

  it('replays a bounded DEV trace without storing identities', () => {
    const store = new AutoclickerIntervalTraceStore(true);
    store.record('s', {
      seq: 1, clientIntervalMs: null, serverIntervalMs: null, clientTelemetryValid: true, clientAccepted: false, serverAccepted: false,
      clientReason: 'segment_start', serverReason: 'segment_start', batch: false, segmentStart: true, evaluation: false,
    }, 10);
    store.record('s', {
      seq: 2, clientIntervalMs: 47, serverIntervalMs: 47, clientTelemetryValid: true, clientAccepted: true, serverAccepted: true,
      clientReason: 'accepted', serverReason: 'accepted', batch: false, segmentStart: false, evaluation: true,
    }, 20);
    const replay = replayTraceIntervals(store.snapshot('s', 20));
    expect(replay.clientIntervals).toEqual([47]);
    expect(replay.serverIntervals).toEqual([47]);
    expect(JSON.stringify(store.snapshot('s', 20))).not.toMatch(/player|uuid|token|ip/i);
  });
});
