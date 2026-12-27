export const AUTOCLICKER_DIAGNOSTIC_LIMIT = 8;
export const AUTOCLICKER_DIAGNOSTIC_TTL_MS = 30 * 60 * 1000;

export interface IntervalMetricSnapshot {
  readonly cv: number | null;
  readonly mad: number | null;
  readonly median: number | null;
  readonly stdev: number | null;
  readonly repeatedRatio: number | null;
}

export interface AutoclickerEnforcementDiagnostic {
  readonly decidedAt: string;
  readonly decidedAtMonotonicMs: number;
  readonly enforcementEnabled: boolean;
  readonly postgresAvailable: boolean;
  readonly banCacheSynced: boolean;
  readonly detectorStatus: string;
  readonly action: string;
  readonly reason: string;
  readonly playerId: string;
  readonly connectionId: string;
  readonly analyzedEventCount: number;
  readonly validClientIntervals: number;
  readonly validServerIntervals: number;
  readonly cleanSegmentDurationMs: number;
  readonly clientEvidenceQuality: string;
  readonly serverEvidenceQuality: string;
  readonly client: IntervalMetricSnapshot;
  readonly server: IntervalMetricSnapshot;
  readonly batchGroupsInSegment: number;
  readonly missingInSegment: number;
  readonly invalidInSegment: number;
  readonly lifetimeMissingClientTelemetry: number;
  readonly lifetimeInvalidClientTelemetry: number;
  readonly consecutiveWindows: number;
  readonly episodeDurationMs: number;
  readonly refusalReason: string;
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
  return { cv: null, mad: null, median: null, stdev: null, repeatedRatio: null };
}
