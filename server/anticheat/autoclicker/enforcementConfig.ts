/**
 * High-confidence AutoClicker enforcement. Detection thresholds in config.ts
 * stay preliminary and observe-only. These gates are stricter and default off
 * until they are calibrated on real PvP traces.
 *
 * Metric notes from the current detector fixtures:
 * - flat 50 ms: CV 0, MAD/median 0, repeated ratio 1
 * - ±1.5 ms alternating jitter: CV ≈ 0.03, MAD/median ≈ 0.03, repeated ratio 1
 * - ±4 ms jitter: CV ≈ 0.08, already at the observe-only suspicious CV
 * - irregular human / high-CPS jitter fixtures sit well above these gates
 * Server ingress still needs a clean series: network jitter raises CV, so a
 * noisy server rhythm cannot confirm a ban.
 */
export const AUTOCLICKER_ENFORCEMENT_POLICY_VERSION = 'autoclicker-enforcement-v1';

/** High-confidence sanctions require this share of usable server intervals. Not ENV-tunable. */
export const AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE = 0.90;

export const AUTOCLICKER_EVIDENCE_FORMAT = 'autoclicker-high-confidence-v2';

export const AUTOCLICKER_BAN_REASON = 'AutoClicker — deterministic PvP click pattern';

export const AUTOCLICKER_SYSTEM_ACTOR = 'system:autoclicker';

export const AUTOCLICKER_ENFORCEMENT_DEFAULTS = {
  enabled: false,
  banDurationMs: 1_800_000,
  minSuspiciousDurationMs: 7_000,
  minIntervals: 48,
  highConfidenceCv: 0.035,
  highConfidenceMadRatio: 0.04,
  highConfidenceRepeatedRatio: 0.90,
  highConfidenceModeRatio: 0.88,
  highConfidenceStdevMs: 3.5,
  rhythmMedianTolerance: 0.12,
  consecutiveHighConfidenceWindows: 3,
  maxEvaluationAgeMs: 1_500,
  maxSequenceGapMs: 1_500,
} as const;

export interface AutoclickerEnforcementConfig {
  readonly enabled: boolean;
  readonly banDurationMs: number;
  readonly minSuspiciousDurationMs: number;
  readonly minIntervals: number;
  readonly highConfidenceCv: number;
  readonly highConfidenceMadRatio: number;
  readonly highConfidenceRepeatedRatio: number;
  readonly highConfidenceModeRatio: number;
  readonly highConfidenceStdevMs: number;
  readonly rhythmMedianTolerance: number;
  readonly consecutiveHighConfidenceWindows: number;
  readonly maxEvaluationAgeMs: number;
  readonly maxSequenceGapMs: number;
}

export function assertAutoclickerEnforcementConfig(
  config: AutoclickerEnforcementConfig,
): AutoclickerEnforcementConfig {
  if (typeof config.enabled !== 'boolean') {
    throw new Error('autoclicker enforcement enabled must be a boolean');
  }
  assertInt(config.banDurationMs, 'banDurationMs', 60_000, 86_400_000);
  assertInt(config.minSuspiciousDurationMs, 'minSuspiciousDurationMs', 7_000, 120_000);
  assertInt(config.minIntervals, 'minIntervals', 48, 240);
  assertRatio(config.highConfidenceCv, 'highConfidenceCv', 0.001, 0.035);
  assertRatio(config.highConfidenceMadRatio, 'highConfidenceMadRatio', 0.001, 0.04);
  assertRatio(config.highConfidenceRepeatedRatio, 'highConfidenceRepeatedRatio', 0.90, 1);
  assertRatio(config.highConfidenceModeRatio, 'highConfidenceModeRatio', 0.88, 1);
  assertRatio(config.highConfidenceStdevMs, 'highConfidenceStdevMs', 0.1, 3.5);
  assertRatio(config.rhythmMedianTolerance, 'rhythmMedianTolerance', 0.01, 0.12);
  assertInt(config.consecutiveHighConfidenceWindows, 'consecutiveHighConfidenceWindows', 3, 12);
  assertInt(config.maxEvaluationAgeMs, 'maxEvaluationAgeMs', 200, 1_500);
  assertInt(config.maxSequenceGapMs, 'maxSequenceGapMs', 200, 1_500);
  return config;
}

export function loadAutoclickerEnforcementConfig(
  env: NodeJS.ProcessEnv = process.env,
): AutoclickerEnforcementConfig {
  const enabled = parseEnabled(env.FC_AUTOCLICKER_ENFORCEMENT);
  return assertAutoclickerEnforcementConfig({
    enabled,
    banDurationMs: parseIntEnv(env, 'FC_AUTOCLICKER_BAN_DURATION_MS', AUTOCLICKER_ENFORCEMENT_DEFAULTS.banDurationMs),
    minSuspiciousDurationMs: parseIntEnv(
      env,
      'FC_AUTOCLICKER_MIN_SUSPICIOUS_DURATION_MS',
      AUTOCLICKER_ENFORCEMENT_DEFAULTS.minSuspiciousDurationMs,
    ),
    minIntervals: parseIntEnv(env, 'FC_AUTOCLICKER_ENFORCEMENT_MIN_INTERVALS', AUTOCLICKER_ENFORCEMENT_DEFAULTS.minIntervals),
    highConfidenceCv: parseFloatEnv(env, 'FC_AUTOCLICKER_HIGH_CV', AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceCv),
    highConfidenceMadRatio: parseFloatEnv(env, 'FC_AUTOCLICKER_HIGH_MAD', AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceMadRatio),
    highConfidenceRepeatedRatio: parseFloatEnv(
      env,
      'FC_AUTOCLICKER_HIGH_REPEATED',
      AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceRepeatedRatio,
    ),
    highConfidenceModeRatio: parseFloatEnv(env, 'FC_AUTOCLICKER_HIGH_MODE', AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceModeRatio),
    highConfidenceStdevMs: parseFloatEnv(env, 'FC_AUTOCLICKER_HIGH_STDEV_MS', AUTOCLICKER_ENFORCEMENT_DEFAULTS.highConfidenceStdevMs),
    rhythmMedianTolerance: parseFloatEnv(
      env,
      'FC_AUTOCLICKER_RHYTHM_TOLERANCE',
      AUTOCLICKER_ENFORCEMENT_DEFAULTS.rhythmMedianTolerance,
    ),
    consecutiveHighConfidenceWindows: parseIntEnv(
      env,
      'FC_AUTOCLICKER_HIGH_WINDOWS',
      AUTOCLICKER_ENFORCEMENT_DEFAULTS.consecutiveHighConfidenceWindows,
    ),
    maxEvaluationAgeMs: parseIntEnv(env, 'FC_AUTOCLICKER_MAX_EVAL_AGE_MS', AUTOCLICKER_ENFORCEMENT_DEFAULTS.maxEvaluationAgeMs),
    maxSequenceGapMs: parseIntEnv(env, 'FC_AUTOCLICKER_MAX_SEQUENCE_GAP_MS', AUTOCLICKER_ENFORCEMENT_DEFAULTS.maxSequenceGapMs),
  });
}

function parseEnabled(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === '' || raw.trim() === '0' || raw.trim() === 'false') return false;
  if (raw.trim() === '1' || raw.trim() === 'true') return true;
  throw new Error('FC_AUTOCLICKER_ENFORCEMENT must be 0, 1, false, or true.');
}

function parseIntEnv(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (!/^[0-9]+$/.test(raw.trim())) throw new Error(`${key} must be an integer.`);
  return Number(raw.trim());
}

function parseFloatEnv(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) throw new Error(`${key} must be a finite number.`);
  return value;
}

function assertInt(value: number, field: string, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`autoclicker enforcement ${field} must be an integer from ${min} to ${max}`);
  }
}

function assertRatio(value: number, field: string, min: number, max: number): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`autoclicker enforcement ${field} must be a finite number from ${min} to ${max}`);
  }
}
