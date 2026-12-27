/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest';
import { attachItemTooltip } from '../src/ui/itemTooltip';

async function flushTooltip(): Promise<void> {
  await Promise.resolve();
}

describe('item tooltip on touch', () => {
  it('shows the slot text after a finger tap and keeps the mouse hover path', async () => {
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
    await flushTooltip();
    expect(tip!.classList.contains('is-visible')).toBe(true);
    expect(tip!.textContent).toBe('Камень');

    root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: 80, clientY: 120 }));
    expect(tip!.classList.contains('is-visible')).toBe(false);

    slot.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 40, clientY: 40 }));
    expect(tip!.classList.contains('is-visible')).toBe(true);

    handle.dispose();
    root.remove();
  });

  it('shows description and special hint on mouse hover and finger tap', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const slot = document.createElement('button');
    slot.dataset.itemTooltip = 'Меч последнего удара';
    slot.dataset.itemTooltipDescription = 'Обычное описание';
    slot.dataset.itemTooltipHint = 'Смертельный удар. Спасает только тотем Пекла. Одноразовый.';
    slot.textContent = 'slot';
    root.append(slot);
    const handle = attachItemTooltip(root);
    const tip = root.querySelector<HTMLElement>('.mc-item-tooltip')!;

    slot.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 40, clientY: 40 }));
    expect(tip.classList.contains('is-visible')).toBe(true);
    expect(tip.querySelector('.mc-item-tooltip-description')?.textContent).toBe('Обычное описание');
    expect(tip.querySelector('.mc-item-tooltip-hint')?.textContent).toBe('Смертельный удар. Спасает только тотем Пекла. Одноразовый.');

    root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: 80, clientY: 120 }));
    slot.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: 80, clientY: 120 }));
    await flushTooltip();
    expect(tip.classList.contains('is-visible')).toBe(true);
    expect(tip.querySelector('.mc-item-tooltip-body')?.textContent).toBe('Меч последнего удара');
    expect(tip.querySelector('.mc-item-tooltip-description')?.textContent).toBe('Обычное описание');

    handle.dispose();
    root.remove();
  });

  it('still finds the slot on touch pointerup after the event is retargeted to the root', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const slot = document.createElement('button');
    slot.dataset.itemTooltip = 'Динамит';
    slot.dataset.itemTooltipDescription = 'Радиус взрыва — 4 блока.';
    slot.style.position = 'fixed';
    slot.style.left = '40px';
    slot.style.top = '80px';
    slot.style.width = '48px';
    slot.style.height = '48px';
    slot.textContent = 'slot';
    root.append(slot);
    const handle = attachItemTooltip(root);
    const tip = root.querySelector<HTMLElement>('.mc-item-tooltip')!;
    const original = document.elementFromPoint.bind(document);
    document.elementFromPoint = () => slot;
    try {
      root.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true,
        pointerType: 'touch',
        clientX: 60,
        clientY: 100,
      }));
      await flushTooltip();
      expect(tip.classList.contains('is-visible')).toBe(true);
      expect(tip.querySelector('.mc-item-tooltip-body')?.textContent).toBe('Динамит');
      expect(tip.querySelector('.mc-item-tooltip-description')?.textContent).toBe('Радиус взрыва — 4 блока.');
      root.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        pointerType: 'touch',
        clientX: 60,
        clientY: 100,
      }));
      expect(tip.classList.contains('is-visible')).toBe(true);
      root.dispatchEvent(new PointerEvent('pointerleave', {
        bubbles: true,
        pointerType: 'touch',
        clientX: 60,
        clientY: 100,
      }));
      expect(tip.classList.contains('is-visible')).toBe(true);
    } finally {
      document.elementFromPoint = original;
      handle.dispose();
      root.remove();
    }
  });
});
