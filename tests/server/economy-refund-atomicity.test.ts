import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { JsonFileStore } from '../../server/services/jsonStore';
import { EconomyService } from '../../server/services/economy';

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

describe('legacy JSON auction fee atomicity and refunds', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function open() {
    const dir = await mkdtemp(join(tmpdir(), 'fc-eco-atomic-'));
    dirs.push(dir);
    const store = new FailingStore(dir);
    const economy = new EconomyService(store);
    economy.setBalance('buyer', 2_000, 'ADMIN_SET');
    economy.setBalance('seller', 100, 'ADMIN_SET');
    return { dir, store, economy };
  }

  it('restores both JSON files when history save fails after balances were written', async () => {
    const { dir, store, economy } = await open();
    const beforeBalances = await readJson(dir, 'economy/balances');
    const beforeHistory = await readJson(dir, 'economy/transactions');
    store.failOn = 'economy/transactions';
    expect(() => economy.settleWithFee('buyer', 'seller', 1_000, 20, 'AUCTION_PURCHASE', 'AUCTION_SALE', 'ah-disk'))
      .toThrow(/disk:economy\/transactions/);
    expect(await readJson(dir, 'economy/balances')).toEqual(beforeBalances);
    expect(await readJson(dir, 'economy/transactions')).toEqual(beforeHistory);
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getBalance('buyer')).toBe(2_000);
    expect(restarted.getBalance('seller')).toBe(100);
    expect(restarted.getTransactionHistory('buyer').some((tx) => tx.pairId === 'ah-disk')).toBe(false);
    expect(restarted.getTransactionHistory('seller').some((tx) => tx.pairId === 'ah-disk')).toBe(false);
  });

  it('finishes a journaled pair on the next service start', async () => {
    const { dir, economy } = await open();
    const store = new JsonFileStore(dir);
    const balances = store.load<{ players: Array<{ playerId: string; balance: number; name: string; kills: number }> }>(
      'economy/balances',
      { players: [] },
    );
    const history = store.load<{ nextId: number; transactions: unknown[] }>('economy/transactions', { nextId: 1, transactions: [] });
    store.save('economy/pair-journal', {
      balances: {
        players: balances.players.map((entry) => (
          entry.playerId === 'buyer' ? { ...entry, balance: 1_000 } : entry.playerId === 'seller' ? { ...entry, balance: 1_080 } : entry
        )),
      },
      transactions: history,
    });
    store.save('economy/balances', {
      players: balances.players.map((entry) => (entry.playerId === 'buyer' ? { ...entry, balance: 1_000 } : entry)),
    });
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getBalance('buyer')).toBe(1_000);
    expect(restarted.getBalance('seller')).toBe(1_080);
    expect(economy.getBalance('buyer')).toBe(2_000);
  });

  it('leaves both JSON files unchanged when the first balance save fails', async () => {
    const { dir, store, economy } = await open();
    const beforeBalances = await readJson(dir, 'economy/balances');
    const beforeHistory = await readJson(dir, 'economy/transactions');
    store.failOn = 'economy/balances';
    expect(() => economy.settleWithFee('buyer', 'seller', 1_000, 20, 'AUCTION_PURCHASE', 'AUCTION_SALE', 'ah-first'))
      .toThrow(/disk:economy\/balances/);
    expect(await readJson(dir, 'economy/balances')).toEqual(beforeBalances);
    expect(await readJson(dir, 'economy/transactions')).toEqual(beforeHistory);
    const restarted = new EconomyService(new JsonFileStore(dir));
    expect(restarted.getBalance('buyer')).toBe(2_000);
    expect(restarted.getBalance('seller')).toBe(100);
    expect(restarted.getTransactionHistory('buyer').some((tx) => tx.reason === 'AUCTION_PURCHASE')).toBe(false);
  });

  it('replays a matching refund and rejects refunds that do not match the original sale', async () => {
    const { economy } = await open();
    expect(economy.refundWithFee('seller', 'buyer', 1_000, 20, 'missing').ok).toBe(false);
    expect(economy.getBalance('buyer')).toBe(2_000);
    expect(economy.getBalance('seller')).toBe(100);

    expect(economy.settleWithFee('buyer', 'seller', 1_000, 20, 'AUCTION_PURCHASE', 'AUCTION_SALE', 'ah-ok').ok).toBe(true);
    const afterSaleBuyer = economy.getBalance('buyer');
    const afterSaleSeller = economy.getBalance('seller');

    expect(economy.refundWithFee('other', 'buyer', 1_000, 20, 'ah-ok').ok).toBe(false);
    expect(economy.refundWithFee('seller', 'other', 1_000, 20, 'ah-ok').ok).toBe(false);
    expect(economy.refundWithFee('seller', 'buyer', 999, 20, 'ah-ok').ok).toBe(false);
    expect(economy.refundWithFee('seller', 'buyer', 1_000, 19, 'ah-ok').ok).toBe(false);
    expect(economy.getBalance('buyer')).toBe(afterSaleBuyer);
    expect(economy.getBalance('seller')).toBe(afterSaleSeller);

    economy.setBalance('seller', 10, 'ADMIN_SET');
    expect(economy.refundWithFee('seller', 'buyer', 1_000, 20, 'ah-ok').error).toBe('Недостаточно Мегакоинов.');
    expect(economy.getBalance('buyer')).toBe(afterSaleBuyer);
    expect(economy.getBalance('seller')).toBe(10);

    economy.setBalance('seller', afterSaleSeller, 'ADMIN_SET');
    expect(economy.refundWithFee('seller', 'buyer', 1_000, 20, 'ah-ok').ok).toBe(true);
    expect(economy.getBalance('buyer')).toBe(2_000);
    expect(economy.getBalance('seller')).toBe(100);
    const replay = economy.refundWithFee('seller', 'buyer', 1_000, 20, 'ah-ok');
    expect(replay.replayed).toBe(true);
    expect(economy.refundWithFee('seller', 'buyer', 1_000, 0, 'ah-ok').ok).toBe(false);
    expect(economy.getBalance('buyer')).toBe(2_000);
    expect(economy.getBalance('seller')).toBe(100);
  });
});
