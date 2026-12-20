import { MAX_CHAT_LENGTH } from './config';

export const CHAT_CHANNELS = ['global', 'nearby', 'clan'] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export const CHAT_MESSAGE_STYLES = [
  'announcement',
  'notice',
  'social',
  'clan',
  'boss',
  'event',
  'spawn',
  'reward',
  'duel',
  'presence',
] as const;
export type ChatMessageStyle = (typeof CHAT_MESSAGE_STYLES)[number];

const CHAT_MESSAGE_STYLE_SET = new Set<string>(CHAT_MESSAGE_STYLES);

export function isChatMessageStyle(value: unknown): value is ChatMessageStyle {
  return typeof value === 'string' && CHAT_MESSAGE_STYLE_SET.has(value);
}

/** Personal or world alerts stay visible longer and still show when chat is hidden. */
export const PINNED_CHAT_STYLES = [
  'announcement',
  'notice',
  'social',
  'clan',
  'boss',
  'event',
  'spawn',
  'duel',
] as const satisfies readonly ChatMessageStyle[];

export function isPinnedChatStyle(style: ChatMessageStyle | undefined): boolean {
  return style !== undefined && (PINNED_CHAT_STYLES as readonly string[]).includes(style);
}

export function sanitizeChatMessageStyle(value: unknown): ChatMessageStyle | undefined {
  return isChatMessageStyle(value) ? value : undefined;
}

/** Fallback color when a sender did not set an explicit style. */
export function inferSystemChatStyle(text: string): ChatMessageStyle | undefined {
  if (text.includes('ЛС') || text.includes('друз') || text.includes('обмен') || text.includes('Обмен')) return 'social';
  if (text.includes('клан') || text.includes('Клан')) return 'clan';
  if (text.includes('Титановый мутант') || text.includes('босс')) return 'boss';
  if (text.includes('Сундук события появился')) return 'spawn';
  if (text.includes('Сундук события') || text.includes('сундук события')) return 'event';
  if (text.includes('дуэл') || text.includes('Дуэль')) return 'duel';
  if (
    text.includes('Мегакоин')
    || text.includes('ваш лот')
    || text.includes('Награда за ежедневный')
    || text.includes('начислен VIP')
    || text.includes('начислен PREMIUM')
  ) return 'reward';
  if (text.includes('зашел в игру') || text.includes('вышел из игры')) return 'presence';
  return undefined;
}

/** Keep a rejected line in the open composer when the player has not started a new one. */
export function retainedChatDraft(current: string, submitted: string, chatOpen: boolean): string | undefined {
  if (!chatOpen || current.length > 0 || submitted.length === 0) return undefined;
  return submitted;
}

/** Inclusive 3D radius in blocks for the Nearby chat channel. */
export const NEARBY_CHAT_RADIUS = 20;

/** Max messages kept for each tab's viewable history. */
export const CHAT_TAB_HISTORY_LIMIT = 40;

export const CHAT_NO_CLAN_HINT = 'Вы не состоите в клане.';
export const CHAT_TOO_LONG_ERROR = `Сообщение слишком длинное (максимум ${MAX_CHAT_LENGTH} символов).`;

export function isChatChannel(value: unknown): value is ChatChannel {
  return value === 'global' || value === 'nearby' || value === 'clan';
}

export function nearbyChatDistanceSq(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  return dx * dx + dy * dy + dz * dz;
}

/** Full 3D distance, inclusive of the radius boundary. */
export function isWithinNearbyChatRange(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radius = NEARBY_CHAT_RADIUS,
): boolean {
  return nearbyChatDistanceSq(ax, ay, az, bx, by, bz) <= radius * radius;
}

export function formatPlayerChatLine(from: string, text: string): string {
  return `${from}: ${text}`;
}

export function normalizeOutgoingChatText(raw: string): string {
  return raw.replace(/\s+$/g, '');
}
