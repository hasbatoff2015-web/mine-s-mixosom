import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  parseClientMessage,
  parseServerMessage,
  type ServerSubscriptionBonusMessage,
} from '../shared/protocol';
import { SubscriptionBonusClientSession } from '../src/core/subscriptionBonusClient';

const STATUS_ID = '11111111-1111-4111-8111-111111111111';
const CLAIM_ID = '22222222-2222-4222-8222-222222222222';
const RETRY_ID = '33333333-3333-4333-8333-333333333333';
const root = dirname(fileURLToPath(import.meta.url));
const GAME = readFileSync(join(root, '../src/core/Game.ts'), 'utf8');

function serverMessage(
  requestId: string,
  status: 'locked' | 'waiting' | 'available' | 'claimed' | 'unavailable',
  result?: 'claimed' | 'already_claimed' | 'unavailable' | 'error',
) {
  const parsed = parseServerMessage({
    type: 'subscription_bonus',
    requestId,
    status,
    amount: 25,
    serverNow: 5_000,
    remainingMs: status === 'waiting' ? 4_000 : 0,
    ...(result ? { result } : {}),
  });
  if ('error' in parsed || parsed.type !== 'subscription_bonus') {
    throw new Error('error' in parsed ? parsed.error : 'expected subscription_bonus');
  }
  return parsed as ServerSubscriptionBonusMessage;
}

describe('subscription bonus request correlation', () => {
  it('does not let a status response cancel an in-flight claim', () => {
    const session = new SubscriptionBonusClientSession();
    session.begin('status', STATUS_ID);
    session.begin('claim', CLAIM_ID);
    expect(session.card).toBe('claiming');
    expect(session.accept(serverMessage(STATUS_ID, 'available'))).toBe(false);
    expect(session.card).toBe('claiming');
    expect(session.pendingRequestId).toBe(CLAIM_ID);
    expect(session.timeout(CLAIM_ID)).toBe(true);
    expect(session.card).toBe('error');
  });

  it('ignores a stale available status after a successful claim', () => {
    const session = new SubscriptionBonusClientSession();
    session.begin('claim', CLAIM_ID);
    expect(session.accept(serverMessage(CLAIM_ID, 'claimed', 'claimed'))).toBe(true);
    expect(session.card).toBe('claimed');
    expect(session.accept(serverMessage(STATUS_ID, 'available'))).toBe(false);
    expect(session.card).toBe('claimed');
  });

  it('ignores the previous request after a newer status retry', () => {
    const session = new SubscriptionBonusClientSession();
    session.begin('status', STATUS_ID);
    session.begin('status', RETRY_ID);
    expect(session.accept(serverMessage(STATUS_ID, 'available'))).toBe(false);
    expect(session.card).toBe('checking');
    expect(session.pendingRequestId).toBe(RETRY_ID);
    expect(session.accept(serverMessage(RETRY_ID, 'locked'))).toBe(true);
    expect(session.card).toBe('locked');
  });

  it('ignores a late claim response after timeout', () => {
    const session = new SubscriptionBonusClientSession();
    session.begin('claim', CLAIM_ID);
    expect(session.timeout(CLAIM_ID)).toBe(true);
    expect(session.card).toBe('error');
    expect(session.accept(serverMessage(CLAIM_ID, 'claimed', 'claimed'))).toBe(false);
    expect(session.card).toBe('error');
    session.begin('status', RETRY_ID);
    expect(session.accept(serverMessage(RETRY_ID, 'claimed'))).toBe(true);
    expect(session.card).toBe('claimed');
  });

  it('clears the pending request on dispose so a later reply cannot revive the card', () => {
    const session = new SubscriptionBonusClientSession();
    session.begin('claim', CLAIM_ID);
    session.dispose();
    expect(session.pendingRequestId).toBeUndefined();
    expect(session.card).toBe('checking');
    expect(session.accept(serverMessage(CLAIM_ID, 'claimed', 'claimed'))).toBe(false);
    expect(session.card).toBe('checking');
  });

  it('applies a parsed server reply only after the matching client request', () => {
    const client = parseClientMessage({
      type: 'subscription_bonus',
      action: 'claim',
      requestId: CLAIM_ID,
      amount: 5000,
    });
    expect(client).toEqual({ type: 'subscription_bonus', action: 'claim', requestId: CLAIM_ID });
    const session = new SubscriptionBonusClientSession();
    session.begin('claim', CLAIM_ID);
    expect(session.accept(serverMessage(CLAIM_ID, 'claimed', 'claimed'))).toBe(true);
    expect(session.card).toBe('claimed');
  });

  it('does not treat a local countdown as claim eligibility', () => {
    const session = new SubscriptionBonusClientSession();
    session.begin('open', STATUS_ID);
    expect(session.accept(serverMessage(STATUS_ID, 'waiting'), 1_000)).toBe(true);
    expect(session.card).toBe('waiting');
    expect(session.displayRemainingMs(1_000)).toBe(4_000);
    expect(session.displayRemainingMs(5_000)).toBe(0);
    expect(session.card).toBe('waiting');
  });

  it('clears the claim timeout only after the matching response is accepted', () => {
    const handle = GAME.slice(
      GAME.indexOf('private handleSubscriptionBonusMessage'),
      GAME.indexOf('private handlePointerUnlock'),
    );
    expect(handle.indexOf('this.subscriptionBonus.accept(message)')).toBeGreaterThanOrEqual(0);
    expect(handle.indexOf('this.subscriptionBonus.accept(message)')).toBeLessThan(
      handle.indexOf('this.clearSubscriptionBonusTimeout()'),
    );
    expect(GAME).toContain('this.resetSubscriptionBonusSession()');
  });
});
