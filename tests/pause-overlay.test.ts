import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openingPauseMenuPausesSimulation, worldSimulationActive } from '../src/core/gameplayModal';

const root = dirname(fileURLToPath(import.meta.url));
const GAME_UI = readFileSync(join(root, '../src/ui/GameUI.ts'), 'utf8');
const GAME = readFileSync(join(root, '../src/core/Game.ts'), 'utf8');
const STYLE = readFileSync(join(root, '../src/style.css'), 'utf8');
const HARNESS = readFileSync(join(root, '../src/dev/UiQaHarness.ts'), 'utf8');

function cssRule(selector: string): string {
  const start = STYLE.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const end = STYLE.indexOf('\n}', start);
  expect(end, `${selector} end`).toBeGreaterThan(start);
  return STYLE.slice(start, end + 2);
}

describe('in-game pause overlay', () => {
  it('opens pause as a world overlay instead of the main-menu photo screen', () => {
    expect(GAME_UI).toContain('data-pause-overlay="world"');
    expect(GAME_UI).toContain('class="screen pause-overlay"');
    const pauseFn = GAME_UI.slice(GAME_UI.indexOf('showPause('), GAME_UI.indexOf('showSettings('));
    expect(pauseFn).not.toContain('menu-screen');
    expect(pauseFn).not.toContain('submenu-screen');
    expect(pauseFn).not.toContain('frontier-menu-background');
    expect(cssRule('.screen.pause-overlay')).toContain('background: rgba(4, 7, 10, 0.42);');
    expect(cssRule('.screen.pause-overlay')).toContain('backdrop-filter: none;');
    expect(cssRule('.screen.pause-overlay')).not.toContain('url(');
    expect(cssRule('.screen.pause-overlay')).not.toContain('frontier-menu-background');
  });

  it('keeps TAB pause freezing simulation and resume returning to PLAYING', () => {
    expect(openingPauseMenuPausesSimulation()).toBe(true);
    expect(worldSimulationActive('PAUSED')).toBe(false);
    expect(GAME).toContain('openingPauseMenuPausesSimulation()');
    expect(GAME).toContain('this.ui.showPause(');
    expect(GAME).toContain('this.presentPauseMenu()');
    expect(GAME).toContain('this.pauseMenuActions()');
    expect(GAME).toContain('this.resumeFromPause()');
    expect(GAME).toContain("this.screenBeforeSettings === 'pause'");
  });

  it('keeps settings from pause on the same world overlay', () => {
    expect(GAME).toContain('this.ui.showSettings(');
    expect(GAME).toContain("this.screenBeforeSettings === 'pause'");
    expect(GAME_UI).toContain('overlayWorld = false');
    expect(GAME_UI).toContain("overlayWorld ? 'screen pause-overlay'");
  });

  it('enlarges pause actions without stretching a photo background', () => {
    expect(cssRule('.pause-overlay .pause-actions .game-button')).toContain('min-height: clamp(64px, 13vh, 96px);');
    expect(cssRule('.pause-window')).toContain('width: min(560px, 92vw);');
    expect(cssRule('.pause-window')).toContain('overflow: auto;');
    expect(cssRule('.pause-window')).toContain('padding: 0;');
    expect(STYLE).toContain('min-height: 52px;');
  });

  it('shows only Continue, Settings and Quit without a pause heading', () => {
    const pauseFn = GAME_UI.slice(GAME_UI.indexOf('showPause('), GAME_UI.indexOf('showSettings('));
    expect(pauseFn).toContain('data-action="resume"');
    expect(pauseFn).toContain('data-action="settings"');
    expect(pauseFn).toContain('data-action="quit"');
    expect(pauseFn).toContain('Продолжить');
    expect(pauseFn).toContain('Настройки');
    expect(pauseFn).toContain('Сохранить и выйти');
    expect(pauseFn).not.toContain('menu-heading');
    expect(pauseFn).not.toContain('Игра на паузе');
    expect(pauseFn).not.toContain('<h1>Пауза</h1>');
    expect(pauseFn).not.toContain('Привязать Яндекс ID');
    expect(pauseFn).not.toContain('link-yandex');
    expect(pauseFn).not.toContain('golden-pickaxe');
    expect(pauseFn).not.toContain('Золотая кирка за рекламу');
    expect(GAME).not.toContain('linkYandex');
    expect(GAME).not.toContain("action: 'prepare'");
    expect(GAME).not.toContain('requestGoldenPickaxeAd');
    expect(GAME).not.toContain('rewarded_pickaxe');
    expect(pauseFn).not.toContain('eyebrow');
    expect(STYLE).not.toContain('.pause-window .menu-heading');
    expect(cssRule('.pause-window')).toContain('--pause-inline-inset: 22px;');
    expect(cssRule('.pause-actions')).toContain('padding: var(--pause-inline-inset);');
    expect(GAME_UI).toContain('data-pause-max-bonus');
    expect(GAME_UI).toContain('Бонус за подписку');
    expect(cssRule('.pause-max-bonus')).toContain('border: 1px solid #8a7340;');
    expect(cssRule('.pause-max-bonus')).toContain('box-sizing: border-box;');
    expect(cssRule('.pause-max-bonus')).toContain('margin: 0 var(--pause-inline-inset) 16px;');
    expect(STYLE).toContain('margin: 0 var(--pause-inline-inset) 12px;');
    expect(STYLE).toContain('.pause-overlay .pause-max-bonus .game-button[hidden]');
    expect(GAME_UI).toContain('Забрать 25 монет');
    expect(GAME_UI).not.toContain('Сначала открой MAX');
    expect(GAME_UI).not.toContain('Можно получить через');
    expect(GAME).toContain('this.requestSubscriptionBonusStatus()');
    expect(GAME).toContain("if (this.subscriptionBonus.card !== 'available') return;");
  });

  it('uses a non-menu canvas stand-in for the pause QA fixture', () => {
    expect(HARNESS).toContain("scene === 'pause'");
    expect(HARNESS).toContain('#6eb7ff');
    expect(HARNESS).toContain('#7bc15a');
  });
});

describe('rewarded golden tool offer HUD and ad pause', () => {
  it('keeps the offer card on desktop and touch without covering the playfield center', () => {
    expect(GAME_UI).toContain('id="rewarded-tool-offer"');
    expect(cssRule('#rewarded-tool-offer')).toContain('position: absolute;');
    expect(cssRule('#rewarded-tool-offer')).toContain('top: max(12px, env(safe-area-inset-top));');
    expect(cssRule('#rewarded-tool-offer')).toContain('left: max(12px, env(safe-area-inset-left));');
    expect(cssRule('#rewarded-tool-offer')).toContain('pointer-events: auto;');
    expect(STYLE).toContain(':where(html[data-touch-controls]) #rewarded-tool-offer');
    expect(cssRule(':where(html[data-touch-controls]) #rewarded-tool-offer')).toContain('width: min(200px, calc(100vw - 168px));');
    expect(cssRule('.rewarded-tool-frame')).toContain('border: 2px solid #8a7340;');
  });

  it('starts rewarded video only after server accept and pauses then restores the game', () => {
    const acceptFn = GAME.slice(GAME.indexOf('private async acceptRewardedToolOffer'), GAME.indexOf('private async watchRewardedTool'));
    const watchFn = GAME.slice(GAME.indexOf('private async watchRewardedTool'), GAME.indexOf('private async watchRewardedSkin'));
    expect(acceptFn).toContain("action: 'accept'");
    expect(acceptFn).toContain('waitForRewardedToolAccept');
    expect(acceptFn).toContain('confirmAccept');
    expect(acceptFn).toContain('beginAccept');
    expect(acceptFn).not.toContain('showRewardedVideo');
    expect(GAME).toContain('acceptingRequestId');
    expect(GAME).toContain('finishClaim');
    expect(watchFn).toContain('this.pauseForPlatform()');
    expect(watchFn).toContain('showRewardedVideo');
    expect(watchFn).toContain('this.resumeFromPlatform()');
    expect(watchFn).toContain('claimRewardedToolWithRecovery');
    expect(watchFn).toContain('markRewardedClosed');
    expect(GAME).toContain('recoverRewardedToolAccept');
    expect(GAME).toContain("action: 'claim'");
    expect(GAME).toContain('releaseClaimHold');
    expect(GAME).toContain('REWARDED_TOOL_CLAIM_TTL_MS');
    expect(GAME).toContain('offerOpen: this.ui.isRewardedToolOfferVisible() || this.rewardedToolOffer.holdsInterstitial()');
    expect(GAME).toContain('this.serverTimeOffsetMs = message.serverNow - Date.now()');
    expect(GAME).toContain('this.rewardedToolOffer.countdownLabel(serverNow)');
  });
});
