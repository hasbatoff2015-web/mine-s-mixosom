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
 * Each requestId has an independent lifecycle: a late reply cannot close a newer offer.
 */
export class RewardedToolOfferClient {
  offer?: RewardedToolOfferView;
  acceptingRequestId?: string;
  acceptedRequestId?: string;
  claimedRequestId?: string;
  claimingRequestId?: string;
  claimHoldReleased = false;
  hiddenUntilEligible = false;

  receiveOffer(offer: RewardedToolOfferView): boolean {
    if (!isGoldenToolItemId(offer.itemId)) return false;
    if (this.offer && this.offer.requestId !== offer.requestId && this.isBusy(this.offer.requestId)) {
      return false;
    }
    this.offer = offer;
    this.hiddenUntilEligible = false;
    if (this.acceptingRequestId && this.acceptingRequestId !== offer.requestId) {
      this.acceptingRequestId = undefined;
    }
    if (this.acceptedRequestId && this.acceptedRequestId !== offer.requestId) {
      this.acceptedRequestId = undefined;
    }
    if (this.claimingRequestId && this.claimingRequestId !== offer.requestId) {
      this.claimingRequestId = undefined;
    }
    return true;
  }

  remainingMs(serverNow: number): number {
    if (!this.offer) return 0;
    return Math.max(0, this.offer.expiresAt - serverNow);
  }

  expired(serverNow: number): boolean {
    if (!this.offer) return false;
    if (this.isBusy(this.offer.requestId)) return false;
    return this.remainingMs(serverNow) <= 0;
  }

  canPresent(eligibility: RewardedToolOfferEligibility, serverNow: number): boolean {
    if (!this.offer) return false;
    if (this.isBusy(this.offer.requestId)) return false;
    if (this.expired(serverNow)) return false;
    if (!eligibility.playing || eligibility.loading || eligibility.dead || eligibility.blocking || eligibility.adOpen) {
      this.hiddenUntilEligible = true;
      return false;
    }
    this.hiddenUntilEligible = false;
    return true;
  }

  beginAccept(): string | undefined {
    if (!this.offer || this.isBusy(this.offer.requestId)) return undefined;
    this.acceptingRequestId = this.offer.requestId;
    return this.offer.requestId;
  }

  confirmAccept(requestId: string): boolean {
    if (!this.offer || this.offer.requestId !== requestId) return false;
    if (this.acceptedRequestId === requestId) {
      this.acceptingRequestId = undefined;
      return true;
    }
    if (this.acceptingRequestId !== requestId) return false;
    this.acceptedRequestId = requestId;
    this.acceptingRequestId = undefined;
    return true;
  }

  resumeAccepted(requestId: string): boolean {
    if (!this.offer || this.offer.requestId !== requestId) return false;
    if (this.claimingRequestId === requestId || this.claimedRequestId === requestId) return false;
    this.acceptedRequestId = requestId;
    this.acceptingRequestId = undefined;
    return true;
  }

  rejectAccept(requestId: string, closeOffer = false): boolean {
    if (this.acceptingRequestId !== requestId) return false;
    this.acceptingRequestId = undefined;
    if (closeOffer) this.close(requestId);
    return true;
  }

  noteRewarded(requestId: string): boolean {
    return this.acceptedRequestId === requestId && this.claimedRequestId !== requestId;
  }

  takeClaim(requestId: string): boolean {
    if (!this.noteRewarded(requestId)) return false;
    this.claimedRequestId = requestId;
    this.claimingRequestId = requestId;
    this.claimHoldReleased = false;
    return true;
  }

  beginClaimRecovery(requestId: string): boolean {
    if (!this.owns(requestId) && this.claimedRequestId !== requestId) return false;
    this.claimingRequestId = requestId;
    return true;
  }

  releaseClaimHold(requestId: string): boolean {
    if (this.claimingRequestId !== requestId && this.claimedRequestId !== requestId) return false;
    this.claimHoldReleased = true;
    return true;
  }

  finishClaim(requestId: string): boolean {
    if (!this.owns(requestId) && this.claimedRequestId !== requestId && this.claimingRequestId !== requestId) {
      return false;
    }
    this.close(requestId);
    return true;
  }

  close(requestId?: string): void {
    if (requestId && !this.owns(requestId) && this.offer?.requestId !== requestId
      && this.claimedRequestId !== requestId && this.claimingRequestId !== requestId) {
      return;
    }
    if (requestId && this.offer && this.offer.requestId !== requestId) return;
    if (!requestId || this.offer?.requestId === requestId) this.offer = undefined;
    this.hiddenUntilEligible = false;
    if (!requestId || this.acceptingRequestId === requestId) this.acceptingRequestId = undefined;
    if (!requestId || this.acceptedRequestId === requestId) this.acceptedRequestId = undefined;
    if (!requestId || this.claimingRequestId === requestId) this.claimingRequestId = undefined;
    if (!requestId || this.claimedRequestId === requestId) this.claimedRequestId = undefined;
    if (!requestId || this.claimingRequestId === undefined) this.claimHoldReleased = false;
  }

  owns(requestId: string): boolean {
    return this.offer?.requestId === requestId
      || this.acceptingRequestId === requestId
      || this.acceptedRequestId === requestId
      || this.claimingRequestId === requestId;
  }

  holdsInterstitial(): boolean {
    if (this.claimingRequestId && this.claimHoldReleased) return false;
    return this.offer !== undefined
      || this.acceptingRequestId !== undefined
      || this.acceptedRequestId !== undefined
      || this.claimingRequestId !== undefined;
  }

  countdownLabel(serverNow: number): string {
    const total = Math.ceil(this.remainingMs(serverNow) / 1000);
    const clamped = Math.max(0, Math.min(Math.ceil(REWARDED_TOOL_OFFER_ACCEPT_MS / 1000), total));
    const minutes = Math.floor(clamped / 60);
    const seconds = clamped % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  private isBusy(requestId: string): boolean {
    return this.acceptingRequestId === requestId
      || this.acceptedRequestId === requestId
      || this.claimingRequestId === requestId;
  }
}
