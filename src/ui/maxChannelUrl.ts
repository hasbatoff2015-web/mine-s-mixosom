import { parseMaxChannelUrl } from '../../shared/maxSubscriptionBonus';

/** Public MAX channel URL baked by Vite. Missing or invalid values stay unset. */
export function configuredMaxChannelUrl(
  raw: string | undefined = import.meta.env.VITE_MAX_CHANNEL_URL,
): string | null {
  return parseMaxChannelUrl(raw);
}
