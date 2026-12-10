import { LOCAL_SERVER_PRESETS, MAX_PLAYER_NAME_LENGTH, MIN_PLAYER_NAME_LENGTH, type LocalServerName } from '../../shared/config';
import type { ServerCardStatus, ServerStatusMap } from '../net/AnarchyClient';
import { playerNicknameError } from '../../shared/playerName';
import { serverLogoUrl } from './gameMenuGui';

export type MenuServerCaptionTone = 'danger' | 'warning' | 'positive' | 'info' | 'accent';

export interface MenuServerCaption {
  text: string;
  tone: MenuServerCaptionTone;
}

export interface MenuServerEntry {
  id: LocalServerName;
  name: string;
  captions: readonly MenuServerCaption[];
  signal: number;
}

export interface MenuServerRow extends MenuServerEntry {
  selected: boolean;
  phase: ServerCardStatus['phase'];
  /** Set when the probe finished with unavailable, including a world that is still starting. */
  reason?: Extract<ServerCardStatus, { phase: 'unavailable' }>['reason'];
  /** True only after a successful ready status. An empty server is still reachable. */
  reachable: boolean;
  label: string;
  connectable: boolean;
}

export interface ControlBinding {
  action: string;
  key: string;
  note?: string;
}

export interface ControlSection {
  title: string;
  bindings: readonly ControlBinding[];
}

export interface MobileControlItem {
  action: string;
  control: string;
  note?: string;
}

export const ONLINE_NICKNAME_HINT = `${MIN_PLAYER_NAME_LENGTH}–${MAX_PLAYER_NAME_LENGTH} символов · только A–Z и 0–9`;
export const ONLINE_NICKNAME_SAVED = 'Сохранено';
export const ONLINE_CHECK_LABEL = 'Проверка…';
export const ONLINE_STARTING_LABEL = 'Сервер запускается';
export const ONLINE_UNAVAILABLE_LABEL = 'Не удалось связаться';
export const ONLINE_UNCONFIGURED_LABEL = 'Сервер пока недоступен';
export const ONLINE_STATUS_ERROR = 'Не удалось проверить соединение с некоторыми игровыми серверами. Проверьте интернет и попробуйте ещё раз.';
export const ONLINE_CONNECT_ERROR = 'Не удалось подключиться к игровому серверу. Проверьте интернет или попробуйте позже.';

export interface OnlineNicknameMessage {
  text: string;
  tone: 'help' | 'error' | 'saved';
  canSave: boolean;
}

/** Button and helper state for the online nickname strip. Errors stay hidden until submit. */
export function onlineNicknameMessage(input: {
  draft: string;
  saved?: string;
  submitError?: string;
  savedFlash?: boolean;
}): OnlineNicknameMessage {
  const error = playerNicknameError(input.draft);
  const canSave = error === undefined && input.draft !== (input.saved ?? '');
  if (input.savedFlash) return { text: ONLINE_NICKNAME_SAVED, tone: 'saved', canSave: false };
  if (input.submitError) return { text: input.submitError, tone: 'error', canSave };
  return { text: ONLINE_NICKNAME_HINT, tone: 'help', canSave };
}

const MENU_SERVER_COPY: Record<LocalServerName, Omit<MenuServerEntry, 'id'>> = {
  anarchy: {
    name: 'Анархия PvP',
    captions: [
      { text: 'приваты взрываются', tone: 'warning' },
      { text: 'гриф разрешён', tone: 'danger' },
      { text: 'полная свобода и хаос', tone: 'accent' },
    ],
    signal: 4,
  },
  survival: {
    name: 'Выживание PvP',
    captions: [
      { text: 'приват — твоя защита', tone: 'warning' },
      { text: 'честное выживание с PvP', tone: 'danger' },
      { text: 'строй базу и сражайся', tone: 'info' },
    ],
    signal: 4,
  },
  peaceful: {
    name: 'Выживание Мирный',
    captions: [
      { text: 'PvP только на арене', tone: 'warning' },
      { text: 'спокойное выживание и строительство', tone: 'positive' },
      { text: 'без сражений в открытом мире', tone: 'info' },
    ],
    signal: 4,
  },
};

/** Display rows for the online menu. Endpoints stay in LOCAL_SERVER_PRESETS. */
export const MENU_SERVER_ENTRIES: readonly MenuServerEntry[] = (
  Object.keys(LOCAL_SERVER_PRESETS) as LocalServerName[]
).map((id) => ({ id, ...MENU_SERVER_COPY[id] }));

export function isMenuServerId(id: string): id is LocalServerName {
  return Object.prototype.hasOwnProperty.call(LOCAL_SERVER_PRESETS, id);
}

function rowPhase(status: ServerCardStatus | undefined): ServerCardStatus['phase'] {
  if (!status || status.phase === 'aborted') return 'checking';
  return status.phase;
}

export function onlineServerRows(
  statuses: Partial<ServerStatusMap> | undefined,
  selectedId: LocalServerName,
): readonly MenuServerRow[] {
  return MENU_SERVER_ENTRIES.map((server) => {
    const live = statuses?.[server.id];
    const phase = rowPhase(live);
    const reason = live?.phase === 'unavailable' ? live.reason : undefined;
    const starting = reason === 'not_ready';
    const reachable = phase === 'available';
    const label = phase === 'available' && live?.phase === 'available'
      ? `${live.online} / ${live.maxPlayers}`
      : starting
        ? ONLINE_STARTING_LABEL
        : phase === 'unavailable'
          ? ONLINE_UNAVAILABLE_LABEL
          : phase === 'not_configured'
            ? ONLINE_UNCONFIGURED_LABEL
            : ONLINE_CHECK_LABEL;
    return {
      ...server,
      selected: server.id === selectedId,
      phase,
      ...(reason ? { reason } : {}),
      reachable,
      signal: reachable ? server.signal : 0,
      label,
      connectable: phase === 'available' || (phase === 'unavailable' && !starting),
    };
  });
}

export function onlineStatusNeedsRetry(statuses: Partial<ServerStatusMap> | undefined): boolean {
  if (!statuses) return false;
  return Object.values(statuses).some((status) => status?.phase === 'unavailable' && status.reason !== 'not_ready');
}

/** State class shared by the first render and later in-place updates. */
export function serverRowStateClass(row: Pick<MenuServerRow, 'phase' | 'reason'>): string {
  if (row.reason === 'not_ready') return 'is-starting';
  if (row.phase === 'unavailable') return 'is-offline';
  if (row.phase === 'not_configured') return 'is-unconfigured';
  if (row.phase === 'checking' || row.phase === 'aborted') return 'is-checking';
  return '';
}

function escapeMenuText(value: string): string {
  return value.replace(/[&<>"']/g, (character) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character
  ));
}

const SERVER_LOGO_FILE: Record<LocalServerName, string> = {
  anarchy: 'anarchy_voxel.png',
  survival: 'survival_pvp_voxel.png',
  peaceful: 'peaceful_pickaxe_voxel.png',
};

const SERVER_BANNER_FILE: Record<LocalServerName, string> = {
  anarchy: 'anarchy_banner.png',
  survival: 'survival_pvp_banner.png',
  peaceful: 'peaceful_banner.png',
};

function serverIconHtml(id: LocalServerName): string {
  return `<img class="server-icon-image" src="${escapeMenuText(serverLogoUrl(SERVER_LOGO_FILE[id]))}" alt="" aria-hidden="true" />`;
}

function serverBannerHtml(id: LocalServerName): string {
  return `<span class="server-banner" aria-hidden="true"><img src="${escapeMenuText(serverLogoUrl(SERVER_BANNER_FILE[id]))}" alt="" /></span>`;
}

function serverCaptionsHtml(server: MenuServerRow): string {
  const label = server.captions.map((caption) => caption.text).join('. ');
  const lines = server.captions.map((caption, index) => `
        <small class="server-caption tone-${caption.tone}" style="--caption-index:${index}" aria-hidden="true">${escapeMenuText(caption.text)}</small>`).join('');
  return `<span class="server-caption-cycle" aria-label="${escapeMenuText(label)}">${lines}
      </span>`;
}

export function renderOnlineServerRows(
  statuses: Partial<ServerStatusMap> | undefined,
  selectedId: LocalServerName,
): string {
  return onlineServerRows(statuses, selectedId).map((server) => {
    const stateClass = serverRowStateClass(server);
    return `
      <button type="button" class="server-row${server.selected ? ' selected' : ''}${stateClass ? ` ${stateClass}` : ''}" data-server-id="${server.id}" data-server-phase="${server.phase}"${server.reason ? ` data-server-reason="${server.reason}"` : ''} aria-pressed="${server.selected}">
        ${serverBannerHtml(server.id)}
        <span class="server-icon server-icon--${server.id}">${serverIconHtml(server.id)}</span>
        <span class="server-copy"><strong>${escapeMenuText(server.name)}</strong>${serverCaptionsHtml(server)}</span>
        <span class="server-status"><span class="server-players-icon" aria-hidden="true"></span><span class="server-online">${escapeMenuText(server.label)}</span><span class="signal-bars" aria-label="Уровень соединения ${server.signal} из 5">${Array.from({ length: 5 }, (_, bar) => `<i class="${bar < server.signal ? 'on' : ''}"></i>`).join('')}</span></span>
      </button>`;
  }).join('');
}

export const DESKTOP_CONTROL_SECTIONS: readonly ControlSection[] = [
  {
    title: 'Движение',
    bindings: [
      { action: 'Движение', key: 'WASD' },
      { action: 'Обзор', key: 'Мышь' },
      { action: 'Прыжок', key: 'Space' },
      { action: 'Присесть', key: 'Shift' },
      { action: 'Полёт', key: 'Двойной Space', note: 'Творческий режим' },
      { action: 'Снизиться в полёте', key: 'Shift', note: 'Творческий режим' },
      { action: 'Ускорить полёт', key: 'Ctrl', note: 'Творческий режим' },
    ],
  },
  {
    title: 'Игровой процесс',
    bindings: [
      { action: 'Атака / ломать блок', key: 'ЛКМ' },
      { action: 'Использовать / поставить блок', key: 'ПКМ' },
      { action: 'Инвентарь', key: 'E' },
      { action: 'Камера', key: 'C' },
      { action: 'Меню', key: 'M' },
      { action: 'Чат', key: 'T' },
      { action: 'Команда', key: '/' },
      { action: 'Выбросить предмет', key: 'Q' },
      { action: 'Выбрать слот', key: '1–9 / колесо' },
      { action: 'Пауза / назад', key: 'Tab / Esc' },
    ],
  },
] as const;

export const MOBILE_CONTROL_ITEMS: readonly MobileControlItem[] = [
  {
    action: 'Движение',
    control: 'Левый стик',
    note: 'Сильное отклонение вперёд включает бег.',
  },
  { action: 'Обзор', control: 'Свайп по экрану' },
  {
    action: 'Прыжок',
    control: 'Кнопка прыжка',
    note: 'В выживании двойное касание включает или выключает непрерывные прыжки.',
  },
  { action: 'Полёт', control: 'Двойное касание прыжка', note: 'В творческом режиме.' },
  {
    action: 'Присесть / снизиться',
    control: 'Кнопка приседания',
    note: 'На земле — переключатель. В полёте удерживайте для снижения.',
  },
  { action: 'Инвентарь', control: 'Кнопка рюкзака' },
  {
    action: 'Атака / действие',
    control: 'Короткое касание',
    note: 'Действие выбирается по цели и предмету.',
  },
  {
    action: 'Ломать / использовать',
    control: 'Удержание',
    note: 'Удерживайте для добычи блока, еды или натягивания лука.',
  },
  {
    action: 'Лук',
    control: 'Удержание + свайп',
    note: 'Во время натяжения камера продолжает вращаться; выстрел идёт по центру при отпускании.',
  },
  { action: 'Автопрыжок', control: 'Автоматически', note: 'На земле при движении в препятствие.' },
] as const;

export const MOBILE_CONTROL_FOOTNOTE = 'На телефоне рекомендуется альбомная ориентация.';

export function formatPlayTime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours} ч ${minutes} мин`;
  if (minutes > 0) return `${minutes} мин`;
  return 'меньше минуты';
}

export function formatSettingValue(name: string, value: number): string {
  if (name === 'volume') return `${Math.round(value * 100)}%`;
  if (name === 'sensitivity') return value.toFixed(4);
  if (name === 'renderDistance') return `${Math.round(value)} чанка`;
  if (name === 'fov') return `${Math.round(value)}°`;
  return String(value);
}
