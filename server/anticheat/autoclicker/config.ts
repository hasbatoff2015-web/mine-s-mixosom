/**
 * Preliminary AutoClicker thresholds. Recalibrate on real PvP traces before
 * treating any score as operational policy. CPS is context only.
 */
export const AUTOCLICKER_CONFIG = {
  /** Ring buffer of recent PvP attempts per player+connection. */
  maxEventsPerSession: 256,
  /** Hard cap on live sessions kept in memory. */
  maxSessions: 256,
  /** Hard cap on stored cases (watch/suspicious). */
  maxCases: 128,
  /** Seen actionSeq values retained per session to prevent double registration. */
  maxSeenActionSeq: 256,

  /** Minimum usable intervals before a window can leave `observing`. */
  minIntervals: 20,
  /** Minimum observation span. Short bursts never open a case. */
  minDurationMs: 2_000,
  /** Sliding window length in usable intervals. 40×50 ms ≈ 2 s at 20 CPS. */
  windowIntervals: 40,
  /** New intervals required between successive window evaluations. */
  windowStepIntervals: 8,
  /** Consecutive windows that must stay suspicious. */
  consecutiveSuspiciousWindows: 3,
  /** Recent window evaluations kept for the admin timeline. */
  maxWindowHistory: 12,

  /** Ignore intervals shorter than this: they are usually batch/clock artefacts. */
  minIntervalMs: 8,
  /** Ignore intervals longer than this: the player paused, not a rhythm sample. */
  maxIntervalMs: 1_500,
  /** Client timestamps farther ahead than this vs previous are treated as invalid. */
  maxClientJumpMs: 5_000,

  /** Intervals this close to the median count as repeated. Preliminary. */
  repeatedEpsilonMs: 4,
  /** Histogram / mode bin width. Preliminary. */
  modeBinMs: 2,
  /** Neighbourhood around the modal bin. Preliminary. */
  modeNeighborhoodMs: 6,

  /** CV below this is mechanically regular. Preliminary. */
  suspiciousCv: 0.08,
  /** CV below this is a weaker watch signal. Preliminary. */
  watchCv: 0.14,
  /** MAD/median below this is mechanically regular. Preliminary. */
  suspiciousMadRatio: 0.08,
  watchMadRatio: 0.14,
  /** Share of near-identical intervals. Preliminary. */
  suspiciousRepeatedRatio: 0.72,
  watchRepeatedRatio: 0.55,
  /** Share of intervals near the modal value. Preliminary. */
  suspiciousModeRatio: 0.70,
  watchModeRatio: 0.52,

  watchScore: 45,
  suspiciousScore: 70,

  /** Persist aggregates at most this often per case. Never per click. */
  persistMinIntervalMs: 2_000,
  /** Compact interval tail stored as evidence. */
  evidenceIntervalTail: 32,
  histogramBins: 16,
} as const;

export type AutoclickerConfig = typeof AUTOCLICKER_CONFIG;
