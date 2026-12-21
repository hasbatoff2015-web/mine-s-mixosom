import { HUD_CLUSTER_SCALE, HUD_DESKTOP_SCALE_MAX, HUD_HOTBAR_SLOT_SIZE_PX, HUD_PLAY_INFO_SCALE } from './hudStatusLayout';
import { isCoarsePointerMedia } from '../input/pointerLock';
import { usesTouchWindowScale } from './containerTheme';
import { viewportMetrics } from './visualViewport';

/**
 * Base multiplier for compensated lengths. Fixed touch targets and the fluid
 * main menu have separate constraints. 1 preserves the authored size at 100% zoom.
 */
export const UI_BASE_SCALE = 1;

/** Steps Chrome and Yandex Browser actually offer. */
export const BROWSER_ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

/** OS and display scales. Browser zoom is not one of these. */
const DISPLAY_SCALES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 4];

const HOTBAR_TRACK = 9 * HUD_HOTBAR_SLOT_SIZE_PX + 8 * 2;
const SIDE_RESERVE = HUD_HOTBAR_SLOT_SIZE_PX + 24;
const VERTICAL_BUDGET = 600;

export interface ZoomSample {
  readonly devicePixelRatio: number;
  readonly innerWidth: number;
  readonly outerWidth: number;
  readonly embedded?: boolean;
}

export interface InterfaceField {
  readonly browserZoom: number;
  readonly coarse: boolean;
  readonly touchWindows: boolean;
  /** CSS pixels of the visual viewport, after browser zoom. */
  readonly cssWidth: number;
  readonly cssHeight: number;
  /** Same physical field measured as CSS pixels at 100% browser zoom. */
  readonly fieldWidth: number;
  readonly fieldHeight: number;
  /** Multiply a length that was authored in 100%-zoom CSS pixels. */
  readonly cssComp: number;
}

/**
 * Browser page zoom relative to 100%.
 * `devicePixelRatio` also contains the display and Windows scale, so it is not
 * used as the zoom. The window frame is in zoom-stable DIPs and the layout
 * width is in zoomed CSS pixels; their ratio snaps to a real browser step.
 * An iframe can expose the host window width. Its ratio to the game width
 * measures the embed layout and cannot identify page zoom.
 */
export function readBrowserZoom(sample: ZoomSample): number {
  if (sample.embedded) return 1;
  const dpr = sample.devicePixelRatio > 0 && Number.isFinite(sample.devicePixelRatio) ? sample.devicePixelRatio : 1;
  const inner = sample.innerWidth > 0 && Number.isFinite(sample.innerWidth) ? sample.innerWidth : 0;
  const outer = sample.outerWidth > 0 && Number.isFinite(sample.outerWidth) ? sample.outerWidth : 0;
  if (inner <= 0 || outer <= 0 || Math.abs(outer - inner) < 8) return 1;
  let bestZoom: number = 1;
  let bestScore = Infinity;
  for (const zoom of BROWSER_ZOOM_STEPS) {
    const frame = outer - inner * zoom;
    // A real browser zoom leaves about one window border between outer and inner*zoom.
    // Device-mode viewports leave a much larger gap, so they must not look like zoom.
    const framePenalty = frame < -8 || frame > 80 ? 1000 + Math.abs(frame) : Math.abs(frame - 28);
    const displayPenalty = displayDistance(dpr / zoom) * 200;
    const ratioPenalty = Math.abs(outer / inner - zoom) * 30;
    const score = framePenalty + displayPenalty + ratioPenalty;
    const closerToReference = Math.abs(score - bestScore) <= 1e-6 && Math.abs(zoom - 1) < Math.abs(bestZoom - 1);
    if (score < bestScore - 1e-6 || closerToReference) {
      bestScore = score;
      bestZoom = zoom;
    }
  }
  return bestScore > 400 ? 1 : bestZoom;
}

function displayDistance(base: number): number {
  let best = Math.abs(base - 1);
  for (const scale of DISPLAY_SCALES) best = Math.min(best, Math.abs(base - scale));
  return best;
}

export function interfaceField(cssWidth: number, cssHeight: number, browserZoom: number, coarse = false): InterfaceField {
  const zoom = browserZoom > 0 && Number.isFinite(browserZoom) ? browserZoom : 1;
  return {
    browserZoom: zoom,
    coarse,
    touchWindows: usesTouchWindowScale(coarse, cssWidth * zoom, cssHeight * zoom),
    cssWidth,
    cssHeight,
    fieldWidth: cssWidth * zoom,
    fieldHeight: cssHeight * zoom,
    cssComp: UI_BASE_SCALE / zoom,
  };
}

/**
 * HUD multiplier for the unzoomed field. 1.2 is the desktop cap used at 100% zoom.
 * Pass the field size, not the zoomed CSS viewport.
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

/** CSS `--hud-scale`. At zoom 1 this is `resolveHudScale`. Zoom divides it once. */
export function compensatedHudScale(cssWidth: number, cssHeight: number, browserZoom: number, coarse = false): number {
  const field = interfaceField(cssWidth, cssHeight, browserZoom);
  return resolveHudScale(field.fieldWidth, field.fieldHeight, coarse) * field.cssComp;
}

export function readLiveZoomSample(): ZoomSample {
  if (typeof window === 'undefined') return { devicePixelRatio: 1, innerWidth: 1, outerWidth: 0 };
  return {
    devicePixelRatio: window.devicePixelRatio || 1,
    innerWidth: window.innerWidth || 1,
    outerWidth: window.outerWidth || 0,
    embedded: window.self !== window.top,
  };
}

export function readLiveInterfaceField(): InterfaceField {
  const css = viewportMetrics();
  return interfaceField(css.width, css.height, readBrowserZoom(readLiveZoomSample()), isCoarsePointerMedia());
}

/** HUD controls can be overridden; window sizing still uses the physical pointer. */
export function applyInterfaceScale(hud: HTMLElement | null = null, field = readLiveInterfaceField(), touchControls = field.coarse): number {
  const { browserZoom: zoom, cssComp: comp } = field;
  const scale = resolveHudScale(field.fieldWidth, field.fieldHeight, touchControls) * comp;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.toggleAttribute('data-touch-controls', touchControls);
    root.toggleAttribute('data-touch-windows', field.touchWindows);
    root.style.setProperty('--ui-browser-zoom', String(zoom));
    root.style.setProperty('--ui-css-comp', comp.toFixed(4));
    root.style.setProperty('--ui-base-scale', String(UI_BASE_SCALE));
    root.style.setProperty('--ui-scale', scale.toFixed(4));
    root.style.setProperty('--hud-cluster', touchControls ? '1' : String(HUD_CLUSTER_SCALE));
    root.style.setProperty('--hud-play-info', touchControls ? '1' : String(HUD_PLAY_INFO_SCALE));
  }
  if (!hud) return scale;
  if (touchControls && zoom === 1) hud.style.removeProperty('--hud-scale');
  else hud.style.setProperty('--hud-scale', scale.toFixed(4));
  return scale;
}
