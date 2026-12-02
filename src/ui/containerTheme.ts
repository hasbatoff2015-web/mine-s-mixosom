/** Logical Minecraft Java container metrics (not CSS pixels). */
export const MC_SLOT_PITCH = 18;
export const MC_SLOT_ITEM = 16;
export const MC_CONTAINER_WIDTH = 176;
export const MC_FURNACE_HEIGHT = 166;
export const MC_CRAFTING_HEIGHT = 166;
export const MC_CHEST_HEIGHT = 168;
export const MC_INVENTORY_HEIGHT = 166;
export const MC_CREATIVE_WIDTH = 195;
/** Compact tabs + six-row catalog + controlled hotbar gap; not a forced panel height. */
export const MC_CREATIVE_HEIGHT = 166;
/** Native catalog scrollbar is hidden; 9 slots must fit without a reserved track. */
export const MC_CREATIVE_SCROLL_GUTTER = 0;
export const MC_RECIPE_BOOK_WIDTH = 147;
export const MC_RECIPE_BOOK_GAP = 4;
/** Book toggle lives inside the craft row, not as extra stage width. */
export const MC_BOOK_BUTTON_IN_CRAFT_ROW = true;
export const MC_PLAYER_INV_TOP = 84;
export const MC_ENCHANTING_WIDTH = 256;
export const MC_ENCHANTING_HEIGHT = 304;
export const MC_ENCHANTING_PLAYER_INV_TOP = 201;
export const MC_HOTBAR_GAP = 4;
export const MC_MAX_UI_SCALE = 4;
export const MC_MIN_UI_SCALE = 0.5;
/** Logical px reserved so the close control sits outside the panel, not over tabs. */
export const MC_CLOSE_GUTTER = 20;
export const MC_CRAFT_MENU_WIDTH = 256;
export const MC_CRAFT_MENU_HEIGHT = 166;
/** Matches `.mc-panel` horizontal padding. */
export const MC_CRAFT_PANEL_PAD_X = 7;
export const MC_CRAFT_DETAIL_WIDTH = 88;
export const MC_CRAFT_LAYOUT_GAP = 6;
export const MC_CRAFT_LIST_COLUMNS = 6;

export function craftListInnerWidth(panelWidth = MC_CRAFT_MENU_WIDTH): number {
  return panelWidth - MC_CRAFT_PANEL_PAD_X * 2 - MC_CRAFT_LAYOUT_GAP - MC_CRAFT_DETAIL_WIDTH;
}

export function craftListFitsColumns(
  columns = MC_CRAFT_LIST_COLUMNS,
  slot = MC_SLOT_PITCH,
  panelWidth = MC_CRAFT_MENU_WIDTH,
): boolean {
  return columns * slot <= craftListInnerWidth(panelWidth);
}

/**
 * Cursor stack follows the pointer. Touch sits up and to the right so the
 * finger does not cover the item. Mouse stays on the pointer.
 */
export function cursorStackClientPosition(
  clientX: number,
  clientY: number,
  pointerType: string,
): { readonly left: number; readonly top: number } {
  if (pointerType === 'touch' || pointerType === 'pen') {
    return { left: clientX + 18, top: clientY - 36 };
  }
  return { left: clientX, top: clientY };
}

/** Minimum touch target for the outside close control. */
export const MC_CLOSE_HIT_MIN_PX = 44;
export const MC_CLOSE_LOGICAL_SIZE = 20;
export const MC_STAGE_GAP = 4;

export function containerUiScaleWithClose(
  viewportWidth: number,
  viewportHeight: number,
  logicalWidth: number,
  logicalHeight: number,
): number {
  let scale = containerUiScale(viewportWidth, viewportHeight, logicalWidth + MC_CLOSE_GUTTER, logicalHeight);
  const availableW = Math.max(160, viewportWidth - 24);
  while (scale > MC_MIN_UI_SCALE) {
    const closeWidth = Math.max(MC_CLOSE_HIT_MIN_PX, MC_CLOSE_LOGICAL_SIZE * scale);
    const occupiedWidth = logicalWidth * scale + MC_STAGE_GAP * scale + closeWidth;
    if (occupiedWidth <= availableW) break;
    scale = Math.max(MC_MIN_UI_SCALE, scale - 0.5);
  }
  return scale;
}

export function containerUiScale(
  viewportWidth: number,
  viewportHeight: number,
  logicalWidth: number,
  logicalHeight: number,
): number {
  const pad = 24;
  const availableW = Math.max(160, viewportWidth - pad);
  const availableH = Math.max(140, viewportHeight - pad);
  const raw = Math.min(availableW / logicalWidth, availableH / logicalHeight, MC_MAX_UI_SCALE);
  const quantized = Math.max(MC_MIN_UI_SCALE, Math.floor(raw * 2) / 2);
  return Math.min(MC_MAX_UI_SCALE, Math.max(MC_MIN_UI_SCALE, quantized));
}

/** In-game social menu: compact dark panel, not a fullscreen overlay. */
export const MC_MENU_WIDTH = 248;
export const MC_MENU_DONATE_WIDTH = 440;
export const MC_MENU_ROOT_HEIGHT = 300;
export const MC_MENU_MAX_SCALE = 3;

/**
 * Donate is 440 logical px on a wide viewport. A narrow viewport uses a width
 * that still fits at scale 1, and the panel scrolls instead of dropping to 0.5.
 */
export function menuLogicalWidth(screen: string, viewportWidth = Number.POSITIVE_INFINITY): number {
  if (screen === 'donate' || screen.startsWith('donate-')) {
    if (!Number.isFinite(viewportWidth)) return MC_MENU_DONATE_WIDTH;
    const available = Math.max(160, viewportWidth - 24);
    return Math.min(MC_MENU_DONATE_WIDTH, available);
  }
  return MC_MENU_WIDTH;
}

export function menuLogicalHeight(screen: string): number {
  if (screen === 'root') return MC_MENU_ROOT_HEIGHT;
  if (screen === 'friends' || screen === 'friend-delete-confirm' || screen === 'friend-chat' || screen === 'dm-review') return 268;
  if (screen === 'friends-invites') return 340;
  if (screen === 'homes' || screen === 'home-delete-confirm') return 236;
  if (screen === 'claims' || screen === 'claim-settings' || screen === 'claim-delete-confirm') return 248;
  if (screen === 'trade') return 268;
  if (screen === 'auction-history') return 248;
  if (screen === 'rating') return 292;
  if (screen === 'duels') return 292;
  if (screen === 'donate' || screen.startsWith('donate-')) return 360;
  return 216;
}

export function menuUiScale(
  viewportWidth: number,
  viewportHeight: number,
  logicalWidth: number,
  logicalHeight: number,
): number {
  const pad = 24;
  const availableW = Math.max(160, viewportWidth - pad);
  const availableH = Math.max(140, viewportHeight - pad);
  const raw = Math.min(availableW / logicalWidth, availableH / logicalHeight, MC_MENU_MAX_SCALE);
  // Below 1 the 7px menu text becomes unreadable. The panel scrolls instead.
  if (raw < 1) return 1;
  const quantized = Math.floor(raw * 2) / 2;
  return Math.min(MC_MENU_MAX_SCALE, Math.max(1, quantized));
}

export function containerStageSize(
  kind: 'inventory' | 'crafting-table' | 'chest' | 'furnace' | 'portal-chest' | 'invsee' | 'invsee-op' | 'enchanting-table' | 'creative' | 'craft',
  recipeBookOpen: boolean,
): { width: number; height: number } {
  if (kind === 'creative') return { width: MC_CREATIVE_WIDTH, height: MC_CREATIVE_HEIGHT };
  if (kind === 'craft') return { width: MC_CRAFT_MENU_WIDTH, height: MC_CRAFT_MENU_HEIGHT };
  if (kind === 'enchanting-table') return { width: MC_ENCHANTING_WIDTH, height: MC_ENCHANTING_HEIGHT };
  const height = kind === 'invsee' || kind === 'invsee-op' ? MC_CHEST_HEIGHT + 72
    : kind === 'chest' || kind === 'portal-chest' ? MC_CHEST_HEIGHT
    : kind === 'furnace' || kind === 'crafting-table' ? MC_FURNACE_HEIGHT
      : MC_INVENTORY_HEIGHT;
  const bookExtra = recipeBookOpen ? MC_RECIPE_BOOK_WIDTH + MC_RECIPE_BOOK_GAP : 0;
  return { width: MC_CONTAINER_WIDTH + bookExtra, height };
}
