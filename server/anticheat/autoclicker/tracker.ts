import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import { evaluateWindow, extractIntervalSeries, qualityOf, trailingCleanEvents } from './detector';
import { histogram, isFiniteNonNegative, roundMetric } from './intervalStats';
import { AutoclickerStore } from './store';
import type {
  AutoclickerCase,
  AutoclickerClickEvent,
  AutoclickerEvidence,
  AutoclickerIncidentList,
  WindowEvaluation,
} from './types';

interface SessionState {
  readonly playerId: string;
  readonly connectionId: string;
  playerName: string;
  events: AutoclickerClickEvent[];
  seenActionSeq: number[];
  lastClientClickAtMs?: number;
  windows: WindowEvaluation[];
  intervalsSinceEval: number;
  missingClientTelemetry: number;
  invalidClientTelemetry: number;
  recordedEventCount: number;
  lastEvaluationRecordedEventCount: number;
}

export interface RecordPvpAttemptInput {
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
  readonly receivedAtMonotonicMs: number;
  readonly receivedServerTick: number;
  readonly targetId: string;
  /**
   * Set only when ingress proved that several attacks arrived in one
   * transport payload. The current protocol sends one AttackAction per
   * WebSocket message, so this stays unset in production.
   */
  readonly transportBatch?: boolean;
}

export class AutoclickerTracker {
  private readonly sessions = new Map<string, SessionState>();
  private readonly playerConnection = new Map<string, string>();
  private accepting = true;

  constructor(
    readonly store: AutoclickerStore,
    private readonly config: AutoclickerConfig = AUTOCLICKER_CONFIG,
    private readonly nowIso: () => string = () => new Date().toISOString(),
  ) {}

  beginShutdown(): void {
    this.accepting = false;
  }

  record(input: RecordPvpAttemptInput): AutoclickerClickEvent | undefined {
    if (!this.accepting) return undefined;
    if (!input.playerId || !input.connectionId) return undefined;
    if (!Number.isSafeInteger(input.actionSeq) || input.actionSeq < 0) return undefined;
    if (!Number.isFinite(input.receivedAtMonotonicMs)) return undefined;

    const previousConnection = this.playerConnection.get(input.playerId);
    if (previousConnection && previousConnection !== input.connectionId) {
      this.dropSession(input.playerId, previousConnection);
    }
    this.playerConnection.set(input.playerId, input.connectionId);

    const session = this.sessionFor(input);
    if (session.seenActionSeq.includes(input.actionSeq)) return undefined;
    session.seenActionSeq.push(input.actionSeq);
    if (session.seenActionSeq.length > this.config.maxSeenActionSeq) session.seenActionSeq.shift();

    const client = this.acceptClientTime(session, input.clientClickAtMs);
    const batch = input.transportBatch === true;

    const event: AutoclickerClickEvent = {
      playerId: input.playerId,
      playerName: input.playerName,
      serverMode: input.serverMode,
      worldId: input.worldId,
      connectionId: input.connectionId,
      actionSeq: input.actionSeq,
      commandSeq: input.commandSeq,
      selectedSlot: input.selectedSlot,
      ...(input.heldItemId ? { heldItemId: input.heldItemId } : {}),
      ...(client.value !== undefined ? { clientClickAtMs: client.value } : {}),
      clientTelemetry: client.state,
      receivedAtMonotonicMs: input.receivedAtMonotonicMs,
      receivedServerTick: input.receivedServerTick,
      targetId: input.targetId,
      batch,
    };
    session.playerName = input.playerName;
    session.events.push(event);
    session.recordedEventCount += 1;
    if (session.events.length > this.config.maxEventsPerSession) session.events.shift();
    session.intervalsSinceEval += 1;
    this.maybeEvaluate(session, event.receivedAtMonotonicMs);
    return event;
  }

  disconnect(playerId: string, connectionId: string): void {
    this.dropSession(playerId, connectionId);
    if (this.playerConnection.get(playerId) === connectionId) this.playerConnection.delete(playerId);
  }

  sessionEventCount(playerId: string, connectionId: string): number {
    return this.sessions.get(this.sessionKey(playerId, connectionId))?.events.length ?? 0;
  }

  sessionCount(): number {
    return this.sessions.size;
  }

  connectionCount(): number {
    return this.playerConnection.size;
  }

  sessionEvents(playerId: string, connectionId: string): readonly AutoclickerClickEvent[] {
    return this.sessions.get(this.sessionKey(playerId, connectionId))?.events ?? [];
  }

  sessionView(playerId: string, connectionId: string): {
    readonly events: readonly AutoclickerClickEvent[];
    readonly windows: readonly WindowEvaluation[];
    readonly missingClientTelemetry: number;
    readonly invalidClientTelemetry: number;
    readonly recordedEventCount: number;
    readonly lastEvaluationRecordedEventCount: number;
  } | undefined {
    const session = this.sessions.get(this.sessionKey(playerId, connectionId));
    if (!session) return undefined;
    return {
      events: session.events,
      windows: session.windows,
      missingClientTelemetry: session.missingClientTelemetry,
      invalidClientTelemetry: session.invalidClientTelemetry,
      recordedEventCount: session.recordedEventCount,
      lastEvaluationRecordedEventCount: session.lastEvaluationRecordedEventCount,
    };
  }

  listIncidents(): AutoclickerIncidentList {
    return {
      storage: this.store.storage,
      persistent: this.store.persistent,
      incidents: this.store.list().filter((row) => (
        row.status === 'watch'
        || row.status === 'suspicious'
        || row.status === 'reviewed'
        || (row.status === 'observing' && row.evidence.lastAlertAt !== undefined)
      )),
    };
  }

  getIncident(caseId: string): AutoclickerCase | undefined {
    return this.store.get(caseId);
  }

  async load(): Promise<void> {
    await this.store.load();
  }

  async flush(): Promise<void> {
    await this.store.flush();
  }

  private sessionFor(input: RecordPvpAttemptInput): SessionState {
    const key = this.sessionKey(input.playerId, input.connectionId);
    const existing = this.sessions.get(key);
    if (existing) return existing;
    this.trimSessions();
    const created: SessionState = {
      playerId: input.playerId,
      connectionId: input.connectionId,
      playerName: input.playerName,
      events: [],
      seenActionSeq: [],
      windows: [],
      intervalsSinceEval: 0,
      missingClientTelemetry: 0,
      invalidClientTelemetry: 0,
      recordedEventCount: 0,
      lastEvaluationRecordedEventCount: 0,
    };
    this.sessions.set(key, created);
    return created;
  }

  private acceptClientTime(
    session: SessionState,
    raw: number | undefined,
  ): { readonly value?: number; readonly state: 'ok' | 'missing' | 'invalid' } {
    if (raw === undefined) {
      session.missingClientTelemetry += 1;
      return { state: 'missing' };
    }
    if (!isFiniteNonNegative(raw) || raw > 1e15) {
      session.invalidClientTelemetry += 1;
      return { state: 'invalid' };
    }
    if (session.lastClientClickAtMs !== undefined) {
      const delta = raw - session.lastClientClickAtMs;
      if (delta < 0 || delta > this.config.maxClientJumpMs) {
        session.invalidClientTelemetry += 1;
        session.lastClientClickAtMs = raw;
        return { state: 'invalid' };
      }
    }
    session.lastClientClickAtMs = raw;
    return { value: raw, state: 'ok' };
  }

  private maybeEvaluate(session: SessionState, nowMonotonicMs: number): void {
    if (session.events.length < this.config.minIntervals + 1) return;
    if (session.windows.length > 0 && session.intervalsSinceEval < this.config.windowStepIntervals) return;
    session.intervalsSinceEval = 0;
    const analyzed = trailingCleanEvents(session.events, this.config.maxIntervalMs);
    const series = extractIntervalSeries(analyzed, this.config);
    const evaluation = evaluateWindow(series, session.windows, nowMonotonicMs, this.config);
    session.windows.push(evaluation);
    session.lastEvaluationRecordedEventCount = session.recordedEventCount;
    if (session.windows.length > this.config.maxWindowHistory) session.windows.shift();
    const nowIso = this.nowIso();
    const existing = this.store.getByPlayer(session.playerId);
    if (existing?.status === 'reviewed') return;
    if (evaluation.status === 'watch' || evaluation.status === 'suspicious') {
      const evidence = this.buildEvidence(session, evaluation, series);
      this.store.upsert({
        playerId: session.playerId,
        playerName: session.playerName,
        status: evaluation.status,
        score: evaluation.score,
        sampleCount: Math.max(evaluation.client?.sampleCount ?? 0, evaluation.server?.sampleCount ?? 0),
        evidence: {
          ...evidence,
          lastAlertAt: nowIso,
          lastAlertStatus: evaluation.status,
          lastSuspiciousAt: evaluation.status === 'suspicious'
            ? nowIso
            : existing?.evidence.lastSuspiciousAt,
          peakScore: Math.max(existing?.evidence.peakScore ?? 0, existing?.score ?? 0, evaluation.score),
          alertHistory: this.mergeAlertHistory(existing?.evidence.alertHistory, evaluation),
        },
        nowIso,
      });
      return;
    }
    if (!existing || (existing.status !== 'watch' && existing.status !== 'suspicious' && existing.evidence.lastAlertAt === undefined)) {
      return;
    }
    const evidence = this.buildEvidence(session, evaluation, series);
    this.store.upsert({
      playerId: session.playerId,
      playerName: session.playerName,
      status: 'observing',
      score: evaluation.score,
      sampleCount: Math.max(evaluation.client?.sampleCount ?? 0, evaluation.server?.sampleCount ?? 0),
      evidence: {
        ...evidence,
        lastAlertAt: existing.evidence.lastAlertAt ?? existing.lastSeenAt,
        lastAlertStatus: existing.evidence.lastAlertStatus
          ?? (existing.status === 'watch' || existing.status === 'suspicious' ? existing.status : undefined),
        lastSuspiciousAt: existing.evidence.lastSuspiciousAt
          ?? (existing.status === 'suspicious' ? existing.lastSeenAt : undefined),
        peakScore: existing.evidence.peakScore ?? existing.score,
        alertHistory: existing.evidence.alertHistory,
      },
      nowIso,
    });
  }

  private mergeAlertHistory(
    previous: AutoclickerEvidence['alertHistory'],
    evaluation: WindowEvaluation,
  ): NonNullable<AutoclickerEvidence['alertHistory']> {
    const next = [...(previous ?? []), {
      atMonotonicMs: evaluation.atMonotonicMs,
      score: evaluation.score,
      status: evaluation.status,
    }];
    return next.slice(-32);
  }

  private buildEvidence(
    session: SessionState,
    evaluation: WindowEvaluation,
    series: ReturnType<typeof extractIntervalSeries>,
  ): AutoclickerEvidence {
    const primary = evaluation.client ?? evaluation.server;
    const clientQuality = qualityOf(evaluation.client, {
      missing: series.missingClientTelemetry,
      invalid: series.invalidClientTelemetry,
      batches: series.batchGroupsCount,
      events: series.eventCount,
    }, 'client', this.config);
    const serverQuality = qualityOf(evaluation.server, {
      missing: 0,
      invalid: 0,
      batches: series.batchGroupsCount,
      events: series.eventCount,
    }, 'server', this.config);
    return {
      sampleCount: primary?.sampleCount ?? 0,
      durationMs: roundMetric(primary?.durationMs ?? 0, 1),
      medianIntervalMs: roundMetric(primary?.medianIntervalMs ?? 0, 2),
      meanIntervalMs: roundMetric(primary?.meanIntervalMs ?? 0, 2),
      standardDeviationMs: roundMetric(primary?.standardDeviationMs ?? 0, 2),
      coefficientOfVariation: roundMetric(primary?.coefficientOfVariation ?? 0, 4),
      madMs: roundMetric(primary?.madMs ?? 0, 2),
      madOverMedian: roundMetric(primary?.madOverMedian ?? 0, 4),
      repeatedIntervalRatio: roundMetric(primary?.repeatedIntervalRatio ?? 0, 3),
      modeNeighborhoodRatio: roundMetric(primary?.modeNeighborhoodRatio ?? 0, 3),
      cps: roundMetric(primary?.cps ?? 0, 2),
      clientEvidenceQuality: clientQuality,
      serverEvidenceQuality: serverQuality,
      batchGroupsCount: series.batchGroupsCount,
      missingClientTelemetry: session.missingClientTelemetry,
      invalidClientTelemetry: session.invalidClientTelemetry,
      score: evaluation.score,
      triggeredFeatures: evaluation.triggeredFeatures,
      ...(evaluation.client ? { clientStats: evaluation.client } : {}),
      ...(evaluation.server ? { serverStats: evaluation.server } : {}),
      recentClientIntervalsMs: series.clientIntervals.slice(-this.config.evidenceIntervalTail).map((value) => roundMetric(value, 2)),
      recentServerIntervalsMs: series.serverIntervals.slice(-this.config.evidenceIntervalTail).map((value) => roundMetric(value, 2)),
      clientHistogram: histogram(series.clientIntervals),
      serverHistogram: histogram(series.serverIntervals),
      scoreHistory: session.windows.map((window) => ({
        atMonotonicMs: window.atMonotonicMs,
        score: window.score,
        status: window.status,
      })),
      note: 'Математическая оценка ритма. Это наблюдение, не доказанный факт использования программы. Клиентские метки недоверенные.',
    };
  }

  private dropSession(playerId: string, connectionId: string): void {
    this.sessions.delete(this.sessionKey(playerId, connectionId));
  }

  private trimSessions(): void {
    if (this.sessions.size < this.config.maxSessions) return;
    const first = this.sessions.keys().next().value;
    if (!first) return;
    const evicted = this.sessions.get(first);
    this.sessions.delete(first);
    if (!evicted) return;
    if (this.playerConnection.get(evicted.playerId) === evicted.connectionId) {
      this.playerConnection.delete(evicted.playerId);
    }
  }

  private sessionKey(playerId: string, connectionId: string): string {
    return `${playerId}\0${connectionId}`;
  }
}
