import { describe, expect, it } from 'vitest';
import { MC_SLOT_PITCH } from '../src/ui/containerTheme';
import {
  touchContainerUiScale,
  touchMenuUiScale,
  touchOccupiedWidth,
  touchPanelLogicalWidth,
  usesTouchWindowScale,
} from '../src/ui/containerTheme';
import { containerUiScale } from '../src/ui/containerTheme';

describe('touch window scale', () => {
  it('keeps a phone catalog large enough to tap and inside the width', () => {
    expect(usesTouchWindowScale(true, 852, 393)).toBe(true);
    expect(usesTouchWindowScale(false, 852, 393)).toBe(false);
    expect(usesTouchWindowScale(true, 1024, 768)).toBe(false);
    expect(usesTouchWindowScale(true, 393, 852)).toBe(false);

    const phones = [
      [852, 393],
      [844, 390],
      [932, 430],
      [800, 360],
      [667, 375],
      [640, 360],
    ] as const;
    for (const [width, height] of phones) {
      const logical = touchPanelLogicalWidth(352, width);
      const scale = touchContainerUiScale(width, height, logical, 292);
      expect(touchOccupiedWidth(logical, scale)).toBeLessThanOrEqual(width - 16 + 0.01);
      expect(MC_SLOT_PITCH * scale).toBeGreaterThanOrEqual(36);
      expect(scale).toBeGreaterThan(containerUiScale(width, height, 352, 292));
    }

    const creative = touchContainerUiScale(852, 393, 195, 166);
    expect(touchOccupiedWidth(195, creative)).toBeLessThanOrEqual(852 - 16 + 0.01);
    expect(MC_SLOT_PITCH * creative).toBeGreaterThanOrEqual(36);
    const inventory = touchContainerUiScale(852, 393, 176, 166);
    expect(touchOccupiedWidth(176, inventory)).toBeLessThanOrEqual(852 - 16 + 0.01);
    expect(166 * inventory).toBeLessThanOrEqual(393 - 16 + 0.01);
    expect(touchMenuUiScale(852, 393, 248, 300)).toBeLessThanOrEqual(2);
    expect(touchMenuUiScale(852, 393, 248, 300)).toBeGreaterThanOrEqual(1.6);
  });

  it('does not change the desktop fit', () => {
    expect(containerUiScale(1920, 1080, 176, 166)).toBeGreaterThanOrEqual(1);
    expect(containerUiScale(2560, 1440, 176, 166)).toBeLessThanOrEqual(4);
    expect(touchPanelLogicalWidth(176, 852)).toBe(176);
  });
});
