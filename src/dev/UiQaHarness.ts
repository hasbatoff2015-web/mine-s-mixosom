import { createItemStack, Inventory } from '../inventory';
import type { WorldSummary } from '../save/types';
import { GameUI } from '../ui/GameUI';
import { configuredMaxChannelUrl } from '../ui/maxChannelUrl';
import type { ClientClanActionMessage, ClientDirectMessageActionMessage, ClientMenuActionMessage, ServerClanMessage, ServerMenuMessage, ServerTradeMessage } from '../../shared/protocol';
import { normalizeDirectMessageText } from '../../shared/directMessages';
import { HOME_MAX_DEFAULT } from '../../shared/homes';
import { TRADE_SLOT_COUNT } from '../../shared/trade';
import { CLAN_BASE_CHANGE_LABEL, CLAN_BASE_PRESENT_LABEL } from '../../shared/clans';
import {
  CLAN_BACKGROUND_UNLOCK_LEVEL, CLAN_FRAME_UNLOCK_LEVEL, CLAN_EMBLEM_UNLOCK_LEVEL, CLAN_BANNER_UNLOCK_LEVEL,
  type ClanTabId,
} from '../../shared/clanProgression';
import { clanDailyQuestById, clanWeeklyQuestById } from '../../shared/clanQuests';
import { readControlCapabilities, resolveTouchLayout } from '../input/touchLayout';
import { readControlMode } from '../ui/clientSettings';

export type UiQaScene =
  | 'loading'
  | 'hud-full'
  | 'hud-low'
  | 'hud-absorption'
  | 'creative'
  | 'main-menu'
  | 'online-servers'
  | 'settings'
  | 'wiki'
  | 'world-list'
  | 'menu-root'
  | 'menu-homes'
  | 'menu-friends'
  | 'menu-friend-chat'
  | 'menu-trade'
  | 'menu-rating'
  | 'clan-ranking'
  | 'clan-progress'
  | 'trade-session'
  | 'chat-open'
  | 'pause'
  | 'auction'
  | 'auction-sell'
  | 'auction-sell-confirm'
  | 'menu-trade-full'
  | 'event-chest-warning'
  | 'event-chest-locked'
  | 'event-chest-boss';

const HUD_ITEMS = [
  ['tnt', 64],
  ['flint_and_steel', 1],
  ['bow', 1],
  ['arrow', 64],
  ['torch', 54],
  ['iron_pickaxe', 1],
  ['iron_shovel', 1],
  ['dirt', 8],
  ['golden_apple', 7],
] as const;

function fixtureInventory(): Inventory {
  const inventory = new Inventory();
  HUD_ITEMS.forEach(([itemId, count], index) => {
    const stack = itemId === 'iron_pickaxe'
      ? createItemStack(itemId, count, { durability: 40 })
      : createItemStack(itemId, count);
    inventory.setSlot(index, stack);
  });
  inventory.setSlot({ section: 'armor', slot: 'head' }, createItemStack('diamond_helmet', 1, { durability: 80 }));
  inventory.setSlot({ section: 'armor', slot: 'chest' }, createItemStack('diamond_chestplate', 1, { durability: 120 }));
  inventory.setSlot({ section: 'armor', slot: 'legs' }, createItemStack('diamond_leggings', 1, { durability: 90 }));
  inventory.setSlot({ section: 'armor', slot: 'feet' }, createItemStack('diamond_boots', 1, { durability: 40 }));
  inventory.setSlot(9, createItemStack('iron_helmet', 1, { durability: 40 }));
  inventory.setSlot(10, createItemStack('potion_repair', 8));
  return inventory;
}

function fixtureWorlds(now = Date.UTC(2026, 7, 30)): WorldSummary[] {
  return [
    { id: 'qa-new', name: 'Новый мир', seed: '1575551675', mode: 'creative', createdAt: now, updatedAt: now, playTimeSeconds: 33 * 60 },
    { id: 'qa-mobs', name: 'Visual QA: мобы', seed: 'visual-parity-mobs', mode: 'creative', createdAt: now - 86_400_000, updatedAt: now - 3 * 86_400_000, playTimeSeconds: 14 * 60 },
    { id: 'qa-survival', name: 'Таёжный рубеж', seed: '72349282', mode: 'survival', createdAt: now - 8 * 86_400_000, updatedAt: now - 4 * 86_400_000, playTimeSeconds: 5 * 60 },
    { id: 'qa-lever', name: 'Visual QA: рычаг', seed: 'visual-parity-lever', mode: 'creative', createdAt: now - 14 * 86_400_000, updatedAt: now - 14 * 86_400_000, playTimeSeconds: 60 },
  ];
}

export function startUiQaHarness(canvas: HTMLCanvasElement, uiRoot: HTMLElement, scene: UiQaScene): () => void {
  const previousCanvasStyle = canvas.getAttribute('style');
  canvas.style.background = scene === 'pause'
    ? 'linear-gradient(180deg, #6eb7ff 0 42%, #7bc15a 42% 58%, #4a8a3a 58% 78%, #2f5c28 78% 100%)'
    : `linear-gradient(rgba(4, 11, 10, 0.28), rgba(4, 11, 10, 0.48)), url('${import.meta.env.BASE_URL}ui/menu-background.png') center / cover`;
  const ui = new GameUI(uiRoot);
  const unbindInterfaceResize = ui.bindInterfaceResize();
  const qaEvents = new AbortController();
  const inventory = fixtureInventory();

  const showHud = (health: number, hunger: number, absorption = 0): void => {
    const params = new URLSearchParams(location.search);
    const armorParam = params.get('armor');
    const airParam = params.get('air');
    ui.enterGame();
    ui.updateHud({
      inventory,
      selectedSlot: 2,
      health,
      hunger,
      armor: armorParam === null ? 20 : Number(armorParam),
      absorption,
      miningProgress: 0,
      playInfo: 'Игроков: 12\nX: 128  Y: 72  Z: -46',
      ...(airParam === null
        ? {}
        : { airTicks: Number(airParam), airVisible: true }),
    });
  };

  let menuScreen: ServerMenuMessage['screen'] = 'root';
  const menuActions = {
    send: (action: ClientMenuActionMessage) => {
      if (action.action === 'open' && action.screen === 'rating') {
        openMenu(ratingState());
        return;
      }
      if (action.action === 'rating_set' && action.ratingKind) {
        openMenu({ ...ratingState(), ratingKind: action.ratingKind as ServerMenuMessage['ratingKind'] });
        return;
      }
      if (action.action === 'friends_chat' && action.playerId) {
        openMenu(friendChatState(action.playerId));
        ui.applyDirectMessage({
          type: 'direct_message',
          event: 'history',
          friendId: action.playerId,
          hasMore: false,
          messages: friendChatFixture(action.playerId),
        });
        return;
      }
      if (action.action === 'back' && menuScreen === 'friend-chat') {
        openMenu(friendsState());
        return;
      }
      if (action.action === 'back' || action.action === 'open') {
        openMenu({
          type: 'menu',
          screen: 'root',
          title: 'Меню',
          balance: 5645,
          balanceLabel: '5 645',
        });
      }
    },
    sendDirect: (action: ClientDirectMessageActionMessage) => {
      if (action.action !== 'send') return;
      const ackDelay = Number(new URLSearchParams(location.search).get('qaDmAckDelay') ?? '0');
      const deliver = (): void => {
        const normalized = normalizeDirectMessageText(action.text ?? '');
        if (!normalized.ok) {
          ui.applyDirectMessage({
            type: 'direct_message',
            event: 'error',
            friendId: action.friendId,
            error: normalized.error,
            ...(action.clientRequestId ? { clientRequestId: action.clientRequestId } : {}),
          });
          return;
        }
        ui.applyDirectMessage({
          type: 'direct_message',
          event: 'append',
          friendId: action.friendId,
          ...(action.clientRequestId ? { clientRequestId: action.clientRequestId } : {}),
          messages: [{
            messageId: `qa-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            seq: Date.now(),
            senderId: 'self',
            recipientId: action.friendId,
            text: normalized.text,
            createdAt: Date.now(),
          }],
        });
      };
      if (Number.isFinite(ackDelay) && ackDelay > 0) window.setTimeout(deliver, ackDelay);
      else deliver();
    },
    selfId: 'self',
    close: () => ui.closeGameMenu(),
  };
  const openMenu = (state: ServerMenuMessage): void => {
    menuScreen = state.screen;
    showHud(20, 20);
    ui.openGameMenu(state, menuActions);
  };

  function friendsState(): ServerMenuMessage {
    return {
      type: 'menu',
      screen: 'friends',
      title: 'Друзья',
      allowFriendTeleport: true,
      friendCount: 4,
      friendMax: 50,
      friendRequests: [
        { playerId: 'req-player', name: 'NewPlayer', online: true, canTeleport: false, requestId: 'req-1' },
      ],
      friends: [
        { playerId: '1', name: 'ThirteenChars', online: true, canTeleport: true, unreadCount: 3 },
        { playerId: '2', name: 'Bo', online: true, canTeleport: false, unreadCount: 0 },
        { playerId: '3', name: 'BestFriend', online: false, canTeleport: false, unreadCount: 100 },
        { playerId: '4', name: 'AnotherPlayer', online: false, canTeleport: true, unreadCount: 1 },
      ],
    };
  }

  function friendChatState(friendId: string): ServerMenuMessage {
    const row = friendsState().friends?.find((entry) => entry.playerId === friendId);
    return {
      type: 'menu',
      screen: 'friend-chat',
      title: 'Чат',
      activeFriendId: friendId,
      activeFriendName: row?.name ?? friendId,
      activeFriendOnline: row?.online === true,
    };
  }

  function friendChatFixture(friendId: string) {
    const hostile = '<img src=x onerror=alert(1)>';
    const lines = [
      { senderId: friendId, text: 'Привет' },
      { senderId: 'self', text: 'На месте' },
      { senderId: friendId, text: hostile },
      { senderId: 'self', text: 'я'.repeat(80) },
    ];
    for (let index = 0; index < 10; index += 1) {
      lines.push({ senderId: index % 2 === 0 ? friendId : 'self', text: `строка ${index + 1}` });
    }
    return lines.map((line, index) => ({
      messageId: `qa-${index + 1}`,
      seq: index + 1,
      senderId: line.senderId,
      recipientId: line.senderId === 'self' ? friendId : 'self',
      text: line.text,
      createdAt: Date.UTC(2026, 9, 5, 12, index),
    }));
  }

  function ratingState(): ServerMenuMessage {
    return {
      type: 'menu',
      screen: 'rating',
      title: 'Рейтинг',
      ratingKind: 'players-money',
      ratingPage: 1,
      ratingTotalPages: 1,
      ratingRows: [
        { rank: 1, id: 'a', name: 'Ada', value: 5645, valueLabel: '5 645', metric: 'money', highlight: true },
        { rank: 2, id: 'b', name: 'Bob', value: 900, valueLabel: '900', metric: 'money', highlight: false },
      ],
      personalRank: 1,
      personalText: 'Ваше место: #1',
    };
  }

  if (scene === 'loading') {
    ui.showLoading('Расчёт освещения', 79, 'Подготавливаем чанки…');
  } else if (scene === 'hud-full') {
    showHud(20, 20);
  } else if (scene === 'hud-low') {
    showHud(1, 1);
  } else if (scene === 'hud-absorption') {
    showHud(19, 17, 4);
  } else if (scene === 'creative') {
    ui.enterGame();
    ui.openInventory({
      inventory,
      mode: 'creative',
      kind: 'inventory',
      onClose: () => {
        ui.closeInventory(false);
        showHud(20, 20);
      },
      onDrop: () => {},
      onChanged: () => {},
    });
  } else if (scene === 'main-menu') {
    ui.showMainMenu({
      singleplayer: () => undefined,
      online: () => undefined,
      settings: () => undefined,
      selectSkin: () => undefined,
    });
  } else if (scene === 'online-servers') {
    ui.showOnlineServers({
      back: () => undefined,
      connect: () => undefined,
      retry: () => undefined,
      saveNickname: (raw) => ({ ok: true, name: raw }),
    }, {
      anarchy: { phase: 'available', online: 73, maxPlayers: 300 },
      survival: { phase: 'available', online: 128, maxPlayers: 300 },
      peaceful: { phase: 'available', online: 41, maxPlayers: 300 },
    }, 'survival', 'Steve');
  } else if (scene === 'settings' || scene === 'wiki') {
    const openSettings = (): void => {
      ui.showSettings(() => undefined, () => ui.showControls(openSettings), () => undefined, () => ui.showWiki(openSettings));
    };
    if (scene === 'wiki') ui.showWiki(openSettings);
    else openSettings();
  } else if (scene === 'menu-root') {
    uiRoot.addEventListener('qa-controls', event => {
      ui.setTouchControls(resolveTouchLayout(readControlMode((event as CustomEvent).detail), readControlCapabilities()));
    }, { signal: qaEvents.signal });
    openMenu({
      type: 'menu',
      screen: 'root',
      title: 'Меню',
      balance: 5645,
      balanceLabel: '5 645',
    });
  } else if (scene === 'menu-homes') {
    openMenu({
      type: 'menu',
      screen: 'homes',
      title: 'Дома',
      homeCount: 2,
      homeMax: HOME_MAX_DEFAULT,
      homes: [
        { name: 'Дом', x: 12, y: 70, z: -4 },
        { name: 'Шахта', x: 40, y: 64, z: 18 },
      ],
    });
  } else if (scene === 'menu-friends') {
    openMenu(friendsState());
  } else if (scene === 'menu-friend-chat') {
    openMenu(friendChatState('1'));
    ui.applyDirectMessage({
      type: 'direct_message',
      event: 'history',
      friendId: '1',
      hasMore: false,
      messages: friendChatFixture('1'),
    });
  } else if (scene === 'menu-trade') {
    openMenu({
      type: 'menu',
      screen: 'trade',
      title: 'Обмен',
    });
  } else if (scene === 'menu-trade-full') {
    openMenu({
      type: 'menu',
      screen: 'trade',
      title: 'Обмен',
      tradeNearby: [
        { playerId: '1', name: 'PlayerOne', distance: 5 },
        { playerId: '2', name: 'NotchFan', distance: 12 },
        { playerId: '3', name: 'Steve123', distance: 18 },
      ],
      tradeIncoming: [
        { playerId: '4', name: 'Ada', requestId: 'in-1' },
      ],
      tradeOutgoing: [
        { playerId: '5', name: 'Bob', requestId: 'out-1' },
      ],
    });
  } else if (scene === 'menu-rating') {
    openMenu(ratingState());
  } else if (scene === 'clan-ranking') {
    showHud(20, 20);
    const ranking: ServerClanMessage = {
      type: 'clan',
      screen: 'ranking',
      title: 'Кланы',
      search: '',
      page: 1,
      totalPages: 1,
      totalCount: 2,
      rankingSort: 'money',
      source: 'menu',
      clans: [
        {
          clanId: 'clan-1',
          name: '123',
          icon: 'flame',
          rank: 1,
          totalBalance: 185900,
          totalLabel: '185.9К',
          totalKills: 12,
          killsLabel: '🗡️ 12 Уб.',
          memberCount: 1,
          createdAt: 1,
          sort: 'money',
        },
        {
          clanId: 'clan-2',
          name: 'test',
          icon: 'crown',
          rank: 2,
          totalBalance: 90100,
          totalLabel: '90.1К',
          totalKills: 3,
          killsLabel: '🗡️ 3 Уб.',
          memberCount: 1,
          createdAt: 2,
          sort: 'money',
        },
      ],
    };
    const clanActions = {
      send: (action: ClientClanActionMessage) => {
        if (action.action === 'set_ranking_sort' && (action.sort === 'money' || action.sort === 'kills')) {
          const sorted = [...ranking.clans]
            .sort((a, b) => (action.sort === 'kills'
              ? (b.totalKills ?? 0) - (a.totalKills ?? 0)
              : b.totalBalance - a.totalBalance))
            .map((row, index) => ({ ...row, rank: index + 1, sort: action.sort as 'money' | 'kills' }));
          ui.openClan({
            ...ranking,
            rankingSort: action.sort,
            clans: sorted,
          }, clanActions);
          return;
        }
        if (action.action === 'select_clan' && action.clanId) {
          const row = ranking.clans.find((entry) => entry.clanId === action.clanId);
          ui.openClan({
            ...ranking,
            screen: 'card',
            title: row?.name ?? 'Клан',
            card: {
              clanId: action.clanId,
              name: row?.name ?? 'Клан',
              icon: row?.icon ?? 'swords',
              totalBalance: row?.totalBalance ?? 0,
              totalLabel: row?.totalLabel ?? '0',
              memberCount: row?.memberCount ?? 1,
              ownerId: 'a',
              ownerName: 'Ada',
              isOwner: false,
              isMember: false,
              isFull: false,
              joinState: 'none',
            },
            members: [],
          }, clanActions);
          return;
        }
        if (action.action === 'back') {
          ui.openClan(ranking, clanActions);
        }
      },
      close: () => ui.closeClan(),
    };
    ui.openClan(ranking, clanActions);
  } else if (scene === 'clan-progress') {
    showHud(20, 20);
    const params = new URLSearchParams(location.search);
    const role = params.get('clanRole');
    const owner = role !== 'member' && role !== 'public';
    const join = params.get('join');
    let joinState: NonNullable<ServerClanMessage['card']>['joinState'] = role !== 'public' ? 'own'
      : join === 'invited' || join === 'sent' || join === 'full' || join === 'other-clan' ? join : 'none';
    const choices = (levels: Record<string, number>) =>
      Object.entries(levels).map(([id, level]) => ({ id, level, unlocked: level <= 2 }));
    let memberSort: 'money' | 'kills' = 'money';
    let tab: ClanTabId = 'overview';
    let balance = 750;
    const memberState = (tab: ClanTabId): ServerClanMessage => ({
      type: 'clan',
      screen: 'card',
      title: 'Волки',
      search: '',
      page: 1,
      totalPages: 1,
      totalCount: 1,
      clans: [],
      members: [
        { playerId: 'a', name: 'Ada', balance: 1200, balanceLabel: '1.2К', isOwner: true, role: 'leader', roleLabel: 'Глава', online: true, kills: 4, killsLabel: '🗡️ 4 Уб.', weeklyActive: true },
        { playerId: 'b', name: 'Bob', balance: 400, balanceLabel: '400', isOwner: false, role: 'member', roleLabel: 'Участник', online: false, kills: 1, killsLabel: '🗡️ 1 Уб.', weeklyActive: false },
      ],
      card: {
        clanId: 'clan-1',
        name: 'Волки',
        icon: 'swords',
        totalBalance: 1600,
        totalLabel: '1.6К',
        memberCount: 2,
        ownerId: 'a',
        ownerName: 'Ada',
        isOwner: owner,
        canInvite: owner,
        canAnnounce: owner,
        canSetBase: owner,
        setBaseLabel: CLAN_BASE_CHANGE_LABEL,
        canTeleportToBase: true,
        baseLabel: CLAN_BASE_PRESENT_LABEL,
        killsLabel: '5 Уб.',
        memberSort,
        isMember: true,
        isFull: false,
        joinState: 'own',
        maxMembers: 22,
        tab,
        progression: {
          level: 2,
          totalXp: 1400,
          xpFloor: 1000,
          xpNext: 3000,
          maxLevel: false,
          dailyXp: 120,
          weeklyXp: 300,
          totalWeekXp: 420,
          status: 'active',
          delinquencyWeeks: 0,
          privilegesEnabled: true,
          timeZone: 'Europe/Moscow',
        },
        dailyTasks: [
          { ...clanDailyQuestById('D-RES-01')!, progress: 12, status: 'in_progress', creditedXp: 0 },
          { ...clanDailyQuestById('D-MOB-04')!, progress: 20, status: 'complete', creditedXp: 15 },
          { ...clanDailyQuestById('D-TIME-03')!, progress: 1800, status: 'in_progress', creditedXp: 0 },
        ],
        weeklyTasks: [
          { ...clanWeeklyQuestById('W-RES-01')!, progress: 400, target: 2000, xp: 300, status: 'in_progress', creditedXp: 0, slot: 0 },
          { ...clanWeeklyQuestById('W-BUILD-01')!, progress: 1600, target: 1600, xp: 300, status: 'complete', creditedXp: 300, slot: 1 },
          { ...clanWeeklyQuestById('W-TIME-01')!, progress: 8000, target: 36000, xp: 400, status: 'in_progress', creditedXp: 0, slot: 2 },
        ],
        treasury: {
          balance,
          activeMembers: 1,
          rosterCount: 2,
          maintenance: 10,
          shortfall: 0,
          restorationFee: 15,
          canRestore: false,
          statusLabel: 'Содержание оплачено',
          ledger: [{ transactionId: 'dep-1', type: 'member_deposit', amount: 750, actorName: 'Ada', timestamp: 1, resultingBalance: 750 }],
        },
        appearance: {
          backgroundId: 'bg_plain',
          frameId: 'frame_plain',
          emblemStyleId: 'emblem_plain',
          emblemIcon: 'swords',
          bannerDesignId: 'BANNER-01',
          canEdit: owner,
          bannerChangeCost: 500,
          firstBannerFree: false,
          backgrounds: choices(CLAN_BACKGROUND_UNLOCK_LEVEL),
          frames: choices(CLAN_FRAME_UNLOCK_LEVEL),
          emblems: choices(CLAN_EMBLEM_UNLOCK_LEVEL),
          banners: choices(CLAN_BANNER_UNLOCK_LEVEL),
        },
      },
    });
    let publicRefresh = false;
    const cardState = (tab: ClanTabId): ServerClanMessage => {
      const state = memberState(tab);
      if (joinState === 'own') return state;
      const card = state.card!;
      const members = [...state.members!];
      const count = joinState === 'full' ? 22 : 20;
      for (let i = members.length; i < count; i++) {
        const kills = i * 3;
        const coins = 1000 - i * 30;
        members.push({
          ...members[1]!, playerId: `m${i}`, name: i === 2 ? 'NorthernExplorer' : `Scout_${i}`,
          online: i === 2 ? !publicRefresh : i % 3 !== 0, balance: coins, balanceLabel: String(coins), kills, killsLabel: `${kills} Уб.`,
        });
      }
      members.sort((a, b) => memberSort === 'kills' ? b.kills - a.kills : b.balance - a.balance);
      const totalBalance = members.reduce((sum, member) => sum + member.balance, 0);
      return {
        ...state, members, memberSort,
        card: {
          clanId: card.clanId, icon: card.icon, name: card.name, ownerId: card.ownerId, ownerName: card.ownerName,
          memberCount: members.length, maxMembers: 22, isOwner: false, isMember: false, joinState, isFull: joinState === 'full',
          totalBalance, totalLabel: totalBalance.toLocaleString('ru-RU'),
          killsLabel: `${members.reduce((sum, member) => sum + member.kills, 0)} Уб.`,
          appearance: { ...card.appearance!, backgroundId: 'bg_forest' },
          progression: params.has('maxLevel') ? { ...card.progression!, level: 10, maxLevel: true } : card.progression!,
        },
      };
    };
    const clanActions = {
      send: (action: ClientClanActionMessage) => {
        uiRoot.dataset.qaClanAction = action.action;
        if (action.action === 'join') {
          const invited = joinState === 'invited';
          ui.applyClan({
            ...cardState(tab), screen: invited ? 'accept-confirm' : 'join-confirm',
            selected: { prompt: invited ? 'Вступить в клан?' : 'Подать заявку?' },
          });
        }
        if (action.action === 'confirm_join' || action.action === 'confirm_accept') {
          joinState = action.action === 'confirm_join' ? 'sent' : 'own';
          ui.applyClan(cardState(tab));
        }
        if (action.action === 'open_tab' && action.tab) {
          tab = action.tab;
          ui.openClan(cardState(tab), clanActions);
        }
        if (action.action === 'back' || action.action === 'cancel_accept' || action.action === 'cancel_join') {
          ui.openClan(cardState(tab), clanActions);
        }
        if (action.action === 'set_member_sort' && action.sort) {
          memberSort = action.sort;
          ui.applyClan(cardState(tab));
        }
        if (action.action === 'select_member' && action.playerId) {
          const member = cardState('overview').members?.find((row) => row.playerId === action.playerId);
          if (!member) return;
          ui.openClan({
            ...cardState('overview'),
            screen: 'member-card',
            playerCard: {
              playerId: member.playerId,
              name: member.name,
              online: member.online,
              role: member.role,
              roleLabel: member.roleLabel,
              balance: member.balance,
              balanceLabel: member.balanceLabel,
              kills: member.kills,
              killsLabel: member.killsLabel,
              isSelf: joinState === 'own' && member.playerId === (owner ? 'a' : 'b'),
              friendState: joinState === 'own' && member.playerId === (owner ? 'a' : 'b') ? 'self' : 'none',
              canKick: owner && member.playerId !== 'a',
              canPromote: owner && member.role === 'member',
              canDemote: false,
              canTransfer: owner && member.playerId !== 'a',
              statusLabel: member.online ? 'В сети' : `Игрок ${member.name} не в сети`,
            },
          }, clanActions);
        }
      },
      close: () => ui.closeClan(),
    };
    uiRoot.addEventListener('qa-clan-refresh', () => {
      publicRefresh = true;
      balance += 100;
      ui.applyClan(cardState(tab));
    }, { once: true, signal: qaEvents.signal });
    ui.openClan(cardState(tab), clanActions);
  } else if (scene === 'trade-session') {
    showHud(20, 20);
    const emptySlots = Array.from({ length: TRADE_SLOT_COUNT }, () => null);
    const trade: ServerTradeMessage = {
      type: 'trade',
      screen: 'session',
      title: 'Обмен',
      tradeId: 'qa-trade',
      partnerName: 'DARKKING',
      balance: 4148,
      selectedSlot: 6,
      selfSlots: [createItemStack('bread', 1), ...emptySlots.slice(1)],
      partnerSlots: [null, null, createItemStack('iron_ingot', 1), ...emptySlots.slice(3)],
      inventorySlots: inventory.slots.map((stack, index) => index === 10 ? createItemStack('bread', 40) : stack),
    };
    ui.openTrade(trade, { send: () => {}, close: () => {} });
  } else if (scene === 'chat-open') {
    showHud(20, 20);
    ui.appendChat({ id: '1', kind: 'player', text: 'Привет, как дела?', createdAtMs: Date.now(), channel: 'global', from: 'Ada' });
    ui.appendChat({ id: '2', kind: 'player', text: 'Рядом есть железо', createdAtMs: Date.now(), channel: 'nearby', from: 'Bob' });
    ui.appendChat({ id: '3', kind: 'system', text: 'Добро пожаловать на сервер.', createdAtMs: Date.now() });
    ui.openChat();
  } else if (scene === 'auction') {
    showHud(20, 20);
    ui.openAuction({
      type: 'auction',
      screen: 'browse',
      title: 'Аукцион',
      search: '',
      page: 1,
      totalPages: 3,
      totalCount: 30,
      category: 'blocks',
      sort: 'price_asc',
      balance: 1250,
      source: 'menu',
      categories: [
        { id: 'all', count: 30 },
        { id: 'blocks', count: 12 },
        { id: 'resources', count: 8 },
        { id: 'gear', count: 4 },
        { id: 'tools', count: 2 },
        { id: 'food', count: 3 },
        { id: 'potions', count: 0 },
        { id: 'decor', count: 1 },
      ],
      listings: [
        {
          listingId: 'own',
          sellerName: 'Вы',
          sellerPlayerId: 'me',
          price: 100,
          createdAt: 1,
          expiresAt: 9,
          remainingMs: 3_600_000,
          status: 'ACTIVE',
          item: { itemId: 'stone', count: 64 },
          itemName: 'Камень',
          tooltip: 'Камень\nЦена: 100\n64 шт.\nЗа штуку: 1,56\nВаш лот',
          own: true,
        },
        {
          listingId: 'oak',
          sellerName: 'Боб',
          sellerPlayerId: 'bob',
          price: 40,
          createdAt: 1,
          expiresAt: 9,
          remainingMs: 3_600_000,
          status: 'ACTIVE',
          item: { itemId: 'oak_log', count: 16 },
          itemName: 'Дуб',
          tooltip: 'Дуб\nЦена: 40\n16 шт.\nЗа штуку: 2,5',
        },
      ],
    }, { send() {}, close() {} });
  } else if (scene === 'auction-sell' || scene === 'auction-sell-confirm') {
    showHud(20, 20);
    const inventorySlots = Array.from({ length: 36 }, (_, index) => {
      if (index === 0) return createItemStack('arrow', 2);
      if (index === 1) return createItemStack('torch', 2);
      if (index === 2) return createItemStack('beef', 2);
      if (index === 3) return createItemStack('cooked_beef', 3);
      if (index === 4) return createItemStack('gold_ingot', 64);
      return null;
    });
    if (scene === 'auction-sell') {
      ui.openAuction({
        type: 'auction',
        screen: 'sell-pick',
        title: 'Выставить на продажу',
        search: '',
        page: 1,
        totalPages: 1,
        totalCount: 0,
        listings: [],
        source: 'menu',
        inventorySlots,
      }, { send() {}, close() {} });
    } else {
      ui.openAuction({
        type: 'auction',
        screen: 'sell-confirm',
        title: 'Выставить на продажу',
        search: '',
        page: 1,
        totalPages: 1,
        totalCount: 0,
        listings: [],
        source: 'menu',
        selected: {
          slot: 4,
          amount: 16,
          maxAmount: 64,
          priceText: '100',
          item: createItemStack('gold_ingot', 16),
          prompt: 'Золотой слиток',
        },
      }, { send() {}, close() {} });
    }
  } else if (scene === 'pause') {
    showHud(20, 20);
    const openPause = (): void => {
      ui.showPause({
        resume: () => undefined,
        settings: openSettings,
        saveAndQuit: () => undefined,
        subscriptionBonus: {
          maxChannelUrl: configuredMaxChannelUrl(),
          open: () => undefined,
          claim: () => undefined,
          retry: () => undefined,
        },
      });
      const bonusState = new URLSearchParams(location.search).get('bonusState');
      ui.setSubscriptionBonusState(
        bonusState === 'waiting' || bonusState === 'available' || bonusState === 'claimed' || bonusState === 'checking'
          ? bonusState
          : 'locked',
      );
    };
    const openSettings = (): void => {
      ui.showSettings(() => undefined, () => ui.showControls(openSettings, true), openPause, () => ui.showWiki(openSettings, true), true);
    };
    openPause();
  } else if (scene === 'event-chest-warning' || scene === 'event-chest-locked' || scene === 'event-chest-boss') {
    ui.enterGame();
    ui.updateHud({
      inventory,
      selectedSlot: 2,
      health: 20,
      hunger: 20,
      armor: 20,
      miningProgress: 0,
      playInfo: 'Игроков: 12\nX: 8  Y: 70  Z: 8',
      boss: scene === 'event-chest-boss' ? { health: 900, maxHealth: 1500 } : null,
      eventChest: scene === 'event-chest-boss'
        ? { phase: 'locked', label: 'Сундук события - 40 68 -12', progress: 0.7 }
        : scene === 'event-chest-warning'
          ? { phase: 'warning', label: 'Сундук события', progress: 0.62 }
          : { phase: 'locked', label: 'Сундук события - 40 68 -12', progress: 0.7 },
    });
  } else {
    let worlds = fixtureWorlds();
    const renderWorlds = (): void => ui.showWorldList(worlds, {
      load: (id) => ui.toast(`Загрузка: ${worlds.find((world) => world.id === id)?.name ?? id}`),
      create: () => ui.toast('Создание мира'),
      delete: (id) => {
        worlds = worlds.filter((world) => world.id !== id);
        renderWorlds();
      },
      back: () => ui.toast('Назад'),
    });
    renderWorlds();
  }

  return () => {
    qaEvents.abort();
    unbindInterfaceResize();
    ui.closeInventory(false);
    uiRoot.replaceChildren();
    if (previousCanvasStyle === null) canvas.removeAttribute('style');
    else canvas.setAttribute('style', previousCanvasStyle);
  };
}
