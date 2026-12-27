import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
} from '../../shared/maxSubscriptionBonus';
import { JsonFileStore } from '../../server/services/jsonStore';
import {
  ECONOMY_INITIAL_BALANCE,
  ECONOMY_MAX_BALANCE,
  EconomyService,
  formatTransactionLine,
} from '../../server/services/economy';

class FailingStore extends JsonFileStore {
  failOn: string | undefined;
  private remaining = 1;

  override save(name: string, value: unknown): void {
    if (this.failOn === name && this.remaining > 0) {
      this.remaining -= 1;
      throw new Error(`disk:${name}`);
    }
    super.save(name, value);
  }
}

async function readJson(dir: string, name: string): Promise<unknown> {
  return JSON.parse(await readFile(join(dir, `${name}.json`), 'utf8')) as unknown;
}

describe('legacy JSON one-time MAX subscription reward', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function open(storeFactory: (dir: string) => JsonFileStore = (dir) => new JsonFileStore(dir)) {
    const dir = await mkdtemp(join(tmpdir(), 'fc-max-bonus-'));
    dirs.push(dir);
    const store = storeFactory(dir);
    const economy = new EconomyService(store);
    return { dir, store, economy };
  }

  function claim(economy: EconomyService, playerId: string) {
    return economy.claimOneTimeReward({
      playerId,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
      reason: MAX_SUBSCRIPTION_REASON,
    });
  }

  it('pays a new player once and records one ledger row', async () => {
    const { economy } = await open();
    expect(economy.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
    const first = claim(economy, 'ada');
    expect(first).toMatchObject({ ok: true, outcome: 'claimed', amount: 25 });
    expect(economy.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(economy.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    const history = economy.getTransactionHistory('ada');
    expect(history.filter((tx) => tx.reason === MAX_SUBSCRIPTION_REASON)).toHaveLength(1);
    expect(formatTransactionLine(history.find((tx) => tx.reason === MAX_SUBSCRIPTION_REASON)!, () => 'Ada'))
      .toContain('бонус за подписку MAX');
  });

  it('returns already_claimed and does not mint a second time', async () => {
    const { economy } = await open();
    claim(economy, 'ada');
    const again = claim(economy, 'ada');
    expect(again).toMatchObject({ ok: true, outcome: 'already_claimed', amount: 25 });
    expect(economy.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(economy.getTransactionHistory('ada').filter((tx) => tx.reason === MAX_SUBSCRIPTION_REASON)).toHaveLength(1);
  });

  it('serializes two immediate claims to a single 25 credit', async () => {
    const { economy } = await open();
    const first = claim(economy, 'ada');
    const second = claim(economy, 'ada');
    const outcomes = [first, second].map((result) => result.ok ? result.outcome : result.reason);
    expect(outcomes.filter((outcome) => outcome === 'claimed')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome === 'already_claimed')).toHaveLength(1);
    expect(economy.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(economy.getTransactionHistory('ada').filter((tx) => tx.reason === MAX_SUBSCRIPTION_REASON)).toHaveLength(1);
  });

  it('keeps the claim after the service is created again', async () => {
    const { dir, economy } = await open();
    claim(economy, 'ada');
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    expect(claim(restarted, 'ada')).toMatchObject({ ok: true, outcome: 'already_claimed' });
    expect(restarted.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 25);
  });

  it('pays player B while player A is already claimed', async () => {
    const { economy } = await open();
    claim(economy, 'ada');
    expect(economy.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    expect(economy.getOneTimeRewardStatus('bob', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
    expect(claim(economy, 'bob')).toMatchObject({ ok: true, outcome: 'claimed' });
    expect(economy.getBalance('bob')).toBe(ECONOMY_INITIAL_BALANCE + 25);
    expect(economy.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 25);
  });

  it('does not mark the reward claimed when the balance cap would be exceeded', async () => {
    const { economy } = await open();
    economy.setBalance('ada', ECONOMY_MAX_BALANCE - 10, 'ADMIN_SET');
    expect(claim(economy, 'ada')).toEqual({ ok: false, reason: 'balance_limit' });
    expect(economy.getBalance('ada')).toBe(ECONOMY_MAX_BALANCE - 10);
    expect(economy.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
  });

  it('rolls back balance, history, and claim marker when the claims file cannot be written', async () => {
    const { dir, store, economy } = await open((path) => new FailingStore(path));
    const failing = store as FailingStore;
    failing.failOn = 'economy/reward-claims';
    expect(claim(economy, 'ada')).toEqual({ ok: false, reason: 'unavailable' });
    expect(economy.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE);
    expect(economy.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE);
    expect(restarted.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('available');
  });

  it('finishes a journaled claim after a crash between journal and files', async () => {
    const { dir, economy } = await open();
    economy.rememberName('ada', 'Ada');
    const store = new JsonFileStore(dir);
    store.save('economy/pair-journal', {
      balances: {
        players: [{ playerId: 'ada', balance: ECONOMY_INITIAL_BALANCE + 250, name: 'Ada', kills: 0 }],
      },
      transactions: {
        nextId: 2,
        transactions: [{
          transactionId: 'tx-1',
          playerId: 'ada',
          type: 'deposit',
          amount: 250,
          balanceBefore: ECONOMY_INITIAL_BALANCE,
          balanceAfter: ECONOMY_INITIAL_BALANCE + 250,
          reason: MAX_SUBSCRIPTION_REASON,
          timestamp: 1,
        }],
      },
      rewardClaims: {
        claims: [{
          campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
          playerId: 'ada',
          amount: 250,
          claimedAt: 1,
        }],
      },
    });
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 250);
    expect(restarted.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    expect(claim(restarted, 'ada')).toMatchObject({ outcome: 'already_claimed' });
  });

  it('does not reopen the reward after transaction history is wiped', async () => {
    const { dir, economy } = await open();
    claim(economy, 'ada');
    const store = new JsonFileStore(dir);
    store.save('economy/transactions', { nextId: 99, transactions: [] });
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getTransactionHistory('ada').some((tx) => tx.reason === MAX_SUBSCRIPTION_REASON)).toBe(false);
    expect(restarted.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    const before = restarted.getBalance('ada');
    expect(claim(restarted, 'ada')).toMatchObject({ outcome: 'already_claimed' });
    expect(restarted.getBalance('ada')).toBe(before);
  });

  it('keeps an earlier 250 claim closed after the payout becomes 25', async () => {
    const { dir, store, economy } = await open();
    economy.rememberName('ada', 'Ada');
    expect(economy.deposit('ada', 250, MAX_SUBSCRIPTION_REASON).ok).toBe(true);
    store.save('economy/reward-claims', {
      claims: [{
        campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
        playerId: 'ada',
        amount: 250,
        claimedAt: 1,
      }],
    });
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getOneTimeRewardStatus('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe('claimed');
    expect(claim(restarted, 'ada')).toMatchObject({ ok: true, outcome: 'already_claimed', amount: 250 });
    expect(restarted.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE + 250);
    restarted.startOneTimeRewardWait('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID, 1_000);
    expect(restarted.getOneTimeRewardWait('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID)).toBe(1_000);
    expect(restarted.startOneTimeRewardWait('ada', MAX_SUBSCRIPTION_CAMPAIGN_ID, 9_000)).toBe(1_000);
  });

  it('rejects a client-sized amount and a foreign campaign', async () => {
    const { economy } = await open();
    expect(economy.claimOneTimeReward({
      playerId: 'ada',
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: 9999,
      reason: MAX_SUBSCRIPTION_REASON,
    })).toEqual({ ok: false, reason: 'rejected' });
    expect(economy.claimOneTimeReward({
      playerId: 'ada',
      campaignId: 'other-campaign',
      amount: 25,
      reason: MAX_SUBSCRIPTION_REASON,
    })).toEqual({ ok: false, reason: 'rejected' });
    expect(economy.getBalance('ada')).toBe(ECONOMY_INITIAL_BALANCE);
  });
});
