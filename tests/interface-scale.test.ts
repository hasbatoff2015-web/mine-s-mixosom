import { describe, expect, it } from 'vitest';
import { HUD_DESKTOP_SCALE_MAX, HUD_HOTBAR_SLOT_SIZE_PX } from '../src/ui/hudStatusLayout';
import { resolveHudScale } from '../src/ui/interfaceScale';

const HOTBAR = 9 * HUD_HOTBAR_SLOT_SIZE_PX + 8 * 2;
const SIDES = (HUD_HOTBAR_SLOT_SIZE_PX + 24) * 2;

describe('interface scale', () => {
  it('keeps the desktop cap and shrinks when the visual viewport gets smaller', () => {
    expect(HUD_DESKTOP_SCALE_MAX).toBe(1.2);
    expect(resolveHudScale(1920, 1080, false)).toBe(1.2);
    expect(resolveHudScale(1280, 720, false)).toBeLessThanOrEqual(1.2);
    const zoomed = resolveHudScale(960, 540, false);
    const cramped = resolveHudScale(640, 360, false);
    expect(zoomed).toBeLessThan(resolveHudScale(1920, 1080, false));
    expect(cramped).toBeLessThan(zoomed);
    expect((HOTBAR + SIDES) * cramped).toBeLessThanOrEqual(640 - 24 + 0.01);
  });

  it('uses the same number for a given viewport, including a coarse pointer', () => {
    expect(resolveHudScale(844, 390, true)).toBe(resolveHudScale(844, 390, true));
    expect(resolveHudScale(844, 390, true)).toBeGreaterThanOrEqual(0.62);
    expect(resolveHudScale(844, 390, true)).toBeLessThanOrEqual(HUD_DESKTOP_SCALE_MAX);
  });
});
