import { CLAN_ICON_GLYPH, CLAN_ICON_IDS, CLAN_MAX_MEMBERS, isClanIconId, type ClanIconId } from '../../shared/clans';
import { formatCompactMegacoins } from '../../shared/megacoins';
import { CLAN_BANNER_IDS } from '../../shared/clanProgression';
import { clanBannerPreviewDataUrl } from '../rendering/clanBannerDesigns';
import { keepAuctionSearchDraft } from './auctionGui';
import type { NetworkClanRow, ServerClanMessage } from '../../shared/protocol';

export const keepClanSearchDraft = keepAuctionSearchDraft;

/** A different clan or member is a different form, even on the same screen name. */
export function clanScreenContext(state: ServerClanMessage): string {
  if (state.screen === 'member-card') {
    return state.playerCard?.playerId ?? state.card?.selectedMemberId ?? '';
  }
  if (
    state.screen === 'card'
    || state.screen === 'announce'
    || state.screen === 'add'
    || state.screen === 'requests'
  ) {
    return `${state.card?.clanId ?? ''}:${state.card?.tab ?? ''}`;
  }
  return '';
}

export const CLAN_COIN_HTML = '<span class="mc-clan-coin" aria-hidden="true"></span>';

export function clanIconGlyph(icon: string | undefined): string {
  return isClanIconId(icon) ? CLAN_ICON_GLYPH[icon] : '⚔';
}

export function clanIconHtml(icon: string | undefined, extraClass = ''): string {
  const id = isClanIconId(icon) ? icon : 'swords';
  return `<span class="mc-clan-icon ${extraClass}" aria-hidden="true">${clanIconGlyph(id)}</span>`;
}

export function clanRankHtml(rank: number): string {
  const inner = rank === 1
    ? '<span class="mc-clan-trophy mc-clan-trophy-1" aria-label="#1"><span class="mc-clan-cup-emoji">🏆</span><b>1</b></span>'
    : rank === 2
      ? '<span class="mc-clan-trophy mc-clan-trophy-2" aria-label="#2"><span class="mc-clan-cup-emoji">🏆</span><b>2</b></span>'
      : rank === 3
        ? '<span class="mc-clan-trophy mc-clan-trophy-3" aria-label="#3"><span class="mc-clan-cup-emoji">🏆</span><b>3</b></span>'
        : rank > 0
          ? `<span class="mc-clan-rank">#${rank}</span>`
          : '<span class="mc-clan-rank"></span>';
  return `<span class="mc-clan-rank-col">${inner}</span>`;
}

export function clanBalanceHtml(label: string): string {
  return `<span class="mc-clan-balance">${CLAN_COIN_HTML}<span>${label} МК</span></span>`;
}

export function clanMembersHtml(count: number, maxMembers = CLAN_MAX_MEMBERS): string {
  return `<span class="mc-clan-count">${count}/${maxMembers}</span>`;
}

export function clanCrestHtml(appearance: {
  backgroundId?: string;
  frameId?: string;
  emblemStyleId?: string;
  emblemIcon?: string;
} | undefined, fallbackIcon?: string): string {
  const background = appearance?.backgroundId ?? 'bg_plain';
  const frame = appearance?.frameId ?? 'frame_plain';
  const style = appearance?.emblemStyleId ?? 'emblem_plain';
  const icon = appearance?.emblemIcon ?? fallbackIcon;
  return `<span class="mc-clan-crest mc-clan-crest-${background} mc-clan-crest-${frame} mc-clan-crest-${style}" aria-hidden="true">${clanIconHtml(icon, icon === 'swords' ? 'is-swords' : '')}</span>`;
}

// Reuse the cloth painted in the world. Only known designs enter this bounded cache.
const bannerPreviews = new Map<string, string>();
export function clanBannerHtml(id: string): string {
  if (!CLAN_BANNER_IDS.some((known) => known === id)) return '';
  const url = bannerPreviews.get(id) ?? clanBannerPreviewDataUrl(id);
  if (!url) return '';
  bannerPreviews.set(id, url);
  return `<img class="mc-clan-banner" alt="${clanAppearanceLabel(id)}" src="${url}" draggable="false">`;
}

const CLAN_CATEGORY_LABEL: Record<string, string> = {
  RESOURCES: 'Ресурсы',
  MOB_HUNT: 'Охота',
  PVP: 'PvP',
  ACTIVE_TIME: 'Активность',
  EXPLORATION: 'Исследование',
  BUILDING: 'Строительство',
  TRADE_ECONOMY: 'Торговля',
};

const CLAN_STATUS_LABEL: Record<string, string> = {
  available: 'доступно',
  in_progress: 'в процессе',
  complete: 'выполнено',
  expired: 'истекло',
  xp_cap: 'лимит XP исчерпан',
};

const CLAN_LEDGER_LABEL: Record<string, string> = {
  member_deposit: 'Взнос',
  weekly_maintenance: 'Содержание',
  inactive_restoration: 'Восстановление',
  banner_change: 'Смена знамени',
};

const CLAN_APPEARANCE_LABEL: Record<string, string> = {
  bg_plain: 'Простой фон',
  bg_forest: 'Лесной фон',
  bg_dusk: 'Сумеречный фон',
  bg_ember: 'Угольный фон',
  bg_royal: 'Королевский фон',
  frame_plain: 'Простая рамка',
  frame_oak: 'Дубовая рамка',
  frame_iron: 'Железная рамка',
  frame_gold: 'Золотая рамка',
  frame_obsidian: 'Обсидиановая рамка',
  emblem_plain: 'Простая эмблема',
  emblem_round: 'Круглая эмблема',
  emblem_kite: 'Каплевидная эмблема',
  emblem_banneret: 'Вымпел',
  emblem_seal: 'Печать',
};

export function clanDifficultyLabel(difficulty: string): string {
  if (difficulty === 'EASY') return 'лёгкое';
  if (difficulty === 'MEDIUM') return 'среднее';
  if (difficulty === 'HARD') return 'сложное';
  return difficulty;
}

export function clanCategoryLabel(category: string): string {
  return CLAN_CATEGORY_LABEL[category] ?? category;
}

export function clanTaskStatusLabel(status: string): string {
  return CLAN_STATUS_LABEL[status] ?? status;
}

export function clanLedgerTypeLabel(type: string): string {
  return CLAN_LEDGER_LABEL[type] ?? type;
}

export function clanAppearanceLabel(id: string): string {
  if (id.startsWith('BANNER-')) return `Знамя ${id.slice(7)}`;
  return CLAN_APPEARANCE_LABEL[id] ?? id;
}

export function clanProgressBarHtml(label: string, current: number, max: number): string {
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(100, Math.round((current / safeMax) * 100)));
  const caption = label ? `<div class="mc-clan-progress-label">${label}</div>` : '';
  return `<div class="mc-clan-progress">${caption}<div class="mc-clan-progress-track"><div class="mc-clan-progress-fill" style="width:${pct}%"></div></div></div>`;
}

export function clanTipAttr(text: string): string {
  return `data-clan-tip="${text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`;
}

export function clanTipButtonHtml(text: string): string {
  return `<button type="button" class="mc-clan-tip" ${clanTipAttr(text)} aria-label="Подробнее">i</button>`;
}

export function clanCategoryIcon(category: string): string {
  switch (category) {
    case 'RESOURCES': return 'resources';
    case 'MOB_HUNT': return 'hunt';
    case 'PVP': return 'duels';
    case 'ACTIVE_TIME': return 'time';
    case 'EXPLORATION': return 'appearance';
    case 'BUILDING': return 'overview';
    case 'TRADE_ECONOMY': return 'treasury';
    default: return 'tasks';
  }
}

export function clanLedgerGlyph(type: string): string {
  if (type === 'member_deposit') return '●';
  if (type === 'weekly_maintenance') return '▤';
  if (type === 'inactive_restoration') return '✚';
  if (type === 'banner_change') return '⚑';
  return '•';
}

export function clanLedgerTimeLabel(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function clanRowLabel(row: Pick<NetworkClanRow, 'icon' | 'name'>): string {
  return `${clanIconGlyph(row.icon)} ${row.name}`;
}

export function clanJoinDisabled(state: ServerClanMessage['card']): boolean {
  if (!state || state.isMember) return true;
  return state.joinState !== 'none' && state.joinState !== 'invited';
}

export function clanJoinCaption(state: ServerClanMessage['card']): string {
  if (!state) return 'Вступление недоступно';
  if (state.joinState === 'invited') return 'Вступить';
  if (state.joinState === 'sent') return 'Заявка отправлена';
  if (state.joinState === 'full') return 'Клан заполнен';
  if (state.joinState === 'other-clan') return state.joinLabel ?? 'Вы уже состоите в другом клане.';
  return state.joinState === 'none' ? 'Подать заявку' : 'Вы уже в клане';
}

export function showsClanBack(screen: ServerClanMessage['screen'], source?: 'menu'): boolean {
  if (source === 'menu' && (screen === 'ranking' || screen === 'create' || screen === 'card' || screen === 'accept')) return true;
  return screen === 'card'
    || screen === 'create-confirm'
    || screen === 'invite-confirm'
    || screen === 'accept'
    || screen === 'accept-confirm'
    || screen === 'makeleader-confirm'
    || screen === 'kick-confirm'
    || screen === 'requests'
    || screen === 'request-confirm'
    || screen === 'join-confirm'
    || screen === 'replace-request-confirm'
    || screen === 'member-card'
    || screen === 'transfer-confirm'
    || screen === 'announce'
    || screen === 'set-base-confirm';
}

export function clanIconIds(): readonly ClanIconId[] {
  return CLAN_ICON_IDS;
}

export function clanSortButtonsHtml(current: 'money' | 'kills' | undefined, attr: string): string {
  const moneyOn = current !== 'kills';
  return `<div class="mc-clan-sort" role="group" aria-label="Сортировка">
    <button type="button" class="mc-ah-btn${moneyOn ? ' is-on' : ''}" ${attr}="money">По монетам</button>
    <button type="button" class="mc-ah-btn${!moneyOn ? ' is-on' : ''}" ${attr}="kills">По убийствам</button>
  </div>`;
}

export function clanKillsHtml(label: string): string {
  return `<span class="mc-clan-kills">${label}</span>`;
}

export { formatCompactMegacoins, isClanIconId };
