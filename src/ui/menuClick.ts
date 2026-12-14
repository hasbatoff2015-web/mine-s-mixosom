/** One enabled button inside the main menu or the Escape pause menu. */
export function menuButtonFromClick(target: EventTarget | null): HTMLButtonElement | null {
  if (!(target instanceof Element)) return null;
  const button = target.closest('button');
  if (!(button instanceof HTMLButtonElement)) return null;
  if (button.disabled || button.getAttribute('aria-disabled') === 'true') return null;
  if (button.hidden) return null;
  if (!button.closest('.menu-screen, .pause-overlay')) return null;
  return button;
}
