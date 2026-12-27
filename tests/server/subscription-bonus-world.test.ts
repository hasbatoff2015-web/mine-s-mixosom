import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ServerPlayer } from '../../server/WorldInstance';
import { ECONOMY_INITIAL_BALANCE, EconomyService } from '../../server/services/economy';
import { JsonFileStore } from '../../server/services/jsonStore';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  MAX_SUBSCRIPTION_WAIT_MS,
} from '../../shared/maxSubscriptionBonus';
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
  )) as Array<{
    type: 'subscription_bonus';
    requestId: string;
    status: string;
    result?: string;
    amount: number;
    balance?: number;
    remainingMs: number;
    serverNow: number;
    waitStartedAt?: number;
  }>;
}

const STATUS_ID = '11111111-1111-4111-8111-111111111111';
const CLAIM_ID = '22222222-2222-4222-8222-222222222222';
const RELAY_ID = '33333333-3333-4333-8333-333333333333';
const OPEN_ID = '44444444-4444-4444-8444-444444444444';
const OPEN_AGAIN_ID = '55555555-5555-4555-8555-555555555555';

describe('world subscription bonus authority', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(now: { value: number } = { value: 1_000_000 }): Promise<{
    world: WorldInstance;
    player: ServerPlayer;
    sink: MemorySink;
    dir: string;
    now: { value: number };
  }> {
    const dir = await mkdtemp(join(tmpdir(), 'fc-max-bonus-world-'));
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir), { nowMs: () => now.value });
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink });
    if ('error' in joined) throw new Error(joined.error);
    return { world, player: joined.player, sink, dir, now };
  }

  async function openAndWait(
    world: WorldInstance,
    player: ServerPlayer,
    now: { value: number },
  ): Promise<void> {
    await world.handleSubscriptionBonus(player, 'open', OPEN_ID);
    now.value += MAX_SUBSCRIPTION_WAIT_MS;
  }

  it('uses the connected player id and ignores forged payout fields', async () => {
    const { world, player, sink, now } = await boot();
    const parsed = parseClientMessage({
      type: 'subscription_bonus',
      action: 'claim',
      requestId: CLAIM_ID,
      playerId: 'someone-else',
      amount: 5000,
      campaignId: 'other',
    });
    expect(parsed).toEqual({ type: 'subscription_bonus', action: 'claim', requestId: CLAIM_ID });
    await world.handleSubscriptionBonus(player, 'status', STATUS_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: STATUS_ID,
      status: 'locked',
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
    });
    await openAndWait(world, player, now);
    await world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: CLAIM_ID,
      status: 'claimed',
      result: 'claimed',
      amount: 25,
    });
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(world.money.getOneTimeRewardStatus('someone-else', 'max-subscription-250-v1')).toBe('available');
  });

  it('rejects a direct claim before Open MAX and before 10 seconds', async () => {
    const { world, player, sink, now } = await boot();
    await world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: CLAIM_ID,
      status: 'locked',
      result: 'error',
    });
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE);

    await world.handleSubscriptionBonus(player, 'open', OPEN_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: OPEN_ID,
      status: 'waiting',
      waitStartedAt: now.value,
    });
    now.value += MAX_SUBSCRIPTION_WAIT_MS - 1;
    await world.handleSubscriptionBonus(player, 'claim', RELAY_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: RELAY_ID,
      status: 'waiting',
      result: 'error',
    });
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE);

    now.value += 1;
    await world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: CLAIM_ID,
      status: 'claimed',
      result: 'claimed',
      amount: 25,
    });
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
  });

  it('does not let a repeated Open MAX reset or skip the wait', async () => {
    const { world, player, sink, now } = await boot();
    await world.handleSubscriptionBonus(player, 'open', OPEN_ID);
    const startedAt = bonusMessages(sink).at(-1)?.waitStartedAt;
    now.value += 4_000;
    await world.handleSubscriptionBonus(player, 'open', OPEN_AGAIN_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      requestId: OPEN_AGAIN_ID,
      status: 'waiting',
      waitStartedAt: startedAt,
    });
    expect(bonusMessages(sink).at(-1)?.remainingMs).toBe(MAX_SUBSCRIPTION_WAIT_MS - 4_000);
    now.value += MAX_SUBSCRIPTION_WAIT_MS;
    await world.handleSubscriptionBonus(player, 'open', STATUS_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ status: 'available', waitStartedAt: startedAt });
  });

  it('restores the wait after reconnect and keeps it across a new world instance', async () => {
    const first = await boot();
    await first.world.handleSubscriptionBonus(first.player, 'open', OPEN_ID);
    const token = first.player.sessionToken;
    const startedAt = first.now.value;
    first.world.disconnect(first.player.id, true, first.player.connectionId);
    const nextSink = new MemorySink();
    const rejoined = first.world.join({ name: 'BonusA', sink: nextSink, sessionToken: token });
    if ('error' in rejoined) throw new Error(rejoined.error);
    first.now.value += 3_000;
    await first.world.handleSubscriptionBonus(rejoined.player, 'status', STATUS_ID);
    expect(bonusMessages(nextSink).at(-1)).toMatchObject({
      status: 'waiting',
      waitStartedAt: startedAt,
      remainingMs: MAX_SUBSCRIPTION_WAIT_MS - 3_000,
    });

    await first.world.stop();
    worlds.splice(worlds.indexOf(first.world), 1);
    const world = new WorldInstance(testConfig(first.dir), { nowMs: () => first.now.value });
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    await world.handleSubscriptionBonus(joined.player, 'status', RELAY_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({
      status: 'waiting',
      waitStartedAt: startedAt,
    });
    first.now.value = startedAt + MAX_SUBSCRIPTION_WAIT_MS;
    await world.handleSubscriptionBonus(joined.player, 'claim', CLAIM_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ result: 'claimed', amount: 25 });
  });

  it('returns already_claimed after relog on a new world instance', async () => {
    const first = await boot();
    await openAndWait(first.world, first.player, first.now);
    await first.world.handleSubscriptionBonus(first.player, 'claim', CLAIM_ID);
    const token = first.player.sessionToken;
    await first.world.stop();
    worlds.splice(worlds.indexOf(first.world), 1);

    const world = new WorldInstance(testConfig(first.dir), { nowMs: () => first.now.value });
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    await world.handleSubscriptionBonus(joined.player, 'status', STATUS_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ requestId: STATUS_ID, status: 'claimed' });
    await world.handleSubscriptionBonus(joined.player, 'claim', RELAY_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ requestId: RELAY_ID, result: 'already_claimed' });
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(world.money.getTransactionHistory(joined.player.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ reason: MAX_SUBSCRIPTION_REASON, amount: 25 })]),
    );
  });

  it('does not pay 25 to a player who already received the earlier 250', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-max-bonus-legacy-'));
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir), { nowMs: () => 2_000_000 });
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink });
    if ('error' in joined) throw new Error(joined.error);
    await world.stop();
    worlds.splice(worlds.indexOf(world), 1);

    const store = new JsonFileStore(join(dir, 'anarchy', 'plugin-data'));
    const economy = new EconomyService(store);
    economy.rememberName(joined.player.id, 'BonusA');
    const paid = economy.deposit(joined.player.id, 250, MAX_SUBSCRIPTION_REASON);
    expect(paid.ok).toBe(true);
    store.save('economy/reward-claims', {
      claims: [{
        campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
        playerId: joined.player.id,
        amount: 250,
        claimedAt: 1,
      }],
    });

    const restarted = new WorldInstance(testConfig(dir), { nowMs: () => 2_000_000 });
    worlds.push(restarted);
    await restarted.initialize();
    const nextSink = new MemorySink();
    const again = restarted.join({ name: 'BonusA', sink: nextSink, sessionToken: joined.player.sessionToken });
    if ('error' in again) throw new Error(again.error);
    await restarted.handleSubscriptionBonus(again.player, 'status', STATUS_ID);
    expect(bonusMessages(nextSink).at(-1)).toMatchObject({ status: 'claimed' });
    await restarted.handleSubscriptionBonus(again.player, 'open', OPEN_ID);
    await restarted.handleSubscriptionBonus(again.player, 'claim', CLAIM_ID);
    expect(bonusMessages(nextSink).at(-1)).toMatchObject({ result: 'already_claimed' });
    expect(restarted.money.getBalance(again.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    const history = await Promise.resolve(restarted.money.getTransactionHistory(again.player.id));
    expect(history.filter((tx) => tx.reason === MAX_SUBSCRIPTION_REASON)).toHaveLength(1);
  });

  it('pays only once when two claims arrive together after the wait', async () => {
    const { world, player, sink, now } = await boot();
    await openAndWait(world, player, now);
    await Promise.all([
      world.handleSubscriptionBonus(player, 'claim', CLAIM_ID),
      world.handleSubscriptionBonus(player, 'claim', RELAY_ID),
    ]);
    const results = bonusMessages(sink).filter((message) => message.requestId === CLAIM_ID || message.requestId === RELAY_ID);
    expect(results.filter((message) => message.result === 'claimed')).toHaveLength(1);
    expect(results.filter((message) => message.result === 'already_claimed')).toHaveLength(1);
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
  });

  it('echoes the client requestId on the server reply', async () => {
    const { world, player, sink } = await boot();
    await world.handleSubscriptionBonus(player, 'status', STATUS_ID);
    expect(bonusMessages(sink).at(-1)?.requestId).toBe(STATUS_ID);
    await world.handleSubscriptionBonus(player, 'open', OPEN_ID);
    expect(bonusMessages(sink).at(-1)?.requestId).toBe(OPEN_ID);
  });

  it('does not deliver a stale async reply to a replacement connection', async () => {
    const { world, player, sink, now } = await boot();
    await openAndWait(world, player, now);
    const original = world.money.claimOneTimeReward.bind(world.money);
    world.money.claimOneTimeReward = (input) => new Promise((resolve, reject) => {
      setTimeout(() => {
        Promise.resolve(original(input)).then(resolve, reject);
      }, 40);
    });
    const token = player.sessionToken;
    const firstConnection = player.connectionId;
    const pending = world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    world.disconnect(player.id, true, firstConnection);
    const nextSink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink: nextSink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    expect(joined.player.connectionId).not.toBe(firstConnection);
    await pending;
    expect(bonusMessages(sink).some((message) => message.requestId === CLAIM_ID)).toBe(false);
    expect(bonusMessages(nextSink).some((message) => message.requestId === CLAIM_ID)).toBe(false);
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
    await world.handleSubscriptionBonus(joined.player, 'status', STATUS_ID);
    expect(bonusMessages(nextSink).at(-1)).toMatchObject({ requestId: STATUS_ID, status: 'claimed' });
  });

  it('keeps a successful payout after disconnect during the claim', async () => {
    const { world, player, now } = await boot();
    await openAndWait(world, player, now);
    const original = world.money.claimOneTimeReward.bind(world.money);
    world.money.claimOneTimeReward = (input) => new Promise((resolve, reject) => {
      setTimeout(() => {
        Promise.resolve(original(input)).then(resolve, reject);
      }, 40);
    });
    const token = player.sessionToken;
    const pending = world.handleSubscriptionBonus(player, 'claim', CLAIM_ID);
    world.disconnect(player.id, true, player.connectionId);
    await pending;
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
    world.money.claimOneTimeReward = original;
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    await world.handleSubscriptionBonus(joined.player, 'claim', RELAY_ID);
    expect(bonusMessages(sink).at(-1)).toMatchObject({ requestId: RELAY_ID, result: 'already_claimed' });
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 25);
  });
});
