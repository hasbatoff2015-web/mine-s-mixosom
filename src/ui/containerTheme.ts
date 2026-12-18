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

/** Inventory slot of 18 logical px. 40 CSS px is the finger floor when the width allows. */
export const TOUCH_SLOT_MIN_PX = 40;
/** Backdrop padding on a phone. The window plus its outside close control must fit inside this. */
export const TOUCH_VIEW_PAD = 16;
/** `.mc-stage > .mc-close` draws the control at 22 logical px, and never under 44 CSS px. */
export const TOUCH_CLOSE_LOGICAL = 22;

/** Landscape touch uses one layout. Width and height constrain each panel independently. */
export function usesTouchWindowScale(coarse: boolean, fieldWidth: number, fieldHeight: number): boolean {
  return coarse && fieldHeight > 0 && fieldHeight < fieldWidth;
}

export function touchCloseReserve(scale: number): number {
  return Math.max(MC_CLOSE_HIT_MIN_PX, TOUCH_CLOSE_LOGICAL * scale);
}

/** Panel, the flex gap, and the outside close control. */
export function touchOccupiedWidth(logicalWidth: number, scale: number): number {
  return logicalWidth * scale + MC_STAGE_GAP * scale + touchCloseReserve(scale);
}

/**
 * Wide catalogs shrink their logical width on a phone so a 9-slot row can
 * reach the finger size. The panel then scrolls vertically instead of shrinking.
 */
export function touchPanelLogicalWidth(authored: number, fieldWidth: number): number {
  if (authored <= 200) return authored;
  const available = Math.max(160, fieldWidth - TOUCH_VIEW_PAD);
  const fingerScale = TOUCH_SLOT_MIN_PX / MC_SLOT_PITCH;
  const chrome = MC_STAGE_GAP * fingerScale + touchCloseReserve(fingerScale);
  const widthForFingerSlots = (available - chrome) / fingerScale;
  return Math.max(220, Math.min(authored, widthForFingerSlots));
}

/**
 * Narrow windows fit their height so a fixed grid stays on screen.
 * Wide catalogs keep a finger-sized slot and scroll the rest.
 */
export function touchContainerUiScale(
  viewportWidth: number,
  viewportHeight: number,
  logicalWidth: number,
  logicalHeight: number,
): number {
  const availableW = Math.max(160, viewportWidth - TOUCH_VIEW_PAD);
  const availableH = Math.max(140, viewportHeight - TOUCH_VIEW_PAD);
  const widthFit = availableW / Math.max(1, logicalWidth);
  const heightFit = availableH / Math.max(1, logicalHeight);
  const floor = logicalWidth > 200 ? TOUCH_SLOT_MIN_PX / MC_SLOT_PITCH : 1.6;
  const raw = Math.min(widthFit, Math.max(heightFit, floor), MC_MAX_UI_SCALE);
  let scale = Math.floor(raw * 10) / 10;
  while (scale > MC_MIN_UI_SCALE && touchOccupiedWidth(logicalWidth, scale) > availableW) {
    scale = Math.round((scale - 0.1) * 10) / 10;
  }
  return Math.min(MC_MAX_UI_SCALE, Math.max(MC_MIN_UI_SCALE, scale));
}

/** Phone menus stay readable, and the layout — not a larger scale — fits the short side. */
export const TOUCH_MENU_MAX_SCALE = 2;

/** Same idea for the social menu: do not drop the type below a readable size to satisfy height. */
export function touchMenuUiScale(
  viewportWidth: number,
  _viewportHeight: number,
  logicalWidth: number,
  _logicalHeight: number,
): number {
  const availableW = Math.max(160, viewportWidth - TOUCH_VIEW_PAD);
  const raw = Math.min(availableW / Math.max(1, logicalWidth), TOUCH_MENU_MAX_SCALE);
  if (raw < 1) return 1;
  const quantized = Math.floor(raw * 10) / 10;
  return Math.min(TOUCH_MENU_MAX_SCALE, Math.max(1, quantized));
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
  if (kind === 'craft' || kind === 'crafting-table') return { width: MC_CRAFT_MENU_WIDTH, height: MC_CRAFT_MENU_HEIGHT };
  if (kind === 'enchanting-table') return { width: MC_ENCHANTING_WIDTH, height: MC_ENCHANTING_HEIGHT };
  const height = kind === 'invsee' || kind === 'invsee-op' ? MC_CHEST_HEIGHT + 72
    : kind === 'chest' || kind === 'portal-chest' ? MC_CHEST_HEIGHT
    : kind === 'furnace' ? MC_FURNACE_HEIGHT
      : MC_INVENTORY_HEIGHT;
  const bookExtra = recipeBookOpen ? MC_RECIPE_BOOK_WIDTH + MC_RECIPE_BOOK_GAP : 0;
  return { width: MC_CONTAINER_WIDTH + bookExtra, height };
}
