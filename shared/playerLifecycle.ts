/**
 * Shared player-lifecycle timers. One definition for AFK, disconnect grace,
 * combat tag and interstitial cadence. Do not copy these numbers into services.
 */
export const AFK_AFTER_MS = 240_000;
export const AFK_KICK_AFTER_MS = 600_000;
export const DISCONNECT_GRACE_MS = 300_000;
export const COMBAT_TAG_MS = 15_000;
export const INTERSTITIAL_INTERVAL_MS = 600_000;
/**
 * Leftover rewarded-pickaxe prepare window. The live reward is disabled because
 * Yandex `onRewarded` is a client callback, not a signed server receipt.
 */
export const REWARDED_PICKAXE_PREPARE_TTL_MS = 120_000;
/** Rewarded golden pickaxe stays off until a server-verifiable ad receipt exists. */
export const REWARDED_GOLDEN_PICKAXE_ENABLED = false;
export const AD_CALLBACK_TIMEOUT_MS = 90_000;
export const PLAYING_FRAME_DELTA_CAP_MS = 250;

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
