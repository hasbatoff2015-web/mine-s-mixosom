import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import { computeIntervalStats, roundMetric } from './intervalStats';
import type {
  AutoclickerClickEvent,
  AutoclickerStatus,
  EvidenceQuality,
  IntervalStats,
  WindowEvaluation,
} from './types';

export interface SeriesBundle {
  readonly clientIntervals: readonly number[];
  readonly serverIntervals: readonly number[];
  readonly clientDurationMs: number;
  readonly serverDurationMs: number;
  readonly batchGroupsCount: number;
  readonly missingClientTelemetry: number;
  readonly invalidClientTelemetry: number;
  readonly eventCount: number;
  readonly excludedClientIntervals: number;
  readonly excludedServerIntervals: number;
}

export type ClientTelemetryState = 'ok' | 'missing' | 'invalid';

export function clientTelemetryOf(event: AutoclickerClickEvent): ClientTelemetryState {
  if (event.clientTelemetry === 'invalid') return 'invalid';
  if (event.clientTelemetry === 'missing') return 'missing';
  const clientAt = event.clientClickAtMs;
  if (clientAt === undefined) return 'missing';
  if (!Number.isFinite(clientAt) || clientAt < 0) return 'invalid';
  return 'ok';
}

export function batchFlagsOf(events: readonly AutoclickerClickEvent[]): boolean[] {
  const batchFlags = events.map((event) => event.batch);
  const groups: AutoclickerClickEvent[][] = [];
  for (const event of events) {
    const group = groups[groups.length - 1];
    if (group && group[0]!.commandSeq === event.commandSeq) group.push(event);
    else groups.push([event]);
  }
  let cursor = 0;
  for (const group of groups) {
    if (group.length > 1) {
      for (let offset = 0; offset < group.length; offset += 1) batchFlags[cursor + offset] = true;
    }
    cursor += group.length;
  }
  return batchFlags;
}

export function contiguousSuffix(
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

/**
 * Trailing clean events after the last gap, missing/invalid client stamp, or
 * batch group. Older clean runs are not stitched across untrusted data.
 */
export function trailingCleanEvents(
  events: readonly AutoclickerClickEvent[],
  maxGapMs: number,
): readonly AutoclickerClickEvent[] {
  const suffix = contiguousSuffix(events, maxGapMs);
  if (suffix.length === 0) return suffix;
  const flags = batchFlagsOf(suffix);
  let start = suffix.length;
  for (let i = suffix.length - 1; i >= 0; i -= 1) {
    if (flags[i] || clientTelemetryOf(suffix[i]!) !== 'ok') break;
    if (i < suffix.length - 1) {
      const gap = suffix[i + 1]!.receivedAtMonotonicMs - suffix[i]!.receivedAtMonotonicMs;
      if (!Number.isFinite(gap) || gap < 0 || gap > maxGapMs) break;
    }
    start = i;
  }
  return suffix.slice(start);
}

/**
 * Latest rolling slice of a clean run. Keeps enough events for the duration
 * and interval floors without scoring the whole session history.
 */
export function rollingAnalyzedSegment(
  cleanEvents: readonly AutoclickerClickEvent[],
  minDurationMs: number,
  minEvents: number,
): readonly AutoclickerClickEvent[] {
  if (cleanEvents.length === 0) return cleanEvents;
  const lastAt = cleanEvents[cleanEvents.length - 1]!.receivedAtMonotonicMs;
  let start = cleanEvents.length - 1;
  while (start > 0) {
    const durationMs = lastAt - cleanEvents[start]!.receivedAtMonotonicMs;
    const count = cleanEvents.length - start;
    if (durationMs >= minDurationMs && count >= minEvents) break;
    start -= 1;
  }
  return cleanEvents.slice(start);
}

/**
 * Group events by commandSeq. Multi-attack groups are batches: their server
 * ingress gaps are not physical click intervals. Neighbour intervals that
 * touch a batch are also dropped so packet edges cannot invent a short/long gap.
 * Client intervals that touch a batch are dropped for the same reason.
 */
export function extractIntervalSeries(
  events: readonly AutoclickerClickEvent[],
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): SeriesBundle {
  const clientIntervals: number[] = [];
  const serverIntervals: number[] = [];
  let missingClientTelemetry = 0;
  let invalidClientTelemetry = 0;
  let lastClient: number | undefined;
  let batchGroupsCount = 0;
  let excludedClientIntervals = 0;
  let excludedServerIntervals = 0;

  const groups: AutoclickerClickEvent[][] = [];
  const batchFlags = batchFlagsOf(events);
  for (const event of events) {
    const group = groups[groups.length - 1];
    if (group && group[0]!.commandSeq === event.commandSeq) group.push(event);
    else groups.push([event]);
  }
  for (const group of groups) {
    if (group.length > 1) batchGroupsCount += 1;
  }

  for (let i = 0; i < events.length; i += 1) {
    const event = events[i]!;
    const clientAt = event.clientClickAtMs;
    const telemetry = clientTelemetryOf(event);
    const batched = batchFlags[i] === true;
    if (telemetry === 'missing') {
      missingClientTelemetry += 1;
      if (lastClient !== undefined) excludedClientIntervals += 1;
      lastClient = undefined;
    } else if (telemetry === 'invalid') {
      invalidClientTelemetry += 1;
      if (lastClient !== undefined) excludedClientIntervals += 1;
      lastClient = undefined;
    } else if (batched) {
      if (lastClient !== undefined) excludedClientIntervals += 1;
      lastClient = undefined;
    } else if (lastClient === undefined) {
      lastClient = clientAt;
    } else {
      const delta = clientAt! - lastClient;
      if (delta < 0 || delta > config.maxClientJumpMs) {
        invalidClientTelemetry += 1;
        excludedClientIntervals += 1;
        lastClient = clientAt;
      } else {
        clientIntervals.push(delta);
        lastClient = clientAt;
      }
    }

    if (i === 0) continue;
    if (batchFlags[i - 1] || batchFlags[i]) {
      excludedServerIntervals += 1;
      continue;
    }
    serverIntervals.push(event.receivedAtMonotonicMs - events[i - 1]!.receivedAtMonotonicMs);
  }

  const first = events[0];
  const last = events[events.length - 1];
  const serverDurationMs = first && last ? Math.max(0, last.receivedAtMonotonicMs - first.receivedAtMonotonicMs) : 0;
  const clientTimes = events
    .map((event) => event.clientClickAtMs)
    .filter((value): value is number => value !== undefined);
  const clientDurationMs = clientTimes.length >= 2
    ? Math.max(0, clientTimes[clientTimes.length - 1]! - clientTimes[0]!)
    : 0;

  return {
    clientIntervals,
    serverIntervals,
    clientDurationMs,
    serverDurationMs,
    batchGroupsCount,
    missingClientTelemetry,
    invalidClientTelemetry,
    eventCount: events.length,
    excludedClientIntervals,
    excludedServerIntervals,
  };
}

export function qualityOf(
  stats: IntervalStats | undefined,
  extras: { missing: number; invalid: number; batches: number; events: number },
  source: 'client' | 'server',
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): EvidenceQuality {
  if (!stats || stats.sampleCount < config.minIntervals || stats.durationMs < config.minDurationMs) {
    return stats && stats.sampleCount > 0 ? 'poor' : 'none';
  }
  if (source === 'client') {
    const bad = extras.missing + extras.invalid;
    if (extras.events > 0 && bad / extras.events > 0.35) return 'poor';
    if (bad > 0) return 'fair';
    return 'good';
  }
  if (extras.batches > 0 && stats.sampleCount < config.minIntervals + 4) return 'fair';
  if (extras.batches > 2) return 'fair';
  return 'good';
}

function featureScore(stats: IntervalStats, config: AutoclickerConfig): { score: number; features: string[] } {
  const features: string[] = [];
  let score = 0;
  if (stats.coefficientOfVariation <= config.suspiciousCv) {
    score += 22;
    features.push('low_cv');
  } else if (stats.coefficientOfVariation <= config.watchCv) {
    score += 10;
    features.push('moderate_cv');
  }
  if (stats.madOverMedian <= config.suspiciousMadRatio) {
    score += 18;
    features.push('low_mad_ratio');
  } else if (stats.madOverMedian <= config.watchMadRatio) {
    score += 8;
    features.push('moderate_mad_ratio');
  }
  if (stats.repeatedIntervalRatio >= config.suspiciousRepeatedRatio) {
    score += 18;
    features.push('repeated_intervals');
  } else if (stats.repeatedIntervalRatio >= config.watchRepeatedRatio) {
    score += 8;
    features.push('some_repeated_intervals');
  }
  if (stats.modeNeighborhoodRatio >= config.suspiciousModeRatio) {
    score += 16;
    features.push('modal_rhythm');
  } else if (stats.modeNeighborhoodRatio >= config.watchModeRatio) {
    score += 7;
    features.push('partial_modal_rhythm');
  }
  if (stats.standardDeviationMs <= 6) {
    score += 10;
    features.push('tight_spread');
  }
  return { score, features };
}

function similarRhythm(client: IntervalStats, server: IntervalStats): boolean {
  if (client.medianIntervalMs <= 0 || server.medianIntervalMs <= 0) return false;
  const ratio = Math.abs(client.medianIntervalMs - server.medianIntervalMs) / client.medianIntervalMs;
  return ratio <= 0.25 && server.coefficientOfVariation <= 0.18;
}

export function evaluateWindow(
  series: SeriesBundle,
  previous: readonly WindowEvaluation[],
  nowMonotonicMs: number,
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): WindowEvaluation {
  const clientWindow = series.clientIntervals.slice(-config.windowIntervals);
  const serverWindow = series.serverIntervals.slice(-config.windowIntervals);
  const client = computeIntervalStats(
    'clientReportedIntervals',
    clientWindow,
    clientWindow.reduce((sum, value) => sum + value, 0),
    config,
  );
  const server = computeIntervalStats(
    'serverIngressIntervals',
    serverWindow,
    serverWindow.reduce((sum, value) => sum + value, 0),
    config,
  );
  const clientQuality = qualityOf(client, {
    missing: series.missingClientTelemetry,
    invalid: series.invalidClientTelemetry,
    batches: series.batchGroupsCount,
    events: series.eventCount,
  }, 'client', config);
  const serverQuality = qualityOf(server, {
    missing: 0,
    invalid: 0,
    batches: series.batchGroupsCount,
    events: series.eventCount,
  }, 'server', config);

  const enoughClient = !!client && client.sampleCount >= config.minIntervals && client.durationMs >= config.minDurationMs;
  const enoughServer = !!server && server.sampleCount >= config.minIntervals && server.durationMs >= config.minDurationMs;
  if (!enoughClient && !enoughServer) {
    return {
      atMonotonicMs: nowMonotonicMs,
      score: 0,
      status: 'observing',
      client,
      server,
      triggeredFeatures: ['insufficient_samples'],
    };
  }

  const features: string[] = [];
  let score = 0;
  if (enoughClient && client && clientQuality !== 'poor' && clientQuality !== 'none') {
    const clientScore = featureScore(client, config);
    const weight = clientQuality === 'good' ? 0.7 : 0.45;
    score += clientScore.score * weight;
    features.push(...clientScore.features.map((feature) => `client:${feature}`));
  } else if (clientQuality === 'poor' || clientQuality === 'none') {
    features.push('client_telemetry_weak');
  }

  if (enoughServer && server && serverQuality !== 'none') {
    const serverScore = featureScore(server, config);
    const weight = serverQuality === 'good' ? 0.55 : 0.3;
    score += serverScore.score * weight;
    features.push(...serverScore.features.map((feature) => `server:${feature}`));
  } else {
    features.push('server_intervals_weak');
  }

  if (enoughClient && enoughServer && client && server && similarRhythm(client, server)) {
    score += 12;
    features.push('client_server_rhythm_match');
  }

  // CPS is recorded as context and never added to the score.
  if (client) features.push(`cps_context:${roundMetric(client.cps, 2)}`);

  if (clientQuality === 'poor' && serverQuality !== 'good') {
    score *= 0.55;
    features.push('low_confidence');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const priorSuspicious = previous.filter((window) => window.score >= config.suspiciousScore).length;
  const consecutive = trailingSuspicious(previous, config) + (score >= config.suspiciousScore ? 1 : 0);
  let status: AutoclickerStatus = 'observing';
  if (consecutive >= config.consecutiveSuspiciousWindows && score >= config.suspiciousScore) {
    status = 'suspicious';
    features.push('sustained_windows');
  } else if (score >= config.watchScore || priorSuspicious > 0) {
    status = 'watch';
  }

  return {
    atMonotonicMs: nowMonotonicMs,
    score,
    status,
    client,
    server,
    triggeredFeatures: features,
  };
}

function trailingSuspicious(previous: readonly WindowEvaluation[], config: AutoclickerConfig): number {
  let count = 0;
  for (let i = previous.length - 1; i >= 0; i -= 1) {
    if ((previous[i]?.score ?? 0) >= config.suspiciousScore) count += 1;
    else break;
  }
  return count;
}
