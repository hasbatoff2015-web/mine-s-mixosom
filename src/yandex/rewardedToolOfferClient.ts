import { REWARDED_TOOL_OFFER_ACCEPT_MS, isGoldenToolItemId } from '../../shared/playerLifecycle';

export interface RewardedToolOfferView {
  readonly requestId: string;
  readonly itemId: string;
  readonly expiresAt: number;
  readonly serverNow: number;
}

export interface RewardedToolOfferEligibility {
  readonly playing: boolean;
  readonly loading: boolean;
  readonly dead: boolean;
  readonly blocking: boolean;
  readonly adOpen: boolean;
}

/**
 * Client view of one server-issued golden-tool offer.
 * The client never chooses itemId and never starts an ad before accept is confirmed.
 */
export class RewardedToolOfferClient {
  offer?: RewardedToolOfferView;
  acceptedRequestId?: string;
  claimedRequestId?: string;
  hiddenUntilEligible = false;

  receiveOffer(offer: RewardedToolOfferView): boolean {
    if (!isGoldenToolItemId(offer.itemId)) return false;
    if (this.offer && this.offer.requestId !== offer.requestId && this.acceptedRequestId === this.offer.requestId) {
      return false;
    }
    this.offer = offer;
    this.hiddenUntilEligible = false;
    if (this.acceptedRequestId && this.acceptedRequestId !== offer.requestId) {
      this.acceptedRequestId = undefined;
    }
    return true;
  }

  remainingMs(serverNow: number): number {
    if (!this.offer) return 0;
    return Math.max(0, this.offer.expiresAt - serverNow);
  }

  expired(serverNow: number): boolean {
    return Boolean(this.offer) && this.remainingMs(serverNow) <= 0 && this.acceptedRequestId !== this.offer?.requestId;
  }

  canPresent(eligibility: RewardedToolOfferEligibility, serverNow: number): boolean {
    if (!this.offer) return false;
    if (this.acceptedRequestId === this.offer.requestId) return false;
    if (this.expired(serverNow)) return false;
    if (!eligibility.playing || eligibility.loading || eligibility.dead || eligibility.blocking || eligibility.adOpen) {
      this.hiddenUntilEligible = true;
      return false;
    }
    this.hiddenUntilEligible = false;
    return true;
  }

  beginAccept(): string | undefined {
    if (!this.offer || this.acceptedRequestId) return undefined;
    return this.offer.requestId;
  }

  confirmAccept(requestId: string): boolean {
    if (!this.offer || this.offer.requestId !== requestId) return false;
    this.acceptedRequestId = requestId;
    return true;
  }

  noteRewarded(requestId: string): boolean {
    return this.acceptedRequestId === requestId && this.claimedRequestId !== requestId;
  }

  takeClaim(requestId: string): boolean {
    if (!this.noteRewarded(requestId)) return false;
    this.claimedRequestId = requestId;
    return true;
  }

  close(requestId?: string): void {
    if (requestId && this.offer && this.offer.requestId !== requestId) return;
    this.offer = undefined;
    this.hiddenUntilEligible = false;
    if (!requestId || this.acceptedRequestId === requestId) this.acceptedRequestId = undefined;
  }

  countdownLabel(serverNow: number): string {
    const total = Math.ceil(this.remainingMs(serverNow) / 1000);
    const clamped = Math.max(0, Math.min(Math.ceil(REWARDED_TOOL_OFFER_ACCEPT_MS / 1000), total));
    const minutes = Math.floor(clamped / 60);
    const seconds = clamped % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
}
