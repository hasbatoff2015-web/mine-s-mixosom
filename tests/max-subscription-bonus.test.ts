import { describe, expect, it } from 'vitest';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  parseMaxChannelUrl,
} from '../shared/maxSubscriptionBonus';
import { parseClientMessage, parseServerMessage } from '../shared/protocol';

describe('MAX subscription bonus constants and URL', () => {
  it('keeps one campaign id and a display amount of 250', () => {
    expect(MAX_SUBSCRIPTION_CAMPAIGN_ID).toBe('max-subscription-250-v1');
    expect(MAX_SUBSCRIPTION_REWARD_AMOUNT).toBe(250);
  });

  it('accepts only public HTTPS max.ru channel URLs', () => {
    expect(parseMaxChannelUrl('https://max.ru/megacraft')).toBe('https://max.ru/megacraft');
    expect(parseMaxChannelUrl('https://channel.max.ru/megacraft')).toBe('https://channel.max.ru/megacraft');
    expect(parseMaxChannelUrl('')).toBeNull();
    expect(parseMaxChannelUrl(undefined)).toBeNull();
    expect(parseMaxChannelUrl('http://max.ru/megacraft')).toBeNull();
    expect(parseMaxChannelUrl('https://example.com/megacraft')).toBeNull();
    expect(parseMaxChannelUrl('https://user:pass@max.ru/megacraft')).toBeNull();
    expect(parseMaxChannelUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('subscription_bonus protocol', () => {
  it('accepts status and claim and drops client-supplied payout fields', () => {
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'status' })).toEqual({
      type: 'subscription_bonus',
      action: 'status',
    });
    expect(parseClientMessage({
      type: 'subscription_bonus',
      action: 'claim',
      amount: 9999,
      playerId: 'other',
      campaignId: 'other-campaign',
    })).toEqual({ type: 'subscription_bonus', action: 'claim' });
  });

  it('rejects unknown actions and malformed payloads', () => {
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'open' })).toEqual({
      error: 'subscription_bonus.action invalid',
    });
    expect(parseClientMessage({ type: 'subscription_bonus' })).toEqual({
      error: 'subscription_bonus.action invalid',
    });
    expect(parseServerMessage({ type: 'subscription_bonus', status: 'available', amount: 250 })).toMatchObject({
      type: 'subscription_bonus',
      status: 'available',
      amount: 250,
    });
    expect(parseServerMessage({ type: 'subscription_bonus', status: 'ready', amount: 250 })).toEqual({
      error: 'subscription_bonus.status invalid',
    });
    expect(parseServerMessage({
      type: 'subscription_bonus',
      status: 'claimed',
      result: 'minted',
      amount: 250,
    })).toEqual({ error: 'subscription_bonus.result invalid' });
  });
});
