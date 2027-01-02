import { formatMegacoinAmount } from '../shared/megacoins';
import { parseAdminBalance } from './balanceInput';

type Screen = 'home' | 'players' | 'player' | 'economy' | 'antidupe' | 'autoclicker' | 'journal' | 'server';

interface Session {
  adminId: string;
  csrfToken: string;
  serverMode: string;
  worldId: string;
}

interface PlayerRow {
  playerId: string;
  name: string;
  online: boolean;
  gamemode: string;
}

const NAV: Array<{ id: Screen; label: string }> = [
  { id: 'players', label: 'Игроки' },
  { id: 'economy', label: 'Экономика' },
  { id: 'antidupe', label: 'Антидюп' },
  { id: 'autoclicker', label: 'Автокликер' },
  { id: 'journal', label: 'Журнал' },
  { id: 'server', label: 'Сервер' },
];

const requestIds = new Map<string, string>();
let session: Session | null = null;
let screen: Screen = 'home';
let viewGen = 0;
let selectedId = '';
let detailGen = 0;
let busy = false;
let pollTimer = 0;

export function createAdminApp(root: HTMLElement, fetchImpl: typeof fetch = fetch): void {
  const call = fetchImpl;
  void boot();

  async function boot(): Promise<void> {
    try {
      session = await api<Session>('/admin/api/me');
      screen = 'home';
    } catch {
      session = null;
    }
    render();
  }

  function render(): void {
    viewGen += 1;
    root.replaceChildren();
    const wrap = el('div', 'wrap');
    const panel = el('section', 'panel');
    const title = el('h1', undefined, 'МЕГАКРАФТ ОНЛАЙН');
    const mark = document.createElement('img');
    mark.className = 'mark';
    mark.alt = '';
    mark.src = '/admin/icons/icon_spawn.png';
    const head = el('div', 'row');
    head.append(mark, title);
    panel.append(head);
    if (!session) panel.append(loginForm());
    else {
      panel.append(el('p', 'muted', `Администратор: ${session.adminId}. Режим: ${session.serverMode}.`));
      panel.append(nav());
      panel.append(view());
    }
    wrap.append(panel);
    root.append(wrap);
    schedulePoll(viewGen);
  }

  function loginForm(): HTMLElement {
    const form = document.createElement('form');
    const sub = el('h2', undefined, 'Панель администратора');
    const label = document.createElement('label');
    label.append(el('span', undefined, 'Секретный ключ'));
    const input = document.createElement('input');
    input.type = 'password';
    input.autocomplete = 'current-password';
    input.maxLength = 200;
    label.append(input);
    const button = document.createElement('button');
    button.type = 'submit';
    button.textContent = 'Войти';
    const message = el('p', 'bad');
    form.append(sub, label, button, message);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      button.disabled = true;
      void api<Session>('/admin/api/login', {
        method: 'POST',
        body: JSON.stringify({ secret: input.value }),
      }).then((next) => {
        input.value = '';
        session = next;
        screen = 'home';
        render();
      }).catch((error: unknown) => {
        message.textContent = error instanceof SessionEnded
          ? 'Сессия завершена. Войдите снова.'
          : 'Не удалось получить данные';
        button.disabled = false;
      });
    });
    return form;
  }

  function nav(): HTMLElement {
    const bar = el('div', 'nav');
    for (const item of NAV) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.label;
      if (screen === item.id) button.className = 'selected';
      button.addEventListener('click', () => {
        screen = item.id;
        render();
      });
      bar.append(button);
    }
    const out = document.createElement('button');
    out.type = 'button';
    out.textContent = 'Выход';
    out.addEventListener('click', () => {
      void api('/admin/api/logout', { method: 'POST', body: '{}' }).then(() => {
        session = null;
        screen = 'home';
        render();
      }).catch(() => {
        session = null;
        render();
      });
    });
    bar.append(out);
    return bar;
  }

  function view(): HTMLElement {
    const body = el('div', 'admin-screen');
    if (screen === 'home') {
      body.append(el('h2', undefined, 'Панель администратора'));
      body.append(el('p', undefined, 'Этот процесс показывает только свой режим. Общей панели на три мира нет.'));
      return body;
    }
    body.append(el('p', 'muted', 'Загрузка...'));
    if (screen === 'players') void loadPlayers(body);
    else if (screen === 'player') void loadPlayer(body);
    else if (screen === 'economy') void loadEconomy(body);
    else if (screen === 'antidupe') void loadAntiDupe(body);
    else if (screen === 'autoclicker') void loadAutoclicker(body);
    else if (screen === 'journal') void loadJournal(body);
    else void loadServer(body);
    return body;
  }

  async function loadPlayers(body: HTMLElement): Promise<void> {
    const gen = viewGen;
    body.replaceChildren();
    body.append(el('h2', undefined, 'Игроки'));
    const search = document.createElement('input');
    search.placeholder = 'Ник или playerId';
    search.maxLength = 64;
    const list = el('div', 'list');
    const more = document.createElement('button');
    more.type = 'button';
    more.textContent = 'Показать ещё';
    more.hidden = true;
    let query = '';
    let cursor = '';
    const seen = new Set<string>();
    const draw = (rows: PlayerRow[], append: boolean) => {
      if (!append) {
        list.replaceChildren();
        seen.clear();
      }
      const fresh = rows.filter((row) => !seen.has(row.playerId));
      if (!append && fresh.length === 0) list.append(el('p', 'muted', 'Записей пока нет'));
      for (const row of fresh) {
        seen.add(row.playerId);
        const line = el('div', 'row');
        const main = el('div');
        main.append(el('strong', undefined, row.name));
        main.append(el('div', 'muted', `${row.online ? 'в сети' : 'не в сети'} · ${row.gamemode} · ${row.playerId}`));
        const open = document.createElement('button');
        open.type = 'button';
        open.textContent = 'Открыть';
        open.addEventListener('click', () => {
          selectedId = row.playerId;
          screen = 'player';
          render();
        });
        line.append(main, open);
        list.append(line);
      }
    };
    const load = async (append: boolean) => {
      const params = new URLSearchParams({ limit: '20' });
      if (query) params.set('q', query);
      if (append && cursor) params.set('cursor', cursor);
      const page = await readJson<{ players: PlayerRow[]; nextCursor?: string }>(`/admin/api/players?${params}`);
      if (gen !== viewGen || screen !== 'players') return;
      if (!page.ok) {
        if (!append) list.replaceChildren(el('p', 'bad', page.message));
        more.hidden = true;
        return;
      }
      draw(page.data.players ?? [], append);
      cursor = page.data.nextCursor ?? '';
      more.hidden = cursor === '';
    };
    search.addEventListener('change', () => {
      query = search.value.trim();
      cursor = '';
      void load(false);
    });
    more.addEventListener('click', () => { void load(true); });
    body.append(search, list, more);
    await load(false);
  }

  async function loadPlayer(body: HTMLElement): Promise<void> {
    const gen = ++detailGen;
    const loaded = await readJson<Record<string, unknown>>(`/admin/api/player/${encodeURIComponent(selectedId)}`);
    if (gen !== detailGen || screen !== 'player') return;
    body.replaceChildren();
    body.append(backButton());
    if (!loaded.ok) {
      body.append(el('p', 'bad', loaded.message));
      return;
    }
    const data = loaded.data;
    body.append(el('h2', undefined, String(data.name ?? '')));
    const ban = data.ban as { banned?: boolean; reason?: string } | undefined;
    body.append(el('p', ban?.banned ? 'bad' : 'ok-text', ban?.banned ? `Бан: ${ban.reason ?? 'да'}` : 'Бан: нет'));
    body.append(el('p', undefined, `playerId: ${String(data.playerId ?? '')}`));
    body.append(el('p', undefined, data.online ? 'В сети' : 'Не в сети'));
    body.append(el('p', undefined, `Режим: ${String(data.gamemode ?? '')}`));
    body.append(el('p', undefined, `Баланс: ${formatMegacoinAmount(Number(data.balance ?? 0))}`));
    if (typeof data.health === 'number') body.append(el('p', undefined, `Здоровье: ${data.health}`));
    const position = data.position as { x?: number; y?: number; z?: number } | undefined;
    if (position) body.append(el('p', undefined, `Координаты: ${position.x}, ${position.y}, ${position.z}`));
    body.append(el('p', undefined, `Ревизия инвентаря: ${String(data.inventoryRevision ?? 'Нет данных')}`));
    if (data.containerKind) body.append(el('p', undefined, `Контейнер: ${String(data.containerKind)}`));
    const stacks = stackLines(data.inventory);
    const items = el('div', 'list');
    if (stacks.length === 0) items.append(el('p', 'muted', 'Записей пока нет'));
    for (const line of stacks) items.append(el('div', 'meta', line));
    body.append(items);
    body.append(moderation(String(data.playerId ?? ''), Boolean(data.online)));
  }

  function moderation(playerId: string, online: boolean): HTMLElement {
    const box = el('div');
    const reason = document.createElement('input');
    reason.placeholder = 'Причина';
    reason.maxLength = 200;
    const actions = el('div', 'actions');
    if (online) actions.append(actionButton('Кикнуть', 'danger', `kick:${playerId}`, () => postPlayer(playerId, 'kick', reason.value)));
    actions.append(actionButton('Бан по playerId', 'danger', `ban:${playerId}`, () => postPlayer(playerId, 'ban', reason.value)));
    actions.append(actionButton('Снять бан', '', `unban:${playerId}`, () => postPlayer(playerId, 'unban', reason.value)));
    const note = el('p', 'muted', 'Бан привязан к playerId этого мира. Новый session token создаёт другой id. Это не запрет по нику и не запрет по IP.');
    box.append(reason, actions, note);
    return box;
  }

  async function loadEconomy(body: HTMLElement): Promise<void> {
    body.replaceChildren();
    body.append(el('h2', undefined, 'Экономика'));
    const id = document.createElement('input');
    id.placeholder = 'playerId';
    id.maxLength = 64;
    const target = document.createElement('input');
    target.placeholder = 'Новый баланс';
    target.inputMode = 'numeric';
    const reason = document.createElement('input');
    reason.placeholder = 'Причина';
    reason.maxLength = 200;
    const note = el('p', 'bad');
    const out = el('div');
    let shownId = '';
    let shownBalance: number | undefined;
    const show = document.createElement('button');
    show.type = 'button';
    show.textContent = 'Показать';
    show.addEventListener('click', () => {
      const playerId = id.value.trim();
      void readJson<{ balance: number; backend: string; entries: Array<Record<string, unknown>> }>(
        `/admin/api/economy?playerId=${encodeURIComponent(playerId)}`,
      ).then((page) => {
        out.replaceChildren();
        if (!page.ok) {
          shownBalance = undefined;
          out.append(el('p', 'bad', page.message));
          return;
        }
        shownId = playerId;
        shownBalance = page.data.balance;
        out.append(el('p', undefined, `Баланс: ${formatMegacoinAmount(page.data.balance)}. Источник: ${page.data.backend}. Режим: ${session?.serverMode ?? ''}.`));
        if (page.data.entries.length === 0) out.append(el('p', 'muted', 'Записей пока нет'));
        for (const entry of page.data.entries) {
          const when = typeof entry.timestamp === 'number' ? new Date(entry.timestamp).toISOString() : '';
          const signed = entry.type === 'withdraw' ? `-${entry.amount}` : `+${entry.amount}`;
          const related = entry.relatedPlayerId ? ` · ${entry.relatedPlayerId}` : '';
          const op = entry.transactionId ? ` · ${entry.transactionId}` : '';
          out.append(el('div', 'meta', `${when} ${String(entry.reason ?? '')} ${signed} → ${String(entry.balanceAfter ?? '')}${related}${op}`));
        }
      });
    });
    const apply = actionButton('Установить баланс', 'ok', 'adjust', async () => {
      note.textContent = '';
      const playerId = id.value.trim();
      const parsed = parseAdminBalance(target.value);
      const why = reason.value.trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(playerId)) {
        note.textContent = 'Укажите playerId.';
        return;
      }
      if (!parsed.ok) {
        note.textContent = parsed.message;
        return;
      }
      if (why === '' || why.length > 200) {
        note.textContent = 'Укажите причину.';
        return;
      }
      if (shownId !== playerId || shownBalance === undefined) {
        note.textContent = 'Сначала покажите текущий баланс.';
        return;
      }
      const delta = parsed.value - shownBalance;
      const sign = delta > 0 ? `+${delta}` : String(delta);
      const accepted = window.confirm(
        `Игрок: ${playerId}\nРежим: ${session?.serverMode ?? ''}\nТекущий баланс: ${shownBalance}\nНовый баланс: ${parsed.value}\nИзменение: ${sign}\nПричина: ${why}`,
      );
      if (!accepted) return;
      const key = `adjust:${playerId}:${parsed.value}:${why}`;
      const result = await api<{ ok?: boolean; balance?: number }>(`/admin/api/economy/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          playerId,
          balance: parsed.value,
          reason: why,
          requestId: requestIdFor(key),
        }),
      });
      requestIds.delete(key);
      if (typeof result.balance !== 'number') throw new Error('no-balance');
      shownBalance = result.balance;
      out.prepend(el('p', 'ok-text', `Баланс: ${formatMegacoinAmount(result.balance)}`));
    });
    body.append(id, target, reason, note, show, apply, out);
  }

  async function loadAntiDupe(body: HTMLElement): Promise<void> {
    const incidents = await readJson<{ incidents: Array<Record<string, unknown>> }>('/admin/api/incidents');
    const resources = await readJson<{
      knownGaps: string[];
      scanned: boolean;
      resources: Array<Record<string, unknown>>;
      anomalies: Array<Record<string, unknown>>;
    }>('/admin/api/resources');
    if (screen !== 'antidupe') return;
    body.replaceChildren();
    body.append(el('h2', undefined, 'Антидюп'));
    if (!incidents.ok) {
      body.append(el('p', 'bad', incidents.message));
      return;
    }
    if (!resources.ok) {
      body.append(el('p', 'bad', resources.message));
      return;
    }
    body.append(el('p', 'muted', 'Это наблюдения, не приговор. Автоматического изъятия и бана нет.'));
    const gaps = resources.data.knownGaps ?? [];
    body.append(el('p', undefined, gaps.length ? `Известные пробелы: ${gaps.join(', ')}` : 'Известные пробелы: Нет данных'));
    const list = el('div', 'list');
    const rows = incidents.data.incidents ?? [];
    if (rows.length === 0) list.append(el('p', 'muted', 'Записей пока нет'));
    for (const row of rows) {
      const resolved = row.resolvedAt ? 'решено' : 'открыто';
      list.append(el('div', 'meta', `${String(row.category ?? '')} · ${resolved} · ${String(row.itemInstanceId ?? '')}`));
    }
    for (const row of resources.data.resources ?? []) {
      const current = row.current === null || row.current === undefined ? 'Нет данных' : String(row.current);
      list.append(el('div', 'meta', `${String(row.itemId)} ожидается ${String(row.expected)} сейчас ${current}`));
    }
    for (const row of resources.data.anomalies ?? []) {
      list.append(el('div', 'meta', `${String(row.status)} ${String(row.itemId)} +${String(row.unexplained)}`));
    }
    const button = actionButton('Проверить сейчас', '', 'recheck', async () => {
      await api('/admin/api/resources/recheck', {
        method: 'POST',
        body: JSON.stringify({ reason: 'ручная проверка', requestId: requestIdFor('recheck') }),
      });
      requestIds.delete('recheck');
      if (screen === 'antidupe') render();
    });
    body.append(list, button);
  }

  async function loadAutoclicker(body: HTMLElement): Promise<void> {
    const page = await readJson<{
      storage: string;
      persistent: boolean;
      incidents: Array<Record<string, unknown>>;
      enforcement?: {
        enabled?: boolean;
        policyVersion?: string;
        banDurationMs?: number;
        minSuspiciousDurationMs?: number;
        postgres?: boolean;
        banCacheSynced?: boolean;
        thresholds?: Record<string, unknown>;
        activeTemporaryBans?: Array<Record<string, unknown>>;
        lastDecisions?: Array<Record<string, unknown>>;
        intervalTraceEnabled?: boolean;
      };
    }>('/admin/api/autoclicker/incidents');
    if (screen !== 'autoclicker') return;
    body.replaceChildren();
    body.append(el('h2', undefined, 'Автокликер'));
    if (!page.ok) {
      body.append(el('p', 'bad', page.message));
      return;
    }
    body.append(el('p', 'muted', 'Наблюдения ритма PvP-нажатий. Это не доказанный факт использования программы. Автоматический бан возможен только при высокой уверенности и не является стопроцентным доказательством.'));
    const enforcement = page.data.enforcement;
    if (enforcement) {
      body.append(el('p', undefined, enforcement.enabled
        ? `Автоматическое наказание включено · политика ${String(enforcement.policyVersion ?? '')} · бан ${String(enforcement.banDurationMs ?? '')} мс · минимум наблюдения ${String(enforcement.minSuspiciousDurationMs ?? '')} мс`
        : 'Автоматическое наказание выключено. Детектор продолжает только наблюдение.'));
      if (enforcement.thresholds) {
        const t = enforcement.thresholds;
        body.append(el('p', 'muted', `Пороги: интервалы ≥ ${String(t.minIntervals ?? '')} · CV ≤ ${String(t.highConfidenceCv ?? '')} · MAD/median ≤ ${String(t.highConfidenceMadRatio ?? '')} · повтор ≥ ${String(t.highConfidenceRepeatedRatio ?? '')} · mode ≥ ${String(t.highConfidenceModeRatio ?? '')} · stdev ≤ ${String(t.highConfidenceStdevMs ?? '')} мс · медианы ≤ ${String(t.rhythmMedianTolerance ?? '')} · окна ≥ ${String(t.consecutiveHighConfidenceWindows ?? '')} · полнота серверных интервалов ≥ ${String(t.highConfidenceServerCoverage ?? '0.9')}`));
      }
      if (enforcement.enabled && enforcement.postgres === false) {
        body.append(el('p', 'muted', 'PostgreSQL недоступен: автоматический бан не применяется.'));
      }
      if (enforcement.postgres === true) {
        body.append(el('p', 'muted', enforcement.banCacheSynced
          ? 'Кэш банов синхронизирован с PostgreSQL.'
          : 'Кэш банов ещё не синхронизирован.'));
      }
      const decisions = enforcement.lastDecisions ?? [];
      if (decisions.length > 0) {
        body.append(el('p', undefined, 'Последние решения enforcement'));
        for (const decision of decisions) {
          const client = (decision.client ?? {}) as Record<string, unknown>;
          const server = (decision.server ?? {}) as Record<string, unknown>;
          body.append(el('div', 'meta', `Решение ${String(decision.decidedAt ?? '')} · игрок ${String(decision.playerId ?? '')} · соединение ${String(decision.connectionId ?? '')} · enforcement ${decision.enforcementEnabled === true ? 'включён' : 'выключен'} · PostgreSQL ${decision.postgresConfigured === true || decision.postgresAvailable === true ? 'сконфигурирован' : 'не сконфигурирован'} · кэш ${decision.banCacheSynced === true ? 'синхронизирован' : 'не синхронизирован'} · детектор ${String(decision.detectorStatus ?? '')} · действие ${String(decision.action ?? '')} · санкция ${String(decision.sanctionState ?? 'нет данных')} · причина ${String(decision.reason ?? '')} · отказ ${String(decision.refusalReason ?? 'нет')} · проваленные проверки ${Array.isArray(decision.failedGates) && decision.failedGates.length > 0 ? decision.failedGates.join(', ') : 'нет'} · Альтернативные диагностические метрики прошли: ${decision.diagnosticMetricsWouldPass === true ? 'да' : 'нет'} · события ${String(decision.analyzedEventCount ?? '')} · клиентские интервалы ${String(decision.validClientIntervals ?? '')} · серверные интервалы ${String(decision.validServerIntervals ?? '')}/${String(decision.consideredServerIntervals ?? 'нет данных')} · полнота сервера ${String(decision.validServerIntervalCoverage ?? 'нет данных')} · burst ${String(decision.ingressBurstCount ?? '')} · исключено серверных ${String(decision.excludedServerIntervals ?? '')} · сегмент ${String(decision.cleanSegmentDurationMs ?? '')} мс · качество клиента ${String(decision.clientEvidenceQuality ?? '')} · качество сервера ${String(decision.serverEvidenceQuality ?? '')} · клиент CV ${String(client.cv ?? 'нет данных')} MAD ${String(client.mad ?? 'нет данных')} медиана ${String(client.median ?? 'нет данных')} stdev ${String(client.stdev ?? 'нет данных')} повтор ${String(client.repeatedRatio ?? 'нет данных')} · сервер CV ${String(server.cv ?? 'нет данных')} MAD ${String(server.mad ?? 'нет данных')} медиана ${String(server.median ?? 'нет данных')} stdev ${String(server.stdev ?? 'нет данных')} повтор ${String(server.repeatedRatio ?? 'нет данных')} · batch ${String(decision.batchGroupsInSegment ?? '')} · missing/invalid сегмента ${String(decision.missingInSegment ?? '')}/${String(decision.invalidInSegment ?? '')} · lifetime missing/invalid ${String(decision.lifetimeMissingClientTelemetry ?? '')}/${String(decision.lifetimeInvalidClientTelemetry ?? '')} · окна ${String(decision.consecutiveWindows ?? '')} · эпизод ${String(decision.episodeDurationMs ?? '')} мс`));
        }
      } else {
        body.append(el('p', 'muted', 'Решений enforcement пока нет.'));
      }
      const bans = enforcement.activeTemporaryBans ?? [];
      if (bans.length > 0) {
        body.append(el('p', undefined, 'Активные автоматические временные баны'));
        for (const ban of bans) {
          const evidence = (ban.evidence ?? {}) as Record<string, unknown>;
          const applied = ban.appliedAt == null || ban.appliedAt === '' ? 'нет данных' : String(ban.appliedAt);
          const duration = ban.durationMs == null || ban.durationMs === '' ? 'нет данных' : `${String(ban.durationMs)} мс`;
          const detector = (evidence.detectorObservation ?? {}) as Record<string, unknown>;
          const clientMetrics = (evidence.clientMetrics ?? {}) as Record<string, unknown>;
          const serverMetrics = (evidence.serverMetrics ?? {}) as Record<string, unknown>;
          const enforcementLine = evidence.evidenceFormat === 'autoclicker-high-confidence-v2' || evidence.clientMetrics
            ? `High-confidence enforcement · формат ${String(evidence.evidenceFormat ?? 'autoclicker-high-confidence-v2')} · клиент CV ${String(clientMetrics.coefficientOfVariation ?? evidence.coefficientOfVariation ?? 'нет данных')} MAD/median ${String(clientMetrics.madOverMedian ?? 'нет данных')} stdev ${String(clientMetrics.standardDeviationMs ?? 'нет данных')} · сервер CV ${String(serverMetrics.coefficientOfVariation ?? 'нет данных')} MAD/median ${String(serverMetrics.madOverMedian ?? 'нет данных')} stdev ${String(serverMetrics.standardDeviationMs ?? 'нет данных')} · интервалы клиент/сервер ${String(evidence.validClientIntervals ?? evidence.validIntervalCount ?? 'нет данных')}/${String(evidence.validServerIntervals ?? evidence.validIntervalCount ?? 'нет данных')} · полнота сервера ${String(evidence.validServerIntervalCoverage ?? 'нет данных')} · burst ${String(evidence.ingressBurstCount ?? 'нет данных')} · ритм ${String(evidence.rhythmAgreement ?? 'нет данных')} · строгие окна ${String(evidence.consecutiveHighConfidenceEvaluations ?? 'нет данных')} · наблюдение ${String(evidence.observationDurationMs ?? 'нет данных')} мс`
            : `Legacy evidence · CV ${String(evidence.coefficientOfVariation ?? 'нет данных')} · MAD/median ${String(evidence.madOverMedian ?? 'нет данных')} · stdev ${String(evidence.standardDeviationMs ?? 'нет данных')} мс · повтор ${String(evidence.repeatedIntervalRatio ?? 'нет данных')} · mode ${String(evidence.modeNeighborhoodRatio ?? 'нет данных')} · интервалы ${String(evidence.validIntervalCount ?? 'нет данных')} · наблюдение ${String(evidence.observationDurationMs ?? 'нет данных')} мс · клиент ${String(evidence.clientEvidenceQuality ?? 'нет данных')} · сервер ${String(evidence.serverEvidenceQuality ?? 'нет данных')} · legacy detector score ${String(evidence.score ?? 'нет данных')} · признаки ${Array.isArray(evidence.triggeredFeatures) ? evidence.triggeredFeatures.join(', ') : 'нет данных'}`;
          const detectorLine = evidence.detectorObservation
            ? `Detector observation · статус ${String(detector.status ?? 'нет данных')} · score ${String(detector.score ?? 'нет данных')} · признаки ${Array.isArray(detector.triggeredFeatures) ? detector.triggeredFeatures.join(', ') : 'нет данных'} · ${String(detector.note ?? 'дополнительное наблюдение, не основание санкции')}`
            : '';
          body.append(el('div', 'meta', `Автоматический бан · ${String(ban.playerId ?? '')} · причина ${String(ban.reason ?? '')} · применён ${applied} · до ${String(ban.expiresAt ?? '')} · длительность ${duration} · ${enforcementLine}${detectorLine ? ` · ${detectorLine}` : ''}`));
        }
        body.append(el('p', 'muted', 'Снять временный бан можно во вкладке «Игроки» через существующее действие «Снять бан».'));
      }
    }
    if (enforcement?.intervalTraceEnabled === true) {
      const traceBox = el('div', 'meta');
      traceBox.append(el('p', undefined, 'DEV interval trace'));
      traceBox.append(el('p', 'muted', 'Сбор относительных интервалов включён только на DEV. Экспорт не содержит идентификаторов игрока.'));
      const playerField = document.createElement('input');
      playerField.placeholder = 'playerId тестовой сессии';
      const status = el('p', 'muted', '');
      const mark = async (label: string) => {
        try {
          await api('/admin/api/autoclicker/trace/mark', {
            method: 'POST',
            body: JSON.stringify({ playerId: playerField.value.trim(), label }),
          });
          status.textContent = `Маркер ${label} записан.`;
        } catch (error) {
          status.textContent = actionMessage(error);
        }
      };
      const exportTrace = async () => {
        try {
          const data = await api<Record<string, unknown>>(`/admin/api/autoclicker/trace?playerId=${encodeURIComponent(playerField.value.trim())}`);
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = 'autoclicker-interval-trace.json';
          document.body.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
          status.textContent = 'Trace сохранён локально.';
        } catch (error) {
          status.textContent = actionMessage(error);
        }
      };
      const manual = document.createElement('button');
      manual.type = 'button';
      manual.textContent = 'manual_start';
      manual.addEventListener('click', () => { void mark('manual_start'); });
      const autoStart = document.createElement('button');
      autoStart.type = 'button';
      autoStart.textContent = 'automation_start';
      autoStart.addEventListener('click', () => { void mark('automation_start'); });
      const autoEnd = document.createElement('button');
      autoEnd.type = 'button';
      autoEnd.textContent = 'automation_end';
      autoEnd.addEventListener('click', () => { void mark('automation_end'); });
      const download = document.createElement('button');
      download.type = 'button';
      download.textContent = 'Скачать trace JSON';
      download.addEventListener('click', () => { void exportTrace(); });
      traceBox.append(playerField, manual, autoStart, autoEnd, download, status);
      body.append(traceBox);
    } else if (enforcement) {
      body.append(el('p', 'muted', 'DEV interval trace выключен.'));
    }
    if (!page.data.persistent) {
      body.append(el('p', 'muted', 'PostgreSQL отключён: записи хранятся только в памяти этого процесса и не переживают перезапуск.'));
    }
    const list = el('div', 'list');
    const rows = page.data.incidents ?? [];
    if (rows.length === 0) list.append(el('p', 'muted', 'Записей пока нет'));
    for (const row of rows) {
      const evidence = (row.evidence ?? {}) as Record<string, unknown>;
      const card = el('div', 'meta');
      const text = el('div');
      text.append(el('div', undefined, `${String(row.playerName ?? '')} · ${String(row.playerId ?? '')}`));
      text.append(el('div', 'muted', `${String(row.serverMode ?? '')} · ${String(row.worldId ?? '')} · ${incidentStage(String(row.status ?? ''), enforcement?.activeTemporaryBans, String(row.playerId ?? ''))} · оценка ${String(row.score ?? '')}`));
      text.append(el('div', 'muted', `интервалы ${String(evidence.sampleCount ?? '')} · CPS ${String(evidence.cps ?? '')} · медиана ${String(evidence.medianIntervalMs ?? '')} мс · CV ${String(evidence.coefficientOfVariation ?? '')} · MAD/median ${String(evidence.madOverMedian ?? '')} · повтор ${String(evidence.repeatedIntervalRatio ?? '')}`));
      text.append(el('div', 'muted', `наблюдение ${String(evidence.durationMs ?? '')} мс · последнее ${String(row.lastSeenAt ?? '')}`));
      if (evidence.lastSuspiciousAt || evidence.lastAlertAt) {
        text.append(el('div', 'muted', `последнее подозрительное окно ${String(evidence.lastSuspiciousAt ?? evidence.lastAlertAt)}`));
      }
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = 'Подробнее';
      open.addEventListener('click', () => {
        void showAutoclickerDetail(body, String(row.caseId ?? ''));
      });
      card.append(text, open);
      list.append(card);
    }
    body.append(list);
  }

  async function showAutoclickerDetail(body: HTMLElement, caseId: string): Promise<void> {
    const page = await readJson<{
      storage: string;
      persistent: boolean;
      incident: Record<string, unknown>;
      enforcement?: { activeTemporaryBans?: Array<Record<string, unknown>> };
    }>(`/admin/api/autoclicker/incidents/${encodeURIComponent(caseId)}`);
    if (screen !== 'autoclicker') return;
    body.replaceChildren();
    body.append(el('h2', undefined, 'Автокликер'));
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = 'К списку';
    back.addEventListener('click', () => {
      void loadAutoclicker(body);
    });
    body.append(back);
    if (!page.ok) {
      body.append(el('p', 'bad', page.message));
      return;
    }
    if (!page.data.persistent) {
      body.append(el('p', 'muted', 'PostgreSQL отключён: запись временная и хранится только в памяти процесса.'));
    }
    const incident = page.data.incident;
    const evidence = (incident.evidence ?? {}) as Record<string, unknown>;
    body.append(el('p', undefined, `${String(incident.playerName ?? '')} · ${statusLabel(String(incident.status ?? ''))} · оценка ${String(incident.score ?? '')}`));
    body.append(el('p', undefined, 'Наблюдение: сбор ритма PvP-нажатий. Это не санкция.'));
    body.append(el('p', undefined, incident.status === 'suspicious' || incident.status === 'watch'
      ? `Подозрение: статус ${statusLabel(String(incident.status ?? ''))}. Это ещё не автоматическое наказание.`
      : 'Подозрение: сейчас нет активного watch/suspicious окна.'));
    const autoBan = page.data.enforcement?.activeTemporaryBans?.find((ban) => String(ban.playerId ?? '') === String(incident.playerId ?? ''));
    body.append(el('p', undefined, autoBan
      ? `Автоматическое наказание: временный бан до ${String(autoBan.expiresAt ?? '')}. Причина: ${String(autoBan.reason ?? '')}. Это высокая уверенность, не 100% доказательство.`
      : 'Автоматическое наказание: не применено. Высокая уверенность не является 100% доказательством.'));
    if (evidence.lastSuspiciousAt || evidence.lastAlertAt) {
      body.append(el('p', 'muted', `Последнее подозрительное окно: ${String(evidence.lastSuspiciousAt ?? evidence.lastAlertAt)}. Текущий статус может быть ниже, история сохранена.`));
    }
    body.append(el('p', 'muted', String(evidence.note ?? 'Математическая оценка ритма, не доказанный факт.')));
    body.append(el('p', undefined, `Клиент: качество ${String(evidence.clientEvidenceQuality ?? '')}. Сервер: качество ${String(evidence.serverEvidenceQuality ?? '')}. Пакетных групп: ${String(evidence.batchGroupsCount ?? '')}.`));
    body.append(el('p', undefined, `Признаки: ${Array.isArray(evidence.triggeredFeatures) ? evidence.triggeredFeatures.join(', ') : 'нет'}`));
    body.append(el('p', undefined, `Клиентские интервалы: ${formatList(evidence.recentClientIntervalsMs)}`));
    body.append(el('p', undefined, `Серверные интервалы: ${formatList(evidence.recentServerIntervalsMs)}`));
    body.append(el('p', undefined, `Распределение клиента: ${formatHist(evidence.clientHistogram)}`));
    body.append(el('p', undefined, `Распределение сервера: ${formatHist(evidence.serverHistogram)}`));
    body.append(el('p', undefined, `Оценка во времени: ${formatHistory(evidence.scoreHistory)}`));
  }

  async function loadJournal(body: HTMLElement): Promise<void> {
    const gen = viewGen;
    body.replaceChildren();
    body.append(el('h2', undefined, 'Журнал'));
    const list = el('div', 'list');
    const more = document.createElement('button');
    more.type = 'button';
    more.textContent = 'Показать ещё';
    more.hidden = true;
    let cursor = '';
    const paint = (rows: Array<Record<string, unknown>>) => {
      for (const row of rows) {
        const status = row.success ? 'успех' : 'ошибка';
        list.append(el('div', 'meta', `${String(row.createdAt ?? '')} · ${String(row.adminId ?? '')} · ${String(row.action ?? '')} · ${String(row.targetId ?? '')} · ${status} · ${String(row.reason ?? '')}`));
      }
    };
    const load = async () => {
      const params = new URLSearchParams({ limit: '20' });
      if (cursor) params.set('cursor', cursor);
      const page = await readJson<{ entries: Array<Record<string, unknown>>; nextCursor?: string }>(`/admin/api/audit?${params}`);
      if (gen !== viewGen || screen !== 'journal') return;
      if (!page.ok) {
        list.replaceChildren(el('p', 'bad', page.message));
        more.hidden = true;
        return;
      }
      if (page.data.entries.length === 0 && cursor === '') list.append(el('p', 'muted', 'Записей пока нет'));
      paint(page.data.entries);
      cursor = page.data.nextCursor ?? '';
      more.hidden = cursor === '';
    };
    more.addEventListener('click', () => { void load(); });
    body.append(list, more);
    await load();
  }

  async function loadServer(body: HTMLElement, gen = viewGen): Promise<void> {
    const page = await readJson<Record<string, unknown>>('/admin/api/server');
    if (gen !== viewGen || screen !== 'server') return;
    body.replaceChildren();
    body.append(el('h2', undefined, 'Сервер'));
    if (!page.ok) {
      body.append(el('p', 'bad', page.message));
      return;
    }
    const data = page.data;
    const measured = typeof data.measuredTickMs === 'number' ? `${data.measuredTickMs} мс` : 'Нет данных';
    const lines = [
      `Режим: ${String(data.serverMode)}`,
      `Мир: ${String(data.worldId)}`,
      `В сети: ${String(data.online)} / ${String(data.maxPlayers)}`,
      `Заданный тик: ${String(data.configuredTickRate)}`,
      `Измеренный тик: ${measured}`,
      `Аптайм, с: ${String(data.uptimeSeconds)}`,
      `PostgreSQL: ${data.postgres ? 'включена' : 'выключена'}`,
      `Релиз: ${data.release ? String(data.release) : 'Нет данных'}`,
      'Последнее предупреждение: Нет данных',
    ];
    for (const line of lines) body.append(el('p', undefined, line));
  }

  function backButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Назад';
    button.addEventListener('click', () => {
      screen = 'players';
      render();
    });
    return button;
  }

  function actionButton(label: string, className: string, key: string, run: () => Promise<void>): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      button.disabled = true;
      void run().catch((error: unknown) => {
        const message = actionMessage(error);
        if (message) button.insertAdjacentElement('afterend', el('p', 'bad', message));
      }).finally(() => {
        busy = false;
        button.disabled = false;
      });
    });
    void key;
    return button;
  }

  async function postPlayer(playerId: string, action: 'kick' | 'ban' | 'unban', reason: string): Promise<void> {
    const trimmed = reason.trim();
    if (!trimmed) throw new Error('reason');
    if (!window.confirm(`${action} ${playerId}?`)) return;
    const key = `${action}:${playerId}:${trimmed}`;
    await api(`/admin/api/player/${encodeURIComponent(playerId)}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ reason: trimmed, requestId: requestIdFor(key) }),
    });
    requestIds.delete(key);
    if (screen === 'player' && selectedId === playerId) render();
  }

  async function readJson<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
    try {
      return { ok: true, data: await api<T>(path) };
    } catch (error) {
      if (error instanceof SessionEnded) return { ok: false, message: 'Сессия завершена. Войдите снова.' };
      return { ok: false, message: actionMessage(error) };
    }
  }

  async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    if (init?.body) headers.set('Content-Type', 'application/json');
    if (session && init?.method && init.method !== 'GET') headers.set('X-CSRF-Token', session.csrfToken);
    const response = await call(path, {
      ...init,
      headers,
      credentials: 'same-origin',
    });
    if (response.status === 401) {
      session = null;
      screen = 'home';
      render();
      throw new SessionEnded();
    }
    const payload = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? 'failed');
    return payload;
  }

  function schedulePoll(gen: number): void {
    window.clearInterval(pollTimer);
    if (!session || screen !== 'server') return;
    pollTimer = window.setInterval(() => {
      if (document.hidden || gen !== viewGen || screen !== 'server') return;
      const box = root.querySelector<HTMLElement>('.admin-screen');
      if (box) void loadServer(box, gen);
    }, 15_000);
  }
}

function actionMessage(error: unknown): string {
  if (error instanceof SessionEnded) return 'Сессия завершена. Войдите снова.';
  const code = error instanceof Error ? error.message : '';
  if (code === 'postgres-required') return 'PostgreSQL недоступна.';
  if (code === 'offline') return 'Игрок уже не в сети.';
  if (code === 'rejected' || code === 'conflict') return 'Запрос отклонён. Повторите новым действием.';
  if (!code || code === 'failed') return 'Не удалось получить данные';
  return 'Не удалось выполнить действие. Повторите тем же запросом.';
}

class SessionEnded extends Error {}

function requestIdFor(key: string): string {
  const existing = requestIds.get(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  requestIds.set(key, created);
  return created;
}

function statusLabel(status: string): string {
  if (status === 'watch') return 'наблюдение';
  if (status === 'suspicious') return 'подозрительный ритм';
  if (status === 'reviewed') return 'проверено';
  return 'сбор данных';
}

function incidentStage(status: string, bans: Array<Record<string, unknown>> | undefined, playerId: string): string {
  if (bans?.some((ban) => String(ban.playerId ?? '') === playerId)) return 'автоматическое наказание';
  if (status === 'suspicious' || status === 'watch') return `подозрение · ${statusLabel(status)}`;
  return `наблюдение · ${statusLabel(status)}`;
}

function formatList(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return 'нет данных';
  return value.map((item) => String(item)).join(', ');
}

function formatHist(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return 'нет данных';
  return value.map((item) => {
    const row = item as { binMs?: unknown; count?: unknown };
    return `${String(row.binMs ?? '')}мс×${String(row.count ?? '')}`;
  }).join(', ');
}

function formatHistory(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return 'нет данных';
  return value.map((item) => {
    const row = item as { score?: unknown; status?: unknown };
    return `${String(row.score ?? '')}/${statusLabel(String(row.status ?? ''))}`;
  }).join(' → ');
}

function stackLines(inventory: unknown): string[] {
  if (!inventory || typeof inventory !== 'object') return [];
  const slots = (inventory as { slots?: unknown }).slots;
  if (!Array.isArray(slots)) return [];
  const lines: string[] = [];
  for (const slot of slots) {
    if (!slot || typeof slot !== 'object') continue;
    const item = slot as { itemId?: unknown; count?: unknown };
    if (typeof item.itemId !== 'string' || typeof item.count !== 'number') continue;
    lines.push(`${item.itemId} × ${item.count}`);
    if (lines.length >= 36) break;
  }
  return lines;
}

function el(tag: string, className?: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

if (typeof document !== 'undefined') {
  const root = document.querySelector<HTMLElement>('#admin-app');
  if (root) createAdminApp(root);
}
