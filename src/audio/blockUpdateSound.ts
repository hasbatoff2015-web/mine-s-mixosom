import { BlockId } from '../blocks';

export type NetworkBlockUpdateSound = 'break' | 'place';

/**
 * A lever toggle keeps the same block id and only changes powered state.
 * That update must not play the placement sample; the interaction already
 * plays `redstone.click`.
 */
export function soundForNetworkBlockUpdate(
  previous: BlockId,
  next: BlockId,
): NetworkBlockUpdateSound | undefined {
  if (next === BlockId.Air) return 'break';
  if (previous === BlockId.Lever && next === BlockId.Lever) return undefined;
  return 'place';
}
