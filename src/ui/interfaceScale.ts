import { HUD_DESKTOP_SCALE_MAX, HUD_HOTBAR_SLOT_SIZE_PX } from './hudStatusLayout';
import { isCoarsePointerMedia } from '../input/pointerLock';
import { viewportMetrics } from './visualViewport';

/** Unscaled hotbar: 9 slots and the 8 gaps of 2px. */
const HOTBAR_TRACK = 9 * HUD_HOTBAR_SLOT_SIZE_PX + 8 * 2;
/** Offhand sits beside the hotbar. Both sides stay clear so the bar stays centered. */
const SIDE_RESERVE = HUD_HOTBAR_SLOT_SIZE_PX + 24;
/** Height budget for hotbar, hearts, hunger, and one notice. */
const VERTICAL_BUDGET = 600;

/**
 * One HUD multiplier for the visual viewport.
 * Browser zoom changes CSS pixels, so this reads the visual viewport and
 * shrinks the whole HUD together instead of letting fixed pixels collide.
 * Touch layout keeps the stylesheet scale: those controls have their own sizes.
 */
export function resolveHudScale(width: number, height: number, coarse = false): number {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const margin = coarse ? 16 : 24;
  const fitWidth = (safeWidth - margin) / (HOTBAR_TRACK + SIDE_RESERVE * 2);
  const fitHeight = safeHeight / VERTICAL_BUDGET;
  const raw = Math.min(fitWidth, fitHeight, HUD_DESKTOP_SCALE_MAX);
  const min = coarse ? 0.62 : 0.55;
  const quantized = Math.round(Math.max(min, raw) * 20) / 20;
  return Math.min(HUD_DESKTOP_SCALE_MAX, Math.max(min, quantized));
}

/** Writes `--hud-scale` on the HUD. A coarse pointer leaves the mobile stylesheet in charge. */
export function applyInterfaceScale(hud: HTMLElement | null): number {
  const size = viewportMetrics();
  const coarse = isCoarsePointerMedia();
  const scale = resolveHudScale(size.width, size.height, coarse);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--ui-scale', scale.toFixed(2));
  }
  if (!hud) return scale;
  if (coarse) hud.style.removeProperty('--hud-scale');
  else hud.style.setProperty('--hud-scale', scale.toFixed(2));
  return scale;
}
