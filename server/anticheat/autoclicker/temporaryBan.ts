import { createHash } from 'node:crypto';
import { AdminAuditService } from '../../db/audit';
import { DatabaseDisabledError } from '../../db/errors';
import { GLOBAL_REQUEST_SCOPE, IdempotencyService } from '../../db/idempotency';
import type { Database, Queryable } from '../../db/types';
import { parseUuid } from '../../db/uuid';
import { readBan, upsertTemporaryBan, type BanRow } from '../../admin/banAuthority';
import {
  AUTOCLICKER_BAN_REASON,
  AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
  AUTOCLICKER_SYSTEM_ACTOR,
} from './enforcementConfig';
import type { HighConfidenceEvidence } from './enforcement';

export interface TemporaryBanApplyInput {
  readonly playerId: string;
  readonly serverMode: string;
  readonly worldId: string;
  readonly caseId: string;
  readonly episodeKey: string;
  readonly durationMs: number;
  readonly evidence: HighConfidenceEvidence;
}

export interface TemporaryBanApplyResult {
  readonly applied: boolean;
  readonly replayed: boolean;
  readonly skipped: boolean;
  readonly reason: string;
  readonly row: BanRow | null;
}

const OPERATION = 'autoclicker_temp_ban';

/**
 * Durable temporary bans for automatic AutoClicker enforcement.
 * Memory-only writes are not treated as success.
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
    const row = await readBan(this.database, this.deploymentId, input.worldId, input.playerId);
    return {
      applied: committed.value.applied,
      replayed: committed.replayed,
      skipped: committed.value.skipped,
      reason: committed.value.reason,
      row,
    };
  }

  private async commitBan(
    tx: Queryable,
    input: TemporaryBanApplyInput,
    requestId: string,
  ): Promise<{ applied: boolean; skipped: boolean; reason: string; expiresAt: string | null }> {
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
      return { applied: false, skipped: true, reason: 'permanent_ban_kept', expiresAt: null };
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
    expiresAt,
    observationDurationMs: input.evidence.observationDurationMs,
    validIntervalCount: input.evidence.validIntervalCount,
    coefficientOfVariation: input.evidence.coefficientOfVariation,
    madOverMedian: input.evidence.madOverMedian,
    repeatedIntervalRatio: input.evidence.repeatedIntervalRatio,
    clientEvidenceQuality: input.evidence.clientEvidenceQuality,
    serverEvidenceQuality: input.evidence.serverEvidenceQuality,
    score: input.evidence.score,
    triggeredFeatures: input.evidence.triggeredFeatures,
    decisionReason: 'high_confidence_pvp_rhythm',
    policyVersion: input.evidence.policyVersion || AUTOCLICKER_ENFORCEMENT_POLICY_VERSION,
  };
}

function uuidFromKey(key: string): string {
  const hex = createHash('sha256').update(key, 'utf8').digest('hex');
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  const parsed = parseUuid(uuid);
  if (!parsed) throw new Error('temporary ban request id is invalid');
  return parsed;
}
