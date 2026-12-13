import { TICK_RATE } from '../core/constants';
import { PROTOCOL_VERSION, SIMULATION_REVISION, currentBuildId } from '../../shared/compatibility';
import type {
  CombatActionDiagnostics,
  CombatStaleReason,
  PlayerSessionDiag,
} from '../../shared/protocol';
import type { AckRejectReason, ReconcileKind } from './localMotionDiagnostics';
import type { RemoteInterpDiagnostics } from './remotePlayerInterpolation';

export const PVP_DIAG_SCHEMA_VERSION = 3;
export const PVP_DIAG_ATTACK_RING_CAP = 128;
export const PVP_DIAG_RECONCILE_RING_CAP = 64;
export const PVP_DIAG_PENDING_CAP = 64;
export const PVP_DIAG_METRIC_WINDOW = 128;

const TICK_MS = 1000 / TICK_RATE;

function queryFlag(name: string, search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const value = params.get(name);
  return value === '1' || value === 'true';
}

export function isPvpDiagQueryEnabled(
  search = typeof location === 'undefined' ? '' : location.search,
): boolean {
  return queryFlag('pvpDiag', search) || queryFlag('pvpdiag', search);
}

export function isPvpDiagVerboseQueryEnabled(
  search = typeof location === 'undefined' ? '' : location.search,
): boolean {
  return queryFlag('pvpDiagVerbose', search) || queryFlag('pvpdiagverbose', search);
}

export interface MetricSummary {
  readonly count: number;
  readonly last: number | null;
  readonly avg: number | null;
  readonly min: number | null;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly max: number | null;
}

class BoundedMetricSeries {
  private count = 0;
  private sum = 0;
  private min = Number.POSITIVE_INFINITY;
  private max = Number.NEGATIVE_INFINITY;
  private last: number | null = null;
  private readonly ring: number[] = [];
  private cursor = 0;

  constructor(private readonly cap = PVP_DIAG_METRIC_WINDOW) {}

  reset(): void {
    this.count = 0;
    this.sum = 0;
    this.min = Number.POSITIVE_INFINITY;
    this.max = Number.NEGATIVE_INFINITY;
    this.last = null;
    this.ring.length = 0;
    this.cursor = 0;
  }

  push(value: number): void {
    if (!Number.isFinite(value)) return;
    this.count += 1;
    this.sum += value;
    if (value < this.min) this.min = value;
    if (value > this.max) this.max = value;
    this.last = value;
    if (this.ring.length < this.cap) {
      this.ring.push(value);
    } else {
      this.ring[this.cursor] = value;
      this.cursor = (this.cursor + 1) % this.cap;
    }
  }

  summary(): MetricSummary {
    if (this.count === 0) {
      return { count: 0, last: null, avg: null, min: null, p50: null, p95: null, max: null };
    }
    const sorted = this.ring.slice().sort((a, b) => a - b);
    const pct = (p: number): number => {
      const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
      return sorted[idx]!;
    };
    return {
      count: this.count,
      last: this.last,
      avg: this.sum / this.count,
      min: this.min,
      p50: pct(0.5),
      p95: pct(0.95),
      max: this.max,
    };
  }
}

export interface ClickTrace {
  readonly id: number;
  readonly source: 'mouse' | 'touch';
  readonly frame: number;
  readonly frameCommand: number;
  readonly fraction: number;
  readonly waitMs: number;
  readonly slot: number;
  readonly epoch: number;
  readonly frameAgeMs?: number;
  readonly shadow: 'before_input' | 'same' | 'new_only' | 'old_only' | 'different';
}

export type ClickDisposition = 'queued' | 'overflow' | 'expired' | 'invalidated' | 'noFrame' | 'slotChanged';

function emptyClicks() {
  return { physical: 0, queued: 0, overflow: 0, expired: 0, invalidated: 0, noFrame: 0, slotChanged: 0 };
}

export interface PvpAttackEventRecord {
  readonly click?: ClickTrace;
  readonly actionSeq: number;
  readonly commandSeq: number;
  readonly sentAtMs: number;
  readonly responseAtMs?: number;
  readonly responseLatencyMs?: number;
  readonly hasTarget: boolean;
  readonly targetIdShort?: string;
  readonly requestedRenderTick?: number;
  readonly resolvedRenderTick?: number;
  readonly receivedServerTick?: number;
  readonly resolvedServerTick?: number;
  readonly rewindTicks?: number;
  readonly pendingTicks?: number;
  readonly ok?: boolean;
  readonly result: string;
  readonly reason?: string;
  readonly staleReason?: CombatStaleReason;
  readonly distance?: number;
  readonly damageDealt?: number;
  readonly fullHurt?: boolean;
  readonly critical?: boolean;
  readonly swordBlocked?: boolean;
  readonly killed?: boolean;
  readonly targetHurtSeq?: number;
  readonly feedbackKind?: string;
  readonly feedbackLatencyMs?: number;
  readonly aimYaw?: number;
  readonly aimPitch?: number;
  readonly eyeOffsetDist?: number;
  readonly eyeOffsetXz?: number;
  readonly eyeOffsetY?: number;
  readonly remoteDelayMs?: number;
}

export interface PvpReconcileEventRecord {
  readonly atMs: number;
  readonly serverTick?: number;
  readonly ackSeq?: number;
  readonly kind: ReconcileKind;
  readonly rejectReason: AckRejectReason;
  readonly xz: number;
  readonly y: number;
  readonly speed: number;
  readonly predictedKb?: boolean;
  readonly snapshotKb?: boolean;
  readonly postKnockback: boolean;
}

export interface PvpOutcomeCounts {
  hit: number;
  miss: number;
  immune: number;
  blocked: number;
  occluded: number;
  out_of_reach: number;
  stale: number;
  pending_timeout: number;
  command_overload: number;
  duplicate: number;
  dead: number;
  invalid: number;
  duel: number;
  slot: number;
  other: number;
}

export interface PvpDiagnosticsReport {
  readonly schemaVersion: number;
  readonly clientBuildId?: string;
  readonly protocol?: number;
  readonly simulationRevision?: number;
  readonly generatedAtIso: string;
  readonly sessionDurationMs: number;
  readonly enabled: boolean;
  readonly verbose: boolean;
  readonly clicks: Readonly<ReturnType<typeof emptyClicks>>;
  readonly attacks: {
    readonly attempts: number;
    readonly sent: number;
    readonly notSent: number;
    readonly responses: number;
    readonly unmatchedResponses: number;
    readonly inFlight: number;
    readonly unansweredEvicted: number;
    readonly disconnectedPending: number;
    readonly noTarget: number;
    readonly results: Readonly<PvpOutcomeCounts>;
    readonly staleReasons: Readonly<Record<string, number>>;
  };
  readonly timing: {
    readonly attackResponseMs: MetricSummary;
    readonly rttMs: MetricSummary;
    readonly rewindTicks: MetricSummary;
    readonly rewindMs: MetricSummary;
    /** Age of a rejected pose. Not an applied rewind. */
    readonly requestedAgeTicks: MetricSummary;
    readonly pendingTicks: MetricSummary;
    readonly pendingMs: MetricSummary;
  };
  readonly movement: {
    readonly accepts: number;
    readonly corrections: number;
    readonly snaps: number;
    readonly ignored: number;
    readonly byRejectReason: Readonly<Record<string, number>>;
    readonly errorXz: MetricSummary;
    readonly errorY: MetricSummary;
    readonly errorDist: MetricSummary;
    readonly knockbackImpulses: number;
    /**
     * Basis for `knockbackImpulses`: counts `meleeKnockback` false->true edges plus
     * `presentation.hurtSeq` advances (or pure-speed impulse fallback when `hurtSeq`
     * is absent) while `meleeKnockback === true`. Because snapshots carry a boolean
     * mode rather than a dedicated knockback sequence counter, coalesced hits in a
     * single dropped snapshot or a non-melee `fullHurt` during knockback can differ by ±1.
     */
    readonly knockbackImpulsesBasis: 'edge_plus_hurt_seq' | 'melee_knockback_seq';
    readonly postKnockbackCorrections: number;
    readonly postKnockbackXzCorrections: number;
    readonly maxPostKnockbackErrorXz: number;
  };
  readonly cameraEye: {
    readonly offsetDist: MetricSummary;
    readonly offsetXz: MetricSummary;
    readonly offsetY: MetricSummary;
    readonly lookDivergenceRad: MetricSummary;
  };
  readonly remoteInterp: {
    readonly renderDelayMs: MetricSummary;
    readonly bufferDepthMs: MetricSummary;
    readonly jitterP95Ms: MetricSummary;
    readonly extrapolationMs: MetricSummary;
    readonly lastMode: string;
    readonly lastBufferDepth: number;
    readonly lastUnderflowsPerSec: number;
  };
  readonly serverQueue: {
    readonly lastDepth: number | null;
    readonly maxDepth: number;
    readonly lastPendingMelee: number | null;
    readonly maxPendingMelee: number;
    readonly lastCompacted: number | null;
    readonly lastOverload: number | null;
  };
  readonly feel: {
    readonly clickToSwingMs: MetricSummary;
    readonly clickToSendMs: MetricSummary;
    readonly clickToConfirmMs: MetricSummary;
    readonly confirmToFeedbackMs: MetricSummary;
    readonly hurtFlashVsKnockbackMs: MetricSummary;
    readonly hurtFlashAbsOffsetMs: MetricSummary;
    readonly duplicateEffects: {
      readonly sound: number;
      readonly hurtFlash: number;
      readonly swing: number;
    };
    readonly falseConfirms: number;
    readonly lostConfirms: number;
    readonly confirmations: {
      readonly fullDamage: number;
      readonly partialDamage: number;
      readonly swordBlocked: number;
      readonly critical: number;
      readonly kills: number;
      readonly noDamage: number;
    };
  };
  readonly recentAttacks: readonly PvpAttackEventRecord[];
  readonly recentReconciles: readonly PvpReconcileEventRecord[];
}

interface PendingAttackEntry {
  readonly click?: ClickTrace;
  readonly actionSeq: number;
  readonly commandSeq: number;
  readonly sentAtLocalMs: number;
  readonly sessionOffsetMs: number;
  readonly hasTarget: boolean;
  readonly targetIdShort?: string;
  readonly requestedRenderTick?: number;
  readonly aimYaw?: number;
  readonly aimPitch?: number;
  readonly eyeOffsetDist?: number;
  readonly eyeOffsetXz?: number;
  readonly eyeOffsetY?: number;
  readonly remoteDelayMs?: number;
}

function emptyOutcomeCounts(): PvpOutcomeCounts {
  return {
    hit: 0,
    miss: 0,
    immune: 0,
    blocked: 0,
    occluded: 0,
    out_of_reach: 0,
    stale: 0,
    pending_timeout: 0,
    command_overload: 0,
    duplicate: 0,
    dead: 0,
    invalid: 0,
    duel: 0,
    slot: 0,
    other: 0,
  };
}

function sanitizeShortId(id: string | undefined): string | undefined {
  if (!id || typeof id !== 'string') return undefined;
  return id.slice(0, 8);
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function pushBoundedRing<T>(ring: T[], value: T, cap: number): void {
  if (ring.length >= cap) ring.shift();
  ring.push(value);
}

function classifyOutcomeKey(
  ok: boolean,
  reason: string | undefined,
  combat: CombatActionDiagnostics | undefined,
): keyof PvpOutcomeCounts {
  const combatResult = combat?.result;
  if (combatResult === 'hit') return 'hit';
  if (combatResult === 'miss') return 'miss';
  if (combatResult === 'immune') return 'immune';
  if (combatResult === 'blocked') return 'blocked';
  if (combatResult === 'occluded') return 'occluded';
  if (combatResult === 'out_of_reach') return 'out_of_reach';
  if (combatResult === 'pending_timeout') return 'pending_timeout';
  if (combatResult === 'command_overload') return 'command_overload';
  if (combatResult === 'stale') {
    if (reason === 'dead') return 'dead';
    if (reason === 'slot') return 'slot';
    return 'stale';
  }
  if (!ok) {
    if (reason === 'duplicate') return 'duplicate';
    if (reason === 'dead') return 'dead';
    if (reason === 'invalid') return 'invalid';
    if (reason === 'duel') return 'duel';
    if (reason === 'slot') return 'slot';
    if (reason === 'command_overload') return 'command_overload';
    if (reason === 'stale') return 'stale';
  }
  return 'other';
}

function fmtOpt(value: number | null, digits = 1): string {
  return value === null || !Number.isFinite(value) ? '—' : value.toFixed(digits);
}

/**
 * Bounded, toggleable PvP & movement session diagnostics collector.
 * Node-safe: no Three/DOM/IndexedDB/fs dependencies.
 * Never subtracts performance.now() across machines; never stores auth tokens.
 */
export class PvpDiagnosticsCollector {
  private _enabled: boolean;
  private _verbose: boolean;
  private sessionStartedAt = nowMs();

  private clicks = emptyClicks();
  private attempts = 0;
  private sent = 0;
  private notSent = 0;
  private responses = 0;
  private unmatchedResponses = 0;
  private unansweredEvicted = 0;
  private disconnectedPending = 0;
  private noTarget = 0;
  private results: PvpOutcomeCounts = emptyOutcomeCounts();
  private staleReasons = new Map<string, number>();

  private readonly pendingBySeq = new Map<number, PendingAttackEntry>();
  private readonly attackRing: PvpAttackEventRecord[] = [];
  private readonly reconcileRing: PvpReconcileEventRecord[] = [];

  private readonly attackResponseMs = new BoundedMetricSeries();
  private readonly rttMs = new BoundedMetricSeries();
  private readonly rewindTicks = new BoundedMetricSeries();
  private readonly requestedAgeTicks = new BoundedMetricSeries();
  private readonly rewindMs = new BoundedMetricSeries();
  private readonly pendingTicks = new BoundedMetricSeries();
  private readonly pendingMs = new BoundedMetricSeries();

  private recAccepts = 0;
  private recCorrections = 0;
  private recSnaps = 0;
  private recIgnored = 0;
  private readonly recByReject = new Map<string, number>();
  private readonly recErrorXz = new BoundedMetricSeries();
  private readonly recErrorY = new BoundedMetricSeries();
  private readonly recErrorDist = new BoundedMetricSeries();

  private kbTrackingActive = false;
  private lastSeenHurtSeq: number | undefined = undefined;
  private lastKnockbackSeq: number | undefined = undefined;
  private kbImpulses = 0;
  private postKbCorrections = 0;
  private postKbXzCorrections = 0;
  private maxPostKbErrorXz = 0;

  private readonly eyeOffsetDist = new BoundedMetricSeries();
  private readonly eyeOffsetXz = new BoundedMetricSeries();
  private readonly eyeOffsetY = new BoundedMetricSeries();
  private readonly lookDivergenceRad = new BoundedMetricSeries();

  private readonly remoteDelayMs = new BoundedMetricSeries();
  private readonly remoteBufferDepthMs = new BoundedMetricSeries();
  private readonly remoteJitterP95Ms = new BoundedMetricSeries();
  private readonly remoteExtrapolationMs = new BoundedMetricSeries();
  private lastRemoteMode = 'empty';
  private lastRemoteBufferDepth = 0;
  private lastRemoteUnderflows = 0;

  private lastQueueDepth: number | null = null;
  private maxQueueDepth = 0;
  private lastPendingMelee: number | null = null;
  private maxPendingMelee = 0;
  private lastQueueCompacted: number | null = null;
  private lastQueueOverload: number | null = null;

  private readonly clickToSwingMs = new BoundedMetricSeries();
  private readonly clickToSendMs = new BoundedMetricSeries();
  private readonly clickToConfirmMs = new BoundedMetricSeries();
  private readonly confirmToFeedbackMs = new BoundedMetricSeries();
  private readonly hurtFlashVsKnockbackMs = new BoundedMetricSeries();
  private readonly hurtFlashAbsOffsetMs = new BoundedMetricSeries();
  private duplicateSound = 0;
  private duplicateHurtFlash = 0;
  private duplicateSwing = 0;
  private falseConfirms = 0;
  private lostConfirms = 0;
  private confirmFullDamage = 0;
  private confirmPartialDamage = 0;
  private confirmSwordBlocked = 0;
  private confirmCritical = 0;
  private confirmKills = 0;
  private confirmNoDamage = 0;

  constructor(options?: { readonly enabled?: boolean; readonly verbose?: boolean }) {
    this._enabled = options?.enabled ?? isPvpDiagQueryEnabled();
    this._verbose = options?.verbose ?? isPvpDiagVerboseQueryEnabled();
  }

  get enabled(): boolean {
    return this._enabled;
  }

  get verbose(): boolean {
    return this._verbose;
  }

  setEnabled(enabled: boolean): void {
    this._enabled = enabled;
  }

  toggle(): boolean {
    this._enabled = !this._enabled;
    return this._enabled;
  }

  setVerbose(verbose: boolean): void {
    this._verbose = verbose;
  }

  reset(now = nowMs()): void {
    this.sessionStartedAt = now;
    this.clicks = emptyClicks();
    this.attempts = 0;
    this.sent = 0;
    this.notSent = 0;
    this.responses = 0;
    this.unmatchedResponses = 0;
    this.unansweredEvicted = 0;
    this.disconnectedPending = 0;
    this.noTarget = 0;
    this.results = emptyOutcomeCounts();
    this.staleReasons.clear();
    this.pendingBySeq.clear();
    this.attackRing.length = 0;
    this.reconcileRing.length = 0;
    this.attackResponseMs.reset();
    this.rttMs.reset();
    this.rewindTicks.reset();
    this.requestedAgeTicks.reset();
    this.rewindMs.reset();
    this.pendingTicks.reset();
    this.pendingMs.reset();
    this.recAccepts = 0;
    this.recCorrections = 0;
    this.recSnaps = 0;
    this.recIgnored = 0;
    this.recByReject.clear();
    this.recErrorXz.reset();
    this.recErrorY.reset();
    this.recErrorDist.reset();
    this.kbTrackingActive = false;
    this.lastSeenHurtSeq = undefined;
    this.lastKnockbackSeq = undefined;
    this.kbImpulses = 0;
    this.postKbCorrections = 0;
    this.postKbXzCorrections = 0;
    this.maxPostKbErrorXz = 0;
    this.eyeOffsetDist.reset();
    this.eyeOffsetXz.reset();
    this.eyeOffsetY.reset();
    this.lookDivergenceRad.reset();
    this.remoteDelayMs.reset();
    this.remoteBufferDepthMs.reset();
    this.remoteJitterP95Ms.reset();
    this.remoteExtrapolationMs.reset();
    this.lastRemoteMode = 'empty';
    this.lastRemoteBufferDepth = 0;
    this.lastRemoteUnderflows = 0;
    this.lastQueueDepth = null;
    this.maxQueueDepth = 0;
    this.lastPendingMelee = null;
    this.maxPendingMelee = 0;
    this.lastQueueCompacted = null;
    this.lastQueueOverload = null;
    this.clickToSwingMs.reset();
    this.clickToSendMs.reset();
    this.clickToConfirmMs.reset();
    this.confirmToFeedbackMs.reset();
    this.hurtFlashVsKnockbackMs.reset();
    this.hurtFlashAbsOffsetMs.reset();
    this.duplicateSound = 0;
    this.duplicateHurtFlash = 0;
    this.duplicateSwing = 0;
    this.falseConfirms = 0;
    this.lostConfirms = 0;
    this.confirmFullDamage = 0;
    this.confirmPartialDamage = 0;
    this.confirmSwordBlocked = 0;
    this.confirmCritical = 0;
    this.confirmKills = 0;
    this.confirmNoDamage = 0;
  }

  noteClick(disposition: ClickDisposition): void {
    if (!this._enabled) return;
    if (disposition === 'queued' || disposition === 'overflow' || disposition === 'noFrame') this.clicks.physical++;
    this.clicks[disposition]++;
  }

  noteAttackAttempt(input: {
    readonly click?: ClickTrace;
    readonly actionSeq: number;
    readonly commandSeq: number;
    readonly sent: boolean;
    readonly targetId?: string;
    readonly requestedRenderTick?: number;
    readonly aimYaw?: number;
    readonly aimPitch?: number;
    readonly eyeOffset?: { readonly dist: number; readonly xz: number; readonly y: number };
    readonly remoteDelayMs?: number;
    readonly now?: number;
  }): void {
    if (!this._enabled) return;
    const at = input.now ?? nowMs();
    const hasTarget = typeof input.targetId === 'string' && input.targetId.length > 0;
    this.attempts += 1;
    if (!input.sent) {
      this.notSent += 1;
      pushBoundedRing(this.attackRing, {
        click: input.click,
        actionSeq: input.actionSeq,
        commandSeq: input.commandSeq,
        sentAtMs: Math.max(0, at - this.sessionStartedAt),
        hasTarget,
        ...(hasTarget ? { targetIdShort: sanitizeShortId(input.targetId) } : {}),
        ...(input.requestedRenderTick !== undefined ? { requestedRenderTick: input.requestedRenderTick } : {}),
        result: 'not_sent',
      }, PVP_DIAG_ATTACK_RING_CAP);
      return;
    }
    this.sent += 1;
    if (input.click && Number.isFinite(input.click.waitMs) && input.click.waitMs >= 0) {
      this.clickToSendMs.push(input.click.waitMs);
    }
    if (!hasTarget) this.noTarget += 1;
    if (this.pendingBySeq.size >= PVP_DIAG_PENDING_CAP) {
      const oldestKey = this.pendingBySeq.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this.pendingBySeq.get(oldestKey);
        this.pendingBySeq.delete(oldestKey);
        this.unansweredEvicted += 1;
        if (evicted) {
          pushBoundedRing(this.attackRing, {
            click: evicted.click,
            actionSeq: evicted.actionSeq,
            commandSeq: evicted.commandSeq,
            sentAtMs: evicted.sessionOffsetMs,
            hasTarget: evicted.hasTarget,
            ...(evicted.targetIdShort ? { targetIdShort: evicted.targetIdShort } : {}),
            ...(evicted.requestedRenderTick !== undefined ? { requestedRenderTick: evicted.requestedRenderTick } : {}),
            result: 'unanswered',
          }, PVP_DIAG_ATTACK_RING_CAP);
        }
      }
    }
    this.pendingBySeq.set(input.actionSeq, {
      click: input.click,
      actionSeq: input.actionSeq,
      commandSeq: input.commandSeq,
      sentAtLocalMs: at,
      sessionOffsetMs: Math.max(0, at - this.sessionStartedAt),
      hasTarget,
      targetIdShort: sanitizeShortId(input.targetId),
      requestedRenderTick: input.requestedRenderTick,
      aimYaw: input.aimYaw,
      aimPitch: input.aimPitch,
      eyeOffsetDist: input.eyeOffset?.dist,
      eyeOffsetXz: input.eyeOffset?.xz,
      eyeOffsetY: input.eyeOffset?.y,
      remoteDelayMs: input.remoteDelayMs,
    });
  }

  noteDisconnected(now = nowMs()): void {
    if (!this._enabled || this.pendingBySeq.size === 0) return;
    const atOffset = Math.max(0, now - this.sessionStartedAt);
    for (const pending of this.pendingBySeq.values()) {
      this.disconnectedPending += 1;
      pushBoundedRing(this.attackRing, {
        click: pending.click,
        actionSeq: pending.actionSeq,
        commandSeq: pending.commandSeq,
        sentAtMs: pending.sessionOffsetMs,
        responseAtMs: atOffset,
        hasTarget: pending.hasTarget,
        ...(pending.targetIdShort ? { targetIdShort: pending.targetIdShort } : {}),
        ...(pending.requestedRenderTick !== undefined ? { requestedRenderTick: pending.requestedRenderTick } : {}),
        result: 'disconnected',
      }, PVP_DIAG_ATTACK_RING_CAP);
    }
    this.pendingBySeq.clear();
  }

  noteAttackResponse(input: {
    readonly actionSeq: number;
    readonly ok: boolean;
    readonly reason?: string;
    readonly combat?: CombatActionDiagnostics;
    readonly feedback?: {
      readonly kind?: string;
      readonly latencyMs?: number;
      readonly resolvedServerTick?: number;
      readonly targetHurtSeq?: number;
      readonly damageDealt?: number;
      readonly fullHurt?: boolean;
      readonly critical?: boolean;
      readonly swordBlocked?: boolean;
      readonly killed?: boolean;
    };
    readonly now?: number;
  }): void {
    if (!this._enabled) return;
    const at = input.now ?? nowMs();
    this.responses += 1;
    const pending = this.pendingBySeq.get(input.actionSeq);
    if (pending) this.pendingBySeq.delete(input.actionSeq);
    else this.unmatchedResponses += 1;

    const responseLatencyMs = pending ? Math.max(0, at - pending.sentAtLocalMs) : undefined;
    if (responseLatencyMs !== undefined) {
      this.attackResponseMs.push(responseLatencyMs);
      if (pending?.click && Number.isFinite(pending.click.waitMs) && pending.click.waitMs >= 0) {
        this.clickToConfirmMs.push(pending.click.waitMs + responseLatencyMs);
      }
    }
    if (input.feedback?.latencyMs !== undefined && Number.isFinite(input.feedback.latencyMs) && input.feedback.latencyMs >= 0) {
      this.confirmToFeedbackMs.push(input.feedback.latencyMs);
    }

    const combat = input.combat;
    const geometryApplied = combat?.result === 'hit'
      || combat?.result === 'immune'
      || combat?.result === 'miss'
      || combat?.result === 'blocked'
      || combat?.result === 'occluded'
      || combat?.result === 'out_of_reach';
    if (geometryApplied && combat?.rewindTicks !== undefined && Number.isFinite(combat.rewindTicks)) {
      this.rewindTicks.push(combat.rewindTicks);
      this.rewindMs.push(combat.rewindTicks * TICK_MS);
    } else if (
      geometryApplied
      && combat?.receivedServerTick !== undefined
      && combat?.requestedRenderTick !== undefined
      && Number.isFinite(combat.receivedServerTick)
      && Number.isFinite(combat.requestedRenderTick)
    ) {
      const age = combat.receivedServerTick - combat.requestedRenderTick;
      this.rewindTicks.push(age);
      this.rewindMs.push(age * TICK_MS);
    } else if (
      !geometryApplied
      && combat?.receivedServerTick !== undefined
      && combat.requestedRenderTick !== undefined
      && Number.isFinite(combat.receivedServerTick)
      && Number.isFinite(combat.requestedRenderTick)
    ) {
      this.requestedAgeTicks.push(combat.receivedServerTick - combat.requestedRenderTick);
    }

    if (combat?.pendingTicks !== undefined && Number.isFinite(combat.pendingTicks)) {
      this.pendingTicks.push(combat.pendingTicks);
      this.pendingMs.push(combat.pendingTicks * TICK_MS);
    }

    const key = classifyOutcomeKey(input.ok, input.reason, combat);
    this.results[key] += 1;
    if (key === 'stale' || combat?.result === 'stale') {
      const staleKey = combat?.staleReason ?? 'unspecified';
      this.staleReasons.set(staleKey, (this.staleReasons.get(staleKey) ?? 0) + 1);
    }

    const record: PvpAttackEventRecord = {
      click: pending?.click,
      actionSeq: input.actionSeq,
      commandSeq: pending?.commandSeq ?? -1,
      sentAtMs: pending?.sessionOffsetMs ?? Math.max(0, at - this.sessionStartedAt),
      responseAtMs: Math.max(0, at - this.sessionStartedAt),
      ...(responseLatencyMs !== undefined ? { responseLatencyMs } : {}),
      hasTarget: pending?.hasTarget ?? Boolean(combat?.targetId),
      ...(pending?.targetIdShort || combat?.targetId
        ? { targetIdShort: pending?.targetIdShort ?? sanitizeShortId(combat?.targetId) }
        : {}),
      ...(combat?.requestedRenderTick !== undefined
        ? { requestedRenderTick: combat.requestedRenderTick }
        : pending?.requestedRenderTick !== undefined
          ? { requestedRenderTick: pending.requestedRenderTick }
          : {}),
      ...(combat?.resolvedRenderTick !== undefined ? { resolvedRenderTick: combat.resolvedRenderTick } : {}),
      ...(combat?.receivedServerTick !== undefined ? { receivedServerTick: combat.receivedServerTick } : {}),
      ...(input.feedback?.resolvedServerTick !== undefined ? { resolvedServerTick: input.feedback.resolvedServerTick } : {}),
      ...(combat?.rewindTicks !== undefined ? { rewindTicks: combat.rewindTicks } : {}),
      ...(combat?.pendingTicks !== undefined ? { pendingTicks: combat.pendingTicks } : {}),
      ok: input.ok,
      result: combat?.result ?? (input.ok ? 'accepted' : `rejected:${input.reason ?? 'unknown'}`),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(combat?.staleReason ? { staleReason: combat.staleReason } : {}),
      ...(combat?.distance !== undefined ? { distance: combat.distance } : {}),
      ...(input.feedback?.damageDealt !== undefined ? { damageDealt: input.feedback.damageDealt } : {}),
      ...(input.feedback?.fullHurt !== undefined ? { fullHurt: input.feedback.fullHurt } : {}),
      ...(input.feedback?.critical !== undefined ? { critical: input.feedback.critical } : {}),
      ...(input.feedback?.swordBlocked !== undefined ? { swordBlocked: input.feedback.swordBlocked } : {}),
      ...(input.feedback?.killed !== undefined ? { killed: input.feedback.killed } : {}),
      ...(input.feedback?.targetHurtSeq !== undefined ? { targetHurtSeq: input.feedback.targetHurtSeq } : {}),
      ...(input.feedback?.kind ? { feedbackKind: input.feedback.kind } : {}),
      ...(input.feedback?.latencyMs !== undefined ? { feedbackLatencyMs: input.feedback.latencyMs } : {}),
      ...(pending?.aimYaw !== undefined ? { aimYaw: pending.aimYaw } : {}),
      ...(pending?.aimPitch !== undefined ? { aimPitch: pending.aimPitch } : {}),
      ...(pending?.eyeOffsetDist !== undefined ? { eyeOffsetDist: pending.eyeOffsetDist } : {}),
      ...(pending?.eyeOffsetXz !== undefined ? { eyeOffsetXz: pending.eyeOffsetXz } : {}),
      ...(pending?.eyeOffsetY !== undefined ? { eyeOffsetY: pending.eyeOffsetY } : {}),
      ...(pending?.remoteDelayMs !== undefined ? { remoteDelayMs: pending.remoteDelayMs } : {}),
    };
    pushBoundedRing(this.attackRing, record, PVP_DIAG_ATTACK_RING_CAP);

    if (this._verbose && typeof console !== 'undefined') {
      console.info(
        `[pvpDiag] attack a=${record.actionSeq} c=${record.commandSeq} res=${record.result}`
        + `${record.staleReason ? `(${record.staleReason})` : ''}`
        + ` lat=${record.responseLatencyMs !== undefined ? `${record.responseLatencyMs.toFixed(1)}ms` : '—'}`
        + ` rewind=${record.rewindTicks !== undefined ? `${record.rewindTicks.toFixed(2)}t` : '—'}`
        + ` pend=${record.pendingTicks ?? '—'} dist=${record.distance !== undefined ? record.distance.toFixed(3) : '—'}`,
      );
    }
  }

  noteRtt(rttMs: number): void {
    if (!this._enabled || !Number.isFinite(rttMs) || rttMs < 0) return;
    this.rttMs.push(rttMs);
  }

  noteClickToSwing(ms: number): void {
    if (!this._enabled || !Number.isFinite(ms) || ms < 0) return;
    this.clickToSwingMs.push(ms);
  }

  noteConfirmToFeedback(ms: number): void {
    if (!this._enabled || !Number.isFinite(ms) || ms < 0) return;
    this.confirmToFeedbackMs.push(ms);
  }

  noteHurtFlashAlignment(signedDeltaMs: number): void {
    if (!this._enabled || !Number.isFinite(signedDeltaMs)) return;
    this.hurtFlashVsKnockbackMs.push(signedDeltaMs);
    this.hurtFlashAbsOffsetMs.push(Math.abs(signedDeltaMs));
  }

  noteDuplicateEffect(kind: 'sound' | 'hurtFlash' | 'swing'): void {
    if (!this._enabled) return;
    if (kind === 'sound') this.duplicateSound += 1;
    else if (kind === 'hurtFlash') this.duplicateHurtFlash += 1;
    else this.duplicateSwing += 1;
  }

  noteFalseConfirm(): void {
    if (!this._enabled) return;
    this.falseConfirms += 1;
  }

  noteLostConfirm(): void {
    if (!this._enabled) return;
    this.lostConfirms += 1;
  }

  noteHitConfirmation(
    kind: 'fullDamage' | 'partialDamage' | 'swordBlocked' | 'critical' | 'kill' | 'noDamage',
  ): void {
    if (!this._enabled) return;
    if (kind === 'fullDamage') this.confirmFullDamage += 1;
    else if (kind === 'partialDamage') this.confirmPartialDamage += 1;
    else if (kind === 'swordBlocked') this.confirmSwordBlocked += 1;
    else if (kind === 'critical') this.confirmCritical += 1;
    else if (kind === 'kill') this.confirmKills += 1;
    else this.confirmNoDamage += 1;
  }

  noteReconcile(input: {
    readonly kind: ReconcileKind;
    readonly rejectReason: AckRejectReason;
    readonly error: { readonly xz: number; readonly y: number; readonly speed: number; readonly distSq: number };
    readonly serverTick?: number;
    readonly ackSeq?: number;
    readonly predictedMeleeKnockback?: boolean;
    readonly snapshotMeleeKnockback?: boolean;
    readonly snapshotMeleeKnockbackSeq?: number;
    readonly hurtSeq?: number;
    readonly now?: number;
  }): void {
    if (!this._enabled) return;
    const at = input.now ?? nowMs();
    if (input.kind === 'accepted') this.recAccepts += 1;
    else if (input.kind === 'corrected') this.recCorrections += 1;
    else if (input.kind === 'snapped') this.recSnaps += 1;
    else this.recIgnored += 1;

    if (input.kind === 'ignored') return;

    const isCorrection = input.kind === 'corrected' || input.kind === 'snapped';
    if (isCorrection) {
      this.recByReject.set(input.rejectReason, (this.recByReject.get(input.rejectReason) ?? 0) + 1);
      this.recErrorXz.push(input.error.xz);
      this.recErrorY.push(input.error.y);
      this.recErrorDist.push(Math.sqrt(Math.max(0, input.error.distSq)));
    }

    const snapKb = input.snapshotMeleeKnockback;
    const predKb = input.predictedMeleeKnockback;
    const knockbackSeq = input.snapshotMeleeKnockbackSeq;
    const countedBySeq = typeof knockbackSeq === 'number' && Number.isFinite(knockbackSeq);
    const seqAdvanced = countedBySeq
      && this.lastKnockbackSeq !== undefined
      && knockbackSeq! > this.lastKnockbackSeq;
    if (countedBySeq) {
      if (seqAdvanced) {
        this.kbImpulses += knockbackSeq! - this.lastKnockbackSeq!;
        this.kbTrackingActive = true;
      }
      this.lastKnockbackSeq = knockbackSeq;
    }
    const hasHurtSeq = typeof input.hurtSeq === 'number' && Number.isFinite(input.hurtSeq);
    const hurtSeqAdvanced = hasHurtSeq
      && this.lastSeenHurtSeq !== undefined
      && input.hurtSeq! > this.lastSeenHurtSeq;
    let isPostKb = false;

    if (countedBySeq) {
      if (!seqAdvanced && isCorrection && this.kbTrackingActive) isPostKb = true;
      if (snapKb === false) this.kbTrackingActive = false;
    } else if (snapKb === true) {
      const pureVelocityReimpulseFallback = !hasHurtSeq
        && this.kbTrackingActive
        && isCorrection
        && input.rejectReason === 'speed'
        && input.error.xz <= 1e-4
        && input.error.y <= 1e-4
        && input.error.speed >= 2.0;
      const isNewImpulse = !this.kbTrackingActive
        || (hurtSeqAdvanced && isCorrection)
        || pureVelocityReimpulseFallback;
      if (isNewImpulse) {
        this.kbImpulses += 1;
        this.kbTrackingActive = true;
      } else if (isCorrection) {
        // Still inside an active knockback trajectory after the initial impulse without a new hit.
        isPostKb = true;
      }
    } else if (snapKb === false) {
      if (this.kbTrackingActive && isCorrection && !hurtSeqAdvanced) {
        // Landing-tick divergence after knockback.
        isPostKb = true;
      }
      this.kbTrackingActive = false;
    } else if (this.kbTrackingActive) {
      // Legacy snapshot without meleeKnockback field: keep tracking until velocity settles.
      if (isCorrection && !hurtSeqAdvanced) isPostKb = true;
    }

    if (hasHurtSeq) this.lastSeenHurtSeq = input.hurtSeq;

    if (isPostKb && isCorrection) {
      this.postKbCorrections += 1;
      if (input.rejectReason === 'xz' || input.error.xz > 1e-4) {
        this.postKbXzCorrections += 1;
        if (input.error.xz > this.maxPostKbErrorXz) this.maxPostKbErrorXz = input.error.xz;
      }
    }

    if (isCorrection || snapKb === true) {
      pushBoundedRing(this.reconcileRing, {
        atMs: Math.max(0, at - this.sessionStartedAt),
        ...(input.serverTick !== undefined ? { serverTick: input.serverTick } : {}),
        ...(input.ackSeq !== undefined ? { ackSeq: input.ackSeq } : {}),
        kind: input.kind,
        rejectReason: input.rejectReason,
        xz: input.error.xz,
        y: input.error.y,
        speed: input.error.speed,
        ...(predKb !== undefined ? { predictedKb: predKb } : {}),
        ...(snapKb !== undefined ? { snapshotKb: snapKb } : {}),
        postKnockback: isPostKb,
      }, PVP_DIAG_RECONCILE_RING_CAP);

      if (this._verbose && isCorrection && typeof console !== 'undefined') {
        console.info(
          `[pvpDiag] reconcile ${input.kind}/${input.rejectReason} tick=${input.serverTick ?? '—'}`
          + ` ack=${input.ackSeq ?? '—'} xz=${input.error.xz.toFixed(4)} y=${input.error.y.toFixed(4)}`
          + ` spd=${input.error.speed.toFixed(4)} kb=${predKb ?? '—'}->${snapKb ?? '—'}${isPostKb ? ' POST_KB' : ''}`,
        );
      }
    }
  }

  noteCameraEyeSample(input: {
    readonly eye: { readonly x: number; readonly y: number; readonly z: number };
    readonly camera: { readonly x: number; readonly y: number; readonly z: number };
    readonly lookDivergenceRad?: number;
  }): { readonly dist: number; readonly xz: number; readonly y: number } {
    const dx = input.camera.x - input.eye.x;
    const dy = input.camera.y - input.eye.y;
    const dz = input.camera.z - input.eye.z;
    const xz = Math.hypot(dx, dz);
    const y = Math.abs(dy);
    const dist = Math.hypot(dx, dy, dz);
    if (this._enabled) {
      this.eyeOffsetDist.push(dist);
      this.eyeOffsetXz.push(xz);
      this.eyeOffsetY.push(y);
      if (input.lookDivergenceRad !== undefined && Number.isFinite(input.lookDivergenceRad)) {
        this.lookDivergenceRad.push(input.lookDivergenceRad);
      }
    }
    return { dist, xz, y };
  }

  noteRemoteInterpSample(diag: RemoteInterpDiagnostics | undefined): void {
    if (!this._enabled || !diag) return;
    this.remoteDelayMs.push(diag.renderDelayMs);
    this.remoteBufferDepthMs.push(diag.bufferDepthMs);
    this.remoteJitterP95Ms.push(diag.jitterP95Ms);
    this.remoteExtrapolationMs.push(diag.extrapolationMs);
    this.lastRemoteMode = diag.mode;
    this.lastRemoteBufferDepth = diag.bufferDepth;
    this.lastRemoteUnderflows = diag.underflowsPerSecond;
  }

  noteServerSessionDiag(
    session: Partial<Pick<
      PlayerSessionDiag,
      'commandQueue' | 'pendingMelee' | 'commandQueueCompacted' | 'commandQueueOverload'
    >> | undefined,
  ): void {
    if (!this._enabled || !session) return;
    if (typeof session.commandQueue === 'number' && Number.isFinite(session.commandQueue)) {
      this.lastQueueDepth = session.commandQueue;
      if (session.commandQueue > this.maxQueueDepth) this.maxQueueDepth = session.commandQueue;
    }
    if (typeof session.pendingMelee === 'number' && Number.isFinite(session.pendingMelee)) {
      this.lastPendingMelee = session.pendingMelee;
      if (session.pendingMelee > this.maxPendingMelee) this.maxPendingMelee = session.pendingMelee;
    }
    if (typeof session.commandQueueCompacted === 'number' && Number.isFinite(session.commandQueueCompacted)) {
      this.lastQueueCompacted = session.commandQueueCompacted;
    }
    if (typeof session.commandQueueOverload === 'number' && Number.isFinite(session.commandQueueOverload)) {
      this.lastQueueOverload = session.commandQueueOverload;
    }
  }

  snapshot(now = nowMs()): PvpDiagnosticsReport {
    const staleReasons: Record<string, number> = {};
    for (const [key, count] of this.staleReasons) staleReasons[key] = count;
    const byRejectReason: Record<string, number> = {};
    for (const [key, count] of this.recByReject) byRejectReason[key] = count;
    return {
      schemaVersion: PVP_DIAG_SCHEMA_VERSION,
      clientBuildId: currentBuildId(),
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION,
      generatedAtIso: new Date().toISOString(),
      sessionDurationMs: Math.max(0, Math.round(now - this.sessionStartedAt)),
      enabled: this._enabled,
      verbose: this._verbose,
      clicks: { ...this.clicks },
      attacks: {
        attempts: this.attempts,
        sent: this.sent,
        notSent: this.notSent,
        responses: this.responses,
        unmatchedResponses: this.unmatchedResponses,
        inFlight: this.pendingBySeq.size,
        unansweredEvicted: this.unansweredEvicted,
        disconnectedPending: this.disconnectedPending,
        noTarget: this.noTarget,
        results: { ...this.results },
        staleReasons,
      },
      timing: {
        attackResponseMs: this.attackResponseMs.summary(),
        rttMs: this.rttMs.summary(),
        rewindTicks: this.rewindTicks.summary(),
        rewindMs: this.rewindMs.summary(),
        requestedAgeTicks: this.requestedAgeTicks.summary(),
        pendingTicks: this.pendingTicks.summary(),
        pendingMs: this.pendingMs.summary(),
      },
      movement: {
        accepts: this.recAccepts,
        corrections: this.recCorrections,
        snaps: this.recSnaps,
        ignored: this.recIgnored,
        byRejectReason,
        errorXz: this.recErrorXz.summary(),
        errorY: this.recErrorY.summary(),
        errorDist: this.recErrorDist.summary(),
        knockbackImpulses: this.kbImpulses,
        knockbackImpulsesBasis: this.lastKnockbackSeq !== undefined ? 'melee_knockback_seq' : 'edge_plus_hurt_seq',
        postKnockbackCorrections: this.postKbCorrections,
        postKnockbackXzCorrections: this.postKbXzCorrections,
        maxPostKnockbackErrorXz: this.maxPostKbErrorXz,
      },
      cameraEye: {
        offsetDist: this.eyeOffsetDist.summary(),
        offsetXz: this.eyeOffsetXz.summary(),
        offsetY: this.eyeOffsetY.summary(),
        lookDivergenceRad: this.lookDivergenceRad.summary(),
      },
      remoteInterp: {
        renderDelayMs: this.remoteDelayMs.summary(),
        bufferDepthMs: this.remoteBufferDepthMs.summary(),
        jitterP95Ms: this.remoteJitterP95Ms.summary(),
        extrapolationMs: this.remoteExtrapolationMs.summary(),
        lastMode: this.lastRemoteMode,
        lastBufferDepth: this.lastRemoteBufferDepth,
        lastUnderflowsPerSec: this.lastRemoteUnderflows,
      },
      serverQueue: {
        lastDepth: this.lastQueueDepth,
        maxDepth: this.maxQueueDepth,
        lastPendingMelee: this.lastPendingMelee,
        maxPendingMelee: this.maxPendingMelee,
        lastCompacted: this.lastQueueCompacted,
        lastOverload: this.lastQueueOverload,
      },
      feel: {
        clickToSwingMs: this.clickToSwingMs.summary(),
        clickToSendMs: this.clickToSendMs.summary(),
        clickToConfirmMs: this.clickToConfirmMs.summary(),
        confirmToFeedbackMs: this.confirmToFeedbackMs.summary(),
        hurtFlashVsKnockbackMs: this.hurtFlashVsKnockbackMs.summary(),
        hurtFlashAbsOffsetMs: this.hurtFlashAbsOffsetMs.summary(),
        duplicateEffects: {
          sound: this.duplicateSound,
          hurtFlash: this.duplicateHurtFlash,
          swing: this.duplicateSwing,
        },
        falseConfirms: this.falseConfirms,
        lostConfirms: this.lostConfirms,
        confirmations: {
          fullDamage: this.confirmFullDamage,
          partialDamage: this.confirmPartialDamage,
          swordBlocked: this.confirmSwordBlocked,
          critical: this.confirmCritical,
          kills: this.confirmKills,
          noDamage: this.confirmNoDamage,
        },
      },
      recentAttacks: this.attackRing.slice(),
      recentReconciles: this.reconcileRing.slice(),
    };
  }

  toJson(now = nowMs(), pretty = true): string {
    return JSON.stringify(this.snapshot(now), null, pretty ? 2 : undefined);
  }

  formatHud(now = nowMs()): string {
    const rep = this.snapshot(now);
    const r = rep.attacks.results;
    const staleDetail = Object.entries(rep.attacks.staleReasons)
      .slice(0, 4)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    const staleText = staleDetail ? `${r.stale}(${staleDetail})` : `${r.stale}`;
    const line1 = (
      `PvP ${this._enabled ? 'ON' : 'OFF'} att=${rep.attacks.attempts} sent=${rep.attacks.sent} `
      + `resp=${rep.attacks.responses} flt=${rep.attacks.inFlight} noTgt=${rep.attacks.noTarget} `
      + `hit=${r.hit} miss=${r.miss} imm=${r.immune} blk=${r.blocked} occ=${r.occluded} `
      + `reach=${r.out_of_reach} stale=${staleText} to=${r.pending_timeout} ovl=${r.command_overload} dup=${r.duplicate}`
    );
    const line2 = (
      `PvP lat=${fmtOpt(rep.timing.attackResponseMs.avg)}/p95:${fmtOpt(rep.timing.attackResponseMs.p95)}ms `
      + `rtt=${fmtOpt(rep.timing.rttMs.last)}/avg:${fmtOpt(rep.timing.rttMs.avg)}ms `
      + `rew=${fmtOpt(rep.timing.rewindTicks.avg, 2)}t(${fmtOpt(rep.timing.rewindMs.avg, 0)}ms) `
      + `pend=${fmtOpt(rep.timing.pendingTicks.avg, 2)}t `
      + `remDelay=${fmtOpt(rep.remoteInterp.renderDelayMs.last, 0)}ms(${rep.remoteInterp.lastMode}) `
      + `eyeΔ=${fmtOpt(rep.cameraEye.offsetDist.last, 3)}m(max:${fmtOpt(rep.cameraEye.offsetDist.max, 3)})`
    );
    const line3 = (
      `PvP rec ok=${rep.movement.accepts} corr=${rep.movement.corrections} snap=${rep.movement.snaps} `
      + `maxXZ=${fmtOpt(rep.movement.errorXz.max, 3)} kbImp=${rep.movement.knockbackImpulses} `
      + `postKb=${rep.movement.postKnockbackCorrections}(xz:${rep.movement.postKnockbackXzCorrections}) `
      + `qMax=${rep.serverQueue.maxDepth} [Shift+F7:toggle F8:reset F9:copy F10:json]`
    );
    const f = rep.feel;
    const hasFeel = f.clickToSwingMs.count > 0 || f.confirmToFeedbackMs.count > 0
      || f.hurtFlashVsKnockbackMs.count > 0 || f.duplicateEffects.sound > 0
      || f.duplicateEffects.hurtFlash > 0 || f.falseConfirms > 0 || f.lostConfirms > 0;
    if (!hasFeel) return `${line1}\n${line2}\n${line3}`;
    const line4 = (
      `PvP feel swing=${fmtOpt(f.clickToSwingMs.p50)}/p95:${fmtOpt(f.clickToSwingMs.p95)}ms `
      + `send=${fmtOpt(f.clickToSendMs.p50)}ms fb=${fmtOpt(f.confirmToFeedbackMs.p50)}ms `
      + `flashΔ=${fmtOpt(f.hurtFlashVsKnockbackMs.p50)}ms `
      + `dup(s:${f.duplicateEffects.sound},f:${f.duplicateEffects.hurtFlash},w:${f.duplicateEffects.swing}) `
      + `false=${f.falseConfirms} lost=${f.lostConfirms}`
    );
    return `${line1}\n${line2}\n${line3}\n${line4}`;
  }
}

export async function copyPvpDiagnosticsJson(collector: PvpDiagnosticsCollector): Promise<boolean> {
  const json = collector.toJson();
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(json);
      return true;
    } catch {
      /* fall through to console */
    }
  }
  if (typeof console !== 'undefined') console.info('[pvpDiag:export]\n' + json);
  return false;
}

export function downloadPvpDiagnosticsJson(collector: PvpDiagnosticsCollector): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  const json = collector.toJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\..+$/, '');
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `pvp-diag-${stamp}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export interface PvpDiagWindowHandle {
  readonly enable: () => void;
  readonly disable: () => void;
  readonly toggle: () => boolean;
  readonly isEnabled: () => boolean;
  readonly setVerbose: (verbose: boolean) => void;
  readonly reset: () => void;
  readonly snapshot: () => PvpDiagnosticsReport;
  readonly toJson: (pretty?: boolean) => string;
  readonly copyJson: () => Promise<boolean>;
  readonly downloadJson: () => boolean;
}

export function installPvpDiagWindowHandle(collector: PvpDiagnosticsCollector): PvpDiagWindowHandle {
  const handle: PvpDiagWindowHandle = {
    enable: () => collector.setEnabled(true),
    disable: () => collector.setEnabled(false),
    toggle: () => collector.toggle(),
    isEnabled: () => collector.enabled,
    setVerbose: (verbose: boolean) => collector.setVerbose(verbose),
    reset: () => collector.reset(),
    snapshot: () => collector.snapshot(),
    toJson: (pretty = true) => collector.toJson(undefined, pretty),
    copyJson: () => copyPvpDiagnosticsJson(collector),
    downloadJson: () => downloadPvpDiagnosticsJson(collector),
  };
  if (typeof window !== 'undefined') {
    (window as unknown as { __fcPvpDiag?: PvpDiagWindowHandle }).__fcPvpDiag = handle;
  }
  return handle;
}
