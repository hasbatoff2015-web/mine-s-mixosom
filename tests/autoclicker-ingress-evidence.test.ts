import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import { extractIntervalSeries, trailingCleanEvents } from '../server/anticheat/autoclicker/detector';
import {
  AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  AUTOCLICKER_EVIDENCE_FORMAT,
  AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE,
  loadAutoclickerEnforcementConfig,
} from '../server/anticheat/autoclicker/enforcementConfig';
import { AutoclickerEnforcementPolicy } from '../server/anticheat/autoclicker/enforcement';
import { computeIntervalStats, usableInterval } from '../server/anticheat/autoclicker/intervalStats';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';
import { AutoclickerTracker } from '../server/anticheat/autoclicker/tracker';
import { formatEnforcementLog } from '../server/anticheat/autoclicker/diagnostics';

const enabled = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };

function tracker(): AutoclickerTracker {
  return new AutoclickerTracker(new AutoclickerStore(undefined, 'memory', 'anarchy', 'anarchy'));
}

function record(
  ac: AutoclickerTracker,
  actionSeq: number,
  at: number,
  options: { client?: number; serverAt?: number; commandSeq?: number } = {},
): void {
  ac.record({
    playerId: 'p1',
    playerName: 'Ada',
    serverMode: 'anarchy',
    worldId: 'anarchy',
    connectionId: 'c1',
    actionSeq,
    commandSeq: options.commandSeq ?? actionSeq,
    selectedSlot: 0,
    clientClickAtMs: options.client ?? at,
    receivedAtMonotonicMs: options.serverAt ?? at,
    receivedServerTick: actionSeq,
    targetId: 'p2',
  });
}

function decide(ac: AutoclickerTracker, enforce: AutoclickerEnforcementPolicy) {
  const view = ac.sessionView('p1', 'c1');
  const last = view?.events[view.events.length - 1];
  return enforce.consider({
    playerId: 'p1',
    connectionId: 'c1',
    events: view?.events ?? [],
    windows: view?.windows ?? [],
    missingClientTelemetry: view?.missingClientTelemetry ?? 0,
    invalidClientTelemetry: view?.invalidClientTelemetry ?? 0,
    recordedEventCount: view?.recordedEventCount ?? view?.events.length ?? 0,
    nowMonotonicMs: last?.receivedAtMonotonicMs ?? 0,
    player: { connected: true, dead: false, spectator: false, connectionId: 'c1' },
    targetIsPlayer: true,
  });
}

function feedCadence(intervalMs: number, durationMs = 8_000) {
  const ac = tracker();
  const enforce = new AutoclickerEnforcementPolicy(enabled);
  const count = Math.ceil(durationMs / intervalMs) + 1;
  let last = decide(ac, enforce);
  for (let i = 0; i < count; i += 1) {
    record(ac, i + 1, 1_000 + i * intervalMs, { commandSeq: Math.floor(i / 2) + 1 });
    last = decide(ac, enforce);
  }
  return { ac, last };
}

describe('autoclicker ingress coverage gate', () => {
  it('keeps a clean 50 ms stream at high confidence with full server coverage', () => {
    const { last } = feedCadence(50);
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.validServerIntervalCoverage).toBe(1);
    expect(last.diagnostics.ingressBurstCount).toBe(0);
  });

  for (const interval of [30, 35, 40, 50, 80, 100]) {
    it(`keeps a clean ${interval} ms profile at high confidence`, () => {
      const { last } = feedCadence(interval);
      expect(last.action).toBe('high_confidence');
      expect(last.diagnostics.validServerIntervals).toBeGreaterThanOrEqual(48);
      expect(last.diagnostics.validServerIntervalCoverage).toBeGreaterThanOrEqual(AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE);
    });
  }

  it('does not refuse a rare single ingress burst when coverage stays above 90%', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    let last = decide(ac, enforce);
    for (let i = 0; i < 180; i += 1) {
      if (i === 90) t += 1;
      else if (i > 0) t += 50;
      record(ac, i + 1, t);
      last = decide(ac, enforce);
    }
    expect(last.diagnostics.ingressBurstCount).toBe(1);
    expect(last.diagnostics.validServerIntervalCoverage).toBeGreaterThanOrEqual(0.9);
    expect(last.diagnostics.validServerIntervals).toBeGreaterThanOrEqual(48);
    expect(last.action).toBe('high_confidence');
  });

  it('refuses repeating 1/49 ms bursts even when leftover 49 ms intervals look perfect', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    let last = decide(ac, enforce);
    const events = 320;
    for (let i = 0; i < events; i += 1) {
      if (i > 0) t += i % 2 === 1 ? 1 : 49;
      record(ac, i + 1, t);
      last = decide(ac, enforce);
    }
    const series = extractIntervalSeries(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500));
    const leftoverServer = series.serverIntervals.filter((interval) => usableInterval(interval));
    const leftoverClient = series.clientIntervals.filter((interval) => usableInterval(interval));
    const serverStats = computeIntervalStats(
      'serverIngressIntervals',
      leftoverServer,
      leftoverServer.reduce((sum, value) => sum + value, 0),
    );
    const clientStats = computeIntervalStats(
      'clientReportedIntervals',
      leftoverClient,
      leftoverClient.reduce((sum, value) => sum + value, 0),
    );
    expect(leftoverServer.length).toBeGreaterThanOrEqual(48);
    expect(leftoverClient.length).toBeGreaterThanOrEqual(48);
    expect(serverStats?.coefficientOfVariation).toBe(0);
    expect(serverStats?.madOverMedian).toBe(0);
    expect(serverStats?.standardDeviationMs).toBe(0);
    expect(serverStats?.repeatedIntervalRatio).toBe(1);
    expect(clientStats?.coefficientOfVariation).toBe(0);
    expect(series.ingressBurstCount).toBeGreaterThan(40);
    expect(series.validServerIntervalCoverage).toBeLessThan(0.9);
    expect(last.action).not.toBe('high_confidence');
    expect(last.reason).toBe('server_ingress_quality_insufficient');
    expect(last.diagnostics.refusalReason).toBe('server_ingress_quality_insufficient');
    expect(formatEnforcementLog(last.diagnostics)).toContain('serverCoverage=');
    expect(formatEnforcementLog(last.diagnostics)).toContain('refusal=server_ingress_quality_insufficient');
  });

  it('does not let leftover regular intervals hide incomplete server evidence', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    let last = decide(ac, enforce);
    for (let i = 0; i < 300; i += 1) {
      if (i > 0) t += i % 2 === 1 ? 1 : 49;
      record(ac, i + 1, t);
      last = decide(ac, enforce);
    }
    expect(last.diagnostics.validServerIntervals).toBeGreaterThanOrEqual(48);
    expect(last.diagnostics.consideredServerIntervals).toBeGreaterThan(last.diagnostics.validServerIntervals);
    expect(last.diagnostics.validServerIntervalCoverage).toBeLessThan(AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE);
    expect(last.action).not.toBe('high_confidence');
  });

  it('counts intervals above maxIntervalMs in server coverage', () => {
    const events = [
      { receivedAtMonotonicMs: 0, clientClickAtMs: 0 },
      { receivedAtMonotonicMs: 50, clientClickAtMs: 50 },
      { receivedAtMonotonicMs: 1_700, clientClickAtMs: 1_700 },
      { receivedAtMonotonicMs: 1_750, clientClickAtMs: 1_750 },
    ].map((partial, index) => ({
      playerId: 'p1',
      playerName: 'Ada',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      connectionId: 'c1',
      actionSeq: index + 1,
      commandSeq: index + 1,
      selectedSlot: 0,
      receivedServerTick: index + 1,
      targetId: 'p2',
      batch: false,
      ...partial,
    }));
    const series = extractIntervalSeries(events);
    expect(series.consideredServerIntervals).toBe(3);
    expect(series.validServerIntervals).toBe(2);
    expect(series.excludedServerIntervals).toBe(1);
    expect(series.serverIntervals).toEqual([50, 50]);
    expect(series.serverIntervals).not.toContain(1_650);
    expect(series.validServerIntervalCoverage).toBeCloseTo(2 / 3);
  });

  it('does not loosen the 90% coverage gate through ENV', () => {
    expect(AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE).toBe(0.9);
    const loaded = loadAutoclickerEnforcementConfig({
      FC_AUTOCLICKER_ENFORCEMENT: '1',
      FC_AUTOCLICKER_SERVER_COVERAGE: '0.5',
    } as NodeJS.ProcessEnv);
    expect(loaded).not.toHaveProperty('highConfidenceServerCoverage');
    expect(AUTOCLICKER_CONFIG.minIntervalMs).toBe(8);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.enabled).toBe(false);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceCv).toBe(0.035);
  });

  it('still refuses ordinary network jitter fixtures', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let last = decide(ac, enforce);
    for (let i = 0; i < 180; i += 1) {
      const at = 1_000 + i * 50;
      record(ac, i + 1, at, { serverAt: at + (((i * 19) % 29) - 14) });
      last = decide(ac, enforce);
    }
    expect(last.action).not.toBe('high_confidence');
  });
});

describe('autoclicker high-confidence evidence', () => {
  it('records enforcement evidence for a 30 ms stream while detector is still observing', () => {
    const { ac, last } = feedCadence(30);
    const windows = ac.sessionView('p1', 'c1')?.windows ?? [];
    const latest = windows[windows.length - 1];
    expect(last.action).toBe('high_confidence');
    expect(latest?.status).toBe('observing');
    expect(latest?.score).toBe(0);
    expect(latest?.triggeredFeatures).toContain('insufficient_samples');
    expect(last.evidence?.evidenceFormat).toBe(AUTOCLICKER_EVIDENCE_FORMAT);
    expect(last.evidence?.score).toBeUndefined();
    expect(last.evidence?.triggeredFeatures).toBeUndefined();
    expect(last.evidence?.detectorObservation).toMatchObject({
      status: 'observing',
      score: 0,
    });
    expect(last.evidence?.detectorObservation?.triggeredFeatures).toContain('insufficient_samples');
    expect(last.evidence?.detectorObservation?.note).toContain('не основание');
    expect(last.evidence?.clientMetrics?.sampleCount).toBeGreaterThanOrEqual(48);
    expect(last.evidence?.serverMetrics?.sampleCount).toBeGreaterThanOrEqual(48);
    expect(last.evidence?.validServerIntervalCoverage).toBeGreaterThanOrEqual(0.9);
    expect(last.evidence?.consecutiveHighConfidenceEvaluations).toBeGreaterThanOrEqual(3);
    expect(last.evidence?.gates?.every((gate) => gate.passed)).toBe(true);
    expect(last.evidence?.observationDurationMs).toBeGreaterThanOrEqual(7_000);
  });

  it('records separate client and server enforcement metrics for a 50 ms stream', () => {
    const { last } = feedCadence(50);
    expect(last.action).toBe('high_confidence');
    expect(last.evidence?.evidenceFormat).toBe(AUTOCLICKER_EVIDENCE_FORMAT);
    expect(last.evidence?.clientMetrics?.coefficientOfVariation).toBe(0);
    expect(last.evidence?.serverMetrics?.coefficientOfVariation).toBe(0);
    expect(last.evidence?.rhythmAgreement).toBe(0);
    expect(last.evidence?.ingressBurstCount).toBe(0);
    expect(last.evidence?.consideredServerIntervals).toBe(last.evidence?.validServerIntervals);
    expect(last.evidence?.detectorObservation).toBeTruthy();
    expect(last.evidence?.score).toBeUndefined();
  });
});
