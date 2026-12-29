import { unlinkSync } from 'node:fs';
import { type BlockId, getBlockDefinition } from '../../src/blocks';
import type { MobKind } from '../../src/entities/mobDefinitions';
import { formatMegacoinAmount } from '../../shared/megacoins';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  isMaxSubscriptionCampaignId,
} from '../../shared/maxSubscriptionBonus';
import type {
  OneTimeRewardClaimInput,
  OneTimeRewardClaimResult,
  OneTimeRewardStatus,
} from '../economy/oneTimeReward';
import { TransactionHistory } from './transactionHistory';
import type { JsonFileStore } from './jsonStore';

export { formatMegacoinAmount };

export const ECONOMY_PLUGIN_NAME = 'economy';
export const ECONOMY_CURRENCY_NAME = 'Мегакоин';
export const ECONOMY_INITIAL_BALANCE = 100;
export const ECONOMY_MAX_BALANCE = 999_999_999;
export const ECONOMY_PVP_KILL_SHARE = 0.1;
export const ECONOMY_PVP_KILL_COOLDOWN_MS = 5 * 60 * 1000;
export const ECONOMY_TRANSACTION_HISTORY_LIMIT = 100;
export const ECONOMY_BALT0P_DEFAULT_LIMIT = 10;
export const ECONOMY_COMMAND_HISTORY_LIMIT = 10;

export type EconomyReason =
  | 'BLOCK_BREAK'
  | 'MOB_KILL'
  | 'PLAYER_KILL'
  | 'PLAYER_TRANSFER'
  | 'ADMIN_GIVE'
  | 'ADMIN_TAKE'
  | 'ADMIN_SET'
  | 'ADMIN_RESET'
  | 'TRADER'
  | 'TRADER_PURCHASE'
  | 'TRADER_SELL'
  | 'AUCTION'
  | 'AUCTION_PURCHASE'
  | 'AUCTION_SALE'
  | 'AUCTION_FEE'
  | 'AUCTION_REFUND'
  | 'CLAN_CREATE'
  | 'TRADE'
  | 'OTHER';

export type EconomyTxType = 'deposit' | 'withdraw' | 'set';

export interface EconomyTransaction {
  readonly transactionId: string;
  readonly playerId: string;
  readonly type: EconomyTxType;
  readonly amount: number;
  readonly balanceBefore: number;
  readonly balanceAfter: number;
  readonly reason: string;
  readonly timestamp: number;
  readonly relatedPlayerId?: string;
  readonly pairId?: string;
}

export interface EconomyBalanceRecord {
  readonly playerId: string;
  balance: number;
  name: string;
  kills: number;
}

export interface EconomyResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly amount?: number;
  readonly balance?: number;
  readonly fromBalance?: number;
  readonly toBalance?: number;
  readonly transaction?: EconomyTransaction;
  readonly transactions?: readonly EconomyTransaction[];
  readonly replayed?: boolean;
}

export interface EconomyTopEntry {
  readonly playerId: string;
  readonly name: string;
  readonly balance: number;
  readonly kills: number;
}

export interface BlockBreakRewardOptions {
  readonly placed?: boolean;
  readonly explosion?: boolean;
  /** AutoMine fill is generated content, not a player-placed block. */
  readonly source?: 'player' | 'automine';
}

/**
 * Mining never mints Megacoins. The table stays exported so callers and tests
 * share one lookup; every current and future block id pays 0.
 */
export const BLOCK_REWARDS: Readonly<Partial<Record<BlockId, number>>> = Object.freeze({});

/** Peaceful mobs are small change; hostiles pay more; creeper is the top ordinary kill. */
export const MOB_REWARDS: Readonly<Partial<Record<MobKind, number>>> = Object.freeze({
  chicken: 2,
  pig: 3,
  sheep: 3,
  cow: 4,
  spider: 8,
  zombie: 10,
  skeleton: 12,
  creeper: 15,
  nether_skeleton: 20,
});

const REASON_LABELS: Readonly<Record<string, string>> = {
  BLOCK_BREAK: 'добыча',
  MOB_KILL: 'убийство моба',
  PLAYER_KILL: 'убийство игрока',
  PLAYER_TRANSFER: 'перевод',
  ADMIN_GIVE: 'выдача администратором',
  ADMIN_TAKE: 'снятие администратором',
  ADMIN_SET: 'установка администратором',
  ADMIN_RESET: 'сброс администратором',
  TRADER: 'торговец',
  TRADER_PURCHASE: 'покупка у торговца',
  TRADER_SELL: 'продажа торговцу',
  AUCTION: 'аукцион',
  AUCTION_PURCHASE: 'покупка на аукционе',
  AUCTION_SALE: 'продажа на аукционе',
  AUCTION_FEE: 'комиссия аукциона',
  AUCTION_REFUND: 'возврат аукциона',
  CLAN_CREATE: 'создание клана',
  TRADE: 'обмен',
  OTHER: 'другое',
  MAX_SUBSCRIPTION_BONUS: 'бонус за подписку MAX',
};

interface BalanceFile {
  players: EconomyBalanceRecord[];
}

interface TransactionFile {
  nextId: number;
  transactions: EconomyTransaction[];
}

interface PlacedFile {
  cells: string[];
}

interface RewardClaimRecord {
  campaignId: string;
  playerId: string;
  amount: number;
  claimedAt: number;
}

interface RewardWaitRecord {
  campaignId: string;
  playerId: string;
  startedAt: number;
}

interface RewardClaimsFile {
  claims: RewardClaimRecord[];
  waits?: RewardWaitRecord[];
}

interface PairJournalFile {
  balances: BalanceFile;
  transactions: TransactionFile;
  /** Present on journals written after one-time rewards. Older journals omit it. */
  rewardClaims?: RewardClaimsFile;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 1 Мегакоин, 2 Мегакоина, 5 Мегакоинов. 11–14 always Мегакоинов. */
export function megacoinWord(amount: number): string {
  const abs = Math.abs(Math.trunc(amount));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'Мегакоинов';
  if (mod10 === 1) return 'Мегакоин';
  if (mod10 >= 2 && mod10 <= 4) return 'Мегакоина';
  return 'Мегакоинов';
}

export function formatMegacoins(amount: number): string {
  return `${formatMegacoinAmount(amount)} ${megacoinWord(amount)}`;
}

export function pvpKillReward(victimBalance: number): number {
  if (!Number.isFinite(victimBalance) || victimBalance <= 0) return 0;
  return Math.floor(victimBalance * ECONOMY_PVP_KILL_SHARE);
}

export function blockReward(_blockId: number): number {
  return 0;
}

export function mobReward(kind: string): number {
  return MOB_REWARDS[kind as MobKind] ?? 0;
}

export function cellKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function parseIntegerAmount(amount: number): number | undefined {
  if (!Number.isInteger(amount) || !Number.isSafeInteger(amount)) return undefined;
  return amount;
}

export class EconomyService {
  private players = new Map<string, EconomyBalanceRecord>();
  private history = new TransactionHistory();
  private rewardClaims = new Map<string, RewardClaimRecord>();
  private rewardWaits = new Map<string, RewardWaitRecord>();
  private readonly placed = new Set<string>();
  private placedDirty = false;
  private readonly rewardedDeaths = new Set<string>();
  private readonly countedKillDeaths = new Set<string>();
  private readonly pvpDeathBurst = new Map<string, number>();
  private killSeq = 0;
  private readonly pvpCooldowns = new Map<string, number>();

  constructor(
    private readonly store: JsonFileStore,
    private readonly now: () => number = Date.now,
  ) {
    this.load();
  }

  load(): void {
    this.recoverPairJournal();
    const balances = this.store.load<BalanceFile>('economy/balances', { players: [] });
    this.players.clear();
    for (const entry of Array.isArray(balances.players) ? balances.players : []) {
      if (!entry || typeof entry.playerId !== 'string') continue;
      const balance = Number(entry.balance);
      if (!Number.isInteger(balance)) continue;
      this.players.set(entry.playerId, {
        playerId: entry.playerId,
        balance: Math.max(0, Math.min(ECONOMY_MAX_BALANCE, balance)),
        name: typeof entry.name === 'string' && entry.name.length > 0 ? entry.name : entry.playerId.slice(0, 8),
        kills: Number.isInteger(entry.kills) && Number(entry.kills) >= 0 ? Math.trunc(Number(entry.kills)) : 0,
      });
    }
    const tx = this.store.load<TransactionFile>('economy/transactions', { nextId: 1, transactions: [] });
    this.history = new TransactionHistory(
      Number.isInteger(tx.nextId) && tx.nextId > 0 ? tx.nextId : 1,
      Array.isArray(tx.transactions) ? tx.transactions.filter(entry => isRecord(entry)) as EconomyTransaction[] : [],
    );
    const placed = this.store.load<PlacedFile>('economy/placed-blocks', { cells: [] });
    this.placed.clear();
    for (const cell of Array.isArray(placed.cells) ? placed.cells : []) {
      if (typeof cell === 'string' && cell.length > 0) this.placed.add(cell);
    }
    this.placedDirty = false;
    const rewardFile = this.store.load<RewardClaimsFile>('economy/reward-claims', { claims: [] });
    this.rewardClaims = parseRewardClaims(rewardFile);
    this.rewardWaits = parseRewardWaits(rewardFile);
  }

  persist(): void {
    this.persistBalances();
    this.persistTransactions();
    this.persistRewardClaims();
    this.persistPlaced(true);
  }

  persistPlaced(force = false): void {
    if (!force && !this.placedDirty) return;
    this.store.save('economy/placed-blocks', { cells: [...this.placed] });
    this.placedDirty = false;
  }

  getBalance(playerId: string): number {
    return this.ensurePlayer(playerId).balance;
  }

  hasBalance(playerId: string, amount: number): boolean {
    const value = parseIntegerAmount(amount);
    if (value === undefined || value < 0) return false;
    return this.getBalance(playerId) >= value;
  }

  deposit(playerId: string, amount: number, reason: string, relatedPlayerId?: string, pairId?: string): EconomyResult {
    const value = parseIntegerAmount(amount);
    if (value === undefined || value <= 0) return failAmount();
    const player = this.ensurePlayer(playerId);
    if (player.balance + value > ECONOMY_MAX_BALANCE) {
      return { ok: false, error: 'Превышен максимальный баланс.', balance: player.balance };
    }
    return this.apply(player, 'deposit', value, reason, relatedPlayerId, pairId);
  }

  getOneTimeRewardStatus(playerId: string, campaignId: string): OneTimeRewardStatus {
    if (!isMaxSubscriptionCampaignId(campaignId) || typeof playerId !== 'string' || playerId.length === 0) {
      return 'unavailable';
    }
    return this.rewardClaims.has(rewardClaimKey(campaignId, playerId)) ? 'claimed' : 'available';
  }

  getOneTimeRewardWait(playerId: string, campaignId: string): number | null {
    if (!isMaxSubscriptionCampaignId(campaignId) || typeof playerId !== 'string' || playerId.length === 0) {
      return null;
    }
    return this.rewardWaits.get(rewardClaimKey(campaignId, playerId))?.startedAt ?? null;
  }

  startOneTimeRewardWait(playerId: string, campaignId: string, startedAt: number): number {
    if (!isMaxSubscriptionCampaignId(campaignId) || typeof playerId !== 'string' || playerId.length === 0) {
      throw new Error('campaign wait is invalid');
    }
    if (!Number.isSafeInteger(startedAt) || startedAt < 0) throw new Error('wait start is invalid');
    const key = rewardClaimKey(campaignId, playerId);
    const existing = this.rewardWaits.get(key);
    if (existing) return existing.startedAt;
    const record = { campaignId, playerId, startedAt };
    this.rewardWaits.set(key, record);
    try {
      this.persistRewardClaims();
    } catch (error) {
      this.rewardWaits.delete(key);
      throw error;
    }
    return startedAt;
  }

  /**
   * Credit once and persist the claim marker in the same journal as the balance
   * and the ledger row. History rotation cannot reopen the reward.
   */
  claimOneTimeReward(input: OneTimeRewardClaimInput): OneTimeRewardClaimResult {
    if (!isMaxSubscriptionCampaignId(input.campaignId) || input.campaignId !== MAX_SUBSCRIPTION_CAMPAIGN_ID) {
      return { ok: false, reason: 'rejected' };
    }
    if (typeof input.playerId !== 'string' || input.playerId.length === 0) {
      return { ok: false, reason: 'rejected' };
    }
    const amount = parseIntegerAmount(input.amount);
    if (amount === undefined || amount !== MAX_SUBSCRIPTION_REWARD_AMOUNT) return { ok: false, reason: 'rejected' };
    const key = rewardClaimKey(input.campaignId, input.playerId);
    const existing = this.rewardClaims.get(key);
    const player = this.ensurePlayer(input.playerId);
    if (existing) {
      return { ok: true, outcome: 'already_claimed', amount: existing.amount, balance: player.balance };
    }
    if (player.balance + amount > ECONOMY_MAX_BALANCE) {
      return { ok: false, reason: 'balance_limit' };
    }
    try {
      return this.commitRewardClaim(() => {
        const deposited = this.apply(
          player,
          'deposit',
          amount,
          input.reason || MAX_SUBSCRIPTION_REASON,
          undefined,
          undefined,
          false,
        );
        this.rewardClaims.set(key, {
          campaignId: input.campaignId,
          playerId: input.playerId,
          amount,
          claimedAt: this.now(),
        });
        return {
          ok: true as const,
          outcome: 'claimed' as const,
          amount,
          balance: deposited.balance ?? player.balance,
        };
      });
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }

  withdraw(
    playerId: string,
    amount: number,
    reason: string,
    relatedPlayerId?: string,
    pairOrRequest?: string | import('../economy/currencyPort').EconomyCommandRequest,
  ): EconomyResult {
    const value = parseIntegerAmount(amount);
    if (value === undefined || value <= 0) return failAmount();
    const player = this.ensurePlayer(playerId);
    const pairId = typeof pairOrRequest === 'string' ? pairOrRequest : undefined;
    if (pairId) {
      const existing = this.findPairedTransaction(pairId, reason, playerId);
      if (existing) {
        if (existing.amount !== value || existing.type !== 'withdraw') {
          return { ok: false, error: 'Этот идентификатор запроса уже использован другой операцией.', balance: player.balance };
        }
        return { ok: true, amount: existing.amount, balance: player.balance };
      }
    }
    if (player.balance < value) {
      return { ok: false, error: 'Недостаточно Мегакоинов.', balance: player.balance };
    }
    return this.apply(player, 'withdraw', value, reason, relatedPlayerId, pairId);
  }

  /** Latest ledger row linked to `pairId`, if the history still holds it. */
  findTransactionByPairId(pairId: string): EconomyTransaction | undefined {
    for (let index = this.history.transactions.length - 1; index >= 0; index -= 1) {
      const entry = this.history.transactions[index];
      if (entry?.pairId === pairId) return entry;
    }
    return undefined;
  }

  private findPairedTransaction(pairId: string, reason: string, playerId: string): EconomyTransaction | undefined {
    for (let index = this.history.transactions.length - 1; index >= 0; index -= 1) {
      const entry = this.history.transactions[index];
      if (entry?.pairId === pairId && entry.reason === reason && entry.playerId === playerId) return entry;
    }
    return undefined;
  }

  /**
   * Apply in-memory legs, journal the new pair, then write balances and history.
   * A caught failure restores both files. A crash leaves the journal so the next
   * load can finish the same pair.
   */
  private commitPair(applyLegs: () => EconomyResult): EconomyResult {
    const previousBalances = this.balanceSnapshot();
    const previousTransactions = this.transactionSnapshot();
    const balances = [...this.players.values()].map((entry) => ({ playerId: entry.playerId, balance: entry.balance }));
    const nextId = this.history.nextId;
    const rows = [...this.history.transactions];
    try {
      const result = applyLegs();
      const nextBalances = this.balanceSnapshot();
      const nextTransactions = this.transactionSnapshot();
      this.store.save('economy/pair-journal', {
        balances: nextBalances,
        transactions: nextTransactions,
        rewardClaims: this.rewardClaimSnapshot(),
      } satisfies PairJournalFile);
      this.store.save('economy/balances', nextBalances);
      this.store.save('economy/transactions', nextTransactions);
      this.clearPairJournal();
      return result;
    } catch (error) {
      for (const snap of balances) {
        const player = this.players.get(snap.playerId);
        if (player) player.balance = snap.balance;
      }
      this.history = new TransactionHistory(nextId, rows);
      this.store.save('economy/balances', previousBalances);
      this.store.save('economy/transactions', previousTransactions);
      this.clearPairJournal();
      throw error;
    }
  }

  private commitRewardClaim(applyClaim: () => OneTimeRewardClaimResult): OneTimeRewardClaimResult {
    const previousBalances = this.balanceSnapshot();
    const previousTransactions = this.transactionSnapshot();
    const previousClaims = this.rewardClaimSnapshot();
    const balances = [...this.players.values()].map((entry) => ({ playerId: entry.playerId, balance: entry.balance }));
    const nextId = this.history.nextId;
    const rows = [...this.history.transactions];
    const claimRows = [...this.rewardClaims.values()];
    try {
      const result = applyClaim();
      const nextBalances = this.balanceSnapshot();
      const nextTransactions = this.transactionSnapshot();
      const nextClaims = this.rewardClaimSnapshot();
      this.store.save('economy/pair-journal', {
        balances: nextBalances,
        transactions: nextTransactions,
        rewardClaims: nextClaims,
      } satisfies PairJournalFile);
      this.store.save('economy/balances', nextBalances);
      this.store.save('economy/transactions', nextTransactions);
      this.store.save('economy/reward-claims', nextClaims);
      this.clearPairJournal();
      return result;
    } catch (error) {
      for (const snap of balances) {
        const player = this.players.get(snap.playerId);
        if (player) player.balance = snap.balance;
      }
      this.history = new TransactionHistory(nextId, rows);
      this.rewardClaims = new Map(claimRows.map((entry) => [rewardClaimKey(entry.campaignId, entry.playerId), entry]));
      this.store.save('economy/balances', previousBalances);
      this.store.save('economy/transactions', previousTransactions);
      this.store.save('economy/reward-claims', previousClaims);
      this.clearPairJournal();
      throw error;
    }
  }

  private recoverPairJournal(): void {
    const journal = this.store.load<PairJournalFile | null>('economy/pair-journal', null);
    if (!journal || !isRecord(journal) || !isRecord(journal.balances) || !isRecord(journal.transactions)) return;
    this.store.save('economy/balances', journal.balances);
    this.store.save('economy/transactions', journal.transactions);
    if (journal.rewardClaims && isRecord(journal.rewardClaims)) {
      this.store.save('economy/reward-claims', journal.rewardClaims);
    }
    this.clearPairJournal();
  }

  private clearPairJournal(): void {
    try {
      unlinkSync(this.store.pathFor('economy/pair-journal'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private balanceSnapshot(): BalanceFile {
    return {
      players: [...this.players.values()].map((entry) => ({
        playerId: entry.playerId,
        balance: entry.balance,
        name: entry.name,
        kills: entry.kills ?? 0,
      })),
    };
  }

  private transactionSnapshot(): TransactionFile {
    return {
      nextId: this.history.nextId,
      transactions: [...this.history.transactions],
    };
  }

  /**
   * Atomic two-sided move. Either both balances change or neither does.
   * Two linked transaction rows share `pairId`.
   */
  transfer(fromPlayerId: string, toPlayerId: string, amount: number, reason: string): EconomyResult {
    if (fromPlayerId === toPlayerId) {
      return { ok: false, error: 'Нельзя перевести Мегакоины самому себе.' };
    }
    const value = parseIntegerAmount(amount);
    if (value === undefined || value <= 0) return failAmount();
    const from = this.ensurePlayer(fromPlayerId);
    const to = this.ensurePlayer(toPlayerId);
    if (from.balance < value) {
      return { ok: false, error: 'Недостаточно Мегакоинов.', balance: from.balance };
    }
    if (to.balance + value > ECONOMY_MAX_BALANCE) {
      return { ok: false, error: 'У получателя недостаточно места для этой суммы.', balance: to.balance };
    }
    const pairId = this.nextPairId();
    const debit = this.apply(from, 'withdraw', value, reason, toPlayerId, pairId, false);
    const credit = this.apply(to, 'deposit', value, reason, fromPlayerId, pairId, false);
    this.persistBalances();
    this.persistTransactions();
    return {
      ok: true,
      amount: value,
      fromBalance: debit.balance,
      toBalance: credit.balance,
      transactions: [debit.transaction!, credit.transaction!],
    };
  }

  /**
   * Atomic two-sided move with independent debit/credit reasons (Auction purchase/sale).
   * `pairId` links both rows; callers typically pass a listing id.
   */
  settle(
    fromPlayerId: string,
    toPlayerId: string,
    amount: number,
    debitReason: string,
    creditReason: string,
    pairId?: string,
  ): EconomyResult {
    if (fromPlayerId === toPlayerId) {
      return { ok: false, error: 'Нельзя перевести Мегакоины самому себе.' };
    }
    const value = parseIntegerAmount(amount);
    if (value === undefined || value <= 0) return failAmount();
    const from = this.ensurePlayer(fromPlayerId);
    const to = this.ensurePlayer(toPlayerId);
    if (from.balance < value) {
      return { ok: false, error: 'Недостаточно Мегакоинов.', balance: from.balance };
    }
    if (to.balance + value > ECONOMY_MAX_BALANCE) {
      return { ok: false, error: 'У получателя недостаточно места для этой суммы.', balance: to.balance };
    }
    const link = pairId ?? this.nextPairId();
    const debit = this.apply(from, 'withdraw', value, debitReason, toPlayerId, link, false);
    const credit = this.apply(to, 'deposit', value, creditReason, fromPlayerId, link, false);
    this.persistBalances();
    this.persistTransactions();
    return {
      ok: true,
      amount: value,
      fromBalance: debit.balance,
      toBalance: credit.balance,
      transactions: [debit.transaction!, credit.transaction!],
    };
  }

  /**
   * Atomic auction sale: buyer pays `price`, seller receives `price - fee`,
   * fee is destroyed. A repeated `pairId` does not move money again.
   */
  settleWithFee(
    fromPlayerId: string,
    toPlayerId: string,
    price: number,
    fee: number,
    debitReason: string,
    creditReason: string,
    pairId?: string,
  ): EconomyResult {
    if (fromPlayerId === toPlayerId) {
      return { ok: false, error: 'Нельзя перевести Мегакоины самому себе.' };
    }
    const parsed = parseFeeSplit(price, fee);
    if (!parsed) return failAmount();
    const link = pairId ?? this.nextPairId();
    const existing = this.findPairedTransaction(link, debitReason, fromPlayerId);
    if (existing) {
      return {
        ok: true,
        replayed: true,
        amount: existing.amount,
        fromBalance: this.getBalance(fromPlayerId),
        toBalance: this.getBalance(toPlayerId),
      };
    }
    const from = this.ensurePlayer(fromPlayerId);
    const to = this.ensurePlayer(toPlayerId);
    if (from.balance < parsed.price) {
      return { ok: false, error: 'Недостаточно Мегакоинов.', balance: from.balance };
    }
    if (to.balance + parsed.payout > ECONOMY_MAX_BALANCE) {
      return { ok: false, error: 'У получателя недостаточно места для этой суммы.', balance: to.balance };
    }
    return this.commitPair(() => {
      const debit = this.apply(from, 'withdraw', parsed.price, debitReason, toPlayerId, link, false);
      const credit = this.apply(to, 'deposit', parsed.payout, creditReason, fromPlayerId, link, false);
      return {
        ok: true,
        amount: parsed.price,
        fromBalance: debit.balance,
        toBalance: credit.balance,
        transactions: [debit.transaction!, credit.transaction!],
      };
    });
  }

  /**
   * Reverse a fee sale. Seller returns the payout, buyer receives the original
   * price, destroyed fee is restored. A repeated pair does not mint again.
   */
  refundWithFee(
    sellerPlayerId: string,
    buyerPlayerId: string,
    price: number,
    fee: number,
    pairId?: string,
  ): EconomyResult {
    if (sellerPlayerId === buyerPlayerId) {
      return { ok: false, error: 'Нельзя перевести Мегакоины самому себе.' };
    }
    const parsed = parseFeeSplit(price, fee);
    if (!parsed) return failAmount();
    if (!pairId) return { ok: false, error: 'conflict' };
    const saleDebit = this.findPairedTransaction(pairId, 'AUCTION_PURCHASE', buyerPlayerId);
    const saleCredit = this.findPairedTransaction(pairId, 'AUCTION_SALE', sellerPlayerId);
    if (
      !saleDebit
      || !saleCredit
      || saleDebit.amount !== parsed.price
      || saleCredit.amount !== parsed.payout
      || saleDebit.relatedPlayerId !== sellerPlayerId
      || saleCredit.relatedPlayerId !== buyerPlayerId
    ) {
      return { ok: false, error: 'conflict' };
    }
    const existingCredit = this.findPairedTransaction(pairId, 'AUCTION_REFUND', buyerPlayerId);
    const existingDebit = this.findPairedTransaction(pairId, 'AUCTION_REFUND', sellerPlayerId);
    if (existingCredit || existingDebit) {
      if (
        existingCredit
        && existingDebit
        && existingCredit.amount === parsed.price
        && existingDebit.amount === parsed.payout
        && existingCredit.relatedPlayerId === sellerPlayerId
        && existingDebit.relatedPlayerId === buyerPlayerId
      ) {
        return {
          ok: true,
          replayed: true,
          amount: existingCredit.amount,
          fromBalance: this.getBalance(sellerPlayerId),
          toBalance: this.getBalance(buyerPlayerId),
        };
      }
      return { ok: false, error: 'conflict' };
    }
    const seller = this.ensurePlayer(sellerPlayerId);
    const buyer = this.ensurePlayer(buyerPlayerId);
    if (seller.balance < parsed.payout) {
      return { ok: false, error: 'Недостаточно Мегакоинов.', balance: seller.balance };
    }
    if (buyer.balance + parsed.price > ECONOMY_MAX_BALANCE) {
      return { ok: false, error: 'У получателя недостаточно места для этой суммы.', balance: buyer.balance };
    }
    return this.commitPair(() => {
      const debit = this.apply(seller, 'withdraw', parsed.payout, 'AUCTION_REFUND', buyerPlayerId, pairId, false);
      const credit = this.apply(buyer, 'deposit', parsed.price, 'AUCTION_REFUND', sellerPlayerId, pairId, false);
      return {
        ok: true,
        amount: parsed.price,
        fromBalance: debit.balance,
        toBalance: credit.balance,
        transactions: [debit.transaction!, credit.transaction!],
      };
    });
  }

  setBalance(playerId: string, amount: number, reason: string): EconomyResult {
    const value = parseIntegerAmount(amount);
    if (value === undefined || value < 0) return failAmount();
    if (value > ECONOMY_MAX_BALANCE) {
      return { ok: false, error: 'Превышен максимальный баланс.' };
    }
    const player = this.ensurePlayer(playerId);
    const delta = value - player.balance;
    const type: EconomyTxType = delta >= 0 ? 'deposit' : 'withdraw';
    return this.apply(player, type, Math.abs(delta), reason, undefined, undefined, true, value);
  }

  /** Restore the new-player starting balance (100), not zero. */
  resetBalance(playerId: string, reason: string): EconomyResult {
    return this.setBalance(playerId, ECONOMY_INITIAL_BALANCE, reason);
  }

  getTransactionHistory(playerId: string, limit = ECONOMY_TRANSACTION_HISTORY_LIMIT): EconomyTransaction[] {
    const cap = Math.max(1, Math.min(limit, ECONOMY_TRANSACTION_HISTORY_LIMIT));
    const list: EconomyTransaction[] = [];
    for (let i = this.history.transactions.length - 1; i >= 0 && list.length < cap; i -= 1) {
      const entry = this.history.transactions[i]!;
      if (entry.playerId === playerId) list.push(entry);
    }
    return list;
  }

  getTopBalances(limit = ECONOMY_BALT0P_DEFAULT_LIMIT): EconomyTopEntry[] {
    const cap = Math.max(1, Math.min(limit, 50));
    return [...this.players.values()]
      .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, 'ru'))
      .slice(0, cap)
      .map((entry) => ({ playerId: entry.playerId, name: entry.name, balance: entry.balance, kills: entry.kills ?? 0 }));
  }

  getKills(playerId: string): number {
    return this.players.get(playerId)?.kills ?? 0;
  }

  listPlayers(): readonly EconomyBalanceRecord[] {
    return [...this.players.values()];
  }

  rankPlayers(metric: 'money' | 'kills'): Array<{
    readonly playerId: string;
    readonly name: string;
    readonly balance: number;
    readonly kills: number;
    readonly rank: number;
  }> {
    const rows = [...this.players.values()].map((entry) => ({
      playerId: entry.playerId,
      name: entry.name,
      balance: entry.balance,
      kills: entry.kills ?? 0,
    }));
    rows.sort((a, b) => {
      const av = metric === 'money' ? a.balance : a.kills;
      const bv = metric === 'money' ? b.balance : b.kills;
      if (bv !== av) return bv - av;
      return a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' });
    });
    return rows.map((row, index) => ({ ...row, rank: index + 1 }));
  }

  /**
   * Persistent PvP kill statistic. Independent of the 5-minute economy cooldown.
   * Mob deaths must not call this.
   */
  recordPvpKill(killerId: string, victimId: string, deathId: string): { ok: boolean; kills: number; error?: string } {
    if (!killerId || killerId === victimId) return { ok: false, kills: this.getKills(killerId), error: 'self' };
    const stableId = deathId === victimId || deathId === killerId || !deathId;
    const key = stableId
      ? `pvp-kill:${killerId}:${victimId}:${this.now()}:${this.killSeq++}`
      : deathId;
    if (this.countedKillDeaths.has(key)) {
      return { ok: false, kills: this.getKills(killerId), error: 'duplicate' };
    }
    this.countedKillDeaths.add(key);
    if (this.countedKillDeaths.size > 8_000) this.countedKillDeaths.clear();
    const player = this.ensurePlayer(killerId);
    player.kills += 1;
    this.persistBalances();
    return { ok: true, kills: player.kills };
  }

  rememberName(playerId: string, name: string): void {
    const player = this.ensurePlayer(playerId, name);
    if (player.name !== name && name.length > 0) {
      player.name = name;
      this.persistBalances();
    }
  }

  displayName(playerId: string): string {
    return this.players.get(playerId)?.name || playerId.slice(0, 8);
  }

  markPlacedBlock(x: number, y: number, z: number): void {
    const key = cellKey(x, y, z);
    if (this.placed.has(key)) return;
    this.placed.add(key);
    this.placedDirty = true;
  }

  isPlacedBlock(x: number, y: number, z: number): boolean {
    return this.placed.has(cellKey(x, y, z));
  }

  clearPlacedBlock(x: number, y: number, z: number): void {
    if (this.placed.delete(cellKey(x, y, z))) this.placedDirty = true;
  }

  /** AutoMine fill/restore overwrites voxels; they become generated content again. */
  clearPlacedCells(cells: readonly { x: number; y: number; z: number }[]): void {
    let changed = false;
    for (const cell of cells) {
      if (this.placed.delete(cellKey(cell.x, cell.y, cell.z))) changed = true;
    }
    if (changed) this.placedDirty = true;
  }

  rewardBlockBreak(_playerId: string, _blockId: number, options: BlockBreakRewardOptions = {}): EconomyResult {
    if (options.explosion) return { ok: false, error: 'explosion', amount: 0 };
    return { ok: false, error: 'no-reward', amount: 0 };
  }

  rewardMobKill(playerId: string, kind: string, entityId: string): EconomyResult {
    if (this.rewardedDeaths.has(entityId)) return { ok: false, error: 'duplicate', amount: 0 };
    const amount = mobReward(kind);
    if (amount <= 0) return { ok: false, error: 'unknown-mob', amount: 0 };
    this.rewardedDeaths.add(entityId);
    this.pruneDeathGuards();
    return this.deposit(playerId, amount, 'MOB_KILL');
  }

  /**
   * Atomic 10% of the victim's balance at death, floored.
   * Same killer→victim pair is ignored until `ECONOMY_PVP_KILL_COOLDOWN_MS`.
   */
  rewardPlayerKill(killerId: string, victimId: string, deathId: string): EconomyResult {
    if (killerId === victimId) return { ok: false, error: 'self', amount: 0 };
    const now = this.now();
    const burstKey = deathId || `pvp-death:${victimId}`;
    const lastBurst = Math.max(
      this.pvpDeathBurst.get(burstKey) ?? 0,
      this.pvpDeathBurst.get(`pvp-death:${victimId}`) ?? 0,
    );
    if (now - lastBurst < 500) return { ok: false, error: 'duplicate', amount: 0 };
    this.pvpDeathBurst.set(burstKey, now);
    this.pvpDeathBurst.set(`pvp-death:${victimId}`, now);
    const cooldownKey = `${killerId}:${victimId}`;
    const until = this.pvpCooldowns.get(cooldownKey) ?? 0;
    if (now < until) return { ok: false, error: 'cooldown', amount: 0 };
    const victimBalance = this.getBalance(victimId);
    const amount = pvpKillReward(victimBalance);
    if (amount <= 0) return { ok: true, amount: 0, fromBalance: victimBalance, toBalance: this.getBalance(killerId) };
    const moved = this.transfer(victimId, killerId, amount, 'PLAYER_KILL');
    if (!moved.ok) return moved;
    this.pvpCooldowns.set(cooldownKey, now + ECONOMY_PVP_KILL_COOLDOWN_MS);
    this.pruneDeathGuards();
    return moved;
  }

  wasDeathRewarded(deathId: string): boolean {
    return this.rewardedDeaths.has(deathId);
  }

  pvpCooldownRemaining(killerId: string, victimId: string): number {
    return Math.max(0, (this.pvpCooldowns.get(`${killerId}:${victimId}`) ?? 0) - this.now());
  }

  private ensurePlayer(playerId: string, name?: string): EconomyBalanceRecord {
    const existing = this.players.get(playerId);
    if (existing) {
      if (name && existing.name !== name) existing.name = name;
      return existing;
    }
    const created: EconomyBalanceRecord = {
      playerId,
      balance: ECONOMY_INITIAL_BALANCE,
      name: name && name.length > 0 ? name : playerId.slice(0, 8),
      kills: 0,
    };
    this.players.set(playerId, created);
    this.persistBalances();
    return created;
  }

  private apply(
    player: EconomyBalanceRecord,
    type: EconomyTxType,
    amount: number,
    reason: string,
    relatedPlayerId?: string,
    pairId?: string,
    persist = true,
    absolute?: number,
  ): EconomyResult {
    const balanceBefore = player.balance;
    const balanceAfter = absolute !== undefined
      ? absolute
      : type === 'deposit'
        ? player.balance + amount
        : player.balance - amount;
    player.balance = balanceAfter;
    const transaction: EconomyTransaction = {
      transactionId: `tx-${this.history.nextId++}`,
      playerId: player.playerId,
      type: absolute !== undefined ? 'set' : type,
      amount,
      balanceBefore,
      balanceAfter,
      reason,
      timestamp: this.now(),
      ...(relatedPlayerId ? { relatedPlayerId } : {}),
      ...(pairId ? { pairId } : {}),
    };
    this.history.append(transaction, ECONOMY_TRANSACTION_HISTORY_LIMIT * 100);
    if (persist) {
      this.persistBalances();
      this.persistTransactions();
    }
    return { ok: true, amount, balance: balanceAfter, transaction };
  }

  private nextPairId(): string {
    return `pair-${this.history.nextId}`;
  }

  private pruneDeathGuards(): void {
    if (this.rewardedDeaths.size > 4000) {
      const keep = [...this.rewardedDeaths].slice(-2000);
      this.rewardedDeaths.clear();
      for (const id of keep) this.rewardedDeaths.add(id);
    }
    const now = this.now();
    for (const [key, at] of this.pvpDeathBurst) {
      if (now - at > 5_000) this.pvpDeathBurst.delete(key);
    }
    for (const [key, until] of this.pvpCooldowns) {
      if (until <= now) this.pvpCooldowns.delete(key);
    }
  }

  private persistBalances(): void {
    this.store.save('economy/balances', this.balanceSnapshot());
  }

  private persistTransactions(): void {
    this.store.save('economy/transactions', this.history);
  }

  private persistRewardClaims(): void {
    this.store.save('economy/reward-claims', this.rewardClaimSnapshot());
  }

  private rewardClaimSnapshot(): RewardClaimsFile {
    return {
      claims: [...this.rewardClaims.values()],
      waits: [...this.rewardWaits.values()],
    };
  }
}

function rewardClaimKey(campaignId: string, playerId: string): string {
  return `${campaignId}:${playerId}`;
}

function parseRewardWaits(file: RewardClaimsFile | unknown): Map<string, RewardWaitRecord> {
  const waits = new Map<string, RewardWaitRecord>();
  const rows = isRecord(file) && Array.isArray(file.waits) ? file.waits : [];
  for (const entry of rows) {
    if (!isRecord(entry)) continue;
    if (typeof entry.campaignId !== 'string' || typeof entry.playerId !== 'string') continue;
    if (!Number.isSafeInteger(entry.startedAt) || Number(entry.startedAt) < 0) continue;
    const key = rewardClaimKey(entry.campaignId, entry.playerId);
    if (waits.has(key)) continue;
    waits.set(key, {
      campaignId: entry.campaignId,
      playerId: entry.playerId,
      startedAt: Number(entry.startedAt),
    });
  }
  return waits;
}

function parseRewardClaims(file: RewardClaimsFile | unknown): Map<string, RewardClaimRecord> {
  const claims = new Map<string, RewardClaimRecord>();
  const rows = isRecord(file) && Array.isArray(file.claims) ? file.claims : [];
  for (const entry of rows) {
    if (!isRecord(entry)) continue;
    if (typeof entry.campaignId !== 'string' || typeof entry.playerId !== 'string') continue;
    if (!Number.isInteger(entry.amount) || Number(entry.amount) <= 0) continue;
    const claimedAt = Number.isFinite(entry.claimedAt) ? Number(entry.claimedAt) : 0;
    claims.set(rewardClaimKey(entry.campaignId, entry.playerId), {
      campaignId: entry.campaignId,
      playerId: entry.playerId,
      amount: Math.trunc(Number(entry.amount)),
      claimedAt,
    });
  }
  return claims;
}

function failAmount(): EconomyResult {
  return { ok: false, error: 'Сумма должна быть целым положительным числом.' };
}

function parseFeeSplit(price: number, fee: number): { price: number; fee: number; payout: number } | undefined {
  const parsedPrice = parseIntegerAmount(price);
  const parsedFee = parseIntegerAmount(fee);
  if (parsedPrice === undefined || parsedPrice <= 0) return undefined;
  if (parsedFee === undefined || parsedFee < 0 || parsedFee > parsedPrice) return undefined;
  const payout = parsedPrice - parsedFee;
  if (payout <= 0) return undefined;
  return { price: parsedPrice, fee: parsedFee, payout };
}

export function reasonLabel(reason: string, extra?: string): string {
  const base = REASON_LABELS[reason] ?? reason.toLowerCase();
  return extra ? `${base} ${extra}` : base;
}

export function formatTransactionLine(
  tx: EconomyTransaction,
  resolveName: (playerId: string) => string,
  blockName?: string,
): string {
  const signed = tx.type === 'withdraw' ? -tx.amount : tx.type === 'set'
    ? tx.balanceAfter - tx.balanceBefore
    : tx.amount;
  const prefix = signed > 0 ? `+${formatMegacoinAmount(signed)}` : formatMegacoinAmount(signed);
  let detail = reasonLabel(tx.reason);
  if (tx.reason === 'BLOCK_BREAK' && blockName) detail = `добыча ${blockName}`;
  else if (tx.reason === 'PLAYER_TRANSFER' && tx.relatedPlayerId) {
    detail = signed < 0 ? `перевод ${resolveName(tx.relatedPlayerId)}` : `перевод от ${resolveName(tx.relatedPlayerId)}`;
  } else if (tx.reason === 'PLAYER_KILL' && tx.relatedPlayerId) {
    detail = signed > 0
      ? `убийство игрока ${resolveName(tx.relatedPlayerId)}`
      : `смерть от ${resolveName(tx.relatedPlayerId)}`;
  } else if (tx.reason === 'MOB_KILL') detail = 'убийство моба';
  return `${prefix} — ${detail}`;
}

export function blockDisplayName(blockId: number): string {
  try {
    return getBlockDefinition(blockId).name;
  } catch {
    return `блок ${blockId}`;
  }
}
