import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ServerPlayer } from '../../server/WorldInstance';
import { ECONOMY_INITIAL_BALANCE } from '../../server/services/economy';
import { MAX_SUBSCRIPTION_REASON, MAX_SUBSCRIPTION_REWARD_AMOUNT } from '../../shared/maxSubscriptionBonus';
import { parseClientMessage } from '../../shared/protocol';

function testConfig(dataDir: string) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: false,
    operators: [] as string[],
  };
}

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function bonusMessages(sink: MemorySink) {
  return sink.payloads.filter((payload) => (
    payload !== null && typeof payload === 'object' && (payload as { type?: string }).type === 'subscription_bonus'
  )) as Array<{ type: 'subscription_bonus'; requestId: string; status: string; result?: string; amount: number; balance?: number }>;
}

const STATUS_ID = '11111111-1111-4111-8111-111111111111';
const CLAIM_ID = '22222222-2222-4222-8222-222222222222';
const RELAY_ID = '33333333-3333-4333-8333-333333333333';

describe('world subscription bonus authority', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(): Promise<{ world: WorldInstance; player: ServerPlayer; sink: MemorySink; dir: string }> {
    const dir = await mkdtemp(join(tmpdir(), 'fc-max-bonus-world-'));
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink });
    if ('error' in joined) throw new Error(joined.error);
    return { world, player: joined.player, sink, dir };
  }

  it('uses the connected player id and ignores forged payout fields', async () => {
    const { world, player, sink } = await boot();
    const parsed = parseClientMessage({
      type: 'subscription_bonus',
      action: 'claim',
      requestId: CLAIM_ID,
      playerId: 'someone-else',
      amount: 5000,
      campaignId: 'other',
    });
    expect(parsed).toEqual({ type: 'subscription_bonus', action: 'claim', requestId: CLAIM_ID });
    world.handleSubscriptionBonus(player, 'status', STATUS_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: STATUS_ID,
      status: 'available',
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
    });
    world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: CLAIM_ID,
      status: 'claimed',
      result: 'claimed',
      amount: 250,
    });
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    expect(world.money.getOneTimeRewardStatus('someone-else', 'max-subscription-250-v1')).toBe('available');
  });

  it('returns already_claimed after relog on a new world instance', async () => {
    const first = await boot();
    first.world.handleSubscriptionBonus(first.player, 'claim', CLAIM_ID);
    const token = first.player.sessionToken;
    await first.world.stop();
    worlds.splice(worlds.indexOf(first.world), 1);

    const world = new WorldInstance(testConfig(first.dir));
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    world.handleSubscriptionBonus(joined.player, 'status', STATUS_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ requestId: STATUS_ID, status: 'claimed' });
    world.handleSubscriptionBonus(joined.player, 'claim', RELAY_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ requestId: RELAY_ID, result: 'already_claimed' });
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    expect(world.money.getTransactionHistory(joined.player.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ reason: MAX_SUBSCRIPTION_REASON, amount: 250 })]),
    );
  });

  it('echoes the client requestId on the server reply', async () => {
    const { world, player, sink } = await boot();
    world.handleSubscriptionBonus(player, 'status', STATUS_ID);
    expect(bonusMessages(sink).at(-1)?.requestId).toBe(STATUS_ID);
    world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    expect(bonusMessages(sink).at(-1)?.requestId).toBe(CLAIM_ID);
  });

  it('does not deliver a stale async reply to a replacement connection', async () => {
    const { world, player, sink } = await boot();
    const original = world.money.claimOneTimeReward.bind(world.money);
    world.money.claimOneTimeReward = (input) => new Promise((resolve, reject) => {
      setTimeout(() => {
        Promise.resolve(original(input)).then(resolve, reject);
      }, 40);
    });
    const token = player.sessionToken;
    const firstConnection = player.connectionId;
    world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    world.disconnect(player.id, true, firstConnection);
    const nextSink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink: nextSink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    expect(joined.player.connectionId).not.toBe(firstConnection);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(bonusMessages(sink).some((message) => message.requestId === CLAIM_ID)).toBe(false);
    expect(bonusMessages(nextSink).some((message) => message.requestId === CLAIM_ID)).toBe(false);
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    world.handleSubscriptionBonus(joined.player, 'status', STATUS_ID);
    expect(bonusMessages(nextSink).at(-1)).toMatchObject({ requestId: STATUS_ID, status: 'claimed' });
  });

  it('keeps a successful payout after disconnect during the claim', async () => {
    const { world, player } = await boot();
    const original = world.money.claimOneTimeReward.bind(world.money);
    world.money.claimOneTimeReward = (input) => new Promise((resolve, reject) => {
      setTimeout(() => {
        Promise.resolve(original(input)).then(resolve, reject);
      }, 40);
    });
    const token = player.sessionToken;
    world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    world.disconnect(player.id, true, player.connectionId);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    world.money.claimOneTimeReward = original;
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    world.handleSubscriptionBonus(joined.player, 'claim', RELAY_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ requestId: RELAY_ID, result: 'already_claimed' });
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
  });
});
