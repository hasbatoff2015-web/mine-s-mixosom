/**
 * Canonical combat/mining arm swing animation state machine.
 * Shared by first-person viewmodel and third-person humanoid animator.
 * Node-safe: no Three.js / DOM dependencies.
 *
 * Inspired by Minecraft Java Edition 1.8.9 (`armSwingAnimationEnd = 6` ticks = 0.30s):
 * - Re-triggering past the halfway point (`progress >= 0.5`) smoothly chains a new
 *   stroke with a short continuity blend so there is no jarring jump back to zero.
 * - Clicks during the active downstroke (`progress < 0.5`) never freeze or reset the
 *   arm at the start; instead a 1-deep flag queues the follow-up stroke right at 0.5.
 * - Purely visual: never throttles or gates actual attack registration / CPS.
 */

export const FIRST_PERSON_SWING_DURATION = 0.30;
export const THIRD_PERSON_SWING_DURATION = 0.32;
export const SWING_RETRIGGER_PROGRESS = 0.5;
export const SWING_CONTINUITY_BLEND_SECONDS = 0.045;

export interface SwingSample {
  readonly active: boolean;
  readonly progress: number;
  readonly arc: number;
  readonly dip: number;
}

export type SwingTriggerOutcome = 'started' | 'chained' | 'queued';

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function rawSwingArc(progress: number): number {
  return Math.sin(Math.sqrt(clamp01(progress)) * Math.PI);
}

function rawSwingDip(progress: number): number {
  return Math.sin(clamp01(progress) * Math.PI * 2);
}

export class SwingAnimationState {
  private active = false;
  private elapsed = 0;
  private queued = false;
  private blendFromArc = 0;
  private blendFromDip = 0;
  private blendRemaining = 0;
  private miningPhase = 0;
  private completedStrokes = 0;

  constructor(readonly durationSeconds: number) {}

  get isSwinging(): boolean {
    return this.active;
  }

  get progress(): number {
    if (!this.active) return 1;
    return clamp01(this.elapsed / this.durationSeconds);
  }

  get strokeCount(): number {
    return this.completedStrokes;
  }

  reset(): void {
    this.active = false;
    this.elapsed = this.durationSeconds;
    this.queued = false;
    this.blendFromArc = 0;
    this.blendFromDip = 0;
    this.blendRemaining = 0;
    this.miningPhase = 0;
  }

  trigger(): SwingTriggerOutcome {
    if (!this.active) {
      this.active = true;
      this.elapsed = 0;
      this.queued = false;
      this.blendRemaining = 0;
      this.completedStrokes += 1;
      return 'started';
    }
    const progress = clamp01(this.elapsed / this.durationSeconds);
    if (progress >= SWING_RETRIGGER_PROGRESS) {
      this.startChainedStroke(0);
      return 'chained';
    }
    this.queued = true;
    return 'queued';
  }

  advance(deltaSeconds: number, mining: boolean, miningRate: number): SwingSample {
    const delta = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
    this.miningPhase = (this.miningPhase + delta * miningRate) % 1;

    if (this.active) {
      this.elapsed += delta;
      if (this.blendRemaining > 0) {
        this.blendRemaining = Math.max(0, this.blendRemaining - delta);
      }
      const retriggerAt = this.durationSeconds * SWING_RETRIGGER_PROGRESS;
      if (this.queued && this.elapsed >= retriggerAt) {
        const overflow = Math.min(this.elapsed - retriggerAt, retriggerAt * 0.9);
        this.startChainedStroke(overflow);
      }
      if (this.elapsed >= this.durationSeconds) {
        this.active = false;
        this.elapsed = this.durationSeconds;
        this.queued = false;
        this.blendRemaining = 0;
      }
    }

    if (this.active) {
      const progress = clamp01(this.elapsed / this.durationSeconds);
      const rawArc = rawSwingArc(progress);
      const rawDip = rawSwingDip(progress);
      if (this.blendRemaining > 0) {
        const weight = this.blendRemaining / SWING_CONTINUITY_BLEND_SECONDS;
        const ease = weight * weight;
        return {
          active: true,
          progress,
          arc: rawArc + (this.blendFromArc - rawArc) * ease,
          dip: rawDip + (this.blendFromDip - rawDip) * ease,
        };
      }
      return { active: true, progress, arc: rawArc, dip: rawDip };
    }

    if (mining) {
      const progress = this.miningPhase;
      return {
        active: true,
        progress,
        arc: rawSwingArc(progress),
        dip: rawSwingDip(progress),
      };
    }

    return { active: false, progress: 1, arc: 0, dip: 0 };
  }

  private startChainedStroke(initialElapsed: number): void {
    const currentProgress = clamp01(this.elapsed / this.durationSeconds);
    let currentArc = rawSwingArc(currentProgress);
    let currentDip = rawSwingDip(currentProgress);
    if (this.blendRemaining > 0) {
      const weight = this.blendRemaining / SWING_CONTINUITY_BLEND_SECONDS;
      const ease = weight * weight;
      currentArc += (this.blendFromArc - currentArc) * ease;
      currentDip += (this.blendFromDip - currentDip) * ease;
    }
    this.blendFromArc = currentArc;
    this.blendFromDip = currentDip;
    this.blendRemaining = SWING_CONTINUITY_BLEND_SECONDS;
    this.elapsed = Math.max(0, initialElapsed);
    this.active = true;
    this.queued = false;
    this.completedStrokes += 1;
  }
}
