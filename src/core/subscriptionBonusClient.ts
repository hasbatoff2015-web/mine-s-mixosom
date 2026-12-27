import type {
  ServerSubscriptionBonusMessage,
  SubscriptionBonusAction,
} from '../../shared/protocol';
import type { SubscriptionBonusCardState } from '../ui/GameUI';

export const SUBSCRIPTION_BONUS_TIMEOUT_MS = 8_000;

export function createSubscriptionBonusRequestId(): string {
  return globalThis.crypto.randomUUID();
}

export function subscriptionBonusCardState(
  message: ServerSubscriptionBonusMessage,
): SubscriptionBonusCardState {
  if (message.result === 'claimed' || message.result === 'already_claimed' || message.status === 'claimed') {
    return 'claimed';
  }
  if (message.result === 'unavailable' || message.status === 'unavailable') return 'unavailable';
  if (message.status === 'locked') return 'locked';
  if (message.status === 'waiting') return 'waiting';
  if (message.result === 'error') return 'error';
  if (message.status === 'available') return 'available';
  return 'error';
}

/** Display-only remainder. Eligibility still comes from the next server status. */
export function subscriptionBonusDisplayRemainingMs(
  remainingMs: number,
  receivedAt: number,
  now: number,
): number {
  return Math.max(0, remainingMs - Math.max(0, now - receivedAt));
}

export function subscriptionBonusWaitSeconds(remainingMs: number): number {
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

/**
 * Tracks the one in-flight subscription-bonus request.
 * A response is applied only when its requestId matches the pending request.
 */
export class SubscriptionBonusClientSession {
  card: SubscriptionBonusCardState = 'checking';
  pendingRequestId: string | undefined;
  pendingAction: SubscriptionBonusAction | undefined;
  remainingMs = 0;
  receivedAt = 0;

  begin(
    action: SubscriptionBonusAction,
    requestId: string = createSubscriptionBonusRequestId(),
  ): string {
    this.pendingRequestId = requestId;
    this.pendingAction = action;
    if (action === 'claim') this.card = 'claiming';
    else if (action === 'status') this.card = 'checking';
    return requestId;
  }

  failSend(): void {
    this.clearPending();
    this.card = 'error';
  }

  accept(message: ServerSubscriptionBonusMessage, now: number = Date.now()): boolean {
    if (!this.pendingRequestId || message.requestId !== this.pendingRequestId) return false;
    this.clearPending();
    this.card = subscriptionBonusCardState(message);
    this.remainingMs = message.remainingMs;
    this.receivedAt = now;
    return true;
  }

  timeout(requestId: string): boolean {
    if (this.pendingRequestId !== requestId) return false;
    this.clearPending();
    this.card = 'error';
    return true;
  }

  dispose(): void {
    this.clearPending();
    this.card = 'checking';
    this.remainingMs = 0;
    this.receivedAt = 0;
  }

  displayRemainingMs(now: number = Date.now()): number {
    if (this.card !== 'waiting') return 0;
    return subscriptionBonusDisplayRemainingMs(this.remainingMs, this.receivedAt, now);
  }

  private clearPending(): void {
    this.pendingRequestId = undefined;
    this.pendingAction = undefined;
  }
}
