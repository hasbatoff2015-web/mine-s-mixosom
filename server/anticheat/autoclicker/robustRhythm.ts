import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import { AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE, type AutoclickerEnforcementConfig } from './enforcementConfig';
import { median, usableInterval } from './intervalStats';
import type { IntervalStats } from './types';

/**
 * Observe-only robust rhythm features. They never grant a ban.
 * Old high-confidence gates stay the only sanction criteria until labeled
 * live series exist.
 */
export interface RobustRhythmSnapshot {
  readonly sampleCount: number;
  readonly iqrMs: number;
  readonly iqrOverMedian: number;
  /** Descriptive only. Not used by diagnosticRobustDecision or ban gates. */
  readonly trimmedStdevMs: number;
  readonly nearMedianShare: number;
  readonly longestNearMedianRun: number;
  readonly longestNearMedianRunRatio: number;
}

export interface DiagnosticRhythmDecision {
  readonly wouldConfirm: boolean;
  readonly reason: string;
  readonly client?: RobustRhythmSnapshot;
  readonly server?: RobustRhythmSnapshot;
}

function sortedCopy(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * q;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  if (low === high) return sorted[low]!;
  const weight = index - low;
  return sorted[low]! * (1 - weight) + sorted[high]! * weight;
}

export function robustRhythmSnapshot(
  intervals: readonly number[],
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): RobustRhythmSnapshot | undefined {
  const usable = intervals.filter((interval) => usableInterval(interval, config));
  if (usable.length === 0) return undefined;
  const mid = median(usable);
  const sorted = sortedCopy(usable);
  const iqrMs = quantile(sorted, 0.75) - quantile(sorted, 0.25);
  const trim = Math.floor(usable.length * 0.1);
  const trimmed = sorted.slice(trim, usable.length - trim);
  const trimmedMean = trimmed.reduce((sum, value) => sum + value, 0) / Math.max(1, trimmed.length);
  let trimmedVar = 0;
  for (const value of trimmed) {
    const delta = value - trimmedMean;
    trimmedVar += delta * delta;
  }
  const trimmedStdevMs = trimmed.length > 1 ? Math.sqrt(trimmedVar / (trimmed.length - 1)) : 0;
  let near = 0;
  let run = 0;
  let longest = 0;
  for (const value of usable) {
    if (Math.abs(value - mid) <= config.modeNeighborhoodMs) {
      near += 1;
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }
  return {
    sampleCount: usable.length,
    iqrMs,
    iqrOverMedian: mid > 0 ? iqrMs / mid : 0,
    trimmedStdevMs,
    nearMedianShare: near / usable.length,
    longestNearMedianRun: longest,
    longestNearMedianRunRatio: longest / usable.length,
  };
}

function robustTight(snapshot: RobustRhythmSnapshot | undefined, stats: IntervalStats | undefined, config: AutoclickerEnforcementConfig): boolean {
  if (!snapshot || !stats) return false;
  return stats.sampleCount >= config.minIntervals
    && stats.madOverMedian <= config.highConfidenceMadRatio
    && stats.modeNeighborhoodRatio >= config.highConfidenceModeRatio
    && stats.standardDeviationMs <= config.highConfidenceStdevMs
    && snapshot.iqrOverMedian <= config.rhythmMedianTolerance
    && snapshot.nearMedianShare >= config.highConfidenceModeRatio;
}

/**
 * Diagnostic alternative: keep robust spread, mode, MAD, stdev, coverage and
 * duration, and do not require the tail-sensitive CV / ±4 ms repeated gates.
 * This is not a sanction rule.
 */
export function diagnosticRobustDecision(input: {
  readonly clientIntervals: readonly number[];
  readonly serverIntervals: readonly number[];
  readonly client?: IntervalStats;
  readonly server?: IntervalStats;
  readonly durationMs: number;
  readonly serverCoverage: number;
  readonly rhythmAgreement: number | null;
  readonly config: AutoclickerEnforcementConfig;
}): DiagnosticRhythmDecision {
  const client = robustRhythmSnapshot(input.clientIntervals);
  const server = robustRhythmSnapshot(input.serverIntervals);
  if (input.durationMs < input.config.minSuspiciousDurationMs) {
    return { wouldConfirm: false, reason: 'duration_short', client, server };
  }
  if (input.serverCoverage < AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE) {
    return { wouldConfirm: false, reason: 'server_ingress_quality_insufficient', client, server };
  }
  if (!robustTight(client, input.client, input.config) || !robustTight(server, input.server, input.config)) {
    return { wouldConfirm: false, reason: 'robust_metrics_not_tight', client, server };
  }
  if (input.rhythmAgreement == null || input.rhythmAgreement > input.config.rhythmMedianTolerance) {
    return { wouldConfirm: false, reason: 'client_server_rhythm_mismatch', client, server };
  }
  return { wouldConfirm: true, reason: 'diagnostic_robust_rhythm', client, server };
}
