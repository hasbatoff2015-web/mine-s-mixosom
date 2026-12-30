import type { AutoclickerEnforcementConfig } from './enforcementConfig';
import { AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE } from './enforcementConfig';
import type { IntervalStats } from './types';

export type GateStatus = 'pass' | 'fail' | 'not_available';

export interface GateCheck {
  readonly name: string;
  readonly source: 'client' | 'server' | 'segment';
  readonly value: number | null;
  readonly threshold: number;
  readonly comparator: 'lte' | 'gte';
  readonly result: GateStatus;
}

export function checkGate(
  name: string,
  source: GateCheck['source'],
  value: number | null | undefined,
  threshold: number,
  comparator: GateCheck['comparator'],
): GateCheck {
  if (value == null || !Number.isFinite(value)) {
    return { name, source, value: null, threshold, comparator, result: 'not_available' };
  }
  const passed = comparator === 'lte' ? value <= threshold : value >= threshold;
  return { name, source, value, threshold, comparator, result: passed ? 'pass' : 'fail' };
}

export function metricGates(
  source: 'client' | 'server',
  stats: IntervalStats | undefined,
  config: AutoclickerEnforcementConfig,
): GateCheck[] {
  return [
    checkGate('cv', source, stats?.coefficientOfVariation, config.highConfidenceCv, 'lte'),
    checkGate('madRatio', source, stats?.madOverMedian, config.highConfidenceMadRatio, 'lte'),
    checkGate('repeated', source, stats?.repeatedIntervalRatio, config.highConfidenceRepeatedRatio, 'gte'),
    checkGate('mode', source, stats?.modeNeighborhoodRatio, config.highConfidenceModeRatio, 'gte'),
    checkGate('stdevMs', source, stats?.standardDeviationMs, config.highConfidenceStdevMs, 'lte'),
    checkGate('intervals', source, stats?.sampleCount, config.minIntervals, 'gte'),
  ];
}

export function segmentGates(input: {
  readonly durationMs: number;
  readonly serverCoverage: number;
  readonly consideredServerIntervals: number;
  readonly client?: IntervalStats;
  readonly server?: IntervalStats;
  readonly rhythmAgreement: number | null;
  readonly consecutiveWindows: number;
  readonly config: AutoclickerEnforcementConfig;
}): GateCheck[] {
  return [
    ...metricGates('client', input.client, input.config),
    ...metricGates('server', input.server, input.config),
    checkGate('durationMs', 'segment', input.durationMs, input.config.minSuspiciousDurationMs, 'gte'),
    checkGate('serverCoverage', 'segment', input.serverCoverage, AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE, 'gte'),
    checkGate('consideredServer', 'segment', input.consideredServerIntervals, input.config.minIntervals, 'gte'),
    checkGate('rhythm', 'segment', input.rhythmAgreement, input.config.rhythmMedianTolerance, 'lte'),
    checkGate('strictWindows', 'segment', input.consecutiveWindows, input.config.consecutiveHighConfidenceWindows, 'gte'),
  ];
}

export function failedGateNames(gates: readonly GateCheck[]): string[] {
  return gates.filter((gate) => gate.result === 'fail').map((gate) => `${gate.source}.${gate.name}`);
}
