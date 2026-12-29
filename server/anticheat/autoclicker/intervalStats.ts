import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import type { IntervalSource, IntervalStats } from './types';

export function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

export function standardDeviation(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  let sum = 0;
  for (const value of values) {
    const delta = value - avg;
    sum += delta * delta;
  }
  return Math.sqrt(sum / (values.length - 1));
}

export function medianAbsoluteDeviation(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const mid = median(values);
  return median(values.map((value) => Math.abs(value - mid)));
}

export function usableInterval(intervalMs: number, config: AutoclickerConfig = AUTOCLICKER_CONFIG): boolean {
  return Number.isFinite(intervalMs)
    && intervalMs >= config.minIntervalMs
    && intervalMs <= config.maxIntervalMs;
}

export function modeNeighborhoodRatio(
  values: readonly number[],
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): number {
  if (values.length === 0) return 0;
  const counts = new Map<number, number>();
  for (const value of values) {
    const bin = Math.round(value / config.modeBinMs) * config.modeBinMs;
    counts.set(bin, (counts.get(bin) ?? 0) + 1);
  }
  let mode = 0;
  let best = -1;
  for (const [bin, count] of counts) {
    if (count > best) {
      best = count;
      mode = bin;
    }
  }
  let hits = 0;
  for (const value of values) {
    if (Math.abs(value - mode) <= config.modeNeighborhoodMs) hits += 1;
  }
  return hits / values.length;
}

export function repeatedIntervalRatio(
  values: readonly number[],
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): number {
  if (values.length === 0) return 0;
  const mid = median(values);
  let hits = 0;
  for (const value of values) {
    if (Math.abs(value - mid) <= config.repeatedEpsilonMs) hits += 1;
  }
  return hits / values.length;
}

export function histogram(
  values: readonly number[],
  bins: number = AUTOCLICKER_CONFIG.histogramBins,
): Array<{ binMs: number; count: number }> {
  if (values.length === 0 || bins <= 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = Math.max(1, (max - min) / bins);
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of values) {
    const index = Math.min(bins - 1, Math.floor((value - min) / width));
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts.map((count, index) => ({
    binMs: Math.round((min + (index + 0.5) * width) * 10) / 10,
    count,
  }));
}

export function computeIntervalStats(
  source: IntervalSource,
  intervals: readonly number[],
  durationMs: number,
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): IntervalStats | undefined {
  const usable = intervals.filter((interval) => usableInterval(interval, config));
  if (usable.length === 0) return undefined;
  const avg = mean(usable);
  const mid = median(usable);
  const sd = standardDeviation(usable);
  const mad = medianAbsoluteDeviation(usable);
  const span = Math.max(durationMs, usable.reduce((sum, value) => sum + value, 0));
  return {
    source,
    sampleCount: usable.length,
    durationMs: span,
    cps: span > 0 ? (usable.length / span) * 1000 : 0,
    meanIntervalMs: avg,
    medianIntervalMs: mid,
    standardDeviationMs: sd,
    coefficientOfVariation: avg > 0 ? sd / avg : 0,
    madMs: mad,
    madOverMedian: mid > 0 ? mad / mid : 0,
    modeNeighborhoodRatio: modeNeighborhoodRatio(usable, config),
    repeatedIntervalRatio: repeatedIntervalRatio(usable, config),
  };
}

export function roundMetric(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
