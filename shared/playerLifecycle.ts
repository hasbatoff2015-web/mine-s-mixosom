/**
 * Shared player-lifecycle timers. One definition for AFK, disconnect grace,
 * combat tag and interstitial cadence. Do not copy these numbers into services.
 */
export const AFK_AFTER_MS = 240_000;
export const AFK_KICK_AFTER_MS = 600_000;
export const DISCONNECT_GRACE_MS = 300_000;
export const COMBAT_TAG_MS = 15_000;
export const INTERSTITIAL_INTERVAL_MS = 600_000;
/** Active-play interval between server-issued golden-tool offers. */
export const REWARDED_TOOL_OFFER_INTERVAL_MS = 600_000;
/** Time to accept a visible offer. Watching an already accepted ad uses the claim TTL. */
export const REWARDED_TOOL_OFFER_ACCEPT_MS = 60_000;
export const AD_CALLBACK_TIMEOUT_MS = 90_000;
/** Client wait for the server accept reply. Local offer expiry cannot cancel during this wait. */
export const REWARDED_TOOL_ACCEPT_WAIT_MS = 5_000;
/** Client wait for a claim reply before retrying the same requestId. */
export const REWARDED_TOOL_CLAIM_WAIT_MS = 5_000;
/** Bounded accept/claim recovery attempts. Does not extend the server TTL. */
export const REWARDED_TOOL_RECOVERY_ATTEMPTS = 2;
/** Accepted rewarded-ad request TTL. Longer than the 90 s SDK callback timeout. */
export const REWARDED_TOOL_CLAIM_TTL_MS = 120_000;
export const REWARDED_TOOL_RECEIPT_LIMIT = 32;
export const PLAYING_FRAME_DELTA_CAP_MS = 250;

/** Same five registered gold tools as `tests/golden-tools.test.ts` `GOLD_TOOLS`. */
export const GOLDEN_TOOL_ITEM_IDS = [
  'golden_pickaxe',
  'golden_axe',
  'golden_shovel',
  'golden_hoe',
  'golden_sword',
] as const;

export type GoldenToolItemId = (typeof GOLDEN_TOOL_ITEM_IDS)[number];

export function isGoldenToolItemId(value: unknown): value is GoldenToolItemId {
  return typeof value === 'string' && (GOLDEN_TOOL_ITEM_IDS as readonly string[]).includes(value);
}

export function pickGoldenToolItemId(random: () => number): GoldenToolItemId {
  const roll = random();
  const unit = Number.isFinite(roll) ? Math.min(0.999999999, Math.max(0, roll)) : 0;
  return GOLDEN_TOOL_ITEM_IDS[Math.floor(unit * GOLDEN_TOOL_ITEM_IDS.length)]!;
}

export const AFK_KICK_MESSAGE = 'Вы были отключены за отсутствие активности.';
export const CONNECTION_LOST_LABEL = 'Потеряна связь';
export const AFK_LABEL = 'AFK';

export type DisconnectReason =
  | 'connection_lost'
  | 'afk'
  | 'shutdown'
  | 'replaced'
  | 'admin';

export function isAfk(lastActivityAt: number, now: number): boolean {
  return now - lastActivityAt >= AFK_AFTER_MS;
}

export function shouldAfkKick(lastActivityAt: number, now: number): boolean {
  return now - lastActivityAt >= AFK_KICK_AFTER_MS;
}
