import { describe, expect, it } from 'vitest';
import { AdminBanList } from '../../server/admin/bans';
import {
  SELECT_ACTIVE_BANS_SQL,
  SELECT_BAN_SQL,
  UNBAN_SQL,
  UPSERT_BAN_SQL,
  UPSERT_TEMPORARY_BAN_SQL,
  listActiveBans,
  readBan,
  upsertBan,
  upsertTemporaryBan,
} from '../../server/admin/banAuthority';
import { loadAutoclickerEnforcementConfig } from '../../server/anticheat/autoclicker/enforcementConfig';
import { TemporaryBanService } from '../../server/anticheat/autoclicker/temporaryBan';
import { DatabaseDisabledError } from '../../server/db/errors';
import type { Database, DbQueryResult, Queryable } from '../../server/db/types';
import { loadServerConfig } from '../../server/config';
import { WorldInstance } from '../../server/WorldInstance';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';

interface BanState {
  banned: boolean;
  reason: string;
  adminId: string;
  expiresAt: number | null;
}

class FakeBanDatabase implements Database {
  enabled = true;
  deploymentId = 'dep';
  appliedMigrations: readonly string[] = [];
  now = Date.parse('2026-12-27T10:00:00.000Z');
  failWrite = false;
  readonly bans = new Map<string, BanState>();
  readonly idempotency = new Map<string, { state: string; response: unknown; operation: string; actor: string; hash: string }>();
  readonly audits: unknown[] = [];

  async start(): Promise<void> {}
  async close(): Promise<void> {}

  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<DbQueryResult<T>> {
    if (sql.includes('INSERT INTO idempotency_requests')) {
      const key = String(params?.[2]);
      if (this.idempotency.has(key)) return { rows: [], rowCount: 0 };
      this.idempotency.set(key, {
        state: 'in_progress',
        response: null,
        operation: String(params?.[3]),
        actor: String(params?.[4]),
        hash: String(params?.[5]),
      });
      return { rows: [{ state: 'in_progress' }] as T[], rowCount: 1 };
    }
    if (sql.includes('FROM idempotency_requests')) {
      const row = this.idempotency.get(String(params?.[2]));
      if (!row) return { rows: [], rowCount: 0 };
      return {
        rows: [{
          operation: row.operation,
          actor_id: row.actor,
          payload_hash: row.hash,
          state: row.state,
          response: row.response,
        }] as T[],
        rowCount: 1,
      };
    }
    if (sql.includes('UPDATE idempotency_requests')) {
      const row = this.idempotency.get(String(params?.[2]));
      if (!row) return { rows: [], rowCount: 0 };
      row.state = 'committed';
      row.response = JSON.parse(String(params?.[3]));
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO admin_audit_log')) {
      this.audits.push(params);
      return {
        rows: [{
          event_id: params?.[0],
          deployment_id: params?.[1],
          request_id: params?.[2],
          admin_id: params?.[3],
          action: params?.[4],
          target_type: params?.[5],
          target_id: params?.[6],
          reason: params?.[7],
          server_mode: params?.[8],
          world_id: params?.[9],
          success: params?.[10],
          metadata: JSON.parse(String(params?.[11])),
          created_at: new Date(this.now),
        }] as T[],
        rowCount: 1,
      };
    }
    if (sql === SELECT_ACTIVE_BANS_SQL || sql.includes('FROM admin_player_bans') && sql.includes('expires_at > clock_timestamp()') && sql.includes('player_id, reason')) {
      const rows = [...this.bans.entries()]
        .filter(([, ban]) => ban.banned && (ban.expiresAt == null || ban.expiresAt > this.now))
        .map(([playerId, ban]) => ({
          player_id: playerId,
          reason: ban.reason,
          admin_id: ban.adminId,
          expires_at: ban.expiresAt == null ? null : new Date(ban.expiresAt),
        }));
      return { rows: rows as T[], rowCount: rows.length };
    }
    if (sql === SELECT_BAN_SQL || sql.includes('clock_timestamp() AS observed_at') && sql.includes('LEFT JOIN admin_player_bans')) {
      const playerId = String(params?.[2]);
      const ban = this.bans.get(playerId);
      const active = !!ban?.banned && (ban.expiresAt == null || ban.expiresAt > this.now);
      return {
        rows: [{
          banned: ban ? active : null,
          reason: ban?.reason ?? null,
          admin_id: ban?.adminId ?? null,
          expires_at: ban?.expiresAt == null ? null : new Date(ban.expiresAt),
          observed_at: new Date(this.now),
        }] as T[],
        rowCount: 1,
      };
    }
    if (sql === UPSERT_BAN_SQL || (sql.includes('INSERT INTO admin_player_bans') && sql.includes('expires_at = NULL'))) {
      this.bans.set(String(params?.[2]), {
        banned: true,
        reason: String(params?.[3]),
        adminId: String(params?.[4]),
        expiresAt: null,
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql === UPSERT_TEMPORARY_BAN_SQL || sql.includes('$6::bigint')) {
      if (this.failWrite) throw new Error('write failed');
      const playerId = String(params?.[2]);
      const current = this.bans.get(playerId);
      const activePermanent = current?.banned && current.expiresAt == null;
      const activeTemp = current?.banned && current.expiresAt != null && current.expiresAt > this.now;
      if (activePermanent || activeTemp) return { rows: [], rowCount: 0 };
      this.bans.set(playerId, {
        banned: true,
        reason: String(params?.[3]),
        adminId: String(params?.[4]),
        expiresAt: this.now + Number(params?.[5]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql === UNBAN_SQL || sql.includes('SET banned = false')) {
      const playerId = String(params?.[2]);
      const current = this.bans.get(playerId);
      if (!current?.banned || (current.expiresAt != null && current.expiresAt <= this.now)) {
        return { rows: [], rowCount: 0 };
      }
      current.banned = false;
      current.expiresAt = null;
      current.reason = String(params?.[3]);
      current.adminId = String(params?.[4]);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('admin_player_bans') || sql.includes('autoclicker_cases')) return { rows: [], rowCount: 0 };
    throw new Error(`unexpected sql: ${sql.slice(0, 80)}`);
  }
}

const evidence = {
  policyVersion: 'autoclicker-enforcement-v1',
  observationDurationMs: 7_000,
  validIntervalCount: 80,
  coefficientOfVariation: 0,
  madOverMedian: 0,
  repeatedIntervalRatio: 1,
  clientEvidenceQuality: 'good',
  serverEvidenceQuality: 'good',
  score: 90,
  triggeredFeatures: ['client:low_cv'],
  episodeStartedAtMonotonicMs: 1_000,
  decisionAtMonotonicMs: 8_000,
};

describe('temporary bans and cache expiry', () => {
  it('keeps a permanent ban active', async () => {
    const db = new FakeBanDatabase();
    await upsertBan(db, {
      deploymentId: 'dep', worldId: 'anarchy', playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      reason: 'manual', adminId: 'admin-owner',
    });
    const row = await readBan(db, 'dep', 'anarchy', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect(row?.banned).toBe(true);
    expect(row?.expiresAt).toBeNull();
    expect(SELECT_ACTIVE_BANS_SQL).toContain('expires_at');
    expect(UPSERT_BAN_SQL).toContain('expires_at = NULL');
  });

  it('blocks login until expires_at and then allows it', async () => {
    const db = new FakeBanDatabase();
    const playerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    expect(await upsertTemporaryBan(db, {
      deploymentId: 'dep', worldId: 'anarchy', playerId, reason: 'AutoClicker — deterministic PvP click pattern',
      adminId: 'system:autoclicker', durationMs: 1_800_000,
    })).toBe(true);
    expect((await readBan(db, 'dep', 'anarchy', playerId))?.banned).toBe(true);
    db.now += 1_800_000;
    expect((await readBan(db, 'dep', 'anarchy', playerId))?.banned).toBe(false);
    expect(await listActiveBans(db, 'dep', 'anarchy')).toEqual([]);
  });

  it('does not keep an expired ban active in the cache', () => {
    const list = new AdminBanList();
    const now = 1_000;
    list.add({
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      reason: 'AutoClicker — deterministic PvP click pattern',
      adminId: 'system:autoclicker',
      at: now,
      expiresAt: now + 1_800_000,
    }, now);
    expect(list.has('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now + 1_799_999)).toBe(true);
    expect(list.has('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now + 1_800_000)).toBe(false);
    expect(list.size).toBe(0);
  });

  it('does not treat a memory-only write as a successful automatic ban', async () => {
    const disabled = {
      enabled: false,
      deploymentId: null,
      appliedMigrations: [],
      async start() {},
      async close() {},
      async query() { return { rows: [], rowCount: 0 }; },
      async transaction<T>(fn: (tx: Queryable) => Promise<T>) { return fn(this as never); },
    } as Database;
    const service = new TemporaryBanService(disabled, 'memory');
    await expect(service.apply({
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:1',
      durationMs: 1_800_000,
      evidence,
    })).rejects.toBeInstanceOf(DatabaseDisabledError);
  });

  it('does not confirm a ban when the write fails', async () => {
    const db = new FakeBanDatabase();
    db.failWrite = true;
    const service = new TemporaryBanService(db, 'dep');
    await expect(service.apply({
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:1',
      durationMs: 1_800_000,
      evidence,
    })).rejects.toThrow(/write failed/);
    expect(db.bans.size).toBe(0);
  });

  it('does not create a second ban for a repeated episode', async () => {
    const db = new FakeBanDatabase();
    const service = new TemporaryBanService(db, 'dep');
    const input = {
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:1000',
      durationMs: 1_800_000,
      evidence,
    };
    const first = await service.apply(input);
    const second = await service.apply(input);
    expect(first.applied).toBe(true);
    expect(second.replayed).toBe(true);
    expect(db.bans.size).toBe(1);
    expect(db.audits.length).toBe(1);
  });

  it('keeps enforcement disabled by default and validates startup config', () => {
    const config = loadServerConfig({}, process.cwd());
    expect(config.autoclickerEnforcement.enabled).toBe(false);
    expect(config.autoclickerEnforcement.banDurationMs).toBe(1_800_000);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_ENFORCEMENT: 'maybe' })).toThrow(/FC_AUTOCLICKER_ENFORCEMENT/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_MIN_SUSPICIOUS_DURATION_MS: '1000' })).toThrow(/minSuspiciousDurationMs/);
  });
});

describe('world ban expiry without restart', () => {
  it('lets an expired temporary ban stop blocking joins', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ban-exp-'));
    let now = 5_000;
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', SERVER_MODE: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
      }, process.cwd()),
      dataDir: dir,
      port: 0,
      pluginDir: join(dir, 'no-plugins'),
      loadExamplePlugin: false,
      loadBuiltinPlugins: false,
    }, { nowMs: () => now });
    try {
      await world.initialize();
      const playerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      world.syncBanCache(playerId, {
        banned: true,
        reason: 'AutoClicker — deterministic PvP click pattern',
        adminId: 'system:autoclicker',
        observedAt: new Date(now),
        expiresAt: now + 1_800_000,
      });
      expect(world.isPlayerBanned(playerId)).toBe(true);
      expect(world.banView(playerId).banned).toBe(true);
      now += 1_800_000;
      expect(world.isPlayerBanned(playerId)).toBe(false);
      expect(world.banView(playerId).banned).toBe(false);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps a live temporary ban across reconnect and ignores a stale connection close', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ban-re-'));
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', SERVER_MODE: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
      }, process.cwd()),
      dataDir: dir,
      port: 0,
      pluginDir: join(dir, 'no-plugins'),
      loadExamplePlugin: false,
      loadBuiltinPlugins: false,
    });
    try {
      await world.initialize();
      const first = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in first) throw new Error(first.error);
      const playerId = first.player.id;
      const oldConnection = first.player.connectionId;
      world.syncBanCache(playerId, {
        banned: true,
        reason: 'AutoClicker — deterministic PvP click pattern',
        adminId: 'system:autoclicker',
        observedAt: new Date(),
        expiresAt: Date.now() + 1_800_000,
      });
      expect(world.isPlayerBanned(playerId)).toBe(true);
      world.disconnect(playerId, true, oldConnection);
      const again = world.join({ sink: { send() {} }, name: 'Ada', sessionToken: first.player.sessionToken });
      expect('error' in again && again.error === 'banned').toBe(true);
      world.syncBanCache(playerId, {
        banned: false,
        reason: '',
        adminId: '',
        observedAt: new Date(),
      });
      const resumed = world.join({ sink: { send() {} }, name: 'Ada', sessionToken: first.player.sessionToken });
      if ('error' in resumed) throw new Error(resumed.error);
      const newer = resumed.player.connectionId;
      expect(world.disconnectAdminConnection(playerId, oldConnection)).toBe('replaced');
      expect(resumed.player.connected).toBe(true);
      expect(resumed.player.connectionId).toBe(newer);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
