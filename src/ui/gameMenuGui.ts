import { GAME_MENU_BUTTONS, showsMenuBack } from '../../shared/gameMenu';
import { isTeleportRestrictionMessage } from '../../shared/playerRules';
import { MAX_CHAT_LENGTH } from '../../shared/config';
import {
  DIRECT_MESSAGE_EMPTY_HISTORY,
  DIRECT_MESSAGE_REVIEW_EMPTY,
  formatDirectMessageClock,
  formatDirectMessageStamp,
} from '../../shared/directMessages';
import { FRIENDS_MAX } from '../../shared/friends';
import { HOME_MAX_DEFAULT } from '../../shared/homes';
import { formatMegacoinAmount } from '../../shared/megacoins';
import {
  formatNotificationBadge,
  notificationCategoryForButton,
  type NotificationCounts,
} from '../../shared/notifications';
import { AUCTION_HISTORY_EMPTY } from '../../shared/auctionHistory';
import type { NetworkDirectMessage, ServerMenuMessage } from '../../shared/protocol';
import { menuDonateHtml } from './donateMenuGui';

const MENU_SPRITE_FILES = {
  '--mc-menu-close': 'close.png',
  '--mc-menu-close-hover': 'close_hover.png',
  '--mc-menu-close-pressed': 'close_pressed.png',
  '--mc-menu-back': 'back.png',
  '--mc-menu-back-hover': 'back_hover.png',
  '--mc-menu-back-pressed': 'back_pressed.png',
} as const;

const HUD_SPRITE_FILES = {
  '--hud-pause-img': 'pause.png',
  '--hud-pause-hover-img': 'pause_hover.png',
  '--hud-pause-pressed-img': 'pause_pressed.png',
  '--hud-chat-img': 'chat.png',
  '--hud-chat-hover-img': 'chat_hover.png',
  '--hud-chat-pressed-img': 'chat_pressed.png',
  '--hud-menu-img': 'menu.png',
  '--hud-menu-hover-img': 'menu_hover.png',
  '--hud-menu-pressed-img': 'menu_pressed.png',
  '--hud-emote-img': 'emote_z.png?v=2',
} as const;

const CHAT_SPRITE_FILES = {
  '--chat-tab-global': 'tab_global.png',
  '--chat-tab-nearby': 'tab_nearby.png',
  '--chat-tab-clan': 'tab_clan.png',
  '--chat-close-img': 'close.png',
  '--chat-enter-img': 'enter.png',
  '--chat-on-img': 'on.png',
  '--chat-off-img': 'off.png',
} as const;

/**
 * Absolute URL for a public file.
 * A relative `url()` stored in a custom property is resolved against the
 * stylesheet (`/assets/*.css`), so `./ui/...` would request `/assets/ui/...`.
 * Resolving against the document URL first keeps Vite `base: './'` and still
 * loads the file next to `index.html`.
 */
export function resolveAssetUrl(path: string, base: string): string {
  const url = new URL(path, base);
  url.pathname = url.pathname.replace(/\/{2,}/g, '/');
  return url.toString();
}

function publicAssetUrl(directory: string, file: string): string {
  const base = import.meta.env.BASE_URL ?? './';
  const relative = `${base}${directory}/${file}`;
  if (typeof document === 'undefined' || document.baseURI.length === 0) return relative;
  return resolveAssetUrl(relative, document.baseURI);
}

export function menuAssetUrl(file: string): string {
  return publicAssetUrl('ui/menu', file);
}

export function serverLogoUrl(file: string): string {
  return publicAssetUrl('ui/server-logos', file);
}

export function chatAssetUrl(file: string): string {
  return publicAssetUrl('ui/chat', file);
}

function spriteStyle(files: Record<string, string>, urlFor: (file: string) => string): string {
  return Object.entries(files)
    .map(([name, file]) => `${name}:url('${urlFor(file)}')`)
    .join(';');
}

export function menuChromeStyle(): string {
  return spriteStyle(MENU_SPRITE_FILES, menuAssetUrl);
}

export function overlayStageStyle(scale: number, logicalWidth: number): string {
  return `--mc-ui-scale:${scale}; --mc-logical-width:${logicalWidth}; ${menuChromeStyle()}`;
}

export function hudChromeStyle(): string {
  return spriteStyle(HUD_SPRITE_FILES, menuAssetUrl);
}

export function chatChromeStyle(): string {
  return spriteStyle(CHAT_SPRITE_FILES, chatAssetUrl);
}

export function menuBackHtml(screen: ServerMenuMessage['screen']): string {
  if (!showsMenuBack(screen)) return '';
  return '<button type="button" class="mc-close mc-back" data-menu-action="back" aria-label="Назад">←</button>';
}

/** Back and close live in one row of the panel, not as siblings floating beside it. */
export function menuChromeHtml(backHtml: string, closeHtml: string): string {
  const closeOnly = backHtml.trim().length === 0;
  return `<div class="mc-menu-chrome${closeOnly ? ' is-close-only' : ''}">${backHtml}${closeHtml}</div>`;
}

export function menuBalanceHtml(state?: Pick<ServerMenuMessage, 'balance' | 'balanceLabel'>): string {
  const amount = state?.balanceLabel ?? formatMegacoinAmount(state?.balance ?? 0);
  return `<div class="mc-menu-balance">
    <span class="mc-menu-coin-wrap">
      <img class="mc-menu-coin" src="${menuAssetUrl('icon_coin.png')}" alt="" draggable="false" />
    </span>
    <span>Баланс: ${escapeMenu(amount)} монет</span>
  </div>`;
}

function menuHeadingHtml(title: string): string {
  return `<div class="mc-menu-heading">${escapeMenu(title)}</div><div class="mc-menu-rule" aria-hidden="true"></div>`;
}

function menuTileHtml(
  button: (typeof GAME_MENU_BUTTONS)[number],
  notifications?: Partial<NotificationCounts> | undefined,
): string {
  const category = notificationCategoryForButton(button.id);
  const badge = category ? formatNotificationBadge(notifications?.[category] ?? 0) : undefined;
  const badgeHtml = badge
    ? `<span class="mc-menu-badge" aria-hidden="true">${escapeMenu(badge)}</span>`
    : '';
  return `<button type="button" class="mc-menu-tile" data-menu-open="${button.id}">
    ${badgeHtml}
    <img class="mc-menu-tile-icon" src="${menuAssetUrl(button.icon)}" alt="" draggable="false" />
    <span class="mc-menu-tile-label">${escapeMenu(button.label)}</span>
  </button>`;
}

export function menuRootHtml(
  state?: Pick<ServerMenuMessage, 'balance' | 'balanceLabel' | 'notifications' | 'message'>,
): string {
  const rows: string[] = [];
  for (let start = 0; start < GAME_MENU_BUTTONS.length; start += 3) {
    const cells = GAME_MENU_BUTTONS.slice(start, start + 3)
      .map((button) => menuTileHtml(button, state?.notifications))
      .join('');
    rows.push(`<div class="mc-menu-grid-row mc-menu-grid-row-3-full">${cells}</div>`);
  }
  return `<div class="mc-menu-body mc-menu-root" data-menu-screen="root">
    ${menuHeadingHtml('Меню')}
    ${menuMessage(state?.message, escapeMenu)}
    ${menuBalanceHtml(state)}
    <div class="mc-menu-grid">
      ${rows.join('')}
    </div>
  </div>`;
}

export function menuHomesHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  if (state.screen === 'home-delete-confirm') {
    const name = state.pendingHomeName ?? '';
    return `<div class="mc-menu-body">
      ${menuHeadingHtml('Дома')}
      <p class="mc-ah-prompt">Вы уверены, что хотите удалить дом «${escape(name)}»?</p>
      <div class="mc-ah-actions">
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-action="home_confirm_delete">Удалить</button>
        <button type="button" class="mc-ah-btn" data-menu-action="home_cancel_delete">Отмена</button>
      </div>
    </div>`;
  }
  const homes = (state.homes ?? []).map((home) => `
    <div class="mc-player-row">
      <div class="mc-player-main">
        <strong class="mc-player-name">${escape(home.name)}${home.nether ? ' <span class="mc-home-nether">Пекло</span>' : ''}</strong>
        <span class="mc-player-meta">X: ${Math.round(home.x)}&nbsp;&nbsp;Y: ${Math.round(home.y)}&nbsp;&nbsp;Z: ${Math.round(home.z)}</span>
      </div>
      <span class="mc-menu-row-actions">
        <button type="button" class="mc-ah-btn" data-menu-home="${escape(home.name)}">Телепорт</button>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-home-delete="${escape(home.name)}">Удалить</button>
      </span>
    </div>`).join('');
  return `<div class="mc-menu-body" data-menu-screen="homes">
    ${menuHeadingHtml('Дома')}
    <div class="mc-menu-add">
      <input data-menu-home-name type="text" maxlength="24" value="${escape(state.homeNameText ?? '')}" placeholder="Название дома" autocomplete="off" spellcheck="false" />
      <button type="button" class="mc-ah-btn" data-menu-action="home_create">Добавить</button>
    </div>
    <div class="mc-menu-count">Мои дома (${state.homeCount ?? 0}/${state.homeMax ?? HOME_MAX_DEFAULT}):</div>
    <div class="mc-menu-list">${homes || '<p class="mc-menu-empty">Нет домов.</p>'}</div>
    ${menuMessage(state.message, escape)}
  </div>`;
}

export function menuFriendsHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  if (state.screen === 'friend-delete-confirm') {
    const name = state.pendingFriendName ?? '';
    return `<div class="mc-menu-body">
      ${menuHeadingHtml('Друзья')}
      <p class="mc-ah-prompt">Вы уверены, что хотите удалить игрока «${escape(name)}»?</p>
      <div class="mc-ah-actions">
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-action="friends_confirm_delete">Удалить</button>
        <button type="button" class="mc-ah-btn" data-menu-action="friends_cancel_delete">Отмена</button>
      </div>
    </div>`;
  }
  const allowed = state.allowFriendTeleport === true;
  const requests = (state.friendRequests ?? []).map((row) => `
    <div class="mc-player-row">
      <div class="mc-player-main">
        <span class="mc-player-name">${escape(row.name)}</span>
      </div>
      <span class="mc-menu-row-actions">
        <button type="button" class="mc-ah-btn mc-btn-positive" data-menu-friend-accept="${escape(row.requestId ?? '')}">Добавить</button>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-friend-reject="${escape(row.requestId ?? '')}">Отклонить</button>
      </span>
    </div>`).join('');
  const friends = (state.friends ?? []).map((row) => {
    const teleport = row.canTeleport
      ? `<button type="button" class="mc-ah-btn" data-menu-friend-tp="${escape(row.playerId)}">Телепорт</button>`
      : '';
    const badge = formatNotificationBadge(row.unreadCount ?? 0);
    const badgeHtml = badge
      ? `<span class="mc-menu-badge mc-friend-unread">${escape(badge)}</span>`
      : '';
    return `<div class="mc-player-row mc-friend-row">
      <span class="mc-status-dot ${row.online ? 'is-online' : 'is-offline'}" aria-hidden="true"></span>
      <div class="mc-player-main">
        <span class="mc-friend-name-line">
          <span class="mc-player-name ${row.online ? 'mc-menu-online' : 'mc-menu-offline'}">${escape(row.name)}</span>
          ${badgeHtml}
        </span>
        <span class="${row.online ? 'mc-menu-online' : 'mc-menu-offline'}">${row.online ? 'Онлайн' : 'Оффлайн'}</span>
      </div>
      <span class="mc-menu-row-actions">
        ${teleport}
        <button type="button" class="mc-ah-btn mc-btn-positive" data-menu-friend-chat="${escape(row.playerId)}">Чат</button>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-friend-delete="${escape(row.playerId)}">Удалить</button>
      </span>
    </div>`;
  }).join('');
  return `<div class="mc-menu-body mc-social-menu-body" data-menu-screen="friends">
    ${menuHeadingHtml('Друзья')}
    <div class="mc-menu-add">
      <button type="button" class="mc-ah-btn" data-menu-open="friends-invites">Бонус за друга</button>
    </div>
    <div class="mc-menu-toggle">
      <span>Телепортация друзей ко мне: <strong class="${allowed ? 'mc-menu-online' : 'mc-menu-offline'}">${allowed ? 'Разрешена' : 'Запрещена'}</strong></span>
      <button type="button" class="mc-toggle${allowed ? ' is-on' : ''}" data-menu-tp="${allowed ? 'off' : 'on'}" role="switch" aria-checked="${allowed ? 'true' : 'false'}" aria-label="Телепортация друзей ко мне">
        <span class="mc-toggle-knob" aria-hidden="true"></span>
      </button>
    </div>
    <div class="mc-menu-count">Заявки в друзья</div>
    <div class="mc-menu-list">${requests || '<p class="mc-menu-empty">Нет заявок.</p>'}</div>
    <div class="mc-menu-add">
      <input data-menu-friend-name type="text" maxlength="24" value="${escape(state.friendNameText ?? '')}" placeholder="Ник игрока" autocomplete="off" spellcheck="false" />
      <button type="button" class="mc-ah-btn" data-menu-action="friends_request">Отправить</button>
    </div>
    <div class="mc-menu-count">Мои друзья (${state.friendCount ?? 0}/${state.friendMax ?? FRIENDS_MAX}):</div>
    <div class="mc-menu-list">${friends || '<p class="mc-menu-empty">Нет друзей.</p>'}</div>
    ${menuMessage(state.message, escape)}
  </div>`;
}

export function friendChatMessageHtml(
  message: NetworkDirectMessage,
  selfId: string,
  escape: (value: string) => string,
): string {
  const outgoing = message.senderId === selfId;
  return `<div class="mc-dm ${outgoing ? 'is-out' : 'is-in'}" data-dm-id="${escape(message.messageId)}">
    <div class="mc-dm-text">${escape(message.text)}</div>
    <div class="mc-dm-time">${escape(formatDirectMessageClock(message.createdAt))}</div>
  </div>`;
}

export function menuDmReviewHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const review = state.dmReview;
  const title = review?.title ?? 'Личная переписка';
  const rows = (review?.messages ?? []).map((message) => `<div class="mc-dm-review-line" data-sender-id="${escape(message.senderId)}">
    <div class="mc-dm-review-meta">
      <span class="mc-dm-review-name">${escape(message.senderName)}</span>
      <time datetime="${escape(new Date(message.createdAt).toISOString())}">${escape(formatDirectMessageStamp(message.createdAt))}</time>
    </div>
    <div class="mc-dm-text mc-dm-review-text">${escape(message.text)}</div>
  </div>`).join('');
  const body = rows || `<p class="mc-friend-chat-empty">${escape(DIRECT_MESSAGE_REVIEW_EMPTY)}</p>`;
  return `<div class="mc-menu-body mc-friend-chat mc-dm-review" data-menu-screen="dm-review">
    <div class="mc-friend-chat-head">
      ${menuHeadingHtml(title)}
    </div>
    <div class="mc-friend-chat-log" data-dm-review-log>${body}</div>
  </div>`;
}

export function menuFriendChatHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const name = state.activeFriendName ?? '';
  const online = state.activeFriendOnline === true;
  return `<div class="mc-menu-body mc-friend-chat" data-menu-screen="friend-chat" data-friend-id="${escape(state.activeFriendId ?? '')}">
    <div class="mc-friend-chat-head">
      ${menuHeadingHtml(`Чат с ${name}`)}
    </div>
    <div class="mc-friend-chat-status" data-friend-chat-status>
      <span class="mc-status-dot ${online ? 'is-online' : 'is-offline'}" aria-hidden="true"></span>
      <span class="${online ? 'mc-menu-online' : 'mc-menu-offline'}" data-friend-chat-presence>${online ? 'Онлайн' : 'Оффлайн'}</span>
    </div>
    <div class="mc-friend-chat-log" data-friend-chat-log>
      <p class="mc-friend-chat-empty">${escape(DIRECT_MESSAGE_EMPTY_HISTORY)}</p>
    </div>
    <div class="mc-friend-chat-compose-wrap">
      <p class="mc-friend-chat-error" data-friend-chat-error hidden></p>
      <div class="mc-friend-chat-compose">
        <input data-friend-chat-input type="text" maxlength="${MAX_CHAT_LENGTH}" placeholder="Сообщение..." autocomplete="off" spellcheck="false" enterkeyhint="send" />
        <button type="button" class="mc-ah-btn mc-btn-positive" data-friend-chat-send>Отправить</button>
      </div>
    </div>
  </div>`;
}

export function menuClansHtml(state: ServerMenuMessage): string {
  const mineDisabled = state.inClan ? '' : ' disabled';
  return `<div class="mc-menu-body" data-menu-screen="clans">
    ${menuHeadingHtml('Кланы')}
    <div class="mc-ah-actions">
      <button type="button" class="mc-ah-btn" data-menu-action="clans_mine"${mineDisabled}>Мой клан</button>
      <button type="button" class="mc-ah-btn" data-menu-action="clans_list">Список кланов</button>
      <button type="button" class="mc-ah-btn" data-menu-action="clans_create">Создать клан</button>
      <button type="button" class="mc-ah-btn" data-menu-action="clans_invitations">Приглашения</button>
    </div>
    ${menuMessage(state.message, (value) => value)}
  </div>`;
}

export function menuClaimsHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  if (state.screen === 'claim-delete-confirm') {
    const name = state.pendingClaimName ?? '';
    return `<div class="mc-menu-body">
      ${menuHeadingHtml('Приваты')}
      <p class="mc-ah-prompt">Вы уверены, что хотите удалить приват «${escape(name)}»?</p>
      <div class="mc-ah-actions">
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-action="claim_confirm_delete">Удалить</button>
        <button type="button" class="mc-ah-btn" data-menu-action="claim_cancel_delete">Отмена</button>
      </div>
    </div>`;
  }
  if (state.screen === 'claim-settings') {
    const pvp = state.claimPvp === true;
    const members = (state.claimMembers ?? []).map((member) => {
      if (!member.playerId) {
        return `
      <div class="mc-player-row">
        <div class="mc-player-main">
          <span class="mc-player-name">${escape(member.name)}</span>
          <span class="mc-player-meta">Старая запись, нужна миграция</span>
        </div>
      </div>`;
      }
      return `
      <div class="mc-player-row">
        <div class="mc-player-main"><span class="mc-player-name">${escape(member.name)}</span></div>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-claim-kick="${escape(member.playerId)}">Удалить</button>
      </div>`;
    }).join('');
    return `<div class="mc-menu-body" data-menu-screen="claim-settings" data-menu-context="${escape(state.claimId ?? '')}">
      ${menuHeadingHtml('Приват')}
      <div class="mc-menu-add">
        <input data-menu-claim-name type="text" maxlength="24" value="${escape(state.claimNameText ?? '')}" placeholder="Название привата" autocomplete="off" spellcheck="false" />
        <button type="button" class="mc-ah-btn" data-menu-action="claim_rename">Сохранить</button>
      </div>
      <div class="mc-menu-toggle">
        <span>PVP в привате: <strong class="${pvp ? 'mc-menu-online' : 'mc-menu-offline'}">${pvp ? 'Включено' : 'Выключено'}</strong></span>
        <button type="button" class="mc-toggle${pvp ? ' is-on' : ''}" data-menu-claim-pvp="${pvp ? 'off' : 'on'}" role="switch" aria-checked="${pvp ? 'true' : 'false'}" aria-label="PVP в привате">
          <span class="mc-toggle-knob" aria-hidden="true"></span>
        </button>
      </div>
      <div class="mc-menu-count">Игроки:</div>
      <div class="mc-menu-list">${members || '<p class="mc-menu-empty">Нет игроков.</p>'}</div>
      <div class="mc-menu-add">
        <input data-menu-claim-member type="text" maxlength="24" value="${escape(state.claimMemberText ?? '')}" placeholder="Ник игрока" autocomplete="off" spellcheck="false" />
        <button type="button" class="mc-ah-btn" data-menu-action="claim_add_member">Добавить</button>
      </div>
      <div class="mc-ah-actions">
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-action="claim_delete">Удалить приват</button>
      </div>
      ${menuMessage(state.message, escape)}
    </div>`;
  }
  const claims = (state.claims ?? []).map((claim) => `
    <button type="button" class="mc-player-row mc-player-row-button${state.claimId === claim.claimId ? ' is-selected' : ''}" data-menu-claim="${escape(claim.claimId)}">
      <div class="mc-player-main">
        <strong class="mc-player-name">${escape(claim.title)}</strong>
        <span class="mc-player-meta">X: ${claim.x}&nbsp;&nbsp;Y: ${claim.y}&nbsp;&nbsp;Z: ${claim.z}</span>
      </div>
    </button>`).join('');
  return `<div class="mc-menu-body" data-menu-screen="claims">
    ${menuHeadingHtml('Приваты')}
    <div class="mc-menu-count">Ваши приваты (${state.claimCount ?? 0}/${state.claimMax ?? 4}):</div>
    <div class="mc-menu-list">${claims || '<p class="mc-menu-empty">Нет приватов.</p>'}</div>
    ${menuMessage(state.message, escape)}
  </div>`;
}

export function menuTradeLobbyHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const nearby = (state.tradeNearby ?? []).map((row) => `
    <div class="mc-player-row">
      <span class="mc-status-dot is-online" aria-hidden="true"></span>
      <div class="mc-player-main">
        <span class="mc-player-name mc-menu-online">${escape(row.name)}</span>
      </div>
      <span class="mc-player-distance">${row.distance} бл.</span>
      <button type="button" class="mc-ah-btn" data-menu-trade-nearby="${escape(row.name)}">Обмен</button>
    </div>`).join('');
  const incoming = (state.tradeIncoming ?? []).map((row) => `
    <div class="mc-player-row">
      <div class="mc-player-main"><span class="mc-player-name">${escape(row.name)}</span></div>
      <span class="mc-menu-row-actions">
        <button type="button" class="mc-ah-btn mc-btn-positive" data-menu-trade-accept="${escape(row.requestId ?? '')}">Принять</button>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-trade-reject="${escape(row.requestId ?? '')}">Отклонить</button>
      </span>
    </div>`).join('');
  const outgoing = (state.tradeOutgoing ?? []).map((row) => `
    <div class="mc-player-row"><div class="mc-player-main"><span class="mc-player-name">${escape(row.name)}</span></div></div>`).join('');
  return `<div class="mc-menu-body" data-menu-screen="trade">
    ${menuHeadingHtml('Обмен')}
    <div class="mc-section-head">
      <div class="mc-menu-count">Рядом</div>
      <button type="button" class="mc-ah-btn mc-btn-refresh" data-menu-action="trade_refresh" aria-label="Обновить">Обновить</button>
    </div>
    <div class="mc-menu-list">${nearby || '<p class="mc-menu-empty">Обмениваться можно только с игроками, которые находятся рядом с вами (до 20 блоков).</p>'}</div>
    <div class="mc-menu-count">Вам предлагают обмен:</div>
    <div class="mc-menu-list">${incoming || '<p class="mc-menu-empty">Нет предложений.</p>'}</div>
    <div class="mc-menu-count">Запросы на обмен:</div>
    <div class="mc-menu-list">${outgoing || '<p class="mc-menu-empty">Нет запросов.</p>'}</div>
    <div class="mc-menu-add">
      <input data-menu-trade-name type="text" maxlength="24" value="${escape(state.tradeNameText ?? '')}" placeholder="Ник игрока" autocomplete="off" spellcheck="false" />
      <button type="button" class="mc-ah-btn" data-menu-action="trade_request">Обмен</button>
    </div>
    ${menuMessage(state.message, escape)}
  </div>`;
}

export function menuAuctionHtml(): string {
  return `<div class="mc-menu-body" data-menu-screen="auction">
    ${menuHeadingHtml('Аукцион')}
    <div class="mc-ah-actions">
      <button type="button" class="mc-ah-btn" data-menu-action="auction_open">Открыть аукцион</button>
      <button type="button" class="mc-ah-btn" data-menu-action="auction_list">Мои предметы на аукционе</button>
      <button type="button" class="mc-ah-btn" data-menu-action="auction_sell">Выставить предметы на аукцион</button>
      <button type="button" class="mc-ah-btn" data-menu-action="auction_history">История сделок</button>
    </div>
  </div>`;
}

export function menuAuctionHistoryHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const rows = (state.auctionHistory ?? []).map((row) => `
    <div class="mc-menu-history-row">
      <div class="mc-menu-history-title">${escape(row.title)}</div>
      <div class="mc-menu-history-ago">${escape(row.ago)}</div>
    </div>`).join('');
  return `<div class="mc-menu-body" data-menu-screen="auction-history">
    ${menuHeadingHtml('История сделок')}
    <div class="mc-menu-list mc-menu-history">${rows || `<p class="mc-menu-empty">${AUCTION_HISTORY_EMPTY}</p>`}</div>
  </div>`;
}

function rankingSortBtn(kind: string, current: string | undefined, label: string): string {
  return `<button type="button" class="mc-ah-btn${current === kind ? ' is-on' : ''}" data-menu-rating="${kind}">${label}</button>`;
}

function rankingCoinHtml(): string {
  return `<span class="mc-menu-coin-wrap mc-rank-coin-wrap">
      <img class="mc-menu-coin" src="${menuAssetUrl('icon_coin.png')}" alt="" draggable="false" />
    </span>`;
}

function rankingValueHtml(
  row: { metric?: string; valueLabel: string },
  escape: (value: string) => string,
): string {
  if (row.metric === 'kills') {
    return `<span class="mc-rank-value mc-rank-kills">${escape(row.valueLabel)}</span>`;
  }
  return `<span class="mc-rank-value">${rankingCoinHtml()}<span>${escape(row.valueLabel)}</span></span>`;
}

export function menuRatingHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const kind = state.ratingKind ?? 'players-money';
  const rows = (state.ratingRows ?? []).map((row) => {
    const highlight = row.highlight ? ' mc-rank-you' : '';
    return `<div class="mc-rank-row${highlight}">
      <span class="mc-rank-pos">${row.rank}.</span>
      <span class="mc-rank-name">${escape(row.name)}</span>
      ${rankingValueHtml(row, escape)}
    </div>`;
  }).join('');
  const page = state.ratingPage ?? 1;
  const totalPages = state.ratingTotalPages ?? 1;
  const personal = state.personalText
    ? `<div class="mc-rank-personal mc-rank-you">${escape(state.personalText)}</div>`
    : '';
  return `<div class="mc-menu-body" data-menu-screen="rating">
    ${menuHeadingHtml('Рейтинг')}
    <div class="mc-rank-groups">
      <div class="mc-rank-group">
        <div class="mc-rank-heading">Игроки</div>
        <div class="mc-ah-actions mc-rank-actions">
          ${rankingSortBtn('players-money', kind, 'По монетам')}
          ${rankingSortBtn('players-kills', kind, 'По убийствам')}
        </div>
      </div>
      <div class="mc-rank-group">
        <div class="mc-rank-heading">Кланы</div>
        <div class="mc-ah-actions mc-rank-actions">
          ${rankingSortBtn('clans-money', kind, 'По монетам')}
          ${rankingSortBtn('clans-kills', kind, 'По убийствам')}
        </div>
      </div>
    </div>
    <div class="mc-menu-list mc-rank-list">${rows || '<p class="mc-menu-empty">Пока нет записей.</p>'}</div>
    <div class="mc-ah-nav">
      <button type="button" class="mc-slot mc-ah-icon" data-menu-rating-page="prev" ${page <= 1 ? 'disabled' : ''}>←</button>
      <span class="mc-ah-page">Страница ${page} / ${totalPages}</span>
      <button type="button" class="mc-slot mc-ah-icon" data-menu-rating-page="next" ${page >= totalPages ? 'disabled' : ''}>→</button>
    </div>
    ${personal}
    ${menuMessage(state.message, escape)}
  </div>`;
}

export function menuDuelsHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const wins = state.duelStats?.wins ?? 0;
  const losses = state.duelStats?.losses ?? 0;
  const available = state.duelAvailable !== false;
  const configured = state.duelArenaConfigured !== false;
  const busy = state.duelArenaBusy === true;
  const arenaClass = !available || !configured ? 'is-missing' : busy ? 'is-busy' : 'is-free';
  const arenaText = !available
    ? 'Дуэли временно недоступны.'
    : !configured
      ? 'Арена не настроена.'
      : busy
        ? '● Арена занята'
        : '● Арена свободна';
  const acceptLocked = !available || !configured;
  const incomingRows = (state.duelIncoming ?? []).map((row) => `
    <div class="mc-player-row mc-duel-row">
      <div class="mc-player-main">
        <strong class="mc-player-name">${escape(row.name)}</strong>
        <span class="mc-player-meta mc-duel-score">Счёт: ${row.wins} : ${row.losses}</span>
      </div>
      <span class="mc-menu-row-actions">
        <button type="button" class="mc-ah-btn mc-btn-positive" data-menu-duel-accept="${escape(row.requestId)}"${acceptLocked ? ' disabled' : ''}>Принять</button>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-menu-duel-decline="${escape(row.requestId)}"${!available ? ' disabled' : ''}>Отклонить</button>
      </span>
    </div>`).join('');
  const incoming = (state.duelIncoming ?? []).length === 0 ? '' : `
    <div class="mc-duel-section-head"><span>Входящие вызовы</span></div>
    <div class="mc-menu-list mc-duel-list mc-duel-incoming">${incomingRows}</div>`;
  const outgoing = state.duelOutgoing ? `
    <div class="mc-duel-outgoing">
      <span>Вызов отправлен: ${escape(state.duelOutgoing.name)}</span>
      <span>осталось ${state.duelOutgoing.secondsLeft} сек.</span>
    </div>` : '';
  const nearbyRows = (state.duelNearby ?? []).map((row) => `
    <div class="mc-player-row mc-duel-row">
      <div class="mc-player-main">
        <strong class="mc-player-name">${escape(row.name)}</strong>
        <span class="mc-player-meta"><span class="mc-duel-score">Счёт: ${row.wins} : ${row.losses}</span> · <span class="mc-duel-distance">${row.distance} блоков</span></span>
      </div>
      <button type="button" class="mc-ah-btn" data-menu-duel-challenge="${escape(row.playerId)}"${row.canChallenge ? '' : ' disabled'}>Вызвать</button>
    </div>`).join('');
  return `<div class="mc-menu-body" data-menu-screen="duels">
    ${menuHeadingHtml('Дуэли')}
    <div class="mc-duel-summary">
      <span class="mc-duel-wins">Победы: ${wins}</span>
      <span class="mc-duel-losses">Поражения: ${losses}</span>
    </div>
    <div class="mc-duel-arena-status ${arenaClass}">${escape(arenaText)}</div>
    ${incoming}
    ${outgoing}
    <div class="mc-duel-section-head">
      <span>Игроки рядом</span>
      <button type="button" class="mc-ah-btn" data-menu-action="duel_refresh">Обновить</button>
    </div>
    <div class="mc-menu-list mc-duel-list mc-duel-nearby">${nearbyRows || '<p class="mc-menu-empty">Никого рядом.</p>'}</div>
    ${menuMessage(state.message, escape)}
  </div>`;
}

function referralLinkButton(link: string | undefined, escape: (value: string) => string): string {
  if (link) {
    return `<button type="button" class="mc-ah-btn" data-referral-copy="link" data-referral-value="${escape(link)}">Скопировать ссылку</button>`;
  }
  return `<button type="button" class="mc-ah-btn" data-referral-copy="link" data-referral-value="" hidden>Скопировать ссылку</button>`;
}

function referralInviteeStatus(progressLabel: string, status: 'pending' | 'qualified'): string {
  const label = status === 'qualified' ? 'подтверждён' : 'ожидает';
  return progressLabel.includes(label) ? '' : label;
}

export function menuReferralHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  const referral = state.referral;
  if (!referral?.available) {
    const reason = referral?.unavailableReason || state.message || 'Реферальная программа временно недоступна.';
    return `<div class="mc-menu-body mc-social-menu-body" data-menu-screen="friends-invites">
      ${menuHeadingHtml('Бонус за друга')}
      <p class="mc-menu-empty">${escape(reason)}</p>
    </div>`;
  }
  const invitees = referral.invitees.map((row) => {
    const status = referralInviteeStatus(row.progressLabel, row.status);
    return `
    <div class="mc-player-row mc-referral-invitee">
      <div class="mc-player-main">
        <span class="mc-player-name">${escape(row.name)}</span>
        <span class="mc-player-meta">${escape(row.progressLabel)}</span>
        ${status ? `<span class="mc-player-meta">${escape(status)}</span>` : ''}
      </div>
    </div>`;
  }).join('');
  const rewards = referral.rewards.map((row) => `
    <div class="mc-player-row mc-referral-reward">
      <div class="mc-player-main">
        <span class="mc-player-name">${escape(row.title)}</span>
        <span class="mc-player-meta">${escape(row.detail)}</span>
      </div>
    </div>`).join('');
  const pages = referral.pageCount > 1
    ? `<div class="mc-menu-add mc-referral-pages">
        <button type="button" class="mc-ah-btn" data-menu-action="referral_refresh" data-referral-page="${Math.max(1, referral.page - 1)}">Назад</button>
        <span class="mc-player-meta">${referral.page}/${referral.pageCount}</span>
        <button type="button" class="mc-ah-btn" data-menu-action="referral_refresh" data-referral-page="${Math.min(referral.pageCount, referral.page + 1)}">Дальше</button>
      </div>`
    : '';
  const invitedParts = [
    referral.invitedBy ? `Вас пригласил ${escape(referral.invitedBy)}.` : '',
    referral.inviteeProgress ? escape(referral.inviteeProgress) : '',
  ].filter((part) => part.length > 0);
  const invited = invitedParts.length > 0
    ? `<p class="mc-player-meta mc-referral-note">${invitedParts.join(' ')}</p>`
    : '';
  const rank = referral.rankNote ? `<p class="mc-player-meta mc-referral-note">${escape(referral.rankNote)}</p>` : '';
  return `<div class="mc-menu-body mc-social-menu-body" data-menu-screen="friends-invites">
    ${menuHeadingHtml('Бонус за друга')}
    <div class="mc-referral-code-block">
      <div class="mc-menu-count">Мой код: <strong data-referral-code>${escape(referral.code ?? '')}</strong></div>
      <div class="mc-menu-add mc-referral-copy-row">
        <button type="button" class="mc-ah-btn" data-referral-copy="code" data-referral-value="${escape(referral.code ?? '')}">Скопировать код</button>
        ${referralLinkButton(referral.link, escape)}
      </div>
      <p class="mc-menu-copy-note" data-referral-copy-note hidden></p>
    </div>
    <div class="mc-menu-add mc-referral-accept">
      <input data-referral-code-input type="text" maxlength="12" value="${escape(referral.codeDraft ?? '')}" placeholder="Код друга" autocomplete="off" spellcheck="false" />
      <button type="button" class="mc-ah-btn mc-btn-positive" data-menu-action="referral_accept">Принять приглашение</button>
    </div>
    <div class="mc-menu-count mc-referral-progress">Приглашено: ${referral.invitedCount}. Подтверждено: ${referral.qualifiedCount}.</div>
    <section class="mc-referral-section">
      <div class="mc-menu-count">Награды</div>
      <div class="mc-referral-rewards">${rewards}</div>
      ${rank}
    </section>
    <section class="mc-referral-section">
      <div class="mc-menu-count">Приглашённые</div>
      <div class="mc-menu-list mc-referral-list">${invitees || '<p class="mc-menu-empty">Пока никого.</p>'}</div>
      ${pages}
      ${invited}
    </section>
    <div class="mc-referral-kit">
      <div class="mc-menu-count">Стартовый набор: ${escape(referral.kit.detail || '')}</div>
      <div class="mc-menu-add">
        <button type="button" class="mc-ah-btn" data-menu-action="referral_claim">Получить набор</button>
        <button type="button" class="mc-ah-btn" data-menu-action="referral_refresh">Обновить</button>
      </div>
    </div>
    ${menuMessage(state.message, escape)}
  </div>`;
}

export function menuBodyHtml(state: ServerMenuMessage, escape: (value: string) => string): string {
  if (state.screen === 'homes' || state.screen === 'home-delete-confirm') return menuHomesHtml(state, escape);
  if (state.screen === 'friends-invites') return menuReferralHtml(state, escape);
  if (state.screen === 'friends' || state.screen === 'friend-delete-confirm') return menuFriendsHtml(state, escape);
  if (state.screen === 'friend-chat') return menuFriendChatHtml(state, escape);
  if (state.screen === 'dm-review') return menuDmReviewHtml(state, escape);
  if (state.screen === 'clans') return menuClansHtml(state);
  if (state.screen === 'claims' || state.screen === 'claim-settings' || state.screen === 'claim-delete-confirm') {
    return menuClaimsHtml(state, escape);
  }
  if (state.screen === 'trade') return menuTradeLobbyHtml(state, escape);
  if (state.screen === 'auction') return menuAuctionHtml();
  if (state.screen === 'auction-history') return menuAuctionHistoryHtml(state, escape);
  if (state.screen === 'rating') return menuRatingHtml(state, escape);
  if (state.screen === 'duels') return menuDuelsHtml(state, escape);
  if (state.screen === 'donate' || state.screen.startsWith('donate-')) return menuDonateHtml(state, escape);
  return menuRootHtml(state);
}

function menuMessage(message: string | undefined, escape: (value: string) => string): string {
  const warn = message ? isTeleportRestrictionMessage(message) : false;
  return `<div class="mc-ah-message${warn ? ' is-warn' : ''}" data-menu-message${message ? '' : ' hidden'}>${escape(message ?? '')}</div>`;
}

function escapeMenu(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
