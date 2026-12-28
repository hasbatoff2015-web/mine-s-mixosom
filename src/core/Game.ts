import { watchGameFrames } from '../dev/FrameWatch';
import { randomUuid } from './randomUuid';
import { MeleeClicks, type ClickPick, type MeleeClick } from '../net/meleeClicks';
import { AttackFeedbackTracker, shouldPlayAuthoritativeHurt, spatialPlayerFeedbackAllowed, type CombatFeedbackDecision } from '../net/combatFeedback';
import { planarLocalMotion } from '../rendering/player/locomotionPose';
import * as THREE from 'three';
import { Vec3, type Vec3Like } from '../math/vec3';
import {
  BlockId,
  canHarvestBlock,
  getBlockDefinition,
  isSlabBlock,
  miningToolFromItemId,
} from '../blocks';
import { aabbFromBody } from '../combat/fireSources';
import { CombatSystem, PlayerArrowManager, completeMeleeAttack, flamingArrowBlockHit, resolvePlayerAttackTarget } from '../combat';
import { DROPPED_ITEM_HEIGHT, DROPPED_ITEM_WIDTH } from '../entities/DroppedItemManager';
import { pressurePlateActivationKeys, type PressureBody } from '../redstone/pressurePlates';
import { deliverHarvestStacks } from '../enchanting/harvest';
import {
  enchantedMeleeDamage,
  fireAspectIgniteTicks,
  miningProgressForStack,
  toolHasMagnetism,
} from '../enchanting/effects';
import { getItemEnchantment } from '../enchanting/metadata';
import { tickEnchantGlint } from '../rendering/EnchantedGlint';
import {
  ChatLog,
  PLAYER_CHAT_NAME,
  chatLineOpacity,
  deathMessage,
  dispatchChatLine,
  outgoingChatText,
  type CommandContext,
} from '../chat';
import { presentRemoteChatBubble } from '../rendering/player/playerChatBubbleLayout';
import { soundForNetworkBlockUpdate } from '../audio/blockUpdateSound';
import { AudioManager } from './AudioManager';
import {
  DEFAULT_PET_LIMIT,
  petCapacityReachedMessage,
  petLimitReachedMessage,
  tameProgressMessage,
  tameSuccessMessage,
} from '../gameplay/petLimit';
import {
  advanceFootsteps,
  blockUnderFeet,
  createExplosionLog,
  createFootstepState,
  createMiningSoundState,
  nextMiningSound,
  resetFootsteps,
  resetMiningSound,
  shouldPlayExplosion,
  consumableSoundEvent,
  resolveCatalogEvent,
  worldSoundPlayOptions,
  type BlockSoundAction,
  type PlaySoundOptions,
  type SoundEventId,
} from '../audio';
import {
  AUTOSAVE_INTERVAL_SECONDS,
  FIXED_DT,
  MAX_CATCH_UP_TICKS,
  MAX_FRAME_DELTA,
  PLAYER_REACH,
  PLAYER_WIDTH,
  TICK_RATE,
    WORLD_HEIGHT,
    WORLD_JOB_BUDGET_MS,
  WORLD_LOADING_JOB_BUDGET_MS,
  WORLD_LIGHT_BUDGET_MS,
  WORLDGEN_VERSION,
  WORLD_LOADING_LIGHT_BUDGET_MS,
  TARGET_FRAME_MS,
  SEA_LEVEL,
  CHUNK_SIZE,
  blockKey,
  chunkKey,
  clamp,
  floorDiv,
} from './constants';
import { advanceFixedStep, interpolationAlpha } from './fixedStep';
import { LocalPlayerRenderState } from './localPlayerRenderState';
import { DevProfiler, formatEditLightLine, isChunkOverlayQueryEnabled, isPerfQueryEnabled, isWorldgenDebugQueryEnabled, readPerfScenario, type FrameCostBreakdown } from './devProfiler';
import {
  chunksInSquareRadius,
  initialReadyChunkRadius,
  monotonicPercent,
  worldLoadPercent,
  worldLoadView,
  type WorldLoadPhase,
  type WorldLoadSnapshot,
} from './worldLoading';
import {
  BLOCKED_MOVE_INPUT,
  openingPauseMenuPausesSimulation,
  playerGameplayAllowed,
  resolvePlayerMoveInput,
  worldSimulationActive,
} from './gameplayModal';
import { EmoteSession } from '../gameplay/emoteSession';
import { GameLifecycleManager } from './Lifecycle';
import type { LifecycleState } from './lifecycleTypes';
import { RollingTimingWindow } from './PerformanceStats';
import {
  DroppedItemManager,
  FallingBlockManager,
  MinecartManager,
  dropsForBrokenMinecart,
  minecartDismountFromSprint,
  igniteMinecartTntFromFireArrow,
  MobManager,
  LOCAL_PLAYER_FOCUS_ID,
  PET_INTERACT_REACH,
  isPetKind,
  resolvePetUseTarget,
  type MinecartEntity,
  type MobPlayerDamageEvent,
  type SerializedDroppedItem,
  type SerializedFallingBlock,
  type SerializedMinecart,
  type SerializedMob,
} from '../entities';
import { ThreeEntityHost } from '../entities/ThreeEntityHost';
import { InputManager } from '../input/InputManager';
import {
  isContinuousUseItem,
  isPriorityHeldUseItem,
  isTapUseItem,
  mobileAutoJumpArmed,
  mobileSneakFlightHold,
  isMobileBreakableTarget,
  resolveMobileTouchIntent,
  type MobileTouchDecision,
} from '../input/mobileTouch';
import { CloudLayer } from '../rendering/CloudLayer';
import { NetherSmokeLayer } from '../rendering/NetherSmokeLayer';
import { NetherPortalParticles, collectPortalAnchors, type PortalAnchor } from '../rendering/NetherPortalParticles';
import { applyDistanceFog, distanceFogRange } from '../rendering/distanceFog';
import {
  CELESTIAL_RENDER_ORDER,
  SkyDome,
  celestialPositions,
  createMoonMesh,
  createSunMesh,
  orientCelestialBillboard,
  sunlightPosition,
} from '../rendering/SkyDome';
import { netherSkySample, skySample, sunDirection } from '../rendering/skyPalette';
import {
  NETHER_DAYLIGHT,
  NETHER_TIME_OF_DAY,
  NETHER_UNSAFE_MESSAGE,
  parseDimension,
  stepPortalChannel,
} from '../world/dimension';
import { bodyOverlapsPortal } from '../world/netherPortal';
import { findSafeTeleport } from '../world/safeStand';
import { shouldSuppressContextMenu } from '../input/contextMenu';
import { viewportMetrics } from '../ui/visualViewport';
import { formatPlayInfo } from '../ui/playInfoHud';
import {
  isCoarsePointerMedia,
  shouldOpenPauseOnUnlock,
  shouldShowPointerLockFallback,
  type PointerUnlockReason,
} from '../input/pointerLock';
import { consumeOffhandTotem } from '../gameplay/totemDeathProtection';
import {
  Inventory,
  collectiblePaintingDroppedStack,
  createItemStack,
  damageItem,
  normalizePortalChestSlots,
  playerEquipmentFromInventory,
  type ItemStack,
  type PortalChestInventory,
} from '../inventory';
import { FarmingSystem, farmingDropsForBlock } from '../farming';
import { enchantmentFlowerDrops } from '../world/enchantmentFlower';
import { ItemId, getItemDefinition, losesDurabilityWhenBreakingBlocks, shouldOpenBookOnUse, tryGetItemDefinition, writeBookInSlot } from '../items';
import { megaZombieHealthBarVisible } from '../entities/megaZombie';
import {
  eventChestBarLabel,
  eventChestBarProgress,
  eventChestBarVisible,
  type EventChestBarSnapshot,
} from '../../shared/eventChestBar';
import { restoreBucketInventory } from '../items/bucketInteraction';
import { PlayerController, syncCreativeFlightAllowed } from '../player';
import {
  bowSpawnFromAim,
  formatLocalAimHud,
  localInteractionAim,
  lookFromDirection,
  viewDirectionFromLook,
  type LocalAim,
} from '../player/localAim';
import {
  DEFAULT_PLAYER_APPEARANCE,
  appearancesEqual,
  createPlayerAppearance,
  toNetworkAppearance,
  type PlayerAppearance,
} from '../player/appearance/PlayerAppearance';
import { PlayerSkinSelectorSession } from '../player/appearance/PlayerSkinSelector';
import { STAGE1_MONETIZATION, commitSelectedSkinAppearance, resolveSkinActionState } from '../player/appearance/skinActionState';
import { PlayerSkinRegistry } from '../rendering/player/PlayerSkin';
import { PlayerAppearancePreview, PREVIEW_DRAG_RADIANS_PER_PIXEL } from '../rendering/player/PlayerAppearancePreview';
import { RedstoneSystem, type SerializedRedstoneState } from '../redstone';
import { FirstPersonRenderer, type FirstPersonFrameState } from '../rendering/FirstPersonRenderer';
import { ItemVisualFactory } from '../rendering/ItemVisualFactory';
import { ItemIconRenderer } from '../rendering/ItemIconRenderer';
import { applyImmediateRenderLook } from '../rendering/cameraLook';
import { HurtFeedback, isPeriodicDamageSource } from '../rendering/hurtFeedback';
import { ArrowVisualFactory } from '../rendering/ArrowVisualFactory';
import { updateSharedFireAnimation } from '../rendering/fireTexture';
import { TextureAtlas } from '../rendering/TextureAtlas';
import { WorldRenderer } from '../rendering/WorldRenderer';
import { HologramRenderer } from '../rendering/HologramRenderer';
import { ClaimBoundaryRenderer } from '../rendering/ClaimBoundaryRenderer';
import { WorldBorderRenderer } from '../rendering/WorldBorderRenderer';
import { ChunkGridOverlay } from '../rendering/ChunkGridOverlay';
import { setWorldLightDebug } from '../rendering/worldLighting';
import { PlayerSkinGeometryCache } from '../rendering/player/PlayerSkinGeometry';
import { PlayerVisual } from '../rendering/player/PlayerVisual';
import { applySeatVisualRoot, seatedLocalPlayerVisualOrigin } from '../rendering/player/seatVisual';
import {
  PlayerArmorGeometryCache,
  PlayerArmorMaterialCache,
} from '../rendering/player/PlayerArmorVisual';
import {
  THIRD_PERSON_CAMERA_DISTANCE,
  availableThirdPersonDistance,
  nextCameraPerspective,
  effectiveCameraPerspective,
  smoothThirdPersonDistance,
  worldCameraCollisionSource,
  type CameraCollisionSource,
  type CameraPerspective,
} from '../rendering/player/ThirdPersonCamera';
import {
  EMOTE_CAMERA_ENTER_DISTANCE,
  EMOTE_CAMERA_LIFT,
  EMOTE_CAMERA_RETURN_SECONDS,
} from '../rendering/player/emotePose';
import type { EmoteId } from '../../shared/emotes';
import {
  categoryColor,
  chebyshev,
  chunkKey as inspectChunkKey,
  emptyJobFrameCounters,
  lightingIsActive,
  openReadyWantedWaitMs,
  parseChunkKey,
  pushSlowSnapshot,
  readyWantedToMeshSampleMs,
  shouldWarnReadyMeshWait,
  syncWantedPeriod,
  toggleInspectFreeze,
  wantedToVisibleSampleMs,
  type ChunkDebugCategory,
  type InspectFreeze,
  type JobFrameCounters,
  type SlowChunkSnapshot,
} from '../debug/chunkStreamingInspector';
import {
  captureStreamingSnapshot,
  collectStreamingQueues,
  formatStreamingHud,
  inspectStreamingChunk,
  maybeSlowSnapshot,
} from '../debug/chunkStreamingRuntime';
import { EmitterCensusScanner, formatEmitterCensus, formatLightOwner } from '../debug/emitterCensus';
import { ChunkStreamingTrace } from '../debug/chunkStreamingTrace';
import { LongTaskMonitor } from '../debug/longTaskMonitor';
import { PageVisibilityProbe } from '../debug/pageVisibilityProbe';
import { isQuietWorldQueryEnabled, quietWorldRenderDistance } from '../debug/quietWorld';
import { IdbWorldStore } from '../save/IdbWorldStore';
import { WORLD_SCHEMA_VERSION, type DimensionPocket, type GameMode, type SerializedServerWorld, type SerializedWorldState, type WorldSummary } from '../save/types';
import { SurvivalSystem, getArmorPoints, type DamageResult, type DamageSource } from '../survival';
import { GameUI, type PauseActions } from '../ui/GameUI';
import { configuredMaxChannelUrl } from '../ui/maxChannelUrl';
import type { ServerSubscriptionBonusMessage } from '../../shared/protocol';
import {
  SUBSCRIPTION_BONUS_TIMEOUT_MS,
  SubscriptionBonusClientSession,
} from './subscriptionBonusClient';
import {
  loadClientSettings,
  saveClientSettings,
  type ClientSettings,
} from '../ui/clientSettings';
import { CONTAINER_STRINGS } from '../ui/containerStrings';
import { potionHudEntries } from '../ui/effectHud';
import { LIGHT_FLOOD_ADD_EMITTER, LIGHT_FLOOD_REGION, disposeWorldLighting, lightFrameStats, lightingFloodOwner } from '../world/LightEngine';
import { processDeferredLighting } from '../world/LightingAdapter';
import { stoneCapY } from '../world/Generator';
import { estimateWorldSpawn } from '../world/spawn';
import { gameplayMayMutateBlock, isPlayerCenterInsidePlayableWorld, relocateStandingPoseInsidePlayableWorld } from '../world/worldBorder';
import { VoxelWorld, furnaceRecordsFromLit, type VoxelHit } from '../world/World';
import {
  ANARCHY_WORLD_ID,
  createAnarchySummary,
  createCanonicalAnarchyServerWorld,
  isFiniteSpawn,
  resolveAnarchyStartup,
} from '../world/import';
import {
  AnarchyClient,
  RemotePlayerView,
  ServerStatusSession,
  checkingServerStatuses,
  clientUrlForServer,
  endpointLabel,
  isLocalServerName,
  runOnlineConnectAttempt,
  selectedLocalServer,
  yandexCredentialEndpointTrusted,
} from '../net';
import type { LocalServerName } from '../../shared/config';
import { CLIENT_OUTDATED_MESSAGE, PROTOCOL_VERSION, SIMULATION_REVISION, currentBuildId } from '../../shared/compatibility';
import { shouldHoldMovementCommand } from '../../shared/playerCommand';
import { yandexLinkResultApplies } from '../net/yandexLinkCorrelation';
import {
  YandexConnectChoices,
  planAfterCharacterChoice,
  yandexSyncNotice,
  type YandexConnectPlan,
} from '../net/yandexConnectIntent';
import { BuyerNpcView } from '../net/BuyerNpcView';
import { pickBuyerInteractTarget, type BuyerRayHit } from '../net/buyerInteract';
import { loadPlayerNickname, savePlayerNickname } from '../net/playerNickname';
import { loadPlayerAppearance, savePlayerAppearance } from '../net/playerAppearance';
import {
  captureBlockBreakAbort,
  captureBlockBreakFinish,
  captureBlockBreakStart,
  captureBlockUse,
  captureAttack,
  captureBowRelease,
  captureEntityUse,
  composeOnlineBreakFinish,
  resolveBowReleaseCommandSeq,
  selectBowRenderTick,
} from '../net/actionIntent';
import type { BowReleaseBoundaryMode } from '../net/actionIntent';
import {
  actionMessageFromBreakAbort,
  actionMessageFromBreakFinish,
  actionMessageFromBreakStart,
  attackMessageFromAttack,
  bowReleaseMessage,
  entityUseMessage,
  interactMessageFromUse,
} from '../net/onlineActionMessages';
import {
  applyAuthoritativeVoxelToMiningGate,
  applyBreakActionResult,
  breakFinishHoldReason,
  formatBreakGateDiag,
  formatMiningLifecycle,
  inputMiningField,
  isInFlightBreakReject,
  miningBlockKey,
  noteBreakAbortSent,
  noteBreakFinishSent,
  noteBreakStartSent,
  noteMiningReleased,
  noteResendBreakStart,
  resetOnlineMiningGate,
  resolveOnlineMiningTick,
  shouldHoldServerMining,
  shouldSendBreakAbort,
  shouldSkipMiningTickForRemote,
  shouldResendBreakStartAfterFinishReject,
} from '../net/onlineMining';
import { angularError, type BlockTargetIntent } from '../../shared/playerActions';
import { IDLE_PLAYER_PRESENTATION, presentationHurtSeq } from '../../shared/playerPresentation';
import {
  applyAuthoritativeContainerSlots,
  applyFurnaceSync,
  parseNetworkItemStack,
  parseNetworkItemStacks,
  shouldOpenOnlineContainer,
} from '../net/onlineContainerSync';
import { transmitInventoryIntent } from '../net/inventoryIntent';
import {
  shouldAcceptSnapshot,
  splitPlayerSnapshots,
} from '../net/authoritativeMotion';
import {
  createPredictionBuffer,
  formatPredictionDebug,
  inspectPredictedPlayer,
  predictedMoveFromInput,
  predictLocalMove,
  rebasePredictedPlayerAfterMovementEpoch,
  reconcilePredictedPlayer,
  resetPredictionBuffer,
  seedPredictionCheckpoint,
  coalesceLocalSnapshot,
  overwriteLatestSlot,
  type PredictionBuffer,
  type ReconcileResult,
} from '../net/localPlayerPrediction';
import {
  evaluateHiddenTabResume,
  hiddenTabPacketSample,
  resyncLocalPlayerAfterHiddenTab,
} from '../net/hiddenTabMotion';
import { motionProbe, isBowDiagQueryEnabled } from '../net/localMotionDiagnostics';
import { sampleAabbBlocks, resetFirstCorrectionDump } from '../net/correctionDiagnostics';
import {
  blockOverlapsPlayerVolume,
  captureMotionFull,
  chunkOverlapsPlayerColumn,
  diffMotionFull,
  localNetTrace,
  logMotionFieldMutations,
  logNamedMutation,
  traceLocalPlayerMutation,
} from '../net/localPlayerNetTrace';
import {
  isDevRuntime,
  resolvePredIsolation,
  type PredIsolationFlags,
  type PredIsolationMode,
} from '../net/predIsolation';
import {
  PvpDiagnosticsCollector,
  copyPvpDiagnosticsJson,
  downloadPvpDiagnosticsJson,
  installPvpDiagWindowHandle,
  isPvpDiagQueryEnabled,
  isPvpDiagVerboseQueryEnabled,
} from '../net/pvpDiagnostics';
import type { CombatStaleReason } from '../../shared/playerActions';
import {
  applyEntitySnapshots,
  applyInterpolatedEntityVisuals,
  applyNetworkEntityEvents,
} from '../net/applyEntitySnapshots';
import { EntityInterpolationBuffer } from '../net/entitySnapshotInterpolation';
import { formatRemoteInterpHud, isRemoteDiagQueryEnabled } from '../net/remoteInterpDiagnostics';
import { stepVisualBowUseTicks } from '../input/gameplayKeys';
import {
  planOnlineRespawnInputRestore,
  recordAliveSnapshotTick,
  shouldIgnoreStaleDeadSnapshot,
  shouldRestoreGameplayAfterRespawn,
} from './onlineRespawn';
import { shouldProcessOnlineWorldVisuals, shouldRunClientWorldSimulation } from './onlineSimulation';
import {
  lifecycleAfterWorldSessionEnter,
  shouldHandleOnlineClientEvent,
} from './onlineSession';
import { RemotePresenceCache, seedRemotePresence } from '../net/remotePresence';
import {
  applesForBrokenLeaves,
  clearDoorBlocks,
  daylightFactor,
  dropScatterVelocity,
  dropScatterOrigin,
  formatGameplayKernelTrace,
  isLeafBlock,
  performUseHeld,
  movementDuringItemUse,
  resolveHologramUseTarget,
  rollBrokenBlockDrops,
  systemRandomFn,
  tickGameplayKernel,
  type UseSimulationContext,
} from '../gameplay';
import { isUseTargetBlock } from '../world/blockInteraction';
import { bedExitPosition, bedRestCameraPosition, bedRestPosition, clearBedBlocks, isBedRestValid, resolveBedRest, type BedRestState } from '../world/bed';
import { fillBucketWithMilk } from '../items/bucketInteraction';
import { FireworkManager, fireworkFlight } from '../entities/FireworkManager';
import { FireworkVisuals } from '../rendering/FireworkVisuals';
import { DUEL_BURST_LIFE_SCALE, DUEL_BURST_PARTICLE_SIZE, DUEL_BURST_VELOCITY_SCALE } from '../../shared/duels';
import { applyDuelStartLook } from '../net/duelStartLook';
import { TotemParticles } from '../rendering/TotemParticles';
import { CombatHitParticles } from '../rendering/CombatHitParticles';
import { NetherAshParticles } from '../rendering/NetherAshParticles';
import { applyNetworkBlockChanges, applyNetworkChunkMetadata, URGENT_MUTATION_MESH_BUDGET_MS, URGENT_MUTATION_MESH_LIMIT } from '../world/networkBlockUpdates';
import { shouldClearLocalFoodUseFromSnapshot } from '../net/onlineConsumableUse';
import { noteHotbarSelect, resolveHotbarSelection, type PendingHotbarSelect } from '../net/hotbarSelection';
import {
  appearanceForRemoteSpawn,
  bufferPendingAppearance,
  takePendingAppearance,
} from '../net/remoteAppearance';
import type { ClientInventoryActionMessage, ContainerKind, NetworkBuyerNpc, NetworkHologram, RemotePlayerInfo, ServerDimensionMessage, ServerMessage, ServerPlayerStateMessage, ServerWelcomeMessage } from '../../shared/protocol';
import { CHAT_NO_CLAN_HINT, CHAT_TOO_LONG_ERROR, retainedChatDraft, type ChatChannel, type ChatMessageStyle } from '../../shared/chat';
import { CHAT_COOLDOWN_MESSAGE, clientPvpDeadline } from '../../shared/playerRules';
import { sanitizePlayerNameStyle, type PlayerNameStyle } from '../../shared/donationRanks';
import { adaptiveJobBudgetMs, countInitialAreaProgress, initialAreaReady, lightContextReady, lightingHaloRadius, missingChunkCoords } from '../world/worldJobs';
import {
  collectReadyMeshJobs,
  discardObsoletePendingMesh,
  lightingUnlockNeighborKeys,
  pendingMeshInRadius,
  planMeshFrame,
  queueChunksMissingMesh,
} from '../world/streamingScheduler';
import { blockCollisionBoxes, rayAabbDistance } from '../world/collision';
import { playerHitboxAabbAt, raycastRemotePlayers } from '../player/playerHitbox';
import {
  defaultSlabType,
} from '../world/blockGeometry';
import { ExplosionQueue } from '../world/ExplosionQueue';
import { getTntProfile } from '../world/tnt';
import { YandexGamesService } from '../yandex/YandexGamesService';
import { showFullscreenAdv, showRewardedVideo } from '../yandex/ads';
import { InterstitialScheduler } from '../yandex/interstitialScheduler';
import { RewardedSession, rewardedSkinStillBound } from '../yandex/rewardedSession';
import {
  AD_CALLBACK_TIMEOUT_MS,
  AFK_AFTER_MS,
  REWARDED_TOOL_ACCEPT_WAIT_MS,
  REWARDED_TOOL_CLAIM_TTL_MS,
  REWARDED_TOOL_CLAIM_WAIT_MS,
  REWARDED_TOOL_RECOVERY_ATTEMPTS,
} from '../../shared/playerLifecycle';
import { displayNameFor } from '../i18n/displayNames';
import { RewardedToolOfferClient } from '../yandex/rewardedToolOfferClient';
import { rewardedToolOfferHudHtml, rewardedToolOfferModel } from '../ui/rewardedToolOfferHud';
import { PlayingIntervalClock } from '../yandex/interstitialScheduler';
import { captureReferralLaunch } from '../yandex/referralIntent';

export interface GameSession {
  summary: WorldSummary;
  dimension: 'overworld' | 'nether';
  world: VoxelWorld;
  worldRenderer: WorldRenderer;
  player: PlayerController;
  playerVisual: PlayerVisual;
  cameraCollision: CameraCollisionSource;
  survival: SurvivalSystem;
  combat: CombatSystem;
  inventory: Inventory;
  portalChest: PortalChestInventory;
  /** Slots of another player opened by /invsee. Not a world chest. */
  viewedInventory: { slots: Array<ItemStack | null> };
  drops: DroppedItemManager;
  falling: FallingBlockManager;
  mobs: MobManager;
  arrows: PlayerArrowManager;
  fireworks: FireworkManager;
  fireworkVisuals: FireworkVisuals;
  totemParticles: TotemParticles;
  combatParticles: CombatHitParticles;
  minecarts: MinecartManager;
  entityHost: ThreeEntityHost;
  ridingCartId?: string;
  restingBed?: BedRestState;
  redstone: RedstoneSystem;
  farming: FarmingSystem;
  activePressurePlates: Set<string>;
  selectedSlot: number;
  target?: VoxelHit;
  miningTarget?: string;
  miningProgress: number;
  foodUseTicks: number;
  bowUseTicks: number;
  playTicks: number;
  lastAutosaveTick: number;
  /** Leaves broken toward the next apple. Authoritative singleplayer counter. */
  leafBreaksTowardApple: number;
  serverWorld?: SerializedServerWorld;
  online?: OnlineAnarchySession;
  /** The dimension the player is not standing in. Its voxel world stays alive. */
  parked?: ParkedDimension;
}

interface SpatialSave {
  droppedItems?: unknown[];
  mobs?: unknown[];
  minecarts?: unknown[];
  fallingBlocks?: unknown[];
  redstone?: unknown;
}

interface ParkedDimension {
  dimension: 'overworld' | 'nether';
  world: VoxelWorld;
  mobs: SerializedMob[];
  drops: SerializedDroppedItem[];
  falling: SerializedFallingBlock[];
  minecarts: SerializedMinecart[];
  redstone?: SerializedRedstoneState;
}

export interface OnlineAnarchySession {
  client: AnarchyClient;
  population?: number;
  playerId: string;
  remotes: Map<string, RemotePlayerView>;
  presence: RemotePresenceCache;
  buyers: Map<string, BuyerNpcView>;
  interpolator: EntityInterpolationBuffer;
  inputSeq: number;
  /** Last authoritative movement epoch. A change snaps prediction. */
  movementEpoch: number;
  /** Last applied health.hurtSeq. Welcome supplies the baseline so the first hit is heard. */
  victimHurtSeq?: number;
  serverBuildId?: string;
  simulationRevision?: number;
  /** Previous tick's jump level, so queue relief sees only a new press. */
  jumpWasDown?: boolean;
  /** Latest server queue depth from the player snapshot, for DEV F3. */
  serverQueueDepth?: number;
  serverPendingMelee?: number;
  serverQueueOverload?: number;
  serverQueueCompacted?: number;
  /** Wire state of the last input packet actually handed to AnarchyClient. */
  lastSentInputSeq: number;
  lastSentMeleeSlot?: number;
  lastSentUse: boolean;
  actionSeq: number;
  pendingHotbar?: PendingHotbarSelect;
  pendingAppearances: Map<string, PlayerAppearance>;
  localFoodUse?: { itemId: string; selectedSlot: number; commandSeq: number; actionSeq: number };
  prediction: PredictionBuffer;
  urgentMeshKeys: Set<string>;
  lastViewKey?: string;
  lastStateTick: number;
  /** Last server inventory generation. Clicks send this; they do not invent the next one. */
  inventoryRevision: number;
  /** Set while a chest, furnace, or portal chest snapshot is open. */
  containerRevision?: number;
  lastAliveTick?: number;
  pendingBlockAction?: { kind: 'break' | 'place'; x: number; y: number; z: number };
  rejectedBlockKey?: string;
      lastBlockDiag?: {
        actionSeq: number;
        commandSeq: number;
        target?: string;
        face?: string;
        blockId?: number;
        result?: string;
        gate?: string;
      };
  lastBowDiag?: {
    actionSeq: number;
    commandSeq: number;
    clientYaw: number;
    clientPitch: number;
    serverYaw?: number;
    serverPitch?: number;
    pressCaptured?: boolean;
    drawStarted?: boolean;
    releaseCaptured?: boolean;
    sent?: boolean;
    result?: string;
    spawned?: boolean;
    requestedRenderTick?: number;
    validatedRenderTick?: number;
    receivedServerTick?: number;
    boundaryServerTick?: number;
    pendingTicks?: number;
    receiveRewindTicks?: number;
    catchUpTicks?: number;
    authoritativeDrawTicks?: number;
    charge?: number;
    rejectReason?: string;
    boundaryEyeX?: number;
    boundaryEyeY?: number;
    boundaryEyeZ?: number;
    lastSentInputSeq?: number;
    lastSentUse?: boolean;
    chosenReleaseCommandSeq?: number;
    releaseBoundaryMode?: BowReleaseBoundaryMode;
  };
  lastCombatDiag?: {
    actionSeq: number;
    commandSeq: number;
    result: string;
    staleReason?: CombatStaleReason;
    targetId?: string;
    requestedRenderTick?: number;
    resolvedRenderTick?: number;
    rewindTicks?: number;
    distance?: number;
    receivedServerTick?: number;
    pendingTicks?: number;
  };
  lastEntityUseDiag?: {
    actionSeq: number;
    commandSeq: number;
    result: string;
    targetId?: string;
    requestedRenderTick?: number;
    receivedServerTick?: number;
    resolvedRenderTick?: number;
    rewindTicks?: number;
    pendingTicks?: number;
  };
  miningLocked?: boolean;
  /**
   * True after every `block_break_start` until that start is acked.
   * Finish must not go out while this is set — server `miningProgress` is still 0.
   */
  miningStartUnacked?: boolean;
  /**
   * Server lock exists at progress 0; wait for auto-break instead of the
   * stuck-finish timeout (catch-up can expire that timeout first).
   */
  awaitingAutoBreak?: boolean;
  /** True between finish-sent and mouse-up / ack; mouse-up must clear so the next LMB can start. */
  clientWaitFinish?: boolean;
  finishWaitTicks?: number;
  /** Captured break_start target + commandSeq; finish must not retarget. */
  miningIntent?: BlockTargetIntent & { commandSeq: number };
  /** `x,y,z` of a finish already sent; wait for the server break before aborting. */
  miningFinishKey?: string;
  /** DEV `?predNoNet=1` / `?predNoSend=1`: skip local movement `input` send. */
  ignoreNetworkSend?: boolean;
  /** DEV `?predNoNet=1` / `?predNoState=1`: skip local `player_state` apply/reconcile. */
  ignoreNetworkState?: boolean;
  isolationMode?: PredIsolationMode;
  isolation?: PredIsolationFlags;
  /** Join-baselined own hurtSeq so local third-person can flash like remotes. */
  ownHurtSeq?: number;
  /**
   * Latest local `player_state` waiting for the next 20 TPS tick. Applying
   * inside the WebSocket callback mutates pose between render samples.
   */
  pendingLocalSnapshot?: {
    message: ServerPlayerStateMessage;
    local: ServerPlayerStateMessage['players'][number];
  };
  /** Next local snapshot apply is a hidden-tab resume snap, not a correction. */
  forceHiddenTabResync?: boolean;
  /** True when both send and local state are isolated (`predNoNet`). */
  ignoreNetworkMotion?: boolean;
}

type RuntimeSettings = ClientSettings;

const isCoarsePointer = isCoarsePointerMedia;

export function pickAim(session: GameSession, aim: LocalAim) {
  const origin = aim.origin;
  const direction = aim.direction;
  const block = session.world.raycast(origin, direction, PLAYER_REACH);
  const cartHit = session.minecarts.raycast(origin, direction, PLAYER_REACH, session.ridingCartId);
  const mobTarget = session.mobs.raycastRendered(origin, direction, Math.min(3, PLAYER_REACH));
  const remoteHit = session.online
    ? raycastRemotePlayers(session.online.remotes, origin, direction, Math.min(3, PLAYER_REACH))
    : undefined;
  const remoteCloser = Boolean(
    remoteHit
    && (!mobTarget || remoteHit.distance <= mobTarget.distance)
    && (!cartHit || remoteHit.distance <= cartHit.distance)
    && (!block || remoteHit.distance < block.distance)
  );
  const attack = resolvePlayerAttackTarget(block, cartHit, mobTarget, session.ridingCartId);
  return { block, remoteCloser, remoteHit, attack, mobTarget };
}

export class Game {
  declare private stopFrameWatch?: () => void;
  declare private crowdBench?: import('../dev/CrowdBench').CrowdBench;
  private polishQaDispose?: () => void;
  private audioDebug?: HTMLPreElement;
  private audioDebugTimer?: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly ui: GameUI;
  private readonly unbindInterfaceResize: () => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly remoteFrustum = new THREE.Frustum();
  private readonly remoteProjection = new THREE.Matrix4();
  private readonly camera = new THREE.PerspectiveCamera(85, 1, 0.05, 650);
  private readonly lifecycle = new GameLifecycleManager();
  private readonly audio = new AudioManager();
  private readonly worldStore = new IdbWorldStore();
  private readonly yandex = new YandexGamesService();
  private readonly interstitial = new InterstitialScheduler();
  private readonly playingClock = new PlayingIntervalClock();
  private adOpen = false;
  private rewardedSession?: RewardedSession;
  private readonly rewardedToolOffer = new RewardedToolOfferClient();
  private rewardedToolAcceptWait?: { requestId: string; resolve: (ok: boolean) => void };
  private rewardedToolClaimWait?: { requestId: string; resolve: (ok: boolean) => void };
  private rewardedToolClaimDeadline = 0;
  private rewardedToolClaimRetryAt = 0;
  private interstitialHoldUntil = 0;
  private localLastActivityAt = Date.now();
  private serverAfk = false;
  private localPvpDeadlineMs: number | null = null;
  private yandexBusy = false;
  private yandexOp = 0;
  private linkWaitOp = 0;
  private linkRequestId = '';
  private yandexPanelOp = 0;
  private onlineConnectBusy = false;
  private connectGeneration = 0;
  private pendingOnlineClient?: AnarchyClient;
  private stopYandexAccount?: () => void;
  private readonly yandexChoices = new YandexConnectChoices();
  private readonly onlineStatus = new ServerStatusSession();
  private readonly input: InputManager;
  private readonly ambient = new THREE.HemisphereLight(0xb7d7f2, 0x1a1612, 0.38);
  private readonly sunlight = new THREE.DirectionalLight(0xffe2b3, 1.55);
  private readonly sun = createSunMesh();
  private readonly moon = createMoonMesh();
  private readonly interpolatedPlayerPosition = new THREE.Vector3();
  private readonly localRender = new LocalPlayerRenderState();
  private readonly cameraPivot = new THREE.Vector3();
  private readonly cameraTravelDirection = new THREE.Vector3();
  private readonly frontCameraLook = { yaw: 0, pitch: 0 };
  private readonly localAimOrigin = new Vec3();
  private readonly localAimDirection = new Vec3();
  private lastLocalAim: LocalAim | undefined;
  private readonly currentSkyColor = new THREE.Color(0x7fb6d5);
  private readonly sky = new SkyDome();
  private readonly clouds = new CloudLayer();
  private readonly netherSmoke = new NetherSmokeLayer();
  private readonly portalMotes = new NetherPortalParticles();
  private portalAnchors: PortalAnchor[] = [];
  private portalScan = 0;
  private skyCloudTime = 0;
  private readonly touchAimOrigin = new Vec3();
  private readonly touchAimDirection = new Vec3();
  private readonly touchVisualOrigin = new Vec3();
  private readonly touchVisualDirection = new Vec3();
  private readonly touchNdc = new THREE.Vector3();
  private readonly touchUnprojected = new THREE.Vector3();
  private readonly firstPersonFrameState: FirstPersonFrameState = {
    visible: false,
    movementSpeed: 0,
    onGround: false,
    sprinting: false,
    mining: false,
    foodUseProgress: 0,
    bowCharge: 0,
    onFire: false,
    invisible: false,
    potionActive: false,
  };
  private atlas?: TextureAtlas;
  private itemVisuals?: ItemVisualFactory;
  private itemIcons?: ItemIconRenderer;
  private arrowVisuals?: ArrowVisualFactory;
  private firstPerson?: FirstPersonRenderer;
  private readonly playerSkins = new PlayerSkinRegistry();
  private readonly playerSkinGeometries = new PlayerSkinGeometryCache();
  private readonly playerArmorMaterials = new PlayerArmorMaterialCache();
  private readonly playerArmorGeometries = new PlayerArmorGeometryCache();
  private playerAppearance: PlayerAppearance = loadPlayerAppearance();
  private characterPreview?: PlayerAppearancePreview;
  private skinSelector?: PlayerSkinSelectorSession;
  private cameraPerspective: CameraPerspective = 'firstPerson';
  private thirdPersonCameraDistance = THIRD_PERSON_CAMERA_DISTANCE;
  private readonly emotes = new EmoteSession();
  private readonly emoteReturnFrom = new THREE.Vector3();
  private emoteReturnSeconds = 0;
  private renderDeltaSeconds = 0;
  private session?: GameSession;
  private readonly explosionQueue = new ExplosionQueue();
  private readonly simRandom = systemRandomFn;
  private readonly miningSound = createMiningSoundState();
  private readonly footsteps = createFootstepState();
  private readonly explosionSounds = createExplosionLog();
  private openChestKey?: string;
  private lastConsumedArrow: string | undefined;
  private minecartDismountHeld = false;
  private settings: RuntimeSettings = loadClientSettings(undefined, isCoarsePointer());
  private accumulator = 0;
  private previousTime = performance.now();
  private frameHandle = 0;
  private fps = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private readonly frameTimings = new RollingTimingWindow(600);
  private readonly tickTimings = new RollingTimingWindow(200);
  private lastChunkGenerationJobs = 0;
  private lastChunkMeshJobs = 0;
  private debugVisible = false;
  private debugNextTick = 0;
  private cachedDebugText = '';
  private readonly debugTickOrder: boolean;
  private readonly kernelTrace: string[] = [];
  private screenBeforeSettings: 'main' | 'pause' = 'main';
  private readonly subscriptionBonus = new SubscriptionBonusClientSession();
  private subscriptionBonusTimer: ReturnType<typeof setTimeout> | undefined;
  private subscriptionBonusWaitTimer: ReturnType<typeof setInterval> | undefined;
  private subscriptionBonusWaitRefreshSent = false;
  private lastSavePromise: Promise<void> = Promise.resolve();
  private deathShown = false;
  private localPortalStartedAt?: number;
  private meshStallFrames = 0;
  private netherAsh!: NetherAshParticles;
  private onlineRespawnPending = false;
  private readonly chat = new ChatLog();
  private holograms?: HologramRenderer;
  private clanBanners: readonly import('../../shared/protocol').NetworkClanBanner[] = [];
  private serverTimeOffsetMs = 0;
  private eventChestBar: EventChestBarSnapshot | null = null;
  /** Last online chat line, restored if the server rejects it for the rate limit. */
  private pendingChatDraft = '';
  private announcementAbort?: AbortController;
  private announcementClearWait?: {
    boardId: string;
    resolve: (result: { ok: boolean; message: string }) => void;
  };
  private claimBoundaries?: ClaimBoundaryRenderer;
  private worldBorderRenderer?: WorldBorderRenderer;
  private readonly hurt = new HurtFeedback();
  private readonly profiler = new DevProfiler(isPerfQueryEnabled());
  private readonly emitterCensus = new EmitterCensusScanner();
  private readonly longTasks = new LongTaskMonitor();
  private readonly perfScenario = readPerfScenario();
  private worldLoad?: {
    centerX: number;
    centerZ: number;
    radius: number;
    generateRadius: number;
    phase: WorldLoadPhase;
    generateTotal: number;
    generated: number;
    lit: number;
    meshed: number;
    error?: string;
    warmedUp: boolean;
    snapSpawn: boolean;
  };
  private lastLoadPercent = 0;
  private lastEntityUpdateMs = 0;
  private lastGenerateMs = 0;
  private lastLightMs = 0;
  private lastMeshMs = 0;
  private readonly chunkGrid = new ChunkGridOverlay();
  private chunkGridVisible = isChunkOverlayQueryEnabled();
  private lightDebugMode = 0;
  private jobFrame: JobFrameCounters = emptyJobFrameCounters();
  private readonly streamingTrace = new ChunkStreamingTrace();
  private inspectFreeze: InspectFreeze | null = null;
  private inspectorHud = '';
  private lastInspectorAt = 0;
  private overlayRevision = 0;
  private overlayCategories = new Map<string, ChunkDebugCategory>();
  private slowSnapshots: SlowChunkSnapshot[] = [];
  private readonly slowArmed = new Set<string>();
  private lastMeshActiveKey: string | null = null;
  private lastFrontTarget: { cx: number; cz: number } | null = null;
  private genWithoutMeshStreak = 0;
  private lastStreamChunkX = Number.NaN;
  private lastStreamChunkZ = Number.NaN;
  private readonly simParts = { player: 0, mobs: 0, world: 0, combat: 0, entities: 0, other: 0 };
  private lastSimParts = { player: 0, mobs: 0, world: 0, combat: 0, entities: 0, other: 0, ticks: 0 };
  private lastRenderAlpha = 0;
  private lastOnlineUsing = false;
  private previousLifecycle: LifecycleState = 'LOADING';
  private readonly visibilityProbe = new PageVisibilityProbe();
  private readonly bowDiag = isBowDiagQueryEnabled();
  private readonly pvpDiag = new PvpDiagnosticsCollector({
    enabled: isPvpDiagQueryEnabled(),
    verbose: isPvpDiagVerboseQueryEnabled(),
  });
  private readonly meleeClicks = new MeleeClicks(this.pvpDiag);
  private readonly attackFeedback = new AttackFeedbackTracker();
  private meleeFrame = 0;
  private offlineVisualSwingsConsumed = 0;
  private readonly litToMeshWaits = new RollingTimingWindow(64);
  private readonly requestToVisibleWaits = new RollingTimingWindow(64);
  private readonly generatedToVisibleWaits = new RollingTimingWindow(64);
  private readonly meshDurations = new RollingTimingWindow(64);
  private readonly wantedToVisibleWaits = new RollingTimingWindow(64);
  private readonly readyWantedToMeshWaits = new RollingTimingWindow(64);
  private lastReadyMeshWaitWarn: { cx: number; cz: number; waitMs: number; atMs: number } | null = null;
  private lastInspectMeshWanted = new Set<string>();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.canvas.tabIndex = 0;
    this.debugTickOrder = typeof location !== 'undefined'
      && new URLSearchParams(location.search).get('debugTick') === '1';
    this.ui = new GameUI(uiRoot);
    this.ui.setMenuButtonSound(() => {
      this.audio.play('ui.click', { audibleWhilePaused: true });
    });
    this.unbindInterfaceResize = this.ui.bindInterfaceResize();
    this.ui.adoptClientSettings(this.settings);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !isCoarsePointer(), powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Two render passes share one frame; reset once so F3 counts world + viewmodel.
    this.renderer.info.autoReset = false;
    this.scene.onBeforeRender = (_renderer, _scene, camera) => this.session?.entityHost.batches.begin(camera);
    this.scene.onAfterRender = () => this.session?.entityHost.batches.end();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, isCoarsePointer() ? 1.4 : 2));
    this.scene.background = this.currentSkyColor;
    this.sun.renderOrder = CELESTIAL_RENDER_ORDER;
    this.moon.renderOrder = CELESTIAL_RENDER_ORDER;
    this.scene.add(this.sky.object);
    this.scene.add(this.clouds.object);
    this.scene.add(this.netherSmoke.object);
    this.netherAsh = new NetherAshParticles();
    this.scene.add(this.netherAsh.group);
    this.scene.add(this.portalMotes.group);
    this.sky.update(skySample(6_000), 0, sunDirection(6_000));
    this.scene.fog = new THREE.Fog(0x7fb6d5, 1, 2);
    applyDistanceFog(this.scene.fog, this.settings.renderDistance);
    this.ambient.intensity = 0.22;
    this.sunlight.intensity = 1.35;
    const menuSun = sunlightPosition(sunDirection(6_000));
    this.sunlight.position.set(menuSun.x, menuSun.y, menuSun.z);
    this.sunlight.target.position.set(0, 0, 0);
    this.scene.add(this.ambient, this.sunlight, this.sun, this.moon);
    this.scene.add(this.chunkGrid.group);
    this.chunkGrid.setVisible(this.chunkGridVisible);

    this.input = new InputManager(this.canvas, {
      onTouchLayoutChange: (touch) => this.ui.setTouchControls(touch),
      onReleaseActions: () => {
        this.meleeClicks.clear();
        this.offlineVisualSwingsConsumed = 0;
      },
      onAttackPress: (source, look) => {
        const session = this.session;
        if (!session?.online) return;
        this.meleeClicks.press(source, look, session.selectedSlot, this.selectedStack()?.itemId, performance.now());
      },
      canCapture: () => this.lifecycle.state === 'PLAYING' && !this.ui.isBlockingOverlay(),
      toggleInventory: () => this.toggleInventory(),
      togglePause: () => this.togglePause(),
      openChat: (prefix) => this.openChat(prefix),
      dropItem: () => this.dropSelectedItem(),
      selectHotbar: (index) => this.selectHotbar(index),
      cyclePerspective: () => this.cycleCameraPerspective(),
      toggleMenu: () => this.toggleGameMenu(),
      onPointerLockAcquired: () => {
        this.lifecycle.resumePlayingIfVisible();
        this.lifecycle.endOnlineRespawnRestore();
        this.ui.hidePointerLockFallback();
      },
      onPointerLockReleased: (reason) => this.handlePointerUnlock(reason),
      onPointerLockRequestFailed: () => {
        this.lifecycle.endOnlineRespawnRestore();
        this.showPointerLockFallbackIfNeeded();
      },
      isChatOpen: () => this.ui.isChatOpen(),
      onEmoteKey: (phase) => this.onEmoteKey(phase),
      classifyWorldTouch: (clientX, clientY, phase) => this.classifyWorldTouch(clientX, clientY, phase),
      aimAtClientPoint: (clientX, clientY) => this.aimAtClientPoint(clientX, clientY),
    });
    this.applyRuntimeSettings(this.settings);
    this.lifecycle.setBlurContext(() => ({
      pointerLocked: this.input.isPointerLocked(),
      pointerLockRequestPending: this.input.isLockRequestPending(),
    }));
    this.ui.onHotbarSelect = (index) => this.selectHotbar(index);
    this.ui.onChatSubmit = (line) => this.submitChat(line);
    this.ui.onChatCancel = () => this.closeChatAndResumeLook();
    this.ui.onHudPause = () => this.togglePause();
    this.ui.onHudChat = () => this.openChat();
    this.ui.onHudMenu = () => this.toggleGameMenu();
    this.ui.onEmoteOpen = () => this.beginEmoteWheel();
    this.ui.onEmotePoint = (dx, dy) => {
      const selected = this.emotes.point(dx, dy, this.ui.emoteWheelRadius());
      this.ui.setEmoteWheelSelection(selected);
      this.ui.placeEmoteCursor(this.emotes.pointer.x, this.emotes.pointer.y);
    };
    this.ui.onEmoteCommit = () => this.releaseEmoteWheel();
    this.ui.onEmoteAbort = () => {
      if (this.emotes.phaseName !== 'wheel') return;
      this.emotes.point(0, 0, Math.max(1, this.ui.emoteWheelRadius()));
      this.releaseEmoteWheel();
    };
    this.canvas.addEventListener('click', () => {
      if (this.ui.isBlockingOverlay()) return;
      this.lifecycle.resumePlayingIfVisible();
      this.canvas.focus({ preventScroll: true });
    });
    this.bindLifecycle();
    this.bindWindowEvents();
    installPvpDiagWindowHandle(this.pvpDiag);
    if (isDevRuntime()) this.longTasks.start();
  }

  async initialize(): Promise<void> {
    this.ui.showLoading('Загружаем текстуры и сохранения…');
    this.resize();
    this.frameHandle = requestAnimationFrame((time) => this.frame(time));
    if (import.meta.env.DEV || import.meta.env.MODE === 'crowd-dev') {
      this.stopFrameWatch = watchGameFrames(() => this.frameHandle, () => this.lifecycle.state);
    }
    await Promise.all([
      this.worldStore.initialize().catch((error) => console.warn('IndexedDB unavailable, saves remain in memory.', error)),
      this.yandex.initialize(
        () => this.pauseForPlatform(),
        () => this.resumeFromPlatform(),
      ).then(() => {
        captureReferralLaunch(this.yandex.referralPayload(), this.yandex.referralAppId());
        this.stopYandexAccount ??= this.yandex.onAccountSelection((phase) => {
          this.invalidateYandexFlow();
          if (phase === 'closed') void this.afterYandexAccountClosed();
        });
      }),
      TextureAtlas.create(Math.min(
        this.renderer.capabilities.getMaxAnisotropy(),
        isCoarsePointer() ? 4 : 8,
      )).then((atlas) => { this.atlas = atlas; }),
      this.audio.preload(),
    ]);
    this.audio.setVolume(this.settings.volume);
    this.mountAudioDebug();
    this.itemVisuals = new ItemVisualFactory({ atlas: this.atlas });
    await this.itemVisuals.preload();
    this.itemIcons = new ItemIconRenderer(this.renderer, this.itemVisuals);
    this.itemIcons.bake();
    this.ui.setItemIconResolver((itemId) => this.itemIcons!.url(itemId));
    this.arrowVisuals = new ArrowVisualFactory();
    this.firstPerson = new FirstPersonRenderer(this.itemVisuals, {
      skinRegistry: this.playerSkins,
      skinGeometries: this.playerSkinGeometries,
      appearance: this.playerAppearance,
      onSwing: () => this.session?.playerVisual?.swing(),
    });
    this.resize();
    this.showMainMenu();
    await this.yandex.loadingReady();
  }

  get currentPlayerAppearance(): PlayerAppearance {
    return this.playerAppearance;
  }

  get currentCameraPerspective(): CameraPerspective {
    return this.cameraPerspective;
  }

  /** Runtime seam for the character UI and server appearance messages. */
  setPlayerAppearance(appearance: PlayerAppearance): void {
    const next = createPlayerAppearance(appearance);
    const changed = !appearancesEqual(this.playerAppearance, next);
    this.playerAppearance = next;
    this.firstPerson?.setAppearance(this.playerAppearance);
    this.session?.playerVisual?.setAppearance(this.playerAppearance);
    this.characterPreview?.setAppearance(this.playerAppearance);
    if (!changed) return;
    savePlayerAppearance(this.playerAppearance);
    this.session?.online?.client.send({
      type: 'appearance',
      ...toNetworkAppearance(this.playerAppearance),
    });
  }

  setCameraPerspective(perspective: CameraPerspective): void {
    this.cameraPerspective = perspective;
    this.thirdPersonCameraDistance = THIRD_PERSON_CAMERA_DISTANCE;
  }

  dispose(): void {
    if (import.meta.env.DEV || import.meta.env.MODE === 'crowd-dev') this.stopFrameWatch?.();
    cancelAnimationFrame(this.frameHandle);
    this.unbindInterfaceResize();
    this.input.dispose();
    this.disposeAudioDebug();
    this.disposeSession();
    this.firstPerson?.dispose();
    this.disposeCharacterPreview();
    this.playerSkinGeometries.dispose();
    this.playerSkins.dispose();
    this.playerArmorMaterials.dispose();
    this.playerArmorGeometries.dispose();
    this.itemVisuals?.dispose();
    this.itemIcons?.dispose();
    this.arrowVisuals?.dispose();
    this.atlas?.dispose();
    this.renderer.dispose();
    this.netherAsh?.dispose();
    this.netherSmoke.dispose();
    this.portalMotes.dispose();
    this.worldStore.close();
    this.stopYandexAccount?.();
    this.stopYandexAccount = undefined;
    this.yandex.dispose();
    this.profiler.dispose();
    this.longTasks.dispose();
  }

  private showMainMenu(): void {
    this.lifecycle.setState('MENU');
    this.disposeCharacterPreview();
    this.skinSelector = undefined;
    this.ui.showMainMenu({
      singleplayer: () => void this.showWorldList(),
      online: () => void this.showOnlineServerList(),
      settings: () => {
        this.screenBeforeSettings = 'main';
        this.showSettings();
      },
      selectSkin: () => this.showSkinSelector(),
      onCharacterCanvas: (canvas) => this.attachCharacterPreview(canvas),
    });
  }

  private showSkinSelector(): void {
    this.disposeCharacterPreview();
    this.skinSelector = new PlayerSkinSelectorSession(this.playerAppearance);
    this.ui.showSkinSelector(this.skinSelector.preview, {
      equippedSkinId: this.skinSelector.committed.skinId,
      preview: (skinId) => {
        const next = this.skinSelector?.selectSkin(skinId);
        if (!next) return;
        this.characterPreview?.setAppearance(next);
      },
      rotatePreview: (deltaPixels) => {
        this.characterPreview?.rotateYaw(deltaPixels * PREVIEW_DRAG_RADIANS_PER_PIXEL);
      },
      setPreviewRotationActive: (active) => {
        this.characterPreview?.setAutoRotatePaused(active);
      },
      confirm: () => {
        const session = this.skinSelector;
        if (!session) return;
        const selected = session.preview;
        const action = resolveSkinActionState({
          selectedSkinId: selected.skinId,
          equippedSkinId: session.committed.skinId,
          monetizationAvailability: STAGE1_MONETIZATION,
        });
        if (action.kind === 'watch_rewarded') {
          void this.watchRewardedSkin(selected.skinId);
          return;
        }
        const next = session.confirm();
        this.skinSelector = undefined;
        if (next) {
          const committed = commitSelectedSkinAppearance(
            next,
            session.committed.skinId,
            undefined,
            STAGE1_MONETIZATION,
          );
          if (committed) this.setPlayerAppearance(committed);
        }
        this.showMainMenu();
      },
      cancel: () => {
        this.skinSelector?.cancel();
        this.skinSelector = undefined;
        this.showMainMenu();
      },
      onPreviewCanvas: (canvas) => this.attachCharacterPreview(canvas, this.skinSelector?.preview),
    });
  }

  private attachCharacterPreview(canvas: HTMLCanvasElement, appearance = this.playerAppearance): void {
    this.disposeCharacterPreview();
    if (!this.itemVisuals) return;
    this.characterPreview = new PlayerAppearancePreview({
      canvas,
      skins: this.playerSkins,
      geometries: this.playerSkinGeometries,
      items: this.itemVisuals,
      appearance,
      armorResources: {
        materials: this.playerArmorMaterials,
        geometries: this.playerArmorGeometries,
      },
    });
  }

  private disposeCharacterPreview(): void {
    this.characterPreview?.dispose();
    this.characterPreview = undefined;
  }

  private showOnlineServerList(selectedId?: string, nicknameDraft?: string): void {
    this.disposeCharacterPreview();
    const selected = selectedId && isLocalServerName(selectedId) ? selectedId : selectedLocalServer();
    this.ui.showOnlineServers({
      back: () => {
        this.onlineStatus.cancel();
        this.showMainMenu();
      },
      connect: (id) => void this.connectOnlineServer(id),
      retry: () => {
        if (this.ui.isOnlineStatusPending()) return;
        this.ui.applyOnlineServerStatuses(checkingServerStatuses());
        void this.pullOnlineStatuses();
      },
      saveNickname: (raw) => {
        const result = savePlayerNickname(raw);
        if (result.ok) this.ui.toast('Ник сохранён. Он будет использован при подключении к серверу.');
        return result;
      },
      yandexLogin: (id) => void this.loginWithYandex(id),
    }, checkingServerStatuses(), selected, nicknameDraft ?? loadPlayerNickname());
    void this.pullOnlineStatuses();
    void this.refreshYandexPanel();
  }

  private async pullOnlineStatuses(): Promise<void> {
    const statuses = await this.onlineStatus.load();
    if (!statuses || !this.ui.isShowingOnlineServers()) return;
    this.ui.applyOnlineServerStatuses(statuses);
  }

  private beginYandex(): number | undefined {
    if (this.yandexBusy) return undefined;
    this.yandexBusy = true;
    this.yandexOp += 1;
    this.ui.setYandexBusy(true);
    return this.yandexOp;
  }

  private yandexStill(op: number): boolean {
    return this.yandexBusy && this.yandexOp === op;
  }

  private endYandex(op: number, message?: string): void {
    if (this.yandexOp !== op) return;
    this.yandexBusy = false;
    this.linkRequestId = '';
    this.ui.setYandexBusy(false);
    if (message) this.ui.setYandexStatus(message);
  }

  private async loginWithYandex(id: string): Promise<void> {
    if (!isLocalServerName(id) || this.onlineConnectBusy) return;
    const op = this.beginYandex();
    if (op === undefined) return;
    const url = clientUrlForServer(id);
    if (!url || !yandexCredentialEndpointTrusted(url, id)) {
      this.endYandex(op, 'Вход через Яндекс доступен только на официальном сервере.');
      return;
    }
    this.ui.setYandexStatus('Запрос подтверждения Яндекса…');
    const signed = await this.yandex.explicitAuthorizedProof();
    if (!this.yandexStill(op)) return;
    if (!signed.ok) {
      const message = signed.reason === 'anonymous' || signed.reason === 'cancelled'
        ? 'Вход отменён. Персонаж не изменён.'
        : signed.reason === 'stale'
          ? 'Подтверждение Яндекса устарело. Перезагрузите игру, чтобы обновить Яндекс ID.'
          : yandexProofMessage(signed.reason);
      this.endYandex(op, message);
      return;
    }
    this.endYandex(op);
    await this.connectOnlineServer(id, { kind: 'yandex', proof: signed.proof, confirmOtherCharacter: false });
  }

  private async refreshYandexPanel(): Promise<void> {
    const op = ++this.yandexPanelOp;
    if (!this.ui.isShowingOnlineServers()) return;
    this.ui.setYandexPanel('pending');
    await this.yandex.waitUntilReady(3000);
    if (op !== this.yandexPanelOp || !this.ui.isShowingOnlineServers()) return;
    if (!this.yandex.sdkAvailable()) {
      this.ui.setYandexPanel('unavailable');
      return;
    }
    const signed = await this.yandex.silentAuthorizedProof();
    if (op !== this.yandexPanelOp || !this.ui.isShowingOnlineServers()) return;
    if (signed.ok) {
      this.ui.setYandexPanel('authorized');
      return;
    }
    if (signed.reason === 'stale') {
      this.ui.setYandexPanel('error', 'Подтверждение Яндекса устарело. Перезагрузите игру, чтобы обновить Яндекс ID.');
      return;
    }
    if (signed.reason === 'anonymous') this.ui.setYandexPanel('anonymous');
    else if (signed.reason === 'unavailable' || signed.reason === 'cancelled') this.ui.setYandexPanel('unavailable');
    else this.ui.setYandexPanel('error', yandexProofMessage(signed.reason));
  }

  private invalidateYandexFlow(): void {
    this.connectGeneration += 1;
    this.yandexPanelOp += 1;
    this.pendingOnlineClient?.disconnect();
    this.pendingOnlineClient = undefined;
    this.yandexOp += 1;
    this.yandexBusy = false;
    this.onlineConnectBusy = false;
    this.yandexChoices.clear();
    this.ui.setYandexBusy(false);
    this.ui.setConnectBusy(false);
  }

  private async afterYandexAccountClosed(): Promise<void> {
    void this.yandex.silentAuthorizedProof();
    if (this.session?.online) {
      const leave = await this.ui.confirmYandexAccountChanged();
      if (leave && this.session) await this.saveAndQuit();
      return;
    }
    if (this.ui.isShowingOnlineServers()) await this.refreshYandexPanel();
  }

  private async connectOnlineServer(id: string, requested?: YandexConnectPlan): Promise<void> {
    if (!isLocalServerName(id) || this.onlineConnectBusy) return;
    this.onlineConnectBusy = true;
    this.ui.setConnectBusy(true);
    const generation = this.connectGeneration;
    try {
      const chosen = this.yandexChoices.resolve(id, requested);
      let intent = chosen;
      if (!intent) {
        await this.yandex.waitUntilReady(3000);
        if (generation !== this.connectGeneration) return;
        if (this.yandex.sdkAvailable()) {
          const signed = await this.yandex.silentAuthorizedProof();
          if (generation !== this.connectGeneration) return;
          if (signed.ok) intent = { kind: 'yandex', proof: signed.proof, confirmOtherCharacter: false };
          else if (signed.reason === 'stale') {
            this.ui.setYandexStatus('Подтверждение Яндекса устарело. Перезагрузите игру, чтобы обновить Яндекс ID.');
            return;
          }
        }
      }
      if (generation !== this.connectGeneration) return;
      await this.openOnlineConnection(id, generation, intent);
    } finally {
      if (generation === this.connectGeneration) {
        this.onlineConnectBusy = false;
        this.ui.setConnectBusy(false);
      }
    }
  }

  private async openOnlineConnection(
    id: LocalServerName,
    generation: number,
    yandex?: YandexConnectPlan,
  ): Promise<void> {
    const url = clientUrlForServer(id);
    if (!url || generation !== this.connectGeneration) return;
    const nicknameDraft = this.ui.onlineNicknameDraft();
    this.onlineStatus.cancel();
    this.ui.showLoading('Подключение к серверу…', 12, endpointLabel(url));
    const client = new AnarchyClient();
    this.pendingOnlineClient = client;
    const yandexResume = yandex?.kind === 'yandex'
      ? { proof: yandex.proof, confirmOtherCharacter: yandex.confirmOtherCharacter, mode: 'yandex_auto' as const }
      : undefined;
    try {
      const welcome = await client.connect(url, loadPlayerNickname(), this.playerAppearance, {
        targetServer: id,
        ...(yandexResume ? { yandexResume } : {}),
      });
      if (generation !== this.connectGeneration || this.pendingOnlineClient !== client) {
        client.disconnect();
        return;
      }
      this.pendingOnlineClient = undefined;
      this.toastGuestIdentity(client);
      this.noteYandexWelcome(welcome);
      await this.startOnlineAnarchy(client, welcome);
    } catch (error) {
      if (this.pendingOnlineClient === client) this.pendingOnlineClient = undefined;
      const code = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: string }).code ?? '')
        : '';
      if (code === 'cancelled' || generation !== this.connectGeneration) return;
      if (code === 'client_outdated') {
        this.ui.showLoading(CLIENT_OUTDATED_MESSAGE, 100);
        this.ui.toast(CLIENT_OUTDATED_MESSAGE, 8000);
        await this.showOnlineServerList(id, nicknameDraft);
        return;
      }
      client.disconnect();
      if (code === 'yandex_character_conflict' && yandex?.kind === 'yandex' && !yandex.confirmOtherCharacter) {
        const choice = await this.ui.chooseSavedCharacter();
        if (generation !== this.connectGeneration) return;
        const plan = planAfterCharacterChoice(choice, yandex.proof);
        if (plan.kind === 'guest') this.yandexChoices.stayGuest(id);
        else this.yandexChoices.chooseYandex(id);
        await this.openOnlineConnection(id, generation, plan);
        return;
      }
      if (
        yandex?.kind === 'yandex'
        && !yandex.confirmOtherCharacter
        && (code === 'proof_invalid' || code === 'proof_expired' || code === 'db_unavailable' || code === 'auth_disabled')
      ) {
        if (code === 'proof_expired') this.yandex.retireProof(yandex.proof);
        const playGuest = await this.ui.offerContinueAsGuest();
        if (generation !== this.connectGeneration) return;
        if (!playGuest) {
          await this.showOnlineServerList(id, nicknameDraft);
          this.ui.setYandexStatus(error instanceof Error ? error.message : 'Не удалось подтвердить Яндекс ID.');
          return;
        }
        this.yandexChoices.stayGuest(id);
        await this.openOnlineConnection(id, generation, { kind: 'guest' });
        return;
      }
      if (code === 'unknown_guest' || code === 'world_changed') {
        this.ui.toast(error instanceof Error ? error.message : 'Сохранённый персонаж не подключён.');
        const startNew = typeof window !== 'undefined' && typeof window.confirm === 'function'
          && window.confirm('Начать отдельного гостя в этом мире? Прежний ключ останется в браузере и сам не сотрётся.');
        const offer = client.freshGuestOffer;
        if (startNew && offer) {
          try {
            const welcome = await client.connect(url, loadPlayerNickname(), this.playerAppearance, {
              targetServer: id,
              freshConsent: offer,
            });
            this.toastGuestIdentity(client);
            await this.startOnlineAnarchy(client, welcome);
            return;
          } catch (retryError) {
            this.ui.toast(retryError instanceof Error ? retryError.message : 'Новый гость не создан');
          }
        } else if (startNew) {
          this.ui.toast('Новый гость не создан');
        }
        await this.showOnlineServerList();
        return;
      }
      if (code === 'storage_unavailable') {
        this.ui.toast(error instanceof Error ? error.message : 'Браузер не прочитал сохранённую личность.');
        const ephemeral = typeof window !== 'undefined' && typeof window.confirm === 'function'
          && window.confirm('Продолжить без сохранения? После закрытия браузера этот персонаж может не вернуться. Запись в браузере не будет стёрта.');
        if (ephemeral) {
          try {
            const welcome = await client.connect(url, loadPlayerNickname(), this.playerAppearance, {
              targetServer: id,
              allowEphemeral: true,
            });
            this.ui.toast('Сессия без сохранения. После закрытия браузера персонаж может не вернуться.');
            await this.startOnlineAnarchy(client, welcome);
            return;
          } catch {
            this.ui.toast('Временный вход не начат');
          }
        }
        await this.showOnlineServerList();
        return;
      }
      if (code === 'storage_corrupt' || code === 'storage_unsupported' || code === 'ambiguous_legacy' || code === 'status_unavailable' || code === 'status_timeout' || code === 'mode_mismatch' || code === 'world_mismatch' || code === 'consent_mismatch') {
        this.ui.toast(error instanceof Error ? error.message : 'Подключение остановлено');
        await this.showOnlineServerList();
        return;
      }
      if (code === 'proof_reused' || code === 'proof_expired' || code === 'proof_invalid' || code === 'proof_unconfirmed' || code === 'proof_not_consumed' || code === 'proof_spent' || code === 'rate_limited' || code === 'db_unavailable' || code === 'auth_disabled' || code === 'untrusted_endpoint' || code === 'yandex_not_linked') {
        await this.showOnlineServerList(id, nicknameDraft);
        this.ui.setYandexStatus(error instanceof Error ? error.message : 'Вход через Яндекс не выполнен.');
        return;
      }
      this.ui.showOnlineConnectError({
        retry: () => { void this.connectOnlineServer(id); },
        back: () => this.showOnlineServerList(id, nicknameDraft),
      });
    }
  }

  private noteYandexWelcome(welcome: ServerWelcomeMessage): void {
    const text = yandexSyncNotice(welcome.yandexSync);
    if (text) this.ui.toast(text);
  }

  private toastGuestIdentity(client: AnarchyClient): void {
    if (client.identityWarning === 'storage') {
      this.ui.toast('Ключ не записался в браузер. После закрытия вкладки персонаж может не вернуться. Прежние ключи не стёрты.');
    }
  }

  private async startOnlineAnarchy(client: AnarchyClient, welcome: ServerWelcomeMessage): Promise<void> {
    const restoreStart = performance.now();
    const world = new VoxelWorld(welcome.seed, welcome.dimension === 'nether' ? 'nether' : 'overworld');
    world.deferredLighting = true;
    world.restore({
      timeOfDay: welcome.timeOfDay,
      modifications: welcome.modifications,
      chests: {},
      furnaces: furnaceRecordsFromLit(welcome.furnacesLit),
      blockStates: welcome.blockStates,
    });
    const restoreMs = performance.now() - restoreStart;
    const modChunks = Object.keys(welcome.modifications ?? {}).length;
    const blockStateCount = Object.keys(welcome.blockStates ?? {}).length;
    if (isDevRuntime() && typeof console !== 'undefined') {
      console.info(
        `[reconnectLoad] restore=${restoreMs.toFixed(1)}ms modChunks=${modChunks} `
        + `blockStates=${blockStateCount} player=${welcome.playerId.slice(0, 8)} `
        + `fp=${welcome.you.session?.tokenFp ?? '—'} socks=${welcome.you.session?.activeSockets ?? '—'} `
        + `resume=${welcome.you.session?.resumeCount ?? '—'}`,
      );
    }
    let inventory: Inventory;
    try {
      inventory = Inventory.deserialize(welcome.inventory);
    } catch {
      inventory = new Inventory();
    }
    const summary = {
      ...createAnarchySummary(),
      seed: welcome.seed,
      mode: welcome.you.gamemode,
    };
    const remotes = new Map<string, RemotePlayerView>();
    const buyers = new Map<string, BuyerNpcView>();
    await this.startSession(summary, world, inventory, undefined, {
      spawn: [welcome.you.x, welcome.you.y, welcome.you.z],
      snapSpawn: false,
      serverWorld: createCanonicalAnarchyServerWorld(welcome.spawn),
      online: {
        client,
        playerId: welcome.playerId,
        population: welcome.online,
        remotes,
        presence: new RemotePresenceCache(),
        buyers,
        interpolator: new EntityInterpolationBuffer(),
        inputSeq: 0,
        movementEpoch: welcome.you.movementEpoch ?? 0,
        serverBuildId: welcome.buildId,
        simulationRevision: welcome.simulationRevision,
        victimHurtSeq: welcome.hurtSeq,
        lastSentInputSeq: 0,
        lastSentUse: false,
        actionSeq: 0,
        pendingAppearances: new Map(),
        prediction: createPredictionBuffer(),
        urgentMeshKeys: new Set<string>(),
        lastStateTick: -1,
        inventoryRevision: 0,
        ownHurtSeq: presentationHurtSeq(welcome.you.presentation ?? IDLE_PLAYER_PRESENTATION),
        ...(() => {
          const isolation = resolvePredIsolation();
          return {
            ignoreNetworkSend: isolation.noSend,
            ignoreNetworkState: isolation.noState,
            isolationMode: isolation.mode,
            ignoreNetworkMotion: isolation.noSend && isolation.noState,
            isolation,
          };
        })(),
      },
    });
    const session = this.session;
    if (!session?.online) return;
    this.recordLocalNetWrite('welcome', () => {
      session.player.teleport([welcome.you.x, welcome.you.y, welcome.you.z]);
      session.player.yaw = welcome.you.yaw;
      session.player.pitch = welcome.you.pitch;
    });
    this.input.yaw = welcome.you.yaw;
    this.input.pitch = welcome.you.pitch;
    this.syncLocalRenderFromPlayer();
    resetPredictionBuffer(session.online.prediction);
    seedPredictionCheckpoint(session.online.prediction, session.player.captureMovementState(), -1);
    session.online.prediction.lastAckedSeq = welcome.you.inputSeq ?? -1;
    motionProbe.reset();
    resetFirstCorrectionDump();
    this.visibilityProbe.resetSession();
    this.pvpDiag.reset(performance.now());
    this.attackFeedback.reset();
    for (const info of welcome.players) {
      this.spawnRemotePlayer(session, info);
    }
    if (welcome.you.appearance) this.setPlayerAppearance(welcome.you.appearance);
    if (typeof welcome.serverNow === 'number' && Number.isFinite(welcome.serverNow)) {
      this.serverTimeOffsetMs = welcome.serverNow - Date.now();
    }
    this.localPvpDeadlineMs = clientPvpDeadline(welcome.pvpUntil, this.serverTimeOffsetMs);
    this.ui.setPvpDeadline(this.localPvpDeadlineMs);
    this.serverAfk = welcome.you.afk === true;
    this.holograms?.dispose();
    this.holograms = new HologramRenderer(this.scene, this.camera, () => Date.now() + this.serverTimeOffsetMs);
    this.holograms.sync(welcome.holograms ?? []);
    this.syncBuyers(session, welcome.buyers ?? []);
    this.ui.setPlayerInClan(Boolean(welcome.inClan));
    this.claimBoundaries?.dispose();
    this.claimBoundaries = new ClaimBoundaryRenderer(this.scene);
    client.onMessage((message) => {
      if (!shouldHandleOnlineClientEvent(this.session?.online?.client, client)) return;
      this.handleOnlineMessage(message);
    });
    client.onDisconnect(() => {
      if (!shouldHandleOnlineClientEvent(this.session?.online?.client, client)) return;
      if (this.pvpDiag.enabled) this.pvpDiag.noteDisconnected(performance.now());
      this.ui.toast('Сервер недоступен');
      this.disposeSession();
      this.showMainMenu();
    });
  }

  private remoteVisual(appearance: PlayerAppearance): PlayerVisual {
    return new PlayerVisual(this.playerSkins, this.playerSkinGeometries, this.itemVisuals!, appearance, {
      armorResources: { materials: this.playerArmorMaterials, geometries: this.playerArmorGeometries },
    });
  }

  private spawnRemotePlayer(session: GameSession, info: RemotePlayerInfo): void {
    if (!session.online || info.id === session.online.playerId) return;
    const pending = takePendingAppearance(session.online.pendingAppearances, info.id);
    const appearance = appearanceForRemoteSpawn(info.appearance, pending);
    const existing = session.online.remotes.get(info.id);
    if (existing) {
      existing.reset({ ...info, appearance }, performance.now());
      this.applyCachedRemotePresence(session, info.id, info);
      return;
    }
    const view = new RemotePlayerView({ ...info, appearance }, {
      batches: session.entityHost.batches,
      visual: this.remoteVisual(appearance),
      world: session.world,
      onMining: (id, mining, now) => session.worldRenderer.remoteBreaking.setBreaker(id, mining, now),
      onRemove: (id) => session.worldRenderer.remoteBreaking.removeBreaker(id),
      onHurtFlash: (_id, event) => {
        if (this.pvpDiag.enabled) this.pvpDiag.noteHurtFlashAlignment(event.alignmentMs);
      },
    }, performance.now());
    session.online.remotes.set(info.id, view);
    this.scene.add(view.group);
    this.applyCachedRemotePresence(session, info.id, info);
  }

  private applyCachedRemotePresence(
    session: GameSession,
    playerId: string,
    info?: { readonly afk?: boolean; readonly connectionLost?: boolean },
  ): void {
    const online = session.online;
    if (!online) return;
    const cached = seedRemotePresence(online.presence, playerId, info);
    if (!cached) return;
    online.remotes.get(playerId)?.applyPresence(cached.afk, cached.connectionLost);
  }

  private removeRemotePlayer(session: GameSession, playerId: string): void {
    const view = session.online?.remotes.get(playerId);
    if (!view) return;
    this.scene.remove(view.group);
    view.dispose();
    session.online?.remotes.delete(playerId);
  }

  private applyOnlineAppearance(session: GameSession, playerId: string, appearance: PlayerAppearance): void {
    if (playerId === session.online?.playerId) {
      this.setPlayerAppearance(appearance);
      return;
    }
    const remote = session.online?.remotes.get(playerId);
    if (remote) {
      remote.setAppearance(appearance);
      session.online?.pendingAppearances.delete(playerId);
      return;
    }
    if (session.online) {
      bufferPendingAppearance(session.online.pendingAppearances, playerId, appearance, false);
    }
  }

  private handleOnlineMessage(message: ServerMessage): void {
    const session = this.session;
    if (!session?.online) return;
    motionProbe.noteRecv(message.type);
    switch (message.type) {
      case 'welcome':
        this.eventChestBar = null;
        return;
      case 'event_chest_bar':
        this.eventChestBar = message.bar;
        if (message.bar) this.serverTimeOffsetMs = message.bar.serverNow - Date.now();
        return;
      case 'dimension':
        this.applyDimensionSwitch(session, message);
        return;
      case 'auth_result':
        if (!yandexLinkResultApplies({
          busy: this.yandexBusy,
          op: this.yandexOp,
          waitOp: this.linkWaitOp,
          requestId: this.linkRequestId,
        }, message)) return;
        this.endYandex(this.yandexOp, yandexLinkMessage(message.status));
        return;
      case 'player_joined':
        this.spawnRemotePlayer(session, message.player);
        return;
      case 'player_left':
        session.online?.presence.delete(message.playerId);
        this.removeRemotePlayer(session, message.playerId);
        return;
      case 'player_appearance':
        this.applyOnlineAppearance(session, message.playerId, message.appearance);
        return;
      case 'player_presence': {
        if (message.playerId === session.online?.playerId) {
          this.serverAfk = message.afk;
          return;
        }
        const online = session.online;
        if (!online) return;
        const next = online.presence.remember(message.playerId, message.afk, message.connectionLost, message.tick);
        if (!next) return;
        online.remotes.get(message.playerId)?.applyPresence(next.afk, next.connectionLost);
        return;
      }
      case 'rewarded_tool_offer':
        this.serverTimeOffsetMs = message.serverNow - Date.now();
        this.rewardedToolOffer.receiveOffer(message);
        this.syncRewardedToolOfferHud();
        return;
      case 'rewarded_tool':
        this.handleRewardedToolResult(message);
        return;
      case 'subscription_bonus':
        this.handleSubscriptionBonusMessage(message);
        return;
      case 'player_state':
        this.applyOnlinePlayerState(session, message);
        return;
      case 'block_update': {
        session.worldRenderer.remoteBreaking.invalidateBlock(message.x, message.y, message.z);
        const previous = session.world.getBlock(message.x, message.y, message.z, false);
        const applied = applyNetworkBlockChanges(session.world, [{
          x: message.x,
          y: message.y,
          z: message.z,
          blockId: message.blockId,
          ...(message.state ? { state: message.state } : {}),
        }]);
        this.noteWorldNearPlayer('block_update', message.x, message.y, message.z);
        this.queueUrgentMutationMesh(session, applied.meshKeys);
        this.clearOnlineBlockPending(session, message.x, message.y, message.z);
        this.clearOnlineMiningFinish(session, message.x, message.y, message.z);
        const updateSound = soundForNetworkBlockUpdate(previous, message.blockId as BlockId);
        if (updateSound === 'break') {
          this.playBlockSound('break', previous, message.x, message.y, message.z);
        } else if (updateSound === 'place') {
          this.playBlockSound('place', message.blockId as BlockId, message.x, message.y, message.z);
        }
        return;
      }
      case 'block_batch': {
        for (const change of message.changes) {
          session.worldRenderer.remoteBreaking.invalidateBlock(change.x, change.y, change.z);
        }
        const applied = applyNetworkBlockChanges(session.world, message.changes);
        for (const change of message.changes) {
          this.noteWorldNearPlayer('block_batch', change.x, change.y, change.z);
        }
        this.queueUrgentMutationMesh(session, applied.meshKeys);
        for (const change of message.changes) {
          this.clearOnlineBlockPending(session, change.x, change.y, change.z);
          this.clearOnlineMiningFinish(session, change.x, change.y, change.z);
        }
        return;
      }
      case 'entity_snapshot':
        if (!applyEntitySnapshots(session, message.entities, {
          interpolator: session.online.interpolator,
          tick: message.tick,
          now: performance.now(),
        })) return;
        session.fireworkVisuals.sync(message.entities.filter((entity) => entity.kind === 'firework'));
        return;
      case 'entity_event':
        applyNetworkEntityEvents(session, message.events);
        return;
      case 'world_sound':
        for (const sound of message.sounds) {
          if (sound.event === 'player.death' || sound.event === 'water.loop') continue;
          if (!resolveCatalogEvent(sound.event as SoundEventId)) continue;
          this.playWorld(sound.event as SoundEventId, sound.x, sound.y, sound.z, worldSoundPlayOptions({
            ...(sound.pitch !== undefined ? { pitch: sound.pitch } : {}),
            ...(sound.volume !== undefined ? { volume: sound.volume } : {}),
          }));
        }
        return;
      case 'health': {
        const previous = {
          health: session.survival.health,
          absorption: session.survival.absorption,
          dead: session.survival.dead,
        };
        session.survival.restore({
          health: message.health,
          hunger: message.hunger,
          saturation: message.saturation,
          absorption: message.absorption,
          airTicks: message.air,
          dead: message.dead === true || message.health <= 0,
        });
        session.survival.syncNetworkFire(message.fire);
        if (session.survival.dead) this.handleDeath(session.survival.lastDamage?.source);
        if (shouldRestoreGameplayAfterRespawn(previous, {
          health: session.survival.health,
          dead: session.survival.dead,
        })) {
          this.recordLocalNetWrite('health-respawn', () => {
            this.restoreOnlinePlayingFromRespawn();
          });
          if (session.online) {
            session.online.lastAliveTick = recordAliveSnapshotTick(
              session.online.lastAliveTick,
              session.online.lastStateTick,
            );
          }
        }
        if (session.online && shouldPlayAuthoritativeHurt(session.online.victimHurtSeq, message.hurtSeq)) {
          this.hurt.trigger(performance.now(), { periodic: false });
          this.playLocal('player.hurt');
        }
        if (session.online && message.hurtSeq !== undefined && Number.isFinite(message.hurtSeq)) {
          session.online.victimHurtSeq = message.hurtSeq;
        }
        if (typeof message.pvpUntil === 'number') {
          this.localPvpDeadlineMs = clientPvpDeadline(message.pvpUntil, this.serverTimeOffsetMs);
          this.ui.setPvpDeadline(this.localPvpDeadlineMs);
        }
        this.refreshHud();
        return;
      }
      case 'effects':
        session.survival.restore({
          effects: message.effects.map((effect) => ({
            id: effect.id as 'invisibility' | 'regeneration' | 'absorption',
            amplifier: effect.amplifier,
            ticks: effect.remainingTicks,
          })),
        });
        this.refreshHud();
        return;
      case 'time':
        session.world.timeOfDay = message.timeOfDay;
        return;
      case 'command_result':
        return;
      case 'block_result':
        this.handleOnlineBlockResult(session, message);
        return;
      case 'action_result':
        this.handleOnlineActionResult(session, message);
        return;
      case 'chunk_data':
        applyNetworkChunkMetadata(session.world, message);
        motionProbe.noteChunkUpdate();
        if (session.player && chunkOverlapsPlayerColumn(session.player, message.cx, message.cz)) {
          localNetTrace.noteWorld({
            at: performance.now(),
            source: 'chunk_data',
            x: message.cx * 16,
            y: Math.floor(session.player.position.y),
            z: message.cz * 16,
            inVolume: true,
          });
          motionProbe.note('world:volume');
        }
        return;
      case 'wh_marks': {
        const marked = new Set(message.targetIds);
        for (const [id, view] of session.online.remotes) view.setWhMarked(marked.has(id));
        return;
      }
      case 'totem_activate': {
        const local = session.online?.playerId === message.playerId;
        session.totemParticles.burst(message.x, message.y, message.z, { firstPerson: local });
        if (local) this.ui.playTotemActivation();
        return;
      }
      case 'sign_data':
        session.world.setSignText(message.x, message.y, message.z,
          message.lines as [string, string, string, string], true);
        return;
      case 'sign_editor':
        this.openSignEditor(message.x, message.y, message.z, message.lines);
        return;
      case 'announcement_boards':
        session.worldRenderer.replaceAnnouncementBoards(message.boards);
        return;
      case 'announcement_board':
        if (message.removed && message.id) {
          session.worldRenderer.removeAnnouncementBoard(message.id);
          this.finishAnnouncementClear(message.id, true);
        } else if (message.board) {
          session.worldRenderer.upsertAnnouncementBoard(message.board);
          this.finishAnnouncementClear(message.board.id, message.board.image === null);
          this.ui.noteAnnouncementImage(message.board.id, this.announcementImageUrl(message.board.image));
        }
        return;
      case 'announcement_view':
        this.openAnnouncementView(session, message);
        return;
      case 'chat':
        if (message.kind === 'player') {
          if (message.playerId === session.online.playerId) this.pendingChatDraft = '';
          presentRemoteChatBubble(session.online.remotes, message, performance.now());
          if (message.channel === 'clan') this.ui.setPlayerInClan(true);
          this.pushChat('player', message.text, {
            from: message.from,
            channel: message.channel ?? 'global',
            id: message.messageId,
            nameStyle: sanitizePlayerNameStyle(message.nameStyle),
          });
        } else {
          if (message.text === CHAT_NO_CLAN_HINT) this.ui.setPlayerInClan(false);
          if (message.text === CHAT_COOLDOWN_MESSAGE) {
            const restored = retainedChatDraft(this.ui.chatDraftValue(), this.pendingChatDraft, this.ui.isChatOpen());
            if (restored !== undefined) this.ui.setChatDraft(restored);
          }
          this.pushChat(message.kind === 'error' ? 'error' : message.kind === 'command' ? 'command' : 'system', message.text, {
            channel: message.channel,
            style: message.style,
            id: message.messageId,
          });
        }
        return;
      case 'pvp_timer':
        if (typeof message.serverNow === 'number' && Number.isFinite(message.serverNow)) {
          this.serverTimeOffsetMs = message.serverNow - Date.now();
        }
        this.localPvpDeadlineMs = clientPvpDeadline(message.until, this.serverTimeOffsetMs);
        this.ui.setPvpDeadline(this.localPvpDeadlineMs);
        return;
      case 'inventory':
        try {
          session.inventory.restore(Inventory.deserialize(message.inventory).serialize());
        } catch {
          /* keep local copy until next valid snapshot */
        }
        if (message.gamemode !== session.summary.mode) {
          this.meleeClicks.clear();
          this.attackFeedback.reset();
          session.summary.mode = message.gamemode;
          this.recordLocalNetWrite('inventory-gamemode', () => {
            this.syncLocalCreativeFlight(session, message.gamemode);
          });
        } else {
          this.syncLocalCreativeFlight(session, message.gamemode);
        }
        if (message.selectedSlot !== undefined) {
          const resolved = resolveHotbarSelection(
            session.online.pendingHotbar,
            message.selectedSlot,
            session.online.prediction.lastAckedSeq,
          );
          session.selectedSlot = resolved.slot;
          session.online.pendingHotbar = resolved.pending;
          this.canvas.dataset.hotbar = String(session.selectedSlot);
        }
        if (session.online.localFoodUse) {
          const use = session.online.localFoodUse;
          if (session.selectedSlot !== use.selectedSlot
            || session.inventory.getSlot(use.selectedSlot)?.itemId !== use.itemId) {
            session.foodUseTicks = 0;
            session.online.localFoodUse = undefined;
          }
        }
        applyAuthoritativeContainerSlots(session.world, message.window, parseNetworkItemStack, session.portalChest, session.viewedInventory);
        if (typeof message.inventoryRevision === 'number') session.online.inventoryRevision = message.inventoryRevision;
        session.online.containerRevision = typeof message.containerRevision === 'number'
          ? message.containerRevision
          : undefined;
        this.ui.noteInventoryRevisions(session.online.inventoryRevision, session.online.containerRevision);
        this.ui.applyAuthoritativeCursor(
          parseNetworkItemStack(message.cursor),
          parseNetworkItemStacks(message.craftSlots),
        );
        const openKind = this.ui.openContainerKind();
        if ((openKind === 'invsee' || openKind === 'invsee-op' || openKind === 'enchanting-table')
          && message.window?.kind === 'inventory') {
          this.closeInventoryAndResumeLook();
        } else if (
          shouldOpenOnlineContainer(message.window?.kind, this.ui.isInventoryOpen())
          && message.window?.kind
          && message.window.kind !== 'inventory'
        ) {
          this.openOnlineContainer(session, message.window.kind, message.window);
        }
        this.refreshHud();
        return;
      case 'furnace_sync':
        applyFurnaceSync(session.world, message, parseNetworkItemStack);
        if (typeof message.containerRevision === 'number') {
          session.online.containerRevision = message.containerRevision;
          this.ui.noteInventoryRevisions(session.online.inventoryRevision, message.containerRevision);
        }
        if (this.ui.isInventoryOpen()) this.ui.refreshOpenInventory();
        return;
      case 'furnace_lit':
        session.world.applyFurnaceLit(message.x, message.y, message.z, message.burning);
        return;
      case 'error':
        if (message.code === 'session_taken') this.ui.toast('Сессия открыта в другой вкладке');
        else this.ui.toast(message.message);
        return;
      case 'holograms':
        this.holograms?.sync(message.holograms);
        return;
      case 'clan_banners':
        this.clanBanners = message.banners;
        this.session?.worldRenderer.syncClanBanners(message.banners);
        return;
      case 'duel_effect':
        if (message.effect === 'fight_start_burst') {
          this.session?.fireworkVisuals.spawnBurst(message.x, message.y, message.z, {
            velocityScale: DUEL_BURST_VELOCITY_SCALE,
            lifeScale: DUEL_BURST_LIFE_SCALE,
            size: DUEL_BURST_PARTICLE_SIZE,
          });
        }
        return;
      case 'player_look':
        if (message.reason === 'duel_start' || message.reason === 'duel_restore') {
          applyDuelStartLook({
            input: this.input,
            player: this.session?.player,
            clearCachedAim: () => { this.lastLocalAim = undefined; },
          }, message.yaw, message.pitch);
        }
        return;
      case 'buyers':
        if (this.session) this.syncBuyers(this.session, message.buyers);
        return;
      case 'buyer':
        this.openBuyerHouse(message);
        return;
      case 'hologram_editor':
        this.openHologramEditor(message.hologram);
        return;
      case 'auction':
        this.openAuctionHouse(message);
        return;
      case 'clan':
        this.openClanHouse(message);
        return;
      case 'menu':
        this.openGameMenuHouse(message);
        return;
      case 'direct_message':
        this.ui.applyDirectMessage(message);
        return;
      case 'trade':
        this.openTradeHouse(message);
        return;
      case 'claim_boundary':
        this.claimBoundaries?.show(message);
        return;
      case 'pong':
        if (this.pvpDiag.enabled && typeof message.t === 'number' && Number.isFinite(message.t)) {
          this.pvpDiag.noteRtt(performance.now() - message.t);
        }
        if (typeof message.serverNow === 'number' && Number.isFinite(message.serverNow)) {
          this.serverTimeOffsetMs = message.serverNow - Date.now();
        }
        return;
      case 'status':
        session.online.population = message.online;
        return;
      default:
        return;
    }
  }

  private openOnlineContainer(
    session: GameSession,
    kind: Exclude<ContainerKind, 'inventory'>,
    window: { readonly x?: number; readonly y?: number; readonly z?: number; readonly slots?: unknown },
  ): void {
    const x = window.x ?? 0;
    const y = window.y ?? 0;
    const z = window.z ?? 0;
    applyAuthoritativeContainerSlots(session.world, { kind, ...window }, parseNetworkItemStack, session.portalChest, session.viewedInventory);
    const detached = kind === 'invsee' || kind === 'invsee-op' || (kind === 'portal-chest' && window.x === undefined);
    const worldBlock = session.world.getBlock(x, y, z);
    const block = kind === 'chest'
      ? (worldBlock === BlockId.EventChest ? BlockId.EventChest : BlockId.Chest)
      : kind === 'portal-chest' ? BlockId.PortalChest
        : kind === 'furnace' ? BlockId.Furnace
          : kind === 'enchanting-table' ? BlockId.EnchantingTable
            : BlockId.CraftingTable;
    this.openBlockInventory(kind, {
      x, y, z,
      block,
      normal: new Vec3(0, 1, 0),
      distance: 0,
      point: new Vec3(x + 0.5, y + 0.5, z + 0.5),
    }, detached);
  }

  private applyDimensionSwitch(session: GameSession, message: ServerDimensionMessage): void {
    const atlas = this.atlas;
    const online = session.online;
    if (!atlas || !online) return;
    this.claimBoundaries?.clear();
    session.dimension = message.dimension;
    this.scene.remove(session.worldRenderer.group);
    session.worldRenderer.dispose();
    const world = new VoxelWorld(message.seed, message.dimension);
    world.deferredLighting = true;
    world.restore({
      timeOfDay: message.timeOfDay,
      modifications: message.modifications,
      chests: {},
      furnaces: furnaceRecordsFromLit(message.furnacesLit),
      blockStates: message.blockStates,
    });
    const worldRenderer = new WorldRenderer(world, atlas, (x, y, z) => world.getBlockState(x, y, z));
    worldRenderer.syncClanBanners(this.clanBanners);
    this.scene.add(worldRenderer.group);
    session.world = world;
    session.worldRenderer = worldRenderer;
    session.cameraCollision = worldCameraCollisionSource(world);
    this.bindSessionWorld(session, world);
    this.clearDimensionEntities(session);
    for (const id of [...online.remotes.keys()]) this.removeRemotePlayer(session, id);
    online.interpolator = new EntityInterpolationBuffer();
    online.lastViewKey = '';
    session.player.teleport([message.x, message.y, message.z]);
    session.player.yaw = message.yaw;
    session.player.pitch = message.pitch;
    this.input.yaw = message.yaw;
    this.input.pitch = message.pitch;
    this.syncLocalRenderFromPlayer();
    online.pendingLocalSnapshot = undefined;
    online.movementEpoch = message.movementEpoch;
    this.attackFeedback.reset();
    session.combatParticles?.clear();
    resetPredictionBuffer(online.prediction);
    seedPredictionCheckpoint(online.prediction, session.player.captureMovementState(), -1);
    this.ui.setPortalCountdown(null);
    console.info(
      `[dimension] online ${message.dimension} kind=${world.kind} mods=${Object.keys(message.modifications).length}`
      + ` at ${message.x.toFixed(1)},${message.y.toFixed(1)},${message.z.toFixed(1)} epoch=${message.movementEpoch}`,
    );
  }

  /** Every world-bound manager follows the active VoxelWorld in one step. */
  private bindSessionWorld(session: GameSession, world: VoxelWorld): void {
    session.mobs.bindWorld(world);
    session.mobs.setSpawnProfile(world.kind === 'nether' ? 'nether' : undefined);
    session.drops.bindWorld(world);
    session.falling.bindWorld(world);
    session.minecarts.bindWorld(world);
    session.arrows.bindWorld(world);
    session.fireworks.bindWorld(world);
    session.farming.bindWorld(world);
    session.redstone.bindWorld(world);
  }

  private clearDimensionEntities(session: GameSession): void {
    session.ridingCartId = undefined;
    session.restingBed = undefined;
    session.miningProgress = 0;
    session.miningTarget = undefined;
    session.mobs.clear();
    session.drops.clear();
    session.falling.clear();
    session.minecarts.clear();
    session.arrows.clear();
    session.fireworks.clear();
    session.redstone.clear();
    session.activePressurePlates.clear();
  }

  private applyOnlinePlayerState(session: GameSession, message: ServerPlayerStateMessage): void {
    const online = session.online;
    if (!online) return;
    motionProbe.noteSnapshotInbound();
    motionProbe.inboundTick = message.tick;
    motionProbe.lastStateTick = online.lastStateTick;
    motionProbe.noteTickClock(message);
    if (!shouldAcceptSnapshot(online.lastStateTick, message.tick)) {
      motionProbe.noteSnapshotDrop('stale');
      return;
    }
    online.lastStateTick = message.tick;
    const { local, remotes } = splitPlayerSnapshots(online.playerId, message.players);
    if (local?.session) motionProbe.session = local.session;
    this.ui.setPortalCountdown(local?.portalCountdown ?? null);
    const seen = new Set<string>();
    if (local) {
      this.serverAfk = local.afk === true;
      motionProbe.notePlayerState(local.inputSeq);
      const recvAt = performance.now();
      this.noteLocalSnapshotTiming(local, recvAt);
      this.visibilityProbe.noteSnapshot(local, recvAt, {
        physicsTicks: message.physicsTicks,
        history: this.predictedHistoryPose(online, local.inputSeq),
      });
      const localFoodUse = online.localFoodUse;
      if (localFoodUse && shouldClearLocalFoodUseFromSnapshot({
        actionBoundaryCommandSeq: localFoodUse.commandSeq,
        snapshotInputSeq: local.inputSeq,
        authoritativeFoodUseProgress: local.presentation?.foodUseProgress,
      })) {
        session.foodUseTicks = 0;
        online.localFoodUse = undefined;
      }
      const flags = online.isolation ?? resolvePredIsolation();
      if (flags.observe) {
        motionProbe.note('skip:observe');
        this.observeLocalPlayerSnapshot(session, message, local);
      } else if (online.ignoreNetworkState) {
        motionProbe.note('skip:local-state');
      } else {
        const queued = overwriteLatestSlot(online.pendingLocalSnapshot, {
          message, local: coalesceLocalSnapshot(online.prediction, online.pendingLocalSnapshot?.local, local),
        });
        if (queued.overwritten) motionProbe.notePendingOverwrite();
        online.pendingLocalSnapshot = queued.value;
      }
    } else {
      motionProbe.noteSnapshotDrop('no-local');
    }
    if (message.holdRemotes) return;
    for (const snap of remotes) {
      seen.add(snap.id);
      let remote = online.remotes.get(snap.id);
      if (!remote) {
        this.spawnRemotePlayer(session, snap);
        remote = online.remotes.get(snap.id);
      }
      remote?.applySnapshot(snap, performance.now(), message.tick);
      const presence = online.presence.rememberSnapshot(snap.id, snap, message.tick);
      if (presence) remote?.applyPresence(presence.afk, presence.connectionLost);
    }
    for (const id of [...online.remotes.keys()]) {
      if (!seen.has(id)) this.removeRemotePlayer(session, id);
    }
  }

  private predictedHistoryPose(
    online: OnlineAnarchySession,
    seq: number | undefined,
  ): { x: number; y: number; z: number } | null {
    if (seq === undefined || !Number.isFinite(seq)) return null;
    const entry = online.prediction.entries.find((item) => item.seq === seq);
    if (!entry) return null;
    return { x: entry.state.x, y: entry.state.y, z: entry.state.z };
  }

  private visibilityContext(): {
    predSeq: number;
    ackSeq: number;
    pending: number;
    accumulator: number;
    alpha: number;
  } {
    const online = this.session?.online;
    return {
      predSeq: online?.inputSeq ?? 0,
      ackSeq: online?.prediction.lastAckedSeq ?? -1,
      pending: online?.prediction.entries.length ?? 0,
      accumulator: this.accumulator,
      alpha: this.lastRenderAlpha,
    };
  }

  private handleVisibilityLifecycle(previous: LifecycleState, next: LifecycleState): void {
    const now = performance.now();
    const decision = evaluateHiddenTabResume({
      previousLifecycle: previous,
      nextLifecycle: next,
      online: Boolean(this.session?.online),
    });
    if (next === 'BACKGROUND' && previous !== 'BACKGROUND') {
      this.visibilityProbe.notifyHidden(now, this.visibilityContext());
      if (decision.sendIdleOnHide && this.session?.online) this.sendOnlineIdle(this.session);
      this.debugNextTick = 0;
      if (this.session) this.refreshHud();
    }
    if (previous === 'BACKGROUND' && next !== 'BACKGROUND') {
      if (decision.resetClockOnResume) {
        this.previousTime = now;
        this.accumulator = 0;
      }
      this.visibilityProbe.notifyVisible(now, this.visibilityContext());
      if (decision.forceAuthoritativeResync && this.session?.online && !this.session.online.ignoreNetworkState) {
        this.session.online.forceHiddenTabResync = true;
        this.flushPendingLocalSnapshot(this.session);
      }
      this.debugNextTick = 0;
      if (this.session) this.refreshHud();
    }
  }

  /**
   * `?predStateObserve=1`: parse and inspect the local snapshot, mutate nothing.
   */
  private observeLocalPlayerSnapshot(
    session: GameSession,
    message: ServerPlayerStateMessage,
    local: ServerPlayerStateMessage['players'][number],
  ): void {
    const online = session.online;
    if (!online) return;
    const before = captureMotionFull(session.player);
    const inspect = inspectPredictedPlayer(online.prediction, local, session.player, {
      world: session.world,
      physicsTicks: message.physicsTicks ?? 1,
      serverTick: message.tick,
    });
    const after = captureMotionFull(session.player);
    const changed = diffMotionFull(before, after);
    if (isDevRuntime() && typeof console !== 'undefined') {
      console.info('[predStateObserve]', {
        tick: message.tick,
        inputSeq: local.inputSeq,
        predictedSeq: online.inputSeq,
        kind: inspect.kind,
        reject: inspect.rejectReason,
        soft: inspect.softReject,
        error: inspect.error,
        historySeq: inspect.historySeq,
        mutated: changed,
      });
      if (changed.length > 0) {
        logMotionFieldMutations({
          source: 'player_state:observe',
          before,
          after,
          inputSeq: local.inputSeq,
          predictedSeq: online.inputSeq,
        });
      }
    }
  }

  private flushPendingLocalSnapshot(session: GameSession): void {
    const online = session.online;
    const pending = online?.pendingLocalSnapshot;
    if (!online || !pending) return;
    online.pendingLocalSnapshot = undefined;
    this.applyLocalPlayerSnapshot(session, pending.message, pending.local);
    motionProbe.pendingSnapshotOverwrites = 0;
  }

  /**
   * Local `player_state` apply. A matching localhost snapshot (checkpoint +
   * simTicks of the latest input state equals the authoritative pose) must not
   * write movement, look, render, or camera. Health/hunger restore only when
   * the value actually changes.
   */
  private applyLocalPlayerSnapshot(
    session: GameSession,
    message: ServerPlayerStateMessage,
    local: ServerPlayerStateMessage['players'][number],
  ): void {
    const online = session.online;
    if (!online) return;
    this.applyOwnPresentation(session, local.presentation);
    const flags = online.isolation ?? resolvePredIsolation();
    const player = session.player;
    const before = captureMotionFull(player);
    const camBefore = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
    const renderBefore = {
      prev: { x: this.localRender.previous.x, y: this.localRender.previous.y, z: this.localRender.previous.z },
      curr: { x: this.localRender.current.x, y: this.localRender.current.y, z: this.localRender.current.z },
    };
    const sessionBefore = {
      ridingCartId: session.ridingCartId,
      gamemode: session.summary.mode,
      creativeFlightAllowed: player.creativeFlightAllowed,
      health: session.survival.health,
      hunger: session.survival.hunger,
      dead: session.survival.dead,
    };
    const px = Math.floor(player.position.x);
    const py = Math.floor(player.position.y);
    const pz = Math.floor(player.position.z);
    const yaw = player.yaw;
    motionProbe.sampleWorldHint = () => {
      const cx = floorDiv(Math.floor(player.position.x), CHUNK_SIZE);
      const cz = floorDiv(Math.floor(player.position.z), CHUNK_SIZE);
      const loadedKey = chunkKey(cx, cz);
      return {
        feetBlock: getBlockDefinition(session.world.getBlock(px, py, pz, false)).name,
        belowBlock: getBlockDefinition(session.world.getBlock(px, py - 1, pz, false)).name,
        aheadBlock: getBlockDefinition(session.world.getBlock(
          px - Math.round(Math.sin(yaw)),
          py,
          pz - Math.round(Math.cos(yaw)),
          false,
        )).name,
        aabbBlocks: sampleAabbBlocks(
          (x, y, z) => ({ name: getBlockDefinition(session.world.getBlock(x, y, z, false)).name }),
          player.position.x,
          player.position.y,
          player.position.z,
          PLAYER_WIDTH,
          player.height,
        ),
        chunkKey: loadedKey,
        chunkLoaded: session.world.chunks.has(loadedKey),
        mutationMarks: session.world.mutationMarks,
        visibility: typeof document !== 'undefined' ? document.visibilityState : '—',
      };
    };

    if (flags.skipGamemode) {
      motionProbe.note('skip:gamemode');
      this.syncLocalCreativeFlight(session);
    } else {
      if (local.gamemode !== session.summary.mode) {
        this.meleeClicks.clear();
        this.attackFeedback.reset();
        logNamedMutation({
          source: 'player_state:gamemode',
          field: 'gamemode',
          oldValue: session.summary.mode,
          newValue: local.gamemode,
          inputSeq: local.inputSeq,
          predictedSeq: online.inputSeq,
        });
        session.summary.mode = local.gamemode;
      }
      this.syncLocalCreativeFlight(session, local.gamemode);
    }

    if (local.session) {
      if (typeof local.session.commandQueue === 'number') online.serverQueueDepth = local.session.commandQueue;
      if (typeof local.session.pendingMelee === 'number') online.serverPendingMelee = local.session.pendingMelee;
      if (typeof local.session.commandQueueOverload === 'number') {
        online.serverQueueOverload = local.session.commandQueueOverload;
      }
      if (typeof local.session.commandQueueCompacted === 'number') {
        online.serverQueueCompacted = local.session.commandQueueCompacted;
      }
      if (this.pvpDiag.enabled) this.pvpDiag.noteServerSessionDiag(local.session);
    }
    const epochChanged = typeof local.movementEpoch === 'number'
      && Number.isFinite(local.movementEpoch)
      && local.movementEpoch !== online.movementEpoch;

    const forceResync = online.forceHiddenTabResync === true;
    online.forceHiddenTabResync = false;
    if (forceResync) this.meleeClicks.clear();
    const predictedMeleeKbBefore = this.pvpDiag.enabled
      ? player.captureMovementState().meleeKnockback
      : undefined;
    let result: ReconcileResult;
    if (epochChanged) {
      this.meleeClicks.clear();
      this.attackFeedback.reset();
      session.combatParticles?.clear();
      motionProbe.note('movement-epoch');
      const discarded = rebasePredictedPlayerAfterMovementEpoch(
        player,
        online.prediction,
        local,
        message.tick,
      );
      online.movementEpoch = local.movementEpoch as number;
      if (!flags.skipRender) {
        this.localRender.snapTo({
          x: player.position.x,
          y: player.position.y,
          z: player.position.z,
          vx: player.velocity.x,
          vy: player.velocity.y,
          vz: player.velocity.z,
        });
      }
      if (isDevRuntime() && typeof console !== 'undefined') {
        console.info(
          `[movement-epoch] epoch=${online.movementEpoch} discarded=${discarded.discarded} `
          + `xyz=${local.x.toFixed(3)},${local.y.toFixed(3)},${local.z.toFixed(3)}`,
        );
      }
      result = {
        kind: 'snapped',
        snapped: true,
        replayed: 0,
        error: { xz: 0, y: 0, speed: 0, distSq: 0 },
        rejectReason: 'none',
        acceptMutated: false,
        softReject: 'none',
      };
    } else if (forceResync) {
      motionProbe.note('visibility-resync');
      const synced = resyncLocalPlayerAfterHiddenTab({
        player,
        buffer: online.prediction,
        snapshot: local,
        inputSeq: online.inputSeq,
        serverTick: message.tick,
      });
      online.inputSeq = synced.nextInputSeq;
      player.previousPosition.copy(player.position);
      if (!flags.skipRender) {
        this.localRender.snapTo({
          x: player.position.x,
          y: player.position.y,
          z: player.position.z,
          vx: player.velocity.x,
          vy: player.velocity.y,
          vz: player.velocity.z,
        });
      }
      this.visibilityProbe.noteResumeSample(hiddenTabPacketSample({
        receivedAt: performance.now(),
        snapshot: local,
        history: null,
        physicsTicks: message.physicsTicks,
        correction: 'forced-resync',
      }));
      if (isDevRuntime() && typeof console !== 'undefined') {
        console.info(
          `[vis-resync] seq=${local.inputSeq ?? -1} phys=${message.physicsTicks ?? 1} `
          + `xyz=${local.x.toFixed(3)},${local.y.toFixed(3)},${local.z.toFixed(3)}`,
        );
      }
      result = {
        kind: 'ignored',
        snapped: true,
        replayed: 0,
        error: { xz: 0, y: 0, speed: 0, distSq: 0 },
        rejectReason: 'none',
        acceptMutated: false,
        softReject: 'none',
      };
    } else if (flags.skipReconcile) {
      motionProbe.note('skip:reconcile');
      const inspect = inspectPredictedPlayer(online.prediction, local, player, {
        world: session.world,
        physicsTicks: message.physicsTicks ?? 1,
        serverTick: message.tick,
      });
      result = {
        kind: 'ignored',
        snapped: false,
        replayed: 0,
        error: inspect.error,
        rejectReason: inspect.rejectReason,
        acceptMutated: false,
        softReject: inspect.softReject,
      };
    } else {
      result = reconcilePredictedPlayer(player, session.world, online.prediction, local, undefined, {
        physicsTicks: message.physicsTicks ?? 1,
        serverTick: message.tick,
      });
    }
    this.syncMobileSneakMode(session);
    if (epochChanged || result.snapped) this.audio.stopWaterLoop();
    if (this.pvpDiag.enabled && !forceResync) {
      const hurtSeq = local.presentation ? presentationHurtSeq(local.presentation) : undefined;
      this.pvpDiag.noteReconcile({
        kind: result.kind,
        rejectReason: result.rejectReason,
        error: result.error,
        serverTick: message.tick,
        ackSeq: local.inputSeq,
        ...(predictedMeleeKbBefore !== undefined ? { predictedMeleeKnockback: predictedMeleeKbBefore } : {}),
        ...(typeof local.meleeKnockback === 'boolean' ? { snapshotMeleeKnockback: local.meleeKnockback } : {}),
        ...(typeof local.meleeKnockbackSeq === 'number' ? { snapshotMeleeKnockbackSeq: local.meleeKnockbackSeq } : {}),
        ...(hurtSeq !== undefined ? { hurtSeq } : {}),
        now: performance.now(),
      });
    }
    const afterReconcile = captureMotionFull(player);
    const reconcileChanged = diffMotionFull(before, afterReconcile);
    logMotionFieldMutations({
      source: `player_state:${result.kind}`,
      before,
      after: afterReconcile,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    if (reconcileChanged.length > 0) {
      localNetTrace.noteMutation({
        at: performance.now(),
        source: `player_state:${result.kind}`,
        frameIndex: localNetTrace.frameIndex,
        changed: reconcileChanged,
        before,
        after: afterReconcile,
      });
    }
    if (isDevRuntime() && (result.kind === 'accepted' || result.kind === 'ignored')) {
      if (reconcileChanged.length > 0) {
        motionProbe.note('accept-side-effect');
        console.info(
          `[acceptInvisible] kind=${result.kind} seq=${local.inputSeq ?? -1} changed=${reconcileChanged.join(',')}`,
          { before, after: afterReconcile, snapshot: { x: local.x, y: local.y, z: local.z, vx: local.vx, vy: local.vy, vz: local.vz } },
        );
      }
    }

    const previousLife = { health: session.survival.health, dead: session.survival.dead };
    const snapshotDead = local.dead ?? local.health <= 0;
    if (flags.skipSurvival) {
      motionProbe.note('skip:survival');
    } else if (!shouldIgnoreStaleDeadSnapshot({
      snapshotTick: message.tick,
      lastAliveTick: online.lastAliveTick,
      dead: snapshotDead,
    })) {
      const healthChanged = session.survival.health !== local.health;
      const hungerChanged = session.survival.hunger !== local.hunger;
      const deadChanged = session.survival.dead !== snapshotDead;
      if (deadChanged) {
        this.meleeClicks.clear();
        this.attackFeedback.reset();
        session.combatParticles?.clear();
      }
      if (healthChanged || hungerChanged || deadChanged) {
        logNamedMutation({
          source: 'player_state:survival',
          field: 'health',
          oldValue: session.survival.health,
          newValue: local.health,
          inputSeq: local.inputSeq,
          predictedSeq: online.inputSeq,
        });
        logNamedMutation({
          source: 'player_state:survival',
          field: 'hunger',
          oldValue: session.survival.hunger,
          newValue: local.hunger,
          inputSeq: local.inputSeq,
          predictedSeq: online.inputSeq,
        });
        logNamedMutation({
          source: 'player_state:survival',
          field: 'dead',
          oldValue: session.survival.dead,
          newValue: snapshotDead,
          inputSeq: local.inputSeq,
          predictedSeq: online.inputSeq,
        });
        session.survival.restore({
          health: local.health,
          hunger: local.hunger,
          dead: snapshotDead,
        });
        if (local.onFire !== undefined) session.survival.syncNetworkFire(local.onFire);
        if (snapshotDead) this.handleDeath(session.survival.lastDamage?.source);
        if (!flags.skipRespawn && shouldRestoreGameplayAfterRespawn(previousLife, {
          health: session.survival.health,
          dead: session.survival.dead,
        })) {
          this.recordLocalNetWrite('player_state-respawn', () => {
            this.restoreOnlinePlayingFromRespawn();
          });
        } else if (flags.skipRespawn) {
          motionProbe.note('skip:respawn');
        }
      }
      if (!snapshotDead && local.health > 0) {
        online.lastAliveTick = recordAliveSnapshotTick(online.lastAliveTick, message.tick);
      }
    }

    if (flags.skipRiding) {
      motionProbe.note('skip:riding');
    } else if (local.ridingEntityId !== session.ridingCartId) {
      logNamedMutation({
        source: 'player_state:riding',
        field: 'ridingCartId',
        oldValue: session.ridingCartId,
        newValue: local.ridingEntityId,
        inputSeq: local.inputSeq,
        predictedSeq: online.inputSeq,
      });
      this.recordLocalNetWrite('player_state-riding', () => {
        session.ridingCartId = local.ridingEntityId;
      });
    }
    if (local.invisible) {
      /* local first-person hide is driven by survival effects */
    }
    if (flags.skipLook) motionProbe.note('skip:look');
    if (flags.skipRender) motionProbe.note('skip:render');

    const after = captureMotionFull(player);
    const allChanged = diffMotionFull(before, after);
    if (!forceResync && (result.kind === 'accepted' || result.kind === 'ignored') && allChanged.length > 0) {
      motionProbe.note('accept-mutated');
    }
    if (
      forceResync === false
      && (result.kind === 'corrected' || result.kind === 'snapped')
    ) {
      this.visibilityProbe.noteCorrection({
        at: performance.now(),
        dx: local.x - before.x,
        dz: local.z - before.z,
        reason: result.rejectReason,
      });
    }
    logNamedMutation({
      source: 'player_state:camera',
      field: 'camera',
      oldValue: `${camBefore.x},${camBefore.y},${camBefore.z}`,
      newValue: `${this.camera.position.x},${this.camera.position.y},${this.camera.position.z}`,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:render',
      field: 'renderCurr',
      oldValue: `${renderBefore.curr.x},${renderBefore.curr.y},${renderBefore.curr.z}`,
      newValue: `${this.localRender.current.x},${this.localRender.current.y},${this.localRender.current.z}`,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:session',
      field: 'ridingCartId',
      oldValue: sessionBefore.ridingCartId,
      newValue: session.ridingCartId,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:session',
      field: 'gamemode',
      oldValue: sessionBefore.gamemode,
      newValue: session.summary.mode,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:session',
      field: 'creativeFlightAllowed',
      oldValue: sessionBefore.creativeFlightAllowed,
      newValue: player.creativeFlightAllowed,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:session',
      field: 'health',
      oldValue: sessionBefore.health,
      newValue: session.survival.health,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:session',
      field: 'hunger',
      oldValue: sessionBefore.hunger,
      newValue: session.survival.hunger,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
    logNamedMutation({
      source: 'player_state:session',
      field: 'dead',
      oldValue: sessionBefore.dead,
      newValue: session.survival.dead,
      inputSeq: local.inputSeq,
      predictedSeq: online.inputSeq,
    });
  }

  private noteLocalSnapshotTiming(
    local: ServerPlayerStateMessage['players'][number],
    clientRecvAt: number,
  ): void {
    const timing = local.netTiming;
    if (!timing && local.inputSeq === undefined) return;
    localNetTrace.noteTiming({
      seq: local.inputSeq ?? -1,
      clientSentAt: timing?.clientSentAt,
      serverRecvAt: timing?.serverRecvAt,
      serverSimAt: timing?.serverSimAt,
      serverSentAt: timing?.serverSentAt,
      clientRecvAt,
    });
  }

  private recordLocalNetWrite(source: string, apply: () => void): void {
    const player = this.session?.player;
    if (!player) {
      apply();
      return;
    }
    const mutation = traceLocalPlayerMutation(source, player, apply, localNetTrace.frameIndex);
    if (!mutation) return;
    localNetTrace.noteMutation(mutation);
    if (mutation.changed.includes('x') || mutation.changed.includes('y') || mutation.changed.includes('z')) {
      motionProbe.noteWrite('position');
    }
    if (mutation.changed.includes('px') || mutation.changed.includes('py') || mutation.changed.includes('pz')) {
      motionProbe.noteWrite('previousPosition');
    }
    if (mutation.changed.includes('vx') || mutation.changed.includes('vy') || mutation.changed.includes('vz')) {
      motionProbe.noteWrite('velocity');
    }
  }

  private noteWorldNearPlayer(source: string, x: number, y: number, z: number): void {
    const player = this.session?.player;
    motionProbe.noteBlockMutation();
    if (!player) return;
    const inVolume = blockOverlapsPlayerVolume(player, x, y, z);
    localNetTrace.noteWorld({
      at: performance.now(),
      source,
      x,
      y,
      z,
      inVolume,
    });
    if (inVolume) motionProbe.note('world:volume');
  }

  private handleOnlineActionResult(
    session: GameSession,
    message: Extract<ServerMessage, { type: 'action_result' }>,
  ): void {
    const online = session.online;
    if (!online) return;
    if (message.kind === 'attack') {
      const receiveNow = performance.now();
      const decision = this.attackFeedback.resolve(message);
      this.applyCombatFeedback(session, decision, receiveNow);
      if (this.pvpDiag.enabled) {
        const feedbackLatencyMs = decision.confirmedDamage ? Math.max(0, performance.now() - receiveNow) : undefined;
        if (decision.duplicate) this.pvpDiag.noteDuplicateEffect('sound');
        if (decision.unmatched && message.ok && message.combat?.result === 'hit') this.pvpDiag.noteLostConfirm();
        if (decision.confirmedDamage) {
          if (decision.fullHurt === false) this.pvpDiag.noteHitConfirmation('partialDamage');
          else this.pvpDiag.noteHitConfirmation('fullDamage');
          if (decision.swordBlocked) this.pvpDiag.noteHitConfirmation('swordBlocked');
          if (decision.critical) this.pvpDiag.noteHitConfirmation('critical');
          if (decision.killed) this.pvpDiag.noteHitConfirmation('kill');
        } else if (!decision.duplicate) {
          this.pvpDiag.noteHitConfirmation('noDamage');
        }
        this.pvpDiag.noteAttackResponse({
          actionSeq: message.actionSeq,
          ok: message.ok,
          ...(message.reason ? { reason: message.reason } : {}),
          ...(message.combat ? { combat: message.combat } : {}),
          feedback: {
            kind: decision.kind,
            ...(feedbackLatencyMs !== undefined ? { latencyMs: feedbackLatencyMs } : {}),
            ...(decision.resolvedServerTick !== undefined ? { resolvedServerTick: decision.resolvedServerTick } : {}),
            ...(decision.targetHurtSeq !== undefined ? { targetHurtSeq: decision.targetHurtSeq } : {}),
            ...(decision.damageDealt !== undefined ? { damageDealt: decision.damageDealt } : {}),
            ...(decision.fullHurt !== undefined ? { fullHurt: decision.fullHurt } : {}),
            ...(decision.critical ? { critical: true } : {}),
            ...(decision.swordBlocked ? { swordBlocked: true } : {}),
            ...(decision.killed ? { killed: true } : {}),
          },
          now: receiveNow,
        });
      }
      const pending = online.lastCombatDiag;
      if (pending?.actionSeq === message.actionSeq) {
        online.lastCombatDiag = {
          ...pending,
          result: message.ok
            ? message.combat?.result ?? 'accepted'
            : `rejected:${message.reason ?? 'unknown'}`,
          ...(message.combat ?? {}),
        };
      }
      return;
    }
    if (message.kind === 'entity_use') {
      const pending = online.lastEntityUseDiag;
      if (pending?.actionSeq === message.actionSeq) {
        online.lastEntityUseDiag = {
          ...pending,
          result: message.ok
            ? message.entityUse?.result ?? 'accepted'
            : `rejected:${message.reason ?? message.entityUse?.result ?? 'unknown'}`,
          ...(message.entityUse ?? {}),
        };
      }
      return;
    }
    if (message.kind === 'block_use' && !message.ok && message.reason === 'occupied') {
      this.ui.toast('Кровать занята');
    }
    if (message.kind === 'block_use' && !message.ok && message.reason === 'vehicle_occupied') {
      this.ui.toast('Вагонетка занята.');
    }
    if (message.kind === 'block_use' && !message.ok && message.reason === 'already_riding') {
      this.ui.toast('Сначала выйдите из текущей вагонетки.');
    }
    if (message.kind === 'block_use' && !message.ok
      && online.localFoodUse?.actionSeq === message.actionSeq) {
      session.foodUseTicks = 0;
      online.localFoodUse = undefined;
    }
    if (message.kind === 'bow_release') {
      if (online.lastBowDiag && online.lastBowDiag.actionSeq === message.actionSeq) {
        online.lastBowDiag = {
          ...online.lastBowDiag,
          serverYaw: message.yaw,
          serverPitch: message.pitch,
          result: message.ok ? 'accepted' : `rejected:${message.reason ?? 'unknown'}`,
          spawned: message.bow?.spawned ?? message.ok,
          ...(message.bow ?? {}),
        };
      }
      return;
    }
    if (online.lastBlockDiag && online.lastBlockDiag.actionSeq === message.actionSeq) {
      online.lastBlockDiag = {
        ...online.lastBlockDiag,
        result: message.ok ? 'accepted' : `rejected:${message.reason ?? 'unknown'}`,
        ...(message.targetX !== undefined
          ? { target: `${message.targetX},${message.targetY},${message.targetZ}` }
          : {}),
      };
    }
    const key = message.targetX !== undefined
      && message.targetY !== undefined
      && message.targetZ !== undefined
      ? miningBlockKey(message.targetX, message.targetY, message.targetZ)
      : undefined;
    applyBreakActionResult(online, {
      ok: message.ok,
      reason: message.reason,
      kind: message.kind,
      x: message.targetX,
      y: message.targetY,
      z: message.targetZ,
    });
    this.traceMining(session, message.ok ? 'server result ok' : 'server result reject', {
      reason: message.reason,
      targetKey: key,
    });
    if (message.kind === 'block_break_finish' && !message.ok && message.reason === 'in_progress') {
      this.traceMining(session, 'finish wait', {
        reason: 'in_progress',
        targetKey: key,
        progress: session.miningProgress,
      });
    }
    if (online.lastBlockDiag && online.lastBlockDiag.actionSeq === message.actionSeq) {
      online.lastBlockDiag = {
        ...online.lastBlockDiag,
        gate: formatBreakGateDiag(online, { miningTarget: session.miningTarget }),
      };
    }
    if (message.kind === 'block_break_start' && !message.ok && key && session.miningTarget === key) {
      session.miningTarget = undefined;
      session.miningProgress = 0;
      this.traceMining(session, 'cleanup', { reason: 'start-rejected' });
    }
    if (message.kind === 'block_break_finish' && !key) {
      session.miningTarget = undefined;
      session.miningProgress = 0;
      this.traceMining(session, 'cleanup', { reason: 'finish-no-coords' });
    }
    if (
      message.kind === 'block_break_finish'
      && key
      && (message.ok || !isInFlightBreakReject(message.reason))
    ) {
      this.clearOnlineMiningFinish(session, message.targetX!, message.targetY!, message.targetZ!);
      this.traceMining(session, 'cleanup', { reason: message.ok ? 'finish-ok' : message.reason });
    }
    if (
      message.kind === 'block_break_finish'
      && key
      && !message.ok
      && shouldResendBreakStartAfterFinishReject(message.reason)
      && session.miningTarget === key
      && this.input.mining
      && session.target
      && miningBlockKey(session.target.x, session.target.y, session.target.z) === key
    ) {
      session.miningProgress = 0;
      noteResendBreakStart(online);
      this.sendOnlineBreakStart(session);
      this.traceMining(session, 'start', { reason: 'resend-after-mining-reject', targetKey: key });
    }
  }

  private handleOnlineBlockResult(
    session: GameSession,
    message: Extract<ServerMessage, { type: 'block_result' }>,
  ): void {
    const online = session.online;
    if (message.action === 'break' && online) {
      applyBreakActionResult(online, {
        ok: message.ok,
        reason: message.reason,
        kind: 'block_break_finish',
        x: message.x,
        y: message.y,
        z: message.z,
      });
    }
    if (message.action === 'break' && isInFlightBreakReject(message.reason)) return;
    this.clearOnlineBlockPending(session, message.x, message.y, message.z);
    if (message.ok) {
      this.clearOnlineMiningFinish(session, message.x, message.y, message.z);
      return;
    }
    const key = `${message.x},${message.y},${message.z}`;
    this.clearOnlineMiningFinish(session, message.x, message.y, message.z);
    console.warn(
      `[anarchy] ${message.action} rejected: ${message.reason ?? 'unknown'} at ${key}`
      + (online ? ` ${formatBreakGateDiag(online, { miningTarget: session.miningTarget })}` : ''),
    );
  }

  private clearOnlineMiningFinish(session: GameSession, x: number, y: number, z: number): void {
    const online = session.online;
    if (!online) return;
    const next = applyAuthoritativeVoxelToMiningGate(online, session.miningTarget, x, y, z);
    session.miningTarget = next.miningTarget;
    if (next.clearProgress) session.miningProgress = 0;
  }

  private clearOnlineBlockPending(session: GameSession, x: number, y: number, z: number): void {
    const online = session.online;
    if (!online?.pendingBlockAction) return;
    const pending = online.pendingBlockAction;
    if (pending.x !== x || pending.y !== y || pending.z !== z) return;
    online.pendingBlockAction = undefined;
  }

  private onlineActionSource(session: GameSession): { actionSeq: number; inputSeq: number; selectedSlot: number } {
    const online = session.online!;
    return {
      actionSeq: online.actionSeq,
      inputSeq: online.inputSeq,
      selectedSlot: session.selectedSlot,
    };
  }

  private commitOnlineActionSeq(session: GameSession, source: { actionSeq: number }): void {
    if (session.online) session.online.actionSeq = source.actionSeq;
  }

  private pollOnlineActionEdges(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    if (this.input.consumeUsePressed()) this.sendOnlineUse(session);
    if (this.input.consumeUseReleased()) {
      this.sendOnlineBowRelease(session);
      this.input.consumeReleaseAim();
    }
    if (this.input.consumeMiningReleased()) {
      noteMiningReleased(online);
      if (session.miningTarget && shouldSendBreakAbort({
        miningReleased: true,
        miningTarget: session.miningTarget,
        finishKey: online.miningFinishKey,
        awaitingAutoBreak: online.awaitingAutoBreak,
      })) {
        const source = this.onlineActionSource(session);
        const action = captureBlockBreakAbort(source);
        this.commitOnlineActionSeq(session, source);
        online.client.send(actionMessageFromBreakAbort(action));
        noteBreakAbortSent(online);
        online.miningIntent = undefined;
      }
    }
    this.input.dismissTapAim();
  }

  private sendOnlineUse(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    if (this.tryInteractBuyer(session)) return;
    if (this.tryInteractHologram(session)) return;
    const selected = this.selectedStack();
    if (shouldOpenBookOnUse(selected?.itemId, session.target?.block)) {
      this.openSelectedBook(session);
      return;
    }
    const source = this.onlineActionSource(session);
    if (this.selectedStack()?.itemId === ItemId.Bow) {
      source.actionSeq += 1;
      this.commitOnlineActionSeq(session, source);
      online.lastBowDiag = {
        actionSeq: source.actionSeq,
        commandSeq: source.inputSeq,
        clientYaw: this.input.yaw,
        clientPitch: this.input.pitch,
        pressCaptured: true,
        drawStarted: true,
        sent: true,
        result: 'draw-sent',
      };
      online.client.send({
        type: 'interact',
        actionSeq: source.actionSeq,
        commandSeq: source.inputSeq,
        selectedSlot: source.selectedSlot,
      });
      return;
    }
    if (this.trySendOnlinePetUse(session, source)) return;
    if (session.target) {
      const action = captureBlockUse(source, session.target);
      this.commitOnlineActionSeq(session, source);
      if (selected && tryGetItemDefinition(selected.itemId)?.kind === 'food'
        && !isUseTargetBlock(session.target.block)) {
        session.foodUseTicks = 1;
        online.localFoodUse = {
          itemId: selected.itemId,
          selectedSlot: action.selectedSlot,
          commandSeq: action.commandSeq,
          actionSeq: action.actionSeq,
        };
      }
      online.lastBlockDiag = {
        actionSeq: action.actionSeq,
        commandSeq: action.commandSeq,
        target: `${action.targetX},${action.targetY},${action.targetZ}`,
        face: `${action.faceX},${action.faceY},${action.faceZ}`,
        blockId: action.targetBlockId,
      };
      online.client.send(interactMessageFromUse(action));
      return;
    }
    source.actionSeq += 1;
    this.commitOnlineActionSeq(session, source);
    if (selected && tryGetItemDefinition(selected.itemId)?.kind === 'food') {
      session.foodUseTicks = 1;
      online.localFoodUse = {
        itemId: selected.itemId,
        selectedSlot: source.selectedSlot,
        commandSeq: source.inputSeq,
        actionSeq: source.actionSeq,
      };
    }
    online.client.send({
      type: 'interact',
      actionSeq: source.actionSeq,
      commandSeq: source.inputSeq,
      selectedSlot: source.selectedSlot,
    });
  }

  private petUseTarget(session: GameSession): { id: string; distance: number; renderTick?: number } | undefined {
    if (!session.mobs) return undefined;
    const aim = this.lastLocalAim ?? (session.player ? this.sampleLocalAim(session) : undefined);
    if (!aim) return undefined;
    const mobHit = session.mobs.raycastRendered(aim.origin, aim.direction, PET_INTERACT_REACH);
    const cartHit = session.minecarts?.raycast(aim.origin, aim.direction, PLAYER_REACH, session.ridingCartId);
    return resolvePetUseTarget({
      petHit: mobHit ? {
        id: mobHit.mob.id,
        distance: mobHit.distance,
        kind: mobHit.mob.kind,
        alive: mobHit.mob.alive,
        ...(mobHit.renderTick !== undefined ? { renderTick: mobHit.renderTick } : {}),
      } : undefined,
      blockDistance: session.target?.distance,
      cartDistance: cartHit?.distance,
    });
  }

  private trySendOnlinePetUse(
    session: GameSession,
    source: { actionSeq: number; inputSeq: number; selectedSlot: number },
  ): boolean {
    const online = session.online;
    if (!online) return false;
    const target = this.petUseTarget(session);
    if (!target) return false;
    const aim = this.lastLocalAim ?? this.sampleLocalAim(session);
    const action = captureEntityUse(
      source,
      target.id,
      { yaw: aim.yaw, pitch: aim.pitch },
      target.renderTick,
    );
    this.commitOnlineActionSeq(session, source);
    online.lastEntityUseDiag = {
      actionSeq: action.actionSeq,
      commandSeq: action.commandSeq,
      result: 'pending',
      targetId: action.targetId,
      ...(action.targetRenderTick !== undefined ? { requestedRenderTick: action.targetRenderTick } : {}),
    };
    online.client.send(entityUseMessage(action));
    return true;
  }

  private tryLocalPetUse(session: GameSession): boolean {
    const target = this.petUseTarget(session);
    if (!target) return false;
    const mob = session.mobs.get(target.id);
    if (!mob || !isPetKind(mob.kind)) return false;
    const result = session.mobs.tryPetInteract(mob, {
      playerId: LOCAL_PLAYER_FOCUS_ID,
      heldItemId: session.inventory.getSlot(session.selectedSlot)?.itemId,
      gamemode: session.summary.mode,
      petLimit: DEFAULT_PET_LIMIT,
    });
    if (result.consume) {
      const stack = session.inventory.getSlot(session.selectedSlot);
      if (stack) {
        session.inventory.setSlot(session.selectedSlot, stack.count <= 1 ? null : { ...stack, count: stack.count - 1 });
      }
      this.refreshHud();
    }
    if (result.ok && result.kind === 'tame') this.ui.toast(tameSuccessMessage(mob.kind));
    else if (result.ok && result.kind === 'feed') this.ui.toast(tameProgressMessage(mob.kind, result.progress));
    else if (!result.ok && result.reason === 'pet_limit') {
      this.ui.toast(petLimitReachedMessage(
        result.ownedCount ?? session.mobs.countOwnedPets(LOCAL_PLAYER_FOCUS_ID),
        result.petLimit ?? DEFAULT_PET_LIMIT,
      ));
    } else if (!result.ok && result.reason === 'pet_capacity') {
      this.ui.toast(petCapacityReachedMessage());
    }
    if (result.ok) this.firstPerson?.swing();
    return true;
  }

  private tryInteractBuyer(session: GameSession): boolean {
    if (!session.online || this.ui?.isHologramEditorOpen()) return false;
    const aim = this.lastLocalAim;
    if (!aim) return false;
    const target = this.buyerInteractTarget(session, aim.origin, aim.direction, {
      block: session.target?.distance,
      mob: session.mobs?.raycastRendered(aim.origin, aim.direction, Math.min(3, PLAYER_REACH))?.distance,
      cart: session.minecarts?.raycast(aim.origin, aim.direction, PLAYER_REACH, session.ridingCartId)?.distance,
      remote: raycastRemotePlayers(session.online.remotes, aim.origin, aim.direction, Math.min(3, PLAYER_REACH))?.distance,
    });
    if (!target) return false;
    session.online.client.send({ type: 'buyer_interact', buyerId: target.id });
    return true;
  }

  /**
   * Closest buyer along this ray, inside the same reach as a block use.
   * A nearer block, mob, cart, or player hides the NPC. The hologram counts
   * only when it already belongs to a buyer.
   */
  private buyerInteractTarget(
    session: GameSession,
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    occluders: { block?: number; mob?: number; cart?: number; remote?: number },
  ): BuyerRayHit | undefined {
    const online = session.online;
    if (!online || online.buyers.size === 0) return undefined;
    const buyers: BuyerRayHit[] = [];
    for (const view of online.buyers.values()) {
      const distance = view.raycast(origin, direction, PLAYER_REACH);
      if (distance === undefined) continue;
      buyers.push({ id: view.id, distance });
    }
    const hologramHit = this.holograms?.raycast(origin, direction, PLAYER_REACH);
    const occluderDistance = [occluders.block, occluders.mob, occluders.cart, occluders.remote]
      .filter((distance): distance is number => distance !== undefined && Number.isFinite(distance))
      .reduce<number | undefined>((best, distance) => (best === undefined || distance < best ? distance : best), undefined);
    return pickBuyerInteractTarget({
      buyers,
      ...(hologramHit ? { hologram: { name: hologramHit.name, distance: hologramHit.distance } } : {}),
      buyerIdForHologram: (name) => {
        for (const view of online.buyers.values()) {
          if (view.hologramName === name) return view.id;
        }
        return undefined;
      },
      ...(occluderDistance !== undefined ? { occluderDistance } : {}),
    });
  }

  private tryInteractHologram(session: GameSession): boolean {
    if (!session.online || this.ui?.isHologramEditorOpen()) return false;
    const aim = this.lastLocalAim;
    if (!aim) return false;
    const hologramHit = this.holograms?.raycast(aim.origin, aim.direction, PLAYER_REACH);
    const target = resolveHologramUseTarget(hologramHit, session.target?.distance);
    if (target.kind !== 'hologram') return false;
    session.online.client.send({ type: 'hologram_interact', name: target.name });
    return true;
  }

  private openHologramEditor(hologram: NetworkHologram): void {
    const session = this.session;
    if (!session?.online || this.lifecycle.state !== 'PLAYING') return;
    this.ui.closeChat();
    if (this.ui.isAuctionOpen()) {
      session.online.client.send({ type: 'auction_action', action: 'close' });
      this.ui.closeAuction();
    }
    if (this.ui.isGameMenuOpen()) {
      session.online.client.send({ type: 'menu_action', action: 'close' });
      this.ui.closeGameMenu();
    }
    if (this.ui.isTradeOpen()) {
      session.online.client.send({ type: 'trade_action', action: 'close' });
      this.ui.closeTrade();
    }
    if (this.ui.isClanOpen()) {
      session.online.client.send({ type: 'clan_action', action: 'close' });
      this.ui.closeClan();
    }
    if (this.ui.isBuyerOpen()) {
      session.online.client.send({ type: 'buyer_action', action: 'close' });
      this.ui.closeBuyer();
    }
    this.ui.openHologramEditor(hologram, {
      nowMs: () => Date.now() + this.serverTimeOffsetMs,
      save: (update) => {
        session.online?.client.send({
          type: 'hologram_update',
          name: update.name,
          lines: [...update.lines],
          font: update.font,
          size: update.size,
          style: update.style,
          kind: update.kind,
          timerDuration: update.timerDuration,
          backgroundEnabled: update.backgroundEnabled,
          backgroundWidth: update.backgroundWidth,
          backgroundHeight: update.backgroundHeight,
          billboard: update.billboard,
        });
        this.closeHologramEditorAndResumeLook();
      },
      cancel: () => this.closeHologramEditorAndResumeLook(),
    });
  }

  private closeHologramEditorAndResumeLook(): void {
    this.ui.closeHologramEditor();
    this.enterPlaying();
    this.input.tryRequestPointerLock();
  }

  private openAuctionHouse(message: Extract<ServerMessage, { type: 'auction' }>): void {
    const session = this.session;
    if (!session?.online) return;
    if (message.screen === 'closed') {
      this.ui.closeAuction();
      this.resumeLookIfNoOverlay();
      return;
    }
    if (!this.ui.isAuctionOpen()) {
      this.ui.closeChat();
      if (this.ui.isHologramEditorOpen()) this.ui.closeHologramEditor();
      this.openGameplayModal();
    }
    this.ui.openAuction(message, {
      send: (action) => session.online?.client.send({ ...action, clientRequestId: randomUuid() }),
      close: () => this.closeAuctionAndResumeLook(true),
    });
  }

  private resumeLookIfNoOverlay(): void {
    if (this.ui.isBlockingOverlay() || this.ui.isHologramEditorOpen()) return;
    this.input.clearHeldKeys();
    this.ui.hidePointerLockFallback();
    this.lifecycle.endOnlineRespawnRestore();
    this.lifecycle.setState(lifecycleAfterWorldSessionEnter(this.lifecycle.state));
    this.previousTime = performance.now();
    this.accumulator = 0;
    this.canvas.focus({ preventScroll: true });
    this.input.tryRequestPointerLock();
  }

  private closeAuctionAndResumeLook(notifyServer: boolean): void {
    if (notifyServer && this.session?.online) {
      this.session.online.client.send({ type: 'auction_action', action: 'close' });
    }
    this.ui.closeAuction();
    this.resumeLookIfNoOverlay();
  }

  private openClanHouse(message: Extract<ServerMessage, { type: 'clan' }>): void {
    const session = this.session;
    if (!session?.online) return;
    this.ui.setPlayerInClan(Boolean(message.viewer?.clanId));
    if (message.screen === 'closed') {
      this.ui.closeClan();
      this.resumeLookIfNoOverlay();
      return;
    }
    if (!this.ui.isClanOpen()) {
      this.ui.closeChat();
      if (this.ui.isHologramEditorOpen()) this.ui.closeHologramEditor();
      if (this.ui.isAuctionOpen()) this.ui.closeAuction();
      this.openGameplayModal();
    }
    this.ui.openClan(message, {
      send: (action) => session.online?.client.send({ ...action, clientRequestId: randomUuid() }),
      close: () => this.closeClanAndResumeLook(true),
    });
  }

  private closeClanAndResumeLook(notifyServer: boolean): void {
    if (notifyServer && this.session?.online) {
      this.session.online.client.send({ type: 'clan_action', action: 'close' });
    }
    this.ui.closeClan();
    this.resumeLookIfNoOverlay();
  }

  private openGameMenuHouse(message: Extract<ServerMessage, { type: 'menu' }>): void {
    const session = this.session;
    if (!session?.online) return;
    if (message.screen === 'closed') {
      this.ui.closeGameMenu();
      this.resumeLookIfNoOverlay();
      return;
    }
    if (!this.ui.isGameMenuOpen()) {
      this.ui.closeChat();
      if (this.ui.isHologramEditorOpen()) this.ui.closeHologramEditor();
      this.openGameplayModal();
    }
    this.ui.openGameMenu(message, {
      send: (action) => session.online?.client.send(action),
      sendDirect: (action) => session.online?.client.send(action),
      selfId: session.online.playerId,
      close: () => this.closeGameMenuAndResumeLook(true),
    });
  }

  private closeGameMenuAndResumeLook(notifyServer: boolean): void {
    if (notifyServer && this.session?.online) {
      this.session.online.client.send({ type: 'menu_action', action: 'close' });
    }
    this.ui.closeGameMenu();
    this.resumeLookIfNoOverlay();
  }

  private openTradeHouse(message: Extract<ServerMessage, { type: 'trade' }>): void {
    const session = this.session;
    if (!session?.online) return;
    if (message.screen === 'closed') {
      this.ui.closeTrade();
      this.resumeLookIfNoOverlay();
      return;
    }
    if (!this.ui.isTradeOpen()) {
      this.ui.closeChat();
      if (this.ui.isHologramEditorOpen()) this.ui.closeHologramEditor();
      this.openGameplayModal();
    }
    this.ui.openTrade(message, {
      send: (action) => session.online?.client.send({ ...action, clientRequestId: randomUuid() }),
      close: () => this.closeTradeAndResumeLook(true),
    });
  }

  private closeTradeAndResumeLook(notifyServer: boolean): void {
    if (notifyServer && this.session?.online) {
      this.session.online.client.send({ type: 'trade_action', action: 'close' });
    }
    this.ui.closeTrade();
    this.resumeLookIfNoOverlay();
  }

  private syncBuyers(session: GameSession, buyers: readonly NetworkBuyerNpc[]): void {
    const online = session.online;
    if (!online || !this.itemVisuals) return;
    const next = new Set(buyers.map((entry) => entry.id));
    for (const [id, view] of online.buyers) {
      if (next.has(id)) continue;
      this.scene.remove(view.group);
      view.dispose();
      online.buyers.delete(id);
    }
    const daylight = daylightFactor(session.world.timeOfDay);
    for (const info of buyers) {
      const existing = online.buyers.get(info.id);
      if (existing) {
        existing.apply(info, 0, daylight);
        continue;
      }
      const view = new BuyerNpcView(info, {
        visual: new PlayerVisual(
          this.playerSkins,
          this.playerSkinGeometries,
          this.itemVisuals,
          createPlayerAppearance({ skinId: 'buyer_merchant', model: 'classic' }),
          {
            armorResources: {
              materials: this.playerArmorMaterials,
              geometries: this.playerArmorGeometries,
            },
          },
        ),
        world: session.world,
      });
      online.buyers.set(info.id, view);
      this.scene.add(view.group);
    }
  }

  private openBuyerHouse(message: Extract<ServerMessage, { type: 'buyer' }>): void {
    const session = this.session;
    if (!session?.online) return;
    if (message.screen === 'closed') {
      this.ui.closeBuyer();
      this.resumeLookIfNoOverlay();
      return;
    }
    if (!this.ui.isBuyerOpen()) {
      this.ui.closeChat();
      if (this.ui.isHologramEditorOpen()) this.ui.closeHologramEditor();
      if (this.ui.isAuctionOpen()) this.ui.closeAuction();
      if (this.ui.isClanOpen()) this.ui.closeClan();
      this.openGameplayModal();
    }
    this.ui.openBuyer(message, {
      send: (action) => session.online?.client.send({ ...action, clientRequestId: randomUuid() }),
      close: () => this.closeBuyerAndResumeLook(true),
    });
  }

  private closeBuyerAndResumeLook(notifyServer: boolean): void {
    if (notifyServer && this.session?.online) {
      this.session.online.client.send({ type: 'buyer_action', action: 'close' });
    }
    this.ui.closeBuyer();
    this.resumeLookIfNoOverlay();
  }

  private sendOnlineBowRelease(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    const holdingBow = this.selectedStack()?.itemId === ItemId.Bow;
    if (!holdingBow && session.bowUseTicks <= 0) {
      if (online.lastBowDiag) {
        online.lastBowDiag = { ...online.lastBowDiag, result: 'skipped-no-draw' };
      }
      return;
    }
    const source = this.onlineActionSource(session);
    const releaseBoundary = resolveBowReleaseCommandSeq({
      currentInputSeq: online.inputSeq,
      lastSentInputSeq: online.lastSentInputSeq,
      lastSentUse: online.lastSentUse,
    });
    const aim = this.sampleLocalAim(session);
    const direct = raycastRemotePlayers(online.remotes, aim.origin, aim.direction, 48);
    const renderTick = selectBowRenderTick(
      direct?.renderTick,
      [...online.remotes.values()]
        .map((remote) => remote.lastRenderTick)
        .filter((tick): tick is number => tick !== undefined),
    );
    const action = captureBowRelease(
      source,
      { yaw: aim.yaw, pitch: aim.pitch },
      renderTick,
      releaseBoundary.commandSeq,
    );
    this.commitOnlineActionSeq(session, source);
    online.lastBowDiag = {
      actionSeq: action.actionSeq,
      commandSeq: action.commandSeq,
      clientYaw: action.yaw,
      clientPitch: action.pitch,
      ...(action.renderTick !== undefined ? { requestedRenderTick: action.renderTick } : {}),
      lastSentInputSeq: online.lastSentInputSeq,
      lastSentUse: online.lastSentUse,
      chosenReleaseCommandSeq: releaseBoundary.commandSeq,
      releaseBoundaryMode: releaseBoundary.mode,
      pressCaptured: online.lastBowDiag?.pressCaptured === true,
      drawStarted: online.lastBowDiag?.drawStarted === true,
      releaseCaptured: true,
      sent: true,
      result: 'release-sent',
    };
    online.client.send(bowReleaseMessage(action));
  }

  private traceMining(
    session: GameSession,
    phase: string,
    extra?: {
      readonly reason?: string;
      readonly targetKey?: string;
      readonly progress?: number;
      readonly commandSeq?: number;
      readonly actionSeq?: number;
      readonly blockId?: number;
    },
  ): void {
    const online = session.online;
    if (!online || typeof console === 'undefined') return;
    const line = formatMiningLifecycle(phase, online, {
      miningTarget: session.miningTarget,
      buttonDown: this.input.mining,
      targetKey: extra?.targetKey,
      reason: extra?.reason,
      progress: extra?.progress ?? session.miningProgress,
      commandSeq: extra?.commandSeq ?? online.miningIntent?.commandSeq,
      inputSeq: online.inputSeq,
      actionSeq: extra?.actionSeq ?? online.actionSeq,
      blockId: extra?.blockId,
    });
    if (extra?.reason) console.warn(line);
    else if (this.miningTraceEnabled()) console.info(line);
  }

  private miningTraceEnabled(): boolean {
    if (typeof location === 'undefined') return isDevRuntime();
    try {
      return isDevRuntime() || new URLSearchParams(location.search).get('miningTrace') === '1';
    } catch {
      return isDevRuntime();
    }
  }

  private sendOnlineMiningAbort(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    const source = this.onlineActionSource(session);
    const action = captureBlockBreakAbort(source);
    this.commitOnlineActionSeq(session, source);
    online.client.send(actionMessageFromBreakAbort(action));
    noteBreakAbortSent(online);
    online.miningIntent = undefined;
  }

  private advanceLocalMining(session: GameSession, targetKey: string): void {
    const hit = session.target;
    if (!hit) return;
    const definition = getBlockDefinition(hit.block);
    if (definition.breakable === false || definition.hardness < 0) return;
    const delta = session.summary.mode === 'creative' ? 1 : this.miningDelta(definition, this.selectedStack());
    const kind = nextMiningSound(this.miningSound, targetKey, session.miningProgress, delta);
    session.miningProgress += delta;
    if (this.miningTraceEnabled()) {
      this.traceMining(session, 'progress', { targetKey, progress: session.miningProgress, blockId: hit.block });
    }
    if (kind === 'break' || session.miningProgress >= 1) {
      this.breakTarget();
    } else if (kind === 'hit') {
      this.playBlockSound('hit', hit.block, hit.x, hit.y, hit.z);
    }
  }

  private startOnlineMine(session: GameSession, targetKey: string): void {
    if (session.target && !gameplayMayMutateBlock(session.target.x, session.target.z)) return;
    session.miningTarget = targetKey;
    session.miningProgress = 0;
    if (session.online) {
      session.online.miningFinishKey = undefined;
      session.online.clientWaitFinish = false;
      session.online.pendingBlockAction = undefined;
      session.online.finishWaitTicks = 0;
      session.online.miningLocked = false;
      session.online.awaitingAutoBreak = false;
      this.sendOnlineBreakStart(session);
      this.traceMining(session, 'start', { targetKey, progress: 0, blockId: session.target?.block });
    }
  }

  private applyOnlineMiningTick(session: GameSession, targetKey: string | undefined, attackPressed: boolean): void {
    if (session.target && !gameplayMayMutateBlock(session.target.x, session.target.z)) {
      if (session.miningTarget) this.sendOnlineMiningAbort(session);
      session.miningTarget = undefined;
      session.miningProgress = 0;
      return;
    }
    const online = session.online!;
    if (online.miningFinishKey) {
      online.finishWaitTicks = (online.finishWaitTicks ?? 0) + 1;
    } else {
      online.finishWaitTicks = 0;
    }
    const op = resolveOnlineMiningTick({
      buttonDown: this.input.mining,
      targetKey,
      miningTarget: session.miningTarget,
      finishKey: online.miningFinishKey,
      clientWaitFinish: online.clientWaitFinish,
      miningLocked: online.miningLocked,
      finishWaitTicks: online.finishWaitTicks,
      awaitingAutoBreak: online.awaitingAutoBreak,
    });
    if (op.type === 'wait') {
      if (attackPressed) {
        this.traceMining(session, 'pointerdown rejected', { reason: 'wait-finish', targetKey });
      }
      return;
    }
    if (op.type === 'hold-idle') {
      if (session.miningTarget) {
        this.traceMining(session, 'cleanup', { reason: 'hold-idle-mouseup', targetKey });
      }
      session.miningTarget = undefined;
      session.miningProgress = 0;
      resetMiningSound(this.miningSound);
      return;
    }
    if (op.type === 'abandon-start' || op.type === 'abandon-idle') {
      this.traceMining(session, 'cleanup', { reason: op.type, targetKey });
      this.sendOnlineMiningAbort(session);
      session.miningTarget = undefined;
      session.miningProgress = 0;
      resetMiningSound(this.miningSound);
      if (op.type === 'abandon-idle') return;
      this.startOnlineMine(session, op.targetKey);
      this.traceMining(session, 'start', { targetKey: op.targetKey });
      this.advanceLocalMining(session, op.targetKey);
      return;
    }
    if (op.type === 'idle') {
      if (online.miningLocked && !online.miningFinishKey) this.sendOnlineMiningAbort(session);
      if (session.miningTarget || online.miningLocked) {
        this.traceMining(session, 'cleanup', { reason: 'idle', targetKey });
      }
      session.miningTarget = undefined;
      session.miningProgress = 0;
      resetMiningSound(this.miningSound);
      return;
    }
    if (op.type === 'start') {
      this.startOnlineMine(session, op.targetKey);
      this.advanceLocalMining(session, op.targetKey);
      return;
    }
    this.advanceLocalMining(session, session.miningTarget ?? targetKey ?? '');
  }

  private sendOnlineBreakStart(session: GameSession): void {
    const online = session.online;
    const hit = session.target;
    if (!online || !hit || online.miningLocked) return;
    const source = this.onlineActionSource(session);
    const action = captureBlockBreakStart(source, hit);
    this.commitOnlineActionSeq(session, source);
    noteBreakStartSent(online, action.targetX, action.targetY, action.targetZ);
    online.miningIntent = {
      targetX: action.targetX,
      targetY: action.targetY,
      targetZ: action.targetZ,
      targetBlockId: action.targetBlockId,
      faceX: action.faceX,
      faceY: action.faceY,
      faceZ: action.faceZ,
      hitX: action.hitX,
      hitY: action.hitY,
      hitZ: action.hitZ,
      commandSeq: action.commandSeq,
    };
    online.lastBlockDiag = {
      actionSeq: action.actionSeq,
      commandSeq: action.commandSeq,
      target: `${action.targetX},${action.targetY},${action.targetZ}`,
      face: `${action.faceX},${action.faceY},${action.faceZ}`,
      blockId: action.targetBlockId,
      gate: formatBreakGateDiag(online, {
        blockId: action.targetBlockId,
        miningTarget: session.miningTarget,
      }),
    };
    online.client.send(actionMessageFromBreakStart(action));
  }

  private stepOnlineAuthority(session: GameSession, _dt: number): void {
    if (!session.online) return;
    session.player.yaw = this.input.yaw;
    session.player.pitch = this.input.pitch;
  }

  private sendOnlineIdle(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    this.flushPendingLocalSnapshot(session);
    this.syncLocalCreativeFlight(session);
    online.inputSeq += 1;
    const predicted = predictedMoveFromInput(
      online.inputSeq,
      { forward: 0, right: 0, jump: false, sneak: false, sprint: false, descend: false, flySprint: false },
      { yaw: this.input.yaw, pitch: this.input.pitch },
      !session.ridingCartId && !session.restingBed,
    );
    if (!online.ignoreNetworkSend) {
      const clientSentAt = isDevRuntime() ? performance.now() : undefined;
      online.client.send({
        type: 'input',
        seq: online.inputSeq,
        clientTick: session.playTicks,
        forward: 0,
        right: 0,
        jump: false,
        manualJump: false,
        sneak: false,
        sprint: false,
        descend: false,
        flySprint: false,
        yaw: this.input.yaw,
        pitch: this.input.pitch,
        selectedSlot: session.selectedSlot,
        movementEpoch: online.movementEpoch,
        ...(shouldHoldServerMining({
          buttonDown: this.input.mining,
          finishKey: online.miningFinishKey,
          miningLocked: online.miningLocked,
        }) ? { mining: true } : {}),
        ...(clientSentAt !== undefined ? { clientSentAt } : {}),
      });
      online.lastSentInputSeq = online.inputSeq;
      online.lastSentMeleeSlot = undefined;
      online.lastSentUse = false;
      motionProbe.noteSend(online.inputSeq);
      this.visibilityProbe.noteInputSent();
    }
    predictLocalMove(session.player, session.world, online.prediction,
      session.restingBed ? { ...predicted, resting: true } : predicted);
    this.visibilityProbe.noteTick();
    this.localRender.pushAfterTick({
      x: session.player.position.x,
      y: session.player.position.y,
      z: session.player.position.z,
      vx: session.player.velocity.x,
      vy: session.player.velocity.y,
      vz: session.player.velocity.z,
    });
  }

  private async openAnarchyWorld(): Promise<void> {
    this.ui.showLoading('Открываем Анархию…', 8, 'Локальный мир сервера');
    const existing = await this.worldStore.loadWorld(ANARCHY_WORLD_ID);
    const startup = resolveAnarchyStartup(existing);

    if (startup.action === 'restore') {
      const state = startup.state;
      const assembled = this.assembleSavedWorld(state);
      let inventory: Inventory;
      let bucketOverflow: ItemStack[] = [];
      try {
        const restored = restoreBucketInventory(state.player.inventory);
        inventory = restored.inventory;
        bucketOverflow = restored.overflow;
      } catch (error) {
        console.warn('Anarchy inventory save was invalid; starting empty.', error);
        inventory = new Inventory();
      }
      await this.startSession(state.summary, assembled.world, inventory, state, {
        snapSpawn: false,
        serverWorld: createCanonicalAnarchyServerWorld(startup.spawn, state.serverWorld),
        spawnWorld: assembled.spawnWorld,
        parked: assembled.parked,
        entitySource: assembled.entitySource,
      });
      for (const stack of bucketOverflow) this.spawnDroppedStack(stack);
      return;
    }

    const summary = createAnarchySummary();
    const world = new VoxelWorld(summary.seed);
    world.deferredLighting = true;
    const inventory = new Inventory();
    inventory.addItem('apple', 3);
    const spawn = this.estimateSpawn(world);
    await this.startSession(summary, world, inventory, undefined, {
      spawn,
      snapSpawn: true,
      serverWorld: createCanonicalAnarchyServerWorld(spawn),
    });
    await this.saveSession();
  }

  private async showWorldList(): Promise<void> {
    this.disposeCharacterPreview();
    const worlds = await this.worldStore.listWorlds();
    this.ui.showWorldList(worlds, {
      load: (id) => void this.loadWorld(id),
      create: () => this.ui.showCreateWorld({
        create: (name, seed, mode) => void this.createWorld(name, seed, mode),
        back: () => void this.showWorldList(),
      }),
      delete: async (id) => {
        await this.worldStore.deleteWorld(id);
        await this.showWorldList();
      },
      back: () => this.showMainMenu(),
    });
  }

  private async createWorld(name: string, seed: string, mode: GameMode): Promise<void> {
    const summary = this.worldStore.createSummary(name, seed, mode);
    const world = new VoxelWorld(summary.seed);
    world.deferredLighting = true;
    const inventory = new Inventory();
    if (mode === 'survival') inventory.addItem('apple', 3);
    await this.startSession(summary, world, inventory);
    await this.saveSession();
  }

  private async loadWorld(id: string): Promise<void> {
    this.ui.showLoading('Читаем сохранённый мир…');
    const state = await this.worldStore.loadWorld(id);
    if (!state) {
      this.ui.toast('Сохранение не найдено');
      await this.showWorldList();
      return;
    }
    const assembled = this.assembleSavedWorld(state);
    let inventory: Inventory;
    let bucketOverflow: ItemStack[] = [];
    try {
      const restored = restoreBucketInventory(state.player.inventory);
      inventory = restored.inventory;
      bucketOverflow = restored.overflow;
    } catch (error) {
      console.warn('Inventory save was invalid; starting with an empty inventory.', error);
      inventory = new Inventory();
    }
    await this.startSession(state.summary, assembled.world, inventory, state, {
      spawnWorld: assembled.spawnWorld,
      parked: assembled.parked,
      entitySource: assembled.entitySource,
    });
    for (const stack of bucketOverflow) this.spawnDroppedStack(stack);
  }

  private assembleSavedWorld(state: SerializedWorldState): {
    world: VoxelWorld;
    spawnWorld: VoxelWorld;
    parked?: ParkedDimension;
    entitySource?: SpatialSave;
  } {
    const dimension = parseDimension(state.player.dimension);
    const overworld = new VoxelWorld(state.summary.seed, 'overworld');
    overworld.deferredLighting = true;
    overworld.restore(state);
    const netherState = state.nether;
    const needsNether = dimension === 'nether' || netherState !== undefined;
    const nether = needsNether ? new VoxelWorld(state.summary.seed, 'nether') : undefined;
    if (nether) {
      nether.deferredLighting = true;
      if (netherState) {
        nether.restore({
          timeOfDay: netherState.timeOfDay ?? NETHER_TIME_OF_DAY,
          modifications: netherState.modifications,
          chests: netherState.chests,
          furnaces: netherState.furnaces,
          signs: netherState.signs,
          blockStates: netherState.blockStates,
        });
      }
    }
    if (dimension === 'nether' && nether) {
      return {
        world: nether,
        spawnWorld: overworld,
        parked: {
          dimension: 'overworld',
          world: overworld,
          mobs: (state.mobs ?? []) as SerializedMob[],
          drops: (state.droppedItems ?? []) as SerializedDroppedItem[],
          falling: (state.fallingBlocks ?? []) as SerializedFallingBlock[],
          minecarts: (state.minecarts ?? []) as SerializedMinecart[],
          redstone: state.redstone as SerializedRedstoneState | undefined,
        },
        entitySource: netherState ?? {
          modifications: {},
          chests: {},
          furnaces: {},
          droppedItems: [],
          mobs: [],
          minecarts: [],
          fallingBlocks: [],
        },
      };
    }
    return {
      world: overworld,
      spawnWorld: overworld,
      parked: nether ? {
        dimension: 'nether',
        world: nether,
        mobs: (netherState?.mobs ?? []) as SerializedMob[],
        drops: (netherState?.droppedItems ?? []) as SerializedDroppedItem[],
        falling: (netherState?.fallingBlocks ?? []) as SerializedFallingBlock[],
        minecarts: (netherState?.minecarts ?? []) as SerializedMinecart[],
        redstone: netherState?.redstone as SerializedRedstoneState | undefined,
      } : undefined,
    };
  }

  private async startSession(
    summary: WorldSummary,
    world: VoxelWorld,
    inventory: Inventory,
    restored?: SerializedWorldState,
    options?: {
      spawn?: [number, number, number];
      snapSpawn?: boolean;
      serverWorld?: SerializedServerWorld;
      online?: OnlineAnarchySession;
      spawnWorld?: VoxelWorld;
      parked?: ParkedDimension;
      entitySource?: SpatialSave;
    },
  ): Promise<void> {
    const spatial = options?.entitySource ?? restored;
    this.disposeSession();
    this.ui.showLoading(restored ? 'Восстанавливаем чанки…' : 'Генерируем новый мир…');
    const atlas = this.atlas;
    if (!atlas) throw new Error('Texture atlas is not ready.');
    const itemVisuals = this.itemVisuals;
    if (!itemVisuals) throw new Error('Item visual factory is not ready.');
    const arrowVisuals = this.arrowVisuals;
    if (!arrowVisuals) throw new Error('Arrow visual factory is not ready.');

    const player = new PlayerController();
    const spawn = restored?.player.position ?? options?.spawn ?? this.estimateSpawn(world);
    const safeSpawn = relocateStandingPoseInsidePlayableWorld(world, spawn[0], spawn[1], spawn[2]);
    player.teleport([safeSpawn.x, safeSpawn.y, safeSpawn.z]);
    syncCreativeFlightAllowed(player, summary.mode);
    this.input.setJumpLockAllowed(summary.mode !== 'creative');
    this.input.setMobileSneakFlightHold(mobileSneakFlightHold(summary.mode, player.isFlying));
    if (restored) {
      player.restore({
        position: restored.player.position,
        velocity: restored.player.velocity,
        yaw: restored.player.yaw,
        pitch: restored.player.pitch,
      });
      const safe = relocateStandingPoseInsidePlayableWorld(
        world,
        player.position.x,
        player.position.y,
        player.position.z,
      );
      player.position.set(safe.x, safe.y, safe.z);
      player.previousPosition.copy(player.position);
      this.input.yaw = restored.player.yaw;
      this.input.pitch = restored.player.pitch;
    } else {
      this.input.yaw = 0;
      this.input.pitch = 0;
    }

    const survival = new SurvivalSystem({
      health: restored?.player.health ?? 20,
      hunger: restored?.player.hunger ?? 20,
      saturation: restored?.player.saturation ?? 5,
      isSwordBlocking: () => this.session?.combat.swordBlocking ?? false,
      onDamage: (result) => this.onPlayerDamaged(result),
      onDeath: (source) => this.handleDeath(source),
    });
    const savedServerSpawn = restored?.serverWorld?.spawn ?? options?.serverWorld?.spawn;
    const spawnSource = isFiniteSpawn(savedServerSpawn)
      ? [savedServerSpawn[0], savedServerSpawn[1], savedServerSpawn[2]] as const
      : restored?.player.spawnPoint ?? [safeSpawn.x, safeSpawn.y, safeSpawn.z] as const;
    const spawnWorld = options?.spawnWorld ?? world;
    const safePoint = relocateStandingPoseInsidePlayableWorld(spawnWorld, spawnSource[0], spawnSource[1], spawnSource[2]);
    survival.setSpawnPoint([safePoint.x, safePoint.y, safePoint.z]);
    if (restored && (restored.player.absorption !== undefined || restored.player.absorptionTicks !== undefined)) {
      survival.restore({
        health: survival.health,
        hunger: survival.hunger,
        saturation: survival.saturation,
        exhaustion: survival.exhaustion,
        absorption: restored.player.absorption ?? 0,
        absorptionTicks: restored.player.absorptionTicks,
        airTicks: survival.airTicks,
        fireTicks: survival.fireTicks,
        dead: survival.dead,
        spawnPoint: [...survival.spawnPoint],
      });
    }
    const entityHost = new ThreeEntityHost(this.scene, {
      onBossSound: (event, x, y, z) => this.playWorld(event, x, y, z),
      itemVisuals,
      arrowVisuals,
      ownsItemVisuals: false,
      ownsArrowVisuals: false,
    });
    const redstone = new RedstoneSystem(world, {
      host: entityHost,
      onTntPrimed: ({ position: p }) => {
        if (!this.session?.online) this.playWorld('tnt.prime', p.x, p.y + 0.5, p.z);
      },
      onSourceChanged: (x, _y, z) => world.markBlockDirty(x, z),
    });
    const farming = new FarmingSystem(world, { random: this.simRandom });
    const activePressurePlates = new Set<string>();
    if (spatial?.redstone) {
      try {
        const redstoneState = spatial.redstone as SerializedRedstoneState;
        redstone.restore(redstoneState);
        for (const source of redstoneState.sources) {
          if (source.kind === 'pressure_plate' && source.active) {
            activePressurePlates.add(blockKey(...source.position));
          }
        }
      } catch (error) {
        console.warn('Redstone save was invalid; resetting redstone runtime state.', error);
        redstone.clear();
        activePressurePlates.clear();
      }
    }
    const worldRenderer = new WorldRenderer(
      world,
      atlas,
      (x, y, z) => {
        const worldState = world.getBlockState(x, y, z);
        const redstoneState = redstone.getBlockRenderState(x, y, z);
        if (!worldState && !redstoneState) return undefined;
        return { ...worldState, ...redstoneState };
      },
    );
    worldRenderer.syncClanBanners(this.clanBanners);
    this.scene.add(worldRenderer.group);
    this.worldBorderRenderer?.dispose();
    this.worldBorderRenderer = new WorldBorderRenderer(this.scene);
    const drops = new DroppedItemManager(entityHost, world, {
      onPickup: (stack) => {
        const remainder = inventory.add(stack as ItemStack);
        const accepted = stack.count - (remainder?.count ?? 0);
        if (accepted > 0) {
          this.playLocal('item.pickup');
          this.ui.toast(`Подобрано: ${getItemDefinition(stack.itemId).name}`);
        }
        return accepted;
      },
    });
    if (spatial?.droppedItems) drops.restore(spatial.droppedItems as SerializedDroppedItem[]);
    const falling = new FallingBlockManager(entityHost, world);
    if (spatial?.fallingBlocks) {
      falling.restore(spatial.fallingBlocks as SerializedFallingBlock[]);
    }

    const selectedSlot = clamp(restored?.player.selectedSlot ?? 0, 0, 8);
    survival.setDeathProtection(() => {
      if (summary.mode !== 'survival') return false;
      if (!consumeOffhandTotem(inventory)) return false;
      this.ui.playTotemActivation();
      const actor = this.session?.player;
      if (actor) {
        if (!this.session?.online) this.playWorld('totem.activate', actor.position.x, actor.position.y + 1, actor.position.z);
        this.session?.totemParticles.burst(
          actor.position.x,
          actor.position.y + 1,
          actor.position.z,
          { firstPerson: true },
        );
      }
      return true;
    });
    const mobs = new MobManager(entityHost, world, {
      maxMobs: isCoarsePointer() ? 24 : 40,
      passiveCap: isCoarsePointer() ? 10 : 16,
      hostileCap: isCoarsePointer() ? 14 : 24,
      maxProjectiles: isCoarsePointer() ? 20 : 40,
      automaticSpawning: !options?.online,
      random: this.simRandom,
      onArrowBlockHit: (x, y, z) => this.playWorld('arrow.hit', x + 0.5, y + 0.5, z + 0.5),
      onPersistentStateChanged: () => { void this.saveSession(); },
    });
    if (world.kind === 'nether') mobs.setSpawnProfile('nether');
    if (spatial?.mobs) mobs.restore(spatial.mobs as SerializedMob[]);
    const combat = new CombatSystem({
      heldItemId: inventory.getSlot(selectedSlot)?.itemId,
      offhandItemId: inventory.offhand?.itemId,
    });
    const minecarts = new MinecartManager(entityHost, world);
    if (spatial?.minecarts) minecarts.restore(spatial.minecarts as SerializedMinecart[]);
    const arrows = new PlayerArrowManager(entityHost, world, mobs, {
      minecarts,
      random: this.simRandom,
      onBlockHit: (x, y, z, flaming) => {
        const session = this.session;
        this.playWorld('arrow.hit', x + 0.5, y + 0.5, z + 0.5);
        if (!session || !flaming) return;
        if (flamingArrowBlockHit(session.world.getBlock(x, y, z, false)) === 'prime_tnt') {
          session.redstone.primeTnt(x, y, z);
        }
      },
      onMobHit: (accepted, position) => {
        if (accepted) this.playWorld('combat.hit', position.x, position.y + 0.9, position.z);
      },
      onMinecartHit: (cart, flaming) => {
        const session = this.session;
        if (!session || !flaming) return;
        igniteMinecartTntFromFireArrow(session.minecarts, session.redstone, cart);
      },
    });
    const fireworks = new FireworkManager(world, (event, p) => this.playWorld(event, p.x, p.y, p.z));
    const fireworkVisuals = new FireworkVisuals();
    this.scene.add(fireworkVisuals.group);
    const totemParticles = new TotemParticles();
    this.scene.add(totemParticles.group);
    const combatParticles = new CombatHitParticles();
    this.scene.add(combatParticles.group);
    const playerVisual = new PlayerVisual(
      this.playerSkins,
      this.playerSkinGeometries,
      itemVisuals,
      this.playerAppearance,
      {
        armorResources: {
          materials: this.playerArmorMaterials,
          geometries: this.playerArmorGeometries,
        },
      },
    );
    this.scene.add(playerVisual.root);

    this.emitterCensus.reset();
    this.session = {
      summary,
      dimension: world.kind,
      world,
      worldRenderer,
      player,
      playerVisual,
      cameraCollision: worldCameraCollisionSource(world),
      survival,
      combat,
      inventory,
      portalChest: {
        slots: normalizePortalChestSlots(restored?.player.portalChest),
      },
      viewedInventory: { slots: Array.from({ length: 41 }, () => null) },
      drops,
      falling,
      mobs,
      arrows,
      fireworks,
      fireworkVisuals,
      totemParticles,
      combatParticles,
      minecarts,
      entityHost,
      redstone,
      farming,
      activePressurePlates,
      selectedSlot,
      miningProgress: 0,
      foodUseTicks: 0,
      bowUseTicks: 0,
      playTicks: Math.floor(summary.playTimeSeconds * TICK_RATE),
      lastAutosaveTick: 0,
      leafBreaksTowardApple: 0,
      serverWorld: restored?.serverWorld ?? options?.serverWorld,
      online: options?.online,
      parked: options?.parked,
    };
    this.canvas.dataset.hotbar = String(this.session.selectedSlot);
    const startingHeld = inventory.getSlot(this.session.selectedSlot);
    this.firstPerson?.setHeldItems(startingHeld?.itemId, getItemEnchantment(startingHeld) !== undefined);
    playerVisual.setHeldItem(startingHeld?.itemId, getItemEnchantment(startingHeld) !== undefined);
    this.deathShown = false;
    this.onlineRespawnPending = false;
    this.syncLocalRenderFromPlayer();
    this.beginWorldLoading(options?.snapSpawn ?? !restored);
  }

  private syncLocalRenderFromPlayer(): void {
    this.audio.stopWaterLoop();
    this.meleeClicks.clear();
    this.offlineVisualSwingsConsumed = 0;
    const player = this.session?.player;
    if (!player) return;
    this.localRender.reset({
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      vx: player.velocity.x,
      vy: player.velocity.y,
      vz: player.velocity.z,
    });
  }

  private estimateSpawn(world: VoxelWorld): [number, number, number] {
    return estimateWorldSpawn(world);
  }

  private snapPlayerToTerrain(): void {
    const session = this.session;
    if (!session) return;
    const originX = Math.floor(session.player.position.x);
    const originZ = Math.floor(session.player.position.z);
    const tryColumn = (x: number, z: number): boolean => {
      if (!gameplayMayMutateBlock(x, z)) return false;
      const column = session.world.generator.columnAt(x, z);
      if (column.biome === 'desert' || column.height <= SEA_LEVEL) return false;
      const surface = session.world.surfaceY(x, z);
      const floor = session.world.getBlock(x, surface, z);
      const expectedFloor = column.biome === 'snowy_plains' ? BlockId.SnowBlock : BlockId.GrassBlock;
      if (floor !== expectedFloor) return false;
      if (session.world.isSolid(x, surface + 1, z) || session.world.isSolid(x, surface + 2, z)) return false;
      session.player.teleport([x + 0.5, surface + 1.01, z + 0.5]);
      this.syncLocalRenderFromPlayer();
      return true;
    };
    if (tryColumn(originX, originZ)) return;
    for (let radius = 1; radius <= 24; radius += 1) {
      for (let z = -radius; z <= radius; z += 1) {
        for (let x = -radius; x <= radius; x += 1) {
          if (Math.abs(x) !== radius && Math.abs(z) !== radius) continue;
          if (tryColumn(originX + x, originZ + z)) return;
        }
      }
    }
  }

  private beginWorldLoading(snapSpawn = false): void {
    const session = this.session;
    if (!session) return;
    const meshRadius = quietWorldRenderDistance(initialReadyChunkRadius(this.settings.renderDistance));
    const generateRadius = lightingHaloRadius(meshRadius);
    this.worldLoad = {
      centerX: Math.floor(session.player.position.x),
      centerZ: Math.floor(session.player.position.z),
      radius: meshRadius,
      generateRadius,
      phase: 'generate',
      generateTotal: chunksInSquareRadius(generateRadius),
      generated: 0,
      lit: 0,
      meshed: 0,
      warmedUp: false,
      snapSpawn,
    };
    this.lastLoadPercent = 8;
    this.lifecycle.setState('LOADING_WORLD');
    this.ui.showLoading('Загрузка мира', this.lastLoadPercent);
    this.input.releasePointerLock();
  }

  private processWorldLoading(frameStart: number): void {
    const session = this.session;
    const load = this.worldLoad;
    if (!session || !load) return;
    try {
      this.processWorldJobs(frameStart, true);
      const progress = countInitialAreaProgress(
        session.world,
        (key) => session.worldRenderer.hasChunk(key),
        load.centerX,
        load.centerZ,
        load.radius,
        load.generateRadius,
      );
      load.generated = progress.generated;
      load.lit = progress.lit;
      load.meshed = progress.meshed;
      const ready = initialAreaReady(
        session.world,
        (key) => session.worldRenderer.hasChunk(key),
        load.centerX,
        load.centerZ,
        load.radius,
        load.generateRadius,
      );
      if (ready && !load.warmedUp) {
        load.phase = 'warmup';
        this.warmupRenderer();
        load.warmedUp = true;
      } else if (ready && load.warmedUp) {
        load.phase = 'ready';
      } else if (session.world.unlitChunkCount > 0 && load.generated >= load.generateTotal) {
        load.phase = 'light';
      } else if (load.generated >= load.generateTotal) {
        load.phase = 'mesh';
      } else load.phase = 'generate';
      this.noteMeshStall(session, load.phase, progress);

      const snapshot: WorldLoadSnapshot = {
        phase: load.phase,
        generated: load.generated,
        generateTotal: load.generateTotal,
        lit: Math.max(0, load.lit),
        litTotal: load.generateTotal,
        meshed: load.meshed,
        meshTotal: chunksInSquareRadius(load.radius),
        error: load.error,
      };
      this.lastLoadPercent = load.phase === 'ready'
        ? 100
        : monotonicPercent(this.lastLoadPercent, worldLoadPercent(snapshot));
      const view = worldLoadView(snapshot, this.lastLoadPercent);
      this.ui.updateWorldLoading(view.label, view.percent, view.detail);
      if (load.phase === 'ready') {
        if (load.snapSpawn) this.snapPlayerToTerrain();
        this.worldLoad = undefined;
        this.enterPlaying();
        this.maybeRunPerfScenario();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('World loading failed.', error);
      load.phase = 'error';
      load.error = message;
      this.worldLoad = undefined;
      this.lifecycle.setState('MENU');
      this.ui.showWorldLoadError(message, () => void this.showWorldList());
    }
  }

  private noteMeshStall(
    session: GameSession,
    phase: string,
    progress: { generated: number; lit: number; meshed: number; meshTotal: number },
  ): void {
    const stalled = phase === 'mesh' && progress.meshed < progress.meshTotal;
    if (!stalled) {
      this.meshStallFrames = 0;
      return;
    }
    this.meshStallFrames += 1;
    if (this.meshStallFrames !== 1 && this.meshStallFrames % 120 !== 0) return;
    let cleanUnmeshed = 0;
    const originCx = Math.floor(session.player.position.x / 16);
    const originCz = Math.floor(session.player.position.z / 16);
    for (const chunk of session.world.chunks.values()) {
      const key = `${chunk.x},${chunk.z}`;
      if (Math.max(Math.abs(chunk.x - originCx), Math.abs(chunk.z - originCz)) > 8) continue;
      if (!chunk.dirty && !session.worldRenderer.hasChunk(key)) cleanUnmeshed += 1;
    }
    console.warn(
      `[world-load] geometry stalled phase=${phase} dimension=${session.dimension} kind=${session.world.kind}`
      + ` chunks=${session.world.chunks.size} generated=${progress.generated} lit=${progress.lit}`
      + ` meshed=${progress.meshed}/${progress.meshTotal} pendingMesh=${session.world.pendingMeshJobs}`
      + ` unlit=${session.world.unlitChunkCount} cleanUnmeshed=${cleanUnmeshed}`
      + ` frames=${this.meshStallFrames}`,
    );
  }

  private warmupRenderer(): void {
    const session = this.session;
    if (!session) return;
    this.camera.position.set(
      session.player.position.x,
      session.player.position.y + session.player.eyeHeight,
      session.player.position.z,
    );
    applyImmediateRenderLook(this.camera, this.input);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  private processWorldJobs(frameStart: number, loading: boolean): void {
    const session = this.session;
    if (!session) return;
    const originX = loading ? this.worldLoad?.centerX ?? session.player.position.x : session.player.position.x;
    const originZ = loading ? this.worldLoad?.centerZ ?? session.player.position.z : session.player.position.z;
    const viewDistance = quietWorldRenderDistance(this.settings.renderDistance);
    const meshRadius = loading
      ? this.worldLoad?.radius ?? viewDistance
      : viewDistance;
    const generateRadius = loading
      ? this.worldLoad?.generateRadius ?? lightingHaloRadius(meshRadius)
      : lightingHaloRadius(meshRadius);
    session.world.setViewCenter(originX, originZ, meshRadius);
    this.jobFrame = emptyJobFrameCounters();
    this.lastMeshActiveKey = null;
    const inspect = this.profiler.enabled;
    const inspectNow = inspect ? performance.now() : 0;
    const maxBudget = loading ? WORLD_LOADING_JOB_BUDGET_MS : WORLD_JOB_BUDGET_MS;
    const budget = adaptiveJobBudgetMs(
      performance.now() - frameStart,
      loading ? 12 : TARGET_FRAME_MS,
      maxBudget,
      loading ? 1 : 0.35,
    );
    if (budget <= 0 && !loading) {
      this.jobFrame.lightingOnlyDueToBudget = true;
      discardObsoletePendingMesh(session.world, originX, originZ, meshRadius);
      this.lastLightMs += this.runLightingJobs(session, WORLD_LIGHT_BUDGET_MS, originX, originZ, inspect, inspectNow);
      const urgentStart = performance.now();
      this.lastChunkMeshJobs = this.drainUrgentMutationMesh(session, originX, originZ);
      this.lastMeshMs += performance.now() - urgentStart;
      return;
    }
    const jobStart = performance.now();
    let generated = 0;
    let meshed = 0;
    let urgentMeshed = 0;

    const missing = missingChunkCoords(
      session.world,
      originX,
      originZ,
      generateRadius,
      lightingUnlockNeighborKeys(
        session.world,
        floorDiv(originX, 16),
        floorDiv(originZ, 16),
        meshRadius,
        generateRadius,
      ),
    );
    if (inspect) {
      for (const coord of missing) this.streamingTrace.mark('requested', coord.x, coord.z, inspectNow);
    }
    const generateLimit = loading ? 8 : 1;
    const generateBudget = Math.max(budget, loading ? 1 : 0);
    session.world.discardObsoleteGeneration(originX, originZ, generateRadius);
    let genWork = 0;
    for (const coord of missing) {
      if (generated >= generateLimit) break;
      if (generateBudget > 0 && performance.now() - jobStart >= generateBudget && genWork > 0) break;
      if (inspect) {
        this.jobFrame.genAttempted += 1;
        this.streamingTrace.mark('generationStarted', coord.x, coord.z, performance.now());
      }
      const genStart = performance.now();
      const remaining = Math.max(0.25, generateBudget - (performance.now() - jobStart));
      const result = session.world.continueGeneration(coord.x, coord.z, remaining, {
        maxColumns: loading ? 64 : 16,
      });
      this.lastGenerateMs += performance.now() - genStart;
      if (result.advanced) genWork += 1;
      if (!result.done) break;
      generated += 1;
      if (inspect) {
        this.jobFrame.genCompleted += 1;
        const doneAt = performance.now();
        this.streamingTrace.mark('generated', coord.x, coord.z, doneAt);
        this.streamingTrace.mark('meshQueued', coord.x, coord.z, doneAt);
      }
    }
    this.lastChunkGenerationJobs = generated + (genWork > generated ? 1 : 0);

    const lightBudget = loading ? WORLD_LOADING_LIGHT_BUDGET_MS : WORLD_LIGHT_BUDGET_MS;
    this.lastLightMs += this.runLightingJobs(session, lightBudget, originX, originZ, inspect, inspectNow);
    if (!loading) {
      const urgentStart = performance.now();
      urgentMeshed = this.drainUrgentMutationMesh(session, originX, originZ);
      this.lastMeshMs += performance.now() - urgentStart;
    }

    const playerCx = floorDiv(originX, 16);
    const playerCz = floorDiv(originZ, 16);
    const now = performance.now();
    if (inspect && (playerCx !== this.lastStreamChunkX || playerCz !== this.lastStreamChunkZ)) {
      this.syncInspectWantedPeriods(session, playerCx, playerCz, meshRadius, generateRadius, now);
    }
    this.lastStreamChunkX = playerCx;
    this.lastStreamChunkZ = playerCz;
    discardObsoletePendingMesh(session.world, originX, originZ, meshRadius);
    queueChunksMissingMesh(
      session.world,
      (key) => session.worldRenderer.hasChunk(key),
      originX,
      originZ,
      meshRadius,
    );

    const velocity = session.player.velocity;
    const readyJobs = collectReadyMeshJobs(
      session.world,
      originX,
      originZ,
      meshRadius,
      now,
      velocity.x,
      velocity.z,
    );
    const defaultMeshLimit = loading ? 4 : (isCoarsePointer() ? 1 : 2);
    const plan = planMeshFrame({
      loading,
      generatedThisFrame: genWork > 0,
      consecutiveGenWithoutMesh: this.genWithoutMeshStreak,
      readyJobs,
      defaultMeshLimit,
      frameElapsedMs: now - frameStart,
    });
    this.jobFrame.meshReady = plan.ready;
    this.jobFrame.meshUrgent = plan.urgent;
    this.jobFrame.meshOldestReadyAgeMs = plan.oldestReadyAgeMs;
    this.jobFrame.meshStarvationAvoided = plan.starvationAvoided;
    this.jobFrame.meshSkippedFrame = plan.skipMesh;
    this.jobFrame.meshSkippedDueToGenSeparation = !loading && genWork > 0 && plan.skipMesh;

    if (plan.skipMesh || plan.meshLimit <= 0) {
      if (!loading && genWork > 0) this.genWithoutMeshStreak += 1;
      else this.genWithoutMeshStreak = 0;
      this.lastChunkMeshJobs = urgentMeshed;
      return;
    }

    const meshBudget = Math.max(0.5, (loading ? WORLD_LOADING_JOB_BUDGET_MS : WORLD_JOB_BUDGET_MS) - (performance.now() - jobStart));
    const meshStart = performance.now();
    const meshCounters = inspect ? { attempted: 0, completed: 0, skippedBlocked: 0, sections: 0 } : undefined;
    meshed = session.worldRenderer.rebuildDirty(
      plan.meshLimit,
      meshBudget,
      originX,
      originZ,
      {
        meshRadius,
        requireNeighborLight: true,
        counters: meshCounters,
        dirX: velocity.x,
        dirZ: velocity.z,
        maxSections: loading ? 12 : 3,
        onMeshStart: inspect
          ? (chunk) => {
            this.lastMeshActiveKey = inspectChunkKey(chunk.x, chunk.z);
            this.streamingTrace.mark('meshStarted', chunk.x, chunk.z, performance.now());
          }
          : undefined,
        onMeshComplete: (chunk) => {
          const doneAt = performance.now();
          if (inspect) {
            this.streamingTrace.mark('meshed', chunk.x, chunk.z, doneAt);
            this.streamingTrace.mark('visible', chunk.x, chunk.z, doneAt);
            const stamps = this.streamingTrace.timestamps(chunk.x, chunk.z);
            if (stamps.litAt !== undefined && stamps.meshStartedAt !== undefined) {
              this.litToMeshWaits.add(stamps.meshStartedAt - stamps.litAt);
            }
            if (stamps.meshStartedAt !== undefined) this.meshDurations.add(doneAt - stamps.meshStartedAt);
            if (stamps.requestedAt !== undefined) this.requestToVisibleWaits.add(doneAt - stamps.requestedAt);
            if (stamps.generatedAt !== undefined) this.generatedToVisibleWaits.add(doneAt - stamps.generatedAt);
            const wantedVisible = wantedToVisibleSampleMs(stamps, doneAt);
            if (wantedVisible !== null) this.wantedToVisibleWaits.add(wantedVisible);
            const readyWanted = readyWantedToMeshSampleMs(stamps);
            if (readyWanted !== null) this.readyWantedToMeshWaits.add(readyWanted);
          }
        },
      },
    );
    this.lastMeshMs += performance.now() - meshStart;
    this.lastChunkMeshJobs = meshed + urgentMeshed;
    this.genWithoutMeshStreak = meshed > 0 || genWork === 0 ? 0 : this.genWithoutMeshStreak + 1;
    if (meshCounters) {
      this.jobFrame.meshAttempted = meshCounters.attempted;
      this.jobFrame.meshCompleted = meshCounters.completed;
      this.jobFrame.meshSkippedBlocked = meshCounters.skippedBlocked;
    }
  }

  private queueUrgentMutationMesh(session: GameSession, keys: readonly string[]): void {
    if (!session.online || keys.length === 0) return;
    for (const key of keys) session.online.urgentMeshKeys.add(key);
    motionProbe.noteChunkUpdate();
  }

  private drainUrgentMutationMesh(session: GameSession, originX: number, originZ: number): number {
    const keys = session.online?.urgentMeshKeys;
    if (!keys || keys.size === 0) return 0;
    const rebuilt = session.worldRenderer.rebuildDirty(
      URGENT_MUTATION_MESH_LIMIT,
      URGENT_MUTATION_MESH_BUDGET_MS,
      originX,
      originZ,
      {
        requireNeighborLight: false,
        allowPendingLighting: true,
        preferKeys: keys,
      },
    );
    for (const key of [...keys]) {
      const comma = key.indexOf(',');
      const cx = Number(key.slice(0, comma));
      const cz = Number(key.slice(comma + 1));
      const chunk = session.world.getChunk(cx, cz, false);
      if (!chunk || (!chunk.dirty && !chunk.lightMeshStale)) keys.delete(key);
    }
    return rebuilt;
  }

  private runLightingJobs(
    session: GameSession,
    budgetMs: number,
    originX: number,
    originZ: number,
    inspect: boolean,
    inspectNow: number,
  ): number {
    const beforeReady = inspect ? this.snapshotLitKeys(session) : undefined;
    const beforeActive = inspect ? this.snapshotLightingActiveKeys(session) : undefined;
    const counters = inspect ? { attempted: 0, completed: 0, yielded: 0, blocked: 0 } : undefined;
    if (inspect) {
      for (const chunk of session.world.chunks.values()) {
        if (!chunk.lightingReady) this.streamingTrace.mark('lightQueued', chunk.x, chunk.z, inspectNow);
      }
    }
    const elapsed = processDeferredLighting(session.world, budgetMs, originX, originZ, counters);
    if (inspect && counters) {
      this.jobFrame.lightAttempted = counters.attempted;
      this.jobFrame.lightCompleted = counters.completed;
      this.jobFrame.lightYielded = counters.yielded;
      this.jobFrame.lightBlocked = counters.blocked;
      const afterActive = this.snapshotLightingActiveKeys(session);
      for (const key of afterActive) {
        if (!beforeActive?.has(key)) {
          const { cx, cz } = parseChunkKey(key);
          this.streamingTrace.mark('lightStarted', cx, cz, performance.now());
        }
      }
      if (counters.yielded > 0) {
        const owner = lightingFloodOwner(session.world);
        if (owner && owner !== LIGHT_FLOOD_REGION && owner !== LIGHT_FLOOD_ADD_EMITTER) {
          const { cx, cz } = parseChunkKey(owner);
          this.streamingTrace.mark('lightYielded', cx, cz, performance.now());
        }
      }
      for (const chunk of session.world.chunks.values()) {
        const key = inspectChunkKey(chunk.x, chunk.z);
        if (chunk.lightingReady && !beforeReady?.has(key)) {
          this.streamingTrace.mark('lit', chunk.x, chunk.z, performance.now());
        }
      }
    }
    return elapsed;
  }

  private snapshotLitKeys(session: GameSession): Set<string> {
    const keys = new Set<string>();
    for (const chunk of session.world.chunks.values()) {
      if (chunk.lightingReady) keys.add(inspectChunkKey(chunk.x, chunk.z));
    }
    return keys;
  }

  private snapshotLightingActiveKeys(session: GameSession): Set<string> {
    const keys = new Set<string>();
    const owner = lightingFloodOwner(session.world);
    for (const chunk of session.world.chunks.values()) {
      const key = inspectChunkKey(chunk.x, chunk.z);
      if (lightingIsActive(chunk.lightingReady, chunk.skyFillCursor, chunk.blockScanCursor, owner, key)) {
        keys.add(key);
      }
    }
    return keys;
  }

  private syncInspectWantedPeriods(
    session: GameSession,
    playerCx: number,
    playerCz: number,
    meshRadius: number,
    generateRadius: number,
    now: number,
  ): void {
    const nextWanted = new Set<string>();
    const syncOne = (cx: number, cz: number, inMeshWanted: boolean, inGenerationWanted: boolean): void => {
      const key = inspectChunkKey(cx, cz);
      const chunk = session.world.chunks.get(key);
      const stamps = this.streamingTrace.record(cx, cz);
      const lightingReady = chunk?.lightingReady === true;
      const visible = session.worldRenderer.hasChunk(key);
      const contextReady = chunk
        ? lightContextReady(session.world, chunk, playerCx, playerCz, generateRadius)
        : false;
      const result = syncWantedPeriod(stamps, {
        inMeshWanted,
        inGenerationWanted,
        inLightHalo: inGenerationWanted,
        generated: Boolean(chunk),
        lightingReady,
        lightContextReady: contextReady,
        visible,
        distance: chebyshev(cx, cz, playerCx, playerCz),
        now,
      });
      if (result.enteredMeshWanted) this.streamingTrace.mark('enteredMeshWanted', cx, cz, now);
      if (result.leftMeshWanted) this.streamingTrace.mark('leftMeshWanted', cx, cz, now);
      if (result.becameReadyWhileWanted) this.streamingTrace.mark('readyWhileWanted', cx, cz, now);
    };

    for (let dz = -generateRadius; dz <= generateRadius; dz += 1) {
      for (let dx = -generateRadius; dx <= generateRadius; dx += 1) {
        const cx = playerCx + dx;
        const cz = playerCz + dz;
        const inMeshWanted = chebyshev(cx, cz, playerCx, playerCz) <= meshRadius;
        if (inMeshWanted) nextWanted.add(inspectChunkKey(cx, cz));
        syncOne(cx, cz, inMeshWanted, true);
      }
    }
    for (const key of this.lastInspectMeshWanted) {
      if (nextWanted.has(key)) continue;
      const { cx, cz } = parseChunkKey(key);
      const inGenerationWanted = chebyshev(cx, cz, playerCx, playerCz) <= generateRadius;
      syncOne(cx, cz, false, inGenerationWanted);
    }
    if (this.inspectFreeze) {
      const { cx, cz } = this.inspectFreeze;
      const dist = chebyshev(cx, cz, playerCx, playerCz);
      if (dist > generateRadius) {
        syncOne(cx, cz, false, false);
      }
    }
    this.lastInspectMeshWanted = nextWanted;
  }

  private refreshStreamingInspector(session: GameSession, now: number): void {
    const originX = session.player.position.x;
    const originZ = session.player.position.z;
    const meshRadius = this.settings.renderDistance;
    const generateRadius = lightingHaloRadius(meshRadius);
    const playerCx = floorDiv(Math.floor(originX), 16);
    const playerCz = floorDiv(Math.floor(originZ), 16);
    const look = session.player.viewDirection();
    if (this.profiler.enabled) {
      for (const key of session.world.pendingMesh) {
        const { cx, cz } = parseChunkKey(key);
        this.streamingTrace.mark('meshQueued', cx, cz, now);
        this.streamingTrace.mark('requested', cx, cz, now);
      }
      for (let dz = -generateRadius; dz <= generateRadius; dz += 1) {
        for (let dx = -generateRadius; dx <= generateRadius; dx += 1) {
          this.streamingTrace.mark('requested', playerCx + dx, playerCz + dz, now);
        }
      }
      this.syncInspectWantedPeriods(session, playerCx, playerCz, meshRadius, generateRadius, now);
    }
    const view = {
      world: session.world,
      hasMesh: (key: string) => session.worldRenderer.hasChunk(key),
      originX,
      originZ,
      meshRadius,
      generateRadius,
      playerCx,
      playerCz,
      lookX: look.x,
      lookZ: look.z,
      velocityX: session.player.velocity.x,
      velocityZ: session.player.velocity.z,
      flying: session.player.isFlying,
      jobFrame: this.jobFrame,
      freeze: this.inspectFreeze,
      now,
    };
    const snap = captureStreamingSnapshot(view, this.streamingTrace, this.lastMeshActiveKey);
    this.overlayCategories = snap.overlay;
    this.overlayRevision += 1;
    this.lastFrontTarget = snap.front ? { cx: snap.front.cx, cz: snap.front.cz } : { cx: playerCx, cz: playerCz };
    const keep = new Set<string>();
    if (this.inspectFreeze) keep.add(inspectChunkKey(this.inspectFreeze.cx, this.inspectFreeze.cz));
    if (snap.front) keep.add(inspectChunkKey(snap.front.cx, snap.front.cz));
    keep.add(inspectChunkKey(playerCx, playerCz));
    this.streamingTrace.evictFar(playerCx, playerCz, generateRadius + 4, keep);

    if (this.profiler.enabled) {
      const queues = collectStreamingQueues(view);
      const starvation = { current: null as { cx: number; cz: number; waitMs: number } | null };
      const consider = (cx: number, cz: number): void => {
        const key = inspectChunkKey(cx, cz);
        const visible = session.worldRenderer.hasChunk(key);
        if (visible) {
          this.slowArmed.delete(key);
          return;
        }
        const inspected = inspectStreamingChunk(view, cx, cz, queues, this.streamingTrace, this.lastMeshActiveKey);
        const wait = openReadyWantedWaitMs(inspected.latency);
        if (wait !== null && shouldWarnReadyMeshWait(wait, false)) {
          if (!starvation.current || wait > starvation.current.waitMs) {
            starvation.current = { cx, cz, waitMs: wait };
          }
        }
        const captured = maybeSlowSnapshot(
          inspected,
          snap.horizon,
          snap.gen.pending,
          snap.light.pending,
          snap.mesh.pending,
          now,
          this.slowArmed.has(key),
        );
        if (!captured) return;
        this.slowArmed.add(key);
        this.slowSnapshots = pushSlowSnapshot(this.slowSnapshots, captured);
      };
      if (snap.front) consider(snap.front.cx, snap.front.cz);
      for (let dz = -meshRadius; dz <= meshRadius; dz += 1) {
        for (let dx = -meshRadius; dx <= meshRadius; dx += 1) {
          if (snap.front && snap.front.cx === playerCx + dx && snap.front.cz === playerCz + dz) continue;
          consider(playerCx + dx, playerCz + dz);
        }
      }
      if (starvation.current) {
        const previous = this.lastReadyMeshWaitWarn;
        const found = starvation.current;
        const same = previous !== null && previous.cx === found.cx && previous.cz === found.cz;
        this.lastReadyMeshWaitWarn = {
          cx: found.cx,
          cz: found.cz,
          waitMs: found.waitMs,
          atMs: same && previous ? previous.atMs : now,
        };
      }
      this.inspectorHud = formatStreamingHud(snap, this.slowSnapshots.at(-1) ?? null, now, {
        readyMeshWaitWarn: this.lastReadyMeshWaitWarn,
        litToMesh: this.litToMeshWaits.snapshot(),
        requestToVisible: this.requestToVisibleWaits.snapshot(),
        generatedToVisible: this.generatedToVisibleWaits.snapshot(),
        wantedToVisible: this.wantedToVisibleWaits.snapshot(),
        readyWantedToMesh: this.readyWantedToMeshWaits.snapshot(),
        fluid: session.world.fluidHudStats(),
        lightOrigins: session.world.lightOriginCounts,
      });
    }
  }

  private maybeRunPerfScenario(): void {
    if (!this.perfScenario || !this.session) return;
    if (this.perfScenario === 'CREATIVE_BREAK_STRESS') this.runCreativeBreakStress();
    if (this.perfScenario === 'MOB_SMOOTHNESS') this.runMobSmoothnessSample();
  }

  private runCreativeBreakStress(): void {
    const session = this.session;
    if (!session) return;
    const originX = Math.floor(session.player.position.x);
    const originY = Math.floor(session.player.position.y);
    const originZ = Math.floor(session.player.position.z);
    const marksBefore = session.world.meshDirtyMarks;
    const lightBefore = session.world.lightQueueMarks;
    const mutations = [];
    for (let index = 0; index < 100; index += 1) {
      mutations.push({
        x: originX + (index % 10),
        y: originY,
        z: originZ + Math.floor(index / 10) + 2,
        block: session.world.getBlock(originX + (index % 10), originY, originZ + Math.floor(index / 10) + 2),
      });
    }
    const started = performance.now();
    for (const mutation of mutations) {
      session.world.applyBlockBatch([{ x: mutation.x, y: mutation.y, z: mutation.z, block: BlockId.Air }], {
        deferLighting: true,
      });
    }
    const queued = performance.now() - started;
    const lightMs = session.world.flushLighting();
    console.info('[perf] CREATIVE_BREAK_STRESS', {
      edits: mutations.length,
      queuedMs: Number(queued.toFixed(2)),
      lightMs: Number(lightMs.toFixed(2)),
      meshDirtyMarks: session.world.meshDirtyMarks - marksBefore,
      pendingMesh: session.world.pendingMeshJobs,
      lightQueueMarks: session.world.lightQueueMarks - lightBefore,
      pendingLight: session.world.pendingLightJobs,
    });
  }

  private runMobSmoothnessSample(): void {
    const session = this.session;
    if (!session) return;
    const spawn = session.player.position.clone();
    spawn.x += 3;
    const mob = session.mobs.spawn('cow', spawn, { force: true, velocity: new THREE.Vector3(0, 0, 2) });
    if (!mob) return;
    session.mobs.interpolateVisuals(0.5);
    console.info('[perf] MOB_SMOOTHNESS', {
      sim: [mob.position.x, mob.position.z],
      visual: mob.visual
        ? [mob.visual.position.x, mob.visual.position.z]
        : [mob.position.x, mob.position.z],
    });
  }

  private enterPlaying(): void {
    this.cancelLocalEmote();
    this.session?.worldRenderer.setOpenChest(undefined);
    this.ui.closeAuction();
    this.ui.closeClan();
    this.ui.closeBuyer();
    this.ui.closeGameMenu();
    this.ui.closeTrade();
    this.ui.closeInventory();
    this.ui.closeChat();
    this.ui.closeHologramEditor();
    this.input.clearHeldKeys();
    this.ui.hidePointerLockFallback();
    this.ui.enterGame();
    this.lifecycle.endOnlineRespawnRestore();
    this.lifecycle.setState(lifecycleAfterWorldSessionEnter(this.lifecycle.state));
    this.previousTime = performance.now();
    this.accumulator = 0;
    if (import.meta.env.MODE === 'crowd-dev' && this.session && !this.crowdBench) {
      const session = this.session;
      void import('../dev/CrowdBench').then(({ CrowdBench }) => {
        if (this.session !== session || this.crowdBench) return;
        this.crowdBench = new CrowdBench({
          renderer: this.renderer, scene: this.scene, camera: this.camera, batches: session.entityHost.batches,
          origin: () => session.player.position, world: () => session.world,
          visual: appearance => this.remoteVisual(appearance),
        });
      });
    }
    if (import.meta.env.DEV && !this.polishQaDispose && this.session?.summary.seed === 'interaction-support-polish'
      && new URLSearchParams(location.search).get('polishQa') === '1') {
      const session = this.session;
      this.polishQaDispose = () => {};
      void import('../dev/GameplayPolishQa').then(({ mountGameplayPolishQa }) => {
        if (this.session !== session) return;
        this.polishQaDispose = mountGameplayPolishQa(session, this.input, {
          use: () => {
            this.ui.hidePointerLockFallback();
            const aim = this.sampleLocalAim(session);
            session.target = session.world.raycast(aim.origin, aim.direction, PLAYER_REACH);
            this.useTargetOrItem();
          },
          break: () => {
            this.ui.hidePointerLockFallback();
            const aim = this.sampleLocalAim(session);
            session.target = session.world.raycast(aim.origin, aim.direction, PLAYER_REACH);
            this.breakTarget();
          },
        });
      });
    }
  }

  /** Close the inventory modal and restore desktop mouse-look. */
  private closeInventoryAndResumeLook(): void {
    this.openContainerCell = undefined;
    this.closeOpenChestAudio();
    this.session?.worldRenderer.setOpenChest(undefined);
    if (this.session?.online) {
      this.session.online.client.send({ type: 'inventory_action', action: 'close' });
      this.ui.closeInventory(false);
    } else {
      this.ui.closeInventory();
    }
    this.resumeLookIfNoOverlay();
  }

  /** Resume from pause/settings and restore desktop mouse-look. Opening pause does not use this. */
  private resumeFromPause(): void {
    this.enterPlaying();
    this.input.tryRequestPointerLock();
  }

  private openPauseMenu(): void {
    this.cancelLocalEmote();
    this.ui.hidePointerLockFallback();
    if (openingPauseMenuPausesSimulation()) this.lifecycle.setState('PAUSED');
    const session = this.session;
    if (session?.online) {
      if (session.online.miningLocked && !session.online.miningFinishKey) {
        this.sendOnlineMiningAbort(session);
      }
      session.miningProgress = 0;
      session.miningTarget = undefined;
      resetOnlineMiningGate(session.online);
      this.sendOnlineIdle(session);
    } else void this.saveSession();
    this.presentPauseMenu();
  }

  /** Shared pause actions for the first open and for returns from Settings or Wiki. */
  private pauseMenuActions(): PauseActions {
    const session = this.session;
    return {
      resume: () => this.resumeFromPause(),
      settings: () => {
        this.screenBeforeSettings = 'pause';
        this.showSettings();
      },
      saveAndQuit: () => void this.saveAndQuit(),
      ...(!session?.online ? {
        spawn: () => {
          if (!this.session) return;
          const loading = this.returnLocalToSpawn(this.session, false);
          if (!loading) this.resumeFromPause();
        },
      } : {
        subscriptionBonus: {
          maxChannelUrl: configuredMaxChannelUrl(),
          open: () => this.openSubscriptionBonusChannel(),
          claim: () => this.claimSubscriptionBonus(),
          retry: () => this.requestSubscriptionBonusStatus(),
        },
      }),
    };
  }

  private presentPauseMenu(): void {
    this.ui.showPause(this.pauseMenuActions());
    if (this.session?.online) this.requestSubscriptionBonusStatus();
  }

  private requestSubscriptionBonusStatus(): void {
    this.sendSubscriptionBonusRequest('status');
  }

  private openSubscriptionBonusChannel(): void {
    this.sendSubscriptionBonusRequest('open');
  }

  private claimSubscriptionBonus(): void {
    if (this.subscriptionBonus.card !== 'available') return;
    this.sendSubscriptionBonusRequest('claim');
  }

  private sendSubscriptionBonusRequest(action: 'status' | 'open' | 'claim'): void {
    const online = this.session?.online;
    if (!online) return;
    const requestId = this.subscriptionBonus.begin(action);
    this.paintSubscriptionBonusCard();
    if (!online.client.send({ type: 'subscription_bonus', action, requestId })) {
      this.clearSubscriptionBonusTimeout();
      this.subscriptionBonus.failSend();
      this.paintSubscriptionBonusCard();
      return;
    }
    this.armSubscriptionBonusTimeout(requestId);
  }

  private paintSubscriptionBonusCard(): void {
    this.ui.setSubscriptionBonusState(this.subscriptionBonus.card);
    this.syncSubscriptionBonusWaitTimer();
  }

  private syncSubscriptionBonusWaitTimer(): void {
    if (this.subscriptionBonus.card !== 'waiting') {
      this.clearSubscriptionBonusWaitTimer();
      this.subscriptionBonusWaitRefreshSent = false;
      return;
    }
    if (this.subscriptionBonusWaitTimer !== undefined) return;
    this.subscriptionBonusWaitTimer = setInterval(() => {
      if (this.subscriptionBonus.card !== 'waiting') {
        this.clearSubscriptionBonusWaitTimer();
        return;
      }
      const remaining = this.subscriptionBonus.displayRemainingMs();
      if (remaining > 0 || this.subscriptionBonusWaitRefreshSent || this.subscriptionBonus.pendingRequestId) return;
      this.subscriptionBonusWaitRefreshSent = true;
      this.requestSubscriptionBonusStatus();
    }, 250);
  }

  private clearSubscriptionBonusWaitTimer(): void {
    if (this.subscriptionBonusWaitTimer === undefined) return;
    clearInterval(this.subscriptionBonusWaitTimer);
    this.subscriptionBonusWaitTimer = undefined;
  }

  private armSubscriptionBonusTimeout(requestId: string): void {
    this.clearSubscriptionBonusTimeout();
    this.subscriptionBonusTimer = setTimeout(() => {
      this.subscriptionBonusTimer = undefined;
      if (!this.subscriptionBonus.timeout(requestId)) return;
      this.paintSubscriptionBonusCard();
    }, SUBSCRIPTION_BONUS_TIMEOUT_MS);
  }

  private clearSubscriptionBonusTimeout(): void {
    if (this.subscriptionBonusTimer === undefined) return;
    clearTimeout(this.subscriptionBonusTimer);
    this.subscriptionBonusTimer = undefined;
  }

  private resetSubscriptionBonusSession(): void {
    this.clearSubscriptionBonusTimeout();
    this.clearSubscriptionBonusWaitTimer();
    this.subscriptionBonusWaitRefreshSent = false;
    this.subscriptionBonus.dispose();
  }

  private handleSubscriptionBonusMessage(message: ServerSubscriptionBonusMessage): void {
    if (!this.session?.online) return;
    if (!this.subscriptionBonus.accept(message)) return;
    this.clearSubscriptionBonusTimeout();
    this.subscriptionBonusWaitRefreshSent = false;
    this.paintSubscriptionBonusCard();
  }

  private handlePointerUnlock(reason: PointerUnlockReason): void {
    if (reason === 'unknown' || reason === 'focus-lost') {
      this.showPointerLockFallbackIfNeeded();
      return;
    }
    if (!shouldOpenPauseOnUnlock(reason, this.lifecycle.state === 'PLAYING', this.ui.isBlockingOverlay())) return;
    this.openPauseMenu();
  }

  private showPointerLockFallbackIfNeeded(): void {
    if (!shouldShowPointerLockFallback({
      playing: this.lifecycle.state === 'PLAYING',
      inventoryOpen: this.ui.isBlockingOverlay(),
      coarsePointer: this.input.isTouchLayout(),
      lockedToCanvas: this.input.isPointerLocked(),
      lastRequestFailed: true,
    })) return;
    this.ui.showPointerLockFallback(() => this.input.tryRequestPointerLock());
  }

  private toggleInventory(): void {
    this.cancelLocalEmote();
    const session = this.session;
    if (!session || this.lifecycle.state === 'DEAD' || this.lifecycle.state === 'MENU') return;
    if (this.ui.isChatOpen()) this.ui.closeChat();
    if (this.ui.isHologramEditorOpen()) {
      this.closeHologramEditorAndResumeLook();
      return;
    }
    if (this.ui.isAuctionOpen()) {
      if (this.ui.isAuctionTextInputFocused()) return;
      this.closeAuctionAndResumeLook(true);
      return;
    }
    if (this.ui.isClanOpen()) {
      if (this.ui.isAuctionTextInputFocused()) return;
      this.closeClanAndResumeLook(true);
      return;
    }
    if (this.ui.isBuyerOpen()) {
      if (this.ui.isAuctionTextInputFocused()) return;
      this.closeBuyerAndResumeLook(true);
      return;
    }
    if (this.ui.isGameMenuOpen()) {
      if (this.ui.isAuctionTextInputFocused()) return;
      this.closeGameMenuAndResumeLook(true);
      return;
    }
    if (this.ui.isTradeOpen()) {
      if (this.ui.isAuctionTextInputFocused()) return;
      this.closeTradeAndResumeLook(true);
      return;
    }
    if (this.ui.isCraftMenuOpen()) {
      if (this.ui.isAuctionTextInputFocused()) return;
      this.ui.closeCraftMenu();
      return;
    }
    if (this.ui.isInventoryOpen()) {
      this.closeInventoryAndResumeLook();
      return;
    }
    if (this.lifecycle.state !== 'PLAYING') return;
    this.openGameplayModal();
    this.ui.openInventory({
      inventory: session.inventory,
      mode: session.summary.mode,
      kind: 'inventory',
      onClose: () => this.closeInventoryAndResumeLook(),
      onDrop: (stack) => this.spawnDroppedStack(stack),
      onChanged: () => this.refreshHud(),
      submitAction: session.online
        ? (message) => this.sendInventoryAction(message)
        : undefined,
    });
    session.online?.client.send({ type: 'inventory_action', action: 'open', kind: 'inventory' });
  }

  private openGameplayModal(): void {
    this.ui.hidePointerLockFallback();
    this.input.releasePointerLock();
    this.input.releaseActions();
    if (this.session) {
      this.session.miningProgress = 0;
      this.session.miningTarget = undefined;
      if (this.session.online) resetOnlineMiningGate(this.session.online);
    }
  }

  private openContainerCell?: { kind: string; x: number; y: number; z: number };

  private closeEnchantingTableIfGone(session: GameSession): void {
    const cell = this.openContainerCell;
    if (cell?.kind !== 'enchanting-table' || !this.ui.isInventoryOpen() || this.ui.openContainerKind() !== cell.kind) return;
    if (session.world.getBlock(cell.x, cell.y, cell.z, false) === BlockId.EnchantingTable) return;
    this.closeInventoryAndResumeLook();
  }

  private openBlockInventory(kind: Exclude<ContainerKind, 'inventory'>, hit: VoxelHit, detached = false): void {
    const session = this.session!;
    if (this.lifecycle.state !== 'PLAYING') return;
    this.openGameplayModal();
    if (!detached && (kind === 'chest' || kind === 'portal-chest')) {
      const key = blockKey(hit.x, hit.y, hit.z);
      if (this.openChestKey !== key) {
        this.playWorld('chest.open', hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        this.openChestKey = key;
      }
      session.worldRenderer.setOpenChest(key);
    }
    this.openContainerCell = { kind, x: hit.x, y: hit.y, z: hit.z };
    this.ui.openInventory({
      inventory: session.inventory,
      mode: session.summary.mode,
      kind,
      ...(kind === 'chest' ? { chest: session.world.getChest(hit.x, hit.y, hit.z) } : {}),
      ...(kind === 'portal-chest' ? { chest: session.portalChest } : {}),
      ...(kind === 'invsee' || kind === 'invsee-op' ? { chest: session.viewedInventory } : {}),
      ...(kind === 'furnace' ? { furnace: session.world.getFurnace(hit.x, hit.y, hit.z) } : {}),
      ...(hit.block === BlockId.EventChest ? { containerTitle: CONTAINER_STRINGS.eventChest } : {}),
      onClose: () => {
        this.closeInventoryAndResumeLook();
        void this.saveSession();
      },
      onDrop: (stack) => this.spawnDroppedStack(stack),
      onChanged: () => this.refreshHud(),
      submitAction: session.online
        ? (message) => this.sendInventoryAction(message)
        : undefined,
    });
  }

  private togglePause(): void {
    this.cancelLocalEmote();
    if (!this.session || this.lifecycle.state === 'MENU' || this.lifecycle.state === 'LOADING' || this.lifecycle.state === 'LOADING_WORLD') return;
    if (this.ui.isChatOpen()) {
      this.closeChatAndResumeLook();
      return;
    }
    if (this.ui.isHologramEditorOpen()) {
      this.closeHologramEditorAndResumeLook();
      return;
    }
    if (this.ui.isAuctionOpen()) {
      this.closeAuctionAndResumeLook(true);
      return;
    }
    if (this.ui.isClanOpen()) {
      this.closeClanAndResumeLook(true);
      return;
    }
    if (this.ui.isBuyerOpen()) {
      this.closeBuyerAndResumeLook(true);
      return;
    }
    if (this.ui.isGameMenuOpen()) {
      this.closeGameMenuAndResumeLook(true);
      return;
    }
    if (this.ui.isTradeOpen()) {
      this.closeTradeAndResumeLook(true);
      return;
    }
    if (this.ui.isInventoryOpen()) {
      this.closeInventoryAndResumeLook();
      return;
    }
    if (this.lifecycle.state === 'PLAYING') {
      this.input.releasePointerLock();
      this.openPauseMenu();
    } else if (this.lifecycle.state === 'PAUSED') this.resumeFromPause();
  }

  private toggleGameMenu(): void {
    this.cancelLocalEmote();
    const session = this.session;
    if (!session || this.lifecycle.state === 'DEAD' || this.lifecycle.state === 'MENU' || this.lifecycle.state === 'LOADING' || this.lifecycle.state === 'LOADING_WORLD' || this.lifecycle.state === 'PAUSED') {
      return;
    }
    if (this.ui.isChatOpen()) this.ui.closeChat();
    if (this.ui.isGameMenuOpen()) {
      this.closeGameMenuAndResumeLook(true);
      return;
    }
    if (this.ui.isTradeOpen()) {
      this.closeTradeAndResumeLook(true);
      return;
    }
    if (!session.online) {
      this.ui.toast('Меню доступно в онлайн-игре.');
      return;
    }
    if (this.ui.isHologramEditorOpen()) this.closeHologramEditorAndResumeLook();
    if (this.ui.isAuctionOpen()) {
      session.online.client.send({ type: 'auction_action', action: 'close' });
      this.ui.closeAuction();
    }
    if (this.ui.isClanOpen()) {
      session.online.client.send({ type: 'clan_action', action: 'close' });
      this.ui.closeClan();
    }
    if (this.ui.isBuyerOpen()) {
      session.online.client.send({ type: 'buyer_action', action: 'close' });
      this.ui.closeBuyer();
    }
    if (this.ui.isInventoryOpen()) this.closeInventoryAndResumeLook();
    this.openGameplayModal();
    session.online.client.send({ type: 'menu_action', action: 'open', screen: 'root' });
  }

  private applyRuntimeSettings(settings: RuntimeSettings): void {
    this.settings = settings;
    this.audio.setVolume(settings.volume);
    this.input.setControlMode(settings.controlMode);
    this.input.setSensitivity(settings.sensitivity);
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
    this.clouds.setEnabled(settings.clouds);
    if (this.scene.fog instanceof THREE.Fog) applyDistanceFog(this.scene.fog, settings.renderDistance);
  }

  private showSettings(): void {
    this.disposeCharacterPreview();
    this.ui.showSettings((settings) => {
      const saved = saveClientSettings(settings);
      this.ui.adoptClientSettings(saved);
      this.applyRuntimeSettings(saved);
    }, () => this.ui.showControls(() => this.showSettings(), this.screenBeforeSettings === 'pause'), () => {
      if (this.screenBeforeSettings === 'pause' && this.session) {
        this.presentPauseMenu();
      } else this.showMainMenu();
    }, () => this.ui.showWiki(() => this.showSettings(), this.screenBeforeSettings === 'pause'), this.screenBeforeSettings === 'pause');
  }

  private async saveAndQuit(): Promise<void> {
    await this.saveSession();
    this.disposeSession();
    this.showMainMenu();
  }

  private spatialBlob(session: GameSession): {
    mobs: SerializedMob[];
    drops: SerializedDroppedItem[];
    falling: SerializedFallingBlock[];
    minecarts: SerializedMinecart[];
    redstone: SerializedRedstoneState;
  } {
    return {
      mobs: session.mobs.serialize(),
      drops: session.drops.serialize(),
      falling: session.falling.serialize(),
      minecarts: session.minecarts.serialize(),
      redstone: session.redstone.serialize(),
    };
  }

  private parkedBlob(parked: ParkedDimension | undefined): {
    mobs: SerializedMob[];
    drops: SerializedDroppedItem[];
    falling: SerializedFallingBlock[];
    minecarts: SerializedMinecart[];
    redstone?: SerializedRedstoneState;
  } {
    return {
      mobs: parked?.mobs ?? [],
      drops: parked?.drops ?? [],
      falling: parked?.falling ?? [],
      minecarts: parked?.minecarts ?? [],
      redstone: parked?.redstone,
    };
  }

  private dimensionPocket(
    world: VoxelWorld,
    spatial: {
      mobs: SerializedMob[];
      drops: SerializedDroppedItem[];
      falling: SerializedFallingBlock[];
      minecarts: SerializedMinecart[];
      redstone?: SerializedRedstoneState;
    },
  ): DimensionPocket {
    return {
      modifications: world.serializeModifications(),
      chests: Object.fromEntries(world.chests),
      furnaces: Object.fromEntries(world.furnaces),
      signs: world.serializeSigns(),
      droppedItems: spatial.drops,
      fallingBlocks: spatial.falling,
      minecarts: spatial.minecarts,
      blockStates: world.serializeBlockStates(),
      mobs: spatial.mobs,
      redstone: spatial.redstone,
      timeOfDay: world.timeOfDay,
    };
  }

  private tickLocalPortal(session: GameSession): void {
    if (session.dimension !== 'overworld' || session.survival.dead) {
      this.localPortalStartedAt = undefined;
      this.ui.setPortalCountdown(null);
      return;
    }
    const inside = bodyOverlapsPortal(session.world, session.player.aabb);
    const step = stepPortalChannel(this.localPortalStartedAt, Date.now(), inside);
    this.localPortalStartedAt = step.startedAt;
    this.ui.setPortalCountdown(step.seconds);
    if (!step.commit) return;
    const nether = session.parked?.dimension === 'nether'
      ? session.parked.world
      : new VoxelWorld(session.summary.seed, 'nether');
    nether.deferredLighting = true;
    const position = session.player.position;
    const safe = findSafeTeleport(nether, position.x, position.y, position.z, 10);
    if (!safe) {
      this.ui.toast(NETHER_UNSAFE_MESSAGE);
      return;
    }
    this.swapLocalDimension(session, 'nether', safe.x, safe.y, safe.z, nether);
  }

  /** Returns true when the destination world starts the loading screen. */
  private returnLocalToSpawn(session: GameSession, revive: boolean): boolean {
    const [sx, sy, sz] = session.survival.spawnPoint;
    if (session.dimension === 'nether') {
      let overworld = session.parked?.dimension === 'overworld' ? session.parked.world : undefined;
      if (!overworld) {
        overworld = new VoxelWorld(session.summary.seed, 'overworld');
        overworld.deferredLighting = true;
      }
      const safe = findSafeTeleport(overworld, sx, sy, sz, 10) ?? { x: sx, y: sy, z: sz };
      this.swapLocalDimension(session, 'overworld', safe.x, safe.y, safe.z, overworld);
      if (revive) session.survival.respawn(session.player, session.survival.spawnPoint);
      return true;
    }
    const safe = findSafeTeleport(session.world, sx, sy, sz, 10) ?? { x: sx, y: sy, z: sz };
    session.player.teleport([safe.x, safe.y, safe.z]);
    session.player.velocity.set(0, 0, 0);
    if (revive) session.survival.respawn(session.player, session.survival.spawnPoint);
    this.syncLocalRenderFromPlayer();
    return false;
  }

  private swapLocalDimension(
    session: GameSession,
    destination: 'overworld' | 'nether',
    x: number,
    y: number,
    z: number,
    prepared?: VoxelWorld,
  ): void {
    if (session.online || session.dimension === destination) {
      session.player.teleport([x, y, z]);
      session.player.velocity.set(0, 0, 0);
      this.syncLocalRenderFromPlayer();
      return;
    }
    const atlas = this.atlas;
    if (!atlas) return;
    this.clearMinecartRide(session);
    session.restingBed = undefined;
    session.miningProgress = 0;
    session.miningTarget = undefined;
    const active = this.spatialBlob(session);
    const split = this.splitTravelingPets(active.mobs, x, y, z);
    const leaving: ParkedDimension = {
      dimension: session.dimension,
      world: session.world,
      mobs: split.stay,
      drops: active.drops,
      falling: active.falling,
      minecarts: active.minecarts,
      redstone: active.redstone,
    };
    const arriving = session.parked?.dimension === destination
      ? session.parked
      : {
        dimension: destination,
        world: prepared ?? new VoxelWorld(session.summary.seed, destination),
        mobs: [] as SerializedMob[],
        drops: [] as SerializedDroppedItem[],
        falling: [] as SerializedFallingBlock[],
        minecarts: [] as SerializedMinecart[],
        redstone: undefined,
      };
    arriving.world.deferredLighting = true;
    const travelIds = new Set(split.travel.map((mob) => mob.id));
    const arrivingMobs = [
      ...arriving.mobs.filter((mob) => !travelIds.has(mob.id)),
      ...split.travel,
    ];
    session.parked = leaving;
    session.world = arriving.world;
    session.dimension = destination;
    this.bindSessionWorld(session, arriving.world);
    session.arrows.clear();
    session.fireworks.clear();
    session.mobs.restore(arrivingMobs);
    session.drops.restore(arriving.drops);
    session.falling.restore(arriving.falling);
    session.minecarts.restore(arriving.minecarts);
    if (arriving.redstone) session.redstone.restore(arriving.redstone);
    else session.redstone.clear();
    session.activePressurePlates.clear();
    this.scene.remove(session.worldRenderer.group);
    session.worldRenderer.dispose();
    const world = arriving.world;
    const worldRenderer = new WorldRenderer(world, atlas, (bx, by, bz) => {
      const worldState = world.getBlockState(bx, by, bz);
      const redstoneState = session.redstone.getBlockRenderState(bx, by, bz);
      if (!worldState && !redstoneState) return undefined;
      return { ...worldState, ...redstoneState };
    });
    worldRenderer.syncClanBanners(this.clanBanners);
    this.scene.add(worldRenderer.group);
    session.worldRenderer = worldRenderer;
    session.cameraCollision = worldCameraCollisionSource(world);
    session.player.teleport([x, y, z]);
    session.player.velocity.set(0, 0, 0);
    this.localPortalStartedAt = undefined;
    this.ui.setPortalCountdown(null);
    this.syncLocalRenderFromPlayer();
    console.info(
      `[dimension] local ${leaving.dimension} -> ${destination} kind=${arriving.world.kind}`
      + ` parkedChunks=${arriving.world.chunks.size} at ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`,
    );
    this.beginWorldLoading(false);
  }

  private splitTravelingPets(
    mobs: readonly SerializedMob[],
    x: number,
    y: number,
    z: number,
  ): { stay: SerializedMob[]; travel: SerializedMob[] } {
    const stay: SerializedMob[] = [];
    const travel: SerializedMob[] = [];
    mobs.forEach((mob, index) => {
      if (mob.ownerId && isPetKind(mob.kind)) {
        const angle = index * 1.2;
        travel.push({
          ...mob,
          position: [x + Math.cos(angle), y, z + Math.sin(angle)],
          velocity: [0, 0, 0],
        });
        return;
      }
      stay.push(mob);
    });
    return { stay, travel };
  }

  private async saveSession(): Promise<void> {
    const session = this.session;
    if (!session || session.online) return;
    const active = this.spatialBlob(session);
    const overworldWorld = session.dimension === 'overworld' ? session.world : session.parked?.world ?? session.world;
    const overworldSpatial = session.dimension === 'overworld' ? active : this.parkedBlob(session.parked);
    const netherWorld = session.dimension === 'nether' ? session.world : session.parked?.dimension === 'nether' ? session.parked.world : undefined;
    const netherSpatial = session.dimension === 'nether'
      ? active
      : session.parked?.dimension === 'nether' ? this.parkedBlob(session.parked) : undefined;
    const state: SerializedWorldState = {
      schemaVersion: WORLD_SCHEMA_VERSION,
      worldgenVersion: WORLDGEN_VERSION,
      summary: {
        ...session.summary,
        playTimeSeconds: session.playTicks / TICK_RATE,
        updatedAt: Date.now(),
      },
      timeOfDay: overworldWorld.timeOfDay,
      weather: 'clear',
      player: {
        position: session.player.position.toArray() as [number, number, number],
        velocity: session.player.velocity.toArray() as [number, number, number],
        yaw: session.player.yaw,
        pitch: session.player.pitch,
        health: session.survival.health,
        hunger: session.survival.hunger,
        saturation: session.survival.saturation,
        absorption: session.survival.absorption,
        absorptionTicks: session.survival.effectTicks('absorption'),
        selectedSlot: session.selectedSlot,
        spawnPoint: [...session.survival.spawnPoint],
        inventory: session.inventory.serialize(),
        portalChest: session.portalChest.slots,
        ...(session.dimension === 'nether' ? { dimension: 'nether' as const } : {}),
      },
      modifications: overworldWorld.serializeModifications(),
      chests: Object.fromEntries(overworldWorld.chests),
      furnaces: Object.fromEntries(overworldWorld.furnaces),
      signs: overworldWorld.serializeSigns(),
      droppedItems: overworldSpatial.drops,
      fallingBlocks: overworldSpatial.falling,
      minecarts: overworldSpatial.minecarts,
      blockStates: overworldWorld.serializeBlockStates(),
      mobs: overworldSpatial.mobs,
      redstone: overworldSpatial.redstone,
      ...(netherWorld && netherSpatial ? { nether: this.dimensionPocket(netherWorld, netherSpatial) } : {}),
      ...(session.serverWorld ? { serverWorld: session.serverWorld } : {}),
    };
    session.summary = state.summary;
    this.lastSavePromise = this.lastSavePromise.then(() => this.worldStore.saveWorld(state)).catch((error) => {
      console.error('Autosave failed.', error);
      this.ui.toast('Не удалось сохранить мир');
    });
    await this.lastSavePromise;
  }

  private frame(now: number): void {
    const frameStart = performance.now();
    // Resolve against the presented scene before physics, reconciliation or another render.
    const active = this.session;
    if (active?.online) {
      if (!playerGameplayAllowed(this.lifecycle.state, this.ui.isBlockingOverlay()) || active.survival.dead
        || this.emotes?.blocksPrimaryHand || document.hidden) this.meleeClicks.clear();
      else if (this.meleeClicks.pending) {
        this.meleeClicks.select(click => this.pickMeleeClick(active, click));
        if (active.summary.mode !== 'spectator') {
          const swungClicks = this.meleeClicks.consumeVisualSwings();
          if (swungClicks.length > 0) {
            const swingNow = performance.now();
            for (const click of swungClicks) {
              this.triggerLocalSwing(active);
              if (this.pvpDiag.enabled) this.pvpDiag.noteClickToSwing(Math.max(0, swingNow - click.at));
            }
          }
        }
      }
    } else if (active && !active.online) {
      if (!playerGameplayAllowed(this.lifecycle.state, this.ui.isBlockingOverlay()) || active.survival.dead
        || active.summary.mode === 'spectator' || this.emotes?.blocksPrimaryHand || document.hidden) {
        this.offlineVisualSwingsConsumed = 0;
      } else {
        const pendingOffline = this.input.pendingAttackPresses - this.offlineVisualSwingsConsumed;
        if (pendingOffline > 0) {
          for (let i = 0; i < pendingOffline; i += 1) this.triggerLocalSwing(active);
          this.offlineVisualSwingsConsumed += pendingOffline;
        }
      }
    }
    const rawElapsed = Math.max(0, (now - this.previousTime) / 1000);
    this.renderDeltaSeconds = Math.min(0.1, rawElapsed);
    this.previousTime = now;
    this.visibilityProbe.noteFrame(rawElapsed, now);
    this.visibilityProbe.closeResumeWindow(now);
    this.frameTimings.add(rawElapsed * 1000);
    this.fpsFrames += 1;
    this.fpsTimer += Math.min(MAX_FRAME_DELTA, rawElapsed);
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }
    this.lastGenerateMs = 0;
    this.lastLightMs = 0;
    this.lastMeshMs = 0;
    this.lastEntityUpdateMs = 0;
    let tickMs = 0;
    if (this.lifecycle.state === 'LOADING_WORLD') {
      this.accumulator = 0;
      this.lastSimParts = { ...this.lastSimParts, ticks: 0 };
      this.processWorldLoading(frameStart);
    } else if (worldSimulationActive(this.lifecycle.state)) {
      const stepped = advanceFixedStep(this.accumulator, rawElapsed, FIXED_DT, MAX_FRAME_DELTA, MAX_CATCH_UP_TICKS);
      this.accumulator = stepped.nextAccumulator;
      this.simParts.player = 0;
      this.simParts.mobs = 0;
      this.simParts.world = 0;
      this.simParts.combat = 0;
      this.simParts.entities = 0;
      this.simParts.other = 0;
      if (!stepped.ticks && active?.online && this.meleeClicks.pending) this.sendEarlyMelee(active);
      const tickStart = performance.now();
      for (let tick = 0; tick < stepped.ticks; tick += 1) {
        this.tick();
        if (this.session) {
          this.localRender.pushAfterTick({
            x: this.session.player.position.x,
            y: this.session.player.position.y,
            z: this.session.player.position.z,
            vx: this.session.player.velocity.x,
            vy: this.session.player.velocity.y,
            vz: this.session.player.velocity.z,
          });
        }
      }
      if (this.session?.online) this.stepOnlineAuthority(this.session, rawElapsed);
      tickMs = performance.now() - tickStart;
      this.lastSimParts = { ...this.simParts, ticks: stepped.ticks };
      if (stepped.ticks > 0) this.tickTimings.add(tickMs / stepped.ticks);
      this.processWorldJobs(frameStart, false);
    } else {
      this.accumulator = 0;
      this.lastSimParts = { ...this.lastSimParts, ticks: 0 };
      if (this.session?.online && shouldProcessOnlineWorldVisuals(this.lifecycle.state)) {
        this.processWorldJobs(frameStart, false);
      }
    }
    this.updateFirstPerson(rawElapsed);
    if (this.session) {
      this.session.fireworkVisuals.update(
        rawElapsed,
        interpolationAlpha(this.accumulator, FIXED_DT),
        this.session.online?.interpolator,
        performance.now(),
      );
      this.session.totemParticles.update(rawElapsed);
      this.session.combatParticles.update(rawElapsed);
      updateSharedFireAnimation(rawElapsed);
      this.session.mobs.advanceDeathVisuals(rawElapsed);
      const eye = this.session.player.eyePosition();
      if (this.session.online) {
        const origin = this.session.online.client.httpOrigin();
        if (origin) this.session.worldRenderer.setAnnouncementOrigin(origin);
      }
      this.session.worldRenderer.setAnnouncementViewpoint(
        eye.x,
        eye.y,
        eye.z,
        this.settings.renderDistance,
      );
      this.session.worldRenderer.updateChests(rawElapsed);
      const inspectClock = performance.now();
      if (
        (this.profiler.enabled || this.chunkGridVisible)
        && inspectClock - this.lastInspectorAt >= 125
      ) {
        this.lastInspectorAt = inspectClock;
        this.refreshStreamingInspector(this.session, inspectClock);
      }
      this.updateChunkGrid();
    }
    const renderStart = performance.now();
    this.render(interpolationAlpha(this.accumulator, FIXED_DT));
    const renderMs = performance.now() - renderStart;
    const frameMs = performance.now() - frameStart;
    if (isDevRuntime()) {
      this.longTasks.noteFrameSpike({
        frameMs,
        tickMs,
        generateMs: this.lastGenerateMs,
        lightMs: this.lastLightMs,
        meshMs: this.lastMeshMs,
        renderMs,
        otherMs: Math.max(0, frameMs - tickMs - renderMs),
        lifecycle: this.lifecycle.state,
        loading: this.lifecycle.state === 'LOADING_WORLD',
        genJobs: this.lastChunkGenerationJobs,
        meshJobs: this.lastChunkMeshJobs,
        at: frameStart,
        background: this.visibilityProbe.isBackgroundSample(performance.now()),
      });
    }
    if (this.profiler.enabled) {
      const cost: FrameCostBreakdown = {
        frameMs,
        tickMs,
        generateMs: this.lastGenerateMs,
        lightMs: this.lastLightMs,
        meshMs: this.lastMeshMs,
        entityMs: this.lastEntityUpdateMs,
        renderMs,
        otherMs: Math.max(0, frameMs - tickMs - renderMs),
      };
      this.profiler.addFrame(cost, rawElapsed);
      const session = this.session;
      const playerX = session ? Math.floor(session.player.position.x) : 0;
      const playerZ = session ? Math.floor(session.player.position.z) : 0;
      const snapshot = this.profiler.snapshot({
        generateJobs: this.lastChunkGenerationJobs,
        meshJobs: this.lastChunkMeshJobs,
        waitingMesh: session
          ? pendingMeshInRadius(
            session.world,
            playerX,
            playerZ,
            this.settings.renderDistance,
          )
          : 0,
        waitingGenerate: session
          ? missingChunkCoords(
            session.world,
            playerX,
            playerZ,
            lightingHaloRadius(this.settings.renderDistance),
          ).length
          : 0,
        lightingJobs: session?.world.pendingLightJobs ?? 0,
        lightPending: lightFrameStats.jobsPending,
        lightColumns: lightFrameStats.columns,
        lightNodes: lightFrameStats.nodes,
        lightFrameMs: this.lastLightMs,
        lightMaxSlice: lightFrameStats.maxSlice,
        dirtyLightChunks: lightFrameStats.dirtyLightChunks,
        lightOwner: session ? formatLightOwner(lightingFloodOwner(session.world), LIGHT_FLOOD_REGION, LIGHT_FLOOD_ADD_EMITTER) : 'idle',
        pendingMeshChunks: session?.world.pendingMeshJobs ?? 0,
        editLightLine: this.profiler.enabled && session
          ? formatEditLightLine(session.world.editLightSnapshot())
          : undefined,
        // Census runs only while ?perf=1 is on. Steps are hundreds of ms apart, not every frame.
        emitterLine: this.profiler.enabled && session
          ? formatEmitterCensus(this.emitterCensus.advance(session.world, 2))
          : undefined,
        dirtyChunks: session?.world.dirtyChunkCount ?? 0,
        blockMutations: session?.world.mutationMarks ?? 0,
        mobCount: session?.mobs.count ?? 0,
        entityUpdateMs: this.lastEntityUpdateMs,
        chunkX: session ? floorDiv(playerX, 16) : undefined,
        chunkZ: session ? floorDiv(playerZ, 16) : undefined,
        chunkHud: session ? this.chunkDebugLine(session) : undefined,
        inspectorHud: this.inspectorHud || undefined,
        simParts: this.profiler.enabled ? this.lastSimParts : undefined,
        meshWait: this.profiler.enabled ? this.meshDurations.snapshot() : undefined,
      });
      if (snapshot) this.profiler.paint(this.ui.overlayRoot(), snapshot);
    }
    this.ui.syncPvpBadge(Date.now());
    this.tickRewardedToolOffer();
    this.tickAds();
    this.frameHandle = requestAnimationFrame((time) => this.frame(time));
  }

  private addSimPart(part: 'player' | 'mobs' | 'world' | 'combat' | 'entities' | 'other', started: number): number {
    if (!this.profiler.enabled) return 0;
    this.simParts[part] += performance.now() - started;
    return performance.now();
  }

  /**
   * Shared SP / Anarchy local combat use. Anarchy used to skip this: movement
   * already slowed from `input.using`, but `combat.swordBlocking` stayed false
   * so first- and third-person blocking overlays never ran.
   */
  private syncLocalCombatUse(
    session: GameSession,
    selectedItemId: string | undefined,
    gameplayAllowed: boolean,
  ): void {
    session.combat.setHeldItem(selectedItemId);
    session.combat.setOffhand(session.inventory.offhand?.itemId);
    session.combat.updateUse(this.input.using, gameplayAllowed, !session.survival.dead);
  }

  private tickOnline(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    this.visibilityProbe.noteTick();
    this.flushPendingLocalSnapshot(session);
    session.player.yaw = this.input.yaw;
    session.player.pitch = this.input.pitch;
    session.playTicks += 1;
    const overlayOpen = this.ui.isBlockingOverlay();
    const gameplayAllowed = playerGameplayAllowed(this.lifecycle.state, overlayOpen);
    const handsAllowed = gameplayAllowed && this.emotes?.blocksPrimaryHand !== true;
    if (this.emotes?.blocksPrimaryHand) {
      this.input.consumeAttackPresses();
      this.input.consumeUsePressed();
      this.input.mining = false;
      this.input.using = false;
      this.input.miningReleased = false;
      this.input.useReleased = false;
    }
    const movementBeforeUse = this.emotes?.blocksMovement
      ? BLOCKED_MOVE_INPUT
      : resolvePlayerMoveInput(overlayOpen, this.input.movement());
    this.input.armAutoJump(false);
    const riding = Boolean(session.ridingCartId);
    const using = handsAllowed && this.input.using;
    const selected = this.selectedStack();
    const movement = movementDuringItemUse(movementBeforeUse, selected?.itemId, using);
    if (gameplayAllowed && (
      Math.abs(movement.forward) > 0.01 || Math.abs(movement.right) > 0.01
      || movement.jump || this.input.mining || this.input.using
    )) this.noteLocalActivity();
    if (this.bowDiag && using !== this.lastOnlineUsing) {
      console.info(
        `[bowDiag] client_${using ? 'press' : 'release'} t=${performance.now().toFixed(1)} seq=${online.inputSeq + 1}`,
      );
    }
    this.lastOnlineUsing = using;
    this.syncLocalCreativeFlight(session);
    const jumpEdge = movement.jump && online.jumpWasDown !== true;
    online.jumpWasDown = movement.jump;
    const holdMovement = shouldHoldMovementCommand({
      serverQueueDepth: online.serverQueueDepth ?? 0,
      jumpEdge,
      useEdge: using !== online.lastSentUse,
      slotChanged: online.lastSentMeleeSlot !== undefined && session.selectedSlot !== online.lastSentMeleeSlot,
    });
    const prevX = session.player.position.x;
    const prevZ = session.player.position.z;
    if (!holdMovement) {
    online.inputSeq += 1;
    const inputIntent = predictedMoveFromInput(
      online.inputSeq,
      movementBeforeUse,
      { yaw: this.input.yaw, pitch: this.input.pitch },
      !riding,
    );
    const predicted = predictedMoveFromInput(
      online.inputSeq,
      movement,
      { yaw: this.input.yaw, pitch: this.input.pitch },
      !riding && !session.restingBed,
    );
    if (!online.ignoreNetworkSend) {
      const clientSentAt = isDevRuntime() ? performance.now() : undefined;
      const sent = online.client.send({
        type: 'input',
        seq: online.inputSeq,
        clientTick: session.playTicks,
        forward: inputIntent.forward,
        right: inputIntent.right,
        jump: inputIntent.jump,
        manualJump: inputIntent.manualJump,
        sneak: inputIntent.sneak,
        sprint: inputIntent.sprint,
        descend: inputIntent.descend,
        flySprint: inputIntent.flySprint,
        yaw: inputIntent.yaw,
        pitch: inputIntent.pitch,
        selectedSlot: session.selectedSlot,
        movementEpoch: online.movementEpoch,
        ...inputMiningField(handsAllowed && shouldHoldServerMining({
          buttonDown: this.input.mining,
          finishKey: online.miningFinishKey,
          miningLocked: online.miningLocked,
        })),
        use: using,
        vehicleForward: riding ? movementBeforeUse.forward : 0,
        ...(clientSentAt !== undefined ? { clientSentAt } : {}),
      });
      online.lastSentInputSeq = online.inputSeq;
      online.lastSentMeleeSlot = sent ? session.selectedSlot : undefined;
      online.lastSentUse = using;
      motionProbe.noteSend(online.inputSeq);
      this.visibilityProbe.noteInputSent();
    }
    predictLocalMove(session.player, session.world, online.prediction,
      session.restingBed ? { ...predicted, resting: true } : predicted);
    }
    this.audio.setInWater(session.player.inWater && !session.survival.dead && !session.restingBed);
    this.syncMobileSneakMode(session);
    if (gameplayAllowed) {
      this.updateFootsteps(session, Math.hypot(
        session.player.position.x - prevX,
        session.player.position.z - prevZ,
      ));
    }
    this.syncLocalCombatUse(session, selected?.itemId, handsAllowed);
    this.firstPerson?.setHeldItems(selected?.itemId, getItemEnchantment(selected) !== undefined);
    session.playerVisual.setHeldItem(selected?.itemId, getItemEnchantment(selected) !== undefined);
    if (handsAllowed) this.updateTargetAndActions();
    else {
      this.meleeClicks.clear();
      this.input.consumeAttackPressed();
      this.input.consumeUsePressed();
      this.input.dismissTapAim();
      session.miningProgress = 0;
      session.miningTarget = undefined;
      if (online) resetOnlineMiningGate(online);
    }
    this.refreshMobileAutoJump(session);
    const cx = floorDiv(Math.floor(session.player.position.x), 16);
    const cz = floorDiv(Math.floor(session.player.position.z), 16);
    const viewDistance = quietWorldRenderDistance(this.settings.renderDistance);
    const viewKey = `${cx},${cz},${viewDistance}`;
    if (online.lastViewKey !== viewKey) {
      online.lastViewKey = viewKey;
      online.client.send({
        type: 'view',
        cx,
        cz,
        radius: Math.max(1, Math.min(8, viewDistance)),
      });
    }
    if (session.playTicks % 80 === 0) {
      const removed = session.world.pruneChunks(
        Math.floor(session.player.position.x),
        Math.floor(session.player.position.z),
        this.settings.renderDistance,
      );
      session.worldRenderer.removeChunks(removed);
    }
    session.mobs.tickRemoteVisuals(FIXED_DT);
    const holdingBow = gameplayAllowed
      && this.input.using
      && this.selectedStack()?.itemId === ItemId.Bow;
    session.bowUseTicks = stepVisualBowUseTicks(session.bowUseTicks, holdingBow);
    const localFoodUse = online.localFoodUse;
    if (localFoodUse) {
      const current = session.inventory.getSlot(localFoodUse.selectedSlot);
      const item = current ? tryGetItemDefinition(current.itemId) : undefined;
      if (!using || session.selectedSlot !== localFoodUse.selectedSlot
        || current?.itemId !== localFoodUse.itemId || item?.kind !== 'food'
        || !session.survival.canConsumeFood(item.id)) {
        session.foodUseTicks = 0;
        online.localFoodUse = undefined;
      } else {
        session.foodUseTicks = Math.min(32, session.foodUseTicks + 1);
        const eatOrDrink = consumableSoundEvent(item);
        if (session.foodUseTicks >= 32) {
          this.playLocal(eatOrDrink);
        } else if (session.foodUseTicks % 8 === 0) {
          this.playLocal(eatOrDrink, { volume: 0.55 });
        }
      }
    }
    if (session.playTicks % 2 === 0) this.refreshHud();
    if (this.ui.isInventoryOpen()) this.ui.refreshOpenInventory();
  }

  private tick(): void {
    const session = this.session;
    if (!session) return;
    if (!shouldRunClientWorldSimulation(Boolean(session.online))) {
      this.tickOnline(session);
      return;
    }
    const profile = this.profiler.enabled;
    let simMark = profile ? performance.now() : 0;
    session.playTicks += 1;
    if (this.debugTickOrder) this.kernelTrace.length = 0;

    const overlayOpen = this.ui.isBlockingOverlay();
    const gameplayAllowed = playerGameplayAllowed(this.lifecycle.state, overlayOpen);
    const handsAllowed = gameplayAllowed && this.emotes?.blocksPrimaryHand !== true;
    if (this.emotes?.blocksPrimaryHand) {
      this.input.consumeAttackPresses();
      this.input.consumeUsePressed();
      this.input.mining = false;
      this.input.using = false;
      this.input.miningReleased = false;
      this.input.useReleased = false;
    }
    const movementBefore = this.emotes?.blocksMovement
      ? BLOCKED_MOVE_INPUT
      : resolvePlayerMoveInput(overlayOpen, this.input.movement());
    this.input.armAutoJump(false);
    const riding = Boolean(session.ridingCartId);
    let entityStart = 0;

    const aborted = tickGameplayKernel({
      tickWorld: () => {
        session.world.tick();
        this.closeEnchantingTableIfGone(session);
        this.processDetachedBlocks();
      },
      tickFarming: () => {
        session.farming.tick([{ x: session.player.position.x, z: session.player.position.z }]);
      },
      tickFalling: () => {
        for (const spawn of session.world.consumeFallingBlocks()) {
          session.falling.spawn(spawn.block, spawn.x, spawn.y, spawn.z);
        }
        session.falling.update(FIXED_DT);
        simMark = this.addSimPart('world', simMark);
      },
      tickPlayers: () => {
        let exitedRest = false;
        if (session.restingBed && (!isBedRestValid(session.world, session.restingBed)
          || (gameplayAllowed && movementBefore.jump))) {
          const rest = session.restingBed;
          session.restingBed = undefined;
          session.player.teleport(bedExitPosition(session.world, rest));
          this.syncLocalRenderFromPlayer();
          exitedRest = true;
        }
        const selected = this.selectedStack();
        this.syncLocalCombatUse(session, selected?.itemId, handsAllowed);
        this.firstPerson?.setHeldItems(selected?.itemId, getItemEnchantment(selected) !== undefined);
        simMark = this.addSimPart('combat', simMark);
        const drawingBow = session.bowUseTicks > 0;
        const movement = movementDuringItemUse(
          movementBefore,
          selected?.itemId,
          drawingBow || session.combat.swordBlocking,
        );
        this.syncLocalCreativeFlight(session);
        const playerInput = {
          yaw: this.input.yaw,
          pitch: this.input.pitch,
          locomotion: !riding,
          movement: () => ({
            ...movement,
            forward: riding ? 0 : movement.forward,
            right: riding ? 0 : movement.right,
            jump: riding || exitedRest ? false : movement.jump,
            manualJump: riding || exitedRest ? false : movement.manualJump,
            sprint: !riding && movement.sprint
              && (session.summary.mode === 'creative' || session.survival.hunger > 6),
            descend: movement.descend === true,
            flySprint: movement.flySprint === true,
          }),
        };
        const playerResult = session.restingBed ? { horizontalDistance: 0, jumped: false }
          : session.player.tick(session.world, playerInput, FIXED_DT, (damage, cause) => {
          if (session.summary.mode === 'survival') session.survival.damage(damage, cause, { armor: session.inventory });
        });
        this.syncMobileSneakMode(session);
        this.refreshMobileAutoJump(session);
        motionProbe.notePredictionTick();
        this.audio.setInWater(session.player.inWater && !session.survival.dead && !session.restingBed);
        this.updateFootsteps(session, playerResult.horizontalDistance);
        if (session.summary.mode === 'survival') {
          const survivalResult = session.survival.tick(FIXED_DT, {
            player: session.player,
            world: session.world,
            armor: session.inventory,
            inFire: session.player.inFire,
            horizontalDistance: playerResult.horizontalDistance,
            sprinting: session.player.sprinting,
            swimming: session.player.inWater,
            jumped: playerResult.jumped,
            onDeath: (source) => this.handleDeath(source),
          });
          if (survivalResult.dead) {
            this.handleDeath();
            return 'abort';
          }
        }
        simMark = this.addSimPart('player', simMark);
      },
      tickPlayerActions: () => {
        if (handsAllowed) {
          this.updateTargetAndActions();
          this.updateFoodUse();
          if (!session.online) this.input.consumeReleaseAim();
        } else {
          this.input.consumeAttackPressed();
          this.input.consumeUsePressed();
          this.input.dismissTapAim();
          session.miningProgress = 0;
          session.miningTarget = undefined;
          if (session.online) resetOnlineMiningGate(session.online);
          resetMiningSound(this.miningSound);
        }
        simMark = this.addSimPart('other', simMark);
      },
      tickProjectiles: () => {
        entityStart = performance.now();
        session.arrows.tick(FIXED_DT);
        if (!session.online) {
          session.fireworks.tick();
          session.fireworkVisuals.sync(session.fireworks.entities.map((rocket) => ({
            id: rocket.id, x: rocket.position.x, y: rocket.position.y, z: rocket.position.z,
            state: rocket.exploded ? 'burst' : 'flight',
          })));
        }
        const collectedArrows = session.arrows.tryCollect(session.player.aabb, {
          mode: session.summary.mode,
          addItem: (itemId, count) => session.inventory.addItem(itemId, count),
        });
        if (collectedArrows > 0) this.playLocal('item.pickup');
      },
      tickVehicles: () => {
        session.minecarts.tryPushFromPlayer(session.player, session.ridingCartId);
        const ridingCart = session.ridingCartId ? session.minecarts.get(session.ridingCartId) : undefined;
        const steerOnRail = Boolean(ridingCart && session.minecarts.isOnRail(ridingCart));
        const controls = new Map<string, { throttle: number; riderYaw: number }>();
        if (session.ridingCartId && steerOnRail) {
          controls.set(session.ridingCartId, {
            throttle: riding ? movementBefore.forward : 0,
            riderYaw: session.player.yaw,
          });
        }
        session.minecarts.update(FIXED_DT, { controls });
        this.updateMinecartRiding(session);
        if (session.playTicks % 80 === 0) {
          const removed = session.world.pruneChunks(
            Math.floor(session.player.position.x),
            Math.floor(session.player.position.z),
            this.settings.renderDistance,
          );
          session.worldRenderer.removeChunks(removed);
        }
        for (const boom of session.minecarts.consumeExplosions()) {
          this.explosionQueue.enqueue({
            x: boom.position.x,
            y: boom.position.y,
            z: boom.position.z,
            radius: boom.radius,
            power: boom.power,
            profile: getTntProfile(boom.blockId),
          });
          if (session.ridingCartId === boom.id) this.clearMinecartRide(session);
        }
        simMark = this.addSimPart('entities', simMark);
      },
      tickMobs: () => {
        session.mobs.update(FIXED_DT, {
          playerPosition: session.player.position,
          playerEyePosition: session.player.eyePosition(),
          playerAlive: !session.survival.dead,
          playerTargetable: session.summary.mode === 'survival' && !session.survival.invisible,
          heldItemId: session.inventory.getSlot(session.selectedSlot)?.itemId,
          daylight: daylightFactor(session.world.timeOfDay),
        });
      },
      handleMobEvents: () => {
        this.processMobEvents();
        simMark = this.addSimPart('mobs', simMark);
        this.processExplosionQueue();
        if (session.summary.mode === 'survival' && session.survival.dead) {
          this.handleDeath();
          return 'abort';
        }
      },
      tickPreDropSupport: () => {
        session.world.processSupportIntegrity();
        this.processDetachedBlocks();
      },
      tickDrops: () => {
        session.drops.update(FIXED_DT, { collectorPosition: session.player.position });
        this.lastEntityUpdateMs += performance.now() - entityStart;
        simMark = this.addSimPart('entities', simMark);
      },
      tickRedstone: () => {
        this.updateRedstone();
      },
      processExplosions: () => {
        this.processExplosionQueue();
        if (session.summary.mode === 'survival' && session.survival.dead) {
          this.handleDeath();
          return 'abort';
        }
      },
    }, this.debugTickOrder ? this.kernelTrace : undefined);

    if (aborted) return;
    if (!session.online) this.tickLocalPortal(session);

    if (session.playTicks - session.lastAutosaveTick >= AUTOSAVE_INTERVAL_SECONDS * TICK_RATE) {
      session.lastAutosaveTick = session.playTicks;
      void this.saveSession();
    }
    if (session.playTicks % 2 === 0) this.refreshHud();
    if (this.ui.isInventoryOpen()) this.ui.refreshOpenInventory();
    this.addSimPart('other', simMark);
  }

  private classifyWorldTouch(clientX: number, clientY: number, phase: 'tap' | 'hold'): MobileTouchDecision {
    const none: MobileTouchDecision = { yaw: 0, pitch: 0, intent: 'none' };
    const session = this.session;
    if (!session?.player || this.lifecycle.state !== 'PLAYING' || this.ui.isBlockingOverlay()) return none;
    const look = this.lookFromClientPoint(session, clientX, clientY, true);
    if (!look) return none;
    const aim = localInteractionAim(session.player, look, this.touchAimOrigin, this.touchAimDirection);
    if (look.meleeEye) aim.origin.set(look.meleeEye.x, look.meleeEye.y, look.meleeEye.z);
    const blockHit = session.world.raycast(aim.origin, aim.direction, PLAYER_REACH);
    const cartHit = session.minecarts.raycast(aim.origin, aim.direction, PLAYER_REACH, session.ridingCartId);
    const mobHit = session.mobs.raycastRendered(aim.origin, aim.direction, Math.min(3, PLAYER_REACH));
    const remoteHit = session.online
      ? raycastRemotePlayers(session.online.remotes, aim.origin, aim.direction, Math.min(3, PLAYER_REACH))
      : undefined;
    const pet = mobHit && isPetKind(mobHit.mob.kind) ? mobHit : undefined;
    const hostile = mobHit && !pet ? mobHit : undefined;
    const rideCart = cartHit
      && cartHit.cart.id !== session.ridingCartId
      && session.minecarts.canBoard(cartHit.cart, session.ridingCartId)
      ? cartHit
      : undefined;
    let attackDistance = Infinity;
    if (remoteHit) attackDistance = remoteHit.distance;
    if (hostile && hostile.distance < attackDistance) attackDistance = hostile.distance;
    let useDistance = Infinity;
    if (pet) useDistance = pet.distance;
    if (rideCart && rideCart.distance < useDistance) useDistance = rideCart.distance;
    const blockDistance = blockHit?.distance ?? Infinity;
    const cartDistance = cartHit?.distance ?? Infinity;
    const nearestSolid = Math.min(blockDistance, cartDistance);
    const attackEntity = attackDistance <= nearestSolid && attackDistance <= useDistance && attackDistance < Infinity;
    const useEntity = !attackEntity && useDistance <= nearestSolid && useDistance < Infinity;
    const blockInFront = Boolean(
      blockHit
      && blockDistance <= attackDistance
      && blockDistance <= useDistance
      && blockDistance <= cartDistance,
    );
    const definition = blockHit ? getBlockDefinition(blockHit.block) : undefined;
    const itemId = session.inventory.getSlot(session.selectedSlot)?.itemId;
    const liquidUse = Boolean(blockInFront && definition?.liquid === true && isTapUseItem(itemId));
    const interactiveBlock = Boolean(
      (blockInFront && blockHit && isUseTargetBlock(blockHit.block))
      || liquidUse,
    );
    const hasBlockTarget = Boolean(blockInFront && blockHit);
    const breakableBlock = isMobileBreakableTarget(hasBlockTarget, definition);
    const buyer = this.buyerInteractTarget(session, aim.origin, aim.direction, {
      block: blockHit?.distance,
      mob: mobHit?.distance,
      cart: cartHit?.distance,
      remote: remoteHit?.distance,
    });
    return {
      yaw: look.yaw,
      pitch: look.pitch,
      intent: resolveMobileTouchIntent({
        phase,
        attackEntity,
        useEntity,
        buyerUse: buyer !== undefined,
        interactiveBlock,
        hasBlockTarget,
        breakableBlock,
        tapUseItem: isTapUseItem(itemId),
        priorityHeldUse: isPriorityHeldUseItem(itemId),
        bow: itemId === ItemId.Bow,
        continuousUse: isContinuousUseItem(itemId),
      }),
    };
  }

  private aimAtClientPoint(clientX: number, clientY: number): { yaw: number; pitch: number } | undefined {
    const session = this.session;
    if (!session?.player || this.lifecycle.state !== 'PLAYING' || this.ui.isBlockingOverlay()) return undefined;
    return this.lookFromClientPoint(session, clientX, clientY);
  }

  /** Screen point → eye look. The camera ray only picks the point; reach stays the eye ray. */
  private lookFromClientPoint(
    session: GameSession,
    clientX: number,
    clientY: number,
    forDecision = false,
  ): { yaw: number; pitch: number; meleeEye?: Vec3Like } | undefined {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return undefined;
    this.camera.updateMatrixWorld();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.touchNdc.set(ndcX, ndcY, 0.5);
    this.touchUnprojected.copy(this.touchNdc).unproject(this.camera);
    const cam = this.camera.position;
    const dx = this.touchUnprojected.x - cam.x;
    const dy = this.touchUnprojected.y - cam.y;
    const dz = this.touchUnprojected.z - cam.z;
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-8)) return undefined;
    this.touchVisualOrigin.set(cam.x, cam.y, cam.z);
    this.touchVisualDirection.set(dx / len, dy / len, dz / len);
    const visualReach = 64;
    const blockHit = session.world.raycast(this.touchVisualOrigin, this.touchVisualDirection, visualReach);
    let best = blockHit?.distance ?? Infinity;
    let tx = 0;
    let ty = 0;
    let tz = 0;
    let have = false;
    let melee = false;
    if (blockHit) {
      have = true;
      tx = blockHit.point.x - blockHit.normal.x * 0.02;
      ty = blockHit.point.y - blockHit.normal.y * 0.02;
      tz = blockHit.point.z - blockHit.normal.z * 0.02;
    }
    const mobHit = session.mobs.raycastRendered(this.touchVisualOrigin, this.touchVisualDirection, visualReach);
    if (mobHit && mobHit.distance < best) {
      melee = !isPetKind(mobHit.mob.kind);
      best = mobHit.distance;
      have = true;
      tx = mobHit.point.x;
      ty = mobHit.point.y;
      tz = mobHit.point.z;
    }
    const cartHit = session.minecarts.raycast(
      this.touchVisualOrigin,
      this.touchVisualDirection,
      visualReach,
      session.ridingCartId,
    );
    if (cartHit && cartHit.distance < best && (!blockHit || cartHit.distance < blockHit.distance)) {
      melee = false;
      best = cartHit.distance;
      have = true;
      tx = cam.x + this.touchVisualDirection.x * cartHit.distance;
      ty = cam.y + this.touchVisualDirection.y * cartHit.distance;
      tz = cam.z + this.touchVisualDirection.z * cartHit.distance;
    }
    const remoteHit = session.online
      ? raycastRemotePlayers(session.online.remotes, this.touchVisualOrigin, this.touchVisualDirection, visualReach)
      : undefined;
    if (remoteHit && remoteHit.distance < best && (!blockHit || remoteHit.distance < blockHit.distance)) {
      have = true;
      melee = true;
      tx = cam.x + this.touchVisualDirection.x * remoteHit.distance;
      ty = cam.y + this.touchVisualDirection.y * remoteHit.distance;
      tz = cam.z + this.touchVisualDirection.z * remoteHit.distance;
    }
    if (!have) {
      return lookFromDirection(
        this.touchVisualDirection.x,
        this.touchVisualDirection.y,
        this.touchVisualDirection.z,
      );
    }
    const meleeEye = forDecision && melee && session.online ? this.meleeClicks.view : undefined;
    const eye = meleeEye ?? session.player.eyePosition();
    return { ...lookFromDirection(tx - eye.x, ty - eye.y, tz - eye.z), meleeEye };
  }

  /** Arms jump for the next input sample only. The server sees a normal jump bit. */
  private refreshMobileAutoJump(session: GameSession): void {
    if (!this.input.isTouchLayout()) {
      this.input.armAutoJump(false);
      return;
    }
    const movement = this.input.movement();
    this.input.armAutoJump(mobileAutoJumpArmed({
      touchLayout: true,
      onGround: session.player.onGround,
      sneaking: session.player.sneaking,
      flying: session.player.isFlying,
      inWater: session.player.inWater,
      inLava: session.player.inLava,
      onLadder: session.player.onLadder,
      yaw: session.player.yaw,
      forward: movement.forward,
      right: movement.right,
      feetX: session.player.position.x,
      feetY: session.player.position.y,
      feetZ: session.player.position.z,
      boxesAt: (x, y, z) => blockCollisionBoxes(session.world, x, y, z),
    }));
  }

  private sampleLocalAim(session: GameSession): LocalAim {
    const aim = localInteractionAim(
      session.player,
      this.input.interactionLook() ?? this.input,
      this.localAimOrigin,
      this.localAimDirection,
    );
    this.lastLocalAim = aim;
    return aim;
  }

  /** Outline / session.target from live input look. Does not consume clicks or advance mining. */
  private refreshLocalCrosshair(session: GameSession, aim = this.sampleLocalAim(session)): {
    remoteCloser: boolean;
    remoteTarget?: { id: string; distance: number; renderTick: number };
    attack: ReturnType<typeof resolvePlayerAttackTarget>;
    mobTarget: ReturnType<GameSession['mobs']['raycast']>;
    aim: LocalAim;
  } {
    const { block, remoteCloser, remoteHit, attack, mobTarget } = pickAim(session, aim);
    session.target = block;
    session.worldRenderer.setTarget(attack?.kind === 'block' ? attack.hit : attack?.kind === 'minecart' ? undefined : session.target);
    return { remoteCloser, remoteTarget: remoteCloser ? remoteHit : undefined, attack, mobTarget, aim };
  }

  /** While a finger is held, sample the block under that finger before the mining tick. */
  private refreshHeldTouchAim(): void {
    this.input.refreshHoldAim((clientX, clientY) => this.aimAtClientPoint(clientX, clientY));
  }

  private pickMeleeClick(session: GameSession, click: MeleeClick): ClickPick {
    const { x, y, z } = click.view;
    const origin = new Vec3(x, y, z);
    const direction = viewDirectionFromLook(click.yaw, click.pitch);
    const { block, remoteCloser, remoteHit, attack, mobTarget } = pickAim(session, {
      origin, direction, yaw: click.yaw, pitch: click.pitch,
    });
    if (remoteCloser && remoteHit) {
      // Never substitute a different entity behind an uncertain visible target.
      const anchor = session.online!.remotes.get(remoteHit.id)?.combatAnchor;
      if (anchor) {
        const hit = rayAabbDistance(origin, direction, playerHitboxAabbAt(anchor, anchor.hitboxHeight));
        if (!hit || hit.distance < 0 || hit.distance > Math.min(3, PLAYER_REACH)
          || (block && hit.distance >= block.distance)) return {};
      }
      return { target: { id: remoteHit.id, renderTick: anchor?.tick ?? remoteHit.renderTick } };
    }
    if (attack?.kind === 'mob' && mobTarget?.renderTick !== undefined) {
      return { target: { id: mobTarget.mob.id, renderTick: mobTarget.renderTick } };
    }
    return attack?.kind === 'minecart' ? { cartId: attack.cart.id } : {};
  }

  private sendEarlyMelee(session: GameSession): void {
    const online = session.online!;
    const local = online.pendingLocalSnapshot?.local;
    if (online.inputSeq < 2 || online.lastSentInputSeq !== online.inputSeq || online.ignoreNetworkSend
      || online.lastSentMeleeSlot !== session.selectedSlot || online.forceHiddenTabResync
      || (local && (local.dead || local.health <= 0 || local.gamemode !== session.summary.mode
        || local.movementEpoch !== online.movementEpoch))
      || !this.meleeClicks.canSendBeforeInput(id => online.remotes.has(id))) return;
    this.sendMeleeClicks(session, undefined);
  }

  private sendMeleeClicks(session: GameSession, oldAim: LocalAim | undefined, oldTarget?: string): number {
    const online = session.online!;
    const now = performance.now();
    const beforeInput = !oldAim;
    const command = online.inputSeq + (beforeInput ? 1 : 0);
    return this.meleeClicks.drain(now, command, online.movementEpoch, session.selectedSlot,
      this.selectedStack()?.itemId, (click, pick) => {
        const source = this.onlineActionSource(session);
        source.inputSeq = command;
        const { view } = click;
        const action = captureAttack(source, click, pick.target, {
          ...(beforeInput ? { beforeInput: true as const } : {}),
          eyeAlpha: view.fraction, movementEpoch: view.epoch, cartId: pick.cartId,
          clientClickAtMs: click.at,
        });
        this.commitOnlineActionSeq(session, source);
        online.lastCombatDiag = {
          actionSeq: action.actionSeq, commandSeq: action.commandSeq, result: 'pending',
          targetId: action.targetId, requestedRenderTick: action.targetRenderTick,
        };
        const sent = online.client.send(attackMessageFromAttack(action));
        if (sent) {
          const targetView = action.targetId ? online.remotes.get(action.targetId) : undefined;
          this.attackFeedback?.trackSent({
            actionSeq: action.actionSeq,
            clickId: click.id,
            sentAtMs: now,
            ...(action.targetId ? { targetId: action.targetId } : {}),
            ...(targetView?.movementEpoch !== undefined ? { targetEpoch: targetView.movementEpoch } : {}),
          });
        }
        if (!this.pvpDiag.enabled) return;
        const remote = action.targetId ? online.remotes.get(action.targetId)?.diagnostics(now) : undefined;
        if (remote) this.pvpDiag.noteRemoteInterpSample(remote);
        const eyeOffset = oldAim && this.pvpDiag.noteCameraEyeSample({
          eye: oldAim.origin, camera: view,
          lookDivergenceRad: angularError(view.yaw, view.pitch, click.yaw, click.pitch),
        });
        const target = action.targetId ?? action.cartId;
        this.pvpDiag.noteAttackAttempt({
          click: {
            id: click.id, source: click.source, frame: view.frame, frameCommand: view.command,
            fraction: view.fraction, waitMs: now - click.at, slot: click.slot, epoch: view.epoch,
            frameAgeMs: click.at - view.presentedAt,
            shadow: beforeInput ? 'before_input' : oldTarget === target ? 'same' : !oldTarget ? 'new_only' : !target ? 'old_only' : 'different',
          },
          actionSeq: action.actionSeq, commandSeq: action.commandSeq, sent,
          targetId: action.targetId, requestedRenderTick: action.targetRenderTick,
          aimYaw: click.yaw, aimPitch: click.pitch, eyeOffset, remoteDelayMs: remote?.renderDelayMs, now,
        });
      }, beforeInput);
  }

  private updateTargetAndActions(): void {
    const session = this.session!;
    this.refreshHeldTouchAim();
    const { remoteCloser, remoteTarget, attack, mobTarget, aim } = this.refreshLocalCrosshair(session);
    const attackPresses = this.input.consumeAttackPresses();
    const attackPressed = attackPresses > 0;
    // The raw count remains for local play and mining. Online swings follow valid events only.
    let swings = Math.max(0, attackPresses - (this.offlineVisualSwingsConsumed ?? 0));
    this.offlineVisualSwingsConsumed = 0;
    if (session.online) {
      if (this.meleeClicks.pending) {
        this.sendMeleeClicks(session, aim, remoteTarget?.id
          ?? (attack?.kind === 'mob' ? mobTarget?.mob.id : attack?.kind === 'minecart' ? attack.cart.id : undefined));
      }
      this.meleeClicks.consumeDispatchedSwings();
      swings = session.summary.mode === 'spectator' ? 0 : this.meleeClicks.consumePendingFixedSwings();
    }
    const targetKey = session.target ? `${session.target.x},${session.target.y},${session.target.z}` : undefined;
    if (session.online && session.online.rejectedBlockKey && session.online.rejectedBlockKey !== targetKey) {
      session.online.rejectedBlockKey = undefined;
    }
    if (remoteCloser && session.online && shouldSkipMiningTickForRemote({
      remoteCloser: true,
      finishKey: session.online.miningFinishKey,
    })) {
      session.miningTarget = undefined;
      session.miningProgress = 0;
    } else if (attack?.kind === 'mob' && mobTarget) {
      session.miningTarget = undefined;
      session.miningProgress = 0;
      if (!session.online) {
        for (let click = 0; click < attackPresses; click += 1) {
          const stack = this.selectedStack();
          const result = session.combat.performMeleeAttack(stack?.itemId ?? null, {
            critical: {
              fallDistance: session.player.fallDistance,
              onGround: session.player.onGround,
              sprinting: session.player.sprinting,
              inWater: session.player.inWater,
              onLadder: session.player.onLadder,
              riding: Boolean(session.ridingCartId),
            },
            attackerSprinting: session.player.sprinting,
            attackerYaw: session.player.yaw,
          });
          const godSwordHit = stack?.itemId === ItemId.GodSword;
          const dealt = enchantedMeleeDamage(result.damage, stack);
          const accepted = session.mobs.damage(mobTarget.mob, godSwordHit ? Math.max(dealt, 1) : dealt, {
            source: 'player',
            attackerPosition: session.player.position,
            attackerYaw: result.attackerYaw,
            extraKnockbackLevel: result.extraKnockbackLevel,
            attackerId: LOCAL_PLAYER_FOCUS_ID,
            ...(godSwordHit && mobTarget.mob.kind === 'mega_zombie' ? { lethal: true } : {}),
          });
          if (accepted) {
            const igniteTicks = fireAspectIgniteTicks(stack);
            if (igniteTicks > 0) mobTarget.mob.fireTicks = Math.max(mobTarget.mob.fireTicks, igniteTicks);
          }
          completeMeleeAttack(result, accepted, session.player);
          if (accepted && session.summary.mode === 'survival') {
            if (stack && result.profile.durabilityCost > 0) {
              session.inventory.setSlot(session.selectedSlot, damageItem(stack, result.profile.durabilityCost));
            }
            session.survival.recordAttack();
          }
          if (accepted) {
            this.playWorld('combat.hit', mobTarget.mob.position.x, mobTarget.mob.position.y + 0.9, mobTarget.mob.position.z, {
              pitch: result.critical ? 1.12 : 1.0,
            });
            if (result.critical) {
              session.combatParticles.burst(
                mobTarget.mob.position.x,
                mobTarget.mob.position.y + 1.05,
                mobTarget.mob.position.z,
              );
            }
          }
        }
      }
    } else if (attack?.kind === 'minecart') {
      session.miningTarget = undefined;
      session.miningProgress = 0;
      resetMiningSound(this.miningSound);
      if (attackPressed && !session.online) this.breakMinecart(attack.cart);
    } else if (session.online) {
      this.applyOnlineMiningTick(session, targetKey, attackPressed);
    } else if (!this.input.mining || !session.target) {
      session.miningTarget = undefined;
      session.miningProgress = 0;
      resetMiningSound(this.miningSound);
    } else if (!gameplayMayMutateBlock(session.target.x, session.target.z)) {
      session.miningTarget = undefined;
      session.miningProgress = 0;
      resetMiningSound(this.miningSound);
    } else {
      if (session.miningTarget !== targetKey) {
        session.miningTarget = targetKey;
        session.miningProgress = 0;
      }
      const definition = getBlockDefinition(session.target.block);
      if (definition.breakable !== false && definition.hardness >= 0) {
        const delta = session.summary.mode === 'creative' ? 1 : this.miningDelta(definition, this.selectedStack());
        const kind = nextMiningSound(this.miningSound, targetKey, session.miningProgress, delta);
        session.miningProgress += delta;
        if (kind === 'break' || session.miningProgress >= 1) this.breakTarget();
        else if (kind === 'hit') {
          this.playBlockSound('hit', session.target.block, session.target.x, session.target.y, session.target.z);
        }
      }
    }
    for (let click = 0; click < swings; click += 1) this.triggerLocalSwing(session);
    this.input.dismissTapAim();
    session.combat.setHeldItem(this.selectedStack()?.itemId);
    if (session.online) {
      /* Use / bow release are captured on the render frame, not the 20 TPS tick. */
    } else if (this.input.consumeUsePressed()) {
      this.useTargetOrItem();
    }
  }

  private resolveFeedbackPosition(
    session: GameSession,
    decision: CombatFeedbackDecision,
  ): { readonly x: number; readonly y: number; readonly z: number } | undefined {
    if (!decision.targetId) return undefined;
    if (decision.targetKind === 'player') {
      const remote = session.online?.remotes.get(decision.targetId);
      if (!remote || !spatialPlayerFeedbackAllowed(decision, remote)) return undefined;
      return {
        x: remote.group.position.x,
        y: remote.group.position.y + 0.9,
        z: remote.group.position.z,
      };
    }
    if (decision.targetKind === 'mob') {
      const mob = session.mobs.get(decision.targetId);
      if (!mob?.alive) return undefined;
      return {
        x: mob.position.x,
        y: mob.position.y + 0.9,
        z: mob.position.z,
      };
    }
    return undefined;
  }

  private applyCombatFeedback(
    session: GameSession,
    decision: CombatFeedbackDecision,
    nowMs: number,
  ): void {
    if (!decision.shouldPlayHitSound && !decision.shouldSpawnCritParticles) return;
    const targetPos = this.resolveFeedbackPosition(session, decision);
    if (decision.shouldPlayHitSound) {
      if (targetPos) {
        this.playWorld('combat.hit', targetPos.x, targetPos.y, targetPos.z, {
          pitch: decision.soundPitch,
          volume: decision.soundVolume,
        });
      } else {
        this.playLocal('combat.hit', { pitch: decision.soundPitch, volume: decision.soundVolume });
      }
    }
    if (decision.shouldSpawnCritParticles && targetPos) {
      session.combatParticles?.burst(targetPos.x, targetPos.y + 0.15, targetPos.z);
    }
  }

  private triggerLocalSwing(session: GameSession): void {
    if (this.firstPerson) this.firstPerson.swing();
    else session.playerVisual.swing();
  }

  private miningDelta(definition: ReturnType<typeof getBlockDefinition>, tool: ItemStack | null): number {
    return miningProgressForStack(definition, tool);
  }

  private onlineMiningHit(session: GameSession): VoxelHit | undefined {
    const key = session.miningTarget;
    if (!key) return session.target;
    const parts = key.split(',').map(Number);
    const x = parts[0];
    const y = parts[1];
    const z = parts[2];
    if (x === undefined || y === undefined || z === undefined || ![x, y, z].every(Number.isFinite)) {
      return session.target;
    }
    const current = session.target;
    if (current && current.x === x && current.y === y && current.z === z) return current;
    const block = session.world.getBlock(x, y, z);
    return {
      x, y, z, block,
      normal: new Vec3(0, 1, 0),
      point: new Vec3(x + 0.5, y + 0.5, z + 0.5),
      distance: 0,
    };
  }

  private breakTarget(): void {
    const session = this.session!;
    const hit = session.online ? this.onlineMiningHit(session) : session.target;
    if (!hit) return;
    if (!gameplayMayMutateBlock(hit.x, hit.z)) return;
    if (session.online) {
      const hold = breakFinishHoldReason(session.online, hit.x, hit.y, hit.z);
      if (hold !== 'ok') {
        if (hold === 'pending' && !session.online.miningFinishKey) {
          console.warn(
            `[anarchy] break finish swallowed at ${hit.x},${hit.y},${hit.z} ${formatBreakGateDiag(session.online, {
              blockId: hit.block,
              miningTarget: session.miningTarget,
              hold,
            })}`,
          );
        }
        this.traceMining(session, 'finish rejected', {
          reason: hold,
          targetKey: miningBlockKey(hit.x, hit.y, hit.z),
        });
        return;
      }
      noteBreakFinishSent(session.online, hit.x, hit.y, hit.z);
      const source = this.onlineActionSource(session);
      const captured = session.online.miningIntent;
      const action = composeOnlineBreakFinish(captureBlockBreakFinish(source, hit), captured);
      this.commitOnlineActionSeq(session, source);
      session.online.lastBlockDiag = {
        actionSeq: action.actionSeq,
        commandSeq: action.commandSeq,
        target: `${action.targetX},${action.targetY},${action.targetZ}`,
        face: `${action.faceX},${action.faceY},${action.faceZ}`,
        blockId: action.targetBlockId,
        gate: formatBreakGateDiag(session.online, {
          blockId: hit.block,
          miningTarget: session.miningTarget,
          hold: 'finish-inflight',
        }),
      };
      session.online.client.send(actionMessageFromBreakFinish(action));
      session.online.miningIntent = undefined;
      this.traceMining(session, 'finish', {
        targetKey: miningBlockKey(hit.x, hit.y, hit.z),
        commandSeq: action.commandSeq,
        actionSeq: action.actionSeq,
        blockId: hit.block,
        progress: session.miningProgress,
      });
      this.firstPerson?.swing();
      return;
    }
    const definition = getBlockDefinition(hit.block);
    const blockState = session.world.getBlockState(hit.x, hit.y, hit.z);
    const toolStack = this.selectedStack();
    const item = toolStack ? tryGetItemDefinition(toolStack.itemId) : undefined;
    const harvestable = canHarvestBlock(definition, miningToolFromItemId(toolStack?.itemId));
    if (hit.block === BlockId.OakDoor) this.removeDoor(hit.x, hit.y, hit.z);
    else if (hit.block === BlockId.WhiteBed) clearBedBlocks(session.world, hit.x, hit.y, hit.z);
    else {
      session.world.applyBlockBatch([{ x: hit.x, y: hit.y, z: hit.z, block: BlockId.Air }], {
        deferLighting: true,
      });
      session.redstone.notifyBlockChanged(hit.x, hit.y, hit.z);
    }
    session.miningProgress = 0;
    session.miningTarget = undefined;
    resetMiningSound(this.miningSound);
    this.playBlockSound('break', hit.block, hit.x, hit.y, hit.z);
    this.firstPerson?.swing();

    if (session.summary.mode === 'survival') {
      const origin = new THREE.Vector3(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5);
      const stacks: ItemStack[] = [];
      const paintingDrop = collectiblePaintingDroppedStack(hit.block, blockState);
      if (paintingDrop) stacks.push(paintingDrop);
      else {
        const farmingDrops = enchantmentFlowerDrops(hit.block, blockState, this.simRandom)
          ?? farmingDropsForBlock(hit.block, blockState, this.simRandom);
        if (farmingDrops !== undefined && harvestable) {
          for (const drop of farmingDrops) if (drop.count > 0) stacks.push(createItemStack(drop.item, drop.count));
        } else if (definition.drop && harvestable) {
          const doubleSlab = isSlabBlock(hit.block) && defaultSlabType(blockState) === 'double';
          for (const rolled of rollBrokenBlockDrops(definition.drop, this.simRandom)) {
            const count = doubleSlab && rolled.item === definition.drop.item ? rolled.count * 2 : rolled.count;
            if (count > 0) stacks.push(createItemStack(rolled.item, count));
          }
        }
        if (harvestable) stacks.push(...this.leafAppleStacks(session, hit));
      }
      deliverHarvestStacks(stacks, {
        magnetism: toolHasMagnetism(toolStack),
        authorize: (stack) => stack,
        insert: (stack) => session.inventory.add(stack),
        spawn: (stack) => { this.spawnDroppedStack(stack, origin.clone()); },
      });
      if (toolStack && losesDurabilityWhenBreakingBlocks(item)) {
        session.inventory.setSlot(session.selectedSlot, damageItem(toolStack, 1));
      }
      session.survival.addExhaustion(0.005);
    }
    this.releaseBlockEntityContents(hit);
  }

  private leafAppleStacks(session: GameSession, hit: VoxelHit): ItemStack[] {
    if (!isLeafBlock(hit.block)) return [];
    const award = applesForBrokenLeaves(session.leafBreaksTowardApple, 1);
    session.leafBreaksTowardApple = award.next;
    if (award.apples <= 0) return [];
    return [createItemStack(ItemId.Apple, award.apples)];
  }

  private breakMinecart(cart: MinecartEntity): void {
    const session = this.session!;
    const broken = session.minecarts.breakCart(cart, session.ridingCartId);
    if (!broken) return;
    this.playWorld('block.break.stone', broken.position.x, broken.position.y, broken.position.z);
    this.firstPerson?.swing();
    const loot = dropsForBrokenMinecart(session.summary.mode, broken.items);
    if (loot.length === 0) return;
    const origin = broken.position.clone().add(new THREE.Vector3(0, 0.2, 0));
    for (const itemId of loot) {
      this.spawnDroppedStack(createItemStack(itemId), origin.clone());
    }
  }

  private releaseBlockEntityContents(hit: VoxelHit): void {
    const session = this.session!;
    const key = `${hit.x},${hit.y},${hit.z}`;
    if (hit.block === BlockId.Chest || hit.block === BlockId.EventChest) {
      const chest = session.world.chests.get(key);
      if (chest) for (const stack of chest.slots) if (stack) this.spawnDroppedStack(stack, new THREE.Vector3(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5));
      session.world.removeChestState(hit.x, hit.y, hit.z);
    } else if (hit.block === BlockId.PortalChest) {
      // Personal portal storage stays with the player.
    } else if (hit.block === BlockId.Furnace) {
      const furnace = session.world.furnaces.get(key);
      if (furnace) for (const stack of furnace.slots) if (stack) this.spawnDroppedStack(stack, new THREE.Vector3(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5));
      session.world.removeFurnaceState(hit.x, hit.y, hit.z);
    }
  }

  private useTargetOrItem(): void {
    const session = this.session!;
    const held = session.inventory.getSlot(session.selectedSlot);
    if (!session.online && held?.itemId === ItemId.FireworkRocket) {
      const origin = session.target
        ? session.target.point.clone().addScaledVector(session.target.normal, 0.2)
        : session.player.eyePosition().addScaledVector(viewDirectionFromLook(this.input.yaw, this.input.pitch), 0.7);
      origin.y += 0.15;
      session.fireworks.spawn(origin, fireworkFlight(held.metadata));
      if (session.summary.mode === 'survival') {
        session.inventory.setSlot(session.selectedSlot, held.count <= 1 ? null : { ...held, count: held.count - 1 });
      }
      this.firstPerson?.swing();
      this.refreshHud();
      return;
    }
    if (!session.online && held?.itemId === ItemId.Bucket) {
      const eye = session.player.eyePosition();
      const direction = viewDirectionFromLook(this.input.yaw, this.input.pitch);
      const cow = session.mobs.raycast(eye, direction, Math.min(3, PLAYER_REACH));
      if (cow?.mob.kind === 'cow' && (!session.target || cow.distance <= session.target.distance)) {
        if (fillBucketWithMilk({
          inventory: session.inventory, selectedSlot: session.selectedSlot, mode: session.summary.mode,
          onDrop: (stack) => this.spawnDroppedStack(stack),
        })) {
          this.ui.toast('Получено ведро молока');
          this.refreshHud();
          return;
        }
      }
    }
    if (shouldOpenBookOnUse(held?.itemId, session.target?.block)) {
      this.openSelectedBook(session);
      return;
    }
    if (session.online) {
      this.sendOnlineUse(session);
      return;
    }
    if (this.tryLocalPetUse(session)) return;
    performUseHeld(this.singleplayerUseContext());
  }

  private openSelectedBook(session: GameSession): void {
    const slot = session.selectedSlot;
    const held = session.inventory.getSlot(slot);
    if (held?.itemId !== ItemId.Book) return;
    this.openGameplayModal();
    this.ui.openBook(held, (content, sign) => {
      if (this.session !== session || session.selectedSlot !== slot) return;
      if (session.online) {
        session.online.client.send({ type: 'book_update', slot, pages: content.pages, title: content.title, sign });
      } else {
        const overflow = writeBookInSlot(session.inventory, slot, content, sign ? PLAYER_CHAT_NAME : undefined);
        if (overflow) this.spawnDroppedStack(overflow);
        this.refreshHud();
        void this.saveSession();
      }
    }, () => {
      this.enterPlaying();
      this.input.tryRequestPointerLock();
    });
  }

  private announcementImageUrl(hash: string | null): string | null {
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
    const origin = this.session?.online?.client.httpOrigin();
    if (!origin) return null;
    return `${origin}/announcements/images/${hash}.png`;
  }

  private openAnnouncementView(
    session: GameSession,
    message: { boardId: string; mode: 'edit' | 'read'; image: string | null },
  ): void {
    if (this.session !== session || message.mode !== 'edit') return;
    this.announcementAbort?.abort();
    this.openGameplayModal();
    this.ui.openAnnouncement({
      boardId: message.boardId,
      mode: message.mode,
      imageUrl: this.announcementImageUrl(message.image),
      onPublish: (file) => this.publishAnnouncement(session, message.boardId, file),
      onClear: () => this.clearAnnouncement(session, message.boardId),
      onClose: () => {
        this.announcementAbort?.abort();
        this.announcementClearWait = undefined;
        this.enterPlaying();
        this.input.tryRequestPointerLock();
      },
    });
  }

  private async publishAnnouncement(
    session: GameSession,
    boardId: string,
    file: File,
  ): Promise<{ ok: boolean; message: string; imageUrl?: string }> {
    const client = session.online?.client;
    const origin = client?.httpOrigin();
    const token = client?.sessionToken();
    if (!origin || !token) return { ok: false, message: 'Нет соединения с сервером.' };
    if (file.size > 5 * 1024 * 1024) return { ok: false, message: 'Файл слишком большой. Максимум 5 МБ.' };
    const abort = new AbortController();
    this.announcementAbort = abort;
    try {
      const response = await fetch(`${origin}/announcements/${boardId}/image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: file,
        signal: abort.signal,
      });
      const payload = await response.json().catch(() => undefined) as { message?: string; image?: string } | undefined;
      if (!response.ok) {
        return { ok: false, message: payload?.message || 'Не удалось опубликовать изображение.' };
      }
      const imageUrl = this.announcementImageUrl(typeof payload?.image === 'string' ? payload.image : null);
      return {
        ok: true,
        message: payload?.message || 'Изображение опубликовано.',
        ...(imageUrl ? { imageUrl } : {}),
      };
    } catch {
      if (abort.signal.aborted) return { ok: false, message: 'Публикация отменена.' };
      return { ok: false, message: 'Не удалось опубликовать изображение. Проверьте соединение.' };
    }
  }

  private finishAnnouncementClear(boardId: string, cleared: boolean): void {
    const wait = this.announcementClearWait;
    if (!wait || wait.boardId !== boardId || !cleared) return;
    this.announcementClearWait = undefined;
    wait.resolve({ ok: true, message: 'Изображение удалено.' });
  }

  private clearAnnouncement(
    session: GameSession,
    boardId: string,
  ): Promise<{ ok: boolean; message: string }> {
    const client = session.online?.client;
    if (!client) return Promise.resolve({ ok: false, message: 'Нет соединения с сервером.' });
    client.send({ type: 'announcement_clear', boardId });
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (this.announcementClearWait?.resolve === resolve) this.announcementClearWait = undefined;
        resolve({ ok: false, message: 'Не удалось удалить изображение. Проверьте соединение.' });
      }, 4000);
      this.announcementClearWait = {
        boardId,
        resolve: (result) => {
          window.clearTimeout(timer);
          resolve(result);
        },
      };
    });
  }

  private openSignEditor(x: number, y: number, z: number, lines?: readonly string[]): void {
    const session = this.session;
    if (!session || session.world.getBlock(x, y, z, false) !== BlockId.OakSign) return;
    this.openGameplayModal();
    this.ui.openSign(lines ?? session.world.signText(x, y, z), (edited) => {
      if (this.session !== session) return;
      if (session.online) session.online.client.send({ type: 'sign_update', x, y, z, lines: edited });
      else if (session.world.setSignText(x, y, z, edited)) void this.saveSession();
    }, () => {
      this.enterPlaying();
      this.input.tryRequestPointerLock();
    });
  }

  private singleplayerUseContext(): UseSimulationContext {
    const session = this.session!;
    const game = this;
    return {
      world: session.world,
      inventory: session.inventory,
      get selectedSlot() { return session.selectedSlot; },
      set selectedSlot(value) { session.selectedSlot = value; },
      gamemode: session.summary.mode,
      reach: PLAYER_REACH,
      hit: session.target,
      eyePosition: () => session.player.eyePosition(),
      viewDirection: () => {
        const yaw = game.input?.yaw;
        const pitch = game.input?.pitch;
        if (typeof yaw === 'number' && typeof pitch === 'number') {
          return viewDirectionFromLook(yaw, pitch);
        }
        return session.player.viewDirection();
      },
      get yaw() { return game.input?.yaw ?? session.player.yaw; },
      get position() { return session.player.position; },
      intersectsBlock: (x, y, z) => session.player.intersectsBlock(x, y, z),
      intersectsCollisionBoxes: (boxes) => session.player.intersectsCollisionBoxes(boxes),
      get foodUseTicks() { return session.foodUseTicks; },
      set foodUseTicks(value) { session.foodUseTicks = value; },
      get bowUseTicks() { return session.bowUseTicks; },
      set bowUseTicks(value) { session.bowUseTicks = value; },
      get ridingCartId() { return session.ridingCartId; },
      set ridingCartId(value) { session.ridingCartId = value; },
      minecarts: session.minecarts,
      redstone: session.redstone,
      random: this.simRandom,
      enterVehicle: (cartId) => {
        game.mountMinecart(cartId);
        return session.ridingCartId === cartId;
      },
      effects: {
        toast: (message) => game.ui.toast(message),
        swing: () => game.firstPerson?.swing(),
        playWorld: (event, x, y, z, options) => game.playWorld(event as SoundEventId, x, y, z, options),
        playBlock: (_action, block, x, y, z) => game.playBlockSound('place', block, x, y, z),
        openContainer: (kind, x, y, z) => {
          const hit = session.target
            && session.target.x === x && session.target.y === y && session.target.z === z
            ? session.target
            : {
              x, y, z,
              block: session.world.getBlock(x, y, z, false),
              normal: new Vec3(0, 1, 0),
              distance: 0,
              point: new Vec3(x + 0.5, y + 0.5, z + 0.5),
            };
          game.openBlockInventory(kind, hit);
        },
        onBedUsed: (x, y, z) => {
          const rest = resolveBedRest(session.world, x, y, z);
          if (!rest || session.survival.dead || session.ridingCartId) return;
          session.restingBed = rest;
          session.player.teleport(bedRestPosition(rest));
          game.syncLocalRenderFromPlayer();
        },
        onSignUsed: (x, y, z) => game.openSignEditor(x, y, z),
        onFlintIgnite: (target) => {
          if (target !== 'tnt') game.playWorld(
            'fire.ignite',
            session.player.position.x,
            session.player.position.y + 1,
            session.player.position.z,
          );
          game.firstPerson?.swing();
        },
        onFlintAlreadyPrimed: () => { game.firstPerson?.swing(); },
        dropOverflow: (stack) => game.spawnDroppedStack(stack),
        onPlaced: (x, y, z, blockId) => {
          if (blockId === BlockId.OakSign) game.openSignEditor(x, y, z);
        },
      },
    };
  }

  private removeDoor(x: number, y: number, z: number): void {
    const session = this.session!;
    const { lowerY, upperY } = clearDoorBlocks(session.world, x, y, z);
    session.redstone.notifyBlockChanged(x, lowerY, z);
    session.redstone.notifyBlockChanged(x, upperY, z);
  }

  private updateFoodUse(): void {
    const session = this.session!;
    if (session.bowUseTicks > 0) {
      const stack = this.selectedStack();
      if (this.input.using && stack?.itemId === ItemId.Bow) session.bowUseTicks += 1;
      else {
        if (stack?.itemId === ItemId.Bow) this.releaseBow(stack);
        session.bowUseTicks = 0;
      }
    }
    if (session.foodUseTicks <= 0) return;
    const stack = this.selectedStack();
    const item = stack ? tryGetItemDefinition(stack.itemId) : undefined;
    if (!this.input.using || item?.kind !== 'food' || !session.survival.canConsumeFood(item.id)) {
      session.foodUseTicks = 0;
      return;
    }
    session.foodUseTicks += 1;
    const eatOrDrink = consumableSoundEvent(item);
    if (session.foodUseTicks >= 32) {
      if (session.survival.consumeFood(item, session.inventory)) {
        this.playLocal(eatOrDrink);
        this.ui.toast(`Съедено: ${item.name}`);
      }
      session.foodUseTicks = 0;
    } else if (session.foodUseTicks % 8 === 0) {
      this.playLocal(eatOrDrink, { volume: 0.55 });
    }
  }

  private releaseBow(stack: ItemStack): void {
    const session = this.session!;
    const charge = session.combat.bowCharge(session.bowUseTicks);
    if (!charge.canFire) return;
    if (session.summary.mode === 'survival' && !this.consumeArrow(session)) {
      this.ui.toast('Нужна стрела');
      return;
    }
    if (session.summary.mode !== 'survival') {
      this.lastConsumedArrow = session.inventory.has(ItemId.FireArrow, 1) ? ItemId.FireArrow
        : session.inventory.has(ItemId.WHArrow, 1) ? ItemId.WHArrow : ItemId.Arrow;
    }
    const aim = this.sampleLocalAim(session);
    const spawned = bowSpawnFromAim(aim);
    const flaming = this.lastConsumedArrow === ItemId.FireArrow;
    session.arrows.spawn(spawned.origin, spawned.direction, charge.launchSpeed, charge.baseDamage, charge.critical,
      flaming, undefined, LOCAL_PLAYER_FOCUS_ID, undefined, undefined,
      this.lastConsumedArrow === ItemId.WHArrow ? 'wh' : flaming ? 'fire' : 'normal');
    if (session.summary.mode === 'survival') {
      session.inventory.setSlot(session.selectedSlot, damageItem(stack, 1));
    }
    this.playLocal('bow.shoot');
    this.firstPerson?.swing();
  }

  private processMobEvents(): void {
    const session = this.session!;
    for (const drop of session.mobs.consumeDrops()) {
      session.drops.spawn(drop.stack, drop.position, { velocity: drop.velocity });
    }
    for (const event of session.mobs.consumePlayerDamage()) this.damagePlayerFromMob(event);
    for (const event of session.mobs.consumeExplosions()) {
      this.explosionQueue.enqueue({
        x: event.position.x,
        y: event.position.y,
        z: event.position.z,
        radius: event.radius,
        power: event.power,
      });
    }
  }

  private processDetachedBlocks(): void {
    const session = this.session!;
    const events = session.world.consumeDetachedBlocks();
    if (events.length) session.redstone.notifyBlocksChanged(events);
    for (const event of events) {
      // Environmental drops also exist in Creative; lava destroys without loot.
      if (event.reason === 'lava') continue;
      const paintingDrop = collectiblePaintingDroppedStack(event.block, event.state);
      if (paintingDrop) {
        this.spawnDroppedStack(
          paintingDrop,
          new THREE.Vector3(event.x + 0.5, event.y + 0.3, event.z + 0.5),
        );
        continue;
      }
      const farmingDrops = enchantmentFlowerDrops(event.block, event.state, this.simRandom)
        ?? farmingDropsForBlock(event.block, event.state, this.simRandom);
      if (farmingDrops !== undefined) {
        for (const drop of farmingDrops) if (drop.count > 0) this.spawnDroppedStack(
          createItemStack(drop.item, drop.count),
          new THREE.Vector3(event.x + 0.5, event.y + 0.3, event.z + 0.5),
        );
        continue;
      }
      const drop = getBlockDefinition(event.block).drop;
      if (!drop) continue;
      for (const rolled of rollBrokenBlockDrops(drop, this.simRandom)) {
        if (rolled.count > 0) this.spawnDroppedStack(createItemStack(rolled.item, rolled.count),
          new THREE.Vector3(event.x + 0.5, event.y + 0.3, event.z + 0.5));
      }
    }
  }

  private updateRedstone(): void {
    const session = this.session!;
    const bodies: PressureBody[] = [];
    const playerBox = session.player.aabb;
    bodies.push({ ...playerBox, living: true });
    for (const mob of session.mobs.entities) {
      if (!mob.alive) continue;
      bodies.push({
        ...aabbFromBody(mob.position.x, mob.position.y, mob.position.z, mob.definition.width, mob.definition.height),
        living: true,
      });
    }
    for (const drop of session.drops.entities) {
      bodies.push({
        ...aabbFromBody(drop.position.x, drop.position.y, drop.position.z, DROPPED_ITEM_WIDTH, DROPPED_ITEM_HEIGHT),
        living: false,
      });
    }
    const occupied = pressurePlateActivationKeys(session.world, bodies);
    for (const key of occupied) {
      if (session.activePressurePlates.has(key)) continue;
      const [x, y, z] = key.split(',').map(Number) as [number, number, number];
      session.redstone.setPressurePlateOccupied(x, y, z, true);
    }
    for (const key of session.activePressurePlates) {
      if (occupied.has(key)) continue;
      const [x, y, z] = key.split(',').map(Number) as [number, number, number];
      session.redstone.setPressurePlateOccupied(x, y, z, false);
    }
    session.activePressurePlates = occupied;
    session.redstone.update(FIXED_DT);
    for (const event of session.redstone.consumeExplosionEvents()) {
      this.explosionQueue.enqueue({
        x: event.position.x,
        y: event.position.y,
        z: event.position.z,
        radius: event.radius,
        power: event.power,
        profile: getTntProfile(event.blockId),
      });
    }
  }

  private damagePlayerFromMob(event: MobPlayerDamageEvent): void {
    const session = this.session!;
    if (session.summary.mode === 'creative') return;
    const damage = session.survival.damage(event.amount, event.source === 'arrow' ? 'projectile' : 'melee', {
      armor: session.inventory,
    });
    if (!damage.fullHurt) return;
    session.mobs?.assignOwnedWolfTarget(LOCAL_PLAYER_FOCUS_ID, event.mobId, 'mob', 'defend');
    if (event.source === 'melee') {
      session.player.receiveMeleeKnockback({
        x: session.player.position.x - event.position.x,
        z: session.player.position.z - event.position.z,
      });
    } else if (event.knockback) session.player.velocity.add(event.knockback);
  }

  private processExplosionQueue(): void {
    const session = this.session!;
    if (this.explosionQueue.pendingCount === 0) return;
    const mobile = isCoarsePointer();
    const changed: Array<{ x: number; y: number; z: number }> = [];
    this.explosionQueue.process(session.world, {
      budgetMs: mobile ? 1.8 : 3.5,
      maxJobs: mobile ? 6 : 12,
      maxVoxels: mobile ? 256 : 512,
      remainingPrimedCapacity: session.redstone.primedCapacityRemaining,
      random: this.simRandom,
      onResolved: (job) => {
        this.applyExplosionDamage(job.x, job.y, job.z, job.radius, job.power);
        if (shouldPlayExplosion(this.explosionSounds, job, session.playTicks)) {
          this.playWorld('explosion', job.x, job.y, job.z);
        }
      },
      onContents: (block) => {
        changed.push({ x: block.x, y: block.y, z: block.z });
        this.releaseBlockEntityContents({
          x: block.x,
          y: block.y,
          z: block.z,
          block: block.previous,
          distance: 0,
          normal: new Vec3(),
          point: new Vec3(block.x + 0.5, block.y + 0.5, block.z + 0.5),
        });
        const paintingDrop = collectiblePaintingDroppedStack(block.previous, block.previousState);
        if (paintingDrop) {
          this.spawnDroppedStack(
            paintingDrop,
            new THREE.Vector3(block.x + 0.5, block.y + 0.3, block.z + 0.5),
          );
        }
      },
      onChainedTnt: (tnt) => {
        session.redstone.primeTnt(tnt.x, tnt.y, tnt.z, tnt.fuseSeconds, {
          blockAlreadyRemoved: true,
          blockId: tnt.blockId,
        });
      },
    });
    if (changed.length > 0) session.redstone.notifyBlocksChanged(changed);
  }

  private applyExplosionDamage(x: number, y: number, z: number, radius: number, power: number): void {
    const session = this.session!;
    const originX = x;
    const originY = y;
    const originZ = z;
    const playerX = session.player.position.x;
    const playerY = session.player.position.y + session.player.height * 0.5;
    const playerZ = session.player.position.z;
    const dx = playerX - originX;
    const dy = playerY - originY;
    const dz = playerZ - originZ;
    const distanceToPlayer = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const playerExposure = clamp(1 - distanceToPlayer / (radius * 1.7), 0, 1);
    if (session.summary.mode === 'survival' && playerExposure > 0) {
      session.survival.damage(Math.ceil(playerExposure * power * 5), 'explosion', { armor: session.inventory });
      const lengthSq = dx * dx + dy * dy + dz * dz;
      if (lengthSq > 1e-6) {
        const inverse = 1 / Math.sqrt(lengthSq);
        session.player.velocity.x += dx * inverse * playerExposure * 8;
        session.player.velocity.y += dy * inverse * playerExposure * 8 + playerExposure * 4;
        session.player.velocity.z += dz * inverse * playerExposure * 8;
      }
    }
    const attackerPosition = new THREE.Vector3(originX, originY, originZ);
    for (const mob of session.mobs.entities) {
      const distance = mob.position.distanceTo(attackerPosition);
      const exposure = clamp(1 - distance / (radius * 1.5), 0, 1);
      if (exposure > 0) {
        session.mobs.damage(mob, exposure * power * 5, {
          source: 'explosion',
          attackerPosition,
          knockback: exposure * 8,
        });
      }
    }
  }

  /** Forwards a GameUI-stamped inventory mutation. Does not stamp again. */
  private sendInventoryAction(message: ClientInventoryActionMessage): void {
    const online = this.session?.online;
    if (!online) return;
    transmitInventoryIntent((payload) => online.client.send(payload), message);
  }

  private dropSelectedItem(): void {
    const session = this.session;
    if (!session || this.lifecycle.state !== 'PLAYING') return;
    const stack = this.selectedStack();
    if (!stack) return;
    if (session.online) {
      this.sendInventoryAction(this.ui.stampInventorySubmission({
        type: 'inventory_action',
        action: 'drop_selected',
        slot: session.selectedSlot,
        count: 1,
      }));
      return;
    }
    const dropped = { ...stack, count: 1 };
    session.inventory.setSlot(session.selectedSlot, stack.count <= 1 ? null : { ...stack, count: stack.count - 1 });
    session.drops.drop(dropped, session.player.eyePosition(), viewDirectionFromLook(this.input.yaw, this.input.pitch));
    this.refreshHud();
  }

  private spawnDroppedStack(stack: ItemStack, position?: Vec3Like): void {
    const session = this.session;
    if (!session || session.online) return;
    const origin = position ?? (() => {
      const scattered = dropScatterOrigin(session.player.position, this.simRandom);
      return new THREE.Vector3(scattered[0], scattered[1], scattered[2]);
    })();
    session.drops.spawn(stack, origin, {
      velocity: new THREE.Vector3(...dropScatterVelocity(this.simRandom)),
    });
  }

  private consumeArrow(session: GameSession): boolean {
    const selected = this.selectedStack();
    if (selected?.itemId === ItemId.FireArrow && session.inventory.remove(ItemId.FireArrow, 1) === 1) {
      this.lastConsumedArrow = ItemId.FireArrow;
      return true;
    }
    if (session.inventory.remove(ItemId.FireArrow, 1) === 1) {
      this.lastConsumedArrow = ItemId.FireArrow;
      return true;
    }
    if (session.inventory.remove(ItemId.WHArrow, 1) === 1) {
      this.lastConsumedArrow = ItemId.WHArrow;
      return true;
    }
    if (session.inventory.remove(ItemId.Arrow, 1) === 1) {
      this.lastConsumedArrow = ItemId.Arrow;
      return true;
    }
    this.lastConsumedArrow = undefined;
    return false;
  }

  private mountMinecart(id: string): void {
    const session = this.session!;
    const cart = session.minecarts.get(id);
    if (!cart || !session.minecarts.isRideable(cart)) return;
    if (!isPlayerCenterInsidePlayableWorld(cart.position.x, cart.position.z)) return;
    if (session.ridingCartId === id) return;
    if (session.ridingCartId) {
      this.ui.toast('Сначала выйдите из текущей вагонетки.');
      return;
    }
    if (cart.rider) {
      this.ui.toast('Вагонетка занята.');
      return;
    }
    session.ridingCartId = id;
    cart.rider = true;
    this.minecartDismountHeld = true;
    session.player.position.set(cart.position.x, cart.position.y + 0.2, cart.position.z);
    session.player.previousPosition.copy(session.player.position);
    session.player.velocity.set(0, 0, 0);
  }

  private clearMinecartRide(session: GameSession, relocate = false): void {
    const id = session.ridingCartId;
    if (!id) return;
    session.ridingCartId = undefined;
    const cart = session.minecarts.get(id);
    if (cart) cart.rider = false;
    if (!relocate || !cart) return;
    const exit = session.minecarts.findDismountPosition(cart);
    session.player.position.copy(exit);
    session.player.previousPosition.copy(exit);
    session.player.velocity.set(0, 0, 0);
  }

  private updateMinecartRiding(session: GameSession): void {
    const id = session.ridingCartId;
    if (!id) {
      this.minecartDismountHeld = this.input.movement().sneak;
      return;
    }
    const cart = session.minecarts.get(id);
    if (!cart || !session.minecarts.isRideable(cart)) {
      this.clearMinecartRide(session);
      return;
    }
    const edge = minecartDismountFromSprint(this.input.movement().sneak, this.minecartDismountHeld);
    this.minecartDismountHeld = edge.held;
    if (edge.dismount) {
      this.clearMinecartRide(session, true);
      return;
    }
    session.player.position.set(cart.position.x, cart.position.y + 0.2, cart.position.z);
    session.player.previousPosition.set(cart.previousPosition.x, cart.previousPosition.y + 0.2, cart.previousPosition.z);
    session.player.velocity.copy(cart.velocity);
    session.player.fallDistance = 0;
  }

  private selectedStack(): ItemStack | null {
    return this.session?.inventory.getSlot(this.session.selectedSlot) ?? null;
  }

  private selectHotbar(index: number): void {
    if (!this.session) return;
    this.session.selectedSlot = clamp(Math.floor(index), 0, 8);
    this.canvas.dataset.hotbar = String(this.session.selectedSlot);
    this.session.miningProgress = 0;
    this.session.miningTarget = undefined;
    this.session.foodUseTicks = 0;
    this.session.bowUseTicks = 0;
    if (this.session.online) this.session.online.localFoodUse = undefined;
    this.commitOnlineHotbarSelect(this.session);
    this.session.combat.setHeldItem(this.selectedStack()?.itemId);
    this.refreshHud();
  }

  /**
   * 1–9 and the wheel change the local slot immediately. They do not allocate
   * a movement command: the next fixed-tick input carries `selectedSlot`, and
   * a same-frame attack/use already includes `action.selectedSlot`.
   */
  private commitOnlineHotbarSelect(session: GameSession): void {
    const online = session.online;
    if (!online) return;
    online.pendingHotbar = noteHotbarSelect(online.inputSeq, session.selectedSlot);
  }

  private openChat(prefix = ''): void {
    this.cancelLocalEmote();
    if (!this.session || this.lifecycle.state !== 'PLAYING') return;
    if (this.ui.isInventoryOpen() || this.ui.isChatOpen() || this.ui.isHologramEditorOpen()
      || this.ui.isAuctionOpen() || this.ui.isClanOpen() || this.ui.isGameMenuOpen() || this.ui.isTradeOpen()) return;
    this.input.releaseActions();
    this.input.releasePointerLock();
    this.ui.setChatInputHistory(this.chat.history);
    this.ui.openChat(prefix);
  }

  private closeChatAndResumeLook(): void {
    this.ui.closeChat();
    this.input.clearHeldKeys();
    this.lifecycle.resumePlayingIfVisible();
    this.canvas.focus({ preventScroll: true });
    if (this.lifecycle.state === 'PLAYING') this.input.tryRequestPointerLock();
  }

  private submitChat(raw: string): void {
    const session = this.session;
    if (!session) return;
    const parsed = outgoingChatText(raw);
    if (parsed.kind === 'empty') return;
    if (parsed.kind === 'too-long') {
      this.pushChat('error', CHAT_TOO_LONG_ERROR);
      return;
    }
    const channel = this.ui.getChatChannel();
    if (channel === 'clan' && !this.ui.isPlayerInClan()) return;
    const trimmed = parsed.text;
    this.chat.rememberInput(trimmed);
    this.ui.setChatInputHistory(this.chat.history);
    this.pendingChatDraft = trimmed;
    this.ui.clearChatDraft();
    if (session.online) {
      session.online.client.send({
        type: 'chat',
        text: trimmed,
        channel,
        clientRequestId: randomUuid(),
      });
      return;
    }
    const dispatched = dispatchChatLine(trimmed, this.commandContext());
    if (dispatched.parsed.kind === 'say') {
      this.pushChat('player', dispatched.parsed.text, { from: PLAYER_CHAT_NAME, channel });
    } else if (dispatched.parsed.kind === 'command') {
      this.pushChat('command', trimmed);
      const kind = dispatched.result?.ok ? 'system' : 'error';
      for (const line of dispatched.result?.lines ?? []) {
        if (line) this.pushChat(kind, line);
      }
    }
  }

  private pushChat(
    kind: 'system' | 'player' | 'command' | 'death' | 'error',
    text: string,
    extra: { from?: string; channel?: ChatChannel; id?: string; style?: ChatMessageStyle; nameStyle?: PlayerNameStyle } = {},
  ): void {
    const message = this.chat.push(kind, text, performance.now(), extra);
    this.ui.appendChat(message);
  }

  private commandContext(): CommandContext {
    const session = this.session!;
    return {
      playerName: PLAYER_CHAT_NAME,
      get mode() { return session.summary.mode; },
      setMode: (mode) => this.setGameMode(mode),
      get timeOfDay() { return session.world.timeOfDay; },
      setTime: (ticks) => {
        session.world.timeOfDay = ((Math.floor(ticks) % 24_000) + 24_000) % 24_000;
      },
      get seed() { return session.summary.seed; },
      give: (itemId, count) => this.giveItems(itemId, count),
      teleport: (x, y, z) => this.teleportPlayer(x, y, z),
      playerPosition: () => ({
        x: session.player.position.x,
        y: session.player.position.y,
        z: session.player.position.z,
      }),
      clearInventory: () => {
        let count = 0;
        for (const stack of session.inventory.slots) if (stack) count += stack.count;
        for (const stack of Object.values(session.inventory.armor)) if (stack) count += stack.count;
        if (session.inventory.offhand) count += session.inventory.offhand.count;
        session.inventory.clear();
        this.refreshHud();
        return count;
      },
      kill: () => {
        session.survival.damage(1000, 'generic', { ignoreInvulnerability: true, bypassArmor: true });
      },
    };
  }

  private syncLocalCreativeFlight(
    session: GameSession,
    gamemode: GameMode = session.summary.mode,
  ): void {
    syncCreativeFlightAllowed(session.player, gamemode);
    this.input.setJumpLockAllowed(gamemode !== 'creative');
    // Same gamemode argument, before the handler returns to sample movement.
    this.syncMobileSneakMode(session, gamemode);
  }

  /**
   * Crouch latches on the ground and holds only while this player is actually flying.
   * Pass the gamemode explicitly when an authoritative message has it in hand.
   * Call again after `isFlying` changes; a same-mode call does not clear a ground latch.
   */
  private syncMobileSneakMode(
    session: GameSession,
    gamemode: GameMode = session.summary.mode,
  ): void {
    this.input.setMobileSneakFlightHold(
      mobileSneakFlightHold(gamemode, session.player.isFlying),
    );
  }

  private setGameMode(mode: GameMode): void {
    const session = this.session!;
    session.summary.mode = mode;
    this.syncLocalCreativeFlight(session, mode);
    if (mode !== 'creative') session.player.isFlying = false;
    this.syncMobileSneakMode(session);
    this.refreshHud();
  }

  private giveItems(itemId: string, count: number): { given: number; leftover: number } {
    const session = this.session!;
    const leftover = session.inventory.addItem(itemId, count);
    if (leftover > 0) {
      this.spawnDroppedStack(
        createItemStack(itemId, leftover),
        session.player.position.clone().add(new THREE.Vector3(0, 0.35, 0)),
      );
    }
    this.refreshHud();
    return { given: count - leftover, leftover };
  }

  private teleportPlayer(x: number, y: number, z: number): void {
    const session = this.session!;
    this.clearMinecartRide(session);
    session.restingBed = undefined;
    const destination = new THREE.Vector3(x, clamp(y, 1, WORLD_HEIGHT - 3), z);
    session.player.teleport(destination);
    this.syncLocalRenderFromPlayer();
  }

  private listenerPose() {
    const session = this.session;
    if (!session) return undefined;
    const eye = session.player.eyePosition();
    return { x: eye.x, y: eye.y, z: eye.z, yaw: session.player.yaw, pitch: session.player.pitch };
  }

  private playLocal(event: SoundEventId, options?: PlaySoundOptions): void {
    this.audio.play(event, options);
  }

  private playWorld(event: SoundEventId, x: number, y: number, z: number, options?: PlaySoundOptions): void {
    this.audio.playAt(event, { x, y, z }, this.listenerPose(), options);
  }

  private playBlockSound(
    action: BlockSoundAction,
    blockId: BlockId,
    x: number,
    y: number,
    z: number,
    options?: PlaySoundOptions,
  ): void {
    this.audio.playBlock(action, blockId, { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, this.listenerPose(), options);
  }

  private closeOpenChestAudio(): void {
    if (!this.openChestKey) return;
    const [x, y, z] = this.openChestKey.split(',').map(Number) as [number, number, number];
    this.playWorld('chest.close', x + 0.5, y + 0.5, z + 0.5);
    this.openChestKey = undefined;
  }

  private updateFootsteps(session: GameSession, horizontalDistance: number): void {
    if (!advanceFootsteps(this.footsteps, {
      grounded: session.player.onGround,
      sneaking: session.player.sneaking,
      flying: session.player.isFlying,
      inWater: session.player.inWater,
      sprinting: session.player.sprinting,
      horizontalDistance,
    })) return;
    const feet = blockUnderFeet(session.player.position.x, session.player.position.y, session.player.position.z);
    let block = session.world.getBlock(feet.x, feet.y, feet.z, false);
    if (block === BlockId.Air && feet.y > 0) {
      block = session.world.getBlock(feet.x, feet.y - 1, feet.z, false);
      feet.y -= 1;
    }
    // Player-local: keep material from the block underfoot, but do not pan below the camera.
    this.playBlockSound('step', block, feet.x, feet.y, feet.z, { positional: false });
  }

  private onPlayerDamaged(result: DamageResult): void {
    if (result.accepted && !result.ignored && (result.dealt > 0 || result.fullHurt)) {
      this.playLocal('player.hurt');
    }
    if (!result.fullHurt || result.ignored) return;
    this.hurt.trigger(performance.now(), { periodic: isPeriodicDamageSource(result.source) });
  }

  /** Close overlays and restore PLAYING input after an online respawn. */
  private restoreOnlinePlayingFromRespawn(): void {
    const session = this.session;
    if (!session?.online) return;
    this.lifecycle.beginOnlineRespawnRestore();
    this.deathShown = false;
    this.onlineRespawnPending = false;
    this.syncLocalCreativeFlight(session);
    this.syncMobileSneakMode(session);
    this.clearMinecartRide(session);
    session.miningProgress = 0;
    session.miningTarget = undefined;
    session.foodUseTicks = 0;
    session.bowUseTicks = 0;
    session.online.localFoodUse = undefined;
    session.worldRenderer.setOpenChest(undefined);
    const chatOpen = this.ui.isChatOpen();
    const inventoryOpen = this.ui.isInventoryOpen();
    this.ui.closeInventory(false);
    this.ui.closeAuction();
    this.ui.closeClan();
    this.ui.closeBuyer();
    this.ui.closeGameMenu();
    this.ui.closeTrade();
    this.ui.closeChat();
    this.ui.closeHologramEditor();
    this.ui.hidePointerLockFallback();
    this.ui.enterGame();
    const plan = planOnlineRespawnInputRestore({
      state: this.lifecycle.state,
      pointerLocked: this.input.isPointerLocked(),
      chatOpen,
      inventoryOpen,
    });
    if (plan.clearHeldKeys) this.input.clearHeldKeys();
    this.lifecycle.setState(plan.lifecycle);
    this.lifecycle.resumePlayingIfVisible();
    if (plan.focusCanvas) this.canvas.focus({ preventScroll: true });
    let requestedLock = false;
    if (plan.requestPointerLock && this.lifecycle.state === 'PLAYING') {
      requestedLock = this.input.tryRequestPointerLock();
    }
    if (!requestedLock) this.lifecycle.endOnlineRespawnRestore();
  }

  private handleDeath(source?: DamageSource): void {
    const session = this.session;
    if (!session || this.deathShown) return;
    this.cancelLocalEmote();
    session.restingBed = undefined;
    this.clearMinecartRide(session);
    this.deathShown = true;
    this.pushChat('death', deathMessage(source ?? session.survival.lastDamage?.source ?? 'generic'));
    this.ui.closeChat();
    this.ui.closeAuction();
    this.ui.closeClan();
    this.ui.closeBuyer();
    this.ui.closeGameMenu();
    this.ui.closeTrade();
    this.lifecycle.setState('DEAD');
    this.playLocal('player.death', { audibleWhilePaused: true });
    this.ui.hidePointerLockFallback();
    this.input.releasePointerLock();
    this.input.releaseActions();
    if (session.online) {
      this.ui.showDeath(
        () => this.requestOnlineRespawn(),
        () => void this.saveAndQuit(),
      );
      return;
    }
    if (session.summary.mode === 'survival') {
      for (const stack of session.inventory.slots) if (stack) this.spawnDroppedStack(stack);
      for (const stack of Object.values(session.inventory.armor)) if (stack) this.spawnDroppedStack(stack);
      if (session.inventory.offhand) this.spawnDroppedStack(session.inventory.offhand);
      session.inventory.clear();
    }
    void this.saveSession();
    this.ui.showDeath(
      () => {
        const loading = this.returnLocalToSpawn(session, true);
        this.deathShown = false;
        if (!loading) {
          this.syncLocalRenderFromPlayer();
          this.enterPlaying();
        }
      },
      () => void this.saveAndQuit(),
    );
  }

  private requestOnlineRespawn(): void {
    const session = this.session;
    if (!session?.online || this.onlineRespawnPending) return;
    this.onlineRespawnPending = true;
    session.online.client.send({ type: 'respawn' });
  }

  private render(alpha: number): void {
    const now = performance.now();
    const session = this.session;
    if (session) {
      const sampled = this.localRender.sample(this.accumulator, FIXED_DT);
      const position = this.interpolatedPlayerPosition.set(sampled.x, sampled.y, sampled.z);
      this.lastRenderAlpha = sampled.alpha;
      this.updatePlayerPresentation(session, position, now);
      this.refreshHeldTouchAim();
      if (playerGameplayAllowed(this.lifecycle.state, this.ui.isBlockingOverlay())) {
        this.refreshLocalCrosshair(session);
        if (session.online) this.pollOnlineActionEdges(session);
      }
      motionProbe.recordRender({
        online: Boolean(session.online),
        fps: this.fps,
        ticks: this.lastSimParts.ticks,
        alpha: sampled.alpha,
        leftover: this.accumulator,
        simTick: sampled.simTick,
        fromTick: sampled.fromTick,
        toTick: sampled.toTick,
        position: session.player.position,
        previous: session.player.previousPosition,
        render: position,
        renderPrev: this.localRender.previous,
        renderCurr: this.localRender.current,
        camera: this.camera.position,
        ignoreNetworkMotion: Boolean(session.online?.ignoreNetworkMotion),
        isolationMode: session.online?.isolationMode,
        ignoreNetworkSend: Boolean(session.online?.ignoreNetworkSend),
        ignoreNetworkState: Boolean(session.online?.ignoreNetworkState),
      });
      const sprintFov = session.player.sprinting ? 7 : 0;
      const bowZoom = session.bowUseTicks > 0
        ? session.combat.bowCharge(session.bowUseTicks).power * 8
        : 0;
      const nextFov = this.camera.fov + ((this.settings.fov + sprintFov - bowZoom) - this.camera.fov) * 0.18;
      if (Math.abs(nextFov - this.camera.fov) >= 0.02) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      if (session.online?.remotes.size || (import.meta.env.MODE === 'crowd-dev' && this.crowdBench)) {
        this.camera.updateMatrixWorld();
        this.remoteFrustum.setFromProjectionMatrix(
          this.remoteProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
        );
      }
      session.online?.remotes.forEach((remote) => {
        remote.interpolate(
          now,
          this.renderDeltaSeconds,
          daylightFactor(session.world.timeOfDay),
          this.remoteFrustum,
        );
        remote.updateNameplate(this.camera, now);
      });
      if (import.meta.env.MODE === 'crowd-dev') this.crowdBench?.frame(now, this.renderDeltaSeconds, this.remoteFrustum);
      session.online?.buyers.forEach((buyer) => {
        buyer.update(this.renderDeltaSeconds, daylightFactor(session.world.timeOfDay));
      });
      if (session.online) {
        applyInterpolatedEntityVisuals(session, session.online.interpolator, now);
      } else {
        session.falling.interpolate(clamp(alpha, 0, 1));
        session.redstone.interpolatePrimedTnt(clamp(alpha, 0, 1));
        session.mobs.interpolateVisuals(alpha);
        session.drops.interpolateVisuals(alpha);
        session.arrows.interpolateVisuals(alpha);
        session.minecarts.interpolateVisuals(alpha);
      }
      this.skyCloudTime += this.renderDeltaSeconds;
      this.sky.setPosition(this.camera.position.x, this.camera.position.y, this.camera.position.z);
      this.updateEnvironment(session.world.timeOfDay);
      this.updateBreakingOverlay();
    }
    this.ui.setHurtFlash(this.hurt.flashAlpha(now));
    this.ui.fadeChatLines(now, chatLineOpacity);
    this.holograms?.update();
    this.claimBoundaries?.update(now);
    this.worldBorderRenderer?.update(this.camera.position.x, this.camera.position.z);
    this.renderer.info.reset();
    tickEnchantGlint(this.renderDeltaSeconds);
    this.renderer.render(this.scene, this.camera);
    if (session?.online && !session.survival.dead && !session.restingBed && !this.emotes?.blocksPrimaryHand
      && playerGameplayAllowed(this.lifecycle.state, this.ui.isBlockingOverlay()) && !document.hidden) {
      // The pivot is the interpolated player's eye in every perspective, including front view.
      const pivot = this.cameraPivot;
      this.meleeClicks.view = {
        frame: ++this.meleeFrame, presentedAt: performance.now(), command: session.online.inputSeq,
        epoch: session.online.movementEpoch, fraction: this.lastRenderAlpha,
        x: pivot.x, y: pivot.y, z: pivot.z, yaw: this.input.yaw, pitch: this.input.pitch,
      };
    } else this.meleeClicks.clear();
    this.firstPerson?.render(this.renderer);
    this.characterPreview?.render(this.renderDeltaSeconds);
  }

  private updatePlayerPresentation(session: GameSession, position: THREE.Vector3, now: number): void {
    this.advanceLocalEmote(this.renderDeltaSeconds);
    const perspective = this.renderCameraPerspective(session);
    const thirdPerson = perspective !== 'firstPerson';
    const equipment = playerEquipmentFromInventory(session.inventory);
    session.playerVisual.setArmor(equipment);
    session.playerVisual.setOffhandItem(session.inventory.offhand?.itemId);
    session.playerVisual.setVisible(
      thirdPerson
      && this.lifecycle.state === 'PLAYING'
      && !this.ui.isBlockingOverlay(),
    );
    const seated = Boolean(session.ridingCartId);
    const pose = session.playerVisual.update(this.renderDeltaSeconds, {
      bedRest: session.restingBed,
      seated,
      viewYaw: this.input.yaw,
      viewPitch: this.input.pitch,
      movementSpeed: Math.hypot(session.player.velocity.x, session.player.velocity.z),
      velocityX: session.player.velocity.x,
      velocityZ: session.player.velocity.z,
      knocked: session.player.inMeleeKnockback,
      onGround: session.player.onGround,
      sneaking: session.player.sneaking,
      sprinting: session.player.sprinting,
      verticalVelocity: session.player.velocity.y,
      mining: this.input.mining && session.target !== undefined,
      bowCharge: session.bowUseTicks > 0 ? session.combat.bowCharge(session.bowUseTicks).power : 0,
      swordBlocking: session.combat.swordBlocking,
      foodUseProgress: session.foodUseTicks > 0 ? clamp(session.foodUseTicks / 32, 0, 1) : 0,
      emote: this.emotes?.playing ?? null,
      emoteTime: this.emotes?.elapsed ?? 0,
      invisible: session.survival.invisible,
      hurtFlash: this.hurt.modelIntensity(now),
      onFire: session.survival.isOnFire,
    });
    applySeatVisualRoot(
      session.playerVisual.root,
      seated
        ? seatedLocalPlayerVisualOrigin(position)
        : { x: position.x, y: position.y, z: position.z },
      pose.bodyYaw,
      seated,
    );
    session.playerVisual.updateWorldParticles(this.renderDeltaSeconds);
    session.playerVisual.applyWorldLight(
      session.world,
      position.x,
      position.y,
      position.z,
      daylightFactor(session.world.timeOfDay),
    );

    if (session.restingBed) {
      const [x, y, z] = bedRestCameraPosition(session.restingBed);
      this.cameraPivot.set(x, y, z);
    } else this.cameraPivot.set(position.x, position.y + session.player.eyeHeight, position.z);
    const roll = this.hurt.cameraRoll(now);
    if (!thirdPerson) {
      if (this.emoteReturnSeconds > 0) {
        this.emoteReturnSeconds = Math.max(0, this.emoteReturnSeconds - this.renderDeltaSeconds);
        const t = 1 - this.emoteReturnSeconds / EMOTE_CAMERA_RETURN_SECONDS;
        const blend = t * t * (3 - 2 * t);
        this.camera.position.lerpVectors(this.emoteReturnFrom, this.cameraPivot, blend);
        applyImmediateRenderLook(this.camera, this.input, roll);
        motionProbe.noteCamera(this.camera.position, this.cameraPivot, 'interpolated-local');
        return;
      }
      this.camera.position.copy(this.cameraPivot);
      applyImmediateRenderLook(this.camera, this.input, roll);
      motionProbe.noteCamera(this.camera.position, this.cameraPivot, 'interpolated-local');
      return;
    }

    const cosPitch = Math.cos(this.input.pitch);
    this.cameraTravelDirection.set(
      -Math.sin(this.input.yaw) * cosPitch,
      Math.sin(this.input.pitch),
      -Math.cos(this.input.yaw) * cosPitch,
    );
    if (perspective === 'thirdPersonBack') this.cameraTravelDirection.multiplyScalar(-1);
    if (this.emotes?.forcesThirdPerson && perspective === 'thirdPersonBack') {
      this.cameraTravelDirection.y += EMOTE_CAMERA_LIFT;
      const length = this.cameraTravelDirection.length();
      if (length > 1e-5) this.cameraTravelDirection.multiplyScalar(1 / length);
    }
    const available = availableThirdPersonDistance(
      this.cameraPivot,
      this.cameraTravelDirection,
      THIRD_PERSON_CAMERA_DISTANCE,
      session.cameraCollision,
    );
    this.thirdPersonCameraDistance = smoothThirdPersonDistance(
      this.thirdPersonCameraDistance,
      available,
      this.renderDeltaSeconds,
    );
    this.camera.position.copy(this.cameraPivot).addScaledVector(
      this.cameraTravelDirection,
      this.thirdPersonCameraDistance,
    );
    if (perspective === 'thirdPersonFront') {
      this.frontCameraLook.yaw = this.input.yaw + Math.PI;
      this.frontCameraLook.pitch = -this.input.pitch;
      applyImmediateRenderLook(this.camera, this.frontCameraLook, roll);
    } else applyImmediateRenderLook(this.camera, this.input, roll);
    motionProbe.noteCamera(this.camera.position, this.cameraPivot, 'interpolated-local');
  }

  private applyOwnPresentation(
    session: GameSession,
    presentation: ServerPlayerStateMessage['players'][number]['presentation'],
  ): void {
    const online = session.online;
    if (!online) return;
    session.restingBed = presentation?.bedRest ?? undefined;
    const nextHurt = presentationHurtSeq(presentation ?? IDLE_PLAYER_PRESENTATION);
    if (online.ownHurtSeq !== undefined && nextHurt > online.ownHurtSeq) {
      session.playerVisual.triggerHurtFlash();
    }
    online.ownHurtSeq = Math.max(online.ownHurtSeq ?? 0, nextHurt);
  }

  private updateFirstPerson(deltaSeconds: number): void {
    const viewmodel = this.firstPerson;
    if (!viewmodel) return;
    const session = this.session;
    const state = this.firstPersonFrameState;
    state.visible = session !== undefined
      && this.lifecycle.state === 'PLAYING'
      && !this.ui.isBlockingOverlay()
      && this.renderCameraPerspective(session) === 'firstPerson';
    if (session) {
      state.movementSpeed = Math.hypot(session.player.velocity.x, session.player.velocity.z);
      state.strafe = planarLocalMotion(this.input.yaw, session.player.velocity.x, session.player.velocity.z).strafe;
      state.knocked = session.player.inMeleeKnockback;
      state.onGround = session.player.onGround;
      state.sprinting = session.player.sprinting;
      state.mining = this.input.mining && session.target !== undefined;
      state.foodUseProgress = session.foodUseTicks > 0 ? clamp(session.foodUseTicks / 32, 0, 1) : 0;
      state.bowCharge = session.bowUseTicks > 0 ? session.combat.bowCharge(session.bowUseTicks).power : 0;
      state.swordBlocking = session.combat.swordBlocking;
      state.onFire = session.survival.isOnFire;
      state.invisible = session.survival.invisible;
      const invisible = session.survival.hasEffect('invisibility');
      const regenerating = session.survival.hasEffect('regeneration');
      state.potionActive = invisible || regenerating;
      state.potionKind = invisible && regenerating
        ? 'both'
        : regenerating
          ? 'regeneration'
          : 'invisibility';
    } else {
      state.movementSpeed = 0;
      state.onGround = false;
      state.sprinting = false;
      state.mining = false;
      state.foodUseProgress = 0;
      state.bowCharge = 0;
      state.swordBlocking = false;
      state.onFire = false;
      state.invisible = false;
      state.potionActive = false;
      state.potionKind = undefined;
    }
    viewmodel.update(deltaSeconds, state);
  }

  private applyNetherSky(): void {
    const session = this.session;
    if (!session) return;
    const skyVisual = netherSkySample();
    const sky = this.currentSkyColor.setRGB(skyVisual.fog.r, skyVisual.fog.g, skyVisual.fog.b);
    this.sky.update(skyVisual, this.skyCloudTime, { x: 0, y: -1, z: 0 });
    this.clouds.object.visible = false;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(sky);
      const haze = distanceFogRange(this.settings.renderDistance, 0.4);
      this.scene.fog.near = haze.near;
      this.scene.fog.far = haze.far;
    }
    this.ambient.intensity = 0.22;
    this.sunlight.intensity = 0.35;
    this.sunlight.color.set(0xffb199);
    this.sun.visible = false;
    this.moon.visible = false;
    session.worldRenderer.setDaylight(NETHER_DAYLIGHT);
    session.worldRenderer.pulsePortal(performance.now() / 1000);
  }

  private updateEnvironment(time: number): void {
    const session = this.session;
    if (!session) return;
    this.refreshPortalMotes();
    if (session.dimension === 'nether') {
      this.applyNetherSky();
      this.netherAsh.setActive(true);
      this.netherAsh.update(this.renderDeltaSeconds, this.camera.position);
      this.netherSmoke.setActive(true);
      this.netherSmoke.update(this.camera.position.x, this.camera.position.z, this.skyCloudTime);
      return;
    }
    this.netherAsh.setActive(false);
    this.netherSmoke.setActive(false);
    this.clouds.object.visible = true;
    if (this.scene.fog instanceof THREE.Fog) applyDistanceFog(this.scene.fog, this.settings.renderDistance);
    const phase = (time / 24_000) * Math.PI * 2;
    const sunHeight = Math.sin(phase);
    const daylight = daylightFactor(time);
    const skyVisual = skySample(time);
    const sky = this.currentSkyColor.setRGB(skyVisual.fog.r, skyVisual.fog.g, skyVisual.fog.b);
    const dir = sunDirection(time);
    this.sky.update(skyVisual, this.skyCloudTime, dir);
    this.clouds.update(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      this.skyCloudTime,
      skyVisual.visualNight,
    );
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(sky);
    this.ambient.intensity = 0.14 + daylight * 0.32;
    this.sunlight.intensity = 0.18 + daylight * 1.55;
    this.sunlight.color.set(daylight > 0.45 ? 0xffe2b3 : 0x8ea7d4);
    const places = celestialPositions(this.camera.position, dir);
    this.sun.position.set(places.sun.x, places.sun.y, places.sun.z);
    this.moon.position.set(places.moon.x, places.moon.y, places.moon.z);
    orientCelestialBillboard(this.sun, this.camera.position);
    orientCelestialBillboard(this.moon, this.camera.position);
    const light = sunlightPosition(dir);
    this.sunlight.position.set(light.x, light.y, light.z);
    this.sunlight.target.position.set(0, 0, 0);
    this.sunlight.target.updateMatrixWorld();
    session.worldRenderer.setDaylight(daylight);
    session.worldRenderer.pulsePortal(performance.now() / 1000);
    this.sun.visible = sunHeight > -0.25;
    this.moon.visible = sunHeight < 0.25;
  }

  private refreshPortalMotes(): void {
    const session = this.session;
    this.portalScan -= this.renderDeltaSeconds;
    if (session && this.portalScan <= 0) {
      this.portalScan = 0.45;
      this.portalAnchors = collectPortalAnchors(session.world, this.camera.position);
    }
    if (!session) this.portalAnchors = [];
    this.portalMotes.update(this.renderDeltaSeconds, this.portalAnchors);
  }

  private updateBreakingOverlay(): void {
    const session = this.session;
    if (!session) return;
    const finishKey = session.online?.miningFinishKey;
    const awaiting = Boolean(finishKey && session.miningTarget === finishKey);
    const overlayHit = awaiting ? this.onlineMiningHit(session) : session.target;
    const mining = this.lifecycle.state === 'PLAYING'
      && session.miningTarget !== undefined
      && overlayHit !== undefined
      && (
        (session.miningProgress > 0 && session.miningProgress < 1)
        || awaiting
      );
    session.worldRenderer.setBreakingProgress(
      mining ? overlayHit : undefined,
      mining ? (awaiting ? Math.max(session.miningProgress, 0.99) : session.miningProgress) : 0,
    );
  }

  private refreshHud(): void {
    const session = this.session;
    if (!session) return;
    const target = session.target ? getBlockDefinition(session.target.block).name : '—';
    if (this.debugVisible && (session.playTicks >= this.debugNextTick || this.cachedDebugText.length === 0)) {
      this.debugNextTick = session.playTicks + 7;
      const frameTiming = this.frameTimings.snapshot();
      const tickTiming = this.tickTimings.snapshot();
      const renderInfo = this.renderer.info.render;
      const itemCache = this.itemVisuals?.cacheStats;
      const sfx = this.audio.debugSnapshot();
      this.cachedDebugText = `FPS ${this.fps} · frame ${frameTiming.averageMs.toFixed(2)} / p95 ${frameTiming.p95Ms.toFixed(2)} / p99 ${frameTiming.p99Ms.toFixed(2)} / spike ${frameTiming.maximumMs.toFixed(2)} ms\nTPS ${TICK_RATE} fixed · tick ${tickTiming.averageMs.toFixed(2)} / spike ${tickTiming.maximumMs.toFixed(2)} ms\nXYZ ${session.player.position.x.toFixed(2)} / ${session.player.position.y.toFixed(2)} / ${session.player.position.z.toFixed(2)}\nLight ${session.world.skyLightAt(Math.floor(session.player.position.x), Math.floor(session.player.position.y + session.player.eyeHeight), Math.floor(session.player.position.z))} sky / ${session.world.blockLightAt(Math.floor(session.player.position.x), Math.floor(session.player.position.y + session.player.eyeHeight), Math.floor(session.player.position.z))} block\nChunk ${this.chunkDebugLine(session)}\nChunks ${session.worldRenderer.chunkCount}/${session.world.chunks.size} · dirty ${session.world.dirtyChunkCount} · jobs gen ${this.lastChunkGenerationJobs} mesh ${this.lastChunkMeshJobs}\nFaces ${session.worldRenderer.faceCount} · triangles ${renderInfo.triangles} · calls ${renderInfo.calls}\nGen ${session.world.generationAverageMs.toFixed(2)} avg / ${session.world.generationMaximumMs.toFixed(2)} max slice · job ${session.world.generationJobAverageMs.toFixed(2)} avg / ${session.world.generationJobMaximumMs.toFixed(2)} max ms · mesh ${session.worldRenderer.meshSectionAverageMs.toFixed(2)} avg / ${session.worldRenderer.meshSectionMaximumMs.toFixed(2)} max section · job ${session.worldRenderer.meshAverageMs.toFixed(2)} avg / ${session.worldRenderer.meshMaximumMs.toFixed(2)} max ms\nTarget ${target}\nMobs ${session.mobs.count} · Projectiles ${session.mobs.projectileCount + session.arrows.count} · Drops ${session.drops.count}\nViewmodel ${this.firstPerson?.heldCategory ?? 'hand'} · item cache ${itemCache?.blockGeometries ?? 0}/${itemCache?.itemTextures ?? 0}\nSFX ${sfx.bufferCount}/${sfx.catalogFiles} buf · ${sfx.voiceCount} voices · ${sfx.contextState}${sfx.muted ? ' muted' : ''}\nRedstone ${session.redstone.sourceCount} · Primed TNT ${session.redstone.primedTntCount} · boom Q ${this.explosionQueue.pendingCount}/${this.explosionQueue.lastTick.processed} vx ${this.explosionQueue.lastTick.destroyed} · ${this.explosionQueue.lastTick.cpuMs.toFixed(2)}/${this.explosionQueue.lastTick.relightMs.toFixed(2)} ms sky ${this.explosionQueue.lastTick.skyRecomputes}\nSeed ${session.summary.seed} · ${session.summary.mode}`;
      if (this.debugTickOrder && this.kernelTrace.length > 0) {
        this.cachedDebugText += `\nKernel ${formatGameplayKernelTrace(this.kernelTrace)}`;
      }
      if (import.meta.env.DEV) {
        this.cachedDebugText += `\n${motionProbe.formatHud()}`;
        this.cachedDebugText += `\n${this.visibilityProbe.formatHud()}`;
        if (isQuietWorldQueryEnabled()) this.cachedDebugText += '\nquietWorld=ON rd=1';
        this.cachedDebugText += `\n${this.longTasks.hudLine()}`;
        this.cachedDebugText += `\n${this.formatLocalAimDebug(session)}`;
        if (session.online) {
          this.cachedDebugText += `\n${formatPredictionDebug(session.online.prediction.debug)}`;
          this.cachedDebugText += `\nAck cmd=${session.online.prediction.lastAckedSeq} srvTick=${session.online.prediction.lastAckedServerTick} seq=${session.online.inputSeq} act=${session.online.actionSeq}`;
          this.cachedDebugText += `\nBuild client=${currentBuildId()} server=${session.online.serverBuildId ?? '—'} wire=${PROTOCOL_VERSION} sim=${session.online.simulationRevision ?? SIMULATION_REVISION} mode=${session.summary.mode}`;
          this.cachedDebugText += `\nEpoch ${session.online.movementEpoch} q=${session.online.serverQueueDepth ?? '—'} compact=${session.online.serverQueueCompacted ?? '—'} overload=${session.online.serverQueueOverload ?? '—'} pendingMelee=${session.online.serverPendingMelee ?? '—'}`;
          if (session.online.lastBlockDiag) {
            const block = session.online.lastBlockDiag;
            this.cachedDebugText += `\nBlock a=${block.actionSeq} c=${block.commandSeq} tgt=${block.target ?? '—'} id=${block.blockId ?? '—'} face=${block.face ?? '—'} ${block.result ?? 'pending'}${block.gate ? ` ${block.gate}` : ''}`;
          }
          if (session.online.lastBowDiag) {
            const bow = session.online.lastBowDiag;
            const ang = bow.serverYaw !== undefined && bow.serverPitch !== undefined
              ? angularError(bow.clientYaw, bow.clientPitch, bow.serverYaw, bow.serverPitch)
              : undefined;
            this.cachedDebugText += `\nBow press=${bow.pressCaptured ? 1 : 0} draw=${bow.drawStarted ? 1 : 0} rel=${bow.releaseCaptured ? 1 : 0} sent=${bow.sent ? 1 : 0} ${bow.result ?? 'pending'} spawn=${bow.spawned ? 1 : 0} a=${bow.actionSeq} c=${bow.commandSeq} wire=${bow.lastSentInputSeq ?? '—'} use=${bow.lastSentUse === undefined ? '—' : bow.lastSentUse ? 1 : 0} chosen=${bow.chosenReleaseCommandSeq ?? '—'} mode=${bow.releaseBoundaryMode ?? '—'} recv=${bow.receivedServerTick ?? '—'} boundary=${bow.boundaryServerTick ?? '—'} pending=${bow.pendingTicks ?? '—'} req=${bow.requestedRenderTick?.toFixed(2) ?? '—'} valid=${bow.validatedRenderTick?.toFixed(2) ?? '—'} rewind=${bow.receiveRewindTicks?.toFixed(2) ?? '—'} catchup=${bow.catchUpTicks ?? '—'} drawTicks=${bow.authoritativeDrawTicks ?? '—'} charge=${bow.charge?.toFixed(3) ?? '—'} origin=${bow.boundaryEyeX?.toFixed(2) ?? '—'},${bow.boundaryEyeY?.toFixed(2) ?? '—'},${bow.boundaryEyeZ?.toFixed(2) ?? '—'} reject=${bow.rejectReason ?? '—'} aim=${bow.clientYaw.toFixed(3)},${bow.clientPitch.toFixed(3)} srv=${bow.serverYaw?.toFixed(3) ?? '—'},${bow.serverPitch?.toFixed(3) ?? '—'} ang=${ang !== undefined ? ang.toFixed(4) : '—'}`;
          }
          if (session.online.lastCombatDiag) {
            const combat = session.online.lastCombatDiag;
            const staleTag = combat.staleReason ? `(${combat.staleReason})` : '';
            this.cachedDebugText += `\nMelee ${combat.result}${staleTag} a=${combat.actionSeq} c=${combat.commandSeq} target=${combat.targetId?.slice(0, 8) ?? '—'} recv=${combat.receivedServerTick ?? '—'} pending=${combat.pendingTicks ?? '—'} req=${combat.requestedRenderTick?.toFixed(2) ?? '—'} resolved=${combat.resolvedRenderTick?.toFixed(2) ?? '—'} rewind=${combat.rewindTicks?.toFixed(2) ?? '—'} dist=${combat.distance?.toFixed(3) ?? '—'}`;
          }
          if (this.pvpDiag.enabled) {
            this.cachedDebugText += `\n${this.pvpDiag.formatHud()}`;
          }
          if (session.online.lastEntityUseDiag) {
            const use = session.online.lastEntityUseDiag;
            this.cachedDebugText += `\nPetUse ${use.result} a=${use.actionSeq} c=${use.commandSeq} target=${use.targetId?.slice(0, 8) ?? '—'} recv=${use.receivedServerTick ?? '—'} pending=${use.pendingTicks ?? '—'} req=${use.requestedRenderTick?.toFixed(2) ?? '—'} resolved=${use.resolvedRenderTick?.toFixed(2) ?? '—'} rewind=${use.rewindTicks?.toFixed(2) ?? '—'}`;
          }
          const remoteHud = this.formatRemoteInterpDebug(session);
          if (remoteHud) this.cachedDebugText += `\n${remoteHud}`;
        }
      }
    }
    const debug = this.debugVisible ? this.cachedDebugText : undefined;
    this.ui.updateHud({
      inventory: session.inventory,
      selectedSlot: session.selectedSlot,
      health: session.summary.mode === 'creative' ? 20 : session.survival.health,
      hunger: session.summary.mode === 'creative' ? 20 : session.survival.hunger,
      armor: getArmorPoints(session.inventory),
      absorption: session.survival.absorption,
      airTicks: session.survival.airTicks,
      airVisible: session.summary.mode === 'survival'
        && session.player.headSubmerged
        && session.player.inWater
        && !session.player.inLava,
      miningProgress: session.miningProgress,
      effects: potionHudEntries((id) => session.survival.effectTicks(id)),
      ...(debug ? { debug } : {}),
      boss: this.megaZombieHud(session),
      eventChest: this.eventChestHud(session),
      playInfo: formatPlayInfo(
        session.online?.population ?? 1,
        session.player.position.x,
        session.player.position.y,
        session.player.position.z,
      ),
    });
  }

  private formatLocalAimDebug(session: GameSession): string {
    const aim = this.lastLocalAim ?? this.sampleLocalAim(session);
    const camera = this.renderCameraPerspective(session) === 'thirdPersonFront'
      ? this.frontCameraLook : this.input;
    const hit = session.target;
    return formatLocalAimHud({
      cameraYaw: camera.yaw,
      cameraPitch: camera.pitch,
      playerYaw: session.player.yaw,
      playerPitch: session.player.pitch,
      aimYaw: aim.yaw,
      aimPitch: aim.pitch,
      ...(hit
        ? {
          targetX: hit.x,
          targetY: hit.y,
          targetZ: hit.z,
          normalX: hit.normal.x,
          normalY: hit.normal.y,
          normalZ: hit.normal.z,
        }
        : {}),
    });
  }

  private formatRemoteInterpDebug(session: GameSession): string | undefined {
    const remotes = session.online?.remotes;
    if (!remotes || remotes.size === 0) {
      return isRemoteDiagQueryEnabled() ? 'Remote (none)' : undefined;
    }
    const origin = session.player.position;
    let nearest: { id: string; view: RemotePlayerView; distSq: number } | undefined;
    for (const [id, view] of remotes) {
      const dx = view.group.position.x - origin.x;
      const dy = view.group.position.y - origin.y;
      const dz = view.group.position.z - origin.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (!nearest || distSq < nearest.distSq) nearest = { id, view, distSq };
    }
    if (!nearest) return undefined;
    const diag = nearest.view.diagnostics(performance.now());
    if (this.pvpDiag.enabled) this.pvpDiag.noteRemoteInterpSample(diag);
    const extra = remotes.size > 1 ? ` +${remotes.size - 1}` : '';
    return formatRemoteInterpHud(`${nearest.id.slice(0, 8)}${extra}`, diag);
  }

  private disposeSession(): void {
    this.resetSubscriptionBonusSession();
    this.audio.stopWaterLoop();
    this.meleeClicks.clear();
    this.attackFeedback.reset();
    this.offlineVisualSwingsConsumed = 0;
    this.linkRequestId = '';
    this.yandexOp += 1;
    this.yandexBusy = false;
    this.ui.setYandexBusy(false);
    this.emotes?.cancel();
    this.input?.setEmotePointer(null);
    this.ui.hideEmoteWheel();
    this.emoteReturnSeconds = 0;
    if (import.meta.env.MODE === 'crowd-dev') {
      this.crowdBench?.dispose();
      this.crowdBench = undefined;
    }
    this.polishQaDispose?.();
    this.polishQaDispose = undefined;
    if (!this.session) return;
    this.session.restingBed = undefined;
    if (this.session.online) {
      for (const view of this.session.online.remotes.values()) {
        this.scene.remove(view.group);
        view.dispose();
      }
      this.session.online.remotes.clear();
      this.session.online.presence.clear();
      for (const view of this.session.online.buyers.values()) {
        this.scene.remove(view.group);
        view.dispose();
      }
      this.session.online.buyers.clear();
      this.session.online.client.disconnect();
    }
    this.holograms?.dispose();
    this.holograms = undefined;
    this.claimBoundaries?.dispose();
    this.claimBoundaries = undefined;
    this.worldBorderRenderer?.dispose();
    this.worldBorderRenderer = undefined;
    this.scene.remove(this.session.worldRenderer.group);
    this.session.worldRenderer.dispose();
    this.session.playerVisual?.dispose();
    this.session.arrows.dispose();
    this.session.fireworkVisuals.dispose();
    this.session.totemParticles.dispose();
    this.session.combatParticles.dispose();
    this.session.fireworks.clear();
    this.session.minecarts.dispose();
    this.session.mobs.dispose();
    this.session.redstone.dispose();
    this.session.farming.dispose();
    this.session.drops.dispose();
    this.session.falling.dispose();
    this.session.entityHost.dispose();
    disposeWorldLighting(this.session.world);
    this.explosionQueue.clear();
    resetMiningSound(this.miningSound);
    resetFootsteps(this.footsteps);
    this.openChestKey = undefined;
    this.worldLoad = undefined;
    this.emitterCensus.reset();
    this.session = undefined;
    this.chat.clear();
    this.ui.clearChat();
    this.ui.setPlayerInClan(false);
    this.ui.closeAuction();
    this.ui.closeClan();
    this.ui.closeBuyer();
    this.ui.closeGameMenu();
    this.ui.closeTrade();
    this.rewardedToolOffer.close();
    this.rewardedToolAcceptWait = undefined;
    this.rewardedToolClaimWait = undefined;
    this.rewardedToolClaimRecovery = false;
    this.rewardedToolClaimDeadline = 0;
    this.rewardedToolClaimRetryAt = 0;
    this.ui.hideRewardedToolOffer();
    this.inspectFreeze = null;
    this.inspectorHud = '';
    this.overlayCategories.clear();
    this.slowArmed.clear();
    this.slowSnapshots = [];
    this.lastInspectMeshWanted.clear();
    this.streamingTrace.reset(performance.now());
    this.firstPerson?.setHeldItems();
    this.input.releaseActions();
  }

  private megaZombieHud(session: GameSession): { health: number; maxHealth: number } | null {
    let boss: { health: number; maxHealth: number; spawn: { x: number; y: number; z: number } | null } | undefined;
    for (const mob of session.mobs.entities) {
      if (mob.kind !== 'mega_zombie') continue;
      if (mob.state !== 'die' && !mob.alive) continue;
      boss = {
        health: mob.health,
        maxHealth: mob.definition.maxHealth,
        spawn: mob.boss?.configuredSpawn ?? null,
      };
      break;
    }
    if (!boss) return null;
    const player = session.player.position;
    if (!megaZombieHealthBarVisible(player, boss.spawn)) return null;
    return { health: boss.health, maxHealth: boss.maxHealth };
  }

  /** Boss bar wins while the player can see it. Otherwise the chest bar uses the admin point. */
  private eventChestHud(session: GameSession): {
    phase: 'warning' | 'locked';
    label: string;
    progress: number;
  } | null {
    if (this.megaZombieHud(session)) return null;
    const bar = this.eventChestBar;
    if (!bar || session.dimension !== 'overworld') return null;
    if (!eventChestBarVisible(session.player.position, bar.origin)) return null;
    const now = Date.now() + this.serverTimeOffsetMs;
    return {
      phase: bar.phase,
      label: eventChestBarLabel(bar.chest),
      progress: eventChestBarProgress(bar.startsAt, bar.endsAt, now),
    };
  }

  private chunkDebugLine(session: GameSession): string {
    const x = Math.floor(session.player.position.x);
    const y = Math.floor(session.player.position.y);
    const z = Math.floor(session.player.position.z);
    const chunkX = floorDiv(x, 16);
    const chunkZ = floorDiv(z, 16);
    const chunk = session.world.getChunk(chunkX, chunkZ, false);
    const look = this.lightDebugMode === 1 ? 'SKY' : this.lightDebugMode === 2 ? 'BLOCK' : this.lightDebugMode === 3 ? 'FINAL' : 'off';
    const biome = session.world.biomeAt(x, z);
    if (!chunk) return `${chunkX},${chunkZ} missing · ${biome}  F7=${look} F8=${this.chunkGridVisible ? 'on' : 'off'} F9=${this.inspectFreeze ? 'frozen' : 'live'}`;
    const key = `${chunkX},${chunkZ}`;
    const mesh = session.worldRenderer.hasChunk(key) ? 'mesh' : 'nomesh';
    const lit = chunk.lightingReady ? 'lit' : `sky${chunk.skyReady ? '1' : '0'}/blk${chunk.blockLightReady ? '1' : '0'}`;
    const stale = chunk.lightMeshStale ? ' STALE' : '';
    const base = `${chunkX},${chunkZ} ${lit} ${mesh} lv ${chunk.lightVersion}/${chunk.meshedLightVersion} sky ${session.world.skyLightAt(x, y, z)} blk ${session.world.blockLightAt(x, y, z)}${stale} · ${biome}  F7=${look} F8=${this.chunkGridVisible ? 'on' : 'off'} F9=${this.inspectFreeze ? 'frozen' : 'live'}`;
    if (!isWorldgenDebugQueryEnabled()) return base;
    const column = session.world.generator.columnAt(x, z);
    const floor = session.world.generator.bedrockHeight(x, z);
    const cap = stoneCapY(floor);
    const cave = session.world.generator.isCave(x, y, z, column.height) ? 1 : 0;
    const block = session.world.getBlock(x, y, z, false);
    return `${base}  surfaceY=${column.height} mtn=${column.mountain.toFixed(1)} hills=${column.hills.toFixed(1)} cave=${cave} cap=${cap} blk=${block}`;
  }

  private updateChunkGrid(): void {
    if (!this.session || !this.chunkGridVisible) {
      this.chunkGrid.setVisible(false);
      return;
    }
    this.chunkGrid.setVisible(true);
    const position = this.session.player.position;
    const highlights: Array<{ cx: number; cz: number; color: number }> = [];
    const playerCx = floorDiv(Math.floor(position.x), 16);
    const playerCz = floorDiv(Math.floor(position.z), 16);
    highlights.push({ cx: playerCx, cz: playerCz, color: 0xffffff });
    if (this.inspectFreeze) {
      highlights.push({ cx: this.inspectFreeze.cx, cz: this.inspectFreeze.cz, color: 0xff4fd8 });
    }
    this.chunkGrid.update(position.x, position.y, position.z, this.settings.renderDistance + 1, {
      colorAt: (cx, cz) => categoryColor(this.overlayCategories.get(inspectChunkKey(cx, cz)) ?? 'absent'),
      highlights,
      colorRevision: this.overlayRevision,
    });
  }

  private cycleLightDebug(): void {
    this.lightDebugMode = (this.lightDebugMode + 1) % 4;
    setWorldLightDebug(this.lightDebugMode);
    this.debugNextTick = 0;
  }

  private cycleCameraPerspective(): void {
    if (this.session?.restingBed || this.emotes?.forcesThirdPerson) return;
    this.setCameraPerspective(nextCameraPerspective(this.cameraPerspective));
  }

  private onEmoteKey(phase: 'down' | 'up' | 'cancel'): void {
    if (phase === 'down') this.beginEmoteWheel();
    else if (phase === 'up') this.releaseEmoteWheel();
    else this.cancelLocalEmote();
  }

  private emoteAllowed(): boolean {
    return this.lifecycle.state === 'PLAYING'
      && !this.ui.isBlockingOverlay()
      && !this.session?.survival.dead
      && !this.session?.restingBed;
  }

  private beginEmoteWheel(): void {
    if (!this.emotes.tryOpen(this.emoteAllowed())) return;
    this.input.releaseActions();
    this.input.consumeAttackPresses();
    this.input.consumeUsePressed();
    this.ui.showEmoteWheel();
    this.ui.setEmoteWheelSelection(null);
    this.input.setEmotePointer((dx, dy) => {
      const selected = this.emotes.nudgePointer(dx, dy, this.ui.emoteWheelRadius());
      this.ui.setEmoteWheelSelection(selected);
      this.ui.placeEmoteCursor(this.emotes.pointer.x, this.emotes.pointer.y);
    });
  }

  private releaseEmoteWheel(): void {
    if (this.emotes.phaseName !== 'wheel') return;
    if (!this.emoteAllowed()) this.emotes.point(0, 0, Math.max(1, this.ui.emoteWheelRadius()));
    const started = this.emotes.release();
    this.closeEmoteWheel();
    if (started) {
      this.beginEmoteCamera();
      this.sendEmoteStart(started);
    }
    this.restoreLookAfterEmote();
  }

  private closeEmoteWheel(): void {
    this.input.setEmotePointer?.(null);
    this.ui.hideEmoteWheel();
  }

  private cancelLocalEmote(): void {
    const was = this.emotes.cancel();
    this.closeEmoteWheel();
    if (was === 'playing') {
      this.endEmoteCamera();
      this.sendEmoteStop();
    }
  }

  private completeLocalEmote(): void {
    this.endEmoteCamera();
    this.sendEmoteStop();
    this.restoreLookAfterEmote();
  }

  private advanceLocalEmote(deltaSeconds: number): void {
    if (!this.emotes || this.emotes.phaseName === 'idle') return;
    if (!this.emoteAllowed()) {
      this.cancelLocalEmote();
      return;
    }
    if (this.emotes.phaseName !== 'playing') return;
    const status = this.emotes.advance(deltaSeconds, this.input.movement());
    if (status === 'finished' || status === 'interrupted') this.completeLocalEmote();
  }

  private beginEmoteCamera(): void {
    this.emoteReturnSeconds = 0;
    const session = this.session;
    const current = session
      ? effectiveCameraPerspective(this.cameraPerspective, Boolean(session.restingBed))
      : 'firstPerson';
    if (current === 'firstPerson') this.thirdPersonCameraDistance = EMOTE_CAMERA_ENTER_DISTANCE;
  }

  private endEmoteCamera(): void {
    const session = this.session;
    const restoreFirst = !session
      || effectiveCameraPerspective(this.cameraPerspective, Boolean(session.restingBed)) === 'firstPerson';
    if (!restoreFirst) {
      this.emoteReturnSeconds = 0;
      return;
    }
    this.emoteReturnFrom.copy(this.camera.position);
    this.emoteReturnSeconds = EMOTE_CAMERA_RETURN_SECONDS;
  }

  private restoreLookAfterEmote(): void {
    if (!this.emoteAllowed()) return;
    if (typeof document !== 'undefined' && (document.hidden || !document.hasFocus())) return;
    this.input.tryRequestPointerLock();
  }

  private sendEmoteStart(id: EmoteId): void {
    this.session?.online?.client.send({ type: 'emote', action: 'start', id });
  }

  private sendEmoteStop(): void {
    this.session?.online?.client.send({ type: 'emote', action: 'stop' });
  }

  private renderCameraPerspective(session: GameSession): CameraPerspective {
    if (this.emotes?.forcesThirdPerson && !session.restingBed) return 'thirdPersonBack';
    return effectiveCameraPerspective(this.cameraPerspective, Boolean(session.restingBed));
  }

  private bindLifecycle(): void {
    this.previousLifecycle = this.lifecycle.state;
    this.lifecycle.changed.subscribe((state) => {
      const previous = this.previousLifecycle;
      if (state === 'PLAYING') {
        this.audio.resume();
        this.yandex.gameplayStart();
        this.playingClock.sample(Date.now(), true);
      } else {
        this.playingClock.sample(Date.now(), false);
        this.session?.combat.updateUse(false, false, false);
        // The local death cue starts on entry to DEAD. Avoid a suspend/resume race on mobile.
        this.audio.pause(state === 'DEAD');
        this.yandex.gameplayStop();
      }
      this.handleVisibilityLifecycle(previous, state);
      this.previousLifecycle = state;
      if (state === 'BACKGROUND') void this.saveSession();
    });
  }

  private pauseForPlatform(): void {
    if (this.lifecycle.state === 'PLAYING') {
      this.lifecycle.setState('AD');
      this.releaseAdInput();
      void this.saveSession();
    }
  }

  private resumeFromPlatform(): void {
    if (this.adOpen) return;
    if (this.lifecycle.state === 'AD' && this.session) this.enterPlaying();
  }

  private releaseAdInput(): void {
    this.input.releaseActions();
    this.input.mining = false;
    this.input.using = false;
    const session = this.session;
    if (session?.online) this.sendOnlineIdle(session);
  }

  private noteLocalActivity(): void {
    this.localLastActivityAt = Date.now();
  }

  private localAfk(): boolean {
    if (this.session?.online) return this.serverAfk;
    return Date.now() - this.localLastActivityAt >= AFK_AFTER_MS;
  }

  private combatTagged(): boolean {
    return this.localPvpDeadlineMs !== null && this.localPvpDeadlineMs > Date.now();
  }

  private tickAds(): void {
    const now = Date.now();
    const playing = this.lifecycle.state === 'PLAYING' && Boolean(this.session);
    this.interstitial.noteActive(this.playingClock.sample(now, playing), playing);
    if (!this.interstitial.canShow(now, {
      playing,
      combatTagged: this.combatTagged(),
      dead: this.lifecycle.state === 'DEAD',
      respawning: false,
      loading: this.lifecycle.state === 'LOADING' || this.lifecycle.state === 'LOADING_WORLD',
      adOpen: this.adOpen,
      critical: this.ui.isBlockingOverlay(),
      afk: this.localAfk(),
      offerOpen: this.ui.isRewardedToolOfferVisible() || this.rewardedToolOffer.holdsInterstitial(),
    })) return;
    if (now < this.interstitialHoldUntil) return;
    void this.showInterstitial();
  }

  private async showInterstitial(): Promise<void> {
    if (this.adOpen) return;
    this.adOpen = true;
    this.pauseForPlatform();
    const result = await showFullscreenAdv(this.yandex.adv(), { timeoutMs: AD_CALLBACK_TIMEOUT_MS });
    this.adOpen = false;
    if (result.status === 'shown') this.interstitial.markShown(Date.now());
    else this.interstitial.markFailed(Date.now());
    this.resumeFromPlatform();
  }

  private serverNow(): number {
    return Date.now() + this.serverTimeOffsetMs;
  }

  private rewardedToolEligibility() {
    return {
      playing: this.lifecycle.state === 'PLAYING' && Boolean(this.session),
      loading: this.lifecycle.state === 'LOADING' || this.lifecycle.state === 'LOADING_WORLD',
      dead: this.lifecycle.state === 'DEAD',
      blocking: this.ui.isBlockingOverlay(),
      adOpen: this.adOpen,
    };
  }

  private syncRewardedToolOfferHud(): void {
    const offer = this.rewardedToolOffer.offer;
    const serverNow = this.serverNow();
    if (!offer || !this.rewardedToolOffer.canPresent(this.rewardedToolEligibility(), serverNow)) {
      if (this.ui.isRewardedToolOfferVisible()) {
        this.ui.hideRewardedToolOffer();
        this.interstitialHoldUntil = Date.now() + 1_500;
      }
      return;
    }
    const countdown = this.rewardedToolOffer.countdownLabel(serverNow);
    if (!this.ui.isRewardedToolOfferVisible()) {
      this.ui.showRewardedToolOffer(
        rewardedToolOfferHudHtml(rewardedToolOfferModel(offer.itemId, this.ui.rewardedToolIcon(offer.itemId), countdown)),
        {
          onAccept: () => { void this.acceptRewardedToolOffer(); },
          onDismiss: () => { this.dismissRewardedToolOffer(); },
        },
      );
      return;
    }
    this.ui.updateRewardedToolOfferCountdown(countdown);
  }

  private tickRewardedToolOffer(): void {
    const offer = this.rewardedToolOffer.offer;
    if (!offer) return;
    if (this.rewardedToolOffer.claimingRequestId === offer.requestId) {
      if (this.rewardedToolClaimDeadline > 0 && this.serverNow() >= this.rewardedToolClaimDeadline) {
        this.finishRewardedToolSession(offer.requestId);
        return;
      }
      if (!this.rewardedToolClaimWait && !this.rewardedToolClaimRecovery && Date.now() >= this.rewardedToolClaimRetryAt) {
        void this.claimRewardedToolWithRecovery(offer.requestId);
      }
      return;
    }
    if (this.rewardedToolOffer.acceptingRequestId === offer.requestId) {
      this.syncRewardedToolOfferHud();
      return;
    }
    if (this.rewardedToolOffer.expired(this.serverNow())) {
      this.session?.online?.client.send({ type: 'rewarded_tool', action: 'cancel', requestId: offer.requestId });
      this.rewardedToolOffer.close(offer.requestId);
      this.ui.hideRewardedToolOffer();
      this.interstitialHoldUntil = Date.now() + 1_500;
      return;
    }
    this.syncRewardedToolOfferHud();
  }

  private dismissRewardedToolOffer(): void {
    const requestId = this.rewardedToolOffer.offer?.requestId;
    if (!requestId || this.rewardedToolOffer.acceptingRequestId === requestId) return;
    this.session?.online?.client.send({ type: 'rewarded_tool', action: 'cancel', requestId });
    this.rewardedToolOffer.close(requestId);
    this.ui.hideRewardedToolOffer();
    this.interstitialHoldUntil = Date.now() + 1_500;
  }

  private finishRewardedToolSession(requestId: string): void {
    if (!this.rewardedToolOffer.owns(requestId) && this.rewardedToolOffer.offer?.requestId !== requestId) return;
    this.rewardedToolOffer.close(requestId);
    this.rewardedToolClaimDeadline = 0;
    this.rewardedToolClaimRetryAt = 0;
    this.ui.hideRewardedToolOffer();
    this.interstitialHoldUntil = Date.now() + 1_500;
  }

  private handleRewardedToolResult(message: Extract<ServerMessage, { type: 'rewarded_tool' }>): void {
    if (this.rewardedToolAcceptWait?.requestId === message.requestId && message.action === 'accept') {
      this.rewardedToolAcceptWait.resolve(message.ok);
      this.rewardedToolAcceptWait = undefined;
    }
    if (this.rewardedToolClaimWait?.requestId === message.requestId && message.action === 'claim') {
      this.rewardedToolClaimWait.resolve(true);
      this.rewardedToolClaimWait = undefined;
    }
    if (message.action === 'accept' && message.ok) {
      if (this.rewardedToolOffer.acceptingRequestId === message.requestId) {
        this.rewardedToolOffer.confirmAccept(message.requestId);
      } else if (this.rewardedToolOffer.offer?.requestId === message.requestId
        && !this.rewardedToolOffer.acceptedRequestId
        && !this.rewardedToolOffer.claimingRequestId) {
        this.rewardedToolOffer.resumeAccepted(message.requestId);
        this.ui.hideRewardedToolOffer();
        void this.watchRewardedTool(message.requestId);
      }
    }
    if (message.action === 'accept' && !message.ok) {
      this.rewardedToolOffer.rejectAccept(message.requestId, message.reason === 'expired' || message.reason === 'missing_offer');
      if (!this.rewardedToolOffer.offer) {
        this.ui.hideRewardedToolOffer();
        this.interstitialHoldUntil = Date.now() + 1_500;
      }
    }
    if (message.action === 'expire' || (message.action === 'cancel' && message.ok)) {
      this.finishRewardedToolSession(message.requestId);
    }
    if (message.action === 'claim') {
      const finished = this.rewardedToolOffer.finishClaim(message.requestId);
      if (finished) {
        this.rewardedToolClaimDeadline = 0;
        this.rewardedToolClaimRetryAt = 0;
        this.ui.hideRewardedToolOffer();
        this.interstitialHoldUntil = Date.now() + 1_500;
        if (message.ok && message.itemId) this.ui.toast(`Получено: ${displayNameFor(message.itemId)}`);
        else if (!message.ok) this.ui.toast('Награда не выдана');
      }
    }
  }

  private waitForRewardedToolReply(
    kind: 'accept' | 'claim',
    requestId: string,
    timeoutMs: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const slot = kind === 'accept' ? 'rewardedToolAcceptWait' : 'rewardedToolClaimWait';
      this[slot] = { requestId, resolve };
      window.setTimeout(() => {
        if (this[slot]?.requestId !== requestId) return;
        this[slot] = undefined;
        resolve(false);
      }, timeoutMs);
    });
  }

  private waitForRewardedToolAccept(requestId: string): Promise<boolean> {
    return this.waitForRewardedToolReply('accept', requestId, REWARDED_TOOL_ACCEPT_WAIT_MS);
  }

  private async recoverRewardedToolAccept(requestId: string): Promise<boolean> {
    const client = this.session?.online?.client;
    if (!client || !this.rewardedToolOffer.owns(requestId)) return false;
    if (this.rewardedToolOffer.acceptedRequestId === requestId) return true;
    for (let attempt = 0; attempt < REWARDED_TOOL_RECOVERY_ATTEMPTS; attempt += 1) {
      if (this.rewardedToolOffer.acceptedRequestId === requestId) return true;
      if (!this.rewardedToolOffer.owns(requestId)) return false;
      client.send({ type: 'rewarded_tool', action: 'accept', requestId });
      const accepted = await this.waitForRewardedToolAccept(requestId);
      if (accepted || this.rewardedToolOffer.acceptedRequestId === requestId) return true;
    }
    if (this.rewardedToolOffer.acceptedRequestId === requestId) return true;
    client.send({ type: 'rewarded_tool', action: 'cancel', requestId });
    await new Promise((resolve) => window.setTimeout(resolve, REWARDED_TOOL_ACCEPT_WAIT_MS));
    if (this.rewardedToolOffer.acceptedRequestId === requestId) return true;
    if (this.rewardedToolOffer.owns(requestId)) {
      client.send({ type: 'rewarded_tool', action: 'cancel', requestId });
      this.finishRewardedToolSession(requestId);
    }
    return false;
  }

  private async acceptRewardedToolOffer(): Promise<void> {
    const requestId = this.rewardedToolOffer.beginAccept();
    const client = this.session?.online?.client;
    if (!requestId || !client || this.adOpen) {
      if (requestId) this.rewardedToolOffer.rejectAccept(requestId);
      return;
    }
    client.send({ type: 'rewarded_tool', action: 'accept', requestId });
    const accepted = await this.waitForRewardedToolAccept(requestId);
    const confirmed = accepted || this.rewardedToolOffer.acceptedRequestId === requestId
      ? this.rewardedToolOffer.confirmAccept(requestId) || this.rewardedToolOffer.acceptedRequestId === requestId
      : await this.recoverRewardedToolAccept(requestId);
    if (!confirmed) {
      if (this.rewardedToolOffer.acceptingRequestId === requestId) {
        this.rewardedToolOffer.rejectAccept(requestId, this.rewardedToolOffer.remainingMs(this.serverNow()) <= 0);
      }
      return;
    }
    if (!this.rewardedToolOffer.confirmAccept(requestId) && this.rewardedToolOffer.acceptedRequestId !== requestId) return;
    this.ui.hideRewardedToolOffer();
    await this.watchRewardedTool(requestId);
  }

  private rewardedToolClaimRecovery = false;

  private async claimRewardedToolWithRecovery(requestId: string): Promise<void> {
    const client = this.session?.online?.client;
    if (!client || this.rewardedToolClaimRecovery) return;
    this.rewardedToolClaimRecovery = true;
    this.rewardedToolOffer.beginClaimRecovery(requestId);
    if (this.rewardedToolClaimDeadline <= 0) {
      this.rewardedToolClaimDeadline = this.serverNow() + REWARDED_TOOL_CLAIM_TTL_MS;
    }
    for (let attempt = 0; attempt <= REWARDED_TOOL_RECOVERY_ATTEMPTS; attempt += 1) {
      if (!this.rewardedToolOffer.owns(requestId) && this.rewardedToolOffer.claimedRequestId !== requestId) {
        this.rewardedToolClaimRecovery = false;
        return;
      }
      client.send({ type: 'rewarded_tool', action: 'claim', requestId });
      const settled = await this.waitForRewardedToolReply('claim', requestId, REWARDED_TOOL_CLAIM_WAIT_MS);
      if (settled || !this.rewardedToolOffer.owns(requestId)) {
        this.rewardedToolClaimRecovery = false;
        return;
      }
    }
    this.rewardedToolOffer.releaseClaimHold(requestId);
    this.rewardedToolClaimRetryAt = Date.now() + REWARDED_TOOL_CLAIM_WAIT_MS;
    this.rewardedToolClaimRecovery = false;
  }

  private async watchRewardedTool(requestId: string): Promise<void> {
    if (this.adOpen) {
      this.finishRewardedToolSession(requestId);
      return;
    }
    const rewarded = new RewardedSession(requestId, 'tool');
    this.rewardedSession = rewarded;
    this.adOpen = true;
    this.pauseForPlatform();
    const result = await showRewardedVideo(this.yandex.adv(), { timeoutMs: AD_CALLBACK_TIMEOUT_MS });
    this.adOpen = false;
    this.resumeFromPlatform();
    if (this.rewardedSession !== rewarded) return;
    if (result.status === 'rewarded') rewarded.noteRewarded();
    rewarded.noteClosed();
    if (rewarded.takeGrant() && this.rewardedToolOffer.takeClaim(requestId)) {
      this.interstitial.markRewardedClosed(Date.now());
      this.rewardedToolClaimDeadline = this.serverNow() + REWARDED_TOOL_CLAIM_TTL_MS;
      await this.claimRewardedToolWithRecovery(requestId);
      return;
    }
    this.session?.online?.client.send({ type: 'rewarded_tool', action: 'cancel', requestId });
    this.finishRewardedToolSession(requestId);
    this.ui.toast('Награда не выдана');
  }

  private async watchRewardedSkin(skinId: string): Promise<void> {
    if (this.adOpen) return;
    if (this.ui.isRewardedToolOfferVisible()) return;
    const selector = this.skinSelector;
    if (!selector || selector.preview.skinId !== skinId) return;
    const requestId = randomUuid();
    const rewarded = new RewardedSession(requestId, 'skin', skinId);
    this.rewardedSession = rewarded;
    this.adOpen = true;
    const result = await showRewardedVideo(this.yandex.adv(), { timeoutMs: AD_CALLBACK_TIMEOUT_MS });
    this.adOpen = false;
    if (this.rewardedSession !== rewarded) return;
    if (result.status === 'rewarded') rewarded.noteRewarded();
    rewarded.noteClosed();
    if (rewarded.takeGrant() && rewardedSkinStillBound({
      rewarded: true,
      selectorOpen: Boolean(this.skinSelector),
      sameSession: this.skinSelector === selector,
      selectedSkinId: selector.preview.skinId,
      requestSkinId: skinId,
    })) {
      const next = selector.confirm();
      this.skinSelector = undefined;
      if (next) this.setPlayerAppearance(next);
      this.interstitial.markRewardedClosed(Date.now());
      this.showMainMenu();
      return;
    }
    this.ui.toast('Скин не изменён');
  }

  private mountAudioDebug(): void {
    if (!import.meta.env.DEV) return;
    (window as Window & { __frontierAudio?: AudioManager }).__frontierAudio = this.audio;
    if (new URLSearchParams(location.search).get('audioDebug') !== '1') return;
    this.audioDebug = document.createElement('pre');
    this.audioDebug.id = 'audio-debug';
    this.audioDebug.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;pointer-events:none;background:#000c;color:#9f9;padding:8px;font:12px monospace;max-width:min(520px,92vw);white-space:pre-wrap';
    document.body.append(this.audioDebug);
    this.audioDebugTimer = window.setInterval(() => this.refreshAudioDebug(), 200);
    this.refreshAudioDebug();
  }

  private refreshAudioDebug(): void {
    if (!this.audioDebug) return;
    const snap = this.audio.debugSnapshot();
    const recent = snap.recentPlays.slice(-12).map((play) =>
      `${play.event} ${play.file} p${play.pitch.toFixed(2)} v${play.volume.toFixed(2)}${play.positional ? ' 3d' : ''}`).join('\n');
    const drops = snap.recentDrops.slice(-6).map((drop) =>
      `${drop.event}: ${drop.reason} (${drop.bus} ${drop.busActive}/${drop.busLimit}, p${drop.priority}, low ${drop.lowestBusPriority ?? '—'})`).join('\n');
    this.audioDebug.textContent = [
      `SFX ${snap.bufferCount}/${snap.catalogFiles} decoded · voices ${snap.voiceCount} · ctx ${snap.contextState}`,
      `vol ${snap.masterVolume.toFixed(2)}${snap.muted ? ' muted' : ''}${snap.paused ? ' paused' : ''}`,
      snap.permanentMissingFiles.length ? `permanent files: ${snap.permanentMissingFiles.join(', ')}` : 'files ok',
      snap.transientFailures.length ? `transient: ${snap.transientFailures.map((item) => `${item.file} #${item.failureCount} retry ${item.nextRetryAt}`).join(', ')}` : 'transient ok',
      snap.missingEvents.length ? `missing events: ${snap.missingEvents.join(', ')}` : 'events ok',
      recent || '(no plays yet)',
      drops ? `drops:\n${drops}` : 'drops: none',
    ].join('\n');
  }

  private disposeAudioDebug(): void {
    if (this.audioDebugTimer !== undefined) window.clearInterval(this.audioDebugTimer);
    this.audioDebugTimer = undefined;
    this.audioDebug?.remove();
    this.audioDebug = undefined;
    const host = window as Window & { __frontierAudio?: AudioManager };
    if (host.__frontierAudio === this.audio) delete host.__frontierAudio;
  }

  private bindWindowEvents(): void {
    const resize = (): void => this.resize();
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('scroll', resize);
    window.addEventListener('pagehide', () => void this.saveSession());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.saveSession();
      if (isDevRuntime() && typeof console !== 'undefined') {
        console.debug(
          `[vis-raw] visibilitychange state=${document.visibilityState} hidden=${document.hidden} t=${performance.now().toFixed(1)}`,
        );
      }
    });
    if (isDevRuntime()) {
      window.addEventListener('focus', () => this.visibilityProbe.notifyFocus(true));
      window.addEventListener('blur', () => this.visibilityProbe.notifyFocus(false));
    }
    window.addEventListener('keydown', (event) => {
      if (event.code === 'F3' && !event.repeat) {
        event.preventDefault();
        this.debugVisible = !this.debugVisible;
        this.debugNextTick = 0;
        if (!this.debugVisible) this.cachedDebugText = '';
        this.refreshHud();
      }
      if (event.code === 'F7' && event.shiftKey && !event.repeat) {
        event.preventDefault();
        this.pvpDiag.setEnabled(!this.pvpDiag.enabled);
        this.debugNextTick = 0;
        this.ui.toast(`PvP диагностика: ${this.pvpDiag.enabled ? 'вкл' : 'выкл'}`);
        this.refreshHud();
        return;
      }
      if (event.code === 'F8' && event.shiftKey && !event.repeat) {
        event.preventDefault();
        this.pvpDiag.reset(performance.now());
        this.debugNextTick = 0;
        this.ui.toast('PvP диагностика сброшена');
        this.refreshHud();
        return;
      }
      if (event.code === 'F9' && event.shiftKey && !event.repeat) {
        event.preventDefault();
        void copyPvpDiagnosticsJson(this.pvpDiag).then((copied) => {
          this.ui.toast(copied ? 'PvP отчёт скопирован в буфер (JSON)' : 'Не удалось скопировать PvP отчёт');
        });
        return;
      }
      if (event.code === 'F10' && event.shiftKey && !event.repeat) {
        event.preventDefault();
        const exported = downloadPvpDiagnosticsJson(this.pvpDiag);
        this.ui.toast(exported ? 'PvP отчёт экспортирован (JSON)' : 'Экспорт PvP отчёта недоступен');
        return;
      }
      if (event.code === 'F9' && !event.shiftKey && !event.repeat) {
        event.preventDefault();
        const session = this.session;
        if (session) {
          const fallback = {
            cx: floorDiv(Math.floor(session.player.position.x), 16),
            cz: floorDiv(Math.floor(session.player.position.z), 16),
          };
          this.inspectFreeze = toggleInspectFreeze(this.inspectFreeze, this.lastFrontTarget ?? fallback);
          this.lastInspectorAt = 0;
          this.updateChunkGrid();
        }
      }
      if (event.code === 'F8' && !event.shiftKey && !event.repeat) {
        event.preventDefault();
        this.chunkGridVisible = !this.chunkGridVisible;
        this.lastInspectorAt = 0;
        this.updateChunkGrid();
        this.debugNextTick = 0;
      }
      if (event.code === 'F7' && !event.shiftKey && !event.repeat) {
        event.preventDefault();
        this.cycleLightDebug();
      }
    });
    document.addEventListener('contextmenu', (event) => {
      if (shouldSuppressContextMenu(event.target)) event.preventDefault();
    });
  }

  private resize(): void {
    const { width, height } = viewportMetrics();
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.firstPerson?.resize(width, height);
  }
}

function yandexProofMessage(reason: 'unavailable' | 'cancelled' | 'rate_limited' | 'error'): string {
  if (reason === 'unavailable') return 'Вход через Яндекс сейчас недоступен.';
  if (reason === 'cancelled') return 'Вход отменён. Персонаж не изменён.';
  if (reason === 'rate_limited') return 'Слишком много запросов к Яндексу. Подождите и повторите.';
  return 'Не удалось получить подтверждение Яндекса.';
}

function yandexLinkMessage(status: string): string {
  switch (status) {
    case 'linked':
      return 'Яндекс ID привязан к персонажу. Его можно открыть на другом устройстве.';
    case 'already_linked':
      return 'Яндекс ID уже привязан к этому персонажу.';
    case 'provider_conflict':
      return 'К этому Яндекс ID уже привязан другой персонаж.';
    case 'player_conflict':
      return 'К этому персонажу уже привязан другой Яндекс ID.';
    case 'proof_expired':
      return 'Подтверждение Яндекса устарело. Обновите игру и повторите вход.';
    case 'proof_reused':
      return 'Это подтверждение уже использовано. Обновите игру и повторите вход.';
    case 'auth_disabled':
      return 'Вход через Яндекс на этом сервере выключен.';
    case 'db_unavailable':
      return 'Восстановление временно недоступно.';
    case 'stale_session':
      return 'Сессия устарела. Откройте меню ещё раз.';
    case 'busy':
      return 'Привязка уже выполняется.';
    case 'rate_limited':
      return 'Слишком много попыток. Подождите и повторите.';
    default:
      return 'Не удалось подтвердить Яндекс ID.';
  }
}

