import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import {
  clientTelemetryOf,
  extractIntervalSeries,
  qualityOf,
  rollingAnalyzedSegment,
  trailingCleanEvents,
  type SeriesBundle,
} from './detector';
import { emptyMetricSnapshot, type AutoclickerEnforcementDiagnostic, type IntervalMetricSnapshot } from './diagnostics';
import { failedGateNames, segmentGates, type GateCheck } from './gateDiagnostics';
import { computeIntervalStats, usableInterval } from './intervalStats';
import { diagnosticRobustDecision } from './robustRhythm';
import {
  AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
  AUTOCLICKER_EVIDENCE_FORMAT,
  AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE,
  type AutoclickerEnforcementConfig,
} from './enforcementConfig';
import type { AutoclickerClickEvent, IntervalStats, WindowEvaluation } from './types';

export type EnforcementAction = 'none' | 'watch' | 'suspicious' | 'high_confidence';

export interface EnforcementPlayerState {
  readonly connected: boolean;
  readonly dead: boolean;
  readonly spectator: boolean;
  readonly connectionId: string;
}

export interface EnforcementInput {
  readonly playerId: string;
  readonly connectionId: string;
  readonly events: readonly AutoclickerClickEvent[];
  readonly windows: readonly WindowEvaluation[];
  readonly missingClientTelemetry: number;
  readonly invalidClientTelemetry: number;
  readonly nowMonotonicMs: number;
  readonly player: EnforcementPlayerState;
  readonly targetIsPlayer: boolean;
  readonly recordedEventCount?: number;
}

export interface HighConfidenceMetricBlock {
  readonly sampleCount: number;
  readonly coefficientOfVariation: number;
  readonly madOverMedian: number;
  readonly repeatedIntervalRatio: number;
  readonly modeNeighborhoodRatio: number;
  readonly standardDeviationMs: number;
  readonly medianIntervalMs: number;
}

export interface HighConfidenceGateResult {
  readonly name: string;
  readonly passed: boolean;
  readonly value: number | string | boolean;
  readonly threshold: number | string | boolean;
}

export interface DetectorObservation {
  readonly status: string;
  readonly score: number;
  readonly triggeredFeatures: readonly string[];
  readonly note: string;
}

export interface HighConfidenceEvidence {
  readonly evidenceFormat?: string;
  readonly policyVersion: string;
  readonly observationDurationMs: number;
  readonly validIntervalCount: number;
  readonly validClientIntervals?: number;
  readonly validServerIntervals?: number;
  readonly consideredServerIntervals?: number;
  readonly validServerIntervalCoverage?: number;
  readonly ingressBurstCount?: number;
  readonly excludedServerIntervals?: number;
  readonly coefficientOfVariation: number;
  readonly madOverMedian: number;
  readonly repeatedIntervalRatio: number;
  readonly modeNeighborhoodRatio: number;
  readonly standardDeviationMs: number;
  readonly clientEvidenceQuality: string;
  readonly serverEvidenceQuality: string;
  readonly clientMetrics?: HighConfidenceMetricBlock;
  readonly serverMetrics?: HighConfidenceMetricBlock;
  readonly rhythmAgreement?: number;
  readonly gates?: readonly HighConfidenceGateResult[];
  readonly consecutiveHighConfidenceEvaluations?: number;
  readonly detectorObservation?: DetectorObservation;
  /** Legacy detector score. New evidence stores detector data in detectorObservation. */
  readonly score?: number;
  readonly triggeredFeatures?: readonly string[];
  readonly episodeStartedAtMonotonicMs: number;
  readonly decisionAtMonotonicMs: number;
}

export interface EnforcementDecision {
  readonly action: EnforcementAction;
  readonly reason: string;
  readonly connectionId: string;
  readonly episodeKey: string;
  readonly evidence?: HighConfidenceEvidence;
  readonly diagnostics: AutoclickerEnforcementDiagnostic;
}

interface EpisodeState {
  connectionId: string;
  startedAtMonotonicMs: number;
  lastEventAtMonotonicMs: number;
  medianIntervalMs: number;
  consecutiveWindows: number;
  lastEvaluationAtMonotonicMs: number;
  lastEvaluationIndex: number;
  lastCountedActionSeq: number;
  lastCountedRecordedEvents: number;
  decided: boolean;
}

interface AnalyzedSample {
  readonly clean: readonly AutoclickerClickEvent[];
  readonly segment: readonly AutoclickerClickEvent[];
  readonly series: SeriesBundle;
  readonly client?: IntervalStats;
  readonly server?: IntervalStats;
  readonly clientQuality: string;
  readonly serverQuality: string;
}

/**
 * Turns detector windows into a sanction decision. It does not read raw
 * packets, write bans, or change combat outcomes.
 */
export class AutoclickerEnforcementPolicy {
  private readonly episodes = new Map<string, EpisodeState>();

  constructor(
    private readonly config: AutoclickerEnforcementConfig = AUTOCLICKER_ENFORCEMENT_DEFAULTS,
    private readonly detector: AutoclickerConfig = AUTOCLICKER_CONFIG,
  ) {}

  get enabled(): boolean {
    return this.config.enabled;
  }

  get policyVersion(): string {
    return AUTOCLICKER_ENFORCEMENT_POLICY_VERSION;
  }

  disconnect(playerId: string, connectionId: string): void {
    this.episodes.delete(episodeMapKey(playerId, connectionId));
  }

  markApplied(playerId: string, connectionId: string): void {
    const episode = this.episodes.get(episodeMapKey(playerId, connectionId));
    if (episode) episode.decided = true;
  }

  consider(input: EnforcementInput): EnforcementDecision {
    const connectionId = input.connectionId;
    const sample = analyzeSample(input, this.config, this.detector);
    const evaluation = input.windows[input.windows.length - 1];
    const finish = (
      action: EnforcementAction,
      reason: string,
      episodeKey = '',
      evidence?: HighConfidenceEvidence,
      consecutiveWindows = 0,
      episodeDurationMs = 0,
    ): EnforcementDecision => ({
      action,
      reason,
      connectionId,
      episodeKey,
      ...(evidence ? { evidence } : {}),
      diagnostics: buildDiagnostics(input, sample, evaluation, action, reason, consecutiveWindows, episodeDurationMs, this.config),
    });

    if (!input.player.connected || input.player.connectionId !== connectionId) {
      this.disconnect(input.playerId, connectionId);
      return finish('none', 'connection_closed');
    }
    if (input.player.dead || input.player.spectator || !input.targetIsPlayer) {
      this.reset(input.playerId, connectionId);
      return finish('none', 'not_live_pvp');
    }
    if (input.events.length === 0) return finish('none', 'insufficient_events');

    const last = input.events[input.events.length - 1]!;
    if (last.connectionId !== connectionId || last.playerId !== input.playerId) {
      this.reset(input.playerId, connectionId);
      return finish('none', 'connection_closed');
    }

    if (sample.clean.length === 0) {
      this.reset(input.playerId, connectionId);
      const lastState = clientTelemetryOf(last);
      if (last.batch) return finish(observeStatus(evaluation), 'ambiguous_batch');
      if (lastState === 'invalid') return finish(observeStatus(evaluation), 'invalid_client_telemetry');
      if (lastState === 'missing') return finish(observeStatus(evaluation), 'missing_client_telemetry');
      return finish(observeStatus(evaluation), 'segment_not_contiguous');
    }

    if (!evaluation) return finish('none', 'insufficient_events');
    if (evaluationIsStale(evaluation, last.receivedAtMonotonicMs, input.nowMonotonicMs, this.config, this.detector)) {
      return finish('none', 'stale_evaluation');
    }

    const observed = observeStatus(evaluation);
    const candidate = highConfidenceCandidate(evaluation, sample, this.config, this.detector);
    const key = episodeMapKey(input.playerId, connectionId);
    const previous = this.episodes.get(key);
    const cleanStart = sample.clean[0]!.receivedAtMonotonicMs;
    const evaluationIndex = input.windows.length;

    if (!candidate.ok) {
      this.episodes.delete(key);
      const reason = !this.config.enabled && candidate.reason !== 'stale_evaluation'
        ? 'enforcement_disabled'
        : candidate.reason;
      return finish(observed, reason);
    }

    const median = sample.server?.medianIntervalMs ?? sample.client?.medianIntervalMs ?? 0;
    const segmentStart = sample.segment[0]!.receivedAtMonotonicMs;
    const cleanStartsAtBufferHead = sample.clean[0] === input.events[0];
    const continuousWithPrevious = !!previous
      && previous.connectionId === connectionId
      && last.receivedAtMonotonicMs - previous.lastEventAtMonotonicMs <= this.config.maxSequenceGapMs
      && last.receivedAtMonotonicMs >= previous.lastEventAtMonotonicMs;
    const keepEpisode = !!previous && previous.connectionId === connectionId && (
      previous.startedAtMonotonicMs >= cleanStart
      || (cleanStartsAtBufferHead && continuousWithPrevious)
    );
    if (keepEpisode && previous && previous.medianIntervalMs > 0 && median > 0) {
      const drift = Math.abs(median - previous.medianIntervalMs) / previous.medianIntervalMs;
      if (drift > this.config.rhythmMedianTolerance) {
        this.episodes.set(key, freshEpisode(
          connectionId,
          segmentStart,
          last.receivedAtMonotonicMs,
          median,
          evaluation.atMonotonicMs,
          evaluationIndex,
        ));
        return finish(
          observed,
          this.config.enabled ? 'client_server_rhythm_mismatch' : 'enforcement_disabled',
          '',
          undefined,
          1,
          Math.max(0, last.receivedAtMonotonicMs - segmentStart),
        );
      }
    }

    const recordedEventCount = input.recordedEventCount ?? input.events.length;
    const sameEvaluation = keepEpisode
      && previous
      && previous.lastEvaluationAtMonotonicMs === evaluation.atMonotonicMs
      && previous.lastEvaluationIndex === evaluationIndex;
    const newRecordedEvents = keepEpisode && previous
      ? recordedEventCount - previous.lastCountedRecordedEvents
      : recordedEventCount;
    const enoughNewEvents = newRecordedEvents >= this.detector.windowStepIntervals;
    const startedAt = keepEpisode && previous ? previous.startedAtMonotonicMs : segmentStart;
    const consecutive = !keepEpisode
      ? 1
      : sameEvaluation || !enoughNewEvents
        ? previous!.consecutiveWindows
        : previous!.consecutiveWindows + 1;
    const durationMs = last.receivedAtMonotonicMs - startedAt;
    const episode: EpisodeState = {
      connectionId,
      startedAtMonotonicMs: startedAt,
      lastEventAtMonotonicMs: last.receivedAtMonotonicMs,
      medianIntervalMs: median,
      consecutiveWindows: consecutive,
      lastEvaluationAtMonotonicMs: evaluation.atMonotonicMs,
      lastEvaluationIndex: evaluationIndex,
      lastCountedActionSeq: consecutive === previous?.consecutiveWindows && keepEpisode
        ? previous.lastCountedActionSeq
        : last.actionSeq,
      lastCountedRecordedEvents: consecutive === previous?.consecutiveWindows && keepEpisode
        ? previous.lastCountedRecordedEvents
        : recordedEventCount,
      decided: previous?.decided === true && keepEpisode,
    };
    this.episodes.set(key, episode);

    if (episode.decided) {
      return finish('none', 'episode_already_decided', episodeKey(input, episode), undefined, consecutive, durationMs);
    }
    if (!this.config.enabled) {
      return finish(observed, 'enforcement_disabled', episodeKey(input, episode), undefined, consecutive, durationMs);
    }
    if (durationMs < this.config.minSuspiciousDurationMs) {
      return finish(observed, 'duration_short', episodeKey(input, episode), undefined, consecutive, durationMs);
    }
    if (episode.consecutiveWindows < this.config.consecutiveHighConfidenceWindows) {
      return finish(observed, 'insufficient_consecutive_windows', episodeKey(input, episode), undefined, consecutive, durationMs);
    }

    const evidence = buildEvidence(evaluation, sample, input, durationMs, episode.startedAtMonotonicMs, consecutive, this.config);
    return finish('high_confidence', 'high_confidence_pvp_rhythm', episodeKey(input, episode), evidence, consecutive, durationMs);
  }

  private reset(playerId: string, connectionId: string): void {
    this.episodes.delete(episodeMapKey(playerId, connectionId));
  }
}

export function highConfidenceCandidate(
  evaluation: WindowEvaluation,
  sample: AnalyzedSample,
  config: AutoclickerEnforcementConfig = AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  detector: AutoclickerConfig = AUTOCLICKER_CONFIG,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (sample.series.missingClientTelemetry > 0) return { ok: false, reason: 'missing_client_telemetry' };
  if (sample.series.invalidClientTelemetry > 0) return { ok: false, reason: 'invalid_client_telemetry' };
  if (sample.series.batchGroupsCount > 0) return { ok: false, reason: 'ambiguous_batch' };
  if (!sample.client || sample.client.sampleCount < config.minIntervals) {
    return { ok: false, reason: 'insufficient_client_intervals' };
  }
  if (!sample.server || sample.server.sampleCount < config.minIntervals) {
    return {
      ok: false,
      reason: sample.series.ingressBurstCount > 0 ? 'ingress_burst' : 'insufficient_server_intervals',
    };
  }
  if (sample.series.validServerIntervalCoverage < AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE) {
    return { ok: false, reason: 'server_ingress_quality_insufficient' };
  }
  if (sample.clientQuality !== 'good' || sample.serverQuality !== 'good') {
    return { ok: false, reason: 'metrics_not_strict' };
  }
  if (!seriesTight(sample.client, config) || !seriesTight(sample.server, config)) {
    return { ok: false, reason: 'metrics_not_strict' };
  }
  if (!rhythmAgrees(sample.client, sample.server, config.rhythmMedianTolerance)) {
    return { ok: false, reason: 'client_server_rhythm_mismatch' };
  }
  void detector;
  void evaluation;
  return { ok: true };
}

function analyzeSample(
  input: EnforcementInput,
  config: AutoclickerEnforcementConfig,
  detector: AutoclickerConfig,
): AnalyzedSample {
  const clean = trailingCleanEvents(input.events, config.maxSequenceGapMs);
  const segment = rollingAnalyzedSegment(clean, config.minSuspiciousDurationMs, config.minIntervals + 1);
  const series = extractIntervalSeries(segment, detector);
  const clientSeries = series.clientIntervals.filter((interval) => usableInterval(interval, detector));
  const serverSeries = series.serverIntervals.filter((interval) => usableInterval(interval, detector));
  const client = computeIntervalStats(
    'clientReportedIntervals',
    clientSeries,
    clientSeries.reduce((sum, value) => sum + value, 0),
    detector,
  );
  const server = computeIntervalStats(
    'serverIngressIntervals',
    serverSeries,
    serverSeries.reduce((sum, value) => sum + value, 0),
    detector,
  );
  const clientQuality = qualityOf(client, {
    missing: series.missingClientTelemetry,
    invalid: series.invalidClientTelemetry,
    batches: series.batchGroupsCount,
    events: series.eventCount,
  }, 'client', detector);
  const serverQuality = qualityOf(server, {
    missing: 0,
    invalid: 0,
    batches: series.batchGroupsCount,
    events: series.eventCount,
  }, 'server', detector);
  return { clean, segment, series, client, server, clientQuality, serverQuality };
}

function seriesTight(stats: IntervalStats, config: AutoclickerEnforcementConfig): boolean {
  return stats.coefficientOfVariation <= config.highConfidenceCv
    && stats.madOverMedian <= config.highConfidenceMadRatio
    && stats.repeatedIntervalRatio >= config.highConfidenceRepeatedRatio
    && stats.modeNeighborhoodRatio >= config.highConfidenceModeRatio
    && stats.standardDeviationMs <= config.highConfidenceStdevMs;
}

function rhythmAgrees(client: IntervalStats, server: IntervalStats, tolerance: number): boolean {
  if (client.medianIntervalMs <= 0 || server.medianIntervalMs <= 0) return false;
  const ratio = Math.abs(client.medianIntervalMs - server.medianIntervalMs) / client.medianIntervalMs;
  return ratio <= tolerance;
}

function evaluationIsStale(
  evaluation: WindowEvaluation,
  lastEventAtMonotonicMs: number,
  nowMonotonicMs: number,
  config: AutoclickerEnforcementConfig,
  detector: AutoclickerConfig,
): boolean {
  if (nowMonotonicMs - lastEventAtMonotonicMs > config.maxEvaluationAgeMs) return true;
  const median = evaluation.server?.medianIntervalMs ?? evaluation.client?.medianIntervalMs ?? 50;
  const cadenceLagMs = detector.windowStepIntervals * Math.max(median, 50) + 50;
  const allowedLagMs = Math.max(config.maxEvaluationAgeMs, cadenceLagMs);
  return lastEventAtMonotonicMs - evaluation.atMonotonicMs > allowedLagMs;
}

function observeStatus(evaluation: WindowEvaluation | undefined): EnforcementAction {
  if (evaluation?.status === 'suspicious') return 'suspicious';
  if (evaluation?.status === 'watch') return 'watch';
  return 'none';
}

function freshEpisode(
  connectionId: string,
  startedAtMonotonicMs: number,
  lastEventAtMonotonicMs: number,
  medianIntervalMs: number,
  evaluationAtMonotonicMs: number,
  evaluationIndex: number,
): EpisodeState {
  return {
    connectionId,
    startedAtMonotonicMs,
    lastEventAtMonotonicMs,
    medianIntervalMs,
    consecutiveWindows: 1,
    lastEvaluationAtMonotonicMs: evaluationAtMonotonicMs,
    lastEvaluationIndex: evaluationIndex,
    lastCountedActionSeq: 0,
    lastCountedRecordedEvents: 0,
    decided: false,
  };
}

function episodeMapKey(playerId: string, connectionId: string): string {
  return `${playerId}\0${connectionId}`;
}

function episodeKey(input: EnforcementInput, episode: EpisodeState): string {
  return `${input.playerId}:${input.connectionId}:${episode.startedAtMonotonicMs}`;
}

function metricSnapshot(stats: IntervalStats | undefined): IntervalMetricSnapshot {
  if (!stats) return emptyMetricSnapshot();
  return {
    cv: stats.coefficientOfVariation,
    mad: stats.madMs,
    madOverMedian: stats.madOverMedian,
    median: stats.medianIntervalMs,
    stdev: stats.standardDeviationMs,
    repeatedRatio: stats.repeatedIntervalRatio,
    modeNeighborhoodRatio: stats.modeNeighborhoodRatio,
  };
}

function buildDiagnostics(
  input: EnforcementInput,
  sample: AnalyzedSample,
  evaluation: WindowEvaluation | undefined,
  action: EnforcementAction,
  reason: string,
  consecutiveWindows: number,
  episodeDurationMs: number,
  config: AutoclickerEnforcementConfig,
): AutoclickerEnforcementDiagnostic {
  const enforcementEnabled = config.enabled;
  const first = sample.segment[0];
  const last = sample.segment[sample.segment.length - 1];
  const durationMs = first && last ? Math.max(0, last.receivedAtMonotonicMs - first.receivedAtMonotonicMs) : 0;
  const rhythm = sample.client && sample.server && sample.client.medianIntervalMs > 0
    ? Math.abs(sample.client.medianIntervalMs - sample.server.medianIntervalMs) / sample.client.medianIntervalMs
    : null;
  const gates = segmentGates({
    durationMs: episodeDurationMs || durationMs,
    serverCoverage: sample.series.validServerIntervalCoverage,
    consideredServerIntervals: sample.series.consideredServerIntervals,
    client: sample.client,
    server: sample.server,
    rhythmAgreement: rhythm,
    consecutiveWindows,
    config,
  });
  const diagnostic = diagnosticRobustDecision({
    clientIntervals: sample.series.clientIntervals,
    serverIntervals: sample.series.serverIntervals,
    client: sample.client,
    server: sample.server,
    durationMs: episodeDurationMs || durationMs,
    serverCoverage: sample.series.validServerIntervalCoverage,
    rhythmAgreement: rhythm,
    config,
  });
  return {
    decidedAt: new Date().toISOString(),
    decidedAtMonotonicMs: input.nowMonotonicMs,
    enforcementEnabled,
    postgresConfigured: false,
    banCacheSynced: false,
    detectorStatus: evaluation?.status ?? 'observing',
    action,
    reason,
    playerId: input.playerId,
    connectionId: input.connectionId,
    serverMode: last?.serverMode ?? first?.serverMode ?? '',
    worldId: last?.worldId ?? first?.worldId ?? '',
    pvpEventCount: input.events.length,
    analyzedEventCount: sample.segment.length,
    validClientIntervals: sample.client?.sampleCount ?? 0,
    validServerIntervals: sample.server?.sampleCount ?? 0,
    consideredServerIntervals: sample.series.consideredServerIntervals,
    validServerIntervalCoverage: sample.series.validServerIntervalCoverage,
    excludedClientIntervals: sample.series.excludedClientIntervals,
    excludedServerIntervals: sample.series.excludedServerIntervals,
    cleanSegmentDurationMs: durationMs,
    clientEvidenceQuality: sample.clientQuality,
    serverEvidenceQuality: sample.serverQuality,
    client: metricSnapshot(sample.client),
    server: metricSnapshot(sample.server),
    batchGroupsInSegment: sample.series.batchGroupsCount,
    ingressBurstCount: sample.series.ingressBurstCount,
    missingInSegment: sample.series.missingClientTelemetry,
    invalidInSegment: sample.series.invalidClientTelemetry,
    lifetimeMissingClientTelemetry: input.missingClientTelemetry,
    lifetimeInvalidClientTelemetry: input.invalidClientTelemetry,
    consecutiveWindows,
    episodeDurationMs,
    refusalReason: action === 'high_confidence' ? '' : reason,
    databaseWrite: 'not_attempted',
    sanctionState: action === 'high_confidence' ? 'confirmed' : (action === 'watch' || action === 'suspicious' ? 'watch' : 'none'),
    failedGates: failedGateNames(gates),
    gates: gates.map((gate: GateCheck) => ({
      name: gate.name,
      source: gate.source,
      value: gate.value,
      threshold: gate.threshold,
      result: gate.result,
    })),
    diagnosticMetricsWouldPass: diagnostic.wouldConfirm,
    diagnosticReason: diagnostic.reason,
  };
}

function metricBlock(stats: IntervalStats): HighConfidenceMetricBlock {
  return {
    sampleCount: stats.sampleCount,
    coefficientOfVariation: stats.coefficientOfVariation,
    madOverMedian: stats.madOverMedian,
    repeatedIntervalRatio: stats.repeatedIntervalRatio,
    modeNeighborhoodRatio: stats.modeNeighborhoodRatio,
    standardDeviationMs: stats.standardDeviationMs,
    medianIntervalMs: stats.medianIntervalMs,
  };
}

function buildEvidence(
  evaluation: WindowEvaluation,
  sample: AnalyzedSample,
  input: EnforcementInput,
  durationMs: number,
  episodeStartedAtMonotonicMs: number,
  consecutive: number,
  config: AutoclickerEnforcementConfig,
): HighConfidenceEvidence {
  const client = sample.client ?? evaluation.client!;
  const server = sample.server ?? evaluation.server!;
  const rhythm = client.medianIntervalMs > 0
    ? Math.abs(client.medianIntervalMs - server.medianIntervalMs) / client.medianIntervalMs
    : 1;
  return {
    evidenceFormat: AUTOCLICKER_EVIDENCE_FORMAT,
    policyVersion: AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
    observationDurationMs: durationMs,
    validIntervalCount: Math.min(client.sampleCount, server.sampleCount),
    validClientIntervals: client.sampleCount,
    validServerIntervals: server.sampleCount,
    consideredServerIntervals: sample.series.consideredServerIntervals,
    validServerIntervalCoverage: sample.series.validServerIntervalCoverage,
    ingressBurstCount: sample.series.ingressBurstCount,
    excludedServerIntervals: sample.series.excludedServerIntervals,
    coefficientOfVariation: Math.max(client.coefficientOfVariation, server.coefficientOfVariation),
    madOverMedian: Math.max(client.madOverMedian, server.madOverMedian),
    repeatedIntervalRatio: Math.min(client.repeatedIntervalRatio, server.repeatedIntervalRatio),
    modeNeighborhoodRatio: Math.min(client.modeNeighborhoodRatio, server.modeNeighborhoodRatio),
    standardDeviationMs: Math.max(client.standardDeviationMs, server.standardDeviationMs),
    clientEvidenceQuality: sample.clientQuality,
    serverEvidenceQuality: sample.serverQuality,
    clientMetrics: metricBlock(client),
    serverMetrics: metricBlock(server),
    rhythmAgreement: rhythm,
    consecutiveHighConfidenceEvaluations: consecutive,
    gates: [
      { name: 'duration', passed: durationMs >= config.minSuspiciousDurationMs, value: durationMs, threshold: config.minSuspiciousDurationMs },
      { name: 'client_intervals', passed: client.sampleCount >= config.minIntervals, value: client.sampleCount, threshold: config.minIntervals },
      { name: 'server_intervals', passed: server.sampleCount >= config.minIntervals, value: server.sampleCount, threshold: config.minIntervals },
      { name: 'server_coverage', passed: sample.series.validServerIntervalCoverage >= AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE, value: sample.series.validServerIntervalCoverage, threshold: AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE },
      { name: 'client_cv', passed: client.coefficientOfVariation <= config.highConfidenceCv, value: client.coefficientOfVariation, threshold: config.highConfidenceCv },
      { name: 'server_cv', passed: server.coefficientOfVariation <= config.highConfidenceCv, value: server.coefficientOfVariation, threshold: config.highConfidenceCv },
      { name: 'client_mad', passed: client.madOverMedian <= config.highConfidenceMadRatio, value: client.madOverMedian, threshold: config.highConfidenceMadRatio },
      { name: 'server_mad', passed: server.madOverMedian <= config.highConfidenceMadRatio, value: server.madOverMedian, threshold: config.highConfidenceMadRatio },
      { name: 'client_repeated', passed: client.repeatedIntervalRatio >= config.highConfidenceRepeatedRatio, value: client.repeatedIntervalRatio, threshold: config.highConfidenceRepeatedRatio },
      { name: 'server_repeated', passed: server.repeatedIntervalRatio >= config.highConfidenceRepeatedRatio, value: server.repeatedIntervalRatio, threshold: config.highConfidenceRepeatedRatio },
      { name: 'client_mode', passed: client.modeNeighborhoodRatio >= config.highConfidenceModeRatio, value: client.modeNeighborhoodRatio, threshold: config.highConfidenceModeRatio },
      { name: 'server_mode', passed: server.modeNeighborhoodRatio >= config.highConfidenceModeRatio, value: server.modeNeighborhoodRatio, threshold: config.highConfidenceModeRatio },
      { name: 'client_stdev', passed: client.standardDeviationMs <= config.highConfidenceStdevMs, value: client.standardDeviationMs, threshold: config.highConfidenceStdevMs },
      { name: 'server_stdev', passed: server.standardDeviationMs <= config.highConfidenceStdevMs, value: server.standardDeviationMs, threshold: config.highConfidenceStdevMs },
      { name: 'rhythm', passed: rhythm <= config.rhythmMedianTolerance, value: rhythm, threshold: config.rhythmMedianTolerance },
      { name: 'strict_windows', passed: consecutive >= config.consecutiveHighConfidenceWindows, value: consecutive, threshold: config.consecutiveHighConfidenceWindows },
    ],
    detectorObservation: {
      status: evaluation.status,
      score: evaluation.score,
      triggeredFeatures: evaluation.triggeredFeatures,
      note: 'Дополнительное наблюдение detector. Это не основание автоматической санкции.',
    },
    episodeStartedAtMonotonicMs,
    decisionAtMonotonicMs: input.nowMonotonicMs,
  };
}
