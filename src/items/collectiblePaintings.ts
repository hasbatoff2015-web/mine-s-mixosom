import { BlockId, type BlockRenderState } from '../blocks/types';

/**
 * Stable design IDs in display order. Creative and `/give` may mint as many copies as an
 * admin needs. Nothing in this module places, respawns, or counts world copies.
 */
export const COLLECTIBLE_PAINTING_IDS = [
  'painting_18_lynx_rabbit',
] as const;

export type CollectiblePaintingItemId = (typeof COLLECTIBLE_PAINTING_IDS)[number];

const ID_SET: ReadonlySet<string> = new Set(COLLECTIBLE_PAINTING_IDS);

export function isCollectiblePaintingItemId(id: string | undefined | null): id is CollectiblePaintingItemId {
  return typeof id === 'string' && ID_SET.has(id);
}

/** Atlas/registry key. Unknown ids return undefined and must never become a URL. */
export function collectiblePaintingTexture(id: string | undefined | null): string | undefined {
  return isCollectiblePaintingItemId(id) ? `painting/collectibles/${id}` : undefined;
}

export function collectiblePaintingTag(id: CollectiblePaintingItemId): string {
  // The tag is the original design number, independent of catalog order.
  return `painting:${id.split('_')[1]}`;
}

export function collectiblePaintingDropItemId(
  block: number,
  state: Pick<BlockRenderState, 'paintingItemId'> | undefined,
): CollectiblePaintingItemId | undefined {
  if (block !== BlockId.CollectiblePainting) return undefined;
  return isCollectiblePaintingItemId(state?.paintingItemId) ? state.paintingItemId : undefined;
}
