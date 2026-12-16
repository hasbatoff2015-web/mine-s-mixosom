/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from 'vitest';
import { GameUI } from '../src/ui/GameUI';

const menuActions = {
  singleplayer: () => {},
  online: () => {},
  settings: () => {},
  selectSkin: () => {},
};

describe('menu button click', () => {
  it('plays one interface click for an enabled main-menu or pause button', () => {
    document.body.innerHTML = '';
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    const play = vi.fn();
    ui.setMenuButtonSound(play);

    ui.showMainMenu(menuActions);
    const singleplayer = root.querySelector<HTMLButtonElement>('[data-action="singleplayer"]')!;
    singleplayer.click();
    singleplayer.click();
    expect(play).toHaveBeenCalledTimes(2);

    const disabled = document.createElement('button');
    disabled.disabled = true;
    disabled.textContent = 'Закрыто';
    root.querySelector('.main-menu-screen')!.append(disabled);
    disabled.click();
    expect(play).toHaveBeenCalledTimes(2);

    root.querySelector<HTMLButtonElement>('#hud-pause')!.click();
    expect(play).toHaveBeenCalledTimes(2);

    const window = document.createElement('div');
    window.className = 'modal-backdrop';
    window.innerHTML = '<button type="button" data-ui="close">Закрыть</button><button type="button" class="slot" data-slot="hotbar-0">Предмет</button>';
    root.append(window);
    window.querySelector<HTMLButtonElement>('[data-ui="close"]')!.click();
    expect(play).toHaveBeenCalledTimes(3);
    window.querySelector<HTMLButtonElement>('[data-slot]')!.click();
    expect(play).toHaveBeenCalledTimes(3);

    ui.showPause({ resume: () => {}, settings: () => {}, saveAndQuit: () => {} });
    root.querySelector<HTMLButtonElement>('[data-action="resume"]')!.click();
    expect(play).toHaveBeenCalledTimes(4);

    const resume = root.querySelector<HTMLButtonElement>('[data-action="resume"]')!;
    resume.addEventListener('click', (event) => event.stopPropagation());
    resume.click();
    expect(play).toHaveBeenCalledTimes(5);
  });
});
