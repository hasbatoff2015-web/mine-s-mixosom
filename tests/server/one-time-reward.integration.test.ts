import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgresDatabase } from '../../server/db/database';
import { MegacoinService } from '../../server/economy/service';
import { EconomyLimitError } from '../../server/economy/errors';
import { PostgresGameplayEconomy } from '../../server/economy/postgresAuthority';
import { IdempotencyService, economyRequestScope } from '../../server/db/idempotency';
import { EconomyService } from '../../server/services/economy';
import { KillStatistics } from '../../server/services/killStats';
import { JsonFileStore } from '../../server/services/jsonStore';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  MAX_SUBSCRIPTION_SOURCE_TYPE,
  maxSubscriptionSourceId,
} from '../../shared/maxSubscriptionBonus';
import { ECONOMY_INITIAL_BALANCE, ECONOMY_MAX_BALANCE } from '../../server/services/economy';

const databaseUrl = process.env.FC_TEST_DATABASE_URL?.trim() ?? '';

function assertSafeTestUrl(value: string): void {
  const parsed = new URL(value);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (name === '' || /prod/i.test(name) || name === 'template0' || name === 'template1') {
    throw new Error(`refusing FC_TEST_DATABASE_URL database "${name || '(none)'}"`);
  }
}

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('invalid schema name');
  return `"${name}"`;
}

describe.skipIf(databaseUrl === '')('postgres one-time MAX subscription reward', () => {
  const schemas: string[] = [];
  const opened: PostgresDatabase[] = [];
  const dirs: string[] = [];
  let admin: pg.Client | undefined;
  let database!: PostgresDatabase;
  let coins!: MegacoinService;

  function open(searchPath: string, deploymentId: string): PostgresDatabase {
    const created = new PostgresDatabase({
      url: databaseUrl,
      deploymentId,
      poolMax: 4,
      searchPath,
    });
    opened.push(created);
    return created;
  }

  async function makeSchema(): Promise<string> {
    if (!admin) throw new Error('admin client missing');
    const name = `fc_it_${randomBytes(8).toString('hex')}`;
    await admin.query(`CREATE SCHEMA ${quoteIdent(name)}`);
    schemas.push(name);
    return name;
  }

  beforeAll(async () => {
    assertSafeTestUrl(databaseUrl);
    admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    const schemaName = await makeSchema();
    database = open(schemaName, 'dev');
    await database.start();
    coins = new MegacoinService(database, 'dev', 'anarchy');
  }, 30_000);

  afterAll(async () => {
    for (const openedDatabase of opened.splice(0)) {
      await openedDatabase.close().catch(() => undefined);
    }
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
    if (!admin) return;
    try {
      for (const name of schemas) await admin.query(`DROP SCHEMA IF EXISTS ${quoteIdent(name)} CASCADE`);
    } finally {
      await admin.end().catch(() => undefined);
      admin = undefined;
    }
  }, 30_000);

  function claim(playerId: string, amount = MAX_SUBSCRIPTION_REWARD_AMOUNT) {
    return coins.claimOneTimeReward({
      playerId,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount,
      reason: MAX_SUBSCRIPTION_REASON,
      displayName: 'Ada',
    });
  }

  async function sourceRows(playerId: string) {
    const sourceId = maxSubscriptionSourceId(MAX_SUBSCRIPTION_CAMPAIGN_ID, playerId);
    const rows = await database.query<{ delta: string; source_id: string }>(
      `SELECT l.delta::text AS delta, o.source_id
       FROM economy_operations o
       JOIN economy_ledger l
         ON l.deployment_id = o.deployment_id
        AND l.economy_scope = o.economy_scope
        AND l.operation_id = o.operation_id
       WHERE o.deployment_id = $1
         AND o.economy_scope = $2
         AND o.source_type = $3
         AND o.source_id = $4`,
      [coins.deploymentId, coins.economyScope, MAX_SUBSCRIPTION_SOURCE_TYPE, sourceId],
    );
    return rows.rows;
  }

  it('pays once, ignores repeats, and keeps a single ledger credit under concurrency', async () => {
    const playerId = randomUUID();
    expect(await coins.getOneTimeRewardStatus(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
    const first = await claim(playerId);
    expect(first).toMatchObject({ outcome: 'claimed', amount: 25, balance: ECONOMY_INITIAL_BALANCE + 25 });
    const again = await claim(playerId);
    expect(again.outcome).toBe('already_claimed');
    expect(await coins.getBalance(playerId)).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(await sourceRows(playerId)).toHaveLength(1);

    const other = randomUUID();
    const raced = await Promise.all(Array.from({ length: 8 }, () => claim(other)));
    expect(raced.filter((result) => result.outcome === 'claimed')).toHaveLength(1);
    expect(await coins.getBalance(other)).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(await sourceRows(other)).toHaveLength(1);
    expect(await coins.getOneTimeRewardStatus(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    expect(await coins.getOneTimeRewardStatus(randomUUID(), MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
  }, 30_000);

  it('does not consume the source when the balance cap rejects the credit', async () => {
    const playerId = randomUUID();
    await coins.ensureAccount({ playerId, displayName: 'Cap' });
    await coins.setBalance({ playerId, balance: ECONOMY_MAX_BALANCE - 10, reason: 'ADMIN_SET' });
    await expect(claim(playerId)).rejects.toBeInstanceOf(EconomyLimitError);
    expect(await coins.getOneTimeRewardStatus(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
    expect(await sourceRows(playerId)).toHaveLength(0);
    expect(await coins.getBalance(playerId)).toBe(ECONOMY_MAX_BALANCE - 10);
  }, 30_000);

  it('keeps already_claimed after a new service instance', async () => {
    const playerId = randomUUID();
    await claim(playerId);
    const restarted = new MegacoinService(database, 'dev', 'anarchy');
    expect(await restarted.getOneTimeRewardStatus(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    const again = await restarted.claimOneTimeReward({
      playerId,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
      reason: MAX_SUBSCRIPTION_REASON,
    });
    expect(again.outcome).toBe('already_claimed');
    expect(await restarted.getBalance(playerId)).toBe(ECONOMY_INITIAL_BALANCE + 25);
  }, 30_000);

  it('lets the same player claim again in another economy scope', async () => {
    const playerId = randomUUID();
    await claim(playerId);
    const survival = new MegacoinService(database, 'dev', 'survival');
    expect(await survival.getOneTimeRewardStatus(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
    const paid = await survival.claimOneTimeReward({
      playerId,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
      reason: MAX_SUBSCRIPTION_REASON,
      displayName: 'Ada',
    });
    expect(paid.outcome).toBe('claimed');
  }, 30_000);

  it('keeps the first wait start and does not reopen a legacy 250 source', async () => {
    const playerId = randomUUID();
    expect(await coins.startOneTimeRewardWait(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID, 4_000)).toBe(4_000);
    expect(await coins.startOneTimeRewardWait(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID, 9_000)).toBe(4_000);
    expect(await coins.getOneTimeRewardWait(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe(4_000);
    await claim(playerId);
    const again = await coins.claimOneTimeReward({
      playerId,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
      reason: MAX_SUBSCRIPTION_REASON,
    });
    expect(again.outcome).toBe('already_claimed');
    expect(await coins.getBalance(playerId)).toBe(ECONOMY_INITIAL_BALANCE + 25);
  }, 30_000);

  it('maps a closed database to unavailable without minting', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-max-bonus-pg-'));
    dirs.push(dir);
    const store = new JsonFileStore(dir);
    const schema = await makeSchema();
    const closed = open(schema, 'dev');
    await closed.start();
    const closedCoins = new MegacoinService(closed, 'dev', 'anarchy');
    const economy = new PostgresGameplayEconomy(
      closedCoins,
      new IdempotencyService(closed, 'dev', economyRequestScope('anarchy')),
      new EconomyService(store),
      new KillStatistics(store),
    );
    await closed.close();
    const playerId = randomUUID();
    expect(await economy.getOneTimeRewardStatus(playerId, MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('unavailable');
    expect(await economy.claimOneTimeReward({
      playerId,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
      reason: MAX_SUBSCRIPTION_REASON,
    })).toEqual({ ok: false, reason: 'unavailable' });
  }, 30_000);
});
