import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_ENFORCEMENT_DEFAULTS } from '../server/anticheat/autoclicker/enforcementConfig';
import { AutoclickerEnforcementPolicy } from '../server/anticheat/autoclicker/enforcement';
import { AutoclickerStore } from '../server/anticheat/autoclicker/store';
import { AutoclickerTracker } from '../server/anticheat/autoclicker/tracker';

const enabled = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };

function tracker(): AutoclickerTracker {
  return new AutoclickerTracker(new AutoclickerStore(undefined, 'memory', 'anarchy', 'anarchy'));
}

function policy(): AutoclickerEnforcementPolicy {
  return new AutoclickerEnforcementPolicy(enabled);
}

function feed(
  target: AutoclickerTracker,
  count: number,
  intervalMs: number,
  options: {
    jitter?: (index: number) => number;
    client?: boolean | ((index: number) => number | undefined);
    commandSeq?: (index: number) => number;
    transportBatch?: (index: number) => boolean;
    connectionId?: string;
    start?: number;
    startSeq?: number;
    serverJitter?: (index: number) => number;
  } = {},
): number {
  const start = options.start ?? 1_000;
  const startSeq = options.startSeq ?? 1;
  let t = start;
  for (let i = 0; i < count; i += 1) {
    if (i > 0) t += intervalMs + (options.jitter?.(i) ?? 0);
    const client = options.client === false
      ? undefined
      : typeof options.client === 'function'
        ? options.client(i)
        : t;
    target.record({
      playerId: 'p1',
      playerName: 'Ada',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      connectionId: options.connectionId ?? 'c1',
      actionSeq: startSeq + i,
      commandSeq: options.commandSeq?.(i) ?? startSeq + i,
      selectedSlot: 0,
      ...(client !== undefined ? { clientClickAtMs: client } : {}),
      receivedAtMonotonicMs: t + (options.serverJitter?.(i) ?? 0),
      receivedServerTick: startSeq + i,
      targetId: 'p2',
      ...(options.transportBatch?.(i) ? { transportBatch: true } : {}),
    });
  }
  return t;
}

function decide(
  ac: AutoclickerTracker,
  enforce: AutoclickerEnforcementPolicy,
  extras: Partial<{
    connected: boolean;
    dead: boolean;
    spectator: boolean;
    connectionId: string;
    targetIsPlayer: boolean;
  }> = {},
) {
  const connectionId = extras.connectionId ?? 'c1';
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
    player: {
      connected: extras.connected ?? true,
      dead: extras.dead ?? false,
      spectator: extras.spectator ?? false,
      connectionId,
    },
    targetIsPlayer: extras.targetIsPlayer ?? true,
  });
}

function feedAndDecide(
  count: number,
  intervalMs: number,
  options: Parameters<typeof feed>[3] = {},
  extras: Parameters<typeof decide>[2] = {},
) {
  const ac = tracker();
  const enforce = policy();
  let last = decide(ac, enforce, extras);
  const start = options.start ?? 1_000;
  const startSeq = options.startSeq ?? 1;
  let t = start;
  for (let i = 0; i < count; i += 1) {
    if (i > 0) t += intervalMs + (options.jitter?.(i) ?? 0);
    const client = options.client === false
      ? undefined
      : typeof options.client === 'function'
        ? options.client(i)
        : t;
    ac.record({
      playerId: 'p1',
      playerName: 'Ada',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      connectionId: options.connectionId ?? 'c1',
      actionSeq: startSeq + i,
      commandSeq: options.commandSeq?.(i) ?? startSeq + i,
      selectedSlot: 0,
      ...(client !== undefined ? { clientClickAtMs: client } : {}),
      receivedAtMonotonicMs: t + (options.serverJitter?.(i) ?? 0),
      receivedServerTick: startSeq + i,
      targetId: 'p2',
      ...(options.transportBatch?.(i) ? { transportBatch: true } : {}),
    });
    last = decide(ac, enforce, extras);
  }
  return { ac, enforce, last, duration: t - start };
}

describe('autoclicker enforcement policy', () => {
  it('confirms high confidence only after a stable 7s rhythm and every strict gate', () => {
    const { last, duration } = feedAndDecide(141, 50);
    expect(duration).toBeGreaterThanOrEqual(7_000);
    expect(last.action).toBe('high_confidence');
    expect(last.evidence?.observationDurationMs).toBeGreaterThanOrEqual(7_000);
    expect(last.evidence?.validIntervalCount).toBeGreaterThanOrEqual(enabled.minIntervals);
  });

  it('does not ban a stable rhythm that lasts 6.9 seconds', () => {
    const { last, duration } = feedAndDecide(139, 50);
    expect(duration).toBe(6_900);
    expect(last.action).not.toBe('high_confidence');
  });

  it('resets the continuous timer after a sequence break', () => {
    const ac = tracker();
    const enforce = policy();
    feed(ac, 80, 50);
    decide(ac, enforce);
    feed(ac, 80, 50, { start: 1_000 + 80 * 50 + 2_000, startSeq: 81 });
    const last = decide(ac, enforce);
    expect(last.action).not.toBe('high_confidence');
    expect(last.reason === 'duration_short' || last.reason === 'windows_not_suspicious' || last.reason === 'insufficient_client_intervals' || last.reason === 'insufficient_server_intervals' || last.reason === 'segment_not_contiguous' || last.action !== 'high_confidence').toBe(true);
  });

  it('refuses a ban when clientClickAtMs is missing', () => {
    const { last } = feedAndDecide(141, 50, { client: false });
    expect(last.action).not.toBe('high_confidence');
    expect(['missing_client_telemetry', 'windows_not_suspicious', 'metrics_not_strict', 'insufficient_client_intervals']).toContain(last.reason);
  });

  it('does not treat shared commandSeq as a transport batch', () => {
    const { last } = feedAndDecide(161, 50, { commandSeq: (index) => Math.floor(index / 2) + 1 });
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.batchGroupsInSegment).toBe(0);
  });

  it('excludes proven transport batches from a high-confidence decision', () => {
    const { last } = feedAndDecide(141, 50, { transportBatch: () => true });
    expect(last.action).not.toBe('high_confidence');
    expect(['ambiguous_batch', 'windows_not_suspicious', 'metrics_not_strict', 'insufficient_server_intervals', 'insufficient_client_intervals']).toContain(last.reason);
  });

  it('does not ban high CPS without a stable rhythm', () => {
    const { last } = feedAndDecide(141, 50, { jitter: (index) => ((index * 17) % 23) - 11 });
    expect(last.action).not.toBe('high_confidence');
  });

  it('does not ban a high score when data quality is poor', () => {
    const { last } = feedAndDecide(141, 50, {
      client: (index) => (index % 3 === 0 ? undefined : 1_000 + index * 50),
    });
    expect(last.action).not.toBe('high_confidence');
  });

  it('does not ban a rhythm that exists only in client timestamps', () => {
    const { last } = feedAndDecide(141, 50, {
      serverJitter: (index) => ((index * 19) % 29) - 14,
    });
    expect(last.action).not.toBe('high_confidence');
  });

  it('does not ban when only poor server intervals look regular', () => {
    const { last } = feedAndDecide(141, 50, {
      client: false,
      jitter: () => 0,
    });
    expect(last.action).not.toBe('high_confidence');
  });

  it('can confirm high confidence for a matched clean client and server rhythm', () => {
    const { last } = feedAndDecide(161, 50);
    expect(last.action).toBe('high_confidence');
    expect(last.evidence?.clientEvidenceQuality).toBe('good');
    expect(last.evidence?.serverEvidenceQuality).toBe('good');
    expect(last.evidence?.evidenceFormat).toBe('autoclicker-high-confidence-v2');
    expect(last.evidence?.score).toBeUndefined();
    expect(last.evidence?.detectorObservation?.note).toContain('не основание');
    expect(last.evidence?.validServerIntervalCoverage).toBeGreaterThanOrEqual(0.9);
    expect(last.evidence?.gates?.every((gate) => gate.passed)).toBe(true);
  });

  it('returns one result when the same event is processed again', () => {
    const first = feedAndDecide(141, 50);
    expect(first.last.action).toBe('high_confidence');
    first.enforce.markApplied('p1', 'c1');
    const second = decide(first.ac, first.enforce);
    expect(second.action).toBe('none');
    expect(second.reason).toBe('episode_already_decided');
  });

  it('emits one sanction across later windows of the same episode', () => {
    const first = feedAndDecide(141, 50);
    expect(first.last.action).toBe('high_confidence');
    first.enforce.markApplied('p1', 'c1');
    feed(first.ac, 16, 50, { start: 1_000 + 141 * 50, startSeq: 142 });
    const later = decide(first.ac, first.enforce);
    expect(later.action).not.toBe('high_confidence');
  });

  it('does not carry an episode onto a new connectionId', () => {
    const ac = tracker();
    const enforce = policy();
    feed(ac, 100, 50, { connectionId: 'c1' });
    decide(ac, enforce, { connectionId: 'c1' });
    feed(ac, 40, 50, { connectionId: 'c2', start: 10, startSeq: 1 });
    const next = decide(ac, enforce, { connectionId: 'c2' });
    expect(next.action).not.toBe('high_confidence');
  });

  it('does not apply a ban after the player disconnects', () => {
    const ac = tracker();
    const enforce = policy();
    feed(ac, 141, 50);
    const last = decide(ac, enforce, { connected: false });
    expect(last.action).toBe('none');
    expect(last.reason).toBe('connection_closed');
  });

  it('does not apply a ban to a dead or spectator player', () => {
    const dead = feedAndDecide(141, 50, {}, { dead: true });
    expect(dead.last.action).toBe('none');
    expect(dead.last.reason).toBe('not_live_pvp');
    const spectator = feedAndDecide(141, 50, {}, { spectator: true });
    expect(spectator.last.action).toBe('none');
    expect(spectator.last.reason).toBe('not_live_pvp');
  });

  it('does not treat mob or object attacks as PvP evidence', () => {
    const { last } = feedAndDecide(141, 50, {}, { targetIsPlayer: false });
    expect(last.action).toBe('none');
    expect(last.reason).toBe('not_live_pvp');
  });

  it('does not decide from a stale evaluation', () => {
    const ac = tracker();
    const enforce = policy();
    feed(ac, 141, 50);
    const view = ac.sessionView('p1', 'c1');
    const last = view?.events[view.events.length - 1];
    const stale = enforce.consider({
      playerId: 'p1',
      connectionId: 'c1',
      events: view?.events ?? [],
      windows: view?.windows ?? [],
      missingClientTelemetry: view?.missingClientTelemetry ?? 0,
      invalidClientTelemetry: view?.invalidClientTelemetry ?? 0,
    recordedEventCount: view?.recordedEventCount ?? view?.events.length ?? 0,
      nowMonotonicMs: (last?.receivedAtMonotonicMs ?? 0) + 5_000,
      player: { connected: true, dead: false, spectator: false, connectionId: 'c1' },
      targetIsPlayer: true,
    });
    expect(stale.action).not.toBe('high_confidence');
    expect(stale.reason).toBe('stale_evaluation');
  });

  it('keeps enforcement idle while the default config is disabled', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(AUTOCLICKER_ENFORCEMENT_DEFAULTS);
    feed(ac, 141, 50);
    const last = decide(ac, enforce);
    expect(last.action).not.toBe('high_confidence');
    expect(last.reason).toBe('enforcement_disabled');
  });
});
