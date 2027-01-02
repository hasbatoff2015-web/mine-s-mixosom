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
import {
  AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  loadAutoclickerEnforcementConfig,
} from '../../server/anticheat/autoclicker/enforcementConfig';
import { SELECT_AUTOCLICKER_BAN_AUDIT_SQL, SELECT_AUTOCLICKER_BAN_EVIDENCE_SQL } from '../../server/db/audit';
import { TemporaryBanService } from '../../server/anticheat/autoclicker/temporaryBan';
import { isUnknownCommit } from '../../server/db/commitOutcome';
import { DatabaseDisabledError, UnknownCommitError } from '../../server/db/errors';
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
  failReadBan = false;
  failCommit = false;
  persistOnUnknownCommit = true;
  readonly bans = new Map<string, BanState>();
  readonly idempotency = new Map<string, { state: string; response: unknown; operation: string; actor: string; hash: string }>();
  readonly audits: Array<{
    event_id: unknown;
    deployment_id: unknown;
    request_id: unknown;
    admin_id: unknown;
    action: unknown;
    target_type: unknown;
    target_id: unknown;
    reason: unknown;
    server_mode: unknown;
    world_id: unknown;
    success: unknown;
    metadata: Record<string, unknown>;
    created_at: Date;
  }> = [];

  async start(): Promise<void> {}
  async close(): Promise<void> {}

  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const bans = new Map(this.bans);
    const idempotency = new Map(this.idempotency);
    const audits = [...this.audits];
    try {
      const result = await fn(this);
      if (this.failCommit) {
        if (!this.persistOnUnknownCommit) {
          this.bans.clear();
          for (const [key, value] of bans) this.bans.set(key, value);
          this.idempotency.clear();
          for (const [key, value] of idempotency) this.idempotency.set(key, value);
          this.audits.splice(0, this.audits.length, ...audits);
        }
        throw new Error('Connection terminated during COMMIT');
      }
      return result;
    } catch (error) {
      if (!(error instanceof Error) || !/COMMIT/.test(error.message)) {
        this.bans.clear();
        for (const [key, value] of bans) this.bans.set(key, value);
        this.idempotency.clear();
        for (const [key, value] of idempotency) this.idempotency.set(key, value);
        this.audits.splice(0, this.audits.length, ...audits);
      }
      throw error;
    }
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
      const row = {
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
        metadata: JSON.parse(String(params?.[11])) as Record<string, unknown>,
        created_at: new Date(this.now),
      };
      this.audits.push(row);
      return { rows: [row] as T[], rowCount: 1 };
    }
    if (sql === SELECT_AUTOCLICKER_BAN_EVIDENCE_SQL || sql.includes("metadata->>'expiresAt'")) {
      const worldId = String(params?.[1]);
      const playerId = String(params?.[2]);
      const expiresAt = String(params?.[3]);
      const rows = this.audits
        .filter((row) => row.world_id === worldId
          && row.action === 'autoclicker_temp_ban'
          && row.admin_id === 'system:autoclicker'
          && row.success === true
          && String(row.target_id) === playerId
          && String(row.metadata.expiresAt ?? '') === expiresAt)
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
        .slice(0, 1);
      return { rows: rows as T[], rowCount: rows.length };
    }
    if (sql === SELECT_AUTOCLICKER_BAN_AUDIT_SQL || sql.includes("action = 'autoclicker_temp_ban'")) {
      const worldId = String(params?.[1]);
      const playerIds = new Set((params?.[2] as string[] | undefined) ?? []);
      const limit = Number(params?.[3] ?? 400);
      const rows = this.audits
        .filter((row) => row.world_id === worldId
          && row.action === 'autoclicker_temp_ban'
          && row.admin_id === 'system:autoclicker'
          && row.success === true
          && playerIds.has(String(row.target_id)))
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
        .slice(0, limit);
      return { rows: rows as T[], rowCount: rows.length };
    }
    if (sql === SELECT_ACTIVE_BANS_SQL || sql.includes('FROM admin_player_bans') && sql.includes('expires_at > clock.observed_at') && sql.includes('player_id, reason')) {
      const rows = [...this.bans.entries()]
        .filter(([, ban]) => ban.banned && (ban.expiresAt == null || ban.expiresAt > this.now))
        .map(([playerId, ban]) => ({
          player_id: playerId,
          reason: ban.reason,
          admin_id: ban.adminId,
          expires_at: ban.expiresAt == null ? null : new Date(ban.expiresAt),
          observed_at: new Date(this.now),
        }));
      return { rows: rows as T[], rowCount: rows.length };
    }
    if (sql.includes('clock_timestamp() AS observed_at') && !sql.includes('admin_player_bans')) {
      return { rows: [{ observed_at: new Date(this.now) }] as T[], rowCount: 1 };
    }
    if (sql === SELECT_BAN_SQL || sql.includes('clock_timestamp() AS observed_at') && sql.includes('LEFT JOIN admin_player_bans')) {
      if (this.failReadBan) throw new Error('ban read failed');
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

const policy = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };

const evidence = {
  policyVersion: 'autoclicker-enforcement-v1',
  observationDurationMs: 7_000,
  validIntervalCount: 80,
  coefficientOfVariation: 0,
  madOverMedian: 0,
  repeatedIntervalRatio: 1,
  modeNeighborhoodRatio: 1,
  standardDeviationMs: 0,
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
      policy,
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
      policy,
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
      policy,
    };
    const first = await service.apply(input);
    const second = await service.apply(input);
    expect(first.applied).toBe(true);
    expect(first.outcome).toBe('committed');
    expect(first.row?.banned).toBe(true);
    expect(second.replayed).toBe(true);
    expect(db.bans.size).toBe(1);
    expect(db.audits.length).toBe(1);
    expect(db.audits[0]?.metadata.policy).toMatchObject({
      highConfidenceCv: 0.035,
      minIntervals: 48,
    });
    expect(db.audits[0]?.metadata.score).toBe(90);
    expect(db.audits[0]?.metadata.triggeredFeatures).toEqual(['client:low_cv']);
  });

  it('stores v2 high-confidence evidence without using detector score as the sanction basis', async () => {
    const db = new FakeBanDatabase();
    const service = new TemporaryBanService(db, 'dep');
    const result = await service.apply({
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:v2',
      durationMs: 1_800_000,
      evidence: {
        ...evidence,
        evidenceFormat: 'autoclicker-high-confidence-v2',
        validClientIntervals: 80,
        validServerIntervals: 80,
        consideredServerIntervals: 80,
        validServerIntervalCoverage: 1,
        ingressBurstCount: 0,
        excludedServerIntervals: 0,
        clientMetrics: {
          sampleCount: 80,
          coefficientOfVariation: 0,
          madOverMedian: 0,
          repeatedIntervalRatio: 1,
          modeNeighborhoodRatio: 1,
          standardDeviationMs: 0,
          medianIntervalMs: 50,
        },
        serverMetrics: {
          sampleCount: 80,
          coefficientOfVariation: 0,
          madOverMedian: 0,
          repeatedIntervalRatio: 1,
          modeNeighborhoodRatio: 1,
          standardDeviationMs: 0,
          medianIntervalMs: 50,
        },
        rhythmAgreement: 0,
        consecutiveHighConfidenceEvaluations: 3,
        detectorObservation: {
          status: 'observing',
          score: 0,
          triggeredFeatures: ['insufficient_samples'],
          note: 'Дополнительное наблюдение detector. Это не основание автоматической санкции.',
        },
        score: undefined,
        triggeredFeatures: undefined,
      },
      policy,
    });
    expect(result.outcome).toBe('committed');
    expect(db.audits[0]?.metadata.evidenceFormat).toBe('autoclicker-high-confidence-v2');
    expect(db.audits[0]?.metadata.score).toBeUndefined();
    expect(db.audits[0]?.metadata.detectorObservation).toMatchObject({ status: 'observing', score: 0 });
    expect(db.audits[0]?.metadata.validServerIntervalCoverage).toBe(1);
  });

  it('returns the committed row even if a later ban read would fail', async () => {
    const db = new FakeBanDatabase();
    const service = new TemporaryBanService(db, 'dep');
    const input = {
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:readback',
      durationMs: 1_800_000,
      evidence,
      policy,
    };
    const applied = await service.apply(input);
    db.failReadBan = true;
    expect(applied.outcome).toBe('committed');
    expect(applied.row?.banned).toBe(true);
    expect(db.bans.get(input.playerId)?.banned).toBe(true);
    const reconciled = await service.reconcile(input);
    expect(reconciled.outcome).toBe('committed');
    expect(reconciled.row?.banned).toBe(true);
  });

  it('marks a lost COMMIT as outcome_unknown and retries the same request id', async () => {
    const db = new FakeBanDatabase();
    db.failCommit = true;
    db.persistOnUnknownCommit = true;
    const service = new TemporaryBanService(db, 'dep');
    const input = {
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:unknown',
      durationMs: 1_800_000,
      evidence,
      policy,
    };
    const unknown = await service.apply(input);
    expect(unknown.outcome).toBe('outcome_unknown');
    expect(db.bans.get(input.playerId)?.banned).toBe(true);
    db.failCommit = false;
    const replayed = await service.reconcile(input);
    expect(replayed.outcome).toBe('committed');
    expect(replayed.replayed).toBe(true);
    expect(replayed.row?.banned).toBe(true);
    expect(db.bans.size).toBe(1);
  });

  it('does not treat a rolled-back write as a ban', async () => {
    const db = new FakeBanDatabase();
    db.failCommit = true;
    db.persistOnUnknownCommit = false;
    const service = new TemporaryBanService(db, 'dep');
    const input = {
      playerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: 'p:c:rollback',
      durationMs: 1_800_000,
      evidence,
      policy,
    };
    expect((await service.apply(input)).outcome).toBe('outcome_unknown');
    expect(db.bans.size).toBe(0);
    db.failCommit = false;
    db.failWrite = true;
    const confirmed = await service.reconcile(input);
    expect(confirmed.outcome).toBe('not_committed');
    expect(db.bans.size).toBe(0);
  });

  it('keeps enforcement disabled by default and validates startup config', () => {
    const config = loadServerConfig({}, process.cwd());
    expect(config.autoclickerEnforcement.enabled).toBe(false);
    expect(config.autoclickerEnforcement.banDurationMs).toBe(1_800_000);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_ENFORCEMENT: 'maybe' })).toThrow(/FC_AUTOCLICKER_ENFORCEMENT/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_MIN_SUSPICIOUS_DURATION_MS: '1000' })).toThrow(/minSuspiciousDurationMs/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_CV: '0.08' })).toThrow(/highConfidenceCv/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_MAD: '0.08' })).toThrow(/highConfidenceMadRatio/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_REPEATED: '0.72' })).toThrow(/highConfidenceRepeatedRatio/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_MODE: '0.70' })).toThrow(/highConfidenceModeRatio/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_STDEV_MS: '6' })).toThrow(/highConfidenceStdevMs/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_RHYTHM_TOLERANCE: '0.25' })).toThrow(/rhythmMedianTolerance/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_ENFORCEMENT_MIN_INTERVALS: '40' })).toThrow(/minIntervals/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_WINDOWS: '2' })).toThrow(/consecutiveHighConfidenceWindows/);
    expect(() => loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_MAX_EVAL_AGE_MS: '5000' })).toThrow(/maxEvaluationAgeMs/);
    expect(loadAutoclickerEnforcementConfig({ FC_AUTOCLICKER_HIGH_CV: '0.02' }).highConfidenceCv).toBe(0.02);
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

async function bootPostgresWorld(
  db: FakeBanDatabase,
  options: { nowMs?: () => number; nowMonotonicMs?: () => number; dir?: string } = {},
) {
  const dir = options.dir ?? await mkdtemp(join(tmpdir(), 'fc-ban-pg-'));
  const world = new WorldInstance({
    ...loadServerConfig({
      HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', SERVER_MODE: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
      FC_AUTOCLICKER_ENFORCEMENT: '1',
    }, process.cwd()),
    dataDir: dir,
    port: 0,
    pluginDir: join(dir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: false,
  }, {
    database: db,
    nowMs: options.nowMs,
    nowMonotonicMs: options.nowMonotonicMs,
  });
  await world.initialize();
  return { world, dir };
}

describe('postgres ban clock, readback and evidence', () => {
  it('keeps a temporary ban when the app clock is 15 minutes ahead of PostgreSQL', async () => {
    const db = new FakeBanDatabase();
    let mono = 1_000;
    const { world, dir } = await bootPostgresWorld(db, {
      nowMs: () => db.now + 15 * 60_000,
      nowMonotonicMs: () => mono,
    });
    try {
      const playerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      world.syncBanCache(playerId, {
        banned: true,
        reason: 'AutoClicker — deterministic PvP click pattern',
        adminId: 'system:autoclicker',
        observedAt: new Date(db.now),
        expiresAt: new Date(db.now + 1_800_000),
      });
      expect(world.isPlayerBanned(playerId)).toBe(true);
      mono += 1_799_999;
      expect(world.isPlayerBanned(playerId)).toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not expire a temporary ban early when the app clock is 15 minutes behind PostgreSQL', async () => {
    const db = new FakeBanDatabase();
    let mono = 1_000;
    const { world, dir } = await bootPostgresWorld(db, {
      nowMs: () => db.now - 15 * 60_000,
      nowMonotonicMs: () => mono,
    });
    try {
      const playerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      world.syncBanCache(playerId, {
        banned: true,
        reason: 'AutoClicker — deterministic PvP click pattern',
        adminId: 'system:autoclicker',
        observedAt: new Date(db.now),
        expiresAt: new Date(db.now + 1_800_000),
      });
      expect(world.isPlayerBanned(playerId)).toBe(true);
      mono += 1_800_000;
      expect(world.isPlayerBanned(playerId)).toBe(false);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('reloads a live temporary ban and drops an already expired one', async () => {
    const db = new FakeBanDatabase();
    const liveId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const expiredId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const permanentId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    db.bans.set(liveId, {
      banned: true,
      reason: 'AutoClicker — deterministic PvP click pattern',
      adminId: 'system:autoclicker',
      expiresAt: db.now + 1_800_000,
    });
    db.bans.set(expiredId, {
      banned: true,
      reason: 'AutoClicker — deterministic PvP click pattern',
      adminId: 'system:autoclicker',
      expiresAt: db.now - 1,
    });
    db.bans.set(permanentId, {
      banned: true,
      reason: 'manual',
      adminId: 'admin-owner',
      expiresAt: null,
    });
    const first = await bootPostgresWorld(db);
    try {
      expect(first.world.isPlayerBanned(liveId)).toBe(true);
      expect(first.world.isPlayerBanned(expiredId)).toBe(false);
      expect(first.world.isPlayerBanned(permanentId)).toBe(true);
    } finally {
      await first.world.stop();
    }
    const second = await bootPostgresWorld(db, { dir: first.dir });
    try {
      expect(second.world.isPlayerBanned(liveId)).toBe(true);
      expect(second.world.isPlayerBanned(expiredId)).toBe(false);
      expect(second.world.isPlayerBanned(permanentId)).toBe(true);
    } finally {
      await second.world.stop();
      await rm(first.dir, { recursive: true, force: true });
    }
  });

  it('keeps protection after a committed ban whose later read fails, and blocks reconnect', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, 'p:c:protect', evidence);
      db.failReadBan = true;
      expect(db.bans.get(joined.player.id)?.banned).toBe(true);
      expect(world.storedBan(joined.player.id)).toBe(true);
      const again = world.join({ sink: { send() {} }, name: 'Ada', sessionToken: joined.player.sessionToken });
      expect('error' in again && again.error === 'banned').toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not disconnect on an unknown commit and retries after the database recovers', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      const original = joined.player.connectionId;
      db.failCommit = true;
      db.persistOnUnknownCommit = true;
      await world.applyAutoclickerBan(joined.player.id, original, 'p:c:unknown-world', evidence);
      expect(joined.player.connected).toBe(true);
      expect(world.isPlayerBanned(joined.player.id)).toBe(true);
      db.failCommit = false;
      await world.retryUnsyncedBans();
      expect(world.storedBan(joined.player.id)).toBe(true);
      expect(joined.player.connected).toBe(false);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('clears banUnsynced when PostgreSQL confirms the ban was not written', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      db.failCommit = true;
      db.persistOnUnknownCommit = false;
      await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, 'p:c:missing', evidence);
      expect(world.isPlayerBanned(joined.player.id)).toBe(true);
      db.failCommit = false;
      db.failWrite = true;
      await world.retryUnsyncedBans();
      expect(world.storedBan(joined.player.id)).toBe(false);
      expect(world.isPlayerBanned(joined.player.id)).toBe(false);
      expect(joined.player.connected).toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not disconnect a newer connectionId after the original ban commits', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      const original = joined.player.connectionId;
      world.disconnect(joined.player.id, true, original);
      const resumed = world.join({ sink: { send() {} }, name: 'Ada', sessionToken: joined.player.sessionToken });
      if ('error' in resumed) throw new Error(resumed.error);
      const newer = resumed.player.connectionId;
      expect(newer).not.toBe(original);
      await world.applyAutoclickerBan(joined.player.id, original, 'p:c:newer-conn', evidence);
      expect(db.bans.get(joined.player.id)?.banned).toBe(true);
      expect(world.storedBan(joined.player.id)).toBe(true);
      expect(resumed.player.connected).toBe(true);
      expect(resumed.player.connectionId).toBe(newer);
      expect(world.disconnectAdminConnection(joined.player.id, original)).toBe('replaced');
      expect(resumed.player.connected).toBe(true);
      world.disconnect(joined.player.id, true, newer);
      const blocked = world.join({ sink: { send() {} }, name: 'Ada', sessionToken: joined.player.sessionToken });
      expect('error' in blocked && blocked.error === 'banned').toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('still writes a temporary ban after the captured connection disconnects', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      const original = joined.player.connectionId;
      world.disconnect(joined.player.id, true, original);
      await world.applyAutoclickerBan(joined.player.id, original, 'p:c:offline-apply', evidence);
      expect(db.bans.get(joined.player.id)?.banned).toBe(true);
      expect(world.storedBan(joined.player.id)).toBe(true);
      const blocked = world.join({ sink: { send() {} }, name: 'Ada', sessionToken: joined.player.sessionToken });
      expect('error' in blocked && blocked.error === 'banned').toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('restores autoclicker evidence after restart and ignores a manual AutoClicker reason', async () => {
    const db = new FakeBanDatabase();
    const first = await bootPostgresWorld(db);
    let playerId = '';
    let appliedAt = '';
    try {
      const joined = first.world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      playerId = joined.player.id;
      await first.world.applyAutoclickerBan(playerId, joined.player.connectionId, 'p:c:evidence', evidence);
      const view = first.world.adminAutoclickerEnforcementView();
      expect(view.enabled).toBe(true);
      expect(view.postgres).toBe(true);
      expect(view.banDurationMs).toBe(1_800_000);
      expect(view.thresholds.highConfidenceCv).toBe(0.035);
      expect(view.activeTemporaryBans).toHaveLength(1);
      expect(view.activeTemporaryBans[0]?.evidence).toMatchObject({
        coefficientOfVariation: 0,
        validIntervalCount: 80,
      });
      appliedAt = String(view.activeTemporaryBans[0]?.appliedAt ?? '');
      expect(appliedAt).toBe(new Date(db.now).toISOString());
    } finally {
      await first.world.stop();
    }
    db.now += 60_000;
    const second = await bootPostgresWorld(db, { dir: first.dir });
    try {
      const restored = second.world.adminAutoclickerEnforcementView();
      expect(restored.activeTemporaryBans[0]?.appliedAt).toBe(appliedAt);
      expect(restored.activeTemporaryBans[0]?.evidence).toMatchObject({ validIntervalCount: 80 });
      db.bans.set(playerId, {
        banned: false,
        reason: 'cleared',
        adminId: 'admin-owner',
        expiresAt: null,
      });
      second.world.syncBanCache(playerId, {
        banned: false,
        reason: 'cleared',
        adminId: 'admin-owner',
        observedAt: new Date(db.now),
      });
      expect(second.world.adminAutoclickerEnforcementView().activeTemporaryBans).toHaveLength(0);
      const manualId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      db.bans.set(manualId, {
        banned: true,
        reason: 'AutoClicker lookalike',
        adminId: 'admin-owner',
        expiresAt: null,
      });
      second.world.syncBanCache(manualId, {
        banned: true,
        reason: 'AutoClicker lookalike',
        adminId: 'admin-owner',
        observedAt: new Date(db.now),
        expiresAt: null,
      });
      expect(second.world.adminAutoclickerEnforcementView().activeTemporaryBans).toHaveLength(0);
    } finally {
      await second.world.stop();
      await rm(first.dir, { recursive: true, force: true });
    }
  });

  it('does not reuse evidence from a previous automatic ban', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const playerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      db.bans.set(playerId, {
        banned: true,
        reason: 'AutoClicker — deterministic PvP click pattern',
        adminId: 'system:autoclicker',
        expiresAt: db.now + 1_800_000,
      });
      db.audits.push({
        event_id: '11111111-1111-4111-8111-111111111111',
        deployment_id: 'dep',
        request_id: '22222222-2222-4222-8222-222222222222',
        admin_id: 'system:autoclicker',
        action: 'autoclicker_temp_ban',
        target_type: 'player',
        target_id: playerId,
        reason: 'AutoClicker — deterministic PvP click pattern',
        server_mode: 'anarchy',
        world_id: 'anarchy',
        success: true,
        metadata: {
          expiresAt: new Date(db.now - 5_000).toISOString(),
          validIntervalCount: 12,
          coefficientOfVariation: 0.2,
        },
        created_at: new Date(db.now - 10_000),
      });
      await world.stop();
      const restarted = await bootPostgresWorld(db, { dir });
      try {
        const view = restarted.world.adminAutoclickerEnforcementView();
        expect(view.activeTemporaryBans).toHaveLength(1);
        expect(view.activeTemporaryBans[0]?.evidence).toBeNull();
        expect(view.activeTemporaryBans[0]?.appliedAt).toBeNull();
      } finally {
        await restarted.world.stop();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('classifies unknown commit from driver codes and typed errors', () => {
    expect(isUnknownCommit(new UnknownCommitError())).toBe(true);
    expect(isUnknownCommit(Object.assign(new Error('driver failure'), { code: '08006' }))).toBe(true);
    expect(isUnknownCommit(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }))).toBe(true);
    expect(isUnknownCommit(new Error('write failed'))).toBe(false);
  });

  it('does not disconnect when the ban write fails before commit', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      db.failWrite = true;
      await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, 'p:c:write-fail', evidence);
      expect(db.bans.size).toBe(0);
      expect(world.storedBan(joined.player.id)).toBe(false);
      expect(joined.player.connected).toBe(true);
      expect(world.adminAutoclickerEnforcementView().banCacheSynced).toBe(false);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps banCacheSynced false while an automatic ban is unsynced', async () => {
    const db = new FakeBanDatabase();
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const joined = world.join({ sink: { send() {} }, name: 'Ada' });
      if ('error' in joined) throw new Error(joined.error);
      db.failCommit = true;
      db.persistOnUnknownCommit = true;
      await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, 'p:c:sync-flag', evidence);
      expect(world.adminAutoclickerEnforcementView().banCacheSynced).toBe(false);
      db.failCommit = false;
      await world.retryUnsyncedBans();
      expect(world.adminAutoclickerEnforcementView().banCacheSynced).toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('restores current evidence even after more than 400 older audit rows', async () => {
    const db = new FakeBanDatabase();
    const playerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const expiresAt = db.now + 1_800_000;
    db.bans.set(playerId, {
      banned: true,
      reason: 'AutoClicker — deterministic PvP click pattern',
      adminId: 'system:autoclicker',
      expiresAt,
    });
    db.audits.push({
      event_id: '11111111-1111-4111-8111-111111111111',
      deployment_id: 'dep',
      request_id: '22222222-2222-4222-8222-222222222222',
      admin_id: 'system:autoclicker',
      action: 'autoclicker_temp_ban',
      target_type: 'player',
      target_id: playerId,
      reason: 'AutoClicker — deterministic PvP click pattern',
      server_mode: 'anarchy',
      world_id: 'anarchy',
      success: true,
      metadata: {
        expiresAt: new Date(expiresAt).toISOString(),
        validIntervalCount: 80,
        coefficientOfVariation: 0,
      },
      created_at: new Date(db.now - 60_000),
    });
    for (let index = 0; index < 401; index += 1) {
      db.audits.push({
        event_id: `33333333-3333-4333-8333-${index.toString(16).padStart(12, '0')}`,
        deployment_id: 'dep',
        request_id: `44444444-4444-4444-8444-${index.toString(16).padStart(12, '0')}`,
        admin_id: 'system:autoclicker',
        action: 'autoclicker_temp_ban',
        target_type: 'player',
        target_id: playerId,
        reason: 'AutoClicker — deterministic PvP click pattern',
        server_mode: 'anarchy',
        world_id: 'anarchy',
        success: true,
        metadata: {
          expiresAt: new Date(db.now - 10_000 - index).toISOString(),
          validIntervalCount: 12,
        },
        created_at: new Date(db.now - index),
      });
    }
    const { world, dir } = await bootPostgresWorld(db);
    try {
      const view = world.adminAutoclickerEnforcementView();
      expect(view.activeTemporaryBans[0]?.evidence).toMatchObject({ validIntervalCount: 80 });
      expect(view.activeTemporaryBans[0]?.appliedAt).toBe(new Date(db.now - 60_000).toISOString());
      expect(view.activeTemporaryBans[0]?.automatic).toBe(true);
    } finally {
      await world.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
