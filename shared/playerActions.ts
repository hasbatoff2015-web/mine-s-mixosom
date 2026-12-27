import { exactUnitAxisFace } from './playerCommand';

export const ACTION_HISTORY_MAX = 64;

export type PlayerActionKind =
  | 'block_use'
  | 'block_break_start'
  | 'block_break_abort'
  | 'block_break_finish'
  | 'bow_release'
  | 'attack'
  | 'entity_use';

export interface BlockTargetIntent {
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  /** Block id observed at capture. Server rejects if the cell changed. */
  readonly targetBlockId: number;
  readonly faceX: number;
  readonly faceY: number;
  readonly faceZ: number;
  readonly hitX: number;
  readonly hitY: number;
  readonly hitZ: number;
}

export interface SequencedAction {
  readonly actionSeq: number;
  readonly commandSeq: number;
  readonly selectedSlot: number;
}

export interface BlockUseAction extends SequencedAction, BlockTargetIntent {
  readonly kind: 'block_use';
}

export interface BlockBreakStartAction extends SequencedAction, BlockTargetIntent {
  readonly kind: 'block_break_start';
}

export interface BlockBreakAbortAction extends SequencedAction {
  readonly kind: 'block_break_abort';
}

export interface BlockBreakFinishAction extends SequencedAction, BlockTargetIntent {
  readonly kind: 'block_break_finish';
}

export interface BowReleaseAction extends SequencedAction {
  readonly kind: 'bow_release';
  readonly yaw: number;
  readonly pitch: number;
  /** Server-tick timeline actually rendered for remote players at release. */
  readonly renderTick?: number;
}

export interface BowActionDiagnostics {
  readonly receivedServerTick: number;
  readonly boundaryServerTick?: number;
  readonly pendingTicks: number;
  readonly requestedRenderTick?: number;
  readonly validatedRenderTick?: number;
  readonly receiveRewindTicks?: number;
  readonly catchUpTicks: number;
  readonly selectedSlot: number;
  readonly authoritativeDrawTicks?: number;
  readonly charge?: number;
  readonly capturedYaw: number;
  readonly capturedPitch: number;
  readonly boundaryYaw?: number;
  readonly boundaryPitch?: number;
  readonly boundaryEyeX?: number;
  readonly boundaryEyeY?: number;
  readonly boundaryEyeZ?: number;
  readonly spawned: boolean;
  readonly rejectReason?: string;
}

export interface AttackAction extends SequencedAction {
  /** Presented feet between commandSeq - 2 and commandSeq - 1. Never client coordinates. */
  readonly eyeAlpha?: number;
  /** PvP only. Bind to the next ordered input, never execute before it. */
  readonly beforeInput?: true;
  readonly movementEpoch?: number;
  readonly cartId?: string;
  readonly kind: 'attack';
  readonly yaw?: number;
  readonly pitch?: number;
  /** Player or mob rendered under the crosshair. Hint only; server proves the hit. */
  readonly targetId?: string;
  /** Server-tick timeline on which targetId was actually rendered. */
  readonly targetRenderTick?: number;
  /**
   * Untrusted client `performance.now()` at the physical press.
   * Telemetry only: never used for damage, targeting, order, or movement.
   */
  readonly clientClickAtMs?: number;
}

export type CombatActionResultKind =
  | 'hit'
  | 'miss'
  | 'immune'
  | 'blocked'
  | 'occluded'
  | 'out_of_reach'
  | 'stale'
  | 'pending_timeout'
  | 'command_overload';

export type CombatStaleReason =
  | 'command_boundary_missing'
  | 'pending_queue_full'
  | 'target_pose_too_old'
  | 'target_pose_future'
  | 'target_pose_unavailable'
  | 'target_pose_dead'
  | 'target_disconnected'
  | 'target_dead'
  | 'target_dead_or_respawned'
  | 'target_gamemode'
  | 'target_gamemode_changed'
  | 'target_dimension'
  | 'target_dimension_changed'
  | 'target_epoch_changed'
  | 'target_session_changed'
  | 'target_mob_unavailable'
  | 'attacker_dead'
  | 'attacker_relocated'
  | 'attacker_epoch_changed'
  | 'attacker_dimension_changed'
  | 'attacker_session_changed'
  | 'attacker_gamemode_changed'
  | 'slot_stale';

export interface CombatActionDiagnostics {
  readonly result: CombatActionResultKind;
  readonly staleReason?: CombatStaleReason;
  readonly targetId?: string;
  readonly targetKind?: 'player' | 'mob' | 'minecart';
  readonly requestedRenderTick?: number;
  readonly resolvedRenderTick?: number;
  /** Authoritative server simulation tick on which the attack was resolved. */
  readonly resolvedServerTick?: number;
  readonly rewindTicks?: number;
  readonly distance?: number;
  /** Authoritative server tick on which the attack packet was accepted. */
  readonly receivedServerTick?: number;
  /** Server simulation ticks spent waiting for the attacker's command boundary. */
  readonly pendingTicks?: number;
  /** Authoritative damage applied (health + absorption lost). Populated only when result === 'hit'. */
  readonly damageDealt?: number;
  /** True for full hurt (knockback + red flash); false for partial hurt-resistance differential damage. */
  readonly fullHurt?: boolean;
  /** True when the server rolled a critical melee strike. */
  readonly critical?: boolean;
  /** True when the target player was actively sword-blocking this hit. */
  readonly swordBlocked?: boolean;
  /** True when this strike killed the target. */
  readonly killed?: boolean;
  /** Victim player's authoritative presentation hurtSeq after this strike (when fullHurt). */
  readonly targetHurtSeq?: number;
}

export type EntityUseActionResultKind =
  | 'accepted'
  | 'stale'
  | 'future'
  | 'reach'
  | 'los'
  | 'slot'
  | 'item'
  | 'dead'
  | 'invalid'
  | 'duplicate'
  | 'pending_timeout'
  | 'pet_limit'
  | 'pet_capacity'
  | 'not_owner';

export interface EntityUseActionDiagnostics {
  readonly result: EntityUseActionResultKind | string;
  readonly actionSeq?: number;
  readonly commandSeq?: number;
  readonly targetId?: string;
  readonly requestedRenderTick?: number;
  readonly receivedServerTick?: number;
  readonly resolvedRenderTick?: number;
  readonly rewindTicks?: number;
  readonly pendingTicks?: number;
}

/** Click-time look from the action packet; command-boundary look is only the fallback. */
export function clickLookFromAction(
  action: { readonly yaw?: number; readonly pitch?: number },
  fallback: { readonly yaw: number; readonly pitch: number },
): { yaw: number; pitch: number } {
  return {
    yaw: isFiniteNumber(action.yaw) ? action.yaw : fallback.yaw,
    pitch: isFiniteNumber(action.pitch) ? action.pitch : fallback.pitch,
  };
}

export interface EntityUseAction extends SequencedAction {
  readonly kind: 'entity_use';
  readonly targetId: string;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly targetRenderTick?: number;
}

export type PlayerAction =
  | BlockUseAction
  | BlockBreakStartAction
  | BlockBreakAbortAction
  | BlockBreakFinishAction
  | BowReleaseAction
  | AttackAction
  | EntityUseAction;

export type ActionRejectReason =
  | 'dead'
  | 'disconnected'
  | 'duplicate'
  | 'stale'
  | 'bounds'
  | 'face'
  | 'hit'
  | 'empty'
  | 'occupied'
  | 'incompatible'
  | 'reach'
  | 'los'
  | 'slot'
  | 'item'
  | 'inventory'
  | 'gamemode'
  | 'no-draw'
  | 'charge'
  | 'ammo'
  | 'cancelled'
  | 'unbreakable'
  | 'mining'
  | 'in_progress'
  | 'collision'
  | 'no-anchor'
  | 'look'
  | 'invalid'
  | 'vehicle_occupied'
  | 'already_riding'
  | 'pet_limit'
  | 'pet_capacity'
  | 'not_owner';

export interface ActionResult {
  readonly ok: boolean;
  readonly actionSeq: number;
  readonly kind: PlayerActionKind | 'break' | 'place';
  readonly reason?: ActionRejectReason | string;
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
  readonly faceX?: number;
  readonly faceY?: number;
  readonly faceZ?: number;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly combat?: CombatActionDiagnostics;
  readonly bow?: BowActionDiagnostics;
  readonly entityUse?: EntityUseActionDiagnostics;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function hasTargetCoordinates(raw: {
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
}): boolean {
  return (raw.targetX ?? raw.x) !== undefined
    || (raw.targetY ?? raw.y) !== undefined
    || (raw.targetZ ?? raw.z) !== undefined;
}

/** True when the client sent captured-intent fields (not place/break destination xyz). */
export function hasCapturedBlockIntent(raw: {
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
  readonly targetBlockId?: number;
  readonly faceX?: number;
  readonly faceY?: number;
  readonly faceZ?: number;
  readonly hitX?: number;
  readonly hitY?: number;
  readonly hitZ?: number;
}): boolean {
  return raw.targetX !== undefined
    || raw.targetY !== undefined
    || raw.targetZ !== undefined
    || raw.targetBlockId !== undefined
    || raw.faceX !== undefined
    || raw.faceY !== undefined
    || raw.faceZ !== undefined
    || raw.hitX !== undefined
    || raw.hitY !== undefined
    || raw.hitZ !== undefined;
}

export function parseBlockTarget(raw: Record<string, unknown>): BlockTargetIntent | { error: string } {
  if (!Number.isInteger(raw.targetX) || !Number.isInteger(raw.targetY) || !Number.isInteger(raw.targetZ)) {
    return { error: 'target coordinates must be integers' };
  }
  if (!isFiniteNumber(raw.targetX) || !isFiniteNumber(raw.targetY) || !isFiniteNumber(raw.targetZ)) {
    return { error: 'target coordinates invalid' };
  }
  if (!Number.isInteger(raw.targetBlockId) || !isFiniteNumber(raw.targetBlockId) || raw.targetBlockId < 0) {
    return { error: 'targetBlockId invalid' };
  }
  if (!isFiniteNumber(raw.faceX) || !isFiniteNumber(raw.faceY) || !isFiniteNumber(raw.faceZ)) {
    return { error: 'face invalid' };
  }
  const face = exactUnitAxisFace(raw.faceX, raw.faceY, raw.faceZ);
  if (!face) return { error: 'face must be a unit axis' };
  if (!isFiniteNumber(raw.hitX) || !isFiniteNumber(raw.hitY) || !isFiniteNumber(raw.hitZ)) {
    return { error: 'hit point invalid' };
  }
  return {
    targetX: raw.targetX,
    targetY: raw.targetY,
    targetZ: raw.targetZ,
    targetBlockId: raw.targetBlockId,
    faceX: face.x,
    faceY: face.y,
    faceZ: face.z,
    hitX: raw.hitX,
    hitY: raw.hitY,
    hitZ: raw.hitZ,
  };
}

export function blockIntentFromFields(raw: {
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
  readonly targetBlockId?: number;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly faceX?: number;
  readonly faceY?: number;
  readonly faceZ?: number;
  readonly hitX?: number;
  readonly hitY?: number;
  readonly hitZ?: number;
}): BlockTargetIntent | undefined {
  const targetX = raw.targetX ?? raw.x;
  const targetY = raw.targetY ?? raw.y;
  const targetZ = raw.targetZ ?? raw.z;
  if (targetX === undefined || targetY === undefined || targetZ === undefined) return undefined;
  if (raw.targetBlockId === undefined) return undefined;
  if (raw.faceX === undefined || raw.faceY === undefined || raw.faceZ === undefined) return undefined;
  if (raw.hitX === undefined || raw.hitY === undefined || raw.hitZ === undefined) return undefined;
  const parsed = parseBlockTarget({
    targetX,
    targetY,
    targetZ,
    targetBlockId: raw.targetBlockId,
    faceX: raw.faceX,
    faceY: raw.faceY,
    faceZ: raw.faceZ,
    hitX: raw.hitX,
    hitY: raw.hitY,
    hitZ: raw.hitZ,
  });
  if ('error' in parsed) return undefined;
  return parsed;
}

export function angularError(aYaw: number, aPitch: number, bYaw: number, bPitch: number): number {
  const dx = Math.cos(aPitch) * Math.sin(aYaw) - Math.cos(bPitch) * Math.sin(bYaw);
  const dy = Math.sin(aPitch) - Math.sin(bPitch);
  const dz = Math.cos(aPitch) * Math.cos(aYaw) - Math.cos(bPitch) * Math.cos(bYaw);
  const dot = Math.max(-1, Math.min(1, 1 - 0.5 * (dx * dx + dy * dy + dz * dz)));
  return Math.acos(dot);
}
