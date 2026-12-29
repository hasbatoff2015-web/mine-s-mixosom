import type {
  BlockBreakRewardOptions,
  EconomyResult,
  EconomyTopEntry,
  EconomyTransaction,
} from '../services/economy';
import type { DailyRewardPortResult } from './dailyReward';
import type { OneTimeRewardClaimInput, OneTimeRewardClaimResult, OneTimeRewardStatus } from './oneTimeReward';

/** Network or admin request. Distinct from an economic source id. */
export interface EconomyCommandRequest {
  readonly requestId: string;
  readonly operation: string;
  readonly actorId: string;
  readonly payload: unknown;
}

/**
 * Gameplay currency port. Legacy methods return a result immediately.
 * PostgreSQL methods return a promise and do not block the simulation tick.
 * A promise is never treated as success before it settles.
 */
export interface CurrencyPort {
  readonly backend?: 'legacy_json' | 'postgres';
  getBalance(playerId: string): number;
  hasBalance(playerId: string, amount: number): boolean;
  displayName(playerId: string): string;
  getKills(playerId: string): number;
  rememberName(playerId: string, name: string): void | Promise<void>;
  deposit(
    playerId: string,
    amount: number,
    reason: string,
    relatedPlayerId?: string,
    pairId?: string,
    request?: EconomyCommandRequest,
  ): EconomyResult | Promise<EconomyResult>;
  withdraw(
    playerId: string,
    amount: number,
    reason: string,
    relatedPlayerId?: string,
    /**
     * JSON sellers pass the purchase id so a saved withdraw can be found again.
     * PostgreSQL callers pass an `EconomyCommandRequest`. A string there is the
     * source id and must not be debited twice.
     */
    pairOrRequest?: string | EconomyCommandRequest,
  ): EconomyResult | Promise<EconomyResult>;
  /**
   * Debit once for `sourceId`. A repeat of that id must not move money again.
   * PostgreSQL only. JSON sellers keep `EconomyService.withdraw`'s pair id.
   */
  withdrawSource?(
    playerId: string,
    amount: number,
    reason: string,
    sourceId: string,
    request?: EconomyCommandRequest,
  ): Promise<EconomyResult>;
  hasEconomicSource?(sourceType: string, sourceId: string): Promise<boolean>;
  /**
   * PostgreSQL only. One Moscow date pays once inside this economy scope.
   * JSON mode does not implement this and must not be used as a fallback.
   */
  claimDailyReward?(input: {
    readonly playerId: string;
    readonly displayName?: string;
    readonly claimDate: string;
    readonly series: readonly number[];
  }): Promise<DailyRewardPortResult>;
  /**
   * One-time campaign status for this player in the current economy scope.
   * JSON is synchronous. PostgreSQL returns a promise.
   */
  getOneTimeRewardStatus(
    playerId: string,
    campaignId: string,
  ): OneTimeRewardStatus | Promise<OneTimeRewardStatus>;
  /**
   * Credit `amount` once for `campaignId` and this player.
   * A second call, including a concurrent one, must not mint again.
   */
  claimOneTimeReward(
    input: OneTimeRewardClaimInput,
  ): OneTimeRewardClaimResult | Promise<OneTimeRewardClaimResult>;
  /**
   * Server timestamp when this player started the campaign wait, or null.
   * The first recorded start wins. Later opens must not move it.
   */
  getOneTimeRewardWait(
    playerId: string,
    campaignId: string,
  ): number | null | Promise<number | null>;
  /**
   * Record `startedAt` if this player has no wait yet. Returns the stored start.
   */
  startOneTimeRewardWait(
    playerId: string,
    campaignId: string,
    startedAt: number,
  ): number | Promise<number>;
  transfer(
    fromPlayerId: string,
    toPlayerId: string,
    amount: number,
    reason: string,
    request?: EconomyCommandRequest,
    sourceId?: string,
  ): EconomyResult | Promise<EconomyResult>;
  settle(
    fromPlayerId: string,
    toPlayerId: string,
    amount: number,
    debitReason: string,
    creditReason: string,
    pairId?: string,
    request?: EconomyCommandRequest,
    sourceId?: string,
  ): EconomyResult | Promise<EconomyResult>;
  /**
   * Auction sale. Buyer pays `price`. Seller receives `price - fee`.
   * The fee is destroyed in the same atomic operation. `settle()` stays a
   * full-amount transfer for other mechanics.
   */
  settleWithFee(
    fromPlayerId: string,
    toPlayerId: string,
    price: number,
    fee: number,
    debitReason: string,
    creditReason: string,
    pairId?: string,
    request?: EconomyCommandRequest,
    sourceId?: string,
  ): EconomyResult | Promise<EconomyResult>;
  /**
   * Reverse a completed auction sale. Seller returns the payout, buyer
   * receives the original price, and the destroyed fee is restored.
   */
  refundWithFee(
    sellerPlayerId: string,
    buyerPlayerId: string,
    price: number,
    fee: number,
    pairId?: string,
    request?: EconomyCommandRequest,
    sourceId?: string,
  ): EconomyResult | Promise<EconomyResult>;
  setBalance(
    playerId: string,
    amount: number,
    reason: string,
    request?: EconomyCommandRequest,
  ): EconomyResult | Promise<EconomyResult>;
  resetBalance(playerId: string, reason: string, request?: EconomyCommandRequest): EconomyResult | Promise<EconomyResult>;
  rewardBlockBreak(
    playerId: string,
    blockId: number,
    options?: BlockBreakRewardOptions,
    sourceId?: string,
  ): EconomyResult | Promise<EconomyResult>;
  rewardMobKill(playerId: string, kind: string, economyInstanceId: string): EconomyResult | Promise<EconomyResult>;
  rewardPlayerKill(killerId: string, victimId: string, deathEventId: string): EconomyResult | Promise<EconomyResult>;
  recordPvpKill(killerId: string, victimId: string, deathId: string): { ok: boolean; kills: number; error?: string };
  getTransactionHistory(playerId: string, limit?: number): EconomyTransaction[] | Promise<EconomyTransaction[]>;
  getTopBalances(limit?: number): EconomyTopEntry[] | Promise<EconomyTopEntry[]>;
  rankPlayers(metric: 'money' | 'kills'): Array<{
    readonly playerId: string;
    readonly name: string;
    readonly balance: number;
    readonly kills: number;
    readonly rank: number;
  }>;
  markPlacedBlock(x: number, y: number, z: number): void;
  isPlacedBlock(x: number, y: number, z: number): boolean;
  clearPlacedBlock(x: number, y: number, z: number): void;
  clearPlacedCells(cells: readonly { x: number; y: number; z: number }[]): void;
  persistPlaced(force?: boolean): void;
  load(): void;
  persist(): void;
  preparePlayer?(playerId: string, displayName: string): Promise<void>;
  warm?(playerIds: readonly string[]): Promise<void>;
  track?(work: Promise<unknown>): void;
  idle?(): Promise<void>;
  shutdown?(): Promise<void>;
  /** Test hook. Counts writes of currency JSON. Not used for authority. */
  noteJsonCurrencyWrite?(name: string): void;
}

export function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return Boolean(value) && typeof (value as Promise<T>).then === 'function';
}

export function thenResult<T, R>(
  value: T | Promise<T>,
  map: (value: T) => R | Promise<R>,
): R | Promise<R> {
  if (isPromise(value)) return value.then(map);
  return map(value);
}
