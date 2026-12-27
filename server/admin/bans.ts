import { canonicalPlayerId, isPlayerId } from '../services/permissionSubject';

export interface AdminBanRecord {
  readonly playerId: string;
  readonly reason: string;
  readonly adminId: string;
  readonly at: number;
  /** PostgreSQL epoch ms. Absent or null means a permanent ban. Display only. */
  readonly expiresAt?: number | null;
  /** Process-monotonic deadline derived from PostgreSQL remaining time. */
  readonly deadlineMonotonicMs?: number | null;
}

interface BanFile {
  readonly version: 1;
  readonly bans: AdminBanRecord[];
}

/**
 * Active bans for this world process, keyed by canonical playerId.
 * A new session token creates a new player id, so this is not an account ban.
 * Nicknames are not keys. Every valid active row is kept.
 */
export class AdminBanList {
  private bans = new Map<string, AdminBanRecord>();

  load(raw: unknown, nowMs = Date.now()): void {
    if (!raw || typeof raw !== 'object') return;
    const rows = (raw as { bans?: unknown }).bans;
    if (!Array.isArray(rows)) return;
    const next = new Map<string, AdminBanRecord>();
    for (const row of rows) {
      const record = normalizeBan(row);
      if (!record || expired(record, nowMs)) continue;
      next.set(record.playerId, record);
    }
    this.bans = next;
  }

  serialize(): BanFile {
    return {
      version: 1,
      bans: [...this.bans.values()].map((record) => ({
        playerId: record.playerId,
        reason: record.reason,
        adminId: record.adminId,
        at: record.at,
        expiresAt: record.expiresAt ?? null,
      })),
    };
  }

  has(playerId: string, nowMs = Date.now()): boolean {
    return this.get(playerId, nowMs) !== undefined;
  }

  get(playerId: string, nowMs = Date.now()): AdminBanRecord | undefined {
    const id = canonicalKey(playerId);
    if (id === undefined) return undefined;
    const record = this.bans.get(id);
    if (!record) return undefined;
    if (expired(record, nowMs)) {
      this.bans.delete(id);
      return undefined;
    }
    return record;
  }

  list(nowMs = Date.now()): readonly AdminBanRecord[] {
    this.evictExpired(nowMs);
    return [...this.bans.values()];
  }

  get size(): number {
    return this.bans.size;
  }

  add(record: AdminBanRecord, nowMs = Date.now()): void {
    const normalized = normalizeBan(record);
    if (!normalized || expired(normalized, nowMs)) return;
    this.bans.set(normalized.playerId, normalized);
  }

  remove(playerId: string): boolean {
    const id = canonicalKey(playerId);
    if (id === undefined) return false;
    return this.bans.delete(id);
  }

  evictExpired(nowMs = Date.now()): void {
    for (const [id, record] of this.bans) {
      if (expired(record, nowMs)) this.bans.delete(id);
    }
  }
}

function canonicalKey(playerId: string): string | undefined {
  if (!isPlayerId(playerId)) return undefined;
  return canonicalPlayerId(playerId);
}

function expired(record: AdminBanRecord, nowMs: number): boolean {
  if (record.deadlineMonotonicMs != null) return nowMs >= record.deadlineMonotonicMs;
  return record.expiresAt != null && nowMs >= record.expiresAt;
}

function normalizeBan(value: unknown): AdminBanRecord | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Partial<AdminBanRecord>;
  if (typeof row.playerId !== 'string' || !isPlayerId(row.playerId)) return undefined;
  if (typeof row.reason !== 'string' || typeof row.adminId !== 'string' || typeof row.at !== 'number') return undefined;
  const expiresAt = row.expiresAt == null ? null : row.expiresAt;
  if (expiresAt !== null && (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt))) return undefined;
  const deadlineMonotonicMs = row.deadlineMonotonicMs == null ? null : row.deadlineMonotonicMs;
  if (deadlineMonotonicMs !== null && (typeof deadlineMonotonicMs !== 'number' || !Number.isFinite(deadlineMonotonicMs))) {
    return undefined;
  }
  return {
    playerId: canonicalPlayerId(row.playerId),
    reason: row.reason,
    adminId: row.adminId,
    at: row.at,
    expiresAt,
    deadlineMonotonicMs,
  };
}
