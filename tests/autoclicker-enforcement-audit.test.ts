import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import { extractIntervalSeries, trailingCleanEvents } from '../server/anticheat/autoclicker/detector';
import { AUTOCLICKER_ENFORCEMENT_DEFAULTS } from '../server/anticheat/autoclicker/enforcementConfig';
import { AutoclickerEnforcementPolicy } from '../server/anticheat/autoclicker/enforcement';
import { computeIntervalStats } from '../server/anticheat/autoclicker/intervalStats';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';
import { AutoclickerTracker } from '../server/anticheat/autoclicker/tracker';

const enabled = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };

function tracker(): AutoclickerTracker {
  return new AutoclickerTracker(new AutoclickerStore(undefined, 'memory', 'anarchy', 'anarchy'));
}

function record(
  ac: AutoclickerTracker,
  seq: number,
  at: number,
  options: {
    client?: number | undefined | null;
    commandSeq?: number;
    connectionId?: string;
    serverAt?: number;
    transportBatch?: boolean;
  } = {},
): void {
  const client = options.client === null ? undefined : (options.client ?? at);
  ac.record({
    playerId: 'p1',
    playerName: 'Ada',
    serverMode: 'anarchy',
    worldId: 'anarchy',
    connectionId: options.connectionId ?? 'c1',
    actionSeq: seq,
    commandSeq: options.commandSeq ?? seq,
    selectedSlot: 0,
    ...(client !== undefined ? { clientClickAtMs: client } : {}),
    receivedAtMonotonicMs: options.serverAt ?? at,
    receivedServerTick: seq,
    targetId: 'p2',
    ...(options.transportBatch ? { transportBatch: true } : {}),
  });
}

function decide(ac: AutoclickerTracker, enforce: AutoclickerEnforcementPolicy, connectionId = 'c1') {
  const view = ac.sessionView('p1', connectionId);
  const last = view?.events[view.events.length - 1];
  return enforce.consider({
    playerId: 'p1',
    connectionId,
    events: view?.events ?? [],
    windows: view?.windows ?? [],
    missingClientTelemetry: view?.missingClientTelemetry ?? 0,
    invalidClientTelemetry: view?.invalidClientTelemetry ?? 0,
    recordedEventCount: view?.recordedEventCount ?? view?.events.length ?? 0,
    nowMonotonicMs: last?.receivedAtMonotonicMs ?? 0,
    player: { connected: true, dead: false, spectator: false, connectionId },
    targetIsPlayer: true,
  });
}

function feedStable(
  ac: AutoclickerTracker,
  enforce: AutoclickerEnforcementPolicy,
  count: number,
  startSeq: number,
  startAt: number,
  interval = 50,
  connectionId = 'c1',
) {
  let t = startAt;
  let last = decide(ac, enforce, connectionId);
  for (let i = 0; i < count; i += 1) {
    if (i > 0) t += interval;
    record(ac, startSeq + i, t, { connectionId });
    last = decide(ac, enforce, connectionId);
  }
  return { last, endAt: t };
}

describe('autoclicker enforcement audit recovery', () => {
  it('keeps an ideal 50 ms stream eligible for a high-confidence decision', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    const { last } = feedStable(ac, enforce, 141, 1, 1_000);
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.validClientIntervals).toBeGreaterThanOrEqual(48);
    expect(last.diagnostics.validServerIntervals).toBeGreaterThanOrEqual(48);
  });

  it('recovers after one missing client timestamp and 48+ clean intervals', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    record(ac, 1, 1_000, { client: null });
    const { last } = feedStable(ac, enforce, 160, 2, 1_050);
    expect(ac.sessionView('p1', 'c1')?.missingClientTelemetry).toBe(1);
    expect(last.diagnostics.lifetimeMissingClientTelemetry).toBe(1);
    expect(last.diagnostics.missingInSegment).toBe(0);
    expect(last.action).toBe('high_confidence');
  });

  it('recovers after one invalid client timestamp and a clean segment', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    record(ac, 1, 1_000, { client: Number.NaN });
    const { last } = feedStable(ac, enforce, 160, 2, 1_050);
    expect(ac.sessionView('p1', 'c1')?.invalidClientTelemetry).toBe(1);
    expect(last.diagnostics.lifetimeInvalidClientTelemetry).toBe(1);
    expect(last.diagnostics.invalidInSegment).toBe(0);
    expect(last.action).toBe('high_confidence');
  });

  it('does not ban when client timestamps stay missing', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let last = decide(ac, enforce);
    for (let i = 0; i < 141; i += 1) {
      record(ac, i + 1, 1_000 + i * 50, { client: null });
      last = decide(ac, enforce);
    }
    expect(last.action).not.toBe('high_confidence');
    expect(last.reason).toBe('missing_client_telemetry');
  });

  it('recovers after one transport batch group and a clean segment', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    record(ac, 1, 1_000, { transportBatch: true });
    record(ac, 2, 1_001, { client: 1_050, transportBatch: true });
    const { last } = feedStable(ac, enforce, 160, 3, 1_100);
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.batchGroupsInSegment).toBe(0);
  });

  it('does not ban a permanently batched stream without usable server intervals', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let last = decide(ac, enforce);
    for (let i = 0; i < 141; i += 1) {
      record(ac, i + 1, 1_000 + i * 50, { transportBatch: true });
      last = decide(ac, enforce);
    }
    expect(last.action).not.toBe('high_confidence');
    expect(['ambiguous_batch', 'insufficient_server_intervals', 'windows_not_suspicious']).toContain(last.reason);
  });

  it('excludes client intervals that touch a transport batch boundary', () => {
    const ac = tracker();
    record(ac, 1, 1_000);
    record(ac, 2, 1_050);
    record(ac, 3, 1_100, { transportBatch: true });
    record(ac, 4, 1_101, { client: 1_150, transportBatch: true });
    record(ac, 5, 1_200);
    const series = extractIntervalSeries(ac.sessionEvents('p1', 'c1'));
    expect(series.clientIntervals).toEqual([50]);
    expect(series.serverIntervals).toEqual([50]);
    expect(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500).map((event) => event.actionSeq)).toEqual([5]);
  });

  it('keeps a clean segment when later clicks share a commandSeq', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let last = decide(ac, enforce);
    for (let i = 0; i < 161; i += 1) {
      record(ac, i + 1, 1_000 + i * 50, { commandSeq: Math.floor(i / 2) + 1 });
      last = decide(ac, enforce);
    }
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.batchGroupsInSegment).toBe(0);
  });

  it('scores human clicks then autoclicker from the latest clean rolling segment', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    const gaps = [40, 90, 55, 120, 35, 80, 150, 45];
    let t = 1_000;
    for (let i = 0; i < 40; i += 1) {
      if (i > 0) t += gaps[i % gaps.length]!;
      record(ac, i + 1, t);
      decide(ac, enforce);
    }
    t += 50;
    const { last } = feedStable(ac, enforce, 161, 41, t);
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.client.cv ?? 1).toBeLessThanOrEqual(enabled.highConfidenceCv);
  });

  it('does not keep old suspicious windows after the rhythm becomes human', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    const first = feedStable(ac, enforce, 141, 1, 1_000);
    expect(first.last.action).toBe('high_confidence');
    const gaps = [40, 90, 55, 120, 35, 80, 150, 45];
    let t = first.endAt;
    let last = first.last;
    for (let i = 0; i < 80; i += 1) {
      t += gaps[i % gaps.length]!;
      record(ac, 142 + i, t);
      last = decide(ac, enforce);
    }
    expect(last.action).not.toBe('high_confidence');
  });

  it('resets continuity after a large time gap', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    feedStable(ac, enforce, 80, 1, 1_000);
    const { last } = feedStable(ac, enforce, 80, 81, 1_000 + 80 * 50 + 2_000);
    expect(last.action).not.toBe('high_confidence');
  });

  it('does not merge sessions across connectionId changes', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    feedStable(ac, enforce, 100, 1, 1_000, 50, 'c1');
    const next = feedStable(ac, enforce, 40, 1, 10, 50, 'c2');
    expect(next.last.action).not.toBe('high_confidence');
  });

  it('ignores a stale evaluation', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    feedStable(ac, enforce, 141, 1, 1_000);
    const view = ac.sessionView('p1', 'c1');
    const lastEvent = view?.events[view.events.length - 1];
    const stale = enforce.consider({
      playerId: 'p1',
      connectionId: 'c1',
      events: view?.events ?? [],
      windows: view?.windows ?? [],
      missingClientTelemetry: view?.missingClientTelemetry ?? 0,
      invalidClientTelemetry: view?.invalidClientTelemetry ?? 0,
    recordedEventCount: view?.recordedEventCount ?? view?.events.length ?? 0,
      nowMonotonicMs: (lastEvent?.receivedAtMonotonicMs ?? 0) + 5_000,
      player: { connected: true, dead: false, spectator: false, connectionId: 'c1' },
      targetIsPlayer: true,
    });
    expect(stale.reason).toBe('stale_evaluation');
  });

  it('shows enforcement_disabled even after a missing timestamp', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(AUTOCLICKER_ENFORCEMENT_DEFAULTS);
    record(ac, 1, 1_000, { client: null });
    const { last } = feedStable(ac, enforce, 160, 2, 1_050);
    expect(last.action).not.toBe('high_confidence');
    expect(last.reason).toBe('enforcement_disabled');
    expect(last.diagnostics.enforcementEnabled).toBe(false);
  });
});

describe('autoclicker enforcement profiles', () => {
  const profiles: Array<{
    name: string;
    interval: number;
    jitter?: (index: number) => number;
    serverJitter?: (index: number) => number;
    client?: (index: number) => number | undefined | null;
    commandSeq?: (index: number) => number;
    transportBatch?: (index: number) => boolean;
  }> = [
    { name: 'stable_50', interval: 50 },
    { name: 'stable_80', interval: 80 },
    { name: 'stable_100', interval: 100 },
    { name: 'alternating_small', interval: 50, jitter: (index) => (index % 2 === 0 ? 1.5 : -1.5) },
    { name: 'moderate_jitter', interval: 50, serverJitter: (index) => (index % 2 === 0 ? 2 : -2) },
    { name: 'strong_jitter', interval: 50, serverJitter: (index) => ((index * 19) % 29) - 14 },
    { name: 'shared_command_seq', interval: 50, commandSeq: (index) => Math.floor(index / 2) + 1 },
    { name: 'batch_groups', interval: 50, transportBatch: () => true },
    { name: 'lost_client_timestamps', interval: 50, client: () => null },
    { name: 'human_high_cps', interval: 50, jitter: (index) => ((index * 17) % 23) - 11 },
  ];

  it('records metrics and refusal reasons without loosening gates', () => {
    const report = profiles.map((profile) => {
      const ac = tracker();
      const enforce = new AutoclickerEnforcementPolicy(enabled);
      let t = 1_000;
      let last = decide(ac, enforce);
      const count = profile.interval >= 100 ? 121 : 161;
      for (let i = 0; i < count; i += 1) {
        if (i > 0) t += profile.interval + (profile.jitter?.(i) ?? 0);
        const client = profile.client ? profile.client(i) : t;
        record(ac, i + 1, t, {
          client,
          commandSeq: profile.commandSeq?.(i),
          transportBatch: profile.transportBatch?.(i),
          serverAt: t + (profile.serverJitter?.(i) ?? 0),
        });
        last = decide(ac, enforce);
      }
      const series = extractIntervalSeries(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500));
      const client = computeIntervalStats('clientReportedIntervals', series.clientIntervals, series.clientDurationMs, AUTOCLICKER_CONFIG);
      const server = computeIntervalStats('serverIngressIntervals', series.serverIntervals, series.serverDurationMs, AUTOCLICKER_CONFIG);
      return {
        name: profile.name,
        clientCv: client?.coefficientOfVariation ?? null,
        clientMad: client?.madMs ?? null,
        clientStdev: client?.standardDeviationMs ?? null,
        serverCv: server?.coefficientOfVariation ?? null,
        serverMad: server?.madMs ?? null,
        serverStdev: server?.standardDeviationMs ?? null,
        validClient: last.diagnostics.validClientIntervals,
        validServer: last.diagnostics.validServerIntervals,
        excludedClient: series.excludedClientIntervals,
        excludedServer: series.excludedServerIntervals,
        action: last.action,
        reason: last.reason,
      };
    });
    console.log(JSON.stringify(report, null, 2));
    const byName = Object.fromEntries(report.map((row) => [row.name, row]));
    expect(byName.stable_50?.action).toBe('high_confidence');
    expect(byName.stable_80?.action).toBe('high_confidence');
    expect(byName.stable_100?.action).toBe('high_confidence');
    expect(byName.alternating_small?.action).toBe('high_confidence');
    expect(byName.shared_command_seq?.action).toBe('high_confidence');
    expect(byName.strong_jitter?.action).not.toBe('high_confidence');
    expect(byName.batch_groups?.action).not.toBe('high_confidence');
    expect(byName.lost_client_timestamps?.action).not.toBe('high_confidence');
    expect(byName.human_high_cps?.action).not.toBe('high_confidence');
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceCv).toBe(0.035);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.minIntervals).toBe(48);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.enabled).toBe(false);
  });
});
