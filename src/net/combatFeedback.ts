import type { CombatActionDiagnostics, ServerActionResultMessage } from '../../shared/protocol';

/** Spatial hit effects stay on the life the click saw. A new epoch, death, or hide gets local sound only. */
export function spatialPlayerFeedbackAllowed(
  decision: { readonly targetEpoch?: number },
  remote: { readonly showsSpatialCombatFeedback: boolean; readonly movementEpoch?: number } | undefined,
): boolean {
  if (!remote?.showsSpatialCombatFeedback) return false;
  return decision.targetEpoch === undefined || remote.movementEpoch === decision.targetEpoch;
}

export const ATTACK_FEEDBACK_PENDING_CAP = 64;
export const ATTACK_FEEDBACK_RESOLVED_CAP = 128;

export type CombatFeedbackKind =
  | 'full_hit'
  | 'crit_hit'
  | 'sword_blocked_hit'
  | 'partial_hit'
  | 'minecart_break'
  | 'immune'
  | 'protected'
  | 'miss'
  | 'occluded'
  | 'out_of_reach'
  | 'network_denied'
  | 'duplicate_response'
  | 'unmatched_session';

export interface PendingAttackFeedbackEntry {
  readonly actionSeq: number;
  readonly clickId?: number;
  readonly sentAtMs: number;
  readonly targetId?: string;
  readonly targetEpoch?: number;
}

export interface CombatFeedbackDecision {
  readonly actionSeq: number;
  readonly clickId?: number;
  readonly targetId?: string;
  readonly targetKind?: 'player' | 'mob' | 'minecart';
  readonly kind: CombatFeedbackKind;
  readonly confirmedDamage: boolean;
  readonly shouldPlayHitSound: boolean;
  readonly shouldSpawnCritParticles: boolean;
  readonly soundPitch?: number;
  readonly soundVolume?: number;
  readonly damageDealt?: number;
  readonly fullHurt?: boolean;
  readonly critical: boolean;
  readonly swordBlocked: boolean;
  readonly killed: boolean;
  readonly targetHurtSeq?: number;
  readonly resolvedServerTick?: number;
  readonly targetEpoch?: number;
  /** Provisional replies must not consume the pending attack. */
  readonly provisional?: boolean;
  readonly duplicate: boolean;
  readonly unmatched: boolean;
}

/**
 * Pure, authoritative classifier for `action_result` (`kind === 'attack'`).
 * Never trusts `ok: true` alone — distinguishes actual applied damage from
 * miss, hurt-resistance immunity, claim/peaceful/duel denial, occlusion,
 * reach failure, and stale/network rejection.
 */
export function classifyCombatActionResult(
  message: Pick<ServerActionResultMessage, 'actionSeq' | 'ok' | 'reason' | 'combat'>,
  pending?: PendingAttackFeedbackEntry,
): CombatFeedbackDecision {
  const combat: CombatActionDiagnostics | undefined = message.combat;
  const targetId = combat?.targetId ?? pending?.targetId;
  const targetKind = combat?.targetKind;
  const base = {
    actionSeq: message.actionSeq,
    ...(pending?.clickId !== undefined ? { clickId: pending.clickId } : {}),
    ...(targetId ? { targetId } : {}),
    ...(targetKind ? { targetKind } : {}),
    ...(combat?.damageDealt !== undefined ? { damageDealt: combat.damageDealt } : {}),
    ...(combat?.fullHurt !== undefined ? { fullHurt: combat.fullHurt } : {}),
    critical: combat?.critical === true,
    swordBlocked: combat?.swordBlocked === true,
    killed: combat?.killed === true,
    ...(combat?.targetHurtSeq !== undefined ? { targetHurtSeq: combat.targetHurtSeq } : {}),
    ...(combat?.resolvedServerTick !== undefined ? { resolvedServerTick: combat.resolvedServerTick } : {}),
    duplicate: false,
    unmatched: pending === undefined,
  };

  if (!message.ok) {
    return {
      ...base,
      kind: 'network_denied',
      confirmedDamage: false,
      shouldPlayHitSound: false,
      shouldSpawnCritParticles: false,
    };
  }

  const result = combat?.result;
  if (result === 'hit') {
    if (targetKind === 'minecart') {
      return {
        ...base,
        kind: 'minecart_break',
        confirmedDamage: false,
        shouldPlayHitSound: false,
        shouldSpawnCritParticles: false,
      };
    }
    // A full hurt event or a kill flag is not damage. Confirmation requires a
    // finite, strictly positive authoritative amount (hearts and absorption).
    const dealt = combat?.damageDealt;
    const damageApplied = typeof dealt === 'number' && Number.isFinite(dealt) && dealt > 0;
    if (!damageApplied) {
      return {
        ...base,
        kind: 'immune',
        confirmedDamage: false,
        shouldPlayHitSound: false,
        shouldSpawnCritParticles: false,
      };
    }
    const partial = combat?.fullHurt === false;
    const critical = combat?.critical === true;
    const swordBlocked = combat?.swordBlocked === true;
    const kind: CombatFeedbackKind = partial
      ? 'partial_hit'
      : critical
        ? 'crit_hit'
        : swordBlocked
          ? 'sword_blocked_hit'
          : 'full_hit';
    const soundPitch = partial ? 0.95 : critical ? 1.12 : swordBlocked ? 0.86 : 1;
    const soundVolume = partial ? 0.78 : critical ? 1.05 : swordBlocked ? 0.85 : 1;
    return {
      ...base,
      kind,
      confirmedDamage: true,
      shouldPlayHitSound: true,
      shouldSpawnCritParticles: critical && !partial,
      soundPitch,
      soundVolume,
    };
  }

  if (result === 'immune') {
    return { ...base, kind: 'immune', confirmedDamage: false, shouldPlayHitSound: false, shouldSpawnCritParticles: false };
  }
  if (result === 'blocked') {
    return { ...base, kind: 'protected', confirmedDamage: false, shouldPlayHitSound: false, shouldSpawnCritParticles: false };
  }
  if (result === 'miss') {
    return { ...base, kind: 'miss', confirmedDamage: false, shouldPlayHitSound: false, shouldSpawnCritParticles: false };
  }
  if (result === 'occluded') {
    return { ...base, kind: 'occluded', confirmedDamage: false, shouldPlayHitSound: false, shouldSpawnCritParticles: false };
  }
  if (result === 'out_of_reach') {
    return { ...base, kind: 'out_of_reach', confirmedDamage: false, shouldPlayHitSound: false, shouldSpawnCritParticles: false };
  }
  return { ...base, kind: 'network_denied', confirmedDamage: false, shouldPlayHitSound: false, shouldSpawnCritParticles: false };
}

/** True only when an authoritative hurt counter advances. The first sample is a baseline. */
export function shouldPlayAuthoritativeHurt(
  previous: number | undefined,
  next: number | undefined,
): boolean {
  return previous !== undefined
    && next !== undefined
    && Number.isFinite(previous)
    && Number.isFinite(next)
    && next > previous;
}

/**
 * Per-session bounded correlation tracker for outbound sequenced attacks and
 * inbound `action_result` messages. Deduplicates repeated actionSeq responses,
 * supports out-of-order arrivals, and isolates sessions across reconnects.
 */
export class AttackFeedbackTracker {
  private readonly pending = new Map<number, PendingAttackFeedbackEntry>();
  private readonly resolvedOrder: number[] = [];
  private readonly resolvedSet = new Set<number>();

  get pendingCount(): number {
    return this.pending.size;
  }

  reset(): void {
    this.pending.clear();
    this.resolvedOrder.length = 0;
    this.resolvedSet.clear();
  }

  trackSent(entry: PendingAttackFeedbackEntry): void {
    if (this.pending.size >= ATTACK_FEEDBACK_PENDING_CAP) {
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.pending.delete(oldest);
    }
    this.pending.set(entry.actionSeq, entry);
  }

  resolve(
    message: Pick<ServerActionResultMessage, 'actionSeq' | 'ok' | 'reason' | 'combat'>,
  ): CombatFeedbackDecision {
    if (message.ok === false && (message.reason === 'duplicate' || message.reason === 'pending')) {
      const pending = this.pending.get(message.actionSeq);
      return {
        actionSeq: message.actionSeq,
        ...(pending?.clickId !== undefined ? { clickId: pending.clickId } : {}),
        ...(message.combat?.targetId ?? pending?.targetId ? { targetId: message.combat?.targetId ?? pending?.targetId } : {}),
        kind: 'duplicate_response',
        confirmedDamage: false,
        shouldPlayHitSound: false,
        shouldSpawnCritParticles: false,
        critical: false,
        swordBlocked: false,
        killed: false,
        duplicate: true,
        provisional: true,
        unmatched: false,
      };
    }

    if (this.resolvedSet.has(message.actionSeq)) {
      return {
        actionSeq: message.actionSeq,
        ...(message.combat?.targetId ? { targetId: message.combat.targetId } : {}),
        ...(message.combat?.targetKind ? { targetKind: message.combat.targetKind } : {}),
        kind: 'duplicate_response',
        confirmedDamage: false,
        shouldPlayHitSound: false,
        shouldSpawnCritParticles: false,
        critical: false,
        swordBlocked: false,
        killed: false,
        duplicate: true,
        unmatched: false,
      };
    }

    const pending = this.pending.get(message.actionSeq);
    if (pending) {
      this.pending.delete(message.actionSeq);
      this.markResolved(message.actionSeq);
      return {
        ...classifyCombatActionResult(message, pending),
        ...(pending.targetEpoch !== undefined ? { targetEpoch: pending.targetEpoch } : {}),
      };
    }

    // Response does not match any sent attack in this session (e.g., stale packet from previous session).
    this.markResolved(message.actionSeq);
    const classified = classifyCombatActionResult(message, undefined);
    return {
      ...classified,
      kind: 'unmatched_session',
      confirmedDamage: false,
      shouldPlayHitSound: false,
      shouldSpawnCritParticles: false,
      unmatched: true,
    };
  }

  private markResolved(actionSeq: number): void {
    this.resolvedSet.add(actionSeq);
    this.resolvedOrder.push(actionSeq);
    if (this.resolvedOrder.length > ATTACK_FEEDBACK_RESOLVED_CAP) {
      const oldest = this.resolvedOrder.shift();
      if (oldest !== undefined) this.resolvedSet.delete(oldest);
    }
  }
}
