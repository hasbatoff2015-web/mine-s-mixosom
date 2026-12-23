/**
 * Shared player-lifecycle timers. One definition for AFK, disconnect grace,
 * combat tag and interstitial cadence. Do not copy these numbers into services.
 */
export const AFK_AFTER_MS = 240_000;
export const AFK_KICK_AFTER_MS = 600_000;
export const DISCONNECT_GRACE_MS = 300_000;
export const COMBAT_TAG_MS = 15_000;
export const INTERSTITIAL_INTERVAL_MS = 600_000;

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
