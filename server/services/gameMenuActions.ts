import type { ClientMenuActionMessage, GameMenuScreenKind } from '../../shared/protocol';
import { isGameMenuScreenKind } from '../../shared/protocol';
import { FRIENDS_EMPTY_NAME_ERROR } from '../../shared/friends';
import { DIRECT_MESSAGE_NOT_FRIEND_ERROR } from '../../shared/directMessages';
import { HOME_MISSING_ERROR, validateHomeName } from '../../shared/homes';
import { TRADE_EMPTY_NAME_ERROR } from '../../shared/trade';
import type { HomeService } from './home';
import type { FriendsService } from './friends';
import type { TradeService } from './trade';
import { CLAN_ALREADY_MEMBER_ERROR, type ClanService } from './clan';
import type { NotificationService } from './notifications';
import { notificationCategoryForScreen } from '../../shared/notifications';
import type { Claim, ClaimStore } from './claims';
import { canonicalPlayerId, isPlayerId } from './permissionSubject';
import type { GameMenuSession } from './gameMenu';
import { parentMenuScreen } from './gameMenu';
import { isRankingKind } from '../../shared/ranking';
import type { DuelService } from './duels';
import { ANNOUNCE_TEXT_MAX, isNickColorId, sanitizeAnnouncementText } from '../../shared/donationRanks';
import { parseKitName } from './kit';
import { isCosmeticPetSelection, type CosmeticPetSelection } from '../../src/entities/cosmeticPets';
import { playerText } from '../../shared/playerText';
import type { GameMenuScreen } from '../../shared/gameMenu';
import { dimensionWorldId, type DimensionId } from '../../src/world/dimension';

export interface MenuPlayer {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly dimension?: DimensionId;
}

export type MenuActionOutcome =
  | { kind: 'flush' }
  | { kind: 'close' }
  | { kind: 'spawn' }
  | { kind: 'home-teleport'; name: string }
  | { kind: 'friend-teleport'; playerId: string }
  | { kind: 'open-friend-chat'; friendId: string }
  | { kind: 'open-clan'; view: 'ranking' | 'create' | 'mine' | 'accept' }
  | { kind: 'open-auction'; view: 'browse' | 'list' | 'sell' }
  | { kind: 'trade-request'; affected: readonly string[] }
  | { kind: 'trade-session'; affected: readonly string[] }
  | { kind: 'refresh-players'; affected: readonly string[] }
  | { kind: 'donate-command'; command: string; screen: GameMenuScreen; closeOnSuccess: boolean };

export interface MenuActionHost {
  homes: HomeService;
  friends: FriendsService;
  trade: TradeService;
  clan: ClanService;
  notifications: NotificationService;
  worldId: string;
  maxHomesFor(player: MenuPlayer): number;
  loadClaims(): ClaimStore;
  saveClaims(store: ClaimStore): void;
  findOwnedClaim(player: MenuPlayer, claimId: string): Claim | undefined;
  resolvePlayer(target: string): { ok: true; playerId: string; name: string } | { ok: false; error: string };
  duels: DuelService;
  reloadDonation(): void;
  deathPoint(player: MenuPlayer): { x: number; y: number; z: number } | undefined;
  /** Live decorative pet. The menu toggle reads this instead of the last click. */
  liveCosmeticPet(player: MenuPlayer): CosmeticPetSelection | null;
  dimensionOf?(playerId: string): DimensionId;
}

export function applyGameMenuAction(
  host: MenuActionHost,
  player: MenuPlayer,
  session: GameMenuSession,
  message: ClientMenuActionMessage,
): MenuActionOutcome {
  const action = message.action;
  if (action === 'open') {
    const requested = message.screen && message.screen !== 'closed'
      ? message.screen
      : (isGameMenuScreenKind(message.name) && message.name !== 'closed' ? message.name : 'root');
    if (requested === 'friend-chat') {
      session.screen = 'friends';
      session.activeFriendId = undefined;
      return { kind: 'flush' };
    }
    if (requested === 'dm-review') {
      session.screen = session.dmReview ? 'dm-review' : 'root';
      return { kind: 'flush' };
    }
    session.dmReview = undefined;
    session.activeFriendId = undefined;
    session.screen = requested as GameMenuSession['screen'];
    if (session.screen === 'rating') {
      session.ratingKind = session.ratingKind || 'players-money';
      session.ratingPage = 1;
    }
    const category = notificationCategoryForScreen(session.screen);
    if (category) host.notifications.clear(player.id, category);
    return { kind: 'flush' };
  }
  if (action === 'rating_set' && isRankingKind(message.ratingKind ?? message.name)) {
    session.screen = 'rating';
    session.ratingKind = (message.ratingKind ?? message.name) as typeof session.ratingKind;
    session.ratingPage = 1;
    return { kind: 'flush' };
  }
  if (action === 'rating_page') {
    session.screen = 'rating';
    session.ratingPage = message.page ?? session.ratingPage;
    return { kind: 'flush' };
  }
  if (
    action === 'duel_refresh'
    || action === 'duel_challenge'
    || action === 'duel_accept'
    || action === 'duel_decline'
  ) {
    session.screen = 'duels';
    const otherId = message.playerId;
    const actorDimension = player.dimension ?? 'overworld';
    const otherDimension = otherId ? (host.dimensionOf?.(otherId) ?? 'overworld') : 'overworld';
    if (action !== 'duel_refresh' && action !== 'duel_decline'
      && (actorDimension !== 'overworld' || otherDimension !== 'overworld')) {
      session.message = 'Дуэли доступны только в обычном мире.';
      return { kind: 'flush' };
    }
    const result = action === 'duel_refresh'
      ? { ok: true as const, message: undefined }
      : action === 'duel_challenge'
        ? host.duels.challenge(player.id, message.playerId ?? '')
        : action === 'duel_accept'
          ? host.duels.accept(player.id, message.requestId ?? '')
          : host.duels.decline(player.id, message.requestId ?? '');
    session.message = result.message;
    return { kind: 'flush' };
  }
  if (action === 'back') {
    if (session.screen === 'friend-chat') session.activeFriendId = undefined;
    if (session.screen === 'dm-review') session.dmReview = undefined;
    session.screen = parentMenuScreen(session.screen);
    return { kind: 'flush' };
  }
  if (action === 'spawn') return { kind: 'spawn' };
  if (action === 'set_home_name') {
    session.homeNameText = message.name ?? '';
    return { kind: 'flush' };
  }
  if (action === 'home_create') {
    const parsed = validateHomeName(message.name ?? session.homeNameText);
    if (!parsed.ok) {
      session.message = parsed.error;
      return { kind: 'flush' };
    }
    if (host.homes.get(player.id, parsed.name)) {
      session.message = host.homes.uniqueError().error;
      return { kind: 'flush' };
    }
    const result = host.homes.set(player.id, parsed.name, {
      worldId: dimensionWorldId(host.worldId, player.dimension ?? 'overworld'),
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
    }, host.maxHomesFor(player));
    session.message = result.ok ? undefined : result.error;
    if (result.ok) session.homeNameText = '';
    session.screen = 'homes';
    return { kind: 'flush' };
  }
  if (action === 'home_teleport' && message.name) {
    if (!host.homes.get(player.id, message.name)) {
      session.message = HOME_MISSING_ERROR;
      return { kind: 'flush' };
    }
    return { kind: 'home-teleport', name: message.name };
  }
  if (action === 'home_delete' && message.name) {
    session.pendingHomeName = message.name;
    session.screen = 'home-delete-confirm';
    return { kind: 'flush' };
  }
  if (action === 'home_cancel_delete') {
    session.pendingHomeName = undefined;
    session.screen = 'homes';
    return { kind: 'flush' };
  }
  if (action === 'home_confirm_delete') {
    if (session.pendingHomeName) {
      const result = host.homes.remove(player.id, session.pendingHomeName);
      if (!result.ok) session.message = result.error;
    }
    session.pendingHomeName = undefined;
    session.screen = 'homes';
    return { kind: 'flush' };
  }
  if (action === 'set_friend_name') {
    session.friendNameText = message.name ?? '';
    return { kind: 'flush' };
  }
  if (action === 'friends_set_tp') {
    host.friends.setAllowTeleport(player.id, message.enabled === true);
    return { kind: 'flush' };
  }
  if (action === 'friends_request') {
    const name = (message.name ?? session.friendNameText).trim();
    if (!name) {
      session.message = FRIENDS_EMPTY_NAME_ERROR;
      return { kind: 'flush' };
    }
    const result = host.friends.request(player.id, name);
    session.message = result.ok ? undefined : result.error;
    if (result.ok) session.friendNameText = '';
    session.screen = 'friends';
    return { kind: 'refresh-players', affected: result.affected ?? [player.id] };
  }
  if (action === 'friends_accept' && message.requestId) {
    const result = host.friends.accept(player.id, message.requestId);
    session.message = result.ok ? undefined : result.error;
    return { kind: 'refresh-players', affected: result.affected ?? [player.id] };
  }
  if (action === 'friends_reject' && message.requestId) {
    const result = host.friends.reject(player.id, message.requestId);
    session.message = result.ok ? undefined : result.error;
    return { kind: 'refresh-players', affected: result.affected ?? [player.id] };
  }
  if (action === 'friends_teleport' && message.playerId) {
    const gate = host.friends.canTeleportTo(player.id, message.playerId);
    if (!gate.ok) {
      session.message = gate.error;
      return { kind: 'flush' };
    }
    return { kind: 'friend-teleport', playerId: message.playerId };
  }
  if (action === 'friends_delete' && message.playerId) {
    session.pendingFriendId = message.playerId;
    session.pendingFriendName = host.friends.sortedFriends(player.id).find((row) => row.playerId === message.playerId)?.name
      ?? message.playerId;
    session.screen = 'friend-delete-confirm';
    return { kind: 'flush' };
  }
  if (action === 'friends_cancel_delete') {
    session.pendingFriendId = undefined;
    session.pendingFriendName = undefined;
    session.screen = 'friends';
    return { kind: 'flush' };
  }
  if (action === 'friends_chat' && message.playerId) {
    if (!host.friends.isFriend(player.id, message.playerId)) {
      session.message = DIRECT_MESSAGE_NOT_FRIEND_ERROR;
      session.screen = 'friends';
      session.activeFriendId = undefined;
      return { kind: 'flush' };
    }
    session.activeFriendId = message.playerId;
    session.screen = 'friend-chat';
    session.message = undefined;
    return { kind: 'open-friend-chat', friendId: message.playerId };
  }
  if (action === 'friends_confirm_delete') {
    const affected = [player.id];
    if (session.pendingFriendId) {
      const result = host.friends.remove(player.id, session.pendingFriendId);
      if (!result.ok) session.message = result.error;
      if (result.affected) affected.push(...result.affected);
    }
    session.pendingFriendId = undefined;
    session.pendingFriendName = undefined;
    session.screen = 'friends';
    return { kind: 'refresh-players', affected };
  }
  if (action === 'clans_list') return { kind: 'open-clan', view: 'ranking' };
  if (action === 'clans_create') {
    if (host.clan.playerClan(player.id)) {
      session.screen = 'clans';
      session.message = CLAN_ALREADY_MEMBER_ERROR;
      return { kind: 'flush' };
    }
    return { kind: 'open-clan', view: 'create' };
  }
  if (action === 'clans_mine') {
    if (!host.clan.playerClan(player.id)) {
      session.screen = 'clans';
      session.message = 'Вы не состоите в клане.';
      return { kind: 'flush' };
    }
    return { kind: 'open-clan', view: 'mine' };
  }
  if (action === 'clans_invitations') return { kind: 'open-clan', view: 'accept' };
  if (action === 'claim_open' && message.claimId) {
    const claim = host.findOwnedClaim(player, message.claimId);
    if (!claim) {
      session.message = 'Приват не найден.';
      return { kind: 'flush' };
    }
    session.claimId = claim.id;
    session.claimNameText = claim.name;
    session.screen = 'claim-settings';
    return { kind: 'flush' };
  }
  if (action === 'set_claim_name') {
    session.claimNameText = message.name ?? '';
    return { kind: 'flush' };
  }
  if (action === 'claim_rename') {
    const claim = session.claimId ? host.findOwnedClaim(player, session.claimId) : undefined;
    const parsed = (message.name ?? session.claimNameText).trim();
    if (!claim || !parsed) {
      session.message = 'Введите название привата.';
      return { kind: 'flush' };
    }
    if (parsed.length > 24) {
      session.message = 'Название привата не длиннее 24 символов.';
      return { kind: 'flush' };
    }
    const store = host.loadClaims();
    const live = store.claims.find((entry) => entry.id === claim.id);
    if (!live || !host.findOwnedClaim(player, live.id)) {
      session.message = 'Приват не найден.';
      return { kind: 'flush' };
    }
    const key = parsed.toLowerCase();
    if (store.claims.some((entry) => entry.owner === live.owner && entry.name.toLowerCase() === key && entry.id !== live.id)) {
      session.message = `Приват с названием «${parsed}» уже есть.`;
      return { kind: 'flush' };
    }
    live.name = parsed;
    host.saveClaims(store);
    session.claimNameText = parsed;
    return { kind: 'flush' };
  }
  if (action === 'claim_set_pvp') {
    const claim = session.claimId ? host.findOwnedClaim(player, session.claimId) : undefined;
    const store = host.loadClaims();
    const live = claim ? store.claims.find((entry) => entry.id === claim.id) : undefined;
    if (!live || !host.findOwnedClaim(player, live.id)) {
      session.message = 'Приват не найден.';
      return { kind: 'flush' };
    }
    live.flags.pvp = message.enabled === true;
    host.saveClaims(store);
    return { kind: 'flush' };
  }
  if (action === 'set_claim_member') {
    session.claimMemberText = message.name ?? '';
    return { kind: 'flush' };
  }
  if (action === 'claim_add_member') {
    const claim = session.claimId ? host.findOwnedClaim(player, session.claimId) : undefined;
    const name = (message.name ?? session.claimMemberText).trim();
    if (!claim || !name) {
      session.message = 'Введите ник игрока.';
      return { kind: 'flush' };
    }
    const subject = host.resolvePlayer(name);
    if (!subject.ok) {
      session.message = subject.error;
      return { kind: 'flush' };
    }
    const store = host.loadClaims();
    const live = store.claims.find((entry) => entry.id === claim.id);
    if (!live || !host.findOwnedClaim(player, live.id)) {
      session.message = 'Приват не найден.';
      return { kind: 'flush' };
    }
    if (!live.members.includes(subject.playerId)) live.members.push(subject.playerId);
    host.saveClaims(store);
    session.claimMemberText = '';
    return { kind: 'flush' };
  }
  if (action === 'claim_remove_member') {
    const targetId = message.playerId && isPlayerId(message.playerId)
      ? canonicalPlayerId(message.playerId)
      : undefined;
    if (!targetId) {
      session.message = 'Игрок не найден.';
      return { kind: 'flush' };
    }
    const claim = session.claimId ? host.findOwnedClaim(player, session.claimId) : undefined;
    const store = host.loadClaims();
    const live = claim ? store.claims.find((entry) => entry.id === claim.id) : undefined;
    if (!live || !host.findOwnedClaim(player, live.id)) {
      session.message = 'Приват не найден.';
      return { kind: 'flush' };
    }
    if (!live.members.includes(targetId)) {
      session.message = 'Участник не найден.';
      return { kind: 'flush' };
    }
    live.members = live.members.filter((member) => member !== targetId);
    host.saveClaims(store);
    return { kind: 'flush' };
  }
  if (action === 'claim_delete') {
    const claim = session.claimId ? host.findOwnedClaim(player, session.claimId) : undefined;
    session.pendingClaimName = claim?.name;
    session.screen = 'claim-delete-confirm';
    return { kind: 'flush' };
  }
  if (action === 'claim_cancel_delete') {
    session.screen = 'claim-settings';
    return { kind: 'flush' };
  }
  if (action === 'claim_confirm_delete') {
    const owned = session.claimId ? host.findOwnedClaim(player, session.claimId) : undefined;
    if (!owned) {
      session.message = 'Приват не найден.';
      session.claimId = undefined;
      session.pendingClaimName = undefined;
      session.screen = 'claims';
      return { kind: 'flush' };
    }
    const store = host.loadClaims();
    const index = store.claims.findIndex((entry) => entry.id === owned.id);
    if (index >= 0 && host.findOwnedClaim(player, owned.id)) {
      store.claims.splice(index, 1);
      host.saveClaims(store);
    } else {
      session.message = 'Приват не найден.';
    }
    session.claimId = undefined;
    session.pendingClaimName = undefined;
    session.screen = 'claims';
    return { kind: 'flush' };
  }
  if (action === 'set_trade_name') {
    session.tradeNameText = message.name ?? '';
    return { kind: 'flush' };
  }
  if (action === 'trade_refresh') {
    session.message = undefined;
    return { kind: 'flush' };
  }
  if (action === 'trade_request') {
    const name = (message.name ?? session.tradeNameText).trim();
    if (!name) {
      session.message = TRADE_EMPTY_NAME_ERROR;
      return { kind: 'flush' };
    }
    const result = host.trade.request(player.id, name);
    session.message = result.ok ? undefined : result.error;
    if (result.ok) session.tradeNameText = '';
    return { kind: 'trade-request', affected: result.affected ?? [player.id] };
  }
  if (action === 'trade_accept' && message.requestId) {
    const result = host.trade.acceptRequest(player.id, message.requestId);
    if (!result.ok) {
      session.message = result.error;
      return { kind: 'flush' };
    }
    return { kind: 'trade-session', affected: result.affected ?? [player.id] };
  }
  if (action === 'trade_reject' && message.requestId) {
    const result = host.trade.rejectRequest(player.id, message.requestId);
    session.message = result.ok ? undefined : result.error;
    return { kind: 'trade-request', affected: result.affected ?? [player.id] };
  }
  if (action === 'auction_open') return { kind: 'open-auction', view: 'browse' };
  if (action === 'auction_list') return { kind: 'open-auction', view: 'list' };
  if (action === 'auction_sell') return { kind: 'open-auction', view: 'sell' };
  if (action === 'auction_history') {
    session.screen = 'auction-history';
    return { kind: 'flush' };
  }
  if (action === 'donate_retry') {
    host.reloadDonation();
    session.screen = 'donate';
    return { kind: 'flush' };
  }
  if (action === 'donate_color') {
    const color = (message.color ?? message.name ?? '').trim().toLowerCase();
    session.screen = 'donate-color';
    if (color !== 'reset' && !isNickColorId(color)) {
      session.message = 'Выберите цвет из палитры.';
      return { kind: 'flush' };
    }
    return { kind: 'donate-command', command: `/nickcolor ${color}`, screen: 'donate-color', closeOnSuccess: false };
  }
  if (action === 'donate_announce') {
    session.screen = 'donate-announce';
    const text = sanitizeAnnouncementText(message.text ?? '');
    if (!text) {
      session.message = `Введите текст объявления до ${ANNOUNCE_TEXT_MAX} символов.`;
      return { kind: 'flush' };
    }
    return { kind: 'donate-command', command: `/an ${text}`, screen: 'donate-announce', closeOnSuccess: false };
  }
  if (action === 'donate_invsee' || action === 'donate_invseeop') {
    session.screen = 'donate-invsee';
    const name = (message.name ?? '').trim();
    if (!/^[A-Za-z0-9]{2,13}$/.test(name)) {
      session.message = 'Выберите игрока, который сейчас онлайн.';
      return { kind: 'flush' };
    }
    const command = action === 'donate_invseeop' ? `/invseeop ${name}` : `/invsee ${name}`;
    return { kind: 'donate-command', command, screen: 'donate-invsee', closeOnSuccess: true };
  }
  if (action === 'donate_back') {
    session.screen = 'donate-back';
    const point = host.deathPoint(player);
    if (!point) {
      session.message = 'Точка смерти не сохранена.';
      return { kind: 'flush' };
    }
    return { kind: 'donate-command', command: '/back', screen: 'donate-back', closeOnSuccess: true };
  }
  if (action === 'donate_tp') {
    session.screen = 'donate-tp';
    if (message.x === undefined || message.y === undefined || message.z === undefined) {
      session.message = 'Введите координаты X, Y и Z.';
      return { kind: 'flush' };
    }
    return {
      kind: 'donate-command',
      command: `/tp ${message.x} ${message.y} ${message.z}`,
      screen: 'donate-tp',
      closeOnSuccess: true,
    };
  }
  if (action === 'donate_ec') {
    session.screen = 'donate';
    return { kind: 'donate-command', command: '/ec', screen: 'donate', closeOnSuccess: true };
  }
  if (action === 'donate_kit') {
    session.screen = 'donate';
    const kit = parseKitName(message.name);
    if (!kit) {
      session.message = 'Некорректное имя набора.';
      return { kind: 'flush' };
    }
    return { kind: 'donate-command', command: `/kit ${kit}`, screen: 'donate', closeOnSuccess: false };
  }
  if (action === 'donate_pet') {
    session.screen = 'donate-pets';
    const pet = message.name?.trim().toLowerCase();
    if (!isCosmeticPetSelection(pet)) {
      session.message = playerText.spawnpetUsage;
      return { kind: 'flush' };
    }
    const command = host.liveCosmeticPet(player) === pet ? '/spawnpet off' : `/spawnpet ${pet === 'creeper' ? 'crystal' : pet}`;
    return { kind: 'donate-command', command, screen: 'donate-pets', closeOnSuccess: false };
  }
  void (message.screen as GameMenuScreenKind | undefined);
  return { kind: 'flush' };
}
