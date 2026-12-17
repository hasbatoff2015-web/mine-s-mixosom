import { describe, expect, it } from 'vitest';
import { HUD_CLUSTER_SCALE, HUD_DESKTOP_SCALE_MAX, HUD_HOTBAR_SLOT_SIZE_PX, HUD_PLAY_INFO_SCALE } from '../src/ui/hudStatusLayout';
import { UI_BASE_SCALE, compensatedHudScale, interfaceField, readBrowserZoom, resolveHudScale } from '../src/ui/interfaceScale';
import { shouldBlockCtrlWheel } from '../src/ui/browserZoom';

const HOTBAR = 9 * HUD_HOTBAR_SLOT_SIZE_PX + 8 * 2;
const SIDES = (HUD_HOTBAR_SLOT_SIZE_PX + 24) * 2;

describe('interface scale', () => {
  it('keeps the desktop cap and shrinks when the visual viewport gets smaller', () => {
    expect(HUD_DESKTOP_SCALE_MAX).toBe(1.2);
    expect(HUD_CLUSTER_SCALE).toBeGreaterThanOrEqual(1.1);
    expect(HUD_CLUSTER_SCALE).toBeLessThanOrEqual(1.15);
    expect(HUD_PLAY_INFO_SCALE).toBe(1.5);
    expect(resolveHudScale(1920, 1080, false)).toBe(1.2);
    expect(resolveHudScale(1280, 720, false)).toBeLessThanOrEqual(1.2);
    const zoomed = resolveHudScale(960, 540, false);
    const cramped = resolveHudScale(640, 360, false);
    expect(zoomed).toBeLessThan(resolveHudScale(1920, 1080, false));
    expect(cramped).toBeLessThan(zoomed);
    expect((HOTBAR + SIDES) * cramped).toBeLessThanOrEqual(640 - 24 + 0.01);
  });

  it('keeps one physical HUD size when only the browser zoom changes', () => {
    expect(UI_BASE_SCALE).toBe(1);
    const reference = compensatedHudScale(1920, 1080, 1);
    expect(reference).toBe(resolveHudScale(1920, 1080, false));
    for (const zoom of [0.67, 0.8, 0.9, 1.1, 1.25, 1.5, 1.75, 2]) {
      const css = compensatedHudScale(1920 / zoom, 1080 / zoom, zoom);
      expect(css * zoom).toBeCloseTo(reference, 5);
    }
    expect(compensatedHudScale(1280, 720, 1)).toBe(resolveHudScale(1280, 720, false));
  });

  it('reads browser zoom without treating display scale as zoom', () => {
    expect(readBrowserZoom({ devicePixelRatio: 0.984375, innerWidth: 1250, outerWidth: 1282 })).toBe(1);
    expect(readBrowserZoom({ devicePixelRatio: 0.7875, innerWidth: 1713, outerWidth: 1402 })).toBe(0.8);
    expect(readBrowserZoom({ devicePixelRatio: 1.23046875, innerWidth: 1000, outerWidth: 1282 })).toBe(1.25);
    expect(readBrowserZoom({ devicePixelRatio: 1.4765625, innerWidth: 834, outerWidth: 1282 })).toBe(1.5);
    expect(readBrowserZoom({ devicePixelRatio: 2, innerWidth: 1440, outerWidth: 1472 })).toBe(1);
    expect(readBrowserZoom({ devicePixelRatio: 1.5, innerWidth: 1280, outerWidth: 1312 })).toBe(1);
    expect(readBrowserZoom({ devicePixelRatio: 3, innerWidth: 640, outerWidth: 1312 })).toBe(2);
    expect(readBrowserZoom({ devicePixelRatio: 2, innerWidth: 960, outerWidth: 0 })).toBe(1);
    expect(readBrowserZoom({ devicePixelRatio: 3, innerWidth: 852, outerWidth: 1402 })).toBe(1);
  });

  it('ignores the host window width in frames even when the ratio matches a zoom step', () => {
    const sample = { devicePixelRatio: 2, innerWidth: 640, outerWidth: 1280 };
    expect(readBrowserZoom(sample)).toBe(2);
    expect(readBrowserZoom({ ...sample, embedded: true })).toBe(1);
    expect(readBrowserZoom({ ...sample, innerWidth: 852, embedded: true })).toBe(1);
  });

  it('selects the window layout from the same field as the fit calculation', () => {
    expect(interfaceField(852, 393, 1, true).touchWindows).toBe(true);
    expect(interfaceField(852, 393, 1.5, true).touchWindows).toBe(true);
    expect(interfaceField(1024, 520, 1, true).touchWindows).toBe(true);
    expect(interfaceField(1024, 521, 1, true).touchWindows).toBe(true);
    expect(interfaceField(852, 393, 1, false).touchWindows).toBe(false);
  });

  it('blocks ctrl+wheel and leaves a normal wheel alone', () => {
    expect(shouldBlockCtrlWheel({ ctrlKey: true })).toBe(true);
    expect(shouldBlockCtrlWheel({ ctrlKey: false })).toBe(false);
  });

  it('uses the same number for a given viewport, including a coarse pointer', () => {
    expect(resolveHudScale(844, 390, true)).toBe(resolveHudScale(844, 390, true));
    expect(resolveHudScale(844, 390, true)).toBeGreaterThanOrEqual(0.62);
    expect(resolveHudScale(844, 390, true)).toBeLessThanOrEqual(HUD_DESKTOP_SCALE_MAX);
  });
});
