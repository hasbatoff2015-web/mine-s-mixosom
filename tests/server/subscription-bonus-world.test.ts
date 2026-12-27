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
  )) as Array<{ type: 'subscription_bonus'; status: string; result?: string; amount: number; balance?: number }>;
}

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
      playerId: 'someone-else',
      amount: 5000,
      campaignId: 'other',
    });
    expect(parsed).toEqual({ type: 'subscription_bonus', action: 'claim' });
    world.handleSubscriptionBonus(player, 'status');
    expect(bonusMessages(sink).at(-1)).toMatchObject({ status: 'available', amount: MAX_SUBSCRIPTION_REWARD_AMOUNT });
    world.handleSubscriptionBonus(player, 'claim');
    expect(bonusMessages(sink).at(-1)).toMatchObject({ status: 'claimed', result: 'claimed', amount: 250 });
    expect(world.money.getBalance(player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    expect(world.money.getOneTimeRewardStatus('someone-else', 'max-subscription-250-v1')).toBe('available');
  });

  it('returns already_claimed after relog on a new world instance', async () => {
    const first = await boot();
    first.world.handleSubscriptionBonus(first.player, 'claim');
    const token = first.player.sessionToken;
    await first.world.stop();
    worlds.splice(worlds.indexOf(first.world), 1);

    const world = new WorldInstance(testConfig(first.dir));
    worlds.push(world);
    await world.initialize();
    const sink = new MemorySink();
    const joined = world.join({ name: 'BonusA', sink, sessionToken: token });
    if ('error' in joined) throw new Error(joined.error);
    world.handleSubscriptionBonus(joined.player, 'status');
    expect(bonusMessages(sink).at(-1)).toMatchObject({ status: 'claimed' });
    world.handleSubscriptionBonus(joined.player, 'claim');
    expect(bonusMessages(sink).at(-1)).toMatchObject({ result: 'already_claimed' });
    expect(world.money.getBalance(joined.player.id)).toBe(ECONOMY_INITIAL_BALANCE + 250);
    expect(world.money.getTransactionHistory(joined.player.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ reason: MAX_SUBSCRIPTION_REASON, amount: 250 })]),
    );
  });
});
