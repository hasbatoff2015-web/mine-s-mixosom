import * as THREE from 'three';
import type { EmoteId } from '../../../shared/emotes';
import {
  THIRD_PERSON_SWORD_BLOCKING_ARM,
  advanceSwordBlockingProgress,
} from './swordBlockingVisual';
import { createEmotePose, writeEmotePose } from './emotePose';
import {
  SwingAnimationState,
  THIRD_PERSON_SWING_DURATION,
} from '../swingAnimation';
import { LocomotionCycle, planarLocalMotion } from './locomotionPose';

export interface PlayerAnimationState {
  readonly viewYaw: number;
  readonly viewPitch: number;
  readonly movementSpeed: number;
  readonly onGround: boolean;
  readonly sneaking: boolean;
  readonly sprinting: boolean;
  readonly verticalVelocity: number;
  /** World-space horizontal velocity. Omitted tests are treated as forward motion. */
  readonly velocityX?: number;
  readonly velocityZ?: number;
  /** Authoritative melee knockback. The gait stops reading as a voluntary run. */
  readonly knocked?: boolean;
  readonly mining: boolean;
  readonly bowCharge: number;
  readonly swordBlocking: boolean;
  readonly foodUseProgress: number;
  /** Reusable sit pose (minecart now; chairs/sofas later). Independent of bed rest. */
  readonly seated?: boolean;
  /** Active one-shot. Absent means the idle/walk pose is unchanged. */
  readonly emote?: EmoteId | null;
  /** Seconds since this emote started. Ignored when `emote` is absent. */
  readonly emoteTime?: number;
}

export interface PlayerVisualPose {
  readonly bodyYaw: number;
  readonly headYaw: number;
  readonly headPitch: number;
  readonly bodyPitch: number;
  readonly bodyYOffset: number;
  readonly bodyZOffset: number;
  readonly rightArmX: number;
  readonly rightArmY: number;
  readonly rightArmZ: number;
  readonly leftArmX: number;
  readonly leftArmY: number;
  readonly leftArmZ: number;
  readonly rightLegX: number;
  readonly leftLegX: number;
  readonly rightLegZ: number;
  readonly leftLegZ: number;
  readonly swingProgress: number;
  /** 0 = idle held pose, 1 = fully blocking. Render-only; not networked. */
  readonly blockingProgress: number;
}

export function wrapRadians(value: number): number {
  return THREE.MathUtils.euclideanModulo(value + Math.PI, Math.PI * 2) - Math.PI;
}

export function dampAngle(current: number, target: number, rate: number, deltaSeconds: number): number {
  return current + wrapRadians(target - current) * (1 - Math.exp(-Math.max(0, deltaSeconds) * rate));
}

/** Render-frame animator. It consumes fixed-tick state but never mutates gameplay authority. */
export class PlayerVisualAnimator {
  private bodyYaw = 0;
  private bodyPitch = 0;
  private initialized = false;
  private readonly gait = new LocomotionCycle();
  private readonly swingState = new SwingAnimationState(THIRD_PERSON_SWING_DURATION);
  private blockingProgress = 0;
  private readonly emotePose = createEmotePose();

  reset(viewYaw = 0): void {
    this.bodyYaw = viewYaw;
    this.bodyPitch = 0;
    this.initialized = true;
    this.gait.reset();
    this.swingState.reset();
    this.blockingProgress = 0;
  }

  snapBlockingProgress(value = 0): void {
    this.blockingProgress = THREE.MathUtils.clamp(value, 0, 1);
  }

  triggerSwing(): void {
    this.swingState.trigger();
  }

  /** Drop a swing that belonged to the previous life or epoch. */
  cancelSwing(): void {
    this.swingState.reset();
  }

  advance(deltaSeconds: number, state: Readonly<PlayerAnimationState>): PlayerVisualPose {
    const delta = THREE.MathUtils.clamp(deltaSeconds, 0, 0.1);
    if (!this.initialized) this.reset(state.viewYaw);

    const planar = state.velocityX !== undefined && state.velocityZ !== undefined
      ? { vx: state.velocityX, vz: state.velocityZ }
      : {
        vx: -Math.sin(state.viewYaw) * state.movementSpeed,
        vz: -Math.cos(state.viewYaw) * state.movementSpeed,
      };
    const gait = this.gait.advance({
      deltaSeconds: delta,
      yaw: state.viewYaw,
      vx: planar.vx,
      vz: planar.vz,
      onGround: state.onGround,
      sneaking: state.sneaking,
      sprinting: state.sprinting,
      verticalVelocity: state.verticalVelocity,
      knocked: state.knocked === true,
      seated: state.seated === true,
    });
    const moving = planarLocalMotion(state.viewYaw, planar.vx, planar.vz).speed > 0.05;
    const relativeHead = wrapRadians(state.viewYaw - this.bodyYaw);
    const maximumHeadYaw = THREE.MathUtils.degToRad(72);
    const lookBody = Math.abs(relativeHead) > maximumHeadYaw
      ? state.viewYaw - Math.sign(relativeHead) * maximumHeadYaw
      : this.bodyYaw;
    const desiredBodyYaw = moving ? state.viewYaw + gait.bodyYawBias : lookBody;
    this.bodyYaw = dampAngle(this.bodyYaw, desiredBodyYaw, moving ? 8 : 6, delta);
    const headYaw = THREE.MathUtils.clamp(wrapRadians(state.viewYaw - this.bodyYaw), -maximumHeadYaw, maximumHeadYaw);

    let rightLegX = gait.rightLegX;
    let leftLegX = gait.leftLegX;
    let rightLegZ = gait.rightLegZ;
    let leftLegZ = gait.leftLegZ;
    let rightArmX = state.onGround && !state.knocked ? -rightLegX * 0.78 : 0;
    let leftArmX = state.onGround && !state.knocked ? -leftLegX * 0.78 : 0;
    let rightArmY = 0;
    let leftArmY = 0;
    let rightArmZ = 0.04;
    let leftArmZ = -0.04;
    const seated = state.seated === true;
    const pitchTarget = seated ? 0 : state.sneaking ? -0.48 : (!state.onGround && state.verticalVelocity < -3 ? 0.08 : 0);
    if (seated || delta === 0) this.bodyPitch = pitchTarget;
    else this.bodyPitch += (pitchTarget - this.bodyPitch) * Math.min(1, delta * 14);
    let bodyPitch = this.bodyPitch;
    let bodyYOffset = 0;

    if (seated) {
      // Hip 90°: a −Y limb with +X rotation lies along local −Z (model front).
      // Seat height is a presentation root offset, not upper-body deformation.
      rightLegX = Math.PI / 2;
      leftLegX = Math.PI / 2;
      rightLegZ = 0;
      leftLegZ = 0;
      rightArmX = 0;
      leftArmX = 0;
    } else if (state.knocked) {
      rightArmX = 0.2;
      leftArmX = 0.2;
    } else if (!state.onGround) {
      const falling = state.verticalVelocity < -0.05;
      rightLegX = falling ? 0.18 : -0.18;
      leftLegX = falling ? -0.18 : 0.18;
      rightArmX -= falling ? 0.16 : -0.12;
      leftArmX -= falling ? 0.16 : -0.12;
    }

    const swingSample = this.swingState.advance(delta, state.mining, 3.2);
    const swingProgress = swingSample.progress;
    if (swingSample.active) {
      rightArmX += 1.65 * swingSample.arc;
      rightArmY += 0.42 * swingSample.arc;
      rightArmZ -= 0.24 * swingSample.arc;
    }

    if (state.foodUseProgress > 0) {
      const cadence = Math.abs(Math.cos(state.foodUseProgress * Math.PI * 8));
      rightArmX = 1.18 - cadence * 0.12;
      rightArmY = 0.38;
      rightArmZ = -0.18;
    }

    this.blockingProgress = advanceSwordBlockingProgress(
      this.blockingProgress,
      state.swordBlocking,
      delta,
    );
    // Same mechanism as LMB swing: pose the right arm only. The held sword is a
    // child of `rightArm` / `heldItem` and keeps `/moveitems` local calibration.
    if (this.blockingProgress > 0) {
      const t = this.blockingProgress;
      rightArmX += (THIRD_PERSON_SWORD_BLOCKING_ARM.x - rightArmX) * t;
      rightArmY += (THIRD_PERSON_SWORD_BLOCKING_ARM.y - rightArmY) * t;
      rightArmZ += (THIRD_PERSON_SWORD_BLOCKING_ARM.z - rightArmZ) * t;
    }

    if (state.bowCharge > 0) {
      // Positive input pitch looks upward. Compensate the sneaking parent once
      // so the resulting world-space arms follow the same elevation as the head.
      const aim = Math.PI / 2 + state.viewPitch - bodyPitch;
      rightArmX = aim;
      leftArmX = aim;
      rightArmY = headYaw + 0.12;
      leftArmY = headYaw - 0.62;
      rightArmZ = 0;
      leftArmZ = 0;
    }

    let bodyYawOffset = 0;
    if (state.emote) {
      const pose = writeEmotePose(state.emote, state.emoteTime ?? 0, this.emotePose);
      rightArmX = pose.rightArmX;
      rightArmY = pose.rightArmY;
      rightArmZ = pose.rightArmZ;
      leftArmX = pose.leftArmX;
      leftArmY = pose.leftArmY;
      leftArmZ = pose.leftArmZ;
      if (!seated) {
        bodyPitch = pose.bodyPitch;
        bodyYOffset = pose.bodyYOffset;
      }
      bodyYawOffset = pose.bodyYawOffset;
    }

    return {
      bodyYaw: this.bodyYaw + bodyYawOffset,
      headYaw,
      headPitch: state.viewPitch,
      bodyPitch,
      bodyYOffset,
      bodyZOffset: 0,
      rightArmX,
      rightArmY,
      rightArmZ,
      leftArmX,
      leftArmY,
      leftArmZ,
      rightLegX,
      leftLegX,
      rightLegZ,
      leftLegZ,
      swingProgress,
      blockingProgress: this.blockingProgress,
    };
  }
}
