import { encodeBlockRow } from '../shared/blockFrame';
import { sceneEncoder } from '../shared/sceneFrame';
import { ColumnBudget, nearColumns } from './chunkInterest';
import { canObserve } from './playerInterest';
import { replicatePlayers } from './playerReplication';
import { join } from 'node:path';
import { AnnouncementLibrary } from './announcements/library';
import { announcementCenter } from '../src/world/announcementGeometry';
import { ANNOUNCEMENT_EDIT_REACH } from '../shared/announcementBoard';
import { bindVerifiedProviderIdentity, identityScopeFromServer, lookupPlayerLinks, lookupVerifiedProviderIdentity } from './identity/providerLinks';
import {
  consumeReservedProof,
  purgeExpiredReceipts,
  readProofReceipt,
  receiptRetentionSeconds,
  releaseReservedProof,
  reserveResumeProof,
} from './identity/yandexProofReceipts';
import { legacyProofFingerprint, verifyYandexPlayerProof } from './identity/yandexVerifier';
import type { AuthLinkStatus, YandexSyncState } from '../shared/protocol';
import { BlockId, getBlockDefinition, isKnownBlockId } from '../src/blocks';
import { CombatSystem } from '../src/combat';
import { TIME_PRESETS, resolveItemId } from '../src/chat/commands';
import { TICK_RATE, PLAYER_NET_REACH, WORLDGEN_VERSION, CHUNK_SIZE, blockKey, chunkKey, floorDiv, isValidWorldY } from '../src/core/constants';
import { ActivePlaytimeTracker } from './services/activePlaytime';
import { inputShowsActivity } from './services/playerActivity';
import {
  acceptRewardedToolOffer,
  accrueRewardedToolOfferTime,
  cancelRewardedToolOffer,
  claimRewardedToolOffer,
  createRewardedToolOffer,
  expirePendingOffer,
  loadRewardedToolReceipts,
  rememberRewardedToolGrant,
  type PendingRewardedToolOffer,
} from './services/rewardedToolOffer';
import {
  AFK_KICK_MESSAGE,
  DISCONNECT_GRACE_MS,
  isAfk,
  isGoldenToolItemId,
  shouldAfkKick,
  type DisconnectReason,
  type GoldenToolItemId,
} from '../shared/playerLifecycle';
import { pvpAllowed } from './config';
import { AutoclickerStore, AutoclickerTracker } from './anticheat/autoclicker';
import {
  AutoclickerIntervalTraceStore,
  isAutoclickerTraceMark,
  type AutoclickerTraceMark,
  type IntervalTraceExport,
} from './anticheat/autoclicker/intervalTrace';
import { AUTOCLICKER_CONFIG } from './anticheat/autoclicker/config';
import { AutoclickerEnforcementPolicy, type EnforcementDecision, type HighConfidenceEvidence } from './anticheat/autoclicker/enforcement';
import { AutoclickerDiagnosticStore, formatEnforcementLog, formatEvaluationLog, type AutoclickerEnforcementDiagnostic } from './anticheat/autoclicker/diagnostics';
import { assertAutoclickerEnforcementConfig, AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE, AUTOCLICKER_SYSTEM_ACTOR } from './anticheat/autoclicker/enforcementConfig';
import { TemporaryBanService } from './anticheat/autoclicker/temporaryBan';
import { gameplayMayMutateBlock, isPlayerCenterInsidePlayableWorld, relocateStandingPoseInsidePlayableWorld } from '../src/world/worldBorder';
import { inputSeqAfterReconnect } from '../src/core/onlineSession';
import {
  Inventory,
  cloneStack,
  createItemStack,
  createPortalChestInventory,
  createTrackedItemInstances,
  ensureInventoryInstanceIds,
  ensureItemInstanceId,
  readItemInstanceId,
  normalizePortalChestSlots,
  type ItemStack,
  type PortalChestInventory,
} from '../src/inventory';
import { applyInventoryUiAction, sameSharedContainerWindow, type InventoryWindow } from '../src/inventory/inventoryUiAction';
import { readInvseeSlots, writeInvseeSlots } from './services/invsee';
import { isKnownItemId, ItemId, readBookContent, sanitizeBookDraft, tryGetItemDefinition, writeBookInSlot } from '../src/items';
import { emoteDurationTicks, emoteMovementInterrupts } from '../shared/emotes';
import type { EmoteId } from '../shared/emotes';
import { getItemEnchantment } from '../src/enchanting/metadata';
import { equippedArmorFromInventory, type PlayerPresentationState } from '../shared/playerPresentation';
import { PlayerController } from '../src/player';
import { manualJumpLevel } from '../src/player/creativeFlight';
import {
  DEFAULT_PLAYER_APPEARANCE,
  appearancesEqual,
  sanitizeRegisteredAppearance,
  toNetworkAppearance,
  type PlayerAppearance,
} from '../src/player/appearance/PlayerAppearance';
import {
  compareLatestInputCoalesce,
  compareLockstepModes,
  dumpControllerTicks,
  formatLatestInputCoalesce,
  formatPoseDump,
} from '../src/player/moveSimCompare';
import { MAX_AIR_TICKS, MAX_HEALTH, MAX_HUNGER, SurvivalSystem, getArmorPoints } from '../src/survival';
import {
  listenerHearsWorldSound,
  worldSoundMaxDistance,
} from '../src/audio/worldSoundPlayback';
import { Vec3 } from '../src/math/vec3';
import { VoxelWorld } from '../src/world/World';
import {
  NETHER_BED_MESSAGE,
  NETHER_UNSAFE_MESSAGE,
  stepPortalChannel,
  dimensionFromStoredWorldId,
  dimensionWorldId,
  parseDimension,
  sameServerWorld,
  type DimensionId,
} from '../src/world/dimension';
import { findSafeTeleport, isSafeStand } from '../src/world/safeStand';
import { isLiveFire } from '../src/blocks/fireBlocks';
import { bodyOverlapsPortal, sweepInvalidPortals } from '../src/world/netherPortal';
import { isPetKind } from '../src/entities/petTypes';
import { WorldPersistence } from './persistence';
import { fsRecordsToSnapshot, snapshotToFsRecords } from '../src/save/fsRecords';
import { parseWorldSnapshot } from '../src/save/snapshot';
import { bedExitPosition, isBedRestValid, type BedRestState } from '../src/world/bed';
import { collectMinecartPassengers } from '../src/entities/minecartOccupancy';
import {
  COSMETIC_PET_WORLD_CAP,
  cosmeticKindForSelection,
  isCosmeticPetKind,
  parseCosmeticPetSelection,
  selectionForCosmeticKind,
  type CosmeticPetSelection,
} from '../src/entities/cosmeticPets';
import { findCosmeticSpawnSpot } from '../src/entities/cosmeticPetMotion';
import { playerText } from '../shared/playerText';
import { EMPTY_SIGN_LINES, sanitizeSignLines } from '../src/world/sign';
import { consumeOffhandTotem } from '../src/gameplay/totemDeathProtection';
import { TOTEM_PRESENTATION_DISTANCE } from '../src/gameplay/totemBurst';
import { ANARCHY_IMPORT_VERSION, ANARCHY_SERVER_ID, ANARCHY_WORLD_ID } from '../src/world/import/anarchy';
import { estimateWorldSpawn, isGameMode } from '../src/world/spawn';
import type {
  AppliedInputTick,
  AppliedMovementStep,
  ClientHologramUpdateMessage,
  ClientInputMessage,
  ClientInventoryActionMessage,
  ClientAuctionActionMessage,
  ClientClanActionMessage,
  ClientBuyerActionMessage,
  ClientMenuActionMessage,
  ClientTradeActionMessage,
  ClientDirectMessageActionMessage,
  ClientEmoteMessage,
  GameMenuScreenKind,
  ClientBookUpdateMessage,
  ClientSignUpdateMessage,
  ClientVehicleInputMessage,
  GameMode,
  PlayerSnapshot,
  RemotePlayerInfo,
  WorldBlockStates,
  WorldModifications,
  ServerChatMessage,
  NetworkHologram,
  WorldSoundEvent,
} from '../shared/protocol';
import { MAX_CHAT_LENGTH } from '../shared/config';
import {
  CHAT_NO_CLAN_HINT,
  CHAT_TOO_LONG_ERROR,
  isWithinNearbyChatRange,
  type ChatChannel,
} from '../shared/chat';
import {
  clickLookFromAction,
  type ActionResult,
  type AttackAction,
  type BlockTargetIntent,
  type BowActionDiagnostics,
  type BowReleaseAction,
  type CombatStaleReason,
  type EntityUseAction,
  type EntityUseActionDiagnostics,
} from '../shared/playerActions';
import type { ActionPoseSample } from '../shared/actionPoseHistory';
import { recordActionPose } from '../shared/actionPoseHistory';
import type { PlayerCommand } from '../shared/playerCommand';
import { APPLIED_STEPS_MAX } from '../shared/playerCommand';
import { PlayerCommandQueue } from './playerCommandQueue';
import type { ServerConfig, ServerMode } from './config';
import { acquireWorldDirectoryLock, type WorldDirectoryLock } from './worldLock';
import {
  InventoryRequestLog,
  inventoryIntentHash,
  isMutatingInventoryAction,
} from './inventoryRequests';
import { clearCarryState, loadCarryState, replaceCarryState } from './carryState';
import { isRetiredItem, migrateLegacyStack } from '../src/inventory/legacyItems';
import { isSharedWorldChestBlock } from '../src/inventory/portalChest';
import { AdminInspectionService, type AdminPlayerSnapshot } from './admin/inspection';
import { AdminIdentityPolicy } from './admin/identity';
import { createDatabase, type Database } from './db/database';
import {
  CommandRegistry,
  createConsoleCommandSender,
  fail,
  isConsoleSender,
  normalizeConsoleCommand,
  ok,
  type CommandResult,
  type CommandSender,
} from './commands';
import { gameplayTicksDue, scheduleNextTickSlot } from './tickScheduler';
import { EventBus } from './events';
import { PluginManager, PLUGIN_API_VERSION, type PlayerView, type PluginEntityView, type PluginHost, type WorldView } from './PluginManager';
import { createBuiltinPlugins } from './builtin-plugins';
import { JsonFileStore } from './services/jsonStore';
import { IdentityIncidentLog } from './identity/incidents';
import { countMonitoredResources, ResourceLedger } from './resources/accounting';
import { isMonitoredResource } from './resources/monitored';
import { AdminAuditService } from './db/audit';
import { parseUuid } from './db/uuid';
import { parseKitStore, type KitStack } from './services/kit';
import { applyKit } from './referral/kitFit';
import { PostgresReferralRepository } from './referral/repository';
import { ReferralService } from './referral/service';
import type { ReferralRepository } from './referral/types';
import { REFERRAL_KIT_NAME } from '../shared/referral';
import {
  IDENTITY_TRANSFER_BLOCKED,
  scanIdentity,
  type IdentityPlayerStacks,
  type IdentityReport,
} from './identity/locationScan';
import { PermissionService } from './services/permissions';
import { canonicalPlayerId, isPlayerId } from './services/permissionSubject';
import { AdminBanList, type AdminBanRecord } from './admin/bans';
import { banRemainingMs, importLegacyBan, listActiveBans, readBan, readBanClock } from './admin/banAuthority';
import { DonationRankService } from './services/donationRanks';
import { resolvePetLimit } from './services/playerLimits';
import { PluginConfigService } from './services/pluginConfig';
import { PlayerSelectionService, volumeContains } from './services/selection';
import { AutoMineManager, mineVolume } from './services/autoMine';
import { WorldEventsManager, overlayEventPlacementOnChunkModifications, overlayEventPlacementOnModifications } from './services/worldEvents';
import { AUCTION_MAX_ACTIVE, AuctionService, auctionPriceError, parseAuctionPrice, type AuctionResult, type AuctionView } from './services/auction';
import { ClanService, type ClanResult, type ClanView } from './services/clan';
import { BuyerService, type BuyerRecord } from './services/buyer';
import { EconomyService, formatMegacoinAmount, formatMegacoins } from './services/economy';
import { createGameplayEconomy } from './economy/createGameplayEconomy';
import { isPromise } from './economy/currencyPort';
import {
  MAX_SUBSCRIPTION_CAMPAIGN_ID,
  MAX_SUBSCRIPTION_REASON,
  MAX_SUBSCRIPTION_REWARD_AMOUNT,
  MAX_SUBSCRIPTION_WAIT_MS,
} from '../shared/maxSubscriptionBonus';
import type { OneTimeRewardClaimResult } from './economy/oneTimeReward';
import type { SubscriptionBonusAction, SubscriptionBonusResult, SubscriptionBonusStatus } from '../shared/protocol';
import { clientMoneyRequest } from './economy/moneyRequest';
import type { ItemDurability } from './settlements/durability';
import { BlockRewardBarrier } from './settlements/blockRewardBarrier';
import { SettlementService } from './settlements/service';
import { HomeService } from './services/home';
import { FriendsService } from './services/friends';
import { DirectMessageService } from './services/directMessages';
import { TradeService } from './services/trade';
import { NotificationService } from './services/notifications';
import {
  buildRankingSnapshot,
  buildTradeMessage,
  closedMenuMessage,
  createMenuSession,
  menuTitle,
  toMenuClaim,
  type GameMenuSession,
} from './services/gameMenu';
import { FRIENDS_MAX, friendJoinChatText, friendLeaveChatText } from '../shared/friends';
import { DIRECT_MESSAGE_NOT_FRIEND_ERROR, friendsMenuBadgeCount, normalizeDirectMessageText } from '../shared/directMessages';
import { HOME_MAX_DEFAULT, HOME_MISSING_ERROR, resolveHomeLimit } from '../shared/homes';
import { CLAN_CREATE_COST, CLAN_DONATE_CREATE_COST } from '../shared/clans';
import { formatDurationMs, sanitizePlayerNameStyle, type PlayerNameStyle } from '../shared/donationRanks';
import { attemptCoordinateTeleport } from './services/coordinateTeleport';
import { buildDonateMenu } from './services/donateMenuView';
import {
  applyGameMenuAction,
  type MenuActionHost,
  type MenuPlayer,
} from './services/gameMenuActions';
import { RtpService, RtpSessionManager } from './services/rtp';
import { TeleportHistoryService, TeleportService } from './services/teleport';
import { PlayerRules } from './services/playerRules';
import { censorChatText } from './services/chatCensor';
import {
  CHAT_COOLDOWN_MESSAGE,
  TELEPORT_PVP_MESSAGE,
  isTeleportRestrictionMessage,
} from '../shared/playerRules';
import { HologramNetwork, createHologramRecord, toNetworkHologram } from './services/holograms';
import { DuelService, type DuelActor, type DuelRuntime } from './services/duels';
import { MegaZombieService, bossLootStacks } from './services/megaZombie';
import { MEGA_ZOMBIE_ENTITY_ID_PREFIX, resolveMegaZombieSpawn } from '../src/entities/megaZombie';
import {
  DUEL_COUNTDOWN_HOLOGRAM,
  DUEL_COUNTDOWN_HOLOGRAM_SIZE,
  DUEL_HOLOGRAM_RANGE,
  DUEL_TELEPORT_DENIED,
  type DuelPose,
} from '../shared/duels';
import type { NotificationCategory } from '../shared/notifications';
import { ClaimBoundaryNetwork } from './services/claimBoundaries';
import {
  CLAIM_INTERACT_DENIED_MESSAGE,
  canAccessClaims,
  claimsAt,
  interactionProtectionSources,
  migrateClaimStore,
} from './services/claims';
import { ServerGameplay, type GameplayPlayer } from './gameplay';
import { clearMiningLock, shouldKeepMiningLock } from './miningLock';
import {
  formatGameplayKernelTrace,
  movementDuringItemUse,
  petCapacityReachedMessage,
  petLimitReachedMessage,
  playerCanReachHologram,
  resolveMaxTamedPets,
  tameProgressMessage,
  tameSuccessMessage,
} from '../src/gameplay';
import { isBuyerHologramName, playerCanReachBuyer } from '../shared/buyers';
import { FsWorldStore } from './FsWorldStore';
import type { WorldReadyState } from './persistence';
import type { SerializedPersistedPlayer, WorldSnapshot } from '../src/save/types';
import { WORLD_SCHEMA_VERSION } from '../src/save/types';
import { placeholderPlayer } from '../src/save/snapshot';
import { netDebug, serverLog } from './log';
import { logBreakAttempt } from './breakDiagnostics';
import { sessionTokenFingerprint } from '../shared/sessionFingerprint';
import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks';
import {
  classifyRewindFailure,
  presentedAttackPose,
  sameCombatIdentity,
  combatPoseForCommand,
  MAX_PENDING_BOW_ACTIONS,
  MAX_PENDING_BOW_TICKS,
  MAX_PENDING_MELEE_ACTIONS,
  MAX_PENDING_MELEE_TICKS,
  MAX_PVP_REWIND_TICKS,
  recordCombatPose,
  rewindCombatPose,
  type CombatPoseSample,
  type RewoundCombatPose,
} from './combatPoseHistory';
import type { RewoundMobPose } from '../src/entities/mobPoseHistory';

export interface ConnectedSink {
  readonly stateStream?: 1;
  readonly poseCodec?: 1;
  readonly sceneCodec?: 1;
  readonly blockCodec?: 1;
  sendBlock?(row: string): void;
  sendFrame?(data: Uint8Array): void;
  readonly congested?: boolean;
  sendEncoded?(text: string): void;
  send(payload: unknown): void;
}

export interface PendingMeleeAttack {
  readonly heldItemId?: string;
  readonly heldInstanceId?: string;
  readonly action: AttackAction;
  readonly receivedServerTick: number;
  readonly attackerDimension: DimensionId;
  readonly attackerMovementEpoch: number;
  readonly attackerConnectionId: string;
  readonly attackerLifeEpoch: number;
  readonly attackerGamemode: GameMode;
  readonly attackerGamemodeEpoch: number;
  readonly target?:
    | {
      readonly kind: 'player';
      readonly playerId: string;
      readonly requestedRenderTick: number;
      readonly pose: RewoundCombatPose;
      readonly dimension: DimensionId;
      readonly movementEpoch: number;
      readonly connectionId: string;
      readonly lifeEpoch: number;
      readonly gamemode: GameMode;
      readonly gamemodeEpoch: number;
    }
    | {
      readonly kind: 'mob';
      readonly mobId: string;
      readonly requestedRenderTick: number;
      readonly pose: RewoundMobPose;
    };
}

export interface PendingEntityUse {
  readonly action: EntityUseAction;
  readonly receivedServerTick: number;
  readonly target: {
    readonly mobId: string;
    readonly requestedRenderTick?: number;
    readonly pose: RewoundMobPose;
  };
}

export interface PendingBowRelease {
  readonly action: BowReleaseAction;
  readonly receivedServerTick: number;
  readonly validatedRenderTick?: number;
  readonly receiveRewindTicks?: number;
  /** Server-owned draw state at action receipt; covers release between input ticks. */
  readonly receivedBowState?: ReceivedBowReleaseState;
}

export interface ReceivedBowReleaseState {
  readonly selectedSlot: number;
  readonly itemId: string;
  readonly drawTicks: number;
}

const IDLE_INPUT: ClientInputMessage = {
  type: 'input',
  seq: 0,
  forward: 0,
  right: 0,
  jump: false,
  sneak: false,
  sprint: false,
  descend: false,
  flySprint: false,
  yaw: 0,
  pitch: 0,
  selectedSlot: 0,
  use: false,
  mining: false,
};

function skippedCommandFields(queue: PlayerCommandQueue): {
  queueCompacted?: { fromCommandSeq: number; toCommandSeq: number };
  queueSkippedRanges?: { fromCommandSeq: number; toCommandSeq: number }[];
  queueSkippedOverflow?: { fromCommandSeq: number; toCommandSeq: number };
} {
  const skipped = queue.skippedRanges.map((range) => ({
    fromCommandSeq: range.fromCommandSeq,
    toCommandSeq: range.toCommandSeq,
  }));
  const overflow = queue.skippedOverflow
    ? {
      fromCommandSeq: queue.skippedOverflow.fromCommandSeq,
      toCommandSeq: queue.skippedOverflow.toCommandSeq,
    }
    : undefined;
  if (skipped.length === 0 && !overflow) return {};
  return {
    ...(skipped.length === 1 && !overflow ? { queueCompacted: skipped[0] } : {}),
    ...(skipped.length > 0 ? { queueSkippedRanges: skipped } : {}),
    ...(overflow ? { queueSkippedOverflow: overflow } : {}),
  };
}

export class ServerPlayer implements GameplayPlayer {
  connected = true;
  disconnectedAt = 0;
  connectionLost = false;
  afk = false;
  lastActivityAt = 0;
  lastLookYaw = 0;
  lastLookPitch = 0;
  readonly settlementReceipts = new Set<string>();
  readonly rewardedToolReceipts = new Set<string>();
  readonly rewardedToolGrantItems = new Map<string, GoldenToolItemId>();
  rewardedToolOfferActiveMs = 0;
  rewardedToolOfferClockAt = 0;
  pendingRewardedToolOffer?: PendingRewardedToolOffer;
  /** One referral starter-kit receipt per accepted invite. Saved with the inventory. */
  readonly referralKitReceipts = new Set<string>();
  /** Monitored items saved with the referral kit receipt. One record per referral. */
  referralKitGrants: { referralId: string; items: { itemId: string; count: number }[] }[] = [];
  /** Stacks removed from a trade or buyer window that did not fit back into inventory. */
  heldReturns: ItemStack[] = [];
  lastInput: ClientInputMessage = { ...IDLE_INPUT };
  /** Highest received command seq (packet filter). Snapshot uses appliedCommandSeq. */
  lastInputSeq = -1;
  /**
   * Increments on a server-owned hard teleport or respawn relocation.
   * Pre-epoch commands must not be simulated at the destination.
   */
  movementEpoch = 0;
  /** Increments on each respawn so pending attacks never cross a death/respawn boundary. */
  lifeEpoch = 0;
  gamemodeEpoch = 0;
  appliedCommandSeq = -1;
  readonly commandQueue = new PlayerCommandQueue();
  lastActionSeq = -1;
  lastBowReleaseSeq = -1;
  readonly appliedStepsThisLoop: AppliedMovementStep[] = [];
  readonly actionPoseHistory: ActionPoseSample[] = [];
  readonly combatPoseHistory: CombatPoseSample[] = [];
  readonly pendingAttacks: PendingMeleeAttack[] = [];
  lastMeleeFrame?: { command: number; alpha: number };
  readonly pendingBowReleases: PendingBowRelease[] = [];
  readonly pendingEntityUses: PendingEntityUse[] = [];
  readonly bowReleaseCommandStates = new Map<number, ReceivedBowReleaseState>();
  bowReleaseBoundaryThisTick?: ReceivedBowReleaseState;
  appliedCommandBoundaryThisTick = false;
  lastClientSentAt: number | undefined;
  lastServerRecvAt: number | undefined;
  lastServerSimAt: number | undefined;
  lastInputGapMs = 0;
  inputPacketsThisLoop = 0;
  /** Last server physics ticks with the input seq that was actually applied. */
  readonly appliedInputTrace: AppliedInputTick[] = [];
  viewCx = 0;
  viewCz = 0;
  viewRadius = 4;
  knownChunks = new Set<string>();
  sink: ConnectedSink | null = null;
  connectionId = crypto.randomUUID();
  joinCount = 1;
  resumeCount = 0;
  activeSocketCount = 1;
  lastInputConnectionId = '';
  readonly survival: SurvivalSystem;
  readonly combat = new CombatSystem();
  cursor: ItemStack | null = null;
  craftSlots: Array<ItemStack | null> = [null, null, null, null];
  window: InventoryWindow = { kind: 'inventory' };
  ridingCartId?: string;
  restingBed?: BedRestState;
  miningTarget?: { x: number; y: number; z: number; blockId?: BlockId };
  private presentationSwingSeq = 0;
  private presentationHurtSeq = 0;
  emoteId: EmoteId | null = null;
  emoteSeq = 0;
  emoteTicksRemaining = 0;
  /** Last input seq observed when the emote was accepted. Older commands cannot cancel it. */
  emoteArmedSeq = -1;
  miningProgress = 0;
  miningStartCommandSeq?: number;
  bowUseTicks = 0;
  foodUseTicks = 0;
  useStartCommandSeq: number | undefined;
  useSelectedSlot: number | undefined;
  useItemId: string | undefined;
  foodUseBoundaryCommandConfirmed: boolean | undefined;
  bowUseBoundaryCommandConfirmed: boolean | undefined;
  lastUse = false;
  lastSprint = false;
  vehicleForward = 0;
  inventoryDirty = false;
  totemActivated = false;
  pendingSignEdit?: { x: number; y: number; z: number };
  pendingAnnouncement?: { x: number; y: number; z: number };
  deathLootDropped = false;
  /** Last furnace_sync payload sent while this player's furnace GUI is open. */
  furnaceSyncSignature?: string;
  readonly portalChest: PortalChestInventory = createPortalChestInventory();
  /** Cursor and craft-grid changes that are not inventory slots. */
  carryRevision = 0;
  portalChestRevision = 0;
  readonly inventoryRequests = new InventoryRequestLog();
  lastInventoryConflictAt = 0;

  get inventoryRevision(): number {
    return this.inventory.revision + this.carryRevision;
  }
  healthSignature = '';
  effectSignature = '';
  appearance: PlayerAppearance = DEFAULT_PLAYER_APPEARANCE;
  /** Server-owned nick prefix and color. Never taken from chat text. */
  nameStyleProvider?: () => PlayerNameStyle | undefined;
  /** Decorative pet for this world. Null means the player has none. */
  cosmeticPet: CosmeticPetSelection | null = null;
  dimension: DimensionId = 'overworld';
  /** Wall-clock start of a nether portal channel. Absent when the player is not inside one. */
  portalChannelStartedAt?: number;
  portalCountdown: number | null = null;
  /**
   * Interact/use can advertise a newer hotbar slot than the command snapshot
   * captured before the 1–9 key. Keep that slot when the matching command applies.
   */
  actionSelectedSlot?: { commandSeq: number; slot: number };

  constructor(
    readonly id: string,
    readonly sessionToken: string,
    public name: string,
    readonly controller: PlayerController,
    readonly inventory: Inventory,
    public gamemode: GameMode,
    public selectedSlot: number,
    survival?: SurvivalSystem,
    appearance?: PlayerAppearance,
  ) {
    this.survival = survival ?? new SurvivalSystem({ health: 20 });
    this.survival.setDeathProtection(() => {
      if (this.gamemode !== 'survival') return false;
      if (!consumeOffhandTotem(this.inventory)) return false;
      this.inventoryDirty = true;
      this.totemActivated = true;
      return true;
    });
    this.appearance = appearance ?? DEFAULT_PLAYER_APPEARANCE;
    this.survival.addDamageListener((result) => {
      if (result.fullHurt) this.presentHurt();
      if (result.armorWorn) this.inventoryDirty = true;
      if (this.survival.dead) this.restingBed = undefined;
    });
  }

  get health(): number {
    return this.survival.health;
  }

  /** Called only by authoritative gameplay outcomes; independent of actionSeq. */
  presentSwing(): void {
    if (this.connected && !this.survival.dead) this.presentationSwingSeq += 1;
  }

  /** Called from SurvivalSystem on authoritative fullHurt, including the killing blow. */
  presentHurt(): void {
    if (this.connected) this.presentationHurtSeq += 1;
  }

  currentHurtSeq(): number {
    return this.presentationHurtSeq;
  }

  presentation(): PlayerPresentationState {
    const alive = this.connected && !this.survival.dead;
    const heldStack = this.inventory.getSlot(this.selectedSlot);
    const heldItemId = heldStack?.itemId ?? null;
    const target = this.miningTarget;
    return {
      mining: alive && target?.blockId !== undefined && this.miningProgress < 1
        ? { ...target, blockId: target.blockId, progress: Math.max(0, this.miningProgress) }
        : null,
      heldItemId,
      ...(getItemEnchantment(heldStack) ? { heldEnchanted: true } : {}),
      offhandItemId: this.inventory.offhand?.itemId ?? null,
      bowCharge: alive && heldItemId === ItemId.Bow && this.bowUseTicks > 0
        ? this.combat.bowCharge(this.bowUseTicks).power : 0,
      foodUseProgress: alive && heldItemId && tryGetItemDefinition(heldItemId)?.kind === 'food'
        ? Math.min(1, Math.max(0, this.foodUseTicks / 32)) : 0,
      swordBlocking: alive && this.combat.swordBlocking,
      bedRest: alive ? this.restingBed ?? null : null,
      swingSeq: this.presentationSwingSeq,
      armor: equippedArmorFromInventory(this.inventory),
      hurtSeq: this.presentationHurtSeq,
      emote: alive ? this.emoteId : null,
      emoteSeq: this.emoteSeq,
    };
  }

  snapshot(): PlayerSnapshot {
    const position = this.controller.position;
    const velocity = this.controller.velocity;
    const nameStyle = sanitizePlayerNameStyle(this.nameStyleProvider?.());
    const presentation = this.presentation();
    return {
      id: this.id,
      name: this.name,
      x: position.x,
      y: position.y,
      z: position.z,
      yaw: this.controller.yaw,
      pitch: this.controller.pitch,
      vx: velocity.x,
      vy: velocity.y,
      vz: velocity.z,
      health: this.survival.health,
      gamemode: this.gamemode,
      sneaking: this.controller.sneaking,
      sprinting: this.controller.sprinting,
      onGround: this.controller.onGround,
      selectedSlot: this.selectedSlot,
      presentation,
      equipment: presentation.armor,
      invisible: this.survival.invisible,
      onFire: this.survival.isOnFire,
      hunger: this.survival.hunger,
      armor: getArmorPoints(this.inventory),
      ridingEntityId: this.ridingCartId,
      dead: this.survival.dead,
      dimension: this.dimension,
      ...(this.portalCountdown !== null ? { portalCountdown: this.portalCountdown } : {}),
      ...(nameStyle ? { nameStyle } : {}),
      inputSeq: this.appliedCommandSeq >= 0 ? this.appliedCommandSeq : this.lastInputSeq,
      ackCommandSeq: this.appliedCommandSeq >= 0 ? this.appliedCommandSeq : this.lastInputSeq,
      flying: this.controller.isFlying,
      meleeKnockback: this.controller.inMeleeKnockback,
      meleeKnockbackSeq: this.controller.meleeKnockbackSeq,
      movementEpoch: this.movementEpoch,
      ...(this.afk ? { afk: true } : {}),
      ...(this.connectionLost ? { connectionLost: true } : {}),
      appliedTicks: this.appliedInputTrace.slice(),
      appliedSteps: this.appliedStepsThisLoop.slice(),
      ...skippedCommandFields(this.commandQueue),
      session: {
        tokenFp: sessionTokenFingerprint(this.sessionToken),
        connectionId: this.connectionId,
        joinCount: this.joinCount,
        resumeCount: this.resumeCount,
        activeSockets: this.activeSocketCount,
        lastInputConn: this.lastInputConnectionId || this.connectionId,
        inputGapMs: this.lastServerRecvAt !== undefined
          ? Math.round(performance.now() - this.lastServerRecvAt)
          : undefined,
        inputPackets: this.inputPacketsThisLoop,
        commandQueue: this.commandQueue.length,
        pendingMelee: this.pendingAttacks.length,
        commandQueueOverload: this.commandQueue.overloadRejects,
        commandQueueCompacted: this.commandQueue.compactedCommands,
        lastInputSeq: this.lastInputSeq,
        appliedCommandSeq: this.appliedCommandSeq,
      },
      ...(this.lastServerRecvAt !== undefined || this.lastClientSentAt !== undefined ? {
        netTiming: {
          ...(this.lastClientSentAt !== undefined ? { clientSentAt: this.lastClientSentAt } : {}),
          ...(this.lastServerRecvAt !== undefined ? { serverRecvAt: this.lastServerRecvAt } : {}),
          ...(this.lastServerSimAt !== undefined ? { serverSimAt: this.lastServerSimAt } : {}),
          serverSentAt: performance.now(),
        },
      } : {}),
    };
  }

  recordAppliedInput(tick: number, applied: {
    readonly seq: number;
    readonly forward: number;
    readonly right: number;
    readonly jump: boolean;
    readonly sneak: boolean;
    readonly descend: boolean;
    readonly flySprint: boolean;
  }): void {
    this.appliedInputTrace.push({
      tick,
      seq: applied.seq,
      forward: applied.forward,
      right: applied.right,
      jump: applied.jump,
      sneak: applied.sneak,
      descend: applied.descend,
      flySprint: applied.flySprint,
      y: this.controller.position.y,
      vy: this.controller.velocity.y,
      flying: this.controller.isFlying,
      onGround: this.controller.onGround,
    });
    const extra = this.appliedInputTrace.length - 8;
    if (extra > 0) this.appliedInputTrace.splice(0, extra);
  }

  remoteInfo(): RemotePlayerInfo {
    const snap = this.snapshot();
    return {
      id: snap.id,
      name: snap.name,
      gamemode: snap.gamemode,
      x: snap.x,
      y: snap.y,
      z: snap.z,
      yaw: snap.yaw,
      pitch: snap.pitch,
      presentation: snap.presentation,
      equipment: snap.equipment,
      appearance: toNetworkAppearance(this.appearance),
      health: snap.health,
      ...(snap.invisible ? { invisible: true } : {}),
      ...(snap.nameStyle ? { nameStyle: snap.nameStyle } : {}),
      onFire: snap.onFire === true,
      ...(snap.dead ? { dead: true } : {}),
      afk: this.afk === true,
      connectionLost: this.connectionLost === true,
    };
  }

  commandSender(): CommandSender {
    return {
      kind: 'player',
      playerId: this.id,
      name: this.name,
      gamemode: this.gamemode,
    };
  }
}

function commandFromInput(input: ClientInputMessage): PlayerCommand {
  return {
    commandSeq: input.seq,
    clientTick: input.clientTick ?? input.seq,
    forward: input.forward,
    right: input.right,
    jump: input.jump,
    ...(input.manualJump !== undefined ? { manualJump: input.manualJump } : {}),
    sneak: input.sneak,
    sprint: input.sprint,
    descend: input.descend,
    flySprint: input.flySprint,
    yaw: input.yaw,
    pitch: input.pitch,
    selectedSlot: input.selectedSlot,
    ...(input.mining === true ? { mining: true } : {}),
    ...(input.use === true ? { use: true } : {}),
    ...(input.vehicleForward !== undefined ? { vehicleForward: input.vehicleForward } : {}),
  };
}

function inputFromCommand(command: PlayerCommand): ClientInputMessage {
  return {
    type: 'input',
    seq: command.commandSeq,
    clientTick: command.clientTick,
    forward: command.forward,
    right: command.right,
    jump: command.jump,
    ...(command.manualJump !== undefined ? { manualJump: command.manualJump } : {}),
    sneak: command.sneak,
    sprint: command.sprint,
    descend: command.descend,
    flySprint: command.flySprint,
    yaw: command.yaw,
    pitch: command.pitch,
    selectedSlot: command.selectedSlot,
    ...(command.mining === true ? { mining: true } : {}),
    ...(command.use === true ? { use: true } : {}),
    ...(command.vehicleForward !== undefined ? { vehicleForward: command.vehicleForward } : {}),
  };
}

export interface WorldInstanceOptions {
  /** Tests inject a fake. Production builds one from `config.database`. */
  readonly database?: Database;
  /** Tests inject the referral store. Production uses PostgreSQL when it is enabled. */
  readonly referralRepository?: ReferralRepository;
  readonly nowMs?: () => number;
  /** Tests inject a monotonic clock for temporary-ban cache deadlines. */
  readonly nowMonotonicMs?: () => number;
  /** Tests inject a deterministic RNG for golden-tool offers. */
  readonly random?: () => number;
}

export class WorldInstance {
  readyState: WorldReadyState = 'UNINITIALIZED';
  /**
   * True only after `loadOrCreateWorld` finishes a canonical load or a new-world create.
   * Constructor state, the world lock, and a started database are not enough.
   * `stop()` must not write snapshots while this is false.
   */
  private canonicalWorldLoaded = false;
  readonly world: VoxelWorld;
  readonly netherWorld: VoxelWorld;
  readonly events = new EventBus();
  readonly commands = new CommandRegistry();
  readonly plugins = new PluginManager(this.events, this.commands);
  readonly pluginStore: JsonFileStore;
  readonly announcements: AnnouncementLibrary;
  readonly permissions: PermissionService;
  readonly donation: DonationRankService;
  readonly referral: ReferralService;
  private readonly inventoryEditLocks = new Set<string>();
  readonly teleports: TeleportService;
  readonly playerRules = new PlayerRules();
  readonly teleportHistory: TeleportHistoryService;
  readonly pluginConfig: PluginConfigService;
  readonly rtp: RtpService;
  readonly rtpSessions: RtpSessionManager;
  readonly autoMine: AutoMineManager;
  readonly worldEvents: WorldEventsManager;
  readonly economy: EconomyService;
  /** Currency port. Same object as `economy` in legacy_json mode. */
  readonly money: import('./economy/currencyPort').CurrencyPort;
  readonly auction: AuctionService;
  readonly clan: ClanService;
  readonly clanPlaytime: ActivePlaytimeTracker;
  private readonly clanExplore = new Map<string, { x: number; z: number; epoch: number; chunk: string }>();
  private readonly clanPlayAttr = new Map<string, { clanId?: string; dayKey: string; weekKey: string }>();
  private readonly clanPlayRemainderMs = new Map<string, number>();
  private lastClanPlayFlushAt = 0;
  readonly buyer: BuyerService;
  readonly homes: HomeService;
  readonly friends: FriendsService;
  readonly directMessages: DirectMessageService;
  readonly trade: TradeService;
  readonly notifications: NotificationService;
  readonly holograms: HologramNetwork;
  readonly duels: DuelService;
  readonly megaZombie: MegaZombieService;
  readonly claimBoundaries: ClaimBoundaryNetwork;
  readonly selection = new PlayerSelectionService();
  private readonly menuSessions = new Map<string, GameMenuSession>();
  private readonly menuReturn = new Map<string, GameMenuScreenKind>();
  readonly players = new Map<string, ServerPlayer>();
  readonly tokens = new Map<string, string>();
  private readonly playerJoinLease = new Map<string, number>();
  private nextPlayerJoinLease = 1;
  private lastEventChestBarKey = '';
  /** Joins that still need a free online slot and have not published yet. */
  private pendingJoinSlots = 0;
  /** Rejoins that started while this player was already connected. */
  private readonly replacementInflight = new Map<string, number>();
  /**
   * One online seat kept after that player disconnected during a rejoin.
   * It is not a second counter of players: publish consumes it, or the last
   * rejoin releases it.
   */
  private readonly reconnectReservations = new Map<string, number>();
  /**
   * Optional pause immediately before a join is published.
   * Production leaves this unset. Tests use it to overlap two resumes.
   */
  beforeJoinPublish?: () => Promise<void>;
  /**
   * One-shot refusal applied after the join gate and before welcome.
   * Production leaves this unset. Tests use it to stop publication after a
   * committed identity link.
   */
  publishRefusal?: { error: string; code?: string };
  /** Player ids whose provider link is committed or whose commit outcome is unknown. */
  private readonly retainedIdentityPlayers = new Set<string>();
  readonly gameplay: ServerGameplay;
  readonly netherGameplay: ServerGameplay;
  readonly database: Database;
  readonly autoclicker: AutoclickerTracker;
  readonly autoclickerEnforcement: AutoclickerEnforcementPolicy;
  readonly autoclickerDiagnostics = new AutoclickerDiagnosticStore();
  readonly autoclickerIntervalTrace: AutoclickerIntervalTraceStore;
  private readonly autoclickerTraceConnection = new Map<string, string>();
  private readonly autoclickerLogAt = new Map<string, { at: number; reason: string }>();
  readonly adminIdentity: AdminIdentityPolicy;
  private readonly adminInspection: AdminInspectionService;
  private worldLock?: WorldDirectoryLock;
  tickNumber = 0;
  spawn: [number, number, number];
  lastTickMs = 0;
  maxTickMs = 0;
  private dirty = false;
  private readonly identityIncidents = new IdentityIncidentLog();
  private readonly adminBans = new AdminBanList();
  private adminBansLoaded = false;
  /** PostgreSQL bans are loaded. JSON mode does not use this gate. */
  private adminBansReady = false;
  /** Newest applied observation time per canonical player id. Older reads are ignored. */
  private banStamp = new Map<string, number>();
  private banFloor = 0;
  private banInflight = new Map<string, number>();
  private banUnsynced = new Set<string>();
  private temporaryBans!: TemporaryBanService;
  private readonly enforcementInflight = new Set<string>();
  private readonly enforcementClosed = new Set<string>();
  private readonly autoBanEvidence = new Map<string, Record<string, unknown>>();
  private readonly pendingAutoBans = new Map<string, {
    connectionId: string;
    episodeKey: string;
    evidence: HighConfidenceEvidence;
    caseId: string;
  }>();
  private banRetryBusy = false;
  private adminRecheckBusy = false;
  private adminRecheckAt = 0;
  private identityLogLoaded = false;
  /** A failed incident write stays pending until the next allowed checkpoint. */
  private identityPersistPending = false;
  /** One referral kit delivery at a time for a player. The next claim waits for the save. */
  private readonly kitClaimFlights = new Map<string, Promise<unknown>>();
  private unresolvedIdentitySources = 0;
  private readonly resources = new ResourceLedger();
  private resourceLogLoaded = false;
  private resourcePersistPending = false;
  private readonly worldStore: FsWorldStore;
  private storedPlayers: Record<string, SerializedPersistedPlayer> = {};
  private cosmeticEnsureTicks = 0;
  private createdAt = Date.now();
  nowMs: () => number = () => Date.now();
  nowMonotonicMs: () => number = () => performance.now();
  private random: () => number = () => Math.random();
  closePlayerConnection?: (playerId: string, connectionId: string) => void;
  private loadedWorldgenVersion?: number;
  private readonly generatedChunks = new Set<string>();
  private readonly netherGeneratedChunks = new Set<string>();
  private portalSweeping = false;
  private persistTimer: ReturnType<typeof setInterval> | undefined;
  private banRetryTimer: ReturnType<typeof setInterval> | undefined;
  private saveGeneration = 0;
  private saveQueue: Promise<void> = Promise.resolve();
  private settlements?: SettlementService;
  private rewardBarrier?: BlockRewardBarrier<{
    playerId: string;
    blockId: number;
    placed: boolean;
    rewardEventId?: string;
  }>;
  private tickTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly dt: number;
  private tickAccumulator = 0;
  private lastTickWall = 0;
  private nextTickSlotAt = 0;
  private snapshotsGenerated = 0;
  private snapshotsSent = 0;
  private tpsWindowStart = 0;
  private tpsWindowTicks = 0;
  lastMeasuredTps = 0;
  lastMeasuredSnapGen = 0;
  lastMeasuredSnapSent = 0;
  lastPhysicsTicksThisLoop = 0;
  lastLoopElapsedMs = 0;
  lastLoopAccumulatorMs = 0;
  lastLoopLatenessMs = 0;
  lastCallbackMs = 0;
  lastChunkSends = 0;
  lastChunkGens = 0;
  lastEldMean = 0;
  lastEldP95 = 0;
  lastEldP99 = 0;
  lastEldMax = 0;
  droppedTicksTotal = 0;
  private eventLoopDelay?: IntervalHistogram;
  private lastTickMetrics: { blockChanges: number; entities: number; maxTickMs: number } = {
    blockChanges: 0,
    entities: 0,
    maxTickMs: 0,
  };
  private worldView: WorldView;
  private readonly debugTickOrder = process.env.FC_DEBUG_TICK === '1';
  /** DEV-only slow-tick wall log. Not a production profiler. */
  private readonly debugTickMs = process.env.FC_DEBUG_TICK_MS === '1';
  private readonly debugSnap = process.env.FC_DEBUG_SNAP === '1';
  private readonly kernelTrace: string[] = [];
  /** Lit edges since the previous flush. Not a per-tick furnace snapshot. */
  private pendingFurnaceLit: Array<{ x: number; y: number; z: number; burning: boolean; dimension: DimensionId }> = [];

  constructor(readonly config: ServerConfig, options?: WorldInstanceOptions) {
    this.database = options?.database ?? createDatabase(config);
    const autoclickerDeploymentId = config.database.enabled
      ? config.database.deploymentId
      : (this.database.deploymentId ?? 'memory');
    this.autoclicker = new AutoclickerTracker(
      new AutoclickerStore(this.database, autoclickerDeploymentId, config.serverMode, config.worldId),
    );
    assertAutoclickerEnforcementConfig(config.autoclickerEnforcement);
    this.autoclickerEnforcement = new AutoclickerEnforcementPolicy(config.autoclickerEnforcement);
    this.autoclickerIntervalTrace = new AutoclickerIntervalTraceStore(config.autoclickerIntervalTrace);
    this.temporaryBans = new TemporaryBanService(this.database, autoclickerDeploymentId);
    if (options?.nowMs) this.nowMs = options.nowMs;
    if (options?.nowMonotonicMs) this.nowMonotonicMs = options.nowMonotonicMs;
    if (options?.random) this.random = options.random;
    this.adminIdentity = new AdminIdentityPolicy(config.adminIdentity);
    this.adminInspection = new AdminInspectionService(this.adminIdentity, {
      worldId: config.worldId,
      findOnline: (playerId) => {
        const player = this.players.get(playerId);
        if (!player?.connected) return undefined;
        const position = player.controller.position;
        const window = player.window;
        const container = this.containerRevisionFor(player);
        return {
          id: player.id,
          name: player.name,
          gamemode: player.gamemode,
          x: position.x,
          y: position.y,
          z: position.z,
          health: player.survival.health,
          inventory: player.inventory.serialize(),
          inventoryRevision: player.inventoryRevision,
          ...(container !== undefined ? { containerKind: window.kind, containerRevision: container } : {}),
        };
      },
      findStored: (playerId) => {
        const stored = this.storedPlayers[playerId];
        if (!stored) return undefined;
        const gamemode = stored.gamemode === 'creative' ? 'creative' : 'survival';
        let inventory;
        try {
          inventory = stored.inventory
            ? Inventory.deserialize(stored.inventory).serialize()
            : new Inventory().serialize();
        } catch {
          inventory = new Inventory().serialize();
        }
        return { id: stored.id, name: stored.name, gamemode, inventory };
      },
      balance: (playerId) => this.money.getBalance(playerId),
    });
    this.worldStore = new FsWorldStore(config.dataDir);
    this.announcements = new AnnouncementLibrary(
      this.worldStore.directoryFor(config.worldId),
      (line) => serverLog(line),
    );
    this.world = new VoxelWorld(config.worldSeed);
    this.world.indexLightColumns = true;
    this.world.onFurnaceLitChanged = (change) => {
      this.pendingFurnaceLit.push({ ...change, dimension: 'overworld' });
    };
    this.gameplay = new ServerGameplay(this.world, this.events, (player) => {
      this.flushHealth(player as ServerPlayer);
    }, () => this.spawn, (x, y, z) => {
      for (const player of this.players.values()) {
        const target = player.miningTarget;
        if (target?.x === x && target.y === y && target.z === z) this.abortMining(player);
      }
    }, {
      maxTamedPets: resolveMaxTamedPets(config.maxPlayers),
    });
    this.gameplay.serverMode = config.serverMode;
    if (!options?.random) this.random = () => this.gameplay.random();
    this.gameplay.onPersistentStateChanged = () => { this.dirty = true; };
    this.gameplay.onAcceptedBlockDrop = (itemId, count, sourceId) => {
      this.resources.noteMine(itemId, count, sourceId);
    };
    this.gameplay.onInventoryItemAccepted = (playerId, itemId, count, sourceId) => {
      this.clan.noteQuestEvent({ eventId: sourceId, playerId, metric: 'resource_items_acquired', itemId, amount: count });
    };
    this.gameplay.onProducedResource = (itemId, count) => this.resources.noteReward(itemId, count);
    this.gameplay.onCraftedResource = (commit) => this.resources.noteCraft(commit);
    this.gameplay.onCreativeResource = (previous, next) => this.resources.noteCreative(previous, next);
    this.world.onFurnaceCompleted = (inputItemId, outputItemId, outputCount) => {
      this.resources.noteSmelt(inputItemId, outputItemId, outputCount);
    };
    this.gameplay.listPlayers = () => {
      const players: ServerPlayer[] = [];
      for (const player of this.players.values()) {
        if (player.connected && player.dimension !== 'nether') players.push(player);
      }
      return players;
    };
    this.netherWorld = new VoxelWorld(config.worldSeed, 'nether');
    this.netherWorld.indexLightColumns = true;
    this.netherWorld.onFurnaceLitChanged = (change) => {
      this.pendingFurnaceLit.push({ ...change, dimension: 'nether' });
    };
    this.netherGameplay = new ServerGameplay(this.netherWorld, this.events, (player) => {
      this.flushHealth(player as ServerPlayer);
    }, () => this.spawn, (x, y, z) => {
      for (const player of this.players.values()) {
        if (player.dimension !== 'nether') continue;
        const target = player.miningTarget;
        if (target?.x === x && target.y === y && target.z === z) this.abortMining(player);
      }
    }, {
      maxTamedPets: resolveMaxTamedPets(config.maxPlayers),
      spawnProfile: 'nether',
    });
    this.netherGameplay.serverMode = config.serverMode;
    this.netherGameplay.onPersistentStateChanged = () => { this.dirty = true; };
    this.netherGameplay.onAcceptedBlockDrop = (itemId, count, sourceId) => {
      this.resources.noteMine(itemId, count, sourceId);
    };
    this.netherGameplay.onInventoryItemAccepted = (playerId, itemId, count, sourceId) => {
      this.clan.noteQuestEvent({ eventId: sourceId, playerId, metric: 'resource_items_acquired', itemId, amount: count });
    };
    this.netherGameplay.onProducedResource = (itemId, count) => this.resources.noteReward(itemId, count);
    this.netherGameplay.onCraftedResource = (commit) => this.resources.noteCraft(commit);
    this.netherGameplay.onCreativeResource = (previous, next) => this.resources.noteCreative(previous, next);
    this.netherGameplay.listPlayers = () => {
      const players: ServerPlayer[] = [];
      for (const player of this.players.values()) {
        if (player.connected && player.dimension === 'nether') players.push(player);
      }
      return players;
    };
    this.watchPortals(this.world);
    this.watchPortals(this.netherWorld);
    this.spawn = [0.5, 70, 0.5];
    this.dt = 1 / config.tickRate;
    this.worldView = this.createWorldView();
    this.pluginStore = new JsonFileStore(join(this.worldStore.directoryFor(config.worldId), 'plugin-data'));
    this.economy = new EconomyService(this.pluginStore);
    this.money = createGameplayEconomy(config, this.database, this.pluginStore, this.economy);
    this.auction = new AuctionService(this.pluginStore, this.money);
    this.clan = new ClanService(this.pluginStore, this.money);
    this.clan.configureProgression({ pvpAllowed: pvpAllowed(config.serverMode) });
    this.clanPlaytime = new ActivePlaytimeTracker();
    this.homes = new HomeService(this.pluginStore);
    this.friends = new FriendsService(this.pluginStore);
    this.directMessages = new DirectMessageService(this.pluginStore, (a, b) => this.friends.isFriend(a, b));
    this.trade = new TradeService(this.money);
    this.notifications = new NotificationService(this.pluginStore);
    const notifyUnread = (playerId: string, category: 'friends' | 'clans' | 'auction' | 'trade') => {
      this.notifyUnread(playerId, category);
    };
    this.auction.setRuntime({
      notifyUnread,
      retainStack: (playerId, stack) => this.retainHeldReturn(playerId, stack),
    });
    this.clan.setRuntime({
      onlinePlayers: () => this.connectedPlayers().map((player) => ({ id: player.id, name: player.name })),
      isOnline: (playerId) => this.players.get(playerId)?.connected === true,
      displayName: (playerId) => {
        const live = this.players.get(playerId);
        if (live) return live.name;
        const stored = this.storedPlayers[playerId];
        if (stored) return stored.name;
        return this.money.displayName(playerId);
      },
      sendMessage: (playerId, text, extra) => {
        const target = this.players.get(playerId);
        if (!target?.connected) return;
        this.sendTo(target, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
          ...(extra?.channel ? { channel: extra.channel } : {}),
          ...(extra?.style ? { style: extra.style } : {}),
        });
      },
      acceptPlayerChat: (playerId) => {
        const now = Date.now();
        if (this.playerRules.chatBlocked(playerId, now)) return CHAT_COOLDOWN_MESSAGE;
        this.playerRules.acceptChat(playerId, now);
        return undefined;
      },
      lookupPlayer: (idOrName) => this.findPlayerIdentity(idOrName),
      friendRelation: (viewerId, targetId) => this.friends.relation(viewerId, targetId),
      requestFriend: (fromId, targetId) => this.friends.request(fromId, targetId),
      cancelFriendRequest: (fromId, targetId) => this.friends.cancelOutgoing(fromId, targetId),
      notifyUnread,
      playerPosition: (playerId) => {
        const live = this.players.get(playerId);
        if (!live) return undefined;
        const pos = live.controller.position;
        return { x: pos.x, y: pos.y, z: pos.z };
      },
      playerDimension: (playerId) => this.players.get(playerId)?.dimension ?? 'overworld',
      worldId: () => this.worldId,
      getBlock: (x, y, z) => this.world.getBlock(x, y, z),
      setBlock: (x, y, z, blockId) => this.worldView.setBlock(x, y, z, blockId),
      getBlockIn: (dimension, x, y, z) => this.worldForDimension(dimension).getBlock(x, y, z),
      setBlockIn: (dimension, x, y, z, blockId) => this.setBlockInDimension(dimension, x, y, z, blockId),
      loadClaims: () => this.loadClaimStore(),
      saveClaims: (store) => this.saveClaimStore(store),
      extraClaims: () => {
        const claim = this.worldEvents.systemClaim();
        return claim ? [claim] : [];
      },
      teleportNow: (playerId, dest) => {
        const dimension = dest.dimension ?? 'overworld';
        const safe = this.clanBaseArrival(dimension, dest);
        if (!safe) return { ok: false, error: 'Не удалось найти безопасное место у базы клана.' };
        return this.teleports.now(playerId, {
          x: safe.x,
          y: safe.y,
          z: safe.z,
          dimension,
        }, 'clan', { silent: true });
      },
      showClaim: (playerId, claim) => this.claimBoundaries.show(playerId, claim),
    });
    this.friends.setRuntime({
      isOnline: (playerId) => this.players.get(playerId)?.connected === true,
      displayName: (playerId) => this.money.displayName(playerId) === playerId.slice(0, 8)
        ? (this.players.get(playerId)?.name ?? this.storedPlayers[playerId]?.name ?? playerId.slice(0, 8))
        : this.money.displayName(playerId),
      lookupPlayer: (idOrName) => this.findPlayerIdentity(idOrName),
      sendMessage: (playerId, text) => {
        const target = this.players.get(playerId);
        if (!target?.connected) return;
        this.sendTo(target, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
        });
      },
      notifyUnread,
    });
    this.trade.setRuntime({
      isOnline: (playerId) => this.players.get(playerId)?.connected === true,
      displayName: (playerId) => this.players.get(playerId)?.name
        ?? this.storedPlayers[playerId]?.name
        ?? this.money.displayName(playerId),
      lookupPlayer: (idOrName) => this.findPlayerIdentity(idOrName),
      inventory: (playerId) => this.players.get(playerId)?.inventory,
      balance: (playerId) => this.money.getBalance(playerId),
      sendMessage: (playerId, text) => {
        const target = this.players.get(playerId);
        if (!target?.connected) return;
        this.sendTo(target, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
        });
      },
      notifyUnread,
      retainStack: (playerId, stack) => this.retainHeldReturn(playerId, stack),
    });
    this.gameplay.loadRegularClaimVolumes = () => {
      const store = migrateClaimStore(this.pluginStore.load('claims/claims', { claims: [] }), this.worldId);
      return store.claims
        .filter((claim) => !claim.anchor && claim.worldId === this.worldId)
        .map((claim) => claim.volume);
    };
    this.netherGameplay.loadRegularClaimVolumes = () => {
      const store = migrateClaimStore(this.pluginStore.load('claims/claims', { claims: [] }), this.worldId);
      const netherId = dimensionWorldId(this.worldId, 'nether');
      return store.claims
        .filter((claim) => !claim.anchor && claim.worldId === netherId)
        .map((claim) => claim.volume);
    };
    this.permissions = new PermissionService(this.pluginStore, config.operators);
    this.donation = new DonationRankService(this.pluginStore, (idOrName) => this.permissions.keyFor(idOrName));
    this.permissions.setExtraNodes((key) => this.donation.permissionNodes(key));
    this.referral = this.createReferralService(options?.referralRepository);
    this.donation.setReferralRank((playerId, now) => this.referral.rankView(playerId, now));
    this.donation.setPaidRankListener((playerId) => {
      void this.referral.reconcilePaid(playerId);
    });
    this.bindReferralActivity();
    this.bindClanProgression();
    this.bindAnnouncementBoards();
    this.clan.setCreateCost((playerId) => (
      this.donation.effectiveRank(playerId) === 'default' ? CLAN_CREATE_COST : CLAN_DONATE_CREATE_COST
    ));
    this.teleportHistory = new TeleportHistoryService();
    this.teleportHistory.bindDeathStore(
      () => this.pluginStore.load('back/deaths', { deaths: {} }),
      (value) => { this.pluginStore.save('back/deaths', value); this.dirty = true; },
    );
    this.teleports = new TeleportService(config.worldId, this.teleportHistory, (playerId) => {
      const player = this.players.get(playerId);
      if (!player) return undefined;
      return {
        id: player.id,
        position: () => ({
          x: player.controller.position.x,
          y: player.controller.position.y,
          z: player.controller.position.z,
          yaw: player.controller.yaw,
          pitch: player.controller.pitch,
        }),
        teleport: (x, y, z, look) => {
          if (look?.dimension && look.dimension !== player.dimension) {
            return this.enterDimension(player, look.dimension, x, y, z, look);
          }
          return this.hardRelocatePlayer(player, x, y, z, look);
        },
        sendMessage: (text) => {
          this.sendPlayerNotice(player, text, 'system');
        },
      };
    }, {
      block: (playerId, _reason, now) => this.playerRules.teleportBlockReason(playerId, now),
      begin: (playerId) => this.playerRules.beginTeleport(playerId),
      finish: (playerId) => this.playerRules.finishTeleport(playerId),
      commit: (playerId, reason, now) => this.playerRules.acceptTeleport(playerId, reason, now),
    });
    this.teleports.attach(this.events);
    this.teleports.setLocationWorldId((playerId) => dimensionWorldId(
      this.worldId,
      this.players.get(playerId)?.dimension ?? 'overworld',
    ));
    this.pluginConfig = new PluginConfigService(this.pluginStore);
    this.rtp = new RtpService(this.world, this.netherWorld);
    this.rtpSessions = new RtpSessionManager(this.rtp, (playerId) => this.players.get(playerId)?.dimension ?? 'overworld');
    this.autoMine = new AutoMineManager({
      world: this.world,
      worldId: () => this.worldId,
      worldFor: (storedWorldId) => this.worldForDimension(dimensionFromStoredWorldId(storedWorldId)),
      now: () => Date.now(),
      random: () => Math.random(),
      loadStore: () => this.pluginStore.load('automine/automines', { mines: [] }),
      saveStore: (store) => this.pluginStore.save('automine/automines', store),
      loadOriginals: (name) => this.pluginStore.load(`automine/originals/${name}`, undefined),
      saveOriginals: (name, blocks) => this.pluginStore.save(`automine/originals/${name}`, { blocks }),
      players: () => this.connectedPlayers().map((player) => ({
        id: player.id,
        position: () => ({
          x: player.controller.position.x,
          y: player.controller.position.y,
          z: player.controller.position.z,
        }),
        snapshot: () => ({ yaw: player.controller.yaw, pitch: player.controller.pitch }),
        dimension: () => player.dimension,
      })),
      teleport: (playerId, dest) => this.teleports.now(playerId, {
        x: dest.x,
        y: dest.y,
        z: dest.z,
        yaw: dest.yaw,
        pitch: dest.pitch,
        dimension: dimensionFromStoredWorldId(dest.worldId),
      }, 'automine', { silent: true }),
      send: (playerId, text) => {
        const player = this.players.get(playerId);
        if (!player) return;
        this.sendTo(player, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
        });
      },
      notifyAdmins: (text) => {
        serverLog(`plugin automine ${text}`);
        for (const player of this.connectedPlayers()) {
          if (!this.permissions.has(player.id, 'automine.manage') && !this.permissions.isOperator(player.id)) {
            continue;
          }
          this.sendTo(player, {
            type: 'chat',
            from: 'server',
            playerId: 'server',
            text,
            kind: 'system',
          });
        }
      },
      log: (message) => serverLog(`plugin automine ${message}`),
      onBlocksWritten: (cells) => this.money.clearPlacedCells(cells),
    });
    this.worldEvents = new WorldEventsManager({
      world: this.world,
      worldId: () => this.worldId,
      now: () => Date.now(),
      random: () => Math.random(),
      spawn: () => this.spawn,
      loadStore: () => this.pluginStore.load('world-events/state', {}),
      saveStore: (store) => this.pluginStore.save('world-events/state', store),
      createValidationContext: () => {
        const before = this.pluginStore.readCount;
        const claims = this.loadClaimStore().claims
          .filter((claim) => claim.worldId === this.worldId)
          .map((claim) => claim.volume);
        const store = this.pluginStore.load<{ portals?: Array<{ worldId?: string; volume?: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } }> }>(
          'rtpportal/portals',
          { portals: [] },
        );
        const specialVolumes = (store.portals ?? [])
          .filter((portal) => portal.worldId === this.worldId && portal.volume)
          .map((portal) => portal.volume!);
        const autoMineVolumes = this.autoMine.list()
          .filter((mine) => mine.worldId === this.worldId)
          .map((mine) => mineVolume(mine));
        return {
          storeReads: this.pluginStore.readCount - before,
          claimVolumes: claims,
          autoMineVolumes,
          specialVolumes,
          homes: this.homes.all(),
          players: this.connectedPlayers().map((player) => ({
            x: player.controller.position.x,
            y: player.controller.position.y,
            z: player.controller.position.z,
          })),
        };
      },
      persistWorld: () => { void this.save(); },
      homes: () => this.homes.all(),
      players: () => this.connectedPlayers().map((player) => ({
        x: player.controller.position.x,
        y: player.controller.position.y,
        z: player.controller.position.z,
      })),
      flush: () => this.flushBlockChanges(),
      markDirty: () => { this.dirty = true; },
      closeChestWindow: (x, y, z) => {
        for (const player of this.players.values()) {
          if (player.window.kind === 'chest' && player.window.x === x && player.window.y === y && player.window.z === z) {
            player.window = { kind: 'inventory' };
            player.inventoryDirty = true;
            this.flushPlayerInventory(player);
          }
        }
      },
      broadcast: (text) => this.broadcastChat('system', 'server', text),
      send: (playerId, text) => {
        const player = this.players.get(playerId);
        if (!player) return;
        this.sendTo(player, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
        });
      },
      log: (message) => serverLog(`plugin world-events ${message}`),
      noteResourceStacks: (stacks, sourceId) => this.noteMonitoredStacks(stacks, sourceId, false),
      noteResourceRemoval: (stacks, sourceId) => this.noteMonitoredStacks(stacks, sourceId, true),
      loadedWorldgenVersion: () => this.loadedWorldgenVersion,
      acknowledgeWorldgenMigration: () => {
        this.loadedWorldgenVersion = WORLDGEN_VERSION;
        this.dirty = true;
      },
    });
    this.gameplay.isExplosionProtected = (x, y, z) => this.worldEvents.isProtected(x, y, z);
    this.holograms = new HologramNetwork(() => {
      this.broadcastPlayerHolograms();
    });
    this.holograms.setAutomineSchedule((name) => {
      const mine = this.autoMine.get(name);
      if (!mine || !sameServerWorld(mine.worldId, this.worldId)) return undefined;
      return mine.nextResetAt;
    });
    this.duels = new DuelService({
      worldId: config.worldId,
      store: {
        loadStats: () => this.pluginStore.load('duels/stats', { players: {} }),
        saveStats: (value) => { this.pluginStore.save('duels/stats', value); },
        loadArena: () => this.pluginStore.load('duels/arena', {}),
        saveArena: (value) => { this.pluginStore.save('duels/arena', value); },
      },
      directory: {
        get: (id) => {
          const player = this.players.get(id);
          return player ? this.toDuelActor(player) : undefined;
        },
        list: () => this.connectedPlayers()
          .filter((player) => player.connected)
          .map((player) => this.toDuelActor(player)),
      },
      runtime: this.createDuelRuntime(),
    });
    this.gameplay.blocksManualItemDrop = (playerId) => this.duels.blocksManualDrop(playerId);
    this.netherGameplay.blocksManualItemDrop = (playerId) => this.duels.blocksManualDrop(playerId);
    this.bindCombatHooks(this.gameplay);
    this.bindCombatHooks(this.netherGameplay);
    this.teleports.setExternalDeny((playerId, reason) => (
      reason === 'duel' ? undefined : this.duels.externalTeleportError(playerId)
    ));
    this.rtpSessions.setExternalDeny((playerId) => (
      this.duels.externalTeleportError(playerId) ?? this.playerRules.teleportBlockReason(playerId, this.nowMs())
    ));
    this.events.on('playerDamage', (event) => {
      if (this.duels.shouldCancelPlayerDamage(event.playerId, event.attackerId, event.cause)) event.cancel();
    });
    this.events.on('itemPickup', (event) => {
      if (!this.duels.allowsPickup(event.playerId, event.entityId)) event.cancel();
    });
    let megaZombieSerial = 1;
    this.megaZombie = new MegaZombieService({
      broadcast: (text) => this.broadcastChat('system', 'server', text),
      log: (message) => serverLog(`mega-zombie ${message}`),
      load: () => this.pluginStore.load('mega-zombie/config', {
        spawn: null,
        pos1: null,
        pos2: null,
        cycleSeconds: 0,
        warned: false,
      }),
      save: (state) => { this.pluginStore.save('mega-zombie/config', state); },
      findBoss: () => {
        const mob = this.gameplay.mobs.entities.find((entry) => entry.kind === 'mega_zombie');
        if (!mob) return undefined;
        return {
          id: mob.id,
          alive: mob.alive,
          dying: mob.state === 'die',
          ageSeconds: mob.ageSeconds,
          health: mob.health,
          maxHealth: mob.definition.maxHealth,
          x: mob.position.x,
          y: mob.position.y,
          z: mob.position.z,
          lastAttackerName: mob.boss?.lastPlayerAttackerName ?? null,
        };
      },
      spawnBoss: (position, arena) => {
        if (this.gameplay.mobs.entities.some((entry) => entry.kind === 'mega_zombie')) {
          return { ok: false, message: 'Титановый мутант уже на арене.' };
        }
        const resolved = resolveMegaZombieSpawn(this.world, position, arena);
        if (!resolved.ok) return { ok: false, message: resolved.message ?? 'Не удалось создать Титанового мутанта.' };
        const mob = this.gameplay.mobs.spawn('mega_zombie', { x: resolved.x, y: resolved.y, z: resolved.z }, {
          force: true,
          id: `${MEGA_ZOMBIE_ENTITY_ID_PREFIX}${megaZombieSerial}`,
          bossArena: arena,
          bossSpawn: position,
        });
        megaZombieSerial += 1;
        if (!mob?.boss) return { ok: false, message: 'Не удалось создать Титанового мутанта.' };
        mob.boss.arena = arena;
        mob.boss.configuredSpawn = { x: position.x, y: position.y, z: position.z };
        return { ok: true };
      },
      rememberSpawn: (position) => {
        for (const mob of this.gameplay.mobs.entities) {
          if (mob.kind === 'mega_zombie' && mob.boss) {
            mob.boss.configuredSpawn = { x: position.x, y: position.y, z: position.z };
          }
        }
      },
      killBoss: (attacker) => {
        const mob = this.gameplay.mobs.entities.find((entry) => entry.kind === 'mega_zombie' && entry.alive);
        if (!mob) return false;
        if (attacker && mob.boss) {
          mob.boss.lastPlayerAttackerId = attacker.id;
          mob.boss.lastPlayerAttackerName = attacker.name;
        }
        return this.gameplay.mobs.damage(mob, Math.max(1, mob.health), {
          source: attacker ? 'player' : 'environment',
          lethal: true,
          ...(attacker ? { attackerId: attacker.id } : {}),
        });
      },
      despawnBoss: () => {
        for (const mob of [...this.gameplay.mobs.entities]) {
          if (mob.kind === 'mega_zombie') this.gameplay.mobs.remove(mob.id);
        }
      },
      dropLoot: (x, y, z) => {
        this.gameplay.scatterBossLoot(bossLootStacks(this.gameplay.random), { x, y, z });
      },
      launchFireworks: (x, y, z) => {
        this.gameplay.launchBossFireworks({ x, y, z });
      },
      random: () => this.gameplay.random(),
    });
    this.gameplay.mobDeathListener = (mob) => {
      if (mob.kind !== 'mega_zombie') return;
      const name = mob.boss?.lastPlayerAttackerName
        ?? (mob.boss?.lastPlayerAttackerId
          ? this.findPlayerIdentity(mob.boss.lastPlayerAttackerId)?.name
          : undefined)
        ?? null;
      this.megaZombie.onBossKilled(name);
    };
    this.gameplay.mobRemovedListener = (mob, reason) => {
      if (mob.kind !== 'mega_zombie') return;
      this.megaZombie.onBossRemoved(reason === 'death' ? 'death' : 'other', {
        x: mob.position.x,
        y: mob.position.y,
        z: mob.position.z,
      });
    };
    this.buyer = new BuyerService(this.pluginStore, this.money, this.holograms, () => this.worldId);
    this.buyer.onDurableConsumption = (itemId, count, settlementId) => {
      this.resources.noteSink(itemId, count, 'buyer-sale', settlementId);
    };
    if (config.economy.backend === 'postgres' && this.database.enabled && config.database.enabled) {
      this.settlements = SettlementService.postgres(
        this.database,
        config.database.deploymentId,
        config.serverMode,
        config.worldId,
      );
      const durability = this.itemDurability();
      this.auction.setStage2C({ durability, settlements: this.settlements });
      this.buyer.setStage2C({ durability, settlements: this.settlements });
      this.trade.setStage2C({ durability, settlements: this.settlements });
      this.clan.setStage2C(this.settlements);
    }
    this.rewardBarrier = new BlockRewardBarrier(async () => {
      try {
        await this.save();
        return true;
      } catch {
        return false;
      }
    }, async (reward) => {
      const paid = this.money.rewardBlockBreak(reward.playerId, reward.blockId, { placed: reward.placed, source: 'player' }, reward.rewardEventId);
      if (isPromise(paid)) await paid;
    });
    this.claimBoundaries = new ClaimBoundaryNetwork((playerId, message) => {
      const player = this.players.get(playerId);
      if (player) this.sendTo(player, message);
    });
    this.commands.setPermissionCheck((sender, permission) => {
      if (isConsoleSender(sender) || sender.hasPermission?.(permission) === true) return true;
      if (permission === 'operator') return this.permissions.isOperator(sender.playerId);
      return this.permissions.has(sender.playerId, permission);
    });
    this.registerBuiltinCommands();
    this.plugins.attachHost(this.createPluginHost());
  }

  get worldId(): string {
    return this.config.worldId;
  }

  get serverMode(): ServerMode {
    return this.config.serverMode;
  }

  get seed(): string {
    return this.world.seed;
  }

  /** Authoritative world state is in memory and safe to write back to disk. */
  get isPersistenceReady(): boolean {
    return this.canonicalWorldLoaded;
  }

  /**
   * Read-only admin view. Both configured admin ids are accepted.
   * Game operators are not. Returns null when the player is unknown.
   */
  inspectPlayer(adminId: string, playerId: string): AdminPlayerSnapshot | null {
    return this.adminInspection.inspect(adminId, playerId);
  }

  /** Names and ids only. Inventories stay on the single-player inspection. */
  listAdminPlayers(query: string, cursor: string | undefined, limit: number): {
    readonly players: readonly {
      readonly playerId: string;
      readonly name: string;
      readonly online: boolean;
      readonly gamemode: string;
    }[];
    readonly nextCursor?: string;
  } {
    const rows: Array<{ playerId: string; name: string; online: boolean; gamemode: string }> = [];
    const seen = new Set<string>();
    for (const player of this.players.values()) {
      seen.add(player.id);
      rows.push({
        playerId: player.id,
        name: player.name,
        online: player.connected,
        gamemode: player.gamemode,
      });
    }
    for (const stored of Object.values(this.storedPlayers)) {
      if (seen.has(stored.id)) continue;
      rows.push({
        playerId: stored.id,
        name: stored.name,
        online: false,
        gamemode: stored.gamemode,
      });
    }
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? rows.filter((row) => row.playerId.toLowerCase() === needle
        || row.playerId.toLowerCase().includes(needle)
        || row.name.toLowerCase().includes(needle))
      : rows;
    filtered.sort((a, b) => Number(b.online) - Number(a.online)
      || a.name.localeCompare(b.name, 'ru')
      || a.playerId.localeCompare(b.playerId));
    const start = cursor ? Math.max(0, filtered.findIndex((row) => row.playerId === cursor) + 1) : 0;
    const page = filtered.slice(start, start + limit);
    const last = page[page.length - 1];
    return {
      players: page,
      ...(start + page.length < filtered.length && last ? { nextCursor: last.playerId } : {}),
    };
  }

  adminIncidents(): ReturnType<IdentityIncidentLog['list']> {
    this.ensureIdentityLog();
    return this.identityIncidents.list().slice(-80);
  }

  adminResources(): ReturnType<ResourceLedger['storedView']> {
    this.ensureResourceLog();
    return this.resources.storedView(this.worldId);
  }

  /**
   * Explicit operator recheck. Ordinary panel reads do not call this.
   * One scan at a time, and not more often than once every 15 seconds.
   */
  adminRecheck(now = Date.now()):
    | { ok: false; error: 'busy' | 'rate' }
    | {
      ok: true;
      incidents: ReturnType<IdentityIncidentLog['list']>;
      resources: ReturnType<WorldInstance['inspectValuableResources']>;
    } {
    if (this.adminRecheckBusy) return { ok: false, error: 'busy' };
    if (now - this.adminRecheckAt < 15_000) return { ok: false, error: 'rate' };
    this.adminRecheckBusy = true;
    try {
      const incidents = this.inspectUniqueItems();
      const resources = this.inspectValuableResources();
      this.adminRecheckAt = now;
      return { ok: true, incidents: incidents.incidents.slice(-80), resources };
    } finally {
      this.adminRecheckBusy = false;
    }
  }

  isPlayerBanned(playerId: string): boolean {
    if (this.database.enabled && !this.adminBansReady) return true;
    if (this.banBlocked(playerId)) return true;
    return this.storedBan(playerId);
  }

  /** Cache only. In-flight reconciliation does not change this answer. */
  storedBan(playerId: string): boolean {
    this.ensureAdminBans();
    return this.adminBans.has(playerId, this.banNow());
  }

  banView(playerId: string): { readonly banned: boolean; readonly reason?: string; readonly expiresAt?: number | null } {
    if (this.database.enabled && !this.adminBansReady) return { banned: true, reason: 'Состояние банов не загружено.' };
    if (this.banBlocked(playerId)) return { banned: true, reason: 'Состояние бана обновляется.' };
    this.ensureAdminBans();
    const row = this.adminBans.get(playerId, this.banNow());
    if (!row) return { banned: false };
    return { banned: true, reason: row.reason, expiresAt: row.expiresAt ?? null };
  }

  beginBanSync(playerId: string): void {
    const id = canonicalPlayerId(playerId);
    this.banInflight.set(id, (this.banInflight.get(id) ?? 0) + 1);
  }

  endBanSync(playerId: string): void {
    const id = canonicalPlayerId(playerId);
    const next = (this.banInflight.get(id) ?? 1) - 1;
    if (next <= 0) this.banInflight.delete(id);
    else this.banInflight.set(id, next);
  }

  markBanUnsynced(playerId: string): void {
    this.banUnsynced.add(canonicalPlayerId(playerId));
  }

  clearBanUnsynced(playerId: string): void {
    this.banUnsynced.delete(canonicalPlayerId(playerId));
  }

  /**
   * JSON bans are only for a process without PostgreSQL.
   * The file is not the authority once the database is enabled.
   */
  setPlayerBan(record: { playerId: string; reason: string; adminId: string; at: number }): void {
    if (this.database.enabled) throw new Error('postgres bans are authoritative');
    this.ensureAdminBans();
    this.adminBans.add(record);
    this.pluginStore.save('admin-bans', this.adminBans.serialize());
  }

  clearPlayerBan(playerId: string): boolean {
    if (this.database.enabled) throw new Error('postgres bans are authoritative');
    this.ensureAdminBans();
    const removed = this.adminBans.remove(playerId);
    if (removed) this.pluginStore.save('admin-bans', this.adminBans.serialize());
    return removed;
  }

  /** Replace the in-memory index from a committed database read. */
  replaceBanCache(rows: readonly AdminBanRecord[], observedAt: Date = new Date(0)): void {
    const stamp = observedAt.getTime();
    this.banFloor = stamp;
    this.banStamp.clear();
    this.adminBans.load({ version: 1, bans: rows }, this.banNow());
    for (const row of this.adminBans.list(this.banNow())) this.banStamp.set(row.playerId, stamp);
    this.adminBansLoaded = true;
    this.adminBansReady = true;
  }

  /**
   * Apply one player's committed row. A snapshot older than the last applied
   * observation is ignored, so a delayed read cannot undo a newer result.
   */
  syncBanCache(playerId: string, row: {
    banned: boolean;
    reason: string;
    adminId: string;
    observedAt?: Date;
    expiresAt?: Date | number | null;
  } | null): boolean {
    const id = canonicalPlayerId(playerId);
    const observedMs = row?.observedAt?.getTime() ?? Date.now();
    const prev = Math.max(this.banStamp.get(id) ?? 0, this.banFloor);
    if (observedMs < prev) return false;
    this.banStamp.set(id, observedMs);
    this.adminBansLoaded = true;
    this.adminBansReady = true;
    const expiresAt = banExpiryMs(row?.expiresAt);
    if (!this.database.enabled) {
      if (!row?.banned || (expiresAt != null && this.nowMs() >= expiresAt)) {
        this.adminBans.remove(id);
        return true;
      }
      this.adminBans.add({
        playerId: id,
        reason: row.reason,
        adminId: row.adminId,
        at: observedMs,
        expiresAt,
      }, this.nowMs());
      return true;
    }
    if (expiresAt != null && !row?.observedAt) return false;
    const remaining = expiresAt == null || !row?.observedAt
      ? null
      : banRemainingMs(new Date(expiresAt), row.observedAt);
    if (!row?.banned || (remaining != null && remaining <= 0)) {
      this.adminBans.remove(id);
      return true;
    }
    this.adminBans.add({
      playerId: id,
      reason: row.reason,
      adminId: row.adminId,
      at: observedMs,
      expiresAt,
      deadlineMonotonicMs: remaining == null ? null : this.nowMonotonicMs() + remaining,
    }, this.banNow());
    return true;
  }

  private banNow(): number {
    return this.database.enabled ? this.nowMonotonicMs() : this.nowMs();
  }

  private banBlocked(playerId: string): boolean {
    if (!isPlayerId(playerId)) return false;
    const id = canonicalPlayerId(playerId);
    return this.banInflight.has(id) || this.banUnsynced.has(id);
  }

  peekAdminConnection(playerId: string): string | undefined {
    const player = this.players.get(playerId);
    if (!player?.connected) return undefined;
    return player.connectionId;
  }

  /**
   * Closes only the captured connection. A newer connectionId is left alone.
   */
  disconnectAdminConnection(playerId: string, connectionId: string): 'closed' | 'replaced' | 'offline' {
    const player = this.players.get(playerId);
    if (!player?.connected) return 'offline';
    if (player.connectionId !== connectionId) return 'replaced';
    this.disconnect(playerId, true, connectionId);
    if (player.connectionId !== connectionId) return 'replaced';
    if (player.connected) return 'offline';
    return 'closed';
  }

  private ensureAdminBans(): void {
    if (this.adminBansLoaded || this.database.enabled) return;
    this.adminBansLoaded = true;
    this.adminBansReady = true;
    try {
      this.adminBans.load(this.pluginStore.load('admin-bans', { version: 1, bans: [] }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`admin ban load failed: ${detail}`, 'warn');
    }
  }

  /**
   * PostgreSQL is the ban authority when it is enabled. A legacy JSON file
   * is imported once per missing player id and is not deleted. A failed
   * load aborts startup instead of publishing an empty ban set.
   */
  private async loadBanAuthority(): Promise<void> {
    if (!this.database.enabled) {
      this.ensureAdminBans();
      return;
    }
    const deploymentId = this.config.database.enabled
      ? this.config.database.deploymentId
      : (this.database.deploymentId ?? '');
    if (!deploymentId) throw new Error('admin bans require a deployment id');
    const legacy = new AdminBanList();
    try {
      legacy.load(this.pluginStore.load('admin-bans', { version: 1, bans: [] }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`legacy admin ban file could not be read: ${detail}`);
    }
    await this.database.transaction(async (tx) => {
      for (const ban of legacy.list()) {
        if (!isPlayerId(ban.playerId)) continue;
        await importLegacyBan(tx, {
          deploymentId,
          worldId: this.worldId,
          playerId: ban.playerId,
          reason: ban.reason.slice(0, 4000) || 'legacy',
          adminId: ban.adminId.slice(0, 128) || 'legacy',
        });
      }
    });
    const active = await listActiveBans(this.database, deploymentId, this.worldId);
    const observedAt = active[0]?.observedAt ?? await this.readBanClockOrStamp();
    const monotonic = this.nowMonotonicMs();
    this.replaceBanCache(active.flatMap((row) => {
      const remaining = banRemainingMs(row.expiresAt, row.observedAt);
      if (remaining != null && remaining <= 0) return [];
      return [{
        playerId: row.playerId,
        reason: row.reason,
        adminId: row.adminId,
        at: row.observedAt.getTime(),
        expiresAt: row.expiresAt ? row.expiresAt.getTime() : null,
        deadlineMonotonicMs: remaining == null ? null : monotonic + remaining,
      }];
    }), observedAt);
    await this.restoreAutoBanEvidence(active);
  }

  /**
   * Empty active-ban lists still need a stamp. Real PostgreSQL always returns
   * clock_timestamp(). Test doubles may omit that row; an empty cache can
   * still load, while a live temporary ban without a clock cannot.
   */
  private async readBanClockOrStamp(): Promise<Date> {
    try {
      return await readBanClock(this.database);
    } catch {
      return new Date();
    }
  }

  private async restoreAutoBanEvidence(active: readonly {
    playerId: string;
    adminId: string;
    expiresAt: Date | null;
  }[]): Promise<void> {
    this.autoBanEvidence.clear();
    const current = active.filter((row) => row.adminId === AUTOCLICKER_SYSTEM_ACTOR && row.expiresAt != null);
    if (current.length === 0) return;
    try {
      const restored = await this.temporaryBans.loadEvidence(this.worldId, current);
      for (const [playerId, evidence] of restored) this.autoBanEvidence.set(playerId, evidence);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`autoclicker ban evidence restore failed: ${detail.slice(0, 180)}`, 'warn');
    }
  }

  private containerRevisionFor(player: ServerPlayer): number | undefined {
    const window = player.window;
    if (window.kind === 'portal-chest') return player.portalChestRevision;
    if ((window.kind === 'chest' || window.kind === 'furnace')
      && window.x !== undefined && window.y !== undefined && window.z !== undefined) {
      return this.worldFor(player).containerRevision(window.kind, window.x, window.y, window.z);
    }
    return undefined;
  }

  async initialize(): Promise<void> {
    if (this.config.economy.backend === 'postgres' && !this.database.enabled) {
      throw new Error('FC_ECONOMY_BACKEND=postgres requires a configured database.');
    }
    // The lock is taken first so a configured database failure can release it
    // before gameplay services load. Migrations finish before readyState is READY.
    await this.acquireWorldLock();
    try {
      await this.database.start();
      await this.autoclicker.load();
      await this.loadOrCreateWorld();
    } catch (error) {
      try {
        await this.database.close();
      } catch (closeError) {
        const detail = closeError instanceof Error ? closeError.message : String(closeError);
        serverLog(`database close after failed startup: ${detail}`, 'error');
      }
      await this.releaseWorldLock();
      throw error;
    }
  }

  private async loadOrCreateWorld(): Promise<void> {
    this.readyState = 'INITIALIZING';
    const existing = await this.worldStore.load(this.worldId);
    if (existing) {
      this.createdAt = existing.summary.createdAt;
      this.loadedWorldgenVersion = existing.worldgenVersion;
      if (this.loadedWorldgenVersion === undefined || this.loadedWorldgenVersion < WORLDGEN_VERSION) {
        this.dirty = true;
      }
      this.world.restore({
        timeOfDay: existing.timeOfDay,
        modifications: existing.modifications,
        chests: (existing.chests ?? {}) as never,
        furnaces: (existing.furnaces ?? {}) as never,
        signs: existing.signs,
        blockStates: existing.blockStates,
      });
      const spawn = existing.serverWorld?.spawn ?? existing.player.spawnPoint ?? existing.player.position;
      // Canonical saved spawn stays put when already inside the playable AABB.
      // Relocate would generate V3 terrain and lift Y out of schematic solids.
      this.spawn = isPlayerCenterInsidePlayableWorld(spawn[0], spawn[2])
        ? [spawn[0], spawn[1], spawn[2]]
        : this.relocatePose(spawn[0], spawn[1], spawn[2]);
      this.storedPlayers = existing.players ?? {};
      for (const stored of Object.values(this.storedPlayers)) {
        if (stored.sessionToken) this.tokens.set(stored.sessionToken, stored.id);
      }
      this.gameplay.restoreEntities(existing);
      await this.loadNether();
      await this.announcements.load(this.world, this.netherWorld);
      this.permissions.load();
      this.donation.load();
      this.money.load();
      this.economy.load();
      this.auction.load();
      this.clan.load();
      this.homes.load();
      this.friends.load();
      this.directMessages.load();
      this.notifications.load();
      this.buyer.load();
      this.canonicalWorldLoaded = true;
      this.ensureResourceLog();
      await this.recoverSettlements();
      this.replayReferralResourceGrants();
      this.observeIdentity('startup');
      this.observeResources('startup');
      await this.loadBanAuthority();
      this.logAutoclickerStartup();
      this.preloadSpawnChunks();
      this.readyState = 'READY';
      serverLog(`world loaded: ${this.worldId} from ${this.worldStore.directoryFor(this.worldId)}`);
      return;
    }
    this.spawn = this.relocatePose(...estimateWorldSpawn(this.world));
    await this.loadNether();
    await this.announcements.load(this.world, this.netherWorld);
    this.createdAt = Date.now();
    this.permissions.load();
    this.donation.load();
    this.money.load();
    this.economy.load();
    this.auction.load();
    this.clan.load();
    this.homes.load();
    this.friends.load();
    this.directMessages.load();
    this.notifications.load();
    this.buyer.load();
    await this.loadBanAuthority();
    this.logAutoclickerStartup();
    this.preloadSpawnChunks();
    this.dirty = true;
    // The in-memory create is complete. This write commits it. The flag stays
    // false until the write resolves, so a failed create is not saved again from stop().
    await this.writeCanonicalSnapshot();
    this.replayReferralResourceGrants();
    this.observeIdentity('startup');
    this.observeResources('startup');
    this.readyState = 'READY';
    this.canonicalWorldLoaded = true;
    serverLog(`world created: ${this.worldId} at ${this.worldStore.directoryFor(this.worldId)}`);
    if (this.config.serverMode === 'anarchy') {
      serverLog(
        'Fresh procedural Anarchy world. Browser IndexedDB is not imported. To bake frontier_spawn2.schem: npm run server:import -- --schem --force',
      );
    } else {
      serverLog(`Fresh procedural ${this.config.serverMode} world.`);
    }
  }

  private async acquireWorldLock(): Promise<void> {
    if (this.worldLock) return;
    this.worldLock = await acquireWorldDirectoryLock(this.worldStore.directoryFor(this.worldId), {
      mode: this.config.serverMode,
      worldId: this.worldId,
      port: this.config.port,
    });
  }

  private async releaseWorldLock(): Promise<void> {
    const lock = this.worldLock;
    this.worldLock = undefined;
    await lock?.release();
  }

  async loadPlugins(): Promise<void> {
    await this.plugins.discover(this.config.pluginDir);
    if (this.config.loadBuiltinPlugins !== false) {
      const builtins = createBuiltinPlugins({
        permissions: this.permissions,
        serverMode: this.config.serverMode,
        teleports: this.teleports,
        history: this.teleportHistory,
        rtp: this.rtp,
        rtpSessions: this.rtpSessions,
        selection: this.selection,
        autoMine: this.autoMine,
        worldEvents: this.worldEvents,
        economy: this.money,
        auction: this.auction,
        clan: this.clan,
        buyer: this.buyer,
        homes: this.homes,
        friends: this.friends,
        trade: this.trade,
        duels: this.duels,
        megaZombie: this.megaZombie,
        openAuction: (playerId, view) => this.openAuction(playerId, view),
        openClan: (playerId, view, extra) => this.openClan(playerId, view, extra),
        openBuyerAdmin: (playerId, buyerId) => this.openBuyerAdmin(playerId, buyerId),
        openGameMenu: (playerId, screen) => this.openGameMenu(playerId, (screen as GameMenuScreenKind | undefined) ?? 'root'),
        broadcastBuyers: () => this.broadcastBuyers(),
        lookupPlayer: (idOrName) => this.findPlayerIdentity(idOrName),
        resolvePermissionSubject: (target) => this.resolvePermissionSubject(target),
        config: this.pluginConfig,
        plugins: this.plugins,
        world: this.world,
        worldId: () => this.worldId,
        markDirty: () => { this.dirty = true; },
        scheduleRewardedBreak: (reward) => this.scheduleRewardedBreak(reward),
        holograms: this.holograms,
        claimBoundaries: this.claimBoundaries,
        donation: this.donation,
        rankTestEnabled: this.config.rankTestEnabled,
        openPortalChest: (playerId) => this.openPortalChest(playerId),
        openPlayerInventory: (viewerId, targetName, mode) => this.openPlayerInventory(viewerId, targetName, mode),
        broadcastAnnouncement: (text) => this.broadcastAnnouncement(text),
      });
      for (const plugin of builtins) {
        if (this.plugins.list().some((entry) => entry.name === plugin.name)) continue;
        this.plugins.register(plugin, { source: 'builtin' });
      }
    }
    if (this.config.loadExamplePlugin) await this.plugins.loadBundledExample();
    await this.plugins.loadAll();
  }

  startLoops(): void {
    const tickMs = 1000 / this.config.tickRate;
    const now = performance.now();
    this.lastTickWall = now;
    this.nextTickSlotAt = now + tickMs;
    this.tpsWindowStart = now;
    this.eventLoopDelay?.disable();
    this.eventLoopDelay = monitorEventLoopDelay({ resolution: 10 });
    this.eventLoopDelay.enable();
    const loop = (): void => {
      const started = performance.now();
      this.lastLoopLatenessMs = started - this.nextTickSlotAt;
      this.lastChunkSends = 0;
      this.lastChunkGens = 0;
      const due = gameplayTicksDue(this.tickAccumulator, (started - this.lastTickWall) / 1000, this.dt);
      this.lastTickWall = started;
      this.tickAccumulator = due.nextAccumulator;
      this.lastLoopElapsedMs = due.elapsed * 1000;
      this.lastLoopAccumulatorMs = due.nextAccumulator * 1000;
      this.lastPhysicsTicksThisLoop = due.ticks;
      this.droppedTicksTotal += due.droppedTicks;
      if (due.ticks === 1) this.tick();
      else if (due.ticks > 1) this.tickCatchUp(due.ticks);
      else {
        this.streamColumns();
      }
      this.noteTpsWindow(due.ticks, started);
      this.lastCallbackMs = performance.now() - started;
      if (this.debugSnap && (this.lastCallbackMs >= 16 || this.lastLoopLatenessMs >= 16)) {
        serverLog(
          `loop late=${this.lastLoopLatenessMs.toFixed(1)}ms cb=${this.lastCallbackMs.toFixed(1)}ms `
          + `phys=${this.lastPhysicsTicksThisLoop} chunks send=${this.lastChunkSends} gen=${this.lastChunkGens} `
          + `eldMean=${this.lastEldMean.toFixed(1)} eldP99=${this.lastEldP99.toFixed(1)}`,
        );
      }
      const planned = scheduleNextTickSlot(started, performance.now(), tickMs, due.nextAccumulator);
      this.nextTickSlotAt = planned.nextSlotAt;
      this.tickTimer = setTimeout(loop, planned.waitMs);
    };
    this.tickTimer = setTimeout(loop, tickMs);
    this.persistTimer = setInterval(() => {
      if (this.dirty) void this.save();
    }, this.config.persistIntervalMs);
    this.banRetryTimer = setInterval(() => {
      void this.retryUnsyncedBans();
    }, 2_000);
  }

  /**
   * Server process stop is not a player quit. Active countdown and fighting
   * are cancelled here, while participants are still connected, so the later
   * disconnect snapshot keeps their inventories and pre-duel poses.
   * A later plugin disable calls `duels.shutdown()` again; that second call is idle.
   */
  prepareForServerShutdown(): void {
    this.duels.shutdown();
  }

  async stop(): Promise<void> {
    if (this.tickTimer) clearTimeout(this.tickTimer);
    if (this.persistTimer) clearInterval(this.persistTimer);
    if (this.banRetryTimer) clearInterval(this.banRetryTimer);
    this.eventLoopDelay?.disable();
    this.eventLoopDelay = undefined;
    this.autoclicker.beginShutdown();
    // A failed save must not skip these. The next process needs the directory,
    // and a configured pool must not stay open after shutdown.
    let failure: unknown;
    try {
      // disableAll is idle when plugins were never loaded or enabled.
      await this.plugins.disableAll();
      if (this.canonicalWorldLoaded) await this.save();
    } catch (error) {
      failure = error;
    }
    try {
      await this.referral.shutdown();
    } catch (error) {
      if (!failure) failure = error;
    }
    try {
      await this.money.shutdown?.();
    } catch (error) {
      if (!failure) failure = error;
    }
    try {
      await this.autoclicker.flush();
    } catch (error) {
      if (!failure) failure = error;
    }
    try {
      await this.releaseWorldLock();
    } catch (error) {
      if (!failure) failure = error;
    }
    try {
      await this.database.close();
    } catch (error) {
      if (!failure) failure = error;
    }
    if (failure) throw failure;
  }

  async save(): Promise<void> {
    await this.announcements?.flush();
    if (!this.canonicalWorldLoaded) {
      throw new Error('Cannot save before the canonical world is loaded.');
    }
    return this.writeCanonicalSnapshot();
  }

  private async writeCanonicalSnapshot(): Promise<void> {
    const generation = ++this.saveGeneration;
    const run = this.saveQueue.then(() => this.flushWorldSnapshot(generation));
    this.saveQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  private async flushWorldSnapshot(generation: number): Promise<void> {
    const players: Record<string, SerializedPersistedPlayer> = { ...this.storedPlayers };
    for (const player of this.players.values()) {
      players[player.id] = this.durablePlayerRecord(player);
    }
    this.storedPlayers = players;
    const entities = this.gameplay.persistEntities();
    const snapshot: WorldSnapshot = {
      schemaVersion: WORLD_SCHEMA_VERSION,
      worldgenVersion: WORLDGEN_VERSION,
      summary: {
        id: this.worldId,
        name: this.worldId === ANARCHY_WORLD_ID ? 'Анархия' : this.worldId,
        seed: this.seed,
        mode: 'survival',
        kind: 'server',
        ...(this.worldId === ANARCHY_WORLD_ID ? { serverId: ANARCHY_SERVER_ID } : {}),
        createdAt: this.createdAt,
        updatedAt: Date.now(),
        playTimeSeconds: 0,
      },
      timeOfDay: this.world.timeOfDay,
      weather: 'clear',
      player: placeholderPlayer(this.spawn),
      players,
      modifications: this.world.serializeModifications(),
      blockStates: this.world.serializeBlockStates(),
      ...entities,
      serverWorld: {
        id: this.worldId,
        initialized: true,
        spawnImported: true,
        importVersion: ANARCHY_IMPORT_VERSION,
        spawn: this.spawn,
      },
    };
    await this.worldStore.save(snapshot);
    await this.saveNether();
    if (generation === this.saveGeneration) this.worldEvents.acknowledgeWorldSaved();
    this.donation.persist();
    this.money.persist();
    this.economy.persist();
    this.auction.persist();
    this.clan.persist();
    this.notifications.persist();
    this.buyer.persist();
    this.dirty = false;
    this.observeIdentity('save');
    this.observeResources('save');
  }

  onlineCount(): number {
    let count = 0;
    for (const player of this.players.values()) if (player.connected) count += 1;
    return count;
  }

  connectedPlayers(): ServerPlayer[] {
    return [...this.players.values()].filter((player) => player.connected);
  }

  /** Connected players plus connection-lost ghosts that stay visible in the world. */
  visiblePlayers(): ServerPlayer[] {
    return [...this.players.values()].filter((player) => player.connected || player.connectionLost);
  }

  private listTradeNearby(player: ServerPlayer): Array<{ playerId: string; name: string; distance: number }> {
    const origin = player.controller.position;
    return this.connectedPlayers()
      .filter((other) => other.id !== player.id)
      .map((other) => {
        const pos = other.controller.position;
        const dx = origin.x - pos.x;
        const dy = origin.y - pos.y;
        const dz = origin.z - pos.z;
        return {
          playerId: other.id,
          name: other.name,
          distance: Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz)),
          inRange: isWithinNearbyChatRange(origin.x, origin.y, origin.z, pos.x, pos.y, pos.z),
        };
      })
      .filter((row) => row.inRange)
      .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name, 'ru'))
      .map(({ playerId, name, distance }) => ({ playerId, name, distance }));
  }

  private maxInputGapMs(now = performance.now()): number {
    let maxGap = 0;
    for (const player of this.connectedPlayers()) {
      if (player.lastServerRecvAt === undefined) continue;
      maxGap = Math.max(maxGap, now - player.lastServerRecvAt, player.lastInputGapMs);
    }
    return Math.round(maxGap);
  }

  private maxInputPacketsThisLoop(): number {
    let maxPackets = 0;
    for (const player of this.connectedPlayers()) {
      maxPackets = Math.max(maxPackets, player.inputPacketsThisLoop);
    }
    return maxPackets;
  }

  private resetInputPacketCounters(): void {
    for (const player of this.players.values()) player.inputPacketsThisLoop = 0;
  }

  private claimPlayerJoin(playerId: string): number {
    const lease = ++this.nextPlayerJoinLease;
    this.playerJoinLease.set(playerId, lease);
    return lease;
  }

  /** A connected player replacing their own session does not need another slot. */
  private replacingConnectedPlayer(sessionToken?: string): boolean {
    if (!sessionToken) return false;
    const id = this.tokens.get(sessionToken);
    if (!id) return false;
    return this.players.get(id)?.connected === true;
  }

  private hasJoinRoom(sessionToken?: string): boolean {
    if (this.replacingConnectedPlayer(sessionToken)) return true;
    return this.onlineCount() + this.pendingJoinSlots < this.config.maxPlayers;
  }

  private holdJoinSlot(sessionToken?: string): { ok: true; release: () => void } | { ok: false } {
    const replacingId = this.connectedPlayerIdForToken(sessionToken);
    if (replacingId) {
      this.replacementInflight.set(replacingId, (this.replacementInflight.get(replacingId) ?? 0) + 1);
      let released = false;
      return {
        ok: true,
        release: () => {
          if (released) return;
          released = true;
          this.releaseReplacement(replacingId);
        },
      };
    }
    if (!this.hasJoinRoom(sessionToken)) return { ok: false };
    this.pendingJoinSlots += 1;
    let held = true;
    return {
      ok: true,
      release: () => {
        if (!held) return;
        held = false;
        this.pendingJoinSlots -= 1;
      },
    };
  }

  private connectedPlayerIdForToken(sessionToken?: string): string | undefined {
    if (!sessionToken) return undefined;
    const id = this.tokens.get(sessionToken);
    if (!id || this.players.get(id)?.connected !== true) return undefined;
    return id;
  }

  /** Keeps the seat of a player who disconnected while their rejoin was still pending. */
  private noteReconnectReservation(playerId: string): void {
    if ((this.replacementInflight.get(playerId) ?? 0) <= 0) return;
    if ((this.reconnectReservations.get(playerId) ?? 0) > 0) return;
    this.reconnectReservations.set(playerId, 1);
    this.pendingJoinSlots += 1;
  }

  private releaseReplacement(playerId: string): void {
    const left = (this.replacementInflight.get(playerId) ?? 1) - 1;
    if (left <= 0) this.replacementInflight.delete(playerId);
    else this.replacementInflight.set(playerId, left);
    if (left > 0) return;
    const reserved = this.reconnectReservations.get(playerId) ?? 0;
    if (reserved <= 0) return;
    this.reconnectReservations.delete(playerId);
    this.pendingJoinSlots -= reserved;
  }

  /**
   * A rejoin whose previous session disappeared may take the reserved seat.
   * It does not evict a different player who already published into a free seat.
   */
  private claimReconnectSeat(playerId: string): { ok: true } | { ok: false } {
    const reserved = this.reconnectReservations.get(playerId) ?? 0;
    if (reserved > 0) {
      const left = reserved - 1;
      if (left <= 0) this.reconnectReservations.delete(playerId);
      else this.reconnectReservations.set(playerId, left);
      this.pendingJoinSlots -= 1;
      return { ok: true };
    }
    if (this.onlineCount() + this.pendingJoinSlots >= this.config.maxPlayers) return { ok: false };
    return { ok: true };
  }

  private playerJoinOwns(playerId: string, lease: number): boolean {
    return this.playerJoinLease.get(playerId) === lease;
  }

  private supersededJoin(): { error: string; code: 'join_superseded' } {
    return { error: 'Подключение заменено более новым входом.', code: 'join_superseded' };
  }

  private sessionTokenForPlayer(playerId: string): string | undefined {
    return this.players.get(playerId)?.sessionToken ?? this.storedPlayers[playerId]?.sessionToken;
  }

  private guestPlayerId(token: string | undefined): string | undefined {
    if (!token) return undefined;
    return this.tokens.get(token) ?? this.storedPlayerByToken(token)?.id;
  }

  private yandexProofFailure(reason: string): { error: string; code: string } {
    if (reason === 'expired' || reason === 'not_yet_valid') {
      return { error: 'Подтверждение Яндекса устарело. Обновите игру и повторите вход.', code: 'proof_expired' };
    }
    return { error: 'Не удалось подтвердить Яндекс ID.', code: 'proof_invalid' };
  }

  async linkYandex(
    playerId: string,
    connectionId: string,
    proof: string,
    subjectRate?: (identity: { providerUserId: string; proofHash: string }) => boolean,
  ): Promise<AuthLinkStatus> {
    const player = this.players.get(playerId);
    if (!player?.connected || player.connectionId !== connectionId) return 'stale_session';
    const auth = this.config.yandexAuth;
    if (!auth.enabled) return 'auth_disabled';
    const scope = identityScopeFromServer(this.config);
    if (!scope || !this.database.enabled) return 'db_unavailable';
    const verified = verifyYandexPlayerProof(proof, {
      secret: auth.secret,
      nowMs: Date.now(),
      maxAgeSeconds: auth.maxAgeSeconds,
      clockSkewSeconds: auth.clockSkewSeconds,
    });
    if (!verified.ok) return verified.reason === 'expired' || verified.reason === 'not_yet_valid' ? 'proof_expired' : 'proof_invalid';
    if (subjectRate && !subjectRate(verified.identity)) return 'rate_limited';
    if (player.connectionId !== connectionId) return 'stale_session';
    try {
      const bound = await bindVerifiedProviderIdentity(
        this.database,
        scope,
        verified.identity,
        player.id,
        (id) => this.players.has(id) || Boolean(this.storedPlayers[id]),
      );
      if (bound.status === 'unavailable') return 'db_unavailable';
      if (bound.status === 'unverified' || bound.status === 'invalid_player' || bound.status === 'identity_scope_mismatch') {
        return 'proof_invalid';
      }
      if (bound.status === 'unknown_player') return 'proof_invalid';
      return bound.status;
    } catch (error) {
      serverLog(`yandex link failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      return 'db_unavailable';
    }
  }

  async resumeYandexJoin(options: {
    sink: ConnectedSink;
    name?: string;
    appearance?: PlayerAppearance;
    proof: string;
    guestToken?: string;
    confirmOtherCharacter: boolean;
    subjectRate?: (identity: { providerUserId: string; proofHash: string }) => boolean;
  }): Promise<{ player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string }> {
    const auth = this.config.yandexAuth;
    if (!auth.enabled) return { error: 'Вход через Яндекс на этом сервере выключен.', code: 'auth_disabled' };
    const scope = identityScopeFromServer(this.config);
    if (!scope || !this.database.enabled) return { error: 'Восстановление временно недоступно.', code: 'db_unavailable' };
    const verified = verifyYandexPlayerProof(options.proof, {
      secret: auth.secret,
      nowMs: Date.now(),
      maxAgeSeconds: auth.maxAgeSeconds,
      clockSkewSeconds: auth.clockSkewSeconds,
    });
    if (!verified.ok) return this.yandexProofFailure(verified.reason);
    let lookup;
    try {
      lookup = await lookupVerifiedProviderIdentity(this.database, scope, verified.identity);
    } catch (error) {
      serverLog(`yandex lookup failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      return { error: 'Восстановление временно недоступно.', code: 'db_unavailable' };
    }
    if (lookup.status === 'unavailable') return { error: 'Восстановление временно недоступно.', code: 'db_unavailable' };
    if (lookup.status === 'absent') {
      return {
        error: 'К этому Яндекс ID ещё не привязан персонаж в этом мире. Войдите гостем и привяжите его.',
        code: 'yandex_not_linked',
      };
    }
    if (lookup.status !== 'found') return { error: 'Восстановление отклонено.', code: 'auth_disabled' };
    if (options.guestToken && !options.confirmOtherCharacter) {
      const guestId = this.tokens.get(options.guestToken) ?? this.storedPlayerByToken(options.guestToken)?.id;
      if (guestId && guestId !== lookup.playerId) {
        return { error: 'К этому Яндекс ID привязан другой персонаж.', code: 'yandex_character_conflict' };
      }
    }
    const token = this.sessionTokenForPlayer(lookup.playerId);
    if (!token) return { error: 'Персонаж не найден.', code: 'player_not_found' };
    if (this.readyState !== 'READY') return { error: 'world not ready', code: 'world_not_ready' };
    if (!this.hasJoinRoom(token)) return { error: 'server full', code: 'server_full' };
    if (this.isPlayerBanned(lookup.playerId)) return { error: 'banned', code: 'banned' };
    if (options.subjectRate && !options.subjectRate(verified.identity)) {
      return { error: 'Слишком много попыток входа. Подождите и повторите.', code: 'rate_limited' };
    }
    const attemptId = crypto.randomUUID();
    const proofHash = verified.identity.proofHash;
    const legacyHash = legacyProofFingerprint(options.proof);
    let reserved;
    try {
      reserved = await reserveResumeProof(
        this.database,
        scope,
        proofHash,
        lookup.playerId,
        attemptId,
        legacyHash,
      );
    } catch (error) {
      serverLog(`yandex receipt failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      return { error: 'Восстановление временно недоступно.', code: 'db_unavailable' };
    }
    if (reserved === 'unavailable') return { error: 'Восстановление временно недоступно.', code: 'db_unavailable' };
    if (reserved === 'reused') {
      return { error: 'Это подтверждение уже использовано. Обновите игру и повторите вход.', code: 'proof_reused' };
    }
    let joined;
    try {
      joined = await this.join({
        sink: options.sink,
        name: options.name,
        appearance: options.appearance,
        sessionToken: token,
        durableFresh: true,
        publishGate: async (owns) => {
          if (!owns()) {
            await this.releaseYandexReservation(scope, proofHash, attemptId);
            return this.supersededJoin();
          }
          let consumed = false;
          try {
            consumed = await consumeReservedProof(this.database, scope, proofHash, attemptId);
          } catch (error) {
            serverLog(`yandex receipt consume failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
            return {
              error: 'Восстановление временно недоступно. Обновите игру и запросите новое подтверждение.',
              code: 'proof_unconfirmed',
            };
          }
          if (!consumed) {
            await this.releaseYandexReservation(scope, proofHash, attemptId);
            return {
              error: 'Не удалось завершить подтверждение Яндекса. Повторите вход.',
              code: 'proof_not_consumed',
            };
          }
          if (!owns()) return { error: 'Подключение заменено более новым входом.', code: 'proof_spent' };
          return undefined;
        },
      });
    } catch (error) {
      serverLog(`yandex resume publish failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      return {
        error: 'Восстановление временно недоступно. Обновите игру и запросите новое подтверждение.',
        code: 'proof_unconfirmed',
      };
    }
    if ('error' in joined && !this.keepYandexReservation(joined.code)) {
      await this.releaseYandexReservation(scope, proofHash, attemptId);
    }
    return joined;
  }

  /**
   * Authorized connect. The signed unique id is the only provider credential.
   * A matching guest token rejoins without spending the proof. A new link is
   * bound before welcome. Database failure keeps the guest and does not report
   * a link. Auth that is switched off stays a guest join with no Yandex result.
   */
  async autoYandexJoin(options: {
    sink: ConnectedSink;
    name?: string;
    appearance?: PlayerAppearance;
    proof: string;
    guestToken?: string;
    freshGuest?: boolean;
    confirmOtherCharacter: boolean;
    subjectRate?: (identity: { providerUserId: string; proofHash: string }) => boolean;
  }): Promise<{ player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string; yandexSync?: YandexSyncState } | { error: string; code?: string }> {
    const auth = this.config.yandexAuth;
    const knownGuestId = options.confirmOtherCharacter ? undefined : this.guestPlayerId(options.guestToken);
    if (!auth.enabled) {
      if (!knownGuestId) {
        return { error: 'Вход через Яндекс на этом сервере выключен.', code: 'auth_disabled' };
      }
      return this.join({
        sink: options.sink,
        name: options.name,
        appearance: options.appearance,
        sessionToken: options.guestToken,
        durableFresh: true,
      });
    }
    const scope = identityScopeFromServer(this.config);
    if (!scope || !this.database.enabled) return this.knownGuestOrRefuse(options, 'unavailable');
    const verified = verifyYandexPlayerProof(options.proof, {
      secret: auth.secret,
      nowMs: Date.now(),
      maxAgeSeconds: auth.maxAgeSeconds,
      clockSkewSeconds: auth.clockSkewSeconds,
    });
    if (!verified.ok) return this.knownGuestOrRefuse(options, 'guest', this.yandexProofFailure(verified.reason));
    let lookup;
    try {
      lookup = await lookupVerifiedProviderIdentity(this.database, scope, verified.identity);
    } catch (error) {
      serverLog(`yandex lookup failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      return this.knownGuestOrRefuse(options, 'unavailable');
    }
    if (lookup.status === 'unavailable') return this.knownGuestOrRefuse(options, 'unavailable');
    if (lookup.status !== 'found' && lookup.status !== 'absent') {
      return { error: 'Не удалось подтвердить Яндекс ID.', code: 'proof_invalid' };
    }
    const guestId = knownGuestId;
    if (lookup.status === 'found') {
      if (options.guestToken && !options.confirmOtherCharacter && guestId !== lookup.playerId) {
        return guestId
          ? { error: 'В этом браузере сохранён другой персонаж.', code: 'yandex_character_conflict' }
          : { error: 'Этот гостевой ключ не найден в этом мире.', code: 'unknown_guest' };
      }
      if (guestId && guestId === lookup.playerId) {
        const joined = await this.join({
          sink: options.sink,
          name: options.name,
          appearance: options.appearance,
          sessionToken: options.guestToken,
          durableFresh: true,
        });
        if ('error' in joined) return joined;
        return { ...joined, yandexSync: 'restored' };
      }
      const resumed = await this.resumeYandexJoin({
        sink: options.sink,
        name: options.name,
        appearance: options.appearance,
        proof: options.proof,
        confirmOtherCharacter: true,
        subjectRate: options.subjectRate,
      });
      if ('error' in resumed) return resumed;
      return { ...resumed, yandexSync: 'restored' };
    }
    let receipt: 'free' | 'reused' | 'unavailable' = 'free';
    try {
      receipt = await readProofReceipt(
        this.database,
        scope,
        verified.identity.proofHash,
        legacyProofFingerprint(options.proof),
      );
    } catch (error) {
      serverLog(`yandex receipt read failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      receipt = 'unavailable';
    }
    if (receipt !== 'free') {
      if (guestId) return this.finishAutoGuest(options, receipt === 'reused' ? 'guest' : 'unavailable');
      if (receipt === 'reused') {
        return { error: 'Это подтверждение уже использовано. Обновите игру и повторите вход.', code: 'proof_reused' };
      }
      return { error: 'Восстановление временно недоступно.', code: 'db_unavailable' };
    }
    if (options.subjectRate && !options.subjectRate(verified.identity)) {
      if (guestId) return this.finishAutoGuest(options, 'guest');
      return { error: 'Слишком много попыток входа. Подождите и повторите.', code: 'rate_limited' };
    }
    let sync: YandexSyncState | undefined;
    const joined = await this.join({
      sink: options.sink,
      name: options.name,
      appearance: options.appearance,
      sessionToken: options.guestToken,
      freshGuest: Boolean(options.freshGuest) && !options.guestToken,
      durableFresh: true,
      publishGate: async (owns, player) => {
        if (!owns()) return this.supersededJoin();
        let again;
        try {
          again = await lookupVerifiedProviderIdentity(this.database, scope, verified.identity);
        } catch (error) {
          serverLog(`yandex lookup failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
          sync = 'unavailable';
          return undefined;
        }
        if (again.status === 'unavailable') {
          sync = 'unavailable';
          return undefined;
        }
        if (again.status === 'found' && again.playerId !== player.id) {
          return this.foreignYandexCharacter(options);
        }
        if (again.status !== 'found') {
          let bound;
          try {
            bound = await bindVerifiedProviderIdentity(
              this.database,
              scope,
              verified.identity,
              player.id,
              (id) => this.players.has(id) || Boolean(this.storedPlayers[id]),
            );
          } catch (error) {
            serverLog(`yandex link failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
            const reconciled = await this.reconcileCommittedLink(scope, verified.identity, player.id);
            if (reconciled === 'other') return this.foreignYandexCharacter(options);
            if (reconciled === 'this' || reconciled === 'unknown') {
              this.keepIdentityPlayer(player.id);
              sync = reconciled === 'this' ? 'linked' : 'unavailable';
              if (reconciled === 'this') {
                await this.consumeLinkedProof(scope, verified.identity.proofHash, player.id, options.proof);
              }
              return undefined;
            }
            sync = 'unavailable';
            return undefined;
          }
          if (bound.status === 'unavailable') {
            sync = 'unavailable';
            return undefined;
          }
          if (bound.status === 'provider_conflict') return this.foreignYandexCharacter(options);
          if (bound.status !== 'linked' && bound.status !== 'already_linked') {
            sync = 'guest';
            return undefined;
          }
        }
        this.keepIdentityPlayer(player.id);
        sync = 'linked';
        await this.consumeLinkedProof(scope, verified.identity.proofHash, player.id, options.proof);
        return undefined;
      },
    });
    if ('error' in joined) {
      if (joined.code === 'yandex_link_race' && !options.guestToken) {
        const winner = await this.resumeYandexJoin({
          sink: options.sink,
          name: options.name,
          appearance: options.appearance,
          proof: options.proof,
          confirmOtherCharacter: true,
          subjectRate: options.subjectRate,
        });
        if (!('error' in winner)) return { ...winner, yandexSync: 'restored' };
        if (winner.code === 'proof_reused') return winner;
        return { error: 'Не удалось открыть сохранённого персонажа. Повторите вход.', code: winner.code ?? 'db_unavailable' };
      }
      return joined;
    }
    return sync ? { ...joined, yandexSync: sync } : joined;
  }

  /**
   * A presented guest token never becomes permission to open the linked character.
   * A first join with no token may still resolve the race onto the one canonical UUID.
   */
  private foreignYandexCharacter(options: {
    guestToken?: string;
    confirmOtherCharacter: boolean;
  }): { error: string; code: string } {
    if (options.confirmOtherCharacter || !options.guestToken) {
      return { error: 'К этому Яндекс ID уже привязан другой персонаж.', code: 'yandex_link_race' };
    }
    if (!this.guestPlayerId(options.guestToken)) {
      return { error: 'Этот гостевой ключ не найден в этом мире.', code: 'unknown_guest' };
    }
    return { error: 'В этом браузере сохранён другой персонаж.', code: 'yandex_character_conflict' };
  }

  /** Keeps a known guest. Does not create a character when Yandex itself failed. */
  private knownGuestOrRefuse(
    options: {
      sink: ConnectedSink;
      name?: string;
      appearance?: PlayerAppearance;
      guestToken?: string;
      freshGuest?: boolean;
      confirmOtherCharacter: boolean;
    },
    sync: YandexSyncState,
    failure: { error: string; code: string } = {
      error: 'Синхронизация прогресса временно недоступна.',
      code: 'db_unavailable',
    },
  ): Promise<{ player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string; yandexSync?: YandexSyncState } | { error: string; code?: string }> {
    if (!options.confirmOtherCharacter && this.guestPlayerId(options.guestToken)) {
      return this.finishAutoGuest(options, sync);
    }
    return Promise.resolve(failure);
  }

  private async finishAutoGuest(
    options: {
      sink: ConnectedSink;
      name?: string;
      appearance?: PlayerAppearance;
      guestToken?: string;
      freshGuest?: boolean;
    },
    sync: YandexSyncState,
  ): Promise<{ player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string; yandexSync?: YandexSyncState } | { error: string; code?: string }> {
    if (!options.guestToken && !options.freshGuest) {
      return { error: 'Не удалось подтвердить Яндекс ID.', code: 'proof_invalid' };
    }
    const joined = await this.join({
      sink: options.sink,
      name: options.name,
      appearance: options.appearance,
      sessionToken: options.guestToken,
      freshGuest: Boolean(options.freshGuest) && !options.guestToken,
      durableFresh: true,
    });
    if ('error' in joined) return joined;
    return { ...joined, yandexSync: sync };
  }

  private keepIdentityPlayer(playerId: string): void {
    this.retainedIdentityPlayers.add(playerId);
  }

  /**
   * A thrown bind does not say whether PostgreSQL committed.
   * `unknown` keeps the candidate. `absent` means this read saw no row.
   */
  private async reconcileCommittedLink(
    scope: NonNullable<ReturnType<typeof identityScopeFromServer>>,
    identity: { providerUserId: string; proofHash: string },
    playerId: string,
  ): Promise<'this' | 'other' | 'absent' | 'unknown'> {
    try {
      const again = await lookupVerifiedProviderIdentity(this.database, scope, identity);
      if (again.status === 'found') return again.playerId === playerId ? 'this' : 'other';
      if (again.status === 'absent') return 'absent';
      return 'unknown';
    } catch (error) {
      serverLog(`yandex link reconcile failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
      return 'unknown';
    }
  }

  /** Records the proof after a confirmed link. A receipt failure does not remove the link or block welcome. */
  private async consumeLinkedProof(
    scope: NonNullable<ReturnType<typeof identityScopeFromServer>>,
    proofHash: string,
    playerId: string,
    proof: string,
  ): Promise<void> {
    const attemptId = crypto.randomUUID();
    try {
      const reserved = await reserveResumeProof(
        this.database,
        scope,
        proofHash,
        playerId,
        attemptId,
        legacyProofFingerprint(proof),
      );
      if (reserved !== 'reserved') return;
      const consumed = await consumeReservedProof(this.database, scope, proofHash, attemptId);
      if (!consumed) await this.releaseYandexReservation(scope, proofHash, attemptId);
    } catch (error) {
      serverLog(`yandex link receipt failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
    }
  }

  async purgeOldYandexReceipts(): Promise<void> {
    const auth = this.config.yandexAuth;
    if (!auth.enabled || !this.database.enabled) return;
    const scope = identityScopeFromServer(this.config);
    if (!scope) return;
    const olderThan = receiptRetentionSeconds(auth.maxAgeSeconds, auth.clockSkewSeconds);
    try {
      await purgeExpiredReceipts(this.database, scope, olderThan);
    } catch (error) {
      serverLog(`yandex receipt purge failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
    }
  }

  private keepYandexReservation(code: string | undefined): boolean {
    return code === 'join_superseded'
      || code === 'proof_unconfirmed'
      || code === 'proof_spent'
      || code === 'proof_not_consumed';
  }

  private async releaseYandexReservation(
    scope: NonNullable<ReturnType<typeof identityScopeFromServer>>,
    proofHash: string,
    attemptId: string,
  ): Promise<void> {
    try {
      await releaseReservedProof(this.database, scope, proofHash, attemptId);
    } catch (error) {
      serverLog(`yandex receipt release failed: ${error instanceof Error ? error.name : 'error'}`, 'error');
    }
  }

  join(options: {
    sink: ConnectedSink;
    name?: string;
    sessionToken?: string;
    appearance?: PlayerAppearance;
    freshGuest?: boolean;
    durableFresh?: false;
  }): { player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string };
  join(options: {
    sink: ConnectedSink;
    name?: string;
    sessionToken?: string;
    appearance?: PlayerAppearance;
    freshGuest?: boolean;
    durableFresh: true;
    publishGate?: (owns: () => boolean, player: ServerPlayer) => Promise<{ error: string; code?: string } | undefined>;
  }): Promise<{ player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string }>;
  join(options: {
    sink: ConnectedSink;
    name?: string;
    sessionToken?: string;
    appearance?: PlayerAppearance;
    freshGuest?: boolean;
    durableFresh?: boolean;
    publishGate?: (owns: () => boolean, player: ServerPlayer) => Promise<{ error: string; code?: string } | undefined>;
  }): { player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string }
    | Promise<{ player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string }> {
    const fail = (error: { error: string; code?: string }) => (
      options.durableFresh ? Promise.resolve(error) : error
    );
    if (this.readyState !== 'READY') return fail({ error: 'world not ready' });
    const slot = this.holdJoinSlot(options.sessionToken);
    if (!slot.ok) return fail({ error: 'server full' });
    let prepared: ReturnType<WorldInstance['prepareJoin']>;
    try {
      prepared = this.prepareJoin(options);
    } catch (error) {
      slot.release();
      throw error;
    }
    if ('error' in prepared) {
      slot.release();
      return fail(prepared);
    }
    const player = prepared;
    const publishIfAllowed = (): { player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string } => {
      const refusal = this.publishRefusal;
      if (refusal) {
        this.publishRefusal = undefined;
        return refusal;
      }
      if (this.database.enabled && !this.adminBansReady) return { error: 'moderation unavailable' };
      if (this.isPlayerBanned(player.player.id)) return { error: 'banned' };
      return player.publish();
    };
    const asyncNeeded = Boolean(
      (player.fresh && options.durableFresh)
      || this.money.backend === 'postgres'
      || options.publishGate
      || this.beforeJoinPublish,
    );
    if (!asyncNeeded) {
      try {
        return publishIfAllowed();
      } finally {
        slot.release();
      }
    }
    return (async () => {
      try {
        if (player.fresh && options.durableFresh) {
          try {
            await this.persistCandidate(player.player);
          } catch {
            serverLog('guest identity save failed', 'error');
            return { error: 'Не удалось сохранить персонажа.', code: 'identity_unavailable' };
          }
        }
        if (this.money.backend === 'postgres') {
          const prepare = this.money.preparePlayer;
          if (!prepare) {
            if (player.fresh && options.durableFresh) await this.rollbackCandidate(player.player);
            return { error: 'Сервер временно недоступен.' };
          }
          try {
            await prepare.call(this.money, player.player.id, options.name?.trim() || player.player.name);
          } catch {
            serverLog('player join economy prepare failed', 'error');
            if (player.fresh && options.durableFresh) await this.rollbackCandidate(player.player);
            return { error: 'Сервер временно недоступен.' };
          }
        }
        if (this.database.enabled && !this.adminBansReady) {
          if (player.fresh && options.durableFresh) await this.rollbackCandidate(player.player);
          return { error: 'moderation unavailable' };
        }
        if (this.isPlayerBanned(player.player.id)) {
          if (player.fresh && options.durableFresh) await this.rollbackCandidate(player.player);
          return { error: 'banned' };
        }
        if (options.publishGate) {
          const blocked = await options.publishGate(() => player.owns(), player.player);
          if (blocked) {
            if (player.fresh && options.durableFresh) await this.rollbackCandidate(player.player);
            return blocked;
          }
        }
        if (this.beforeJoinPublish) await this.beforeJoinPublish();
        const published = publishIfAllowed();
        if ('error' in published && player.fresh && options.durableFresh) {
          await this.rollbackCandidate(player.player);
        }
        return published;
      } finally {
        slot.release();
      }
    })();
  }

  /**
   * Builds the joining player without publishing online state.
   * PostgreSQL `preparePlayer` runs before `publish`, so a failed account
   * load never emits `playerJoin` or leaves a connected player behind.
   */
  private prepareJoin(options: {
    sink: ConnectedSink;
    name?: string;
    sessionToken?: string;
    appearance?: PlayerAppearance;
    freshGuest?: boolean;
  }): { error: string; code?: string } | {
    player: ServerPlayer;
    fresh: boolean;
    owns: () => boolean;
    publish: () => { player: ServerPlayer; resumed: boolean; previousConnectionId?: string; connectionId: string } | { error: string; code?: string };
  } {
    if (options.sessionToken) {
      const existingId = this.tokens.get(options.sessionToken);
      const existing = existingId ? this.players.get(existingId) : undefined;
      if (existing) {
        const wasConnected = existing.connected;
        const previousConnectionId = existing.connectionId;
        const lease = this.claimPlayerJoin(existing.id);
        return {
          player: existing,
          fresh: false,
          owns: () => this.playerJoinOwns(existing.id, lease),
          publish: () => {
            if (!this.playerJoinOwns(existing.id, lease)) return this.supersededJoin();
            if (!existing.connected) {
              const tracked = (this.replacementInflight.get(existing.id) ?? 0) > 0
                || (this.reconnectReservations.get(existing.id) ?? 0) > 0;
              if (tracked) {
                const seat = this.claimReconnectSeat(existing.id);
                if (!seat.ok) return { error: 'server full', code: 'server_full' };
              }
            }
            const connectionId = crypto.randomUUID();
            const wasGhost = existing.connectionLost;
            existing.connected = true;
            existing.disconnectedAt = 0;
            existing.connectionLost = false;
            existing.afk = false;
            existing.lastActivityAt = this.nowMs();
            existing.rewardedToolOfferClockAt = this.nowMs();
            existing.sink = options.sink;
            existing.connectionId = connectionId;
            existing.joinCount += 1;
            existing.resumeCount += 1;
            existing.lastInputConnectionId = connectionId;
            if (options.name) existing.name = options.name;
            const joinedAppearance = sanitizeRegisteredAppearance(options.appearance);
            if (joinedAppearance) existing.appearance = joinedAppearance;
            this.resetConnectionInput(existing);
            this.syncChunksFor(existing, { maxNewGenerates: Number.POSITIVE_INFINITY });
            const fp = sessionTokenFingerprint(existing.sessionToken);
            serverLog(
              `player joined: ${existing.name} (${existing.id}, resume) `
              + `conn=${existing.connectionId.slice(0, 8)} prev=${previousConnectionId.slice(0, 8)} fp=${fp} `
              + `resumeCount=${existing.resumeCount}`,
            );
            this.events.emit('playerJoin', { playerId: existing.id, name: existing.name, firstJoin: false });
            this.buyer.restoreOverflow(existing.id, existing.inventory);
            if (!wasConnected && !wasGhost) this.notifyFriendsOfPresence(existing, 'joined');
            if (wasGhost) this.broadcastPresence(existing);
            this.ensureCosmeticPet(existing);
            this.syncRewardedToolOffer(existing);
            return { player: existing, resumed: true, previousConnectionId, connectionId };
          },
        };
      }
      const stored = (existingId ? this.storedPlayers[existingId] : undefined)
        ?? this.storedPlayerByToken(options.sessionToken);
      if (stored) {
        const lease = this.claimPlayerJoin(stored.id);
        const owns = () => this.playerJoinOwns(stored.id, lease);
        const restored = this.materializeStoredPlayer(stored, options.sink, options.name, false);
        const joinedAppearance = sanitizeRegisteredAppearance(options.appearance);
        if (joinedAppearance) restored.appearance = joinedAppearance;
        restored.joinCount += 1;
        restored.resumeCount += 1;
        return {
          player: restored,
          fresh: false,
          owns,
          publish: () => {
            if (!owns()) return this.supersededJoin();
            const live = this.players.get(stored.id);
            if (live && live !== restored) return this.supersededJoin();
            const connectionId = restored.connectionId;
            this.players.set(restored.id, restored);
            this.tokens.set(restored.sessionToken, restored.id);
            this.syncChunksFor(restored, { maxNewGenerates: Number.POSITIVE_INFINITY });
            serverLog(
              `player joined: ${restored.name} (${restored.id}, resume) `
              + `conn=${restored.connectionId.slice(0, 8)} fp=${sessionTokenFingerprint(restored.sessionToken)}`,
            );
            this.events.emit('playerJoin', { playerId: restored.id, name: restored.name, firstJoin: false });
            this.buyer.restoreOverflow(restored.id, restored.inventory);
            this.notifyFriendsOfPresence(restored, 'joined');
            this.ensureCosmeticPet(restored);
            this.syncRewardedToolOffer(restored);
            return { player: restored, resumed: true, connectionId };
          },
        };
      }
      if (!options.freshGuest) {
        return {
          error: 'Этот гостевой ключ не найден в этом мире.',
          code: 'unknown_guest',
        };
      }
    }

    const id = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();
    const name = options.name ?? `Player-${id.slice(0, 4)}`;
    const controller = new PlayerController({ position: this.spawn, yaw: 0, pitch: 0 });
    const inventory = createStarterInventory();
    const player = new ServerPlayer(
      id,
      sessionToken,
      name,
      controller,
      inventory,
      'survival',
      0,
      undefined,
      sanitizeRegisteredAppearance(options.appearance) ?? DEFAULT_PLAYER_APPEARANCE,
    );
    this.bindNameStyle(player);
    player.controller.creativeFlightAllowed = player.gamemode === 'creative';
    player.sink = options.sink;
    player.lastInputConnectionId = player.connectionId;
    const spawnChunkX = floorDiv(Math.floor(player.controller.position.x), 16);
    const spawnChunkZ = floorDiv(Math.floor(player.controller.position.z), 16);
    player.viewCx = spawnChunkX;
    player.viewCz = spawnChunkZ;
    player.viewRadius = this.config.chunkViewRadius;
    const lease = this.claimPlayerJoin(id);
    const connectionId = player.connectionId;
    return {
      player,
      fresh: true,
      owns: () => this.playerJoinOwns(id, lease),
      publish: () => {
        if (!this.playerJoinOwns(id, lease)) return this.supersededJoin();
        this.players.set(id, player);
        this.tokens.set(sessionToken, id);
        this.syncChunksFor(player, { maxNewGenerates: Number.POSITIVE_INFINITY });
        serverLog(
          `player joined: ${player.name} (${player.id}) conn=${player.connectionId.slice(0, 8)} `
          + `fp=${sessionTokenFingerprint(player.sessionToken)}`,
        );
        this.events.emit('playerJoin', { playerId: player.id, name: player.name, firstJoin: true });
        this.buyer.restoreOverflow(player.id, player.inventory);
        this.dirty = true;
        this.notifyFriendsOfPresence(player, 'joined');
        this.ensureCosmeticPet(player);
        player.lastActivityAt = this.nowMs();
        player.rewardedToolOfferClockAt = this.nowMs();
        return { player, resumed: false, connectionId };
      },
    };
  }

  /**
   * Online friends hear one ordinary system chat line on a real presence edge.
   * Join uses the offline → connected transition. Leave runs only after
   * `disconnect` has accepted the current connectionId.
   */
  private notifyFriendsOfPresence(player: ServerPlayer, state: 'joined' | 'left'): void {
    const text = state === 'joined' ? friendJoinChatText(player.name) : friendLeaveChatText(player.name);
    const messageId = crypto.randomUUID();
    for (const target of this.connectedPlayers()) {
      if (target.id === player.id) continue;
      if (!this.friends.isFriend(target.id, player.id)) continue;
      this.sendTo(target, {
        type: 'chat',
        messageId,
        from: 'server',
        playerId: 'server',
        text,
        kind: 'system',
      });
    }
  }

  /**
   * Command target only. One stored or online identity, or a rejection.
   * Authorization never calls this.
   */
  resolvePermissionSubject(target: string): { ok: true; playerId: string; name: string } | { ok: false; error: string } {
    const trimmed = target.trim();
    if (!trimmed || trimmed.length > 80 || /\s/.test(trimmed)) return { ok: false, error: 'Unknown player.' };
    const wanted = trimmed.toLowerCase();
    const rows: { id: string; name: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string, name: string) => {
      if (!isPlayerId(id)) return;
      const canonical = canonicalPlayerId(id);
      if (seen.has(canonical)) return;
      seen.add(canonical);
      rows.push({ id: canonical, name });
    };
    for (const player of this.players.values()) add(player.id, player.name);
    for (const stored of Object.values(this.storedPlayers)) add(stored.id, stored.name);
    const byId = rows.filter((row) => row.id === wanted);
    if (byId.length === 1) return { ok: true, playerId: byId[0]!.id, name: byId[0]!.name };
    if (byId.length > 1) return { ok: false, error: 'Ambiguous player. Use the player id.' };
    const byName = rows.filter((row) => row.name.toLowerCase() === wanted);
    if (byName.length === 1) return { ok: true, playerId: byName[0]!.id, name: byName[0]!.name };
    if (byName.length > 1) return { ok: false, error: 'Ambiguous player. Use the player id.' };
    return { ok: false, error: 'Unknown player.' };
  }

  findPlayerIdentity(idOrName: string): { id: string; name: string; connected: boolean } | undefined {
    const direct = this.players.get(idOrName);
    if (direct) return { id: direct.id, name: direct.name, connected: direct.connected };
    const lower = idOrName.toLowerCase();
    for (const player of this.players.values()) {
      if (player.name.toLowerCase() === lower) {
        return { id: player.id, name: player.name, connected: player.connected };
      }
    }
    const storedDirect = this.storedPlayers[idOrName];
    if (storedDirect) return { id: storedDirect.id, name: storedDirect.name, connected: false };
    for (const stored of Object.values(this.storedPlayers)) {
      if (stored.name.toLowerCase() === lower) {
        return { id: stored.id, name: stored.name, connected: false };
      }
    }
    return undefined;
  }

  openAuction(playerId: string, view: AuctionView): void {
    const player = this.players.get(playerId);
    if (!player || !player.connected) return;
    if (view === 'browse') this.auction.openBrowse(playerId);
    else if (view === 'sell') this.auction.openSell(playerId);
    else this.auction.openMine(playerId);
    this.flushAuction(player);
  }

  handleAuctionAction(
    player: ServerPlayer,
    message: ClientAuctionActionMessage,
    source?: { readonly connectionId?: string },
  ): void {
    if (!this.hasAuctionPermission(player, message.action)) {
      this.sendTo(player, {
        type: 'auction',
        screen: 'closed',
        title: '',
        search: '',
        page: 1,
        totalPages: 1,
        totalCount: 0,
        listings: [],
        message: 'Недостаточно прав для выполнения этой команды.',
      });
      return;
    }
    if (source?.connectionId && source.connectionId !== player.connectionId) return;
    this.auction.expireDue();
    this.auction.noteViewSeq(player.id, message.viewSeq);
    const catalogAction = message.action === 'search'
      || message.action === 'page'
      || message.action === 'category'
      || message.action === 'sort'
      || message.action === 'history_filter'
      || message.action === 'tab';
    if (catalogAction && this.auction.isStaleView(player.id, message.viewSeq)) return;
    const session = this.auction.session(player.id);
    session.message = undefined;
    const action = message.action;
    if (action === 'close') {
      this.auction.closeSession(player.id);
      this.menuReturn.delete(player.id);
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'search') {
      this.auction.setSearch(player.id, message.search ?? '');
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'page') {
      this.auction.setPage(player.id, message.page ?? session.page);
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'category') {
      this.auction.setCategory(player.id, message.category ?? 'all');
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'sort') {
      this.auction.setSort(player.id, message.sort ?? 'newest');
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'history_filter') {
      this.auction.setHistoryFilter(player.id, message.historyFilter ?? 'all');
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'tab') {
      const view = message.view;
      if (view === 'mine') this.auction.openMine(player.id);
      else if (view === 'history') this.auction.openHistory(player.id);
      else if (view === 'sell') this.auction.openSell(player.id);
      else this.auction.openBrowse(player.id, session.search);
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'refresh') {
      session.message = undefined;
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'back') {
      if (session.screen === 'buy') this.auction.openBrowse(player.id, session.search);
      else if (session.screen === 'sell-confirm') this.auction.openSell(player.id);
      else if (session.screen === 'manage' || session.screen === 'claim' || session.screen === 'relist') {
        this.auction.openMine(player.id);
      } else {
        this.auction.closeSession(player.id);
      }
      if (this.auction.session(player.id).screen === 'closed') {
        this.tryRestoreMenu(player);
        if (this.menuSessions.has(player.id)) {
          this.notePlayerActivity(player);
          return;
        }
      }
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'select' && message.listingId) {
      const listing = this.auction.getListing(message.listingId);
      const fromMine = session.screen === 'mine'
        || session.screen === 'manage'
        || session.screen === 'claim'
        || session.screen === 'relist';
      if (!listing) {
        if (fromMine) this.auction.openMine(player.id);
        else this.auction.openBrowse(player.id, session.search);
        this.auction.session(player.id).message = 'Этот товар уже продан.';
        this.flushAuction(player);
        return;
      }
      if (fromMine) {
        session.listingId = listing.listingId;
        session.screen = listing.status === 'ACTIVE' ? 'manage' : 'claim';
        session.priceText = String(listing.price);
      } else if (listing.sellerPlayerId === player.id) {
        session.message = 'Нельзя купить собственный товар.';
        this.flushAuction(player);
        return;
      } else {
        session.listingId = listing.listingId;
        session.screen = 'buy';
      }
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'buy' && (message.listingId || session.listingId)) {
      const listingId = message.listingId ?? session.listingId!;
      const existing = this.auction.getListing(listingId);
      if (this.trackedTransferBlocked(readItemInstanceId(existing?.item))) {
        session.message = IDENTITY_TRANSFER_BLOCKED;
        this.flushAuction(player);
        return;
      }
      const purchaseRequest = clientMoneyRequest(
        message.clientRequestId,
        'economy.auction_purchase',
        player.id,
        { listingId },
      );
      const result = this.auction.buyListing(player.id, player.name, player.inventory, listingId, purchaseRequest);
      const finishBuy = (bought: Awaited<typeof result>): void => {
        if (!bought.ok) {
          session.message = bought.error;
          if (bought.error === 'Этот товар уже продан.' || bought.error === 'Срок продажи этого товара истёк.') {
            session.screen = 'browse';
            session.listingId = undefined;
          }
          this.flushAuction(player);
          return;
        }
        player.inventoryDirty = true;
        this.flushPlayerInventory(player);
        const search = session.search;
        const page = session.page;
        this.auction.openBrowse(player.id, search);
        this.auction.session(player.id).page = page;
        const seller = this.players.get(bought.listing!.sellerPlayerId);
        if (seller?.connected) {
          this.sendTo(seller, {
            type: 'chat',
            from: 'server',
            playerId: 'server',
            text: `${player.name} купил ваш лот за ${formatMegacoins(bought.listing!.price)}.`,
            kind: 'system',
          });
        }
        this.notePlayerActivity(player);
        this.flushAuction(player);
        if (bought.listing) {
          const price = bought.listing.price;
          this.clan.noteQuestEvent({ eventId: `ah:${listingId}:buyer`, playerId: player.id, metric: 'completed_auction_transactions', amount: 1 });
          this.clan.noteQuestEvent({ eventId: `ah:${listingId}:buy`, playerId: player.id, metric: 'successful_auction_purchases', amount: 1 });
          this.clan.noteQuestEvent({ eventId: `ah:${listingId}:volb`, playerId: player.id, metric: 'auction_currency_volume', amount: price });
          this.clan.noteQuestEvent({ eventId: `ah:${listingId}:seller`, playerId: bought.listing.sellerPlayerId, metric: 'completed_auction_transactions', amount: 1 });
          this.clan.noteQuestEvent({ eventId: `ah:${listingId}:sale`, playerId: bought.listing.sellerPlayerId, metric: 'successful_auction_sales', amount: 1 });
          this.clan.noteQuestEvent({ eventId: `ah:${listingId}:vols`, playerId: bought.listing.sellerPlayerId, metric: 'auction_currency_volume', amount: price });
        }
      };
      if (isPromise(result)) {
        this.money.track?.(result.then(finishBuy, () => finishBuy({ ok: false, error: 'Экономика временно недоступна.' })));
        return;
      }
      finishBuy(result);
      return;
    }
    if (action === 'select_slot' && message.slot !== undefined) {
      const result = this.auction.selectSellSlot(player.id, player.inventory, message.slot);
      if (!result.ok) this.auction.session(player.id).message = result.error;
      else this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'set_amount' && message.amount !== undefined) {
      const current = session.slot !== undefined ? player.inventory.getSlot(session.slot) : undefined;
      const max = current?.count ?? session.expectedItem?.count ?? 1;
      session.amount = Math.max(1, Math.min(message.amount, max));
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'set_price') {
      session.priceText = typeof message.price === 'string' || typeof message.price === 'number'
        ? String(message.price)
        : '';
      this.notePlayerActivity(player);
      return;
    }
    if (action === 'create') {
      const amount = message.amount ?? session.amount;
      const slot = message.slot ?? session.slot;
      const priceRaw = message.price ?? session.priceText;
      const priceError = auctionPriceError(priceRaw);
      if (slot === undefined || amount === undefined) {
        session.message = 'Предмет больше недоступен для продажи.';
        this.flushAuction(player);
        return;
      }
      if (priceError) {
        session.message = priceError;
        this.flushAuction(player);
        return;
      }
      const parsedPrice = parseAuctionPrice(priceRaw)!;
      const held = slot !== undefined ? player.inventory.getSlot(slot) : undefined;
      if (this.trackedTransferBlocked(readItemInstanceId(held))) {
        session.message = IDENTITY_TRANSFER_BLOCKED;
        this.flushAuction(player);
        return;
      }
      const connectionId = source?.connectionId ?? player.connectionId;
      const revisionBefore = player.inventory.revision;
      const origin = this.auctionOrigin(player.id);
      const result = this.auction.createListing(
        player.id,
        player.name,
        player.inventory,
        slot,
        amount,
        parsedPrice,
        session.expectedItem,
        this.auctionLimitFor(player),
      );
      this.settleAuction(result, (done) => {
        this.completeAuction(player, connectionId, revisionBefore, origin, done, () => {
          this.auction.openSell(player.id);
          this.auction.session(player.id).message = 'Товар выставлен на аукцион.';
          this.flushAuction(player);
        }, done.error ?? 'Предмет больше недоступен для продажи.');
      });
      return;
    }
    if (action === 'cancel' && (message.listingId || session.listingId)) {
      const result = this.auction.cancelListing(player.id, message.listingId ?? session.listingId!);
      this.auction.openMine(player.id);
      this.auction.session(player.id).message = result.ok
        ? 'Товар снят с продажи. Заберите его в списке лотов.'
        : result.error;
      if (result.ok) this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'relist' && (message.listingId || session.listingId)) {
      const listingId = message.listingId ?? session.listingId!;
      if (session.screen !== 'relist' && !message.price) {
        const listing = this.auction.getListing(listingId);
        if (!listing || listing.sellerPlayerId !== player.id || listing.status !== 'ACTIVE') {
          session.message = 'Этот товар уже продан.';
          this.auction.openMine(player.id);
          this.flushAuction(player);
          return;
        }
        session.listingId = listingId;
        session.screen = 'relist';
        session.priceText = String(listing.price);
        this.notePlayerActivity(player);
        this.flushAuction(player);
        return;
      }
      const priceError = auctionPriceError(message.price ?? session.priceText);
      if (priceError) {
        session.message = priceError;
        this.flushAuction(player);
        return;
      }
      const parsedPrice = parseAuctionPrice(message.price ?? session.priceText)!;
      const result = this.auction.relist(
        player.id,
        listingId,
        parsedPrice,
      );
      if (!result.ok) {
        session.message = result.error;
        this.flushAuction(player);
        return;
      }
      this.auction.openMine(player.id);
      this.auction.session(player.id).message = 'Товар выставлен заново.';
      this.notePlayerActivity(player);
      this.flushAuction(player);
      return;
    }
    if (action === 'claim' && (message.listingId || session.listingId)) {
      const connectionId = source?.connectionId ?? player.connectionId;
      const revisionBefore = player.inventory.revision;
      const origin = this.auctionOrigin(player.id);
      const result = this.auction.claimListing(
        player.id,
        player.inventory,
        message.listingId ?? session.listingId!,
      );
      this.settleAuction(result, (done) => {
        this.completeAuction(player, connectionId, revisionBefore, origin, done, () => {
          this.auction.openMine(player.id);
          this.auction.session(player.id).message = 'Предмет возвращён в инвентарь.';
          this.flushAuction(player);
        }, done.error ?? 'Этот товар уже продан.');
      });
      return;
    }
    this.flushAuction(player);
  }

  private settleAuction(result: AuctionResult | Promise<AuctionResult>, finish: (done: AuctionResult) => void): void {
    if (!isPromise(result)) {
      finish(result);
      return;
    }
    const guarded = result.then(
      (done) => finish(done),
      () => finish({ ok: false, error: 'Сохранение не завершилось. Предмет не потерян.' }),
    );
    this.money.track?.(guarded);
  }

  private auctionOrigin(playerId: string): { screen: string; search: string; page: number; listingId?: string } {
    const session = this.auction.session(playerId);
    return {
      screen: session.screen,
      search: session.search,
      page: session.page,
      listingId: session.listingId,
    };
  }

  private completeAuction(
    player: ServerPlayer,
    connectionId: string,
    revisionBefore: number,
    origin: { screen: string; search: string; page: number; listingId?: string },
    done: AuctionResult,
    present: () => void,
    failure: string,
  ): void {
    const live = this.players.get(player.id);
    if (live?.connected && (live.inventory.revision !== revisionBefore || live.inventoryDirty)) {
      live.inventoryDirty = true;
      this.flushPlayerInventory(live);
    }
    if (!this.auctionCallerCurrent(player, connectionId)) return;
    if (!this.auctionOriginCurrent(player, origin)) return;
    if (!done.ok) {
      this.noteAuction(player, failure);
      return;
    }
    this.notePlayerActivity(player);
    present();
  }

  private auctionCallerCurrent(player: ServerPlayer, connectionId: string): boolean {
    const live = this.players.get(player.id);
    return Boolean(live?.connected && live === player && live.connectionId === connectionId);
  }

  private auctionOriginCurrent(
    player: ServerPlayer,
    origin: { screen: string; search: string; page: number; listingId?: string },
  ): boolean {
    if (this.menuSessions.has(player.id)) return false;
    const session = this.auction.session(player.id);
    return session.screen !== 'closed'
      && session.screen === origin.screen
      && session.search === origin.search
      && session.page === origin.page
      && session.listingId === origin.listingId;
  }

  private auctionScreenCurrent(player: ServerPlayer): boolean {
    if (this.menuSessions.has(player.id)) return false;
    return this.auction.session(player.id).screen !== 'closed';
  }

  private noteAuction(player: ServerPlayer, message: string): void {
    if (!this.auctionScreenCurrent(player)) return;
    this.auction.session(player.id).message = message;
    this.flushAuction(player);
  }

  private hasAuctionPermission(player: ServerPlayer, action: ClientAuctionActionMessage['action']): boolean {
    const node = action === 'buy' || action === 'select' ? 'auction.buy'
      : action === 'select_slot' || action === 'set_amount' || action === 'set_price' || action === 'create'
        ? 'auction.sell'
        : action === 'cancel' || action === 'relist' || action === 'claim' ? 'auction.list'
          : 'auction.use';
    return this.permissions.has(player.id, node);
  }

  private flushAuction(player: ServerPlayer): void {
    this.auction.noteListingLimit(player.id, this.auctionLimitFor(player));
    this.sendTo(player, this.auction.buildMessage(player.id, player.inventory));
  }

  openClan(playerId: string, view: ClanView, extra?: string): ClanResult | void {
    const player = this.players.get(playerId);
    if (!player || !player.connected) return { ok: false, error: 'Игрок не в сети.' };
    this.money.rememberName(player.id, player.name);
    this.clan.purgeExpired();
    let result: ClanResult = { ok: true };
    if (view === 'ranking') this.clan.openRanking(playerId);
    else if (view === 'create') result = this.clan.openCreate(playerId);
    else if (view === 'delete') result = this.clan.openDelete(playerId);
    else if (view === 'add') result = this.clan.openAdd(playerId);
    else if (view === 'accept') result = this.clan.openAccept(playerId, {
      allowInClan: this.clan.session(playerId).openedFromMenu === true,
    });
    else if (view === 'leave') result = this.clan.openLeave(playerId);
    else if (view === 'makeleader') result = this.clan.openMakeLeader(playerId);
    else if (view === 'mine') result = this.clan.openMyClan(playerId);
    else result = this.clan.openKick(playerId, extra ?? '');
    if (!result.ok) return result;
    this.flushClan(player);
    return result;
  }

  handleClanAction(player: ServerPlayer, message: ClientClanActionMessage): void {
    if (!this.hasClanPermission(player, message.action)) {
      const session = this.clan.session(player.id);
      if (session.screen !== 'closed') {
        session.message = 'Недостаточно прав для выполнения этой команды.';
        this.flushClan(player);
        return;
      }
      this.sendTo(player, {
        type: 'clan',
        screen: 'closed',
        title: '',
        search: '',
        page: 1,
        totalPages: 1,
        totalCount: 0,
        clans: [],
        message: 'Недостаточно прав для выполнения этой команды.',
      });
      return;
    }
    this.money.rememberName(player.id, player.name);
    const beforeIds = new Set(this.clan.playerClan(player.id)?.memberIds ?? []);
    const isClose = message.action === 'close';
    const bannersBefore = JSON.stringify(this.clan.bannerSnapshot());
    const clanOutcome = this.clan.handleAction(player.id, message);
    const finishClan = (ok: boolean): void => {
      if (ok) this.notePlayerActivity(player);
      if (isClose) this.menuReturn.delete(player.id);
      const afterIds = new Set(this.clan.playerClan(player.id)?.memberIds ?? []);
      const notify = new Set<string>([...beforeIds, ...afterIds, player.id]);
      const restoring = !isClose && this.clan.session(player.id).screen === 'closed' && this.menuReturn.has(player.id);
      for (const playerId of notify) {
        if (restoring && playerId === player.id) continue;
        const other = this.players.get(playerId);
        if (other?.connected) {
          this.syncClanPlayAttribution(other);
          this.flushClan(other);
        }
      }
      if (restoring) this.tryRestoreMenu(player);
      if (JSON.stringify(this.clan.bannerSnapshot()) !== bannersBefore) this.broadcastClanBanners();
    };
    if (isPromise(clanOutcome)) {
      const work = clanOutcome.then((ok) => finishClan(ok === true), () => finishClan(false));
      this.money.track?.(work);
      return;
    }
    finishClan(clanOutcome === true);
  }

  private hasClanPermission(player: ServerPlayer, action: ClientClanActionMessage['action']): boolean {
    const node = action === 'confirm_create' || action === 'create' || action === 'select_icon' || action === 'set_name' || action === 'cancel_create'
      ? 'clan.create'
      : action === 'confirm_delete' || action === 'cancel_delete'
        ? 'clan.delete'
        : action === 'select_player' || action === 'confirm_invite' || action === 'cancel_invite'
          || action === 'set_invite_name' || action === 'invite_by_name'
          ? 'clan.add'
          : action === 'select_invitation' || action === 'confirm_accept' || action === 'cancel_accept'
            || action === 'reject_invitation'
            ? 'clan.accept'
            : action === 'confirm_leave' || action === 'cancel_leave'
              ? 'clan.leave'
              : action === 'confirm_makeleader' || action === 'cancel_makeleader'
                || action === 'promote_veteran' || action === 'demote_veteran'
                || action === 'transfer_leader' || action === 'confirm_transfer_leader' || action === 'cancel_transfer_leader'
                ? 'clan.makeleader'
                : action === 'kick' || action === 'confirm_kick' || action === 'cancel_kick'
                  ? 'clan.kick'
                  : action === 'open_requests' || action === 'select_request' || action === 'confirm_accept_request' || action === 'cancel_accept_request'
                    ? 'clan.add'
                    : 'clan.use';
    return this.permissions.has(player.id, node);
  }

  private flushClan(player: ServerPlayer): void {
    this.sendTo(player, this.clan.buildMessage(player.id));
  }

  broadcastBuyers(): void {
    this.broadcast({ type: 'buyers', buyers: this.buyer.networkBuyers() });
    this.flushAffectedBuyers();
  }

  private flushAffectedBuyers(): void {
    for (const playerId of this.buyer.takeAffectedPlayers()) {
      const player = this.players.get(playerId);
      if (!player?.connected) continue;
      this.buyer.restoreOverflow(player.id, player.inventory);
      this.flushPlayerInventory(player);
      this.flushBuyer(player);
    }
  }

  openBuyerAdmin(playerId: string, buyerId: string): void {
    const player = this.players.get(playerId);
    if (!player || !player.connected) return;
    if (!this.hasBuyerPermission(player, 'buyer.edit')) return;
    this.buyer.openAdmin(playerId, buyerId, player.inventory);
    this.flushBuyer(player);
  }

  interactBuyer(player: ServerPlayer, buyerId: string): void {
    const buyer = this.buyer.get(buyerId) ?? this.buyer.findByHologram(buyerId);
    if (!buyer) return;
    const eye = player.controller.eyePosition();
    if (!playerCanReachBuyer(eye, buyer, PLAYER_NET_REACH)) return;
    const canEdit = this.hasBuyerPermission(player, 'buyer.edit');
    const canUse = this.hasBuyerPermission(player, 'buyer.use');
    if (canEdit) {
      this.buyer.openAdmin(player.id, buyer.id, player.inventory);
      this.notePlayerActivity(player);
      this.flushBuyer(player);
      return;
    }
    if (!canUse) {
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: 'Недостаточно прав для выполнения этой команды.',
        kind: 'error',
      });
      return;
    }
    this.buyer.openTrade(player.id, buyer.id, player.inventory);
    this.notePlayerActivity(player);
    this.flushBuyer(player);
  }

  handleBuyerAction(player: ServerPlayer, message: ClientBuyerActionMessage): void {
    const can = {
      edit: this.hasBuyerPermission(player, 'buyer.edit'),
      delete: this.hasBuyerPermission(player, 'buyer.delete'),
      use: this.hasBuyerPermission(player, 'buyer.use'),
    };
    if (message.action !== 'close' && !can.use && !can.edit) {
      this.sendTo(player, {
        type: 'buyer',
        screen: 'closed',
        title: '',
        buyerId: '',
        name: '',
        hologramText: '',
        priceText: '',
        quantity: 0,
        maxQuantity: 0,
        total: 0,
        totalLabel: '',
        configured: false,
        message: 'Недостаточно прав для выполнения этой команды.',
      });
      return;
    }
    if (message.action === 'sell' && this.buyerSaleBlocked(player.id)) {
      const session = this.buyer.session(player.id);
      if (session) session.message = IDENTITY_TRANSFER_BLOCKED;
      this.flushBuyer(player);
      return;
    }
    const sold = message.action === 'sell' ? this.buyer.unsavedTradeSlot(player.id) : null;
    const result = this.buyer.handleAction(player.id, player.inventory, message, can);
    const finishBuyer = (done: Awaited<typeof result>): void => {
    if (done.ok) this.notePlayerActivity(player);
    if (sold && done.ok !== false && !this.buyer.unsavedTradeSlot(player.id)) {
      this.resources.noteSink(sold.itemId, sold.count, 'buyer-sale', done.consumedSettlementId);
    }
    if (done.inventoryDirty) this.flushPlayerInventory(player);
    if (done.broadcast) this.broadcastBuyers();
    if (done.chat) {
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: done.chat,
        kind: 'system',
      });
    }
    if (done.openHologramEditor && done.buyer) {
      this.openBuyerHologramEditor(player, done.buyer.hologramName);
      return;
    }
    this.flushBuyer(player);
    };
    if (isPromise(result)) {
      this.money.track?.(result.then(finishBuyer, () => finishBuyer({ ok: false, error: 'Экономика временно недоступна.' })));
      return;
    }
    finishBuyer(result);
  }

  private openBuyerHologramEditor(player: ServerPlayer, hologramName: string): void {
    const hologram = this.holograms.get(hologramName);
    const owner = this.buyer.findByHologram(hologramName);
    if (!hologram || !hologram.enabled || !owner) {
      this.flushBuyer(player);
      return;
    }
    if (!this.hasBuyerPermission(player, 'buyer.edit')) {
      this.sendHologramPermissionDenied(player);
      this.flushBuyer(player);
      return;
    }
    this.sendTo(player, { type: 'hologram_editor', hologram: toNetworkHologram(hologram) });
  }

  private hasBuyerPermission(player: ServerPlayer, node: string): boolean {
    return this.permissions.has(player.id, node);
  }

  private flushBuyer(player: ServerPlayer): void {
    this.sendTo(player, this.buyer.buildMessage(player.id, player.inventory));
  }

  openGameMenu(playerId: string, screen: GameMenuScreenKind = 'root'): void {
    const player = this.players.get(playerId);
    if (!player?.connected) return;
    const session = this.menuSessions.get(playerId) ?? createMenuSession();
    session.screen = screen === 'closed' ? 'root' : screen;
    session.message = undefined;
    this.menuSessions.set(playerId, session);
    this.flushMenu(player);
  }

  handleMenuAction(player: ServerPlayer, message: ClientMenuActionMessage): void {
    this.money.rememberName(player.id, player.name);
    if (message.action === 'close') {
      this.menuSessions.delete(player.id);
      this.menuReturn.delete(player.id);
      this.notePlayerActivity(player);
      this.sendTo(player, closedMenuMessage());
      return;
    }
    const session = this.menuSessions.get(player.id) ?? createMenuSession();
    this.menuSessions.set(player.id, session);
    session.message = undefined;
    if (this.isReferralMenuAction(message)) {
      void this.handleReferralMenu(player, session, message);
      return;
    }
    if (this.applyMenuOutcome(player, session, applyGameMenuAction(this.menuHost(), this.menuPlayer(player), session, message))) {
      this.notePlayerActivity(player);
    }
  }

  handleTradeAction(player: ServerPlayer, message: ClientTradeActionMessage): void {
    if (message.tradeId !== undefined && message.tradeId !== this.trade.sessionFor(player.id)?.tradeId) return;
    if (message.action === 'click_slot') {
      if (!message.tradeId || !message.button) return;
      const result = this.trade.clickSlot(player.id, message.tradeId, message.slot, message.tradeSlot, message.button);
      if (result.ok) {
        this.notePlayerActivity(player);
        this.flushTradeResult(result);
      } else this.flushTrade(player, { message: result.error });
      return;
    }
    if (message.action === 'close' || message.action === 'cancel') {
      const result = this.trade.cancel(player.id);
      if (result.ok) this.notePlayerActivity(player);
      this.flushTradeResult(result);
      return;
    }
    if (message.action === 'accept' && this.tradeAcceptBlocked(player.id)) {
      const session = this.trade.sessionFor(player.id);
      this.flushTradeResult(
        { affected: session ? [session.playerA, session.playerB] : [player.id] },
        IDENTITY_TRANSFER_BLOCKED,
      );
      return;
    }
    const result = message.action === 'put_item'
      ? this.trade.putItem(player.id, message.slot ?? -1, message.tradeSlot)
      : message.action === 'return_item'
        ? this.trade.returnItem(player.id, message.tradeSlot ?? -1)
        : message.action === 'set_money'
          ? this.trade.setMoney(player.id, message.money ?? 0)
          : message.action === 'ready'
            ? this.trade.ready(player.id)
            : this.trade.accept(player.id, message.clientRequestId);
    const finishTrade = (done: Awaited<typeof result>): void => {
      if (done.ok) this.notePlayerActivity(player);
      if (!done.ok && !done.affected?.length) this.flushTrade(player, { message: done.error });
      else this.flushTradeResult(done, done.ok ? undefined : done.error);
    };
    if (isPromise(result)) {
      this.money.track?.(result.then(finishTrade, () => finishTrade({ ok: false, error: 'Экономика временно недоступна.' })));
      return;
    }
    finishTrade(result);
  }

  private menuPlayer(player: ServerPlayer): MenuPlayer {
    return {
      id: player.id,
      name: player.name,
      x: player.controller.position.x,
      y: player.controller.position.y,
      z: player.controller.position.z,
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
      dimension: player.dimension,
    };
  }

  private menuHost(): MenuActionHost {
    return {
      homes: this.homes,
      friends: this.friends,
      trade: this.trade,
      clan: this.clan,
      notifications: this.notifications,
      worldId: this.worldId,
      maxHomesFor: (entry) => {
        const live = this.players.get(entry.id);
        return live ? this.maxHomesFor(live) : HOME_MAX_DEFAULT;
      },
      loadClaims: () => this.loadClaimStore(),
      saveClaims: (store) => this.saveClaimStore(store),
      findOwnedClaim: (entry, claimId) => {
        const live = this.players.get(entry.id);
        return live ? this.findOwnedClaim(live, claimId) : undefined;
      },
      resolvePlayer: (target) => this.resolvePermissionSubject(target),
      duels: this.duels,
      reloadDonation: () => {
        this.donation.load();
      },
      deathPoint: (entry) => {
        const last = this.teleportHistory.peekDeath(entry.id);
        if (!last || last.worldId !== this.worldId) return undefined;
        return { x: last.x, y: last.y, z: last.z };
      },
      liveCosmeticPet: (entry) => this.liveCosmeticPet(entry.id),
      dimensionOf: (playerId) => this.players.get(playerId)?.dimension ?? 'overworld',
    };
  }

  private applyMenuOutcome(
    player: ServerPlayer,
    session: GameMenuSession,
    outcome: ReturnType<typeof applyGameMenuAction>,
  ): boolean {
    if (outcome.kind === 'flush') {
      this.flushMenu(player);
      return !session.message;
    }
    if (outcome.kind === 'close') {
      this.menuSessions.delete(player.id);
      this.sendTo(player, closedMenuMessage());
      return true;
    }
    if (outcome.kind === 'spawn') {
      const spawn = this.worldView.spawn();
      const result = this.teleports.schedule(player.id, {
        x: spawn[0], y: spawn[1], z: spawn[2], dimension: 'overworld',
      }, 'spawn', {
        warmupMs: Number(this.pluginConfig.get('spawn', 'warmupSeconds', 0)) * 1000,
        cooldownMs: Number(this.pluginConfig.get('spawn', 'cooldownSeconds', 5)) * 1000,
        cancelOnMove: Boolean(this.pluginConfig.get('spawn', 'cancelOnMove', true)),
        cancelOnDamage: Boolean(this.pluginConfig.get('spawn', 'cancelOnDamage', true)),
      });
      if (!result.ok) {
        session.message = result.error ?? 'Teleport failed.';
        this.flushMenu(player);
        return false;
      }
      this.menuSessions.delete(player.id);
      this.sendTo(player, closedMenuMessage());
      return true;
    }
    if (outcome.kind === 'home-teleport') {
      const dest = this.homes.get(player.id, outcome.name);
      if (!dest) {
        session.message = HOME_MISSING_ERROR;
        this.flushMenu(player);
        return false;
      }
      const result = this.teleports.schedule(player.id, {
        x: dest.x, y: dest.y, z: dest.z, yaw: dest.yaw, pitch: dest.pitch,
        dimension: dimensionFromStoredWorldId(dest.worldId),
      }, 'home', {
        warmupMs: Number(this.pluginConfig.get('home', 'warmupSeconds', 0)) * 1000,
        cooldownMs: Number(this.pluginConfig.get('home', 'cooldownSeconds', 5)) * 1000,
        cancelOnMove: Boolean(this.pluginConfig.get('home', 'cancelOnMove', true)),
        cancelOnDamage: Boolean(this.pluginConfig.get('home', 'cancelOnDamage', true)),
      });
      if (!result.ok) {
        session.message = result.error ?? 'Teleport failed.';
        this.flushMenu(player);
        return false;
      }
      this.menuSessions.delete(player.id);
      this.sendTo(player, closedMenuMessage());
      return true;
    }
    if (outcome.kind === 'friend-teleport') {
      const target = this.players.get(outcome.playerId);
      if (!target?.connected) {
        session.message = 'Игрок не в сети.';
        this.flushMenu(player);
        return false;
      }
      const result = this.teleports.schedule(player.id, {
        x: target.controller.position.x,
        y: target.controller.position.y,
        z: target.controller.position.z,
        yaw: target.controller.yaw,
        pitch: target.controller.pitch,
        dimension: target.dimension,
      }, 'friends', { warmupMs: 0, cooldownMs: 0, cancelOnMove: false, cancelOnDamage: false });
      if (!result.ok) {
        session.message = result.error ?? 'Teleport failed.';
        this.flushMenu(player);
        return false;
      }
      this.menuSessions.delete(player.id);
      this.sendTo(player, closedMenuMessage());
      return true;
    }
    if (outcome.kind === 'open-friend-chat') {
      if (!this.friends.isFriend(player.id, outcome.friendId)) {
        session.screen = 'friends';
        session.activeFriendId = undefined;
        session.message = DIRECT_MESSAGE_NOT_FRIEND_ERROR;
        this.flushMenu(player);
        return false;
      }
      session.screen = 'friend-chat';
      session.activeFriendId = outcome.friendId;
      this.directMessages.markReadThroughLatest(player.id, outcome.friendId);
      this.flushMenu(player);
      this.sendFriendHistory(player, outcome.friendId);
      return true;
    }
    if (outcome.kind === 'open-clan') {
      this.clan.markOpenedFromMenu(player.id, outcome.view);
      const result = this.openClan(player.id, outcome.view);
      if (!result || result.ok === false) {
        const clanSession = this.clan.session(player.id);
        clanSession.openedFromMenu = undefined;
        clanSession.menuEntry = undefined;
        session.message = result && 'error' in result ? (result.error ?? 'Не удалось открыть клан.') : 'Не удалось открыть клан.';
        this.flushMenu(player);
        return false;
      }
      this.menuReturn.set(player.id, 'clans');
      this.menuSessions.delete(player.id);
      return true;
    }
    if (outcome.kind === 'open-auction') {
      this.menuReturn.set(player.id, 'auction');
      this.menuSessions.delete(player.id);
      this.auction.markOpenedFromMenu(player.id);
      this.openAuction(player.id, outcome.view);
      return true;
    }
    if (outcome.kind === 'trade-session') {
      this.menuSessions.delete(player.id);
      this.flushActiveTrades(outcome.affected);
      return true;
    }
    if (outcome.kind === 'refresh-players') {
      this.flushMenuPlayers([...new Set([player.id, ...outcome.affected])]);
      return true;
    }
    if (outcome.kind === 'donate-command') {
      session.screen = outcome.screen;
      const result = this.runPlayerCommand(player, outcome.command);
      session.message = result.lines.join(' ');
      if (result.ok && outcome.closeOnSuccess) {
        this.menuSessions.delete(player.id);
        this.sendTo(player, closedMenuMessage());
        return true;
      }
      this.flushMenu(player);
      return result.ok;
    }
    this.flushMenuPlayers(outcome.affected);
    this.flushActiveTrades(outcome.affected);
    return true;
  }

  private tryRestoreMenu(player: ServerPlayer): void {
    const screen = this.menuReturn.get(player.id);
    if (!screen) return;
    this.menuReturn.delete(player.id);
    this.openGameMenu(player.id, screen);
  }

  private maxHomesFor(player: ServerPlayer): number {
    const def = Number(this.pluginConfig.get('home', 'maxHomesDefault', HOME_MAX_DEFAULT));
    const vip = Number(this.pluginConfig.get('home', 'maxHomesVip', 4));
    const premium = Number(this.pluginConfig.get('home', 'maxHomesPremium', 5));
    const has = (node: string) => this.permissions.has(player.id, node);
    return resolveHomeLimit({
      donation: this.donation.limit(player.id, 'homes'),
      operator: this.isOperator(player),
      wildcard: has('home.*'),
      multiple: has('home.multiple'),
      premiumNode: has('home.limit.premium'),
      configuredDefault: def,
      configuredVip: vip,
      configuredPremium: premium,
    });
  }

  private loadClaimStore() {
    return migrateClaimStore(this.pluginStore.load('claims/claims', { claims: [] }), this.worldId);
  }

  private saveClaimStore(store: ReturnType<WorldInstance['loadClaimStore']>): void {
    this.pluginStore.save('claims/claims', store);
    this.dirty = true;
  }

  private findOwnedClaim(player: ServerPlayer, claimId: string) {
    const id = canonicalPlayerId(player.id);
    return this.loadClaimStore().claims.find((claim) => claim.id === claimId && (
      claim.owner === id || this.permissions.has(player.id, 'claim.admin') || this.permissions.isOperator(player.id)
    ));
  }

  private flushMenu(player: ServerPlayer): void {
    this.sendTo(player, this.buildMenuMessage(player));
  }

  private flushMenuPlayers(ids: readonly string[]): void {
    for (const id of ids) {
      const other = this.players.get(id);
      if (other?.connected && this.menuSessions.has(id)) this.flushMenu(other);
    }
  }

  private flushActiveTrades(ids: readonly string[]): void {
    for (const id of ids) {
      const other = this.players.get(id);
      if (!other?.connected) continue;
      if (this.trade.sessionFor(id)) {
        this.menuSessions.delete(id);
        this.flushTrade(other);
      } else if (this.menuSessions.has(id)) {
        this.flushMenu(other);
      }
    }
  }

  private flushTradeResult(result: { affected?: readonly string[]; closed?: boolean }, error?: string): void {
    if (result.closed && (result.affected?.length ?? 0) >= 2) {
      const stamp = result.affected!.slice().sort().join(':');
      for (const id of result.affected ?? []) {
        this.clan.noteQuestEvent({ eventId: `trade:${stamp}:${id}`, playerId: id, metric: 'completed_player_trades', amount: 1 });
      }
    }
    for (const id of result.affected ?? []) {
      const other = this.players.get(id);
      if (!other?.connected) continue;
      this.flushPlayerInventory(other);
      this.flushTrade(other, error ? { message: error } : undefined);
    }
  }

  private flushTrade(player: ServerPlayer, extra?: { message?: string }): void {
    const session = this.trade.sessionFor(player.id);
    const payload = buildTradeMessage(this.trade, player.id, player.inventory.slots, extra);
    if (session) {
      const partnerId = session.playerA === player.id ? session.playerB : session.playerA;
      this.sendTo(player, {
        ...payload,
        selectedSlot: player.selectedSlot,
        partnerName: this.players.get(partnerId)?.name
          ?? this.storedPlayers[partnerId]?.name
          ?? this.money.displayName(partnerId),
        balance: this.money.getBalance(player.id),
      });
      return;
    }
    this.sendTo(player, payload);
  }

  private menuClaimMember(member: string): { playerId?: string; name: string } {
    if (!isPlayerId(member)) return { name: member };
    const playerId = canonicalPlayerId(member);
    const name = this.players.get(playerId)?.name
      ?? this.storedPlayers[playerId]?.name
      ?? `Игрок ${playerId.slice(0, 8)}`;
    return { playerId, name };
  }

  private buildMenuMessage(player: ServerPlayer): import('../shared/protocol').ServerMenuMessage {
    const session = this.menuSessions.get(player.id);
    if (!session || session.screen === 'closed') return closedMenuMessage();
    const inClan = Boolean(this.clan.playerClan(player.id));
    const balance = this.money.getBalance(player.id);
    const storedNotifications = this.notifications.counts(player.id);
    const notifications = {
      ...storedNotifications,
      friends: friendsMenuBadgeCount(storedNotifications.friends, this.directMessages.totalUnread(player.id)),
    };
    const base = {
      type: 'menu' as const,
      screen: session.screen as GameMenuScreenKind,
      title: menuTitle(session.screen as GameMenuScreenKind),
      balance,
      balanceLabel: formatMegacoinAmount(balance),
      inClan,
      notifications,
      ...(session.message ? { message: session.message } : {}),
    };
    if (session.screen === 'homes' || session.screen === 'home-delete-confirm') {
      const homes = this.homes.list(player.id);
      return {
        ...base,
        homeNameText: session.homeNameText,
        homes: homes.map((home) => ({
          name: home.name,
          x: home.x,
          y: home.y,
          z: home.z,
          ...(dimensionFromStoredWorldId(home.worldId) === 'nether' ? { nether: true } : {}),
        })),
        homeCount: homes.length,
        homeMax: this.maxHomesFor(player),
        ...(session.pendingHomeName ? { pendingHomeName: session.pendingHomeName } : {}),
      };
    }
    if (session.screen === 'dm-review') {
      if (!session.dmReview || !this.isOperator(player)) {
        session.screen = 'root';
        session.dmReview = undefined;
        return this.buildMenuMessage(player);
      }
      const review = session.dmReview;
      return {
        ...base,
        screen: 'dm-review',
        title: review.title,
        dmReview: {
          leftName: review.leftName,
          rightName: review.rightName,
          title: review.title,
          messages: review.messages.map((message) => ({
            senderId: message.senderId,
            senderName: message.senderName,
            text: message.text,
            createdAt: message.createdAt,
          })),
        },
      };
    }
    if (session.screen === 'friend-chat') {
      const friendId = session.activeFriendId;
      if (!friendId || !this.friends.isFriend(player.id, friendId)) {
        session.screen = 'friends';
        session.activeFriendId = undefined;
        session.message = session.message ?? DIRECT_MESSAGE_NOT_FRIEND_ERROR;
      } else {
        const row = this.friends.sortedFriends(player.id).find((entry) => entry.playerId === friendId);
        return {
          ...base,
          screen: 'friend-chat',
          title: menuTitle('friend-chat'),
          activeFriendId: friendId,
          activeFriendName: row?.name ?? friendId,
          activeFriendOnline: this.players.get(friendId)?.connected === true,
        };
      }
    }
    if (session.screen === 'friends-invites') {
      return {
        ...base,
        ...(session.referral ? { referral: session.referral } : {}),
      };
    }
    if (session.screen === 'friends' || session.screen === 'friend-delete-confirm') {
      const state = this.friends.state(player.id);
      const friends = this.friends.sortedFriends(player.id).map((row) => ({
        ...row,
        unreadCount: this.directMessages.unreadCount(player.id, row.playerId),
      }));
      const requests = this.friends.incomingRequests(player.id).map((request) => ({
        playerId: request.fromPlayerId,
        name: this.players.get(request.fromPlayerId)?.name
          ?? this.storedPlayers[request.fromPlayerId]?.name
          ?? this.money.displayName(request.fromPlayerId),
        online: this.players.get(request.fromPlayerId)?.connected === true,
        canTeleport: false,
        requestId: request.requestId,
      }));
      return {
        ...base,
        screen: session.screen as GameMenuScreenKind,
        title: menuTitle(session.screen as GameMenuScreenKind),
        ...(session.message ? { message: session.message } : {}),
        allowFriendTeleport: state.allowFriendTeleport,
        friendNameText: session.friendNameText,
        friendRequests: requests,
        friends,
        friendCount: friends.length,
        friendMax: FRIENDS_MAX,
        ...(session.pendingFriendId ? {
          pendingFriendId: session.pendingFriendId,
          pendingFriendName: session.pendingFriendName,
        } : {}),
      };
    }
    if (session.screen === 'claims' || session.screen === 'claim-settings' || session.screen === 'claim-delete-confirm') {
      const owner = canonicalPlayerId(player.id);
      const mine = this.loadClaimStore().claims.filter((claim) => claim.owner === owner);
      const selected = session.claimId ? mine.find((claim) => claim.id === session.claimId) : undefined;
      return {
        ...base,
        claims: mine.map(toMenuClaim),
        claimCount: mine.length,
        claimMax: this.isOperator(player) ? Math.max(7, this.donation.limit(player.id, 'claims')) : this.donation.limit(player.id, 'claims'),
        ...(selected ? {
          claimId: selected.id,
          claimNameText: session.claimNameText,
          claimPvp: selected.flags.pvp === true,
          claimMembers: selected.members.map((member) => this.menuClaimMember(member)),
          claimMemberText: session.claimMemberText,
        } : {}),
        ...(session.pendingClaimName ? { pendingClaimName: session.pendingClaimName } : {}),
      };
    }
    if (session.screen === 'trade') {
      return {
        ...base,
        tradeNameText: session.tradeNameText,
        tradeNearby: this.listTradeNearby(player),
        tradeIncoming: this.trade.incomingRequests(player.id).map((request) => ({
          playerId: request.fromPlayerId,
          name: this.players.get(request.fromPlayerId)?.name
            ?? this.storedPlayers[request.fromPlayerId]?.name
            ?? this.money.displayName(request.fromPlayerId),
          requestId: request.requestId,
        })),
        tradeOutgoing: this.trade.outgoingRequests(player.id).map((request) => ({
          playerId: request.toPlayerId,
          name: this.players.get(request.toPlayerId)?.name
            ?? this.storedPlayers[request.toPlayerId]?.name
            ?? this.money.displayName(request.toPlayerId),
        })),
      };
    }
    if (session.screen === 'rating') {
      return {
        ...base,
        ...buildRankingSnapshot(this.clan, this.money, player.id, session.ratingKind, session.ratingPage),
      };
    }
    if (session.screen === 'donate' || session.screen.startsWith('donate-')) {
      const owner = player.name.toLowerCase();
      const claims = this.loadClaimStore().claims.filter((claim) => claim.owner === owner).length;
      const last = this.teleportHistory.peekDeath(player.id);
      const deathPoint = last && last.worldId === this.worldId ? { x: last.x, y: last.y, z: last.z } : undefined;
      return {
        ...base,
        donate: buildDonateMenu({
          status: this.donation.status(player.id, {
            operator: this.isOperator(player),
            homes: this.homes.list(player.name).length,
            claims,
            auction: this.auction.activeCount(player.id),
          }),
          operator: this.isOperator(player),
          playerName: player.name,
          homes: this.homes.list(player.name).length,
          claims,
          auction: this.auction.activeCount(player.id),
          onlinePlayers: this.connectedPlayers()
            .filter((other) => other.id !== player.id)
            .map((other) => ({ playerId: other.id, name: other.name })),
          ...(deathPoint ? { deathPoint } : {}),
          summonedPet: this.liveCosmeticPet(player.id),
        }),
      };
    }
    if (session.screen === 'duels') {
      const view = this.duels.menu(player.id);
      return {
        ...base,
        duelStats: view.stats,
        duelIncoming: view.incoming,
        duelNearby: view.nearby,
        duelArenaBusy: view.arenaBusy,
        duelArenaConfigured: view.arenaConfigured,
        duelAvailable: view.available,
        ...(view.outgoing ? { duelOutgoing: view.outgoing } : {}),
      };
    }
    if (session.screen === 'auction-history') {
      return {
        ...base,
        auctionHistory: this.auction.historyRows(player.id),
      };
    }
    return base;
  }

  handleDirectMessage(
    player: ServerPlayer,
    message: ClientDirectMessageActionMessage,
    source?: { readonly connectionId: string },
  ): void {
    if (!player.connected) return;
    if (source && source.connectionId !== player.connectionId) return;
    if (message.action === 'history') {
      if (this.sendFriendHistory(player, message.friendId, message.beforeSeq)) this.notePlayerActivity(player);
      return;
    }
    const text = message.text ?? '';
    const clientRequestId = message.clientRequestId;
    const normalized = normalizeDirectMessageText(text);
    if (!normalized.ok) {
      this.sendTo(player, {
        type: 'direct_message',
        event: 'error',
        friendId: message.friendId,
        error: normalized.error,
        ...(clientRequestId ? { clientRequestId } : {}),
      });
      return;
    }
    const now = Date.now();
    if (this.playerRules.chatBlocked(player.id, now)) {
      this.sendTo(player, {
        type: 'direct_message',
        event: 'error',
        friendId: message.friendId,
        error: CHAT_COOLDOWN_MESSAGE,
        ...(clientRequestId ? { clientRequestId } : {}),
      });
      return;
    }
    const censored = censorChatText(normalized.text);
    const viewing = this.isViewingFriendChat(message.friendId, player.id);
    const result = this.directMessages.send(player.id, message.friendId, censored, viewing
      ? { markReadFor: message.friendId }
      : undefined);
    if (result.ok) this.playerRules.acceptChat(player.id, now);
    if (!result.ok) {
      this.sendTo(player, {
        type: 'direct_message',
        event: 'error',
        friendId: message.friendId,
        error: result.error,
        ...(clientRequestId ? { clientRequestId } : {}),
      });
      return;
    }
    this.notePlayerActivity(player);
    this.sendTo(player, {
      type: 'direct_message',
      event: 'append',
      friendId: message.friendId,
      messages: [result.message],
      ...(clientRequestId ? { clientRequestId } : {}),
    });
    const recipient = this.players.get(message.friendId);
    if (!recipient?.connected) return;
    if (viewing) {
      this.sendTo(recipient, {
        type: 'direct_message',
        event: 'append',
        friendId: player.id,
        messages: [result.message],
      });
      return;
    }
    this.flushFriendMenuBadge(recipient);
  }

  private sendFriendHistory(player: ServerPlayer, friendId: string, beforeSeq?: number): boolean {
    const page = this.directMessages.history(player.id, friendId, beforeSeq);
    if (!page.ok) {
      this.sendTo(player, {
        type: 'direct_message',
        event: 'error',
        friendId,
        error: page.error,
      });
      return false;
    }
    this.sendTo(player, {
      type: 'direct_message',
      event: 'history',
      friendId,
      messages: page.messages,
      hasMore: page.hasMore,
    });
    return true;
  }

  private isViewingFriendChat(playerId: string, friendId: string): boolean {
    const player = this.players.get(playerId);
    const session = this.menuSessions.get(playerId);
    return player?.connected === true
      && session?.screen === 'friend-chat'
      && session.activeFriendId === friendId;
  }

  private flushFriendMenuBadge(player: ServerPlayer): void {
    const session = this.menuSessions.get(player.id);
    if (!session) return;
    if (session.screen === 'root' || session.screen === 'friends') this.flushMenu(player);
  }

  private notifyUnread(playerId: string, category: NotificationCategory): void {
    this.notifications.notify(playerId, category);
    const player = this.players.get(playerId);
    if (player?.connected && this.menuSessions.has(playerId)) this.flushMenu(player);
  }

  disconnect(
    playerId: string,
    persist = true,
    connectionId?: string,
    reason: DisconnectReason = 'connection_lost',
  ): void {
    const player = this.players.get(playerId);
    if (!player || !player.connected) return;
    if (connectionId && player.connectionId !== connectionId) {
      netDebug('disconnect ignored', `stale conn ${connectionId.slice(0, 8)} live=${player.connectionId.slice(0, 8)}`);
      return;
    }
    this.autoclickerEnforcement.disconnect(player.id, player.connectionId);
    const combatTagged = this.playerRules.pvpUntil(player.id, this.nowMs()) > 0;
    const combatLogout = reason !== 'shutdown' && reason !== 'replaced' && combatTagged && pvpAllowed(this.config.serverMode);
    if (combatLogout && this.config.serverMode === 'anarchy') {
      this.applyCombatLogoutDeath(player);
    }
    const ghost = reason === 'connection_lost' && !combatLogout;
    this.autoclicker.disconnect(player.id, player.connectionId);
    player.connected = false;
    player.connectionLost = ghost;
    this.noteReconnectReservation(player.id);
    this.removeCosmeticPetRuntime(player.id);
    this.clearPlayerEmote(player);
    this.gp(player).forceReleaseVehicle(player, false);
    player.restingBed = undefined;
    this.gp(player).whMarks.clearPlayer(player.id);
    player.disconnectedAt = this.nowMs();
    player.rewardedToolOfferClockAt = this.nowMs();
    player.sink = null;
    player.activeSocketCount = 0;
    this.auction.closeSession(player.id);
    this.clan.closeSession(player.id);
    this.buyer.closeSession(player.id, player.inventory);
    const tradeResult = this.trade.disconnect(player.id);
    this.menuSessions.delete(player.id);
    this.menuReturn.delete(player.id);
    if (tradeResult.affected) {
      for (const id of tradeResult.affected) {
        const other = this.players.get(id);
        if (other?.connected) {
          this.flushPlayerInventory(other);
          this.flushTrade(other, { message: tradeResult.error });
        }
      }
    }
    this.flushPlayerInventory(player);
    this.resetConnectionInput(player);
    serverLog(`player disconnected: ${player.name} (${player.id})`);
    this.duels.onPlayerQuit(player.id);
    this.closeInvseeInvolving(player.id);
    this.events.emit('playerQuit', { playerId: player.id, name: player.name });
    if (ghost) {
      this.broadcastPresence(player);
    } else {
      this.broadcast({ type: 'player_left', playerId: player.id }, playerId);
      this.notifyFriendsOfPresence(player, 'left');
    }
    this.broadcast({ type: 'status', online: this.onlineCount(), maxPlayers: this.config.maxPlayers });
    this.settleEnchantingInput(player);
    if (persist) {
      this.storedPlayers[player.id] = this.durablePlayerRecord(player);
      this.dirty = true;
    }
  }

  applyInput(
    player: ServerPlayer,
    input: ClientInputMessage,
    source?: { readonly connectionId: string },
  ): boolean {
    if (!player.connected) return false;
    if (source && source.connectionId !== player.connectionId) {
      netDebug(
        'player input',
        `stale socket ${source.connectionId.slice(0, 8)} live=${player.connectionId.slice(0, 8)} seq=${input.seq}`,
      );
      return false;
    }
    if (input.seq < player.lastInputSeq) {
      netDebug('player input', `stale seq ${input.seq} < ${player.lastInputSeq} for ${player.id}`);
      return false;
    }
    if (input.seq === player.lastInputSeq) {
      netDebug('player input', `duplicate seq ${input.seq} for ${player.id}`);
      return false;
    }
    player.lastInputSeq = input.seq;
    if (input.movementEpoch !== undefined && input.movementEpoch !== player.movementEpoch) {
      netDebug(
        'player input',
        `stale movement epoch ${input.movementEpoch} != ${player.movementEpoch} seq=${input.seq} for ${player.id}`,
      );
      return false;
    }
    player.lastInputConnectionId = source?.connectionId ?? player.connectionId;
    player.lastClientSentAt = input.clientSentAt;
    const recvAt = performance.now();
    if (player.lastServerRecvAt !== undefined) {
      player.lastInputGapMs = recvAt - player.lastServerRecvAt;
    }
    player.lastServerRecvAt = recvAt;
    player.inputPacketsThisLoop += 1;
    this.refreshCommandProtection(player);
    const compacted = player.commandQueue.compactedCommands;
    const enqueued = player.commandQueue.enqueue(commandFromInput(input));
    if (player.commandQueue.compactedCommands !== compacted && player.pendingAttacks.length) {
      this.closeCompactedMeleeFrames(player);
    }
    if (enqueued === 'stale') {
      netDebug('player input', `stale seq ${input.seq} < queued for ${player.id}`);
      return false;
    }
    if (enqueued === 'duplicate') {
      netDebug('player input', `duplicate seq ${input.seq} for ${player.id}`);
      return false;
    }
    if (enqueued === 'overload') {
      netDebug(
        'player input',
        `overload seq ${input.seq} queue=${player.commandQueue.length} for ${player.id}`,
      );
      this.closeActionsForSkippedCommand(player, input.seq);
      return true;
    }
    if (input.use !== true
      && player.bowUseTicks > 0
      && (player.useStartCommandSeq === undefined || input.seq > player.useStartCommandSeq)) {
      const activeSlot = player.useSelectedSlot ?? input.selectedSlot;
      const itemId = player.inventory.getSlot(activeSlot)?.itemId;
      if (itemId === ItemId.Bow) {
        player.bowReleaseCommandStates.set(input.seq, {
          selectedSlot: activeSlot,
          itemId,
          drawTicks: player.bowUseTicks,
        });
        while (player.bowReleaseCommandStates.size > MAX_PENDING_BOW_ACTIONS) {
          const oldest = player.bowReleaseCommandStates.keys().next().value;
          if (oldest === undefined) break;
          player.bowReleaseCommandStates.delete(oldest);
        }
      }
    }
    player.lastInput = input;
    if (inputShowsActivity({
      forward: 0,
      right: 0,
      jump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      mining: false,
      use: false,
      selectedSlot: player.selectedSlot,
      vehicleForward: 0,
      yaw: player.lastLookYaw,
      pitch: player.lastLookPitch,
    }, input)) {
      this.notePlayerActivity(player);
    }
    player.lastLookYaw = input.yaw;
    player.lastLookPitch = input.pitch;
    return true;
  }

  tryBreak(
    player: ServerPlayer,
    x: number,
    y: number,
    z: number,
    intent?: BlockTargetIntent,
    commandSeq?: number,
  ): { ok: true } | { ok: false; reason: string } {
    const before = this.world.getBlock(x, y, z);
    const fail = (stage: string, reason: string, extra?: { eventCancelled?: boolean }) => {
      this.noteBreakAttempt(player, x, y, z, commandSeq, stage, { ok: false, reason }, before, extra);
      return { ok: false as const, reason };
    };
    if (intent && (intent.targetX !== x || intent.targetY !== y || intent.targetZ !== z)) {
      return fail('tryBreak.intentMismatch', 'invalid');
    }
    const creative = player.gamemode === 'creative';
    if (!creative
      && player.miningTarget
      && (player.miningTarget.x !== x || player.miningTarget.y !== y || player.miningTarget.z !== z)) {
      return fail('tryBreak.miningLock', 'mining');
    }
    if (intent) {
      const lockedToThis = Boolean(
        player.miningTarget
        && player.miningTarget.x === x
        && player.miningTarget.y === y
        && player.miningTarget.z === z,
      );
      if (lockedToThis) {
        if (before === BlockId.Air) return fail('tryBreak.lockedEmpty', 'empty');
        if (before !== intent.targetBlockId) return fail('tryBreak.lockedStale', 'stale');
      } else {
        const validated = this.gp(player).validatePlayerIntent(player, intent, commandSeq, {
          requireMatchingFace: false,
        });
        if (!validated.ok) return fail('tryBreak.intent', validated.reason);
      }
    }
    const result = this.gp(player).breakBlock(player, x, y, z);
    const after = this.world.getBlock(x, y, z);
    this.noteBreakAttempt(player, x, y, z, commandSeq, 'tryBreak.breakBlock', result, before, {
      eventCancelled: result.ok === false && result.reason === 'cancelled',
      blockAfter: after,
      mutated: result.ok,
    });
    if (result.ok) {
      this.notePlayerActivity(player);
      this.dirty = true;
      this.flushBlockChanges();
      for (const viewer of this.connectedPlayers()) {
        if (viewer.inventoryDirty || viewer.id === player.id) this.flushPlayerInventory(viewer);
      }
    }
    return result;
  }

  private noteBreakAttempt(
    player: ServerPlayer,
    x: number,
    y: number,
    z: number,
    commandSeq: number | undefined,
    stage: string,
    result: { ok: true } | { ok: false; reason: string },
    blockId: number,
    extra?: { eventCancelled?: boolean; blockAfter?: number; mutated?: boolean },
  ): void {
    logBreakAttempt({
      playerId: player.id,
      playerName: player.name,
      gamemode: player.gamemode,
      x, y, z,
      blockId,
      miningTarget: player.miningTarget,
      miningProgress: player.miningProgress,
      miningStartCommandSeq: player.miningStartCommandSeq,
      appliedCommandSeq: player.appliedCommandSeq,
      commandSeq,
      queueDepth: player.commandQueue.length,
      inputMining: player.lastInput.mining === true,
      stage,
      reason: result.ok ? undefined : result.reason,
      eventCancelled: extra?.eventCancelled,
      blockAfter: extra?.blockAfter,
      mutated: extra?.mutated === true,
    });
  }

  tryPlace(
    player: ServerPlayer,
    x: number,
    y: number,
    z: number,
    requestedBlock?: number,
    intent?: BlockTargetIntent,
    commandSeq?: number,
  ): { ok: true } | { ok: false; reason: string } {
    const result = this.gp(player).placeBlock(player, x, y, z, requestedBlock, intent, commandSeq);
    if (result.ok) {
      this.notePlayerActivity(player);
      this.dirty = true;
      this.flushBlockChanges();
      this.flushPlayerInventory(player);
      netDebug('place accepted', `${player.name} ${x},${y},${z} -> ${requestedBlock ?? 'held'}`);
    }
    return result;
  }

  beginMining(
    player: ServerPlayer,
    intent: BlockTargetIntent,
    actionSeq?: number,
    commandSeq?: number,
  ): { ok: true } | { ok: false; reason: string } {
    const before = this.world.getBlock(intent.targetX, intent.targetY, intent.targetZ);
    if (!this.acceptActionSeq(player, actionSeq)) {
      this.noteBreakAttempt(
        player, intent.targetX, intent.targetY, intent.targetZ, commandSeq,
        'beginMining.duplicate', { ok: false, reason: 'duplicate' }, before,
      );
      return { ok: false, reason: 'duplicate' };
    }
    const result = this.gp(player).beginMining(player, intent, commandSeq);
    if (result.ok) this.notePlayerActivity(player);
    this.noteBreakAttempt(
      player, intent.targetX, intent.targetY, intent.targetZ, commandSeq,
      'beginMining', result, before, { mutated: false },
    );
    return result;
  }

  abortMining(player: ServerPlayer): void {
    clearMiningLock(player);
  }

  /** Legacy direct gameplay helper; network bow releases use handleSequencedBowRelease. */
  releaseBow(player: ServerPlayer, action: Pick<BowReleaseAction, 'yaw' | 'pitch' | 'actionSeq' | 'commandSeq'>): { ok: true } | { ok: false; reason: string } {
    if (this.duels.blocksCombatIntent(player.id, 'projectile')) return { ok: false, reason: 'duel' };
    if (!this.acceptActionSeq(player, action.actionSeq)) return { ok: false, reason: 'duplicate' };
    if (action.actionSeq <= player.lastBowReleaseSeq) return { ok: false, reason: 'duplicate' };
    player.lastBowReleaseSeq = action.actionSeq;
    const result = this.gp(player).releaseBowWithAim(player, action.yaw, action.pitch);
    this.flushBlockChanges();
    this.flushPlayerInventory(player);
    return result;
  }

  handleSequencedBowRelease(player: ServerPlayer, action: BowReleaseAction): void {
    const resolution = this.bowReleaseSequenced(player, action);
    if (resolution.status === 'resolved') this.sendBowActionResult(player, action, resolution.result);
  }

  bowReleaseSequenced(
    player: ServerPlayer,
    action: BowReleaseAction,
  ): { status: 'pending' } | { status: 'resolved'; result: ActionResult } {
    const receivedServerTick = this.tickNumber;
    const activeSlot = player.useSelectedSlot ?? player.selectedSlot;
    const activeItemId = player.inventory.getSlot(activeSlot)?.itemId;
    const receivedBowState = action.commandSeq === player.appliedCommandSeq
      && player.bowUseTicks > 0 && activeItemId === ItemId.Bow
      ? { selectedSlot: activeSlot, itemId: activeItemId, drawTicks: player.bowUseTicks }
      : undefined;
    const base: PendingBowRelease = {
      action,
      receivedServerTick,
      ...(receivedBowState ? { receivedBowState } : {}),
    };
    if (this.duels.blocksCombatIntent(player.id, 'projectile')) {
      return { status: 'resolved', result: this.bowFailure(base, 'duel', 'duel') };
    }
    if (!this.acceptActionSeq(player, action.actionSeq) || action.actionSeq <= player.lastBowReleaseSeq) {
      return { status: 'resolved', result: this.bowFailure(base, 'duplicate', 'duplicate') };
    }
    player.lastBowReleaseSeq = action.actionSeq;
    if (!player.connected || player.survival.dead) {
      return { status: 'resolved', result: this.bowFailure(base, 'dead', 'dead') };
    }
    if (!Number.isInteger(action.commandSeq) || action.commandSeq < 0
      || !Number.isInteger(action.selectedSlot) || action.selectedSlot < 0 || action.selectedSlot >= Inventory.HOTBAR_SIZE
      || !Number.isFinite(action.yaw) || !Number.isFinite(action.pitch)
      || (action.renderTick !== undefined && !Number.isFinite(action.renderTick))) {
      return { status: 'resolved', result: this.bowFailure(base, 'invalid', 'invalid') };
    }
    let pending = base;
    if (action.renderTick !== undefined) {
      const rewind = receivedServerTick - action.renderTick;
      if (rewind < 0) return { status: 'resolved', result: this.bowFailure(base, 'invalid', 'future') };
      if (rewind > MAX_PVP_REWIND_TICKS) {
        return { status: 'resolved', result: this.bowFailure(base, 'stale', 'too_old') };
      }
      pending = { ...base, validatedRenderTick: action.renderTick, receiveRewindTicks: rewind };
    }
    const pose = combatPoseForCommand(player.combatPoseHistory, action.commandSeq);
    if (pose) {
      const result = this.resolveSequencedBowRelease(player, pending, pose);
      if (result.ok) this.notePlayerActivity(player);
      return { status: 'resolved', result };
    }
    const boundary = this.commandBoundaryState(player, action.commandSeq);
    if (boundary === 'overload') {
      return { status: 'resolved', result: this.bowFailure(pending, 'stale', 'command_overload') };
    }
    if (boundary === 'queued' || boundary === 'future') {
      if (player.pendingBowReleases.length >= MAX_PENDING_BOW_ACTIONS) {
        return { status: 'resolved', result: this.bowFailure(pending, 'stale', 'pending_full') };
      }
      player.pendingBowReleases.push(pending);
      return { status: 'pending' };
    }
    return { status: 'resolved', result: this.bowFailure(pending, 'stale', 'boundary_missing') };
  }

  private resolveSequencedBowRelease(
    player: ServerPlayer,
    pending: PendingBowRelease,
    pose: CombatPoseSample,
  ): ActionResult {
    const { action } = pending;
    const boundary = pose.bowRelease ?? pending.receivedBowState;
    if (pose.dead || !boundary || action.selectedSlot !== pose.selectedSlot
      || boundary.selectedSlot !== pose.selectedSlot || boundary.itemId !== ItemId.Bow) {
      return this.bowFailure(
        pending,
        pose.dead ? 'dead' : action.selectedSlot !== pose.selectedSlot ? 'slot' : 'no-draw',
        pose.dead ? 'dead' : action.selectedSlot !== pose.selectedSlot ? 'slot' : 'boundary_state',
        pose,
      );
    }
    const pendingTicks = Math.max(0, this.tickNumber - pending.receivedServerTick);
    const fired = this.gp(player).releaseBowAtBoundary(
      player,
      {
        eyeX: pose.eyeX,
        eyeY: pose.eyeY,
        eyeZ: pose.eyeZ,
        selectedSlot: pose.selectedSlot,
        itemId: boundary.itemId,
        drawTicks: boundary.drawTicks,
      },
      action.yaw,
      action.pitch,
      this.connectedPlayers(),
      pending.validatedRenderTick,
      pendingTicks,
      pose.bowRelease === undefined && pending.receivedBowState !== undefined,
    );
    this.flushBlockChanges();
    this.flushPlayerInventory(player);
    if (!fired.ok) return this.bowFailure(pending, fired.reason, fired.reason, pose);
    return {
      ok: true,
      actionSeq: action.actionSeq,
      kind: 'bow_release',
      yaw: action.yaw,
      pitch: action.pitch,
      bow: this.bowDiagnostics(pending, pose, {
        authoritativeDrawTicks: fired.drawTicks,
        charge: fired.charge,
        spawned: fired.spawned,
      }),
    };
  }

  private bowFailure(
    pending: PendingBowRelease,
    reason: string,
    rejectReason: string,
    pose?: CombatPoseSample,
  ): ActionResult {
    return {
      ok: false,
      actionSeq: pending.action.actionSeq,
      kind: 'bow_release',
      reason,
      yaw: pending.action.yaw,
      pitch: pending.action.pitch,
      bow: this.bowDiagnostics(pending, pose, { spawned: false, rejectReason }),
    };
  }

  private bowDiagnostics(
    pending: PendingBowRelease,
    pose: CombatPoseSample | undefined,
    outcome: Pick<BowActionDiagnostics, 'spawned'> & Partial<Pick<BowActionDiagnostics, 'authoritativeDrawTicks' | 'charge' | 'rejectReason'>>,
  ): BowActionDiagnostics {
    return {
      receivedServerTick: pending.receivedServerTick,
      ...(pose ? { boundaryServerTick: pose.serverTick } : {}),
      pendingTicks: Math.max(0, this.tickNumber - pending.receivedServerTick),
      ...(pending.action.renderTick !== undefined ? { requestedRenderTick: pending.action.renderTick } : {}),
      ...(pending.validatedRenderTick !== undefined ? { validatedRenderTick: pending.validatedRenderTick } : {}),
      ...(pending.receiveRewindTicks !== undefined ? { receiveRewindTicks: pending.receiveRewindTicks } : {}),
      catchUpTicks: pose ? Math.max(0, this.tickNumber - pending.receivedServerTick) : 0,
      selectedSlot: pending.action.selectedSlot,
      capturedYaw: pending.action.yaw,
      capturedPitch: pending.action.pitch,
      ...(pose ? {
        boundaryYaw: pose.yaw,
        boundaryPitch: pose.pitch,
        boundaryEyeX: pose.eyeX,
        boundaryEyeY: pose.eyeY,
        boundaryEyeZ: pose.eyeZ,
      } : {}),
      ...outcome,
    };
  }

  private sendBowActionResult(player: ServerPlayer, action: BowReleaseAction, result: ActionResult): void {
    this.sendTo(player, {
      type: 'action_result',
      actionSeq: action.actionSeq,
      kind: 'bow_release',
      ok: result.ok,
      ...(result.reason ? { reason: result.reason } : {}),
      yaw: action.yaw,
      pitch: action.pitch,
      ...(result.bow ? { bow: result.bow } : {}),
    });
  }

  private isWorldContainerWindow(window: InventoryWindow): boolean {
    return window.kind === 'crafting-table'
      || window.kind === 'chest'
      || window.kind === 'furnace'
      || (window.kind === 'portal-chest' && window.x !== undefined);
  }

  private closePlayerWindow(player: ServerPlayer): void {
    if (player.window.kind === 'inventory') return;
    this.gp(player).applyInventory(player, { type: 'inventory_action', action: 'close' });
  }

  private denyClaimWindowAction(
    player: ServerPlayer,
    action: ClientInventoryActionMessage,
  ): boolean {
    if (action.action === 'close') return false;
    const window: InventoryWindow = action.action === 'open'
      ? { kind: action.kind ?? 'inventory', x: action.x, y: action.y, z: action.z }
      : player.window;
    if (!this.isWorldContainerWindow(window)
      || window.x === undefined || window.y === undefined || window.z === undefined) return false;
    const claims = claimsAt(
      this.loadClaimStore().claims,
      dimensionWorldId(this.worldId, player.dimension),
      window.x,
      window.y,
      window.z,
    );
    const clanMembership = (clanId: string, playerId: string) => this.clan.isClanMember(clanId, playerId);
    if (canAccessClaims(claims, player.id, {
      bypass: this.isOperator(player) || this.permissions.has(player.id, 'claim.admin'),
      isClanMember: clanMembership,
    })) return false;
    if (action.action !== 'open') this.closePlayerWindow(player);
    this.sendPlayerNotice(player, CLAIM_INTERACT_DENIED_MESSAGE, 'error');
    this.claimBoundaries.showAll(player.id, interactionProtectionSources(claims, player.id, {
      isClanMember: clanMembership,
    }));
    return true;
  }

  applyInventoryAction(
    player: ServerPlayer,
    action: ClientInventoryActionMessage,
    source: 'client' | 'internal' = 'internal',
  ): void {
    // World containers are opened by the authoritative block_use path. The
    // only client-originated generic open request is the player's inventory.
    if (source === 'client' && action.action === 'open' && action.kind !== 'inventory') {
      this.flushPlayerInventory(player);
      return;
    }
    if (isMutatingInventoryAction(action) && action.requestId) {
      const decision = player.inventoryRequests.take(action.requestId, inventoryIntentHash(action));
      if (decision === 'conflict') this.noteInventoryConflict(player);
      if (decision !== 'new' || !this.inventoryRevisionMatches(player, action)) {
        this.flushPlayerInventory(player);
        return;
      }
    }
    if (this.denyClaimWindowAction(player, action)) {
      this.flushPlayerInventory(player);
      return;
    }
    if (this.abandonDestroyedContainer(player)) {
      this.flushPlayerInventory(player);
      return;
    }
    if (action.action === 'open' && action.kind === 'enchanting-table'
      && !this.enchantingOpenAllowed(player, action.x, action.y, action.z)) {
      this.flushPlayerInventory(player);
      return;
    }
    if ((action.action === 'enchant' || this.isEnchantResultTake(player, action))
      && !this.enchantingTableInReach(player)) {
      this.flushPlayerInventory(player);
      return;
    }
    if (action.action === 'open' && (action.kind === 'invsee' || action.kind === 'invsee-op')) {
      this.flushPlayerInventory(player, true);
      return;
    }
    if (player.window.kind === 'invsee' || player.window.kind === 'invsee-op') {
      if (this.applyInvseeAction(player, action)) this.notePlayerActivity(player);
      return;
    }
    const portalBefore = this.slotSignature(player.portalChest.slots);
    const chest = this.openChest(player);
    const furnace = this.openFurnace(player);
    const chestBefore = chest ? this.slotSignature(chest.slots) : '';
    const furnaceBefore = furnace ? this.slotSignature(furnace.slots) : '';
    const applied = this.gp(player).applyInventory(player, action);
    if (applied.ok) this.notePlayerActivity(player);
    if (this.slotSignature(player.portalChest.slots) !== portalBefore) player.portalChestRevision += 1;
    const window = player.window;
    if (chest && window.x !== undefined && window.y !== undefined && window.z !== undefined
      && this.slotSignature(chest.slots) !== chestBefore) {
      this.worldFor(player).bumpContainerRevision('chest', window.x, window.y, window.z);
    }
    if (furnace && window.x !== undefined && window.y !== undefined && window.z !== undefined
      && this.slotSignature(furnace.slots) !== furnaceBefore) {
      this.worldFor(player).bumpContainerRevision('furnace', window.x, window.y, window.z);
    }
    this.dirty = true;
    this.flushBlockChanges();
    this.flushPlayerInventory(player);
    this.flushSharedContainerViewers(player);
  }

  private inventoryRevisionMatches(player: ServerPlayer, action: ClientInventoryActionMessage): boolean {
    if (action.expectedInventoryRevision !== player.inventoryRevision) return false;
    const containerRevision = this.containerRevisionFor(player);
    if (containerRevision === undefined) return action.expectedContainerRevision === undefined;
    return action.expectedContainerRevision === containerRevision;
  }

  private noteInventoryConflict(player: ServerPlayer): void {
    const now = Date.now();
    if (now - player.lastInventoryConflictAt < 5_000) return;
    player.lastInventoryConflictAt = now;
    serverLog(`inventory request id conflict player=${player.id}`, 'warn');
  }

  private carrySignature(player: ServerPlayer): string {
    return `${this.slotSignature([player.cursor])}|${this.slotSignature(player.craftSlots)}`;
  }

  private slotSignature(slots: readonly (ItemStack | null | undefined)[]): string {
    return slots.map((stack) => (
      stack ? `${stack.itemId}:${stack.count}:${stack.durability ?? ''}:${JSON.stringify(stack.metadata ?? null)}` : ''
    )).join('|');
  }

  /**
   * A chest or furnace window whose block is gone must not recreate container
   * state. The player returns to the inventory window and stays connected.
   */
  private enchantingOpenAllowed(
    player: ServerPlayer,
    x: number | undefined,
    y: number | undefined,
    z: number | undefined,
  ): boolean {
    if (player.gamemode === 'spectator') return false;
    if (x === undefined || y === undefined || z === undefined) return false;
    if (this.worldFor(player).getBlock(x, y, z) !== BlockId.EnchantingTable) return false;
    return this.gp(player).blockWithinReach(player, x, y, z);
  }

  private enchantingTableInReach(player: ServerPlayer): boolean {
    const window = player.window;
    return window.kind === 'enchanting-table'
      && this.enchantingOpenAllowed(player, window.x, window.y, window.z);
  }

  private isEnchantResultTake(player: ServerPlayer, action: ClientInventoryActionMessage): boolean {
    return player.window.kind === 'enchanting-table'
      && action.action === 'click'
      && action.key === 'result';
  }

  private returnEnchantingInput(player: ServerPlayer): void {
    const gameplay = this.gp(player);
    for (const stack of player.craftSlots) {
      if (!stack) continue;
      const remainder = player.inventory.add(stack);
      if (remainder) gameplay.dropFromPlayer(player, remainder);
    }
    replaceCarryState(player, player.cursor, [null, null]);
    player.inventoryDirty = true;
  }

  private abandonDestroyedContainer(player: ServerPlayer): boolean {
    const window = player.window;
    if (window.kind === 'enchanting-table') {
      if (window.x === undefined || window.y === undefined || window.z === undefined) {
        this.returnEnchantingInput(player);
        player.window = { kind: 'inventory' };
        return true;
      }
      if (this.worldFor(player).getBlock(window.x, window.y, window.z) === BlockId.EnchantingTable) return false;
      this.returnEnchantingInput(player);
      player.window = { kind: 'inventory' };
      return true;
    }
    if (window.kind !== 'chest' && window.kind !== 'furnace') return false;
    if (window.x === undefined || window.y === undefined || window.z === undefined) return false;
    const block = this.worldFor(player).getBlock(window.x, window.y, window.z);
    const alive = window.kind === 'chest'
      ? isSharedWorldChestBlock(block)
      : block === BlockId.Furnace;
    if (alive) return false;
    player.window = { kind: 'inventory' };
    return true;
  }

  private openChest(player: ServerPlayer): { slots: Array<ItemStack | null> } | undefined {
    const window = player.window;
    if (window.kind !== 'chest' || window.x === undefined || window.y === undefined || window.z === undefined) {
      return undefined;
    }
    const world = this.worldFor(player);
    if (!isSharedWorldChestBlock(world.getBlock(window.x, window.y, window.z))) return undefined;
    return world.getChest(window.x, window.y, window.z);
  }

  private openFurnace(player: ServerPlayer): { slots: readonly (ItemStack | null)[] } | undefined {
    const window = player.window;
    if (window.kind !== 'furnace' || window.x === undefined || window.y === undefined || window.z === undefined) {
      return undefined;
    }
    const world = this.worldFor(player);
    if (world.getBlock(window.x, window.y, window.z) !== BlockId.Furnace) return undefined;
    return world.getFurnace(window.x, window.y, window.z);
  }

  private auctionLimitFor(player: ServerPlayer): number {
    const rankLimit = this.donation.limit(player.id, 'auction');
    return this.isOperator(player) ? Math.max(AUCTION_MAX_ACTIVE, rankLimit) : rankLimit;
  }

  private bindNameStyle(player: ServerPlayer): void {
    player.nameStyleProvider = () => this.donation.nameStyle(player.id, this.isOperator(player));
  }

  private broadcastAnnouncement(text: string): void {
    const messageId = crypto.randomUUID();
    for (const player of this.connectedPlayers()) {
      this.sendTo(player, {
        type: 'chat',
        messageId,
        from: 'server',
        playerId: 'server',
        text,
        kind: 'system',
        style: 'announcement',
        channel: 'global',
      });
    }
  }

  private openPortalChest(playerId: string): { ok: boolean; error?: string } {
    const player = this.players.get(playerId);
    if (!player?.connected) return { ok: false, error: 'Player not found.' };
    if (!this.isOperator(player) && !this.permissions.has(player.id, 'enderchest.use')) {
      return { ok: false, error: 'Недостаточно прав для выполнения этой команды.' };
    }
    player.window = { kind: 'portal-chest' };
    player.inventoryDirty = true;
    this.flushPlayerInventory(player, true);
    return { ok: true };
  }

  private openPlayerInventory(
    viewerId: string,
    targetName: string,
    mode: 'readonly' | 'edit',
  ): { ok: boolean; error?: string } {
    const viewer = this.players.get(viewerId);
    if (!viewer?.connected) return { ok: false, error: 'Player not found.' };
    if (mode === 'readonly' && !this.isOperator(viewer) && !this.permissions.has(viewer.id, 'invsee.use')) {
      return { ok: false, error: 'Недостаточно прав для выполнения этой команды.' };
    }
    if (mode === 'edit' && !this.isOperator(viewer)) return { ok: false, error: 'Недостаточно прав для выполнения этой команды.' };
    const target = this.findConnectedPlayer(targetName);
    if (!target) return { ok: false, error: 'Player is not online.' };
    if (target.id === viewer.id) return { ok: false, error: 'Нельзя открыть свой инвентарь этой командой.' };
    viewer.window = {
      kind: mode === 'edit' ? 'invsee-op' : 'invsee',
      viewPlayerId: target.id,
    };
    viewer.inventoryDirty = true;
    this.flushPlayerInventory(viewer, true);
    serverLog(`invsee ${mode} ${viewer.name} -> ${target.name}`);
    return { ok: true };
  }

  private findConnectedPlayer(idOrName: string): ServerPlayer | undefined {
    const direct = this.players.get(idOrName);
    if (direct?.connected) return direct;
    const lower = idOrName.toLowerCase();
    return this.connectedPlayers().find((player) => player.name.toLowerCase() === lower);
  }

  private closeInvseeInvolving(playerId: string): void {
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      if (player.id !== playerId && player.window.viewPlayerId !== playerId) continue;
      if (player.window.kind !== 'invsee' && player.window.kind !== 'invsee-op' && player.id !== playerId) continue;
      if (player.id === playerId || player.window.viewPlayerId === playerId) {
        if (player.window.kind === 'invsee' || player.window.kind === 'invsee-op') {
          player.window = { kind: 'inventory' };
          player.inventoryDirty = true;
          if (player.connected) this.flushPlayerInventory(player, true);
        }
      }
    }
  }

  private applyInvseeAction(player: ServerPlayer, action: ClientInventoryActionMessage): boolean {
    const targetId = player.window.viewPlayerId;
    const target = targetId ? this.players.get(targetId) : undefined;
    if (!target?.connected) {
      player.window = { kind: 'inventory' };
      this.flushPlayerInventory(player, true);
      return false;
    }
    const editing = player.window.kind === 'invsee-op';
    if (!editing || action.action === 'close' || action.action === 'select') {
      if (!editing && action.action !== 'close' && action.action !== 'select') {
        this.flushPlayerInventory(player, true);
        return false;
      }
      const applied = this.gp(player).applyInventory(player, action);
      if (action.action === 'close') player.window = { kind: 'inventory' };
      this.flushPlayerInventory(player, true);
      return applied.ok;
    }
    if (!this.isOperator(player)) {
      player.window = { kind: 'inventory' };
      this.flushPlayerInventory(player, true);
      return false;
    }
    if (this.inventoryEditLocks.has(target.id) || this.inventoryEditLocks.has(player.id)) {
      this.flushPlayerInventory(player, true);
      this.flushPlayerInventory(target, true);
      return false;
    }
    this.inventoryEditLocks.add(target.id);
    this.inventoryEditLocks.add(player.id);
    const viewerBackup = player.inventory.serialize();
    const cursorBackup = cloneStack(player.cursor);
    const craftBackup = player.craftSlots.map((stack) => cloneStack(stack));
    const targetBackup = target.inventory.serialize();
    const chest = { slots: readInvseeSlots(target.inventory) };
    let applied = false;
    try {
      const state = {
        inventory: player.inventory,
        cursor: player.cursor,
        craftSlots: player.craftSlots,
        window: { kind: 'chest' as const },
        gamemode: player.gamemode,
        chest,
      };
      const result = applyInventoryUiAction(state, action);
      player.cursor = state.cursor;
      player.craftSlots = state.craftSlots;
      if (!result.ok) {
        player.inventory.restore(viewerBackup);
        player.cursor = cursorBackup;
        player.craftSlots = craftBackup;
      } else {
        writeInvseeSlots(target.inventory, chest.slots);
        for (const dropped of result.dropped) this.gp(player).dropFromPlayer(player, dropped);
        serverLog(`invseeop ${player.name} ${action.action} ${target.name}`);
        applied = true;
      }
    } catch (error) {
      player.inventory.restore(viewerBackup);
      player.cursor = cursorBackup;
      player.craftSlots = craftBackup;
      target.inventory.restore(targetBackup);
      const message = error instanceof Error ? error.message : String(error);
      serverLog(`invseeop rejected ${player.name} -> ${target.name}: ${message}`, 'warn');
    } finally {
      this.inventoryEditLocks.delete(target.id);
      this.inventoryEditLocks.delete(player.id);
    }
    player.inventoryDirty = true;
    target.inventoryDirty = true;
    this.dirty = true;
    this.flushPlayerInventory(player, true);
    this.flushPlayerInventory(target, true);
    return applied;
  }

  attack(player: ServerPlayer): void {
    if (this.duels.blocksCombatIntent(player.id, 'melee')) return;
    this.gp(player).attack(player, this.connectedPlayers());
    this.flushBlockChanges();
    this.flushPlayerInventory(player);
  }

  handleSequencedAttack(player: ServerPlayer, action: AttackAction): void {
    const resolution = this.attackSequenced(player, action);
    if (resolution.status === 'resolved') this.sendAttackActionResult(player, action, resolution.result);
  }

  attackSequenced(
    player: ServerPlayer,
    action: AttackAction,
  ): { status: 'pending' } | { status: 'resolved'; result: ActionResult } {
    const receivedAtMonotonicMs = this.nowMonotonicMs();
    if (this.duels.blocksCombatIntent(player.id, 'melee')) {
      return { status: 'resolved', result: { ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'duel' } };
    }
    if (!Number.isSafeInteger(action.actionSeq) || action.actionSeq < 0) {
      return { status: 'resolved', result: { ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'invalid' } };
    }
    if (!this.acceptActionSeq(player, action.actionSeq)) {
      return { status: 'resolved', result: { ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'duplicate' } };
    }
    if (!player.connected || player.survival.dead) {
      return { status: 'resolved', result: { ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'dead' } };
    }
    if (!Number.isInteger(action.commandSeq) || action.commandSeq < 0
      || !Number.isInteger(action.selectedSlot) || action.selectedSlot < 0 || action.selectedSlot >= Inventory.HOTBAR_SIZE
      || (action.yaw !== undefined && !Number.isFinite(action.yaw))
      || (action.pitch !== undefined && !Number.isFinite(action.pitch))
      || (action.targetId === undefined) !== (action.targetRenderTick === undefined)
      || (action.targetRenderTick !== undefined && !Number.isFinite(action.targetRenderTick))
      || action.targetId === player.id) {
      return { status: 'resolved', result: { ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'invalid' } };
    }
    // Network ingress requires the complete frame. Unframed internal callers retain exact boundary semantics.
    if (action.beforeInput !== undefined || action.eyeAlpha !== undefined || action.movementEpoch !== undefined || action.cartId !== undefined) {
      const alpha = action.eyeAlpha;
      const previous = player.lastMeleeFrame;
      // An early frame may reserve only C immediately after the newest genuine
      // input. Its eye bracket is already fixed. Never simulate C from sticky input.
      const binding = action.beforeInput ? action.commandSeq - 1 : action.commandSeq;
      const command = player.commandQueue.find(binding);
      const current = combatPoseForCommand(player.combatPoseHistory, binding);
      if (alpha === undefined || !Number.isFinite(alpha) || alpha < 0 || alpha > 1
        || (previous && (previous.command > action.commandSeq
          || (previous.command === action.commandSeq && previous.alpha > alpha)))
        || (action.beforeInput && (binding < 2 || !action.targetId || !this.players.has(action.targetId)
          || action.targetRenderTick === undefined || (!current && !player.commandQueue.isQueued(binding))))
        || action.movementEpoch !== player.movementEpoch || binding !== player.lastInputSeq
        || !command || command.selectedSlot !== action.selectedSlot
        || (current && current.serverTick !== this.tickNumber)
        || !Number.isFinite(action.yaw) || action.pitch === undefined || !Number.isFinite(action.pitch)
        || Math.abs(action.pitch) > Math.PI / 2
        || (action.cartId !== undefined && action.targetId !== undefined)) {
        return { status: 'resolved', result: { ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'invalid' } };
      }
      player.lastMeleeFrame = { command: action.commandSeq, alpha };
    }
    const pending = this.capturePendingMeleeAttack(player, action);
    if ('ok' in pending) return { status: 'resolved', result: pending };
    this.noteAutoclickerPvpAttempt(player, action, pending, receivedAtMonotonicMs);
    const pose = combatPoseForCommand(player.combatPoseHistory, action.commandSeq);
    if (pose) {
      const result = this.resolveSequencedAttack(player, pending, pose);
      if (result.ok) this.notePlayerActivity(player);
      return { status: 'resolved', result };
    }
    if (player.commandQueue.wasOverloadSkipped(action.commandSeq)) {
      return {
        status: 'resolved',
        result: {
          ok: false,
          actionSeq: action.actionSeq,
          kind: 'attack',
          reason: 'command_overload',
          combat: this.combatStatus(pending, 'command_overload'),
        },
      };
    }
    if (action.commandSeq > player.appliedCommandSeq && (action.beforeInput || player.commandQueue.find(action.commandSeq))) {
      if (player.pendingAttacks.length >= MAX_PENDING_MELEE_ACTIONS) {
        return {
          status: 'resolved',
          result: {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'stale',
            combat: this.combatStatus(pending, 'stale', 'pending_queue_full'),
          },
        };
      }
      player.pendingAttacks.push(pending);
      return { status: 'pending' };
    }
    return {
      status: 'resolved',
      result: {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'command_boundary_missing'),
      },
    };
  }

  /**
   * Observe-only PvP click telemetry. Records a confirmed player target once
   * per actionSeq, before hit resolution. Never changes combat outcomes.
   */
  private noteAutoclickerPvpAttempt(
    player: ServerPlayer,
    action: AttackAction,
    pending: PendingMeleeAttack,
    receivedAtMonotonicMs: number,
  ): void {
    if (!pvpAllowed(this.config.serverMode)) return;
    if (!player.connected || player.survival.dead || player.gamemode === 'spectator') return;
    if (pending.target?.kind !== 'player') return;
    const recorded = this.autoclicker.record({
      playerId: player.id,
      playerName: player.name,
      serverMode: this.config.serverMode,
      worldId: this.config.worldId,
      connectionId: player.connectionId,
      actionSeq: action.actionSeq,
      commandSeq: action.commandSeq,
      selectedSlot: action.selectedSlot,
      ...(pending.heldItemId ? { heldItemId: pending.heldItemId } : {}),
      ...(action.clientClickAtMs !== undefined ? { clientClickAtMs: action.clientClickAtMs } : {}),
      receivedAtMonotonicMs,
      receivedServerTick: pending.receivedServerTick,
      targetId: pending.target.playerId,
    });
    if (recorded) this.recordAutoclickerIntervalTrace(player.id, player.connectionId, recorded);
    this.considerAutoclickerEnforcement(player, pending.target.playerId);
  }

  adminAutoclickerIncidents() {
    const listed = this.autoclicker.listIncidents();
    return {
      ...listed,
      enforcement: this.adminAutoclickerEnforcementView(),
    };
  }

  adminAutoclickerIncident(caseId: string) {
    return this.autoclicker.getIncident(caseId);
  }

  adminAutoclickerEnforcementView() {
    const policy = this.config.autoclickerEnforcement;
    const bans = this.adminBans.list(this.banNow())
      .filter((row) => row.adminId === AUTOCLICKER_SYSTEM_ACTOR && row.expiresAt != null)
      .map((row) => {
        const evidence = this.autoBanEvidence.get(row.playerId);
        const appliedAt = typeof evidence?.appliedAt === 'string' ? evidence.appliedAt : null;
        return {
          playerId: row.playerId,
          reason: row.reason,
          adminId: row.adminId,
          appliedAt,
          expiresAt: row.expiresAt == null ? null : new Date(row.expiresAt).toISOString(),
          durationMs: typeof evidence?.banDurationMs === 'number' ? evidence.banDurationMs : policy.banDurationMs,
          automatic: true,
          evidence: evidence ?? null,
        };
      });
    return {
      enabled: policy.enabled,
      policyVersion: this.autoclickerEnforcement.policyVersion,
      banDurationMs: policy.banDurationMs,
      minSuspiciousDurationMs: policy.minSuspiciousDurationMs,
      postgres: this.database.enabled,
      postgresConfigured: this.database.enabled,
      banCacheSynced: this.banCacheSynced(),
      thresholds: {
        minIntervals: policy.minIntervals,
        highConfidenceCv: policy.highConfidenceCv,
        highConfidenceMadRatio: policy.highConfidenceMadRatio,
        highConfidenceRepeatedRatio: policy.highConfidenceRepeatedRatio,
        highConfidenceModeRatio: policy.highConfidenceModeRatio,
        highConfidenceStdevMs: policy.highConfidenceStdevMs,
        rhythmMedianTolerance: policy.rhythmMedianTolerance,
        consecutiveHighConfidenceWindows: policy.consecutiveHighConfidenceWindows,
        maxEvaluationAgeMs: policy.maxEvaluationAgeMs,
        maxSequenceGapMs: policy.maxSequenceGapMs,
        highConfidenceServerCoverage: AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE,
      },
      activeTemporaryBans: bans,
      lastDecisions: this.autoclickerDiagnostics.list(this.nowMonotonicMs()),
      intervalTraceEnabled: this.config.autoclickerIntervalTrace,
    };
  }

  private banCacheSynced(): boolean {
    return this.database.enabled
      ? this.adminBansReady && this.banUnsynced.size === 0 && this.banInflight.size === 0
      : true;
  }

  private recordEnforcementDiagnostic(
    decision: EnforcementDecision,
    reason: string,
    action = decision.action,
  ): void {
    const diagnostic: AutoclickerEnforcementDiagnostic = {
      ...decision.diagnostics,
      decidedAt: new Date().toISOString(),
      enforcementEnabled: this.config.autoclickerEnforcement.enabled,
      postgresConfigured: this.database.enabled,
      banCacheSynced: this.banCacheSynced(),
      serverMode: this.config.serverMode,
      worldId: this.config.worldId,
      action,
      reason,
      refusalReason: reason === 'ban_committed' || reason === 'high_confidence_pvp_rhythm' ? '' : reason,
      databaseWrite: reason === 'ban_committed'
        ? 'committed'
        : reason === 'database_write_failed'
          ? 'failed'
          : decision.diagnostics.databaseWrite,
      sanctionState: reason === 'ban_committed'
        ? 'banned'
        : action === 'high_confidence' || reason === 'high_confidence_pvp_rhythm'
          ? 'confirmed'
          : decision.diagnostics.sanctionState,
    };
    this.autoclickerDiagnostics.record(diagnostic);
    this.logAutoclickerDecision(diagnostic);
  }

  private logAutoclickerDecision(entry: AutoclickerEnforcementDiagnostic): void {
    const now = this.nowMonotonicMs();
    const key = `${entry.playerId}\0${entry.connectionId}`;
    const previous = this.autoclickerLogAt.get(key);
    const terminal = entry.reason === 'ban_committed'
      || entry.reason === 'database_write_failed';
    const reasonChanged = previous?.reason !== entry.reason;
    if (!terminal && previous && !reasonChanged && now - previous.at < 2_000) return;
    this.autoclickerLogAt.set(key, { at: now, reason: entry.reason });
    if (this.autoclickerLogAt.size > 256) {
      const first = this.autoclickerLogAt.keys().next().value;
      if (first) this.autoclickerLogAt.delete(first);
    }
    serverLog(formatEnforcementLog(entry));
    serverLog(formatEvaluationLog(entry));
  }

  private logAutoclickerStartup(): void {
    const policy = this.config.autoclickerEnforcement;
    serverLog([
      'autoclicker enforcement startup',
      `enabled=${policy.enabled}`,
      `databaseConfigured=${this.database.enabled}`,
      `banCacheReady=${this.banCacheSynced()}`,
      `minDurationMs=${policy.minSuspiciousDurationMs}`,
      `minIntervals=${policy.minIntervals}`,
      `cv=${policy.highConfidenceCv}`,
      `madRatio=${policy.highConfidenceMadRatio}`,
      `repeated=${policy.highConfidenceRepeatedRatio}`,
      `mode=${policy.highConfidenceModeRatio}`,
      `stdevMs=${policy.highConfidenceStdevMs}`,
      `rhythm=${policy.rhythmMedianTolerance}`,
      `strictWindows=${policy.consecutiveHighConfidenceWindows}`,
      `maxEvalAgeMs=${policy.maxEvaluationAgeMs}`,
      `maxGapMs=${policy.maxSequenceGapMs}`,
      `serverCoverage=${AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE}`,
    ].join(' '));
  }

  private recordAutoclickerIntervalTrace(
    playerId: string,
    connectionId: string,
    event: { actionSeq: number; clientClickAtMs?: number; receivedAtMonotonicMs: number; batch: boolean; clientTelemetry?: string },
  ): void {
    if (!this.autoclickerIntervalTrace.enabled) return;
    const events = this.autoclicker.sessionEvents(playerId, connectionId);
    const previous = events.length >= 2 ? events[events.length - 2] : undefined;
    const clientIntervalMs = previous?.clientClickAtMs != null && event.clientClickAtMs != null
      ? event.clientClickAtMs - previous.clientClickAtMs
      : null;
    const serverIntervalMs = previous ? event.receivedAtMonotonicMs - previous.receivedAtMonotonicMs : null;
    const clientAccepted = clientIntervalMs != null && clientIntervalMs >= AUTOCLICKER_CONFIG.minIntervalMs && clientIntervalMs <= AUTOCLICKER_CONFIG.maxClientJumpMs;
    const serverAccepted = serverIntervalMs != null
      && serverIntervalMs >= AUTOCLICKER_CONFIG.minIntervalMs
      && serverIntervalMs <= AUTOCLICKER_CONFIG.maxIntervalMs
      && event.batch !== true
      && previous?.batch !== true;
    const view = this.autoclicker.sessionView(playerId, connectionId);
    this.autoclickerTraceConnection.set(playerId, connectionId);
    this.autoclickerIntervalTrace.record(`${playerId}\0${connectionId}`, {
      seq: view?.recordedEventCount ?? events.length,
      clientIntervalMs,
      serverIntervalMs,
      clientAccepted,
      serverAccepted,
      clientReason: clientIntervalMs == null ? (event.clientTelemetry ?? 'missing') : clientAccepted ? 'accepted' : 'excluded',
      serverReason: serverIntervalMs == null
        ? 'segment_start'
        : event.batch || previous?.batch
          ? 'batch'
          : serverIntervalMs < AUTOCLICKER_CONFIG.minIntervalMs
            ? 'ingress_burst'
            : serverIntervalMs > AUTOCLICKER_CONFIG.maxIntervalMs
              ? 'above_max_interval'
              : 'accepted',
      batch: event.batch,
      segmentStart: !previous,
      evaluation: view != null && view.lastEvaluationRecordedEventCount === view.recordedEventCount,
    }, this.nowMonotonicMs());
  }

  private autoclickerTraceSessionKey(playerId: string): string | undefined {
    const live = this.players.get(playerId);
    const connectionId = live?.connectionId ?? this.autoclickerTraceConnection.get(playerId);
    return connectionId ? `${playerId}\0${connectionId}` : undefined;
  }

  adminExportAutoclickerTrace(playerId: string): IntervalTraceExport {
    if (!this.config.autoclickerIntervalTrace) throw new Error('not found');
    const key = this.autoclickerTraceSessionKey(playerId);
    if (!key) throw new Error('not found');
    const exported = this.autoclickerIntervalTrace.exportSession(key, this.nowMonotonicMs(), {
      mode: this.config.serverMode,
      world: this.config.worldId,
    });
    if (!exported) throw new Error('not found');
    return exported;
  }

  adminMarkAutoclickerTrace(playerId: string, label: unknown): { readonly ok: true; readonly duplicate: boolean } {
    if (!this.config.autoclickerIntervalTrace) throw new Error('not found');
    if (!isAutoclickerTraceMark(label)) throw new Error('invalid request');
    const live = this.players.get(playerId);
    const connectionId = live?.connectionId ?? this.autoclickerTraceConnection.get(playerId);
    if (!connectionId) throw new Error('not found');
    const view = this.autoclicker.sessionView(playerId, connectionId);
    const seq = view?.recordedEventCount ?? this.autoclickerIntervalTrace.snapshot(`${playerId}\0${connectionId}`, this.nowMonotonicMs()).at(-1)?.seq ?? 0;
    this.autoclickerTraceConnection.set(playerId, connectionId);
    const stored = this.autoclickerIntervalTrace.mark(
      `${playerId}\0${connectionId}`,
      label as AutoclickerTraceMark,
      seq,
      this.nowMonotonicMs(),
    );
    return { ok: true, duplicate: !stored };
  }

  private considerAutoclickerEnforcement(player: ServerPlayer, targetId: string): void {
    const view = this.autoclicker.sessionView(player.id, player.connectionId);
    if (!view) return;
    const decision = this.autoclickerEnforcement.consider({
      playerId: player.id,
      connectionId: player.connectionId,
      events: view.events,
      windows: view.windows,
      missingClientTelemetry: view.missingClientTelemetry,
      invalidClientTelemetry: view.invalidClientTelemetry,
      recordedEventCount: view.recordedEventCount,
      nowMonotonicMs: this.nowMonotonicMs(),
      player: {
        connected: player.connected,
        dead: player.survival.dead,
        spectator: player.gamemode === 'spectator',
        connectionId: player.connectionId,
      },
      targetIsPlayer: this.players.has(targetId),
    });
    if (!this.config.autoclickerEnforcement.enabled) {
      this.recordEnforcementDiagnostic(decision, 'enforcement_disabled', decision.action === 'high_confidence' ? 'suspicious' : decision.action);
      return;
    }
    if (decision.action !== 'high_confidence' || !decision.evidence) {
      this.recordEnforcementDiagnostic(decision, decision.reason);
      return;
    }
    if (!this.database.enabled) {
      this.recordEnforcementDiagnostic(decision, 'postgres_unavailable', 'suspicious');
      return;
    }
    if (!this.banCacheSynced()) {
      this.recordEnforcementDiagnostic(decision, 'ban_cache_unsynced', 'suspicious');
      return;
    }
    if (this.enforcementInflight.has(player.id)) {
      this.recordEnforcementDiagnostic(decision, decision.reason);
      return;
    }
    this.recordEnforcementDiagnostic(decision, decision.reason);
    this.enforcementInflight.add(player.id);
    void this.applyAutoclickerBan(player.id, decision.connectionId, decision.episodeKey, decision.evidence, decision)
      .finally(() => {
        this.enforcementInflight.delete(player.id);
      });
  }

  async applyAutoclickerBan(
    playerId: string,
    connectionId: string,
    episodeKey: string,
    evidence: HighConfidenceEvidence,
    decision?: EnforcementDecision,
  ): Promise<void> {
    if (!this.config.autoclickerEnforcement.enabled || !this.database.enabled) {
      if (decision) {
        this.recordEnforcementDiagnostic(
          decision,
          !this.config.autoclickerEnforcement.enabled ? 'enforcement_disabled' : 'postgres_unavailable',
          'suspicious',
        );
      }
      return;
    }
    const caseId = this.autoclicker.store.getByPlayer(playerId)?.caseId ?? playerId;
    this.pendingAutoBans.set(playerId, { connectionId, episodeKey, evidence, caseId });
    this.beginBanSync(playerId);
    try {
      const result = await this.temporaryBans.apply(this.autoBanInput(playerId, caseId, episodeKey, evidence));
      await this.finishAutoBan(playerId, connectionId, episodeKey, evidence, caseId, result, decision);
    } catch (error) {
      this.markBanUnsynced(playerId);
      this.endBanSync(playerId);
      if (decision) this.recordEnforcementDiagnostic(decision, 'database_write_failed', 'suspicious');
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`autoclicker temporary ban failed: ${detail.slice(0, 180)}`, 'error');
    }
  }

  async retryUnsyncedBans(): Promise<void> {
    if (this.banRetryBusy || !this.database.enabled) return;
    this.banRetryBusy = true;
    try {
      for (const playerId of [...this.banUnsynced]) {
        const pending = this.pendingAutoBans.get(playerId);
        this.beginBanSync(playerId);
        try {
          if (pending) {
            const result = await this.temporaryBans.reconcile(
              this.autoBanInput(playerId, pending.caseId, pending.episodeKey, pending.evidence),
            );
            await this.finishAutoBan(
              playerId,
              pending.connectionId,
              pending.episodeKey,
              pending.evidence,
              pending.caseId,
              result,
            );
            continue;
          }
          const deploymentId = this.config.database.enabled
            ? this.config.database.deploymentId
            : (this.database.deploymentId ?? '');
          if (!deploymentId) throw new Error('admin bans require a deployment id');
          const row = await readBan(this.database, deploymentId, this.worldId, playerId);
          if (!this.syncBanCache(playerId, row)) {
            this.markBanUnsynced(playerId);
            this.endBanSync(playerId);
            continue;
          }
          this.clearBanUnsynced(playerId);
          this.endBanSync(playerId);
        } catch (error) {
          this.markBanUnsynced(playerId);
          this.endBanSync(playerId);
          const detail = error instanceof Error ? error.message : String(error);
          serverLog(`autoclicker ban reconcile failed: ${detail.slice(0, 180)}`, 'error');
        }
      }
    } finally {
      this.banRetryBusy = false;
    }
  }

  private autoBanInput(
    playerId: string,
    caseId: string,
    episodeKey: string,
    evidence: HighConfidenceEvidence,
  ) {
    return {
      playerId,
      serverMode: this.config.serverMode,
      worldId: this.config.worldId,
      caseId,
      episodeKey,
      durationMs: this.config.autoclickerEnforcement.banDurationMs,
      evidence,
      policy: this.config.autoclickerEnforcement,
    };
  }

  private async finishAutoBan(
    playerId: string,
    connectionId: string,
    episodeKey: string,
    evidence: HighConfidenceEvidence,
    caseId: string,
    result: {
      outcome: string;
      applied: boolean;
      replayed: boolean;
      skipped: boolean;
      row: {
        banned: boolean;
        reason: string;
        adminId: string;
        observedAt: Date;
        expiresAt: Date | null;
      } | null;
    },
    decision?: EnforcementDecision,
  ): Promise<void> {
    if (result.outcome === 'outcome_unknown' || (result.outcome === 'committed' && !result.row)) {
      this.markBanUnsynced(playerId);
      this.endBanSync(playerId);
      if (decision) this.recordEnforcementDiagnostic(decision, 'database_write_failed', 'suspicious');
      return;
    }
    if (result.outcome !== 'committed' || !result.row) {
      this.clearBanUnsynced(playerId);
      this.endBanSync(playerId);
      this.pendingAutoBans.delete(playerId);
      if (decision) this.recordEnforcementDiagnostic(decision, 'database_write_failed', 'suspicious');
      return;
    }
    const applied = this.syncBanCache(playerId, result.row);
    if (!applied) {
      this.markBanUnsynced(playerId);
      this.endBanSync(playerId);
      if (decision) this.recordEnforcementDiagnostic(decision, 'database_write_failed', 'suspicious');
      return;
    }
    this.clearBanUnsynced(playerId);
    this.endBanSync(playerId);
    this.pendingAutoBans.delete(playerId);
    if (!result.row.banned) return;
    this.autoclickerEnforcement.markApplied(playerId, connectionId);
    if (decision) this.recordEnforcementDiagnostic(decision, 'ban_committed', 'high_confidence');
    this.autoBanEvidence.set(playerId, {
      ...evidence,
      caseId,
      expiresAt: result.row.expiresAt ? result.row.expiresAt.toISOString() : null,
    });
    try {
      const restored = await this.temporaryBans.loadEvidence(this.worldId, [{
        playerId,
        expiresAt: result.row.expiresAt,
      }]);
      const stored = restored.get(playerId);
      if (stored) this.autoBanEvidence.set(playerId, stored);
    } catch {
      // The in-memory evidence stays until a later restore. Missing audit is shown honestly.
    }
    if (result.replayed && this.enforcementClosed.has(episodeKey)) return;
    const current = this.players.get(playerId);
    if (!current?.connected || current.connectionId !== connectionId) return;
    if (current.survival.dead || current.gamemode === 'spectator') return;
    const delivery = this.disconnectAdminConnection(playerId, connectionId);
    if (delivery === 'closed') {
      this.enforcementClosed.add(episodeKey);
      this.closePlayerConnection?.(playerId, connectionId);
    }
  }

  /** Validate and freeze the server-owned target pose at packet receive time. */
  private capturePendingMeleeAttack(
    player: ServerPlayer,
    action: AttackAction,
  ): PendingMeleeAttack | ActionResult {
    const held = player.inventory.getSlot(action.selectedSlot);
    const pending: PendingMeleeAttack = {
      action: { ...action },
      heldItemId: held?.itemId,
      heldInstanceId: readItemInstanceId(held),
      receivedServerTick: this.tickNumber,
      attackerDimension: player.dimension,
      attackerMovementEpoch: player.movementEpoch,
      attackerConnectionId: player.connectionId,
      attackerLifeEpoch: player.lifeEpoch,
      attackerGamemode: player.gamemode,
      attackerGamemodeEpoch: player.gamemodeEpoch,
    };
    if (action.targetId === undefined || action.targetRenderTick === undefined) return pending;
    const playerTarget = this.players.get(action.targetId);
    if (playerTarget) {
      if (playerTarget.dimension !== player.dimension) {
        return {
          ok: false,
          actionSeq: action.actionSeq,
          kind: 'attack',
          reason: 'stale',
          combat: this.combatStatus(pending, 'stale', 'target_dimension_changed'),
        };
      }
      const pose = rewindCombatPose(
        playerTarget.combatPoseHistory,
        action.targetRenderTick,
        pending.receivedServerTick,
      );
      if (playerTarget.id === player.id || !playerTarget.connected || playerTarget.survival.dead
        || playerTarget.gamemode !== 'survival' || !pose || pose.dead) {
        const staleReason: CombatStaleReason = !playerTarget.connected
          ? 'target_disconnected'
          : playerTarget.survival.dead
            ? 'target_dead'
            : playerTarget.gamemode !== 'survival'
              ? 'target_gamemode'
              : !pose
                ? classifyRewindFailure(
                  playerTarget.combatPoseHistory,
                  action.targetRenderTick,
                  pending.receivedServerTick,
                )
                : 'target_pose_dead';
        return {
          ok: false,
          actionSeq: action.actionSeq,
          kind: 'attack',
          reason: 'stale',
          combat: this.combatStatus(pending, 'stale', staleReason),
        };
      }
      if (action.eyeAlpha !== undefined) {
        const tick = action.targetRenderTick;
        const valid = (t: number) => playerTarget.combatPoseHistory.some(sample =>
          sample.serverTick === t && sameCombatIdentity(sample, playerTarget));
        if (!valid(Math.floor(tick)) || !valid(Math.ceil(tick))) {
          return {
            ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'stale',
            combat: this.combatStatus(pending, 'stale', 'target_epoch_changed'),
          };
        }
      }
      return {
        ...pending,
        target: {
          kind: 'player',
          playerId: playerTarget.id,
          requestedRenderTick: action.targetRenderTick,
          pose,
          dimension: playerTarget.dimension,
          movementEpoch: playerTarget.movementEpoch,
          connectionId: playerTarget.connectionId,
          lifeEpoch: playerTarget.lifeEpoch,
          gamemode: playerTarget.gamemode,
          gamemodeEpoch: playerTarget.gamemodeEpoch,
        },
      };
    }
    const mob = this.gp(player).mobs.get(action.targetId);
    const mobPose = mob?.alive
      ? this.gp(player).mobs.rewindPose(mob.id, action.targetRenderTick, pending.receivedServerTick)
      : undefined;
    if (!mob || !mob.alive || !mobPose) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'target_mob_unavailable'),
      };
    }
    return {
      ...pending,
      target: {
        kind: 'mob',
        mobId: mob.id,
        requestedRenderTick: action.targetRenderTick,
        pose: mobPose,
      },
    };
  }

  private resolveSequencedAttack(
    player: ServerPlayer,
    pending: PendingMeleeAttack,
    attackerPose: CombatPoseSample,
  ): ActionResult {
    const { action } = pending;
    if (!player.connected) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'attacker_session_changed'),
      };
    }
    if (player.survival.dead || attackerPose.dead || player.lifeEpoch !== pending.attackerLifeEpoch) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'dead',
        combat: this.combatStatus(pending, 'stale', 'attacker_dead'),
      };
    }
    if (player.connectionId !== pending.attackerConnectionId) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'attacker_session_changed'),
      };
    }
    if (player.dimension !== pending.attackerDimension) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'attacker_dimension_changed'),
      };
    }
    if (
      player.movementEpoch !== pending.attackerMovementEpoch
      || (attackerPose.movementEpoch ?? 0) !== pending.attackerMovementEpoch
    ) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'attacker_epoch_changed'),
      };
    }
    if (
      player.gamemode !== pending.attackerGamemode
      || player.gamemodeEpoch !== pending.attackerGamemodeEpoch
    ) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'attacker_gamemode_changed'),
      };
    }
    if (this.duels.blocksCombatIntent(player.id, 'melee')) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: 'duel',
      };
    }
    if (action.eyeAlpha !== undefined) {
      const held = player.inventory.getSlot(action.selectedSlot);
      if ((action.beforeInput && player.commandQueue.find(action.commandSeq)?.selectedSlot !== action.selectedSlot)
        || attackerPose.selectedSlot !== action.selectedSlot || player.selectedSlot !== action.selectedSlot
        || held?.itemId !== pending.heldItemId || readItemInstanceId(held) !== pending.heldInstanceId) {
        return {
          ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'slot',
          combat: this.combatStatus(pending, 'stale', 'slot_stale'),
        };
      }
      const presented = presentedAttackPose(player.combatPoseHistory, attackerPose, action.eyeAlpha, player);
      if (!presented || attackerPose.serverTick !== this.tickNumber) {
        return {
          ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'stale',
          combat: this.combatStatus(pending, 'stale', 'command_boundary_missing'),
        };
      }
      attackerPose = presented;
    }
    const slot = this.resolveActionSlot(player, action.commandSeq, action.selectedSlot);
    if (!slot.ok) {
      return {
        ok: false,
        actionSeq: action.actionSeq,
        kind: 'attack',
        reason: slot.reason === 'stale' ? 'stale' : 'slot',
        combat: this.combatStatus(pending, 'stale', 'slot_stale'),
      };
    }
    this.commitActionSelectedSlot(player, slot.value, action.commandSeq);
    if (pending.target?.kind === 'player') {
      const target = this.players.get(pending.target.playerId);
      let staleReason: CombatStaleReason | undefined;
      if (!target || target.id === player.id || !target.connected) {
        staleReason = 'target_disconnected';
      } else if (target.connectionId !== pending.target.connectionId) {
        staleReason = 'target_session_changed';
      } else if (target.dimension !== pending.target.dimension || target.dimension !== player.dimension) {
        staleReason = 'target_dimension_changed';
      } else if (target.lifeEpoch !== pending.target.lifeEpoch || target.survival.dead) {
        staleReason = target.lifeEpoch !== pending.target.lifeEpoch ? 'target_dead_or_respawned' : 'target_dead';
      } else if (target.movementEpoch !== pending.target.movementEpoch) {
        staleReason = 'target_epoch_changed';
      } else if (
        target.gamemode !== pending.target.gamemode
        || target.gamemodeEpoch !== pending.target.gamemodeEpoch
      ) {
        staleReason = 'target_gamemode_changed';
      } else if (target.gamemode !== 'survival') {
        staleReason = 'target_gamemode';
      }
      if (staleReason || !target) {
        return {
          ok: false,
          actionSeq: action.actionSeq,
          kind: 'attack',
          reason: 'stale',
          combat: this.combatStatus(pending, 'stale', staleReason ?? 'target_disconnected'),
        };
      }
      const combat = this.gp(player).attack(player, this.connectedPlayers(), {
        attackerPose,
        presentedEye: action.eyeAlpha !== undefined,
        clickLook: clickLookFromAction(action, attackerPose),
        itemSlot: slot.value,
        suppressAttackerWorldSound: true,
        target: {
          kind: 'player',
          player: target,
          pose: pending.target.pose,
          requestedRenderTick: pending.target.requestedRenderTick,
        },
      });
      this.flushBlockChanges();
      this.flushPlayerInventory(player);
      return {
        ok: true,
        actionSeq: action.actionSeq,
        kind: 'attack',
        combat: { ...combat, ...this.combatTiming(pending) },
      };
    }
    if (pending.target?.kind === 'mob') {
      const mob = this.gp(player).mobs.get(pending.target.mobId);
      if (!mob || !mob.alive) {
        return {
          ok: true,
          actionSeq: action.actionSeq,
          kind: 'attack',
          combat: this.combatStatus(pending, 'stale', 'target_mob_unavailable'),
        };
      }
      const combat = this.gp(player).attack(player, this.connectedPlayers(), {
        attackerPose,
        presentedEye: action.eyeAlpha !== undefined,
        clickLook: clickLookFromAction(action, attackerPose),
        itemSlot: slot.value,
        suppressAttackerWorldSound: true,
        target: {
          kind: 'mob',
          mob,
          pose: pending.target.pose,
          requestedRenderTick: pending.target.requestedRenderTick,
        },
      });
      this.flushBlockChanges();
      this.flushPlayerInventory(player);
      return {
        ok: true,
        actionSeq: action.actionSeq,
        kind: 'attack',
        combat: { ...combat, ...this.combatTiming(pending) },
      };
    }
    const combat = this.gp(player).attack(player, this.connectedPlayers(), {
      attackerPose,
      clickLook: clickLookFromAction(action, attackerPose),
      itemSlot: slot.value,
      suppressAttackerWorldSound: true,
      allowCurrentPlayerTargets: false,
      presentedEye: action.eyeAlpha !== undefined,
      cartId: action.cartId,
    });
    this.flushBlockChanges();
    this.flushPlayerInventory(player);
    return {
      ok: true,
      actionSeq: action.actionSeq,
      kind: 'attack',
      combat: { ...combat, ...this.combatTiming(pending) },
    };
  }

  private combatTiming(pending: PendingMeleeAttack) {
    return {
      receivedServerTick: pending.receivedServerTick,
      resolvedServerTick: this.tickNumber,
      pendingTicks: Math.max(0, this.tickNumber - pending.receivedServerTick),
    };
  }

  private combatStatus(
    pending: PendingMeleeAttack,
    result: 'stale' | 'pending_timeout' | 'command_overload',
    staleReason?: CombatStaleReason,
  ) {
    const { action } = pending;
    return {
      result,
      ...(staleReason ? { staleReason } : {}),
      ...(action.targetId !== undefined ? { targetId: action.targetId } : {}),
      ...(action.targetRenderTick !== undefined ? { requestedRenderTick: action.targetRenderTick } : {}),
      ...(pending.target ? {
        resolvedRenderTick: pending.target.pose.resolvedTick,
        rewindTicks: pending.target.pose.rewindTicks,
      } : {}),
      ...this.combatTiming(pending),
    };
  }

  private sendAttackActionResult(player: ServerPlayer, action: AttackAction, result: ActionResult): void {
    this.sendTo(player, {
      type: 'action_result',
      actionSeq: action.actionSeq,
      kind: 'attack',
      ok: result.ok,
      ...(result.reason ? { reason: result.reason } : {}),
      ...(action.yaw !== undefined ? { yaw: action.yaw } : {}),
      ...(action.pitch !== undefined ? { pitch: action.pitch } : {}),
      ...(result.combat ? { combat: result.combat } : {}),
    });
  }

  handleSequencedEntityUse(
    player: ServerPlayer,
    action: EntityUseAction,
  ): { ok: true } | { ok: false; reason: string } | undefined {
    const fail = (reason: string, pending?: PendingEntityUse) => {
      const result = { ok: false as const, reason };
      this.sendEntityUseActionResult(player, action, result, pending, reason === 'dead' ? 'dead' : reason);
      return result;
    };
    if (!this.acceptActionSeq(player, action.actionSeq)) return fail('duplicate');
    if (!player.connected || player.survival.dead) return fail('dead');
    if (!Number.isInteger(action.commandSeq) || action.commandSeq < 0
      || !Number.isInteger(action.selectedSlot) || action.selectedSlot < 0 || action.selectedSlot >= Inventory.HOTBAR_SIZE
      || (action.yaw !== undefined && !Number.isFinite(action.yaw))
      || (action.pitch !== undefined && !Number.isFinite(action.pitch))
      || (action.targetRenderTick !== undefined && !Number.isFinite(action.targetRenderTick))
      || !action.targetId) {
      return fail('invalid');
    }
    const captured = this.capturePendingEntityUse(action);
    if (!captured.ok) return fail(captured.reason);
    const pending = captured.pending;
    const pose = combatPoseForCommand(player.combatPoseHistory, action.commandSeq);
    if (pose) {
      const result = this.resolveSequencedEntityUse(player, pending, pose);
      this.sendEntityUseActionResult(player, action, result, pending, result.ok ? 'accepted' : result.reason);
      return result;
    }
    if (player.commandQueue.wasOverloadSkipped(action.commandSeq)) return fail('command_overload', pending);
    if (action.commandSeq > player.appliedCommandSeq && player.commandQueue.find(action.commandSeq)) {
      if (player.pendingEntityUses.length >= MAX_PENDING_MELEE_ACTIONS) {
        return fail('stale', pending);
      }
      player.pendingEntityUses.push(pending);
      return undefined;
    }
    return fail('stale', pending);
  }

  private capturePendingEntityUse(
    action: EntityUseAction,
  ): { ok: true; pending: PendingEntityUse } | { ok: false; reason: string } {
    const receivedServerTick = this.tickNumber;
    const mobs = this.gameplay.mobs.get(action.targetId)
      ? this.gameplay.mobs
      : this.netherGameplay.mobs;
    const mob = mobs.get(action.targetId);
    if (!mob || !mob.alive || (mob.kind !== 'wolf' && mob.kind !== 'cat')) {
      return { ok: false, reason: 'invalid' };
    }
    if (action.targetRenderTick !== undefined && action.targetRenderTick > receivedServerTick) {
      return { ok: false, reason: 'stale' };
    }
    const pose = action.targetRenderTick === undefined
      ? {
        x: mob.position.x,
        y: mob.position.y,
        z: mob.position.z,
        yaw: mob.facingYaw,
        resolvedTick: receivedServerTick,
        rewindTicks: 0,
      }
      : mobs.rewindPose(mob.id, action.targetRenderTick, receivedServerTick);
    if (!pose) return { ok: false, reason: 'stale' };
    return {
      ok: true,
      pending: {
        action,
        receivedServerTick,
        target: {
          mobId: mob.id,
          ...(action.targetRenderTick !== undefined ? { requestedRenderTick: action.targetRenderTick } : {}),
          pose,
        },
      },
    };
  }

  private resolveSequencedEntityUse(
    player: ServerPlayer,
    pending: PendingEntityUse,
    pose: CombatPoseSample,
  ): { ok: true } | { ok: false; reason: string } {
    const { action } = pending;
    if (pose.dead) return { ok: false, reason: 'dead' };
    if (action.selectedSlot !== pose.selectedSlot) return { ok: false, reason: 'slot' };
    const slot = this.resolveActionSlot(player, action.commandSeq, action.selectedSlot);
    if (!slot.ok) return { ok: false, reason: slot.reason === 'stale' ? 'stale' : 'slot' };
    const mob = this.gp(player).mobs.get(pending.target.mobId);
    if (!mob || !mob.alive || (mob.kind !== 'wolf' && mob.kind !== 'cat')) {
      return { ok: false, reason: 'invalid' };
    }
    this.commitActionSelectedSlot(player, slot.value, action.commandSeq);
    const petLimit = resolvePetLimit(this.permissions, player.id, player.name);
    const look = clickLookFromAction(action, pose);
    const result = this.gp(player).useEntity(player, action, slot.value, petLimit, {
      eyeX: pose.eyeX,
      eyeY: pose.eyeY,
      eyeZ: pose.eyeZ,
      yaw: look.yaw,
      pitch: look.pitch,
      targetPose: pending.target.pose,
    });
    this.flushPlayerInventory(player);
    if (result.ok && result.kind === 'tame') {
      this.dirty = true;
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: tameSuccessMessage(result.mobKind),
        kind: 'system',
      });
    } else if (result.ok && result.kind === 'feed' && result.progress) {
      this.dirty = true;
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: tameProgressMessage(result.mobKind, result.progress),
        kind: 'system',
      });
    } else if (result.ok && (result.kind === 'sit' || result.kind === 'stand')) {
      this.dirty = true;
    } else if (!result.ok && result.reason === 'pet_limit') {
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: petLimitReachedMessage(result.ownedCount ?? 0, result.petLimit ?? petLimit),
        kind: 'system',
      });
    } else if (!result.ok && result.reason === 'pet_capacity') {
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: petCapacityReachedMessage(),
        kind: 'system',
      });
    }
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  }

  private processPendingEntityUses(): void {
    for (const player of this.players.values()) {
      if (player.pendingEntityUses.length === 0) continue;
      const keep: PendingEntityUse[] = [];
      for (const pending of player.pendingEntityUses) {
        const { action } = pending;
        const pendingTicks = this.tickNumber - pending.receivedServerTick;
        if (pendingTicks > MAX_PENDING_MELEE_TICKS) {
          this.sendEntityUseActionResult(player, action, { ok: false, reason: 'stale' }, pending, 'pending_timeout');
          continue;
        }
        const pose = combatPoseForCommand(player.combatPoseHistory, action.commandSeq);
        if (pose) {
          const result = this.resolveSequencedEntityUse(player, pending, pose);
          this.sendEntityUseActionResult(
            player,
            action,
            result,
            pending,
            result.ok ? 'accepted' : result.reason,
          );
          continue;
        }
        if (player.commandQueue.wasOverloadSkipped(action.commandSeq)) {
          this.sendEntityUseActionResult(
            player,
            action,
            { ok: false, reason: 'command_overload' },
            pending,
            'command_overload',
          );
          continue;
        }
        if (action.commandSeq > player.appliedCommandSeq && player.commandQueue.find(action.commandSeq)) {
          keep.push(pending);
          continue;
        }
        this.sendEntityUseActionResult(player, action, { ok: false, reason: 'stale' }, pending, 'stale');
      }
      player.pendingEntityUses.length = 0;
      player.pendingEntityUses.push(...keep);
    }
  }

  private entityUseDiagnostics(
    action: EntityUseAction,
    result: string,
    pending?: PendingEntityUse,
  ): EntityUseActionDiagnostics {
    return {
      result,
      actionSeq: action.actionSeq,
      commandSeq: action.commandSeq,
      targetId: action.targetId,
      ...(action.targetRenderTick !== undefined ? { requestedRenderTick: action.targetRenderTick } : {}),
      receivedServerTick: pending?.receivedServerTick ?? this.tickNumber,
      pendingTicks: pending ? Math.max(0, this.tickNumber - pending.receivedServerTick) : 0,
      ...(pending ? {
        resolvedRenderTick: pending.target.pose.resolvedTick,
        rewindTicks: pending.target.pose.rewindTicks,
      } : {}),
    };
  }

  private sendEntityUseActionResult(
    player: ServerPlayer,
    action: EntityUseAction,
    result: { ok: true } | { ok: false; reason: string },
    pending?: PendingEntityUse,
    diagnosticResult?: string,
  ): void {
    this.sendTo(player, {
      type: 'action_result',
      actionSeq: action.actionSeq,
      kind: 'entity_use',
      ok: result.ok,
      ...(result.ok ? {} : { reason: result.reason }),
      ...(action.yaw !== undefined ? { yaw: action.yaw } : {}),
      ...(action.pitch !== undefined ? { pitch: action.pitch } : {}),
      entityUse: this.entityUseDiagnostics(
        action,
        diagnosticResult ?? (result.ok ? 'accepted' : result.reason),
        pending,
      ),
    });
  }

  interact(
    player: ServerPlayer,
    intent?: BlockTargetIntent,
    actionSeq?: number,
    commandSeq?: number,
    selectedSlot?: number,
  ): { ok: true } | { ok: false; reason: string } {
    if (player.gamemode === 'spectator') return { ok: false, reason: 'spectator' };
    if (!this.acceptActionSeq(player, actionSeq)) return { ok: false, reason: 'duplicate' };
    const slot = this.resolveActionSlot(player, commandSeq, selectedSlot);
    if (!slot.ok) return slot;
    this.commitActionSelectedSlot(player, slot.value, commandSeq);
    const result = this.gp(player).useHeld(
      player,
      intent,
      commandSeq,
      slot.value,
      slot.boundaryCommandConfirmsUse,
    );
    if (result.ok) this.notePlayerActivity(player);
    if (!result.ok && result.reason === 'nether-bed') {
      this.sendPlayerNotice(player, NETHER_BED_MESSAGE, 'error');
    }
    this.dirty = true;
    this.flushBlockChanges();
    this.flushPlayerInventory(player);
    if (player.pendingSignEdit) {
      const { x, y, z } = player.pendingSignEdit;
      player.pendingSignEdit = undefined;
      if (this.worldFor(player).getBlock(x, y, z, false) === BlockId.OakSign) {
        this.sendTo(player, {
          type: 'sign_editor',
          x,
          y,
          z,
          lines: this.worldFor(player).signText(x, y, z) ?? EMPTY_SIGN_LINES,
        });
      }
    }
    if (player.pendingAnnouncement) {
      const { x, y, z } = player.pendingAnnouncement;
      player.pendingAnnouncement = undefined;
      this.openAnnouncement(player, x, y, z);
    }
    return result;
  }

  updateBook(player: ServerPlayer, message: ClientBookUpdateMessage): void {
    const draft = sanitizeBookDraft(message);
    const selected = player.inventory.getSlot(message.slot);
    if (!player.connected || player.survival.dead || player.selectedSlot !== message.slot
      || selected?.itemId !== ItemId.Book || readBookContent(selected)?.locked || !draft) {
      this.sendTo(player, { type: 'error', code: 'book_invalid', message: 'Не удалось сохранить книгу' });
      return;
    }
    const overflow = writeBookInSlot(player.inventory, message.slot, draft, message.sign ? player.name : undefined);
    if (overflow === undefined) {
      this.sendTo(player, { type: 'error', code: 'book_invalid', message: 'Не удалось сохранить книгу' });
      return;
    }
    if (overflow) this.gp(player).dropFromPlayer(player, overflow);
    player.inventoryDirty = true;
    this.dirty = true;
    this.flushPlayerInventory(player);
    this.notePlayerActivity(player);
  }

  updateSign(player: ServerPlayer, message: ClientSignUpdateMessage): void {
    const { x, y, z } = message;
    const lines = sanitizeSignLines(message.lines);
    const eye = player.controller.eyePosition();
    const reach = Math.hypot(eye.x - x - 0.5, eye.y - y - 0.5, eye.z - z - 0.5) <= PLAYER_NET_REACH;
    if (!player.connected || player.survival.dead || !reach || !isValidWorldY(y)
      || !gameplayMayMutateBlock(x, z)
      || this.worldFor(player).getBlock(x, y, z, false) !== BlockId.OakSign || !lines) {
      this.sendTo(player, { type: 'error', code: 'sign_invalid', message: 'Не удалось сохранить табличку' });
      return;
    }
    const use = this.events.createPlayerInteract(player.id, x, y, z, BlockId.OakSign);
    this.events.emit('playerInteract', use);
    if (use.cancelled || !this.worldFor(player).setSignText(x, y, z, lines)) return;
    this.notePlayerActivity(player);
    this.dirty = true;
    const key = chunkKey(floorDiv(x, 16), floorDiv(z, 16));
    for (const viewer of this.connectedPlayers()) if (viewer.knownChunks.has(key)) {
      if (viewer.dimension !== player.dimension) continue;
      this.sendTo(viewer, { type: 'sign_data', x, y, z, lines });
    }
  }

  pickup(player: ServerPlayer): void {
    if (!player.connected || player.survival.dead) return;
    const accepted = this.gp(player).collectFor(player);
    if (accepted > 0) this.notePlayerActivity(player);
    this.flushPlayerInventory(player);
  }

  vehicleInput(player: ServerPlayer, message: ClientVehicleInputMessage): void {
    if (message.action === 'exit') {
      if (!player.ridingCartId) return;
      this.gp(player).exitVehicle(player);
      if (!player.ridingCartId) this.notePlayerActivity(player);
      return;
    }
    if (message.action === 'enter' && message.entityId) {
      if (this.gp(player).enterVehicle(player, message.entityId)) {
        this.notePlayerActivity(player);
        return;
      }
      const reason = this.gp(player).consumeVehicleEnterReject();
      const text = reason === 'already_riding'
        ? 'Сначала выйдите из текущей вагонетки.'
        : reason === 'vehicle_occupied'
          ? 'Вагонетка занята.'
          : undefined;
      if (text) {
        this.sendTo(player, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
        });
      }
      return;
    } else if (message.action === 'steer' && message.forward !== undefined) {
      if (!player.ridingCartId) return;
      player.vehicleForward = Math.max(-1, Math.min(1, message.forward));
      this.notePlayerActivity(player);
    }
  }

  interactHologram(player: ServerPlayer, name: string): void {
    const hologram = this.holograms.get(name);
    if (!hologram || !hologram.enabled) return;
    const owned = this.buyer.findByHologram(name);
    if (owned) {
      this.interactBuyer(player, owned.id);
      return;
    }
    const eye = player.controller.eyePosition();
    if (!playerCanReachHologram(eye, hologram, PLAYER_NET_REACH)) return;
    if (!this.canEditHolograms(player)) {
      this.sendHologramPermissionDenied(player);
      return;
    }
    this.notePlayerActivity(player);
    this.sendTo(player, { type: 'hologram_editor', hologram: toNetworkHologram(hologram) });
  }

  updateHologramAppearance(player: ServerPlayer, message: ClientHologramUpdateMessage): void {
    const owner = this.buyer.findByHologram(message.name);
    if (owner || isBuyerHologramName(message.name)) {
      this.updateBuyerHologramAppearance(player, message, owner);
      return;
    }
    const hologram = this.holograms.get(message.name);
    if (!hologram || !hologram.enabled) {
      this.sendTo(player, {
        type: 'command_result',
        ok: false,
        name: 'holograms',
        lines: [`Hologram '${message.name}' not found.`],
      });
      this.sendTo(player, {
        type: 'chat',
        from: 'server',
        playerId: 'server',
        text: `Hologram '${message.name}' not found.`,
        kind: 'error',
      });
      return;
    }
    const eye = player.controller.eyePosition();
    if (!playerCanReachHologram(eye, hologram, PLAYER_NET_REACH)) return;
    if (!this.canEditHolograms(player)) {
      this.sendHologramPermissionDenied(player);
      return;
    }
    this.notePlayerActivity(player);
    this.holograms.updateAppearance(message.name, message, {
      playerYaw: player.controller.yaw,
      nowMs: Date.now(),
    });
  }

  private updateBuyerHologramAppearance(
    player: ServerPlayer,
    message: ClientHologramUpdateMessage,
    owner: BuyerRecord | undefined,
  ): void {
    if (!owner || owner.hologramName !== message.name.trim().toLowerCase()) {
      this.sendBuyerHologramDenied(player);
      return;
    }
    if (!this.hasBuyerPermission(player, 'buyer.edit')) {
      this.sendBuyerHologramDenied(player);
      return;
    }
    const hologram = this.holograms.get(owner.hologramName);
    if (!hologram || !hologram.enabled) {
      this.sendBuyerHologramDenied(player);
      return;
    }
    const eye = player.controller.eyePosition();
    if (!playerCanReachBuyer(eye, owner, PLAYER_NET_REACH)) return;
    this.notePlayerActivity(player);
    this.holograms.updateAppearance(owner.hologramName, message, {
      playerYaw: player.controller.yaw,
      nowMs: Date.now(),
    });
    this.buyer.captureHologramText(owner.id);
  }

  private sendBuyerHologramDenied(player: ServerPlayer): void {
    this.sendTo(player, {
      type: 'command_result',
      ok: false,
      name: 'holograms',
      lines: ['Эта голограмма принадлежит скупщику.'],
    });
    this.sendTo(player, {
      type: 'chat',
      from: 'server',
      playerId: 'server',
      text: 'Эта голограмма принадлежит скупщику.',
      kind: 'error',
    });
  }

  private canEditHolograms(player: ServerPlayer): boolean {
    return this.isOperator(player)
      || this.permissions.has(player.id, 'holograms.create');
  }

  private sendHologramPermissionDenied(player: ServerPlayer): void {
    this.sendTo(player, {
      type: 'command_result',
      ok: false,
      name: 'holograms',
      lines: ['Недостаточно прав для выполнения этой команды.'],
    });
    this.sendTo(player, {
      type: 'chat',
      from: 'server',
      playerId: 'server',
      text: 'Недостаточно прав для выполнения этой команды.',
      kind: 'error',
    });
  }

  dispatchConsole(raw: string): CommandResult {
    const command = normalizeConsoleCommand(raw);
    if (!command) return { ok: true, lines: [] };
    try {
      const dispatched = this.commands.dispatch(command, createConsoleCommandSender());
      if (isPromise(dispatched.result)) {
        this.money.track?.(dispatched.result.then((result) => {
          for (const line of result.lines) serverLog(`console: ${line}`);
        }, () => undefined));
        return { ok: true, lines: [] };
      }
      return dispatched.result ?? { ok: false, lines: ['Empty command.'] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      serverLog(`console command failed: ${message}`, 'error');
      return { ok: false, lines: [`Command failed: ${message}`] };
    }
  }

  private runPlayerCommand(player: ServerPlayer, text: string): { ok: boolean; lines: readonly string[] } {
    const commandEvent = this.events.createPlayerCommand(player.id, text);
    this.events.emit('playerCommand', commandEvent);
    if (commandEvent.cancelled) return { ok: false, lines: ['Command cancelled.'] };
    const dispatched = this.commands.dispatch(text, {
      ...player.commandSender(),
      operator: this.isOperator(player),
    });
    const publish = (result: { ok: boolean; lines: readonly string[] } | undefined): { ok: boolean; lines: readonly string[] } => {
      const lines = result?.lines ?? ['Команда не выполнена.'];
      const okResult = result?.ok ?? false;
      this.events.emit('playerCommandExecuted', { playerId: player.id, command: text, ok: okResult });
      const name = dispatched.parsed.kind === 'command' ? dispatched.parsed.name : text.slice(1);
      this.sendTo(player, { type: 'command_result', ok: okResult, name, lines });
      this.sendPlayerNotice(player, lines.join('\n'), okResult ? 'command' : 'error');
      return { ok: okResult, lines };
    };
    if (isPromise(dispatched.result)) {
      const work = dispatched.result.then(
        (result) => publish(result),
        (error: unknown) => publish({ ok: false, lines: [error instanceof Error ? error.message : 'Command failed.'] }),
      );
      this.money.track?.(work);
      return { ok: true, lines: [] };
    }
    return publish(dispatched.result);
  }

  handleChat(
    player: ServerPlayer,
    text: string,
    channel: ChatChannel = 'global',
    clientRequestId?: string,
  ): void {
    if (text.startsWith('/')) {
      const commandEvent = this.events.createPlayerCommand(player.id, text);
      this.events.emit('playerCommand', commandEvent);
      if (commandEvent.cancelled) {
        this.sendTo(player, { type: 'command_result', ok: false, name: text.slice(1).split(/\s+/)[0] ?? '', lines: ['Command cancelled.'] });
        return;
      }
      const dispatched = this.commands.dispatch(text, {
        ...player.commandSender(),
        operator: this.isOperator(player),
        ...(clientRequestId ? { clientRequestId } : {}),
      });
      const publish = (result: { ok: boolean; lines: readonly string[] } | undefined): void => {
        if (result?.ok) this.notePlayerActivity(player);
        this.events.emit('playerCommandExecuted', {
          playerId: player.id,
          command: text,
          ok: result?.ok ?? false,
        });
        const kind = result?.ok ? 'command' : 'error';
        const name = dispatched.parsed.kind === 'command' ? dispatched.parsed.name : text.slice(1);
        this.sendTo(player, {
          type: 'command_result',
          ok: result?.ok ?? false,
          name,
          lines: result?.lines ?? [],
        });
        this.sendPlayerNotice(player, text, kind);
        for (const line of result?.lines ?? []) {
          this.sendPlayerNotice(player, line, kind);
        }
        this.flushPlayerInventory(player);
        this.flushBlockChanges();
      };
      if (isPromise(dispatched.result)) {
        const work = dispatched.result.then(publish, (error: unknown) => {
          const message = error instanceof Error ? error.message : 'Command failed.';
          publish({ ok: false, lines: [message] });
        });
        this.money.track?.(work);
        return;
      }
      publish(dispatched.result);
      return;
    }
    const trimmed = text.replace(/\s+$/g, '');
    if (!trimmed) return;
    if (trimmed.length > MAX_CHAT_LENGTH) {
      this.sendChatError(player, CHAT_TOO_LONG_ERROR);
      return;
    }
    const recipients = this.chatRecipients(player, channel);
    if (!recipients) return;
    const now = Date.now();
    if (this.playerRules.chatBlocked(player.id, now)) {
      this.sendPlayerNotice(player, CHAT_COOLDOWN_MESSAGE, 'system', channel);
      return;
    }
    const censored = censorChatText(trimmed);
    this.playerRules.acceptChat(player.id, now);
    this.deliverPlayerChat(player, censored, channel, recipients);
    this.notePlayerActivity(player);
  }

  /** Yellow for rate-limit and PvP teleport notices. Other server lines keep their kind. */
  sendPlayerNotice(
    player: ServerPlayer,
    text: string,
    kind: 'system' | 'command' | 'error' = 'system',
    channel?: ChatChannel,
  ): void {
    const notice = text === CHAT_COOLDOWN_MESSAGE || isTeleportRestrictionMessage(text);
    this.sendTo(player, {
      type: 'chat',
      from: 'server',
      playerId: 'server',
      text,
      kind: notice ? 'system' : kind,
      ...(notice ? { style: 'notice' as const, channel: channel ?? 'global' } : {}),
      ...(!notice && channel ? { channel } : {}),
    });
  }

  syncPvpTimer(playerId: string, until: number, now = Date.now()): void {
    const player = this.players.get(playerId);
    if (!player?.connected) return;
    this.sendTo(player, {
      type: 'pvp_timer',
      until: until > now ? until : 0,
      serverNow: now,
    });
  }

  sendChatError(player: ServerPlayer, text: string): void {
    this.sendTo(player, {
      type: 'chat',
      from: 'server',
      playerId: 'server',
      text,
      kind: 'error',
    });
  }

  private chatRecipients(sender: ServerPlayer, channel: ChatChannel): ServerPlayer[] | undefined {
    if (channel === 'global') return this.connectedPlayers();
    if (channel === 'nearby') {
      const origin = sender.controller.position;
      return this.connectedPlayers().filter((other) => other.dimension === sender.dimension && isWithinNearbyChatRange(
        origin.x,
        origin.y,
        origin.z,
        other.controller.position.x,
        other.controller.position.y,
        other.controller.position.z,
      ));
    }
    const clan = this.clan.playerClan(sender.id);
    if (!clan) {
      this.sendChatError(sender, CHAT_NO_CLAN_HINT);
      return undefined;
    }
    const members = new Set(clan.memberIds);
    return this.connectedPlayers().filter((other) => members.has(other.id));
  }

  private deliverPlayerChat(
    sender: ServerPlayer,
    text: string,
    channel: ChatChannel,
    recipients: ServerPlayer[],
  ): void {
    const nameStyle = this.donation.nameStyle(sender.id, this.isOperator(sender));
    const payload: ServerChatMessage = {
      type: 'chat',
      messageId: crypto.randomUUID(),
      from: sender.name,
      playerId: sender.id,
      text,
      kind: 'player',
      channel,
      ...(nameStyle ? { nameStyle } : {}),
    };
    const seen = new Set<string>();
    for (const target of recipients) {
      if (seen.has(target.id)) continue;
      seen.add(target.id);
      this.sendTo(target, payload);
    }
  }

  setView(player: ServerPlayer, cx: number, cz: number, radius: number): void {
    player.viewCx = cx;
    player.viewCz = cz;
    player.viewRadius = radius;
    // A view packet must not open another generation budget between ticks.
    // Manually stepped worlds can still subscribe to already loaded columns.
    if (!this.tickTimer) this.syncChunksFor(player, { maxNewGenerates: 0 });
  }

  setActiveSocketCount(playerId: string, count: number): void {
    const player = this.players.get(playerId);
    if (!player) return;
    player.activeSocketCount = Math.max(0, Math.floor(count));
  }

  isActiveConnection(player: ServerPlayer, connectionId: string): boolean {
    return player.connected && player.connectionId === connectionId;
  }

  setGameMode(player: ServerPlayer, mode: GameMode): void {
    const changed = player.gamemode !== mode;
    player.gamemode = mode;
    if (changed) player.gamemodeEpoch += 1;
    player.controller.creativeFlightAllowed = mode === 'creative' || mode === 'spectator';
    player.controller.noclip = mode === 'spectator';
    if (mode === 'spectator') player.controller.isFlying = true;
    else if (mode !== 'creative') player.controller.isFlying = false;
    this.sendTo(player, {
      type: 'inventory',
      inventory: player.inventory.serialize(),
      selectedSlot: player.selectedSlot,
      gamemode: mode,
    });
    this.dirty = true;
  }

  broadcast(payload: unknown, exceptId?: string): void {
    for (const player of this.players.values()) {
      if (!player.connected || player.id === exceptId) continue;
      player.sink?.send(payload);
    }
  }

  sendTo(player: ServerPlayer, payload: unknown): void {
    player.sink?.send(payload);
  }

  modifications(): WorldModifications {
    return this.world.serializeModifications();
  }

  /**
   * Effective terrain deltas for a new client world: persistent modifications
   * plus the active event overlay. Does not mutate `world.modifications`.
   */
  networkModifications(): WorldModifications {
    return overlayEventPlacementOnModifications(
      this.world.serializeModifications(),
      this.worldEvents.networkPlacement(),
    );
  }

  networkChunkModifications(cx: number, cz: number): Record<string, number> {
    return overlayEventPlacementOnChunkModifications(
      this.world.serializeChunkModifications(cx, cz),
      this.worldEvents.networkPlacement(),
      cx,
      cz,
    );
  }

  blockStates(): WorldBlockStates {
    return this.world.serializeBlockStates();
  }

  /** Burning furnaces for welcome, or for one column when chunk coordinates are set. */
  networkFurnaceLit(chunkX?: number, chunkZ?: number) {
    return this.world.networkFurnaceLit(chunkX, chunkZ);
  }

  tick(): void {
    // PostgreSQL is not queried from the 20 TPS loop. Audit and idempotency
    // run only when a future service calls them.
    this.lastPhysicsTicksThisLoop = 1;
    this.clearAppliedSteps();
    this.pluginStore.duringSimulation(() => this.simulateGameplayTick());
    this.flushTickNetwork();
  }

  /**
   * Run N physics ticks but broadcast **one** player_state at the end.
   * Catch-up includes AppliedMovementStep[] so each tick remains named.
   */
  tickCatchUp(count: number): void {
    const n = Math.max(0, Math.floor(count));
    this.lastPhysicsTicksThisLoop = n;
    this.clearAppliedSteps();
    for (let i = 0; i < n; i += 1) this.pluginStore.duringSimulation(() => this.simulateGameplayTick());
    if (n > 0) this.flushTickNetwork();
  }

  private clearAppliedSteps(): void {
    for (const player of this.players.values()) player.appliedStepsThisLoop.length = 0;
  }

  private noteTpsWindow(ticks: number, now: number): void {
    this.tpsWindowTicks += ticks;
    const elapsed = now - this.tpsWindowStart;
    if (elapsed < 1000) return;
    this.lastMeasuredTps = this.tpsWindowTicks * 1000 / elapsed;
    this.lastMeasuredSnapGen = this.snapshotsGenerated * 1000 / elapsed;
    this.lastMeasuredSnapSent = this.snapshotsSent * 1000 / elapsed;
    const histogram = this.eventLoopDelay;
    if (histogram) {
      this.lastEldMean = histogram.mean / 1e6;
      this.lastEldP95 = histogram.percentile(95) / 1e6;
      this.lastEldP99 = histogram.percentile(99) / 1e6;
      this.lastEldMax = histogram.max / 1e6;
      histogram.reset();
    }
    if (this.debugSnap) {
      serverLog(
        `snap/s gen=${this.lastMeasuredSnapGen.toFixed(1)} sent=${this.lastMeasuredSnapSent.toFixed(1)} `
        + `tps=${this.lastMeasuredTps.toFixed(1)} dropped=${this.droppedTicksTotal} `
        + `loop phys=${this.lastPhysicsTicksThisLoop} late=${this.lastLoopLatenessMs.toFixed(1)} `
        + `cb=${this.lastCallbackMs.toFixed(1)} eldMean=${this.lastEldMean.toFixed(1)} `
        + `eldP99=${this.lastEldP99.toFixed(1)} eldMax=${this.lastEldMax.toFixed(1)} `
        + `chunks send=${this.lastChunkSends} gen=${this.lastChunkGens}`,
      );
    }
    this.tpsWindowStart = now;
    this.tpsWindowTicks = 0;
    this.snapshotsGenerated = 0;
    this.snapshotsSent = 0;
  }

  private gp(player: { dimension?: DimensionId }): ServerGameplay {
    return player.dimension === 'nether' ? this.netherGameplay : this.gameplay;
  }

  private worldFor(player: { dimension?: DimensionId }): VoxelWorld {
    return player.dimension === 'nether' ? this.netherWorld : this.world;
  }

  private chunkMemory(dimension: DimensionId): Set<string> {
    return dimension === 'nether' ? this.netherGeneratedChunks : this.generatedChunks;
  }

  private watchPortals(world: VoxelWorld): void {
    world.observeCommittedBlocks((changes) => {
      if (this.portalSweeping) return;
      const interesting = changes.some((change) => (
        change.previous === BlockId.Obsidian
        || change.previous === BlockId.NetherPortal
        || change.block === BlockId.Air
      ));
      if (!interesting) return;
      this.portalSweeping = true;
      try {
        for (const change of changes) {
          if (change.previous === BlockId.Obsidian || change.previous === BlockId.NetherPortal) {
            sweepInvalidPortals(world, change.x, change.y, change.z);
          }
        }
      } finally {
        this.portalSweeping = false;
      }
    });
  }

  private netherDirectory(): string {
    return join(this.worldStore.directoryFor(this.worldId), 'nether');
  }

  private async loadNether(): Promise<void> {
    const records = await new WorldPersistence(this.netherDirectory()).loadRecords();
    if (!records) return;
    const snapshot = parseWorldSnapshot(fsRecordsToSnapshot(records));
    this.netherWorld.restore({
      timeOfDay: snapshot.timeOfDay,
      modifications: snapshot.modifications,
      chests: (snapshot.chests ?? {}) as never,
      furnaces: (snapshot.furnaces ?? {}) as never,
      signs: snapshot.signs,
      blockStates: snapshot.blockStates,
    });
    this.netherGameplay.restoreEntities(snapshot);
  }

  private async saveNether(): Promise<void> {
    const entities = this.netherGameplay.persistEntities();
    const snapshot = parseWorldSnapshot({
      schemaVersion: 1,
      worldgenVersion: 1,
      summary: {
        id: `${this.worldId}:nether`,
        name: 'Пекло',
        seed: this.seed,
        mode: 'survival',
        kind: 'server',
        createdAt: this.createdAt,
        updatedAt: Date.now(),
        playTimeSeconds: 0,
      },
      timeOfDay: this.netherWorld.timeOfDay,
      weather: 'clear',
      player: placeholderPlayer(this.spawn),
      players: {},
      modifications: this.netherWorld.serializeModifications(),
      blockStates: this.netherWorld.serializeBlockStates(),
      ...entities,
      serverWorld: {
        id: `${this.worldId}:nether`,
        initialized: true,
        spawnImported: true,
        importVersion: 0,
        spawn: this.spawn,
      },
    });
    await new WorldPersistence(this.netherDirectory()).saveRecords(snapshotToFsRecords(snapshot));
  }

  private simulateGameplayTick(): void {
    const started = performance.now();
    this.tickNumber += 1;
    const dt = this.dt;
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      player.lastServerSimAt = started;
      player.appliedCommandBoundaryThisTick = false;
      player.bowReleaseBoundaryThisTick = undefined;
    }
    if (this.debugTickOrder) this.kernelTrace.length = 0;
    const overworldPlayers = this.connectedPlayers().filter((player) => player.dimension !== 'nether');
    const netherPlayers = this.connectedPlayers().filter((player) => player.dimension === 'nether');
    const metrics = this.gameplay.tick(overworldPlayers, dt, {
      tickPlayers: () => this.tickConnectedPlayers(dt, overworldPlayers),
      trace: this.debugTickOrder ? this.kernelTrace : undefined,
    });
    this.netherGameplay.tick(netherPlayers, dt, {
      tickPlayers: () => this.tickConnectedPlayers(dt, netherPlayers),
    });
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      this.gp(player).updateRiding(player, player.lastInput.sneak);
    }
    this.recordCombatPoses();
    this.gameplay.mobs.recordPoseHistory(this.tickNumber);
    this.netherGameplay.mobs.recordPoseHistory(this.tickNumber);
    this.tickPortalChannels();
    this.enforceCosmeticPetRights();
    this.cosmeticEnsureTicks += 1;
    if (this.cosmeticEnsureTicks >= 20) {
      this.cosmeticEnsureTicks = 0;
      this.refreshCosmeticPets();
    }
    this.processPendingBowReleases();
    this.processPendingAttacks();
    this.processPendingEntityUses();
    this.lastTickMs = performance.now() - started;
    this.maxTickMs = Math.max(this.maxTickMs, this.lastTickMs, metrics.maxTickMs);
    this.autoMine.tick();
    this.holograms.noteAutomineSchedule();
    this.worldEvents.tick();
    this.syncEventChestBar();
    this.duels.tick();
    this.megaZombie.tick(dt);
    this.flushBlockChanges();
    const wallMs = performance.now() - started;
    if (this.debugTickMs && wallMs >= 16) {
      serverLog(
        `tick-ms n=${this.tickNumber} wall=${wallMs.toFixed(2)} gameplay=${this.lastTickMs.toFixed(2)} `
        + `blocks=${metrics.blockChanges} entities=${metrics.entities} online=${this.onlineCount()}`,
        'warn',
      );
    }
    this.lastTickMetrics = metrics;
    this.sampleReferralActivity();
    this.sampleClanPlaytime();
    this.finishRtpSearches();
    this.teleports.tick(dt * 1000);
    if (this.tickNumber % 20 === 0) this.refreshOpenDonateMenus();
    if (this.connectedPlayers().length > 0) this.snapshotsGenerated += 1;
  }

  private refreshOpenDonateMenus(): void {
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      const session = this.menuSessions.get(player.id);
      if (!session || (session.screen !== 'donate' && !session.screen.startsWith('donate-'))) continue;
      this.flushMenu(player);
    }
  }

  private finishRtpSearches(): void {
    for (const result of this.rtpSessions.tick()) {
      const player = this.players.get(result.playerId);
      if (result.dest) {
        const teleported = this.teleports.schedule(result.playerId, {
          ...result.dest,
          dimension: result.request.state.dimension,
        }, result.request.reason, {
          warmupMs: result.request.warmupMs,
          cooldownMs: result.request.cooldownMs,
          cancelOnMove: result.request.cancelOnMove,
          cancelOnDamage: result.request.cancelOnDamage,
        });
        if (!teleported.ok && player) {
          this.sendPlayerNotice(player, teleported.error ?? 'RTP failed.', 'error');
        } else if (player) {
          this.sendTo(player, {
            type: 'chat',
            from: 'server',
            playerId: 'server',
            text: 'Found a safe location.',
            kind: 'system',
          });
        }
      } else if (player) {
        this.sendTo(player, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text: 'Could not find a safe RTP location. Try again.',
          kind: 'error',
        });
      }
    }
  }

  private flushTickNetwork(): void {
    this.streamColumns();
    this.flushFurnaceLit();
    const tickClock = {
          physicsTps: this.lastMeasuredTps,
          snapGen: this.lastMeasuredSnapGen,
          snapSent: this.lastMeasuredSnapSent,
          droppedTicks: this.droppedTicksTotal,
          elapsedMs: this.lastLoopElapsedMs,
          accumulatorMs: this.lastLoopAccumulatorMs,
          physicsTicksThisLoop: this.lastPhysicsTicksThisLoop,
          latenessMs: this.lastLoopLatenessMs,
          callbackMs: this.lastCallbackMs,
          eldMean: this.lastEldMean,
          eldP95: this.lastEldP95,
          eldP99: this.lastEldP99,
          eldMax: this.lastEldMax,
          tickWallMs: this.lastTickMs,
          entities: this.lastTickMetrics.entities,
          blockChanges: this.lastTickMetrics.blockChanges,
          chunkSends: this.lastChunkSends,
          chunkGens: this.lastChunkGens,
          inputGapMs: this.maxInputGapMs(),
          inputPackets: this.maxInputPacketsThisLoop(),
        };
    for (const dimension of ['overworld', 'nether'] as const) {
      const group = this.visiblePlayers().filter((player) => player.dimension === dimension);
      if (group.length === 0) continue;
      replicatePlayers(group, {
        type: 'player_state',
        tick: this.tickNumber,
        physicsTicks: Math.max(1, this.lastPhysicsTicksThisLoop),
        tickClock,
      });
      this.snapshotsSent += group.length;
    }
    this.resetInputPacketCounters();
    for (const player of this.players.values()) {
      const gameplay = this.gp(player);
      if (player.totemActivated) {
        gameplay.whMarks.clearTarget(player.id);
        const position = player.controller.position;
        const x = position.x;
        const y = position.y + 1;
        const z = position.z;
        gameplay.emitWorldSound('totem.activate', x, y, z);
        const packet = { type: 'totem_activate' as const, playerId: player.id, x, y, z };
        for (const listener of this.connectedPlayers()) {
          if (listener.dimension !== player.dimension) continue;
          if (listenerHearsWorldSound(listener.controller.position, packet, TOTEM_PRESENTATION_DISTANCE)) {
            this.sendTo(listener, packet);
          }
        }
        player.totemActivated = false;
      }
      if (!player.connected || player.survival.dead) gameplay.whMarks.clearPlayer(player.id);
    }
    const recipients = this.connectedPlayers();
    const riders = {
      overworld: collectMinecartPassengers(recipients.filter(p => p.dimension === 'overworld')),
      nether: collectMinecartPassengers(recipients.filter(p => p.dimension === 'nether')),
    };
    const indexes = {
      overworld: groupsForIndex(this.gameplay, riders.overworld, 'overworld'),
      nether: groupsForIndex(this.netherGameplay, riders.nether, 'nether'),
    };
    function groupsForIndex(game: WorldInstance['gameplay'], passengers: ReadonlyMap<string,string>, id: DimensionId) {
      return recipients.filter(p => p.dimension === id).length >= 8 ? game.snapshotIndex(passengers) : undefined;
    }
    const scene = sceneEncoder(this.tickNumber);
    for (const player of recipients) {
      const gameplay = this.gp(player);
      const passengers = riders[player.dimension];
      const targetIds = gameplay.whMarks.forViewer(player.id, this.worldFor(player).tickNumber)
          .filter((id) => {
            const target = this.players.get(id);
            return target?.connected && target.dimension === player.dimension && !target.survival.dead;
          });
      const entities = indexes[player.dimension]?.(player.controller.position)
        ?? gameplay.snapshotsNear(player.controller.position, passengers);
      if (player.sink?.sceneCodec === 1 && player.sink.sendEncoded) {
        player.sink.sendEncoded(scene(targetIds, entities));
      } else {
        this.sendTo(player, { type: 'wh_marks', targetIds });
        this.sendTo(player, { type: 'entity_snapshot', tick: this.tickNumber, entities });
      }
      this.flushPlayerInventory(player, false);
      this.flushHealth(player);
    }
    this.flushOpenFurnaceViews();
    for (const dimension of ['overworld', 'nether'] as const) {
      const gameplay = dimension === 'nether' ? this.netherGameplay : this.gameplay;
      const listeners = this.connectedPlayers().filter((player) => player.dimension === dimension);
      const entityEvents = gameplay.consumeEntityEvents();
      if (entityEvents.length > 0) {
        for (const player of listeners) {
          this.sendTo(player, { type: 'entity_event', tick: this.tickNumber, events: entityEvents });
        }
      }
      const worldSounds = gameplay.consumeWorldSounds();
      for (const player of listeners) {
        const hearable: WorldSoundEvent[] = [];
        for (const sound of worldSounds) {
          if (sound.excludePlayerIds?.includes(player.id)) continue;
          if (!listenerHearsWorldSound(
            player.controller.position,
            sound,
            worldSoundMaxDistance(sound.event),
          )) continue;
          hearable.push({
            event: sound.event,
            x: sound.x,
            y: sound.y,
            z: sound.z,
            ...(sound.pitch !== undefined ? { pitch: sound.pitch } : {}),
            ...(sound.volume !== undefined ? { volume: sound.volume } : {}),
          });
        }
        if (hearable.length > 0) this.sendTo(player, { type: 'world_sound', sounds: hearable });
      }
    }
    if (this.tickNumber % 20 === 0) {
      for (const player of this.connectedPlayers()) {
        this.sendTo(player, { type: 'time', timeOfDay: this.worldFor(player).timeOfDay });
      }
    }
    if (this.tickNumber % 200 === 0) {
      const kernel = this.debugTickOrder && this.kernelTrace.length > 0
        ? ` kernel ${formatGameplayKernelTrace(this.kernelTrace)}`
        : '';
      const metrics = this.lastTickMetrics;
      serverLog(
        `tick ${this.tickNumber} ${this.lastTickMs.toFixed(2)}ms max ${this.maxTickMs.toFixed(2)}ms `
        + `players ${this.onlineCount()} entities ${metrics.entities} blocks ${metrics.blockChanges}`
        + ` tps=${this.lastMeasuredTps.toFixed(1)} snapGen=${this.lastMeasuredSnapGen.toFixed(1)} `
        + `snapSent=${this.lastMeasuredSnapSent.toFixed(1)}${kernel}`,
      );
    }
    this.sweepAfk();
    this.sweepRewardedToolOffers();
    this.sweepDisconnected();
  }

  acceptClientActionSeq(player: ServerPlayer, actionSeq: number | undefined): boolean {
    return this.acceptActionSeq(player, actionSeq);
  }

  /**
   * A new browser client always starts input seq at 0. Keep lastInputSeq
   * only for the live socket; otherwise re-entry after Anarchy→SP→Anarchy
   * rejects every WASD packet as stale while look/chat still work.
   */
  private acceptActionSeq(player: ServerPlayer, actionSeq: number | undefined): boolean {
    if (actionSeq === undefined) return true;
    if (actionSeq < player.lastActionSeq) return false;
    if (actionSeq === player.lastActionSeq) return false;
    player.lastActionSeq = actionSeq;
    return true;
  }

  private resolveActionSlot(
    player: ServerPlayer,
    commandSeq: number | undefined,
    selectedSlot: number | undefined,
  ): { ok: true; value: number; boundaryCommandConfirmsUse: boolean } | { ok: false; reason: string } {
    if (selectedSlot === undefined) {
      return {
        ok: true,
        value: player.selectedSlot,
        boundaryCommandConfirmsUse: player.lastInput.use === true,
      };
    }
    if (!Number.isInteger(selectedSlot) || selectedSlot < 0 || selectedSlot >= Inventory.HOTBAR_SIZE) {
      return { ok: false, reason: 'slot' };
    }
    if (commandSeq === undefined) {
      return {
        ok: true,
        value: selectedSlot,
        boundaryCommandConfirmsUse: player.lastInput.use === true && player.selectedSlot === selectedSlot,
      };
    }
    const historical = player.actionPoseHistory.find((sample) => sample.commandSeq === commandSeq);
    const command = player.commandQueue.find(commandSeq);
    const commandState = command ?? historical;
    if (!commandState) {
      if (commandSeq === player.appliedCommandSeq && selectedSlot === player.selectedSlot) {
        return {
          ok: true,
          value: selectedSlot,
          boundaryCommandConfirmsUse: player.lastInput.use === true,
        };
      }
      return { ok: false, reason: 'stale' };
    }
    const slotChangedAfterBoundary = commandState.selectedSlot !== selectedSlot;
    // Reject only truly stale packets: an older command after a newer input
    // already applied. A 1–9 press after the last sent input uses the same
    // commandSeq with a newer selectedSlot and must still succeed.
    if (slotChangedAfterBoundary && commandSeq < player.lastInputSeq) {
      return { ok: false, reason: 'slot' };
    }
    return {
      ok: true,
      value: selectedSlot,
      boundaryCommandConfirmsUse: command?.use === true && !slotChangedAfterBoundary,
    };
  }

  private commitActionSelectedSlot(
    player: ServerPlayer,
    slot: number,
    commandSeq: number | undefined,
  ): void {
    player.selectedSlot = slot;
    if (commandSeq === undefined || !Number.isInteger(commandSeq)) return;
    player.actionSelectedSlot = { commandSeq, slot };
  }

  private resetConnectionInput(player: ServerPlayer): void {
    player.lastMeleeFrame = undefined;
    player.lastInputSeq = inputSeqAfterReconnect();
    player.appliedCommandSeq = -1;
    player.lastActionSeq = -1;
    player.lastBowReleaseSeq = -1;
    player.commandQueue.clear({
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
      selectedSlot: player.selectedSlot,
    });
    player.appliedStepsThisLoop.length = 0;
    player.actionPoseHistory.length = 0;
    player.combatPoseHistory.length = 0;
    player.pendingAttacks.length = 0;
    player.pendingBowReleases.length = 0;
    player.pendingEntityUses.length = 0;
    player.bowReleaseCommandStates.clear();
    player.bowReleaseBoundaryThisTick = undefined;
    player.inventoryRequests.clear();
    clearMiningLock(player);
    player.bowUseTicks = 0;
    player.foodUseTicks = 0;
    player.useStartCommandSeq = undefined;
    player.useSelectedSlot = undefined;
    player.useItemId = undefined;
    player.foodUseBoundaryCommandConfirmed = undefined;
    player.bowUseBoundaryCommandConfirmed = undefined;
    player.lastUse = false;
    player.lastSprint = false;
    player.vehicleForward = 0;
    player.actionSelectedSlot = undefined;
    player.lastInput = {
      ...IDLE_INPUT,
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
      selectedSlot: player.selectedSlot,
    };
    player.knownChunks.clear();
  }

  /** Player physics + survival + mining/use hold. Invoked from GameplayKernel `players` step. */
  private tickConnectedPlayers(dt: number, only?: readonly ServerPlayer[]): void {
    for (const player of only ?? this.players.values()) {
      if (!player.connected) continue;
      const queuedCommand = player.commandQueue.peek();
      const command = player.commandQueue.takeForTick();
      player.appliedCommandBoundaryThisTick = command !== null && command === queuedCommand;
      if (command) {
        player.lastInput = inputFromCommand(command);
        player.appliedCommandSeq = command.commandSeq;
        const override = player.actionSelectedSlot;
        if (override && command.commandSeq <= override.commandSeq) {
          player.selectedSlot = override.slot;
        } else {
          player.selectedSlot = command.selectedSlot;
          player.actionSelectedSlot = undefined;
        }
        player.controller.yaw = command.yaw;
        player.controller.pitch = command.pitch;
        player.vehicleForward = command.vehicleForward
          ?? (player.ridingCartId ? command.forward : 0);
        if (command.use !== true) {
          player.bowReleaseBoundaryThisTick = player.bowReleaseCommandStates.get(command.commandSeq);
          player.bowReleaseCommandStates.delete(command.commandSeq);
        }
      }
      if (player.survival.dead) {
        player.restingBed = undefined;
        this.clearPlayerEmote(player);
        player.controller.velocity.set(0, 0, 0);
        player.controller.clearMeleeKnockback();
        this.flushHealthIfDeadThenRespawn(player);
        const position = player.controller.position;
        player.appliedStepsThisLoop.push({
          serverTick: this.tickNumber,
          commandSeq: player.appliedCommandSeq >= 0 ? player.appliedCommandSeq : 0,
          x: position.x,
          y: position.y,
          z: position.z,
          vx: 0,
          vy: 0,
          vz: 0,
          onGround: player.controller.onGround,
          flying: player.controller.isFlying,
          sneaking: player.controller.sneaking,
          sprinting: false,
          meleeKnockback: false,
        });
        continue;
      }
      this.freezeDuelMovement(player);
      const input = player.lastInput;
      let exitedRest = false;
      if (player.restingBed) {
        const rest = player.restingBed;
        if (!isBedRestValid(this.worldFor(player), rest) || command?.jump === true) {
          player.restingBed = undefined;
          player.controller.teleport(bedExitPosition(this.worldFor(player), rest));
          exitedRest = true;
          player.lastInput = { ...player.lastInput, jump: false, manualJump: false };
        } else {
          player.controller.velocity.set(0, 0, 0);
          player.controller.clearMeleeKnockback();
        }
      }
      this.tickPlayerEmote(player, command);
      const jump = input.jump && !exitedRest;
      const using = input.use === true;
      const heldItemId = player.inventory.getSlot(player.selectedSlot)?.itemId;
      const movement = movementDuringItemUse({
        forward: input.forward,
        right: input.right,
        jump,
        ...(input.manualJump !== undefined ? { manualJump: input.manualJump && !exitedRest } : {}),
        sneak: input.sneak,
        sprint: input.sprint,
        descend: input.descend,
        flySprint: input.flySprint,
      }, heldItemId, using);
      const before = player.controller.position.clone();
      player.controller.creativeFlightAllowed = player.gamemode === 'creative';
      const riding = Boolean(player.ridingCartId);
      const playerWorld = this.worldFor(player);
      if (!player.restingBed) player.controller.tick(playerWorld, {
        yaw: input.yaw,
        pitch: input.pitch,
        locomotion: !riding,
        movement: () => ({
          forward: riding ? 0 : movement.forward,
          right: riding ? 0 : movement.right,
          jump: riding ? false : movement.jump,
          manualJump: riding ? false : manualJumpLevel(movement),
          sneak: movement.sneak,
          sprint: movement.sprint,
          descend: movement.descend,
          flySprint: movement.flySprint,
        }),
      }, dt, (amount, cause) => {
        if (player.gamemode !== 'survival' || player.connectionLost) return;
        if (this.duels.suppressesIncomingDamage(player.id)) return;
        const event = this.events.createPlayerDamage(player.id, amount, cause);
        this.events.emit('playerDamage', event);
        if (event.cancelled) return;
        player.survival.damage(amount, cause === 'fall' ? 'fall' : 'generic', { armor: player.inventory });
        this.events.emit('playerDamaged', { playerId: player.id, amount, cause });
        if (player.survival.dead) {
          this.events.emit('entityDeath', {
            entityId: player.id,
            cause,
            playerId: player.id,
            deathEventId: player.survival.deathEventId,
          });
        }
        this.flushHealthIfDeadThenRespawn(player);
      });
      player.combat.setHeldItem(player.inventory.getSlot(player.selectedSlot)?.itemId);
      player.combat.setOffhand(player.inventory.offhand?.itemId);
      player.combat.updateUse(using, true, !player.survival.dead);
      if (player.gamemode === 'survival') {
        player.survival.tick(dt, {
          player: player.controller,
          world: playerWorld,
          armor: player.inventory,
          inFire: player.controller.inFire,
          sprinting: player.controller.sprinting,
          swimming: player.controller.inWater,
          preventDamage: this.duels.suppressesIncomingDamage(player.id) || player.connectionLost,
        });
        this.flushHealthIfDeadThenRespawn(player);
      }
      if (player.window.kind === 'enchanting-table' && this.abandonDestroyedContainer(player)) {
        this.flushPlayerInventory(player);
      }
      if (shouldKeepMiningLock({
        mining: input.mining,
        appliedCommandSeq: player.appliedCommandSeq,
        miningStartCommandSeq: player.miningStartCommandSeq,
      })) {
        const before = player.miningProgress;
        const target = player.miningTarget;
        this.gp(player).advanceMining(player);
        if (process.env.FC_DEBUG_MINING === '1' && target) {
          serverLog(
            `mine progress ${player.name} target=${target.x},${target.y},${target.z}`
            + ` ${before.toFixed(3)}→${player.miningProgress.toFixed(3)}`
            + ` startCmd=${player.miningStartCommandSeq ?? '—'} applied=${player.appliedCommandSeq}`
            + ` input.mining=${input.mining === true ? 1 : 0} queue=${player.commandQueue.length}`,
          );
        }
      }
      else clearMiningLock(player);
      this.gp(player).advanceUseHold(player, using, player.appliedCommandSeq, player.selectedSlot);
      player.recordAppliedInput(this.tickNumber, {
        seq: player.appliedCommandSeq >= 0 ? player.appliedCommandSeq : player.lastInputSeq,
        forward: riding || player.restingBed ? 0 : input.forward,
        right: riding || player.restingBed ? 0 : input.right,
        jump: riding || player.restingBed ? false : jump,
        sneak: input.sneak,
        descend: input.descend === true,
        flySprint: input.flySprint === true,
      });
      const position = player.controller.position;
      const velocity = player.controller.velocity;
      player.appliedStepsThisLoop.push({
        serverTick: this.tickNumber,
        commandSeq: player.appliedCommandSeq >= 0 ? player.appliedCommandSeq : 0,
        x: position.x,
        y: position.y,
        z: position.z,
        vx: velocity.x,
        vy: velocity.y,
        vz: velocity.z,
        onGround: player.controller.onGround,
        flying: player.controller.isFlying,
        sneaking: player.controller.sneaking,
        sprinting: player.controller.sprinting,
        meleeKnockback: player.controller.inMeleeKnockback,
      });
      if (player.appliedStepsThisLoop.length > APPLIED_STEPS_MAX) {
        player.appliedStepsThisLoop.splice(0, player.appliedStepsThisLoop.length - APPLIED_STEPS_MAX);
      }
      const moved = player.controller.position.distanceTo(before);
      if (moved > 1e-4) {
        const event = this.events.createPlayerMove(
          player.id,
          player.controller.position.x,
          player.controller.position.y,
          player.controller.position.z,
        );
        this.events.emit('playerMove', event);
        if (event.cancelled) {
          player.controller.teleport(before);
        }
      }
      this.snapDuelMovement(player);
      const eye = player.controller.eyePosition();
      recordActionPose(player.actionPoseHistory, {
        commandSeq: player.appliedCommandSeq >= 0 ? player.appliedCommandSeq : 0,
        eyeX: eye.x,
        eyeY: eye.y,
        eyeZ: eye.z,
        selectedSlot: player.selectedSlot,
      });
    }
  }

  /** Snapshot combat state only after the complete authoritative physics/gameplay tick. */
  private recordCombatPoses(): void {
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      const eye = player.controller.eyePosition();
      const aabb = player.controller.aabb;
      const position = player.controller.position;
      recordCombatPose(player.combatPoseHistory, {
        serverTick: this.tickNumber,
        commandSeq: player.appliedCommandSeq >= 0 ? player.appliedCommandSeq : 0,
        commandBoundary: player.appliedCommandBoundaryThisTick,
        eyeX: eye.x,
        eyeY: eye.y,
        eyeZ: eye.z,
        positionX: position.x,
        positionY: position.y,
        positionZ: position.z,
        yaw: player.controller.yaw,
        pitch: player.controller.pitch,
        selectedSlot: player.selectedSlot,
        connectionId: player.connectionId,
        dimension: player.dimension,
        lifeEpoch: player.lifeEpoch,
        gamemodeEpoch: player.gamemodeEpoch,
        movementEpoch: player.movementEpoch,
        ...(player.bowReleaseBoundaryThisTick ? { bowRelease: player.bowReleaseBoundaryThisTick } : {}),
        aabb: { ...aabb },
        dead: player.survival.dead,
        fallDistance: player.controller.fallDistance,
        onGround: player.controller.onGround,
        sprinting: player.controller.sprinting,
        inWater: player.controller.inWater,
        onLadder: player.controller.onLadder,
        riding: Boolean(player.ridingCartId),
      });
    }
  }

  private processPendingBowReleases(): void {
    for (const player of this.players.values()) {
      if (player.pendingBowReleases.length === 0) continue;
      const keep: PendingBowRelease[] = [];
      for (const pending of player.pendingBowReleases) {
        const { action } = pending;
        const pendingTicks = this.tickNumber - pending.receivedServerTick;
        if (pendingTicks > MAX_PENDING_BOW_TICKS) {
          this.sendBowActionResult(player, action, this.bowFailure(pending, 'stale', 'pending_timeout'));
          continue;
        }
        if (this.duels.blocksCombatIntent(player.id, 'projectile')) {
          this.sendBowActionResult(player, action, this.bowFailure(pending, 'duel', 'duel'));
          continue;
        }
        const pose = combatPoseForCommand(player.combatPoseHistory, action.commandSeq);
        if (pose) {
          const result = this.resolveSequencedBowRelease(player, pending, pose);
          if (result.ok) this.notePlayerActivity(player);
          this.sendBowActionResult(player, action, result);
          continue;
        }
        const boundary = this.commandBoundaryState(player, action.commandSeq);
        if (boundary === 'overload') {
          this.sendBowActionResult(player, action, this.bowFailure(pending, 'stale', 'command_overload'));
          continue;
        }
        if (boundary === 'queued' || boundary === 'future') {
          keep.push(pending);
          continue;
        }
        this.sendBowActionResult(player, action, this.bowFailure(pending, 'stale', 'boundary_missing'));
      }
      player.pendingBowReleases.length = 0;
      player.pendingBowReleases.push(...keep);
    }
  }

  /** C-2 and C-1 predate admission. Once compacted, a later input cannot
   * supply them. Stop waiting for C and release its pin on the next enqueue. */
  private closeCompactedMeleeFrames(player: ServerPlayer): void {
    const retained = (seq: number) => player.commandQueue.isQueued(seq)
      || !!combatPoseForCommand(player.combatPoseHistory, seq);
    for (let i = player.pendingAttacks.length - 1; i >= 0; i--) {
      const pending = player.pendingAttacks[i]!;
      const { action } = pending;
      if (action.eyeAlpha === undefined || (retained(action.commandSeq - 2) && retained(action.commandSeq - 1))) continue;
      player.pendingAttacks.splice(i, 1);
      this.sendAttackActionResult(player, action, {
        ok: false, actionSeq: action.actionSeq, kind: 'attack', reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'command_boundary_missing'),
      });
    }
  }

  private processPendingAttacks(): void {
    for (const player of this.players.values()) {
      if (player.pendingAttacks.length === 0) continue;
      const keep: PendingMeleeAttack[] = [];
      for (const pending of player.pendingAttacks) {
        const { action } = pending;
        if (!player.connected || player.connectionId !== pending.attackerConnectionId) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'stale',
            combat: this.combatStatus(pending, 'stale', 'attacker_session_changed'),
          });
          continue;
        }
        if (player.survival.dead || player.lifeEpoch !== pending.attackerLifeEpoch) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'dead',
            combat: this.combatStatus(pending, 'stale', 'attacker_dead'),
          });
          continue;
        }
        if (player.dimension !== pending.attackerDimension) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'stale',
            combat: this.combatStatus(pending, 'stale', 'attacker_dimension_changed'),
          });
          continue;
        }
        if (player.movementEpoch !== pending.attackerMovementEpoch) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'stale',
            combat: this.combatStatus(pending, 'stale', 'attacker_epoch_changed'),
          });
          continue;
        }
        if (
          player.gamemode !== pending.attackerGamemode
          || player.gamemodeEpoch !== pending.attackerGamemodeEpoch
        ) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'stale',
            combat: this.combatStatus(pending, 'stale', 'attacker_gamemode_changed'),
          });
          continue;
        }
        const pendingTicks = this.tickNumber - pending.receivedServerTick;
        if (pendingTicks > MAX_PENDING_MELEE_TICKS) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'stale',
            combat: this.combatStatus(pending, 'pending_timeout'),
          });
          continue;
        }
        const pose = combatPoseForCommand(player.combatPoseHistory, action.commandSeq);
        if (pose) {
          const result = this.resolveSequencedAttack(player, pending, pose);
          if (result.ok) this.notePlayerActivity(player);
          this.sendAttackActionResult(player, action, result);
          continue;
        }
        if (player.commandQueue.wasOverloadSkipped(action.commandSeq)) {
          this.sendAttackActionResult(player, action, {
            ok: false,
            actionSeq: action.actionSeq,
            kind: 'attack',
            reason: 'command_overload',
            combat: this.combatStatus(pending, 'command_overload'),
          });
          continue;
        }
        // A missing C can still be adjacent only until the tick that applied C-1.
        const predecessor = action.commandSeq - 1;
        const awaitingInput = action.beforeInput && player.lastInputSeq === predecessor
          && (player.commandQueue.isQueued(predecessor)
            || combatPoseForCommand(player.combatPoseHistory, predecessor)?.serverTick === this.tickNumber);
        if (action.commandSeq > player.appliedCommandSeq && (awaitingInput || player.commandQueue.isQueued(action.commandSeq))) {
          keep.push(pending);
          continue;
        }
        this.sendAttackActionResult(player, action, {
          ok: false,
          actionSeq: action.actionSeq,
          kind: 'attack',
          reason: 'stale',
          combat: this.combatStatus(pending, 'stale', 'command_boundary_missing'),
        });
      }
      player.pendingAttacks.length = 0;
      player.pendingAttacks.push(...keep);
    }
  }

  private sweepDisconnected(): void {
    const now = this.nowMs();
    for (const player of [...this.players.values()]) {
      if (player.connected) continue;
      if (now - player.disconnectedAt < DISCONNECT_GRACE_MS) continue;
      if (player.connectionLost) {
        player.connectionLost = false;
        this.broadcast({ type: 'player_left', playerId: player.id }, player.id);
        this.notifyFriendsOfPresence(player, 'left');
      }
      this.tokens.delete(player.sessionToken);
      this.settleEnchantingInput(player);
      this.storedPlayers[player.id] = this.durablePlayerRecord(player);
      this.playerRules.forget(player.id);
      this.players.delete(player.id);
    }
  }

  /** One `furnace_lit` per lit edge, to every connected player. No slots. */
  private flushFurnaceLit(): void {
    if (this.pendingFurnaceLit.length === 0) return;
    const pending = this.pendingFurnaceLit.splice(0);
    for (const change of pending) {
      const message = {
        type: 'furnace_lit' as const,
        x: change.x,
        y: change.y,
        z: change.z,
        burning: change.burning,
      };
      for (const player of this.connectedPlayers()) {
        if (player.dimension === change.dimension) this.sendTo(player, message);
      }
    }
  }

  private flushBlockChanges(): void {
    for (const dimension of ['overworld', 'nether'] as const) {
      const changes = (dimension === 'nether' ? this.netherGameplay : this.gameplay).consumeBlockChanges();
      if (changes.length === 0) continue;
      this.dirty = true;
      const message = changes.length === 1
        ? { type: 'block_update' as const, ...changes[0] }
        : { type: 'block_batch' as const, changes };
      let encoded: string | undefined;
      let compact: string | undefined;
      for (const player of this.connectedPlayers()) {
        if (player.dimension !== dimension) continue;
        const sink = player.sink;
        if (sink?.blockCodec && sink.sendBlock && sink.sendEncoded && changes.length <= 512) {
          if (changes.length === 1) sink.sendBlock(compact ??= encodeBlockRow(changes[0]!));
          else sink.sendEncoded(compact ??= '["batch1",[' + changes.map(encodeBlockRow).join(',') + ']]');
        } else if (player.sink?.sendEncoded) player.sink.sendEncoded(encoded ??= JSON.stringify(message));
        else this.sendTo(player, message);
      }
    }
  }

  private flushPlayerInventory(player: ServerPlayer, force = true, notifyViewers = true): void {
    if (!force && !player.inventoryDirty) return;
    if (player.window.kind === 'invsee' || player.window.kind === 'invsee-op') {
      const target = player.window.viewPlayerId ? this.players.get(player.window.viewPlayerId) : undefined;
      if (!target?.connected) player.window = { kind: 'inventory' };
    }
    player.inventoryDirty = false;
    const viewed = player.window.viewPlayerId ? this.players.get(player.window.viewPlayerId) : undefined;
    const chest = player.window.kind === 'portal-chest'
      ? player.portalChest
      : player.window.kind === 'invsee' || player.window.kind === 'invsee-op'
        ? (viewed ? { slots: readInvseeSlots(viewed.inventory) } : undefined)
        : player.window.kind === 'chest' && player.window.x !== undefined
          ? this.worldFor(player).getChest(player.window.x, player.window.y ?? 0, player.window.z ?? 0)
          : undefined;
    const furnace = player.window.kind === 'furnace' && player.window.x !== undefined
      ? this.worldFor(player).getFurnace(player.window.x, player.window.y ?? 0, player.window.z ?? 0)
      : undefined;
    this.sendTo(player, {
      type: 'inventory',
      inventory: player.inventory.serialize(),
      selectedSlot: player.selectedSlot,
      gamemode: player.gamemode,
      cursor: player.cursor,
      craftSlots: player.craftSlots,
      window: {
        kind: player.window.kind,
        x: player.window.x,
        y: player.window.y,
        z: player.window.z,
        slots: chest?.slots ?? furnace?.slots,
        ...(furnace ? {
          burnTime: furnace.burnTime,
          burnTotal: furnace.burnTotal,
          cookTime: furnace.cookTime,
        } : {}),
      },
      inventoryRevision: player.inventoryRevision,
      ...(this.containerRevisionFor(player) !== undefined
        ? { containerRevision: this.containerRevisionFor(player) }
        : {}),
    });
    if (notifyViewers) this.refreshInvseeViewers(player);
  }

  private refreshInvseeViewers(target: ServerPlayer): void {
    for (const other of this.players.values()) {
      if (!other.connected || other.id === target.id) continue;
      if (other.window.viewPlayerId !== target.id) continue;
      if (other.window.kind !== 'invsee' && other.window.kind !== 'invsee-op') continue;
      other.inventoryDirty = true;
      this.flushPlayerInventory(other, true, false);
    }
  }

  /**
   * Players with a furnace GUI open need the server tick's burn/cook/slots.
   * This is not a full inventory flush and does not touch chest viewers.
   */
  private flushOpenFurnaceViews(): void {
    for (const player of this.connectedPlayers()) {
      const window = player.window;
      if (window.kind !== 'furnace' || window.x === undefined || window.y === undefined || window.z === undefined) {
        player.furnaceSyncSignature = undefined;
        continue;
      }
      const world = this.worldFor(player);
      const furnace = world.furnaces.get(blockKey(window.x, window.y, window.z));
      const slots = furnace?.slots ?? [null, null, null];
      const burnTime = furnace?.burnTime ?? 0;
      const burnTotal = furnace?.burnTotal ?? 0;
      const cookTime = furnace?.cookTime ?? 0;
      const signature = `${burnTime}|${burnTotal}|${cookTime}|${slots.map((stack) => (
        stack ? `${stack.itemId}:${stack.count}` : ''
      )).join(',')}`;
      if (player.furnaceSyncSignature === signature) continue;
      player.furnaceSyncSignature = signature;
      this.sendTo(player, {
        type: 'furnace_sync',
        x: window.x,
        y: window.y,
        z: window.z,
        slots,
        burnTime,
        burnTotal,
        cookTime,
        containerRevision: world.containerRevision('furnace', window.x, window.y, window.z),
      });
    }
  }

  /** Other clients with the same chest/furnace open must see the mutation immediately. */
  private flushSharedContainerViewers(actor: ServerPlayer): void {
    for (const other of this.players.values()) {
      if (other.id === actor.id || !other.connected) continue;
      if (other.dimension !== actor.dimension) continue;
      if (!sameSharedContainerWindow(actor.window, other.window)) continue;
      this.flushPlayerInventory(other, true);
    }
  }

  private flushHealthIfDeadThenRespawn(player: ServerPlayer): void {
    this.gp(player).respawnIfDead(player);
  }

  private movePetsWith(player: ServerPlayer, destination: DimensionId, x: number, y: number, z: number): void {
    const source = player.dimension === 'nether' ? this.netherGameplay : this.gameplay;
    const target = destination === 'nether' ? this.netherGameplay : this.gameplay;
    if (source === target) return;
    const pets = source.mobs.entities.filter((mob) => mob.alive && mob.ownerId === player.id && isPetKind(mob.kind));
    pets.forEach((mob, index) => {
      const angle = index * 1.2;
      if (target.mobs.entities.some((entry) => entry.id === mob.id)) target.mobs.remove(mob.id);
      const spawned = target.mobs.spawn(mob.kind, new Vec3(x + Math.cos(angle), y, z + Math.sin(angle)), {
        id: mob.id,
        health: mob.health,
        ownerId: player.id,
        sitting: mob.sitting,
        angry: mob.angry,
        force: true,
        economyInstanceId: mob.economyInstanceId,
        catVariant: mob.catVariant,
        wolfCoat: mob.wolfCoat,
      });
      if (spawned) source.mobs.remove(mob.id);
    });
  }

  enterDimension(
    player: ServerPlayer,
    dimension: DimensionId,
    x: number,
    y: number,
    z: number,
    look?: { readonly yaw?: number; readonly pitch?: number },
  ): boolean {
    const from = player.dimension;
    if (from !== dimension) {
      this.closePlayerWindow(player);
      player.pendingSignEdit = undefined;
      player.pendingAnnouncement = undefined;
      player.furnaceSyncSignature = undefined;
      this.selection.clear(player.id);
      this.flushPlayerInventory(player, true);
      this.movePetsWith(player, dimension, x, y, z);
      this.removeCosmeticPetRuntime(player.id);
      this.broadcastDimension(from, { type: 'player_left', playerId: player.id }, player.id);
      player.dimension = dimension;
      player.knownChunks.clear();
      player.portalChannelStartedAt = undefined;
      player.portalCountdown = null;
      player.restingBed = undefined;
    }
    const moved = this.hardRelocatePlayer(player, x, y, z, look);
    if (from !== dimension) {
      const joined = player.remoteInfo();
      for (const other of this.connectedPlayers()) {
        if (other !== player && canObserve(other, player)) this.sendTo(other, { type: 'player_joined', player: joined });
      }
    }
    this.sendDimensionState(player);
    this.sendPlayerHolograms(player);
    this.sendAnnouncementBoards(player);
    this.snapCosmeticPet(player);
    return moved;
  }

  eventChestBarMessage(): { type: 'event_chest_bar'; bar: ReturnType<WorldEventsManager['barSnapshot']> } {
    return { type: 'event_chest_bar', bar: this.worldEvents.barSnapshot() };
  }

  private syncEventChestBar(): void {
    const message = this.eventChestBarMessage();
    const key = JSON.stringify(message.bar);
    if (key === this.lastEventChestBarKey) return;
    this.lastEventChestBarKey = key;
    this.broadcast(message);
  }

  hologramsForDimension(dimension: DimensionId): readonly NetworkHologram[] {
    return this.holograms.listForWorld(dimensionWorldId(this.worldId, dimension));
  }

  private broadcastPlayerHolograms(): void {
    for (const player of this.connectedPlayers()) this.sendPlayerHolograms(player);
  }

  private sendPlayerHolograms(player: ServerPlayer): void {
    this.sendTo(player, {
      type: 'holograms',
      holograms: this.hologramsForDimension(player.dimension),
    });
    this.sendClanBanners(player);
  }

  private sendClanBanners(player: ServerPlayer): void {
    this.sendTo(player, {
      type: 'clan_banners',
      banners: this.clan.bannerSnapshot().filter((banner) => (banner.dimension ?? 'overworld') === player.dimension),
    });
  }

  broadcastClanBanners(): void {
    for (const player of this.connectedPlayers()) this.sendClanBanners(player);
  }

  private broadcastDimension(dimension: DimensionId, message: Parameters<WorldInstance['sendTo']>[1], exceptId?: string): void {
    for (const player of this.connectedPlayers()) {
      if (player.dimension !== dimension || player.id === exceptId) continue;
      this.sendTo(player, message);
    }
  }

  private sendDimensionState(player: ServerPlayer): void {
    const world = this.worldFor(player);
    this.sendTo(player, {
      type: 'dimension',
      dimension: player.dimension,
      seed: this.seed,
      timeOfDay: world.timeOfDay,
      x: player.controller.position.x,
      y: player.controller.position.y,
      z: player.controller.position.z,
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
      movementEpoch: player.movementEpoch,
      modifications: player.dimension === 'nether'
        ? world.serializeModifications()
        : this.networkModifications(),
      blockStates: world.serializeBlockStates(),
      furnacesLit: world.networkFurnaceLit(),
    });
  }

  private playerInsidePortal(player: ServerPlayer): boolean {
    if (player.dimension !== 'overworld') return false;
    return bodyOverlapsPortal(this.world, player.controller.aabb);
  }

  private tickPortalChannels(): void {
    const now = this.nowMs();
    for (const player of this.connectedPlayers()) {
      const inside = !player.survival.dead
        && player.dimension === 'overworld'
        && !this.teleports.isPending(player.id)
        && this.playerInsidePortal(player);
      const step = stepPortalChannel(player.portalChannelStartedAt, now, inside);
      player.portalChannelStartedAt = step.startedAt;
      player.portalCountdown = step.seconds;
      if (!step.commit) continue;
      const blocked = this.playerRules.teleportBlockReason(player.id, now)
        ?? this.duels.externalTeleportError(player.id);
      if (blocked) {
        player.portalChannelStartedAt = undefined;
        player.portalCountdown = null;
        this.sendPlayerNotice(player, blocked, 'error');
        continue;
      }
      const position = player.controller.position;
      const safe = findSafeTeleport(this.netherWorld, position.x, position.y, position.z, 10);
      if (!safe) {
        this.sendPlayerNotice(player, NETHER_UNSAFE_MESSAGE, 'error');
        continue;
      }
      const moved = this.teleports.now(player.id, {
        x: safe.x,
        y: safe.y,
        z: safe.z,
        dimension: 'nether',
      }, 'portal', { silent: true });
      if (!moved.ok) {
        this.sendPlayerNotice(player, moved.error ?? TELEPORT_PVP_MESSAGE, 'error');
      }
    }
  }

  respawn(player: ServerPlayer): boolean {
    if (!player.survival.dead) return false;
    this.notePlayerActivity(player);
    this.gp(player).respawnIfDead(player);
    player.restingBed = undefined;
    this.clearPlayerEmote(player);
    const [x, y, z] = this.spawn;
    this.enterDimension(player, 'overworld', x, y, z);
    player.survival.respawn(player.controller, this.spawn);
    player.lifeEpoch += 1;
    player.deathLootDropped = false;
    this.flushHealth(player);
    this.snapCosmeticPet(player);
    return true;
  }

  /** Cosmetic only. Rejects a second start and never writes position, health, or inventory. */
  setPlayerEmote(player: ServerPlayer, message: ClientEmoteMessage): void {
    if (!player.connected) return;
    if (message.action === 'stop') {
      if (!player.emoteId) return;
      this.clearPlayerEmote(player);
      this.notePlayerActivity(player);
      return;
    }
    if (player.survival.dead || player.emoteId || !message.id) return;
    this.notePlayerActivity(player);
    player.emoteId = message.id;
    player.emoteSeq += 1;
    player.emoteTicksRemaining = emoteDurationTicks(message.id);
    player.emoteArmedSeq = player.lastInputSeq;
  }

  private clearPlayerEmote(player: ServerPlayer): void {
    player.emoteId = null;
    player.emoteTicksRemaining = 0;
  }

  private tickPlayerEmote(player: ServerPlayer, command: PlayerCommand | null): void {
    if (!player.emoteId) return;
    if (command && command.commandSeq > player.emoteArmedSeq && emoteMovementInterrupts(command)) {
      this.clearPlayerEmote(player);
      return;
    }
    player.emoteTicksRemaining -= 1;
    if (player.emoteTicksRemaining <= 0) this.clearPlayerEmote(player);
  }

  refreshGameMenu(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player?.connected || !this.menuSessions.has(playerId)) return;
    this.flushMenu(player);
  }

  private toDuelActor(player: ServerPlayer): DuelActor {
    const position = player.controller.position;
    return {
      id: player.id,
      name: player.name,
      connected: player.connected,
      gamemode: player.gamemode,
      alive: !player.survival.dead && player.survival.health > 0,
      worldId: this.worldId,
      x: position.x,
      y: position.y,
      z: position.z,
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
    };
  }

  private duelPoseOf(player: ServerPlayer): DuelPose {
    const position = player.controller.position;
    return {
      worldId: this.worldId,
      x: position.x,
      y: position.y,
      z: position.z,
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
    };
  }

  private createDuelRuntime(): DuelRuntime {
    return {
      preparePlayers: (playerIds) => this.prepareDuelPlayers(playerIds),
      hardRelocateForDuel: (playerId, pose) => {
        const player = this.players.get(playerId);
        if (!player) return false;
        const moved = this.hardRelocatePlayer(
          player,
          pose.x,
          pose.y,
          pose.z,
          { yaw: pose.yaw, pitch: pose.pitch },
          { bypass: 'duel' },
        );
        if (!moved || !player.connected) return moved;
        this.sendTo(player, {
          type: 'player_look',
          reason: 'duel_start',
          yaw: player.controller.yaw,
          pitch: player.controller.pitch,
        });
        return true;
      },
      restorePreDuelPose: (playerId, pose) => {
        const player = this.players.get(playerId);
        if (!player) return false;
        const moved = this.hardRelocatePlayer(
          player,
          pose.x,
          pose.y,
          pose.z,
          { yaw: pose.yaw, pitch: pose.pitch },
          { bypass: 'duel' },
        );
        if (!moved || !player.connected) return moved;
        this.sendTo(player, {
          type: 'player_look',
          reason: 'duel_restore',
          yaw: player.controller.yaw,
          pitch: player.controller.pitch,
        });
        return true;
      },
      dropAllResources: (playerId) => {
        const player = this.players.get(playerId);
        if (!player) return [];
        return this.gameplay.dropAllPlayerResources(player);
      },
      removeDroppedItems: (ids) => {
        this.gameplay.removeDroppedItems(ids);
      },
      respawnAtWorldSpawn: (playerId) => {
        const player = this.players.get(playerId);
        return player ? this.respawnDuelPlayerAtSpawn(player) : false;
      },
      relocateToWorldSpawn: (playerId) => {
        const player = this.players.get(playerId);
        return player ? this.relocateDuelPlayerToSpawn(player) : false;
      },
      closeTransientUi: (playerId) => {
        const player = this.players.get(playerId);
        if (player) this.closeDuelTransientUi(player);
      },
      refreshGameMenu: (playerId) => this.refreshGameMenu(playerId),
      sendMessage: (playerId, text) => this.duelSystemMessage(playerId, text),
      notifyDuels: (playerId) => this.notifyUnread(playerId, 'duels'),
      capturePose: (playerId) => {
        const player = this.players.get(playerId);
        return player ? this.duelPoseOf(player) : undefined;
      },
      worldSpawnPose: () => ({
        worldId: this.worldId,
        x: this.spawn[0],
        y: this.spawn[1],
        z: this.spawn[2],
        yaw: 0,
        pitch: 0,
      }),
      setCountdownHologram: (text, x, y, z) => this.setDuelCountdownHologram(text, x, y, z),
      clearCountdownHologram: () => {
        this.holograms.removeTransient(DUEL_COUNTDOWN_HOLOGRAM);
      },
      emitFightStartBurst: (x, y, z) => this.emitDuelFightStartBurst(x, y, z),
    };
  }

  private prepareDuelPlayers(playerIds: readonly [string, string]): boolean {
    const ready: ServerPlayer[] = [];
    for (const playerId of playerIds) {
      const player = this.players.get(playerId);
      if (!player || !player.connected || player.survival.dead || player.survival.health <= 0) return false;
      ready.push(player);
    }
    for (const player of ready) this.applyDuelPreparation(player);
    return true;
  }

  private applyDuelPreparation(player: ServerPlayer): void {
    player.survival.health = MAX_HEALTH;
    player.survival.hunger = MAX_HUNGER;
    player.survival.saturation = MAX_HUNGER;
    player.survival.airTicks = MAX_AIR_TICKS;
    player.survival.syncNetworkFire(false);
    player.survival.absorption = 0;
    player.survival.clearEffects();
    player.survival.hurtResistance.reset();
    player.combat.swordBlocking = false;
    player.controller.velocity.set(0, 0, 0);
    player.controller.clearMeleeKnockback();
    clearMiningLock(player);
    player.bowUseTicks = 0;
    player.foodUseTicks = 0;
    player.useStartCommandSeq = undefined;
    player.useSelectedSlot = undefined;
    player.useItemId = undefined;
    player.foodUseBoundaryCommandConfirmed = undefined;
    player.bowUseBoundaryCommandConfirmed = undefined;
    player.lastUse = false;
    player.pendingAttacks.length = 0;
    player.pendingBowReleases.length = 0;
  }

  private respawnDuelPlayerAtSpawn(player: ServerPlayer): boolean {
    player.survival.respawn(player.controller, this.spawn);
    player.lifeEpoch += 1;
    player.deathLootDropped = false;
    player.restingBed = undefined;
    return this.hardRelocatePlayer(
      player,
      this.spawn[0],
      this.spawn[1],
      this.spawn[2],
      undefined,
      { bypass: 'duel' },
    );
  }

  private relocateDuelPlayerToSpawn(player: ServerPlayer): boolean {
    return this.hardRelocatePlayer(
      player,
      this.spawn[0],
      this.spawn[1],
      this.spawn[2],
      undefined,
      { bypass: 'duel' },
    );
  }

  private closeDuelTransientUi(player: ServerPlayer): void {
    const tradeResult = this.trade.cancel(player.id);
    this.auction.closeSession(player.id);
    this.clan.closeSession(player.id);
    this.buyer.closeSession(player.id, player.inventory);
    this.menuSessions.delete(player.id);
    this.menuReturn.delete(player.id);
    if (player.connected) this.sendTo(player, closedMenuMessage());
    if (player.window.kind !== 'inventory') player.window = { kind: 'inventory' };
    this.gp(player).forceReleaseVehicle(player);
    player.restingBed = undefined;
    clearMiningLock(player);
    player.bowUseTicks = 0;
    player.foodUseTicks = 0;
    player.useStartCommandSeq = undefined;
    player.useSelectedSlot = undefined;
    player.useItemId = undefined;
    player.foodUseBoundaryCommandConfirmed = undefined;
    player.bowUseBoundaryCommandConfirmed = undefined;
    player.lastUse = false;
    player.pendingAttacks.length = 0;
    player.pendingBowReleases.length = 0;
    player.controller.velocity.set(0, 0, 0);
    player.controller.clearMeleeKnockback();
    this.teleports.cancel(player.id, DUEL_TELEPORT_DENIED);
    this.rtpSessions.cancel(player.id);
    if (tradeResult.affected) {
      for (const id of tradeResult.affected) {
        const other = this.players.get(id);
        if (other?.connected && other.id !== player.id) this.flushTrade(other, { message: tradeResult.error });
      }
    }
  }

  private duelSystemMessage(playerId: string, text: string): void {
    const player = this.players.get(playerId);
    if (!player?.connected) return;
    this.sendTo(player, {
      type: 'chat',
      from: 'server',
      playerId: 'server',
      text,
      kind: 'system',
    });
  }

  private setDuelCountdownHologram(text: string, x: number, y: number, z: number): void {
    const record = createHologramRecord({
      name: DUEL_COUNTDOWN_HOLOGRAM,
      worldId: this.worldId,
      x,
      y,
      z,
      lines: [text],
      range: DUEL_HOLOGRAM_RANGE,
    });
    record.font = 'display';
    record.style = 'normal';
    record.size = DUEL_COUNTDOWN_HOLOGRAM_SIZE;
    record.backgroundEnabled = false;
    record.billboard = true;
    record.interactive = false;
    record.preserveTextAspect = true;
    this.holograms.upsertTransient(record);
  }

  private emitDuelFightStartBurst(x: number, y: number, z: number): void {
    const message = { type: 'duel_effect' as const, effect: 'fight_start_burst' as const, x, y, z };
    const rangeSq = DUEL_HOLOGRAM_RANGE * DUEL_HOLOGRAM_RANGE;
    const participants = new Set(this.duels.participantIds());
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      const dx = player.controller.position.x - x;
      const dy = player.controller.position.y - y;
      const dz = player.controller.position.z - z;
      const near = dx * dx + dy * dy + dz * dz <= rangeSq;
      if (participants.has(player.id) || near) this.sendTo(player, message);
    }
  }

  private freezeDuelMovement(player: ServerPlayer): void {
    if (!this.duels.movementLock(player.id)) return;
    player.controller.velocity.set(0, 0, 0);
    player.controller.clearMeleeKnockback();
    player.lastInput = {
      ...player.lastInput,
      forward: 0,
      right: 0,
      jump: false,
      manualJump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      mining: false,
      vehicleForward: 0,
    };
  }

  private snapDuelMovement(player: ServerPlayer): void {
    const lock = this.duels.movementLock(player.id);
    if (!lock) return;
    player.controller.velocity.set(0, 0, 0);
    player.controller.teleport([lock.x, lock.y, lock.z]);
  }

  /**
   * Server-owned instantaneous relocation. Walking, knockback, minecart
   * motion, and a cancelled move are not this path.
   */
  hardRelocatePlayer(
    player: ServerPlayer,
    x: number,
    y: number,
    z: number,
    look?: { readonly yaw?: number; readonly pitch?: number },
    options?: { readonly bypass?: 'duel' },
  ): boolean {
    if (options?.bypass !== 'duel' && this.duels?.externalTeleportError(player.id)) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !isValidWorldY(Math.floor(y))) {
      return false;
    }
    if (!isPlayerCenterInsidePlayableWorld(x, z)) return false;
    player.restingBed = undefined;
    player.controller.teleport([x, y, z]);
    if (look?.yaw !== undefined && Number.isFinite(look.yaw)) player.controller.yaw = look.yaw;
    if (look?.pitch !== undefined && Number.isFinite(look.pitch)) player.controller.pitch = look.pitch;
    this.rebaseAfterHardRelocation(player);
    this.snapCosmeticPet(player);
    return true;
  }

  /**
   * Live movement epoch bump. Does not reset commandSeq the way a reconnect does.
   * Pre-teleport queued movement, combat history, and pending actions are closed.
   */
  rebaseAfterHardRelocation(player: ServerPlayer): void {
    player.movementEpoch += 1;
    this.cancelPendingActionsForRelocation(player);
    player.commandQueue.discardQueuedMovement({
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
      selectedSlot: player.selectedSlot,
    });
    player.appliedStepsThisLoop.length = 0;
    player.actionPoseHistory.length = 0;
    player.combatPoseHistory.length = 0;
    player.bowReleaseCommandStates.clear();
    player.bowReleaseBoundaryThisTick = undefined;
    clearMiningLock(player);
    player.bowUseTicks = 0;
    player.foodUseTicks = 0;
    player.useStartCommandSeq = undefined;
    player.useSelectedSlot = undefined;
    player.useItemId = undefined;
    player.foodUseBoundaryCommandConfirmed = undefined;
    player.bowUseBoundaryCommandConfirmed = undefined;
    player.lastUse = false;
    player.actionSelectedSlot = undefined;
    player.lastInput = {
      ...player.lastInput,
      forward: 0,
      right: 0,
      jump: false,
      manualJump: false,
      sneak: false,
      sprint: false,
      descend: false,
      flySprint: false,
      mining: false,
      use: false,
      vehicleForward: 0,
      yaw: player.controller.yaw,
      pitch: player.controller.pitch,
      selectedSlot: player.selectedSlot,
    };
  }

  private cancelPendingActionsForRelocation(player: ServerPlayer): void {
    for (const pending of player.pendingAttacks) {
      this.sendAttackActionResult(player, pending.action, {
        ok: false,
        actionSeq: pending.action.actionSeq,
        kind: 'attack',
        reason: 'stale',
        combat: this.combatStatus(pending, 'stale', 'attacker_relocated'),
      });
    }
    player.pendingAttacks.length = 0;
    for (const pending of player.pendingBowReleases) {
      this.sendBowActionResult(player, pending.action, this.bowFailure(pending, 'stale', 'teleport'));
    }
    player.pendingBowReleases.length = 0;
    for (const pending of player.pendingEntityUses) {
      this.sendEntityUseActionResult(player, pending.action, { ok: false, reason: 'stale' }, pending, 'stale');
    }
    player.pendingEntityUses.length = 0;
  }

  /**
   * A command the server will still simulate, has not seen, or has refused.
   * Compacted seqs are `missing`: they will not grow a combat pose.
   */
  private commandBoundaryState(
    player: ServerPlayer,
    commandSeq: number,
  ): 'queued' | 'future' | 'overload' | 'missing' {
    if (player.commandQueue.isQueued(commandSeq)) return 'queued';
    if (player.commandQueue.wasOverloadSkipped(commandSeq)) return 'overload';
    if (commandSeq > player.commandQueue.lastEnqueuedSeq) return 'future';
    return 'missing';
  }

  /** Pending actions must not wait out their timeout for a seq that will never be simulated. */
  private closeActionsForSkippedCommand(player: ServerPlayer, commandSeq: number): void {
    for (let index = player.pendingBowReleases.length - 1; index >= 0; index -= 1) {
      const pending = player.pendingBowReleases[index];
      if (!pending || pending.action.commandSeq !== commandSeq) continue;
      player.pendingBowReleases.splice(index, 1);
      this.sendBowActionResult(player, pending.action, this.bowFailure(pending, 'stale', 'command_overload'));
    }
    for (let index = player.pendingAttacks.length - 1; index >= 0; index -= 1) {
      const pending = player.pendingAttacks[index];
      if (!pending || pending.action.commandSeq !== commandSeq) continue;
      player.pendingAttacks.splice(index, 1);
      this.sendAttackActionResult(player, pending.action, {
        ok: false,
        actionSeq: pending.action.actionSeq,
        kind: 'attack',
        reason: 'command_overload',
        combat: this.combatStatus(pending, 'command_overload'),
      });
    }
    for (let index = player.pendingEntityUses.length - 1; index >= 0; index -= 1) {
      const pending = player.pendingEntityUses[index];
      if (!pending || pending.action.commandSeq !== commandSeq) continue;
      player.pendingEntityUses.splice(index, 1);
      this.sendEntityUseActionResult(
        player,
        pending.action,
        { ok: false, reason: 'command_overload' },
        pending,
        'command_overload',
      );
    }
  }

  private refreshCommandProtection(player: ServerPlayer): void {
    const seqs = new Set<number>();
    // Pin only the execution boundary. Pinning two predecessors per click stalls
    // movement compaction under load. A missing eye bracket fails closed at resolution.
    for (const pending of player.pendingAttacks) seqs.add(pending.action.commandSeq);
    for (const pending of player.pendingBowReleases) seqs.add(pending.action.commandSeq);
    for (const pending of player.pendingEntityUses) seqs.add(pending.action.commandSeq);
    for (const seq of player.bowReleaseCommandStates.keys()) seqs.add(seq);
    player.commandQueue.protectedCommandSeqs = seqs;
  }

  private flushHealth(player: ServerPlayer): void {
    const health = {
      type: 'health' as const,
      health: player.survival.health,
      hunger: player.survival.hunger,
      saturation: player.survival.saturation,
      absorption: player.survival.absorption,
      air: player.survival.airTicks,
      armor: getArmorPoints(player.inventory),
      fire: player.survival.isOnFire,
      dead: player.survival.dead,
      pvpUntil: this.playerRules.pvpUntil(player.id, this.nowMs()),
      hurtSeq: player.survival.hurtSeq,
    };
    const signature = JSON.stringify(health);
    if (signature !== player.healthSignature) {
      player.healthSignature = signature;
      this.sendTo(player, health);
    }
    const effects = player.survival.activeEffects().map((effect) => ({
      id: effect.id,
      amplifier: effect.amplifier,
      remainingTicks: effect.ticks,
    }));
    const effectSignature = JSON.stringify(effects);
    if (effectSignature !== player.effectSignature) {
      player.effectSignature = effectSignature;
      this.sendTo(player, { type: 'effects', effects });
    }
  }

  private relocatePose(x: number, y: number, z: number, world: VoxelWorld = this.world): [number, number, number] {
    const pose = relocateStandingPoseInsidePlayableWorld(world, x, y, z);
    return [pose.x, pose.y, pose.z];
  }

  private preloadSpawnChunks(): void {
    const cx = floorDiv(Math.floor(this.spawn[0]), 16);
    const cz = floorDiv(Math.floor(this.spawn[2]), 16);
    const radius = this.config.chunkViewRadius;
    let count = 0;
    for (let z = cz - radius; z <= cz + radius; z += 1) {
      for (let x = cx - radius; x <= cx + radius; x += 1) {
        this.ensureChunk(x, z, false);
        count += 1;
      }
    }
    serverLog(`chunk loaded: ${count} around spawn`);
  }

  private ensureChunk(cx: number, cz: number, announce = true, dimension: DimensionId = 'overworld'): void {
    const key = chunkKey(cx, cz);
    const memory = this.chunkMemory(dimension);
    const world = dimension === 'nether' ? this.netherWorld : this.world;
    const already = memory.has(key);
    const chunk = world.getChunk(cx, cz, true);
    if (chunk && !chunk.lightingReady) world.ensureChunkLighting(chunk);
    if (already) return;
    memory.add(key);
    if (announce) serverLog(`chunk loaded ${dimension} ${key}`);
  }

  private readonly streamingBudget = new ColumnBudget();
  private readonly completeViews = new WeakMap<ServerPlayer, string>();

  private streamColumns(): void {
    this.streamingBudget.drain(this.connectedPlayers(), (player, maxNewGenerates) =>
      this.syncChunksFor(player, { maxNewGenerates }));
  }

  private syncChunksFor(
    player: ServerPlayer,
    options: { readonly maxNewGenerates: number },
  ): number {
    const radius = player.viewRadius;
    const layout = nearColumns(radius);
    const signature = player.dimension + ':' + player.viewCx + ',' + player.viewCz + ':' + radius;
    if (player.knownChunks.size === layout.length && this.completeViews.get(player) === signature) return 0;
    this.completeViews.delete(player);
    const maxNew = options.maxNewGenerates;
    const memory = this.chunkMemory(player.dimension);
    const world = this.worldFor(player);
    const wanted = new Set<string>();
    let generated = 0;
    for (const {dx, dz} of layout) {
      const x = player.viewCx + dx;
      const z = player.viewCz + dz;
      const key = chunkKey(x, z);
      wanted.add(key);
      const alreadyGenerated = memory.has(key);
      if (!alreadyGenerated) {
        if (generated >= maxNew) continue;
        this.ensureChunk(x, z, true, player.dimension);
        generated += 1;
        this.lastChunkGens += 1;
      } else if (!player.knownChunks.has(key)) {
        this.ensureChunk(x, z, false, player.dimension);
      }
      if (!memory.has(key)) continue;
      if (!player.knownChunks.has(key)) {
        player.knownChunks.add(key);
        const mods = player.dimension === 'nether'
          ? world.serializeChunkModifications(x, z)
          : this.networkChunkModifications(x, z);
        this.sendTo(player, {
          type: 'chunk_data',
          cx: x,
          cz: z,
          modifications: mods,
          signs: world.signsForChunk(x, z),
          furnacesLit: world.networkFurnaceLit(x, z),
        });
        this.lastChunkSends += 1;
      }
    }
    for (const key of [...player.knownChunks]) {
      if (wanted.has(key)) continue;
      player.knownChunks.delete(key);
      const [cxRaw, czRaw] = key.split(',');
      const cx = Number(cxRaw);
      const cz = Number(czRaw);
      if (!Number.isInteger(cx) || !Number.isInteger(cz)) continue;
      this.sendTo(player, { type: 'unload_chunk', cx, cz });
    }
    if (player.knownChunks.size === layout.length) this.completeViews.set(player, signature);
    return generated;
  }

  /**
   * Stand on the diamond when that cell is not lava or fire.
   * A solid body block keeps the historical exact point. Lava, fire and missing ground search nearby.
   */
  private clanBaseArrival(
    dimension: DimensionId,
    dest: { x: number; y: number; z: number },
  ): { x: number; y: number; z: number } | undefined {
    const world = this.worldForDimension(dimension);
    const x = Math.floor(dest.x);
    const z = Math.floor(dest.z);
    const feet = Math.floor(dest.y);
    if (isSafeStand(world, x, feet, z)) return { x: dest.x, y: feet, z: dest.z };
    const ground = world.getBlock(x, feet - 1, z, false);
    const body = world.getBlock(x, feet, z, false);
    const hazard = (block: BlockId) => block === BlockId.Lava || block === BlockId.Cactus || isLiveFire(block);
    const groundSolid = getBlockDefinition(ground).solid && !hazard(ground);
    const bodyBlocked = getBlockDefinition(body).liquid === true || hazard(body);
    if (groundSolid && !bodyBlocked) return { x: dest.x, y: feet, z: dest.z };
    return findSafeTeleport(world, dest.x, dest.y, dest.z, 10);
  }

  private worldForDimension(dimension: DimensionId): VoxelWorld {
    return dimension === 'nether' ? this.netherWorld : this.world;
  }

  private setBlockInDimension(
    dimension: DimensionId,
    x: number,
    y: number,
    z: number,
    blockId: number,
  ): boolean {
    if (!isKnownBlockId(blockId) || !isValidWorldY(y) || !Number.isInteger(x) || !Number.isInteger(z)) {
      return false;
    }
    if (!gameplayMayMutateBlock(x, z)) return false;
    const world = this.worldForDimension(dimension);
    if (!world.setBlock(x, y, z, blockId)) return false;
    this.dirty = true;
    this.flushBlockChanges();
    return true;
  }

  private createWorldView(): WorldView {
    const instance = this;
    return Object.freeze({
      get seed() { return instance.seed; },
      get worldId() { return instance.worldId; },
      spawn: (): [number, number, number] => instance.spawn,
      setSpawn: (x: number, y: number, z: number) => {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
        if (!isPlayerCenterInsidePlayableWorld(x, z)) return false;
        instance.spawn = [x, y, z];
        instance.dirty = true;
        return true;
      },
      getTimeOfDay: () => instance.world.timeOfDay,
      getBlock: (x: number, y: number, z: number) => instance.world.getBlock(x, y, z),
      setBlock: (x: number, y: number, z: number, blockId: number, dimension: 'overworld' | 'nether' = 'overworld') => (
        instance.setBlockInDimension(dimension, x, y, z, blockId)
      ),
      breakBlock: (x: number, y: number, z: number) => {
        if (!isValidWorldY(y) || !Number.isInteger(x) || !Number.isInteger(z)) return false;
        if (instance.world.getBlock(x, y, z) === BlockId.Air) return false;
        return instance.worldView.setBlock(x, y, z, BlockId.Air);
      },
      getEntity: (id: string): PluginEntityView | undefined => {
        if (instance.players.has(id)) return { id, kind: 'player' };
        return instance.gameplay.lookupEntity(id);
      },
      surfaceY: (x: number, z: number) => instance.world.surfaceY(x, z),
      isSolid: (x: number, y: number, z: number) => getBlockDefinition(instance.world.getBlock(x, y, z)).solid,
      isLiquid: (x: number, y: number, z: number) => getBlockDefinition(instance.world.getBlock(x, y, z)).liquid === true,
    });
  }

  private isOperator(player: ServerPlayer): boolean {
    return this.permissions.isOperator(player.id);
  }

  private readonly pluginViews = new WeakMap<ServerPlayer, PlayerView>();

  private createPluginPlayer(player: ServerPlayer): PlayerView {
    const cached = this.pluginViews.get(player);
    if (cached) return cached;
    const instance = this;
    const view: PlayerView = Object.freeze({
      id: player.id,
      get name() { return player.name; },
      get connected() { return player.connected; },
      get gamemode() { return player.gamemode; },
      health: () => player.survival.health,
      position: () => ({
        x: player.controller.position.x,
        y: player.controller.position.y,
        z: player.controller.position.z,
        yaw: player.controller.yaw,
        pitch: player.controller.pitch,
      }),
      dimension: () => player.dimension,
      snapshot: () => player.snapshot(),
      teleport: (x: number, y: number, z: number) => {
        const blocked = this.playerRules.teleportBlockReason(player.id, this.nowMs());
        if (blocked) return false;
        return this.hardRelocatePlayer(player, x, y, z);
      },
      sendMessage: (text: string, kind: 'system' | 'command' | 'error' = 'system') => {
        instance.sendTo(player, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind,
        });
      },
      give: (itemId: string, count: number, options?: { readonly durability?: number }) => {
        if (!isKnownItemId(itemId) || !Number.isInteger(count) || count < 1) return { given: 0, leftover: count };
        const result = instance.grantItems(player, itemId, count, options);
        instance.flushPlayerInventory(player);
        instance.flushBlockChanges();
        return result;
      },
      contents: () => {
        const stacks = [
          ...player.inventory.slots,
          player.inventory.armor.head,
          player.inventory.armor.chest,
          player.inventory.armor.legs,
          player.inventory.armor.feet,
          player.inventory.offhand,
        ];
        const items: { itemId: string; count: number; durability?: number }[] = [];
        for (const stack of stacks) {
          if (!stack || stack.count < 1 || !isKnownItemId(stack.itemId)) continue;
          items.push({
            itemId: stack.itemId,
            count: stack.count,
            ...(stack.durability !== undefined ? { durability: stack.durability } : {}),
          });
        }
        return items;
      },
      removeItem: (itemId: string, count: number) => {
        const removed = player.inventory.remove(itemId, count);
        if (removed > 0) {
          player.inventoryDirty = true;
          instance.flushPlayerInventory(player);
        }
        return removed;
      },
      clearInventory: () => {
        let count = 0;
        for (const stack of player.inventory.slots) if (stack) count += stack.count;
        for (const stack of Object.values(player.inventory.armor)) if (stack) count += stack.count;
        if (player.inventory.offhand) count += player.inventory.offhand.count;
        player.inventory.clear();
        clearCarryState(player);
        player.inventoryDirty = true;
        instance.flushPlayerInventory(player);
        return count;
      },
      hasItem: (itemId: string, count = 1) => player.inventory.has(itemId, count),
      kick: (reason?: string) => {
        if (reason) {
          instance.sendTo(player, {
            type: 'chat',
            from: 'server',
            playerId: 'server',
            text: reason,
            kind: 'error',
          });
        }
        instance.disconnect(player.id);
      },
    });
    this.pluginViews.set(player, view);
    return view;
  }

  private createPluginHost(): PluginHost {
    const instance = this;
    return {
      status: () => ({
        worldId: instance.worldId,
        seed: instance.seed,
        readyState: instance.readyState,
        tickRate: instance.config.tickRate,
        tickNumber: instance.tickNumber,
        playerCount: instance.onlineCount(),
        pluginApiVersion: PLUGIN_API_VERSION,
      }),
      world: () => instance.worldView,
      players: () => instance.connectedPlayers().map((player) => instance.createPluginPlayer(player)),
      player: (idOrName) => {
        const byId = instance.players.get(idOrName);
        if (byId?.connected) return instance.createPluginPlayer(byId);
        const lower = idOrName.toLowerCase();
        const found = instance.connectedPlayers().find((entry) => entry.id === idOrName || entry.name.toLowerCase() === lower);
        return found ? instance.createPluginPlayer(found) : undefined;
      },
      broadcast: (text) => instance.broadcastChat('system', 'server', text),
      permissions: () => instance.permissions,
      teleports: () => instance.teleports,
      history: () => instance.teleportHistory,
      config: () => instance.pluginConfig,
      dataLoad: (plugin, key, fallback) => instance.pluginStore.load(`${plugin}/${key}`, fallback),
      dataSave: (plugin, key, value) => instance.pluginStore.save(`${plugin}/${key}`, value),
    };
  }

  private materializeStoredPlayer(
    stored: SerializedPersistedPlayer,
    sink: ConnectedSink,
    name?: string,
    commitOnline = true,
  ): ServerPlayer {
    const dimension = parseDimension(stored.dimension);
    const controller = new PlayerController({
      position: this.relocatePose(
        stored.x,
        stored.y,
        stored.z,
        dimension === 'nether' ? this.netherWorld : this.world,
      ),
      yaw: stored.yaw,
      pitch: stored.pitch,
    });
    const token = stored.sessionToken ?? crypto.randomUUID();
    const survival = new SurvivalSystem({ health: stored.health });
    if (stored.survival) {
      try {
        survival.restore(stored.survival as never);
      } catch {
        survival.restore({ health: stored.health });
      }
    }
    const player = new ServerPlayer(
      stored.id,
      token,
      name ?? stored.name,
      controller,
      this.restoreInventory(stored.inventory),
      isGameMode(stored.gamemode) ? stored.gamemode : 'survival',
      stored.selectedSlot,
      survival,
      sanitizeRegisteredAppearance(stored.appearance) ?? DEFAULT_PLAYER_APPEARANCE,
    );
    // A cold resume can tick before any command arrives. The idle input
    // must not overwrite the orientation just restored from the snapshot.
    player.lastInput = { ...player.lastInput, yaw: controller.yaw, pitch: controller.pitch };
    this.bindNameStyle(player);
    if (stored.cursor) {
      try {
        loadCarryState(player, migrateLegacyStack(stored.cursor as ItemStack));
      } catch {
        loadCarryState(player, null);
      }
    }
    player.portalChest.slots = normalizePortalChestSlots(stored.portalChest);
    for (const receipt of stored.settlementReceipts ?? []) {
      if (typeof receipt === 'string' && receipt.length > 0 && receipt.length <= 200) {
        player.settlementReceipts.add(receipt);
      }
    }
    for (const receipt of loadRewardedToolReceipts(stored.rewardedToolReceipts, stored.rewardedPickaxeReceipts)) {
      player.rewardedToolReceipts.add(receipt);
    }
    if (stored.rewardedToolGrantItems && typeof stored.rewardedToolGrantItems === 'object') {
      for (const [requestId, itemId] of Object.entries(stored.rewardedToolGrantItems)) {
        if (typeof requestId !== 'string' || requestId.length < 8 || requestId.length > 80) continue;
        if (!isGoldenToolItemId(itemId)) continue;
        player.rewardedToolGrantItems.set(requestId, itemId);
        player.rewardedToolReceipts.add(requestId);
      }
    }
    if (typeof stored.rewardedToolOfferActiveMs === 'number' && Number.isFinite(stored.rewardedToolOfferActiveMs)) {
      player.rewardedToolOfferActiveMs = Math.max(0, Math.floor(stored.rewardedToolOfferActiveMs));
    }
    for (const receipt of stored.referralKitReceipts ?? []) {
      const parsed = typeof receipt === 'string' ? parseUuid(receipt) : undefined;
      if (parsed) player.referralKitReceipts.add(parsed);
    }
    for (const grant of stored.referralKitGrants ?? []) {
      player.referralKitGrants.push({
        referralId: grant.referralId,
        items: grant.items.map((item) => ({ itemId: item.itemId, count: item.count })),
      });
    }
    this.absorbHeldReturns(player, parseHeldReturns(stored.heldReturns));
    this.assignMissingItemIdentities(player);
    player.cosmeticPet = parseCosmeticPetSelection(stored.cosmeticPet);
    player.dimension = dimension;
    player.controller.creativeFlightAllowed = player.gamemode === 'creative';
    player.sink = sink;
    player.viewCx = floorDiv(Math.floor(player.controller.position.x), 16);
    player.viewCz = floorDiv(Math.floor(player.controller.position.z), 16);
    player.viewRadius = this.config.chunkViewRadius;
    player.lastActivityAt = this.nowMs();
    player.rewardedToolOfferClockAt = this.nowMs();
    if (commitOnline) {
      this.players.set(player.id, player);
      this.tokens.set(token, player.id);
      this.syncChunksFor(player, { maxNewGenerates: Number.POSITIVE_INFINITY });
    }
    return player;
  }

  private restoreInventory(raw: unknown): Inventory {
    try {
      if (raw) return Inventory.deserialize(raw);
    } catch {
      serverLog('player inventory save was invalid; using an empty inventory', 'warn');
    }
    return createStarterInventory();
  }

  private toStored(player: ServerPlayer): SerializedPersistedPlayer {
    const snap = player.snapshot();
    return {
      id: player.id,
      name: player.name,
      x: snap.x,
      y: snap.y,
      z: snap.z,
      yaw: snap.yaw,
      pitch: snap.pitch,
      health: snap.health,
      gamemode: snap.gamemode,
      selectedSlot: snap.selectedSlot,
      inventory: player.inventory.serialize(),
      sessionToken: player.sessionToken,
      updatedAt: Date.now(),
      survival: player.survival.serialize(),
      cursor: player.cursor,
      portalChest: player.portalChest.slots,
      appearance: toNetworkAppearance(player.appearance),
      ...(player.cosmeticPet ? { cosmeticPet: player.cosmeticPet } : {}),
      ...(player.dimension === 'nether' ? { dimension: 'nether' as const } : {}),
      ...(player.settlementReceipts.size > 0 ? { settlementReceipts: [...player.settlementReceipts] } : {}),
      ...(player.rewardedToolReceipts.size > 0 ? { rewardedToolReceipts: [...player.rewardedToolReceipts] } : {}),
      ...(player.rewardedToolGrantItems.size > 0
        ? { rewardedToolGrantItems: Object.fromEntries(player.rewardedToolGrantItems) }
        : {}),
      ...(player.rewardedToolOfferActiveMs > 0 ? { rewardedToolOfferActiveMs: player.rewardedToolOfferActiveMs } : {}),
      ...(player.referralKitReceipts.size > 0 ? { referralKitReceipts: [...player.referralKitReceipts] } : {}),
      ...(player.referralKitGrants.length > 0 ? { referralKitGrants: player.referralKitGrants.map((grant) => ({
        referralId: grant.referralId,
        items: grant.items.map((item) => ({ itemId: item.itemId, count: item.count })),
      })) } : {}),
      ...(player.heldReturns.length > 0
        ? { heldReturns: player.heldReturns.map((stack) => cloneStack(stack)!) }
        : {}),
    };
  }

  private durablePlayerRecord(player: ServerPlayer): SerializedPersistedPlayer {
    this.absorbHeldReturns(player, player.heldReturns);
    const stored = this.toStored(player);
    const pending = [
      ...player.heldReturns.map((stack) => cloneStack(stack)!),
      ...this.unsavedWindowStacks(player),
    ];
    if (pending.length === 0) return stored;
    const copy = Inventory.deserialize(stored.inventory);
    for (const stack of pending) {
      if (copy.add(cloneStack(stack)!) !== null) {
        return { ...stored, heldReturns: pending };
      }
    }
    player.heldReturns = [];
    const { heldReturns: _returned, ...withoutPending } = stored;
    return { ...withoutPending, inventory: copy.serialize() };
  }

  /**
   * Moves the enchanting input into the live inventory, or into heldReturns
   * when the inventory cannot take it, then clears the slot. One synchronous
   * handoff, so a later `toStored` cannot drop the stack or save it twice.
   */
  private settleEnchantingInput(player: ServerPlayer): void {
    if (player.window.kind !== 'enchanting-table') return;
    const pending = player.craftSlots
      .filter((stack): stack is ItemStack => stack !== null)
      .map((stack) => cloneStack(stack)!);
    if (pending.length === 0) {
      player.craftSlots = player.craftSlots.map(() => null);
      return;
    }
    const copy = player.inventory.clone();
    const fits = pending.every((stack) => copy.add(cloneStack(stack)!) === null);
    if (fits) player.inventory.restore(copy.serialize());
    else {
      for (const stack of pending) player.heldReturns.push(cloneStack(stack)!);
    }
    player.craftSlots = player.craftSlots.map(() => null);
    player.window = { kind: 'inventory' };
  }

  /** Offer, buyer, and enchanting-table stacks that are not yet in the inventory save. */
  private unsavedWindowStacks(player: ServerPlayer): ItemStack[] {
    const stacks: ItemStack[] = [];
    const buyerSlot = this.buyer.unsavedTradeSlot(player.id);
    if (buyerSlot) stacks.push(cloneStack(buyerSlot)!);
    for (const stack of this.trade.unsavedOfferStacks(player.id, player.settlementReceipts)) {
      stacks.push(cloneStack(stack)!);
    }
    if (player.window.kind === 'enchanting-table') {
      for (const stack of player.craftSlots) {
        if (stack) stacks.push(cloneStack(stack)!);
      }
    }
    return stacks;
  }

  /**
   * Moves every carried stack into the live inventory, or leaves both sides
   * unchanged when any stack does not fit. Never keeps a partial merge.
   */
  private storedPlayerByToken(token: string): SerializedPersistedPlayer | undefined {
    for (const stored of Object.values(this.storedPlayers)) {
      if (stored.sessionToken === token) return stored;
    }
    return undefined;
  }

  /**
   * Current physical holders of tracked items in this world only.
   * A live player replaces that player's stored row. Settlement payloads
   * and historical auction rows are not holders.
   */
  inspectUniqueItems(): {
    readonly worldId: string;
    readonly locations: IdentityReport['locations'];
    readonly findings: IdentityReport['findings'];
    readonly incidents: ReturnType<IdentityIncidentLog['list']>;
    readonly skippedMalformed: number;
    readonly unresolvedSources: number;
  } {
    const report = this.observeIdentity('recheck');
    return {
      worldId: this.worldId,
      locations: report.locations,
      findings: report.findings,
      incidents: this.identityIncidents.list(),
      skippedMalformed: report.skippedMalformed,
      unresolvedSources: this.unresolvedIdentitySources,
    };
  }

  private observeIdentity(checkpoint: 'startup' | 'save' | 'recheck'): IdentityReport {
    this.ensureIdentityLog();
    try {
      const report = scanIdentity(this.identitySources());
      if (this.identityIncidents.observe(report, checkpoint, Date.now()) || this.identityPersistPending) {
        this.persistIdentityIncidents();
      }
      return report;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`identity scan failed: ${detail}`, 'warn');
      return { worldId: this.worldId, locations: [], findings: [], skippedMalformed: 0 };
    }
  }

  private persistIdentityIncidents(): void {
    try {
      this.pluginStore.save('identity-incidents', this.identityIncidents.serialize());
      this.identityPersistPending = false;
    } catch (error) {
      this.identityPersistPending = true;
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`identity incident save failed: ${detail}`, 'warn');
    }
  }

  private noteMonitoredStacks(
    stacks: readonly (ItemStack | null | undefined)[],
    sourceId: string,
    sink: boolean,
  ): void {
    const totals = new Map<string, number>();
    for (const stack of stacks) {
      if (!stack || stack.count <= 0 || !isMonitoredResource(stack.itemId)) continue;
      totals.set(stack.itemId, (totals.get(stack.itemId) ?? 0) + stack.count);
    }
    for (const [itemId, quantity] of totals) {
      if (sink) this.resources.noteSink(itemId, quantity, 'event-chest', sourceId);
      else this.resources.noteReward(itemId, quantity, sourceId);
    }
  }

  inspectValuableResources() {
    this.observeResources('recheck');
    const snap = this.resourceSnapshot();
    return this.resources.inspect(this.worldId, snap.counts, snap.unresolved);
  }

  private observeResources(checkpoint: 'startup' | 'save' | 'recheck'): void {
    this.ensureResourceLog();
    try {
      const snap = this.resourceSnapshot();
      const changed = this.resources.observe(this.worldId, snap.counts, snap.unresolved, Date.now());
      if (changed || this.resources.isDirty() || this.resourcePersistPending) this.persistResources();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`resource accounting failed: ${detail}`, 'warn');
    }
    void checkpoint;
  }

  private resourceSnapshot() {
    const counts = countMonitoredResources(this.identitySources());
    return { counts, unresolved: this.unresolvedIdentitySources };
  }

  private ensureResourceLog(): void {
    if (this.resourceLogLoaded) return;
    this.resourceLogLoaded = true;
    try {
      this.resources.load(this.pluginStore.load('resource-accounting', { version: 1 }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`resource accounting load failed: ${detail}`, 'warn');
    }
  }

  private persistResources(): void {
    try {
      this.pluginStore.save('resource-accounting', this.resources.serialize());
      this.resourcePersistPending = false;
      this.resources.markPersisted();
    } catch (error) {
      this.resourcePersistPending = true;
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`resource accounting save failed: ${detail}`, 'warn');
    }
  }

  private ensureIdentityLog(): void {
    if (this.identityLogLoaded) return;
    this.identityLogLoaded = true;
    try {
      this.identityIncidents.load(this.pluginStore.load('identity-incidents', { version: 1, incidents: [] }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`identity incident load failed: ${detail}`, 'warn');
    }
  }

  private trackedTransferBlocked(instanceId: string | undefined): boolean {
    if (!instanceId) return false;
    const finding = this.observeIdentity('recheck').findings.find((row) => row.itemInstanceId === instanceId);
    return finding?.status === 'confirmed-duplicate' || finding?.status === 'identity-type-conflict';
  }

  private tradeAcceptBlocked(playerId: string): boolean {
    const session = this.trade.sessionFor(playerId);
    if (!session) return false;
    const ids: string[] = [];
    for (const offer of Object.values(session.offers)) {
      for (const stack of offer.slots) {
        const id = readItemInstanceId(stack);
        if (id) ids.push(id);
      }
    }
    if (ids.length === 0) return false;
    const findings = this.observeIdentity('recheck').findings;
    return ids.some((id) => findings.some((row) =>
      row.itemInstanceId === id && (row.status === 'confirmed-duplicate' || row.status === 'identity-type-conflict')));
  }

  private buyerSaleBlocked(playerId: string): boolean {
    return this.trackedTransferBlocked(readItemInstanceId(this.buyer.unsavedTradeSlot(playerId)));
  }

  private identitySources() {
    const players: IdentityPlayerStacks[] = [];
    const live = new Set<string>();
    for (const player of this.players.values()) {
      live.add(player.id);
      players.push({
        playerId: player.id,
        inventory: player.inventory.slots,
        armor: player.inventory.armor,
        offhand: player.inventory.offhand,
        cursor: player.cursor,
        craft: player.craftSlots,
        portal: player.portalChest.slots,
        heldReturns: player.heldReturns,
      });
    }
    for (const stored of Object.values(this.storedPlayers)) {
      if (live.has(stored.id)) continue;
      const cached = this.offlineInventories.get(stored.id);
      let inventory: Inventory;
      if (cached) inventory = cached;
      else {
        try {
          inventory = Inventory.deserialize(stored.inventory);
        } catch {
          inventory = new Inventory();
        }
      }
      const cursor = stored.cursor && typeof stored.cursor === 'object' ? migrateLegacyStack(stored.cursor as ItemStack) : null;
      players.push({
        playerId: stored.id,
        inventory: inventory.slots,
        armor: inventory.armor,
        offhand: inventory.offhand,
        cursor,
        craft: [],
        portal: normalizePortalChestSlots(stored.portalChest),
        heldReturns: parseHeldReturns(stored.heldReturns),
      });
    }
    const chests = [];
    let unresolvedSources = 0;
    const knownBlock = (x: number, y: number, z: number) => {
      const block = this.world.knownBlockId(x, y, z);
      if (block === 'unknown') unresolvedSources += 1;
      return block;
    };
    for (const [key, chest] of this.world.chests) {
      const cell = identityCell(key);
      if (!cell) continue;
      const block = knownBlock(cell.x, cell.y, cell.z);
      if (block === 'unknown' || !isSharedWorldChestBlock(block)) continue;
      chests.push({ ...cell, slots: chest.slots });
    }
    const furnaces = [];
    for (const [key, furnace] of this.world.furnaces) {
      const cell = identityCell(key);
      if (!cell) continue;
      const block = knownBlock(cell.x, cell.y, cell.z);
      if (block === 'unknown' || block !== BlockId.Furnace) continue;
      furnaces.push({ ...cell, slots: furnace.slots });
    }
    const paintings = [];
    for (const [key, state] of this.world.blockStates) {
      const cell = identityCell(key);
      if (!cell) continue;
      const block = knownBlock(cell.x, cell.y, cell.z);
      if (block === 'unknown' || block !== BlockId.CollectiblePainting) continue;
      if (!state.paintingItemId || !state.paintingInstanceId) continue;
      paintings.push({ ...cell, itemId: state.paintingItemId, instanceId: state.paintingInstanceId });
    }
    this.unresolvedIdentitySources = unresolvedSources;
    const buyer = this.buyer.physicalHolders();
    return {
      worldId: this.worldId,
      players,
      chests,
      furnaces,
      drops: this.gameplay.drops.entities.map((entity) => ({ entityId: entity.id, stack: entity.stack })),
      paintings,
      auctions: this.auction.holdingListings().map((listing) => ({
        listingId: listing.listingId,
        status: listing.status,
        sellerPlayerId: listing.sellerPlayerId,
        item: listing.item,
      })),
      trades: this.trade.physicalOffers(),
      buyerWindows: buyer.filter((row) => row.kind === 'window'),
      buyerReturns: buyer.filter((row) => row.kind === 'return'),
    };
  }

  /**
   * Ordinary resources stay on the bulk add path. Tracked items are minted
   * one instance at a time so each copy has its own id, including overflow drops.
   */
  private grantItems(
    player: ServerPlayer,
    itemId: string,
    count: number,
    options?: { readonly durability?: number },
  ): { given: number; leftover: number } {
    const minted = createTrackedItemInstances(itemId, count, () => crypto.randomUUID());
    const stackOptions = options?.durability !== undefined ? { durability: options.durability } : {};
    player.inventoryDirty = true;
    let given = 0;
    let leftover = 0;
    if (!minted) {
      leftover = player.inventory.addItem(itemId, count, stackOptions);
      given = count - leftover;
      if (leftover > 0) this.gp(player).dropFromPlayer(player, createItemStack(itemId, leftover, stackOptions), { questCredit: false });
    } else {
      for (const stack of minted) {
        const next = options?.durability !== undefined ? { ...stack, durability: options.durability } : stack;
        const rest = player.inventory.add(next);
        if (!rest) continue;
        leftover += rest.count;
        this.gp(player).dropFromPlayer(player, rest, { questCredit: false });
      }
      given = count - leftover;
    }
    if (given > 0 || leftover > 0) this.dirty = true;
    if (isMonitoredResource(itemId)) this.resources.noteGrant(itemId, count);
    return { given, leftover };
  }

  /** One-time identity for tracked stacks loaded from older saves. */
  private assignMissingItemIdentities(player: ServerPlayer): void {
    const mint = () => crypto.randomUUID();
    let changed = ensureInventoryInstanceIds(player.inventory, mint);
    if (player.cursor) {
      const next = ensureItemInstanceId(player.cursor, mint);
      if (next !== player.cursor) {
        loadCarryState(player, next);
        changed = true;
      }
    }
    for (let index = 0; index < player.craftSlots.length; index += 1) {
      const stack = player.craftSlots[index];
      if (!stack) continue;
      const next = ensureItemInstanceId(stack, mint);
      if (next === stack) continue;
      player.craftSlots[index] = next;
      changed = true;
    }
    for (let index = 0; index < player.portalChest.slots.length; index += 1) {
      const stack = player.portalChest.slots[index];
      if (!stack) continue;
      const next = ensureItemInstanceId(stack, mint);
      if (next === stack) continue;
      player.portalChest.slots[index] = next;
      changed = true;
    }
    let heldChanged = false;
    const nextHeld = player.heldReturns.map((stack) => {
      const next = ensureItemInstanceId(stack, mint);
      if (next !== stack) heldChanged = true;
      return next;
    });
    if (heldChanged) player.heldReturns = nextHeld;
    if (changed || heldChanged) this.dirty = true;
  }

  private retainHeldReturn(playerId: string, stack: ItemStack): boolean {
    const copy = cloneStack(stack);
    if (!copy) return false;
    const player = this.players.get(playerId);
    if (player) {
      player.heldReturns.push(copy);
      this.dirty = true;
      return true;
    }
    const stored = this.storedPlayers[playerId];
    if (!stored) return false;
    const held = parseHeldReturns(stored.heldReturns);
    held.push(copy);
    this.storedPlayers[playerId] = { ...stored, heldReturns: held };
    this.dirty = true;
    return true;
  }

  private absorbHeldReturns(player: ServerPlayer, stacks: readonly ItemStack[]): void {
    if (stacks.length === 0) {
      player.heldReturns = [];
      return;
    }
    const copy = player.inventory.clone();
    for (const stack of stacks) {
      if (copy.add(cloneStack(stack)!) !== null) {
        player.heldReturns = stacks.map((stack) => cloneStack(stack)!);
        return;
      }
    }
    player.inventory.restore(copy.serialize());
    player.heldReturns = [];
  }

  private async persistCandidate(player: ServerPlayer): Promise<void> {
    const run = this.saveQueue.then(async () => {
      const players: Record<string, SerializedPersistedPlayer> = { ...this.storedPlayers };
      for (const online of this.players.values()) players[online.id] = this.durablePlayerRecord(online);
      players[player.id] = this.durablePlayerRecord(player);
      await this.worldStore.savePlayers(this.worldId, players);
      this.storedPlayers = players;
      this.tokens.set(player.sessionToken, player.id);
    });
    this.saveQueue = run.then(() => undefined, () => undefined);
    await run;
  }

  private async rollbackCandidate(player: ServerPlayer): Promise<void> {
    if (this.players.has(player.id) || this.retainedIdentityPlayers.has(player.id)) return;
    const run = this.saveQueue.then(async () => {
      if (this.players.has(player.id) || this.retainedIdentityPlayers.has(player.id)) return;
      const players: Record<string, SerializedPersistedPlayer> = { ...this.storedPlayers };
      delete players[player.id];
      await this.worldStore.savePlayers(this.worldId, players);
      this.storedPlayers = players;
      this.tokens.delete(player.sessionToken);
    });
    this.saveQueue = run.then(() => undefined, () => undefined);
    await run;
  }

  private async savePlayersCritical(): Promise<void> {
    if (!this.canonicalWorldLoaded) return;
    const run = this.saveQueue.then(async () => {
      const players: Record<string, SerializedPersistedPlayer> = { ...this.storedPlayers };
      for (const player of this.players.values()) players[player.id] = this.durablePlayerRecord(player);
      this.storedPlayers = players;
      await this.worldStore.savePlayers(this.worldId, players);
    });
    this.saveQueue = run.then(() => undefined, () => undefined);
    await run;
  }

  scheduleRewardedBreak(reward: { playerId: string; blockId: number; placed: boolean; rewardEventId?: string }): void {
    this.rewardBarrier?.submit(reward);
  }

  private itemDurability(): ItemDurability {
    const self = this;
    return {
      hasReceipt(playerId, receipt) {
        return self.receiptsFor(playerId)?.has(receipt) ?? false;
      },
      async escrow(playerId, receipt) {
        const receipts = self.receiptsFor(playerId);
        if (!receipts || receipts.has(receipt)) return;
        receipts.add(receipt);
        self.writeDurability(playerId);
        try {
          await self.savePlayersCritical();
        } catch (error) {
          receipts.delete(receipt);
          self.writeDurability(playerId);
          throw error;
        }
      },
      deliver(playerId, receipt, stack) {
        return this.deliverAll(playerId, receipt, [stack]);
      },
      async deliverAll(playerId, receipt, stacks) {
        if (self.receiptsFor(playerId)?.has(receipt)) return 'already';
        const inventory = self.inventoryFor(playerId);
        if (!inventory) return 'missing';
        const before = inventory.serialize();
        const copy = inventory.clone();
        for (const stack of stacks) {
          if (isRetiredItem(stack.itemId)) continue;
          if (copy.add(cloneStack(stack)!) !== null) return 'full';
        }
        inventory.restore(copy.serialize());
        self.receiptsFor(playerId)?.add(receipt);
        self.writeDurability(playerId);
        try {
          await self.savePlayersCritical();
        } catch (error) {
          inventory.restore(before);
          self.receiptsFor(playerId)?.delete(receipt);
          self.writeDurability(playerId);
          throw error;
        }
        return 'delivered';
      },
      restore(playerId, receipt, stack) {
        return this.restoreAll(playerId, receipt, [stack]);
      },
      async restoreAll(playerId, receipt, stacks) {
        if (!self.receiptsFor(playerId)?.has(receipt)) return 'already';
        const inventory = self.inventoryFor(playerId);
        if (!inventory) return 'missing';
        const before = inventory.serialize();
        const copy = inventory.clone();
        for (const stack of stacks) {
          if (isRetiredItem(stack.itemId)) continue;
          if (copy.add(cloneStack(stack)!) !== null) return 'full';
        }
        inventory.restore(copy.serialize());
        self.receiptsFor(playerId)?.delete(receipt);
        self.writeDurability(playerId);
        try {
          await self.savePlayersCritical();
        } catch (error) {
          inventory.restore(before);
          self.receiptsFor(playerId)?.add(receipt);
          self.writeDurability(playerId);
          throw error;
        }
        return 'restored';
      },
      async dropReceipt(playerId, receipt) {
        self.receiptsFor(playerId)?.delete(receipt);
        self.writeDurability(playerId);
        await self.savePlayersCritical();
      },
    };
  }

  private readonly offlineInventories = new Map<string, Inventory>();
  private readonly offlineReceipts = new Map<string, Set<string>>();

  private receiptsFor(playerId: string): Set<string> | undefined {
    const online = this.players.get(playerId);
    if (online) return online.settlementReceipts;
    const cached = this.offlineReceipts.get(playerId);
    if (cached) return cached;
    const stored = this.storedPlayers[playerId];
    if (!stored) return undefined;
    const receipts = new Set((stored.settlementReceipts ?? []).filter((receipt) => typeof receipt === 'string'));
    this.offlineReceipts.set(playerId, receipts);
    return receipts;
  }

  private inventoryFor(playerId: string): Inventory | undefined {
    const online = this.players.get(playerId);
    if (online) return online.inventory;
    const cached = this.offlineInventories.get(playerId);
    if (cached) return cached;
    const stored = this.storedPlayers[playerId];
    if (!stored) return undefined;
    const inventory = this.restoreInventory(stored.inventory);
    this.offlineInventories.set(playerId, inventory);
    return inventory;
  }

  private writeDurability(playerId: string): void {
    const online = this.players.get(playerId);
    if (online) return;
    const stored = this.storedPlayers[playerId];
    const inventory = this.inventoryFor(playerId);
    const receipts = this.receiptsFor(playerId);
    if (!stored || !inventory || !receipts) return;
    this.storedPlayers[playerId] = {
      ...stored,
      inventory: inventory.serialize(),
      settlementReceipts: [...receipts],
    };
  }

  private async recoverSettlements(): Promise<void> {
    if (!this.settlements) return;
    const durability = this.itemDurability();
    this.auction.setStage2C({ durability, settlements: this.settlements });
    this.auction.recoverPendingListings();
    this.auction.recoverClaims();
    const finder = this.money as { findSourceDebit?: (type: string, id: string) => Promise<string | null> };
    if (finder.findSourceDebit) {
      await this.auction.recoverPurchases((id) => finder.findSourceDebit!('AUCTION_PURCHASE', id));
    }
    const sources = this.money as { hasEconomicSource?: (type: string, id: string) => Promise<boolean> };
    if (sources.hasEconomicSource) {
      await this.buyer.recoverSales((id) => sources.hasEconomicSource!('BUYER_SALE', id));
      await this.buyer.recoverSellerPurchases((id) => sources.hasEconomicSource!('TRADER_PURCHASE', id));
      await this.trade.recoverTrades((id) => sources.hasEconomicSource!('TRADE', id));
      await this.clan.recoverCreates((id) => sources.hasEconomicSource!('CLAN_CREATE', id));
    }
    await this.savePlayersCritical();
  }

  setAppearance(
    player: ServerPlayer,
    raw: unknown,
  ): { ok: true; appearance: PlayerAppearance } | { ok: false; reason: 'invalid' } {
    const allowed = sanitizeRegisteredAppearance(raw);
    if (!allowed) {
      this.sendTo(player, {
        type: 'player_appearance',
        playerId: player.id,
        appearance: toNetworkAppearance(player.appearance),
      });
      return { ok: false, reason: 'invalid' };
    }
    this.notePlayerActivity(player);
    if (!appearancesEqual(player.appearance, allowed)) {
      player.appearance = allowed;
      this.storedPlayers[player.id] = this.toStored(player);
      this.dirty = true;
    }
    this.broadcast({
      type: 'player_appearance',
      playerId: player.id,
      appearance: toNetworkAppearance(player.appearance),
    });
    return { ok: true, appearance: player.appearance };
  }

  private broadcastChat(kind: 'player' | 'system', playerId: string, text: string, from?: string): void {
    this.broadcast({
      type: 'chat',
      from: from ?? (kind === 'system' ? 'server' : playerId),
      playerId,
      text,
      kind,
    });
  }

  private ownedCosmeticPets(playerId: string) {
    const found = [];
    for (const mobs of [this.gameplay.mobs, this.netherGameplay.mobs]) {
      for (const mob of mobs.entities) {
        if (mob.ownerId === playerId && isCosmeticPetKind(mob.kind)) found.push(mob);
      }
    }
    return found;
  }

  private removeCosmeticPetRuntime(playerId: string, keepId?: string): void {
    for (const mobs of [this.gameplay.mobs, this.netherGameplay.mobs]) {
      for (const mob of [...mobs.entities]) {
        if (mob.ownerId !== playerId || !isCosmeticPetKind(mob.kind) || mob.id === keepId) continue;
        mobs.remove(mob.id);
      }
    }
  }

  private rememberCosmeticSelection(player: ServerPlayer): void {
    this.storedPlayers[player.id] = this.toStored(player);
    this.dirty = true;
  }

  private liveCosmeticPet(playerId: string): CosmeticPetSelection | null {
    const mob = this.ownedCosmeticPets(playerId).find((candidate) => candidate.alive);
    return mob && isCosmeticPetKind(mob.kind) ? selectionForCosmeticKind(mob.kind) : null;
  }

  private cosmeticPetAllowed(player: ServerPlayer, selection: CosmeticPetSelection): boolean {
    const node = selection === 'bee' ? 'pet.bee' : 'pet.creeper';
    return this.permissions.has(player.id, node);
  }

  /** Drop a live pet in the same tick the rank or operator right disappears. The saved choice stays. */
  private enforceCosmeticPetRights(): void {
    for (const player of this.connectedPlayers()) {
      const selection = player.cosmeticPet;
      if (!selection || this.cosmeticPetAllowed(player, selection)) continue;
      if (this.ownedCosmeticPets(player.id).length === 0) continue;
      this.removeCosmeticPetRuntime(player.id);
    }
  }

  private ensureCosmeticPet(player: ServerPlayer): void {
    if (!player.connected || player.survival.dead) return;
    const selection = player.cosmeticPet;
    const owned = this.ownedCosmeticPets(player.id);
    if (!selection) {
      this.removeCosmeticPetRuntime(player.id);
      return;
    }
    if (!this.cosmeticPetAllowed(player, selection)) {
      this.removeCosmeticPetRuntime(player.id);
      return;
    }
    const kind = cosmeticKindForSelection(selection);
    const matches = owned.filter((mob) => mob.alive && mob.kind === kind);
    const keep = matches[0];
    this.removeCosmeticPetRuntime(player.id, keep?.id);
    if (keep) return;
    const spot = findCosmeticSpawnSpot(this.worldFor(player), player.controller.position, kind);
    if (!spot) return;
    this.gp(player).mobs.spawn(kind, spot, { ownerId: player.id });
  }

  private snapCosmeticPet(player: ServerPlayer): void {
    if (!player.connected || player.survival.dead || !player.cosmeticPet) return;
    if (!this.cosmeticPetAllowed(player, player.cosmeticPet)) {
      this.removeCosmeticPetRuntime(player.id);
      return;
    }
    const kind = cosmeticKindForSelection(player.cosmeticPet);
    const owned = this.ownedCosmeticPets(player.id);
    const keep = owned.find((mob) => mob.alive && mob.kind === kind);
    this.removeCosmeticPetRuntime(player.id, keep?.id);
    const spot = findCosmeticSpawnSpot(this.worldFor(player), player.controller.position, kind);
    if (!spot) return;
    if (!keep) {
      this.gp(player).mobs.spawn(kind, spot, { ownerId: player.id });
      return;
    }
    keep.position.set(spot.x, spot.y, spot.z);
    keep.velocity.set(0, 0, 0);
    keep.poseEpoch += 1;
    keep.poseHistory.length = 0;
    keep.previousPosition.copy(keep.position);
    keep.previousFacingYaw = keep.facingYaw;
  }

  private refreshCosmeticPets(): void {
    const connected = new Set<string>();
    for (const player of this.connectedPlayers()) {
      connected.add(player.id);
      if (!player.survival.dead) this.ensureCosmeticPet(player);
    }
    for (const mobs of [this.gameplay.mobs, this.netherGameplay.mobs]) {
      for (const mob of [...mobs.entities]) {
        if (!isCosmeticPetKind(mob.kind) || !mob.ownerId) continue;
        if (!connected.has(mob.ownerId)) mobs.remove(mob.id);
      }
    }
  }

  private setCosmeticPet(player: ServerPlayer, selection: CosmeticPetSelection | null) {
    if (selection === null) {
      this.removeCosmeticPetRuntime(player.id);
      player.cosmeticPet = null;
      this.rememberCosmeticSelection(player);
      return ok('Декоративный питомец отключён.');
    }
    if (!this.cosmeticPetAllowed(player, selection)) {
      return fail(selection === 'bee' ? playerText.petBeeDenied : playerText.petCreeperDenied);
    }
    const kind = cosmeticKindForSelection(selection);
    const current = this.ownedCosmeticPets(player.id).filter((mob) => mob.alive && mob.kind === kind);
    if (player.cosmeticPet === selection && current.length >= 1) {
      this.removeCosmeticPetRuntime(player.id, current[0]!.id);
      return ok(selection === 'bee' ? 'Летучка уже рядом.' : 'Хрустальный подрывничек уже рядом.');
    }
    const spot = findCosmeticSpawnSpot(this.worldFor(player), player.controller.position, kind);
    if (!spot) return fail('Не удалось найти безопасное место для питомца.');
    const spawned = this.gp(player).mobs.spawn(kind, spot, { ownerId: player.id });
    if (!spawned) {
      const atCap = this.gp(player).mobs.entities.filter((mob) => mob.alive && isCosmeticPetKind(mob.kind)).length >= COSMETIC_PET_WORLD_CAP;
      return fail(atCap ? playerText.petWorldCap : 'Не удалось создать питомца.');
    }
    player.cosmeticPet = selection;
    this.removeCosmeticPetRuntime(player.id, spawned.id);
    this.rememberCosmeticSelection(player);
    return ok(selection === 'bee' ? 'Рядом появилась летучка.' : 'Рядом появился хрустальный подрывничек.');
  }

  private createReferralService(repository: ReferralRepository | undefined): ReferralService {
    if (!this.config.referralActivityEnabled) {
      return ReferralService.unavailable('Активная игра засчитывается на Анархии. Этот режим часы не копит.');
    }
    const databaseReady = this.database.enabled && this.config.database.enabled;
    if (!databaseReady && !repository) {
      return ReferralService.unavailable('Реферальная программа временно недоступна. Нужна PostgreSQL.');
    }
    const scope = identityScopeFromServer(this.config) ?? {
      deploymentId: databaseReady ? this.config.database.deploymentId : 'local',
      serverMode: this.config.serverMode,
      worldId: this.config.worldId,
    };
    const repo = repository ?? new PostgresReferralRepository(this.database, scope);
    const audit = databaseReady
      ? new AdminAuditService(this.database, this.config.database.deploymentId)
      : undefined;
    return ReferralService.create({
      repository: repo,
      activityEnabled: true,
      devTools: this.config.referralDevTools,
      publicGameUrl: this.config.referralPublicGameUrl,
      now: () => Date.now(),
      paidRank: (playerId, now) => this.donation.activeGrant(playerId, now)?.rank ?? 'default',
      paidRankUnreadable: () => this.donation.loadFailed(),
      displayName: (playerId) => this.players.get(playerId)?.name
        ?? this.storedPlayers[playerId]?.name
        ?? playerId.slice(0, 8),
      yandexLink: async (playerId) => {
        const linkScope = identityScopeFromServer(this.config);
        if (!linkScope || !this.database.enabled) return 'unknown';
        const result = await lookupPlayerLinks(this.database, linkScope, playerId);
        if (result.status === 'found') return 'linked';
        if (result.status === 'absent') return 'guest';
        return 'unknown';
      },
      kitItems: () => {
        const store = parseKitStore(this.pluginStore.load('kit/store', undefined));
        const kit = store.kits.find((entry) => entry.name === REFERRAL_KIT_NAME);
        return kit && kit.items.length > 0 ? kit.items : null;
      },
      kitDelivery: (playerId) => {
        const player = this.players.get(playerId);
        if (!player?.connected) return null;
        return {
          hasReceipt: (referralId) => player.referralKitReceipts.has(referralId),
          deliver: (referralId, items) => this.deliverReferralKit(player, referralId, items),
        };
      },
      notify: (playerId, text) => {
        const target = this.players.get(playerId);
        if (!target?.connected) return;
        this.sendTo(target, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text,
          kind: 'system',
        });
      },
      onBenefitsChanged: (playerId) => {
        const target = this.players.get(playerId);
        if (!target?.connected) return;
        const session = this.menuSessions.get(playerId);
        if (session?.screen === 'donate' || session?.screen.startsWith('donate-')) this.flushMenu(target);
      },
      connectionLive: (playerId) => {
        const live = this.players.get(playerId);
        return live?.connected ? live.connectionId : null;
      },
      auditDev: async (actorId, action, targetId, detail) => {
        serverLog(`referral ${action} actor=${actorId} target=${targetId} ${detail}`);
        if (!audit) return;
        await audit.append({
          requestId: crypto.randomUUID(),
          adminId: actorId,
          action,
          targetType: 'player',
          targetId,
          reason: detail.slice(0, 200),
          serverMode: this.config.serverMode,
          worldId: this.config.worldId,
          success: true,
        });
      },
    });
  }

  announcementActor(token: string): {
    id: string;
    name: string;
    dimension: DimensionId;
    operator: boolean;
    x: number;
    y: number;
    z: number;
  } | undefined {
    if (token.length < 8 || token.length > 80) return undefined;
    const id = this.tokens.get(token);
    const player = id ? this.players.get(id) : undefined;
    if (!player?.connected) return undefined;
    const eye = player.controller.eyePosition();
    return {
      id: player.id,
      name: player.name,
      dimension: player.dimension,
      operator: this.isOperator(player),
      x: eye.x,
      y: eye.y,
      z: eye.z,
    };
  }

  sendAnnouncementBoards(player: ServerPlayer): void {
    this.sendTo(player, {
      type: 'announcement_boards',
      boards: this.announcements.networkBoards(player.dimension),
    });
  }

  clearAnnouncement(player: ServerPlayer, boardId: string): void {
    if (!this.isOperator(player)) {
      this.sendTo(player, { type: 'error', code: 'announcement', message: 'Недостаточно прав.' });
      return;
    }
    const board = this.announcements.get(player.dimension, boardId);
    if (!board) {
      this.sendTo(player, { type: 'error', code: 'announcement', message: 'Картина не найдена.' });
      return;
    }
    if (!this.playerNearAnnouncement(player, board)) {
      this.sendTo(player, { type: 'error', code: 'announcement', message: 'Подойдите ближе к картине.' });
      return;
    }
    void this.announcements.clearImage(player.dimension, board.id).then((next) => {
      if (!next) return;
      serverLog(`announcement clear player=${player.name} board=${board.id}`);
      this.broadcastAnnouncementBoard(player.dimension, { id: next.id, version: next.version, image: next.image });
    });
  }

  private openAnnouncement(player: ServerPlayer, x: number, y: number, z: number): void {
    if (!this.isOperator(player)) return;
    const state = this.worldFor(player).getBlockState(x, y, z);
    const id = state?.announcementBoardId;
    if (!id) return;
    const board = this.announcements.get(player.dimension, id);
    this.sendTo(player, {
      type: 'announcement_view',
      boardId: id.toLowerCase(),
      mode: 'edit',
      version: board?.version ?? 0,
      image: board?.image ?? null,
    });
  }

  private playerNearAnnouncement(
    player: ServerPlayer,
    board: { x: number; y: number; z: number; facing: 'north' | 'south' | 'east' | 'west' },
  ): boolean {
    const eye = player.controller.eyePosition();
    const center = announcementCenter(board.x, board.y, board.z, board.facing);
    const dx = eye.x - center.x;
    const dy = eye.y - center.y;
    const dz = eye.z - center.z;
    return dx * dx + dy * dy + dz * dz <= ANNOUNCEMENT_EDIT_REACH * ANNOUNCEMENT_EDIT_REACH;
  }

  announceBoardChange(
    dimension: DimensionId,
    board: { id: string; version: number; image: string | null },
  ): void {
    this.broadcastAnnouncementBoard(dimension, board);
  }

  private broadcastAnnouncementBoard(
    dimension: DimensionId,
    board: { id: string; version: number; image: string | null },
  ): void {
    this.broadcastDimension(dimension, { type: 'announcement_board', board });
  }

  private bindAnnouncementBoards(): void {
    const allow = (playerId: string, dimension: DimensionId): 'ok' | 'denied' | 'limit' => {
      if (!this.permissions.isOperator(playerId)) return 'denied';
      return this.announcements.canPlace(dimension) ? 'ok' : 'limit';
    };
    this.gameplay.allowAnnouncement = allow;
    this.netherGameplay.allowAnnouncement = allow;
    const mayOpen = (playerId: string): boolean => this.permissions.isOperator(playerId);
    this.gameplay.mayOpenAnnouncement = mayOpen;
    this.netherGameplay.mayOpenAnnouncement = mayOpen;
    const placed = (
      board: { id: string; x: number; y: number; z: number; facing: 'north' | 'south' | 'east' | 'west' },
      dimension: DimensionId,
    ): void => {
      if (!this.announcements.add(dimension, board)) {
        serverLog(`announcement place rejected id=${board.id}`, 'warn');
        return;
      }
      serverLog(
        `announcement place id=${board.id} at=${board.x},${board.y},${board.z} facing=${board.facing} dimension=${dimension}`,
      );
      this.broadcastAnnouncementBoard(dimension, { id: board.id.toLowerCase(), version: 0, image: null });
    };
    this.gameplay.onAnnouncementPlaced = placed;
    this.netherGameplay.onAnnouncementPlaced = placed;
    this.events.on('blockBreak', (event) => {
      if (event.blockId !== BlockId.AnnouncementBoard) return;
      if (this.permissions.isOperator(event.playerId)) return;
      event.cancel();
      serverLog(`announcement break denied player=${event.playerId} at=${event.x},${event.y},${event.z}`, 'warn');
    });
    this.events.on('blockPlace', (event) => {
      if (event.blockId !== BlockId.AnnouncementBoard) return;
      if (this.permissions.isOperator(event.playerId)) return;
      event.cancel();
      serverLog(`announcement place denied player=${event.playerId} at=${event.x},${event.y},${event.z}`, 'warn');
    });
    this.events.on('blockBroken', (event) => {
      const dimension = event.dimension === 'nether' ? 'nether' : 'overworld';
      const world = dimension === 'nether' ? this.netherWorld : this.world;
      const removed = this.announcements.onWorldRemoval(dimension, world, event.x, event.y, event.z);
      for (const entry of removed) {
        this.broadcastDimension(dimension, { type: 'announcement_board', id: entry.id, removed: true });
        if (entry.kind !== 'break' || !event.playerId) continue;
        const player = this.players.get(event.playerId);
        if (!player || player.gamemode !== 'survival' || !this.isOperator(player)) continue;
        this.gp(player).spawnDroppedStack(
          createItemStack(ItemId.AnnouncementBoard, 1),
          new Vec3(event.x + 0.5, event.y + 0.3, event.z + 0.5),
          player.id,
        );
        serverLog(`announcement break player=${player.name} board=${entry.id}`);
      }
    });
  }

  private bindReferralActivity(): void {
    this.events.on('blockBroken', (event) => {
      if (event.playerId) this.referral.noteAction(event.playerId);
    });
    this.events.on('blockPlaced', (event) => {
      this.referral.noteAction(event.playerId);
    });
    this.events.on('craft', (event) => {
      this.referral.noteAction(event.playerId);
    });
    this.events.on('playerDamaged', (event) => {
      if (event.attackerId) this.referral.noteAction(event.attackerId);
    });
    this.events.on('entityDeath', (event) => {
      if (event.attackerId) this.referral.noteAction(event.attackerId);
    });
    this.events.on('projectileHit', (event) => {
      if (event.playerId) this.referral.noteAction(event.playerId);
    });
    this.events.on('playerJoin', (event) => {
      const joined = this.players.get(event.playerId);
      if (!joined) return;
      void this.referral.onJoin(joined.id, joined.connectionId);
    });
    this.events.on('playerQuit', (event) => {
      const quitting = this.players.get(event.playerId);
      void this.referral.onQuit(event.playerId, quitting?.connectionId);
    });
  }

  private bindClanProgression(): void {
    this.events.on('blockPlaced', (event) => {
      this.clan.noteQuestEvent({
        eventId: `place:${event.playerId}:${event.x}:${event.y}:${event.z}:${event.blockId}:${this.tickNumber}`,
        playerId: event.playerId,
        metric: 'blocks_placed',
        blockId: event.blockId,
      });
      this.clanPlaytime.mark(event.playerId, this.players.get(event.playerId)?.connectionId ?? '', Date.now());
    });
    this.events.on('blockBroken', (event) => {
      if (event.playerId) this.clanPlaytime.mark(event.playerId, this.players.get(event.playerId)?.connectionId ?? '', Date.now());
    });
    this.events.on('entityDeath', (event) => {
      const killer = event.attackerId;
      if (!killer) return;
      this.clanPlaytime.mark(killer, this.players.get(killer)?.connectionId ?? '', Date.now());
      if (event.mobKind) {
        this.clan.noteQuestEvent({
          eventId: `mob:${event.economyInstanceId ?? event.entityId}`,
          playerId: killer,
          metric: 'mob_kills',
          mobKind: event.mobKind,
        });
        return;
      }
      if (event.playerId && event.playerId !== killer) {
        this.clan.noteQuestEvent({
          eventId: `pvp:${event.deathEventId ?? event.entityId}`,
          playerId: killer,
          metric: 'pvp_kills',
          victimId: event.playerId,
        });
        this.clan.noteQuestEvent({
          eventId: `pvp-distinct:${event.deathEventId ?? event.entityId}`,
          playerId: killer,
          metric: 'pvp_distinct_victims',
          victimId: event.playerId,
        });
      }
    });
    this.events.on('playerMove', (event) => {
      const player = this.players.get(event.playerId);
      if (!player) return;
      const chunk = `${player.dimension}:${floorDiv(event.x, CHUNK_SIZE)}:${floorDiv(event.z, CHUNK_SIZE)}`;
      const previous = this.clanExplore.get(event.playerId);
      const teleported = !previous || previous.epoch !== player.movementEpoch;
      const distance = previous && !teleported ? Math.hypot(event.x - previous.x, event.z - previous.z) : 0;
      this.clanExplore.set(event.playerId, { x: event.x, z: event.z, epoch: player.movementEpoch, chunk });
      const world = player.dimension === 'nether' ? this.netherWorld : this.world;
      this.clan.noteExplore(event.playerId, {
        chunkKey: chunk,
        biome: world.questBiomeAt(event.x, event.z),
        dimension: player.dimension,
        distance,
        teleported,
      });
    });
    this.events.on('playerJoin', (event) => {
      const player = this.players.get(event.playerId);
      if (!player) return;
      this.clanPlaytime.own(player.id, player.connectionId, Date.now());
      const attr = this.currentClanPlayAttr(player.id);
      this.clanPlayAttr.set(player.id, attr);
      this.restoreClanPlayRemainder(player.id, player.connectionId, attr);
      this.sendClanBanners(player);
    });
    this.events.on('playerQuit', (event) => {
      const player = this.players.get(event.playerId);
      this.flushClanPlayInterval(event.playerId, player?.connectionId, true);
      this.clan.progression.persistIfDirty();
      this.clanExplore.delete(event.playerId);
      this.clanPlayAttr.delete(event.playerId);
    });
  }

  private currentClanPlayAttr(playerId: string): { clanId?: string; dayKey: string; weekKey: string } {
    return {
      clanId: this.clan.playerClan(playerId)?.clanId,
      dayKey: this.clan.progression.currentDayKey(),
      weekKey: this.clan.progression.currentWeekKey(),
    };
  }

  private clanPlayRemainderKey(playerId: string, attr: { clanId?: string; dayKey: string; weekKey: string }): string {
    return `${playerId}:${attr.clanId ?? ''}:${attr.dayKey}:${attr.weekKey}`;
  }

  clanPlayRemainderMsFor(playerId: string, clanId: string, dayKey: string, weekKey: string): number {
    return this.clanPlayRemainderMs.get(this.clanPlayRemainderKey(playerId, { clanId, dayKey, weekKey })) ?? 0;
  }

  private stashClanPlayRemainder(playerId: string, connectionId: string | undefined, attr: { clanId?: string; dayKey: string; weekKey: string }): void {
    if (!connectionId) return;
    const remainder = this.clanPlaytime.takeRemainderMs(playerId, connectionId);
    if (remainder <= 0) return;
    const key = this.clanPlayRemainderKey(playerId, attr);
    this.clanPlayRemainderMs.set(key, (this.clanPlayRemainderMs.get(key) ?? 0) + remainder);
  }

  private restoreClanPlayRemainder(playerId: string, connectionId: string, attr: { clanId?: string; dayKey: string; weekKey: string }): void {
    const key = this.clanPlayRemainderKey(playerId, attr);
    const remainder = this.clanPlayRemainderMs.get(key) ?? 0;
    if (remainder <= 0) return;
    this.clanPlayRemainderMs.delete(key);
    this.clanPlaytime.addPendingMs(playerId, connectionId, remainder);
  }

  private flushClanPlayInterval(playerId: string, connectionId: string | undefined, release: boolean): void {
    const attr = this.clanPlayAttr.get(playerId) ?? this.currentClanPlayAttr(playerId);
    const seconds = connectionId ? this.clanPlaytime.flush(playerId, connectionId) : 0;
    if (seconds > 0 && attr.clanId) {
      this.clan.notePlaySeconds(playerId, seconds, attr.clanId, attr.dayKey, attr.weekKey);
    }
    if (release) {
      this.stashClanPlayRemainder(playerId, connectionId, attr);
      this.clanPlaytime.release(playerId, connectionId);
    }
  }

  private syncClanPlayAttribution(player: ServerPlayer): void {
    const next = this.currentClanPlayAttr(player.id);
    const prev = this.clanPlayAttr.get(player.id);
    if (prev && (prev.clanId !== next.clanId || prev.dayKey !== next.dayKey || prev.weekKey !== next.weekKey)) {
      this.flushClanPlayInterval(player.id, player.connectionId, false);
      this.stashClanPlayRemainder(player.id, player.connectionId, prev);
      this.restoreClanPlayRemainder(player.id, player.connectionId, next);
    } else if (!prev) {
      this.restoreClanPlayRemainder(player.id, player.connectionId, next);
    }
    this.clanPlayAttr.set(player.id, next);
  }

  private sampleClanPlaytime(): void {
    const now = Date.now();
    for (const player of this.players.values()) {
      if (!player.connected || player.afk) continue;
      this.clanPlaytime.own(player.id, player.connectionId, now);
      this.syncClanPlayAttribution(player);
      const input = player.lastInput;
      this.clanPlaytime.observe(player.id, player.connectionId, {
        now,
        x: player.controller.position.x,
        y: player.controller.position.y,
        z: player.controller.position.z,
        onGround: player.controller.onGround,
        steered: Math.abs(input.forward) > 0.05
          || Math.abs(input.right) > 0.05
          || Math.abs(player.vehicleForward) > 0.05
          || Math.abs(input.vehicleForward ?? 0) > 0.05,
        dead: player.survival.dead,
        connected: true,
        epoch: player.movementEpoch,
        miningProgress: player.miningProgress,
        spectator: player.gamemode === 'spectator',
        creative: player.gamemode === 'creative',
      });
      if (now - this.lastClanPlayFlushAt >= 15_000) {
        this.flushClanPlayInterval(player.id, player.connectionId, false);
      }
    }
    if (now - this.lastClanPlayFlushAt >= 15_000) {
      this.lastClanPlayFlushAt = now;
      this.clan.progression.persistIfDirty();
    }
  }

  private sampleReferralActivity(): void {
    if (!this.referral.tracking()) return;
    const now = Date.now();
    for (const player of this.players.values()) {
      if (!player.connected) continue;
      const input = player.lastInput;
      this.referral.sample({
        playerId: player.id,
        connectionId: player.connectionId,
        now,
        x: player.controller.position.x,
        y: player.controller.position.y,
        z: player.controller.position.z,
        onGround: player.controller.onGround,
        steered: Math.abs(input.forward) > 0.05
          || Math.abs(input.right) > 0.05
          || Math.abs(player.vehicleForward) > 0.05
          || Math.abs(input.vehicleForward ?? 0) > 0.05,
        dead: player.survival.dead,
        connected: true,
        epoch: player.movementEpoch,
        miningProgress: player.miningProgress,
      });
    }
  }

  private isReferralMenuAction(message: { action: string; screen?: string }): boolean {
    return message.action === 'referral_refresh'
      || message.action === 'referral_accept'
      || message.action === 'referral_claim'
      || (message.action === 'open' && message.screen === 'friends-invites');
  }

  private async handleReferralMenu(
    player: ServerPlayer,
    session: ReturnType<typeof createMenuSession>,
    message: { action: string; name?: string; page?: number },
  ): Promise<void> {
    const connectionId = player.connectionId;
    session.screen = 'friends-invites';
    let accepted = message.action === 'open' || message.action === 'referral_refresh';
    if (message.action === 'referral_refresh') {
      if (!this.referral.allowRefresh(player.id)) {
        session.message = 'Подождите немного перед обновлением.';
        accepted = false;
      } else if (message.page) session.referralPage = message.page;
    }
    if (message.action === 'referral_accept') {
      session.message = await this.referral.accept(player.id, message.name);
      accepted = session.message.startsWith('Приглашение от ');
      this.referral.bindConnection(player.id, connectionId);
    }
    if (message.action === 'referral_claim') {
      session.message = await this.referral.claim(player.id);
      accepted = session.message === 'Стартовый набор получен.' || session.message === 'Стартовый набор уже получен.';
    }
    if (message.action === 'open') {
      session.referralPage = 1;
      const preview = await this.referral.previewMessage(player.id, message.name);
      if (preview) session.message = preview;
    }
    const state = await this.referral.view(
      player.id,
      session.referralPage,
      message.action === 'open' ? message.name : undefined,
    );
    if (!player.connected || player.connectionId !== connectionId) return;
    session.referral = state;
    if (!state.available && state.unavailableReason) {
      session.message = state.unavailableReason;
      accepted = false;
    }
    if (accepted) this.notePlayerActivity(player);
    this.flushMenu(player);
    if (message.action === 'referral_claim') this.flushPlayerInventory(player);
  }

  private deliverReferralKit(
    player: ServerPlayer,
    referralId: string,
    items: readonly KitStack[],
  ): Promise<'delivered' | 'full' | 'missing' | 'already' | 'failed'> {
    const previous = this.kitClaimFlights.get(player.id) ?? Promise.resolve();
    const run = previous.then(() => this.deliverReferralKitNow(player, referralId, items), () => this.deliverReferralKitNow(player, referralId, items));
    this.kitClaimFlights.set(player.id, run.then(() => undefined, () => undefined));
    return run;
  }

  private async deliverReferralKitNow(
    player: ServerPlayer,
    referralId: string,
    items: readonly KitStack[],
  ): Promise<'delivered' | 'full' | 'missing' | 'already' | 'failed'> {
    const id = parseUuid(referralId);
    if (!id || !player.connected) return 'missing';
    if (player.referralKitReceipts.has(id)) return 'already';
    const before = player.inventory.serialize();
    if (!applyKit(player.inventory, items)) return 'full';
    ensureInventoryInstanceIds(player.inventory, () => crypto.randomUUID());
    const monitored = items
      .filter((item) => isMonitoredResource(item.itemId))
      .map((item) => ({ itemId: item.itemId, count: item.count }));
    player.referralKitReceipts.add(id);
    player.referralKitGrants.push({ referralId: id, items: monitored });
    player.inventoryDirty = true;
    try {
      await this.savePlayersCritical();
    } catch (error) {
      player.inventory.restore(before);
      player.referralKitReceipts.delete(id);
      player.referralKitGrants = player.referralKitGrants.filter((grant) => grant.referralId !== id);
      const detail = error instanceof Error ? error.message : String(error);
      serverLog(`referral kit save failed: ${detail}`, 'warn');
      return 'failed';
    }
    for (const item of monitored) {
      this.resources.noteGrant(item.itemId, item.count, `referral:${id}`);
    }
    if (monitored.length > 0) this.persistResources();
    this.flushPlayerInventory(player);
    return 'delivered';
  }

  /** One credit per saved referral grant. A crash before the ledger file is repaired on the next boot. */
  private replayReferralResourceGrants(): void {
    this.ensureResourceLog();
    const grants: { referralId: string; items: { itemId: string; count: number }[] }[] = [];
    for (const stored of Object.values(this.storedPlayers)) {
      for (const grant of stored.referralKitGrants ?? []) {
        grants.push({
          referralId: grant.referralId,
          items: grant.items.map((item) => ({ itemId: item.itemId, count: item.count })),
        });
      }
    }
    for (const player of this.players.values()) grants.push(...player.referralKitGrants);
    for (const grant of grants) {
      for (const item of grant.items) {
        if (!isMonitoredResource(item.itemId)) continue;
        this.resources.noteGrant(item.itemId, item.count, `referral:${grant.referralId}`);
      }
    }
    if (this.resources.isDirty()) this.persistResources();
  }

  private referralTarget(token: string | undefined, senderId: string): string | undefined {
    if (!token || token === 'me') return parseUuid(senderId);
    const parsed = parseUuid(token);
    if (parsed) return parsed;
    const lowered = token.toLowerCase();
    const online = this.connectedPlayers().find((player) => player.name.toLowerCase() === lowered);
    if (online) return online.id;
    const stored = Object.values(this.storedPlayers).find((player) => player.name.toLowerCase() === lowered);
    return stored ? parseUuid(stored.id) : undefined;
  }

  private openDirectMessageReview(args: readonly string[], sender: CommandSender): CommandResult {
    if (isConsoleSender(sender)) return fail('Эту команду может использовать только игрок.');
    const player = this.players.get(sender.playerId);
    if (!player?.connected || !this.isOperator(player)) {
      return fail('Недостаточно прав для выполнения этой команды.');
    }
    const leftLabel = args[0]?.trim() ?? '';
    const rightLabel = args[1]?.trim() ?? '';
    if (!leftLabel || !rightLabel || args.length !== 2) return fail('Использование: /chat <ник1> <ник2>');
    const left = this.resolvePermissionSubject(leftLabel);
    if (!left.ok) return fail(this.directMessageReviewLookupError(leftLabel, left.error));
    const right = this.resolvePermissionSubject(rightLabel);
    if (!right.ok) return fail(this.directMessageReviewLookupError(rightLabel, right.error));
    if (left.playerId === right.playerId) return fail('Укажите двух разных игроков.');
    const transcript = this.directMessages.inspect(left.playerId, right.playerId);
    if (!transcript.ok) return fail(transcript.error);
    const title = `Личная переписка: ${left.name} ↔ ${right.name}`;
    const session = this.menuSessions.get(player.id) ?? createMenuSession();
    session.screen = 'dm-review';
    session.message = undefined;
    session.activeFriendId = undefined;
    session.dmReview = {
      leftId: left.playerId,
      rightId: right.playerId,
      leftName: left.name,
      rightName: right.name,
      title,
      messages: transcript.messages.map((message) => ({
        senderId: message.senderId,
        senderName: message.senderId === left.playerId
          ? left.name
          : message.senderId === right.playerId
            ? right.name
            : message.senderId,
        text: message.text,
        createdAt: message.createdAt,
      })),
    };
    this.menuSessions.set(player.id, session);
    this.flushMenu(player);
    return ok(`Открыта личная переписка ${left.name} и ${right.name}.`);
  }

  private directMessageReviewLookupError(label: string, error: string): string {
    if (error.startsWith('Ambiguous')) return `Ник «${label}» неоднозначен. Укажите id игрока.`;
    return `Игрок «${label}» не найден.`;
  }

  private registerBuiltinCommands(): void {
    this.commands.register({
      name: 'referral',
      usage: '/referral | /referral status [player] | /referral dev addtime <player> <seconds>',
      description: 'Реферальный код, прогресс и DEV-проверка',
      permission: 'player',
      execute: async (args, sender) => {
        const operator = sender.operator === true || sender.kind === 'console';
        if (args[0] === 'dev') {
          if (!operator) return fail('Недостаточно прав.');
          const target = this.referralTarget(args[2], sender.playerId);
          if (!target) return fail('Игрок не найден.');
          if (args[1] === 'addtime') {
            const text = await this.referral.devAddTime(sender.playerId || 'console', target, Number(args[3]));
            return text.startsWith('Записано') ? ok(text) : fail(text);
          }
          if (args[1] === 'qualify') {
            const text = await this.referral.devAddTime(sender.playerId || 'console', target, 10_800);
            return text.startsWith('Записано') ? ok(text) : fail(text);
          }
          return fail('Использование: /referral dev addtime <игрок> <секунды> или /referral dev qualify <игрок>');
        }
        const target = args[0] === 'status'
          ? this.referralTarget(args[1] ?? sender.playerId, sender.playerId)
          : this.referralTarget(sender.playerId, sender.playerId);
        if (args[0] === 'status' && args[1] && !operator) return fail('Недостаточно прав.');
        if (!target) return fail('Игрок не найден.');
        const text = await this.referral.devStatus(sender.playerId || 'console', target);
        return text.includes('недоступ') || text.includes('Недоступ') ? fail(text) : ok(text);
      },
    });
    this.commands.register({
      name: 'help',
      usage: '/help [command]',
      description: 'List server commands',
      execute: (args) => {
        if (args[0]) {
          const command = this.commands.find(args[0]);
          if (!command) return fail(`Unknown command '${args[0]}'.`);
          return ok(`${command.usage} — ${command.description}`);
        }
        return ok(this.commands.list().map((command) => `${command.usage} — ${command.description}`));
      },
    });
    this.commands.register({
      name: 'chat',
      usage: '/chat <ник1> <ник2>',
      description: 'Просмотр личной переписки двух игроков',
      permission: 'operator',
      execute: (args, sender) => this.openDirectMessageReview(args, sender),
    });
    this.commands.register({
      name: 'gamemode',
      aliases: ['gm'],
      usage: '/gamemode <survival|creative|spectator>',
      description: 'Сменить режим игры',
      permission: 'operator',
      execute: (args, sender) => {
        const key = args[0]?.toLowerCase();
        const mode: GameMode | undefined = key === 'survival' || key === 's' || key === '0'
          ? 'survival'
          : key === 'creative' || key === 'c' || key === '1'
            ? 'creative'
            : key === 'spectator' || key === 'sp' || key === '2'
              ? 'spectator'
              : undefined;
        if (!mode) return fail('Использование: /gamemode <survival|creative|spectator|0|1|2>');
        const player = this.players.get(sender.playerId);
        if (!player) return fail('Игрок не найден.');
        this.setGameMode(player, mode);
        const label = mode === 'creative' ? 'Творчество' : mode === 'spectator' ? 'Наблюдатель' : 'Выживание';
        return ok(`Режим игры: ${label}.`);
      },
    });
    this.commands.register({
      name: 'seed',
      usage: '/seed',
      description: 'Show the Anarchy world seed',
      execute: () => ok(`Seed: ${this.seed}`),
    });
    this.commands.register({
      name: 'give',
      usage: '/give <item> [count]',
      description: 'Give an item to yourself',
      permission: 'operator',
      execute: (args, sender) => {
        const player = this.players.get(sender.playerId);
        if (!player) return fail('Player not found.');
        if (!args[0]) return fail('Usage: /give <item> [count]');
        const itemId = resolveItemId(args[0]);
        if (!itemId || !isKnownItemId(itemId)) return fail(`Unknown item '${args[0]}'.`);
        const rawCount = args[1] === undefined || args[1] === '' ? 1 : Number(args[1]);
        if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 2304) {
          return fail('Count must be an integer from 1 to 2304.');
        }
        const { given, leftover } = this.grantItems(player, itemId, rawCount);
        this.flushPlayerInventory(player);
        if (given <= 0) return fail('Could not give item: inventory is full.');
        if (leftover > 0) return ok(`Gave ${given} ${itemId} (${leftover} dropped, inventory full)`);
        return ok(`Gave ${given} ${itemId}`);
      },
    });
    this.commands.register({
      name: 'spawnpet',
      aliases: ['petspawn'],
      permission: 'player',
      usage: '/spawnpet <bee|crystal|off>',
      description: 'Призвать декоративную летучку или хрустального подрывничка',
      execute: (args, sender) => {
        if (isConsoleSender(sender) || sender.kind !== 'player') {
          return fail('This command can only be used by a player.');
        }
        const player = this.players.get(sender.playerId);
        if (!player) return fail('This command can only be used by a player.');
        const kind = args[0]?.trim().toLowerCase();
        if (kind === 'off') return this.setCosmeticPet(player, null);
        if (kind === 'crystal') return this.setCosmeticPet(player, 'creeper');
        if (kind === 'bee' || kind === 'creeper') return this.setCosmeticPet(player, kind);
        return fail(playerText.spawnpetUsage);
      },
    });
    this.commands.register({
      name: 'time',
      usage: '/time <day|noon|night|midnight>',
      description: 'Set the time of day',
      permission: 'operator',
      execute: (args) => {
        const key = args[0]?.toLowerCase() as keyof typeof TIME_PRESETS | undefined;
        if (!key || TIME_PRESETS[key] === undefined) return fail('Usage: /time <day|noon|night|midnight>');
        this.world.timeOfDay = TIME_PRESETS[key];
        this.broadcast({ type: 'time', timeOfDay: this.world.timeOfDay });
        this.dirty = true;
        return ok(`Set time to ${key} (${TIME_PRESETS[key]})`);
      },
    });
    this.commands.register({
      name: 'tp',
      aliases: ['teleport'],
      usage: '/tp <x> <y> <z>',
      description: 'Teleport to coordinates',
      execute: (args, sender) => {
        const player = this.players.get(sender.playerId);
        if (!player) return fail('Player not found.');
        const point = { x: Number(args[0]), y: Number(args[1]), z: Number(args[2]) };
        let failure = 'Teleport failed.';
        const result = attemptCoordinateTeleport({
          hasPermission: (playerId) => this.permissions.has(playerId, 'tp.coords'),
          isOperator: () => this.isOperator(player),
          teleport: (playerId, dest) => {
            const moved = this.teleports.now(playerId, dest, 'command', { silent: true });
            if (!moved.ok) failure = moved.error ?? failure;
            return moved;
          },
          peekCooldown: (playerId, now) => {
            const peek = this.donation.peekCooldown(playerId, 'coords', 1, now);
            return { allowed: peek.allowed, remainingMs: peek.remainingMs };
          },
          consume: (playerId, now, commit) => this.donation.consumeIf(playerId, 'coords', 1, commit, now),
        }, player.id, point);
        if (result.ok) return ok(`Teleported to ${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ${point.z.toFixed(1)}`);
        if (result.remainingMs) return fail(`Телепортация по координатам будет доступна через ${formatDurationMs(result.remainingMs)}.`);
        if (result.error === 'Не удалось выполнить команду.') return fail(failure);
        return fail(result.error);
      },
    });
    this.commands.register({
      name: 'clear',
      usage: '/clear',
      description: 'Clear your inventory',
      execute: (_args, sender) => {
        const player = this.players.get(sender.playerId);
        if (!player) return fail('Player not found.');
        let count = 0;
        for (const stack of player.inventory.slots) if (stack) count += stack.count;
        for (const stack of Object.values(player.inventory.armor)) if (stack) count += stack.count;
        if (player.inventory.offhand) count += player.inventory.offhand.count;
        player.inventory.clear();
        clearCarryState(player);
        player.inventoryDirty = true;
        this.flushPlayerInventory(player);
        return ok(count > 0 ? `Cleared ${count} item(s) from inventory` : 'Inventory is already empty');
      },
    });
    this.commands.register({
      name: 'predsim',
      usage: '/predsim [ticks]',
      description: 'DEV: lockstep pose dump (walk/flight/stationary) and latest-input coalesce',
      permission: 'operator',
      execute: (args) => {
        const raw = args[0] === undefined || args[0] === '' ? 20 : Number(args[0]);
        const ticks = Number.isInteger(raw) && raw >= 1 && raw <= 40 ? raw : 20;
        const sampleAt = [1, 2, 3, 10, Math.min(20, ticks)].filter((tick, index, all) => all.indexOf(tick) === index && tick <= ticks);
        const modes = compareLockstepModes(ticks);
        const walkDump = dumpControllerTicks(sampleAt, { forward: 1 });
        const idleDump = dumpControllerTicks(sampleAt, {});
        const flyDump = dumpControllerTicks(sampleAt, {}, { flying: true, startY: 8 });
        const flyDownDump = dumpControllerTicks(sampleAt, { descend: true }, { flying: true, startY: 8 });
        const coalesce = compareLatestInputCoalesce(2, 1, { forward: 1 });
        const catchUp = compareLatestInputCoalesce(2, 2, { forward: 1 });
        const modeLines = Object.entries(modes).map(([name, result]) => (
          `${name} identical=${result.identical ? 'yes' : 'NO'} first=${result.firstDivergedTick ?? 'none'}`
        ));
        return ok([
          ...modeLines,
          ...formatPoseDump('walk', walkDump),
          ...formatPoseDump('idle', idleDump),
          ...formatPoseDump('flyHover', flyDump),
          ...formatPoseDump('flySHIFT', flyDownDump),
          ...formatLatestInputCoalesce(coalesce),
          `catch-up 2=2 ${formatLatestInputCoalesce(catchUp)[0]!.replace('coalesce ', '')}`,
          `server tps=${this.lastMeasuredTps.toFixed(1)} snapGen/s=${this.lastMeasuredSnapGen.toFixed(1)} snapSent/s=${this.lastMeasuredSnapSent.toFixed(1)}`,
        ]);
      },
    });
    this.commands.register({
      name: 'kill',
      usage: '/kill',
      description: 'Kill yourself',
      execute: (_args, sender) => {
        const player = this.players.get(sender.playerId);
        if (!player) return fail('Player not found.');
        if (player.connectionLost) return fail('Player is disconnected.');
        player.survival.damage(1000, 'generic', { ignoreInvulnerability: true, bypassArmor: true });
        this.flushHealthIfDeadThenRespawn(player);
        return { ok: true, lines: [] };
      },
    });
  }

  private bindCombatHooks(gameplay: WorldInstance['gameplay']): void {
    gameplay.suppressIncomingDamage = (playerId) => (
      this.duels.suppressesIncomingDamage(playerId) || this.players.get(playerId)?.connectionLost === true
    );
    gameplay.blocksPlayerStrike = (attackerId, victimId) => (
      this.playerRules.blocksPvp(attackerId, victimId, this.nowMs())
    );
    gameplay.notePlayerStrike = (attackerId, victimId) => {
      if (!this.players.has(attackerId) || !this.players.has(victimId)) return;
      const until = this.playerRules.acceptPvp(attackerId, victimId, this.nowMs());
      this.syncPvpTimer(attackerId, until);
      this.syncPvpTimer(victimId, until);
    };
    gameplay.onDeathLoot = (player, ids) => {
      this.duels.finalizeDeath(player.id, ids);
      this.teleportHistory.recordDeath(player.id, {
        worldId: this.worldId,
        x: player.controller.position.x,
        y: player.controller.position.y,
        z: player.controller.position.z,
      });
    };
  }

  notePlayerActivity(player: ServerPlayer): void {
    if (!player.connected) return;
    player.lastActivityAt = this.nowMs();
    if (!player.afk) return;
    player.afk = false;
    this.broadcastPresence(player);
  }

  broadcastPresence(player: ServerPlayer): void {
    const message = {
      type: 'player_presence' as const,
      playerId: player.id,
      afk: player.afk,
      connectionLost: player.connectionLost,
      tick: this.tickNumber,
    };
    for (const viewer of this.connectedPlayers()) {
      if (viewer.dimension !== player.dimension) continue;
      this.sendTo(viewer, message);
    }
  }

  private sweepAfk(): void {
    const now = this.nowMs();
    for (const player of this.connectedPlayers()) {
      if (!player.connected) continue;
      if (shouldAfkKick(player.lastActivityAt, now)) {
        this.sendTo(player, {
          type: 'chat',
          from: 'server',
          playerId: 'server',
          text: AFK_KICK_MESSAGE,
          kind: 'system',
        });
        this.sendTo(player, { type: 'error', code: 'afk_kick', message: AFK_KICK_MESSAGE });
        const connectionId = player.connectionId;
        this.disconnect(player.id, true, connectionId, 'afk');
        this.closePlayerConnection?.(player.id, connectionId);
        continue;
      }
      const afk = isAfk(player.lastActivityAt, now);
      if (afk === player.afk) continue;
      player.afk = afk;
      this.broadcastPresence(player);
    }
  }

  private applyCombatLogoutDeath(player: ServerPlayer): void {
    if (player.survival.dead || player.gamemode !== 'survival') return;
    player.survival.damage(Math.max(1, player.survival.health + player.survival.absorption), 'generic', {
      ignoreInvulnerability: true,
      bypassArmor: true,
    });
    if (!player.survival.dead) return;
    this.events.emit('entityDeath', {
      entityId: player.id,
      cause: 'generic',
      playerId: player.id,
      deathEventId: player.survival.deathEventId,
    });
    this.gp(player).respawnIfDead(player);
  }

  private sweepRewardedToolOffers(): void {
    const now = this.nowMs();
    for (const player of this.connectedPlayers()) {
      const expired = expirePendingOffer(player, now);
      if (expired) {
        this.sendTo(player, {
          type: 'rewarded_tool',
          requestId: expired.requestId,
          action: 'expire',
          ok: true,
          reason: 'expired',
        });
      }
      accrueRewardedToolOfferTime(player, now);
      const created = createRewardedToolOffer(player, now, this.random, crypto.randomUUID());
      if (created) this.sendRewardedToolOffer(player, created, now);
    }
  }

  private sendRewardedToolOffer(player: ServerPlayer, offer: PendingRewardedToolOffer, now: number): void {
    this.sendTo(player, {
      type: 'rewarded_tool_offer',
      requestId: offer.requestId,
      itemId: offer.itemId,
      expiresAt: offer.expiresAt,
      serverNow: now,
    });
  }

  private syncRewardedToolOffer(player: ServerPlayer): void {
    const now = this.nowMs();
    const expired = expirePendingOffer(player, now);
    if (expired) {
      this.sendTo(player, {
        type: 'rewarded_tool',
        requestId: expired.requestId,
        action: 'expire',
        ok: true,
        reason: 'expired',
      });
      return;
    }
    const pending = player.pendingRewardedToolOffer;
    if (pending?.state === 'offered') this.sendRewardedToolOffer(player, pending, now);
    if (pending?.state === 'accepted') {
      this.sendRewardedToolOffer(player, pending, now);
      this.sendTo(player, {
        type: 'rewarded_tool',
        requestId: pending.requestId,
        action: 'accept',
        ok: true,
        itemId: pending.itemId,
      });
    }
  }

  handleSubscriptionBonus(
    player: ServerPlayer,
    action: SubscriptionBonusAction,
    requestId: string,
  ): void | Promise<void> {
    if (!player.connected) return;
    const connectionId = player.connectionId;
    const live = (): boolean => player.connected && player.connectionId === connectionId;
    const reply = (
      status: SubscriptionBonusStatus,
      view: { remainingMs: number; waitStartedAt?: number; claimAvailableAt?: number },
      result?: SubscriptionBonusResult,
      balance?: number,
    ): void => {
      if (!live()) return;
      this.sendTo(player, {
        type: 'subscription_bonus',
        requestId,
        status,
        amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
        serverNow: this.nowMs(),
        remainingMs: view.remainingMs,
        ...(result ? { result } : {}),
        ...(balance !== undefined ? { balance } : {}),
        ...(view.waitStartedAt !== undefined ? { waitStartedAt: view.waitStartedAt } : {}),
        ...(view.claimAvailableAt !== undefined ? { claimAvailableAt: view.claimAvailableAt } : {}),
      });
    };
    const fail = (): void => {
      if (live()) reply('unavailable', { remainingMs: 0 }, 'error');
    };
    return this.resolveSubscriptionBonus(player, action, live, reply).catch(fail);
  }

  private async resolveSubscriptionBonus(
    player: ServerPlayer,
    action: SubscriptionBonusAction,
    live: () => boolean,
    reply: (
      status: SubscriptionBonusStatus,
      view: { remainingMs: number; waitStartedAt?: number; claimAvailableAt?: number },
      result?: SubscriptionBonusResult,
      balance?: number,
    ) => void,
  ): Promise<void> {
    const now = this.nowMs();
    if (action === 'open') this.notePlayerActivity(player);
    if (action === 'open') {
      const claimed = await Promise.resolve(this.money.getOneTimeRewardStatus(player.id, MAX_SUBSCRIPTION_CAMPAIGN_ID));
      if (claimed !== 'claimed' && claimed !== 'unavailable') {
        await Promise.resolve(this.money.startOneTimeRewardWait(player.id, MAX_SUBSCRIPTION_CAMPAIGN_ID, now));
      }
    }
    const view = await this.subscriptionBonusView(player, this.nowMs());
    if (action !== 'claim') {
      if (live()) reply(view.status, view);
      return;
    }
    this.notePlayerActivity(player);
    if (view.status === 'claimed') {
      const claimed = await Promise.resolve(this.money.claimOneTimeReward({
        playerId: player.id,
        campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
        amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
        reason: MAX_SUBSCRIPTION_REASON,
        displayName: player.name,
      }));
      if (!claimed.ok) {
        reply(claimed.reason === 'rejected' ? 'unavailable' : view.status, view, claimed.reason === 'unavailable' ? 'unavailable' : 'error');
        return;
      }
      reply('claimed', { remainingMs: 0 }, claimed.outcome, claimed.balance);
      return;
    }
    if (view.status !== 'available') {
      reply(view.status, view, 'error');
      return;
    }
    const claimed = await Promise.resolve(this.money.claimOneTimeReward({
      playerId: player.id,
      campaignId: MAX_SUBSCRIPTION_CAMPAIGN_ID,
      amount: MAX_SUBSCRIPTION_REWARD_AMOUNT,
      reason: MAX_SUBSCRIPTION_REASON,
      displayName: player.name,
    }));
    const finish = (result: OneTimeRewardClaimResult): void => {
      if (!result.ok) {
        if (result.reason === 'balance_limit') reply('available', view, 'error');
        else if (result.reason === 'rejected') reply('unavailable', { remainingMs: 0 }, 'error');
        else reply('unavailable', { remainingMs: 0 }, 'unavailable');
        return;
      }
      reply('claimed', { remainingMs: 0 }, result.outcome, result.balance);
    };
    finish(claimed);
  }

  private async subscriptionBonusView(
    player: ServerPlayer,
    now: number,
  ): Promise<{
    status: SubscriptionBonusStatus;
    remainingMs: number;
    waitStartedAt?: number;
    claimAvailableAt?: number;
  }> {
    const claimed = await Promise.resolve(this.money.getOneTimeRewardStatus(player.id, MAX_SUBSCRIPTION_CAMPAIGN_ID));
    if (claimed === 'claimed') return { status: 'claimed', remainingMs: 0 };
    if (claimed === 'unavailable') return { status: 'unavailable', remainingMs: 0 };
    const started = await Promise.resolve(this.money.getOneTimeRewardWait(player.id, MAX_SUBSCRIPTION_CAMPAIGN_ID));
    if (started === null) return { status: 'locked', remainingMs: MAX_SUBSCRIPTION_WAIT_MS };
    const claimAvailableAt = started + MAX_SUBSCRIPTION_WAIT_MS;
    const remainingMs = Math.max(0, claimAvailableAt - now);
    if (remainingMs > 0) {
      return { status: 'waiting', remainingMs, waitStartedAt: started, claimAvailableAt };
    }
    return { status: 'available', remainingMs: 0, waitStartedAt: started, claimAvailableAt };
  }

  handleRewardedTool(
    player: ServerPlayer,
    action: 'accept' | 'claim' | 'cancel',
    requestId: string,
  ): void {
    const now = this.nowMs();
    const reply = (ok: boolean, reason?: string, itemId?: string): void => {
      this.sendTo(player, {
        type: 'rewarded_tool',
        requestId,
        action,
        ok,
        ...(reason ? { reason } : {}),
        ...(itemId ? { itemId } : {}),
      });
    };
    const expired = expirePendingOffer(player, now);
    if (expired && expired.requestId === requestId && action !== 'cancel') {
      reply(false, 'expired');
      return;
    }
    if (action === 'cancel') {
      reply(cancelRewardedToolOffer(player, requestId, now));
      return;
    }
    if (!player.connected) {
      reply(false, 'disconnected');
      return;
    }
    if (action === 'accept') {
      const accepted = acceptRewardedToolOffer(player, requestId, now);
      if (accepted.ok) {
        this.sendTo(player, {
          type: 'rewarded_tool',
          requestId,
          action,
          ok: true,
          itemId: accepted.offer.itemId,
        });
        return;
      }
      reply(false, accepted.reason);
      return;
    }
    const claimed = claimRewardedToolOffer(player, requestId, now);
    if (!claimed.ok) {
      reply(false, claimed.reason);
      return;
    }
    if (!claimed.alreadyGranted) {
      this.grantRewardedTool(player, claimed.itemId);
      rememberRewardedToolGrant(player, requestId, claimed.itemId);
      player.pendingRewardedToolOffer = undefined;
      this.dirty = true;
      this.storedPlayers[player.id] = this.durablePlayerRecord(player);
      this.flushPlayerInventory(player);
    }
    reply(true, claimed.alreadyGranted ? 'already_claimed' : undefined, claimed.itemId);
  }

  private grantRewardedTool(player: ServerPlayer, itemId: string): void {
    const stack = createItemStack(itemId, 1);
    const leftover = player.inventory.add(stack);
    player.inventoryDirty = true;
    if (leftover) player.heldReturns.push(leftover);
  }
}

function identityCell(key: string): { x: number; y: number; z: number } | undefined {
  const parts = key.split(',');
  if (parts.length !== 3) return undefined;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  const z = Number(parts[2]);
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return undefined;
  return { x, y, z };
}

function parseHeldReturns(value: unknown): ItemStack[] {
  if (!Array.isArray(value)) return [];
  const stacks: ItemStack[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Partial<ItemStack>;
    if (isRetiredItem(row.itemId)) continue;
    if (typeof row.itemId !== 'string' || !Number.isInteger(row.count) || row.count === undefined || row.count < 1) continue;
    const stack = cloneStack({
      itemId: row.itemId,
      count: row.count,
      ...(typeof row.durability === 'number' ? { durability: row.durability } : {}),
      ...(row.metadata !== undefined ? { metadata: row.metadata } : {}),
    });
    if (stack) stacks.push(stack);
  }
  return stacks;
}

/** New online players start with an empty inventory. The one-time grant is `/kit start`. */
export function createStarterInventory(): Inventory {
  return new Inventory();
}

function banExpiryMs(value: Date | number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const ms = value.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export { ANARCHY_WORLD_ID, TICK_RATE };
