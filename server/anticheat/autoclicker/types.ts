export type AutoclickerStatus = 'observing' | 'watch' | 'suspicious' | 'reviewed';

export type EvidenceQuality = 'none' | 'poor' | 'fair' | 'good';

export type IntervalSource = 'clientReportedIntervals' | 'serverIngressIntervals';

export interface AutoclickerClickEvent {
  readonly playerId: string;
  readonly playerName: string;
  readonly serverMode: string;
  readonly worldId: string;
  readonly connectionId: string;
  readonly actionSeq: number;
  readonly commandSeq: number;
  readonly selectedSlot: number;
  readonly heldItemId?: string;
  readonly clientClickAtMs?: number;
  readonly clientTelemetry?: 'ok' | 'missing' | 'invalid';
  readonly receivedAtMonotonicMs: number;
  readonly receivedServerTick: number;
  readonly targetId: string;
  /**
   * True only when this event is known to share a transport payload with
   * another attack. Same `commandSeq` is not a transport batch.
   */
  readonly batch: boolean;
}

export interface IntervalStats {
  readonly source: IntervalSource;
  readonly sampleCount: number;
  readonly durationMs: number;
  readonly cps: number;
  readonly meanIntervalMs: number;
  readonly medianIntervalMs: number;
  readonly standardDeviationMs: number;
  readonly coefficientOfVariation: number;
  readonly madMs: number;
  readonly madOverMedian: number;
  readonly modeNeighborhoodRatio: number;
  readonly repeatedIntervalRatio: number;
}

export interface WindowEvaluation {
  readonly atMonotonicMs: number;
  readonly score: number;
  readonly status: AutoclickerStatus;
  readonly client?: IntervalStats;
  readonly server?: IntervalStats;
  readonly triggeredFeatures: readonly string[];
}

export interface AutoclickerEvidence {
  readonly sampleCount: number;
  readonly durationMs: number;
  readonly medianIntervalMs: number;
  readonly meanIntervalMs: number;
  readonly standardDeviationMs: number;
  readonly coefficientOfVariation: number;
  readonly madMs: number;
  readonly madOverMedian: number;
  readonly repeatedIntervalRatio: number;
  readonly modeNeighborhoodRatio: number;
  readonly cps: number;
  readonly clientEvidenceQuality: EvidenceQuality;
  readonly serverEvidenceQuality: EvidenceQuality;
  readonly batchGroupsCount: number;
  readonly missingClientTelemetry: number;
  readonly invalidClientTelemetry: number;
  readonly score: number;
  readonly triggeredFeatures: readonly string[];
  readonly clientStats?: IntervalStats;
  readonly serverStats?: IntervalStats;
  readonly recentClientIntervalsMs: readonly number[];
  readonly recentServerIntervalsMs: readonly number[];
  readonly clientHistogram: readonly { readonly binMs: number; readonly count: number }[];
  readonly serverHistogram: readonly { readonly binMs: number; readonly count: number }[];
  readonly scoreHistory: readonly { readonly atMonotonicMs: number; readonly score: number; readonly status: AutoclickerStatus }[];
  readonly lastAlertAt?: string;
  readonly lastAlertStatus?: 'watch' | 'suspicious';
  readonly lastSuspiciousAt?: string;
  readonly peakScore?: number;
  readonly alertHistory?: readonly { readonly atMonotonicMs: number; readonly score: number; readonly status: AutoclickerStatus }[];
  readonly note: string;
}

export interface AutoclickerCase {
  readonly caseId: string;
  readonly deploymentId: string;
  readonly serverMode: string;
  readonly worldId: string;
  readonly playerId: string;
  readonly playerName: string;
  readonly status: AutoclickerStatus;
  readonly score: number;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly sampleCount: number;
  readonly evidence: AutoclickerEvidence;
}

export interface AutoclickerIncidentList {
  readonly storage: 'postgres' | 'memory';
  readonly persistent: boolean;
  readonly incidents: readonly AutoclickerCase[];
}
