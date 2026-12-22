const retiredPaintings = new Set([
  'painting_03_sunset_cat',
  'painting_06_golden_cat',
  'painting_08_smirk',
  'painting_13_gucci_character',
  'painting_17_troll_smile',
  'painting_19_burning_mask',
  'painting_20_tiger_musya',
  'painting_01_villager_hmm',
  'painting_02_night_guardian',
  'painting_04_grass_cat',
  'painting_05_dark_steve',
  'painting_07_sunny_bee',
  'painting_09_rainbow_ghast',
  'painting_10_giant_zombie',
  'painting_11_crowd_scream',
  'painting_12_underwater_patrick',
  'painting_14_minecraft_portrait',
  'painting_15_confident_beard',
  'painting_16_grass_steve',
]);

export function isRetiredPainting(id: unknown): boolean {
  return typeof id === 'string' && retiredPaintings.has(id);
}

const retiredItems = new Set([
  'shield', 'brick', ...retiredPaintings,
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
