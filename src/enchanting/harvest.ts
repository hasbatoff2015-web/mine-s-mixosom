import type { ItemStack } from '../inventory/types';

export interface HarvestDelivery {
  readonly magnetism: boolean;
  /** Claim and drop hooks. Null means the drop is forbidden and must not enter the inventory. */
  authorize(stack: ItemStack): ItemStack | null;
  /** Returns the part that did not fit. */
  insert(stack: ItemStack): ItemStack | null;
  spawn(stack: ItemStack): void;
}

/**
 * One pass over a break's drop list. Magnetism fills the inventory first.
 * Each input stack is authorized once, so a resource hook cannot run twice.
 */
export function deliverHarvestStacks(
  stacks: readonly ItemStack[],
  delivery: HarvestDelivery,
): Map<string, number> {
  const produced = new Map<string, number>();
  const note = (itemId: string, count: number): void => {
    if (count <= 0) return;
    produced.set(itemId, (produced.get(itemId) ?? 0) + count);
  };
  for (const stack of stacks) {
    if (stack.count <= 0) continue;
    const allowed = delivery.authorize(stack);
    if (!allowed || allowed.count <= 0) continue;
    if (!delivery.magnetism) {
      delivery.spawn(allowed);
      note(allowed.itemId, allowed.count);
      continue;
    }
    const remainder = delivery.insert(allowed);
    const inserted = allowed.count - (remainder?.count ?? 0);
    note(allowed.itemId, inserted);
    if (remainder && remainder.count > 0) {
      delivery.spawn(remainder);
      note(remainder.itemId, remainder.count);
    }
  }
  return produced;
}
