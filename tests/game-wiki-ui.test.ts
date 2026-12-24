/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameUI } from '../src/ui/GameUI';
import { readFileSync } from 'node:fs';

const GAME = readFileSync('src/core/Game.ts', 'utf8');
const GAME_UI = readFileSync('src/ui/GameUI.ts', 'utf8');
const HARNESS = readFileSync('src/dev/UiQaHarness.ts', 'utf8');
const MAIN = readFileSync('src/main.ts', 'utf8');

describe('in-game wiki screens', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('places the wiki button under Controls and opens the full article', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    const onWiki = vi.fn();
    ui.showSettings(() => undefined, () => undefined, () => undefined, onWiki);

    const actions = [...root.querySelectorAll('.settings-actions .game-button')];
    expect(actions.map((button) => button.querySelector('span')?.textContent)).toEqual(['Управление', 'Вики об игре']);
    expect(root.querySelector('[data-action="wiki"]')?.getAttribute('type')).toBe('button');
    expect(root.textContent).toContain('Правила, режимы и игровые возможности');

    root.querySelector<HTMLButtonElement>('[data-action="wiki"]')!.click();
    expect(onWiki).toHaveBeenCalledOnce();

    ui.showWiki(() => undefined);
    expect(root.querySelector('.wiki-window h1')?.textContent).toBe('Вики MegaCraft');
    expect(root.querySelectorAll('[data-wiki-section]')).toHaveLength(20);
    expect(root.querySelectorAll('[data-wiki-target]')).toHaveLength(20);
    expect(root.querySelector('[data-action="back"]')?.textContent).toBe('Назад к настройкам');
    expect(root.querySelector('.wiki-article table')).not.toBeNull();
  });

  it('keeps unapplied settings while visiting the wiki and does not submit the form', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    const onApply = vi.fn();
    const openSettings = (): void => {
      ui.showSettings(onApply, () => undefined, () => undefined, () => ui.showWiki(openSettings));
    };
    openSettings();

    const volume = root.querySelector<HTMLInputElement>('input[name="volume"]')!;
    volume.value = '0.25';
    root.querySelector<HTMLButtonElement>('[data-action="wiki"]')!.click();
    expect(onApply).not.toHaveBeenCalled();
    expect(root.querySelector('.wiki-window')).not.toBeNull();

    root.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    expect(root.querySelector<HTMLInputElement>('input[name="volume"]')?.value).toBe('0.25');
    expect(onApply).not.toHaveBeenCalled();
  });

  it('filters wiki sections from search and restores them after clearing', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    ui.showWiki(() => undefined);
    const search = root.querySelector<HTMLInputElement>('[data-wiki-search]')!;
    search.value = 'дуэл';
    search.dispatchEvent(new Event('input'));
    const visible = [...root.querySelectorAll<HTMLElement>('[data-wiki-section]')].filter((section) => !section.hidden);
    expect(visible.map((section) => section.id)).toEqual(['wiki-section-18']);
    search.value = '';
    search.dispatchEvent(new Event('input'));
    expect([...root.querySelectorAll<HTMLElement>('[data-wiki-section]')].every((section) => !section.hidden)).toBe(true);
  });

  it('returns from wiki to the same settings overlay used by pause', () => {
    expect(GAME).toContain('this.ui.showWiki(() => this.showSettings(), this.screenBeforeSettings === \'pause\')');
    expect(GAME).toContain('() => this.ui.showWiki(() => this.showSettings(), this.screenBeforeSettings === \'pause\'), this.screenBeforeSettings === \'pause\'');
    expect(GAME_UI).toContain('showWiki(onBack: () => void, overlayWorld = false)');
    expect(GAME_UI).toContain('Назад к настройкам');
    expect(HARNESS).toContain("scene === 'settings' || scene === 'wiki'");
    expect(HARNESS).toContain('ui.showWiki(openSettings)');
    expect(MAIN).toContain("'wiki'");
  });
});
