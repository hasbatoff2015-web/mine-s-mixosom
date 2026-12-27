import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readBan, upsertBan } from '../../server/admin/banAuthority';
import { AUTOCLICKER_ENFORCEMENT_DEFAULTS } from '../../server/anticheat/autoclicker/enforcementConfig';
import { TemporaryBanService } from '../../server/anticheat/autoclicker/temporaryBan';
import { loadServerConfig } from '../../server/config';
import { PostgresDatabase } from '../../server/db/database';
import { WorldInstance, type ConnectedSink } from '../../server/WorldInstance';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';

const databaseUrl = process.env.FC_TEST_DATABASE_URL?.trim() ?? '';
const policy = { ...AUTOCLICKER_ENFORCEMENT_DEFAULTS, enabled: true };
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

function assertSafeTestUrl(value: string): void {
  const parsed = new URL(value);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (name === '' || /prod/i.test(name) || name === 'template0' || name === 'template1') {
    throw new Error(`refusing database "${name}"`);
  }
}

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('invalid schema name');
  return `"${name}"`;
}

class MemorySink implements ConnectedSink {
  send(): void {}
}

describe.skipIf(databaseUrl === '')('autoclicker temporary ban postgres integration', () => {
  const schemas: string[] = [];
  const opened: PostgresDatabase[] = [];
  const worlds: WorldInstance[] = [];
  let admin: pg.Client | undefined;

  async function makeSchema(): Promise<string> {
    if (!admin) throw new Error('admin client missing');
    const name = `fc_ac_${randomBytes(8).toString('hex')}`;
    await admin.query(`CREATE SCHEMA ${quoteIdent(name)}`);
    schemas.push(name);
    return name;
  }

  function open(searchPath: string): PostgresDatabase {
    const database = new PostgresDatabase({
      url: databaseUrl,
      deploymentId: 'ac-temp-ban',
      poolMax: 4,
      searchPath,
    });
    opened.push(database);
    return database;
  }

  async function boot(database: PostgresDatabase, dataDir?: string): Promise<WorldInstance> {
    const dir = dataDir ?? await mkdtemp(join(tmpdir(), 'fc-ac-pg-'));
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1',
        PORT: '0',
        WORLD: 'anarchy',
        SERVER_MODE: 'anarchy',
        WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8',
        CHUNK_VIEW_RADIUS: '1',
        TICK_RATE: '20',
        PERSIST_INTERVAL_MS: '60000',
        FC_AUTOCLICKER_ENFORCEMENT: '1',
      }),
      dataDir: dir,
      port: 0,
      loadBuiltinPlugins: false,
      pluginDir: join(dir, 'plugins'),
    }, { database });
    worlds.push(world);
    await world.initialize();
    return world;
  }

  beforeAll(async () => {
    assertSafeTestUrl(databaseUrl);
    admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
  }, 30_000);

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop().catch(() => undefined);
  });

  afterAll(async () => {
    for (const database of opened.splice(0)) await database.close().catch(() => undefined);
    if (!admin) return;
    try {
      for (const name of schemas) await admin.query(`DROP SCHEMA IF EXISTS ${quoteIdent(name)} CASCADE`);
    } finally {
      await admin.end().catch(() => undefined);
      admin = undefined;
    }
  }, 30_000);

  it('applies migration 0014 and keeps concurrent episode writes idempotent', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    await database.start();
    expect(database.appliedMigrations).toContain('0014');
    const columns = await database.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = 'admin_player_bans' AND column_name = 'expires_at'`,
      [schema],
    );
    expect(columns.rows).toHaveLength(1);

    const service = new TemporaryBanService(database, 'ac-temp-ban');
    const playerId = randomUUID();
    const input = {
      playerId,
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: `${playerId}:c:1`,
      durationMs: 1_800_000,
      evidence,
      policy,
    };
    const [first, second] = await Promise.all([service.apply(input), service.apply(input)]);
    expect([first.outcome, second.outcome]).toEqual(['committed', 'committed']);
    expect(first.replayed || second.replayed).toBe(true);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', playerId);
    expect(row?.banned).toBe(true);
    expect(row?.expiresAt).not.toBeNull();
    const audits = await database.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM admin_audit_log
       WHERE action = 'autoclicker_temp_ban' AND target_id = $1`,
      [playerId],
    );
    expect(audits.rows[0]?.count).toBe('1');
  });

  it('does not overwrite a permanent manual ban with a temporary ban', async () => {
    const database = open(await makeSchema());
    await database.start();
    const playerId = randomUUID();
    await upsertBan(database, {
      deploymentId: 'ac-temp-ban',
      worldId: 'anarchy',
      playerId,
      reason: 'manual',
      adminId: 'admin-owner',
    });
    const service = new TemporaryBanService(database, 'ac-temp-ban');
    const result = await service.apply({
      playerId,
      serverMode: 'anarchy',
      worldId: 'anarchy',
      caseId: 'case',
      episodeKey: `${playerId}:c:perm`,
      durationMs: 1_800_000,
      evidence,
      policy,
    });
    expect(result.outcome).toBe('committed');
    expect(result.skipped).toBe(true);
    const row = await readBan(database, 'ac-temp-ban', 'anarchy', playerId);
    expect(row?.banned).toBe(true);
    expect(row?.expiresAt).toBeNull();
    expect(row?.adminId).toBe('admin-owner');
  });

  it('restores a live temporary ban and its audit evidence after world restart', async () => {
    const schema = await makeSchema();
    const database = open(schema);
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-pg-'));
    const world = await boot(database, dir);
    const joined = world.join({ sink: new MemorySink(), name: 'Ada' });
    if ('error' in joined) throw new Error(joined.error);
    await world.applyAutoclickerBan(joined.player.id, joined.player.connectionId, `${joined.player.id}:c:restart`, evidence);
    const before = world.adminAutoclickerEnforcementView();
    expect(before.enabled).toBe(true);
    expect(before.postgres).toBe(true);
    expect(before.banCacheSynced).toBe(true);
    expect(before.activeTemporaryBans[0]?.appliedAt).toBeTruthy();
    const appliedAt = before.activeTemporaryBans[0]?.appliedAt;
    await world.stop();
    worlds.splice(worlds.indexOf(world), 1);

    const restarted = await boot(open(schema), dir);
    expect(restarted.isPlayerBanned(joined.player.id)).toBe(true);
    const after = restarted.adminAutoclickerEnforcementView();
    expect(after.activeTemporaryBans[0]?.appliedAt).toBe(appliedAt);
    expect(after.activeTemporaryBans[0]?.evidence).toMatchObject({ validIntervalCount: 80 });
    const blocked = restarted.join({
      sink: new MemorySink(),
      name: 'Ada',
      sessionToken: joined.player.sessionToken,
    });
    expect(blocked).toEqual({ error: 'banned' });
  });
});
