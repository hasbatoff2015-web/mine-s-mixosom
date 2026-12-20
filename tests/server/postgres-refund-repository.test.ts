import { describe, expect, it } from 'vitest';
import type { DbQueryResult, Queryable } from '../../server/db/types';
import { EconomySourceConflictError, EconomyValidationError } from '../../server/economy/errors';
import { PostgresEconomyRepository } from '../../server/economy/postgresRepository';

interface Account {
  player_id: string;
  balance: number;
  display_name: string;
}

interface Operation {
  operation_id: string;
  kind: string;
  actor_id: string | null;
  source_type: string | null;
  source_id: string | null;
  request_id: string | null;
  metadata: unknown;
  created_at: string;
}

interface Leg {
  entry_id: string;
  operation_id: string;
  leg_index: number;
  player_id: string;
  delta: number;
  balance_before: number;
  balance_after: number;
  reason: string;
  counterparty_player_id: string | null;
  created_at: string;
}

class MemoryEconomyDb implements Queryable {
  readonly accounts = new Map<string, Account>();
  readonly operations: Operation[] = [];
  readonly legs: Leg[] = [];

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<DbQueryResult<T>> {
    const text = sql.replace(/\s+/g, ' ');
    if (text.includes('INSERT INTO economy_accounts')) {
      const playerId = String(params[2]);
      if (this.accounts.has(playerId)) return empty<T>();
      this.accounts.set(playerId, {
        player_id: playerId,
        balance: Number(params[3]),
        display_name: String(params[4]),
      });
      return rows<T>([{ player_id: playerId }]);
    }
    if (text.includes('FROM economy_accounts') && text.includes('player_id = $3')) {
      const account = this.accounts.get(String(params[2]));
      return account ? rows<T>([accountRow(account)]) : empty<T>();
    }
    if (text.includes('UPDATE economy_accounts') && text.includes('SET balance')) {
      const account = this.accounts.get(String(params[2]));
      if (!account) return empty<T>();
      account.balance = Number(params[3]);
      return rows<T>([accountRow(account)]);
    }
    if (text.includes('INSERT INTO economy_operations')) {
      const sourceType = params[5] == null ? null : String(params[5]);
      const sourceId = params[6] == null ? null : String(params[6]);
      if (sourceType && sourceId && this.operations.some((row) => row.source_type === sourceType && row.source_id === sourceId)) {
        return empty<T>();
      }
      const operation: Operation = {
        operation_id: String(params[2]),
        kind: String(params[3]),
        actor_id: params[4] == null ? null : String(params[4]),
        source_type: sourceType,
        source_id: sourceId,
        request_id: params[7] == null ? null : String(params[7]),
        metadata: typeof params[8] === 'string' ? JSON.parse(params[8]) as unknown : params[8],
        created_at: '2026-12-20T00:00:00.000000Z',
      };
      this.operations.push(operation);
      return rows<T>([{ operation_id: operation.operation_id }]);
    }
    if (text.includes('FROM economy_operations') && text.includes('source_type = $3')) {
      const found = this.operations.find((row) => row.source_type === params[2] && row.source_id === params[3]);
      return found ? rows<T>([found]) : empty<T>();
    }
    if (text.includes('FROM economy_operations') && text.includes('operation_id = $3')) {
      const found = this.operations.find((row) => row.operation_id === params[2]);
      return found ? rows<T>([found]) : empty<T>();
    }
    if (text.includes('INSERT INTO economy_ledger')) {
      this.legs.push({
        entry_id: String(params[0]),
        operation_id: String(params[3]),
        leg_index: Number(params[4]),
        player_id: String(params[5]),
        delta: Number(params[6]),
        balance_before: Number(params[7]),
        balance_after: Number(params[8]),
        reason: String(params[9]),
        counterparty_player_id: params[10] == null ? null : String(params[10]),
        created_at: '2026-12-20T00:00:00.000000Z',
      });
      return empty<T>();
    }
    if (text.includes('FROM economy_ledger') && text.includes('operation_id = $3')) {
      return rows<T>(this.legs.filter((leg) => leg.operation_id === params[2]).sort((a, b) => a.leg_index - b.leg_index).map(legRow));
    }
    throw new Error(`unexpected SQL: ${text}`);
  }
}

function empty<T>(): DbQueryResult<T> {
  return { rows: [], rowCount: 0 };
}

function rows<T>(value: unknown[]): DbQueryResult<T> {
  return { rows: value as T[], rowCount: value.length };
}

function accountRow(account: Account) {
  return {
    player_id: account.player_id,
    balance: String(account.balance),
    display_name: account.display_name,
    created_at: '2026-12-20T00:00:00.000000Z',
    updated_at: '2026-12-20T00:00:00.000000Z',
  };
}

function legRow(leg: Leg) {
  return {
    ...leg,
    delta: String(leg.delta),
    balance_before: String(leg.balance_before),
    balance_after: String(leg.balance_after),
  };
}

describe('postgres auction refund repository checks', () => {
  async function sold() {
    const db = new MemoryEconomyDb();
    const repo = new PostgresEconomyRepository('test', 'anarchy');
    await repo.credit(db, { playerId: 'buyer', amount: 2_000, reason: 'ADMIN_GIVE' });
    await repo.transferWithFee(db, {
      fromPlayerId: 'buyer',
      toPlayerId: 'seller',
      price: 1_000,
      fee: 20,
      debitReason: 'AUCTION_PURCHASE',
      creditReason: 'AUCTION_SALE',
      source: { type: 'AUCTION_PURCHASE', id: 'settle-1' },
    });
    return { db, repo };
  }

  it('rejects a refund when the original purchase is missing', async () => {
    const db = new MemoryEconomyDb();
    const repo = new PostgresEconomyRepository('test', 'anarchy');
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'seller',
      buyerPlayerId: 'buyer',
      price: 1_000,
      fee: 20,
      source: { type: 'AUCTION_REFUND', id: 'missing' },
    })).rejects.toBeInstanceOf(EconomySourceConflictError);
    expect(db.accounts.size).toBe(2);
    expect(db.operations.filter((row) => row.source_type === 'AUCTION_REFUND')).toHaveLength(0);
  });

  it('rejects a refund without a source identity', async () => {
    const { db, repo } = await sold();
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'seller',
      buyerPlayerId: 'buyer',
      price: 1_000,
      fee: 20,
    })).rejects.toBeInstanceOf(EconomyValidationError);
  });

  it('rejects mismatched seller, buyer, price, or fee and keeps balances', async () => {
    const { db, repo } = await sold();
    const buyerBefore = db.accounts.get('buyer')!.balance;
    const sellerBefore = db.accounts.get('seller')!.balance;
    const source = { type: 'AUCTION_REFUND', id: 'settle-1' };
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'other', buyerPlayerId: 'buyer', price: 1_000, fee: 20, source,
    })).rejects.toBeInstanceOf(EconomySourceConflictError);
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'seller', buyerPlayerId: 'other', price: 1_000, fee: 20, source,
    })).rejects.toBeInstanceOf(EconomySourceConflictError);
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'seller', buyerPlayerId: 'buyer', price: 999, fee: 20, source,
    })).rejects.toBeInstanceOf(EconomySourceConflictError);
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'seller', buyerPlayerId: 'buyer', price: 1_000, fee: 19, source,
    })).rejects.toBeInstanceOf(EconomySourceConflictError);
    expect(db.accounts.get('buyer')!.balance).toBe(buyerBefore);
    expect(db.accounts.get('seller')!.balance).toBe(sellerBefore);
    expect(db.operations.filter((row) => row.source_type === 'AUCTION_REFUND')).toHaveLength(0);
  });

  it('refunds once, replays the same request, and rejects a later different refund', async () => {
    const { db, repo } = await sold();
    const source = { type: 'AUCTION_REFUND', id: 'settle-1' };
    const first = await repo.refundWithFee(db, {
      sellerPlayerId: 'seller', buyerPlayerId: 'buyer', price: 1_000, fee: 20, source,
    });
    expect(first.replayed).toBe(false);
    expect(db.accounts.get('buyer')!.balance).toBe(2_100);
    expect(db.accounts.get('seller')!.balance).toBe(100);
    const replay = await repo.refundWithFee(db, {
      sellerPlayerId: 'seller', buyerPlayerId: 'buyer', price: 1_000, fee: 20, source,
    });
    expect(replay.replayed).toBe(true);
    expect(db.accounts.get('buyer')!.balance).toBe(2_100);
    expect(db.accounts.get('seller')!.balance).toBe(100);
    await expect(repo.refundWithFee(db, {
      sellerPlayerId: 'seller', buyerPlayerId: 'buyer', price: 1_000, fee: 0, source,
    })).rejects.toBeInstanceOf(EconomySourceConflictError);
    expect(db.operations.filter((row) => row.source_type === 'AUCTION_REFUND')).toHaveLength(1);
    expect(db.accounts.get('buyer')!.balance).toBe(2_100);
    expect(db.accounts.get('seller')!.balance).toBe(100);
  });
});
