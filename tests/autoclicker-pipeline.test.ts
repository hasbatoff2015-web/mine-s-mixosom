import { describe, expect, it } from 'vitest';
import { AUTOCLICKER_CONFIG } from '../server/anticheat/autoclicker/config';
import { extractIntervalSeries, trailingCleanEvents } from '../server/anticheat/autoclicker/detector';
import { AUTOCLICKER_ENFORCEMENT_DEFAULTS } from '../server/anticheat/autoclicker/enforcementConfig';
import { AutoclickerEnforcementPolicy } from '../server/anticheat/autoclicker/enforcement';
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
  options: {
    commandSeq?: number;
    client?: number | null;
    serverAt?: number;
    connectionId?: string;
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
    actionSeq,
    commandSeq: options.commandSeq ?? actionSeq,
    selectedSlot: 0,
    ...(client !== undefined ? { clientClickAtMs: client } : {}),
    receivedAtMonotonicMs: options.serverAt ?? at,
    receivedServerTick: options.commandSeq ?? actionSeq,
    targetId: 'p2',
    ...(options.transportBatch ? { transportBatch: true } : {}),
  });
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
    nowMonotonicMs: number;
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
    nowMonotonicMs: extras.nowMonotonicMs ?? last?.receivedAtMonotonicMs ?? 0,
    player: {
      connected: extras.connected ?? true,
      dead: extras.dead ?? false,
      spectator: extras.spectator ?? false,
      connectionId,
    },
    targetIsPlayer: extras.targetIsPlayer ?? true,
  });
}

function feedCadence(
  intervalMs: number,
  durationMs = 8_000,
  options: {
    commandTickMs?: number;
    serverJitter?: (index: number) => number;
    client?: (index: number, at: number) => number | null;
    transportBatch?: (index: number) => boolean;
  } = {},
) {
  const ac = tracker();
  const enforce = new AutoclickerEnforcementPolicy(enabled);
  const tick = options.commandTickMs ?? 50;
  const count = Math.ceil(durationMs / intervalMs) + 1;
  let last = decide(ac, enforce);
  for (let i = 0; i < count; i += 1) {
    const at = 1_000 + i * intervalMs;
    record(ac, i + 1, at, {
      commandSeq: Math.min(Math.floor((at - 1_000) / tick) + 1, Math.floor(i / 2) + 1),
      client: options.client ? options.client(i, at) : at,
      serverAt: at + (options.serverJitter?.(i) ?? 0),
      transportBatch: options.transportBatch?.(i),
    });
    last = decide(ac, enforce);
  }
  return { ac, enforce, last, count };
}

describe('autoclicker commandSeq is not a transport batch', () => {
  it('keeps separate same-commandSeq attacks as independent clicks', () => {
    const ac = tracker();
    record(ac, 1, 1_000, { commandSeq: 7 });
    record(ac, 2, 1_030, { commandSeq: 7 });
    record(ac, 3, 1_060, { commandSeq: 8 });
    const events = ac.sessionEvents('p1', 'c1');
    expect(events.every((event) => event.batch === false)).toBe(true);
    const series = extractIntervalSeries(events);
    expect(series.batchGroupsCount).toBe(0);
    expect(series.clientIntervals).toEqual([30, 30]);
    expect(series.serverIntervals).toEqual([30, 30]);
    expect(trailingCleanEvents(events, 1_500)).toHaveLength(3);
  });

  it('does not invent a batch from separate WebSocket-style records', () => {
    const { ac, last } = feedCadence(50, 8_000);
    expect(ac.sessionEvents('p1', 'c1').some((event) => event.batch)).toBe(false);
    expect(last.diagnostics.batchGroupsInSegment).toBe(0);
    expect(last.action).toBe('high_confidence');
  });

  it('counts a proven transport batch only when ingress marks it', () => {
    const ac = tracker();
    record(ac, 1, 1_000);
    record(ac, 2, 1_050);
    record(ac, 3, 1_100, { transportBatch: true });
    record(ac, 4, 1_101, { client: 1_150, transportBatch: true });
    record(ac, 5, 1_200);
    const series = extractIntervalSeries(ac.sessionEvents('p1', 'c1'));
    expect(series.batchGroupsCount).toBe(1);
    expect(series.clientIntervals).toEqual([50]);
    expect(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500).map((event) => event.actionSeq)).toEqual([5]);
  });

  it('still drops a repeated actionSeq', () => {
    const ac = tracker();
    record(ac, 7, 1_000, { commandSeq: 3 });
    expect(ac.record({
      playerId: 'p1', playerName: 'Ada', serverMode: 'anarchy', worldId: 'anarchy',
      connectionId: 'c1', actionSeq: 7, commandSeq: 3, selectedSlot: 0,
      clientClickAtMs: 1_050, receivedAtMonotonicMs: 1_050, receivedServerTick: 3, targetId: 'p2',
    })).toBeUndefined();
    expect(ac.sessionEventCount('p1', 'c1')).toBe(1);
  });
});

describe('autoclicker synthetic click profiles', () => {
  const profiles = [30, 35, 40, 50, 80, 100];
  const report: Array<Record<string, unknown>> = [];

  for (const interval of profiles) {
    it(`accepts a clean ${interval} ms stream with 20 TPS commandSeq reuse`, () => {
      const { last, ac } = feedCadence(interval, 8_000);
      const events = ac.sessionEvents('p1', 'c1');
      const shared = events.some((event, index) => index > 0 && event.commandSeq === events[index - 1]!.commandSeq);
      report.push({
        interval,
        sharedCommandSeq: shared,
        action: last.action,
        reason: last.reason,
        clientCv: last.diagnostics.client.cv,
        serverCv: last.diagnostics.server.cv,
        clientMad: last.diagnostics.client.mad,
        serverMad: last.diagnostics.server.mad,
        clientStdev: last.diagnostics.client.stdev,
        serverStdev: last.diagnostics.server.stdev,
        validClient: last.diagnostics.validClientIntervals,
        validServer: last.diagnostics.validServerIntervals,
        excludedClient: last.diagnostics.excludedClientIntervals,
        excludedServer: last.diagnostics.excludedServerIntervals,
        consecutive: last.diagnostics.consecutiveWindows,
      });
      expect(shared).toBe(true);
      expect(last.action).toBe('high_confidence');
      expect(last.diagnostics.consecutiveWindows).toBeGreaterThanOrEqual(3);
      expect(last.diagnostics.validClientIntervals).toBeGreaterThanOrEqual(48);
      expect(last.diagnostics.validServerIntervals).toBeGreaterThanOrEqual(48);
    });
  }

  it('prints the synthetic profile table', () => {
    console.log(JSON.stringify(report, null, 2));
    expect(report.length).toBe(profiles.length);
  });
});

describe('autoclicker ingress bursts and jitter', () => {
  it('keeps client intervals when server arrivals burst', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let last = decide(ac, enforce);
    for (let i = 0; i < 200; i += 1) {
      const at = 1_000 + i * 40;
      const burst = i > 0 && i % 5 === 0;
      record(ac, i + 1, at, {
        commandSeq: Math.floor(i / 2) + 1,
        client: at,
        serverAt: burst ? (1_000 + (i - 1) * 40) + 1 : at,
      });
      last = decide(ac, enforce);
    }
    const series = extractIntervalSeries(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500));
    expect(series.clientIntervals.length).toBeGreaterThan(48);
    expect(series.ingressBurstCount).toBeGreaterThan(0);
    expect(last.action).not.toBe('high_confidence');
    expect(['ingress_burst', 'insufficient_server_intervals', 'server_ingress_quality_insufficient', 'metrics_not_strict', 'windows_not_suspicious']).toContain(last.reason);
  });

  it('does not reconstruct delayed server arrivals into a regular rhythm', () => {
    const { last } = feedCadence(40, 8_000, {
      serverJitter: (index) => (index % 7 === 0 ? 18 : 0),
    });
    expect(last.action).not.toBe('high_confidence');
  });

  it('refuses a regular client timestamp when server rhythm is poor', () => {
    const { last } = feedCadence(50, 8_000, {
      serverJitter: (index) => ((index * 19) % 29) - 14,
    });
    expect(last.action).not.toBe('high_confidence');
  });

  it('refuses spoofed client timestamps that disagree with server arrivals', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let last = decide(ac, enforce);
    for (let i = 0; i < 180; i += 1) {
      const client = 1_000 + i * 50;
      const server = 1_000 + i * 50 + ((i * 17) % 23) - 11;
      record(ac, i + 1, client, { client, serverAt: server, commandSeq: i + 1 });
      last = decide(ac, enforce);
    }
    expect(last.action).not.toBe('high_confidence');
  });
});

describe('autoclicker missing invalid gap and recovery', () => {
  it('starts a new clean segment after one missing timestamp', () => {
    const ac = tracker();
    record(ac, 1, 1_000);
    record(ac, 2, 1_050, { client: null });
    record(ac, 3, 1_100);
    record(ac, 4, 1_150);
    expect(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500).map((event) => event.actionSeq)).toEqual([3, 4]);
  });

  it('starts a new clean segment after one invalid timestamp', () => {
    const ac = tracker();
    record(ac, 1, 1_000);
    record(ac, 2, 1_050, { client: Number.NaN });
    record(ac, 3, 1_100);
    expect(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500).map((event) => event.actionSeq)).toEqual([3]);
  });

  it('does not stitch a negative client interval into the previous run', () => {
    const ac = tracker();
    record(ac, 1, 1_000, { client: 1_000 });
    record(ac, 2, 1_050, { client: 900 });
    record(ac, 3, 1_100, { client: 1_100 });
    const series = extractIntervalSeries(ac.sessionEvents('p1', 'c1'));
    expect(series.invalidClientTelemetry).toBeGreaterThan(0);
    expect(series.clientIntervals).not.toContain(-100);
  });

  it('breaks continuity after a large gap', () => {
    const ac = tracker();
    record(ac, 1, 1_000);
    record(ac, 2, 1_050);
    record(ac, 3, 3_000);
    expect(trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500).map((event) => event.actionSeq)).toEqual([3]);
  });

  it('starts a new clean segment after a proven transport batch', () => {
    const ac = tracker();
    record(ac, 1, 1_000);
    record(ac, 2, 1_050);
    record(ac, 3, 1_100, { transportBatch: true });
    record(ac, 4, 1_101, { client: 1_150, transportBatch: true });
    record(ac, 5, 1_200);
    record(ac, 6, 1_250);
    const clean = trailingCleanEvents(ac.sessionEvents('p1', 'c1'), 1_500);
    expect(clean.map((event) => event.actionSeq)).toEqual([5, 6]);
    const series = extractIntervalSeries(clean);
    expect(series.clientIntervals).toEqual([50]);
    expect(series.serverIntervals).toEqual([50]);
  });
});

describe('autoclicker strict consecutive evaluations', () => {
  it('does not ban when detector windows are suspicious but strict gates fail', () => {
    const { last, ac } = feedCadence(50, 8_000, {
      client: (_index, at) => at,
      serverJitter: (index) => (index % 2 === 0 ? 2.5 : -2.5),
    });
    const windows = ac.sessionView('p1', 'c1')?.windows ?? [];
    expect(windows.some((window) => window.status === 'suspicious')).toBe(true);
    expect(last.action).not.toBe('high_confidence');
    expect(last.diagnostics.consecutiveWindows).toBe(0);
  });

  it('counts three distinct strict evaluations before a sanction', () => {
    const { last } = feedCadence(50, 8_000);
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.consecutiveWindows).toBeGreaterThanOrEqual(3);
  });

  it('does not increment the strict counter when the same evaluation is reused', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let first = decide(ac, enforce);
    for (let i = 0; i < 161; i += 1) {
      record(ac, i + 1, 1_000 + i * 50);
      first = decide(ac, enforce);
    }
    const second = decide(ac, enforce);
    expect(first.action).toBe('high_confidence');
    expect(first.diagnostics.consecutiveWindows).toBeGreaterThanOrEqual(3);
    expect(second.diagnostics.consecutiveWindows).toBe(first.diagnostics.consecutiveWindows);
  });

  it('resets the strict sequence after a failed evaluation', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    for (let i = 0; i < 120; i += 1) {
      record(ac, i + 1, t);
      decide(ac, enforce);
      t += 50;
    }
    record(ac, 121, t, { client: null });
    const broken = decide(ac, enforce);
    expect(broken.action).not.toBe('high_confidence');
    expect(broken.diagnostics.consecutiveWindows).toBe(0);
  });

  it('resets the strict sequence after a segment gap', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    for (let i = 0; i < 120; i += 1) {
      record(ac, i + 1, 1_000 + i * 50);
      decide(ac, enforce);
    }
    record(ac, 121, 1_000 + 120 * 50 + 2_000);
    const last = decide(ac, enforce);
    expect(last.action).not.toBe('high_confidence');
    expect(last.diagnostics.consecutiveWindows).toBeLessThan(3);
  });

  it('does not count old suspicious windows before a stable rhythm starts', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    const human = [40, 90, 55, 120, 35, 80, 150, 45];
    for (let i = 0; i < 40; i += 1) {
      record(ac, i + 1, t);
      decide(ac, enforce);
      t += human[i % human.length]!;
    }
    let last = decide(ac, enforce);
    for (let i = 0; i < 180; i += 1) {
      record(ac, 41 + i, t);
      last = decide(ac, enforce);
      t += 50;
    }
    expect(last.diagnostics.episodeDurationMs).toBeGreaterThanOrEqual(7_000);
    expect(last.action).toBe('high_confidence');
  });

  it('restarts the episode after a rhythm drift beyond tolerance', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    let last = decide(ac, enforce);
    for (let i = 0; i < 161; i += 1) {
      record(ac, i + 1, t);
      last = decide(ac, enforce);
      t += 50;
    }
    expect(last.action).toBe('high_confidence');
    const firstEpisodeMs = last.diagnostics.episodeDurationMs;
    expect(firstEpisodeMs).toBeGreaterThanOrEqual(7_000);

    let mixed = last;
    for (let i = 0; i < 20; i += 1) {
      record(ac, 162 + i, t);
      mixed = decide(ac, enforce);
      t += 80;
    }
    expect(mixed.action).not.toBe('high_confidence');

    for (let i = 0; i < 120; i += 1) {
      record(ac, 182 + i, t);
      last = decide(ac, enforce);
      t += 80;
    }
    expect(last.action).toBe('high_confidence');
    expect(last.diagnostics.episodeDurationMs).toBeLessThan(firstEpisodeMs + 4_000);
    expect(last.diagnostics.episodeDurationMs).toBeGreaterThanOrEqual(7_000);
  });

  it('refuses a stale evaluation', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    for (let i = 0; i < 161; i += 1) record(ac, i + 1, 1_000 + i * 50);
    const last = ac.sessionEvents('p1', 'c1').at(-1);
    const stale = decide(ac, enforce, { nowMonotonicMs: (last?.receivedAtMonotonicMs ?? 0) + 5_000 });
    expect(stale.action).not.toBe('high_confidence');
    expect(stale.reason).toBe('stale_evaluation');
  });
});

describe('autoclicker false-positive guards', () => {
  it('does not ban irregular high-CPS human clicks', () => {
    const { last } = feedCadence(50, 8_000, {
      client: (index, at) => at + (((index * 17) % 23) - 11),
      serverJitter: (index) => ((index * 17) % 23) - 11,
    });
    expect(last.action).not.toBe('high_confidence');
  });

  it('does not ban human clicks with pauses', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    let t = 1_000;
    let last = decide(ac, enforce);
    for (let i = 0; i < 160; i += 1) {
      record(ac, i + 1, t);
      last = decide(ac, enforce);
      t += i % 11 === 0 ? 220 : 45 + ((i * 13) % 30);
    }
    expect(last.action).not.toBe('high_confidence');
  });

  it('does not sanction mob, dead, spectator, disconnect, or non-player targets', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    for (let i = 0; i < 161; i += 1) record(ac, i + 1, 1_000 + i * 50);
    expect(decide(ac, enforce, { targetIsPlayer: false }).reason).toBe('not_live_pvp');
    expect(decide(ac, enforce, { dead: true }).reason).toBe('not_live_pvp');
    expect(decide(ac, enforce, { spectator: true }).reason).toBe('not_live_pvp');
    expect(decide(ac, enforce, { connected: false }).reason).toBe('connection_closed');
  });

  it('does not merge a new connectionId into the previous episode', () => {
    const ac = tracker();
    const enforce = new AutoclickerEnforcementPolicy(enabled);
    for (let i = 0; i < 100; i += 1) record(ac, i + 1, 1_000 + i * 50, { connectionId: 'c1' });
    decide(ac, enforce, { connectionId: 'c1' });
    for (let i = 0; i < 40; i += 1) record(ac, i + 1, 10 + i * 50, { connectionId: 'c2' });
    const next = decide(ac, enforce, { connectionId: 'c2' });
    expect(next.action).not.toBe('high_confidence');
  });
});

describe('autoclicker diagnostic log formatting', () => {
  it('shortens ids and never prints secrets', () => {
    const { last } = feedCadence(50, 8_000);
    const line = formatEnforcementLog({
      ...last.diagnostics,
      playerId: 'player-abcdefghijklmnopqrstuvwxyz',
      connectionId: 'connection-abcdefghijklmnopqrstuvwxyz',
      postgresConfigured: true,
    });
    expect(line).toContain('player=player…wxyz');
    expect(line).not.toContain('DATABASE_URL');
    expect(line).not.toContain('abcdefghijklmnopqrstuvwxyz');
    expect(AUTOCLICKER_CONFIG.minIntervalMs).toBe(8);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.enabled).toBe(false);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceCv).toBe(0.035);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.minIntervals).toBe(48);
    expect(AUTOCLICKER_ENFORCEMENT_DEFAULTS.minSuspiciousDurationMs).toBe(7_000);
  });
});
