import { isEnchantmentId } from '../src/enchanting/types';
import { isItemInstanceId } from '../src/inventory/itemInstance';
import { isCollectiblePaintingItemId } from '../src/items/collectiblePaintings';
import {
  isAnnouncementBoardId,
  parseAnnouncementBoardNet,
  type AnnouncementBoardNet,
} from './announcementBoard';
import { SIMULATION_REVISION, joinIsCompatible } from './compatibility';
import { MAX_CHAT_LENGTH, PROTOCOL_VERSION } from './config';
import { isChatChannel, type ChatChannel, type ChatMessageStyle } from './chat';
import { parseEventChestBarPoint, type EventChestBarSnapshot } from './eventChestBar';
import type { PlayerNameStyle } from './donationRanks';
import type { ReferralMenuState } from './referral';
import { DIRECT_MESSAGE_PAGE } from './directMessages';
import type { DuelIncomingRow, DuelMenuStats, DuelNearbyRow, DuelOutgoingRow } from './duels';
export type { ChatChannel } from './chat';
import { sanitizePlayerName } from './playerName';
import type { AppliedMovementStep } from './playerCommand';
import type { ActionRejectReason, BowActionDiagnostics, CombatActionDiagnostics, EntityUseActionDiagnostics, PlayerActionKind } from './playerActions';
import type { EmoteId } from './emotes';
import { isEmoteId } from './emotes';
import type { PlayerPresentationState } from './playerPresentation';
import {
  parseNetworkAppearance,
  type PlayerAppearance,
} from '../src/player/appearance/PlayerAppearance';
import {
  HOLOGRAM_MAX_NAME,
  parseHologramAppearanceLenient,
  parseHologramAppearanceStrict,
  parseHologramEditorPatch,
  type HologramFont,
  type HologramKind,
  type HologramTextStyle,
} from './hologramStyle';
export type { HologramFont, HologramKind, HologramTextStyle } from './hologramStyle';
export type { PlayerPresentationState } from './playerPresentation';
export type { PlayerAppearance };

export type { AppliedMovementStep } from './playerCommand';
export type { ActionRejectReason, PlayerActionKind } from './playerActions';
export type { CombatActionDiagnostics, CombatActionResultKind, CombatStaleReason, EntityUseActionDiagnostics } from './playerActions';
export type { BowActionDiagnostics } from './playerActions';

export type GameMode = 'survival' | 'creative' | 'spectator';

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export type Vec3 = readonly [number, number, number];

export type ContainerKind = 'inventory' | 'crafting-table' | 'chest' | 'furnace' | 'portal-chest' | 'invsee' | 'invsee-op' | 'enchanting-table';

/** Mutable shared or personal container state. A crafting table grid is carry state, not one of these. */
export function isRevisionedContainerKind(kind: string | undefined): kind is 'chest' | 'furnace' | 'portal-chest' {
  return kind === 'chest' || kind === 'furnace' || kind === 'portal-chest';
}

export type InventoryActionKind =
  | 'click'
  | 'drop_selected'
  | 'drop_cursor'
  | 'drop_slot'
  | 'move_stack'
  | 'split_stack'
  | 'hotbar_swap'
  | 'offhand_swap'
  | 'collect_matching'
  | 'drag_distribute'
  | 'quick_move_matching'
  | 'select'
  | 'open'
  | 'close'
  | 'recipe'
  | 'craft_recipe'
  | 'enchant';

export type EntityKind = 'item' | 'mob' | 'minecart' | 'tnt' | 'arrow' | 'falling' | 'firework';

export type VehicleAction = 'enter' | 'exit' | 'steer';

/** Exact server-owned armor identities used only for player presentation. */
export interface PlayerEquipmentState {
  readonly head: string | null;
  readonly chest: string | null;
  readonly legs: string | null;
  readonly feet: string | null;
  /** Worn pieces that carry one enchantment. Absent means none of them do. */
  readonly enchanted?: {
    readonly head: boolean;
    readonly chest: boolean;
    readonly legs: boolean;
    readonly feet: boolean;
  };
}

export interface PlayerSnapshot {
  readonly presentation?: PlayerPresentationState;
  readonly equipment?: PlayerEquipmentState;
  /**
   * Join and AOI baselines only. Ordinary updates use `player_appearance`.
   */
  readonly appearance?: PlayerAppearance;
  readonly id: string;
  readonly name: string;
  readonly nameStyle?: PlayerNameStyle;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly health: number;
  readonly gamemode: GameMode;
  readonly sneaking: boolean;
  readonly sprinting: boolean;
  readonly onGround: boolean;
  readonly selectedSlot: number;
  readonly invisible?: boolean;
  readonly onFire?: boolean;
  readonly hunger?: number;
  readonly armor?: number;
  readonly ridingEntityId?: string;
  readonly dead?: boolean;
  /** Current dimension. Missing on older servers means the overworld. */
  readonly dimension?: 'overworld' | 'nether';
  /**
   * Seconds left before a nether portal commits. Omitted when the player is not channeling.
   * Only the local player's copy is displayed.
   */
  readonly portalCountdown?: number;
  /** Command applied on the last physics tick of this snapshot. */
  readonly inputSeq?: number;
  /** Same as inputSeq; named so ACK mapping is not mistaken for a tick id. */
  readonly ackCommandSeq?: number;
  /**
   * Authoritative pose after each physics tick in this flush (bounded).
   * Catch-up of N ticks includes N steps so the client can map history.
   */
  readonly appliedSteps?: readonly AppliedMovementStep[];
  /**
   * DEV: last few server physics ticks with the input seq actually applied.
   * Latest `inputSeq` alone cannot reconstruct a multi-tick interval.
   */
  readonly appliedTicks?: readonly AppliedInputTick[];
  /** Creative flight. Omitted by older servers; prediction keeps local isFlying. */
  readonly flying?: boolean;
  /**
   * Authoritative melee knockback physics mode (`PlayerController.inMeleeKnockback`).
   * Omitted by older servers; prediction defaults missing values safely to false.
   */
  readonly meleeKnockback?: boolean;
  /** Monotonic count of applied melee impulses. Omitted by older servers. */
  readonly meleeKnockbackSeq?: number;
  /**
   * Authoritative movement epoch. A change is a teleport/respawn discontinuity:
   * do not reconcile or interpolate across it.
   */
  readonly movementEpoch?: number;
  readonly afk?: boolean;
  readonly connectionLost?: boolean;
  /**
   * One contiguous skipped span. Set only when `queueSkippedRanges` has a
   * single entry, so an older client is not told to drop commands the server kept.
   */
  readonly queueCompacted?: {
    readonly fromCommandSeq: number;
    readonly toCommandSeq: number;
  };
  /**
   * Every contiguous span the server intentionally did not simulate since the
   * previous snapshot. Adjacent seqs are merged. A gap is a separate entry.
   * At most 8 ranges. A further disjoint skip is `queueSkippedOverflow`, not a 9th entry.
   */
  readonly queueSkippedRanges?: readonly {
    readonly fromCommandSeq: number;
    readonly toCommandSeq: number;
  }[];
  /**
   * One contiguous tail of commands refused after `queueSkippedRanges` was full.
   * Until the snapshot that carries this span, every newer movement command
   * extends it and is not simulated. It is not merged across the gap into the ranges above.
   */
  readonly queueSkippedOverflow?: {
    readonly fromCommandSeq: number;
    readonly toCommandSeq: number;
  };
  /** DEV localhost RTT trace for the input seq this pose used. */
  readonly netTiming?: {
    readonly clientSentAt?: number;
    readonly serverRecvAt?: number;
    readonly serverSimAt?: number;
    readonly serverSentAt?: number;
  };
  /** DEV session/socket isolation. Never includes the raw session token. */
  readonly session?: PlayerSessionDiag;
}

export interface AppliedInputTick {
  readonly tick: number;
  readonly seq: number;
  readonly forward: number;
  readonly right: number;
  readonly jump: boolean;
  readonly sneak: boolean;
  readonly descend: boolean;
  readonly flySprint: boolean;
  readonly y: number;
  readonly vy: number;
  readonly flying: boolean;
  readonly onGround: boolean;
}

export interface PlayerSessionDiag {
  readonly tokenFp: string;
  readonly connectionId: string;
  readonly joinCount: number;
  readonly resumeCount: number;
  readonly activeSockets: number;
  readonly lastInputConn: string;
  readonly inputGapMs?: number;
  readonly inputPackets?: number;
  /** DEV/diag: queued movement commands at snapshot time. */
  readonly commandQueue?: number;
  /** DEV/diag: melee attacks waiting on a command boundary. */
  readonly pendingMelee?: number;
  /** DEV/diag: commands rejected because the queue was already at the hard cap. */
  readonly commandQueueOverload?: number;
  /** DEV/diag: continuous commands removed by the latency budget. */
  readonly commandQueueCompacted?: number;
  /** DEV/diag: highest input seq the server has observed. */
  readonly lastInputSeq?: number;
  /** DEV/diag: command seq applied on the latest physics tick. */
  readonly appliedCommandSeq?: number;
}

export interface RemotePlayerInfo {
  readonly invisible?: boolean;
  readonly presentation?: PlayerPresentationState;
  readonly equipment?: PlayerEquipmentState;
  readonly appearance?: PlayerAppearance;
  readonly health?: number;
  readonly dead?: boolean;
  readonly onFire?: boolean;
  readonly afk?: boolean;
  readonly connectionLost?: boolean;
  readonly id: string;
  readonly name: string;
  readonly gamemode?: GameMode;
  readonly nameStyle?: PlayerNameStyle;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

export type WorldModifications = Record<string, Record<string, number>>;
export type WorldBlockStates = Record<string, unknown>;

export interface EffectSnapshot {
  readonly id: string;
  readonly amplifier: number;
  readonly remainingTicks: number;
}

export interface EntitySnapshot {
  readonly id: string;
  readonly kind: EntityKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly vx?: number;
  readonly vy?: number;
  readonly vz?: number;
  /** Retained trajectory for an arrow whose live velocity is zero in a block. */
  readonly impactVx?: number;
  readonly impactVy?: number;
  readonly impactVz?: number;
  readonly itemId?: string;
  readonly count?: number;
  readonly mobKind?: string;
  readonly health?: number;
  readonly maxHealth?: number;
  readonly bossStrike?: number;
  readonly bossStrikeAge?: number;
  readonly onFire?: boolean;
  readonly hurt?: boolean;
  readonly invisible?: boolean;
  readonly variant?: string;
  readonly primed?: boolean;
  readonly fuse?: number;
  readonly passengerId?: string;
  readonly state?: string;
  readonly blockId?: number;
  readonly ownerId?: string;
  readonly sitting?: boolean;
  readonly angry?: boolean;
  /** Configured Mega Zombie spawn. HP-bar range is measured from here. */
  readonly anchorX?: number;
  readonly anchorY?: number;
  readonly anchorZ?: number;
}

export type NetworkEntityEventKind = 'hurt' | 'death' | 'projectile_spawn' | 'projectile_hit';

export interface NetworkEntityEvent {
  readonly entityId: string;
  readonly kind: NetworkEntityEventKind;
}

export type NetworkBlockAttachment = 'floor' | 'wall' | 'ceiling';
export type NetworkHorizontalFacing = 'north' | 'south' | 'east' | 'west';
export type NetworkRailShape =
  | 'north_south'
  | 'east_west'
  | 'north_east'
  | 'north_west'
  | 'south_east'
  | 'south_west'
  | 'ascending_north'
  | 'ascending_south'
  | 'ascending_east'
  | 'ascending_west';

/** Subset of `BlockRenderState` that travels on live block packets. */
export interface NetworkBlockState {
  readonly powered?: boolean;
  readonly power?: number;
  readonly attachment?: NetworkBlockAttachment;
  readonly facing?: NetworkHorizontalFacing;
  readonly open?: boolean;
  readonly half?: 'lower' | 'upper';
  readonly hinge?: 'left' | 'right';
  readonly slabType?: 'bottom' | 'top' | 'double';
  readonly stairHalf?: 'bottom' | 'top';
  readonly fluidLevel?: number;
  readonly fluidFalling?: boolean;
  readonly railShape?: NetworkRailShape;
  readonly hydrated?: boolean;
  readonly age?: number;
  readonly display?:readonly string[];
  readonly bedPart?: 'foot' | 'head';
  readonly signRotation?: number;
  readonly paintingItemId?: string;
  /** Server-minted physical instance. Clients cannot choose this value. */
  readonly paintingInstanceId?: string;
  readonly announcementBoardId?: string;
  readonly boardU?: number;
  readonly boardV?: number;
}

export interface BlockChange {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly blockId: number;
  readonly state?: NetworkBlockState;
}

export interface ClientJoinMessage {
  readonly type: 'join';
  readonly stateStream?: 1;
  readonly poseCodec?: 1;
  readonly sceneCodec?: 1;
  readonly blockCodec?: 1;
  readonly protocol: typeof PROTOCOL_VERSION;
  readonly simulationRevision: typeof SIMULATION_REVISION;
  /** Diagnostic only. A different build id does not block a compatible simulation. */
  readonly buildId?: string;
  readonly name?: string;
  readonly sessionToken?: string;
  /** Explicit new-guest request. Does not reuse or erase a stored credential by itself. */
  readonly freshGuest?: boolean;
  readonly appearance?: PlayerAppearance;
  /**
   * `resume_yandex` opens an already linked character.
   * `yandex_auto` asks the server to resume a linked character or, when none
   * exists, keep the guest join and bind that signed id. A client boolean is
   * not a mode and is ignored.
   */
  readonly authMode?: 'resume_yandex' | 'yandex_auto';
  readonly yandexProof?: string;
  /** Explicit switch away from the local guest after the server reported a conflict. */
  readonly confirmYandexResume?: boolean;
}

export interface ClientAuthLinkMessage {
  readonly type: 'auth_link';
  readonly proof: string;
  /** Correlates this request with auth_result. Not a credential. */
  readonly requestId?: string;
}

export interface ClientRewardedToolMessage {
  readonly type: 'rewarded_tool';
  readonly action: 'accept' | 'claim' | 'cancel';
  readonly requestId: string;
}

export const SUBSCRIPTION_BONUS_ACTIONS = ['status', 'open', 'claim'] as const;
export type SubscriptionBonusAction = (typeof SUBSCRIPTION_BONUS_ACTIONS)[number];

export interface ClientSubscriptionBonusMessage {
  readonly type: 'subscription_bonus';
  readonly action: SubscriptionBonusAction;
  readonly requestId: string;
}

export interface ClientAppearanceMessage {
  readonly type: 'appearance';
  readonly skinId: string;
  readonly model: PlayerAppearance['model'];
  readonly layers: PlayerAppearance['layers'];
}

export interface ClientInputMessage {
  readonly type: 'input';
  readonly seq: number;
  readonly clientTick?: number;
  readonly forward: number;
  readonly right: number;
  readonly jump: boolean;
  /**
   * Physical jump level for Creative Flight. Absent on older clients, which
   * the server treats as the same edge as `jump`.
   */
  readonly manualJump?: boolean;
  readonly sneak: boolean;
  readonly sprint: boolean;
  readonly descend: boolean;
  readonly flySprint: boolean;
  readonly yaw: number;
  readonly pitch: number;
  readonly selectedSlot: number;
  readonly mining?: boolean;
  readonly use?: boolean;
  readonly vehicleForward?: number;
  /**
   * Client's last authoritative movement epoch. Packets from an older epoch
   * are pre-teleport intents and must not be simulated.
   */
  readonly movementEpoch?: number;
  /** DEV: client performance.now() when this packet was sent. */
  readonly clientSentAt?: number;
}

export interface ClientBlockIntentFields {
  readonly actionSeq?: number;
  readonly commandSeq?: number;
  readonly selectedSlot?: number;
  readonly targetBlockId?: number;
  readonly faceX?: number;
  readonly faceY?: number;
  readonly faceZ?: number;
  readonly hitX?: number;
  readonly hitY?: number;
  readonly hitZ?: number;
}

export interface ClientBreakBlockMessage extends ClientBlockIntentFields {
  readonly type: 'break_block';
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ClientPlaceBlockMessage extends ClientBlockIntentFields {
  readonly type: 'place_block';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly blockId?: number;
}

export interface ClientChatMessage {
  readonly type: 'chat';
  readonly text: string;
  /** Client intent only. Server ignores forged sender/recipients/coords/clan. */
  readonly channel?: ChatChannel;
  /** One send. Replays of the same id must not move money twice. */
  readonly clientRequestId?: string;
}

export interface ClientViewMessage {
  readonly type: 'view';
  readonly cx: number;
  readonly cz: number;
  readonly radius: number;
}

export interface ClientPingMessage {
  readonly type: 'ping';
  readonly t: number;
}

export interface ClientInventoryActionMessage {
  readonly type: 'inventory_action';
  readonly action: InventoryActionKind;
  readonly key?: string;
  readonly sourceKey?: string;
  readonly targetKey?: string;
  readonly keys?: readonly string[];
  readonly button?: 'left' | 'right';
  readonly shift?: boolean;
  readonly slot?: number;
  readonly count?: number;
  /** Drop the whole authoritative stack. Client item ids are not accepted. */
  readonly all?: boolean;
  /**
   * Stack identity the player saw when the gesture started.
   * Move, drop, and split compare it with the live stack and reject a mismatch.
   * `quick_move_matching` uses it as a merge-identity hint with no count.
   * The server only selects live stacks with that identity. It never creates an item from it.
   */
  readonly signature?: string;
  readonly kind?: ContainerKind;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly recipeId?: string;
  /** Chosen enchantment id. The server decides whether it is legal and what it costs. */
  readonly enchantment?: string;
  /** One client intent. The server owns the resulting items. */
  readonly requestId?: string;
  /** Inventory revision the client last accepted. Not an instruction to set it. */
  readonly expectedInventoryRevision?: number;
  /** Shared container revision the client last accepted, when a container is involved. */
  readonly expectedContainerRevision?: number;
}

export interface ClientInteractMessage extends ClientBlockIntentFields {
  readonly type: 'interact';
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
}

export interface ClientAttackMessage {
  readonly type: 'attack';
  readonly actionSeq?: number;
  readonly commandSeq?: number;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly targetId?: string;
  readonly targetRenderTick?: number;
}

export interface ClientBowReleaseMessage {
  readonly type: 'bow_release';
  readonly actionSeq: number;
  readonly commandSeq: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly selectedSlot?: number;
  readonly renderTick?: number;
}

export interface ClientActionMessage {
  /** Presented feet between commandSeq - 2 and commandSeq - 1. Never client coordinates. */
  readonly eyeAlpha?: number;
  /** PvP only. Bind to the next ordered input, never execute before it. */
  readonly beforeInput?: true;
  readonly movementEpoch?: number;
  readonly cartId?: string;
  readonly type: 'action';
  readonly actionSeq: number;
  readonly commandSeq: number;
  readonly kind: PlayerActionKind;
  readonly selectedSlot?: number;
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
  readonly targetBlockId?: number;
  readonly faceX?: number;
  readonly faceY?: number;
  readonly faceZ?: number;
  readonly hitX?: number;
  readonly hitY?: number;
  readonly hitZ?: number;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly targetId?: string;
  readonly targetRenderTick?: number;
  /**
   * Untrusted client press timestamp (`performance.now()`). Optional telemetry
   * for AutoClicker observation. Ignored by combat resolution.
   */
  readonly clientClickAtMs?: number;
  readonly renderTick?: number;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
}

export interface ClientPickupMessage {
  readonly type: 'pickup';
  readonly entityId?: string;
}

export interface ClientBookUpdateMessage {
  readonly type: 'book_update';
  readonly slot: number;
  readonly pages: readonly string[];
  readonly title?: string;
  /** Finalize using the authenticated server player as author. */
  readonly sign?: boolean;
}

export interface ClientAnnouncementClearMessage {
  readonly type: 'announcement_clear';
  readonly boardId: string;
}

export interface ClientSignUpdateMessage {
  readonly type: 'sign_update';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lines: readonly string[];
}

export interface ClientRespawnMessage {
  readonly type: 'respawn';
}

export interface ClientHologramInteractMessage {
  readonly type: 'hologram_interact';
  readonly name: string;
}

export interface ClientHologramUpdateMessage {
  readonly type: 'hologram_update';
  readonly name: string;
  readonly lines: readonly string[];
  readonly font: HologramFont;
  readonly size: number;
  readonly style: HologramTextStyle;
  readonly kind?: HologramKind;
  readonly timerDuration?: number;
  readonly backgroundEnabled?: boolean;
  readonly backgroundWidth?: number;
  readonly backgroundHeight?: number;
  readonly billboard?: boolean;
}

export interface ClientVehicleInputMessage {
  readonly type: 'vehicle_input';
  readonly action: VehicleAction;
  readonly entityId?: string;
  readonly forward?: number;
}

export type AuctionActionKind =
  | 'close'
  | 'search'
  | 'page'
  | 'refresh'
  | 'select'
  | 'buy'
  | 'back'
  | 'select_slot'
  | 'set_amount'
  | 'set_price'
  | 'create'
  | 'cancel'
  | 'relist'
  | 'claim'
  | 'category'
  | 'sort'
  | 'tab'
  | 'history_filter';

export interface ClientAuctionActionMessage {
  readonly type: 'auction_action';
  readonly action: AuctionActionKind;
  readonly listingId?: string;
  readonly search?: string;
  readonly page?: number;
  readonly slot?: number;
  readonly amount?: number;
  readonly price?: string | number;
  readonly clientRequestId?: string;
  readonly category?: string;
  readonly sort?: string;
  readonly view?: string;
  readonly historyFilter?: string;
  readonly viewSeq?: number;
}

export type ClanActionKind =
  | 'close'
  | 'back'
  | 'search'
  | 'refresh'
  | 'page'
  | 'select_clan'
  | 'select_icon'
  | 'set_name'
  | 'create'
  | 'confirm_create'
  | 'cancel_create'
  | 'confirm_delete'
  | 'cancel_delete'
  | 'select_player'
  | 'confirm_invite'
  | 'cancel_invite'
  | 'select_invitation'
  | 'confirm_accept'
  | 'cancel_accept'
  | 'confirm_leave'
  | 'cancel_leave'
  | 'select_member'
  | 'confirm_makeleader'
  | 'cancel_makeleader'
  | 'kick'
  | 'confirm_kick'
  | 'cancel_kick'
  | 'join'
  | 'confirm_join'
  | 'cancel_join'
  | 'confirm_replace_request'
  | 'cancel_replace_request'
  | 'open_requests'
  | 'select_request'
  | 'confirm_accept_request'
  | 'cancel_accept_request'
  | 'set_invite_name'
  | 'invite_by_name'
  | 'set_member_sort'
  | 'set_ranking_sort'
  | 'open_member'
  | 'promote_veteran'
  | 'demote_veteran'
  | 'transfer_leader'
  | 'confirm_transfer_leader'
  | 'cancel_transfer_leader'
  | 'friends_request'
  | 'friends_cancel'
  | 'reject_invitation'
  | 'open_announce'
  | 'set_announce_text'
  | 'send_announcement'
  | 'set_base'
  | 'confirm_set_base'
  | 'cancel_set_base'
  | 'teleport_to_base'
  | 'open_tab'
  | 'deposit_treasury'
  | 'confirm_restore'
  | 'select_crest'
  | 'select_banner'
  | 'refresh_tasks';

export interface ClientClanActionMessage {
  readonly type: 'clan_action';
  readonly action: ClanActionKind;
  readonly clanId?: string;
  readonly playerId?: string;
  readonly invitationId?: string;
  readonly requestId?: string;
  readonly search?: string;
  readonly page?: number;
  readonly icon?: string;
  readonly name?: string;
  readonly text?: string;
  readonly sort?: 'money' | 'kills';
  readonly clientRequestId?: string;
  readonly tab?: 'overview' | 'tasks' | 'treasury' | 'appearance';
  readonly amount?: number;
  readonly backgroundId?: string;
  readonly frameId?: string;
  readonly emblemStyleId?: string;
  readonly emblemIcon?: string;
  readonly bannerDesignId?: string;
}

export type BuyerActionKind =
  | 'close'
  | 'select_slot'
  | 'set_amount'
  | 'set_price'
  | 'set_name'
  | 'set_hologram_text'
  | 'set_role'
  | 'set_stock'
  | 'edit_hologram'
  | 'pick_item'
  | 'save'
  | 'delete'
  | 'sell'
  | 'buy'
  | 'open_trade'
  | 'back';

export interface ClientBuyerInteractMessage {
  readonly type: 'buyer_interact';
  readonly buyerId: string;
}

export interface ClientBuyerActionMessage {
  readonly type: 'buyer_action';
  readonly action: BuyerActionKind;
  readonly buyerId?: string;
  readonly slot?: number;
  readonly amount?: number;
  readonly price?: string | number;
  readonly name?: string;
  readonly hologramText?: string;
  readonly role?: 'buyer' | 'seller';
  readonly stock?: string | number;
  readonly clientRequestId?: string;
}

export type MenuActionKind =
  | 'open'
  | 'close'
  | 'back'
  | 'spawn'
  | 'home_create'
  | 'home_teleport'
  | 'home_delete'
  | 'home_confirm_delete'
  | 'home_cancel_delete'
  | 'set_home_name'
  | 'friends_set_tp'
  | 'friends_request'
  | 'friends_accept'
  | 'friends_reject'
  | 'friends_teleport'
  | 'friends_delete'
  | 'friends_confirm_delete'
  | 'friends_cancel_delete'
  | 'friends_chat'
  | 'set_friend_name'
  | 'referral_refresh'
  | 'referral_accept'
  | 'referral_claim'
  | 'clans_mine'
  | 'clans_list'
  | 'clans_create'
  | 'clans_invitations'
  | 'claim_open'
  | 'claim_rename'
  | 'claim_set_pvp'
  | 'claim_add_member'
  | 'claim_remove_member'
  | 'claim_delete'
  | 'claim_confirm_delete'
  | 'claim_cancel_delete'
  | 'set_claim_name'
  | 'set_claim_member'
  | 'trade_request'
  | 'trade_accept'
  | 'trade_reject'
  | 'trade_refresh'
  | 'set_trade_name'
  | 'auction_open'
  | 'auction_list'
  | 'auction_sell'
  | 'auction_history'
  | 'rating_set'
  | 'rating_page'
  | 'duel_refresh'
  | 'duel_challenge'
  | 'duel_accept'
  | 'duel_decline'
  | 'donate_retry'
  | 'donate_color'
  | 'donate_announce'
  | 'donate_invsee'
  | 'donate_invseeop'
  | 'donate_back'
  | 'donate_tp'
  | 'donate_ec'
  | 'donate_kit'
  | 'donate_pet';

export type GameMenuScreenKind =
  | 'root'
  | 'homes'
  | 'home-delete-confirm'
  | 'friends'
  | 'friends-invites'
  | 'friend-delete-confirm'
  | 'friend-chat'
  | 'dm-review'
  | 'clans'
  | 'claims'
  | 'claim-settings'
  | 'claim-delete-confirm'
  | 'trade'
  | 'auction'
  | 'auction-history'
  | 'rating'
  | 'duels'
  | 'donate'
  | 'donate-color'
  | 'donate-announce'
  | 'donate-invsee'
  | 'donate-invsee-op'
  | 'donate-tp'
  | 'donate-back'
  | 'donate-kits'
  | 'donate-pets'
  | 'closed';

export interface ClientMenuActionMessage {
  readonly type: 'menu_action';
  readonly action: MenuActionKind;
  readonly screen?: GameMenuScreenKind;
  readonly name?: string;
  readonly playerId?: string;
  readonly requestId?: string;
  readonly claimId?: string;
  readonly enabled?: boolean;
  readonly page?: number;
  readonly ratingKind?: string;
  readonly text?: string;
  readonly color?: string;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
}

export type TradeActionKind =
  | 'close'
  | 'cancel'
  | 'click_slot'
  | 'put_item'
  | 'return_item'
  | 'set_money'
  | 'ready'
  | 'accept';

export interface ClientTradeActionMessage {
  readonly type: 'trade_action';
  readonly action: TradeActionKind;
  readonly tradeId?: string;
  readonly button?: 'left' | 'right';
  readonly slot?: number;
  readonly tradeSlot?: number;
  readonly money?: string | number;
  readonly clientRequestId?: string;
}

export type DirectMessageActionKind = 'send' | 'history';

export interface ClientEmoteMessage {
  readonly type: 'emote';
  readonly action: 'start' | 'stop';
  readonly id?: EmoteId;
}

export interface ClientDirectMessageActionMessage {
  readonly type: 'direct_message_action';
  readonly action: DirectMessageActionKind;
  readonly friendId: string;
  readonly text?: string;
  readonly beforeSeq?: number;
  /** Opaque send correlation. Not a message id, sender, or timestamp. */
  readonly clientRequestId?: string;
}

export type ClientMessage =
  | { readonly type: 'pose_resync' }
  | ClientJoinMessage
  | ClientAppearanceMessage
  | ClientInputMessage
  | ClientBreakBlockMessage
  | ClientPlaceBlockMessage
  | ClientChatMessage
  | ClientViewMessage
  | ClientPingMessage
  | ClientInventoryActionMessage
  | ClientInteractMessage
  | ClientAttackMessage
  | ClientBowReleaseMessage
  | ClientActionMessage
  | ClientPickupMessage
  | ClientBookUpdateMessage
  | ClientSignUpdateMessage
  | ClientAnnouncementClearMessage
  | ClientRespawnMessage
  | ClientHologramInteractMessage
  | ClientHologramUpdateMessage
  | ClientVehicleInputMessage
  | ClientAuctionActionMessage
  | ClientClanActionMessage
  | ClientBuyerInteractMessage
  | ClientBuyerActionMessage
  | ClientMenuActionMessage
  | ClientTradeActionMessage
  | ClientDirectMessageActionMessage
  | ClientEmoteMessage
  | ClientAuthLinkMessage
  | ClientRewardedToolMessage
  | ClientSubscriptionBonusMessage;

export const YANDEX_SYNC_STATES = ['linked', 'restored', 'unavailable', 'guest'] as const;
export type YandexSyncState = (typeof YANDEX_SYNC_STATES)[number];

export interface ServerWelcomeMessage {
  readonly poseCodec?: 1;
  readonly sceneCodec?: 1;
  readonly blockCodec?: 1;
  readonly type: 'welcome';
  readonly protocol: typeof PROTOCOL_VERSION;
  readonly simulationRevision: typeof SIMULATION_REVISION;
  readonly buildId: string;
  /** Accepted-damage counter for this life. The first health packet is not a baseline. */
  readonly hurtSeq?: number;
  readonly playerId: string;
  readonly sessionToken: string;
  readonly name: string;
  readonly seed: string;
  readonly worldId: string;
  readonly timeOfDay: number;
  readonly spawn: Vec3;
  readonly you: PlayerSnapshot;
  readonly inventory: unknown;
  readonly players: readonly RemotePlayerInfo[];
  readonly modifications: WorldModifications;
  readonly blockStates: WorldBlockStates;
  readonly online: number;
  readonly maxPlayers: number;
  readonly serverName: string;
  readonly holograms?: readonly NetworkHologram[];
  readonly buyers?: readonly NetworkBuyerNpc[];
  /** Server wall-clock ms for hologram timers; same clock as pong.serverNow. */
  readonly serverNow?: number;
  /** Live ClanService membership at join. Not a chat-owned copy. */
  readonly inClan?: boolean;
  /**
   * Absolute server timestamp when this player's PvP timer ends.
   * Omitted or 0 means the player is not in PvP. The client only displays it.
   */
  readonly pvpUntil?: number;
  /**
   * Furnaces burning at join. Position and lit bit only — no slots.
   * Missing on older servers. An empty array means nothing is burning.
   */
  readonly furnacesLit?: readonly FurnaceLitState[];
  /**
   * Set only after the server decided the Yandex outcome.
   * `linked` is a confirmed new bind. `restored` opened the linked character.
   * `unavailable` and `guest` stay on the guest session and were not bound.
   * Absent on a normal guest join and on older servers.
   */
  readonly yandexSync?: YandexSyncState;
  /** Missing on older servers. The client treats that as the overworld. */
  readonly dimension?: 'overworld' | 'nether';
}

export interface ServerDimensionMessage {
  readonly type: 'dimension';
  readonly dimension: 'overworld' | 'nether';
  readonly seed: string;
  readonly timeOfDay: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly movementEpoch: number;
  readonly modifications: WorldModifications;
  readonly blockStates: WorldBlockStates;
  readonly furnacesLit?: readonly FurnaceLitState[];
}

export interface ServerPlayerJoinedMessage {
  readonly type: 'player_joined';
  readonly player: RemotePlayerInfo;
}

export interface ServerPlayerAppearanceMessage {
  readonly type: 'player_appearance';
  readonly playerId: string;
  readonly appearance: PlayerAppearance;
}

export interface ServerPlayerLeftMessage {
  readonly type: 'player_left';
  readonly playerId: string;
}

export interface ServerPlayerPresenceMessage {
  readonly type: 'player_presence';
  readonly playerId: string;
  readonly afk: boolean;
  readonly connectionLost: boolean;
  /** Server tick of this presence change. Older ticks cannot replace a newer state. */
  readonly tick?: number;
}

export interface ServerRewardedToolOfferMessage {
  readonly type: 'rewarded_tool_offer';
  readonly requestId: string;
  readonly itemId: string;
  readonly expiresAt: number;
  readonly serverNow: number;
}

export interface ServerRewardedToolMessage {
  readonly type: 'rewarded_tool';
  readonly requestId: string;
  readonly action: 'accept' | 'claim' | 'cancel' | 'expire';
  readonly ok: boolean;
  readonly reason?: string;
  readonly itemId?: string;
}

export const SUBSCRIPTION_BONUS_STATUSES = ['locked', 'waiting', 'available', 'claimed', 'unavailable'] as const;
export type SubscriptionBonusStatus = (typeof SUBSCRIPTION_BONUS_STATUSES)[number];

export const SUBSCRIPTION_BONUS_RESULTS = ['claimed', 'already_claimed', 'unavailable', 'error'] as const;
export type SubscriptionBonusResult = (typeof SUBSCRIPTION_BONUS_RESULTS)[number];

export interface ServerSubscriptionBonusMessage {
  readonly type: 'subscription_bonus';
  readonly requestId: string;
  readonly status: SubscriptionBonusStatus;
  readonly result?: SubscriptionBonusResult;
  readonly amount: number;
  readonly balance?: number;
  readonly serverNow: number;
  readonly remainingMs: number;
  readonly waitStartedAt?: number;
  readonly claimAvailableAt?: number;
}

export interface ServerTickClock {
  readonly physicsTps: number;
  readonly snapGen: number;
  readonly snapSent: number;
  readonly droppedTicks: number;
  readonly elapsedMs: number;
  readonly accumulatorMs: number;
  readonly physicsTicksThisLoop: number;
  readonly latenessMs?: number;
  readonly callbackMs?: number;
  readonly eldMean?: number;
  readonly eldP95?: number;
  readonly eldP99?: number;
  readonly eldMax?: number;
  readonly tickWallMs?: number;
  readonly entities?: number;
  readonly blockChanges?: number;
  readonly chunkSends?: number;
  readonly chunkGens?: number;
  /** Wall time since this world's busiest player last received an input packet. */
  readonly inputGapMs?: number;
  /** Input packets applied since the previous snapshot flush (burst detector). */
  readonly inputPackets?: number;
}

export interface ServerPlayerStateMessage {
  readonly type: 'player_state';
  /** Owner checkpoint only. Keep the existing remote set until the next complete frame. */
  readonly holdRemotes?: boolean;
  readonly tick: number;
  /** Physics ticks simulated since the previous snapshot flush (1 unless catch-up). */
  readonly physicsTicks?: number;
  readonly tickClock?: ServerTickClock;
  readonly players: readonly PlayerSnapshot[];
}

export interface ServerBlockUpdateMessage {
  readonly type: 'block_update';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly blockId: number;
  readonly state?: NetworkBlockState;
}

export interface ServerBlockBatchMessage {
  readonly type: 'block_batch';
  readonly changes: readonly BlockChange[];
}

export interface ServerBlockResultMessage {
  readonly type: 'block_result';
  readonly ok: boolean;
  readonly action: 'break' | 'place';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly reason?: string;
}

export interface ServerActionResultMessage {
  readonly type: 'action_result';
  readonly actionSeq: number;
  readonly kind: PlayerActionKind | 'break' | 'place';
  readonly ok: boolean;
  readonly reason?: string;
  readonly targetX?: number;
  readonly targetY?: number;
  readonly targetZ?: number;
  readonly faceX?: number;
  readonly faceY?: number;
  readonly faceZ?: number;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly combat?: CombatActionDiagnostics;
  readonly bow?: BowActionDiagnostics;
  readonly entityUse?: EntityUseActionDiagnostics;
}

/**
 * World-space furnace lit bit. Not a container snapshot: no slots, cook time,
 * or fuel countdown. Snapshot lists contain only `burning: true`.
 */
export interface FurnaceLitState {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly burning: boolean;
}

export interface ServerChunkMessage {
  readonly type: 'chunk_data';
  readonly cx: number;
  readonly cz: number;
  /** Modification delta for this chunk only (existing save representation). */
  readonly modifications: Record<string, number>;
  readonly signs?: Record<string, readonly string[]>;
  /**
   * Authoritative burning furnaces in this column. Missing on older servers.
   * An empty array means none of them are burning.
   */
  readonly furnacesLit?: readonly FurnaceLitState[];
}

/** Lit edge for every connected player. Not sent on ticks that do not cross zero. */
export interface ServerFurnaceLitMessage {
  readonly type: 'furnace_lit';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly burning: boolean;
}

export interface ServerSignDataMessage {
  readonly type: 'sign_data';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lines: readonly string[];
}

export interface ServerSignEditorMessage {
  readonly type: 'sign_editor';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lines: readonly string[];
}

export interface ServerAnnouncementBoardsMessage {
  readonly type: 'announcement_boards';
  readonly boards: readonly AnnouncementBoardNet[];
}

export interface ServerAnnouncementBoardMessage {
  readonly type: 'announcement_board';
  readonly board?: AnnouncementBoardNet;
  readonly id?: string;
  readonly removed?: boolean;
}

export interface ServerAnnouncementViewMessage {
  readonly type: 'announcement_view';
  readonly boardId: string;
  readonly mode: 'edit' | 'read';
  readonly version: number;
  readonly image: string | null;
}

export interface ServerUnloadChunkMessage {
  readonly type: 'unload_chunk';
  readonly cx: number;
  readonly cz: number;
}

export interface ServerPvpTimerMessage {
  readonly type: 'pvp_timer';
  /** Absolute server ms. 0 clears the badge. */
  readonly until: number;
  readonly serverNow: number;
}

export interface ServerChatMessage {
  readonly type: 'chat';
  readonly from: string;
  readonly playerId: string;
  readonly text: string;
  readonly kind: 'player' | 'system' | 'command' | 'error';
  readonly channel?: ChatChannel;
  readonly style?: ChatMessageStyle;
  readonly messageId?: string;
  /** Server-built prefix and nick color. Ignored unless it matches the allowlist. */
  readonly nameStyle?: PlayerNameStyle;
}

export interface ServerErrorMessage {
  readonly type: 'error';
  readonly code: string;
  readonly message: string;
}

export interface ServerPongMessage {
  readonly type: 'pong';
  readonly t: number;
  /** Server wall-clock ms. Clients compute remaining hologram countdown from this offset. */
  readonly serverNow?: number;
}

export interface ServerStatusMessage {
  readonly type: 'status';
  readonly online: number;
  readonly maxPlayers: number;
}

export interface ServerInventoryMessage {
  readonly type: 'inventory';
  readonly inventory: unknown;
  readonly selectedSlot: number;
  readonly gamemode: GameMode;
  readonly cursor?: unknown;
  readonly craftSlots?: unknown;
  readonly window?: {
    readonly kind: ContainerKind;
    readonly x?: number;
    readonly y?: number;
    readonly z?: number;
    readonly slots?: unknown;
    /** Present when the open window is a furnace. Server tick is the source. */
    readonly burnTime?: number;
    readonly burnTotal?: number;
    readonly cookTime?: number;
  };
  /** Server-owned inventory generation. Clients replace their copy; they do not add one. */
  readonly inventoryRevision?: number;
  readonly containerRevision?: number;
}

/** Live furnace slots and progress for players who already have that GUI open. */
export interface ServerFurnaceSyncMessage {
  readonly type: 'furnace_sync';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly slots: readonly unknown[];
  readonly burnTime: number;
  readonly burnTotal: number;
  readonly cookTime: number;
  readonly containerRevision?: number;
}

export interface ServerHealthMessage {
  readonly type: 'health';
  readonly health: number;
  readonly hunger: number;
  readonly saturation: number;
  readonly absorption: number;
  readonly air: number;
  readonly armor: number;
  readonly fire: boolean;
  readonly dead: boolean;
  /** Absolute server ms. 0 means this player is not in PvP. Omitted by older servers. */
  readonly pvpUntil?: number;
  /**
   * Accepted-damage counter. Advances on real damage (including absorption).
   * Omitted by older servers. A decrease or a first sample is not a new hit.
   */
  readonly hurtSeq?: number;
}

export interface ServerEffectsMessage {
  readonly type: 'effects';
  readonly effects: readonly EffectSnapshot[];
}

/** Sent per viewer; marks must never be embedded in the broadcast player state. */
export interface ServerWhMarksMessage {
  readonly type: 'wh_marks';
  readonly targetIds: readonly string[];
}

export interface ServerTotemActivateMessage {
  readonly type: 'totem_activate';
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ServerEntitySnapshotMessage {
  readonly type: 'entity_snapshot';
  readonly tick: number;
  readonly entities: readonly EntitySnapshot[];
}

export interface ServerEntityEventMessage {
  readonly type: 'entity_event';
  readonly tick: number;
  readonly events: readonly NetworkEntityEvent[];
}

export interface WorldSoundEvent {
  readonly event: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly pitch?: number;
  readonly volume?: number;
}

export interface ServerWorldSoundMessage {
  readonly type: 'world_sound';
  readonly sounds: readonly WorldSoundEvent[];
}

export interface ServerCommandResultMessage {
  readonly type: 'command_result';
  readonly ok: boolean;
  readonly name: string;
  readonly lines: readonly string[];
}

export interface ServerTimeMessage {
  readonly type: 'time';
  readonly timeOfDay: number;
}

export interface NetworkHologram {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lines: readonly string[];
  readonly range: number;
  readonly enabled: boolean;
  readonly font: HologramFont;
  readonly size: number;
  readonly style: HologramTextStyle;
  readonly kind: HologramKind;
  readonly timerDuration: number;
  readonly timerStartedAt: number;
  /**
   * AutoMine deadline in server milliseconds. Null means the linked mine has no schedule.
   * Absent on ordinary looping timers.
   */
  readonly timerEndsAt?: number | null;
  readonly backgroundEnabled: boolean;
  readonly backgroundWidth: number;
  readonly backgroundHeight: number;
  readonly billboard: boolean;
  readonly yaw: number;
  /** Missing on older payloads means interactive. */
  readonly interactive?: boolean;
  /**
   * Missing or false keeps the historical text-plane aspect.
   * True sizes the plane to the 512×256 text canvas so glyphs are not stretched.
   */
  readonly preserveTextAspect?: boolean;
}

export interface ServerHologramsMessage {
  readonly type: 'holograms';
  readonly holograms: readonly NetworkHologram[];
}

export interface NetworkClanBanner {
  readonly clanId: string;
  readonly designId: string;
  readonly worldId: string;
  readonly dimension?: 'nether';
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ServerClanBannersMessage {
  readonly type: 'clan_banners';
  readonly banners: readonly NetworkClanBanner[];
}

export interface ServerEventChestBarMessage {
  readonly type: 'event_chest_bar';
  readonly bar: EventChestBarSnapshot | null;
}

export interface ServerHologramEditorMessage {
  readonly type: 'hologram_editor';
  readonly hologram: NetworkHologram;
}

/** How long a denied-claim wireframe stays on the client. */
export const CLAIM_BOUNDARY_DURATION_MS = 10_000;

export interface ServerClaimBoundaryMessage {
  readonly type: 'claim_boundary';
  readonly claimId: string;
  readonly name: string;
  readonly worldId: string;
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
  readonly durationMs: number;
}

export type AuctionScreenKind =
  | 'browse'
  | 'buy'
  | 'sell-pick'
  | 'sell-confirm'
  | 'mine'
  | 'manage'
  | 'claim'
  | 'relist'
  | 'history'
  | 'closed';

export interface NetworkAuctionListing {
  readonly listingId: string;
  readonly sellerName: string;
  readonly sellerPlayerId: string;
  readonly price: number;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly remainingMs: number;
  readonly status: string;
  readonly item: unknown;
  readonly itemName: string;
  readonly tooltip: string;
  /** True when the viewer is the seller. The lot still appears in the catalog. */
  readonly own?: boolean;
}

export interface ServerAuctionMessage {
  readonly type: 'auction';
  readonly screen: AuctionScreenKind;
  readonly source?: 'menu';
  readonly title: string;
  readonly search: string;
  readonly page: number;
  readonly totalPages: number;
  readonly totalCount: number;
  readonly listings: readonly NetworkAuctionListing[];
  readonly inventorySlots?: readonly unknown[];
  readonly message?: string;
  readonly balance?: number;
  readonly listingLimit?: number;
  readonly activeListingCount?: number;
  readonly category?: string;
  readonly sort?: string;
  readonly categories?: readonly { id: string; count: number }[];
  readonly history?: readonly NetworkAuctionHistoryRow[];
  readonly historyFilter?: 'all' | 'buy' | 'sell';
  /** Catalog generation. The client ignores a reply older than the last request. */
  readonly viewSeq?: number;
  readonly selected?: {
    readonly listingId?: string;
    readonly slot?: number;
    readonly amount?: number;
    readonly maxAmount?: number;
    readonly priceText?: string;
    readonly item?: unknown;
    readonly prompt?: string;
  };
}

export type ClanScreenKind =
  | 'ranking'
  | 'card'
  | 'create'
  | 'create-confirm'
  | 'delete-confirm'
  | 'add'
  | 'invite-confirm'
  | 'accept'
  | 'accept-confirm'
  | 'leave-confirm'
  | 'makeleader'
  | 'makeleader-confirm'
  | 'kick-confirm'
  | 'requests'
  | 'request-confirm'
  | 'join-confirm'
  | 'replace-request-confirm'
  | 'member-card'
  | 'transfer-confirm'
  | 'announce'
  | 'set-base-confirm'
  | 'closed';

export interface NetworkClanRow {
  readonly clanId: string;
  readonly name: string;
  readonly icon: string;
  readonly rank: number;
  readonly totalBalance: number;
  readonly totalLabel: string;
  readonly totalKills?: number;
  readonly killsLabel?: string;
  readonly memberCount: number;
  readonly createdAt: number;
  readonly sort?: 'money' | 'kills';
  readonly level?: number;
  readonly appearance?: {
    readonly backgroundId: string;
    readonly frameId: string;
    readonly emblemStyleId: string;
    readonly emblemIcon: string;
  };
}

export interface NetworkClanMember {
  readonly playerId: string;
  readonly name: string;
  readonly balance: number;
  readonly balanceLabel: string;
  readonly isOwner: boolean;
  readonly role: 'leader' | 'veteran' | 'member';
  readonly roleLabel: string;
  readonly online: boolean;
  readonly kills: number;
  readonly killsLabel: string;
  readonly weeklyActive?: boolean;
}

export interface NetworkClanPlayerRow {
  readonly playerId: string;
  readonly name: string;
  readonly balance: number;
  readonly balanceLabel: string;
  readonly requestId?: string;
}

export interface NetworkClanInvitation {
  readonly invitationId: string;
  readonly clanId: string;
  readonly clanName: string;
  readonly icon: string;
  readonly ownerName: string;
  readonly fromPlayerId?: string;
  readonly fromName?: string;
  readonly expiresAt: number;
  readonly remainingLabel?: string;
}

export interface ServerClanMessage {
  readonly type: 'clan';
  readonly screen: ClanScreenKind;
  readonly source?: 'menu';
  readonly title: string;
  readonly search: string;
  readonly page: number;
  readonly totalPages: number;
  readonly totalCount: number;
  readonly clans: readonly NetworkClanRow[];
  readonly members?: readonly NetworkClanMember[];
  readonly players?: readonly NetworkClanPlayerRow[];
  readonly invitations?: readonly NetworkClanInvitation[];
  readonly requests?: readonly NetworkClanPlayerRow[];
  readonly card?: {
    readonly clanId: string;
    readonly name: string;
    readonly icon: string;
    readonly totalBalance: number;
    readonly totalLabel: string;
    readonly memberCount: number;
    readonly ownerId: string;
    readonly ownerName: string;
    readonly isOwner: boolean;
    readonly isMember: boolean;
    readonly isFull: boolean;
    readonly joinState: 'none' | 'sent' | 'other-clan' | 'full' | 'own' | 'invited';
    readonly joinLabel?: string;
    readonly selectedMemberId?: string;
    readonly canKickSelected?: boolean;
    readonly canInvite?: boolean;
    readonly viewerRole?: 'leader' | 'veteran' | 'member';
    readonly memberSort?: 'money' | 'kills';
    readonly rankingSort?: 'money' | 'kills';
    readonly totalKills?: number;
    readonly killsLabel?: string;
    readonly canAnnounce?: boolean;
    readonly announceCooldownUntil?: number;
    readonly announceCooldownLabel?: string;
    readonly hasBase?: boolean;
    readonly baseLabel?: string;
    readonly canSetBase?: boolean;
    readonly setBaseLabel?: string;
    readonly setBaseDisabled?: boolean;
    readonly baseCooldownUntil?: number;
    readonly baseCooldownLabel?: string;
    readonly canTeleportToBase?: boolean;
    readonly maxMembers?: number;
    readonly tab?: 'overview' | 'tasks' | 'treasury' | 'appearance';
    readonly progression?: {
      readonly level: number;
      readonly totalXp: number;
      readonly xpFloor: number;
      readonly xpNext: number;
      readonly maxLevel: boolean;
      readonly dailyXp: number;
      readonly weeklyXp: number;
      readonly totalWeekXp: number;
      readonly status: 'active' | 'inactive';
      readonly delinquencyWeeks: number;
      readonly privilegesEnabled: boolean;
      readonly timeZone: string;
    };
    readonly dailyTasks?: readonly {
      readonly id: string;
      readonly title: string;
      readonly description: string;
      readonly category: string;
      readonly difficulty: string;
      readonly progress: number;
      readonly target: number;
      readonly xp: number;
      readonly status: string;
      readonly creditedXp: number;
    }[];
    readonly weeklyTasks?: readonly {
      readonly id: string;
      readonly title: string;
      readonly description: string;
      readonly category: string;
      readonly progress: number;
      readonly target: number;
      readonly xp: number;
      readonly status: string;
      readonly creditedXp: number;
      readonly slot: number;
    }[];
    readonly treasury?: {
      readonly balance: number;
      readonly activeMembers: number;
      readonly rosterCount: number;
      readonly maintenance: number;
      readonly shortfall: number;
      readonly restorationFee: number;
      readonly canRestore: boolean;
      readonly statusLabel: string;
      readonly ledger: readonly {
        readonly transactionId: string;
        readonly type: string;
        readonly amount: number;
        readonly actorName?: string;
        readonly timestamp: number;
        readonly resultingBalance: number;
      }[];
    };
    readonly appearance?: {
      readonly backgroundId: string;
      readonly frameId: string;
      readonly emblemStyleId: string;
      readonly emblemIcon: string;
      readonly bannerDesignId?: string;
      readonly canEdit: boolean;
      readonly bannerChangeCost: number;
      readonly firstBannerFree: boolean;
      readonly backgrounds: readonly { readonly id: string; readonly unlocked: boolean; readonly level: number }[];
      readonly frames: readonly { readonly id: string; readonly unlocked: boolean; readonly level: number }[];
      readonly emblems: readonly { readonly id: string; readonly unlocked: boolean; readonly level: number }[];
      readonly banners: readonly { readonly id: string; readonly unlocked: boolean; readonly level: number }[];
    };
  };
  readonly playerCard?: {
    readonly playerId: string;
    readonly name: string;
    readonly online: boolean;
    readonly role: 'leader' | 'veteran' | 'member';
    readonly roleLabel: string;
    readonly balance: number;
    readonly balanceLabel: string;
    readonly kills: number;
    readonly killsLabel: string;
    readonly isSelf: boolean;
    readonly friendState: 'self' | 'friend' | 'outgoing' | 'none';
    readonly canKick: boolean;
    readonly canPromote: boolean;
    readonly canDemote: boolean;
    readonly canTransfer: boolean;
    readonly statusLabel: string;
  };
  readonly create?: {
    readonly nameText: string;
    readonly icon: string;
    readonly cost: number;
    readonly costLabel: string;
  };
  readonly selected?: {
    readonly listingId?: string;
    readonly playerId?: string;
    readonly playerName?: string;
    readonly clanId?: string;
    readonly clanName?: string;
    readonly invitationId?: string;
    readonly requestId?: string;
    readonly prompt?: string;
  };
  readonly viewer?: {
    readonly clanId?: string;
    readonly isOwner: boolean;
    readonly pendingRequestClanId?: string;
    readonly pendingRequestClanName?: string;
    readonly role?: 'leader' | 'veteran' | 'member';
    readonly canInvite?: boolean;
  };
  readonly inviteName?: string;
  readonly inviteMessage?: string;
  readonly memberSort?: 'money' | 'kills';
  readonly rankingSort?: 'money' | 'kills';
  readonly announceText?: string;
  readonly announceCooldownUntil?: number;
  readonly announceCooldownLabel?: string;
  readonly canAnnounce?: boolean;
  readonly message?: string;
}

export type BuyerScreenKind = 'admin' | 'pick-item' | 'trade' | 'closed';

export interface NetworkBuyerNpc {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly itemId?: string;
  readonly hologramName: string;
  readonly role?: 'buyer' | 'seller';
  readonly stock?: number;
}

export interface ServerBuyersMessage {
  readonly type: 'buyers';
  readonly buyers: readonly NetworkBuyerNpc[];
}

export interface ServerBuyerMessage {
  readonly type: 'buyer';
  readonly screen: BuyerScreenKind;
  readonly title: string;
  readonly buyerId: string;
  readonly name: string;
  readonly hologramText: string;
  readonly itemId?: string;
  readonly itemName?: string;
  readonly pricePerItem?: number;
  readonly priceText: string;
  readonly priceLabel?: string;
  readonly quantity: number;
  readonly maxQuantity: number;
  readonly total: number;
  readonly totalLabel: string;
  readonly configured: boolean;
  readonly inventorySlots?: readonly unknown[];
  readonly tradeSlot?: unknown;
  readonly item?: unknown;
  readonly message?: string;
  readonly role?: 'buyer' | 'seller';
  readonly stock?: number;
  readonly stockText?: string;
}

export interface NetworkMenuHome {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Present for homes saved in the Nether. Older menus omit it. */
  readonly nether?: boolean;
}

export interface NetworkMenuFriend {
  readonly playerId: string;
  readonly name: string;
  readonly online: boolean;
  readonly canTeleport: boolean;
  readonly requestId?: string;
  /** Server-authoritative DM unread. Omitted means zero. */
  readonly unreadCount?: number;
}

export interface NetworkDirectMessage {
  readonly messageId: string;
  readonly seq: number;
  readonly senderId: string;
  readonly recipientId: string;
  readonly text: string;
  readonly createdAt: number;
}

/** One stored direct message as shown to an operator. Text is the saved body, not a new copy. */
export interface NetworkDmReviewMessage {
  readonly senderId: string;
  readonly senderName: string;
  readonly text: string;
  readonly createdAt: number;
}

export interface NetworkDmReview {
  readonly leftName: string;
  readonly rightName: string;
  readonly title: string;
  readonly messages: readonly NetworkDmReviewMessage[];
}

export interface NetworkMenuClaim {
  readonly claimId: string;
  readonly name: string;
  readonly title: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface NetworkMenuClaimMember {
  readonly playerId?: string;
  readonly name: string;
}

export interface NetworkMenuTradeOffer {
  readonly playerId: string;
  readonly name: string;
  readonly requestId?: string;
}

export interface NetworkMenuNearbyPlayer {
  readonly playerId: string;
  readonly name: string;
  readonly distance: number;
}

export interface ServerMenuMessage {
  readonly type: 'menu';
  readonly screen: GameMenuScreenKind;
  readonly title: string;
  readonly message?: string;
  readonly balance?: number;
  readonly balanceLabel?: string;
  readonly inClan?: boolean;
  readonly homeNameText?: string;
  readonly homes?: readonly NetworkMenuHome[];
  readonly homeCount?: number;
  readonly homeMax?: number;
  readonly pendingHomeName?: string;
  readonly allowFriendTeleport?: boolean;
  readonly friendNameText?: string;
  readonly friendRequests?: readonly NetworkMenuFriend[];
  readonly friends?: readonly NetworkMenuFriend[];
  readonly friendCount?: number;
  readonly friendMax?: number;
  readonly pendingFriendId?: string;
  readonly pendingFriendName?: string;
  readonly activeFriendId?: string;
  readonly activeFriendName?: string;
  readonly activeFriendOnline?: boolean;
  readonly dmReview?: NetworkDmReview;
  readonly claims?: readonly NetworkMenuClaim[];
  readonly claimCount?: number;
  readonly claimMax?: number;
  readonly claimId?: string;
  readonly claimNameText?: string;
  readonly claimPvp?: boolean;
  readonly claimMembers?: readonly NetworkMenuClaimMember[];
  readonly claimMemberText?: string;
  readonly pendingClaimName?: string;
  readonly tradeNameText?: string;
  readonly tradeIncoming?: readonly NetworkMenuTradeOffer[];
  readonly tradeOutgoing?: readonly NetworkMenuTradeOffer[];
  readonly tradeNearby?: readonly NetworkMenuNearbyPlayer[];
  readonly ratingKind?: 'players-money' | 'players-kills' | 'clans-money' | 'clans-kills';
  readonly ratingPage?: number;
  readonly ratingTotalPages?: number;
  readonly ratingRows?: readonly NetworkRankingRow[];
  readonly personalRank?: number;
  readonly personalText?: string;
  readonly notifications?: NetworkMenuNotifications;
  readonly auctionHistory?: readonly NetworkAuctionHistoryRow[];
  readonly duelStats?: DuelMenuStats;
  readonly duelIncoming?: readonly DuelIncomingRow[];
  readonly duelOutgoing?: DuelOutgoingRow;
  readonly duelNearby?: readonly DuelNearbyRow[];
  readonly duelArenaBusy?: boolean;
  readonly duelArenaConfigured?: boolean;
  readonly duelAvailable?: boolean;
  readonly donate?: NetworkDonateMenu;
  readonly referral?: ReferralMenuState;
}

export interface NetworkDonateAction {
  readonly id: string;
  readonly label: string;
  readonly available: boolean;
  readonly detail: string;
  readonly screen?: GameMenuScreenKind;
  readonly kitName?: string;
  /** Quiet marker for a choice that is already on, such as a nick color or a live pet. */
  readonly active?: boolean;
}

export interface NetworkDonatePerk {
  readonly title: string;
  readonly detail: string;
}

export interface NetworkDonateKit {
  readonly name: string;
  readonly label: string;
  readonly available: boolean;
  readonly detail: string;
}

export interface NetworkDonatePet {
  readonly id: 'bee' | 'creeper';
  readonly label: string;
  readonly available: boolean;
  readonly detail: string;
  /** True only while this player's live cosmetic entity of that kind exists. */
  readonly summoned?: boolean;
  readonly actionLabel?: string;
}

export interface NetworkDonatePlayer {
  readonly playerId: string;
  readonly name: string;
}

export interface NetworkDonateMenu {
  readonly rankLabel: string;
  readonly summary: string;
  readonly remainingLabel: string;
  readonly loadError?: string;
  readonly perks: readonly NetworkDonatePerk[];
  readonly actions: readonly NetworkDonateAction[];
  readonly kits: readonly NetworkDonateKit[];
  readonly pets?: readonly NetworkDonatePet[];
  readonly catalog: readonly NetworkDonatePerk[];
  readonly nickChoices: readonly string[];
  readonly nickColor?: string;
  readonly previewName: string;
  readonly onlinePlayers: readonly NetworkDonatePlayer[];
  readonly deathPoint?: { readonly x: number; readonly y: number; readonly z: number };
  readonly showInvseeOp: boolean;
}

export interface ServerDuelEffectMessage {
  readonly type: 'duel_effect';
  readonly effect: 'fight_start_burst';
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const AUTH_LINK_STATUSES = [
  'linked',
  'already_linked',
  'provider_conflict',
  'player_conflict',
  'proof_invalid',
  'proof_expired',
  'proof_reused',
  'auth_disabled',
  'db_unavailable',
  'stale_session',
  'busy',
  'rate_limited',
] as const;

export type AuthLinkStatus = typeof AUTH_LINK_STATUSES[number];

export interface ServerAuthResultMessage {
  readonly type: 'auth_result';
  readonly action: 'link';
  readonly status: AuthLinkStatus;
  /** Echo of auth_link.requestId. Absent on older servers. Not a credential. */
  readonly requestId?: string;
}

/** One-shot authoritative look. Ordinary movement snapshots do not own aim. */
export interface ServerPlayerLookMessage {
  readonly type: 'player_look';
  readonly reason: 'duel_start' | 'duel_restore';
  readonly yaw: number;
  readonly pitch: number;
}

export interface NetworkMenuNotifications {
  readonly friends: number;
  readonly clans: number;
  readonly auction: number;
  readonly trade: number;
  readonly duels: number;
}

export interface NetworkAuctionHistoryRow {
  readonly id: string;
  readonly kind: 'buy' | 'sell';
  readonly title: string;
  readonly ago: string;
  readonly timestamp: number;
  readonly itemId?: string;
  readonly quantity?: number;
  readonly unitPrice?: number;
  readonly totalPrice?: number;
  readonly fee?: number;
  readonly sellerPayout?: number;
}

export interface NetworkRankingRow {
  readonly rank: number;
  readonly id: string;
  readonly name: string;
  readonly value: number;
  readonly valueLabel: string;
  readonly metric: 'money' | 'kills';
  readonly highlight: boolean;
}

export type DirectMessageEvent = 'history' | 'append' | 'error';

export interface ServerDirectMessage {
  readonly type: 'direct_message';
  readonly event: DirectMessageEvent;
  readonly friendId: string;
  readonly messages?: readonly NetworkDirectMessage[];
  readonly hasMore?: boolean;
  readonly error?: string;
  /** Echoed to the sender of this request. Absent on history and on the recipient copy. */
  readonly clientRequestId?: string;
}

export interface ServerTradeMessage {
  readonly type: 'trade';
  readonly screen: 'session' | 'closed';
  readonly title: string;
  readonly tradeId?: string;
  readonly partnerId?: string;
  readonly partnerName?: string;
  readonly selfReady?: boolean;
  readonly partnerReady?: boolean;
  readonly selfAccepted?: boolean;
  readonly partnerAccepted?: boolean;
  readonly bothReady?: boolean;
  readonly moneyText?: string;
  readonly money?: number;
  readonly partnerMoneyText?: string;
  readonly partnerMoney?: number;
  readonly balance?: number;
  readonly selectedSlot?: number;
  readonly heldStack?: unknown;
  readonly selfSlots?: readonly unknown[];
  readonly partnerSlots?: readonly unknown[];
  readonly inventorySlots?: readonly unknown[];
  readonly message?: string;
}

export type ServerMessage =
  | ServerWelcomeMessage
  | ServerDimensionMessage
  | ServerPlayerJoinedMessage
  | ServerPlayerAppearanceMessage
  | ServerPlayerLeftMessage
  | ServerPlayerStateMessage
  | ServerBlockUpdateMessage
  | ServerBlockBatchMessage
  | ServerBlockResultMessage
  | ServerActionResultMessage
  | ServerChunkMessage
  | ServerFurnaceLitMessage
  | ServerSignDataMessage
  | ServerSignEditorMessage
  | ServerAnnouncementBoardsMessage
  | ServerAnnouncementBoardMessage
  | ServerAnnouncementViewMessage
  | ServerUnloadChunkMessage
  | ServerChatMessage
  | ServerPvpTimerMessage
  | ServerErrorMessage
  | ServerPongMessage
  | ServerStatusMessage
  | ServerInventoryMessage
  | ServerFurnaceSyncMessage
  | ServerHealthMessage
  | ServerEffectsMessage
  | ServerWhMarksMessage
  | ServerTotemActivateMessage
  | ServerEntitySnapshotMessage
  | ServerEntityEventMessage
  | ServerWorldSoundMessage
  | ServerCommandResultMessage
  | ServerTimeMessage
  | ServerHologramsMessage
  | ServerClanBannersMessage
  | ServerEventChestBarMessage
  | ServerHologramEditorMessage
  | ServerClaimBoundaryMessage
  | ServerAuctionMessage
  | ServerClanMessage
  | ServerBuyersMessage
  | ServerBuyerMessage
  | ServerMenuMessage
  | ServerTradeMessage
  | ServerDirectMessage
  | ServerDuelEffectMessage
  | ServerPlayerLookMessage
  | ServerAuthResultMessage
  | ServerPlayerPresenceMessage
  | ServerRewardedToolOfferMessage
  | ServerRewardedToolMessage
  | ServerSubscriptionBonusMessage;

export const CLIENT_MESSAGE_TYPES = [
  'join',
  'appearance',
  'input',
  'break_block',
  'place_block',
  'chat',
  'pose_resync',
  'view',
  'ping',
  'inventory_action',
  'interact',
  'attack',
  'bow_release',
  'action',
  'pickup',
  'book_update',
  'sign_update',
  'announcement_clear',
  'respawn',
  'hologram_interact',
  'hologram_update',
  'vehicle_input',
  'auction_action',
  'buyer_interact',
  'buyer_action',
  'clan_action',
  'menu_action',
  'trade_action',
  'direct_message_action',
  'emote',
  'auth_link',
  'rewarded_tool',
  'subscription_bonus',
] as const satisfies readonly ClientMessage['type'][];

export const SERVER_MESSAGE_TYPES = [
  'welcome',
  'player_joined',
  'player_appearance',
  'player_left',
  'player_state',
  'block_update',
  'block_batch',
  'block_result',
  'action_result',
  'chunk_data',
  'furnace_lit',
  'sign_data',
  'sign_editor',
  'announcement_boards',
  'announcement_board',
  'announcement_view',
  'unload_chunk',
  'chat',
  'pvp_timer',
  'error',
  'pong',
  'status',
  'inventory',
  'furnace_sync',
  'health',
  'effects',
  'entity_snapshot',
  'wh_marks',
  'totem_activate',
  'entity_event',
  'world_sound',
  'command_result',
  'dimension',
  'time',
  'holograms',
  'clan_banners',
  'event_chest_bar',
  'hologram_editor',
  'claim_boundary',
  'auction',
  'clan',
  'buyers',
  'buyer',
  'menu',
  'trade',
  'direct_message',
  'duel_effect',
  'player_look',
  'auth_result',
  'player_presence',
  'rewarded_tool_offer',
  'rewarded_tool',
  'subscription_bonus',
] as const satisfies readonly ServerMessage['type'][];

const INVENTORY_ACTIONS: readonly InventoryActionKind[] = [
  'click', 'drop_selected', 'drop_cursor', 'drop_slot', 'move_stack', 'split_stack',
  'hotbar_swap', 'offhand_swap', 'collect_matching', 'drag_distribute', 'quick_move_matching',
  'select', 'open', 'close', 'recipe', 'craft_recipe', 'enchant',
];

const MUTATING_INVENTORY_ACTIONS = new Set<InventoryActionKind>([
  'click', 'drop_selected', 'drop_cursor', 'drop_slot', 'move_stack', 'split_stack',
  'hotbar_swap', 'offhand_swap', 'collect_matching', 'drag_distribute', 'quick_move_matching',
  'recipe', 'craft_recipe', 'enchant',
]);

const INVENTORY_REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUBSCRIPTION_BONUS_REQUEST_ID = INVENTORY_REQUEST_ID;

function parseSubscriptionBonusRequestId(value: unknown): string | { readonly error: string } {
  if (typeof value !== 'string' || !SUBSCRIPTION_BONUS_REQUEST_ID.test(value)) {
    return { error: 'subscription_bonus.requestId invalid' };
  }
  return value.toLowerCase();
}

function parseInventoryRequestId(value: unknown): string | { readonly error: string } | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !INVENTORY_REQUEST_ID.test(value)) {
    return { error: 'inventory_action.requestId invalid' };
  }
  return value.toLowerCase();
}

function parseRevision(value: unknown, field: string): number | { readonly error: string } | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000_000) {
    return { error: `${field} invalid` };
  }
  return value;
}

function inventoryActionNeedsContainerRevision(action: InventoryActionKind, raw: Record<string, unknown>): boolean {
  if (raw.kind === 'chest' || raw.kind === 'furnace' || raw.kind === 'portal-chest') return true;
  const keys = [raw.key, raw.sourceKey, raw.targetKey];
  if (Array.isArray(raw.keys)) keys.push(...raw.keys);
  return keys.some((key) => typeof key === 'string' && (key.startsWith('container-') || key.startsWith('furnace-')));
}

/** Enough for player storage, equipment, a chest, a furnace, and a craft grid. */
const MAX_INVENTORY_KEYS = 80;
const MAX_INVENTORY_SIGNATURE = 480;

const CONTAINER_KINDS: readonly ContainerKind[] = [
  'inventory', 'crafting-table', 'chest', 'furnace', 'portal-chest', 'invsee', 'invsee-op', 'enchanting-table',
];

const AUCTION_ACTIONS: readonly AuctionActionKind[] = [
  'close', 'search', 'page', 'refresh', 'select', 'buy', 'back',
  'select_slot', 'set_amount', 'set_price', 'create', 'cancel', 'relist', 'claim',
  'category', 'sort', 'tab', 'history_filter',
];

const BUYER_ACTIONS: readonly BuyerActionKind[] = [
  'close', 'select_slot', 'set_amount', 'set_price', 'set_name', 'set_hologram_text',
  'set_role', 'set_stock', 'edit_hologram', 'pick_item', 'save', 'delete', 'sell', 'buy',
  'open_trade', 'back',
];

export const CLAN_ACTIONS: readonly ClanActionKind[] = [
  'close', 'back', 'search', 'refresh', 'page',
  'select_clan', 'select_icon', 'set_name',
  'create', 'confirm_create', 'cancel_create',
  'confirm_delete', 'cancel_delete',
  'select_player', 'confirm_invite', 'cancel_invite',
  'select_invitation', 'confirm_accept', 'cancel_accept',
  'confirm_leave', 'cancel_leave',
  'select_member', 'confirm_makeleader', 'cancel_makeleader',
  'kick', 'confirm_kick', 'cancel_kick',
  'join', 'confirm_join', 'cancel_join',
  'confirm_replace_request', 'cancel_replace_request',
  'open_requests', 'select_request', 'confirm_accept_request', 'cancel_accept_request',
  'set_invite_name', 'invite_by_name', 'set_member_sort', 'set_ranking_sort',
  'open_member', 'promote_veteran', 'demote_veteran',
  'transfer_leader', 'confirm_transfer_leader', 'cancel_transfer_leader',
  'friends_request', 'friends_cancel',
  'reject_invitation', 'open_announce', 'set_announce_text', 'send_announcement',
  'set_base', 'confirm_set_base', 'cancel_set_base', 'teleport_to_base',
  'open_tab', 'deposit_treasury', 'confirm_restore', 'select_crest', 'select_banner', 'refresh_tasks',
];

export const MENU_ACTIONS: readonly MenuActionKind[] = [
  'open', 'close', 'back', 'spawn',
  'home_create', 'home_teleport', 'home_delete', 'home_confirm_delete', 'home_cancel_delete', 'set_home_name',
  'friends_set_tp', 'friends_request', 'friends_accept', 'friends_reject', 'friends_teleport',
  'friends_delete', 'friends_confirm_delete', 'friends_cancel_delete', 'friends_chat', 'set_friend_name',
  'referral_refresh', 'referral_accept', 'referral_claim',
  'clans_mine', 'clans_list', 'clans_create', 'clans_invitations',
  'claim_open', 'claim_rename', 'claim_set_pvp', 'claim_add_member', 'claim_remove_member',
  'claim_delete', 'claim_confirm_delete', 'claim_cancel_delete', 'set_claim_name', 'set_claim_member',
  'trade_request', 'trade_accept', 'trade_reject', 'trade_refresh', 'set_trade_name',
  'auction_open', 'auction_list', 'auction_sell', 'auction_history',
  'rating_set', 'rating_page',
  'duel_refresh', 'duel_challenge', 'duel_accept', 'duel_decline',
  'donate_retry', 'donate_color', 'donate_announce', 'donate_invsee', 'donate_invseeop',
  'donate_back', 'donate_tp', 'donate_ec', 'donate_kit', 'donate_pet',
];

export const MENU_SCREENS: readonly GameMenuScreenKind[] = [
  'root', 'homes', 'home-delete-confirm', 'friends', 'friends-invites', 'friend-delete-confirm', 'friend-chat', 'dm-review',
  'clans', 'claims', 'claim-settings', 'claim-delete-confirm', 'trade', 'auction', 'auction-history', 'rating', 'duels',
  'donate', 'donate-color', 'donate-announce', 'donate-invsee', 'donate-invsee-op', 'donate-tp', 'donate-back', 'donate-kits', 'donate-pets', 'closed',
];

export function isClanActionKind(value: string | undefined): value is ClanActionKind {
  return typeof value === 'string' && (CLAN_ACTIONS as readonly string[]).includes(value);
}

export function isMenuActionKind(value: string | undefined): value is MenuActionKind {
  return typeof value === 'string' && (MENU_ACTIONS as readonly string[]).includes(value);
}

export function isGameMenuScreenKind(value: string | undefined): value is GameMenuScreenKind {
  return typeof value === 'string' && (MENU_SCREENS as readonly string[]).includes(value);
}

type SameMembers<A, B> = [A] extends [B] ? [B] extends [A] ? true : never : never;
const _clanActionsMatch: SameMembers<ClanActionKind, (typeof CLAN_ACTIONS)[number]> = true;
const _menuActionsMatch: SameMembers<MenuActionKind, (typeof MENU_ACTIONS)[number]> = true;
const _menuScreensMatch: SameMembers<GameMenuScreenKind, (typeof MENU_SCREENS)[number]> = true;
void _clanActionsMatch;
void _menuActionsMatch;
void _menuScreensMatch;

const TRADE_ACTIONS: readonly TradeActionKind[] = [
  'close', 'cancel', 'click_slot', 'put_item', 'return_item', 'set_money', 'ready', 'accept',
];

const VEHICLE_ACTIONS: readonly VehicleAction[] = ['enter', 'exit', 'steer'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function bool(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function parseFurnaceLitCell(value: unknown): FurnaceLitState | undefined {
  if (!isRecord(value) || !bool(value.burning)) return undefined;
  if (!finite(value.x) || !finite(value.y) || !finite(value.z)) return undefined;
  if (!Number.isInteger(value.x) || !Number.isInteger(value.y) || !Number.isInteger(value.z)) return undefined;
  if (value.y < 0 || value.y > 255) return undefined;
  return { x: value.x, y: value.y, z: value.z, burning: value.burning };
}

/** Snapshot lists keep burning furnaces only. A non-array becomes an empty set. */
function parseFurnaceLitSnapshot(value: unknown): FurnaceLitState[] {
  if (!Array.isArray(value)) return [];
  const cells: FurnaceLitState[] = [];
  for (const entry of value) {
    const cell = parseFurnaceLitCell(entry);
    if (cell?.burning) cells.push(cell);
  }
  return cells;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizeName(raw: unknown): string | undefined {
  return sanitizePlayerName(raw);
}

function optionalInteger(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || !finite(value)) return undefined;
  return value;
}

function parseNetworkDirectMessage(raw: unknown): NetworkDirectMessage | undefined {
  if (!isRecord(raw)) return undefined;
  if (typeof raw.messageId !== 'string' || raw.messageId.length === 0 || raw.messageId.length > 80) return undefined;
  if (!Number.isInteger(raw.seq) || !finite(raw.seq) || raw.seq < 1) return undefined;
  if (typeof raw.senderId !== 'string' || raw.senderId.length === 0 || raw.senderId.length > 64) return undefined;
  if (typeof raw.recipientId !== 'string' || raw.recipientId.length === 0 || raw.recipientId.length > 64) return undefined;
  if (typeof raw.text !== 'string' || raw.text.length === 0 || raw.text.length > MAX_CHAT_LENGTH) return undefined;
  if (!finite(raw.createdAt) || raw.createdAt < 0) return undefined;
  return {
    messageId: raw.messageId,
    seq: raw.seq,
    senderId: raw.senderId,
    recipientId: raw.recipientId,
    text: raw.text,
    createdAt: raw.createdAt,
  };
}

/** Correlation id only. Missing is allowed. A present value must be a short token. */
function parseAuthRequestId(value: unknown): string | undefined | { readonly error: string } {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(value)) {
    return { error: 'auth.requestId invalid' };
  }
  return value;
}

function optionalString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.slice(0, max);
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Reject over-long keys instead of slicing them into a different slot. */
function boundedKey(value: unknown, error: string, max = 64): string | undefined | { readonly error: string } {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length < 1 || value.length > max) return { error };
  return value;
}

function parseInventoryKeyList(value: unknown): readonly string[] | undefined | { readonly error: string } {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_INVENTORY_KEYS) {
    return { error: 'inventory_action.keys invalid' };
  }
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.length < 1 || entry.length > 64) {
      return { error: 'inventory_action.keys invalid' };
    }
    if (seen.has(entry)) continue;
    seen.add(entry);
    keys.push(entry);
  }
  return keys;
}

/** Correlation token. Missing is valid. Over-long or non-string is not, because slicing would break the match. */
function parseClientRequestId(value: unknown, error: string): string | undefined | { error: string } {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return { error };
  if (value.length === 0) return undefined;
  if (value.length > 64) return { error };
  return value;
}

const ECONOMY_REQUEST_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseEconomyRequestId(value: unknown, error: string): string | undefined | { error: string } {
  const parsed = parseClientRequestId(value, error);
  if (!parsed || typeof parsed === 'object') return parsed;
  if (!ECONOMY_REQUEST_UUID.test(parsed)) return { error };
  return parsed;
}

export function parseNetworkHologram(raw: unknown): NetworkHologram | undefined {
  if (!isRecord(raw) || typeof raw.name !== 'string' || raw.name.length === 0) return undefined;
  if (!finite(raw.x) || !finite(raw.y) || !finite(raw.z) || !finite(raw.range)) return undefined;
  const appearance = parseHologramAppearanceLenient(raw);
  const timerStartedAt = finite(raw.timerStartedAt) ? raw.timerStartedAt : 0;
  const yaw = finite(raw.yaw) ? raw.yaw : 0;
  const timerEndsAt = raw.timerEndsAt === null
    ? null
    : finite(raw.timerEndsAt) ? raw.timerEndsAt : undefined;
  return {
    name: raw.name.slice(0, HOLOGRAM_MAX_NAME),
    x: raw.x,
    y: raw.y,
    z: raw.z,
    lines: appearance.lines,
    range: Math.max(1, Math.min(128, raw.range)),
    enabled: raw.enabled !== false,
    font: appearance.font,
    size: appearance.size,
    style: appearance.style,
    kind: appearance.kind,
    timerDuration: appearance.timerDuration,
    timerStartedAt,
    ...(timerEndsAt !== undefined ? { timerEndsAt } : {}),
    backgroundEnabled: appearance.backgroundEnabled,
    backgroundWidth: appearance.backgroundWidth,
    backgroundHeight: appearance.backgroundHeight,
    billboard: appearance.billboard,
    yaw,
    interactive: raw.interactive !== false,
    preserveTextAspect: raw.preserveTextAspect === true,
  };
}

const NETWORK_ATTACHMENTS: ReadonlySet<string> = new Set(['floor', 'wall', 'ceiling']);
const NETWORK_FACINGS: ReadonlySet<string> = new Set(['north', 'south', 'east', 'west']);
const NETWORK_RAIL_SHAPES: ReadonlySet<string> = new Set([
  'north_south', 'east_west', 'north_east', 'north_west', 'south_east', 'south_west',
  'ascending_north', 'ascending_south', 'ascending_east', 'ascending_west',
]);

export function parseNetworkBlockState(raw: unknown): NetworkBlockState | undefined {
  if (!isRecord(raw)) return undefined;
  const state: {
    powered?: boolean;
    power?: number;
    attachment?: NetworkBlockAttachment;
    facing?: NetworkHorizontalFacing;
    open?: boolean;
    half?: 'lower' | 'upper';
    hinge?: 'left' | 'right';
    slabType?: 'bottom' | 'top' | 'double';
    stairHalf?: 'bottom' | 'top';
    fluidLevel?: number;
    fluidFalling?: boolean;
    railShape?: NetworkRailShape;
    hydrated?: boolean;
    age?: number;
    display?:string[];
    bedPart?: 'foot' | 'head';
    signRotation?: number;
    paintingItemId?: string;
    paintingInstanceId?: string;
    announcementBoardId?: string;
    boardU?: number;
    boardV?: number;
  } = {};
  if (typeof raw.powered === 'boolean') state.powered = raw.powered;
  if (Number.isInteger(raw.power) && finite(raw.power)) {
    state.power = clampNumber(Math.floor(raw.power), 0, 15);
  }
  if (typeof raw.attachment === 'string' && NETWORK_ATTACHMENTS.has(raw.attachment)) {
    state.attachment = raw.attachment as NetworkBlockAttachment;
  }
  if (typeof raw.facing === 'string' && NETWORK_FACINGS.has(raw.facing)) {
    state.facing = raw.facing as NetworkHorizontalFacing;
  }
  if (typeof raw.open === 'boolean') state.open = raw.open;
  if (raw.half === 'lower' || raw.half === 'upper') state.half = raw.half;
  if (raw.hinge === 'left' || raw.hinge === 'right') state.hinge = raw.hinge;
  if (raw.slabType === 'bottom' || raw.slabType === 'top' || raw.slabType === 'double') {
    state.slabType = raw.slabType;
  }
  if (raw.stairHalf === 'bottom' || raw.stairHalf === 'top') state.stairHalf = raw.stairHalf;
  if (Number.isInteger(raw.fluidLevel) && finite(raw.fluidLevel)) {
    state.fluidLevel = clampNumber(Math.floor(raw.fluidLevel), 1, 8);
  }
  if (typeof raw.fluidFalling === 'boolean') state.fluidFalling = raw.fluidFalling;
  if (typeof raw.railShape === 'string' && NETWORK_RAIL_SHAPES.has(raw.railShape)) {
    state.railShape = raw.railShape as NetworkRailShape;
  }
  if (typeof raw.hydrated === 'boolean') state.hydrated = raw.hydrated;
  if (Number.isInteger(raw.age) && finite(raw.age)) state.age = clampNumber(Math.floor(raw.age), 0, 7);
  if(Array.isArray(raw.display)&&raw.display.length<=4&&raw.display.every(v=>typeof v==='string'&&/^\*?[a-z0-9_]{0,80}$/.test(v))) state.display=raw.display;
  if (raw.bedPart === 'foot' || raw.bedPart === 'head') state.bedPart = raw.bedPart;
  if (Number.isInteger(raw.signRotation) && finite(raw.signRotation)) {
    state.signRotation = clampNumber(Math.floor(raw.signRotation), 0, 15);
  }
  const paintingItemId = typeof raw.paintingItemId === 'string' ? raw.paintingItemId : undefined;
  if (isCollectiblePaintingItemId(paintingItemId)) state.paintingItemId = paintingItemId;
  if (isItemInstanceId(raw.paintingInstanceId)) state.paintingInstanceId = raw.paintingInstanceId.toLowerCase();
  const announcementBoardId = typeof raw.announcementBoardId === 'string' ? raw.announcementBoardId : undefined;
  if (isAnnouncementBoardId(announcementBoardId)) {
    state.announcementBoardId = announcementBoardId.toLowerCase();
  }
  if (Number.isInteger(raw.boardU) && (raw.boardU as number) >= 0 && (raw.boardU as number) <= 3) {
    state.boardU = raw.boardU as number;
  }
  if (Number.isInteger(raw.boardV) && (raw.boardV as number) >= 0 && (raw.boardV as number) <= 2) {
    state.boardV = raw.boardV as number;
  }
  return Object.keys(state).length > 0 ? state : undefined;
}

function parseBlockChange(entry: unknown): BlockChange | undefined {
  if (!isRecord(entry)) return undefined;
  if (!Number.isInteger(entry.x) || !Number.isInteger(entry.y) || !Number.isInteger(entry.z) || !Number.isInteger(entry.blockId)) {
    return undefined;
  }
  if (!finite(entry.x) || !finite(entry.y) || !finite(entry.z) || !finite(entry.blockId)) return undefined;
  const state = parseNetworkBlockState(entry.state);
  return {
    x: entry.x,
    y: entry.y,
    z: entry.z,
    blockId: entry.blockId,
    ...(state ? { state } : {}),
  };
}

function optionalSeq(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (!finite(value) || !Number.isInteger(value) || value < 0 || value > 2_147_483_647) return undefined;
  return value;
}

function parseIntentFields(raw: Record<string, unknown>): ClientBlockIntentFields | { error: string } {
  const actionSeq = optionalSeq(raw.actionSeq);
  if (raw.actionSeq !== undefined && actionSeq === undefined) return { error: 'actionSeq invalid' };
  const commandSeq = optionalSeq(raw.commandSeq);
  if (raw.commandSeq !== undefined && commandSeq === undefined) return { error: 'commandSeq invalid' };
  const selectedSlot = optionalInteger(raw.selectedSlot);
  if (raw.selectedSlot !== undefined && selectedSlot === undefined) return { error: 'selectedSlot invalid' };
  const targetBlockId = optionalInteger(raw.targetBlockId);
  if (raw.targetBlockId !== undefined && targetBlockId === undefined) return { error: 'targetBlockId invalid' };
  const faceX = raw.faceX === undefined ? undefined : finite(raw.faceX) ? raw.faceX : undefined;
  const faceY = raw.faceY === undefined ? undefined : finite(raw.faceY) ? raw.faceY : undefined;
  const faceZ = raw.faceZ === undefined ? undefined : finite(raw.faceZ) ? raw.faceZ : undefined;
  if ((raw.faceX !== undefined && faceX === undefined)
    || (raw.faceY !== undefined && faceY === undefined)
    || (raw.faceZ !== undefined && faceZ === undefined)) {
    return { error: 'face invalid' };
  }
  const hitX = raw.hitX === undefined ? undefined : finite(raw.hitX) ? raw.hitX : undefined;
  const hitY = raw.hitY === undefined ? undefined : finite(raw.hitY) ? raw.hitY : undefined;
  const hitZ = raw.hitZ === undefined ? undefined : finite(raw.hitZ) ? raw.hitZ : undefined;
  if ((raw.hitX !== undefined && hitX === undefined)
    || (raw.hitY !== undefined && hitY === undefined)
    || (raw.hitZ !== undefined && hitZ === undefined)) {
    return { error: 'hit invalid' };
  }
  return {
    ...(actionSeq !== undefined ? { actionSeq } : {}),
    ...(commandSeq !== undefined ? { commandSeq } : {}),
    ...(selectedSlot !== undefined ? { selectedSlot: clampNumber(selectedSlot, 0, 8) } : {}),
    ...(targetBlockId !== undefined ? { targetBlockId } : {}),
    ...(faceX !== undefined ? { faceX } : {}),
    ...(faceY !== undefined ? { faceY } : {}),
    ...(faceZ !== undefined ? { faceZ } : {}),
    ...(hitX !== undefined ? { hitX } : {}),
    ...(hitY !== undefined ? { hitY } : {}),
    ...(hitZ !== undefined ? { hitZ } : {}),
  };
}

export function parseClientMessage(raw: unknown): ClientMessage | { readonly error: string } {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return { error: 'message must be an object with a type' };
  }
  switch (raw.type) {
    case 'join': {
      if (!joinIsCompatible({ protocol: raw.protocol, simulationRevision: raw.simulationRevision })) {
        return { error: 'incompatible_build' };
      }
      const buildId = typeof raw.buildId === 'string' ? raw.buildId.slice(0, 64) : undefined;
      const name = sanitizeName(raw.name);
      const sessionToken = typeof raw.sessionToken === 'string' ? raw.sessionToken.slice(0, 80) : undefined;
      const freshGuest = raw.freshGuest === true;
      const appearance = raw.appearance === undefined ? undefined : parseNetworkAppearance(raw.appearance);
      if (raw.appearance !== undefined && !appearance) return { error: 'join.appearance invalid' };
      const authMode = raw.authMode === 'resume_yandex' || raw.authMode === 'yandex_auto'
        ? raw.authMode
        : undefined;
      const yandexProof = typeof raw.yandexProof === 'string' ? raw.yandexProof : undefined;
      if (yandexProof && yandexProof.length > 8192) return { error: 'join.proof too large' };
      if (authMode && !yandexProof) return { error: 'join.proof required' };
      const confirmYandexResume = raw.confirmYandexResume === true;
      return {
        type: 'join',
        protocol: PROTOCOL_VERSION,
        ...(raw.stateStream === 1 ? { stateStream: 1 as const } : {}),
        ...(raw.stateStream === 1 && raw.blockCodec === 1 ? { blockCodec: 1 as const } : {}),
        ...(raw.stateStream === 1 && raw.sceneCodec === 1 ? { sceneCodec: 1 as const } : {}),
        ...(raw.stateStream === 1 && raw.poseCodec === 1 ? { poseCodec: 1 as const } : {}),
        simulationRevision: SIMULATION_REVISION,
        ...(buildId ? { buildId } : {}),
        ...(name ? { name } : {}),
        ...(sessionToken ? { sessionToken } : {}),
        ...(freshGuest ? { freshGuest } : {}),
        ...(appearance ? { appearance } : {}),
        ...(authMode ? { authMode, yandexProof, ...(confirmYandexResume ? { confirmYandexResume } : {}) } : {}),
      };
    }
    case 'auth_link': {
      if (typeof raw.proof !== 'string' || raw.proof.length === 0 || raw.proof.length > 8192) {
        return { error: 'auth_link.proof invalid' };
      }
      const requestId = parseAuthRequestId(raw.requestId);
      if (typeof requestId === 'object') return requestId;
      return {
        type: 'auth_link',
        proof: raw.proof,
        ...(requestId ? { requestId } : {}),
      };
    }
    case 'appearance': {
      const appearance = parseNetworkAppearance(raw);
      if (!appearance) return { error: 'appearance invalid' };
      return {
        type: 'appearance',
        skinId: appearance.skinId,
        model: appearance.model,
        layers: appearance.layers,
      };
    }
    case 'input': {
      if (!finite(raw.seq) || !Number.isInteger(raw.seq) || raw.seq < 0 || raw.seq > 2_147_483_647) {
        return { error: 'input.seq invalid' };
      }
      if (!finite(raw.forward) || !finite(raw.right) || !finite(raw.yaw) || !finite(raw.pitch)) {
        return { error: 'input numbers invalid' };
      }
      if (!bool(raw.jump) || !bool(raw.sneak) || !bool(raw.sprint) || !bool(raw.descend) || !bool(raw.flySprint)) {
        return { error: 'input flags invalid' };
      }
      if (raw.manualJump !== undefined && !bool(raw.manualJump)) return { error: 'input.manualJump invalid' };
      if (!finite(raw.selectedSlot) || !Number.isInteger(raw.selectedSlot)) {
        return { error: 'input.selectedSlot invalid' };
      }
      if (raw.mining !== undefined && !bool(raw.mining)) return { error: 'input.mining invalid' };
      if (raw.use !== undefined && !bool(raw.use)) return { error: 'input.use invalid' };
      const vehicleForward = raw.vehicleForward === undefined
        ? undefined
        : finite(raw.vehicleForward) ? clampNumber(raw.vehicleForward, -1, 1) : undefined;
      if (raw.vehicleForward !== undefined && vehicleForward === undefined) {
        return { error: 'input.vehicleForward invalid' };
      }
      const clientTick = optionalSeq(raw.clientTick);
      if (raw.clientTick !== undefined && clientTick === undefined) return { error: 'input.clientTick invalid' };
      const movementEpoch = optionalSeq(raw.movementEpoch);
      if (raw.movementEpoch !== undefined && movementEpoch === undefined) {
        return { error: 'input.movementEpoch invalid' };
      }
      return {
        type: 'input',
        seq: raw.seq,
        ...(clientTick !== undefined ? { clientTick } : {}),
        forward: clampNumber(raw.forward, -1, 1),
        right: clampNumber(raw.right, -1, 1),
        jump: raw.jump,
        ...(raw.manualJump !== undefined ? { manualJump: raw.manualJump } : {}),
        sneak: raw.sneak,
        sprint: raw.sprint,
        descend: raw.descend,
        flySprint: raw.flySprint,
        yaw: raw.yaw,
        pitch: clampNumber(raw.pitch, -Math.PI / 2, Math.PI / 2),
        selectedSlot: clampNumber(Math.floor(raw.selectedSlot), 0, 8),
        ...(raw.mining === true ? { mining: true } : {}),
        ...(raw.use === true ? { use: true } : {}),
        ...(vehicleForward !== undefined ? { vehicleForward } : {}),
        ...(movementEpoch !== undefined ? { movementEpoch } : {}),
        ...(typeof raw.clientSentAt === 'number' && Number.isFinite(raw.clientSentAt)
          ? { clientSentAt: raw.clientSentAt }
          : {}),
      };
    }
    case 'break_block':
    case 'place_block': {
      if (!Number.isInteger(raw.x) || !Number.isInteger(raw.y) || !Number.isInteger(raw.z)) {
        return { error: 'block coordinates must be integers' };
      }
      if (!finite(raw.x) || !finite(raw.y) || !finite(raw.z)) {
        return { error: 'block coordinates invalid' };
      }
      const intent = parseIntentFields(raw);
      if ('error' in intent) return intent;
      if (raw.type === 'break_block') {
        return { type: 'break_block', x: raw.x, y: raw.y, z: raw.z, ...intent };
      }
      const blockId = raw.blockId === undefined ? undefined : raw.blockId;
      if (blockId !== undefined && (!Number.isInteger(blockId) || !finite(blockId))) {
        return { error: 'place_block.blockId invalid' };
      }
      return {
        type: 'place_block',
        x: raw.x,
        y: raw.y,
        z: raw.z,
        ...(blockId === undefined ? {} : { blockId }),
        ...intent,
      };
    }
    case 'chat': {
      if (typeof raw.text !== 'string') return { error: 'chat.text required' };
      const text = raw.text.replace(/\s+$/g, '');
      if (!text) return { error: 'chat.text empty' };
      if (text.length > MAX_CHAT_LENGTH) return { error: 'chat.text too long' };
      const channel = raw.channel === undefined ? 'global' : raw.channel;
      if (!isChatChannel(channel)) return { error: 'chat.channel invalid' };
      const clientRequestId = parseEconomyRequestId(raw.clientRequestId, 'chat.clientRequestId invalid');
      if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
      return { type: 'chat', text, channel, ...(clientRequestId ? { clientRequestId } : {}) };
    }
    case 'pose_resync':
      return { type: 'pose_resync' };
    case 'view': {
      if (!Number.isInteger(raw.cx) || !Number.isInteger(raw.cz) || !Number.isInteger(raw.radius)) {
        return { error: 'view integers required' };
      }
      if (!finite(raw.cx) || !finite(raw.cz) || !finite(raw.radius)) {
        return { error: 'view numbers invalid' };
      }
      return {
        type: 'view',
        cx: raw.cx,
        cz: raw.cz,
        radius: clampNumber(raw.radius, 1, 8),
      };
    }
    case 'ping': {
      if (!finite(raw.t)) return { error: 'ping.t invalid' };
      return { type: 'ping', t: raw.t };
    }
    case 'inventory_action': {
      if (typeof raw.action !== 'string' || !(INVENTORY_ACTIONS as readonly string[]).includes(raw.action)) {
        return { error: 'inventory_action.action invalid' };
      }
      if (raw.action === 'craft_recipe') {
        const recipeId = optionalString(raw.recipeId, 64);
        if (!recipeId) return { error: 'inventory_action.recipeId invalid' };
        const requestId = parseInventoryRequestId(raw.requestId);
        if (requestId && typeof requestId === 'object') return requestId;
        const expectedInventoryRevision = parseRevision(raw.expectedInventoryRevision, 'inventory_action.expectedInventoryRevision');
        if (expectedInventoryRevision && typeof expectedInventoryRevision === 'object') return expectedInventoryRevision;
        if (typeof requestId !== 'string') return { error: 'inventory_action.requestId invalid' };
        if (typeof expectedInventoryRevision !== 'number') return { error: 'inventory_action.expectedInventoryRevision invalid' };
        return {
          type: 'inventory_action',
          action: 'craft_recipe',
          recipeId,
          requestId,
          expectedInventoryRevision,
        };
      }
      if (raw.action === 'enchant') {
        if (!isEnchantmentId(raw.enchantment)) return { error: 'inventory_action.enchantment invalid' };
        const requestId = parseInventoryRequestId(raw.requestId);
        if (requestId && typeof requestId === 'object') return requestId;
        const expectedInventoryRevision = parseRevision(raw.expectedInventoryRevision, 'inventory_action.expectedInventoryRevision');
        if (expectedInventoryRevision && typeof expectedInventoryRevision === 'object') return expectedInventoryRevision;
        if (typeof requestId !== 'string') return { error: 'inventory_action.requestId invalid' };
        if (typeof expectedInventoryRevision !== 'number') return { error: 'inventory_action.expectedInventoryRevision invalid' };
        return {
          type: 'inventory_action',
          action: 'enchant',
          enchantment: raw.enchantment,
          requestId,
          expectedInventoryRevision,
        };
      }
      if (raw.button !== undefined && raw.button !== 'left' && raw.button !== 'right') {
        return { error: 'inventory_action.button invalid' };
      }
      if (raw.shift !== undefined && !bool(raw.shift)) return { error: 'inventory_action.shift invalid' };
      if (raw.all !== undefined && !bool(raw.all)) return { error: 'inventory_action.all invalid' };
      if (raw.kind !== undefined && !(CONTAINER_KINDS as readonly string[]).includes(raw.kind as string)) {
        return { error: 'inventory_action.kind invalid' };
      }
      const slot = optionalInteger(raw.slot);
      if (raw.slot !== undefined && slot === undefined) return { error: 'inventory_action.slot invalid' };
      const count = optionalInteger(raw.count);
      if (raw.count !== undefined && (count === undefined || count < 1 || count > 64)) {
        return { error: 'inventory_action.count invalid' };
      }
      const x = optionalInteger(raw.x);
      const y = optionalInteger(raw.y);
      const z = optionalInteger(raw.z);
      if ((raw.x !== undefined && x === undefined)
        || (raw.y !== undefined && y === undefined)
        || (raw.z !== undefined && z === undefined)) {
        return { error: 'inventory_action coordinates invalid' };
      }
      const key = boundedKey(raw.key, 'inventory_action.key invalid');
      if (key && typeof key === 'object') return key;
      const sourceKey = boundedKey(raw.sourceKey, 'inventory_action.sourceKey invalid');
      if (sourceKey && typeof sourceKey === 'object') return sourceKey;
      const targetKey = boundedKey(raw.targetKey, 'inventory_action.targetKey invalid');
      if (targetKey && typeof targetKey === 'object') return targetKey;
      const signature = boundedKey(raw.signature, 'inventory_action.signature invalid', MAX_INVENTORY_SIGNATURE);
      if (signature && typeof signature === 'object') return signature;
      const keys = parseInventoryKeyList(raw.keys);
      if (keys && 'error' in keys) return keys;
      const recipeId = optionalString(raw.recipeId, 64);
      const action = raw.action as InventoryActionKind;
      if (action === 'move_stack' && (typeof sourceKey !== 'string' || typeof targetKey !== 'string')) {
        return { error: 'inventory_action.move_stack invalid' };
      }
      if ((action === 'drop_slot' || action === 'split_stack' || action === 'offhand_swap' || action === 'quick_move_matching')
        && typeof key !== 'string') {
        return { error: 'inventory_action.key invalid' };
      }
      if (action === 'split_stack' && count === undefined) return { error: 'inventory_action.count invalid' };
      if (action === 'hotbar_swap' && (typeof key !== 'string' || slot === undefined || slot < 0 || slot > 8)) {
        return { error: 'inventory_action.hotbar_swap invalid' };
      }
      if (action === 'drag_distribute' && !keys) return { error: 'inventory_action.keys invalid' };
      const requestId = parseInventoryRequestId(raw.requestId);
      if (requestId && typeof requestId === 'object') return requestId;
      const expectedInventoryRevision = parseRevision(raw.expectedInventoryRevision, 'inventory_action.expectedInventoryRevision');
      if (expectedInventoryRevision && typeof expectedInventoryRevision === 'object') return expectedInventoryRevision;
      const expectedContainerRevision = parseRevision(raw.expectedContainerRevision, 'inventory_action.expectedContainerRevision');
      if (expectedContainerRevision && typeof expectedContainerRevision === 'object') return expectedContainerRevision;
      if (MUTATING_INVENTORY_ACTIONS.has(action)) {
        if (typeof requestId !== 'string') return { error: 'inventory_action.requestId invalid' };
        if (typeof expectedInventoryRevision !== 'number') return { error: 'inventory_action.expectedInventoryRevision invalid' };
        if (inventoryActionNeedsContainerRevision(action, raw) && typeof expectedContainerRevision !== 'number') {
          return { error: 'inventory_action.expectedContainerRevision invalid' };
        }
      }
      return {
        type: 'inventory_action',
        action,
        ...(typeof key === 'string' ? { key } : {}),
        ...(typeof sourceKey === 'string' ? { sourceKey } : {}),
        ...(typeof targetKey === 'string' ? { targetKey } : {}),
        ...(keys ? { keys } : {}),
        ...(raw.button ? { button: raw.button } : {}),
        ...(raw.shift === true ? { shift: true } : {}),
        ...(slot !== undefined ? { slot } : {}),
        ...(count !== undefined ? { count } : {}),
        ...(raw.all === true ? { all: true } : {}),
        ...(typeof signature === 'string' ? { signature } : {}),
        ...(raw.kind ? { kind: raw.kind as ContainerKind } : {}),
        ...(x !== undefined ? { x } : {}),
        ...(y !== undefined ? { y } : {}),
        ...(z !== undefined ? { z } : {}),
        ...(recipeId ? { recipeId } : {}),
        ...(typeof requestId === 'string' ? { requestId } : {}),
        ...(typeof expectedInventoryRevision === 'number' ? { expectedInventoryRevision } : {}),
        ...(typeof expectedContainerRevision === 'number' ? { expectedContainerRevision } : {}),
      };
    }
    case 'interact': {
      const intent = parseIntentFields(raw);
      if ('error' in intent) return intent;
      const targetX = optionalInteger(raw.targetX);
      const targetY = optionalInteger(raw.targetY);
      const targetZ = optionalInteger(raw.targetZ);
      if ((raw.targetX !== undefined && targetX === undefined)
        || (raw.targetY !== undefined && targetY === undefined)
        || (raw.targetZ !== undefined && targetZ === undefined)) {
        return { error: 'interact target invalid' };
      }
      return {
        type: 'interact',
        ...intent,
        ...(targetX !== undefined ? { targetX } : {}),
        ...(targetY !== undefined ? { targetY } : {}),
        ...(targetZ !== undefined ? { targetZ } : {}),
      };
    }
    case 'attack': {
      const actionSeq = optionalSeq(raw.actionSeq);
      if (raw.actionSeq !== undefined && actionSeq === undefined) return { error: 'attack.actionSeq invalid' };
      const commandSeq = optionalSeq(raw.commandSeq);
      if (raw.commandSeq !== undefined && commandSeq === undefined) return { error: 'attack.commandSeq invalid' };
      if (raw.yaw !== undefined && !finite(raw.yaw)) return { error: 'attack.yaw invalid' };
      if (raw.pitch !== undefined && !finite(raw.pitch)) return { error: 'attack.pitch invalid' };
      const targetId = optionalString(raw.targetId, 64);
      if (raw.targetId !== undefined && targetId === undefined) return { error: 'attack.targetId invalid' };
      if (raw.targetRenderTick !== undefined && !finite(raw.targetRenderTick)) {
        return { error: 'attack.targetRenderTick invalid' };
      }
      return {
        type: 'attack',
        ...(actionSeq !== undefined ? { actionSeq } : {}),
        ...(commandSeq !== undefined ? { commandSeq } : {}),
        ...(finite(raw.yaw) ? { yaw: raw.yaw } : {}),
        ...(finite(raw.pitch) ? { pitch: clampNumber(raw.pitch, -Math.PI / 2, Math.PI / 2) } : {}),
        ...(targetId ? { targetId } : {}),
        ...(finite(raw.targetRenderTick) ? { targetRenderTick: raw.targetRenderTick } : {}),
      };
    }
    case 'bow_release': {
      const actionSeq = optionalSeq(raw.actionSeq);
      const commandSeq = optionalSeq(raw.commandSeq);
      if (actionSeq === undefined) return { error: 'bow_release.actionSeq invalid' };
      if (commandSeq === undefined) return { error: 'bow_release.commandSeq invalid' };
      if (!finite(raw.yaw) || !finite(raw.pitch)) return { error: 'bow_release look invalid' };
      const selectedSlot = optionalInteger(raw.selectedSlot);
      if (raw.selectedSlot !== undefined && selectedSlot === undefined) {
        return { error: 'bow_release.selectedSlot invalid' };
      }
      if (raw.renderTick !== undefined && !finite(raw.renderTick)) {
        return { error: 'bow_release.renderTick invalid' };
      }
      return {
        type: 'bow_release',
        actionSeq,
        commandSeq,
        yaw: raw.yaw,
        pitch: clampNumber(raw.pitch, -Math.PI / 2, Math.PI / 2),
        ...(selectedSlot !== undefined ? { selectedSlot: clampNumber(selectedSlot, 0, 8) } : {}),
        ...(finite(raw.renderTick) ? { renderTick: raw.renderTick } : {}),
      };
    }
    case 'action': {
      const actionSeq = optionalSeq(raw.actionSeq);
      const commandSeq = optionalSeq(raw.commandSeq);
      if (actionSeq === undefined) return { error: 'action.actionSeq invalid' };
      if (commandSeq === undefined) return { error: 'action.commandSeq invalid' };
      const kind = raw.kind;
      if (kind !== 'block_use' && kind !== 'block_break_start' && kind !== 'block_break_abort'
        && kind !== 'block_break_finish' && kind !== 'bow_release' && kind !== 'attack'
        && kind !== 'entity_use') {
        return { error: 'action.kind invalid' };
      }
      const framed = kind === 'attack' && (raw.beforeInput !== undefined || raw.eyeAlpha !== undefined || raw.movementEpoch !== undefined || raw.cartId !== undefined);
      if (kind === 'attack' && (
        (raw.yaw !== undefined && !finite(raw.yaw)) || (raw.pitch !== undefined && !finite(raw.pitch))
        || (raw.selectedSlot !== undefined && (!Number.isInteger(raw.selectedSlot) || !finite(raw.selectedSlot)
          || raw.selectedSlot < 0 || raw.selectedSlot > 8))
      )) return { error: 'action.attack invalid' };
      if (framed && ((raw.beforeInput !== undefined && (raw.beforeInput !== true || !raw.targetId))
        || !finite(raw.eyeAlpha) || raw.eyeAlpha < 0 || raw.eyeAlpha > 1
        || optionalSeq(raw.movementEpoch) === undefined || !finite(raw.yaw) || !finite(raw.pitch)
        || Math.abs(raw.pitch) > Math.PI / 2 || raw.selectedSlot === undefined
        || (raw.cartId !== undefined && (raw.cartId !== optionalString(raw.cartId, 64) || raw.targetId !== undefined))
        || (raw.targetId !== undefined && raw.targetId !== optionalString(raw.targetId, 64))
        || (raw.targetId === undefined) !== (raw.targetRenderTick === undefined))) {
        return { error: 'action.melee frame invalid' };
      }
      const intent = parseIntentFields(raw);
      if ('error' in intent) return intent;
      const targetX = optionalInteger(raw.targetX ?? raw.x);
      const targetY = optionalInteger(raw.targetY ?? raw.y);
      const targetZ = optionalInteger(raw.targetZ ?? raw.z);
      const targetId = optionalString(raw.targetId, 64);
      if (raw.targetId !== undefined && targetId === undefined) return { error: 'action.targetId invalid' };
      if (kind === 'entity_use' && !targetId) return { error: 'action.targetId invalid' };
      if (raw.targetRenderTick !== undefined && !finite(raw.targetRenderTick)) {
        return { error: 'action.targetRenderTick invalid' };
      }
      if (raw.renderTick !== undefined && !finite(raw.renderTick)) {
        return { error: 'action.renderTick invalid' };
      }
      // Invalid click telemetry is dropped. Combat must still accept the attack.
      const clientClickAtMs = kind === 'attack'
        && typeof raw.clientClickAtMs === 'number'
        && Number.isFinite(raw.clientClickAtMs)
        && raw.clientClickAtMs >= 0
        && raw.clientClickAtMs <= 1e15
        ? raw.clientClickAtMs
        : undefined;
      return {
        type: 'action',
        actionSeq,
        commandSeq,
        kind,
        ...(framed && raw.beforeInput === true ? { beforeInput: true as const } : {}),
        ...(framed ? { eyeAlpha: raw.eyeAlpha as number, movementEpoch: raw.movementEpoch as number,
          cartId: optionalString(raw.cartId, 64) } : {}),
        ...intent,
        ...(targetX !== undefined ? { targetX } : {}),
        ...(targetY !== undefined ? { targetY } : {}),
        ...(targetZ !== undefined ? { targetZ } : {}),
        ...(finite(raw.yaw) ? { yaw: raw.yaw } : {}),
        ...(finite(raw.pitch) ? { pitch: clampNumber(raw.pitch, -Math.PI / 2, Math.PI / 2) } : {}),
        ...(targetId ? { targetId } : {}),
        ...(finite(raw.targetRenderTick) ? { targetRenderTick: raw.targetRenderTick } : {}),
        ...(clientClickAtMs !== undefined ? { clientClickAtMs } : {}),
        ...(finite(raw.renderTick) ? { renderTick: raw.renderTick } : {}),
      };
    }
    case 'pickup': {
      const entityId = optionalString(raw.entityId, 64);
      return { type: 'pickup', ...(entityId ? { entityId } : {}) };
    }
    case 'book_update': {
      if (!Number.isInteger(raw.slot) || (raw.slot as number) < 0 || (raw.slot as number) > 8
        || !Array.isArray(raw.pages) || raw.pages.length > 32
        || raw.pages.some((page: unknown) => typeof page !== 'string' || page.length > 1024)
        || (raw.title !== undefined && (typeof raw.title !== 'string' || raw.title.length > 64))
        || (raw.sign !== undefined && typeof raw.sign !== 'boolean')) {
        return { error: 'book_update invalid' };
      }
      return {
        type: 'book_update', slot: raw.slot as number, pages: raw.pages as string[],
        ...(raw.title === undefined ? {} : { title: raw.title as string }),
        ...(raw.sign === undefined ? {} : { sign: raw.sign as boolean }),
      };
    }
    case 'announcement_clear': {
      const boardId = typeof raw.boardId === 'string' ? raw.boardId : undefined;
      if (!isAnnouncementBoardId(boardId)) {
        return { error: 'announcement_clear.boardId invalid' };
      }
      return { type: 'announcement_clear', boardId: boardId.toLowerCase() };
    }
    case 'sign_update': {
      if (!Number.isInteger(raw.x) || !Number.isInteger(raw.y) || !Number.isInteger(raw.z)
        || !Array.isArray(raw.lines) || raw.lines.length !== 4
        || raw.lines.some((line: unknown) => typeof line !== 'string' || line.length > 32)) {
        return { error: 'sign_update invalid' };
      }
      return { type: 'sign_update', x: raw.x as number, y: raw.y as number, z: raw.z as number, lines: raw.lines as string[] };
    }
    case 'respawn':
      return { type: 'respawn' };
    case 'hologram_interact': {
      const name = optionalString(raw.name, HOLOGRAM_MAX_NAME);
      if (!name) return { error: 'hologram_interact.name invalid' };
      return { type: 'hologram_interact', name: name.toLowerCase() };
    }
    case 'hologram_update': {
      const name = optionalString(raw.name, HOLOGRAM_MAX_NAME);
      if (!name) return { error: 'hologram_update.name invalid' };
      const appearance = parseHologramAppearanceStrict(raw);
      if (!appearance.ok) return { error: appearance.error };
      const patch = parseHologramEditorPatch(raw);
      if (!patch.ok) return { error: patch.error };
      const extras = patch.value;
      return {
        type: 'hologram_update',
        name: name.toLowerCase(),
        lines: appearance.value.lines,
        font: appearance.value.font,
        size: appearance.value.size,
        style: appearance.value.style,
        ...(extras.kind !== undefined ? { kind: extras.kind } : {}),
        ...(extras.timerDuration !== undefined ? { timerDuration: extras.timerDuration } : {}),
        ...(extras.backgroundEnabled !== undefined ? { backgroundEnabled: extras.backgroundEnabled } : {}),
        ...(extras.backgroundWidth !== undefined ? { backgroundWidth: extras.backgroundWidth } : {}),
        ...(extras.backgroundHeight !== undefined ? { backgroundHeight: extras.backgroundHeight } : {}),
        ...(extras.billboard !== undefined ? { billboard: extras.billboard } : {}),
      };
    }
    case 'vehicle_input': {
      if (typeof raw.action !== 'string' || !(VEHICLE_ACTIONS as readonly string[]).includes(raw.action)) {
        return { error: 'vehicle_input.action invalid' };
      }
      const entityId = optionalString(raw.entityId, 64);
      const forward = raw.forward === undefined
        ? undefined
        : finite(raw.forward) ? clampNumber(raw.forward, -1, 1) : undefined;
      if (raw.forward !== undefined && forward === undefined) {
        return { error: 'vehicle_input.forward invalid' };
      }
      return {
        type: 'vehicle_input',
        action: raw.action as VehicleAction,
        ...(entityId ? { entityId } : {}),
        ...(forward !== undefined ? { forward } : {}),
      };
    }
    case 'auction_action': {
      if (typeof raw.action !== 'string' || !(AUCTION_ACTIONS as readonly string[]).includes(raw.action)) {
        return { error: 'auction_action.action invalid' };
      }
      const listingId = optionalString(raw.listingId, 64);
      const search = typeof raw.search === 'string' ? raw.search.slice(0, 64) : undefined;
      const page = raw.page === undefined ? undefined : finite(raw.page) ? Math.floor(raw.page) : undefined;
      if (raw.page !== undefined && page === undefined) return { error: 'auction_action.page invalid' };
      const slot = raw.slot === undefined ? undefined : finite(raw.slot) ? Math.floor(raw.slot) : undefined;
      if (raw.slot !== undefined && slot === undefined) return { error: 'auction_action.slot invalid' };
      const amount = raw.amount === undefined ? undefined : finite(raw.amount) ? Math.floor(raw.amount) : undefined;
      if (raw.amount !== undefined && amount === undefined) return { error: 'auction_action.amount invalid' };
      const price = typeof raw.price === 'string' || typeof raw.price === 'number' ? raw.price : undefined;
      const category = optionalString(raw.category, 32);
      const sort = optionalString(raw.sort, 16);
      const view = optionalString(raw.view, 16);
      const historyFilter = optionalString(raw.historyFilter, 8);
      const viewSeq = raw.viewSeq === undefined ? undefined : finite(raw.viewSeq) ? Math.max(0, Math.floor(raw.viewSeq)) : undefined;
      if (raw.viewSeq !== undefined && viewSeq === undefined) return { error: 'auction_action.viewSeq invalid' };
      const clientRequestId = parseEconomyRequestId(raw.clientRequestId, 'auction_action.clientRequestId invalid');
      if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
      return {
        type: 'auction_action',
        action: raw.action as AuctionActionKind,
        ...(listingId ? { listingId } : {}),
        ...(search !== undefined ? { search } : {}),
        ...(page !== undefined ? { page } : {}),
        ...(slot !== undefined ? { slot } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(price !== undefined ? { price } : {}),
        ...(category ? { category } : {}),
        ...(sort ? { sort } : {}),
        ...(view ? { view } : {}),
        ...(historyFilter ? { historyFilter } : {}),
        ...(viewSeq !== undefined ? { viewSeq } : {}),
        ...(clientRequestId ? { clientRequestId } : {}),
      };
    }
    case 'clan_action': {
      if (!isClanActionKind(typeof raw.action === 'string' ? raw.action : undefined)) {
        return { error: 'clan_action.action invalid' };
      }
      const clanId = optionalString(raw.clanId, 64);
      const playerId = optionalString(raw.playerId, 64);
      const invitationId = optionalString(raw.invitationId, 64);
      const requestId = optionalString(raw.requestId, 64);
      const search = typeof raw.search === 'string' ? raw.search.slice(0, 64) : undefined;
      const page = raw.page === undefined ? undefined : finite(raw.page) ? Math.floor(raw.page) : undefined;
      if (raw.page !== undefined && page === undefined) return { error: 'clan_action.page invalid' };
      const icon = typeof raw.icon === 'string' ? raw.icon.slice(0, 32) : undefined;
      const name = typeof raw.name === 'string' ? raw.name.slice(0, 32) : undefined;
      const sort = raw.sort === 'money' || raw.sort === 'kills' ? raw.sort : undefined;
      if (raw.text !== undefined) {
        if (typeof raw.text !== 'string') return { error: 'clan_action.text invalid' };
        if (raw.text.length > MAX_CHAT_LENGTH) return { error: 'clan_action.text too long' };
      }
      const text = typeof raw.text === 'string' ? raw.text : undefined;
      const clientRequestId = parseEconomyRequestId(raw.clientRequestId, 'clan_action.clientRequestId invalid');
      if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
      const tab = raw.tab === 'overview' || raw.tab === 'tasks' || raw.tab === 'treasury' || raw.tab === 'appearance'
        ? raw.tab
        : undefined;
      if (raw.tab !== undefined && tab === undefined) return { error: 'clan_action.tab invalid' };
      const amount = raw.amount === undefined ? undefined : finite(raw.amount) ? Math.floor(raw.amount) : undefined;
      if (raw.amount !== undefined && (amount === undefined || amount <= 0)) return { error: 'clan_action.amount invalid' };
      const backgroundId = typeof raw.backgroundId === 'string' ? raw.backgroundId.slice(0, 32) : undefined;
      const frameId = typeof raw.frameId === 'string' ? raw.frameId.slice(0, 32) : undefined;
      const emblemStyleId = typeof raw.emblemStyleId === 'string' ? raw.emblemStyleId.slice(0, 32) : undefined;
      const emblemIcon = typeof raw.emblemIcon === 'string' ? raw.emblemIcon.slice(0, 32) : undefined;
      const bannerDesignId = typeof raw.bannerDesignId === 'string' ? raw.bannerDesignId.slice(0, 32) : undefined;
      return {
        type: 'clan_action',
        action: raw.action as ClanActionKind,
        ...(clanId ? { clanId } : {}),
        ...(playerId ? { playerId } : {}),
        ...(invitationId ? { invitationId } : {}),
        ...(requestId ? { requestId } : {}),
        ...(search !== undefined ? { search } : {}),
        ...(page !== undefined ? { page } : {}),
        ...(icon ? { icon } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(sort ? { sort } : {}),
        ...(clientRequestId ? { clientRequestId } : {}),
        ...(tab ? { tab } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(backgroundId ? { backgroundId } : {}),
        ...(frameId ? { frameId } : {}),
        ...(emblemStyleId ? { emblemStyleId } : {}),
        ...(emblemIcon ? { emblemIcon } : {}),
        ...(bannerDesignId ? { bannerDesignId } : {}),
      };
    }
    case 'buyer_interact': {
      const buyerId = optionalString(raw.buyerId, 64);
      if (!buyerId) return { error: 'buyer_interact.buyerId invalid' };
      return { type: 'buyer_interact', buyerId };
    }
    case 'buyer_action': {
      if (typeof raw.action !== 'string' || !(BUYER_ACTIONS as readonly string[]).includes(raw.action)) {
        return { error: 'buyer_action.action invalid' };
      }
      const buyerId = optionalString(raw.buyerId, 64);
      const slot = raw.slot === undefined ? undefined : finite(raw.slot) ? Math.floor(raw.slot) : undefined;
      if (raw.slot !== undefined && slot === undefined) return { error: 'buyer_action.slot invalid' };
      const amount = raw.amount === undefined ? undefined : finite(raw.amount) ? Math.floor(raw.amount) : undefined;
      if (raw.amount !== undefined && amount === undefined) return { error: 'buyer_action.amount invalid' };
      const price = typeof raw.price === 'string' || typeof raw.price === 'number' ? raw.price : undefined;
      const name = typeof raw.name === 'string' ? raw.name.slice(0, 32) : undefined;
      const hologramText = typeof raw.hologramText === 'string' ? raw.hologramText.slice(0, 80) : undefined;
      const role = raw.role === 'buyer' || raw.role === 'seller' ? raw.role : undefined;
      const stock = typeof raw.stock === 'string' || typeof raw.stock === 'number' ? raw.stock : undefined;
      const clientRequestId = parseEconomyRequestId(raw.clientRequestId, 'buyer_action.clientRequestId invalid');
      if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
      return {
        type: 'buyer_action',
        action: raw.action as BuyerActionKind,
        ...(buyerId ? { buyerId } : {}),
        ...(slot !== undefined ? { slot } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(price !== undefined ? { price } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(hologramText !== undefined ? { hologramText } : {}),
        ...(role ? { role } : {}),
        ...(stock !== undefined ? { stock } : {}),
        ...(clientRequestId ? { clientRequestId } : {}),
      };
    }
    case 'direct_message_action': {
      if (raw.action !== 'send' && raw.action !== 'history') {
        return { error: 'direct_message_action.action invalid' };
      }
      const friendId = optionalString(raw.friendId, 64);
      if (!friendId) return { error: 'direct_message_action.friendId invalid' };
      if (raw.action === 'send') {
        if (typeof raw.text !== 'string') return { error: 'direct_message_action.text invalid' };
        if (raw.text.length > 512) return { error: 'direct_message_action.text too long' };
        const clientRequestId = parseClientRequestId(raw.clientRequestId, 'direct_message_action.clientRequestId invalid');
        if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
        return {
          type: 'direct_message_action',
          action: 'send',
          friendId,
          text: raw.text,
          ...(clientRequestId ? { clientRequestId } : {}),
        };
      }
      if (raw.beforeSeq !== undefined && (!Number.isInteger(raw.beforeSeq) || !finite(raw.beforeSeq) || raw.beforeSeq < 0)) {
        return { error: 'direct_message_action.beforeSeq invalid' };
      }
      const beforeSeq = typeof raw.beforeSeq === 'number' ? raw.beforeSeq : undefined;
      return {
        type: 'direct_message_action',
        action: 'history',
        friendId,
        ...(beforeSeq !== undefined ? { beforeSeq } : {}),
      };
    }
    case 'menu_action': {
      if (!isMenuActionKind(typeof raw.action === 'string' ? raw.action : undefined)) {
        return { error: 'menu_action.action invalid' };
      }
      const screen = isGameMenuScreenKind(typeof raw.screen === 'string' ? raw.screen : undefined)
        ? raw.screen as GameMenuScreenKind
        : undefined;
      const name = typeof raw.name === 'string' ? raw.name.slice(0, 32) : undefined;
      const playerId = optionalString(raw.playerId, 64);
      const requestId = optionalString(raw.requestId, 64);
      const claimId = optionalString(raw.claimId, 96);
      const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : undefined;
      const page = raw.page === undefined ? undefined : finite(raw.page) ? Math.floor(raw.page) : undefined;
      if (raw.page !== undefined && page === undefined) return { error: 'menu_action.page invalid' };
      const ratingKind = typeof raw.ratingKind === 'string' ? raw.ratingKind.slice(0, 32) : undefined;
      const text = typeof raw.text === 'string' ? raw.text.slice(0, 160) : undefined;
      const color = typeof raw.color === 'string' ? raw.color.slice(0, 32) : undefined;
      const axis = (value: unknown): number | undefined => (
        typeof value === 'number' && finite(value) && Math.abs(value) <= 1_000_000 ? value : undefined
      );
      const x = raw.x === undefined ? undefined : axis(raw.x);
      const y = raw.y === undefined ? undefined : axis(raw.y);
      const z = raw.z === undefined ? undefined : axis(raw.z);
      if (raw.x !== undefined && x === undefined) return { error: 'menu_action.x invalid' };
      if (raw.y !== undefined && y === undefined) return { error: 'menu_action.y invalid' };
      if (raw.z !== undefined && z === undefined) return { error: 'menu_action.z invalid' };
      return {
        type: 'menu_action',
        action: raw.action as MenuActionKind,
        ...(screen ? { screen } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(playerId ? { playerId } : {}),
        ...(requestId ? { requestId } : {}),
        ...(claimId ? { claimId } : {}),
        ...(enabled !== undefined ? { enabled } : {}),
        ...(page !== undefined ? { page } : {}),
        ...(ratingKind ? { ratingKind } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(color ? { color } : {}),
        ...(x !== undefined ? { x } : {}),
        ...(y !== undefined ? { y } : {}),
        ...(z !== undefined ? { z } : {}),
      };
    }
    case 'trade_action': {
      if (typeof raw.action !== 'string' || !(TRADE_ACTIONS as readonly string[]).includes(raw.action)) {
        return { error: 'trade_action.action invalid' };
      }
      if (raw.action === 'click_slot') {
        if (typeof raw.tradeId !== 'string' || !raw.tradeId || (raw.button !== 'left' && raw.button !== 'right')
          || (raw.slot === undefined) === (raw.tradeSlot === undefined)
          || !Number.isInteger(raw.slot === undefined ? raw.tradeSlot : raw.slot)) {
          return { error: 'trade_action.click_slot invalid' };
        }
      }
      const slot = raw.slot === undefined ? undefined : finite(raw.slot) ? Math.floor(raw.slot) : undefined;
      if (raw.slot !== undefined && slot === undefined) return { error: 'trade_action.slot invalid' };
      const tradeSlot = raw.tradeSlot === undefined ? undefined : finite(raw.tradeSlot) ? Math.floor(raw.tradeSlot) : undefined;
      if (raw.tradeSlot !== undefined && tradeSlot === undefined) return { error: 'trade_action.tradeSlot invalid' };
      const money = typeof raw.money === 'string' || typeof raw.money === 'number' ? raw.money : undefined;
      const clientRequestId = parseEconomyRequestId(raw.clientRequestId, 'trade_action.clientRequestId invalid');
      if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
      return {
        type: 'trade_action',
        action: raw.action as TradeActionKind,
        ...(typeof raw.tradeId === 'string' ? { tradeId: raw.tradeId } : {}),
        ...(raw.action === 'click_slot' ? { button: raw.button as 'left' | 'right' } : {}),
        ...(slot !== undefined ? { slot } : {}),
        ...(tradeSlot !== undefined ? { tradeSlot } : {}),
        ...(money !== undefined ? { money } : {}),
        ...(clientRequestId ? { clientRequestId } : {}),
      };
    }
    case 'emote': {
      if (raw.action !== 'start' && raw.action !== 'stop') return { error: 'emote.action invalid' };
      if (raw.action === 'stop') return { type: 'emote', action: 'stop' };
      if (!isEmoteId(raw.id)) return { error: 'emote.id invalid' };
      return { type: 'emote', action: 'start', id: raw.id };
    }
    case 'rewarded_tool': {
      if (raw.action !== 'accept' && raw.action !== 'claim' && raw.action !== 'cancel') {
        return { error: 'rewarded_tool.action invalid' };
      }
      if (typeof raw.requestId !== 'string' || raw.requestId.length < 8 || raw.requestId.length > 80) {
        return { error: 'rewarded_tool.requestId invalid' };
      }
      return { type: 'rewarded_tool', action: raw.action, requestId: raw.requestId };
    }
    case 'subscription_bonus': {
      if (raw.action !== 'status' && raw.action !== 'open' && raw.action !== 'claim') {
        return { error: 'subscription_bonus.action invalid' };
      }
      const requestId = parseSubscriptionBonusRequestId(raw.requestId);
      if (typeof requestId !== 'string') return requestId;
      return { type: 'subscription_bonus', action: raw.action, requestId };
    }
    default:
      return { error: `unknown message type ${raw.type}` };
  }
}

export function parseServerMessage(raw: unknown): ServerMessage | { readonly error: string } {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return { error: 'message must be an object with a type' };
  }
  if (!(SERVER_MESSAGE_TYPES as readonly string[]).includes(raw.type)) {
    return { error: `unknown message type ${raw.type}` };
  }
  switch (raw.type) {
    case 'player_appearance': {
      if (typeof raw.playerId !== 'string' || raw.playerId.length === 0) {
        return { error: 'player_appearance invalid' };
      }
      const appearance = parseNetworkAppearance(raw.appearance);
      if (!appearance) return { error: 'player_appearance invalid' };
      return {
        type: 'player_appearance',
        playerId: raw.playerId.slice(0, 64),
        appearance,
      };
    }
    case 'player_state': {
      if (!finite(raw.tick) || !Number.isInteger(raw.tick) || raw.tick < 0 || !Array.isArray(raw.players)) {
        return { error: 'player_state invalid' };
      }
      return raw as unknown as ServerPlayerStateMessage;
    }
    case 'block_update': {
      const change = parseBlockChange(raw);
      if (!change) return { error: 'block_update invalid' };
      return {
        type: 'block_update',
        x: change.x,
        y: change.y,
        z: change.z,
        blockId: change.blockId,
        ...(change.state ? { state: change.state } : {}),
      };
    }
    case 'block_batch': {
      if (!Array.isArray(raw.changes)) return { error: 'block_batch invalid' };
      const changes: BlockChange[] = [];
      for (const entry of raw.changes.slice(0, 512)) {
        const change = parseBlockChange(entry);
        if (change) changes.push(change);
      }
      return { type: 'block_batch', changes };
    }
    case 'block_result': {
      if (!bool(raw.ok) || (raw.action !== 'break' && raw.action !== 'place')) {
        return { error: 'block_result invalid' };
      }
      if (!finite(raw.x) || !finite(raw.y) || !finite(raw.z) || !Number.isInteger(raw.x) || !Number.isInteger(raw.y) || !Number.isInteger(raw.z)) {
        return { error: 'block_result coordinates invalid' };
      }
      const reason = typeof raw.reason === 'string' ? raw.reason.slice(0, 64) : undefined;
      return {
        type: 'block_result',
        ok: raw.ok,
        action: raw.action,
        x: raw.x,
        y: raw.y,
        z: raw.z,
        ...(reason ? { reason } : {}),
      };
    }
    case 'action_result': {
      if (!bool(raw.ok) || !finite(raw.actionSeq) || !Number.isInteger(raw.actionSeq) || typeof raw.kind !== 'string') {
        return { error: 'action_result invalid' };
      }
      const reason = typeof raw.reason === 'string' ? raw.reason.slice(0, 64) : undefined;
      return raw as unknown as ServerActionResultMessage;
    }
    case 'entity_snapshot': {
      if (!finite(raw.tick) || !Number.isInteger(raw.tick) || raw.tick < 0 || !Array.isArray(raw.entities)) {
        return { error: 'entity_snapshot invalid' };
      }
      return raw as unknown as ServerEntitySnapshotMessage;
    }
    case 'wh_marks': {
      if (!Array.isArray(raw.targetIds) || raw.targetIds.length > 64
        || raw.targetIds.some((id) => typeof id !== 'string' || id.length > 128)) {
        return { error: 'wh_marks invalid' };
      }
      return { type: 'wh_marks', targetIds: raw.targetIds as string[] };
    }
    case 'totem_activate': {
      if (typeof raw.playerId !== 'string' || raw.playerId.length === 0 || raw.playerId.length > 128
        || !finite(raw.x) || !finite(raw.y) || !finite(raw.z)) {
        return { error: 'totem_activate invalid' };
      }
      return {
        type: 'totem_activate',
        playerId: raw.playerId,
        x: raw.x,
        y: raw.y,
        z: raw.z,
      };
    }
    case 'entity_event': {
      if (!finite(raw.tick) || !Number.isInteger(raw.tick) || raw.tick < 0 || !Array.isArray(raw.events)) {
        return { error: 'entity_event invalid' };
      }
      const events: NetworkEntityEvent[] = [];
      for (const entry of raw.events) {
        if (!isRecord(entry) || typeof entry.entityId !== 'string' || entry.entityId.length === 0) continue;
        if (entry.kind !== 'hurt' && entry.kind !== 'death'
          && entry.kind !== 'projectile_spawn' && entry.kind !== 'projectile_hit') {
          continue;
        }
        events.push({ entityId: entry.entityId, kind: entry.kind });
      }
      return { type: 'entity_event', tick: raw.tick, events };
    }
    case 'world_sound': {
      if (!Array.isArray(raw.sounds)) return { error: 'world_sound invalid' };
      const sounds: WorldSoundEvent[] = [];
      for (const entry of raw.sounds.slice(0, 32)) {
        if (!isRecord(entry) || typeof entry.event !== 'string' || entry.event.length === 0) continue;
        if (!finite(entry.x) || !finite(entry.y) || !finite(entry.z)) continue;
        const pitch = entry.pitch === undefined ? undefined : finite(entry.pitch) ? entry.pitch : undefined;
        const volume = entry.volume === undefined ? undefined : finite(entry.volume) ? entry.volume : undefined;
        if (entry.pitch !== undefined && pitch === undefined) continue;
        if (entry.volume !== undefined && volume === undefined) continue;
        sounds.push({
          event: entry.event.slice(0, 64),
          x: entry.x,
          y: entry.y,
          z: entry.z,
          ...(pitch !== undefined ? { pitch } : {}),
          ...(volume !== undefined ? { volume } : {}),
        });
      }
      return { type: 'world_sound', sounds };
    }
    case 'player_presence': {
      if (typeof raw.playerId !== 'string' || raw.playerId.length === 0 || raw.playerId.length > 128) {
        return { error: 'player_presence invalid' };
      }
      return {
        type: 'player_presence',
        playerId: raw.playerId,
        afk: raw.afk === true,
        connectionLost: raw.connectionLost === true,
        ...(typeof raw.tick === 'number' && Number.isInteger(raw.tick) && raw.tick >= 0 ? { tick: raw.tick } : {}),
      };
    }
    case 'rewarded_tool_offer': {
      if (typeof raw.requestId !== 'string' || raw.requestId.length < 8 || raw.requestId.length > 80) {
        return { error: 'rewarded_tool_offer.requestId invalid' };
      }
      if (typeof raw.itemId !== 'string' || raw.itemId.length === 0 || raw.itemId.length > 64) {
        return { error: 'rewarded_tool_offer.itemId invalid' };
      }
      if (typeof raw.expiresAt !== 'number' || !Number.isFinite(raw.expiresAt)) {
        return { error: 'rewarded_tool_offer.expiresAt invalid' };
      }
      if (typeof raw.serverNow !== 'number' || !Number.isFinite(raw.serverNow)) {
        return { error: 'rewarded_tool_offer.serverNow invalid' };
      }
      return {
        type: 'rewarded_tool_offer',
        requestId: raw.requestId,
        itemId: raw.itemId,
        expiresAt: raw.expiresAt,
        serverNow: raw.serverNow,
      };
    }
    case 'rewarded_tool': {
      if (typeof raw.requestId !== 'string' || typeof raw.ok !== 'boolean') {
        return { error: 'rewarded_tool invalid' };
      }
      if (raw.action !== 'accept' && raw.action !== 'claim' && raw.action !== 'cancel' && raw.action !== 'expire') {
        return { error: 'rewarded_tool.action invalid' };
      }
      return {
        type: 'rewarded_tool',
        requestId: raw.requestId,
        action: raw.action,
        ok: raw.ok,
        ...(typeof raw.reason === 'string' ? { reason: raw.reason.slice(0, 80) } : {}),
        ...(typeof raw.itemId === 'string' ? { itemId: raw.itemId.slice(0, 64) } : {}),
      };
    }
    case 'subscription_bonus': {
      const requestId = parseSubscriptionBonusRequestId(raw.requestId);
      if (typeof requestId !== 'string') return requestId;
      if (raw.status !== 'locked' && raw.status !== 'waiting' && raw.status !== 'available'
        && raw.status !== 'claimed' && raw.status !== 'unavailable') {
        return { error: 'subscription_bonus.status invalid' };
      }
      if (typeof raw.amount !== 'number' || !Number.isInteger(raw.amount) || raw.amount < 1) {
        return { error: 'subscription_bonus.amount invalid' };
      }
      if (raw.result !== undefined
        && raw.result !== 'claimed'
        && raw.result !== 'already_claimed'
        && raw.result !== 'unavailable'
        && raw.result !== 'error') {
        return { error: 'subscription_bonus.result invalid' };
      }
      if (raw.balance !== undefined && (typeof raw.balance !== 'number' || !Number.isInteger(raw.balance) || raw.balance < 0)) {
        return { error: 'subscription_bonus.balance invalid' };
      }
      if (typeof raw.serverNow !== 'number' || !Number.isInteger(raw.serverNow) || raw.serverNow < 0) {
        return { error: 'subscription_bonus.serverNow invalid' };
      }
      if (typeof raw.remainingMs !== 'number' || !Number.isInteger(raw.remainingMs) || raw.remainingMs < 0) {
        return { error: 'subscription_bonus.remainingMs invalid' };
      }
      if (raw.waitStartedAt !== undefined
        && (typeof raw.waitStartedAt !== 'number' || !Number.isInteger(raw.waitStartedAt) || raw.waitStartedAt < 0)) {
        return { error: 'subscription_bonus.waitStartedAt invalid' };
      }
      if (raw.claimAvailableAt !== undefined
        && (typeof raw.claimAvailableAt !== 'number' || !Number.isInteger(raw.claimAvailableAt) || raw.claimAvailableAt < 0)) {
        return { error: 'subscription_bonus.claimAvailableAt invalid' };
      }
      return {
        type: 'subscription_bonus',
        requestId,
        status: raw.status,
        amount: raw.amount,
        serverNow: raw.serverNow,
        remainingMs: raw.remainingMs,
        ...(raw.result !== undefined ? { result: raw.result } : {}),
        ...(raw.balance !== undefined ? { balance: raw.balance } : {}),
        ...(raw.waitStartedAt !== undefined ? { waitStartedAt: raw.waitStartedAt } : {}),
        ...(raw.claimAvailableAt !== undefined ? { claimAvailableAt: raw.claimAvailableAt } : {}),
      };
    }
    case 'pvp_timer': {
      if (typeof raw.until !== 'number' || !Number.isFinite(raw.until)) return { error: 'pvp_timer.until invalid' };
      if (typeof raw.serverNow !== 'number' || !Number.isFinite(raw.serverNow)) return { error: 'pvp_timer.serverNow invalid' };
      return {
        type: 'pvp_timer',
        until: raw.until > 0 ? raw.until : 0,
        serverNow: raw.serverNow,
      };
    }
    case 'health': {
      if (!finite(raw.health) || !finite(raw.hunger) || !bool(raw.dead) || !bool(raw.fire)) {
        return { error: 'health invalid' };
      }
      return raw as unknown as ServerHealthMessage;
    }
    case 'effects': {
      if (!Array.isArray(raw.effects)) return { error: 'effects invalid' };
      return raw as unknown as ServerEffectsMessage;
    }
    case 'furnace_sync': {
      const x = raw.x;
      const y = raw.y;
      const z = raw.z;
      const burnTime = raw.burnTime;
      const burnTotal = raw.burnTotal;
      const cookTime = raw.cookTime;
      if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number'
        || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) {
        return { error: 'furnace_sync invalid' };
      }
      if (!finite(burnTime) || !finite(burnTotal) || !finite(cookTime)) {
        return { error: 'furnace_sync invalid' };
      }
      if (!Array.isArray(raw.slots) || raw.slots.length > 3) return { error: 'furnace_sync invalid' };
      const containerRevision = parseRevision(raw.containerRevision, 'furnace_sync.containerRevision');
      if (containerRevision && typeof containerRevision === 'object') return containerRevision;
      const ticks = (value: number): number => Math.max(0, Math.min(1_000_000, value));
      return {
        type: 'furnace_sync',
        x,
        y,
        z,
        slots: raw.slots.slice(0, 3),
        burnTime: ticks(burnTime),
        burnTotal: ticks(burnTotal),
        cookTime: ticks(cookTime),
        ...(typeof containerRevision === 'number' ? { containerRevision } : {}),
      };
    }
    case 'command_result': {
      if (!bool(raw.ok) || typeof raw.name !== 'string' || !Array.isArray(raw.lines)) {
        return { error: 'command_result invalid' };
      }
      return raw as unknown as ServerCommandResultMessage;
    }
    case 'clan_banners': {
      if (!Array.isArray(raw.banners)) return { error: 'clan_banners invalid' };
      const banners: NetworkClanBanner[] = [];
      for (const entry of raw.banners.slice(0, 256)) {
        if (!entry || typeof entry !== 'object') continue;
        const row = entry as Record<string, unknown>;
        if (typeof row.clanId !== 'string' || typeof row.designId !== 'string' || typeof row.worldId !== 'string') continue;
        if (!finite(row.x) || !finite(row.y) || !finite(row.z)) continue;
        banners.push({
          clanId: row.clanId,
          designId: row.designId,
          worldId: row.worldId,
          ...(row.dimension === 'nether' ? { dimension: 'nether' as const } : {}),
          x: Math.floor(row.x),
          y: Math.floor(row.y),
          z: Math.floor(row.z),
        });
      }
      return { type: 'clan_banners', banners };
    }
    case 'event_chest_bar': {
      if (raw.bar === null) return { type: 'event_chest_bar', bar: null };
      if (!raw.bar || typeof raw.bar !== 'object') return { error: 'event_chest_bar invalid' };
      const bar = raw.bar as Record<string, unknown>;
      const phase = bar.phase === 'warning' || bar.phase === 'locked' ? bar.phase : undefined;
      const origin = parseEventChestBarPoint(bar.origin);
      const chest = bar.chest === undefined ? undefined : parseEventChestBarPoint(bar.chest);
      if (
        !phase
        || !origin
        || (bar.chest !== undefined && !chest)
        || typeof bar.startsAt !== 'number' || !Number.isFinite(bar.startsAt)
        || typeof bar.endsAt !== 'number' || !Number.isFinite(bar.endsAt)
        || typeof bar.serverNow !== 'number' || !Number.isFinite(bar.serverNow)
      ) {
        return { error: 'event_chest_bar invalid' };
      }
      return {
        type: 'event_chest_bar',
        bar: {
          phase,
          origin,
          startsAt: bar.startsAt,
          endsAt: bar.endsAt,
          serverNow: bar.serverNow,
          ...(chest ? { chest } : {}),
        },
      };
    }
    case 'holograms': {
      if (!Array.isArray(raw.holograms)) return { error: 'holograms invalid' };
      const holograms: NetworkHologram[] = [];
      for (const entry of raw.holograms.slice(0, 64)) {
        const hologram = parseNetworkHologram(entry);
        if (hologram) holograms.push(hologram);
      }
      return { type: 'holograms', holograms };
    }
    case 'hologram_editor': {
      const hologram = parseNetworkHologram(raw.hologram);
      if (!hologram) return { error: 'hologram_editor invalid' };
      return { type: 'hologram_editor', hologram };
    }
    case 'pong': {
      if (!finite(raw.t)) return { error: 'pong.t invalid' };
      return {
        type: 'pong',
        t: raw.t,
        ...(finite(raw.serverNow) ? { serverNow: raw.serverNow } : {}),
      };
    }
    case 'claim_boundary': {
      if (typeof raw.claimId !== 'string' || raw.claimId.length === 0) {
        return { error: 'claim_boundary invalid' };
      }
      if (typeof raw.name !== 'string' || typeof raw.worldId !== 'string') {
        return { error: 'claim_boundary invalid' };
      }
      if (
        !finite(raw.minX) || !finite(raw.minY) || !finite(raw.minZ)
        || !finite(raw.maxX) || !finite(raw.maxY) || !finite(raw.maxZ)
        || !Number.isInteger(raw.minX) || !Number.isInteger(raw.minY) || !Number.isInteger(raw.minZ)
        || !Number.isInteger(raw.maxX) || !Number.isInteger(raw.maxY) || !Number.isInteger(raw.maxZ)
      ) {
        return { error: 'claim_boundary invalid' };
      }
      const durationMs = finite(raw.durationMs)
        ? Math.max(1_000, Math.min(30_000, Math.round(raw.durationMs)))
        : CLAIM_BOUNDARY_DURATION_MS;
      return {
        type: 'claim_boundary',
        claimId: raw.claimId.slice(0, 64),
        name: raw.name.slice(0, 32),
        worldId: raw.worldId.slice(0, 64),
        minX: raw.minX,
        minY: raw.minY,
        minZ: raw.minZ,
        maxX: raw.maxX,
        maxY: raw.maxY,
        maxZ: raw.maxZ,
        durationMs,
      };
    }
    case 'auction': {
      if (typeof raw.screen !== 'string' || typeof raw.title !== 'string' || !Array.isArray(raw.listings)
        || !finite(raw.page) || !finite(raw.totalPages) || !finite(raw.totalCount)
        || typeof raw.search !== 'string') {
        return { error: 'auction invalid' };
      }
      return raw as unknown as ServerAuctionMessage;
    }
    case 'clan': {
      if (typeof raw.screen !== 'string' || typeof raw.title !== 'string' || !Array.isArray(raw.clans)
        || !finite(raw.page) || !finite(raw.totalPages) || !finite(raw.totalCount)
        || typeof raw.search !== 'string') {
        return { error: 'clan invalid' };
      }
      return raw as unknown as ServerClanMessage;
    }
    case 'buyers': {
      if (!Array.isArray(raw.buyers)) return { error: 'buyers invalid' };
      return raw as unknown as ServerBuyersMessage;
    }
    case 'buyer': {
      if (typeof raw.screen !== 'string' || typeof raw.title !== 'string' || typeof raw.buyerId !== 'string') {
        return { error: 'buyer invalid' };
      }
      return raw as unknown as ServerBuyerMessage;
    }
    case 'direct_message': {
      if (raw.event !== 'history' && raw.event !== 'append' && raw.event !== 'error') {
        return { error: 'direct_message.event invalid' };
      }
      const friendId = optionalString(raw.friendId, 64);
      if (!friendId) return { error: 'direct_message.friendId invalid' };
      let messages: NetworkDirectMessage[] | undefined;
      if (raw.messages !== undefined) {
        if (!Array.isArray(raw.messages) || raw.messages.length > DIRECT_MESSAGE_PAGE) {
          return { error: 'direct_message.messages invalid' };
        }
        messages = [];
        for (const entry of raw.messages) {
          const parsed = parseNetworkDirectMessage(entry);
          if (!parsed) return { error: 'direct_message.messages invalid' };
          messages.push(parsed);
        }
      }
      if (raw.hasMore !== undefined && typeof raw.hasMore !== 'boolean') {
        return { error: 'direct_message.hasMore invalid' };
      }
      if (raw.error !== undefined && typeof raw.error !== 'string') {
        return { error: 'direct_message.error invalid' };
      }
      const errorText = typeof raw.error === 'string' ? raw.error.slice(0, 200) : undefined;
      const clientRequestId = parseClientRequestId(raw.clientRequestId, 'direct_message.clientRequestId invalid');
      if (clientRequestId && typeof clientRequestId === 'object') return clientRequestId;
      return {
        type: 'direct_message',
        event: raw.event,
        friendId,
        ...(messages ? { messages } : {}),
        ...(typeof raw.hasMore === 'boolean' ? { hasMore: raw.hasMore } : {}),
        ...(errorText ? { error: errorText } : {}),
        ...(clientRequestId ? { clientRequestId } : {}),
      };
    }
    case 'duel_effect': {
      if (raw.effect !== 'fight_start_burst') return { error: 'duel_effect.effect invalid' };
      if (!finite(raw.x) || !finite(raw.y) || !finite(raw.z)) return { error: 'duel_effect coordinates invalid' };
      return { type: 'duel_effect', effect: 'fight_start_burst', x: raw.x, y: raw.y, z: raw.z };
    }
    case 'player_look': {
      const reason = raw.reason === 'duel_start' || raw.reason === 'duel_restore' ? raw.reason : undefined;
      if (!reason) return { error: 'player_look.reason invalid' };
      if (!finite(raw.yaw) || !finite(raw.pitch)) return { error: 'player_look invalid' };
      return { type: 'player_look', reason, yaw: raw.yaw, pitch: raw.pitch };
    }
    case 'auth_result': {
      if (raw.action !== 'link' || typeof raw.status !== 'string' || !AUTH_LINK_STATUSES.includes(raw.status as AuthLinkStatus)) {
        return { error: 'auth_result invalid' };
      }
      const requestId = parseAuthRequestId(raw.requestId);
      if (typeof requestId === 'object') return requestId;
      return {
        type: 'auth_result',
        action: 'link',
        status: raw.status as AuthLinkStatus,
        ...(requestId ? { requestId } : {}),
      };
    }
    case 'menu': {
      if (typeof raw.screen !== 'string' || typeof raw.title !== 'string') {
        return { error: 'menu invalid' };
      }
      return raw as unknown as ServerMenuMessage;
    }
    case 'trade': {
      if (typeof raw.screen !== 'string' || typeof raw.title !== 'string') {
        return { error: 'trade invalid' };
      }
      return raw as unknown as ServerTradeMessage;
    }
    case 'dimension': {
      if (raw.dimension !== 'overworld' && raw.dimension !== 'nether') return { error: 'dimension invalid' };
      if (typeof raw.seed !== 'string' || raw.seed.length === 0 || raw.seed.length > 200) {
        return { error: 'dimension seed invalid' };
      }
      if (!finite(raw.timeOfDay) || !finite(raw.x) || !finite(raw.y) || !finite(raw.z)
        || !finite(raw.yaw) || !finite(raw.pitch) || !finite(raw.movementEpoch)) {
        return { error: 'dimension pose invalid' };
      }
      if (!isRecord(raw.modifications) || !isRecord(raw.blockStates)) return { error: 'dimension world invalid' };
      return {
        type: 'dimension',
        dimension: raw.dimension,
        seed: raw.seed,
        timeOfDay: raw.timeOfDay,
        x: raw.x,
        y: raw.y,
        z: raw.z,
        yaw: raw.yaw,
        pitch: raw.pitch,
        movementEpoch: raw.movementEpoch,
        modifications: raw.modifications as ServerDimensionMessage['modifications'],
        blockStates: raw.blockStates as ServerDimensionMessage['blockStates'],
        ...(raw.furnacesLit !== undefined ? { furnacesLit: parseFurnaceLitSnapshot(raw.furnacesLit) } : {}),
      };
    }
    case 'furnace_lit': {
      const cell = parseFurnaceLitCell(raw);
      if (!cell) return { error: 'furnace_lit invalid' };
      return { type: 'furnace_lit', x: cell.x, y: cell.y, z: cell.z, burning: cell.burning };
    }
    case 'announcement_boards': {
      if (!Array.isArray(raw.boards) || raw.boards.length > 64) return { error: 'announcement_boards invalid' };
      const boards: AnnouncementBoardNet[] = [];
      for (const entry of raw.boards) {
        const board = parseAnnouncementBoardNet(entry);
        if (!board) return { error: 'announcement_boards invalid' };
        boards.push(board);
      }
      return { type: 'announcement_boards', boards };
    }
    case 'announcement_board': {
      if (raw.removed === true) {
        const removedId = typeof raw.id === 'string' ? raw.id : undefined;
        if (!isAnnouncementBoardId(removedId)) {
          return { error: 'announcement_board invalid' };
        }
        return { type: 'announcement_board', id: removedId.toLowerCase(), removed: true };
      }
      const board = parseAnnouncementBoardNet(raw.board);
      if (!board) return { error: 'announcement_board invalid' };
      return { type: 'announcement_board', board };
    }
    case 'announcement_view': {
      const boardId = typeof raw.boardId === 'string' ? raw.boardId : undefined;
      if (!isAnnouncementBoardId(boardId)) {
        return { error: 'announcement_view invalid' };
      }
      if (raw.mode !== 'edit' && raw.mode !== 'read') return { error: 'announcement_view invalid' };
      if (!Number.isInteger(raw.version) || (raw.version as number) < 0) return { error: 'announcement_view invalid' };
      const image = raw.image === null ? null : typeof raw.image === 'string' ? raw.image : undefined;
      if (image === undefined || (image !== null && !/^[a-f0-9]{64}$/.test(image))) {
        return { error: 'announcement_view invalid' };
      }
      return {
        type: 'announcement_view',
        boardId: boardId.toLowerCase(),
        mode: raw.mode,
        version: raw.version as number,
        image,
      };
    }
    case 'welcome': {
      const yandexSync = raw.yandexSync === 'linked' || raw.yandexSync === 'restored'
        || raw.yandexSync === 'unavailable' || raw.yandexSync === 'guest'
        ? raw.yandexSync
        : undefined;
      const welcome = yandexSync ? { ...raw, yandexSync } : { ...raw };
      if (!yandexSync) delete welcome.yandexSync;
      if (!Object.prototype.hasOwnProperty.call(raw, 'furnacesLit')) {
        return welcome as unknown as ServerMessage;
      }
      return { ...welcome, furnacesLit: parseFurnaceLitSnapshot(raw.furnacesLit) } as unknown as ServerMessage;
    }
    case 'chunk_data': {
      if (!Object.prototype.hasOwnProperty.call(raw, 'furnacesLit')) {
        return raw as unknown as ServerMessage;
      }
      return { ...raw, furnacesLit: parseFurnaceLitSnapshot(raw.furnacesLit) } as unknown as ServerMessage;
    }
    default:
      return raw as unknown as ServerMessage;
  }
}

export function encodeMessage(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message);
}

export function decodeJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}
