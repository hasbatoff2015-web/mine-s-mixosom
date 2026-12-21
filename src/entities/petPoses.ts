import type { EntityVisual, MobModel } from './EntityHost';
import {
  type LegacyVector,
  legacyRotationPointToWorld,
  legacyRotationToThree,
} from './legacySpace';

function numberData(part: EntityVisual, key: string, fallback: number): number {
  const value = part.userData[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function resetPartToBase(part: EntityVisual): void {
  part.position.x = numberData(part, 'basePositionX', part.position.x);
  part.position.y = numberData(part, 'basePositionY', part.position.y);
  part.position.z = numberData(part, 'basePositionZ', part.position.z);
  part.rotation.x = numberData(part, 'baseRotationX', part.rotation.x);
  part.rotation.y = numberData(part, 'baseRotationY', part.rotation.y);
  part.rotation.z = numberData(part, 'baseRotationZ', part.rotation.z);
}

function applyLegacyPivot(part: EntityVisual, pivot: LegacyVector, rotation: LegacyVector): void {
  const position = legacyRotationPointToWorld(pivot);
  const euler = legacyRotationToThree(rotation);
  part.position.x = position[0];
  part.position.y = position[1];
  part.position.z = position[2];
  part.rotation.x = euler[0];
  part.rotation.y = euler[1];
  part.rotation.z = euler[2];
}

export const WOLF_TAIL_WILD_PITCH = 0.85;
/** Vanilla ModelWolf angry tail pitch; lateral wag is suppressed. */
export const WOLF_TAIL_ANGRY_PITCH = 1.5393804;
export const WOLF_TAIL_STANDING_PIVOT: LegacyVector = [0, 13, 6.5];
export const WOLF_TAIL_SITTING_PIVOT: LegacyVector = [0, 21, 5];

export interface WolfTailPoseState {
  readonly sitting?: boolean;
  readonly angry?: boolean;
  readonly ownerId?: string;
  readonly health?: number;
  readonly maxHealth?: number;
  readonly walkPhase: number;
  readonly locomotionSpeed: number;
}

/**
 * Minecraft-like tail rotation in legacy Y-down space.
 * Convert with `legacyRotationToThree` before writing Three.js euler.
 */
export function wolfTailLegacyRotation(state: WolfTailPoseState): LegacyVector {
  const tamed = Boolean(state.ownerId);
  const maxHealth = state.maxHealth && state.maxHealth > 0 ? state.maxHealth : 1;
  const health = state.health ?? maxHealth;
  const healthRatio = Math.max(0, Math.min(1, health / maxHealth));
  const pitch = state.angry === true
    ? WOLF_TAIL_ANGRY_PITCH
    : tamed
      ? (0.55 - (1 - healthRatio) * 0.4) * Math.PI
      : WOLF_TAIL_WILD_PITCH;
  // The wolf tail cuboid grows along local Y. In this flattened Three.js model,
  // writing the vanilla wag into Euler Y mostly twists that long axis instead
  // of moving the tip sideways. Keep the Minecraft-like pitch on X, but map the
  // *visual* lateral wag onto legacy Z (Three Z after the adapter) and keep it
  // deliberately subtle for world-space locomotionSpeed.
  const wagAmplitude = Math.min(0.18, Math.max(0, state.locomotionSpeed) * 0.07);
  const wag = state.angry === true
    ? 0
    : Math.cos(state.walkPhase * 0.8) * wagAmplitude;
  return [state.sitting ? Math.max(1.48, pitch) : pitch, 0, wag];
}

export function applyWolfVisualPose(
  model: MobModel,
  sitting: boolean,
  walkPhase: number,
  locomotionSpeed: number,
  state: Omit<WolfTailPoseState, 'sitting' | 'walkPhase' | 'locomotionSpeed'> = {},
): void {
  const body = model.parts.get('body');
  const mane = model.mane ?? model.parts.get('mane');
  const tail = model.tail ?? model.parts.get('tail');
  const head = model.head;
  for (const part of model.parts.values()) resetPartToBase(part);
  const tailRotation = wolfTailLegacyRotation({
    sitting,
    walkPhase,
    locomotionSpeed,
    angry: state.angry,
    ownerId: state.ownerId,
    health: state.health,
    maxHealth: state.maxHealth,
  });

  if (sitting) {
    if (head) applyLegacyPivot(head, [0, 11.6, -5], [0, 0, 0]);
    if (mane) applyLegacyPivot(mane, [0, 14.8, -2.6], [1.12, 0, 0]);
    if (body) applyLegacyPivot(body, [0, 18.2, 1], [0.83, 0, 0]);
    if (tail) applyLegacyPivot(tail, WOLF_TAIL_SITTING_PIVOT, tailRotation);
    model.legs.forEach((leg, i) => {
      const side = i % 2 ? 1 : -1;
      if (i < 2) applyLegacyPivot(leg, [side * 2.45, 22.55, 4.7], [-Math.PI / 2, 0, 0]);
      else applyLegacyPivot(leg, [side * 1.8, 17, -4.25], [0, 0, 0]);
    });
    return;
  }

  const stride = Math.min(1, locomotionSpeed / 2);
  const swing = Math.sin(walkPhase) * stride * 0.36;
  const lift = Math.cos(walkPhase) * stride * 0.045;
  model.legs.forEach((leg, index) => {
    const sign = model.legSwingSigns[index]!;
    leg.rotation.x = swing * sign;
    leg.position.y += Math.max(0, sign * lift);
  });
  if (head) {
    head.rotation.z = swing * 0.12;
    head.position.y += Math.sin(walkPhase * 2) * stride * 0.018;
  }
  if (tail) applyLegacyPivot(tail, WOLF_TAIL_STANDING_PIVOT, tailRotation);
}

export function applyCatVisualPose(
  model: MobModel,
  sitting: boolean,
  walkPhase: number,
  locomotionSpeed: number,
  age = 0,
): void {
  for (const part of model.parts.values()) resetPartToBase(part);
  const body = model.parts.get('body')!;
  const head = model.head!;
  const tail = model.tail!;
  const tip = model.tail2!;
  if (sitting) {
    applyLegacyPivot(body, [0, 17, -0.35], [0.66, 0, 0]);
    applyLegacyPivot(head, [0, 10.4, -4.1], [0, 0, 0]);
    applyLegacyPivot(tail, [0, 22.85, 4], [1.54, 0, -0.65]);
    tip.rotation.x = -0.045;
    tip.rotation.z = 0.8 + Math.sin(age * 1.6) * 0.12;
    model.legs.forEach((leg, i) => {
      const side = i % 2 ? -1 : 1;
      if (i < 2) applyLegacyPivot(leg, [side * 1.9, 22.95, 4.55], [-Math.PI / 2, 0, 0]);
      else applyLegacyPivot(leg, [side * 1.15, 18, -2.7], [0, 0, 0]);
    });
    return;
  }
  const stride = Math.min(1, locomotionSpeed / 2);
  model.legs.forEach((leg, i) => {
    const phase = walkPhase + (i < 2 ? 0.48 : 0);
    const sign = model.legSwingSigns[i]!;
    leg.rotation.x = Math.sin(phase) * stride * sign * 0.41;
    leg.position.y += Math.max(0, Math.cos(phase) * sign) * stride * 0.035;
  });
  body.rotation.y = Math.sin(walkPhase) * stride * 0.045;
  head.rotation.z = -body.rotation.y;
  // The tip inherits the root motion and follows with a slight delay.
  tail.rotation.z = Math.sin(age * 2) * 0.22;
  tip.rotation.z = Math.sin(age * 2 - 0.8) * 0.28;
  tip.rotation.x -= Math.sin(age * 1.6) * 0.14;
}
