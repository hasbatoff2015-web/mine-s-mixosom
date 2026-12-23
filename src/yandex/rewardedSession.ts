/**
 * Binds one rewarded view to one request. A late callback cannot complete a
 * different skin or a second grant. Duplicate onRewarded is ignored.
 */
export class RewardedSession {
  readonly requestId: string;
  readonly kind: 'skin' | 'golden_pickaxe';
  readonly skinId?: string;
  rewarded = false;
  closed = false;
  consumed = false;

  constructor(requestId: string, kind: 'skin' | 'golden_pickaxe', skinId?: string) {
    this.requestId = requestId;
    this.kind = kind;
    this.skinId = skinId;
  }

  noteRewarded(): boolean {
    if (this.consumed || this.rewarded) return false;
    this.rewarded = true;
    return true;
  }

  noteClosed(): void {
    this.closed = true;
  }

  takeGrant(): boolean {
    if (!this.rewarded || this.consumed) return false;
    this.consumed = true;
    return true;
  }
}
