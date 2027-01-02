import type { Queryable } from '../db/types';

export const SELECT_ACTIVE_BANS_SQL = `SELECT b.player_id, b.reason, b.admin_id, b.expires_at, clock.observed_at
FROM admin_player_bans b
CROSS JOIN (SELECT clock_timestamp() AS observed_at) AS clock
WHERE b.deployment_id = $1 AND b.world_id = $2
  AND b.banned = true
  AND (b.expires_at IS NULL OR b.expires_at > clock.observed_at)`;

export const SELECT_BAN_SQL = `SELECT
  CASE
    WHEN b.player_id IS NULL THEN NULL
    WHEN b.banned = true AND (b.expires_at IS NULL OR b.expires_at > clock.observed_at) THEN true
    ELSE false
  END AS banned,
  b.reason,
  b.admin_id,
  b.expires_at,
  clock.observed_at
FROM (SELECT clock_timestamp() AS observed_at) AS clock
LEFT JOIN admin_player_bans b
  ON b.deployment_id = $1 AND b.world_id = $2 AND b.player_id = $3`;

export const SELECT_BAN_CLOCK_SQL = `SELECT clock_timestamp() AS observed_at`;

export const UPSERT_BAN_SQL = `INSERT INTO admin_player_bans (
  deployment_id, world_id, player_id, banned, reason, admin_id, expires_at, updated_at
) VALUES ($1, $2, $3, true, $4, $5, NULL, NOW())
ON CONFLICT (deployment_id, world_id, player_id) DO UPDATE SET
  banned = true,
  reason = EXCLUDED.reason,
  admin_id = EXCLUDED.admin_id,
  expires_at = NULL,
  updated_at = NOW()`;

export const UPSERT_TEMPORARY_BAN_SQL = `INSERT INTO admin_player_bans (
  deployment_id, world_id, player_id, banned, reason, admin_id, expires_at, updated_at
) VALUES (
  $1, $2, $3, true, $4, $5,
  clock_timestamp() + ($6::bigint * INTERVAL '1 millisecond'),
  NOW()
)
ON CONFLICT (deployment_id, world_id, player_id) DO UPDATE SET
  banned = true,
  reason = EXCLUDED.reason,
  admin_id = EXCLUDED.admin_id,
  expires_at = EXCLUDED.expires_at,
  updated_at = NOW()
WHERE admin_player_bans.banned = false
   OR (admin_player_bans.expires_at IS NOT NULL AND admin_player_bans.expires_at <= clock_timestamp())`;

export const UNBAN_SQL = `UPDATE admin_player_bans
SET banned = false, expires_at = NULL, reason = $4, admin_id = $5, updated_at = NOW()
WHERE deployment_id = $1 AND world_id = $2 AND player_id = $3
  AND banned = true
  AND (expires_at IS NULL OR expires_at > clock_timestamp())`;

export const IMPORT_LEGACY_BAN_SQL = `INSERT INTO admin_player_bans (
  deployment_id, world_id, player_id, banned, reason, admin_id, expires_at, updated_at
) VALUES ($1, $2, $3, true, $4, $5, NULL, NOW())
ON CONFLICT (deployment_id, world_id, player_id) DO NOTHING`;

export interface BanRow {
  readonly playerId: string;
  readonly reason: string;
  readonly adminId: string;
  readonly banned: boolean;
  readonly observedAt: Date;
  readonly expiresAt: Date | null;
}

export async function listActiveBans(
  db: Queryable,
  deploymentId: string,
  worldId: string,
): Promise<BanRow[]> {
  const found = await db.query<{
    player_id: string;
    reason: string;
    admin_id: string;
    expires_at: Date | string | null;
    observed_at: Date | string;
  }>(
    SELECT_ACTIVE_BANS_SQL,
    [deploymentId, worldId],
  );
  return found.rows.map((row) => {
    const observedAt = parseTime(row.observed_at);
    if (!observedAt) throw new Error('postgresql ban clock is unavailable');
    return {
      playerId: row.player_id,
      reason: row.reason,
      adminId: row.admin_id,
      banned: true,
      observedAt,
      expiresAt: parseTime(row.expires_at),
    };
  });
}

export async function readBanClock(db: Queryable): Promise<Date> {
  const found = await db.query<{ observed_at: Date | string }>(SELECT_BAN_CLOCK_SQL);
  const observed = parseTime(found.rows[0]?.observed_at);
  if (!observed) throw new Error('postgresql ban clock is unavailable');
  return observed;
}

/** Remaining lifetime from PostgreSQL timestamps. Null means a permanent ban. */
export function banRemainingMs(expiresAt: Date | null, observedAt: Date): number | null {
  if (expiresAt == null) return null;
  return expiresAt.getTime() - observedAt.getTime();
}

export async function readBan(
  db: Queryable,
  deploymentId: string,
  worldId: string,
  playerId: string,
): Promise<BanRow | null> {
  const found = await db.query<{
    banned: boolean | null;
    reason: string | null;
    admin_id: string | null;
    expires_at: Date | string | null;
    observed_at: Date | string;
  }>(SELECT_BAN_SQL, [deploymentId, worldId, playerId]);
  const row = found.rows[0];
  if (!row) return null;
  const observedAt = row.observed_at instanceof Date ? row.observed_at : new Date(row.observed_at);
  if (row.banned == null) {
    return { playerId, reason: '', adminId: '', banned: false, observedAt, expiresAt: null };
  }
  return {
    playerId,
    reason: row.reason ?? '',
    adminId: row.admin_id ?? '',
    banned: row.banned === true,
    observedAt,
    expiresAt: parseTime(row.expires_at),
  };
}

export async function upsertBan(
  db: Queryable,
  input: { deploymentId: string; worldId: string; playerId: string; reason: string; adminId: string },
): Promise<void> {
  await db.query(UPSERT_BAN_SQL, [
    input.deploymentId,
    input.worldId,
    input.playerId,
    input.reason,
    input.adminId,
  ]);
}

export async function upsertTemporaryBan(
  db: Queryable,
  input: {
    deploymentId: string;
    worldId: string;
    playerId: string;
    reason: string;
    adminId: string;
    durationMs: number;
  },
): Promise<boolean> {
  if (!Number.isInteger(input.durationMs) || input.durationMs <= 0) {
    throw new Error('temporary ban duration must be a positive integer');
  }
  const result = await db.query(UPSERT_TEMPORARY_BAN_SQL, [
    input.deploymentId,
    input.worldId,
    input.playerId,
    input.reason,
    input.adminId,
    input.durationMs,
  ]);
  return (result.rowCount ?? 0) === 1;
}

export async function clearBan(
  db: Queryable,
  input: { deploymentId: string; worldId: string; playerId: string; reason: string; adminId: string },
): Promise<boolean> {
  const result = await db.query(UNBAN_SQL, [
    input.deploymentId,
    input.worldId,
    input.playerId,
    input.reason,
    input.adminId,
  ]);
  return result.rowCount === 1;
}

export async function importLegacyBan(
  db: Queryable,
  input: { deploymentId: string; worldId: string; playerId: string; reason: string; adminId: string },
): Promise<void> {
  await db.query(IMPORT_LEGACY_BAN_SQL, [
    input.deploymentId,
    input.worldId,
    input.playerId,
    input.reason,
    input.adminId,
  ]);
}

function parseTime(value: Date | string | null | undefined): Date | null {
  if (value == null) return null;
  return value instanceof Date ? value : new Date(value);
}
