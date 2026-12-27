/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameUI } from '../src/ui/GameUI';

function mountUi(): { root: HTMLElement; ui: GameUI } {
  const root = document.createElement('div');
  document.body.append(root);
  return { root, ui: new GameUI(root) };
}

describe('pause MAX subscription bonus card', () => {
  let ui: GameUI | undefined;

  afterEach(() => {
    ui?.enterGame();
    ui = undefined;
    document.body.replaceChildren();
  });

  it('hides the card in local pause and keeps spawn', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    ui.showPause({
      resume: () => undefined,
      settings: () => undefined,
      saveAndQuit: () => undefined,
      spawn: () => undefined,
    });
    expect(mounted.root.querySelector('[data-pause-max-bonus]')).toBeNull();
    expect(mounted.root.querySelector('[data-action="spawn"]')).not.toBeNull();
    expect(mounted.root.querySelector('[data-action="resume"]')?.textContent).toBe('Продолжить');
  });

  it('shows the online card after the four pause actions and updates state in place', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const openMax = vi.fn();
    const claim = vi.fn();
    const retry = vi.fn();
    ui.showPause({
      resume: () => undefined,
      settings: () => undefined,
      saveAndQuit: () => undefined,
      subscriptionBonus: {
        maxChannelUrl: 'https://max.ru/channel_megacraft',
        open: openMax,
        claim,
        retry,
      },
    });
    const pause = mounted.root.querySelector('.pause-window')!;
    const actions = pause.querySelector('.pause-actions')!;
    const card = pause.querySelector('[data-pause-max-bonus]')!;
    expect(actions.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.textContent).toContain('Бонус за подписку');
    expect(card.textContent).toContain('Подпишись на канал MegaCraft в MAX и получи 25 Мегакоинов!');
    expect(card.textContent).toContain('+25');
    const open = card.querySelector<HTMLAnchorElement>('[data-max-bonus-open]')!;
    expect(open.tagName).toBe('A');
    expect(open.getAttribute('href')).toBe('https://max.ru/channel_megacraft');
    expect(open.hasAttribute('disabled')).toBe(false);
    expect(open.textContent).toBe('Открыть MAX');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(open.getAttribute('rel')).toBe('noopener noreferrer');
    const claimButton = card.querySelector<HTMLButtonElement>('[data-action="max-bonus-claim"]')!;
    expect(claimButton.textContent).toBe('Забрать 25 монет');
    expect(claimButton.disabled).toBe(true);
    expect(card.textContent).not.toContain('Сначала открой MAX');
    open.click();
    expect(openMax).toHaveBeenCalledOnce();
    claimButton.click();
    expect(claim).not.toHaveBeenCalled();

    ui.setSubscriptionBonusState('locked');
    expect(claimButton.textContent).toBe('Забрать 25 монет');
    expect(claimButton.disabled).toBe(true);
    expect(card.textContent).not.toContain('Сначала открой MAX');
    expect(card.textContent).not.toMatch(/секунд/i);

    ui.setSubscriptionBonusState('waiting');
    expect(claimButton.disabled).toBe(true);
    expect(claimButton.textContent).toBe('Забрать 25 монет');
    expect(card.textContent).not.toContain('Можно получить через');
    expect(card.textContent).not.toContain('Осталось');
    expect(card.textContent).not.toMatch(/\d+\s*секунд/i);
    expect(card.querySelector('[data-max-bonus-status]')?.textContent).toBe('');

    ui.setSubscriptionBonusState('available');
    expect(claimButton.disabled).toBe(false);
    expect(claimButton.textContent).toBe('Забрать 25 монет');
    expect(card.querySelector<HTMLButtonElement>('[data-action="max-bonus-retry"]')!.hidden).toBe(true);
    claimButton.click();
    expect(claim).toHaveBeenCalledOnce();

    ui.setSubscriptionBonusState('claimed');
    expect(card.textContent).toContain('Бонус получен! 25 Мегакоинов уже начислены');
    expect(claimButton.hidden).toBe(true);
    expect((card as HTMLElement).dataset.state).toBe('claimed');
    expect(card.querySelector<HTMLButtonElement>('[data-action="max-bonus-retry"]')!.hidden).toBe(true);

    ui.setSubscriptionBonusState('error');
    const retryButton = card.querySelector<HTMLButtonElement>('[data-action="max-bonus-retry"]')!;
    expect(retryButton.hidden).toBe(false);
    retryButton.click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('does not invent a MAX link and ignores state updates after the pause screen is gone', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    ui.showPause({
      resume: () => undefined,
      settings: () => undefined,
      saveAndQuit: () => undefined,
      subscriptionBonus: {
        maxChannelUrl: null,
        open: () => undefined,
        claim: () => undefined,
        retry: () => undefined,
      },
    });
    expect(mounted.root.querySelector('[data-max-bonus-open]')?.textContent).toBe('Канал недоступен');
    expect(mounted.root.textContent).toContain('Ссылка на канал MAX не настроена.');
    ui.enterGame();
    expect(() => ui!.setSubscriptionBonusState('claimed')).not.toThrow();
    expect(mounted.root.querySelector('[data-pause-max-bonus]')).toBeNull();
  });

  it('keeps the card when pause is shown again after settings', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const bonus = {
      maxChannelUrl: 'https://max.ru/channel_megacraft',
      open: () => undefined,
      claim: () => undefined,
      retry: () => undefined,
    };
    const openPause = (): void => {
      ui!.showPause({
        resume: () => undefined,
        settings: openSettings,
        saveAndQuit: () => undefined,
        subscriptionBonus: bonus,
      });
      ui!.setSubscriptionBonusState('claimed');
    };
    const openSettings = (): void => {
      ui!.showSettings(() => undefined, () => undefined, openPause, () => ui!.showWiki(openSettings, true), true);
    };
    openPause();
    mounted.root.querySelector<HTMLButtonElement>('[data-action="settings"]')!.click();
    mounted.root.querySelector<HTMLButtonElement>('[data-action="wiki"]')!.click();
    mounted.root.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    mounted.root.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    expect(mounted.root.querySelector('[data-pause-max-bonus]')).not.toBeNull();
    expect(mounted.root.querySelector('[data-pause-overlay="world"]')).not.toBeNull();
    expect(mounted.root.textContent).toContain('Бонус получен!');
  });

  it('keeps the claim button disabled with the same label after the pause menu is reopened during wait', () => {
    const mounted = mountUi();
    ui = mounted.ui;
    const bonus = {
      maxChannelUrl: 'https://max.ru/channel_megacraft',
      open: () => undefined,
      claim: () => undefined,
      retry: () => undefined,
    };
    const openPause = (): void => {
      ui!.showPause({
        resume: () => undefined,
        settings: () => undefined,
        saveAndQuit: () => undefined,
        subscriptionBonus: bonus,
      });
      ui!.setSubscriptionBonusState('waiting');
    };
    openPause();
    ui.enterGame();
    openPause();
    const claimButton = mounted.root.querySelector<HTMLButtonElement>('[data-action="max-bonus-claim"]')!;
    expect(claimButton.disabled).toBe(true);
    expect(claimButton.textContent).toBe('Забрать 25 монет');
    expect(mounted.root.textContent).not.toMatch(/\d+\s*секунд/i);
    expect(mounted.root.textContent).not.toContain('Можно получить через');
  });
});
