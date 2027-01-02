import { createHash } from 'node:crypto';
import { AdminAuditService } from '../../db/audit';
import { isUnknownCommit } from '../../db/commitOutcome';
import { DatabaseDisabledError } from '../../db/errors';
import { GLOBAL_REQUEST_SCOPE, IdempotencyService } from '../../db/idempotency';
import type { Database, Queryable } from '../../db/types';
import { parseUuid } from '../../db/uuid';
import { readBan, upsertTemporaryBan, type BanRow } from '../../admin/banAuthority';
import {
  AUTOCLICKER_BAN_REASON,
  AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
  AUTOCLICKER_SYSTEM_ACTOR,
  type AutoclickerEnforcementConfig,
} from './enforcementConfig';
import type { HighConfidenceEvidence } from './enforcement';

export type TemporaryBanOutcome = 'committed' | 'not_committed' | 'outcome_unknown';

export interface TemporaryBanApplyInput {
  readonly playerId: string;
  readonly serverMode: string;
  readonly worldId: string;
  readonly caseId: string;
  readonly episodeKey: string;
  readonly durationMs: number;
  readonly evidence: HighConfidenceEvidence;
  readonly policy: AutoclickerEnforcementConfig;
}

export interface TemporaryBanApplyResult {
  readonly outcome: TemporaryBanOutcome;
  readonly applied: boolean;
  readonly replayed: boolean;
  readonly skipped: boolean;
  readonly reason: string;
  readonly row: BanRow | null;
}

interface StoredBanResult {
  readonly applied: boolean;
  readonly skipped: boolean;
  readonly reason: string;
  readonly expiresAt: string | null;
  readonly row: SerializedBanRow | null;
}

interface SerializedBanRow {
  readonly playerId: string;
  readonly reason: string;
  readonly adminId: string;
  readonly banned: boolean;
  readonly observedAt: string;
  readonly expiresAt: string | null;
}

const OPERATION = 'autoclicker_temp_ban';

/**
 * Durable temporary bans for automatic AutoClicker enforcement.
 * Memory-only writes are not treated as success.
 * The committed row comes from the same transaction as the ban and audit.
 * A later read is reconciliation, not proof that the write failed.
 */
export class TemporaryBanService {
  private readonly idempotency: IdempotencyService | null;
  private readonly audit: AdminAuditService | null;

  constructor(
    private readonly database: Database,
    readonly deploymentId: string,
  ) {
    if (database.enabled && deploymentId.trim()) {
      this.idempotency = new IdempotencyService(database, deploymentId, GLOBAL_REQUEST_SCOPE);
      this.audit = new AdminAuditService(database, deploymentId);
    } else {
      this.idempotency = null;
      this.audit = null;
    }
  }

  requestIdFor(episodeKey: string): string {
    return uuidFromKey(`autoclicker-temp-ban:${this.deploymentId}:${episodeKey}`);
  }

  async apply(input: TemporaryBanApplyInput): Promise<TemporaryBanApplyResult> {
    if (!this.database.enabled || !this.idempotency || !this.audit) {
      throw new DatabaseDisabledError();
    }
    const requestId = this.requestIdFor(input.episodeKey);
    try {
      const committed = await this.idempotency.executeDetailed({
        deploymentId: this.deploymentId,
        requestId,
        operation: OPERATION,
        actorId: AUTOCLICKER_SYSTEM_ACTOR,
        payload: {
          playerId: input.playerId,
          worldId: input.worldId,
          serverMode: input.serverMode,
          caseId: input.caseId,
          episodeKey: input.episodeKey,
          durationMs: input.durationMs,
          reason: AUTOCLICKER_BAN_REASON,
        },
      }, async (tx) => this.commitBan(tx, input, requestId));
      return {
        outcome: 'committed',
        applied: committed.value.applied,
        replayed: committed.replayed,
        skipped: committed.value.skipped,
        reason: committed.value.reason,
        row: reviveBanRow(committed.value.row),
      };
    } catch (error) {
      if (isUnknownCommit(error)) {
        return {
          outcome: 'outcome_unknown',
          applied: false,
          replayed: false,
          skipped: false,
          reason: 'outcome_unknown',
          row: null,
        };
      }
      throw error;
    }
  }

  /**
   * Re-read the authoritative row after a commit or an unknown outcome.
   * The same episode requestId is retried first so a lost COMMIT can replay.
   */
  async loadEvidence(
    worldId: string,
    bans: readonly { playerId: string; expiresAt: Date | null }[],
  ): Promise<Map<string, Record<string, unknown>>> {
    const restored = new Map<string, Record<string, unknown>>();
    if (!this.audit || bans.length === 0) return restored;
    for (const ban of bans) {
      if (ban.expiresAt == null) continue;
      const match = await this.audit.getAutoclickerBanEvidence(
        worldId,
        ban.playerId,
        ban.expiresAt.toISOString(),
      );
      if (!match) continue;
      restored.set(ban.playerId, {
        ...match.metadata,
        appliedAt: match.createdAt,
        expiresAt: ban.expiresAt.toISOString(),
      });
    }
    return restored;
  }

  async reconcile(input: TemporaryBanApplyInput): Promise<TemporaryBanApplyResult> {
    let applied: TemporaryBanApplyResult;
    try {
      applied = await this.apply(input);
    } catch {
      try {
        const row = await readBan(this.database, this.deploymentId, input.worldId, input.playerId);
        if (row?.banned) {
          return {
            outcome: 'committed',
            applied: false,
            replayed: true,
            skipped: true,
            reason: 'reconcile_found_ban',
            row,
          };
        }
        return {
          outcome: 'not_committed',
          applied: false,
          replayed: false,
          skipped: false,
          reason: 'not_committed',
          row,
        };
      } catch {
        return {
          outcome: 'outcome_unknown',
          applied: false,
          replayed: false,
          skipped: false,
          reason: 'outcome_unknown',
          row: null,
        };
      }
    }
    if (applied.outcome !== 'committed') return applied;
    try {
      const row = await readBan(this.database, this.deploymentId, input.worldId, input.playerId);
      return { ...applied, row: row ?? applied.row };
    } catch {
      if (applied.row) return applied;
      return {
        outcome: 'outcome_unknown',
        applied: applied.applied,
        replayed: applied.replayed,
        skipped: applied.skipped,
        reason: 'reconcile_read_failed',
        row: null,
      };
    }
  }

  private async commitBan(
    tx: Queryable,
    input: TemporaryBanApplyInput,
    requestId: string,
  ): Promise<StoredBanResult> {
    const current = await readBan(tx, this.deploymentId, input.worldId, input.playerId);
    if (current?.banned && current.expiresAt == null) {
      await this.audit!.append({
        requestId,
        adminId: AUTOCLICKER_SYSTEM_ACTOR,
        action: OPERATION,
        targetType: 'player',
        targetId: input.playerId,
        reason: AUTOCLICKER_BAN_REASON,
        serverMode: input.serverMode,
        worldId: input.worldId,
        success: true,
        metadata: auditMetadata(input, null, 'permanent_ban_kept'),
      }, tx);
      return {
        applied: false,
        skipped: true,
        reason: 'permanent_ban_kept',
        expiresAt: null,
        row: serializeBanRow(current),
      };
    }
    if (current?.banned && current.expiresAt != null) {
      await this.audit!.append({
        requestId,
        adminId: AUTOCLICKER_SYSTEM_ACTOR,
        action: OPERATION,
        targetType: 'player',
        targetId: input.playerId,
        reason: AUTOCLICKER_BAN_REASON,
        serverMode: input.serverMode,
        worldId: input.worldId,
        success: true,
        metadata: auditMetadata(input, current.expiresAt.toISOString(), 'already_temp_banned'),
      }, tx);
      return {
        applied: false,
        skipped: true,
        reason: 'already_temp_banned',
        expiresAt: current.expiresAt.toISOString(),
        row: serializeBanRow(current),
      };
    }

    const written = await upsertTemporaryBan(tx, {
      deploymentId: this.deploymentId,
      worldId: input.worldId,
      playerId: input.playerId,
      reason: AUTOCLICKER_BAN_REASON,
      adminId: AUTOCLICKER_SYSTEM_ACTOR,
      durationMs: input.durationMs,
    });
    if (!written) {
      throw new Error('temporary ban write was not confirmed');
    }
    const stored = await readBan(tx, this.deploymentId, input.worldId, input.playerId);
    if (!stored?.banned || stored.expiresAt == null) {
      throw new Error('temporary ban readback failed');
    }
    await this.audit!.append({
      requestId,
      adminId: AUTOCLICKER_SYSTEM_ACTOR,
      action: OPERATION,
      targetType: 'player',
      targetId: input.playerId,
      reason: AUTOCLICKER_BAN_REASON,
      serverMode: input.serverMode,
      worldId: input.worldId,
      success: true,
      metadata: auditMetadata(input, stored.expiresAt.toISOString(), 'committed'),
    }, tx);
    return {
      applied: true,
      skipped: false,
      reason: 'committed',
      expiresAt: stored.expiresAt.toISOString(),
      row: serializeBanRow(stored),
    };
  }
}

function auditMetadata(
  input: TemporaryBanApplyInput,
  expiresAt: string | null,
  outcome: string,
): Record<string, unknown> {
  return {
    outcome,
    playerId: input.playerId,
    serverMode: input.serverMode,
    worldId: input.worldId,
    caseId: input.caseId,
    decidedAt: new Date().toISOString(),
    decisionAtMonotonicMs: input.evidence.decisionAtMonotonicMs,
    expiresAt,
    banDurationMs: input.durationMs,
    observationDurationMs: input.evidence.observationDurationMs,
    validIntervalCount: input.evidence.validIntervalCount,
    coefficientOfVariation: input.evidence.coefficientOfVariation,
    madOverMedian: input.evidence.madOverMedian,
    repeatedIntervalRatio: input.evidence.repeatedIntervalRatio,
    modeNeighborhoodRatio: input.evidence.modeNeighborhoodRatio,
    standardDeviationMs: input.evidence.standardDeviationMs,
    clientEvidenceQuality: input.evidence.clientEvidenceQuality,
    serverEvidenceQuality: input.evidence.serverEvidenceQuality,
    ...(input.evidence.evidenceFormat ? { evidenceFormat: input.evidence.evidenceFormat } : {}),
    ...(input.evidence.validClientIntervals !== undefined ? { validClientIntervals: input.evidence.validClientIntervals } : {}),
    ...(input.evidence.validServerIntervals !== undefined ? { validServerIntervals: input.evidence.validServerIntervals } : {}),
    ...(input.evidence.consideredServerIntervals !== undefined ? { consideredServerIntervals: input.evidence.consideredServerIntervals } : {}),
    ...(input.evidence.validServerIntervalCoverage !== undefined ? { validServerIntervalCoverage: input.evidence.validServerIntervalCoverage } : {}),
    ...(input.evidence.ingressBurstCount !== undefined ? { ingressBurstCount: input.evidence.ingressBurstCount } : {}),
    ...(input.evidence.excludedServerIntervals !== undefined ? { excludedServerIntervals: input.evidence.excludedServerIntervals } : {}),
    ...(input.evidence.clientMetrics ? { clientMetrics: input.evidence.clientMetrics } : {}),
    ...(input.evidence.serverMetrics ? { serverMetrics: input.evidence.serverMetrics } : {}),
    ...(input.evidence.rhythmAgreement !== undefined ? { rhythmAgreement: input.evidence.rhythmAgreement } : {}),
    ...(input.evidence.gates ? { gates: input.evidence.gates } : {}),
    ...(input.evidence.consecutiveHighConfidenceEvaluations !== undefined
      ? { consecutiveHighConfidenceEvaluations: input.evidence.consecutiveHighConfidenceEvaluations }
      : {}),
    ...(input.evidence.detectorObservation ? { detectorObservation: input.evidence.detectorObservation } : {}),
    ...(input.evidence.score !== undefined ? { score: input.evidence.score } : {}),
    ...(input.evidence.triggeredFeatures ? { triggeredFeatures: input.evidence.triggeredFeatures } : {}),
    decisionReason: 'high_confidence_pvp_rhythm',
    policyVersion: input.evidence.policyVersion || AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
    policy: {
      banDurationMs: input.policy.banDurationMs,
      minSuspiciousDurationMs: input.policy.minSuspiciousDurationMs,
      minIntervals: input.policy.minIntervals,
      highConfidenceCv: input.policy.highConfidenceCv,
      highConfidenceMadRatio: input.policy.highConfidenceMadRatio,
      highConfidenceRepeatedRatio: input.policy.highConfidenceRepeatedRatio,
      highConfidenceModeRatio: input.policy.highConfidenceModeRatio,
      highConfidenceStdevMs: input.policy.highConfidenceStdevMs,
      rhythmMedianTolerance: input.policy.rhythmMedianTolerance,
      consecutiveHighConfidenceWindows: input.policy.consecutiveHighConfidenceWindows,
      maxEvaluationAgeMs: input.policy.maxEvaluationAgeMs,
      maxSequenceGapMs: input.policy.maxSequenceGapMs,
    },
  };
}

function serializeBanRow(row: BanRow): SerializedBanRow {
  return {
    playerId: row.playerId,
    reason: row.reason,
    adminId: row.adminId,
    banned: row.banned,
    observedAt: row.observedAt.toISOString(),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
  };
}

function reviveBanRow(row: SerializedBanRow | BanRow | null | undefined): BanRow | null {
  if (!row) return null;
  return {
    playerId: row.playerId,
    reason: row.reason,
    adminId: row.adminId,
    banned: row.banned,
    observedAt: row.observedAt instanceof Date ? row.observedAt : new Date(row.observedAt),
    expiresAt: row.expiresAt == null
      ? null
      : row.expiresAt instanceof Date
        ? row.expiresAt
        : new Date(row.expiresAt),
  };
}

function uuidFromKey(key: string): string {
  const hex = createHash('sha256').update(key, 'utf8').digest('hex');
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  const parsed = parseUuid(uuid);
  if (!parsed) throw new Error('temporary ban request id is invalid');
  return parsed;
}
