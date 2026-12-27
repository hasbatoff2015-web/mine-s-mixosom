import { DatabaseDisabledError } from '../db/errors';
import type { Database, Queryable } from '../db/types';
import { parseUuid } from '../db/uuid';
import { serverLog } from '../log';
import { ECONOMY_MAX_BALANCE } from '../services/economy';
import { requireDailyRewardSeries } from './dailyReward';
import { EconomyValidationError } from './errors';
import { isMoscowDateKey } from './moscowCalendar';
import { PostgresEconomyRepository } from './postgresRepository';
import type { EconomyRepository } from './repository';
import {
  ECONOMY_HISTORY_DEFAULT_LIMIT,
  ECONOMY_HISTORY_MAX_LIMIT,
  ECONOMY_TIMESTAMP_TEXT,
  type EconomyAccount,
  type EconomyAdjustment,
  type EconomyHistoryPage,
  type EconomyHistoryQuery,
  type EconomyMutation,
  type EconomyOperationView,
  type EconomyReconciliation,
  type EconomySetBalanceInput,
  type EconomySource,
  type EconomyFractionInput,
  type EconomyTransferInput,
  type EconomyTransferWithFeeInput,
  type EconomyRefundWithFeeInput,
  type EconomyWriteInput,
  type EnsureAccountInput,
  type DailyRewardClaimInput,
  type DailyRewardClaimResult,
  type OneTimeRewardClaimInput as StoredOneTimeRewardClaimInput,
  type OneTimeRewardClaimRecord,
} from './types';
import {
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  oneTimeRewardSource,
  parseOneTimeCampaignId,
  requireOneTimeRewardAmount,
  type OneTimeRewardStatus,
} from './oneTimeReward';

const REASON_TEXT = /^[A-Z][A-Z0-9_]{0,63}$/;
const METADATA_LIMIT = 65_536;

/** Ordinary gameplay wallets. `legacy_global` is migration history, not a server mode. */
export const GAMEPLAY_ECONOMY_SCOPES = ['anarchy', 'survival', 'peaceful'] as const;
export type GameplayEconomyScope = (typeof GAMEPLAY_ECONOMY_SCOPES)[number];

export function parseGameplayEconomyScope(value: string): GameplayEconomyScope {
  const scope = value.trim();
  if (scope === 'anarchy' || scope === 'survival' || scope === 'peaceful') return scope;
  throw new EconomyValidationError('economy scope must be anarchy, survival, or peaceful');
}

/**
 * PostgreSQL Megacoin core for one deployment and one gameplay scope.
 * Every read and write stays inside that scope. `legacy_global` is refused
 * so a gameplay server cannot spend balances imported before scopes existed.
 *
 * Pass the `tx` from `IdempotencyService.execute` when a command should commit
 * the request row, the economic operation, and the ledger legs together.
 * Calling these methods without that wrapper still posts exactly one operation
 * per successful call. Source identity stops the same mob death or listing
 * from paying twice inside this scope. The same source id in another scope
 * is a different event. Request identity does not.
 */
export class MegacoinService {
  readonly deploymentId: string;
  readonly economyScope: GameplayEconomyScope;
  private readonly repository: EconomyRepository;

  constructor(
    private readonly database: Database,
    deploymentId: string,
    economyScope: string,
    repository?: EconomyRepository,
  ) {
    const id = deploymentId.trim();
    if (id.length === 0) throw new EconomyValidationError('deployment id is required');
    if (database.deploymentId !== null && database.deploymentId !== id) {
      throw new EconomyValidationError('deployment id does not match the database');
    }
    this.deploymentId = id;
    this.economyScope = parseGameplayEconomyScope(economyScope);
    this.repository = repository ?? new PostgresEconomyRepository(id, this.economyScope);
  }

  async ensureAccount(input: EnsureAccountInput, tx?: Queryable): Promise<EconomyAccount> {
    const parsed = {
      playerId: parsePlayerId(input.playerId),
      displayName: parseDisplayName(input.displayName),
    };
    return this.run(tx, (db) => this.repository.ensureAccount(db, parsed));
  }

  async getAccount(playerId: string, tx?: Queryable): Promise<EconomyAccount | null> {
    const id = parsePlayerId(playerId);
    return this.run(tx, (db) => this.repository.getAccount(db, id));
  }

  /** Does not create an account and does not mint the opening 100. */
  async getBalance(playerId: string, tx?: Queryable): Promise<number | null> {
    const account = await this.getAccount(playerId, tx);
    return account?.balance ?? null;
  }

  async credit(input: EconomyWriteInput, tx?: Queryable): Promise<EconomyMutation> {
    const parsed = parseWrite(input);
    return this.run(tx, (db) => this.repository.credit(db, parsed));
  }

  /**
   * One Moscow day, one source, one ledger leg. The series is chosen inside
   * the same transaction as the insert. A later series does not pay the difference.
   */
  async claimDailyReward(input: DailyRewardClaimInput, tx?: Queryable): Promise<DailyRewardClaimResult> {
    if (!isMoscowDateKey(input.claimDate)) {
      throw new EconomyValidationError('claimDate must be a Moscow calendar date');
    }
    const displayName = input.displayName === undefined ? undefined : safeDisplayName(input.displayName);
    const parsed: DailyRewardClaimInput = {
      playerId: parsePlayerId(input.playerId),
      ...(displayName !== undefined ? { displayName } : {}),
      claimDate: input.claimDate,
      series: requireDailyRewardSeries(input.series),
    };
    const result = await this.run(tx, (db) => this.repository.claimDailyReward(db, parsed));
    if (result.outcome === 'claimed' && result.streakRestarted) {
      serverLog(
        `daily reward streak metadata for ${parsed.playerId} before ${parsed.claimDate} is unusable; paid day 1`,
        'warn',
      );
    }
    return result;
  }

  async getOneTimeRewardStatus(playerId: string, campaignId: string, tx?: Queryable): Promise<OneTimeRewardStatus> {
    const id = parsePlayerId(playerId);
    const campaign = parseOneTimeCampaignId(campaignId);
    const source = oneTimeRewardSource(campaign, id);
    const existing = await this.findBySource(source.type, source.id, tx);
    return existing ? 'claimed' : 'available';
  }

  /**
   * One campaign, one source, one ledger leg. A later amount does not pay
   * the difference. The unique source is the idempotency key, not requestId.
   */
  async claimOneTimeReward(input: StoredOneTimeRewardClaimInput, tx?: Queryable): Promise<OneTimeRewardClaimRecord> {
    const displayName = input.displayName === undefined ? undefined : safeDisplayName(input.displayName);
    const parsed: StoredOneTimeRewardClaimInput = {
      playerId: parsePlayerId(input.playerId),
      ...(displayName !== undefined ? { displayName } : {}),
      campaignId: parseOneTimeCampaignId(input.campaignId),
      amount: requireOneTimeRewardAmount(input.amount),
      reason: parseReason(input.reason || MAX_SUBSCRIPTION_REASON),
    };
    if (parsed.amount !== MAX_SUBSCRIPTION_REWARD_AMOUNT) {
      throw new EconomyValidationError('one-time reward amount is fixed by the campaign');
    }
    return this.run(tx, (db) => this.repository.claimOneTimeReward(db, parsed));
  }

  async getOneTimeRewardWait(playerId: string, campaignId: string, tx?: Queryable): Promise<number | null> {
    const id = parsePlayerId(playerId);
    const campaign = parseOneTimeCampaignId(campaignId);
    return this.run(tx, (db) => this.repository.getOneTimeRewardWait(db, campaign, id));
  }

  async startOneTimeRewardWait(
    playerId: string,
    campaignId: string,
    startedAt: number,
    tx?: Queryable,
  ): Promise<number> {
    const id = parsePlayerId(playerId);
    const campaign = parseOneTimeCampaignId(campaignId);
    if (!Number.isSafeInteger(startedAt) || startedAt < 0) {
      throw new EconomyValidationError('wait start is invalid');
    }
    return this.run(tx, (db) => this.repository.startOneTimeRewardWait(db, campaign, id, startedAt));
  }

  async debit(input: EconomyWriteInput, tx?: Queryable): Promise<EconomyMutation> {
    const parsed = parseWrite(input);
    return this.run(tx, (db) => this.repository.debit(db, parsed));
  }

  async transfer(input: EconomyTransferInput, tx?: Queryable): Promise<EconomyMutation> {
    const fromPlayerId = parsePlayerId(input.fromPlayerId);
    const toPlayerId = parsePlayerId(input.toPlayerId);
    if (fromPlayerId === toPlayerId) throw new EconomyValidationError('transfer requires two players');
    const parsed: EconomyTransferInput = {
      fromPlayerId,
      toPlayerId,
      ...(input.fromDisplayName !== undefined ? { fromDisplayName: parseDisplayName(input.fromDisplayName) } : {}),
      ...(input.toDisplayName !== undefined ? { toDisplayName: parseDisplayName(input.toDisplayName) } : {}),
      amount: parsePositiveAmount(input.amount),
      reason: parseReason(input.reason),
      ...(input.debitReason !== undefined ? { debitReason: parseReason(input.debitReason) } : {}),
      ...(input.creditReason !== undefined ? { creditReason: parseReason(input.creditReason) } : {}),
      ...optionalActor(input.actorId),
      ...optionalSource(input.source),
      ...optionalRequest(input.requestId),
      metadata: parseMetadata(input.metadata),
    };
    return this.run(tx, (db) => this.repository.transfer(db, parsed));
  }

  async transferWithFee(input: EconomyTransferWithFeeInput, tx?: Queryable): Promise<EconomyMutation> {
    const fromPlayerId = parsePlayerId(input.fromPlayerId);
    const toPlayerId = parsePlayerId(input.toPlayerId);
    if (fromPlayerId === toPlayerId) throw new EconomyValidationError('transfer requires two players');
    const price = parsePositiveAmount(input.price);
    const fee = parseFeeAmount(input.fee, price);
    const parsed: EconomyTransferWithFeeInput = {
      fromPlayerId,
      toPlayerId,
      ...(input.fromDisplayName !== undefined ? { fromDisplayName: parseDisplayName(input.fromDisplayName) } : {}),
      ...(input.toDisplayName !== undefined ? { toDisplayName: parseDisplayName(input.toDisplayName) } : {}),
      price,
      fee,
      debitReason: parseReason(input.debitReason),
      creditReason: parseReason(input.creditReason),
      ...optionalActor(input.actorId),
      ...optionalSource(input.source),
      ...optionalRequest(input.requestId),
      metadata: parseMetadata(input.metadata),
    };
    return this.run(tx, (db) => this.repository.transferWithFee(db, parsed));
  }

  async refundWithFee(input: EconomyRefundWithFeeInput, tx?: Queryable): Promise<EconomyMutation> {
    const sellerPlayerId = parsePlayerId(input.sellerPlayerId);
    const buyerPlayerId = parsePlayerId(input.buyerPlayerId);
    if (sellerPlayerId === buyerPlayerId) throw new EconomyValidationError('transfer requires two players');
    const price = parsePositiveAmount(input.price);
    const fee = parseFeeAmount(input.fee, price);
    if (!input.source) throw new EconomyValidationError('auction refund requires the original purchase source');
    const parsed: EconomyRefundWithFeeInput = {
      sellerPlayerId,
      buyerPlayerId,
      ...(input.sellerDisplayName !== undefined ? { sellerDisplayName: parseDisplayName(input.sellerDisplayName) } : {}),
      ...(input.buyerDisplayName !== undefined ? { buyerDisplayName: parseDisplayName(input.buyerDisplayName) } : {}),
      price,
      fee,
      ...optionalActor(input.actorId),
      source: parseSource(input.source),
      ...optionalRequest(input.requestId),
      metadata: parseMetadata(input.metadata),
    };
    return this.run(tx, (db) => this.repository.refundWithFee(db, parsed));
  }

  /**
   * Locks the sender and moves the floored share. Retries of the same source
   * return the original amount. They do not read a newer balance and pay again.
   */
  async transferFraction(input: EconomyFractionInput, tx?: Queryable): Promise<EconomyMutation & { readonly amount: number }> {
    const fromPlayerId = parsePlayerId(input.fromPlayerId);
    const toPlayerId = parsePlayerId(input.toPlayerId);
    if (fromPlayerId === toPlayerId) throw new EconomyValidationError('transfer requires two players');
    if (!Number.isSafeInteger(input.numerator) || input.numerator < 1
      || !Number.isSafeInteger(input.denominator) || input.denominator < 1
      || input.numerator > input.denominator) {
      throw new EconomyValidationError('share must be a positive integer fraction');
    }
    const parsed: EconomyFractionInput = {
      fromPlayerId,
      toPlayerId,
      ...(input.fromDisplayName !== undefined ? { fromDisplayName: parseDisplayName(input.fromDisplayName) } : {}),
      ...(input.toDisplayName !== undefined ? { toDisplayName: parseDisplayName(input.toDisplayName) } : {}),
      numerator: input.numerator,
      denominator: input.denominator,
      reason: parseReason(input.reason),
      ...optionalActor(input.actorId),
      ...optionalSource(input.source),
      ...optionalRequest(input.requestId),
      metadata: parseMetadata(input.metadata),
    };
    return this.run(tx, (db) => this.repository.transferFraction(db, parsed));
  }

  async listTop(limit: number, tx?: Queryable): Promise<readonly EconomyAccount[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new EconomyValidationError('leaderboard limit is outside 1..50');
    }
    return this.run(tx, (db) => this.repository.listTop(db, limit));
  }

  async setBalance(input: EconomySetBalanceInput, tx?: Queryable): Promise<EconomyAdjustment> {
    if (!Number.isSafeInteger(input.balance) || input.balance < 0 || input.balance > ECONOMY_MAX_BALANCE) {
      throw new EconomyValidationError('balance must be an integer from 0 to the maximum');
    }
    const parsed: EconomySetBalanceInput = {
      playerId: parsePlayerId(input.playerId),
      ...(input.displayName !== undefined ? { displayName: parseDisplayName(input.displayName) } : {}),
      balance: input.balance,
      reason: parseReason(input.reason ?? 'ADMIN_SET'),
      ...optionalActor(input.actorId),
      ...optionalSource(input.source),
      ...optionalRequest(input.requestId),
      metadata: parseMetadata(input.metadata),
    };
    return this.run(tx, (db) => this.repository.setBalance(db, parsed));
  }

  async history(query: EconomyHistoryQuery, tx?: Queryable): Promise<EconomyHistoryPage> {
    if (query.before && query.after) throw new EconomyValidationError('history accepts one cursor');
    const parsed: EconomyHistoryQuery = {
      playerId: parsePlayerId(query.playerId),
      limit: parseLimit(query.limit),
      ...(query.before ? { before: parseCursor(query.before.createdAt, query.before.entryId) } : {}),
      ...(query.after ? { after: parseCursor(query.after.createdAt, query.after.entryId) } : {}),
    };
    return this.run(tx, (db) => this.repository.history(db, parsed));
  }

  async getOperation(operationId: string, tx?: Queryable): Promise<EconomyOperationView | null> {
    const id = parseUuid(operationId);
    if (!id) throw new EconomyValidationError('operationId must be a UUID');
    return this.run(tx, (db) => this.repository.getOperation(db, id));
  }

  async consumeSource(source: EconomySource, tx?: Queryable): Promise<{ replayed: boolean }> {
    const parsed = parseSource(source);
    if (!this.repository.consumeSource) throw new EconomyValidationError('source consume is unavailable');
    const consume = this.repository.consumeSource.bind(this.repository);
    return this.run(tx, (db) => consume(db, parsed));
  }

  async findBySource(sourceType: string, sourceId: string, tx?: Queryable): Promise<EconomyOperationView | null> {
    const source = parseSource({ type: sourceType, id: sourceId });
    return this.run(tx, (db) => this.repository.findBySource(db, source.type, source.id));
  }

  async listByRequestId(requestId: string, tx?: Queryable): Promise<readonly EconomyOperationView[]> {
    const id = parseUuid(requestId);
    if (!id) throw new EconomyValidationError('requestId must be a UUID');
    return this.run(tx, (db) => this.repository.listByRequestId(db, id));
  }

  /** Reports whether the ledger sum matches the account. It does not change either. */
  async reconcile(playerId: string, tx?: Queryable): Promise<EconomyReconciliation> {
    const id = parsePlayerId(playerId);
    return this.run(tx, (db) => this.repository.reconcile(db, id));
  }

  private async run<T>(tx: Queryable | undefined, fn: (db: Queryable) => Promise<T>): Promise<T> {
    if (!this.database.enabled) throw new DatabaseDisabledError();
    if (tx) return fn(tx);
    return this.database.transaction(fn);
  }
}

function parseWrite(input: EconomyWriteInput): EconomyWriteInput {
  return {
    playerId: parsePlayerId(input.playerId),
    ...(input.displayName !== undefined ? { displayName: parseDisplayName(input.displayName) } : {}),
    amount: parsePositiveAmount(input.amount),
    reason: parseReason(input.reason),
    ...optionalActor(input.actorId),
    ...optionalSource(input.source),
    ...optionalRequest(input.requestId),
    metadata: parseMetadata(input.metadata),
  };
}

function parsePlayerId(value: unknown): string {
  return requireToken(value, 'playerId', 128);
}

function parseDisplayName(value: unknown): string {
  return requireToken(value, 'displayName', 64);
}

/** A bad nickname must not block a reward for an account that already exists. */
function safeDisplayName(value: unknown): string | undefined {
  try {
    return parseDisplayName(value);
  } catch {
    return undefined;
  }
}

function parsePositiveAmount(value: unknown): number {
  if (!Number.isSafeInteger(value) || typeof value !== 'number' || value < 1 || value > ECONOMY_MAX_BALANCE) {
    throw new EconomyValidationError('amount must be a positive integer within the balance maximum');
  }
  return value;
}

function parseFeeAmount(value: unknown, price: number): number {
  if (!Number.isSafeInteger(value) || typeof value !== 'number' || value < 0 || value >= price) {
    throw new EconomyValidationError('fee must be an integer from 0 to price - 1');
  }
  return value;
}

function parseReason(value: unknown): EconomyWriteInput['reason'] {
  if (typeof value !== 'string' || !REASON_TEXT.test(value) || value === 'INITIAL') {
    throw new EconomyValidationError('reason must be an uppercase token');
  }
  return value;
}

function parseLimit(value: number | undefined): number {
  if (value === undefined) return ECONOMY_HISTORY_DEFAULT_LIMIT;
  if (!Number.isSafeInteger(value) || value < 1 || value > ECONOMY_HISTORY_MAX_LIMIT) {
    throw new EconomyValidationError('history limit is outside 1..100');
  }
  return value;
}

function parseCursor(createdAt: string, entryId: string): { createdAt: string; entryId: string } {
  const id = parseUuid(entryId);
  if (!id) throw new EconomyValidationError('history cursor entryId must be a UUID');
  if (!ECONOMY_TIMESTAMP_TEXT.test(createdAt) || Number.isNaN(Date.parse(createdAt))) {
    throw new EconomyValidationError('history cursor createdAt is invalid');
  }
  return { createdAt, entryId: id };
}

function optionalActor(value: string | undefined): { actorId: string } | Record<string, never> {
  if (value === undefined) return {};
  return { actorId: requireToken(value, 'actorId', 128) };
}

function optionalRequest(value: string | undefined): { requestId: string } | Record<string, never> {
  if (value === undefined) return {};
  const id = parseUuid(value);
  if (!id) throw new EconomyValidationError('requestId must be a UUID');
  return { requestId: id };
}

function optionalSource(value: EconomySource | undefined): { source: EconomySource } | Record<string, never> {
  if (value === undefined) return {};
  return { source: parseSource(value) };
}

function parseSource(value: EconomySource): EconomySource {
  return {
    type: requireToken(value?.type, 'sourceType', 64),
    id: requireToken(value?.id, 'sourceId', 256),
  };
}

function parseMetadata(value: Readonly<Record<string, unknown>> | undefined): Record<string, unknown> {
  if (value === undefined) return {};
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new EconomyValidationError('metadata must be an object');
  }
  let encoded: string;
  try {
    encoded = JSON.stringify(value);
  } catch {
    throw new EconomyValidationError('metadata is not JSON');
  }
  if (!encoded.startsWith('{') || encoded.length > METADATA_LIMIT) {
    throw new EconomyValidationError('metadata must be an object');
  }
  return value as Record<string, unknown>;
}

function requireToken(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw new EconomyValidationError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max) throw new EconomyValidationError(`${field} length is invalid`);
  return trimmed;
}
