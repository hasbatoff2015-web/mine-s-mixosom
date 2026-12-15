/**
 * Render-only gait. Distance drives the step so the same path looks the same
 * at 12 FPS and 144 FPS. A per-frame cap ignores teleports and epoch snaps.
 * Gameplay velocity, sprint, and knockback are read, never written.
 */

export const LOCOMOTION_MAX_STEP_BLOCKS = 0.6;
/** About 2.14 full step cycles per second at 5.612 blocks/s. */
export const LOCOMOTION_RADIANS_PER_BLOCK = 2.4;
export const LOCOMOTION_BODY_BIAS_LIMIT = 0.42;

export interface PlanarMotion {
  readonly forward: number;
  readonly strafe: number;
  readonly speed: number;
}

export interface LocomotionInput {
  readonly deltaSeconds: number;
  readonly yaw: number;
  readonly vx: number;
  readonly vz: number;
  readonly onGround: boolean;
  readonly sneaking: boolean;
  readonly sprinting: boolean;
  readonly verticalVelocity: number;
  readonly knocked: boolean;
  readonly seated: boolean;
}

export interface LocomotionPose {
  readonly rightLegX: number;
  readonly leftLegX: number;
  readonly rightLegZ: number;
  readonly leftLegZ: number;
  readonly bodyYawBias: number;
  readonly strength: number;
  readonly forward: number;
  readonly strafe: number;
  readonly airborne: boolean;
}

export function wrapRadians(value: number): number {
  const turns = (value + Math.PI) / (Math.PI * 2);
  return (turns - Math.floor(turns)) * Math.PI * 2 - Math.PI;
}

/** +forward is the character look. +strafe is to the character's right. */
export function planarLocalMotion(yaw: number, vx: number, vz: number): PlanarMotion {
  const forwardX = -Math.sin(yaw);
  const forwardZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const forward = vx * forwardX + vz * forwardZ;
  const strafe = vx * rightX + vz * rightZ;
  return { forward, strafe, speed: Math.hypot(forward, strafe) };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export class LocomotionCycle {
  private phase = 0;
  private strength = 0;
  private bodyBias = 0;

  reset(): void {
    this.phase = 0;
    this.strength = 0;
    this.bodyBias = 0;
  }

  advance(input: LocomotionInput): LocomotionPose {
    const delta = clamp(input.deltaSeconds, 0, 0.1);
    const motion = planarLocalMotion(input.yaw, input.vx, input.vz);
    const cycling = input.onGround && !input.seated && !input.knocked;
    if (cycling) {
      const step = Math.min(motion.speed * delta, LOCOMOTION_MAX_STEP_BLOCKS);
      this.phase += step * LOCOMOTION_RADIANS_PER_BLOCK;
    }
    const speedScale = clamp(motion.speed / 4.3, 0, 1);
    const gait = input.sprinting ? 1.12 : 1;
    const crouch = input.sneaking ? 0.7 : 1;
    const target = cycling ? speedScale * gait * crouch : 0;
    this.strength += (target - this.strength) * Math.min(1, delta * 12);

    // Positive Three.js yaw turns the −Z forward vector toward −X (left).
    const travel = motion.speed > 0.2 ? Math.atan2(-motion.strafe, motion.forward) : 0;
    const desiredBias = cycling ? clamp(travel, -LOCOMOTION_BODY_BIAS_LIMIT, LOCOMOTION_BODY_BIAS_LIMIT) : 0;
    this.bodyBias += wrapRadians(desiredBias - this.bodyBias) * (1 - Math.exp(-delta * 7));

    const swing = Math.sin(this.phase) * this.strength * (input.sneaking ? 0.82 : 1);
    const facing = motion.forward >= -0.08 ? 1 : -1;
    const side = motion.speed > 0.08 ? motion.strafe / motion.speed : 0;
    const sway = Math.cos(this.phase) * this.strength * side * 0.38;

    let rightLegX = swing * facing;
    let leftLegX = -swing * facing;
    let rightLegZ = sway;
    let leftLegZ = -sway * 0.35;
    if (input.knocked && !input.seated) {
      rightLegX = 0.22;
      leftLegX = -0.08;
      rightLegZ = 0.04;
      leftLegZ = -0.04;
    } else if (!input.onGround && !input.seated) {
      const falling = input.verticalVelocity < -0.05;
      rightLegX = falling ? 0.2 : -0.22;
      leftLegX = falling ? -0.1 : 0.16;
      rightLegZ = 0;
      leftLegZ = 0;
    }

    return {
      rightLegX,
      leftLegX,
      rightLegZ,
      leftLegZ,
      bodyYawBias: this.bodyBias,
      strength: this.strength,
      forward: motion.forward,
      strafe: motion.strafe,
      airborne: !input.onGround && !input.seated,
    };
  }
}
