import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  MAX_SUBSCRIPTION_WAIT_MS,
  parseMaxChannelUrl,
} from '../shared/maxSubscriptionBonus';
import { parseClientMessage, parseServerMessage } from '../shared/protocol';
import { configuredMaxChannelUrl } from '../src/ui/maxChannelUrl';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';
const OFFICIAL_MAX_CHANNEL_URL = 'https://max.ru/channel_megacraft';
const root = dirname(fileURLToPath(import.meta.url));

describe('MAX subscription bonus constants and URL', () => {
  it('keeps the original campaign id and pays 25', () => {
    expect(MAX_SUBSCRIPTION_CAMPAIGN_ID).toBe('max-subscription-250-v1');
    expect(MAX_SUBSCRIPTION_REWARD_AMOUNT).toBe(25);
    expect(MAX_SUBSCRIPTION_WAIT_MS).toBe(10_000);
  });

  it('accepts only public HTTPS max.ru channel URLs', () => {
    expect(parseMaxChannelUrl('https://max.ru/megacraft')).toBe('https://max.ru/megacraft');
    expect(parseMaxChannelUrl(OFFICIAL_MAX_CHANNEL_URL)).toBe(OFFICIAL_MAX_CHANNEL_URL);
    expect(parseMaxChannelUrl('https://channel.max.ru/megacraft')).toBe('https://channel.max.ru/megacraft');
    expect(parseMaxChannelUrl('')).toBeNull();
    expect(parseMaxChannelUrl(undefined)).toBeNull();
    expect(parseMaxChannelUrl('http://max.ru/megacraft')).toBeNull();
    expect(parseMaxChannelUrl('https://example.com/megacraft')).toBeNull();
    expect(parseMaxChannelUrl('https://user:pass@max.ru/megacraft')).toBeNull();
    expect(parseMaxChannelUrl('javascript:alert(1)')).toBeNull();
  });

  it('reads the official channel from Vite env and does not invent a fallback', () => {
    vi.stubEnv('VITE_MAX_CHANNEL_URL', OFFICIAL_MAX_CHANNEL_URL);
    expect(configuredMaxChannelUrl()).toBe(OFFICIAL_MAX_CHANNEL_URL);
    vi.stubEnv('VITE_MAX_CHANNEL_URL', '');
    expect(configuredMaxChannelUrl()).toBeNull();
    vi.unstubAllEnvs();
  });

  it('bakes the official channel into production and development env files', () => {
    const production = readFileSync(join(root, '../.env.production'), 'utf8');
    const development = readFileSync(join(root, '../.env.development'), 'utf8');
    expect(production).toContain(`VITE_MAX_CHANNEL_URL=${OFFICIAL_MAX_CHANNEL_URL}`);
    expect(production).not.toContain('# VITE_MAX_CHANNEL_URL=');
    expect(development).toContain(`VITE_MAX_CHANNEL_URL=${OFFICIAL_MAX_CHANNEL_URL}`);
  });
});

describe('subscription_bonus protocol', () => {
  it('accepts status, open, and claim and drops client-supplied payout fields', () => {
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'status', requestId: REQUEST_ID })).toEqual({
      type: 'subscription_bonus',
      action: 'status',
      requestId: REQUEST_ID,
    });
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'open', requestId: REQUEST_ID })).toEqual({
      type: 'subscription_bonus',
      action: 'open',
      requestId: REQUEST_ID,
    });
    expect(parseClientMessage({
      type: 'subscription_bonus',
      action: 'claim',
      requestId: REQUEST_ID,
      amount: 9999,
      playerId: 'other',
      campaignId: 'other-campaign',
    })).toEqual({ type: 'subscription_bonus', action: 'claim', requestId: REQUEST_ID });
  });

  it('rejects unknown actions, empty ids, and malformed payloads', () => {
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'subscribe', requestId: REQUEST_ID })).toEqual({
      error: 'subscription_bonus.action invalid',
    });
    expect(parseClientMessage({ type: 'subscription_bonus', requestId: REQUEST_ID })).toEqual({
      error: 'subscription_bonus.action invalid',
    });
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'claim' })).toEqual({
      error: 'subscription_bonus.requestId invalid',
    });
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'claim', requestId: '' })).toEqual({
      error: 'subscription_bonus.requestId invalid',
    });
    expect(parseClientMessage({ type: 'subscription_bonus', action: 'status', requestId: 'not-a-uuid' })).toEqual({
      error: 'subscription_bonus.requestId invalid',
    });
    expect(parseServerMessage({
      type: 'subscription_bonus',
      requestId: REQUEST_ID,
      status: 'available',
      amount: 25,
      serverNow: 1_000,
      remainingMs: 0,
    })).toMatchObject({
      type: 'subscription_bonus',
      requestId: REQUEST_ID,
      status: 'available',
      amount: 25,
      serverNow: 1_000,
      remainingMs: 0,
    });
    expect(parseServerMessage({ type: 'subscription_bonus', status: 'available', amount: 25 })).toEqual({
      error: 'subscription_bonus.requestId invalid',
    });
    expect(parseServerMessage({
      type: 'subscription_bonus',
      requestId: REQUEST_ID,
      status: 'ready',
      amount: 25,
      serverNow: 1_000,
      remainingMs: 0,
    })).toEqual({
      error: 'subscription_bonus.status invalid',
    });
    expect(parseServerMessage({
      type: 'subscription_bonus',
      requestId: REQUEST_ID,
      status: 'claimed',
      result: 'minted',
      amount: 25,
      serverNow: 1_000,
      remainingMs: 0,
    })).toEqual({ error: 'subscription_bonus.result invalid' });
    expect(parseServerMessage({
      type: 'subscription_bonus',
      requestId: REQUEST_ID,
      status: 'waiting',
      amount: 25,
    })).toEqual({ error: 'subscription_bonus.serverNow invalid' });
  });
});

