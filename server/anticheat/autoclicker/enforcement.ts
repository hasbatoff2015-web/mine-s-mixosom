import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import { extractIntervalSeries, qualityOf, type SeriesBundle } from './detector';
import { computeIntervalStats, usableInterval } from './intervalStats';
import {
  AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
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
}

export interface HighConfidenceEvidence {
  readonly policyVersion: string;
  readonly observationDurationMs: number;
  readonly validIntervalCount: number;
  readonly coefficientOfVariation: number;
  readonly madOverMedian: number;
  readonly repeatedIntervalRatio: number;
  readonly modeNeighborhoodRatio: number;
  readonly standardDeviationMs: number;
  readonly clientEvidenceQuality: string;
  readonly serverEvidenceQuality: string;
  readonly score: number;
  readonly triggeredFeatures: readonly string[];
  readonly episodeStartedAtMonotonicMs: number;
  readonly decisionAtMonotonicMs: number;
}

export interface EnforcementDecision {
  readonly action: EnforcementAction;
  readonly reason: string;
  readonly connectionId: string;
  readonly episodeKey: string;
  readonly evidence?: HighConfidenceEvidence;
}

interface EpisodeState {
  connectionId: string;
  startedAtMonotonicMs: number;
  lastEventAtMonotonicMs: number;
  medianIntervalMs: number;
  consecutiveWindows: number;
  lastEvaluationAtMonotonicMs: number;
  decided: boolean;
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
    const none = (reason: string): EnforcementDecision => ({
      action: 'none',
      reason,
      connectionId,
      episodeKey: '',
    });

    if (!input.player.connected || input.player.connectionId !== connectionId) {
      this.disconnect(input.playerId, connectionId);
      return none('player_offline');
    }
    if (input.player.dead) {
      this.reset(input.playerId, connectionId);
      return none('player_dead');
    }
    if (input.player.spectator) {
      this.reset(input.playerId, connectionId);
      return none('player_spectator');
    }
    if (!input.targetIsPlayer) {
      this.reset(input.playerId, connectionId);
      return none('not_pvp');
    }
    if (input.events.length === 0) return none('no_events');

    const last = input.events[input.events.length - 1]!;
    if (last.connectionId !== connectionId || last.playerId !== input.playerId) {
      this.reset(input.playerId, connectionId);
      return none('connection_mismatch');
    }
    const contiguous = contiguousSuffix(input.events, this.config.maxSequenceGapMs);
    if (contiguous.length === 0) {
      this.reset(input.playerId, connectionId);
      return none('sequence_break');
    }
    if (contiguous.length < input.events.length) {
      this.reset(input.playerId, connectionId);
    }

    const evaluation = input.windows[input.windows.length - 1];
    if (!evaluation) return none('no_evaluation');
    if (evaluationIsStale(evaluation, last.receivedAtMonotonicMs, input.nowMonotonicMs, this.config, this.detector)) {
      return none('stale_evaluation');
    }

    const series = extractIntervalSeries(contiguous, this.detector);
    const scoped: EnforcementInput = { ...input, events: contiguous };
    const observed = observeStatus(evaluation);
    const candidate = highConfidenceCandidate(evaluation, series, scoped, this.config, this.detector);
    const key = episodeMapKey(input.playerId, connectionId);
    const previous = this.episodes.get(key);

    if (!candidate.ok) {
      this.episodes.delete(key);
      return {
        action: observed,
        reason: candidate.reason,
        connectionId,
        episodeKey: '',
      };
    }

    const startedAt = previous && previous.connectionId === connectionId
      ? previous.startedAtMonotonicMs
      : contiguous[0]!.receivedAtMonotonicMs;
    const durationMs = last.receivedAtMonotonicMs - startedAt;
    const median = evaluation.server?.medianIntervalMs ?? evaluation.client?.medianIntervalMs ?? 0;
    if (previous && previous.medianIntervalMs > 0 && median > 0) {
      const drift = Math.abs(median - previous.medianIntervalMs) / previous.medianIntervalMs;
      if (drift > this.config.rhythmMedianTolerance) {
        this.episodes.set(key, freshEpisode(connectionId, last.receivedAtMonotonicMs, median, evaluation.atMonotonicMs));
        return { action: observed, reason: 'rhythm_changed', connectionId, episodeKey: '' };
      }
    }

    const consecutive = trailingSuspiciousWindows(input.windows);
    const episode: EpisodeState = {
      connectionId,
      startedAtMonotonicMs: previous?.connectionId === connectionId
        ? previous.startedAtMonotonicMs
        : contiguous[0]!.receivedAtMonotonicMs,
      lastEventAtMonotonicMs: last.receivedAtMonotonicMs,
      medianIntervalMs: median,
      consecutiveWindows: consecutive,
      lastEvaluationAtMonotonicMs: evaluation.atMonotonicMs,
      decided: previous?.decided === true,
    };
    this.episodes.set(key, episode);

    if (episode.decided) {
      return { action: 'none', reason: 'episode_already_decided', connectionId, episodeKey: episodeKey(input, episode) };
    }
    if (!this.config.enabled) {
      return { action: observed, reason: 'enforcement_disabled', connectionId, episodeKey: episodeKey(input, episode) };
    }
    if (durationMs < this.config.minSuspiciousDurationMs) {
      return { action: observed, reason: 'duration_short', connectionId, episodeKey: episodeKey(input, episode) };
    }
    if (episode.consecutiveWindows < this.config.consecutiveHighConfidenceWindows) {
      return { action: observed, reason: 'windows_short', connectionId, episodeKey: episodeKey(input, episode) };
    }

    const evidence = buildEvidence(evaluation, series, scoped, durationMs, episode.startedAtMonotonicMs);
    return {
      action: 'high_confidence',
      reason: 'high_confidence_pvp_rhythm',
      connectionId,
      episodeKey: episodeKey(scoped, episode),
      evidence,
    };
  }

  private reset(playerId: string, connectionId: string): void {
    this.episodes.delete(episodeMapKey(playerId, connectionId));
  }
}

export function highConfidenceCandidate(
  evaluation: WindowEvaluation,
  series: SeriesBundle,
  input: Pick<EnforcementInput, 'missingClientTelemetry' | 'invalidClientTelemetry' | 'events'>,
  config: AutoclickerEnforcementConfig = AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  detector: AutoclickerConfig = AUTOCLICKER_CONFIG,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (evaluation.status !== 'suspicious') return { ok: false, reason: 'not_suspicious' };
  if (input.missingClientTelemetry > 0 || series.missingClientTelemetry > 0) {
    return { ok: false, reason: 'missing_client_telemetry' };
  }
  if (input.invalidClientTelemetry > 0 || series.invalidClientTelemetry > 0) {
    return { ok: false, reason: 'invalid_client_telemetry' };
  }
  if (series.batchGroupsCount > 0) return { ok: false, reason: 'ambiguous_batch' };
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
  if (!client || !server) return { ok: false, reason: 'missing_series' };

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
  if (clientQuality !== 'good') return { ok: false, reason: 'client_quality' };
  if (serverQuality !== 'good') return { ok: false, reason: 'server_quality' };
  if (!seriesTight(client, config) || !seriesTight(server, config)) {
    return { ok: false, reason: 'metrics_loose' };
  }
  if (client.sampleCount < config.minIntervals || server.sampleCount < config.minIntervals) {
    return { ok: false, reason: 'too_few_intervals' };
  }
  if (!rhythmAgrees(client, server, config.rhythmMedianTolerance)) {
    return { ok: false, reason: 'rhythm_mismatch' };
  }
  return { ok: true };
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

function contiguousSuffix(
  events: readonly AutoclickerClickEvent[],
  maxGapMs: number,
): readonly AutoclickerClickEvent[] {
  if (events.length === 0) return events;
  let start = events.length - 1;
  for (let i = events.length - 1; i >= 1; i -= 1) {
    const gap = events[i]!.receivedAtMonotonicMs - events[i - 1]!.receivedAtMonotonicMs;
    if (!Number.isFinite(gap) || gap < 0 || gap > maxGapMs) break;
    start = i - 1;
  }
  return events.slice(start);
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

function trailingSuspiciousWindows(windows: readonly WindowEvaluation[]): number {
  let count = 0;
  for (let i = windows.length - 1; i >= 0; i -= 1) {
    if (windows[i]?.status === 'suspicious') count += 1;
    else break;
  }
  return count;
}

function observeStatus(evaluation: WindowEvaluation): EnforcementAction {
  if (evaluation.status === 'suspicious') return 'suspicious';
  if (evaluation.status === 'watch') return 'watch';
  return 'none';
}

function freshEpisode(
  connectionId: string,
  startedAtMonotonicMs: number,
  medianIntervalMs: number,
  evaluationAtMonotonicMs: number,
): EpisodeState {
  return {
    connectionId,
    startedAtMonotonicMs,
    lastEventAtMonotonicMs: startedAtMonotonicMs,
    medianIntervalMs,
    consecutiveWindows: 1,
    lastEvaluationAtMonotonicMs: evaluationAtMonotonicMs,
    decided: false,
  };
}

function episodeMapKey(playerId: string, connectionId: string): string {
  return `${playerId}\0${connectionId}`;
}

function episodeKey(input: EnforcementInput, episode: EpisodeState): string {
  return `${input.playerId}:${input.connectionId}:${episode.startedAtMonotonicMs}`;
}

function buildEvidence(
  evaluation: WindowEvaluation,
  series: SeriesBundle,
  input: EnforcementInput,
  durationMs: number,
  episodeStartedAtMonotonicMs: number,
): HighConfidenceEvidence {
  const clientIntervals = series.clientIntervals.filter((interval) => usableInterval(interval));
  const serverIntervals = series.serverIntervals.filter((interval) => usableInterval(interval));
  const client = computeIntervalStats(
    'clientReportedIntervals',
    clientIntervals,
    clientIntervals.reduce((sum, value) => sum + value, 0),
  ) ?? evaluation.client!;
  const server = computeIntervalStats(
    'serverIngressIntervals',
    serverIntervals,
    serverIntervals.reduce((sum, value) => sum + value, 0),
  ) ?? evaluation.server!;
  return {
    policyVersion: AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
    observationDurationMs: durationMs,
    validIntervalCount: Math.min(client.sampleCount, server.sampleCount),
    coefficientOfVariation: Math.max(client.coefficientOfVariation, server.coefficientOfVariation),
    madOverMedian: Math.max(client.madOverMedian, server.madOverMedian),
    repeatedIntervalRatio: Math.min(client.repeatedIntervalRatio, server.repeatedIntervalRatio),
    modeNeighborhoodRatio: Math.min(client.modeNeighborhoodRatio, server.modeNeighborhoodRatio),
    standardDeviationMs: Math.max(client.standardDeviationMs, server.standardDeviationMs),
    clientEvidenceQuality: qualityOf(client, {
      missing: series.missingClientTelemetry,
      invalid: series.invalidClientTelemetry,
      batches: series.batchGroupsCount,
      events: series.eventCount,
    }, 'client'),
    serverEvidenceQuality: qualityOf(server, {
      missing: 0,
      invalid: 0,
      batches: series.batchGroupsCount,
      events: series.eventCount,
    }, 'server'),
    score: evaluation.score,
    triggeredFeatures: evaluation.triggeredFeatures,
    episodeStartedAtMonotonicMs,
    decisionAtMonotonicMs: input.nowMonotonicMs,
  };
}
