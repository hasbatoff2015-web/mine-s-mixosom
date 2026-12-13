import type { PlayerAABB } from '../src/player/PlayerController';

/** Longer than the accepted rewind so jitter does not evict usable samples. */
export const COMBAT_HISTORY_TICKS = 20;
/** 5 ticks at 20 TPS = 250 ms. Requests outside this window are rejected. */
export const MAX_PVP_REWIND_TICKS = 5;
export const MAX_PENDING_MELEE_ACTIONS = 32;
/** Command wait budget; independent from the already-validated target rewind window. */
export const MAX_PENDING_MELEE_TICKS = 8;
export const MAX_PENDING_BOW_ACTIONS = 32;
/** Command wait/catch-up budget; distinct from the accepted PvP rewind window. */
export const MAX_PENDING_BOW_TICKS = 8;

export interface BowReleaseBoundaryState {
  readonly selectedSlot: number;
  readonly itemId: string;
  readonly drawTicks: number;
}

export interface CombatPoseSample {
  readonly serverTick: number;
  readonly commandSeq: number;
  /** True only on the tick that dequeued this command, not sticky repeats. */
  readonly commandBoundary: boolean;
  readonly eyeX: number;
  readonly eyeY: number;
  readonly eyeZ: number;
  readonly positionX: number;
  readonly positionY: number;
  readonly positionZ: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly selectedSlot: number;
  readonly bowRelease?: BowReleaseBoundaryState;
  readonly aabb: PlayerAABB;
  readonly dead: boolean;
  readonly fallDistance: number;
  readonly onGround: boolean;
  readonly sprinting: boolean;
  readonly inWater: boolean;
  readonly onLadder: boolean;
  readonly riding: boolean;
  /** Movement epoch of this sample. Rewind never crosses a teleport. */
  readonly movementEpoch?: number;
  readonly connectionId?: string;
  readonly dimension?: string;
  readonly lifeEpoch?: number;
  readonly gamemodeEpoch?: number;
}

export interface RewoundCombatPose {
  readonly aabb: PlayerAABB;
  readonly dead: boolean;
  readonly resolvedTick: number;
  readonly rewindTicks: number;
}

function cloneAabb(aabb: PlayerAABB): PlayerAABB {
  return { ...aabb };
}

export function recordCombatPose(
  history: CombatPoseSample[],
  sample: CombatPoseSample,
  max = COMBAT_HISTORY_TICKS,
): void {
  const last = history[history.length - 1];
  if (last?.serverTick === sample.serverTick && last.commandSeq === sample.commandSeq) {
    history[history.length - 1] = sample;
  } else history.push(sample);
  if (history.length > max) history.splice(0, history.length - max);
}

/** Exact authoritative post-physics pose for the tick that dequeued commandSeq. */
export function combatPoseForCommand(
  history: readonly CombatPoseSample[],
  commandSeq: number,
): CombatPoseSample | undefined {
  return history.find((sample) => sample.commandBoundary && sample.commandSeq === commandSeq);
}

function poseEpoch(sample: CombatPoseSample): number {
  return sample.movementEpoch ?? 0;
}

function lerpAabb(a: PlayerAABB, b: PlayerAABB, t: number): PlayerAABB {
  return {
    minX: a.minX + (b.minX - a.minX) * t,
    minY: a.minY + (b.minY - a.minY) * t,
    minZ: a.minZ + (b.minZ - a.minZ) * t,
    maxX: a.maxX + (b.maxX - a.maxX) * t,
    maxY: a.maxY + (b.maxY - a.maxY) * t,
    maxZ: a.maxZ + (b.maxZ - a.maxZ) * t,
  };
}

/** Samples retained authoritative history without applying a client rewind-age policy. */
export function combatPoseAtTick(
  history: readonly CombatPoseSample[],
  requestedTick: number,
): Omit<RewoundCombatPose, 'rewindTicks'> | undefined {
  if (!Number.isFinite(requestedTick)) return undefined;
  let before: CombatPoseSample | undefined;
  let after: CombatPoseSample | undefined;
  for (const sample of history) {
    if (sample.serverTick <= requestedTick && (!before || sample.serverTick > before.serverTick)) before = sample;
    if (sample.serverTick >= requestedTick && (!after || sample.serverTick < after.serverTick)) after = sample;
  }
  if (!before || !after) return undefined;
  const latest = history[history.length - 1];
  if (!latest || poseEpoch(before) !== poseEpoch(latest) || poseEpoch(after) !== poseEpoch(latest)) {
    return undefined;
  }
  if (before.serverTick === after.serverTick) {
    return { aabb: cloneAabb(before.aabb), dead: before.dead, resolvedTick: before.serverTick };
  }
  const t = (requestedTick - before.serverTick) / (after.serverTick - before.serverTick);
  return {
    aabb: lerpAabb(before.aabb, after.aabb, t),
    dead: before.dead || after.dead,
    resolvedTick: requestedTick,
  };
}

export function rewindCombatPose(
  history: readonly CombatPoseSample[],
  requestedTick: number,
  currentTick: number,
  maxRewind = MAX_PVP_REWIND_TICKS,
): RewoundCombatPose | undefined {
  if (!Number.isFinite(requestedTick) || !Number.isFinite(currentTick)) return undefined;
  if (requestedTick > currentTick || requestedTick < currentTick - maxRewind) return undefined;
  const pose = combatPoseAtTick(history, requestedTick);
  return pose ? { ...pose, rewindTicks: currentTick - pose.resolvedTick } : undefined;
}

export type RewindFailureReason =
  | 'target_pose_future'
  | 'target_pose_too_old'
  | 'target_epoch_changed'
  | 'target_pose_unavailable';

export function classifyRewindFailure(
  history: readonly CombatPoseSample[],
  requestedTick: number,
  currentTick: number,
  maxRewind = MAX_PVP_REWIND_TICKS,
): RewindFailureReason {
  if (!Number.isFinite(requestedTick) || !Number.isFinite(currentTick)) return 'target_pose_unavailable';
  if (requestedTick > currentTick) return 'target_pose_future';
  if (requestedTick < currentTick - maxRewind) return 'target_pose_too_old';
  let before: CombatPoseSample | undefined;
  let after: CombatPoseSample | undefined;
  for (const sample of history) {
    if (sample.serverTick <= requestedTick && (!before || sample.serverTick > before.serverTick)) before = sample;
    if (sample.serverTick >= requestedTick && (!after || sample.serverTick < after.serverTick)) after = sample;
  }
  if (!before || !after) return 'target_pose_unavailable';
  const latest = history[history.length - 1];
  if (!latest || poseEpoch(before) !== poseEpoch(latest) || poseEpoch(after) !== poseEpoch(latest)) {
    return 'target_epoch_changed';
  }
  return 'target_pose_unavailable';
}

interface CombatIdentity {
  readonly movementEpoch: number;
  readonly connectionId: string;
  readonly dimension: string;
  readonly lifeEpoch: number;
  readonly gamemodeEpoch: number;
}

export function sameCombatIdentity(sample: CombatPoseSample, player: CombatIdentity): boolean {
  return sample.connectionId === player.connectionId && sample.movementEpoch === player.movementEpoch
    && sample.lifeEpoch === player.lifeEpoch && sample.gamemodeEpoch === player.gamemodeEpoch
    && sample.dimension === player.dimension;
}

/** C is the first input after the click. Only eyes change, never crit, sprint or knockback state.
 * Require adjacent server ticks as well as command IDs. Sticky repeats and gaps fail closed.
 */
export function presentedAttackPose(
  history: readonly CombatPoseSample[], boundary: CombatPoseSample, alpha: number, player: CombatIdentity,
): CombatPoseSample | undefined {
  if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1 || !boundary.commandBoundary
    || !sameCombatIdentity(boundary, player) || boundary.dead) return undefined;
  const from = combatPoseForCommand(history, boundary.commandSeq - 2);
  const to = combatPoseForCommand(history, boundary.commandSeq - 1);
  if (!from || !to || from.dead || to.dead || !sameCombatIdentity(from, player) || !sameCombatIdentity(to, player)
    || from.serverTick + 1 !== to.serverTick || to.serverTick + 1 !== boundary.serverTick) return undefined;
  return {
    ...boundary,
    eyeX: from.positionX + (to.positionX - from.positionX) * alpha,
    eyeY: from.positionY + (to.positionY - from.positionY) * alpha + (to.eyeY - to.positionY),
    eyeZ: from.positionZ + (to.positionZ - from.positionZ) * alpha,
  };
}
