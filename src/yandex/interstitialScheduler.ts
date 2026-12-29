import { INTERSTITIAL_INTERVAL_MS, PLAYING_FRAME_DELTA_CAP_MS } from '../../shared/playerLifecycle';

/**
 * Counts only continuous PLAYING intervals. Leaving PLAYING closes the interval.
 * A long frame gap after a hidden tab cannot become active play time.
 */
export class PlayingIntervalClock {
  private open = false;
  private lastAt = 0;

  sample(now: number, playing: boolean, maxDeltaMs = PLAYING_FRAME_DELTA_CAP_MS): number {
    if (!playing) {
      this.open = false;
      this.lastAt = now;
      return 0;
    }
    if (!this.open) {
      this.open = true;
      this.lastAt = now;
      return 0;
    }
    const raw = now - this.lastAt;
    this.lastAt = now;
    if (raw <= 0) return 0;
    return Math.min(raw, maxDeltaMs);
  }
}

export interface InterstitialEligibility {
  readonly playing: boolean;
  readonly combatTagged: boolean;
  readonly dead: boolean;
  readonly respawning: boolean;
  readonly loading: boolean;
  readonly adOpen: boolean;
  readonly critical: boolean;
  readonly afk: boolean;
  readonly offerOpen?: boolean;
}

/**
 * One pending interstitial. Combat, ads and AFK delay the same request.
 * Failed shows use backoff and do not reset the successful-impression clock.
 */
export class InterstitialScheduler {
  activeMs = 0;
  pending = false;
  lastSuccessAt = 0;
  retryAt = 0;
  retryMs = 15_000;

  noteActive(deltaMs: number, eligibleClock: boolean): void {
    if (!eligibleClock || deltaMs <= 0) return;
    this.activeMs += deltaMs;
    if (this.activeMs >= INTERSTITIAL_INTERVAL_MS) this.pending = true;
  }

  canShow(now: number, eligibility: InterstitialEligibility): boolean {
    if (!this.pending) return false;
    if (now < this.retryAt) return false;
    if (!eligibility.playing) return false;
    if (eligibility.combatTagged || eligibility.dead || eligibility.respawning) return false;
    if (eligibility.loading || eligibility.adOpen || eligibility.critical || eligibility.afk) return false;
    if (eligibility.offerOpen) return false;
    return true;
  }

  markShown(now: number): void {
    this.pending = false;
    this.activeMs = 0;
    this.lastSuccessAt = now;
    this.retryAt = 0;
    this.retryMs = 15_000;
  }

  markRewardedClosed(now: number): void {
    this.pending = false;
    this.activeMs = 0;
    this.lastSuccessAt = now;
    this.retryAt = 0;
    this.retryMs = 15_000;
  }

  markFailed(now: number): void {
    this.pending = true;
    this.retryAt = now + this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, 120_000);
  }
}
