export const AUTOCLICKER_DIAGNOSTIC_LIMIT = 8;
export const AUTOCLICKER_DIAGNOSTIC_TTL_MS = 30 * 60 * 1000;

export interface IntervalMetricSnapshot {
  readonly cv: number | null;
  readonly mad: number | null;
  readonly madOverMedian: number | null;
  readonly median: number | null;
  readonly stdev: number | null;
  readonly repeatedRatio: number | null;
  readonly modeNeighborhoodRatio: number | null;
}

export interface AutoclickerEnforcementDiagnostic {
  readonly decidedAt: string;
  readonly decidedAtMonotonicMs: number;
  readonly enforcementEnabled: boolean;
  readonly postgresConfigured: boolean;
  readonly banCacheSynced: boolean;
  readonly detectorStatus: string;
  readonly action: string;
  readonly reason: string;
  readonly playerId: string;
  readonly connectionId: string;
  readonly serverMode: string;
  readonly worldId: string;
  readonly pvpEventCount: number;
  readonly analyzedEventCount: number;
  readonly validClientIntervals: number;
  readonly validServerIntervals: number;
  readonly consideredServerIntervals: number;
  readonly validServerIntervalCoverage: number;
  readonly excludedClientIntervals: number;
  readonly excludedServerIntervals: number;
  readonly cleanSegmentDurationMs: number;
  readonly clientEvidenceQuality: string;
  readonly serverEvidenceQuality: string;
  readonly client: IntervalMetricSnapshot;
  readonly server: IntervalMetricSnapshot;
  readonly batchGroupsInSegment: number;
  readonly ingressBurstCount: number;
  readonly missingInSegment: number;
  readonly invalidInSegment: number;
  readonly lifetimeMissingClientTelemetry: number;
  readonly lifetimeInvalidClientTelemetry: number;
  readonly consecutiveWindows: number;
  readonly episodeDurationMs: number;
  readonly refusalReason: string;
  readonly databaseWrite: string;
  readonly sanctionState: 'none' | 'watch' | 'confirmed' | 'banned';
  readonly failedGates: readonly string[];
  readonly gates: readonly {
    readonly name: string;
    readonly source: string;
    readonly value: number | null;
    readonly threshold: number;
    readonly result: string;
  }[];
  readonly diagnosticMetricsWouldPass: boolean;
  readonly diagnosticReason: string;
}

interface DiagnosticBucket {
  connectionId: string;
  updatedAtMonotonicMs: number;
  entries: AutoclickerEnforcementDiagnostic[];
}

/**
 * Bounded last-decision log. One bucket per player, last N entries, TTL and
 * session cleanup. Never stores per-click rows.
 */
export class AutoclickerDiagnosticStore {
  private readonly buckets = new Map<string, DiagnosticBucket>();

  constructor(
    private readonly limit = AUTOCLICKER_DIAGNOSTIC_LIMIT,
    private readonly ttlMs = AUTOCLICKER_DIAGNOSTIC_TTL_MS,
  ) {}

  record(entry: AutoclickerEnforcementDiagnostic): void {
    this.expire(entry.decidedAtMonotonicMs);
    const existing = this.buckets.get(entry.playerId);
    if (!existing || existing.connectionId !== entry.connectionId) {
      this.buckets.set(entry.playerId, {
        connectionId: entry.connectionId,
        updatedAtMonotonicMs: entry.decidedAtMonotonicMs,
        entries: [entry],
      });
      this.trimPlayers();
      return;
    }
    existing.updatedAtMonotonicMs = entry.decidedAtMonotonicMs;
    existing.entries.push(entry);
    if (existing.entries.length > this.limit) existing.entries.splice(0, existing.entries.length - this.limit);
  }

  list(nowMonotonicMs: number): readonly AutoclickerEnforcementDiagnostic[] {
    this.expire(nowMonotonicMs);
    const latest: AutoclickerEnforcementDiagnostic[] = [];
    for (const bucket of this.buckets.values()) {
      const last = bucket.entries[bucket.entries.length - 1];
      if (last) latest.push(last);
    }
    return latest;
  }

  history(playerId: string, nowMonotonicMs: number): readonly AutoclickerEnforcementDiagnostic[] {
    this.expire(nowMonotonicMs);
    return this.buckets.get(playerId)?.entries ?? [];
  }

  clearSession(playerId: string, connectionId: string): void {
    const bucket = this.buckets.get(playerId);
    if (bucket && bucket.connectionId === connectionId) this.buckets.delete(playerId);
  }

  private expire(nowMonotonicMs: number): void {
    for (const [playerId, bucket] of this.buckets) {
      if (nowMonotonicMs - bucket.updatedAtMonotonicMs > this.ttlMs) this.buckets.delete(playerId);
    }
  }

  private trimPlayers(): void {
    if (this.buckets.size <= 256) return;
    const first = this.buckets.keys().next().value;
    if (first) this.buckets.delete(first);
  }
}

export function emptyMetricSnapshot(): IntervalMetricSnapshot {
  return {
    cv: null,
    mad: null,
    madOverMedian: null,
    median: null,
    stdev: null,
    repeatedRatio: null,
    modeNeighborhoodRatio: null,
  };
}

export function shortenId(value: string): string {
  if (value.length <= 10) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function formatEnforcementLog(entry: AutoclickerEnforcementDiagnostic): string {
  const metric = (label: string, snap: IntervalMetricSnapshot): string => (
    `${label} cv=${fmt(snap.cv)} mad=${fmt(snap.mad)} madRatio=${fmt(snap.madOverMedian)} median=${fmt(snap.median)} stdev=${fmt(snap.stdev)} repeated=${fmt(snap.repeatedRatio)} mode=${fmt(snap.modeNeighborhoodRatio)}`
  );
  return [
    'autoclicker enforcement',
    `player=${shortenId(entry.playerId)}`,
    `conn=${shortenId(entry.connectionId)}`,
    `mode=${entry.serverMode}`,
    `world=${entry.worldId}`,
    `pvp=${entry.pvpEventCount}`,
    `segment=${entry.analyzedEventCount}`,
    `clientInt=${entry.validClientIntervals}/${entry.excludedClientIntervals}`,
    `serverInt=${entry.validServerIntervals}/${entry.excludedServerIntervals}`,
    `consideredServer=${entry.consideredServerIntervals}`,
    `serverCoverage=${fmt(entry.validServerIntervalCoverage)}`,
    `batch=${entry.batchGroupsInSegment}`,
    `bursts=${entry.ingressBurstCount}`,
    `durationMs=${Math.round(entry.cleanSegmentDurationMs)}`,
    metric('client', entry.client),
    metric('server', entry.server),
    `quality=${entry.clientEvidenceQuality}/${entry.serverEvidenceQuality}`,
    `detector=${entry.detectorStatus}`,
    `strictWindows=${entry.consecutiveWindows}`,
    `episodeMs=${Math.round(entry.episodeDurationMs)}`,
    `enabled=${entry.enforcementEnabled}`,
    `dbConfigured=${entry.postgresConfigured}`,
    `banCache=${entry.banCacheSynced}`,
    `decision=${entry.action}`,
    `reason=${entry.reason}`,
    `refusal=${entry.refusalReason || 'none'}`,
    `dbWrite=${entry.databaseWrite}`,
    `sanction=${entry.sanctionState}`,
    `failedGates=${entry.failedGates.join(',') || 'none'}`,
    `diagMetricsWouldPass=${entry.diagnosticMetricsWouldPass}`,
    `diagReason=${entry.diagnosticReason}`,
  ].join(' ');
}

export function formatEvaluationLog(entry: AutoclickerEnforcementDiagnostic): string {
  const lines = ['autoclicker evaluation:'];
  for (const source of ['client', 'server'] as const) {
    lines.push(`  source=${source}`);
    for (const gate of entry.gates.filter((item) => item.source === source)) {
      lines.push(`    ${gate.name}=${fmt(gate.value)} threshold=${fmt(gate.threshold)} result=${gate.result}`);
    }
  }
  for (const gate of entry.gates.filter((item) => item.source === 'segment')) {
    lines.push(`  ${gate.name}=${fmt(gate.value)} threshold=${fmt(gate.threshold)} result=${gate.result}`);
  }
  lines.push(`  decision=${entry.action}`);
  lines.push(`  reason=${entry.reason}`);
  lines.push(`  sanction=${entry.sanctionState}`);
  lines.push(`  diagnosticMetricsWouldPass=${entry.diagnosticMetricsWouldPass}`);
  return lines.join('\n');
}

function fmt(value: number | null): string {
  return value == null ? 'na' : String(Math.round(value * 1000) / 1000);
}
