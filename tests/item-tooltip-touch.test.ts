/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest';
import { attachItemTooltip } from '../src/ui/itemTooltip';

describe('item tooltip on touch', () => {
  it('shows the slot text after a finger tap and keeps the mouse hover path', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const slot = document.createElement('button');
    slot.dataset.itemTooltip = 'Камень';
    slot.textContent = 'slot';
    root.append(slot);
    const handle = attachItemTooltip(root);
    const tip = root.querySelector<HTMLElement>('.mc-item-tooltip');
    expect(tip).not.toBeNull();

    slot.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: 80, clientY: 120 }));
    expect(tip!.classList.contains('is-visible')).toBe(true);
    expect(tip!.textContent).toBe('Камень');

    root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: 80, clientY: 120 }));
    expect(tip!.classList.contains('is-visible')).toBe(false);

    slot.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 40, clientY: 40 }));
    expect(tip!.classList.contains('is-visible')).toBe(true);

    handle.dispose();
    root.remove();
  });
});
