import { describe, expect, it, vi } from 'vitest';
import {
  FIRST_PERSON_SWING_DURATION,
  SWING_RETRIGGER_PROGRESS,
  SwingAnimationState,
  THIRD_PERSON_SWING_DURATION,
} from '../src/rendering/swingAnimation';
import { PlayerVisualAnimator } from '../src/rendering/player/PlayerVisualAnimator';
import { MeleeClicks } from '../src/net/meleeClicks';
import { PvpDiagnosticsCollector } from '../src/net/pvpDiagnostics';

const IDLE_ANIM_STATE = {
  viewYaw: 0,
  viewPitch: 0,
  movementSpeed: 0,
  onGround: true,
  sneaking: false,
  sprinting: false,
  verticalVelocity: 0,
  mining: false,
  bowCharge: 0,
  swordBlocking: false,
  foodUseProgress: 0,
};

function simulateCps(cps: number, fps: number, durationSeconds = 1.2) {
  const swing = new SwingAnimationState(FIRST_PERSON_SWING_DURATION);
  const dt = 1 / fps;
  const clickInterval = 1 / cps;
  let nextClickAt = 0;
  let t = 0;
  let maxArc = 0;
  let peakCount = 0;
  let wasAbovePeak = false;
  let maxFrameJump = 0;
  let prevArc = 0;
  let clicks = 0;

  while (t < durationSeconds) {
    while (nextClickAt <= t + 1e-9) {
      swing.trigger();
      clicks += 1;
      nextClickAt += clickInterval;
    }
    const sample = swing.advance(dt, false, 3.15);
    if (sample.arc > maxArc) maxArc = sample.arc;
    const abovePeak = sample.arc >= 0.85;
    if (abovePeak && !wasAbovePeak) peakCount += 1;
    wasAbovePeak = abovePeak;
    if (t > dt) {
      const jump = Math.abs(sample.arc - prevArc);
      if (jump > maxFrameJump) maxFrameJump = jump;
    }
    prevArc = sample.arc;
    t += dt;
  }

  return { clicks, maxArc, peakCount, maxFrameJump, strokeCount: swing.strokeCount };
}

describe('Combat swing animation cadence & responsiveness (Stage 4)', () => {
  it('completes a full single swing smoothly without gating low CPS (1 and 2 CPS)', () => {
    for (const cps of [1, 2]) {
      const res = simulateCps(cps, 60, 1.35);
      expect(res.maxArc).toBeGreaterThan(0.97);
      expect(res.peakCount).toBe(res.clicks);
      expect(res.strokeCount).toBe(res.clicks);
    }
  });

  it('never freezes near the start of the swing at 5, 10, 15, and 20 CPS', () => {
    for (const cps of [5, 10, 15, 20]) {
      const res = simulateCps(cps, 60, 1.2);
      // Every high-CPS burst must complete multiple full-amplitude downstrokes instead of stalling at arc ~ 0.
      expect(res.maxArc).toBeGreaterThan(0.95);
      expect(res.peakCount).toBeGreaterThanOrEqual(5);
      // Continuity blend prevents hard single-frame drops back to 0 on re-trigger.
      expect(res.maxFrameJump).toBeLessThan(0.45);
    }
  });

  it('keeps swing motion smooth across low and high frame rates (12, 20, 30, 60, 120, 144 FPS)', () => {
    for (const fps of [12, 20, 30, 60, 120, 144]) {
      const res = simulateCps(15, fps, 1.2);
      expect(res.maxArc).toBeGreaterThan(0.85);
      expect(res.peakCount).toBeGreaterThanOrEqual(4);
    }
  });

  it('queues clicks during the first half of the stroke and chains seamlessly at halfway', () => {
    const swing = new SwingAnimationState(FIRST_PERSON_SWING_DURATION);
    expect(swing.trigger()).toBe('started');
    // Advance 60ms (progress = 0.2 < 0.5)
    const downstroke = swing.advance(0.06, false, 3.15);
    expect(downstroke.progress).toBeCloseTo(0.2, 5);
    expect(swing.trigger()).toBe('queued');
    // Advance another 100ms past 0.5 (150ms) -> queued stroke chains smoothly
    const chained = swing.advance(0.10, false, 3.15);
    expect(chained.active).toBe(true);
    expect(swing.strokeCount).toBe(2);
    expect(chained.progress).toBeLessThan(SWING_RETRIGGER_PROGRESS);
    // Blending preserves smooth continuity instead of jumping instantly to 0
    expect(chained.arc).toBeGreaterThan(0.3);
  });

  it('preserves continuous mining swing when idle and mirrors cadence in PlayerVisualAnimator', () => {
    const animator = new PlayerVisualAnimator();
    animator.reset(0);
    // High-CPS third-person swings reach full right-arm strike rotation without freezing
    let maxArmX = 0;
    for (let i = 0; i < 60; i += 1) {
      if (i % 3 === 0) animator.triggerSwing(); // 20 CPS at 60 FPS
      const pose = animator.advance(1 / 60, IDLE_ANIM_STATE);
      if (pose.rightArmX > maxArmX) maxArmX = pose.rightArmX;
    }
    expect(maxArmX).toBeGreaterThan(1.5);

    // Mining loop still swings continuously without click triggers
    const miner = new PlayerVisualAnimator();
    miner.reset(0);
    let miningPeak = 0;
    for (let i = 0; i < 30; i += 1) {
      const pose = miner.advance(1 / 60, { ...IDLE_ANIM_STATE, mining: true });
      if (pose.rightArmX > miningPeak) miningPeak = pose.rightArmX;
    }
    expect(miningPeak).toBeGreaterThan(1.4);
    expect(THIRD_PERSON_SWING_DURATION).toBeCloseTo(0.32, 5);
  });

  it('triggers each online click visual swing once on the nearest frame without doubling on fixed step', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    const clicks = new MeleeClicks(diag);
    const frame = { frame: 10, command: 4, epoch: 1, fraction: 0.3, presentedAt: 100, x: 0, y: 1.62, z: 0, yaw: 0, pitch: 0 };
    clicks.view = frame;

    // Two rapid clicks between fixed steps (mouse + touch)
    clicks.press('mouse', { yaw: 0, pitch: 0 }, 0, 'diamond_sword', 105);
    clicks.press('touch', { yaw: 0.2, pitch: 0 }, 0, 'diamond_sword', 109);
    clicks.select(() => ({ target: { id: 'victim', renderTick: 3.5 } }));

    // Render frame consumes both visual swings immediately
    const first = clicks.consumeVisualSwings();
    expect(first).toHaveLength(2);
    expect(first.map((c) => c.source)).toEqual(['mouse', 'touch']);
    // Subsequent render frame before fixed step does NOT double-swing them
    expect(clicks.consumeVisualSwings()).toHaveLength(0);

    // Early dispatch before input does NOT create pending fixed-step swings
    const sent = vi.fn();
    expect(clicks.drain(112, 5, 1, 0, 'diamond_sword', sent, true)).toBe(2);
    expect(sent).toHaveBeenCalledTimes(2);
    expect(clicks.consumeDispatchedSwings()).toBe(2);
    expect(clicks.consumePendingFixedSwings()).toBe(0);

    // Headless fallback (drain without prior consumeVisualSwings) still produces 1 fixed-step swing
    clicks.press('mouse', { yaw: 0, pitch: 0 }, 0, 'diamond_sword', 120);
    clicks.select(() => ({ target: { id: 'victim', renderTick: 3.6 } }));
    expect(clicks.drain(125, 5, 1, 0, 'diamond_sword', sent, false)).toBe(1);
    expect(clicks.consumePendingFixedSwings()).toBe(1);
    expect(clicks.consumePendingFixedSwings()).toBe(0);
  });
});
