const retiredItems = new Set([
  'shield',
  'leather_helmet', 'leather_chestplate', 'leather_leggings', 'leather_boots',
]);

export function isRetiredItem(itemId: unknown): boolean {
  return typeof itemId === 'string' && retiredItems.has(itemId);
}

/** Discard only explicitly retired items. Unknown/corrupt items retain validation. */
export function migrateLegacyStack<T>(stack: T): T | null {
  return stack !== null && typeof stack === 'object' && 'itemId' in stack
    && isRetiredItem(stack.itemId) ? null : stack;
}
