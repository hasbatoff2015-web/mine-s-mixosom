const MENU_SURFACE = '.menu-screen, .pause-overlay, .modal-backdrop, .hologram-editor-backdrop';

/**
 * One enabled button in the main menu, the Escape pause menu, or an in-game
 * window. Inventory cells are buttons too, but moving items between them stays quiet.
 */
export function menuButtonFromClick(target: EventTarget | null): HTMLButtonElement | null {
  if (!(target instanceof Element)) return null;
  const button = target.closest('button');
  if (!(button instanceof HTMLButtonElement)) return null;
  if (button.disabled || button.getAttribute('aria-disabled') === 'true') return null;
  if (button.hidden) return null;
  if (button.hasAttribute('data-craft-item') || button.hasAttribute('data-slot') || button.closest('[data-slot]')) return null;
  if (!button.closest(MENU_SURFACE)) return null;
  return button;
}
