import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  MAX_SUBSCRIPTION_SOURCE_TYPE,
  isMaxSubscriptionCampaignId,
  maxSubscriptionSourceId,
} from '../../shared/maxSubscriptionBonus';
import { EconomyValidationError } from './errors';

/** Same ceiling as `ECONOMY_MAX_BALANCE`. Kept here so JSON wallets can import this module. */
const ONE_TIME_REWARD_MAX_AMOUNT = 999_999_999;

export {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  MAX_SUBSCRIPTION_SOURCE_TYPE,
  maxSubscriptionSourceId,
};

export type OneTimeRewardStatus = 'available' | 'claimed' | 'unavailable';

export interface OneTimeRewardClaimInput {
  readonly playerId: string;
  readonly campaignId: string;
  readonly amount: number;
  readonly reason: string;
  readonly displayName?: string;
}

export type OneTimeRewardClaimResult =
  | {
    readonly ok: true;
    readonly outcome: 'claimed' | 'already_claimed';
    readonly amount: number;
    readonly balance: number;
  }
  | {
    readonly ok: false;
    readonly reason: 'unavailable' | 'balance_limit' | 'rejected';
  };

export interface OneTimeRewardSource {
  readonly type: string;
  readonly id: string;
}

const CAMPAIGN_ID = /^[a-z0-9-]{1,64}$/;

export function parseOneTimeCampaignId(value: unknown): string {
  if (typeof value !== 'string' || !CAMPAIGN_ID.test(value) || !isMaxSubscriptionCampaignId(value)) {
    throw new EconomyValidationError('campaign id is invalid');
  }
  return value;
}

export function oneTimeRewardSource(campaignId: string, playerId: string): OneTimeRewardSource {
  const id = maxSubscriptionSourceId(campaignId, playerId);
  if (id.length === 0 || id.length > 256) {
    throw new EconomyValidationError('sourceId length is invalid');
  }
  return { type: MAX_SUBSCRIPTION_SOURCE_TYPE, id };
}

export function requireOneTimeRewardAmount(amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > ONE_TIME_REWARD_MAX_AMOUNT) {
    throw new EconomyValidationError('amount must be a positive integer within the balance maximum');
  }
  return amount;
}
