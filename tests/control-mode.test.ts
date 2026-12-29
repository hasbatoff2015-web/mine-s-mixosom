/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/input/InputManager';
import { readControlCapabilities, resolveTouchLayout, type ControlCapabilities } from '../src/input/touchLayout';
import { GameUI } from '../src/ui/GameUI';

const none: ControlCapabilities = {
  coarse: false, fine: false, anyFine: false, hover: false, anyHover: false,
};
const touch = { ...none, coarse: true };

describe('control mode', () => {
  it('prefers a mouse over touch capability, independent of window size', () => {
    expect(resolveTouchLayout('auto', none)).toBe(false);
    expect(resolveTouchLayout('auto', { ...none, fine: true })).toBe(false);
    expect(resolveTouchLayout('auto', { ...touch, anyFine: true })).toBe(false);
    expect(resolveTouchLayout('auto', { ...touch, anyHover: true })).toBe(false);
    expect(resolveTouchLayout('auto', { ...touch, hover: true })).toBe(false);
    expect(resolveTouchLayout('auto', touch, true)).toBe(false);
    expect(resolveTouchLayout('auto', touch)).toBe(true);
    expect(resolveTouchLayout('touch', { ...none, fine: true }, true)).toBe(true);
    expect(resolveTouchLayout('desktop', touch)).toBe(false);
  });

  it.each([
    { maxTouchPoints: 10, anyCoarse: false },
    { maxTouchPoints: 0, anyCoarse: true },
    { maxTouchPoints: 10, anyCoarse: true },
  ])('keeps desktop without primary pointer evidence: %o', ({ maxTouchPoints, anyCoarse }) => {
    vi.stubGlobal('navigator', { maxTouchPoints });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: anyCoarse && query === '(any-pointer: coarse)' }));
    const caps = readControlCapabilities();
    expect(resolveTouchLayout('auto', caps)).toBe(false);
    expect(resolveTouchLayout('touch', caps)).toBe(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-touch-controls');
  });

  it('synchronizes the HUD, joystick, pointer lock, and settings across hardware changes', () => {
    const coarse = '(pointer: coarse)';
    const fine = '(any-pointer: fine)';
    const active = new Set([coarse]);
    const media = new Map<string, EventTarget>();
    vi.stubGlobal('matchMedia', (query: string) => {
      if (!media.has(query)) media.set(query, Object.defineProperty(new EventTarget(), 'matches', { get: () => active.has(query) }));
      return media.get(query);
    });
    document.body.innerHTML = '<div id="app"><canvas></canvas><div id="ui-root"></div></div>';
    const canvas = document.querySelector('canvas')!;
    const ui = new GameUI(document.querySelector('#ui-root')!);
    const request = vi.fn();
    canvas.requestPointerLock = request;
    const input = new InputManager(canvas, {
      canCapture: () => true,
      onTouchLayoutChange: touch => ui.setTouchControls(touch),
      toggleInventory: vi.fn(), togglePause: vi.fn(), openChat: vi.fn(), dropItem: vi.fn(), selectHotbar: vi.fn(),
      onPointerLockAcquired: vi.fn(), onPointerLockReleased: vi.fn(), onPointerLockRequestFailed: vi.fn(),
    });
    const root = document.documentElement;
    const physicalLayout = root.hasAttribute('data-touch-windows');
    const check = (touch: boolean) => {
      expect(input.isTouchLayout()).toBe(touch);
      expect(root.hasAttribute('data-touch-controls')).toBe(touch);
      expect(root.hasAttribute('data-touch-windows')).toBe(physicalLayout);
    };
    const choose = (mode: string) => {
      ui.showSettings(settings => input.setControlMode(settings.controlMode), vi.fn(), vi.fn());
      const select = document.querySelector<HTMLSelectElement>('[name=controlMode]')!;
      select.value = mode;
      select.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      ui.enterGame();
    };
    ui.enterGame();
    check(true);
    expect(input.tryRequestPointerLock()).toBe(false);
    const jump = document.querySelector('#touch-actions [data-action=jump]')!;
    jump.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch' }));
    expect(input.movement().jump).toBe(true);
    active.add(fine);
    media.get(fine)!.dispatchEvent(new Event('change'));
    check(false);
    jump.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch' }));
    expect(input.movement().jump).toBe(false);
    expect(input.tryRequestPointerLock()).toBe(true);
    expect(request).toHaveBeenCalledOnce();
    choose('touch');
    check(true);
    expect(input.isLockRequestPending()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    check(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    choose('desktop');
    active.delete(fine);
    media.get(fine)!.dispatchEvent(new Event('change'));
    check(false);
    choose('auto');
    check(true);
    document.querySelector('#chat-input')!.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    check(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    check(false);
    expect(input.movement().forward).toBe(1);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    window.dispatchEvent(new Event('resize'));
    check(false);
    choose('desktop');
    choose('auto');
    check(true);
    const look = document.querySelector('#touch-look-zone')!;
    look.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
    check(false);
    expect(request).toHaveBeenCalledTimes(2);
    input.dispose();
  });
});
