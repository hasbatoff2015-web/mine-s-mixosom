/**
 * One fixed MAX subscription campaign. The id stays `max-subscription-250-v1`
 * so players who already received the earlier payout keep their claim marker.
 * The server is the authority for the amount. The client uses it only to draw the card.
 */
export const MAX_SUBSCRIPTION_CAMPAIGN_ID = 'max-subscription-250-v1';
export const MAX_SUBSCRIPTION_REWARD_AMOUNT = 25;
/** Server-side wait after the player records an Open MAX action. Client clocks are ignored. */
export const MAX_SUBSCRIPTION_WAIT_MS = 10_000;
export const MAX_SUBSCRIPTION_MARKETING_TITLE = 'Бонус за подписку';
export const MAX_SUBSCRIPTION_SOURCE_TYPE = 'MAX_SUBSCRIPTION_BONUS';
export const MAX_SUBSCRIPTION_REASON = 'MAX_SUBSCRIPTION_BONUS';

export const MAX_SUBSCRIPTION_CLAIM_KEY_MAX = 256;

export function maxSubscriptionSourceId(
  campaignId: string,
  playerId: string,
): string {
  return `${campaignId}:${playerId}`;
}

export function isMaxSubscriptionCampaignId(value: string): boolean {
  return value === MAX_SUBSCRIPTION_CAMPAIGN_ID;
}

/**
 * Public channel URL. Empty, non-HTTPS, credentialed, or non-max.ru values are rejected.
 * The game does not invent a fallback address.
 */
export function parseMaxChannelUrl(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 512) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== 'max.ru' && !host.endsWith('.max.ru')) return null;
  return parsed.toString();
}
