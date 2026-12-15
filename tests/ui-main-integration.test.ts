import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import gameSource from '../src/core/Game.ts?raw';
import gameUiSource from '../src/ui/GameUI.ts?raw';

const styleSource = readFileSync('src/style.css', 'utf8');
const indexSource = readFileSync('index.html', 'utf8');

function sourceSection(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  expect(from, start).toBeGreaterThanOrEqual(0);
  expect(to, end).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe('UI visual pass on the authoritative main contracts', () => {
  it('shows Мегакрафт on the main menu without an account route', () => {
    const main = sourceSection(gameUiSource, 'showMainMenu(', 'showSkinSelector(');
    expect(main).toContain('class="megacraft-logo"');
    expect(main).toContain('class="megacraft-logo__image"');
    expect(main).toContain('ui/megacraft-logo.png');
    expect(main).toContain('class="studio-logo" aria-label="59 Studios"');
    expect(main).toContain('class="studio-logo__image"');
    expect(main).toContain('ui/59-studios-logo.png');
    expect(main).not.toContain('megacraft-logo__title');
    expect(main).not.toContain('studio-logo__number');
    expect(main).toContain('aria-label="Мегакрафт Онлайн"');
    expect(main).not.toContain('FRONTIER');
    expect(main).not.toContain('Frontier');
    expect(main).not.toContain('survival alpha');
    expect(main).not.toContain('playable alpha');
    expect(main).not.toContain('data-action="account"');
    expect(main).not.toContain('main-menu-footer');
    expect(main).toContain('data-action="select-skin"');
    expect(main).toContain('character-panel');
    expect(gameUiSource).not.toContain('showAccount(');
    expect(gameUiSource).not.toContain('AccountMenuActions');
    expect(gameSource).not.toContain('showAccount(');
    expect(gameSource).not.toContain('account:');
    expect(gameSource).toContain('selectSkin: () => this.showSkinSelector()');
    const loading = sourceSection(gameUiSource, 'showLoading(', 'updateWorldLoading(');
    expect(loading).toContain('class="loading-brand"');
    expect(loading).toContain('ui/megacraft-logo.png');
    expect(loading).toContain('draggable="false"');
    expect(loading).not.toContain('FRONTIER');
    expect(loading).not.toContain('survival alpha');
    expect(loading).not.toContain('brand-mark');
    expect(loading).toContain('data-loading-percent');
    expect(loading).toContain('data-loading-detail');
    expect(gameUiSource).not.toContain('brand-mark');
    expect(gameSource).toContain("this.ui.showLoading('Загрузка мира', this.lastLoadPercent)");
    expect(gameSource).not.toContain('Подготовка мира…');
    expect(gameSource).toContain("this.ui.showLoading('Подключение к серверу…', 12, endpointLabel(url))");
  });

  it('keeps live online status and the existing server connect callbacks', () => {
    const onlineUi = sourceSection(gameUiSource, 'showOnlineServers(', 'showCreateWorld(');
    expect(onlineUi).toContain('renderOnlineServerRows(statuses, this.onlineSelected)');
    expect(onlineUi).toContain('actions.connect(this.onlineSelected)');
    expect(onlineUi).toContain('data-action="retry"');
    expect(onlineUi).toContain('server-list-panel');
    expect(onlineUi).toContain('server-list-toolbar');
    expect(onlineUi).toContain('server-refresh-button');
    expect(onlineUi).toContain('>Обновить<');
    expect(onlineUi).toContain('server-connect-error-window');
    expect(onlineUi).toContain('>Повторить<');
    expect(styleSource).toMatch(/\.server-window\.server-connect-error-window \{[^}]*grid-template-rows: auto minmax\(0, 1fr\) auto;/);
    expect(onlineUi).not.toContain('пока недоступно');
    expect(onlineUi).not.toContain('menu-notice');
    expect(onlineUi).toContain("button.addEventListener('dblclick'");
    expect(onlineUi).toContain('class="online-nickname-editor"');
    expect(onlineUi).toContain('<h1>Multiplayer</h1>');
    expect(onlineUi).not.toContain('mock-badge');
    expect(onlineUi).toContain('bindOnlineNickname(actions, currentNickname)');
    expect(gameUiSource).toContain('actions.saveNickname(draft)');

    const onlineGame = sourceSection(gameSource, 'private showOnlineServerList(', 'private async startOnlineAnarchy(');
    expect(onlineGame).toContain('saveNickname:');
    expect(onlineGame).toContain('loadPlayerNickname()');
    expect(onlineGame).toContain('Ник сохранён. Он будет использован при подключении к серверу.');
    expect(onlineGame).toContain('this.onlineStatus.load()');
    expect(onlineGame).toContain('checkingServerStatuses()');
    expect(onlineGame).toContain('this.ui.showOnlineServers(');
    expect(onlineGame).toContain('this.ui.showOnlineConnectError(');
    expect(onlineGame).toContain('this.connectOnlineServer(id)');
    expect(onlineGame).toContain('clientUrlForServer(id)');
    expect(onlineGame).toContain('isLocalServerName(id)');
    expect(onlineGame).not.toContain("this.ui.toast('Сервер недоступен')");
  });

  it('keeps authoritative cursor and inventory action routing alongside Creative UI', () => {
    expect(gameUiSource).toContain('submitAction?: (message: ClientInventoryActionMessage) => void');
    expect(gameUiSource).toContain('applyAuthoritativeCursor(cursor: ItemStack | null');
    expect(gameUiSource).toContain("stampInventorySubmission({ type: 'inventory_action', action: 'recipe'");
    expect(gameUiSource).toContain("stampInventorySubmission({ type: 'inventory_action', action: 'craft_recipe'");
    expect(gameUiSource).toContain("submitInventoryAction({ type: 'inventory_action', action: 'click'");
    expect(gameUiSource).toContain('role="tablist" aria-label="Разделы творческого инвентаря"');
  });

  it('keeps chat/death/respawn and online no-local-simulation paths', () => {
    expect(gameUiSource).toContain('showDeath(onRespawn: () => void, onQuit: () => void)');
    expect(gameUiSource).toContain('openChat(prefix = \'\')');
    expect(gameUiSource).toContain('chatFocusToken');
    expect(gameUiSource).toContain('scheduleScrollChatToBottom(token)');
    expect(gameUiSource).toContain('revealChatLines()');
    const onlineTick = sourceSection(gameSource, 'private tickOnline(', 'private tick():');
    expect(onlineTick).toContain("type: 'input'");
    expect(onlineTick).not.toContain('session.world.tick()');
    expect(gameSource).toContain('shouldRestoreGameplayAfterRespawn(');
    expect(gameSource).toContain('applyAuthoritativeCursor(');
  });

  it('keeps breaking and player presentation on the render path', () => {
    const render = sourceSection(gameSource, 'private render(alpha:', 'private updatePlayerPresentation(');
    expect(render).toContain('this.updatePlayerPresentation(session, position, now)');
    expect(render).toContain('this.updateBreakingOverlay()');
    expect(gameSource).toContain('nextCameraPerspective(this.cameraPerspective)');
  });

  it('scopes the pixel font to menu chrome and leaves secondary captions on the UI font', () => {
    expect(styleSource).toContain('.megacraft-logo');
    expect(styleSource).not.toContain('.frontier-logo');
    expect(styleSource).toMatch(/\.megacraft-logo__image \{[^}]*object-fit: contain/s);
    expect(styleSource).toMatch(/\.studio-logo__image \{[^}]*object-fit: contain/s);
    expect(styleSource).toMatch(/\.main-menu-center \{[^}]*width: min\(calc\(1180px \* var\(--ui-css-comp, 1\)\), calc\(100vw - 48px\)\)/);
    expect(styleSource).toMatch(/\.main-menu-screen \.main-menu-actions \.game-button \{[^}]*min-height: 70px/);
    expect(styleSource).toContain('--menu-fluid: clamp(0.35px, min(0.0586vw, 0.1042dvh), 3px)');
    expect(styleSource).toMatch(/\.main-menu-layout \{[^}]*grid-template-columns:[^}]*calc\(840 \* var\(--menu-fluid\)\)[^}]*calc\(400 \* var\(--menu-fluid\)\)/s);
    expect(styleSource).toMatch(/\.megacraft-logo \{[^}]*width: min\(100%, calc\(840 \* var\(--menu-fluid\)\)\)/s);
    expect(styleSource).toMatch(/\.main-menu-actions \{[^}]*width: min\(calc\(650 \* var\(--menu-fluid\)\), 100%\)/s);
    expect(styleSource).toMatch(/\.main-menu-screen \.main-menu-actions \.game-button \{[^}]*min-height: calc\(110 \* var\(--menu-fluid\)\)/s);
    expect(styleSource).toMatch(/\.character-preview-canvas \{[^}]*height: clamp\(340px, 38vh, 420px\)/);
    expect(styleSource).toMatch(/\.menu-screen \.game-button,\s*\.pause-overlay \.menu-window \.game-button \{[^}]*font-family: var\(--font-display\)/s);
    expect(styleSource).toMatch(/\.server-copy strong \{[^}]*font-family: var\(--font-display\)/);
    expect(styleSource).toMatch(/\.server-caption \{[^}]*font-family: var\(--font-ui\)/);
    expect(styleSource).toMatch(/\.online-nickname-message \{[^}]*font-family: var\(--font-ui\)/);
    expect(styleSource).not.toMatch(/:root \{[^}]*font-family:\s*var\(--font-display\)/);
    expect(gameUiSource).not.toContain('frontier-logo');
    expect(styleSource).toContain("url('/ui/menu-background.png')");
    expect(styleSource).not.toContain('grid-template-rows: 1fr auto 1fr');
    expect(styleSource).toMatch(/\.main-menu-layout \{[^}]*grid-template-rows: auto auto/);
    expect(styleSource).toMatch(/\.main-menu-layout \{[^}]*align-content: center/);
    expect(styleSource).toMatch(/\.menu-screen \.menu-window \{[^}]*zoom: 1/s);
    expect(styleSource).not.toMatch(/\.main-menu-layout\s*\{[^}]*transform:\s*scale/s);
    expect(styleSource).toMatch(/\.skin-selector-window \.skin-card-grid \{[^}]*max-height: none/);
    expect(styleSource).toMatch(/\.skin-selector-window \.skin-selector-preview \{[^}]*grid-template-rows: minmax\(0, 1fr\) auto/);
    expect(styleSource).toMatch(/\.skin-selector-window \.character-preview-canvas\.large \{[^}]*height: 100%/);
    expect(styleSource).toMatch(/\.skin-selector-window \.skin-selector-body \{[^}]*30%/s);
    expect(styleSource).toMatch(/\.skin-selector-window \.skin-card-grid \{[^}]*repeat\(4, minmax\(0, 1fr\)\)/s);
    expect(gameUiSource).toContain('data-action="cancel"');
    expect(gameUiSource).toContain('data-action="confirm"');
    expect(styleSource).not.toContain('.brand-mark');
    expect(gameUiSource).toContain('class="loading-brand"');
    expect(gameUiSource).toContain('ui/megacraft-logo.png');
    expect(gameUiSource).not.toContain('<h1>МЕГАКРАФТ</h1>');
    expect(styleSource).toMatch(/#loading-screen \.loading-card \{[^}]*calc\(760 \* var\(--loading-fluid\)\)[^}]*rgba\(158, 234, 58, 0\.78\)/s);
    expect(styleSource).toMatch(/\.setting-row > span strong \{[^}]*font-family: var\(--font-display\)/);
    expect(styleSource).toMatch(/\.setting-row > span strong \{[^}]*font-size: 11px/);
  });

  it('uses a clear animated main background and a blurred background for every submenu', () => {
    expect(styleSource).toMatch(/\.menu-screen::before \{[^}]*menu-background\.png/s);
    expect(styleSource).toMatch(/\.main-menu-screen::before \{[^}]*menu-background-drift/s);
    expect(styleSource).toMatch(/@keyframes menu-background-drift \{[^}]*scale\(1\.12\)[^}]*translate3d\(-2\.2%/s);
    expect(styleSource).toMatch(/\.submenu-screen::before \{[^}]*filter: blur\(12px\)/s);
    expect(styleSource).toContain('@media (prefers-reduced-motion: reduce)');
    expect(styleSource).toMatch(/\.menu-window \{[^}]*width: min\(calc\(1180 \* var\(--menu-fluid\)\)/s);
    expect(styleSource).toMatch(/\.studio-logo \{[^}]*position: fixed/s);
    expect(styleSource).toMatch(/\.server-menu-heading \{[^}]*grid-template-columns:/s);
    expect(styleSource).toMatch(/\.server-banner \{[^}]*mask-image:/s);
    expect(styleSource).toMatch(/\.server-status \{[^}]*grid-template-columns:[^}]*clip-path:/s);
    expect(styleSource).toMatch(/\.server-status \{[^}]*border:[^}]*rgba\(164, 246, 65, 0\.38\)/s);
    expect(styleSource).not.toMatch(/\.server-status \{[^}]*0 0 calc\(9 \* var\(--menu-fluid\)\)/s);
    expect(styleSource).toMatch(/\.server-players-icon::before \{[^}]*border-radius: 0/s);
    expect(styleSource).not.toMatch(/\.server-players-icon::before \{[^}]*box-shadow:/s);
    expect(styleSource).toMatch(/\.server-row\[data-server-id='anarchy'\][^}]*--server-tint: #3e1618/s);
    expect(styleSource).toMatch(/\.server-row\[data-server-id='survival'\][^}]*--server-tint: #12313a/s);
    expect(styleSource).toMatch(/\.server-row\[data-server-id='peaceful'\][^}]*--server-tint: #203915/s);
    expect(styleSource).toMatch(/\.server-row\.selected \{[^}]*var\(--server-tint\)[^}]*var\(--server-accent\)/s);
  });

  it('disables accidental UI selection and image drag without blocking editable fields or browser zoom', () => {
    expect(styleSource).toMatch(/#ui-root,[^}]*user-select: none/s);
    expect(styleSource).toMatch(/#ui-root input,[^}]*user-select: text/s);
    expect(styleSource).toMatch(/#ui-root img,[^}]*-webkit-user-drag: none/s);
    expect(indexSource).not.toContain('user-scalable=no');
    expect(indexSource).not.toContain('maximum-scale=1');
  });
});
