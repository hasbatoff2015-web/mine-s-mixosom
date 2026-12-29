import {
  GOLDEN_TOOL_ITEM_IDS,
  REWARDED_TOOL_CLAIM_TTL_MS,
  REWARDED_TOOL_OFFER_ACCEPT_MS,
  REWARDED_TOOL_OFFER_INTERVAL_MS,
  REWARDED_TOOL_RECEIPT_LIMIT,
  isGoldenToolItemId,
  pickGoldenToolItemId,
  type GoldenToolItemId,
} from '../../shared/playerLifecycle';

export type RewardedToolOfferState = 'offered' | 'accepted';

export interface PendingRewardedToolOffer {
  requestId: string;
  itemId: GoldenToolItemId;
  createdAt: number;
  expiresAt: number;
  state: RewardedToolOfferState;
  acceptedAt?: number;
  claimExpiresAt?: number;
}

export interface RewardedToolOfferPlayer {
  connected: boolean;
  afk: boolean;
  gamemode: string;
  survival: { dead: boolean };
  rewardedToolOfferActiveMs: number;
  rewardedToolOfferClockAt: number;
  pendingRewardedToolOffer?: PendingRewardedToolOffer;
  rewardedToolReceipts: Set<string>;
  rewardedToolGrantItems: Map<string, GoldenToolItemId>;
}

export function expirePendingOffer(player: RewardedToolOfferPlayer, now: number): PendingRewardedToolOffer | undefined {
  const pending = player.pendingRewardedToolOffer;
  if (!pending) return undefined;
  if (pending.state === 'offered' && now >= pending.expiresAt) {
    player.pendingRewardedToolOffer = undefined;
    return pending;
  }
  if (pending.state === 'accepted' && pending.claimExpiresAt !== undefined && now >= pending.claimExpiresAt) {
    player.pendingRewardedToolOffer = undefined;
    return pending;
  }
  return undefined;
}

export function canAccumulateRewardedToolTime(player: RewardedToolOfferPlayer): boolean {
  return player.connected
    && !player.afk
    && !player.survival.dead
    && player.gamemode !== 'spectator'
    && player.gamemode !== 'creative';
}

export function accrueRewardedToolOfferTime(player: RewardedToolOfferPlayer, now: number): void {
  if (!Number.isFinite(now)) return;
  if (player.rewardedToolOfferClockAt <= 0) {
    player.rewardedToolOfferClockAt = now;
    return;
  }
  const elapsed = now - player.rewardedToolOfferClockAt;
  player.rewardedToolOfferClockAt = now;
  if (elapsed <= 0) return;
  if (!canAccumulateRewardedToolTime(player)) return;
  if (player.pendingRewardedToolOffer) return;
  player.rewardedToolOfferActiveMs = Math.min(
    REWARDED_TOOL_OFFER_INTERVAL_MS,
    player.rewardedToolOfferActiveMs + elapsed,
  );
}

export function createRewardedToolOffer(
  player: RewardedToolOfferPlayer,
  now: number,
  random: () => number,
  requestId: string,
): PendingRewardedToolOffer | undefined {
  if (player.pendingRewardedToolOffer) return undefined;
  if (player.rewardedToolOfferActiveMs < REWARDED_TOOL_OFFER_INTERVAL_MS) return undefined;
  if (!canAccumulateRewardedToolTime(player)) return undefined;
  const offer: PendingRewardedToolOffer = {
    requestId,
    itemId: pickGoldenToolItemId(random),
    createdAt: now,
    expiresAt: now + REWARDED_TOOL_OFFER_ACCEPT_MS,
    state: 'offered',
  };
  player.pendingRewardedToolOffer = offer;
  player.rewardedToolOfferActiveMs = 0;
  player.rewardedToolOfferClockAt = now;
  return offer;
}

export function rememberRewardedToolReceipt(receipts: Set<string>, requestId: string): void {
  receipts.add(requestId);
  while (receipts.size > REWARDED_TOOL_RECEIPT_LIMIT) {
    const oldest = receipts.values().next().value;
    if (oldest === undefined) break;
    receipts.delete(oldest);
  }
}

export function loadRewardedToolReceipts(
  next: readonly string[] | undefined,
  legacy: readonly string[] | undefined,
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const receipt of [...(legacy ?? []), ...(next ?? [])]) {
    if (typeof receipt !== 'string' || receipt.length < 8 || receipt.length > 80) continue;
    if (seen.has(receipt)) continue;
    seen.add(receipt);
    merged.push(receipt);
  }
  return merged.slice(-REWARDED_TOOL_RECEIPT_LIMIT);
}

export function acceptRewardedToolOffer(
  player: RewardedToolOfferPlayer,
  requestId: string,
  now: number,
): { ok: true; offer: PendingRewardedToolOffer } | { ok: false; reason: string } {
  expirePendingOffer(player, now);
  if (!player.connected) return { ok: false, reason: 'disconnected' };
  const pending = player.pendingRewardedToolOffer;
  if (!pending) return { ok: false, reason: 'missing_offer' };
  if (pending.requestId !== requestId) return { ok: false, reason: 'mismatch' };
  if (player.rewardedToolReceipts.has(requestId)) return { ok: false, reason: 'already_claimed' };
  if (pending.state === 'accepted') {
    if (pending.claimExpiresAt !== undefined && now >= pending.claimExpiresAt) {
      player.pendingRewardedToolOffer = undefined;
      return { ok: false, reason: 'expired' };
    }
    return { ok: true, offer: pending };
  }
  if (pending.state !== 'offered' || now >= pending.expiresAt) return { ok: false, reason: 'expired' };
  pending.state = 'accepted';
  pending.acceptedAt = now;
  pending.claimExpiresAt = now + REWARDED_TOOL_CLAIM_TTL_MS;
  return { ok: true, offer: pending };
}

export function claimRewardedToolOffer(
  player: RewardedToolOfferPlayer,
  requestId: string,
  now: number,
): { ok: true; itemId: GoldenToolItemId; alreadyGranted: boolean } | { ok: false; reason: string } {
  expirePendingOffer(player, now);
  if (!player.connected) return { ok: false, reason: 'disconnected' };
  if (player.rewardedToolReceipts.has(requestId)) {
    const granted = player.rewardedToolGrantItems.get(requestId);
    if (granted && isGoldenToolItemId(granted)) {
      return { ok: true, itemId: granted, alreadyGranted: true };
    }
    return { ok: false, reason: 'already_claimed' };
  }
  const pending = player.pendingRewardedToolOffer;
  if (!pending) return { ok: false, reason: 'missing_offer' };
  if (pending.requestId !== requestId) return { ok: false, reason: 'mismatch' };
  if (pending.state !== 'accepted') return { ok: false, reason: 'not_accepted' };
  if (pending.claimExpiresAt !== undefined && now >= pending.claimExpiresAt) {
    player.pendingRewardedToolOffer = undefined;
    return { ok: false, reason: 'expired' };
  }
  if (!isGoldenToolItemId(pending.itemId) || !(GOLDEN_TOOL_ITEM_IDS as readonly string[]).includes(pending.itemId)) {
    return { ok: false, reason: 'invalid_item' };
  }
  return { ok: true, itemId: pending.itemId, alreadyGranted: false };
}

export function rememberRewardedToolGrant(
  player: RewardedToolOfferPlayer,
  requestId: string,
  itemId: GoldenToolItemId,
): void {
  rememberRewardedToolReceipt(player.rewardedToolReceipts, requestId);
  player.rewardedToolGrantItems.set(requestId, itemId);
  while (player.rewardedToolGrantItems.size > REWARDED_TOOL_RECEIPT_LIMIT) {
    const oldest = player.rewardedToolGrantItems.keys().next().value;
    if (oldest === undefined) break;
    player.rewardedToolGrantItems.delete(oldest);
  }
}

export function cancelRewardedToolOffer(
  player: RewardedToolOfferPlayer,
  requestId: string,
  now: number,
): boolean {
  expirePendingOffer(player, now);
  if (player.rewardedToolReceipts.has(requestId)) return false;
  const pending = player.pendingRewardedToolOffer;
  if (!pending || pending.requestId !== requestId) return false;
  player.pendingRewardedToolOffer = undefined;
  return true;
}
