/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameUI } from '../src/ui/GameUI';

function mountUi(): { root: HTMLElement; ui: GameUI } {
  const root = document.createElement('div');
  document.body.append(root);
  return { root, ui: new GameUI(root) };
}

function pressEscape(): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

function visibleWikiSections(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-wiki-section]')].filter((section) => !section.hidden);
}

function activeWikiTarget(root: HTMLElement): string | undefined {
  return root.querySelector<HTMLElement>('[data-wiki-target].is-active')?.dataset.wikiTarget;
}

function stubWikiRects(root: HTMLElement, tops: Record<string, number>): void {
  const article = root.querySelector<HTMLElement>('.wiki-article')!;
  article.getBoundingClientRect = () => ({
    top: 0, bottom: 400, left: 0, right: 600, width: 600, height: 400, x: 0, y: 0, toJSON: () => ({}),
  });
  for (const section of article.querySelectorAll<HTMLElement>('[data-wiki-section]')) {
    const top = tops[section.id] ?? 800;
    section.getBoundingClientRect = () => ({
      top, bottom: top + 120, left: 0, right: 600, width: 600, height: 120, x: 0, y: top, toJSON: () => ({}),
    });
  }
}

describe('in-game wiki screens', () => {
  let ui: GameUI | undefined;

  afterEach(() => {
    ui?.enterGame();
    ui = undefined;
    document.body.replaceChildren();
  });

  it('places the wiki button under Controls and opens the full article', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const { root } = mounted;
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

  it('jumps to the remaining section, shows an empty state, and restores the list after clearing search', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const { root } = mounted;
    ui.showWiki(() => undefined);
    const search = root.querySelector<HTMLInputElement>('[data-wiki-search]')!;
    const empty = root.querySelector<HTMLElement>('[data-wiki-empty]')!;

    stubWikiRects(root, { 'wiki-section-1': 0, 'wiki-section-18': 40 });
    search.value = 'дуэл';
    search.dispatchEvent(new Event('input'));
    expect(visibleWikiSections(root).map((section) => section.id)).toEqual(['wiki-section-18']);
    expect(empty.hidden).toBe(true);
    expect(activeWikiTarget(root)).toBe('wiki-section-18');
    expect(root.querySelector<HTMLSelectElement>('[data-wiki-select]')?.selectedOptions[0]?.value).toBe('wiki-section-18');
    expect([...root.querySelectorAll<HTMLElement>('[data-wiki-target]')].filter((item) => !item.hidden)).toHaveLength(1);

    search.value = 'xyz-нет-такого-раздела';
    search.dispatchEvent(new Event('input'));
    expect(visibleWikiSections(root)).toHaveLength(0);
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe('Разделы не найдены');
    expect(root.querySelector('[data-wiki-target].is-active')).toBeNull();

    stubWikiRects(root, {
      'wiki-section-1': -40,
      'wiki-section-2': 80,
      'wiki-section-18': 12,
    });
    search.value = '';
    search.dispatchEvent(new Event('input'));
    expect(visibleWikiSections(root)).toHaveLength(20);
    expect([...root.querySelectorAll<HTMLElement>('[data-wiki-target]')].every((item) => !item.hidden)).toBe(true);
    expect(empty.hidden).toBe(true);
    expect(activeWikiTarget(root)).toBe('wiki-section-18');
  });

  it('ignores hidden wiki sections when updating the active item on scroll', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const { root } = mounted;
    ui.showWiki(() => undefined);
    const article = root.querySelector<HTMLElement>('.wiki-article')!;
    const search = root.querySelector<HTMLInputElement>('[data-wiki-search]')!;

    search.value = 'дуэл';
    search.dispatchEvent(new Event('input'));
    stubWikiRects(root, {
      'wiki-section-18': 80,
      'wiki-section-20': 0,
    });
    article.dispatchEvent(new Event('scroll'));
    expect(visibleWikiSections(root).map((section) => section.id)).toEqual(['wiki-section-18']);
    expect(activeWikiTarget(root)).toBe('wiki-section-18');
    expect(root.querySelector('[data-wiki-target="wiki-section-20"]')?.classList.contains('is-active')).toBe(false);
  });

  it('keeps unapplied settings while visiting the wiki with the back button', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const { root } = mounted;
    const onApply = vi.fn();
    const openSettings = (): void => {
      ui!.showSettings(onApply, () => undefined, () => undefined, () => ui!.showWiki(openSettings));
    };
    openSettings();

    root.querySelector<HTMLInputElement>('input[name="volume"]')!.value = '0.25';
    root.querySelector<HTMLInputElement>('input[name="fov"]')!.value = '92';
    root.querySelector<HTMLInputElement>('input[name="clouds"]')!.checked = false;
    root.querySelector<HTMLSelectElement>('select[name="controlMode"]')!.value = 'touch';
    root.querySelector<HTMLButtonElement>('[data-action="wiki"]')!.click();
    expect(onApply).not.toHaveBeenCalled();
    expect(root.querySelector('.wiki-window')).not.toBeNull();

    root.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    expect(root.querySelector('.settings-window')).not.toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[name="volume"]')?.value).toBe('0.25');
    expect(root.querySelector<HTMLInputElement>('input[name="fov"]')?.value).toBe('92');
    expect(root.querySelector<HTMLInputElement>('input[name="clouds"]')?.checked).toBe(false);
    expect(root.querySelector<HTMLSelectElement>('select[name="controlMode"] option[selected]')?.getAttribute('value')).toBe('touch');
    expect(onApply).not.toHaveBeenCalled();
  });

  it('returns from wiki to settings on Escape, then leaves settings on the next Escape', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const { root } = mounted;
    const onApply = vi.fn();
    const onBack = vi.fn();
    const openSettings = (): void => {
      ui!.showSettings(onApply, () => undefined, onBack, () => ui!.showWiki(openSettings));
    };
    openSettings();
    root.querySelector<HTMLInputElement>('input[name="volume"]')!.value = '0.4';
    root.querySelector<HTMLButtonElement>('[data-action="wiki"]')!.click();
    expect(root.querySelector('.wiki-window')).not.toBeNull();

    pressEscape();
    expect(root.querySelector('.settings-window')).not.toBeNull();
    expect(root.querySelector('.wiki-window')).toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[name="volume"]')?.value).toBe('0.4');
    expect(onBack).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();

    pressEscape();
    expect(onBack).toHaveBeenCalledOnce();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('keeps the pause overlay through wiki and settings Escape, and preserves the draft', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const { root } = mounted;
    const onApply = vi.fn();
    const openPause = vi.fn();
    const openSettings = (): void => {
      ui!.showSettings(onApply, () => undefined, openPause, () => ui!.showWiki(openSettings, true), true);
    };
    openSettings();
    expect(root.querySelector('[data-pause-overlay="world"]')).not.toBeNull();

    root.querySelector<HTMLInputElement>('input[name="sensitivity"]')!.value = '0.0031';
    root.querySelector<HTMLButtonElement>('[data-action="wiki"]')!.click();
    expect(root.querySelector('.wiki-window')).not.toBeNull();
    expect(root.querySelector('[data-pause-overlay="world"]')).not.toBeNull();

    pressEscape();
    expect(root.querySelector('.settings-window')).not.toBeNull();
    expect(root.querySelector('[data-pause-overlay="world"]')).not.toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[name="sensitivity"]')?.value).toBe('0.0031');
    expect(openPause).not.toHaveBeenCalled();

    pressEscape();
    expect(openPause).toHaveBeenCalledOnce();
    expect(onApply).not.toHaveBeenCalled();
  });
});
