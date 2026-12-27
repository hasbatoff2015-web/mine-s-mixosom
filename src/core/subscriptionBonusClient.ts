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
  if (message.result === 'error') return 'error';
  if (message.status === 'available') return 'available';
  return 'error';
}

/**
 * Tracks the one in-flight subscription-bonus request.
 * A response is applied only when its requestId matches the pending request.
 */
export class SubscriptionBonusClientSession {
  card: SubscriptionBonusCardState = 'checking';
  pendingRequestId: string | undefined;
  pendingAction: SubscriptionBonusAction | undefined;

  begin(
    action: SubscriptionBonusAction,
    requestId: string = createSubscriptionBonusRequestId(),
  ): string {
    this.pendingRequestId = requestId;
    this.pendingAction = action;
    this.card = action === 'claim' ? 'claiming' : 'checking';
    return requestId;
  }

  failSend(): void {
    this.clearPending();
    this.card = 'error';
  }

  accept(message: ServerSubscriptionBonusMessage): boolean {
    if (!this.pendingRequestId || message.requestId !== this.pendingRequestId) return false;
    this.clearPending();
    this.card = subscriptionBonusCardState(message);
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
  }

  private clearPending(): void {
    this.pendingRequestId = undefined;
    this.pendingAction = undefined;
  }
}
