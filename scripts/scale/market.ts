// File-backed auction. Measure synchronous pauses separately from the PostgreSQL ledger.
import { strict as assert } from 'node:assert';
import { mkdtemp, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorldInstance, type ServerPlayer } from '../../server/WorldInstance';
import { loadServerConfig } from '../../server/config';
import { createItemStack } from '../../src/inventory';

const n = Number(process.argv[3] ?? 300);
assert(Number.isInteger(n) && n >= 2 && n <= 350 && n % 2 === 0 && process.argv[2]);
const dataDir = await mkdtemp(join(tmpdir(), 'mc-market-'));
const config = {
  ...loadServerConfig(
    { HOST: '127.0.0.1', WORLD: 'anarchy', MAX_PLAYERS: String(n), CHUNK_VIEW_RADIUS: '1' },
    process.cwd(),
  ),
  dataDir,
  port: 0,
};
const times: Record<string, number[]> = {};
const elapsed: Record<string, number> = {};
async function stage<T>(name: string, count: number, op: (i: number) => Promise<T>) {
  const t = performance.now(),
    results: T[] = [];
  const d = (times[name] = [] as number[]);
  for (let i = 0; i < count; i += 10) {
    const batch = Array.from({ length: Math.min(count - i, 10) }, (_, j) => i + j);
    const started = performance.now();
    results.push(
      ...(await Promise.all(
        batch.map(async (k) => {
          const r = await op(k);
          d.push(performance.now() - started);
          return r;
        }),
      )),
    );
  }
  elapsed[name] = performance.now() - t;
  return results;
}
let world = new WorldInstance(config);
async function connect(i: number, prior?: ServerPlayer) {
  const r = await world.join({
    sink: { send() {} },
    name: 'Market' + i,
    sessionToken: prior?.sessionToken,
    durableFresh: true,
  });
  if ('error' in r) throw Error(r.error);
  if (prior) assert.equal(r.player.id, prior.id);
  return r.player;
}
try {
  await world.initialize();
  const players = await stage('join', n, async (i) => connect(i));
  players.forEach((p, i) => {
    p.inventory.clear();
    if (i % 2 === 0) p.inventory.setSlot(0, createItemStack('diamond', 3));
  });
  const ids = await stage('list', n / 2, async (i) => {
    const p = players[2 * i]!;
    const r = await world.auction.createListing(p.id, p.name, p.inventory, 0, 3, 10);
    assert(r.ok && r.listing, r.error);
    assert.equal(p.inventory.count('diamond'), 0);
    return r.listing.listingId;
  });
  await stage('buy', n / 2, async (i) => {
    const p = players[2 * i + 1]!;
    const r = await world.auction.buyListing(p.id, p.name, p.inventory, ids[i]!);
    assert(r.ok, r.error);
    assert.equal(p.inventory.count('diamond'), 3);
    assert.equal((await world.auction.buyListing(p.id, p.name, p.inventory, ids[i]!)).ok, false);
  });
  await stage('save', 3, async () => world.save());
  await world.stop();
  const bytes = (await stat(join(dataDir, config.worldId, 'players.json'))).size;
  world = new WorldInstance(config);
  await world.initialize();
  await stage('resume', n, async (i) => {
    const p = await connect(i, players[i]!);
    assert.equal(world.economy.getBalance(p.id), i % 2 === 0 ? 110 : 90);
    assert.equal(p.inventory.count('diamond'), i % 2 === 0 ? 0 : 3);
  });
  assert.equal(world.auction.queryBrowse().totalCount, 0);
  await writeFile(
    process.argv[2]!,
    JSON.stringify({ n, bytes, times, elapsed, recovered: n, duplicateRejections: n / 2 }),
  );
} finally {
  try {
    await world.stop();
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
}
