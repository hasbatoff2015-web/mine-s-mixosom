import { randomUUID, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import pg from 'pg';
import { PostgresDatabase } from '../../server/db/database';
import { MegacoinService } from '../../server/economy/service';

// Explicitly local test cluster. No application DB credentials or public schemas.
const socket = process.env.LAB_PG_SOCKET;
if (!socket || !/^\/tmp\/[a-zA-Z0-9_-]+$/.test(socket)) throw Error('Use a temporary local Unix socket');
const url = 'postgresql://scale@localhost:25465/scale_test?host=' + encodeURIComponent(socket);
const schema = 'scale_' + randomBytes(8).toString('hex');
const admin = new pg.Client({ connectionString: url });
await admin.connect();
await admin.query('CREATE SCHEMA ' + schema);
const db = new PostgresDatabase({ url, deploymentId: 'dev', poolMax: 4, searchPath: schema });
const players = Array.from({ length: 300 }, (_, i) => ({ playerId: randomUUID(), displayName: 'Lab' + i }));
const profiles = ['anarchy', 'survival', 'peaceful'] as const;
const times: Record<string, number[]> = {};
const elapsed: Record<string, number> = {};
async function stage(name: string, fn: (s: MegacoinService, i: number) => Promise<unknown>) {
  const before = performance.now();
  const durations: number[] = [];
  await Promise.all(
    profiles.map(async (mode) => {
      const service = new MegacoinService(db, 'dev', mode);
      for (let offset = 0; offset < players.length; offset += 10) {
        await Promise.all(
          players.slice(offset, offset + 10).map(async (_, j) => {
            const start = performance.now();
            await fn(service, offset + j);
            durations.push(performance.now() - start);
          }),
        );
      }
    }),
  );
  elapsed[name] = performance.now() - before;
  times[name] = durations;
}
try {
  await db.start();
  await admin.query('SET search_path TO ' + schema);
  await stage('accounts', (s, i) => s.ensureAccount(players[i]!));
  await stage('purchase', (s, i) => s.debit({ ...players[i]!, amount: 5, reason: 'TRADER_PURCHASE' }));
  await stage('income', (s, i) => s.credit({ ...players[i]!, amount: 5, reason: 'BLOCK_BREAK' }));
  await stage('transfer', (s, i) =>
    s.transfer({
      fromPlayerId: players[i]!.playerId,
      toPlayerId: players[(i + 1) % 300]!.playerId,
      reason: 'PLAYER_TRANSFER',
      amount: 3,
    }),
  );
  await stage('reconciliation', async (s, i) => {
    const rec = await s.reconcile(players[i]!.playerId);
    assert.equal(rec.matches, true);
    assert.equal(await s.getBalance(players[i]!.playerId), 100);
  });
  const sql = async (q: string, args: unknown[] = []) => (await admin.query(q, args)).rows;
  await sql('ANALYZE economy_accounts');
  await sql('ANALYZE economy_ledger');
  const plans = [];
  for (const q of [
    'SELECT balance FROM economy_accounts WHERE deployment_id=$1 AND economy_scope=$2 AND player_id=$3',
    'SELECT sum(delta) FROM economy_ledger WHERE deployment_id=$1 AND economy_scope=$2 AND player_id=$3',
  ])
    plans.push(await sql('EXPLAIN (ANALYZE, BUFFERS) ' + q, ['dev', 'anarchy', players[0]!.playerId]));
  const totals = await sql(
    'SELECT economy_scope,count(*),sum(balance) FROM economy_accounts GROUP BY economy_scope',
  );
  assert.equal(totals.length, 3);
  const durability = await sql(
    "SELECT name,setting FROM pg_settings WHERE name IN ('fsync','synchronous_commit','full_page_writes','server_version')",
  );
  writeFileSync(process.argv[2]!, JSON.stringify({ durability, totals, plans, times, elapsed }, null, 2));
} finally {
  await db.close();
  await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
  await admin.end();
}
