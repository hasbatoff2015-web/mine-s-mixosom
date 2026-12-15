import { describe, expect, it } from 'vitest';
import { PlayerVisualAnimator } from '../src/rendering/player/PlayerVisualAnimator';
import {
  LOCOMOTION_MAX_STEP_BLOCKS,
  LOCOMOTION_RADIANS_PER_BLOCK,
  LocomotionCycle,
  planarLocalMotion,
} from '../src/rendering/player/locomotionPose';
import { FIRST_PERSON_SWING_DURATION } from '../src/rendering/swingAnimation';
import { PLAYER_MOVE_SPEED } from '../src/core/constants';

const idle = {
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

function forwardVelocity(yaw: number, speed: number): { velocityX: number; velocityZ: number } {
  return { velocityX: -Math.sin(yaw) * speed, velocityZ: -Math.cos(yaw) * speed };
}

describe('locomotion gait', () => {
  it('reads forward, back, and strafe from the same world velocity', () => {
    const ahead = planarLocalMotion(0, 0, -4);
    expect(ahead.forward).toBeCloseTo(4);
    expect(ahead.strafe).toBeCloseTo(0);
    const back = planarLocalMotion(0, 0, 4);
    expect(back.forward).toBeCloseTo(-4);
    const right = planarLocalMotion(0, 4, 0);
    expect(right.strafe).toBeCloseTo(4);
    expect(Math.abs(right.forward)).toBeLessThan(1e-6);
  });

  it('matches step phase to distance and ignores a teleport-sized step', () => {
    const slow = new LocomotionCycle();
    const fast = new LocomotionCycle();
    let slowPhase = 0;
    for (let i = 0; i < 60; i += 1) {
      slow.advance({
        deltaSeconds: 1 / 60, yaw: 0, vx: 0, vz: -2, onGround: true,
        sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
      });
    }
    for (let i = 0; i < 12; i += 1) {
      const sample = fast.advance({
        deltaSeconds: 1 / 12, yaw: 0, vx: 0, vz: -2, onGround: true,
        sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
      });
      slowPhase = sample.strength;
    }
    const slowPose = slow.advance({
      deltaSeconds: 0, yaw: 0, vx: 0, vz: 0, onGround: true,
      sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
    });
    const fastPose = fast.advance({
      deltaSeconds: 0, yaw: 0, vx: 0, vz: 0, onGround: true,
      sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
    });
    expect(Math.abs(slowPose.rightLegX - fastPose.rightLegX)).toBeLessThan(0.08);
    expect(slowPhase).toBeGreaterThan(0.2);
    const teleport = new LocomotionCycle();
    const before = teleport.advance({
      deltaSeconds: 1 / 60, yaw: 0, vx: 0, vz: -4, onGround: true,
      sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
    });
    teleport.advance({
      deltaSeconds: 1 / 60, yaw: 0, vx: 0, vz: -400, onGround: true,
      sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
    });
    const after = teleport.advance({
      deltaSeconds: 1 / 60, yaw: 0, vx: 0, vz: -4, onGround: true,
      sneaking: false, sprinting: false, verticalVelocity: 0, knocked: false, seated: false,
    });
    expect(Math.abs(after.rightLegX - before.rightLegX)).toBeLessThan(1.2);
    expect(LOCOMOTION_MAX_STEP_BLOCKS).toBeLessThanOrEqual(0.6);
  });

  it('stops the run cycle on halt and does not run during knockback', () => {
    const animator = new PlayerVisualAnimator();
    const velocity = forwardVelocity(0, 5);
    for (let i = 0; i < 20; i += 1) {
      animator.advance(1 / 60, { ...idle, movementSpeed: 5, ...velocity, sprinting: true });
    }
    let settled = animator.advance(1 / 60, { ...idle, movementSpeed: 0, velocityX: 0, velocityZ: 0 });
    for (let i = 0; i < 30; i += 1) {
      settled = animator.advance(1 / 60, { ...idle, movementSpeed: 0, velocityX: 0, velocityZ: 0 });
    }
    expect(Math.abs(settled.rightLegX)).toBeLessThan(0.05);
    const knocked = new PlayerVisualAnimator();
    let brace = knocked.advance(1 / 60, {
      ...idle, movementSpeed: 6, velocityX: 0, velocityZ: 6, knocked: true,
    });
    for (let i = 0; i < 10; i += 1) {
      brace = knocked.advance(1 / 60, {
        ...idle, movementSpeed: 6, velocityX: 0, velocityZ: 6, knocked: true,
      });
    }
    expect(brace.rightLegX).toBeCloseTo(0.22);
    expect(brace.leftLegX).toBeCloseTo(-0.08);
  });

  it('flips the stride when moving backward and adds a readable strafe', () => {
    const ahead = new PlayerVisualAnimator();
    const back = new PlayerVisualAnimator();
    let peakForward = 0;
    let forwardAtPeak = 0;
    let backAtPeak = 0;
    for (let i = 0; i < 90; i += 1) {
      const forwardPose = ahead.advance(1 / 60, { ...idle, ...forwardVelocity(0, 4), movementSpeed: 4 });
      const backPose = back.advance(1 / 60, { ...idle, velocityX: 0, velocityZ: 4, movementSpeed: 4 });
      if (Math.abs(forwardPose.rightLegX) > Math.abs(peakForward)) {
        peakForward = forwardPose.rightLegX;
        forwardAtPeak = forwardPose.rightLegX;
        backAtPeak = backPose.rightLegX;
      }
    }
    expect(Math.abs(peakForward)).toBeGreaterThan(0.45);
    expect(Math.sign(forwardAtPeak)).toBe(-Math.sign(backAtPeak));
    const strafe = new PlayerVisualAnimator();
    let side = strafe.advance(1 / 60, { ...idle, velocityX: 4, velocityZ: 0, movementSpeed: 4 });
    for (let i = 0; i < 18; i += 1) {
      side = strafe.advance(1 / 60, { ...idle, velocityX: 4, velocityZ: 0, movementSpeed: 4 });
    }
    expect(Math.abs(side.rightLegZ) + Math.abs(side.leftLegZ)).toBeGreaterThan(0.05);
    expect(Math.abs(side.bodyYaw - idle.viewYaw)).toBeLessThan(0.7);
  });

  it('keeps head offset inside the limit across a sharp look change and a full turn', () => {
    const animator = new PlayerVisualAnimator();
    animator.advance(1 / 60, idle);
    const turned = animator.advance(1 / 60, { ...idle, viewYaw: Math.PI });
    expect(Math.abs(turned.headYaw)).toBeLessThanOrEqual(72 * Math.PI / 180 + 1e-6);
    expect(Math.abs(turned.bodyYaw)).toBeLessThan(0.5);
    let pose = turned;
    for (let i = 0; i < 40; i += 1) pose = animator.advance(1 / 144, { ...idle, viewYaw: Math.PI });
    expect(Math.abs(pose.bodyYaw)).toBeGreaterThan(0.2);
    expect(Math.abs(pose.bodyYaw)).toBeLessThan(Math.PI);
    expect(Math.abs(pose.headYaw)).toBeLessThanOrEqual(72 * Math.PI / 180 + 1e-6);
  });

  it('keeps about 2.14 step cycles per second at the new ground speed across frame rates', () => {
    expect(LOCOMOTION_RADIANS_PER_BLOCK).toBe(2.4);
    const expected = (PLAYER_MOVE_SPEED * LOCOMOTION_RADIANS_PER_BLOCK) / (Math.PI * 2);
    expect(expected).toBeGreaterThan(2.05);
    expect(expected).toBeLessThan(2.25);
    for (const fps of [12, 30, 60, 144]) {
      const cycle = new LocomotionCycle();
      const dt = 1 / fps;
      let previous = 0;
      let rises = 0;
      const seconds = 3;
      for (let frame = 0; frame < fps * seconds; frame += 1) {
        const pose = cycle.advance({
          deltaSeconds: dt,
          yaw: 0,
          vx: 0,
          vz: -PLAYER_MOVE_SPEED,
          onGround: true,
          sneaking: false,
          sprinting: false,
          verticalVelocity: 0,
          knocked: false,
          seated: false,
        });
        if (frame > fps && previous <= 0 && pose.rightLegX > 0) rises += 1;
        previous = pose.rightLegX;
      }
      const measured = rises / (seconds - 1);
      expect(measured).toBeGreaterThan(1.9);
      expect(measured).toBeLessThan(2.4);
    }
    expect(FIRST_PERSON_SWING_DURATION).toBe(0.3);
  });

  it('updates 100 models for one second of frames without depending on a network packet', () => {
    const models = Array.from({ length: 100 }, () => new PlayerVisualAnimator());
    const started = performance.now();
    for (let frame = 0; frame < 60; frame += 1) {
      const speed = frame < 30 ? 4.2 : 0;
      for (const model of models) {
        model.advance(1 / 60, {
          ...idle,
          movementSpeed: speed,
          velocityX: speed,
          velocityZ: 0,
          sprinting: speed > 0,
        });
      }
    }
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(250);
    expect(models[0]!.advance(0, idle).rightLegX).toBeTypeOf('number');
  });
});
