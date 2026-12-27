import { craftOnceByRecipeId, CRAFTING_RECIPES, canCraftOnce, craftCatalogEntries, craftIngredientLines, furnaceBurnRatio, furnaceCookRatio, CRAFT_INVENTORY_FULL_MESSAGE, CRAFT_UNCRAFTABLE_HINT } from '../crafting';
import {
  Inventory,
  createItemStack,
  isChestWindowKind,
  parseSerializedItemStack,
  type ItemStack,
} from '../inventory';
import { creativeCatalogItems, getItemDefinition, tryGetItemDefinition, readBookContent, sanitizeBookDraft, MAX_BOOK_PAGES, type BookContent } from '../items';
import { AUCTION_CATEGORIES, auctionSorts, formatAuctionUnitPrice } from '../items/auctionCategories';
import { applyInventoryUiAction, craftSlotCount, type InventoryUiState } from '../inventory/inventoryUiAction';
import { enchantmentTooltipHint, enchantPanelView, getItemEnchantment } from '../enchanting';
import { stampInventoryIntent } from '../net/inventoryIntent';
import { referralIntentCode, referralLinkFromApp, settleReferralIntent } from '../yandex/referralIntent';
import { itemMergeIdentity, itemStackSignature, quickMoveMatchingSourceKeys, splitDestinationIndex } from '../inventory/inventoryActions';
import { parseSlotKey, slotCapability, isDroppableSlot, isMutableSwapSlot, isPlayerAmountSlot } from '../inventory/slotKey';
import { cloneStack } from '../inventory/stack';
import { initialStackAmount, splitAmountAllowed } from '../inventory/stackAmount';
import type { GameMode, WorldSummary } from '../save/types';
import { defaultClientSettings, readControlMode, type ClientSettings } from './clientSettings';
import {
  GAME_WIKI_DOCUMENT,
  filterGameWikiSections,
  gameWikiArticleHtml,
  gameWikiSelectHtml,
  gameWikiTocHtml,
} from './gameWiki';
import type { ChestState, FurnaceState } from '../world/World';
import { EMPTY_SIGN_LINES, sanitizeSignLines, type SignLines } from '../world/sign';
import { TextureAtlas } from '../rendering/TextureAtlas';
import { menuButtonFromClick } from './menuClick';
import { inventoryPaintMode, patchContainerDynamic, patchCreativeDynamic, CREATIVE_DEFAULT_TAB, type CreativeInventoryTab, slotStateSignature, slotDurabilityBarHtml, armorSlotKind } from './inventoryLayout';
import {
  CONTAINER_STRINGS,
} from './containerStrings';
import { auctionBackButtonHtml, auctionClaimableClass, auctionFeePreviewHtml, auctionFormContext, auctionIconStack, auctionLogicalHeight, auctionLogicalWidth, auctionShowsBack, auctionSlotHint, clampAuctionAmount } from './auctionGui';
import { applyInterfaceScale, readLiveInterfaceField } from './interfaceScale';
import {
  CLAN_COIN_HTML,
  clanBalanceHtml,
  clanIconHtml,
  clanIconIds,
  clanJoinCaption,
  clanJoinDisabled,
  clanKillsHtml,
  clanMembersHtml,
  clanCrestHtml,
  clanProgressBarHtml,
  clanAppearanceLabel,
  clanBannerHtml,
  clanCategoryIcon,
  clanCategoryLabel,
  clanDifficultyLabel,
  clanLedgerGlyph,
  clanLedgerTimeLabel,
  clanLedgerTypeLabel,
  clanTaskStatusLabel,
  clanTipAttr,
  clanTipButtonHtml,
  clanRankHtml,
  clanSortButtonsHtml,
  clanScreenContext,
  showsClanBack,
} from './clanGui';
import {
  CLAN_DAILY_XP_WEEK_CAP, CLAN_WEEKLY_XP_WEEK_CAP, CLAN_TOTAL_XP_WEEK_CAP, CLAN_TABS,
} from '../../shared/clanProgression';
import {
  containerStageSize,
  containerUiScaleWithClose,
  cursorStackClientPosition,
  menuLogicalHeight,
  menuLogicalWidth,
  menuUiScale,
  touchContainerUiScale,
  touchMenuUiScale,
  touchPanelLogicalWidth,
} from './containerTheme';
import { readControlCapabilities, resolveTouchLayout, TOUCH_LAYOUT_QUERY } from '../input/touchLayout';
import { inventoryKeyDecision } from './inventoryKeys';
import {
  INVENTORY_DOUBLE_CLICK_MS,
  INVENTORY_TOUCH_LONG_PRESS_MS,
  catalogTapSuppressed,
  shouldFollowCarriedPointer,
  stepInventoryGesture,
  type GestureEffect,
  type GestureStep,
  type InventoryGesture,
  type PointerSample,
  type PointerZone,
  type SourceClass,
} from './inventoryPointerGesture';
import { emoteTouchSelection } from './emotePointer';
import { resolveInventoryPointerZone } from './inventoryPointerHit';
import { mobileDropHitContains } from './mobileDropTarget';
import { itemSourceHint } from './itemSources';
import { CRAFT_BUTTON_LABEL, keepCraftSearchDraft } from './craftGui';
import { showsCreativeCatalog } from './containerInteractions';
import {
  MAX_CHAT_MESSAGES,
  chatScrollTopOnOpen,
  isChatStuckToBottom,
  restoreChatScrollTop,
  stepTypedHistoryIndex,
  tabHistory,
  canSendChatOnTab,
  shouldShowClanEmptyHint,
  type ChatMessage,
} from '../chat';
import { MAX_CHAT_LENGTH, MAX_PLAYER_NAME_LENGTH, MIN_PLAYER_NAME_LENGTH } from '../../shared/config';
import { DONATION_COLORS, isDonationColorId, sanitizePlayerNameStyle } from '../../shared/donationRanks';
import { playerNicknameError } from '../../shared/playerName';
import {
  FRIENDS_ALREADY_LABEL,
  FRIENDS_OUTGOING_LABEL,
  FRIENDS_SELF_CARD_LABEL,
} from '../../shared/friends';
import {
  CHAT_NO_CLAN_HINT,
  formatPlayerChatLine,
  type ChatChannel,
} from '../../shared/chat';
import { CHAT_COOLDOWN_MESSAGE, isTeleportRestrictionMessage, pvpBadgeText } from '../../shared/playerRules';
import type { PotionHudEntry } from './effectHud';
import {
  buyerPriceEachLabel,
  buyerScreenHtml,
  clampBuyerAmount,
} from './buyerGui';
import {
  chatChromeStyle,
  friendChatMessageHtml,
  hudChromeStyle,
  menuBackHtml,
  menuChromeHtml,
  menuBodyHtml,
  menuAssetUrl,
  overlayStageStyle,
} from './gameMenuGui';
import { applyDonatePlayerFilter } from './donateMenuGui';
import { EMOTE_IDS, EMOTE_LABELS, type EmoteId } from '../../shared/emotes';
import {
  DIRECT_MESSAGE_EMPTY_HISTORY,
  chatScrollPinnedToBottom,
  chatShouldRequestOlder,
  createFriendChatComposerLedger,
  directMessageTargetsOpenChat,
  friendChatSendAlreadyPending,
  mergeDirectMessagePage,
  noteFriendChatDraft,
  planDirectMessageScroll,
  settleFriendChatSend,
  trackFriendChatSend,
} from '../../shared/directMessages';
import {
  echoFieldKey,
  fieldIsComposing,
  parseMarkup,
  patchPreservingFocus,
  patchItemGrid,
  planAuthoritativeField,
  stampScreenContext,
  watchFieldComposition,
  type FieldEcho,
} from './preserveFocusedField';
import { TRADE_MONEY_ERROR } from '../../shared/trade';
import { tradeLayout, tradeSlotCount, tradeWindowChrome } from './tradeGui';
import type { ClientAuctionActionMessage, ClientBuyerActionMessage, ClientClanActionMessage, ClientInventoryActionMessage, ClientMenuActionMessage, ClientTradeActionMessage, NetworkHologram, ServerAuctionMessage, ServerBuyerMessage, ServerClanMessage, ServerMenuMessage, ServerTradeMessage } from '../../shared/protocol';
import {
  isClanActionKind,
  isRevisionedContainerKind,
  isGameMenuScreenKind,
  isMenuActionKind,
  type ClientDirectMessageActionMessage,
  type NetworkDirectMessage,
  type ServerDirectMessage,
} from '../../shared/protocol';
import {
  HOLOGRAM_BG_HEIGHT_MAX,
  HOLOGRAM_BG_HEIGHT_MIN,
  HOLOGRAM_BG_SIZE_STEP,
  HOLOGRAM_BG_WIDTH_MAX,
  HOLOGRAM_BG_WIDTH_MIN,
  HOLOGRAM_FONT_CSS,
  HOLOGRAM_FONT_LABELS,
  HOLOGRAM_FONTS,
  HOLOGRAM_KIND_LABELS,
  HOLOGRAM_KINDS,
  HOLOGRAM_SIZE_MAX,
  HOLOGRAM_SIZE_MIN,
  HOLOGRAM_SIZE_STEP,
  HOLOGRAM_TIMER_DURATION_MAX,
  HOLOGRAM_TIMER_DURATION_MIN,
  clampHologramBackgroundHeight,
  clampHologramBackgroundWidth,
  clampHologramSize,
  clampHologramTimerDuration,
  formatHologramCountdown,
  hologramDisplayLines,
  hologramStyleFlags,
  hologramTextFromLines,
  linesFromHologramText,
  type HologramFont,
  type HologramKind,
  type HologramTextStyle,
} from '../../shared/hologramStyle';
import { armorHudIcons, type ArmorHudIcon } from './armorHud';
import { absorptionHudIcons, heartHudIcons, type HeartHudIcon } from './heartHud';
import { hungerHudIcons, type HungerHudIcon } from './hungerHud';
import { AIR_HUD_ICON_COUNT, airHudIcons, type AirHudIcon } from './airHud';
import { MAX_AIR_TICKS } from '../survival';
import { readCloudSetting } from '../input/mobileTouch';
import {
  attachItemTooltip,
  itemHoverAttributeString,
  joinTooltipHints,
  type ItemTooltipHandle,
} from './itemTooltip';
import {
  DESKTOP_CONTROL_SECTIONS,
  MOBILE_CONTROL_FOOTNOTE,
  MOBILE_CONTROL_ITEMS,
  ONLINE_CONNECT_ERROR,
  ONLINE_NICKNAME_HINT,
  ONLINE_STATUS_ERROR,
  formatPlayTime,
  formatSettingValue,
  isMenuServerId,
  onlineNicknameMessage,
  onlineServerRows,
  onlineStatusNeedsRetry,
  renderOnlineServerRows,
  serverRowStateClass,
  type MenuServerRow,
} from './menuModel';
import { SkinPreviewDragTracker } from './skinPreviewDrag';
import type { LocalServerName } from '../../shared/config';
import {
  selectedLocalServer,
  type ServerStatusMap,
} from '../net/AnarchyClient';
import { skinDescriptor } from '../player/appearance/builtinSkins';
import type { PlayerAppearance } from '../player/appearance/PlayerAppearance';
import {
  resolveSkinActionState,
  skinCardLocked,
  STAGE1_MONETIZATION,
  type MonetizationAvailability,
  type SkinAccessSnapshot,
} from '../player/appearance/skinActionState';
import {
  SKIN_RARITY_HEADINGS,
  SKIN_RARITY_LABELS,
  SKIN_RARITY_ORDER,
  orderedPlayerSkins,
  skinAcquisition,
  skinPackForRarity,
  skinRarity,
} from '../player/appearance/skinStoreCatalog';
import { drawSkinPortrait } from '../rendering/player/SkinPortrait';

export interface MainMenuActions {
  singleplayer(): void;
  online(): void;
  settings(): void;
  selectSkin(): void;
  onCharacterCanvas?(canvas: HTMLCanvasElement): void;
}

export interface SkinSelectorActions {
  preview(skinId: string): void;
  confirm(): void;
  cancel(): void;
  rotatePreview(deltaPixels: number): void;
  setPreviewRotationActive(active: boolean): void;
  onPreviewCanvas?(canvas: HTMLCanvasElement): void;
  /** Equipped skin at open. Defaults to the appearance passed into the screen. */
  equippedSkinId?: string;
  /**
   * Read-only UI reflection. The live game does not invent this from storage.
   * A bad snapshot cannot unlock a skin.
   */
  accessSnapshot?: SkinAccessSnapshot | null;
  monetizationAvailability?: MonetizationAvailability;
}

export interface HologramEditorActions {
  save(update: {
    name: string;
    lines: readonly string[];
    font: HologramFont;
    size: number;
    style: HologramTextStyle;
    kind: HologramKind;
    timerDuration: number;
    backgroundEnabled: boolean;
    backgroundWidth: number;
    backgroundHeight: number;
    billboard: boolean;
  }): void;
  cancel(): void;
  nowMs?(): number;
}

export interface AuctionGuiActions {
  send(message: ClientAuctionActionMessage): void;
  close(): void;
}

export interface ClanGuiActions {
  send(message: ClientClanActionMessage): void;
  close(): void;
}

export interface BuyerGuiActions {
  send(message: ClientBuyerActionMessage): void;
  close(): void;
}

export interface MenuGuiActions {
  send(message: ClientMenuActionMessage): void;
  sendDirect?(message: ClientDirectMessageActionMessage): void;
  selfId?: string;
  close(): void;
}

export interface TradeGuiActions {
  send(message: ClientTradeActionMessage): void;
  close(): void;
}

export interface WorldListActions {
  load(id: string): void;
  create(): void;
  delete(id: string): void;
  back(): void;
}

export interface CreateWorldActions {
  create(name: string, seed: string, mode: GameMode): void;
  back(): void;
}

export interface OnlineServersActions {
  back(): void;
  connect(id: string): void;
  retry(): void;
  saveNickname(raw: string): { ok: true; name: string } | { ok: false; error: string };
  yandexLogin?(id: string): void;
}

export interface OnlineConnectErrorActions {
  retry(): void;
  back(): void;
}

export type SubscriptionBonusCardState =
  | 'checking'
  | 'locked'
  | 'waiting'
  | 'available'
  | 'claiming'
  | 'claimed'
  | 'unavailable'
  | 'error';

export interface PauseSubscriptionBonusActions {
  readonly maxChannelUrl: string | null;
  open(): void;
  claim(): void;
  retry(): void;
}

export interface PauseActions {
  resume(): void;
  settings(): void;
  saveAndQuit(): void;
  spawn?(): void;
  subscriptionBonus?: PauseSubscriptionBonusActions;
}

function subscriptionBonusStatusText(state: SubscriptionBonusCardState, remainingMs = 0): string {
  if (state === 'checking') return 'Проверяем награду…';
  if (state === 'locked') return 'Сначала открой MAX';
  if (state === 'waiting') {
    const seconds = Math.max(1, Math.ceil(Math.max(0, remainingMs) / 1000));
    return `Можно получить через ${seconds} секунд`;
  }
  if (state === 'available') return 'Награда доступна.';
  if (state === 'claiming') return 'Начисляем 25 Мегакоинов…';
  if (state === 'claimed') return 'Бонус получен! 25 Мегакоинов уже начислены';
  if (state === 'unavailable') return 'Экономика временно недоступна. Можно повторить.';
  return 'Не удалось проверить награду. Можно повторить.';
}

export type YandexPanelMode = 'pending' | 'unavailable' | 'anonymous' | 'authorized' | 'error';

export interface HudState {
  inventory: Inventory;
  selectedSlot: number;
  health: number;
  hunger: number;
  miningProgress: number;
  armor?: number;
  absorption?: number;
  /** Canonical SurvivalSystem air supply. Omitted updates assume a full tank. */
  airTicks?: number;
  /** Head-under-water survival predicate. Omitted updates keep the row hidden. */
  airVisible?: boolean;
  effects?: readonly PotionHudEntry[];
  debug?: string;
  /** "Игроков" plus floored XYZ. Omitted updates leave the previous text. */
  playInfo?: string;
  /** Active mega zombie. Null hides the bar. Omitted updates leave the previous bar. */
  boss?: { readonly health: number; readonly maxHealth: number } | null;
  /** Event chest countdown. Shown only when the boss bar is hidden. */
  eventChest?: {
    readonly phase: 'warning' | 'locked';
    readonly label: string;
    readonly progress: number;
  } | null;
}

export interface InventoryContext {
  inventory: Inventory;
  mode: GameMode;
  kind: 'inventory' | 'crafting-table' | 'chest' | 'furnace' | 'portal-chest' | 'invsee' | 'invsee-op' | 'enchanting-table';
  chest?: ChestState;
  furnace?: FurnaceState;
  containerTitle?: string;
  onClose(): void;
  onDrop(stack: ItemStack): void;
  onChanged(): void;
  submitAction?: (message: ClientInventoryActionMessage) => void;
  /** Last accepted server revisions. Online submits stamp these onto the message. */
  inventoryRevision?: number;
  containerRevision?: number;
}

interface OverlayCloseOptions {
  keepModal?: boolean;
}

function emoteWheelHtml(): string {
  const wedges = EMOTE_IDS.map((id) => `<div class="emote-wedge" data-wedge="${id}"></div>`).join('');
  const labels = EMOTE_IDS.map((id) => `<span class="emote-label emote-label-${id}">${EMOTE_LABELS[id]}</span>`).join('');
  return `<div id="emote-wheel" class="hidden" aria-hidden="true">
    <div class="emote-wheel-dim"></div>
    <div class="emote-disc" data-selected="">
      ${wedges}
      <div class="emote-dividers" aria-hidden="true"></div>
      ${labels}
      <div class="emote-hub"><span id="emote-wheel-title">Отмена</span></div>
      <div class="emote-cursor" aria-hidden="true"></div>
    </div>
  </div>`;
}

export class GameUI {
  private screen?: HTMLElement;
  private hud: HTMLElement;
  private hotbar: HTMLElement;
  private offhandHud: HTMLElement;
  private selectedItem: HTMLElement;
  private hearts: HTMLElement;
  private hunger: HTMLElement;
  private air: HTMLElement;
  private armor: HTMLElement;
  private mining: HTMLElement;
  private debug: HTMLElement;
  private effectHud: HTMLElement;
  private toasts: HTMLElement;
  private hurtFlash: HTMLElement;
  private totemFlash: HTMLElement;
  private totemFlashTimer?: number;
  private hurtFlashAlpha = -1;
  private chat: HTMLElement;
  private chatLogEl: HTMLElement;
  private chatLogInner: HTMLElement;
  private chatNewEl: HTMLButtonElement;
  private chatPinnedToBottom = true;
  private chatForm: HTMLFormElement;
  private chatInput: HTMLInputElement;
  private chatSendEl: HTMLButtonElement;
  private chatCloseEl: HTMLButtonElement;
  private chatVisibilityEl: HTMLButtonElement;
  private chatClanEmptyEl: HTMLElement;
  private chatTabButtons: NodeListOf<HTMLButtonElement>;
  private chatFocusToken = 0;
  private chatTab: ChatChannel = 'global';
  private chatDisplayEnabled = true;
  private playerInClan = false;
  private chatLines: ChatMessage[] = [];
  private pointerLockFallback: HTMLElement;
  private emoteWheel: HTMLElement;
  private emoteDisc: HTMLElement;
  private emoteWheelTitle: HTMLElement;
  private emoteCursor: HTMLElement;
  private modal?: HTMLElement;
  private hologramEditor?: HTMLElement;
  private hologramPreviewTimer?: number;
  private itemTooltip?: ItemTooltipHandle;
  private cursorStack: ItemStack | null = null;
  /** Last pointer that can own the carried stack. Touch taps have no later move. */
  private cursorPointer: { x: number; y: number; pointerType: string } | null = null;
  /** Coarse pointers keep this anchor. Empty backdrop taps must not replace it. */
  private cursorAnchor: { x: number; y: number; pointerType: string } | null = null;
  private pointerGesture: InventoryGesture | null = null;
  private gestureSignature = '';
  private dragPreview: ItemStack | null = null;
  private longPressTimer?: number;
  private hoveredSlotKey: string | null = null;
  private amountDialog: {
    key: string;
    count: number;
    selected: number;
    signature: string;
    name: string;
    itemId: string;
  } | null = null;
  private lastSlotClick: {
    key: string;
    button: 'left' | 'right';
    shift: boolean;
    at: number;
    identity: string;
    /** True when this click should pick a real stack into an empty cursor. */
    firstClickExpectedPickup: boolean;
  } | null = null;
  private ignoreLostCapture = false;
  private craftSlots: Array<ItemStack | null> = [];
  private craftVariant = 0;
  private craftInventoryRevision = -1;
  private enchantOfferIndex: number | null = null;
  private craftMenuOpen = false;
  private craftSearch = '';
  private craftSelectedId = '';
  private creativeTab: CreativeInventoryTab = CREATIVE_DEFAULT_TAB;
  private inventoryContext?: InventoryContext;
  /** Last server inventory revision, kept while the window is closed. */
  private knownInventoryRevision = 0;
  /** Last server container revision. Omitted unless the open window is revisioned. */
  private knownContainerRevision?: number;
  private auctionState?: ServerAuctionMessage;
  private auctionActions?: AuctionGuiActions;
  private auctionSearchTimer?: number;
  private auctionViewSeq = 0;
  private clanState?: ServerClanMessage;
  private publicRosterPosition?: { clanId: string; top: number };
  private clanActions?: ClanGuiActions;
  private clanSearchTimer?: number;
  private buyerState?: ServerBuyerMessage;
  private buyerActions?: BuyerGuiActions;
  private menuState?: ServerMenuMessage;
  private menuActions?: MenuGuiActions;
  private menuForceRender = false;
  /** Last server text applied to each echo field, plus the draft last sent. */
  private fieldEcho = new Map<string, FieldEcho>();
  /** Nick color picked locally and not yet confirmed by donate_color. */
  private pendingNickColor: string | null = null;
  /** Logical px copied from the friends panel so opening a chat does not resize it. */
  private friendChatLogicalHeight?: number;
  private readonly friendChatComposer = createFriendChatComposerLedger();
  private friendChat?: {
    friendId: string;
    messages: NetworkDirectMessage[];
    hasMore: boolean;
    loadingOlder: boolean;
  };
  private tradeState?: ServerTradeMessage;
  private tradeActions?: TradeGuiActions;
  onHudPause?: () => void;
  onHudChat?: () => void;
  onHudMenu?: () => void;
  /** Mobile emote button. Desktop Z stays on InputManager. */
  onEmoteOpen?: () => void;
  onEmotePoint?: (dx: number, dy: number) => void;
  onEmoteCommit?: () => void;
  onEmoteAbort?: () => void;
  private emoteGesture?: { pointerId: number; origin: 'button' | 'wheel'; dragSelect: boolean };
  private emoteIgnoreLost = false;
  private catalogScrollBase = 0;
  private overlayViewportKey = '';
  private chatOpen = false;
  private chatHistoryIndex = -1;
  private chatDraft = '';
  private hotbarHtml = '';
  private offhandHtml = '';
  private selectedItemText = '';
  private pvpBadge: HTMLElement;
  private portalCountdown: HTMLElement;
  private pvpDeadlineMs: number | null = null;
  private pvpShownSeconds = -1;
  private heartsHtml = '';
  private bossBar?: HTMLElement;
  private bossName?: HTMLElement;
  private bossFill?: HTMLElement;
  private bossPercent?: HTMLElement;
  private bossKey = '';
  private hungerHtml = '';
  private airHtml = '';
  private airVisible = false;
  private airLabel = 'Запас воздуха';
  private armorHtml = '';
  private miningWidth = '';
  private miningVisible = false;
  private debugText = '';
  private debugVisible = false;
  private effectsHtml = '';
  private playInfoText = '';
  private playInfo: HTMLElement;
  private touchControls = resolveTouchLayout('auto', readControlCapabilities());
  private settings = defaultClientSettings();
  private settingsDraft?: ClientSettings;
  private itemIconResolver?: (itemId: string) => string;
  private onScreenEscape?: () => void;
  private onlineActions?: OnlineServersActions;
  private onlineSelected: LocalServerName = 'anarchy';
  private yandexBusy = false;
  private connectBusy = false;
  private onlineStatuses?: ServerStatusMap;
  /** True when disabling «Обновить» moved focus off that button. */
  private onlineRefreshFocused = false;
  private menuButtonSound?: () => void;

  setMenuButtonSound(play: () => void): void {
    this.menuButtonSound = play;
  }

  constructor(private readonly root: HTMLElement) {
    this.root.innerHTML = `
      <div id="hud" class="hidden">
        <div id="hurt-flash" aria-hidden="true"></div>
        <div id="totem-flash" aria-hidden="true"><img src="${TextureAtlas.url('item/totem_of_undying')}" alt="" />${Array.from({ length: 12 }, (_, i) => `<span style="--spark-angle:${i * 30}deg"></span>`).join('')}</div>
        <div id="crosshair"></div>
        <div id="boss-bar" class="hidden" aria-live="polite">
          <div class="boss-bar-name">ТИТАНОВЫЙ МУТАНТ</div>
          <div class="boss-bar-track"><span></span></div>
          <div class="boss-bar-percent">100%</div>
        </div>
        <div id="mining-progress" class="hidden"><span></span></div>
        <div id="status-bars">
          <div class="status-left">
            <div class="armor hidden"></div>
            <div class="hearts"></div>
          </div>
          <div class="status-right">
            <div class="air hidden" aria-label="Запас воздуха"></div>
            <div class="hunger"></div>
          </div>
        </div>
        <div id="selected-item"></div>
        <div id="toast-stack" class="notice-stack">
          <div id="pvp-badge" class="notice notice-pvp" hidden></div>
          <div id="portal-countdown" class="notice notice-portal" hidden></div>
        </div>
        <div id="hotbar"></div>
        <div id="play-info" aria-live="polite"></div>
        <div id="offhand-hud" aria-label="Вторая рука"></div>
        <div id="effect-hud" class="hidden"></div>
        <div id="chat" style="${chatChromeStyle()}" data-chat-anchor="top-left" data-chat-open-width="viewport">
          <div id="chat-main">
            <div id="chat-compose">
              <form id="chat-form" autocomplete="off">
                <input id="chat-input" type="text" maxlength="${MAX_CHAT_LENGTH}" spellcheck="false" autocomplete="off" aria-label="Сообщение чата" />
              </form>
              <div id="chat-tabs" role="tablist" aria-label="Каналы чата">
                <button type="button" role="tab" data-chat-tab="global" aria-selected="true" class="active"><span class="chat-sr">Общий</span></button>
                <button type="button" role="tab" data-chat-tab="nearby" aria-selected="false"><span class="chat-sr">Рядом</span></button>
                <button type="button" role="tab" data-chat-tab="clan" aria-selected="false"><span class="chat-sr">Клан</span></button>
              </div>
            </div>
            <div id="chat-log" aria-live="polite">
              <div id="chat-clan-empty" hidden>${CHAT_NO_CLAN_HINT}</div>
              <div id="chat-log-inner"></div>
            </div>
            <button type="button" id="chat-new" hidden>↓ Новые сообщения</button>
          </div>
          <aside id="chat-side" aria-label="Действия чата">
            <button type="submit" form="chat-form" id="chat-send" aria-label="Отправить сообщение">
              <span class="chat-sr">ENTER</span>
            </button>
            <button type="button" id="chat-close" aria-label="Закрыть чат" title="Закрыть чат (Tab)">
              <span class="chat-sr chat-close-x">X</span>
              <span class="chat-sr">TAB</span>
            </button>
            <button type="button" id="chat-visibility" aria-pressed="true" title="Скрыть сообщения чата" aria-label="Чат включён">
              <span class="chat-sr chat-vis-on chat-vis-caption-on">CHAT ON</span>
              <span class="chat-sr chat-vis-off chat-vis-caption-off">CHAT OFF</span>
            </button>
          </aside>
        </div>
        <div id="hud-corner" style="${hudChromeStyle()}">
          <button type="button" id="hud-pause" data-hud="pause" aria-label="Пауза">
            <span class="hud-corner-icon" aria-hidden="true">Ⅱ</span>
            <span class="hud-corner-key">TAB</span>
            <span class="hud-corner-label">Пауза</span>
          </button>
          <button type="button" id="hud-chat" data-hud="chat" aria-label="Чат">
            <span class="hud-corner-icon" aria-hidden="true">✉</span>
            <span class="hud-corner-key">T</span>
            <span class="hud-corner-label">Чат</span>
          </button>
          <button type="button" id="hud-menu" data-hud="menu" aria-label="Меню">
            <span class="hud-corner-icon" aria-hidden="true">☰</span>
            <span class="hud-corner-key">M</span>
            <span class="hud-corner-label">Меню</span>
          </button>
          <button type="button" id="hud-emote" data-hud="emote" aria-label="Эмоции">
            <span class="hud-corner-key">Z</span>
            <span class="hud-corner-label">Эмоции</span>
          </button>
        </div>
        ${emoteWheelHtml()}
        <div id="rewarded-tool-offer" class="hidden" hidden></div>
        <div id="debug-panel" class="hidden"></div>
      </div>
      <button type="button" id="pointer-lock-fallback" class="hidden">
        <span>Нажмите, чтобы продолжить</span>
      </button>`;
    this.hud = this.root.querySelector('#hud')!;
    this.relayoutOpenOverlays();
    this.hotbar = this.root.querySelector('#hotbar')!;
    this.playInfo = this.root.querySelector('#play-info')!;
    this.offhandHud = this.root.querySelector('#offhand-hud')!;
    this.selectedItem = this.root.querySelector('#selected-item')!;
    this.pvpBadge = this.root.querySelector('#pvp-badge')!;
    this.portalCountdown = this.root.querySelector('#portal-countdown')!;
    this.hearts = this.root.querySelector('.hearts')!;
    this.bossBar = this.root.querySelector('#boss-bar') ?? undefined;
    this.bossName = this.root.querySelector('#boss-bar .boss-bar-name') ?? undefined;
    this.bossFill = this.root.querySelector('#boss-bar .boss-bar-track > span') ?? undefined;
    this.bossPercent = this.root.querySelector('#boss-bar .boss-bar-percent') ?? undefined;
    this.hunger = this.root.querySelector('.hunger')!;
    this.air = this.root.querySelector('.air')!;
    this.armor = this.root.querySelector('.armor')!;
    this.mining = this.root.querySelector('#mining-progress')!;
    this.debug = this.root.querySelector('#debug-panel')!;
    this.effectHud = this.root.querySelector('#effect-hud')!;
    this.toasts = this.root.querySelector('#toast-stack')!;
    this.hurtFlash = this.root.querySelector('#hurt-flash')!;
    this.totemFlash = this.root.querySelector('#totem-flash')!;
    this.chat = this.root.querySelector('#chat')!;
    this.chatLogEl = this.root.querySelector('#chat-log')!;
    this.chatLogInner = this.root.querySelector('#chat-log-inner')!;
    this.chatNewEl = this.root.querySelector('#chat-new')!;
    this.chatForm = this.root.querySelector('#chat-form')!;
    this.chatInput = this.root.querySelector('#chat-input')!;
    this.chatSendEl = this.root.querySelector('#chat-send')!;
    this.chatCloseEl = this.root.querySelector('#chat-close')!;
    this.chatVisibilityEl = this.root.querySelector('#chat-visibility')!;
    this.chatClanEmptyEl = this.root.querySelector('#chat-clan-empty')!;
    this.chatTabButtons = this.root.querySelectorAll('#chat-tabs [data-chat-tab]');
    this.pointerLockFallback = this.root.querySelector('#pointer-lock-fallback')!;
    this.emoteWheel = this.root.querySelector('#emote-wheel')!;
    this.emoteDisc = this.root.querySelector('.emote-disc')!;
    this.emoteWheelTitle = this.root.querySelector('#emote-wheel-title')!;
    this.emoteCursor = this.root.querySelector('.emote-cursor')!;
    this.root.addEventListener('click', (event) => {
      if (!this.menuButtonSound || !menuButtonFromClick(event.target)) return;
      this.menuButtonSound();
    }, true);
    this.root.querySelector('#hud-pause')?.addEventListener('click', () => this.onHudPause?.());
    this.root.querySelector('#hud-chat')?.addEventListener('click', () => this.onHudChat?.());
    this.root.querySelector('#hud-menu')?.addEventListener('click', () => this.onHudMenu?.());
    this.bindMobileEmote();
    document.addEventListener('pointermove', (event) => {
      if (this.pointerGesture?.pointerId === event.pointerId) return;
      if (!shouldFollowCarriedPointer({
        inventoryOpen: this.isInventoryOpen(),
        carried: this.cursorStack !== null || this.dragPreview !== null,
        pointerClass: this.touchControls ? 'coarse' : 'fine',
        dragging: false,
        amountOpen: this.amountDialog !== null,
      })) return;
      this.rememberCursorPointer(event);
      this.syncCursorStackElement();
    });
    window.addEventListener('keydown', (event) => this.onInventoryKey(event), { capture: true });
    window.addEventListener('blur', () => {
      this.cancelInventoryGesture();
      this.closeAmountDialog();
      this.abortMobileEmote();
    });
    this.chatForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!canSendChatOnTab(this.chatTab, this.playerInClan)) return;
      const value = this.chatInput.value;
      this.onChatSubmit?.(value);
    });
    this.chatLogEl.addEventListener('scroll', () => this.onChatLogScroll(), { passive: true });
    this.chatLogEl.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true });
    this.chatLogEl.addEventListener('touchmove', (event) => event.stopPropagation(), { passive: true });
    this.chatNewEl.addEventListener('click', () => this.scrollChatToBottom());
    this.chatCloseEl.addEventListener('click', () => this.onChatCancel?.());
    this.chatVisibilityEl.addEventListener('click', () => this.toggleChatDisplay());
    for (const button of this.chatTabButtons) {
      button.addEventListener('click', () => {
        const tab = button.dataset.chatTab;
        if (tab === 'global' || tab === 'nearby' || tab === 'clan') this.selectChatTab(tab);
      });
    }
    this.chatInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.onChatCancel?.();
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        this.onChatCancel?.();
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.stepChatHistory(-1);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.stepChatHistory(1);
      }
    });
    window.addEventListener('keydown', (event) => {
      if (!this.chatOpen || event.key !== 'Tab') return;
      event.preventDefault();
      event.stopPropagation();
      this.onChatCancel?.();
    }, { capture: true });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this.onScreenEscape || !this.screen) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const action = this.onScreenEscape;
      this.onScreenEscape = undefined;
      action();
    }, { capture: true });
  }

  overlayRoot(): HTMLElement {
    return this.root;
  }

  setItemIconResolver(resolver: (itemId: string) => string): void {
    this.itemIconResolver = resolver;
  }

  showLoading(label = 'Подготавливаем мир…', percent?: number, detail?: string): void {
    this.hideHud();
    const progress = percent === undefined ? undefined : Math.max(0, Math.min(100, percent));
    const bar = percent === undefined
      ? '<div class="loading-bar" role="progressbar" aria-label="Прогресс загрузки" aria-valuetext="Выполняется"></div>'
      : `<div class="loading-bar determinate" role="progressbar" aria-label="Прогресс загрузки" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div>`;
    const extra = `<p class="loading-detail${detail ? '' : ' hidden'}" data-loading-detail>${detail ? this.escape(detail) : ''}</p>`;
    this.setScreen(`
      <div id="loading-screen" class="screen">
        <div class="menu-card loading-card">
          <div class="loading-brand" aria-label="Мегакрафт Онлайн"><img src="${import.meta.env.BASE_URL}ui/megacraft-logo.png" alt="Мегакрафт Онлайн" draggable="false" /></div>
          <div class="loading-phase"><span class="loading-kicker">Загрузка мира</span><strong data-loading-label>${this.escape(label)}</strong></div>
          ${bar}
          <div class="loading-progress-meta"><span data-loading-percent>${progress === undefined ? '' : `${Math.round(progress)}%`}</span></div>
          ${extra}
        </div>
      </div>`);
  }

  updateWorldLoading(label: string, percent: number, detail: string): void {
    const screen = this.screen?.id === 'loading-screen' ? this.screen : undefined;
    if (!screen) {
      this.showLoading(label, percent, detail);
      return;
    }
    const heading = screen.querySelector('[data-loading-label]');
    if (heading) heading.textContent = label;
    const progress = Math.max(0, Math.min(100, percent));
    let bar = screen.querySelector<HTMLElement>('.loading-bar');
    if (!bar || !bar.classList.contains('determinate')) {
      bar = document.createElement('div');
      bar.className = 'loading-bar determinate';
      bar.innerHTML = '<span></span>';
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', 'Прогресс загрузки');
      screen.querySelector('.loading-bar')?.replaceWith(bar);
    }
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', String(progress));
    bar.removeAttribute('aria-valuetext');
    const fill = bar.querySelector('span') ?? bar.appendChild(document.createElement('span'));
    fill.style.width = `${progress}%`;
    const percentNode = screen.querySelector<HTMLElement>('[data-loading-percent]');
    if (percentNode) percentNode.textContent = `${Math.round(progress)}%`;
    const detailNode = screen.querySelector<HTMLElement>('[data-loading-detail]');
    if (!detailNode) return;
    detailNode.textContent = detail;
    detailNode.classList.toggle('hidden', detail.length === 0);
  }

  showWorldLoadError(message: string, onBack: () => void): void {
    this.hideHud();
    this.setScreen(`
      <section class="screen"><div class="menu-card">
        <h1>Не удалось подготовить мир</h1>
        <p>${this.escape(message)}</p>
        <div class="menu-stack">
          <button class="game-button primary" data-action="back">К списку миров</button>
        </div>
      </div></section>`);
    this.bindAction('back', onBack);
  }

  showMainMenu(actions: MainMenuActions): void {
    this.hideHud();
    this.setScreen(`
      <section class="screen menu-screen main-menu-screen">
        <div class="main-menu-layout">
          <div class="megacraft-logo" aria-label="Мегакрафт Онлайн">
            <img class="megacraft-logo__image" src="${import.meta.env.BASE_URL}ui/megacraft-logo.png" alt="Мегакрафт Онлайн" draggable="false" />
          </div>
          <div class="main-menu-center">
            <div class="menu-stack main-menu-actions">
              <button class="game-button" data-action="singleplayer">Одиночная игра</button>
              <button class="game-button" data-action="online">Играть онлайн</button>
              <button class="game-button" data-action="settings">Настройки</button>
            </div>
            <aside class="character-panel" aria-label="Персонаж">
              <h2>Персонаж</h2>
              <canvas class="character-preview-canvas" data-character-preview width="280" height="360" aria-hidden="true"></canvas>
              <button class="game-button primary" data-action="select-skin">Выбрать скин</button>
            </aside>
          </div>
          <div class="studio-logo" aria-label="59 Studios">
            <img class="studio-logo__image" src="${import.meta.env.BASE_URL}ui/59-studios-logo.png" alt="59 Studios" draggable="false" />
          </div>
        </div>
      </section>`);
    this.bindAction('singleplayer', actions.singleplayer);
    this.bindAction('online', actions.online);
    this.bindAction('settings', actions.settings);
    this.bindAction('select-skin', actions.selectSkin);
    const canvas = this.screen?.querySelector<HTMLCanvasElement>('[data-character-preview]');
    if (canvas) actions.onCharacterCanvas?.(canvas);
  }

  showSkinSelector(
    appearance: PlayerAppearance,
    actions: SkinSelectorActions,
  ): void {
    const equippedSkinId = actions.equippedSkinId ?? appearance.skinId;
    const accessSnapshot = actions.accessSnapshot;
    const monetizationAvailability = actions.monetizationAvailability ?? STAGE1_MONETIZATION;
    const cards = this.skinCatalogMarkup(appearance.skinId, accessSnapshot);
    this.setScreen(`
      <section class="screen menu-screen submenu-screen"><div class="menu-card menu-window skin-selector-window">
        <header class="menu-heading"><div><span class="eyebrow">Персонаж</span><h1>Выбор скина</h1></div></header>
        <div class="skin-selector-body">
          <aside class="skin-selector-preview">
            <canvas class="character-preview-canvas large" data-skin-preview width="320" height="420" aria-hidden="true"></canvas>
            <p class="skin-preview-hint">Потяните модель, чтобы повернуть</p>
          </aside>
          <div class="skin-card-grid" role="listbox" aria-label="Каталог скинов">${cards}</div>
        </div>
        <footer class="menu-footer skin-selector-footer">
          <p class="skin-action-note" data-skin-action-note aria-hidden="true"></p>
          <button type="button" class="game-button" data-action="cancel">Отмена</button>
          <button type="button" class="game-button" data-action="confirm"></button>
        </footer>
      </div></section>`, actions.cancel);
    this.bindAction('cancel', actions.cancel);
    const applyAction = (skinId: string): void => {
      const state = resolveSkinActionState({
        selectedSkinId: skinId,
        equippedSkinId,
        accessSnapshot,
        monetizationAvailability,
      });
      const button = this.screen?.querySelector<HTMLButtonElement>('[data-action="confirm"]');
      const note = this.screen?.querySelector<HTMLElement>('[data-skin-action-note]');
      if (!button) return;
      button.textContent = state.label;
      button.disabled = !state.enabled;
      button.tabIndex = state.enabled ? 0 : -1;
      button.classList.toggle('primary', state.emphasis === 'primary');
      button.dataset.actionState = state.kind;
      button.setAttribute('aria-disabled', String(!state.enabled));
      if (note) {
        note.textContent = state.detail;
        if (state.detail.length === 0) note.setAttribute('aria-hidden', 'true');
        else note.removeAttribute('aria-hidden');
        if (state.targetPriceLabel) note.dataset.priceSource = 'target';
        else delete note.dataset.priceSource;
      }
    };
    applyAction(appearance.skinId);
    const confirm = this.screen?.querySelector<HTMLButtonElement>('[data-action="confirm"]');
    confirm?.addEventListener('click', (event) => {
      const selectedId = this.screen?.querySelector<HTMLButtonElement>('[data-skin-id].selected')?.dataset.skinId
        ?? appearance.skinId;
      const state = resolveSkinActionState({
        selectedSkinId: selectedId,
        equippedSkinId,
        accessSnapshot,
        monetizationAvailability,
      });
      if (!state.enabled || confirm.disabled) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      actions.confirm();
    });
    for (const packButton of this.screen?.querySelectorAll<HTMLButtonElement>('[data-pack-action]') ?? []) {
      packButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
    }
    const preview = this.screen?.querySelector<HTMLCanvasElement>('[data-skin-preview]');
    if (preview) {
      actions.onPreviewCanvas?.(preview);
      this.bindSkinPreviewDrag(preview, actions);
    }
    for (const button of this.screen!.querySelectorAll<HTMLButtonElement>('[data-skin-id]')) {
      button.addEventListener('click', () => {
        const skinId = button.dataset.skinId;
        if (!skinId) return;
        for (const card of this.screen!.querySelectorAll<HTMLButtonElement>('[data-skin-id]')) {
          const selected = card === button;
          card.classList.toggle('selected', selected);
          card.setAttribute('aria-pressed', String(selected));
        }
        actions.preview(skinId);
        applyAction(skinId);
      });
    }
    this.paintSkinThumbs();
  }

  private skinCatalogMarkup(selectedSkinId: string, accessSnapshot?: SkinAccessSnapshot | null): string {
    const parts: string[] = [];
    for (const rarity of SKIN_RARITY_ORDER) {
      const skins = orderedPlayerSkins().filter((skin) => skinRarity(skin.id) === rarity);
      parts.push(`<h2 class="skin-rarity-heading" data-rarity="${rarity}">${SKIN_RARITY_HEADINGS[rarity]}</h2>`);
      const pack = skinPackForRarity(rarity);
      if (pack) {
        parts.push(`<div class="skin-pack-offer" data-rarity="${rarity}" data-pack-sku="${this.escape(pack.sku)}">
          <span class="skin-pack-copy"><strong>${this.escape(pack.title)}</strong><span>${pack.skinIds.length} шт.</span></span>
          <span class="skin-pack-price" data-price-source="target">${this.escape(pack.targetPriceLabel)}</span>
          <button type="button" class="game-button" data-pack-action="${this.escape(pack.sku)}" disabled tabindex="-1" aria-disabled="true">Покупки скоро</button>
        </div>`);
      }
      for (const skin of skins) {
        const descriptor = skinDescriptor(skin.id) ?? skin;
        const acquisition = skinAcquisition(skin.id);
        if (!acquisition) continue;
        const selected = skin.id === selectedSkinId;
        const label = `${SKIN_RARITY_LABELS[rarity]} скин`;
        const lock = skinCardLocked(skin.id, accessSnapshot)
          ? '<span class="skin-card-lock" aria-hidden="true"></span>'
          : '';
        parts.push(`<button type="button" role="option" class="skin-card rarity-${rarity}${selected ? ' selected' : ''}" data-skin-id="${this.escape(skin.id)}" data-rarity="${rarity}" data-acquisition="${acquisition}" aria-pressed="${selected}" aria-label="${this.escape(label)}" title="${this.escape(label)}">
          <canvas class="skin-card-preview" width="64" height="64" data-skin-thumb="${this.escape(descriptor.id)}" data-skin-model="${descriptor.defaultModel}" aria-hidden="true"></canvas>
          ${lock}
        </button>`);
      }
    }
    return parts.join('');
  }

  showWorldList(worlds: readonly WorldSummary[], actions: WorldListActions): void {
    const rows = worlds.length
      ? worlds.map((world, index) => `
        <button class="world-row${index === 0 ? ' selected' : ''}" data-world-id="${this.escape(world.id)}" data-world-name="${this.escape(world.name)}" aria-pressed="${index === 0}">
          <span class="world-preview" aria-hidden="true"><span class="world-selected-mark">✓</span></span>
          <span class="world-copy">
            <strong>${this.escape(world.name)}</strong>
            <span class="world-secondary"><span class="world-mode-badge" data-mode="${world.mode}">${world.mode === 'creative' ? 'Творческий' : 'Выживание'}</span><time datetime="${new Date(world.updatedAt).toISOString()}">${new Date(world.updatedAt).toLocaleDateString('ru-RU')}</time></span>
            <span class="world-tertiary"><span>Игра: ${formatPlayTime(world.playTimeSeconds)}</span><span>Seed: ${this.escape(world.seed)}</span></span>
          </span>
        </button>`).join('')
      : '<div class="empty-state"><strong>Сохранённых миров пока нет</strong><span>Создайте первый мир и начните исследование.</span></div>';
    this.setScreen(`
      <section class="screen menu-screen submenu-screen"><div class="menu-card menu-window world-window">
        <header class="menu-heading"><div><span class="eyebrow">Локальные миры</span><h1>Одиночная игра</h1></div></header>
        <div class="world-list">${rows}</div>
        <footer class="menu-footer world-actions">
          <button class="game-button danger world-delete-action" data-action="delete-world" ${worlds.length ? '' : 'disabled'}>Удалить</button>
          <div class="world-actions-main">
            <button class="game-button" data-action="back">Назад</button>
            <button class="game-button" data-action="create">Создать новый мир</button>
            <button class="game-button primary" data-action="play-world" ${worlds.length ? '' : 'disabled'}>Играть</button>
          </div>
        </footer>
      </div></section>`, actions.back);
    this.bindAction('back', actions.back);
    this.bindAction('create', actions.create);
    let selectedId = worlds[0]?.id;
    const selectWorld = (button: HTMLButtonElement): void => {
      selectedId = button.dataset.worldId;
      for (const row of this.screen!.querySelectorAll<HTMLButtonElement>('[data-world-id]')) {
        const selected = row === button;
        row.classList.toggle('selected', selected);
        row.setAttribute('aria-pressed', String(selected));
      }
    };
    for (const button of this.screen!.querySelectorAll<HTMLButtonElement>('[data-world-id]')) {
      button.addEventListener('click', () => selectWorld(button));
      button.addEventListener('dblclick', () => actions.load(button.dataset.worldId!));
    }
    this.bindAction('play-world', () => { if (selectedId) actions.load(selectedId); });
    this.bindAction('delete-world', () => {
      if (!selectedId) return;
      const world = worlds.find((candidate) => candidate.id === selectedId);
      if (!world) return;
      const trigger = this.screen?.querySelector<HTMLButtonElement>('[data-action="delete-world"]');
      const previousEscape = this.onScreenEscape;
      const confirm = document.createElement('div');
      confirm.className = 'world-confirm-backdrop';
      confirm.innerHTML = `<section class="world-confirm" role="dialog" aria-modal="true" aria-labelledby="world-confirm-title" aria-describedby="world-confirm-description">
        <span class="eyebrow">Локальный мир</span>
        <h2 id="world-confirm-title">Удалить мир?</h2>
        <p id="world-confirm-description">«${this.escape(world.name)}» будет удалён без возможности восстановления.</p>
        <div class="world-confirm-actions"><button class="game-button" data-confirm="cancel">Отмена</button><button class="game-button danger" data-confirm="delete">Удалить</button></div>
      </section>`;
      const closeConfirm = (): void => {
        confirm.remove();
        this.onScreenEscape = previousEscape;
        if (trigger?.isConnected) trigger.focus();
      };
      confirm.querySelector('[data-confirm="cancel"]')?.addEventListener('click', closeConfirm);
      confirm.querySelector('[data-confirm="delete"]')?.addEventListener('click', () => {
        closeConfirm();
        actions.delete(selectedId!);
      });
      confirm.addEventListener('pointerdown', (event) => {
        if (event.target === confirm) closeConfirm();
      });
      confirm.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        const buttons = [...confirm.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
        if (buttons.length === 0) return;
        event.preventDefault();
        const activeIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const direction = event.shiftKey ? -1 : 1;
        const nextIndex = activeIndex < 0
          ? 0
          : (activeIndex + direction + buttons.length) % buttons.length;
        buttons[nextIndex]?.focus();
      });
      this.screen?.append(confirm);
      this.onScreenEscape = closeConfirm;
      confirm.querySelector<HTMLButtonElement>('[data-confirm="cancel"]')?.focus();
    });
  }

  showOnlineServers(
    actions: OnlineServersActions,
    statuses?: ServerStatusMap,
    selectedId = selectedLocalServer(),
    currentNickname?: string,
  ): void {
    this.onlineRefreshFocused = false;
    this.onlineActions = actions;
    this.onlineSelected = isMenuServerId(selectedId) ? selectedId : 'anarchy';
    this.onlineStatuses = statuses;
    this.setScreen(`
      <section class="screen menu-screen submenu-screen"><div class="menu-card menu-window server-window">
        <header class="menu-heading server-menu-heading">
          <div class="server-menu-title"><h1>Multiplayer</h1></div>
          <form class="online-nickname-editor" id="online-nickname-form" autocomplete="off" novalidate>
            <div class="online-nickname-controls">
              <label for="online-nickname">Имя игрока:</label>
              <input id="online-nickname" name="nickname" type="text" inputmode="text" placeholder="Ваш ник" aria-label="Ваш ник" aria-describedby="online-nickname-message" minlength="${MIN_PLAYER_NAME_LENGTH}" maxlength="${MAX_PLAYER_NAME_LENGTH}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
              <button type="submit" class="game-button">Применить</button>
            </div>
            <small class="online-nickname-message" id="online-nickname-message" aria-live="polite">${ONLINE_NICKNAME_HINT}</small>
          </form>
        </header>
        <div class="server-list-panel">
          <div class="server-list-toolbar">
            <button type="button" class="game-button server-refresh-button" data-action="retry" aria-label="Обновить список серверов" title="Повторно проверить серверы">Обновить</button>
          </div>
          <div class="server-list">${renderOnlineServerRows(statuses, this.onlineSelected)}</div>
        </div>
        <div class="yandex-auth-panel" data-yandex-panel="pending">
          <p data-yandex-copy>Проверка Яндекс ID…</p>
          <button type="button" class="game-button" data-action="yandex-login" hidden>Войти через Яндекс</button>
          <p data-yandex-status role="status"></p>
        </div>
        <footer class="menu-footer server-menu-footer">
          <p class="server-reach-note" data-server-note role="status" hidden></p>
          <div class="server-menu-actions">
            <button type="button" class="game-button" data-action="back">Назад</button>
            <button type="button" class="game-button primary" data-action="connect">Подключиться</button>
          </div>
        </footer>
      </div></section>`, actions.back);
    this.bindOnlineNickname(actions, currentNickname);
    this.bindAction('back', actions.back);
    this.bindAction('retry', () => {
      if (this.isOnlineStatusPending()) return;
      actions.retry();
    });
    this.bindAction('connect', () => {
      if (!this.canConnectOnlineSelection()) return;
      actions.connect(this.onlineSelected);
    });
    this.bindAction('yandex-login', () => {
      if (this.yandexBusy || this.connectBusy) return;
      actions.yandexLogin?.(this.onlineSelected);
    });
    this.bindOnlineServerRows();
    this.paintOnlineServerChrome();
  }

  /** Updates status text, the shared error and «Обновить» without recreating the cards. */
  applyOnlineServerStatuses(statuses: ServerStatusMap): void {
    if (!this.isShowingOnlineServers()) return;
    this.onlineStatuses = statuses;
    const list = this.screen?.querySelector('.server-list');
    if (!list) return;
    const rows = onlineServerRows(statuses, this.onlineSelected);
    const patched = rows.every((row) => {
      const button = list.querySelector<HTMLButtonElement>(`[data-server-id="${row.id}"]`);
      if (!button) return false;
      this.paintOnlineServerRow(button, row);
      return true;
    });
    if (!patched) {
      list.innerHTML = renderOnlineServerRows(statuses, this.onlineSelected);
      this.bindOnlineServerRows();
    }
    this.paintOnlineServerChrome();
  }

  isShowingOnlineServers(): boolean {
    return Boolean(this.screen?.querySelector('.server-list'));
  }

  isOnlineStatusPending(): boolean {
    if (!this.isShowingOnlineServers() || !this.onlineStatuses) return false;
    return Object.values(this.onlineStatuses).some((status) => status.phase === 'checking');
  }

  onlineServerSelection(): LocalServerName {
    return this.onlineSelected;
  }

  onlineNicknameDraft(): string | undefined {
    return this.screen?.querySelector<HTMLInputElement>('#online-nickname')?.value;
  }

  showOnlineConnectError(actions: OnlineConnectErrorActions): void {
    this.onlineRefreshFocused = false;
    this.onlineActions = undefined;
    this.setScreen(`
      <section class="screen menu-screen submenu-screen"><div class="menu-card menu-window server-window server-connect-error-window">
        <header class="menu-heading"><div><span class="eyebrow">Подключение</span><h1>Нет соединения</h1></div></header>
        <p class="server-reach-note server-connect-error" role="alert">${ONLINE_CONNECT_ERROR}</p>
        <footer class="menu-footer server-menu-footer"><div class="server-menu-actions">
          <button type="button" class="game-button primary" data-action="retry">Повторить</button>
          <button type="button" class="game-button" data-action="back">К списку серверов</button>
        </div></footer>
      </div></section>`, actions.back);
    this.bindAction('retry', actions.retry);
    this.bindAction('back', actions.back);
  }

  private canConnectOnlineSelection(): boolean {
    const row = onlineServerRows(this.onlineStatuses, this.onlineSelected).find((server) => server.id === this.onlineSelected);
    return row?.connectable === true;
  }

  private paintOnlineServerChrome(): void {
    const pending = this.isOnlineStatusPending();
    const failed = onlineStatusNeedsRetry(this.onlineStatuses);
    const note = this.screen?.querySelector<HTMLElement>('[data-server-note]');
    if (note) {
      note.hidden = !failed;
      note.textContent = failed ? ONLINE_STATUS_ERROR : '';
    }
    this.paintOnlineRefreshButton(pending);
    const connect = this.screen?.querySelector<HTMLButtonElement>('[data-action="connect"]');
    if (connect) connect.disabled = this.yandexBusy || this.connectBusy || !this.canConnectOnlineSelection();
  }

  /** Disables «Обновить» during a probe and gives focus back when that probe ends. */
  private paintOnlineRefreshButton(pending: boolean): void {
    const retry = this.screen?.querySelector<HTMLButtonElement>('.server-refresh-button');
    if (!retry) return;
    const hadFocus = document.activeElement === retry;
    if (pending && hadFocus) this.onlineRefreshFocused = true;
    retry.disabled = pending;
    if (pending) return;
    const shouldRestore = this.onlineRefreshFocused;
    this.onlineRefreshFocused = false;
    if (!shouldRestore) return;
    const active = document.activeElement;
    const focusDumped = hadFocus
      || active === null
      || active === document.body
      || active === document.documentElement;
    if (focusDumped) retry.focus();
  }

  private paintOnlineServerRow(button: HTMLButtonElement, row: MenuServerRow): void {
    const stateClass = serverRowStateClass(row);
    button.classList.toggle('selected', row.selected);
    button.classList.toggle('is-offline', stateClass === 'is-offline');
    button.classList.toggle('is-unconfigured', stateClass === 'is-unconfigured');
    button.classList.toggle('is-checking', stateClass === 'is-checking');
    button.classList.toggle('is-starting', stateClass === 'is-starting');
    button.dataset.serverPhase = row.phase;
    if (row.reason) button.dataset.serverReason = row.reason;
    else delete button.dataset.serverReason;
    button.setAttribute('aria-pressed', String(row.selected));
    const label = button.querySelector('.server-online');
    if (label) label.textContent = row.label;
    const bars = button.querySelector('.signal-bars');
    if (bars) {
      bars.setAttribute('aria-label', `Уровень соединения ${row.signal} из 5`);
      const marks = bars.querySelectorAll('i');
      marks.forEach((mark, index) => mark.classList.toggle('on', index < row.signal));
    }
  }

  private bindOnlineServerRows(): void {
    const actions = this.onlineActions;
    if (!actions) return;
    for (const button of this.screen?.querySelectorAll<HTMLButtonElement>('[data-server-id]') ?? []) {
      button.addEventListener('click', () => {
        const next = button.dataset.serverId;
        if (!next || !isMenuServerId(next)) return;
        this.onlineSelected = next;
        for (const row of this.screen?.querySelectorAll<HTMLButtonElement>('[data-server-id]') ?? []) {
          const selected = row === button;
          row.classList.toggle('selected', selected);
          row.setAttribute('aria-pressed', String(selected));
        }
        this.paintOnlineServerChrome();
      });
      button.addEventListener('dblclick', () => {
        const next = button.dataset.serverId;
        if (!next || !isMenuServerId(next)) return;
        this.onlineSelected = next;
        this.paintOnlineServerChrome();
        if (!this.canConnectOnlineSelection()) return;
        actions.connect(this.onlineSelected);
      });
    }
  }

  showCreateWorld(actions: CreateWorldActions): void {
    this.setScreen(`
      <section class="screen menu-screen submenu-screen"><form class="menu-card menu-window create-world-window" id="create-world-form">
        <header class="menu-heading"><div><span class="eyebrow">Новый локальный мир</span><h1>Создание мира</h1></div></header>
        <div class="form-grid"><label class="field"><span>Название мира</span><input name="name" maxlength="42" value="Новый мир" required /></label>
        <label class="field"><span>Seed <small>можно оставить пустым</small></span><input name="seed" maxlength="80" placeholder="Случайный seed" /></label>
        <label class="field"><span>Режим игры</span><select name="mode"><option value="survival">Выживание</option><option value="creative">Творческий</option></select></label></div>
        <footer class="menu-footer"><button class="game-button" type="submit">Создать и играть</button><button type="button" class="game-button" data-action="back">Назад</button></footer>
      </form></section>`, actions.back);
    this.bindAction('back', actions.back);
    this.screen!.querySelector<HTMLFormElement>('#create-world-form')!.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget as HTMLFormElement);
      actions.create(String(data.get('name') ?? ''), String(data.get('seed') ?? ''), data.get('mode') === 'creative' ? 'creative' : 'survival');
    });
  }

  showPause(actions: PauseActions): void {
    this.setScreen(`
      <section class="screen pause-overlay" data-pause-overlay="world">
        <div class="menu-card pause-window">
          <div class="menu-stack pause-actions">
            <button class="game-button primary" data-action="resume">Продолжить</button>
            <button class="game-button" data-action="settings">Настройки</button>
            ${actions.spawn ? '<button class="game-button" data-action="spawn">Телепорт на спавн</button>' : ''}
            <button class="game-button danger" data-action="quit">Сохранить и выйти</button>
          </div>
          ${actions.subscriptionBonus ? this.pauseMaxBonusHtml(actions.subscriptionBonus.maxChannelUrl) : ''}
        </div>
      </section>`);
    this.bindAction('resume', actions.resume);
    this.bindAction('settings', actions.settings);
    if (actions.spawn) this.bindAction('spawn', actions.spawn);
    this.bindAction('quit', actions.saveAndQuit);
    if (actions.subscriptionBonus) {
      this.bindAction('max-bonus-open', actions.subscriptionBonus.open);
      this.bindAction('max-bonus-claim', actions.subscriptionBonus.claim);
      this.bindAction('max-bonus-retry', actions.subscriptionBonus.retry);
      this.setSubscriptionBonusState('checking');
    }
  }

  setSubscriptionBonusState(state: SubscriptionBonusCardState, remainingMs = 0): void {
    const card = this.screen?.querySelector<HTMLElement>('[data-pause-max-bonus]');
    if (!card) return;
    card.dataset.state = state;
    const status = card.querySelector('[data-max-bonus-status]');
    const claim = card.querySelector<HTMLButtonElement>('[data-action="max-bonus-claim"]');
    const retry = card.querySelector<HTMLButtonElement>('[data-action="max-bonus-retry"]');
    if (status) status.textContent = subscriptionBonusStatusText(state, remainingMs);
    if (claim) {
      claim.hidden = state === 'claimed';
      claim.disabled = state !== 'available';
      claim.textContent = state === 'claiming'
        ? 'Начисляем…'
        : state === 'locked' || state === 'checking'
          ? 'Сначала открой MAX'
          : state === 'waiting'
            ? `Можно получить через ${Math.max(1, Math.ceil(Math.max(0, remainingMs) / 1000))} секунд`
            : 'Забрать 25 монет';
    }
    if (retry) retry.hidden = state !== 'error' && state !== 'unavailable';
  }

  private pauseMaxBonusHtml(maxChannelUrl: string | null): string {
    const open = maxChannelUrl
      ? `<a class="game-button pause-max-bonus__open" data-max-bonus-open data-action="max-bonus-open" href="${this.escape(maxChannelUrl)}" target="_blank" rel="noopener noreferrer">Открыть MAX</a>`
      : '<button class="game-button pause-max-bonus__open" type="button" data-max-bonus-open disabled>Канал недоступен</button>';
    const hint = maxChannelUrl
      ? ''
      : '<p class="pause-max-bonus__hint">Ссылка на канал MAX не настроена.</p>';
    return `
      <aside class="pause-max-bonus" data-pause-max-bonus data-state="checking">
        <div class="pause-max-bonus__header">
          <img class="pause-max-bonus__icon" src="${menuAssetUrl('icon_coin.png')}" alt="" draggable="false" />
          <div>
            <strong>Бонус за подписку</strong>
            <span class="pause-max-bonus__reward">+25</span>
          </div>
        </div>
        <p class="pause-max-bonus__description">Подпишись на канал MegaCraft в MAX и получи 25 Мегакоинов!</p>
        <p class="pause-max-bonus__status" data-max-bonus-status>Проверяем награду…</p>
        ${hint}
        <div class="pause-max-bonus__actions">
          ${open}
          <button class="game-button pause-max-bonus__claim" type="button" data-action="max-bonus-claim" disabled>Сначала открой MAX</button>
          <button class="game-button pause-max-bonus__retry" type="button" data-action="max-bonus-retry" hidden>Повторить</button>
        </div>
      </aside>`;
  }

  setYandexPanel(mode: YandexPanelMode, detail = ''): void {
    const panel = this.screen?.querySelector<HTMLElement>('[data-yandex-panel]');
    if (!panel) return;
    panel.dataset.yandexPanel = mode;
    const copy = panel.querySelector('[data-yandex-copy]');
    const button = panel.querySelector<HTMLButtonElement>('[data-action="yandex-login"]');
    if (copy) {
      copy.textContent = mode === 'pending'
        ? 'Проверка Яндекс ID…'
        : mode === 'authorized'
          ? 'Вы авторизованы в Яндексе'
          : mode === 'anonymous'
            ? 'Сохраните прогресс и играйте с любого устройства.'
            : mode === 'error'
              ? (detail || 'Не удалось проверить Яндекс ID. Можно играть гостем.')
              : 'Вход через Яндекс недоступен. Можно играть гостем в этом браузере.';
    }
    if (button) {
      button.hidden = mode !== 'anonymous';
      button.disabled = this.yandexBusy || this.connectBusy;
    }
  }

  setYandexStatus(text: string): void {
    const node = this.screen?.querySelector('[data-yandex-status]');
    if (node) node.textContent = text;
    if (text) this.toast(text);
  }

  setYandexBusy(busy: boolean): void {
    this.yandexBusy = busy;
    this.paintYandexControls();
  }

  setConnectBusy(busy: boolean): void {
    this.connectBusy = busy;
    this.paintYandexControls();
  }

  chooseSavedCharacter(): Promise<'yandex' | 'guest'> {
    return this.chooseDialog({
      title: 'В этом браузере сохранён другой персонаж',
      body: 'Открыть персонажа Яндекс ID? Старый гостевой персонаж останется сохранённым.',
      confirm: 'Открыть персонажа Яндекса',
      cancel: 'Остаться гостем',
    });
  }

  offerContinueAsGuest(): Promise<boolean> {
    return this.chooseDialog({
      title: 'Не удалось подтвердить Яндекс ID',
      body: 'Новый персонаж не создан. Можно продолжить гостем: прогресс останется в этом браузере, пока вы сами не войдёте через Яндекс.',
      confirm: 'Продолжить гостем',
      cancel: 'Назад',
    }).then((choice) => choice === 'yandex');
  }

  confirmYandexAccountChanged(): Promise<boolean> {
    return this.chooseDialog({
      title: 'Аккаунт Яндекса мог измениться',
      body: 'Текущая сессия не переключается. Выйти в меню и открыть правильного персонажа при следующем входе? Прогресс этой сессии останется на сервере.',
      confirm: 'Выйти в меню',
      cancel: 'Остаться',
    }).then((choice) => choice === 'yandex');
  }

  private paintYandexControls(): void {
    const busy = this.yandexBusy || this.connectBusy;
    this.screen?.querySelectorAll<HTMLButtonElement>('[data-action="yandex-login"]').forEach((button) => {
      button.disabled = busy;
    });
    const connect = this.screen?.querySelector<HTMLButtonElement>('[data-action="connect"]');
    if (connect) connect.disabled = busy || !this.canConnectOnlineSelection();
  }

  private chooseDialog(copy: { title: string; body: string; confirm: string; cancel: string }): Promise<'yandex' | 'guest'> {
    return new Promise((resolve) => {
      const existing = this.root.querySelector('.yandex-choice-backdrop');
      existing?.remove();
      const dialog = document.createElement('div');
      dialog.className = 'world-confirm-backdrop yandex-choice-backdrop';
      dialog.innerHTML = `<section class="world-confirm" role="dialog" aria-modal="true">
        <h2>${this.escape(copy.title)}</h2>
        <p>${this.escape(copy.body)}</p>
        <div class="world-confirm-actions">
          <button type="button" class="game-button" data-choice="guest">${this.escape(copy.cancel)}</button>
          <button type="button" class="game-button primary" data-choice="yandex">${this.escape(copy.confirm)}</button>
        </div>
      </section>`;
      const finish = (choice: 'yandex' | 'guest'): void => {
        dialog.remove();
        resolve(choice);
      };
      dialog.querySelector('[data-choice="guest"]')?.addEventListener('click', () => finish('guest'));
      dialog.querySelector('[data-choice="yandex"]')?.addEventListener('click', () => finish('yandex'));
      dialog.addEventListener('pointerdown', (event) => {
        if (event.target === dialog) finish('guest');
      });
      this.root.append(dialog);
    });
  }

  /** UI copy of the canonical client settings. Game owns load, clamp, and persist. */
  adoptClientSettings(settings: ClientSettings): void {
    this.settings = { ...settings };
  }

  showSettings(
    onApply: (settings: typeof this.settings) => void,
    onControls: () => void,
    onBack: () => void,
    onWiki: (() => void) | boolean = () => undefined,
    overlayWorld = false,
  ): void {
    const wiki = typeof onWiki === 'function' ? onWiki : () => undefined;
    const overlay = typeof onWiki === 'boolean' ? onWiki : overlayWorld;
    const values = this.settingsDraft ?? this.settings;
    const leave = (): void => {
      this.settingsDraft = undefined;
      onBack();
    };
    const shell = overlay ? 'screen pause-overlay' : 'screen menu-screen submenu-screen';
    this.setScreen(`
      <section class="${shell}"${overlay ? ' data-pause-overlay="world"' : ''}><form class="menu-card menu-window settings-window" id="settings-form">
        <header class="menu-heading"><div><span class="eyebrow">Параметры игры</span><h1>Настройки</h1></div></header>
        <div class="settings-grid">
          ${this.settingRange('Громкость', 'volume', 0, 1, 0.05, values.volume)}
          ${this.settingRange('Чувствительность мыши', 'sensitivity', 0.0007, 0.005, 0.0001, values.sensitivity)}
          ${this.settingRange('Дальность чанков', 'renderDistance', 2, 6, 1, values.renderDistance)}
          ${this.settingRange('Поле зрения', 'fov', 60, 100, 1, values.fov)}
          <label class="setting-row setting-check"><span><strong>Облака</strong><small>Далёкий слой на небе</small></span><input type="checkbox" name="clouds"${values.clouds ? ' checked' : ''} /></label>
          <label class="setting-row"><span><strong>Режим управления</strong></span>
            <select name="controlMode">
              <option value="auto"${values.controlMode === 'auto' ? ' selected' : ''}>Авто</option>
              <option value="desktop"${values.controlMode === 'desktop' ? ' selected' : ''}>Мышь и клавиатура</option>
              <option value="touch"${values.controlMode === 'touch' ? ' selected' : ''}>Сенсорное</option>
            </select>
          </label>
        </div>
        <div class="settings-actions">
          <button class="game-button settings-controls-button" type="button" data-action="controls"><span>Управление</span><small>Посмотреть клавиши и действия</small></button>
          <button class="game-button settings-wiki-button" type="button" data-action="wiki"><span>Вики об игре</span><small>Правила, режимы и игровые возможности</small></button>
        </div>
        <footer class="menu-footer"><button class="game-button" type="submit">Применить</button><button type="button" class="game-button" data-action="back">Назад</button></footer>
      </form></section>`, leave);
    this.bindAction('back', leave);
    this.bindAction('controls', onControls);
    this.bindAction('wiki', () => {
      this.captureSettingsDraft();
      wiki();
    });
    for (const input of this.screen!.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
      input.addEventListener('input', () => {
        const output = this.screen?.querySelector<HTMLElement>(`[data-setting-output="${input.name}"]`);
        if (output) output.textContent = formatSettingValue(input.name, Number(input.value));
      });
    }
    this.screen!.querySelector<HTMLFormElement>('#settings-form')!.addEventListener('submit', (event) => {
      event.preventDefault();
      this.settings = this.readSettingsForm(event.currentTarget as HTMLFormElement);
      this.settingsDraft = undefined;
      onApply({ ...this.settings });
      onBack();
    });
  }

  showControls(onBack: () => void, overlayWorld = false): void {
    const sections = DESKTOP_CONTROL_SECTIONS.map((section) => `
      <section class="control-section"><h2>${section.title}</h2><div class="control-list">
        ${section.bindings.map((binding) => `<div class="control-row"><span><strong>${binding.action}</strong>${binding.note ? `<small>${binding.note}</small>` : ''}</span><kbd>${binding.key}</kbd></div>`).join('')}
      </div></section>`).join('');
    const mobileRows = MOBILE_CONTROL_ITEMS.map((item) => `
      <div class="control-row mobile-control-row"><span><strong>${item.action}</strong>${item.note ? `<small>${item.note}</small>` : ''}</span><kbd>${item.control}</kbd></div>`).join('');
    const shell = overlayWorld ? 'screen pause-overlay' : 'screen menu-screen submenu-screen';
    this.setScreen(`
      <section class="${shell}"${overlayWorld ? ' data-pause-overlay="world"' : ''}><div class="menu-card menu-window controls-window">
        <header class="menu-heading"><div><span class="eyebrow">Справка</span><h1>Управление</h1></div></header>
        <div class="controls-scroll">${sections}<section class="control-section mobile-control-section"><h2>Мобильное управление</h2><div class="mobile-control-list">${mobileRows}</div><p class="touch-controls-note">${MOBILE_CONTROL_FOOTNOTE}</p></section></div>
        <footer class="menu-footer"><button class="game-button" data-action="back">Готово</button></footer>
      </div></section>`, onBack);
    this.bindAction('back', onBack);
  }

  showWiki(onBack: () => void, overlayWorld = false): void {
    const wiki = GAME_WIKI_DOCUMENT;
    const shell = overlayWorld ? 'screen pause-overlay' : 'screen menu-screen submenu-screen';
    this.setScreen(`
      <section class="${shell}"${overlayWorld ? ' data-pause-overlay="world"' : ''}><div class="menu-card menu-window wiki-window">
        <header class="menu-heading"><div><span class="eyebrow">Справка</span><h1>Вики MegaCraft</h1></div></header>
        <div class="wiki-layout">
          <aside class="wiki-toc">
            <label class="wiki-search"><span>Поиск</span><input type="search" data-wiki-search placeholder="Найти раздел" autocomplete="off" /></label>
            ${gameWikiSelectHtml(wiki.sections)}
            <nav class="wiki-toc-list" aria-label="Содержание вики">${gameWikiTocHtml(wiki.sections)}</nav>
          </aside>
          <article class="wiki-article">${gameWikiArticleHtml(wiki)}</article>
        </div>
        <footer class="menu-footer"><button class="game-button" type="button" data-action="back">Назад к настройкам</button></footer>
      </div></section>`, onBack);
    this.bindAction('back', onBack);
    this.bindWikiScreen();
  }

  showDeath(onRespawn: () => void, onQuit: () => void): void {
    this.setScreen(`
      <section class="screen"><div class="menu-card">
        <h1 class="death-title">Вы умерли</h1>
        <div class="menu-stack"><button class="game-button primary" data-action="respawn">Возродиться</button><button class="game-button ghost" data-action="quit">Главное меню</button></div>
      </div></section>`);
    this.bindAction('respawn', onRespawn);
    this.bindAction('quit', onQuit);
  }

  enterGame(): void {
    this.removeScreen();
    this.hud.classList.remove('hidden');
    this.setControlsSuppressed(false);
  }

  hideHud(): void {
    this.hidePointerLockFallback();
    this.hud.classList.add('hidden');
    this.setControlsSuppressed(true);
  }

  showPointerLockFallback(onEngage: () => void): void {
    this.pointerLockFallback.classList.remove('hidden');
    this.pointerLockFallback.onclick = () => onEngage();
  }

  hidePointerLockFallback(): void {
    this.pointerLockFallback.classList.add('hidden');
    this.pointerLockFallback.onclick = null;
  }

  private renderBossBar(
    boss: { readonly health: number; readonly maxHealth: number } | null,
    eventChest: HudState['eventChest'] = null,
  ): void {
    const bar = this.bossBar;
    const fill = this.bossFill;
    const percent = this.bossPercent;
    const name = this.bossName;
    if (!bar || !fill || !percent) return;
    if (boss && boss.maxHealth > 0) {
      const ratio = Math.max(0, Math.min(1, boss.health / boss.maxHealth));
      const shown = Math.round(ratio * 100);
      const key = `boss:${shown}:${ratio.toFixed(4)}`;
      if (key === this.bossKey) return;
      this.bossKey = key;
      bar.classList.remove('hidden', 'event-warning', 'event-locked');
      if (name) name.textContent = 'ТИТАНОВЫЙ МУТАНТ';
      fill.style.width = `${(ratio * 100).toFixed(2)}%`;
      percent.textContent = `${shown}%`;
      return;
    }
    if (eventChest) {
      const ratio = Math.max(0, Math.min(1, eventChest.progress));
      const shown = Math.round(ratio * 100);
      const key = `chest:${eventChest.phase}:${eventChest.label}:${shown}:${ratio.toFixed(4)}`;
      if (key === this.bossKey) return;
      this.bossKey = key;
      bar.classList.remove('hidden', 'event-warning', 'event-locked');
      bar.classList.add(eventChest.phase === 'warning' ? 'event-warning' : 'event-locked');
      if (name) name.textContent = eventChest.label;
      fill.style.width = `${(ratio * 100).toFixed(2)}%`;
      percent.textContent = `${shown}%`;
      return;
    }
    if (this.bossKey !== 'hidden') {
      this.bossKey = 'hidden';
      bar.classList.add('hidden');
      bar.classList.remove('event-warning', 'event-locked');
    }
  }

  updateHud(state: HudState): void {
    const offhandHtml = this.slotHtml(state.inventory.offhand, 'offhand-hud');
    if (offhandHtml !== this.offhandHtml) {
      this.offhandHtml = offhandHtml;
      this.offhandHud.innerHTML = offhandHtml;
    }
    const slots = state.inventory.slots.slice(0, Inventory.HOTBAR_SIZE);
    const hotbarHtml = slots.map((stack, index) => this.slotHtml(stack, `hotbar-${index}`, index === state.selectedSlot)).join('');
    if (hotbarHtml !== this.hotbarHtml) {
      this.hotbarHtml = hotbarHtml;
      this.hotbar.innerHTML = hotbarHtml;
      for (const element of this.hotbar.querySelectorAll<HTMLElement>('.slot')) {
        element.addEventListener('pointerdown', () => this.onHotbarSelect?.(Number(element.dataset.index)));
      }
    }
    const selected = slots[state.selectedSlot] ?? null;
    const selectedItemText = selected ? getItemDefinition(selected.itemId).name : '';
    if (selectedItemText !== this.selectedItemText) {
      this.selectedItemText = selectedItemText;
      this.selectedItem.textContent = selectedItemText;
    }
    if (state.boss !== undefined || state.eventChest !== undefined) {
      this.renderBossBar(state.boss ?? null, state.eventChest ?? null);
    }
    const heartsHtml = [
      ...heartHudIcons(state.health).icons.map((icon) => this.heartIconHtml(icon)),
      ...absorptionHudIcons(state.absorption ?? 0).icons.map((icon) => this.absorptionHeartIconHtml(icon)),
    ].join('');
    if (heartsHtml !== this.heartsHtml) {
      this.heartsHtml = heartsHtml;
      this.hearts.innerHTML = heartsHtml;
    }
    const hungerHtml = hungerHudIcons(state.hunger).icons.map((icon) => this.hungerIconHtml(icon)).join('');
    if (hungerHtml !== this.hungerHtml) {
      this.hungerHtml = hungerHtml;
      this.hunger.innerHTML = hungerHtml;
    }
    const airHud = airHudIcons(state.airTicks ?? MAX_AIR_TICKS, state.airVisible === true);
    const airHtml = airHud.icons.map((icon) => this.airIconHtml(icon)).join('');
    if (airHtml !== this.airHtml) {
      this.airHtml = airHtml;
      this.air.innerHTML = airHtml;
    }
    if (airHud.visible !== this.airVisible) {
      this.airVisible = airHud.visible;
      this.air.classList.toggle('hidden', !airHud.visible);
    }
    const airLabel = `Воздух: ${airHud.icons.length} из ${AIR_HUD_ICON_COUNT}`;
    if (airLabel !== this.airLabel) {
      this.airLabel = airLabel;
      this.air.setAttribute('aria-label', airLabel);
    }
    const armorHud = armorHudIcons(state.armor ?? 0);
    const armorHtml = armorHud.visible
      ? armorHud.icons.map((icon) => this.armorIconHtml(icon)).join('')
      : '';
    if (armorHtml !== this.armorHtml) {
      this.armorHtml = armorHtml;
      this.armor.innerHTML = armorHtml;
      this.armor.classList.toggle('hidden', !armorHud.visible);
    }
    const miningVisible = state.miningProgress > 0;
    if (miningVisible !== this.miningVisible) {
      this.miningVisible = miningVisible;
      this.mining.classList.toggle('hidden', !miningVisible);
    }
    const miningBar = this.mining.querySelector<HTMLElement>('span')!;
    const miningWidth = `${Math.max(0, Math.min(1, state.miningProgress)) * 100}%`;
    if (miningWidth !== this.miningWidth) {
      this.miningWidth = miningWidth;
      miningBar.style.width = miningWidth;
    }
    const debugText = state.debug ?? '';
    if (debugText !== this.debugText) {
      this.debugText = debugText;
      this.debug.textContent = debugText;
    }
    const debugVisible = debugText.length > 0;
    if (debugVisible !== this.debugVisible) {
      this.debugVisible = debugVisible;
      this.debug.classList.toggle('hidden', !debugVisible);
    }
    const effects = state.effects ?? [];
    const effectsHtml = effects.map((effect) => this.effectChipHtml(effect)).join('');
    if (effectsHtml !== this.effectsHtml) {
      this.effectsHtml = effectsHtml;
      this.effectHud.innerHTML = effectsHtml;
      this.effectHud.classList.toggle('hidden', effects.length === 0);
    }
    if (state.playInfo !== undefined && state.playInfo !== this.playInfoText) {
      this.playInfoText = state.playInfo;
      this.playInfo.textContent = state.playInfo;
    }
  }

  onHotbarSelect?: (index: number) => void;
  onChatSubmit?: (line: string) => void;
  onChatCancel?: () => void;

  setHurtFlash(alpha: number): void {
    const next = Math.max(0, Math.min(1, alpha));
    if (Math.abs(next - this.hurtFlashAlpha) < 0.004) return;
    this.hurtFlashAlpha = next;
    this.hurtFlash.style.opacity = next <= 0.01 ? '0' : next.toFixed(3);
  }

  showRewardedToolOffer(
    html: string,
    handlers: { onAccept: () => void; onDismiss: () => void },
  ): void {
    const card = this.root.querySelector<HTMLElement>('#rewarded-tool-offer');
    if (!card) return;
    card.innerHTML = html;
    card.hidden = false;
    card.classList.remove('hidden');
    card.querySelector('[data-rewarded-tool-accept]')?.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      handlers.onAccept();
    });
    card.querySelector('[data-rewarded-tool-dismiss]')?.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      handlers.onDismiss();
    });
  }

  updateRewardedToolOfferCountdown(countdown: string): void {
    const timer = this.root.querySelector('[data-rewarded-tool-timer]');
    if (timer) timer.textContent = countdown;
  }

  hideRewardedToolOffer(): void {
    const card = this.root.querySelector<HTMLElement>('#rewarded-tool-offer');
    if (!card) return;
    card.hidden = true;
    card.classList.add('hidden');
    card.innerHTML = '';
  }

  isRewardedToolOfferVisible(): boolean {
    const card = this.root.querySelector<HTMLElement>('#rewarded-tool-offer');
    return Boolean(card && !card.hidden && !card.classList.contains('hidden'));
  }

  rewardedToolIcon(itemId: string): string {
    return this.itemIcon(itemId);
  }

  toast(message: string, timeout = 1900): void {
    const id = `toast:${message}`;
    const existing = [...this.toasts.querySelectorAll<HTMLElement>('.toast')]
      .find((node) => node.dataset.noticeId === id);
    const toast = existing ?? document.createElement('div');
    if (!existing) {
      toast.className = 'toast notice';
      toast.dataset.noticeId = id;
      this.toasts.append(toast);
    }
    toast.textContent = message;
    const previous = Number(toast.dataset.noticeTimer);
    if (previous) window.clearTimeout(previous);
    const handle = window.setTimeout(() => toast.remove(), timeout);
    toast.dataset.noticeTimer = String(handle);
    const extras = [...this.toasts.querySelectorAll('.toast')];
    while (extras.length > 4) extras.shift()?.remove();
  }

  appendChat(message: ChatMessage): void {
    if (this.chatLines.some((entry) => entry.id === message.id)) return;
    this.chatLines.push(message);
    while (this.chatLines.length > MAX_CHAT_MESSAGES) this.chatLines.shift();
    const log = this.chatLogEl;
    const previousTop = log.scrollTop;
    const previousHeight = log.scrollHeight;
    const stuck = this.chatPinnedToBottom || isChatStuckToBottom(previousTop, previousHeight, log.clientHeight);
    this.renderChatLog();
    if (stuck) {
      this.scrollChatToBottom();
      return;
    }
    log.scrollTop = restoreChatScrollTop(previousHeight, previousTop, log.scrollHeight);
    this.setChatNewVisible(true);
  }

  clearChat(): void {
    this.chatLines = [];
    this.chatLogInner.replaceChildren();
    this.scrollChatToBottom();
    this.closeChat();
  }

  openChat(prefix = ''): void {
    this.chatFocusToken += 1;
    const token = this.chatFocusToken;
    this.chatOpen = true;
    this.chatHistoryIndex = -1;
    this.chatDraft = '';
    this.selectChatTab('global');
    this.chat.classList.add('open');
    this.chatInput.value = prefix;
    this.setControlsSuppressed(true);
    this.syncChatComposer();
    this.revealChatLines();
    this.chatPinnedToBottom = true;
    this.scrollChatToBottom();
    this.scheduleScrollChatToBottom(token);
    window.setTimeout(() => {
      if (token !== this.chatFocusToken || !this.chatOpen) return;
      if (this.chatInput.disabled) return;
      this.chatInput.focus();
      const caret = this.chatInput.value.length;
      this.chatInput.setSelectionRange(caret, caret);
    }, 0);
  }

  closeChat(): void {
    this.chatFocusToken += 1;
    if (!this.chatOpen) {
      this.chat.classList.remove('open');
      this.chatInput.blur();
      return;
    }
    this.chatOpen = false;
    this.chat.classList.remove('open');
    this.chatInput.blur();
    this.chatInput.value = '';
    this.chatHistoryIndex = -1;
    this.chatDraft = '';
    if (!this.inventoryContext) this.setControlsSuppressed(false);
  }

  clearChatDraft(): void {
    this.chatInput.value = '';
    this.chatHistoryIndex = -1;
    this.chatDraft = '';
  }

  chatDraftValue(): string {
    return this.chatInput.value;
  }

  setChatDraft(text: string): void {
    this.chatInput.value = text;
    this.chatDraft = text;
    this.chatHistoryIndex = -1;
    if (!this.chatOpen) return;
    const caret = text.length;
    this.chatInput.setSelectionRange(caret, caret);
  }

  /**
   * `deadlineMs` is a local `Date.now()` instant. Null hides the existing badge
   * without rebuilding it.
   */
  setPortalCountdown(seconds: number | null): void {
    if (seconds === null || seconds <= 0) {
      if (!this.portalCountdown.hidden) {
        this.portalCountdown.hidden = true;
        this.portalCountdown.textContent = '';
      }
      return;
    }
    const word = seconds === 1 ? 'секунда' : seconds >= 2 && seconds <= 4 ? 'секунды' : 'секунд';
    const text = `Телепортируемся в Пекло — ${seconds} ${word}`;
    this.portalCountdown.hidden = false;
    if (this.portalCountdown.textContent !== text) this.portalCountdown.textContent = text;
  }

  setPvpDeadline(deadlineMs: number | null): void {
    this.pvpDeadlineMs = deadlineMs;
    this.pvpShownSeconds = -1;
    this.syncPvpBadge(Date.now());
  }

  syncPvpBadge(now: number): void {
    const deadline = this.pvpDeadlineMs;
    if (deadline === null || deadline <= now) {
      this.pvpDeadlineMs = null;
      this.pvpShownSeconds = -1;
      if (!this.pvpBadge.hidden) {
        this.pvpBadge.hidden = true;
        this.pvpBadge.textContent = '';
      }
      return;
    }
    const seconds = Math.max(1, Math.ceil((deadline - now) / 1000));
    if (this.pvpBadge.hidden) this.pvpBadge.hidden = false;
    if (this.pvpShownSeconds === seconds) return;
    this.pvpShownSeconds = seconds;
    this.pvpBadge.textContent = pvpBadgeText(seconds);
  }

  getChatChannel(): ChatChannel {
    return this.chatTab;
  }

  isPlayerInClan(): boolean {
    return this.playerInClan;
  }

  setPlayerInClan(inClan: boolean): void {
    if (this.playerInClan === inClan) {
      this.syncChatComposer();
      return;
    }
    this.playerInClan = inClan;
    this.syncChatComposer();
    this.renderChatLog();
  }

  isChatDisplayEnabled(): boolean {
    return this.chatDisplayEnabled;
  }

  isChatOpen(): boolean {
    return this.chatOpen;
  }

  isBlockingOverlay(): boolean {
    return this.modal !== undefined || this.chatOpen || this.hologramEditor !== undefined;
  }

  isEmoteWheelOpen(): boolean {
    return !this.emoteWheel.classList.contains('hidden');
  }

  private abortMobileEmote(): void {
    if (!this.emoteGesture) return;
    this.emoteGesture = undefined;
    this.onEmoteAbort?.();
  }

  /**
   * Tap opens the existing wheel. A later tap on a sector starts that emote.
   * Dragging from the button onto a sector also commits. The center and the
   * dim close the wheel without starting one.
   */
  private bindMobileEmote(): void {
    const button = this.root.querySelector<HTMLButtonElement>('#hud-emote');
    if (!button) return;
    const selectionAt = (event: PointerEvent) => {
      const rect = this.emoteDisc.getBoundingClientRect();
      return emoteTouchSelection(rect, event.clientX, event.clientY);
    };
    const track = (event: PointerEvent) => {
      const gesture = this.emoteGesture;
      if (!gesture || gesture.pointerId !== event.pointerId || !this.isEmoteWheelOpen()) return;
      const selection = selectionAt(event);
      const box = button.getBoundingClientRect();
      const overButton = event.clientX >= box.left && event.clientX <= box.right
        && event.clientY >= box.top && event.clientY <= box.bottom;
      if (selection.inside && !overButton) gesture.dragSelect = true;
      if (gesture.origin === 'wheel' || gesture.dragSelect) this.onEmotePoint?.(selection.dx, selection.dy);
    };
    const finish = (event: PointerEvent, aborted: boolean) => {
      const gesture = this.emoteGesture;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      this.emoteGesture = undefined;
      if (aborted || this.isBlockingOverlay()) {
        this.onEmoteAbort?.();
        return;
      }
      if (gesture.origin === 'button' && !gesture.dragSelect) return;
      const selection = selectionAt(event);
      this.onEmotePoint?.(selection.dx, selection.dy);
      this.onEmoteCommit?.();
    };
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.isBlockingOverlay()) return;
      event.preventDefault();
      event.stopPropagation();
      this.onEmoteOpen?.();
      if (!this.isEmoteWheelOpen()) return;
      this.emoteGesture = { pointerId: event.pointerId, origin: 'button', dragSelect: false };
      this.emoteIgnoreLost = true;
      try { button.setPointerCapture(event.pointerId); } catch { /* The listener still sees the bubble. */ }
      this.emoteIgnoreLost = false;
    });
    button.addEventListener('pointermove', track);
    button.addEventListener('pointerup', (event) => finish(event, false));
    button.addEventListener('pointercancel', (event) => finish(event, true));
    button.addEventListener('lostpointercapture', (event) => {
      if (this.emoteIgnoreLost) return;
      finish(event, true);
    });

    this.emoteWheel.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.emoteGesture) return;
      event.preventDefault();
      event.stopPropagation();
      this.emoteGesture = { pointerId: event.pointerId, origin: 'wheel', dragSelect: true };
      const selection = selectionAt(event);
      this.onEmotePoint?.(selection.dx, selection.dy);
      this.emoteIgnoreLost = true;
      try { this.emoteWheel.setPointerCapture(event.pointerId); } catch { /* Synthetic probes have no capture. */ }
      this.emoteIgnoreLost = false;
    });
    this.emoteWheel.addEventListener('pointermove', track);
    this.emoteWheel.addEventListener('pointerup', (event) => finish(event, false));
    this.emoteWheel.addEventListener('pointercancel', (event) => finish(event, true));
    this.emoteWheel.addEventListener('lostpointercapture', (event) => {
      if (this.emoteIgnoreLost) return;
      finish(event, true);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.abortMobileEmote();
    });
  }

  showEmoteWheel(): void {
    this.emoteDisc.dataset.selected = '';
    this.emoteWheelTitle.textContent = 'Отмена';
    this.placeEmoteCursor(0, 0);
    this.emoteWheel.classList.remove('hidden');
    this.emoteWheel.setAttribute('aria-hidden', 'false');
  }

  /** Highlight only. The hub label stays «Отмена». */
  setEmoteWheelSelection(id: EmoteId | null): void {
    this.emoteDisc.dataset.selected = id ?? '';
    this.emoteWheelTitle.textContent = 'Отмена';
  }

  emoteWheelRadius(): number {
    return this.emoteDisc.getBoundingClientRect().width / 2;
  }

  placeEmoteCursor(x: number, y: number): void {
    const px = Number.isFinite(x) ? x : 0;
    const py = Number.isFinite(y) ? y : 0;
    this.emoteCursor.style.transform = `translate(${px}px, ${py}px)`;
  }

  hideEmoteWheel(): void {
    this.emoteGesture = undefined;
    this.emoteWheel.classList.add('hidden');
    this.emoteWheel.setAttribute('aria-hidden', 'true');
    this.emoteDisc.dataset.selected = '';
    this.emoteWheelTitle.textContent = 'Отмена';
    this.placeEmoteCursor(0, 0);
  }

  isHologramEditorOpen(): boolean {
    return this.hologramEditor !== undefined;
  }

  isAuctionOpen(): boolean {
    return this.auctionState !== undefined && this.auctionState.screen !== 'closed';
  }

  isClanOpen(): boolean {
    return this.clanState !== undefined && this.clanState.screen !== 'closed';
  }

  isBuyerOpen(): boolean {
    return this.buyerState !== undefined && this.buyerState.screen !== 'closed';
  }

  isGameMenuOpen(): boolean {
    return this.menuState !== undefined && this.menuState.screen !== 'closed';
  }

  isTradeOpen(): boolean {
    return this.tradeState !== undefined && this.tradeState.screen !== 'closed';
  }

  isAuctionTextInputFocused(): boolean {
    const el = document.activeElement;
    return el instanceof HTMLInputElement
      && this.modal !== undefined
      && this.modal.contains(el)
      && (this.isAuctionOpen() || this.isClanOpen() || this.isBuyerOpen() || this.isGameMenuOpen() || this.isTradeOpen() || this.craftMenuOpen);
  }

  isCraftMenuOpen(): boolean {
    return this.craftMenuOpen;
  }

  setChatInputHistory(history: readonly string[]): void {
    this.chatHistorySource = history;
  }

  fadeChatLines(nowMs: number, opacityOf: (ageMs: number) => number): void {
    if (!this.chatDisplayEnabled) return;
    if (this.chatOpen) {
      this.revealChatLines();
      return;
    }
    for (const node of this.chatLogInner.children) {
      const line = node as HTMLElement;
      const opacity = opacityOf(nowMs - Number(line.dataset.at ?? nowMs));
      line.style.opacity = String(opacity);
      line.style.display = opacity <= 0.02 ? 'none' : '';
    }
  }

  private revealChatLines(): void {
    for (const node of this.chatLogInner.children) {
      const line = node as HTMLElement;
      line.style.opacity = '1';
      line.style.display = '';
    }
  }

  private onChatLogScroll(): void {
    this.chatPinnedToBottom = isChatStuckToBottom(
      this.chatLogEl.scrollTop,
      this.chatLogEl.scrollHeight,
      this.chatLogEl.clientHeight,
    );
    if (this.chatPinnedToBottom) this.setChatNewVisible(false);
  }

  private scrollChatToBottom(): void {
    this.chatPinnedToBottom = true;
    this.chatLogEl.scrollTop = chatScrollTopOnOpen(this.chatLogEl.scrollHeight);
    this.setChatNewVisible(false);
  }

  private scheduleScrollChatToBottom(token: number): void {
    const run = () => {
      if (token !== this.chatFocusToken || !this.chatOpen || !this.chatPinnedToBottom) return;
      this.scrollChatToBottom();
    };
    queueMicrotask(run);
    requestAnimationFrame(() => {
      run();
      requestAnimationFrame(run);
    });
  }

  private setChatNewVisible(visible: boolean): void {
    this.chatNewEl.hidden = !visible || !this.chatDisplayEnabled;
  }

  private selectChatTab(tab: ChatChannel): void {
    this.chatTab = tab;
    for (const button of this.chatTabButtons) {
      const active = button.dataset.chatTab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    }
    this.syncChatComposer();
    this.chatPinnedToBottom = true;
    this.renderChatLog();
    this.scrollChatToBottom();
  }

  private toggleChatDisplay(): void {
    this.chatDisplayEnabled = !this.chatDisplayEnabled;
    this.syncChatDisplayButton();
    this.chat.classList.toggle('display-off', !this.chatDisplayEnabled);
    if (this.chatDisplayEnabled) {
      this.renderChatLog();
      if (this.chatPinnedToBottom) {
        this.scrollChatToBottom();
      }
    } else {
      this.setChatNewVisible(false);
    }
  }

  private syncChatDisplayButton(): void {
    const on = this.chatDisplayEnabled;
    this.chatVisibilityEl.setAttribute('aria-pressed', String(on));
    this.chatVisibilityEl.setAttribute('aria-label', on ? 'Чат включён' : 'Чат выключен');
    this.chatVisibilityEl.title = on ? 'Скрыть сообщения чата' : 'Показать сообщения чата';
    this.chatVisibilityEl.dataset.chatDisplay = on ? 'on' : 'off';
    this.chatVisibilityEl.classList.toggle('is-off', !on);
  }

  private syncChatComposer(): void {
    const canSend = canSendChatOnTab(this.chatTab, this.playerInClan);
    this.chatInput.disabled = !canSend;
    this.chatSendEl.disabled = !canSend;
    this.chatForm.classList.toggle('chat-send-disabled', !canSend);
    this.chatClanEmptyEl.hidden = !shouldShowClanEmptyHint(this.chatTab, this.playerInClan);
    if (!canSend && this.chatOpen) this.chatInput.blur();
  }

  private renderChatLog(): void {
    const visible = tabHistory(this.chatLines, this.chatTab);
    this.chatLogInner.replaceChildren(...visible.map((message) => this.chatLineElement(message)));
    this.chatClanEmptyEl.hidden = !shouldShowClanEmptyHint(this.chatTab, this.playerInClan);
  }

  private chatLineElement(message: ChatMessage): HTMLElement {
    const line = document.createElement('div');
    line.className = `chat-line kind-${message.kind}`;
    if (message.channel === 'nearby') line.classList.add('channel-nearby');
    if (message.channel === 'clan') line.classList.add('channel-clan');
      if (message.style === 'announcement') line.classList.add('style-announcement');
      if (message.style === 'notice') line.classList.add('style-notice');
    line.dataset.at = String(message.createdAtMs);
    line.dataset.id = message.id;
    if (message.channel) line.dataset.channel = message.channel;
    if (message.kind === 'player' && message.from) {
      const style = sanitizePlayerNameStyle(message.nameStyle);
      if (style?.prefix) {
        const prefix = document.createElement('span');
        prefix.className = 'chat-line-prefix';
        prefix.textContent = style.prefix;
        if (style.prefixColor) prefix.style.color = DONATION_COLORS[style.prefixColor];
        if (style.prefixColor === 'black') prefix.classList.add('chat-prefix-black');
        line.append(prefix, document.createTextNode(' '));
      }
      const name = document.createElement('span');
      name.className = style?.bold ? 'chat-line-name chat-name-bold' : 'chat-line-name';
      name.textContent = message.from;
      if (style?.nameColor) name.style.color = DONATION_COLORS[style.nameColor];
      const sep = document.createElement('span');
      sep.className = 'chat-line-sep';
      sep.textContent = ': ';
      const body = document.createElement('span');
      body.className = 'chat-line-text';
      body.textContent = message.text;
      line.append(name, sep, body);
    } else {
      line.textContent = message.kind === 'player' && message.from
        ? formatPlayerChatLine(message.from, message.text)
        : message.text;
    }
    return line;
  }

  private chatHistorySource: readonly string[] = [];

  private stepChatHistory(direction: -1 | 1): void {
    const history = this.chatHistorySource;
    const step = stepTypedHistoryIndex(this.chatHistoryIndex, direction, history.length);
    if (step.kind === 'unchanged') return;
    if (this.chatHistoryIndex < 0) this.chatDraft = this.chatInput.value;
    if (step.kind === 'draft') {
      this.chatHistoryIndex = -1;
      this.chatInput.value = this.chatDraft;
      return;
    }
    this.chatHistoryIndex = step.index;
    this.chatInput.value = history[step.index] ?? '';
    const caret = this.chatInput.value.length;
    this.chatInput.setSelectionRange(caret, caret);
  }

  applyAuthoritativeCursor(cursor: ItemStack | null, craftSlots?: Array<ItemStack | null>): void {
    if (this.pointerGesture?.sourceKey && this.gestureSignature) {
      const live = itemStackSignature(this.stackAt(this.pointerGesture.sourceKey));
      if (live !== this.gestureSignature) this.cancelInventoryGesture();
    }
    this.cursorStack = cursor;
    if (craftSlots) {
      this.craftSlots = craftSlots;
    }
    if (this.inventoryContext) this.renderInventory();
  }

  openInventory(context: InventoryContext): void {
    this.closeGameMenu();
    this.closeTrade();
    this.closeInventory(false);
    this.inventoryContext = context;
    this.cursorStack = null;
    this.cursorAnchor = null;
    this.cancelInventoryGesture();
    this.closeAmountDialog();
    this.craftVariant = 0;
    this.creativeTab = CREATIVE_DEFAULT_TAB;
    this.craftMenuOpen = context.kind === 'crafting-table';
    this.craftSearch = '';
    this.craftSelectedId = '';
    this.enchantOfferIndex = null;
    this.craftSlots = Array.from({ length: craftSlotCount(context.kind) }, () => null);
    this.renderInventory();
    this.setControlsSuppressed(true);
  }

  closeInventory(returnStacks = true): void {
    const context = this.inventoryContext;
    if (!context) return;
    this.cancelInventoryGesture();
    this.closeAmountDialog();
    if (returnStacks) {
      for (const stack of [...this.craftSlots, this.cursorStack]) {
        if (!stack) continue;
        const remainder = context.inventory.add(stack);
        if (remainder) context.onDrop(remainder);
      }
      context.onChanged();
    }
    this.inventoryContext = undefined;
    this.craftMenuOpen = false;
    this.craftSearch = '';
    this.craftSelectedId = '';
    this.cursorStack = null;
    this.craftSlots = [];
    this.enchantOfferIndex = null;
    this.releaseOverlay();
  }

  isInventoryOpen(): boolean {
    return this.inventoryContext !== undefined;
  }

  playTotemActivation(): void {
    if (this.totemFlashTimer !== undefined) window.clearTimeout(this.totemFlashTimer);
    this.totemFlash.classList.remove('active');
    // Reuse the same HUD element; restarting the class restarts the short animation.
    void this.totemFlash.offsetWidth;
    this.totemFlash.classList.add('active');
    this.totemFlashTimer = window.setTimeout(() => {
      this.totemFlash.classList.remove('active');
      this.totemFlashTimer = undefined;
    }, 1700);
    this.toast('Тотем Пекла спас вас!', 2200);
  }

  openBook(stack: ItemStack, onSave: (content: BookContent, sign: boolean) => void, onClose: () => void): void {
    this.closeInventory(false);
    const content = readBookContent(stack);
    const locked = content?.locked === true;
    const pages = [...(content?.pages ?? [''])];
    if (pages.length === 0) pages.push('');
    let page = 0;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop book-backdrop';
    modal.innerHTML = `<section class="book-panel" role="dialog" aria-modal="true" aria-label="Книга">
      <h2>Книга</h2>
      <div class="book-signed-info" hidden><strong class="book-signed-title"></strong><span class="book-author"></span></div>
      <div class="book-editor">
        <textarea class="book-page" maxlength="1024" aria-label="Текст страницы"></textarea>
        <div class="book-navigation"><button type="button" data-book="previous">←</button><span class="book-count"></span><button type="button" data-book="next">→</button></div>
        <div class="book-actions"><button type="button" data-book="close">${locked ? 'Готово' : 'Закрыть'}</button><button type="button" data-book="save">Готово</button><button type="button" data-book="sign">Подписать</button></div>
      </div>
      <div class="book-signing" hidden>
        <label>Название книги <input class="book-title" maxlength="64" type="text"></label>
        <p>После подписания книгу нельзя изменить.</p>
        <div class="book-actions"><button type="button" data-book="cancel-sign">Назад</button><button type="button" data-book="confirm-sign">Подписать и закрыть</button></div>
      </div>
    </section>`;
    const title = modal.querySelector<HTMLInputElement>('.book-title')!;
    const text = modal.querySelector<HTMLTextAreaElement>('.book-page')!;
    const counter = modal.querySelector<HTMLElement>('.book-count')!;
    title.value = content?.title ?? '';
    text.readOnly = locked;
    modal.querySelector<HTMLButtonElement>('[data-book="save"]')!.hidden = locked;
    modal.querySelector<HTMLButtonElement>('[data-book="sign"]')!.hidden = locked;
    modal.querySelector<HTMLElement>('.book-signed-info')!.hidden = !locked;
    modal.querySelector<HTMLElement>('.book-signed-title')!.textContent = content?.title ?? '';
    modal.querySelector<HTMLElement>('.book-author')!.textContent = content?.author ? `Автор: ${content.author}` : '';
    const paint = (): void => {
      text.value = pages[page] ?? '';
      counter.textContent = `Страница ${page + 1} из ${pages.length}`;
      modal.querySelector<HTMLButtonElement>('[data-book="previous"]')!.disabled = page === 0;
      modal.querySelector<HTMLButtonElement>('[data-book="next"]')!.disabled = locked
        ? page >= pages.length - 1 : page >= pages.length - 1 && pages.length >= MAX_BOOK_PAGES;
    };
    const capture = (): void => { if (!locked) pages[page] = text.value; };
    const close = this.bindStandaloneEditor(modal, onClose);
    modal.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    modal.querySelector('[data-book="previous"]')!.addEventListener('click', () => {
      capture(); page -= 1; paint();
    });
    modal.querySelector('[data-book="next"]')!.addEventListener('click', () => {
      capture(); if (page === pages.length - 1 && !locked && pages.length < MAX_BOOK_PAGES) pages.push('');
      page += 1; paint();
    });
    modal.querySelector('[data-book="close"]')!.addEventListener('click', close);
    modal.querySelector('[data-book="save"]')!.addEventListener('click', () => {
      capture();
      const draft = sanitizeBookDraft({ pages, title: content?.title });
      if (!draft) { this.toast('Книга слишком длинная'); return; }
      onSave(draft, false);
      close();
    });
    modal.querySelector('[data-book="sign"]')!.addEventListener('click', () => {
      capture();
      modal.querySelector<HTMLElement>('.book-editor')!.hidden = true;
      modal.querySelector<HTMLElement>('.book-signing')!.hidden = false;
      title.focus();
    });
    modal.querySelector('[data-book="cancel-sign"]')!.addEventListener('click', () => {
      modal.querySelector<HTMLElement>('.book-signing')!.hidden = true;
      modal.querySelector<HTMLElement>('.book-editor')!.hidden = false;
      text.focus();
    });
    modal.querySelector('[data-book="confirm-sign"]')!.addEventListener('click', () => {
      capture();
      const draft = sanitizeBookDraft({ pages, title: title.value });
      if (!draft?.title) { this.toast('Введите название книги'); title.focus(); return; }
      onSave(draft, true);
      close();
    });
    this.modal = modal;
    this.root.append(modal);
    this.setControlsSuppressed(true);
    paint();
    (locked ? modal.querySelector<HTMLButtonElement>('[data-book="close"]') : text)?.focus();
  }

  openSign(lines: readonly string[] | undefined, onSave: (lines: SignLines) => void, onClose: () => void): void {
    this.closeInventory(false);
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop sign-backdrop';
    modal.innerHTML = `<section class="sign-panel" role="dialog" aria-modal="true" aria-label="Табличка">
      <h2>Табличка</h2>
      <div class="sign-lines"></div>
      <div class="book-actions"><button type="button" data-sign="close">Закрыть</button><button type="button" data-sign="save">Готово / Сохранить</button></div>
    </section>`;
    const inputs = Array.from({ length: 4 }, (_, index) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 32;
      input.setAttribute('aria-label', `Строка ${index + 1}`);
      input.value = lines?.[index] ?? EMPTY_SIGN_LINES[index] ?? '';
      modal.querySelector('.sign-lines')!.append(input);
      return input;
    });
    const close = this.bindStandaloneEditor(modal, onClose);
    modal.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    modal.querySelector('[data-sign="close"]')!.addEventListener('click', close);
    modal.querySelector('[data-sign="save"]')!.addEventListener('click', () => {
      const sanitized = sanitizeSignLines(inputs.map((input) => input.value));
      if (!sanitized) { this.toast('Строки таблички слишком длинные'); return; }
      onSave(sanitized);
      close();
    });
    this.modal = modal;
    this.root.append(modal);
    this.setControlsSuppressed(true);
    inputs[0]?.focus();
  }

  private announcementBoardId?: string;

  openAnnouncement(options: {
    boardId: string;
    mode: 'edit' | 'read';
    imageUrl: string | null;
    onPublish: (file: File) => Promise<{ ok: boolean; message: string; imageUrl?: string }>;
    onClear: () => Promise<{ ok: boolean; message: string }>;
    onClose: () => void;
  }): void {
    if (options.mode !== 'edit') return;
    this.closeInventory(false);
    const editing = true;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop announcement-backdrop';
    modal.innerHTML = `<section class="announcement-panel" role="dialog" aria-modal="true" aria-label="Картина объявлений">
      <h2>Картина объявлений</h2>
      <div class="announcement-preview">
        <img data-announcement="preview" alt="Превью объявления" hidden />
        <p data-announcement="empty">Изображение не выбрано</p>
      </div>
      <p class="announcement-hint">Рекомендуется 1024×768, пропорции 4:3. PNG или JPEG, до 5 МБ.</p>
      <p class="announcement-status" data-announcement="status" aria-live="polite"></p>
      <div class="announcement-actions" data-announcement="edit">
        <input data-announcement="file" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" hidden />
        <button type="button" data-announcement="pick">Выбрать изображение</button>
        <button type="button" data-announcement="publish" disabled>Опубликовать</button>
        <button type="button" data-announcement="clear">Удалить изображение</button>
        <button type="button" data-announcement="cancel">Отмена</button>
      </div>
      <div class="announcement-actions" data-announcement="read">
        <button type="button" data-announcement="cancel">Закрыть</button>
      </div>
    </section>`;
    const preview = modal.querySelector<HTMLImageElement>('[data-announcement="preview"]')!;
    const empty = modal.querySelector<HTMLElement>('[data-announcement="empty"]')!;
    const status = modal.querySelector<HTMLElement>('[data-announcement="status"]')!;
    const fileInput = modal.querySelector<HTMLInputElement>('[data-announcement="file"]')!;
    const publish = modal.querySelector<HTMLButtonElement>('[data-announcement="publish"]')!;
    const clear = modal.querySelector<HTMLButtonElement>('[data-announcement="clear"]')!;
    modal.querySelector<HTMLElement>('[data-announcement="edit"]')!.hidden = !editing;
    modal.querySelector<HTMLElement>('[data-announcement="read"]')!.hidden = editing;
    modal.querySelector<HTMLElement>('.announcement-hint')!.hidden = !editing;
    let publishedUrl = options.imageUrl;
    let pendingUrl: string | undefined;
    let pendingFile: File | undefined;
    let busy = false;
    const show = (url: string | null, caption: string): void => {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
      pendingUrl = undefined;
      if (url) {
        preview.hidden = false;
        preview.src = url;
        empty.hidden = true;
      } else {
        preview.hidden = true;
        preview.removeAttribute('src');
        empty.hidden = false;
        empty.textContent = caption;
      }
    };
    show(publishedUrl, editing ? 'Изображение не выбрано' : 'Объявление ещё не опубликовано');
    const setBusy = (value: boolean, text?: string): void => {
      busy = value;
      if (text !== undefined) status.textContent = text;
      publish.disabled = value || !pendingFile;
      clear.disabled = value;
      fileInput.disabled = value;
    };
    const close = this.bindStandaloneEditor(modal, () => {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
      if (this.announcementBoardId === options.boardId) this.announcementBoardId = undefined;
      this.announcementImageListener = undefined;
      options.onClose();
    });
    this.announcementBoardId = options.boardId;
    this.announcementImageListener = (boardId, imageUrl) => {
      if (boardId !== options.boardId || busy || pendingFile) return;
      publishedUrl = imageUrl;
      show(publishedUrl, editing ? 'Изображение не выбрано' : 'Объявление ещё не опубликовано');
    };
    modal.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    modal.querySelectorAll('[data-announcement="cancel"]').forEach((button) => {
      button.addEventListener('click', close);
    });
    modal.querySelector('[data-announcement="pick"]')!.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      const name = file.name.toLowerCase();
      const allowed = file.type === 'image/png' || file.type === 'image/jpeg'
        || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg');
      if (!allowed) {
        status.textContent = 'Поддерживаются только PNG и JPEG.';
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        status.textContent = 'Файл слишком большой. Максимум 5 МБ.';
        return;
      }
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
      pendingFile = file;
      pendingUrl = URL.createObjectURL(file);
      preview.hidden = false;
      preview.src = pendingUrl;
      empty.hidden = true;
      publish.disabled = false;
      status.textContent = 'Изображение выбрано. Нажмите «Опубликовать».';
    });
    publish.addEventListener('click', () => {
      if (!pendingFile || busy) return;
      const file = pendingFile;
      setBusy(true, 'Публикация…');
      void options.onPublish(file).then((result) => {
        if (!modal.isConnected) return;
        status.textContent = result.message;
        setBusy(false);
        if (!result.ok) return;
        pendingFile = undefined;
        publish.disabled = true;
        if (result.imageUrl) {
          publishedUrl = result.imageUrl;
          show(publishedUrl, 'Изображение не выбрано');
        }
      });
    });
    clear.addEventListener('click', () => {
      if (busy) return;
      if (pendingFile) {
        pendingFile = undefined;
        publish.disabled = true;
        show(publishedUrl, 'Изображение не выбрано');
        status.textContent = publishedUrl ? '' : 'Выбор отменён.';
        return;
      }
      if (!publishedUrl) {
        status.textContent = 'Изображение не выбрано.';
        return;
      }
      setBusy(true, 'Удаление…');
      void options.onClear().then((result) => {
        if (!modal.isConnected) return;
        status.textContent = result.message;
        setBusy(false);
        if (!result.ok) return;
        publishedUrl = null;
        show(null, 'Изображение не выбрано');
      });
    });
    this.bindOverlayPointerShield(modal);
    this.modal = modal;
    this.root.append(modal);
    this.setControlsSuppressed(true);
    (editing ? modal.querySelector<HTMLButtonElement>('[data-announcement="pick"]') : modal.querySelector<HTMLButtonElement>('[data-announcement="cancel"]'))?.focus();
  }

  private announcementImageListener?: (boardId: string, imageUrl: string | null) => void;

  noteAnnouncementImage(boardId: string, imageUrl: string | null): void {
    this.announcementImageListener?.(boardId, imageUrl);
  }

  setTouchControls(touch: boolean): void {
    if (touch === this.touchControls) return;
    this.touchControls = touch;
    if (touch) this.hidePointerLockFallback();
    if (this.isInventoryOpen()) {
      this.cancelInventoryGesture();
      this.finishInventoryChrome();
    }
    const field = readLiveInterfaceField();
    applyInterfaceScale(this.hud, field, touch);
    const root = this.menuState?.screen === 'root' && this.modal?.querySelector<HTMLElement>('.mc-menu-stage');
    if (root) {
      const presented = this.presentMenu('root', menuLogicalHeight('root'), field);
      this.applyStageScale(root, presented.scale, presented.logicalWidth);
    }
    this.placePlayInfo();
  }

  /** Keep the bottom corner whenever the actual text fits beside the slots. */
  private placePlayInfo(): void {
    const firstSlot = this.offhandHud.childElementCount ? this.offhandHud : this.hotbar;
    const crowded = this.touchControls && this.playInfo.getBoundingClientRect().right + 4 > firstSlot.getBoundingClientRect().left;
    this.playInfo.toggleAttribute('data-above-stick', crowded);
  }

  /** The game and UI previews use the same resize path, including a change of primary pointer. */
  bindInterfaceResize(): () => void {
    const pointer = window.matchMedia(TOUCH_LAYOUT_QUERY);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => this.placePlayInfo());
    for (const element of [this.playInfo, this.hotbar, this.offhandHud]) observer?.observe(element);
    let frame = 0;
    const resize = (): void => {
      this.relayoutOpenOverlays();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        this.placePlayInfo();
        const active = document.activeElement;
        if (pointer.matches && active instanceof HTMLElement && this.modal?.contains(active) && active.matches('input, textarea')) {
          active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
    };
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    pointer.addEventListener?.('change', resize);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      pointer.removeEventListener?.('change', resize);
    };
  }

  openAuction(state: ServerAuctionMessage, actions: AuctionGuiActions): void {
    if (!this.acceptAuctionView(state)) return;
    this.auctionActions = actions;
    if (state.screen === 'closed') {
      this.closeAuction();
      return;
    }
    const alreadyOpen = this.isAuctionOpen() && this.modal !== undefined;
    if (!alreadyOpen) this.closeSiblingOverlays('auction');
    if (alreadyOpen) this.patchAuction(state);
    else {
      this.auctionState = state;
      this.renderAuction();
    }
    this.setControlsSuppressed(true);
  }

  applyAuction(state: ServerAuctionMessage): void {
    if (!this.auctionActions) {
      this.auctionState = state;
      return;
    }
    this.openAuction(state, this.auctionActions);
  }

  closeAuction(options?: OverlayCloseOptions): void {
    if (this.auctionSearchTimer !== undefined) {
      window.clearTimeout(this.auctionSearchTimer);
      this.auctionSearchTimer = undefined;
    }
    if (!this.auctionState) return;
    this.auctionState = undefined;
    this.releaseOverlay(options);
  }

  openClan(state: ServerClanMessage, actions: ClanGuiActions): void {
    this.clanActions = actions;
    if (state.screen === 'closed') {
      this.closeClan();
      return;
    }
    const alreadyOpen = this.isClanOpen() && this.modal !== undefined;
    if (!alreadyOpen) this.closeSiblingOverlays('clan');
    if (alreadyOpen) this.patchClan(state);
    else {
      this.clanState = state;
      this.renderClan();
    }
    this.setControlsSuppressed(true);
  }

  applyClan(state: ServerClanMessage): void {
    if (!this.clanActions) {
      this.clanState = state;
      return;
    }
    this.openClan(state, this.clanActions);
  }

  closeClan(options?: OverlayCloseOptions): void {
    if (this.clanSearchTimer !== undefined) {
      window.clearTimeout(this.clanSearchTimer);
      this.clanSearchTimer = undefined;
    }
    if (!this.clanState) return;
    this.hideClanTip();
    this.clanState = undefined;
    this.publicRosterPosition = undefined;
    this.releaseOverlay(options);
  }

  openBuyer(state: ServerBuyerMessage, actions: BuyerGuiActions): void {
    this.buyerActions = actions;
    if (state.screen === 'closed') {
      this.closeBuyer();
      return;
    }
    const alreadyOpen = this.isBuyerOpen() && this.modal !== undefined;
    if (!alreadyOpen) this.closeSiblingOverlays('buyer');
    if (alreadyOpen) this.patchBuyer(state);
    else {
      this.buyerState = state;
      this.renderBuyer();
    }
    this.setControlsSuppressed(true);
  }

  applyBuyer(state: ServerBuyerMessage): void {
    if (!this.buyerActions) {
      this.buyerState = state;
      return;
    }
    this.openBuyer(state, this.buyerActions);
  }

  closeBuyer(options?: OverlayCloseOptions): void {
    if (!this.buyerState) return;
    this.buyerState = undefined;
    this.releaseOverlay(options);
  }

  openGameMenu(state: ServerMenuMessage, actions: MenuGuiActions): void {
    this.menuActions = actions;
    if (state.screen === 'closed') {
      this.closeGameMenu();
      return;
    }
    const alreadyOpen = this.isGameMenuOpen() && this.modal !== undefined;
    if (!alreadyOpen) this.closeSiblingOverlays('menu');
    this.menuState = state;
    this.renderGameMenu();
    this.setControlsSuppressed(true);
  }

  applyGameMenu(state: ServerMenuMessage): void {
    if (!this.menuActions) {
      this.menuState = state;
      return;
    }
    this.openGameMenu(state, this.menuActions);
  }

  closeGameMenu(options?: OverlayCloseOptions): void {
    if (!this.menuState) return;
    this.pendingNickColor = null;
    this.menuState = undefined;
    this.friendChat = undefined;
    this.friendChatLogicalHeight = undefined;
    this.releaseOverlay(options);
  }

  applyDirectMessage(message: ServerDirectMessage): void {
    if (message.event === 'append' || message.event === 'error') {
      const settlement = settleFriendChatSend(
        this.friendChatComposer,
        message.clientRequestId,
        message.friendId,
        message.event === 'append' ? 'accepted' : 'rejected',
      );
      if (settlement.kind === 'accepted' && settlement.clearDraft) {
        this.clearSettledFriendChatInput(message.friendId);
      }
    }
    if (!directMessageTargetsOpenChat(this.menuState?.screen, this.menuState?.activeFriendId, message.friendId)) return;
    if (!this.friendChat || this.friendChat.friendId !== message.friendId) {
      this.friendChat = { friendId: message.friendId, messages: [], hasMore: false, loadingOlder: false };
    }
    const view = this.friendChat;
    if (message.event === 'error') {
      view.loadingOlder = false;
      this.showFriendChatError(message.error ?? 'Не удалось отправить сообщение.');
      return;
    }
    const incoming = message.messages ?? [];
    const mode = message.event === 'append' ? 'append' : view.loadingOlder ? 'prepend' : 'replace';
    view.messages = mergeDirectMessagePage(view.messages, incoming, mode);
    if (message.event === 'history') {
      view.hasMore = message.hasMore === true;
      view.loadingOlder = false;
    }
    this.showFriendChatError('');
    this.paintFriendChatLog(mode);
  }

  relayoutGameMenu(): void {
    this.relayoutOpenOverlays();
  }

  /**
   * Viewport changes update the open window's scale variables.
   * The DOM stays, so scroll position, the focused field, and the carried item remain.
   * A real size change drops an in-progress inventory drag without sending an action.
   */
  relayoutOpenOverlays(): void {
    const field = readLiveInterfaceField();
    const key = `${field.cssWidth}x${field.cssHeight}:${field.browserZoom}:${field.coarse}`;
    if (key === this.overlayViewportKey) return;
    const resized = this.overlayViewportKey !== '';
    this.overlayViewportKey = key;
    applyInterfaceScale(this.hud, field, this.touchControls);
    if (resized) this.cancelInventoryGesture();
    const stage = this.modal?.querySelector<HTMLElement>('.mc-stage');
    if (!stage) return;
    if (this.isGameMenuOpen() && this.menuState && this.menuState.screen !== 'closed') {
      const presented = this.presentMenu(this.menuState.screen, menuLogicalHeight(this.menuState.screen), field);
      this.applyStageScale(stage, presented.scale, presented.logicalWidth);
      return;
    }
    if (this.isTradeOpen()) {
      const presented = tradeLayout(field);
      this.applyStageScale(stage, presented.scale, presented.logicalWidth);
      return;
    }
    if (this.isAuctionOpen() && this.auctionState && this.auctionState.screen !== 'closed') {
      const logicalHeight = auctionLogicalHeight(this.auctionState.screen);
      const presented = this.presentWindow(auctionLogicalWidth(this.auctionState.screen), logicalHeight, field);
      stage.style.setProperty('--ah-logical-height', String(logicalHeight));
      this.applyStageScale(stage, presented.scale, presented.logicalWidth);
      return;
    }
    if (this.isClanOpen()) {
      const layout = this.clanWindowLayout(this.clanState, field);
      this.hideClanTip();
      const presented = this.presentClanWindow(this.clanState, layout, field);
      stage.classList.toggle('is-clan-narrow', layout.narrow);
      stage.dataset.logicalWidth = String(layout.logicalWidth);
      stage.dataset.logicalHeight = String(layout.logicalHeight);
      stage.style.setProperty('--mc-logical-height', String(layout.logicalHeight));
      this.applyStageScale(stage, presented.scale, presented.logicalWidth);
      stage.querySelector('.mc-clan-tab.is-on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      return;
    }
    if (this.isBuyerOpen()) {
      const logicalHeight = Number(stage.dataset.logicalHeight) || 218;
      const presented = this.presentWindow(176, logicalHeight, field);
      this.applyStageScale(stage, presented.scale, presented.logicalWidth);
      return;
    }
    if (this.inventoryContext && this.isInventoryOpen()) {
      const creative = this.inventoryContext.kind === 'inventory' && this.inventoryContext.mode === 'creative';
      const stageSize = containerStageSize(
        this.craftMenuOpen ? 'craft' : creative ? 'creative' : this.inventoryContext.kind,
        false,
      );
      const presented = this.presentWindow(stageSize.width, stageSize.height, field);
      this.applyStageScale(stage, presented.scale, presented.logicalWidth);
    }
  }

  private applyStageScale(stage: HTMLElement, scale: number, logicalWidth: number): void {
    stage.style.setProperty('--mc-ui-scale', String(scale));
    stage.style.setProperty('--mc-logical-width', String(logicalWidth));
  }

  openTrade(state: ServerTradeMessage, actions: TradeGuiActions): void {
    this.tradeActions = actions;
    if (state.screen === 'closed') {
      this.closeTrade();
      return;
    }
    const alreadyOpen = this.isTradeOpen() && this.modal !== undefined;
    if (!alreadyOpen) this.closeSiblingOverlays('trade');
    this.tradeState = state;
    this.renderTrade();
    const cursor = this.modal?.querySelector('#cursor-stack');
    const held = this.tradeStack(state.heldStack);
    if (cursor) cursor.innerHTML = held ? this.slotHtml(held, 'cursor') : '';
    this.setControlsSuppressed(true);
  }

  applyTrade(state: ServerTradeMessage): void {
    if (!this.tradeActions) {
      this.tradeState = state;
      return;
    }
    this.openTrade(state, this.tradeActions);
  }

  closeTrade(options?: OverlayCloseOptions): void {
    if (!this.tradeState) return;
    this.tradeState = undefined;
    this.releaseOverlay(options);
  }

  openHologramEditor(hologram: NetworkHologram, actions: HologramEditorActions): void {
    this.closeHologramEditor();
    let lines = hologram.lines.slice();
    let font: HologramFont = hologram.font;
    let size = hologram.size;
    let style: HologramTextStyle = hologram.style;
    let kind: HologramKind = hologram.kind;
    let timerDuration = hologram.timerDuration;
    let backgroundEnabled = hologram.backgroundEnabled;
    let backgroundWidth = hologram.backgroundWidth;
    let backgroundHeight = hologram.backgroundHeight;
    let billboard = hologram.billboard;
    let previewStartedAt = hologram.kind === 'timer' && hologram.timerStartedAt > 0
      ? hologram.timerStartedAt
      : Date.now();
    this.hologramEditor = document.createElement('div');
    this.hologramEditor.className = 'modal-backdrop hologram-editor-backdrop';
    this.hologramEditor.innerHTML = `
      <form class="menu-card hologram-editor" autocomplete="off">
        <header class="menu-heading"><div><span class="eyebrow">Anarchy</span><h1>Редактор голограммы</h1></div></header>
        <label class="hologram-editor-field"><span>Тип голограммы</span>
          <select data-holo="kind">
            ${HOLOGRAM_KINDS.map((id) => `<option value="${id}"${id === kind ? ' selected' : ''}>${HOLOGRAM_KIND_LABELS[id]}</option>`).join('')}
          </select>
        </label>
        <label class="hologram-editor-field" data-holo="text-wrap"><span>Текст</span>
          <textarea data-holo="text" rows="4" spellcheck="false">${this.escape(hologramTextFromLines(lines))}</textarea>
        </label>
        <label class="hologram-editor-field" data-holo="timer-wrap"><span>Время таймера</span>
          <div class="hologram-timer-row">
            <input data-holo="timer" type="number" min="${HOLOGRAM_TIMER_DURATION_MIN}" max="${HOLOGRAM_TIMER_DURATION_MAX}" step="1" value="${timerDuration}" />
            <span>секунд</span>
          </div>
        </label>
        <div class="hologram-editor-field">
          <span>Размер</span>
          <div class="hologram-size-row">
            <button type="button" class="game-button" data-holo="size-down" aria-label="Уменьшить">−</button>
            <output data-holo="size-value">${size.toFixed(1)}</output>
            <button type="button" class="game-button" data-holo="size-up" aria-label="Увеличить">+</button>
            <input data-holo="size" type="range" min="${HOLOGRAM_SIZE_MIN}" max="${HOLOGRAM_SIZE_MAX}" step="${HOLOGRAM_SIZE_STEP}" value="${size}" />
          </div>
        </div>
        <div class="hologram-editor-field">
          <span>Стиль</span>
          <div class="hologram-style-row">
            <button type="button" class="game-button" data-holo-style="normal">Обычный</button>
            <button type="button" class="game-button" data-holo-style="bold">Жирный</button>
            <button type="button" class="game-button" data-holo-style="italic">Курсив</button>
            <button type="button" class="game-button" data-holo-style="bold-italic">Жирный курсив</button>
          </div>
        </div>
        <label class="hologram-editor-field"><span>Шрифт</span>
          <select data-holo="font">
            ${HOLOGRAM_FONTS.map((id) => `<option value="${id}"${id === font ? ' selected' : ''}>${HOLOGRAM_FONT_LABELS[id]}</option>`).join('')}
          </select>
        </label>
        <label class="hologram-editor-check"><input data-holo="bg" type="checkbox"${backgroundEnabled ? ' checked' : ''} /> Фон</label>
        <div class="hologram-editor-field">
          <span>Размер фона</span>
          <div class="hologram-bg-row">
            <label>Ширина <output data-holo="bgw-value">${backgroundWidth.toFixed(2)}</output>
              <input data-holo="bgw" type="range" min="${HOLOGRAM_BG_WIDTH_MIN}" max="${HOLOGRAM_BG_WIDTH_MAX}" step="${HOLOGRAM_BG_SIZE_STEP}" value="${backgroundWidth}" />
            </label>
            <label>Высота <output data-holo="bgh-value">${backgroundHeight.toFixed(2)}</output>
              <input data-holo="bgh" type="range" min="${HOLOGRAM_BG_HEIGHT_MIN}" max="${HOLOGRAM_BG_HEIGHT_MAX}" step="${HOLOGRAM_BG_SIZE_STEP}" value="${backgroundHeight}" />
            </label>
          </div>
        </div>
        <fieldset class="hologram-editor-field hologram-orient">
          <legend>Ориентация</legend>
          <label><input data-holo="billboard" type="radio" name="holo-orient"${billboard ? ' checked' : ''} /> Следовать за игроком</label>
          <label><input data-holo="fixed" type="radio" name="holo-orient"${billboard ? '' : ' checked'} /> Закреплена</label>
        </fieldset>
        <div class="hologram-editor-field">
          <span>Предпросмотр</span>
          <div class="hologram-editor-preview-stage" data-holo="stage">
            <div class="hologram-editor-preview-bg" data-holo="preview-bg"></div>
            <div class="hologram-editor-preview-text" data-holo="preview"></div>
          </div>
        </div>
        <footer class="menu-footer">
          <button type="button" class="game-button ghost" data-holo="cancel">Отмена</button>
          <button type="submit" class="game-button primary" data-holo="save">Сохранить</button>
        </footer>
      </form>`;
    const root = this.hologramEditor;
    const text = root.querySelector<HTMLTextAreaElement>('[data-holo="text"]')!;
    const textWrap = root.querySelector<HTMLElement>('[data-holo="text-wrap"]')!;
    const timerWrap = root.querySelector<HTMLElement>('[data-holo="timer-wrap"]')!;
    const timerInput = root.querySelector<HTMLInputElement>('[data-holo="timer"]')!;
    const sizeInput = root.querySelector<HTMLInputElement>('[data-holo="size"]')!;
    const sizeValue = root.querySelector<HTMLElement>('[data-holo="size-value"]')!;
    const fontSelect = root.querySelector<HTMLSelectElement>('[data-holo="font"]')!;
    const kindSelect = root.querySelector<HTMLSelectElement>('[data-holo="kind"]')!;
    const bgInput = root.querySelector<HTMLInputElement>('[data-holo="bg"]')!;
    const bgwInput = root.querySelector<HTMLInputElement>('[data-holo="bgw"]')!;
    const bghInput = root.querySelector<HTMLInputElement>('[data-holo="bgh"]')!;
    const bgwValue = root.querySelector<HTMLElement>('[data-holo="bgw-value"]')!;
    const bghValue = root.querySelector<HTMLElement>('[data-holo="bgh-value"]')!;
    const billboardInput = root.querySelector<HTMLInputElement>('[data-holo="billboard"]')!;
    const fixedInput = root.querySelector<HTMLInputElement>('[data-holo="fixed"]')!;
    const preview = root.querySelector<HTMLElement>('[data-holo="preview"]')!;
    const previewBg = root.querySelector<HTMLElement>('[data-holo="preview-bg"]')!;
    const stage = root.querySelector<HTMLElement>('[data-holo="stage"]')!;
    const nowMs = (): number => actions.nowMs?.() ?? Date.now();
    const refresh = (): void => {
      sizeValue.textContent = size.toFixed(1);
      sizeInput.value = String(size);
      bgwValue.textContent = backgroundWidth.toFixed(2);
      bghValue.textContent = backgroundHeight.toFixed(2);
      bgwInput.value = String(backgroundWidth);
      bghInput.value = String(backgroundHeight);
      timerInput.value = String(timerDuration);
      kindSelect.value = kind;
      bgInput.checked = backgroundEnabled;
      billboardInput.checked = billboard;
      fixedInput.checked = !billboard;
      textWrap.hidden = kind === 'timer';
      timerWrap.hidden = kind !== 'timer';
      const flags = hologramStyleFlags(style);
      const display = hologramDisplayLines({
        kind,
        lines,
        timerDuration,
        timerStartedAt: previewStartedAt,
      }, nowMs());
      preview.textContent = hologramTextFromLines(display) || ' ';
      preview.style.fontFamily = HOLOGRAM_FONT_CSS[font];
      preview.style.fontWeight = flags.bold ? '700' : '400';
      preview.style.fontStyle = flags.italic ? 'italic' : 'normal';
      preview.style.fontSize = `${18 * size}px`;
      previewBg.hidden = !backgroundEnabled;
      previewBg.style.width = `${backgroundWidth * 48}px`;
      previewBg.style.height = `${backgroundHeight * 48}px`;
      stage.classList.toggle('is-fixed', !billboard);
      for (const button of root.querySelectorAll<HTMLElement>('[data-holo-style]')) {
        button.classList.toggle('primary', button.dataset.holoStyle === style);
      }
    };
    const setSize = (value: number): void => {
      size = clampHologramSize(value);
      refresh();
    };
    const setBackgroundWidth = (value: number): void => {
      backgroundWidth = clampHologramBackgroundWidth(value);
      refresh();
    };
    const setBackgroundHeight = (value: number): void => {
      backgroundHeight = clampHologramBackgroundHeight(value);
      refresh();
    };
    text.addEventListener('input', () => {
      lines = linesFromHologramText(text.value);
      refresh();
    });
    text.addEventListener('pointerdown', (event) => event.stopPropagation());
    text.addEventListener('keydown', (event) => event.stopPropagation());
    timerInput.addEventListener('pointerdown', (event) => event.stopPropagation());
    timerInput.addEventListener('keydown', (event) => event.stopPropagation());
    timerInput.addEventListener('input', () => {
      timerDuration = clampHologramTimerDuration(Number(timerInput.value));
      previewStartedAt = Date.now();
      refresh();
    });
    sizeInput.addEventListener('input', () => setSize(Number(sizeInput.value)));
    root.querySelector('[data-holo="size-down"]')?.addEventListener('click', () => setSize(size - HOLOGRAM_SIZE_STEP));
    root.querySelector('[data-holo="size-up"]')?.addEventListener('click', () => setSize(size + HOLOGRAM_SIZE_STEP));
    bgwInput.addEventListener('input', () => setBackgroundWidth(Number(bgwInput.value)));
    bghInput.addEventListener('input', () => setBackgroundHeight(Number(bghInput.value)));
    bgInput.addEventListener('change', () => {
      backgroundEnabled = bgInput.checked;
      refresh();
    });
    billboardInput.addEventListener('change', () => {
      if (!billboardInput.checked) return;
      billboard = true;
      refresh();
    });
    fixedInput.addEventListener('change', () => {
      if (!fixedInput.checked) return;
      billboard = false;
      refresh();
    });
    kindSelect.addEventListener('change', () => {
      kind = kindSelect.value as HologramKind;
      if (kind === 'timer') previewStartedAt = Date.now();
      refresh();
    });
    fontSelect.addEventListener('change', () => {
      font = fontSelect.value as HologramFont;
      refresh();
    });
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-holo-style]')) {
      button.addEventListener('click', () => {
        style = (button.dataset.holoStyle as HologramTextStyle) ?? 'normal';
        refresh();
      });
    }
    root.querySelector('[data-holo="cancel"]')?.addEventListener('click', () => actions.cancel());
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      actions.cancel();
    });
    root.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      actions.save({
        name: hologram.name,
        lines,
        font,
        size,
        style,
        kind,
        timerDuration,
        backgroundEnabled,
        backgroundWidth,
        backgroundHeight,
        billboard,
      });
    });
    root.addEventListener('click', (event) => {
      if (event.target === root) actions.cancel();
    });
    refresh();
    this.hologramPreviewTimer = window.setInterval(refresh, 250);
    this.root.append(root);
    this.setControlsSuppressed(true);
    window.setTimeout(() => {
      if (kind === 'timer') timerInput.focus();
      else text.focus();
    }, 0);
  }

  closeHologramEditor(): void {
    if (this.hologramPreviewTimer !== undefined) {
      window.clearInterval(this.hologramPreviewTimer);
      this.hologramPreviewTimer = undefined;
    }
    this.hologramEditor?.remove();
    this.hologramEditor = undefined;
    if (!this.modal && !this.chatOpen) this.setControlsSuppressed(false);
  }

  openContainerKind(): InventoryContext['kind'] | undefined {
    return this.inventoryContext?.kind;
  }

  /** Re-paint an already open container from live world/inventory state (furnace progress). */
  refreshOpenInventory(): void {
    if (!this.inventoryContext) return;
    if (this.craftMenuOpen && this.craftInventoryRevision === this.inventoryContext.inventory.revision) return;
    this.renderInventory();
  }

  private renderInventory(): void {
    const context = this.inventoryContext;
    if (!context) return;
    if (this.craftMenuOpen) {
      this.renderCraftMenu(context);
      return;
    }
    if (showsCreativeCatalog(context.kind, context.mode)) {
      this.renderCreativeInventory(context);
      return;
    }
    this.renderContainerScreen(context);
  }

  private openCraftMenu(): void {
    const context = this.inventoryContext;
    if (!context || context.kind !== 'inventory' || context.mode === 'creative') return;
    this.craftMenuOpen = true;
    if (!this.craftSelectedId) {
      this.craftSelectedId = craftCatalogEntries(context.inventory)[0]?.itemId ?? '';
    }
    this.renderInventory();
  }

  closeCraftMenu(): void {
    if (!this.craftMenuOpen) return;
    if (this.inventoryContext?.kind === 'crafting-table') {
      this.inventoryContext.onClose();
      return;
    }
    this.craftMenuOpen = false;
    this.renderInventory();
  }

  private selectedCraftVariants() {
    return CRAFTING_RECIPES.filter((entry) => entry.output.item === this.craftSelectedId);
  }

  private handleCraftOnce(): void {
    const context = this.inventoryContext;
    if (!context) return;
    const recipe = this.selectedCraftVariants()[this.craftVariant];
    if (!recipe) return;
    const check = canCraftOnce(context.inventory, recipe.id);
    if (check === 'full') {
      this.toast(CRAFT_INVENTORY_FULL_MESSAGE);
      return;
    }
    if (check !== true) return;
    if (context.submitAction) {
      context.submitAction(this.stampInventorySubmission({ type: 'inventory_action', action: 'craft_recipe', recipeId: recipe.id }));
      return;
    }
    const result = craftOnceByRecipeId(context.inventory, recipe.id);
    if (!result.ok) {
      if (result.reason === 'full') this.toast(CRAFT_INVENTORY_FULL_MESSAGE);
      return;
    }
    context.onChanged();
    this.renderInventory();
  }

  private renderCraftMenu(context: InventoryContext): void {
    this.craftInventoryRevision = context.inventory.revision;
    if (!this.craftSelectedId) this.craftSelectedId = craftCatalogEntries(context.inventory)[0]?.itemId ?? '';
    const list = this.craftListHtml(context);
    const detail = this.craftDetailHtml(context);
    const existing = this.modal?.querySelector('[data-craft-screen]');
    if (existing) {
      const search = this.modal?.querySelector<HTMLInputElement>('[data-craft-search]');
      if (search && !keepCraftSearchDraft(document.activeElement, search)) search.value = this.craftSearch;
      const listHost = this.modal?.querySelector('[data-craft-list]');
      const detailHost = this.modal?.querySelector('[data-craft-detail]');
      if (listHost instanceof HTMLElement) {
        const scrollTop = listHost.scrollTop;
        patchItemGrid(listHost, list);
        listHost.scrollTop = scrollTop;
      }
      if (detailHost) patchItemGrid(detailHost, detail);
      return;
    }
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    this.resetOverlayModal();
    const stage = containerStageSize('craft', false);
    const presented = this.presentWindow(stage.width, stage.height);
    this.modal!.innerHTML = `
      <div class="mc-stage" style="${overlayStageStyle(presented.scale, presented.logicalWidth)}">
        <div class="mc-panel mc-craft-panel" data-container-kind="${context.kind}" data-craft-screen>
          <div class="mc-label">${CONTAINER_STRINGS.crafting}</div>
          <div class="mc-craft-layout">
            <div class="mc-craft-left">
              <input data-craft-search type="search" placeholder="${CONTAINER_STRINGS.search}" value="${this.escape(this.craftSearch)}" />
              <div class="mc-craft-list mc-grid mc-grid-6" data-craft-list>${list}</div>
            </div>
            <div class="mc-craft-detail" data-craft-detail>${detail}</div>
          </div>
        </div>
        ${this.inventorySideRailHtml()}
        <div class="mc-item-tooltip"></div>
      </div>`;
    this.bindContainerChrome(context);
    this.bindCraftSearch();
    this.finishInventoryChrome();
  }

  private bindCraftSearch(): void {
    const search = this.modal?.querySelector<HTMLInputElement>('[data-craft-search]');
    search?.addEventListener('input', () => {
      this.craftSearch = search.value;
      const context = this.inventoryContext;
      if (!context) return;
      const listHost = this.modal?.querySelector('[data-craft-list]');
      if (listHost) patchItemGrid(listHost, this.craftListHtml(context));
    });
    search?.addEventListener('pointerdown', (event) => event.stopPropagation());
    search?.addEventListener('keydown', (event) => event.stopPropagation());
    search?.addEventListener('keyup', (event) => event.stopPropagation());
    this.modal?.querySelector('[data-craft-list]')?.addEventListener('wheel', (event) => {
      event.stopPropagation();
    }, { passive: true });
  }

  private craftListHtml(context: InventoryContext): string {
    return craftCatalogEntries(context.inventory, this.craftSearch).map((entry) => {
      const available = entry.craftable ? ' mc-craft-available' : '';
      const selected = entry.itemId === this.craftSelectedId ? ' selected' : '';
      return `<button type="button" class="slot mc-slot${available}${selected}" data-craft-item="${this.escape(entry.itemId)}"${this.itemHoverAttrs(entry.itemId, entry.name)}><img src="${this.itemIcon(entry.itemId)}" alt="" /></button>`;
    }).join('');
  }

  private craftDetailHtml(context: InventoryContext): string {
    const itemId = this.craftSelectedId;
    if (!itemId) {
      return `<div class="mc-craft-empty">${this.escape(CRAFT_UNCRAFTABLE_HINT)}</div>`;
    }
    const definition = getItemDefinition(itemId);
    const variants = this.selectedCraftVariants();
    const recipe = variants[this.craftVariant];
    const count = recipe && recipe.output.count > 1 ? `<span class="mc-craft-count">×${recipe.output.count}</span>` : '';
    const icon = `<div class="mc-craft-result"><img src="${this.itemIcon(itemId)}" alt="" />${count}</div>`;
    const title = `<div class="mc-craft-name">${this.escape(definition.name)}</div>`;
    if (!recipe) {
      return `${icon}${title}<p class="mc-craft-uncraftable">${this.escape(CRAFT_UNCRAFTABLE_HINT)}</p>`
        + `<small class="mc-craft-source">${this.escape(itemSourceHint(itemId))}</small>`;
    }
    const check = canCraftOnce(context.inventory, recipe.id);
    const disabled = check !== true ? ' disabled' : '';
    const lines = craftIngredientLines(recipe, context.inventory).map((line) => (
      `<div class="mc-craft-need${line.enough ? '' : ' missing'}">`
      + `<span>${this.escape(line.name)}</span>`
      + `<span>${line.have}/${line.need}</span>`
      + `</div>`
    )).join('');
    const flight = variants.length > 1
      ? `<button type="button" class="mc-craft-do" data-craft-variant>Полёт ${this.craftVariant + 1} / ${variants.length} ↻</button>`
      : '';
    return `${icon}${title}${flight}`
      + `<button type="button" class="mc-craft-do"${disabled} data-craft-once>${CRAFT_BUTTON_LABEL}</button>`
      + `<div class="mc-craft-needs">${lines}</div>`;
  }

  private renderCreativeInventory(context: InventoryContext): void {
    const hotbar = this.playerHotbarHtml(context);
    const inventory = this.creativePlayerInventoryHtml(context);
    const cursor = this.carriedCursorHtml();
    if (inventoryPaintMode(this.modal !== undefined) === 'patch-dynamic'
      && this.modal
      && patchCreativeDynamic(this.modal, { hotbar, inventory, cursor, tab: this.creativeTab })) {
      this.syncCreativeTabs();
      this.finishInventoryChrome();
      return;
    }
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    this.resetOverlayModal();
    const stage = containerStageSize('creative', false);
    const presented = this.presentWindow(stage.width, stage.height);
    const catalog = creativeCatalogItems();
    const catalogHidden = this.creativeTab !== 'catalog';
    const inventoryHidden = this.creativeTab !== 'inventory';
    this.modal!.innerHTML = `
      <div class="mc-stage" style="${overlayStageStyle(presented.scale, presented.logicalWidth)}">
        <div class="mc-panel mc-creative" data-container-kind="inventory" data-creative-current="${this.creativeTab}">
          <div class="mc-creative-tabs" role="tablist" aria-label="Разделы творческого инвентаря">
            <button type="button" role="tab" aria-selected="${this.creativeTab === 'catalog'}" data-creative-tab="catalog" class="${this.creativeTab === 'catalog' ? 'active' : ''}">${CONTAINER_STRINGS.catalog}</button>
            <button type="button" role="tab" aria-selected="${this.creativeTab === 'inventory'}" data-creative-tab="inventory" class="${this.creativeTab === 'inventory' ? 'active' : ''}">${CONTAINER_STRINGS.inventory}</button>
          </div>
          <div data-creative-catalog-panel class="${catalogHidden ? 'hidden' : ''}" ${catalogHidden ? 'hidden' : ''}>
            <div class="mc-creative-catalog" data-creative-catalog>${catalog.map((item, index) => this.slotHtml(createItemStack(item.id, 1), `creative-${index}`)).join('')}</div>
          </div>
          <div data-creative-inventory-panel class="${inventoryHidden ? 'hidden' : ''}" ${inventoryHidden ? 'hidden' : ''}>
            <div data-creative-inventory>${inventory}</div>
          </div>
          <div data-player-hotbar class="mc-creative-hotbar">${hotbar}</div>
        </div>
        ${this.inventorySideRailHtml()}
        <div class="mc-item-tooltip" style="pointer-events:none"></div>
      </div>
      <div id="cursor-stack" style="pointer-events:none">${cursor}</div>`;
    this.bindContainerChrome(context);
    this.finishInventoryChrome();
  }

  private syncCreativeTabs(): void {
    if (!this.modal) return;
    const panel = this.modal.querySelector<HTMLElement>('.mc-creative');
    if (panel) panel.dataset.creativeCurrent = this.creativeTab;
    for (const button of this.modal.querySelectorAll<HTMLElement>('[data-creative-tab]')) {
      const active = button.dataset.creativeTab === this.creativeTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    }
  }

  private renderContainerScreen(context: InventoryContext): void {
    const stage = containerStageSize(context.kind, false);
    const presented = this.presentWindow(stage.width, stage.height);
    const body = this.containerBodyHtml(context);
    const player = this.playerInventoryHtml(context, context.kind !== 'inventory');
    const cursor = this.carriedCursorHtml();
    if (this.modal?.classList.contains('mc-backdrop')
      && patchContainerDynamic(this.modal, { body, player, cursor })) {
      this.applyContainerScale(presented.scale, presented.logicalWidth);
      this.finishInventoryChrome();
      return;
    }
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    this.resetOverlayModal();
    this.modal!.innerHTML = `
      <div class="mc-stage" style="${overlayStageStyle(presented.scale, presented.logicalWidth)}">
        <div class="mc-panel" data-container-kind="${context.kind}">
          <div data-container-body>${body}</div>
          <div data-player-inventory>${player}</div>
        </div>
        ${this.inventorySideRailHtml()}
        <div class="mc-item-tooltip" style="pointer-events:none"></div>
      </div>
      <div id="cursor-stack" style="pointer-events:none">${cursor}</div>`;
    this.bindContainerChrome(context);
    this.finishInventoryChrome();
  }

  /** Scale and the logical width that must be written together so slots stay on screen. */
  private presentWindow(authoredWidth: number, authoredHeight: number, field = readLiveInterfaceField()): { scale: number; logicalWidth: number } {
    const logicalWidth = field.touchWindows ? touchPanelLogicalWidth(authoredWidth, field.fieldWidth) : authoredWidth;
    const fitted = field.touchWindows
      ? touchContainerUiScale(field.fieldWidth, field.fieldHeight, logicalWidth, authoredHeight)
      : containerUiScaleWithClose(field.fieldWidth, field.fieldHeight, logicalWidth, authoredHeight);
    return { scale: fitted * field.cssComp, logicalWidth };
  }

  private presentMenu(screen: string, authoredHeight: number, field = readLiveInterfaceField()): { scale: number; logicalWidth: number } {
    const authoredWidth = menuLogicalWidth(screen, field.fieldWidth);
    // Only the root tile grid follows the effective controls, not the physical pointer.
    const compact = screen === 'root' ? this.touchControls && field.fieldWidth > field.fieldHeight : field.touchWindows;
    const fitted = compact
      ? touchMenuUiScale(field.fieldWidth, field.fieldHeight, authoredWidth, authoredHeight)
      : menuUiScale(field.fieldWidth, field.fieldHeight, authoredWidth, authoredHeight);
    return { scale: fitted * field.cssComp, logicalWidth: authoredWidth };
  }

  private rememberCursorPointer(event: { clientX: number; clientY: number; pointerType: string }): void {
    this.cursorPointer = { x: event.clientX, y: event.clientY, pointerType: event.pointerType };
  }

  /** Places the carried stack on the active drag or the last valid anchor. */
  private syncCursorStackElement(): void {
    const cursor = this.modal?.querySelector<HTMLElement>('#cursor-stack');
    const pointer = this.carriedPointer();
    if (!cursor || !pointer) return;
    const position = cursorStackClientPosition(pointer.x, pointer.y, pointer.pointerType);
    cursor.style.left = `${position.left}px`;
    cursor.style.top = `${position.top}px`;
  }

  private carriedPointer(): { x: number; y: number; pointerType: string } | null {
    if (this.pointerGesture?.phase === 'drag') {
      return {
        x: this.pointerGesture.x,
        y: this.pointerGesture.y,
        pointerType: this.pointerGesture.pointerClass === 'coarse' ? 'touch' : 'mouse',
      };
    }
    if (this.touchControls) return this.cursorAnchor;
    return this.cursorPointer ?? this.cursorAnchor;
  }

  private carriedCursorHtml(): string {
    const shown = this.dragPreview ?? this.cursorStack;
    return shown ? this.slotHtml(shown, 'cursor') : '';
  }

  private applyContainerScale(scale: number, logicalWidth: number): void {
    const stage = this.modal?.querySelector<HTMLElement>('.mc-stage');
    if (!stage) return;
    stage.style.setProperty('--mc-ui-scale', String(scale));
    stage.style.setProperty('--mc-logical-width', String(logicalWidth));
  }

  private bindContainerChrome(context: InventoryContext): void {
    this.itemTooltip?.dispose();
    this.itemTooltip = attachItemTooltip(this.modal!, {
      cursorStackPresent: () => this.cursorStack !== null || this.dragPreview !== null,
      suspended: () => this.pointerGesture !== null || this.amountDialog !== null,
    });
    this.modal!.querySelector('[data-ui="close"]')?.addEventListener('click', () => {
      if (this.craftMenuOpen) this.closeCraftMenu();
      else context.onClose();
    });
    this.modal!.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (!button || button.disabled || this.amountDialog) return;
      if (button.hasAttribute('data-craft-menu')) this.openCraftMenu();
      else if (button.dataset.craftItem) {
        this.craftSelectedId = button.dataset.craftItem;
        this.craftVariant = 0;
        this.renderInventory();
      } else if (button.hasAttribute('data-craft-variant')) {
        const variants = this.selectedCraftVariants();
        this.craftVariant = (this.craftVariant + 1) % variants.length;
        this.renderInventory();
      } else if (button.hasAttribute('data-craft-once')) this.handleCraftOnce();
    });
    this.modal!.addEventListener('pointerover', (event) => {
      const key = (event.target as Element | null)?.closest?.('[data-slot]')?.getAttribute('data-slot');
      if (key && key !== 'cursor') this.hoveredSlotKey = key;
    });
    this.modal!.addEventListener('pointerout', (event) => {
      const from = (event.target as Element | null)?.closest?.('[data-slot]');
      const related = event.relatedTarget;
      const to = related instanceof Element ? related.closest('[data-slot]') : null;
      if (from && !to) this.hoveredSlotKey = null;
    });
    this.modal!.querySelector('[data-creative-catalog]')?.addEventListener('scroll', () => this.noteCatalogScroll(), { passive: true });
    this.modal!.addEventListener('pointerdown', (event) => this.onInventoryPointerDown(event, context));
    this.modal!.addEventListener('pointermove', (event) => this.onInventoryPointerMove(event));
    this.modal!.addEventListener('pointerup', (event) => this.onInventoryPointerUp(event));
    this.modal!.addEventListener('pointercancel', () => this.cancelInventoryGesture());
    this.modal!.addEventListener('lostpointercapture', () => {
      if (this.ignoreLostCapture) return;
      if (this.pointerGesture) this.cancelInventoryGesture();
    });
    this.modal!.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private containerBodyHtml(context: InventoryContext): string {
    if (isChestWindowKind(context.kind)) {
      const slots = context.chest?.slots ?? Array.from({ length: 27 }, () => null);
      const label = context.containerTitle
        ?? (context.kind === 'portal-chest' ? CONTAINER_STRINGS.portalChest
          : context.kind === 'invsee' ? 'Инвентарь'
            : context.kind === 'invsee-op' ? 'Инвентарь (изменение)'
              : CONTAINER_STRINGS.chest);
      return `<div class="mc-label">${label}</div>
        <div class="mc-grid mc-grid-9">${slots.map((slot, index) => this.slotHtml(slot, `container-${index}`)).join('')}</div>`;
    }
    if (context.kind === 'furnace') return this.furnaceHtml(context.furnace!);
    if (context.kind === 'enchanting-table') return this.enchantingHtml(context);
    return `<div class="mc-label">${CONTAINER_STRINGS.inventory}</div>
      <div class="mc-craft-row">
        ${this.equipmentColumnHtml(context)}
        <button type="button" class="mc-craft-open" data-craft-menu>
          <img src="${this.itemIcon('crafting_table')}" alt="" />
          <span>${CONTAINER_STRINGS.craft}</span>
        </button>
      </div>`;
  }

  private equipmentColumnHtml(context: InventoryContext): string {
    return `<div class="mc-armor">${this.slotHtml(context.inventory.armor.head, 'armor-head')}${this.slotHtml(context.inventory.armor.chest, 'armor-chest')}${this.slotHtml(context.inventory.armor.legs, 'armor-legs')}${this.slotHtml(context.inventory.armor.feet, 'armor-feet')}${this.slotHtml(context.inventory.offhand, 'offhand')}</div>`;
  }

  private playerInventoryHtml(context: InventoryContext, labeled = false): string {
    const label = labeled ? `<div class="mc-label">${CONTAINER_STRINGS.inventory}</div>` : '';
    return `${label}${this.playerMainGridHtml(context)}${this.playerHotbarHtml(context)}`;
  }

  private playerMainGridHtml(context: InventoryContext): string {
    const mainSlots = context.inventory.slots.slice(9, 36);
    return `<div class="mc-grid mc-grid-9">${mainSlots.map((slot, index) => this.slotHtml(slot, `inventory-${index + 9}`)).join('')}</div>`;
  }

  private playerHotbarHtml(context: InventoryContext): string {
    const hotbar = context.inventory.slots.slice(0, 9);
    return `<div class="mc-grid mc-grid-9 mc-hotbar-row">${hotbar.map((slot, index) => this.slotHtml(slot, `inventory-${index}`)).join('')}</div>`;
  }

  private creativePlayerInventoryHtml(context: InventoryContext): string {
    return `<div class="mc-creative-inventory">
      <div class="mc-creative-equip">${this.equipmentColumnHtml(context)}</div>
      <div class="mc-creative-main">${this.playerMainGridHtml(context)}</div>
    </div>`;
  }

  private inventorySideRailHtml(): string {
    return `<div class="mc-container-side-rail">${this.closeButtonHtml()}`
      + `<div class="mc-mobile-drop-target" data-mobile-drop role="img" aria-label="Выбросить">`
      + `<span class="mc-mobile-drop-arrow" aria-hidden="true"></span>`
      + `<span class="mc-mobile-drop-receiver" aria-hidden="true"></span>`
      + `<span class="mc-mobile-drop-hit" data-mobile-drop-hit></span>`
      + `</div></div>`;
  }

  private finishInventoryChrome(): void {
    this.modal?.classList.toggle('is-coarse', this.touchControls);
    if (this.amountDialog) {
      const live = this.stackAt(this.amountDialog.key);
      if (!live || itemStackSignature(live) !== this.amountDialog.signature) {
        this.closeAmountDialog();
      }
    }
    this.syncCursorElementContents();
    this.syncCursorStackElement();
    this.syncDropArmed();
    this.ensureAmountDialog();
    this.positionAmountDialog();
    if (this.pointerGesture || this.amountDialog) this.itemTooltip?.hide();
  }

  private uiScale(): number {
    const stage = this.modal?.querySelector<HTMLElement>('.mc-stage');
    const raw = Number(stage?.style.getPropertyValue('--mc-ui-scale'));
    return Number.isFinite(raw) && raw > 0 ? raw : 1;
  }

  private stackAt(key: string): ItemStack | null {
    const context = this.inventoryContext;
    if (!context) return null;
    const parsed = parseSlotKey(key);
    if (parsed.kind === 'player' && parsed.playerRef !== undefined) return context.inventory.getSlot(parsed.playerRef);
    if (parsed.kind === 'craft' && parsed.index !== undefined) return this.craftSlots[parsed.index] ?? null;
    if (parsed.kind === 'container' && parsed.index !== undefined) return context.chest?.slots[parsed.index] ?? null;
    if (parsed.kind === 'furnace' && parsed.furnaceIndex !== undefined) {
      return context.furnace?.slots[parsed.furnaceIndex] ?? null;
    }
    if (parsed.kind === 'creative' && parsed.index !== undefined) {
      const item = creativeCatalogItems()[parsed.index];
      return item ? createItemStack(item.id, 1) : null;
    }
    if (parsed.kind === 'result' && context.kind === 'enchanting-table') return this.craftSlots[1] ?? null;
    return null;
  }

  private sourceClassFor(key: string): SourceClass {
    const capability = slotCapability(parseSlotKey(key));
    if (capability === 'creative') return 'creative';
    if (capability === 'virtual') return 'virtual';
    if (capability === 'invalid') return 'none';
    return this.stackAt(key) ? 'real' : 'empty';
  }

  private pointInMobileDrop(x: number, y: number): boolean {
    if (!this.touchControls) return false;
    const visual = this.modal?.querySelector<HTMLElement>('.mc-mobile-drop-target');
    if (!visual || visual.getClientRects().length === 0) return false;
    const rect = visual.getBoundingClientRect();
    return mobileDropHitContains(
      { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      x,
      y,
      this.uiScale(),
    );
  }

  private pointerZone(event: PointerEvent, coordinateHitTest: boolean): { zone: PointerZone; slotKey: string | null } {
    return resolveInventoryPointerZone({
      x: event.clientX,
      y: event.clientY,
      fallbackTarget: event.target,
      coordinateHitTest,
      amountOpen: this.amountDialog !== null,
      mobileDropContains: (x, y) => this.pointInMobileDrop(x, y),
      elementFromPoint: (x, y) => document.elementFromPoint(x, y),
      elementsFromPoint: (x, y) => (
        typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(x, y) : []
      ),
    });
  }

  private pointerSample(event: PointerEvent, coordinateHitTest: boolean): PointerSample {
    const { zone, slotKey } = this.pointerZone(event, coordinateHitTest);
    return {
      pointerId: event.pointerId,
      pointerClass: this.touchControls ? 'coarse' : 'fine',
      x: event.clientX,
      y: event.clientY,
      button: event.button === 2 ? 'right' : 'left',
      shift: event.shiftKey,
      zone,
      slotKey,
      now: performance.now(),
    };
  }

  private onInventoryPointerDown(event: PointerEvent, context: InventoryContext): void {
    const target = event.target instanceof Element ? event.target : null;
    const enchantOffer = target?.closest<HTMLElement>('[data-enchant-offer]');
    if (enchantOffer && context.kind === 'enchanting-table') {
      event.preventDefault();
      event.stopPropagation();
      if (this.craftSlots[1] || getItemEnchantment(this.craftSlots[0] ?? null)) return;
      const index = Number(enchantOffer.dataset.enchantOffer);
      this.enchantOfferIndex = Number.isInteger(index) ? index : null;
      this.renderInventory();
      return;
    }
    const enchantConfirm = target?.closest<HTMLButtonElement>('[data-enchant-confirm]');
    if (enchantConfirm && context.kind === 'enchanting-table') {
      event.preventDefault();
      event.stopPropagation();
      if (enchantConfirm.disabled || this.enchantOfferIndex === null || this.craftSlots[1]) return;
      const input = this.craftSlots[0] ?? null;
      const view = enchantPanelView({
        stack: input,
        inventory: context.inventory,
        selectedIndex: this.enchantOfferIndex,
        gamemode: context.mode,
      });
      if (!view.canConfirm || !view.selectedId) return;
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'enchant',
        enchantment: view.selectedId,
      });
      return;
    }
    if (this.amountDialog) {
      if (!target?.closest('[data-amount-dialog]')) {
        event.preventDefault();
        this.closeAmountDialog();
      }
      return;
    }
    const tab = target?.closest<HTMLElement>('[data-creative-tab]');
    if (tab?.dataset.creativeTab === 'catalog' || tab?.dataset.creativeTab === 'inventory') {
      event.preventDefault();
      this.cancelInventoryGesture();
      this.creativeTab = tab.dataset.creativeTab;
      this.itemTooltip?.hide();
      this.renderInventory();
      return;
    }
    // Leave native buttons mounted until click (including keyboard and touch activation).
    if (target?.closest('[data-craft-menu], [data-craft-screen]')) return;
    const sample = this.pointerSample(event, false);
    const catalogHost = target?.closest<HTMLElement>('[data-creative-catalog]') ?? null;
    const catalogScroll = this.touchControls && catalogHost !== null;
    if (catalogScroll && catalogHost) this.catalogScrollBase = catalogHost.scrollTop;
    if (!catalogScroll && (sample.zone === 'slot' || sample.zone === 'drop')) event.preventDefault();
    const sourceKey = sample.slotKey;
    const sourceClass = sourceKey ? this.sourceClassFor(sourceKey) : 'none';
    const stack = sourceKey ? this.stackAt(sourceKey) : null;
    const step = stepInventoryGesture(this.pointerGesture, {
      type: 'down',
      sample,
      context: {
        cursorOccupied: this.cursorStack !== null,
        sourceOccupied: sourceClass === 'real' && stack !== null,
        sourceClass,
        allowLongPress: this.touchControls && sourceKey !== null && isPlayerAmountSlot(sourceKey) && stack !== null,
        catalogScroll,
      },
    });
    this.pointerGesture = step.gesture;
    if (!step.gesture) return;
    this.gestureSignature = step.gesture.sourceKey ? itemStackSignature(this.stackAt(step.gesture.sourceKey)) : '';
    this.armLongPress();
    if (catalogScroll) return;
    try {
      this.modal?.setPointerCapture(event.pointerId);
    } catch {
      /* Pointer capture is optional. The modal listener still sees the bubble. */
    }
  }

  private onInventoryPointerMove(event: PointerEvent): void {
    if (!this.pointerGesture || event.pointerId !== this.pointerGesture.pointerId) return;
    const sample = this.pointerSample(event, true);
    const before = this.pointerGesture.phase;
    const step = stepInventoryGesture(this.pointerGesture, { type: 'move', sample });
    this.pointerGesture = step.gesture;
    for (const effect of step.effects) this.applyGestureEffect(effect, sample);
    if (before === 'pending' && step.gesture?.phase === 'scroll') this.clearLongPressTimer();
    if (before !== 'drag' && step.gesture?.phase === 'drag') {
      this.clearLongPressTimer();
      this.itemTooltip?.hide();
      if (!this.cursorStack && step.gesture.sourceClass === 'real' && step.gesture.sourceKey) {
        const live = itemStackSignature(this.stackAt(step.gesture.sourceKey));
        if (live === this.gestureSignature) this.dragPreview = cloneStack(this.stackAt(step.gesture.sourceKey));
      }
      this.syncCursorElementContents();
    }
    this.syncDropArmed();
    this.syncCursorStackElement();
  }

  private noteCatalogScroll(): void {
    this.absorbCatalogSwipe();
  }

  /** Native catalog pan owns scrollTop. This only refuses the tap after a swipe. */
  private absorbCatalogSwipe(): void {
    const gesture = this.pointerGesture;
    if (!gesture?.catalogScroll || gesture.phase === 'scroll') return;
    const catalog = this.modal?.querySelector<HTMLElement>('[data-creative-catalog]');
    const scrollDelta = (catalog?.scrollTop ?? this.catalogScrollBase) - this.catalogScrollBase;
    if (!catalogTapSuppressed({
      cancelled: false,
      verticalTravel: gesture.y - gesture.startY,
      horizontalTravel: gesture.x - gesture.startX,
      scrollDelta,
    })) return;
    this.pointerGesture = { ...gesture, phase: 'scroll' };
    this.clearLongPressTimer();
  }

  private onInventoryPointerUp(event: PointerEvent): void {
    if (!this.pointerGesture || event.pointerId !== this.pointerGesture.pointerId) return;
    this.absorbCatalogSwipe();
    const sample = this.pointerSample(event, true);
    const step = stepInventoryGesture(this.pointerGesture, { type: 'up', sample });
    this.clearLongPressTimer();
    this.ignoreLostCapture = true;
    this.pointerGesture = null;
    this.dragPreview = null;
    this.syncDropArmed();
    try {
      this.modal?.releasePointerCapture(event.pointerId);
    } catch {
      /* Capture was never taken. */
    }
    this.ignoreLostCapture = false;
    for (const effect of step.effects) this.applyGestureEffect(effect, sample);
    this.gestureSignature = '';
    this.syncCursorElementContents();
    this.syncCursorStackElement();
  }

  private armLongPress(): void {
    this.clearLongPressTimer();
    if (!this.pointerGesture?.allowLongPress) return;
    const startedAt = this.pointerGesture.startedAt;
    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = undefined;
      if (!this.pointerGesture) return;
      const step = stepInventoryGesture(this.pointerGesture, {
        type: 'tick',
        now: Math.max(performance.now(), startedAt + INVENTORY_TOUCH_LONG_PRESS_MS),
      });
      const opened = step.effects.some((effect) => effect.type === 'long-press');
      this.pointerGesture = step.gesture;
      if (opened) this.itemTooltip?.hide();
      this.syncDropArmed();
      for (const effect of step.effects) this.applyGestureEffect(effect);
    }, INVENTORY_TOUCH_LONG_PRESS_MS);
  }

  private clearLongPressTimer(): void {
    if (this.longPressTimer === undefined) return;
    window.clearTimeout(this.longPressTimer);
    this.longPressTimer = undefined;
  }

  private cancelInventoryGesture(): void {
    this.clearLongPressTimer();
    const hadGesture = this.pointerGesture !== null || this.dragPreview !== null;
    this.pointerGesture = null;
    this.gestureSignature = '';
    this.dragPreview = null;
    this.syncDropArmed();
    if (!hadGesture) return;
    this.syncCursorElementContents();
    this.syncCursorStackElement();
  }

  private applyGestureEffect(effect: GestureEffect, sample?: PointerSample): void {
    if (effect.type === 'cancel' || effect.type === 'scroll') return;
    if (effect.type === 'long-press') {
      const pointerId = this.pointerGesture?.pointerId;
      this.openAmountDialog(effect.key);
      this.pointerGesture = null;
      this.gestureSignature = '';
      this.dragPreview = null;
      this.syncDropArmed();
      if (pointerId !== undefined) {
        this.ignoreLostCapture = true;
        try {
          this.modal?.releasePointerCapture(pointerId);
        } catch {
          /* The hold already ended or capture was unavailable. */
        }
        this.ignoreLostCapture = false;
      }
      return;
    }
    if (effect.type === 'click' && sample) {
      const point = {
        x: sample.x,
        y: sample.y,
        pointerType: this.touchControls ? 'touch' : 'mouse',
      };
      if (this.touchControls) this.cursorAnchor = point;
      else this.cursorPointer = point;
      this.resolveSlotClick(effect.key, effect.button, effect.shift);
      return;
    }
    if (effect.type === 'move') {
      const live = itemStackSignature(this.stackAt(effect.sourceKey));
      if (this.gestureSignature && live !== this.gestureSignature) return;
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'move_stack',
        sourceKey: effect.sourceKey,
        targetKey: effect.targetKey,
        ...(this.gestureSignature ? { signature: this.gestureSignature } : {}),
      });
      return;
    }
    if (effect.type === 'drop-slot') {
      const live = itemStackSignature(this.stackAt(effect.key));
      if (this.gestureSignature && live !== this.gestureSignature) return;
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'drop_slot',
        key: effect.key,
        all: true,
        ...(this.gestureSignature ? { signature: this.gestureSignature } : {}),
      });
      return;
    }
    if (effect.type === 'drop-cursor') {
      this.submitInventoryAction(effect.mode === 'one'
        ? { type: 'inventory_action', action: 'drop_cursor', count: 1 }
        : { type: 'inventory_action', action: 'drop_cursor' });
      return;
    }
    if (effect.type === 'distribute') {
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'drag_distribute',
        button: effect.button,
        keys: [...effect.keys],
      });
    }
  }

  /**
   * A left click on a real occupied slot with an empty cursor picks that stack up.
   * Virtual results and creative grants are not pickups: the server mints them.
   */
  private expectsStackPickup(key: string, button: 'left' | 'right', shift: boolean): boolean {
    if (shift || button !== 'left' || this.cursorStack !== null) return false;
    const capability = slotCapability(parseSlotKey(key));
    if (capability === 'virtual' || capability === 'creative' || capability === 'invalid') return false;
    return this.stackAt(key) !== null;
  }

  private collectsFromPriorPickup(
    previous: { readonly key: string; readonly identity: string; readonly firstClickExpectedPickup: boolean },
    key: string,
  ): boolean {
    if (!previous.firstClickExpectedPickup || previous.key !== key || previous.identity === '') return false;
    const live = this.stackIdentity(this.stackAt(key));
    if (live === previous.identity) return true;
    return live === '' && this.stackIdentity(this.cursorStack) === previous.identity;
  }

  /**
   * Double-click is client intent. Online play does not apply the first click
   * locally, so the cursor can still be empty when the second click arrives.
   * `AnarchyClient.send` writes one WebSocket frame per call. The server applies
   * `inventory_action` messages in that order: the pickup click, then `collect_matching`.
   */
  private resolveSlotClick(key: string, button: 'left' | 'right', shift: boolean): void {
    const now = performance.now();
    const identity = this.stackIdentity(this.stackAt(key));
    const previous = this.lastSlotClick;
    const sameLeft = previous !== null
      && previous.key === key
      && previous.button === 'left'
      && button === 'left'
      && now - previous.at <= INVENTORY_DOUBLE_CLICK_MS;
    this.lastSlotClick = {
      key,
      button,
      shift,
      at: now,
      identity,
      firstClickExpectedPickup: this.expectsStackPickup(key, button, shift),
    };
    if (sameLeft && shift && previous.shift && previous.identity) {
      const capability = slotCapability(parseSlotKey(key));
      if (capability === 'mutable' || capability === 'output') {
        const match = this.matchingQuickMoveKey(key, previous.identity);
        if (match) {
          this.submitInventoryAction({
            type: 'inventory_action',
            action: 'quick_move_matching',
            key: match,
            signature: previous.identity,
          });
          return;
        }
      }
    }
    if (sameLeft && !shift && !previous.shift && this.collectsFromPriorPickup(previous, key)) {
      this.submitInventoryAction({ type: 'inventory_action', action: 'collect_matching' });
      return;
    }
    this.submitInventoryAction({ type: 'inventory_action', action: 'click', key, button, shift });
  }

  private stackIdentity(stack: ItemStack | null): string {
    return itemMergeIdentity(stack);
  }

  private sameSideKeys(key: string): readonly string[] {
    const context = this.inventoryContext;
    if (!context) return [];
    return quickMoveMatchingSourceKeys({
      inventory: context.inventory,
      cursor: this.cursorStack,
      craftSlots: this.craftSlots,
      window: { kind: context.kind },
      gamemode: context.mode,
      chest: context.chest,
      furnace: context.furnace,
    }, key);
  }

  private matchingQuickMoveKey(clicked: string, identity: string): string | null {
    if (!identity) return null;
    const ordered = [clicked, ...this.sameSideKeys(clicked).filter((key) => key !== clicked)];
    for (const key of ordered) {
      if (this.stackIdentity(this.stackAt(key)) === identity) return key;
    }
    return null;
  }

  noteInventoryRevisions(inventoryRevision: number, containerRevision?: number): void {
    this.knownInventoryRevision = inventoryRevision;
    this.knownContainerRevision = containerRevision;
    if (!this.inventoryContext) return;
    this.inventoryContext.inventoryRevision = inventoryRevision;
    this.inventoryContext.containerRevision = containerRevision;
  }

  /**
   * Sole owner of inventory-intent stamps. The open window decides whether a
   * container revision belongs on the message. A remembered chest revision
   * must not ride along on inventory or crafting-table actions.
   */
  stampInventorySubmission(message: ClientInventoryActionMessage): ClientInventoryActionMessage {
    const context = this.inventoryContext;
    const inventory = context?.inventoryRevision ?? this.knownInventoryRevision;
    const container = context && isRevisionedContainerKind(context.kind)
      ? (context.containerRevision ?? this.knownContainerRevision ?? 0)
      : undefined;
    return stampInventoryIntent(message, { inventory, container });
  }

  private submitInventoryAction(message: ClientInventoryActionMessage): void {
    const context = this.inventoryContext;
    if (!context || this.amountDialog) return;
    if (context.submitAction) {
      context.submitAction(this.stampInventorySubmission(message));
      this.dragPreview = null;
      this.syncCursorElementContents();
      this.syncCursorStackElement();
      return;
    }
    const state: InventoryUiState = {
      inventory: context.inventory,
      cursor: this.cursorStack,
      craftSlots: this.craftSlots,
      window: { kind: context.kind },
      gamemode: context.mode,
      chest: context.chest,
      furnace: context.furnace,
    };
    const result = applyInventoryUiAction(state, message);
    this.cursorStack = state.cursor;
    this.craftSlots = state.craftSlots;
    for (const stack of result.dropped) context.onDrop(stack);
    if (!result.ok && result.reason === 'no-slot') this.toast('Нет свободной ячейки.');
    context.onChanged();
    this.renderInventory();
    this.syncCursorStackElement();
  }

  private syncCursorElementContents(): void {
    const cursor = this.modal?.querySelector('#cursor-stack');
    if (!cursor) return;
    const html = this.carriedCursorHtml();
    if (cursor.innerHTML !== html) cursor.innerHTML = html;
  }

  private syncDropArmed(): void {
    const target = this.modal?.querySelector('.mc-mobile-drop-target');
    target?.classList.toggle('is-armed', this.pointerGesture?.armedDrop === true);
  }

  private openAmountDialog(key: string): void {
    const context = this.inventoryContext;
    if (!context || !isPlayerAmountSlot(key)) return;
    const stack = this.stackAt(key);
    if (!stack) return;
    const signature = itemStackSignature(stack);
    if (this.gestureSignature && signature !== this.gestureSignature) return;
    const parsed = parseSlotKey(key);
    const hasEmpty = parsed.playerRef !== undefined
      && splitDestinationIndex(context.inventory, parsed.playerRef) !== undefined;
    if (!hasEmpty) this.toast('Нет свободной ячейки.');
    this.amountDialog = {
      key,
      count: stack.count,
      selected: initialStackAmount(stack.count),
      signature,
      name: getItemDefinition(stack.itemId).name,
      itemId: stack.itemId,
    };
    this.itemTooltip?.hide();
    this.modal?.classList.add('is-amount-open');
    this.ensureAmountDialog();
    this.positionAmountDialog();
  }

  private closeAmountDialog(): void {
    this.amountDialog = null;
    this.modal?.querySelector('[data-amount-scrim]')?.remove();
    this.modal?.querySelector('[data-amount-dialog]')?.remove();
    this.modal?.classList.remove('is-amount-open');
  }

  private ensureAmountDialog(): void {
    const dialogState = this.amountDialog;
    const modal = this.modal;
    if (!dialogState || !modal) return;
    let dialog = modal.querySelector<HTMLElement>('[data-amount-dialog]');
    if (!dialog) {
      const scrim = document.createElement('div');
      scrim.className = 'mc-stack-amount-scrim';
      scrim.dataset.amountScrim = '1';
      dialog = document.createElement('div');
      dialog.className = 'mc-stack-amount-dialog';
      dialog.dataset.amountDialog = '1';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-label', 'Количество');
      dialog.innerHTML = `<div class="mc-stack-amount-title">Количество</div>`
        + `<div class="mc-stack-amount-item">`
        + `<img alt="" draggable="false" />`
        + `<div class="mc-stack-amount-copy">`
        + `<div class="mc-stack-amount-name"></div>`
        + `<div class="mc-stack-amount-value" data-amount-value></div>`
        + `</div></div>`
        + `<input class="mc-stack-amount-slider" data-amount-slider type="range" min="1" step="1" />`
        + `<div class="mc-stack-amount-actions">`
        + `<button type="button" class="mc-stack-amount-drop" data-amount-drop>ВЫКИНУТЬ</button>`
        + `<button type="button" class="mc-stack-amount-split" data-amount-split>РАЗДЕЛИТЬ</button>`
        + `</div>`;
      modal.append(scrim, dialog);
      dialog.querySelector<HTMLInputElement>('[data-amount-slider]')?.addEventListener('input', (event) => {
        const state = this.amountDialog;
        const slider = event.currentTarget;
        if (!state || !(slider instanceof HTMLInputElement)) return;
        const next = Number(slider.value);
        if (!Number.isInteger(next)) return;
        state.selected = Math.min(state.count, Math.max(1, next));
        this.syncAmountDialog();
      });
      dialog.querySelector('[data-amount-drop]')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.commitAmount('drop');
      });
      dialog.querySelector('[data-amount-split]')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.commitAmount('split');
      });
    }
    const image = dialog.querySelector('img');
    if (image) image.src = this.itemIcon(dialogState.itemId);
    const name = dialog.querySelector('.mc-stack-amount-name');
    if (name) name.textContent = dialogState.name;
    const slider = dialog.querySelector<HTMLInputElement>('[data-amount-slider]');
    if (slider) {
      slider.max = String(dialogState.count);
      if (document.activeElement !== slider) slider.value = String(dialogState.selected);
    }
    this.syncAmountDialog();
  }

  private syncAmountDialog(): void {
    const state = this.amountDialog;
    const dialog = this.modal?.querySelector<HTMLElement>('[data-amount-dialog]');
    if (!state || !dialog) return;
    const value = dialog.querySelector('[data-amount-value]');
    if (value) value.textContent = `${state.selected} / ${state.count}`;
    const split = dialog.querySelector<HTMLButtonElement>('[data-amount-split]');
    const context = this.inventoryContext;
    const parsed = parseSlotKey(state.key);
    const hasEmpty = context !== undefined
      && parsed.playerRef !== undefined
      && splitDestinationIndex(context.inventory, parsed.playerRef) !== undefined;
    if (split) split.disabled = !splitAmountAllowed(state.selected, state.count, hasEmpty);
  }

  private positionAmountDialog(): void {
    const dialog = this.modal?.querySelector<HTMLElement>('[data-amount-dialog]');
    const panel = this.modal?.querySelector<HTMLElement>('.mc-panel');
    if (!dialog || !panel) return;
    const rect = panel.getBoundingClientRect();
    dialog.style.left = `${rect.left + rect.width / 2}px`;
    dialog.style.top = `${rect.top + rect.height / 2}px`;
    // The dialog is a backdrop overlay, not a child of `.mc-stage`, so it does not inherit the stage scale.
    dialog.style.setProperty('--mc-ui-scale', String(this.uiScale()));
  }

  private commitAmount(kind: 'drop' | 'split'): void {
    const dialog = this.amountDialog;
    const context = this.inventoryContext;
    if (!dialog || !context) return;
    const stack = this.stackAt(dialog.key);
    if (!stack || itemStackSignature(stack) !== dialog.signature) {
      this.closeAmountDialog();
      return;
    }
    const parsed = parseSlotKey(dialog.key);
    const hasEmpty = parsed.playerRef !== undefined
      && splitDestinationIndex(context.inventory, parsed.playerRef) !== undefined;
    if (kind === 'split' && !splitAmountAllowed(dialog.selected, stack.count, hasEmpty)) {
      if (!hasEmpty) this.toast('Нет свободной ячейки.');
      this.syncAmountDialog();
      return;
    }
    const selected = dialog.selected;
    const key = dialog.key;
    const signature = dialog.signature;
    this.closeAmountDialog();
    if (kind === 'drop') {
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'drop_slot',
        key,
        count: selected,
        signature,
      });
      return;
    }
    this.submitInventoryAction({
      type: 'inventory_action',
      action: 'split_stack',
      key,
      count: selected,
      signature,
    });
  }

  private onInventoryKey(event: KeyboardEvent): void {
    const decision = inventoryKeyDecision({
      inventoryOpen: this.isInventoryOpen(),
      amountOpen: this.amountDialog !== null,
      typing: this.isInventoryTypingTarget(event.target),
      repeat: event.repeat,
      code: event.code,
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      hoveredKey: this.hoveredSlotKey,
      hoveredDroppable: this.hoveredSlotKey !== null
        && isDroppableSlot(this.hoveredSlotKey)
        && this.stackAt(this.hoveredSlotKey) !== null,
      hoveredMutable: this.hoveredSlotKey !== null && isMutableSwapSlot(this.hoveredSlotKey),
    });
    if (decision.type === 'passthrough') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (decision.type === 'close-amount') {
      this.closeAmountDialog();
      return;
    }
    if (decision.type === 'consume') return;
    if (decision.type === 'drop') {
      const signature = itemStackSignature(this.stackAt(decision.key));
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'drop_slot',
        key: decision.key,
        ...(decision.all ? { all: true } : { count: 1 }),
        ...(signature ? { signature } : {}),
      });
      return;
    }
    if (decision.type === 'hotbar') {
      const signature = itemStackSignature(this.stackAt(decision.key));
      this.submitInventoryAction({
        type: 'inventory_action',
        action: 'hotbar_swap',
        key: decision.key,
        slot: decision.slot,
        ...(signature ? { signature } : {}),
      });
      return;
    }
    const signature = itemStackSignature(this.stackAt(decision.key));
    this.submitInventoryAction({
      type: 'inventory_action',
      action: 'offhand_swap',
      key: decision.key,
      ...(signature ? { signature } : {}),
    });
  }

  private isInventoryTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private enchantingHtml(context: InventoryContext): string {
    const input = this.craftSlots[0] ?? null;
    const output = this.craftSlots[1] ?? null;
    const inputId = input ? `${input.itemId}:${getItemEnchantment(input) ?? ''}` : '';
    if (this.enchantOfferIndex !== null && this.enchantBoundItem !== inputId) this.enchantOfferIndex = null;
    this.enchantBoundItem = inputId;
    const view = enchantPanelView({
      stack: output ? null : input,
      inventory: context.inventory,
      selectedIndex: output ? null : this.enchantOfferIndex,
      gamemode: context.mode,
    });
    const shardClass = view.shardsShort ? ' short' : '';
    const flowerClass = view.flowersShort ? ' short' : '';
    const cost = output
      ? `<div class="mc-enchant-cost"><span class="mc-enchant-price">${CONTAINER_STRINGS.enchantTake}</span></div>`
      : view.message
      ? `<div class="mc-enchant-cost"><span class="mc-enchant-price short">${view.message}</span></div>`
      : view.selectedId
        ? `<div class="mc-enchant-cost">
          <span class="mc-enchant-price${shardClass}"><img src="${this.itemIcon('enchantment_shard')}" alt="" />${view.shardCost}</span>
          <span class="mc-enchant-price${flowerClass}"><img src="${this.itemIcon('enchantment_flower')}" alt="" />${view.flowerCost}</span>
        </div>`
        : `<div class="mc-enchant-cost"><span class="mc-enchant-price muted">Выберите зачарование</span></div>`;
    const offers = output ? '' : view.offers.map((offer, index) => `<button type="button" class="mc-enchant-offer${offer.selected ? ' selected' : ''}" data-enchant-offer="${index}">
        <strong>${offer.name}</strong>
        <span>${offer.description}</span>
        <em><img src="${this.itemIcon('enchantment_shard')}" alt="" />${offer.shards}<img src="${this.itemIcon('enchantment_flower')}" alt="" />${offer.flowers}</em>
      </button>`).join('');
    const outputHtml = output
      ? this.slotHtml(output, 'result')
      : (view.preview ? this.enchantPreviewHtml(view.preview) : '');
    return `<div class="mc-enchant">
      <div class="mc-label">${CONTAINER_STRINGS.enchanting}</div>
      <div class="mc-enchant-input">${this.slotHtml(input, 'craft-0')}</div>
      <div class="mc-enchant-arrow" aria-hidden="true"></div>
      <div class="mc-enchant-output">${outputHtml}</div>
      ${cost}
      <button type="button" class="mc-enchant-confirm" data-enchant-confirm ${!output && view.canConfirm ? '' : 'disabled'}>${CONTAINER_STRINGS.enchant}</button>
      <div class="mc-enchant-offers">${offers}</div>
    </div>`;
  }

  private enchantBoundItem = '';

  private enchantPreviewHtml(stack: ItemStack): string {
    const enchantment = getItemEnchantment(stack);
    const glint = enchantment ? this.enchantGlintHtml(stack.itemId) : '';
    return `<div class="mc-enchant-preview"${this.itemHoverAttrs(
      stack.itemId,
      undefined,
      enchantment ? enchantmentTooltipHint(enchantment) : undefined,
    )}><img src="${this.itemIcon(stack.itemId)}" alt="" />${glint}</div>`;
  }

  private furnaceHtml(furnace: FurnaceState): string {
    const burn = furnaceBurnRatio(furnace);
    const cook = furnaceCookRatio(furnace);
    const cookWidth = `${Math.max(0, Math.min(1, cook)) * 100}%`;
    return `<div class="mc-label">${CONTAINER_STRINGS.furnace}</div>
      <div class="mc-furnace">
        <div class="mc-furnace-input">${this.slotHtml(furnace.slots[0], 'furnace-0')}</div>
        <div class="mc-flame" data-progress="flame" data-progress-value="${burn}" style="--p:${burn}"><span></span></div>
        <div class="mc-furnace-fuel">${this.slotHtml(furnace.slots[1], 'furnace-1')}</div>
        <div class="mc-arrow mc-arrow-progress" data-progress="arrow" data-progress-width="${cookWidth}"><span style="width:${cookWidth}"></span></div>
        <div class="mc-furnace-output">${this.slotHtml(furnace.slots[2], 'furnace-2')}</div>
      </div>`;
  }

  private slotHtml(
    stack: ItemStack | null,
    key: string,
    selected = false,
    tooltip?: string,
    hint?: string,
    layout?: 'auction',
  ): string {
    const definition = stack ? getItemDefinition(stack.itemId) : undefined;
    const durability = slotDurabilityBarHtml(stack);
    const enchantment = getItemEnchantment(stack);
    const sig = slotStateSignature({
      itemId: stack?.itemId,
      count: stack?.count,
      durability: stack?.durability,
      enchantment,
      selected,
    });
    const armor = armorSlotKind(key);
    const armorAttr = armor ? ` data-armor="${armor}"` : '';
    const offhandAttr = key === 'offhand' || key === 'offhand-hud' ? ' aria-label="Вторая рука" title="Вторая рука"' : '';
    if (!stack) {
      return `<button class="slot mc-slot${selected ? ' selected' : ''}" data-slot="${key}" data-sig="${sig}"${armorAttr}${offhandAttr} data-index="${key.startsWith('hotbar-') ? key.slice(7) : ''}"></button>`;
    }
    const hover = tooltip
      ? itemHoverAttributeString({
        name: tooltip,
        itemId: stack.itemId,
        escapeHtml: (value) => this.escape(value),
        description: definition?.description,
        hint: joinTooltipHints(
          hint,
          enchantment ? enchantmentTooltipHint(enchantment) : undefined,
          definition?.specialHint,
        ),
        layout,
      })
      : this.itemHoverAttrs(
        stack.itemId,
        definition!.name,
        enchantment ? enchantmentTooltipHint(enchantment) : undefined,
      );
    const glint = enchantment ? this.enchantGlintHtml(stack.itemId) : '';
    return `<button class="slot mc-slot${selected ? ' selected' : ''}${enchantment ? ' enchanted' : ''}" data-slot="${key}" data-sig="${sig}"${armorAttr}${offhandAttr} data-index="${key.startsWith('hotbar-') ? key.slice(7) : ''}"${hover}><img src="${this.itemIcon(stack.itemId)}" alt="" draggable="false" />${glint}${stack.count > 1 ? `<span class="count">${stack.count}</span>` : ''}${durability}</button>`;
  }

  private enchantGlintHtml(itemId: string): string {
    const icon = this.escape(this.itemIcon(itemId));
    const mask = `url('${icon}')`;
    return `<span class="enchant-glint" style="--enchant-mask:${mask};-webkit-mask-image:${mask};mask-image:${mask}"></span>`;
  }

  private itemHoverAttrs(itemId: string, name?: string, hint?: string): string {
    const definition = getItemDefinition(itemId);
    return itemHoverAttributeString({
      name: name ?? definition.name,
      itemId,
      escapeHtml: (value) => this.escape(value),
      description: definition.description,
      hint: joinTooltipHints(hint, definition.specialHint),
    });
  }

  private itemIcon(itemId: string): string {
    return this.itemIconResolver?.(itemId) ?? TextureAtlas.url(getItemDefinition(itemId).texture);
  }

  private effectChipHtml(effect: PotionHudEntry): string {
    return `<div class="effect-chip" data-effect="${this.escape(effect.id)}"><img src="${this.itemIcon(effect.itemId)}" alt="" /><div class="effect-chip-text"><span class="effect-chip-name">${this.escape(effect.name)}</span><span class="effect-chip-timer">${this.escape(effect.timer)}</span></div></div>`;
  }

  private armorIconHtml(icon: ArmorHudIcon): string {
    return `<img class="armor-icon" src="${TextureAtlas.url(`gui/armor_${icon}`)}" alt="" draggable="false" />`;
  }

  private heartIconHtml(icon: HeartHudIcon): string {
    return `<img class="heart-icon" src="${TextureAtlas.url(`gui/heart_${icon}`)}" alt="" draggable="false" />`;
  }

  private absorptionHeartIconHtml(icon: Exclude<HeartHudIcon, 'empty'>): string {
    return `<img class="heart-icon absorption" src="${TextureAtlas.url(`gui/heart_absorption_${icon}`)}" alt="" draggable="false" />`;
  }

  private hungerIconHtml(icon: HungerHudIcon): string {
    return `<img class="hunger-icon" src="${import.meta.env.BASE_URL}textures/gui/hunger_${icon}.svg" alt="" draggable="false" />`;
  }

  private airIconHtml(icon: AirHudIcon): string {
    return `<img class="air-icon" src="${import.meta.env.BASE_URL}textures/gui/air_${icon}.svg" alt="" draggable="false" />`;
  }

  private closeButtonHtml(hotkey: string = CONTAINER_STRINGS.closeHotkey): string {
    return `<button type="button" class="mc-close" data-ui="close" aria-label="${CONTAINER_STRINGS.close}">`
      + `<span class="mc-close-x" aria-hidden="true">×</span>`
      + `<span class="mc-close-hotkey">${hotkey}</span>`
      + `</button>`;
  }

  /** Keep the backdrop in the DOM across nested screens so a click cannot fall through to the canvas. */
  private resetOverlayModal(): HTMLDivElement {
    const next = document.createElement('div');
    next.className = 'modal-backdrop mc-backdrop';
    if (this.modal && this.root.contains(this.modal)) this.modal.replaceWith(next);
    else {
      this.modal?.remove();
      this.root.append(next);
    }
    this.modal = next;
    return next;
  }

  private closeSiblingOverlays(keep: 'auction' | 'clan' | 'buyer' | 'menu' | 'trade'): void {
    const keepModal = { keepModal: true } as const;
    if (keep !== 'auction') this.closeAuction(keepModal);
    if (keep !== 'clan') this.closeClan(keepModal);
    if (keep !== 'buyer') this.closeBuyer(keepModal);
    if (keep !== 'menu') this.closeGameMenu(keepModal);
    if (keep !== 'trade') this.closeTrade(keepModal);
    this.closeInventory(false);
  }

  /** Sign and book editors are not inventory screens. Close only the overlay this editor still owns. */
  private bindStandaloneEditor(modal: HTMLElement, onClose: () => void): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const owned = this.modal === modal;
      if (owned) this.releaseOverlay();
      else if (modal.isConnected) modal.remove();
      if (owned) onClose();
    };
  }

  private releaseOverlay(options?: OverlayCloseOptions): void {
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    if (options?.keepModal) return;
    this.modal?.remove();
    this.modal = undefined;
    this.setControlsSuppressed(false);
  }

  private bindOverlayPointerShield(modal: HTMLElement): void {
    const stop = (event: Event) => event.stopPropagation();
    modal.addEventListener('pointerdown', stop);
    modal.addEventListener('pointerup', stop);
    modal.addEventListener('mousedown', stop);
    modal.addEventListener('mouseup', stop);
    modal.addEventListener('click', stop);
    modal.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }

  private captureAuctionInputFocus(): { kind: 'search' | 'price'; value: string; start: number; end: number } | undefined {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement) || !this.modal?.contains(el)) return undefined;
    const kind = el.hasAttribute('data-ah-search') ? 'search' : el.hasAttribute('data-ah-price') ? 'price' : undefined;
    if (!kind) return undefined;
    return {
      kind,
      value: el.value,
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }

  private restoreAuctionInputFocus(
    keep: { kind: 'search' | 'price'; value: string; start: number; end: number } | undefined,
  ): void {
    if (!keep || !this.modal) return;
    const selector = keep.kind === 'search' ? '[data-ah-search]' : '[data-ah-price]';
    const input = this.modal.querySelector<HTMLInputElement>(selector);
    if (!input) return;
    input.value = keep.value;
    input.focus();
    input.setSelectionRange(keep.start, keep.end);
  }

  private auctionStack(value: unknown): ItemStack | null {
    try {
      return parseSerializedItemStack(value);
    } catch {
      return null;
    }
  }

  private formatCoins(value: number): string {
    const amount = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    return amount.toLocaleString('ru-RU');
  }

  private writeAuctionFeePreview(priceText: string): void {
    const host = this.modal?.querySelector('[data-ah-fee-preview]');
    if (!host) return;
    host.outerHTML = auctionFeePreviewHtml(priceText, (value) => this.formatCoins(value));
  }

  private auctionTabsHtml(state: ServerAuctionMessage, active: 'browse' | 'mine' | 'history'): string {
    const used = state.activeListingCount ?? 0;
    const limit = state.listingLimit && state.listingLimit > 0 ? state.listingLimit : '—';
    const tab = (id: 'browse' | 'mine' | 'history', label: string) =>
      `<button type="button" class="mc-ah-tab${active === id ? ' is-on' : ''}" data-ah-tab="${id}" aria-selected="${active === id}">${label}</button>`;
    return `<div class="mc-ah-tabs">
      ${tab('browse', 'Каталог')}
      ${tab('mine', `Мои лоты ${used}/${limit}`)}
      ${tab('history', 'История')}
    </div>`;
  }

  private auctionSidebarHtml(state: ServerAuctionMessage): string {
    const counts = new Map((state.categories ?? []).map((entry) => [entry.id, entry.count]));
    const selected = state.category ?? 'all';
    const rows = AUCTION_CATEGORIES.map((entry) => {
      const count = counts.get(entry.id) ?? 0;
      return `<button type="button" class="mc-ah-cat${selected === entry.id ? ' is-on' : ''}" data-ah-category="${entry.id}">
        <img src="${this.itemIcon(entry.iconItemId)}" alt="" draggable="false" />
        <span>${entry.label}</span>
        <b>${count}</b>
      </button>`;
    }).join('');
    return `<aside class="mc-ah-side">
      <div class="mc-ah-balance">
        <img src="${menuAssetUrl('icon_coin.png')}" alt="" draggable="false" />
        <span data-ah-balance>${this.formatCoins(state.balance ?? 0)}</span>
      </div>
      <div class="mc-ah-cats">${rows}</div>
    </aside>`;
  }

  private auctionListingCells(state: ServerAuctionMessage): string {
    return Array.from({ length: 27 }, (_unused, index) => {
      const listing = state.listings[index];
      if (!listing) return `<div class="mc-ah-cell">${this.slotHtml(null, `ah-${index}`)}</div>`;
      const stack = this.auctionStack(listing.item);
      const extra = auctionClaimableClass(listing.status);
      const hint = auctionSlotHint(listing.status, listing.own === true);
      const classes = ['mc-ah-cell', extra, listing.own ? 'mc-ah-own' : ''].filter(Boolean).join(' ');
      return `<div class="${classes}" data-ah-listing="${this.escape(listing.listingId)}" data-ah-detail="${this.escape(listing.tooltip)}">${this.slotHtml(stack, `ah-${index}`, false, listing.tooltip, hint, 'auction')}</div>`;
    }).join('');
  }

  private auctionHistoryCells(state: ServerAuctionMessage): string {
    return (state.history ?? []).map((row, index) => {
      const stack = row.itemId ? createItemStack(row.itemId, row.quantity ?? 1) : null;
      const kind = row.kind === 'sell' ? 'Продажа' : 'Покупка';
      const total = row.totalPrice ?? 0;
      const unit = formatAuctionUnitPrice(total, row.quantity ?? 1);
      const feeLine = row.kind === 'sell' && row.fee !== undefined && row.sellerPayout !== undefined
        ? `\nкомиссия ${this.formatCoins(row.fee)} · получено ${this.formatCoins(row.sellerPayout)}`
        : '';
      const detail = `${kind}\n${row.title}\n${unit} / шт · всего ${this.formatCoins(total)}${feeLine}\n${row.ago}`;
      const tone = row.kind === 'sell' ? 'is-sell' : 'is-buy';
      return `<div class="mc-ah-cell ${tone}" data-ah-detail="${this.escape(detail)}">${this.slotHtml(stack, `ah-hist-${index}`, false, detail, kind, 'auction')}</div>`;
    }).join('');
  }

  private auctionSelectedStack(state: ServerAuctionMessage): ItemStack | null {
    return auctionIconStack(this.auctionStack(state.selected?.item), state.selected?.amount);
  }

  private auctionMessageHtml(message: string | undefined): string {
    return `<div class="mc-ah-message" data-ah-message${message ? '' : ' hidden'}>${this.escape(message ?? '')}</div>`;
  }

  private writeAuctionMessage(message: string | undefined): void {
    const node = this.modal?.querySelector<HTMLElement>('[data-ah-message]');
    if (!node) return;
    node.hidden = !message;
    node.textContent = message ?? '';
  }

  private patchAuction(state: ServerAuctionMessage): void {
    const prev = this.auctionState;
    const actions = this.auctionActions;
    if (!actions || !this.modal || !prev || prev.screen !== state.screen) {
      this.auctionState = state;
      this.renderAuction();
      return;
    }
    if (!this.modal.querySelector(`[data-ah-screen="${state.screen}"]`)) {
      this.auctionState = state;
      this.renderAuction();
      return;
    }
    if (auctionShowsBack(prev.screen, prev.source) !== auctionShowsBack(state.screen, state.source)) {
      this.auctionState = state;
      this.renderAuction();
      return;
    }
    if (auctionFormContext(prev) !== auctionFormContext(state)) {
      this.auctionState = state;
      this.renderAuction();
      return;
    }
    this.auctionState = state;
    if (state.screen === 'browse' || state.screen === 'mine') {
      this.patchAuctionSidebar(state);
      this.patchAuctionList(state);
      return;
    }
    if (state.screen === 'sell-confirm' || state.screen === 'relist') {
      this.patchAuctionForm(state);
      return;
    }
    this.renderAuction();
  }

  private patchAuctionList(state: ServerAuctionMessage): void {
    const listings = this.modal?.querySelector('[data-ah-listings]');
    const pageLabel = this.modal?.querySelector('[data-ah-page-label]');
    const prev = this.modal?.querySelector<HTMLButtonElement>('[data-ah-page="prev"]');
    const next = this.modal?.querySelector<HTMLButtonElement>('[data-ah-page="next"]');
    const empty = this.modal?.querySelector<HTMLElement>('[data-ah-empty]');
    if (!listings || !pageLabel || !prev || !next || !empty) {
      this.renderAuction();
      return;
    }
    patchItemGrid(listings, this.auctionListingCells(state));
    pageLabel.textContent = `${state.page}/${state.totalPages}`;
    prev.disabled = state.page <= 1;
    next.disabled = state.page >= state.totalPages;
    empty.hidden = state.totalCount !== 0;
    this.writeAuctionMessage(state.message);
    const search = this.modal?.querySelector<HTMLInputElement>('[data-ah-search]');
    if (search) this.applyEchoValue(search, state.search, false);
  }

  private patchAuctionForm(state: ServerAuctionMessage): void {
    const itemHost = this.modal?.querySelector('[data-ah-selected-item]');
    if (!itemHost) {
      this.renderAuction();
      return;
    }
    patchItemGrid(itemHost, this.slotHtml(this.auctionSelectedStack(state), 'ah-selected'));
    const amount = state.selected?.amount ?? 1;
    const max = state.selected?.maxAmount ?? amount;
    const minus = this.modal?.querySelector<HTMLButtonElement>('[data-ah-delta="-1"]');
    const plus = this.modal?.querySelector<HTMLButtonElement>('[data-ah-delta="1"]');
    if (minus) minus.disabled = amount <= 1;
    if (plus) plus.disabled = amount >= max;
    this.writeAuctionMessage(state.message);
    const price = this.modal?.querySelector<HTMLInputElement>('[data-ah-price]');
    if (price) this.applyEchoValue(price, state.selected?.priceText ?? '', false);
    this.writeAuctionFeePreview(price?.value ?? state.selected?.priceText ?? '');
  }

  private acceptAuctionView(state: ServerAuctionMessage): boolean {
    if (state.viewSeq === undefined) return true;
    if (state.viewSeq < this.auctionViewSeq) return false;
    this.auctionViewSeq = state.viewSeq;
    return true;
  }

  private nextAuctionView(): number {
    this.auctionViewSeq += 1;
    return this.auctionViewSeq;
  }

  private patchAuctionSidebar(state: ServerAuctionMessage): void {
    const selected = state.category ?? 'all';
    const counts = new Map((state.categories ?? []).map((entry) => [entry.id, entry.count]));
    for (const button of this.modal?.querySelectorAll<HTMLElement>('[data-ah-category]') ?? []) {
      const id = button.dataset.ahCategory ?? '';
      button.classList.toggle('is-on', id === selected);
      button.setAttribute('aria-pressed', id === selected ? 'true' : 'false');
      const badge = button.querySelector('b');
      if (badge) badge.textContent = String(counts.get(id) ?? 0);
    }
    const sort = this.modal?.querySelector<HTMLSelectElement>('[data-ah-sort]');
    if (sort && state.sort && sort.value !== state.sort) sort.value = state.sort;
    const balance = this.modal?.querySelector('[data-ah-balance]');
    if (balance && state.balance !== undefined) balance.textContent = this.formatCoins(state.balance);
    const filters = this.modal?.querySelectorAll<HTMLElement>('[data-ah-history]');
    filters?.forEach((button) => {
      button.classList.toggle('is-on', button.dataset.ahHistory === (state.historyFilter ?? 'all'));
    });
  }

  private writeAuctionDetail(text: string): void {
    const node = this.modal?.querySelector<HTMLElement>('[data-ah-detail-text]');
    if (!node) return;
    node.textContent = text;
  }

  private presentAuctionBody(state: ServerAuctionMessage): string {
    return stampScreenContext(
      this.auctionBodyHtml(state),
      'data-ah-context',
      auctionFormContext(state),
      'data-ah-screen=',
    );
  }

  /** Same auction screen and listing: refresh slots, pages, and messages around the live field. */
  private tryPatchAuctionBody(state: ServerAuctionMessage): boolean {
    const live = this.modal?.querySelector<HTMLElement>('[data-ah-screen]');
    if (!live || live.getAttribute('data-ah-screen') !== state.screen) return false;
    if ((live.dataset.ahContext ?? '') !== auctionFormContext(state)) return false;
    const hasBack = Boolean(this.modal?.querySelector('[data-ah-action="back"]'));
    if (hasBack !== auctionShowsBack(state.screen, state.source)) return false;
    const fresh = parseMarkup(this.presentAuctionBody(state));
    patchPreservingFocus(live, fresh, document.activeElement, (current, incoming) => {
      this.syncEchoField(current, incoming, false);
    });
    return true;
  }

  private renderAuction(): void {
    const state = this.auctionState;
    const actions = this.auctionActions;
    if (!state || !actions || state.screen === 'closed') return;
    if (this.tryPatchAuctionBody(state)) return;
    const liveAuction = this.modal?.querySelector<HTMLElement>('[data-ah-screen]');
    const sameAuction = liveAuction?.getAttribute('data-ah-screen') === state.screen
      && (liveAuction.dataset.ahContext ?? '') === auctionFormContext(state);
    const keep = sameAuction ? this.captureAuctionInputFocus() : undefined;
    const logicalHeight = auctionLogicalHeight(state.screen);
    const authoredWidth = auctionLogicalWidth(state.screen);
    const wide = authoredWidth > 176;
    const presented = this.presentWindow(authoredWidth, logicalHeight);
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    this.resetOverlayModal();
    const back = auctionShowsBack(state.screen, state.source)
      ? `<div class="mc-ah-back-row">${auctionBackButtonHtml()}</div>`
      : '';
    this.modal!.innerHTML = `
      <div class="mc-stage" style="${overlayStageStyle(presented.scale, presented.logicalWidth)}">
        <div class="mc-panel${wide ? ' mc-ah-wide' : ''}" data-container-kind="chest">
          ${back}
          ${this.presentAuctionBody(state)}
        </div>
        ${this.closeButtonHtml()}
        <div class="mc-item-tooltip"></div>
      </div>`;
    this.bindAuctionChrome();
    const auctionStage = this.modal?.querySelector<HTMLElement>('.mc-stage');
    auctionStage?.setAttribute('data-logical-height', String(logicalHeight));
    auctionStage?.style.setProperty('--ah-logical-height', String(logicalHeight));
    this.resetFieldEcho(this.modal!);
    this.restoreAuctionInputFocus(keep);
  }

  private auctionBodyHtml(state: ServerAuctionMessage): string {
    const message = this.auctionMessageHtml(state.message);
    if (state.screen === 'browse') {
      return `<div class="mc-ah-body mc-ah-market" data-ah-screen="browse">
        ${this.auctionTabsHtml(state, 'browse')}
        <div class="mc-ah-layout">
          ${this.auctionSidebarHtml(state)}
          <div class="mc-ah-main">
            <div class="mc-ah-toolbar">
              <label class="mc-ah-search"><input data-ah-search type="text" maxlength="64" placeholder="Название предмета" value="${this.escape(state.search)}" autocomplete="off" spellcheck="false" name="ah-search" aria-label="Название предмета" /></label>
              <select class="mc-ah-sort" data-ah-sort aria-label="Сортировка">
                ${auctionSorts().map((entry) => `<option value="${entry.id}"${state.sort === entry.id || (!state.sort && entry.id === 'newest') ? ' selected' : ''}>${entry.label}</option>`).join('')}
              </select>
              <button type="button" class="mc-slot mc-ah-icon" data-ah-page="prev" ${state.page <= 1 ? 'disabled' : ''} aria-label="Предыдущая страница">←</button>
              <span class="mc-ah-page" data-ah-page-label>${state.page}/${state.totalPages}</span>
              <button type="button" class="mc-slot mc-ah-icon" data-ah-page="next" ${state.page >= state.totalPages ? 'disabled' : ''} aria-label="Следующая страница">→</button>
            </div>
            <div class="mc-grid mc-grid-9 mc-ah-slots" data-ah-listings>${this.auctionListingCells(state)}</div>
            <div class="mc-ah-detail" data-ah-detail-text>Наведите или нажмите на предмет</div>
            <div class="mc-ah-empty" data-ah-empty${state.totalCount === 0 ? '' : ' hidden'}>${state.category && state.category !== 'all' ? 'В этой категории нет лотов.' : 'На аукционе пока нет товаров.'}</div>
            ${message}
          </div>
        </div>
      </div>`;
    }
    if (state.screen === 'sell-pick') {
      const slots = state.inventorySlots ?? [];
      const cell = (index: number) => {
        const stack = this.auctionStack(slots[index]);
        return `<div data-ah-slot="${index}">${this.slotHtml(stack, `inv-${index}`)}</div>`;
      };
      const main = Array.from({ length: 27 }, (_unused, index) => cell(index + 9)).join('');
      const hotbar = Array.from({ length: 9 }, (_unused, index) => cell(index)).join('');
      return `<div class="mc-ah-body" data-ah-screen="sell-pick">
        <div class="mc-label">${this.escape(state.title)}</div>
        <div class="mc-grid mc-grid-9">${main}</div>
        <div class="mc-grid mc-grid-9 mc-hotbar-row">${hotbar}</div>
        ${message}
      </div>`;
    }
    const itemSlot = `<div class="mc-ah-center" data-ah-selected-item>${this.slotHtml(this.auctionSelectedStack(state), 'ah-selected')}</div>`;
    if (state.screen === 'buy') {
      return `<div class="mc-ah-body" data-ah-screen="buy">
        <div class="mc-label">${this.escape(state.title)}</div>
        ${itemSlot}
        <p class="mc-ah-prompt">${this.escape(state.selected?.prompt ?? '')}</p>
        <div class="mc-ah-actions">
          <button type="button" class="mc-ah-btn" data-ah-action="buy">КУПИТЬ</button>
        </div>
        ${message}
      </div>`;
    }
    if (state.screen === 'sell-confirm') {
      const amount = state.selected?.amount ?? 1;
      const max = state.selected?.maxAmount ?? amount;
      return `<div class="mc-ah-body" data-ah-screen="sell-confirm">
        <div class="mc-label">${this.escape(state.title)}</div>
        <div class="mc-ah-amount">
          <button type="button" class="mc-slot mc-ah-icon" data-ah-delta="-1"${amount <= 1 ? ' disabled' : ''} aria-label="Меньше">−</button>
          <div data-ah-selected-item>${this.slotHtml(this.auctionSelectedStack(state), 'ah-selected')}</div>
          <button type="button" class="mc-slot mc-ah-icon" data-ah-delta="1"${amount >= max ? ' disabled' : ''} aria-label="Больше">+</button>
        </div>
        <label class="mc-ah-field">Цена за весь лот
          <input data-ah-price type="text" inputmode="numeric" maxlength="9" value="${this.escape(state.selected?.priceText ?? '')}" autocomplete="off" spellcheck="false" name="ah-price" />
        </label>
        ${auctionFeePreviewHtml(state.selected?.priceText ?? '', (value) => this.formatCoins(value))}
        <div class="mc-ah-actions">
          <button type="button" class="mc-ah-btn" data-ah-action="create">ВЫСТАВИТЬ НА ПРОДАЖУ</button>
        </div>
        ${message}
      </div>`;
    }
    if (state.screen === 'mine') {
      const used = state.activeListingCount ?? 0;
      const limit = state.listingLimit && state.listingLimit > 0 ? state.listingLimit : used;
      return `<div class="mc-ah-body mc-ah-market" data-ah-screen="mine">
        ${this.auctionTabsHtml(state, 'mine')}
        <div class="mc-ah-main">
          <div class="mc-ah-toolbar">
            <button type="button" class="mc-ah-btn mc-btn-positive" data-ah-tab="sell">Выставить предмет</button>
            <span class="mc-ah-page">Занято ${used}/${limit}</span>
          </div>
          <div class="mc-grid mc-grid-9 mc-ah-slots" data-ah-listings>${this.auctionListingCells(state)}</div>
          <div class="mc-ah-detail" data-ah-detail-text>Наведите или нажмите на предмет</div>
          <div class="mc-ah-nav">
            <button type="button" class="mc-slot mc-ah-icon" data-ah-page="prev" ${state.page <= 1 ? 'disabled' : ''}>←</button>
            <span class="mc-ah-page" data-ah-page-label>${state.page}/${state.totalPages}</span>
            <button type="button" class="mc-slot mc-ah-icon" data-ah-page="next" ${state.page >= state.totalPages ? 'disabled' : ''}>→</button>
          </div>
          <div class="mc-ah-empty" data-ah-empty${state.totalCount === 0 ? '' : ' hidden'}>У вас нет лотов.</div>
          ${message}
        </div>
      </div>`;
    }
    if (state.screen === 'history') {
      const filter = state.historyFilter ?? 'all';
      const rows = state.history ?? [];
      const grid = rows.length === 0
        ? '<div class="mc-ah-empty">История сделок пуста.</div>'
        : `<div class="mc-grid mc-grid-9 mc-ah-slots">${this.auctionHistoryCells(state)}</div>`;
      return `<div class="mc-ah-body mc-ah-market" data-ah-screen="history">
        ${this.auctionTabsHtml(state, 'history')}
        <div class="mc-ah-toolbar">
          <button type="button" class="mc-ah-btn${filter === 'all' ? ' is-on' : ''}" data-ah-history="all">Все операции</button>
          <button type="button" class="mc-ah-btn${filter === 'buy' ? ' is-on' : ''}" data-ah-history="buy">Покупки</button>
          <button type="button" class="mc-ah-btn${filter === 'sell' ? ' is-on' : ''}" data-ah-history="sell">Продажи</button>
        </div>
        ${grid}
        <div class="mc-ah-detail" data-ah-detail-text>${rows.length === 0 ? 'История пуста' : 'Наведите или нажмите на предмет. Зелёная кромка — продажа, жёлтая — покупка.'}</div>
        ${message}
      </div>`;
    }
    if (state.screen === 'manage') {
      return `<div class="mc-ah-body" data-ah-screen="manage">
        <div class="mc-label">${this.escape(state.title)}</div>
        ${itemSlot}
        <p class="mc-ah-prompt">${this.escape(state.selected?.prompt ?? '')}</p>
        <div class="mc-ah-actions">
          <button type="button" class="mc-ah-btn" data-ah-action="cancel">СНЯТЬ С ПРОДАЖИ</button>
          <button type="button" class="mc-ah-btn" data-ah-action="relist">ИЗМЕНИТЬ ЦЕНУ</button>
        </div>
        ${message}
      </div>`;
    }
    if (state.screen === 'relist') {
      return `<div class="mc-ah-body" data-ah-screen="relist">
        <div class="mc-label">${this.escape(state.title)}</div>
        ${itemSlot}
        <label class="mc-ah-field">Новая цена за весь лот
          <input data-ah-price type="text" inputmode="numeric" maxlength="9" value="${this.escape(state.selected?.priceText ?? '')}" autocomplete="off" spellcheck="false" name="ah-price" />
        </label>
        ${auctionFeePreviewHtml(state.selected?.priceText ?? '', (value) => this.formatCoins(value))}
        <div class="mc-ah-actions">
          <button type="button" class="mc-ah-btn" data-ah-action="confirm-relist">ВЫСТАВИТЬ НА ПРОДАЖУ</button>
        </div>
        ${message}
      </div>`;
    }
    return `<div class="mc-ah-body" data-ah-screen="claim">
      <div class="mc-label">${this.escape(state.title)}</div>
      ${itemSlot}
      <p class="mc-ah-prompt">${this.escape(state.selected?.prompt ?? '')}</p>
      <div class="mc-ah-actions">
        <button type="button" class="mc-ah-btn" data-ah-action="claim">ЗАБРАТЬ</button>
      </div>
      ${message}
    </div>`;
  }

  private bindAuctionChrome(): void {
    this.itemTooltip = attachItemTooltip(this.modal!);
    this.bindOverlayPointerShield(this.modal!);
    this.modal!.querySelector('[data-ui="close"]')?.addEventListener('click', () => this.auctionActions?.close());
    const search = this.modal!.querySelector<HTMLInputElement>('[data-ah-search]');
    if (search) watchFieldComposition(search);
    search?.addEventListener('pointerdown', (event) => event.stopPropagation());
    search?.addEventListener('keydown', (event) => event.stopPropagation());
    search?.addEventListener('keyup', (event) => event.stopPropagation());
    search?.addEventListener('input', () => {
      this.noteFieldSend(search);
      window.clearTimeout(this.auctionSearchTimer);
      this.auctionSearchTimer = window.setTimeout(() => {
        this.auctionActions?.send({
          type: 'auction_action',
          action: 'search',
          search: search.value,
          viewSeq: this.nextAuctionView(),
        });
      }, 160);
    });
    this.modal!.querySelector<HTMLSelectElement>('[data-ah-sort]')?.addEventListener('change', (event) => {
      const value = (event.target as HTMLSelectElement).value;
      this.auctionActions?.send({
        type: 'auction_action',
        action: 'sort',
        sort: value,
        viewSeq: this.nextAuctionView(),
      });
    });
    const price = this.modal!.querySelector<HTMLInputElement>('[data-ah-price]');
    if (price) watchFieldComposition(price);
    price?.addEventListener('pointerdown', (event) => event.stopPropagation());
    price?.addEventListener('keydown', (event) => event.stopPropagation());
    price?.addEventListener('keyup', (event) => event.stopPropagation());
    price?.addEventListener('input', () => {
      const digits = price.value.replace(/[^\d]/g, '');
      if (price.value !== digits) price.value = digits;
      this.noteFieldSend(price, digits);
      this.writeAuctionFeePreview(digits);
      this.auctionActions?.send({ type: 'auction_action', action: 'set_price', price: digits });
    });
    this.modal!.addEventListener('pointerover', (event) => {
      const detailHost = (event.target as HTMLElement).closest<HTMLElement>('[data-ah-detail]');
      if (detailHost?.dataset.ahDetail) this.writeAuctionDetail(detailHost.dataset.ahDetail);
    });
    this.modal!.addEventListener('click', (event) => {
      const current = this.auctionState;
      const actions = this.auctionActions;
      if (!current || !actions) return;
      const target = event.target as HTMLElement;
      const detailHost = target.closest<HTMLElement>('[data-ah-detail]');
      if (detailHost?.dataset.ahDetail) this.writeAuctionDetail(detailHost.dataset.ahDetail);
      const listing = target.closest<HTMLElement>('[data-ah-listing]');
      if (listing?.dataset.ahListing) {
        actions.send({ type: 'auction_action', action: 'select', listingId: listing.dataset.ahListing });
        return;
      }
      if (detailHost) return;
      const tab = target.closest<HTMLElement>('[data-ah-tab]');
      if (tab?.dataset.ahTab) {
        actions.send({
          type: 'auction_action',
          action: 'tab',
          view: tab.dataset.ahTab,
          viewSeq: this.nextAuctionView(),
        });
        return;
      }
      const category = target.closest<HTMLElement>('[data-ah-category]');
      if (category?.dataset.ahCategory) {
        const id = category.dataset.ahCategory;
        for (const button of this.modal!.querySelectorAll<HTMLElement>('[data-ah-category]')) {
          button.classList.toggle('is-on', button.dataset.ahCategory === id);
        }
        if (this.auctionState) this.auctionState = { ...this.auctionState, category: id, page: 1 };
        actions.send({
          type: 'auction_action',
          action: 'category',
          category: id,
          viewSeq: this.nextAuctionView(),
        });
        return;
      }
      const historyFilter = target.closest<HTMLElement>('[data-ah-history]');
      if (historyFilter?.dataset.ahHistory) {
        actions.send({
          type: 'auction_action',
          action: 'history_filter',
          historyFilter: historyFilter.dataset.ahHistory,
          viewSeq: this.nextAuctionView(),
        });
        return;
      }
      const slot = target.closest<HTMLElement>('[data-ah-slot]');
      if (slot?.dataset.ahSlot) {
        actions.send({ type: 'auction_action', action: 'select_slot', slot: Number(slot.dataset.ahSlot) });
        return;
      }
      const page = target.closest<HTMLElement>('[data-ah-page]');
      if (page?.dataset.ahPage === 'prev' && current.page > 1) {
        actions.send({
          type: 'auction_action',
          action: 'page',
          page: current.page - 1,
          viewSeq: this.nextAuctionView(),
        });
        return;
      }
      if (page?.dataset.ahPage === 'next' && current.page < current.totalPages) {
        actions.send({
          type: 'auction_action',
          action: 'page',
          page: current.page + 1,
          viewSeq: this.nextAuctionView(),
        });
        return;
      }
      const delta = target.closest<HTMLElement>('[data-ah-delta]');
      if (delta?.dataset.ahDelta) {
        const max = current.selected?.maxAmount ?? current.selected?.amount ?? 1;
        const next = clampAuctionAmount((current.selected?.amount ?? 1) + Number(delta.dataset.ahDelta), 1, max);
        if (current.selected) {
          const item = auctionIconStack(this.auctionStack(current.selected.item), next);
          this.auctionState = {
            ...current,
            selected: { ...current.selected, amount: next, ...(item ? { item } : {}) },
          };
          this.patchAuctionForm(this.auctionState);
        }
        actions.send({ type: 'auction_action', action: 'set_amount', amount: next });
        return;
      }
      const button = target.closest<HTMLElement>('[data-ah-action]');
      const kind = button?.dataset.ahAction;
      if (kind === 'refresh') actions.send({ type: 'auction_action', action: 'refresh' });
      else if (kind === 'buy') actions.send({ type: 'auction_action', action: 'buy', listingId: current.selected?.listingId });
      else if (kind === 'back') actions.send({ type: 'auction_action', action: 'back' });
      else if (kind === 'create') {
        actions.send({
          type: 'auction_action',
          action: 'create',
          slot: current.selected?.slot,
          amount: current.selected?.amount,
          price: price?.value ?? current.selected?.priceText,
        });
      } else if (kind === 'cancel') {
        actions.send({ type: 'auction_action', action: 'cancel', listingId: current.selected?.listingId });
      } else if (kind === 'relist') {
        actions.send({ type: 'auction_action', action: 'relist', listingId: current.selected?.listingId });
      } else if (kind === 'confirm-relist') {
        actions.send({
          type: 'auction_action',
          action: 'relist',
          listingId: current.selected?.listingId,
          price: price?.value ?? current.selected?.priceText,
        });
      } else if (kind === 'claim') {
        actions.send({ type: 'auction_action', action: 'claim', listingId: current.selected?.listingId });
      }
    });
  }

  private patchClan(state: ServerClanMessage): void {
    const prev = this.clanState;
    if (prev?.screen === 'card' && prev.card && !prev.card.isMember && state.screen === 'member-card') {
      this.publicRosterPosition = {
        clanId: prev.card.clanId,
        top: this.modal?.querySelector('.mc-clan-main')?.scrollTop ?? 0,
      };
    }
    const actions = this.clanActions;
    if (!actions || !this.modal || !prev || prev.screen !== state.screen) {
      this.clanState = state;
      this.renderClan();
      return;
    }
    if (!this.modal.querySelector(`[data-clan-screen="${state.screen}"]`)) {
      this.clanState = state;
      this.renderClan();
      return;
    }
    if (clanScreenContext(prev) !== clanScreenContext(state)) {
      this.clanState = state;
      this.renderClan();
      return;
    }
    this.clanState = state;
    if (state.screen === 'ranking' || state.screen === 'add' || state.screen === 'requests') {
      this.patchClanList(state);
      return;
    }
    this.renderClan();
  }

  private patchClanList(state: ServerClanMessage): void {
    const list = this.modal?.querySelector<HTMLElement>('[data-clan-list]');
    const search = this.modal?.querySelector<HTMLInputElement>('[data-clan-search]');
    const page = this.modal?.querySelector('[data-clan-page-label]');
    const empty = this.modal?.querySelector<HTMLElement>('[data-clan-empty]');
    const prev = this.modal?.querySelector<HTMLButtonElement>('[data-clan-page="prev"]');
    const next = this.modal?.querySelector<HTMLButtonElement>('[data-clan-page="next"]');
    if (!list || !page) {
      this.renderClan();
      return;
    }
    if (search) this.applyEchoValue(search, state.search, false);
    if (list) list.innerHTML = this.clanListHtml(state);
    page.textContent = `Страница ${state.page} из ${state.totalPages}`;
    if (prev) prev.disabled = state.page <= 1;
    if (next) next.disabled = state.page >= state.totalPages;
    if (empty) empty.hidden = state.totalCount !== 0;
    this.patchClanSortButtons(state);
    this.patchClanInvite(state);
    this.writeClanMessage(state.message);
  }

  private patchClanSortButtons(state: ServerClanMessage): void {
    const host = this.modal?.querySelector('.mc-clan-sort');
    if (!host) return;
    const ranking = state.screen === 'ranking';
    const sort = ranking ? (state.rankingSort ?? 'money') : (state.memberSort ?? state.card?.memberSort ?? 'money');
    const attr = ranking ? 'data-clan-ranking-sort' : 'data-clan-member-sort';
    for (const button of host.querySelectorAll<HTMLButtonElement>('.mc-ah-btn')) {
      const value = button.getAttribute(attr);
      const on = value === 'kills' ? sort === 'kills' : sort !== 'kills';
      button.classList.toggle('is-on', on);
    }
  }

  private patchClanInvite(state: ServerClanMessage): void {
    const input = this.modal?.querySelector<HTMLInputElement>('[data-clan-invite-name]');
    if (input) this.applyEchoValue(input, state.inviteName ?? '', false);
    const message = this.modal?.querySelector<HTMLElement>('[data-clan-invite-message]');
    if (!message) return;
    message.hidden = !state.inviteMessage;
    message.textContent = state.inviteMessage ?? '';
  }

  private writeClanMessage(message: string | undefined): void {
    const node = this.modal?.querySelector<HTMLElement>('[data-clan-message]');
    if (!node) return;
    node.hidden = !message;
    node.textContent = message ?? '';
  }

  private presentClanBody(state: ServerClanMessage): string {
    return stampScreenContext(
      this.clanBodyHtml(state),
      'data-clan-context',
      clanScreenContext(state),
      'data-clan-screen=',
    );
  }

  private tryPatchClanBody(state: ServerClanMessage): boolean {
    const live = this.modal?.querySelector<HTMLElement>('[data-clan-screen]');
    if (!live || live.getAttribute('data-clan-screen') !== state.screen) return false;
    if ((live.dataset.clanContext ?? '') !== clanScreenContext(state)) return false;
    if (live.classList.contains('mc-clan-manage') !== (state.screen === 'card' && !!state.card?.isMember)) return false;
    const hasBack = Boolean(this.modal?.querySelector('[data-clan-action="back"]'));
    if (hasBack !== showsClanBack(state.screen, state.source)) return false;
    const fresh = parseMarkup(this.presentClanBody(state));
    // The patcher reuses rows by position. Keep focus by player id, but allow departed rows to disappear.
    const focusedRow = live.querySelector<HTMLElement>('.clan-roster [data-clan-member]:focus');
    const focusedMember = focusedRow?.dataset.clanMember;
    patchPreservingFocus(live, fresh, focusedRow ? null : document.activeElement, (current, incoming) => {
      this.syncEchoField(current, incoming, false);
    });
    if (focusedMember) {
      const rows = live.querySelectorAll<HTMLElement>('.clan-roster [data-clan-member]');
      const match = Array.from(rows).find(row => row.dataset.clanMember === focusedMember);
      if (match) match.focus({ preventScroll: true });
      else focusedRow.blur();
    }
    return true;
  }

  private renderClan(): void {
    const state = this.clanState;
    const actions = this.clanActions;
    if (!state || !actions || state.screen === 'closed') return;
    if (this.tryPatchClanBody(state)) return;
    this.hideClanTip();
    const liveClan = this.modal?.querySelector<HTMLElement>('[data-clan-screen]');
    const sameClan = liveClan?.getAttribute('data-clan-screen') === state.screen
      && (liveClan.dataset.clanContext ?? '') === clanScreenContext(state);
    const keep = sameClan ? this.captureClanInputFocus() : undefined;
    const depositDraft = sameClan ? this.modal?.querySelector<HTMLInputElement>('[data-clan-deposit]')?.value : undefined;
    const field = readLiveInterfaceField();
    const layout = this.clanWindowLayout(state, field);
    const logicalWidth = layout.logicalWidth;
    const logicalHeight = layout.logicalHeight;
    const presented = this.presentClanWindow(state, layout, field);
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    const modal = this.resetOverlayModal();
    const back = showsClanBack(state.screen, state.source)
      ? `<button type="button" class="mc-close mc-back" data-clan-action="back" aria-label="Назад">←</button>`
      : '';
    modal.innerHTML = `
      <div class="mc-stage mc-clan-stage${layout.narrow ? ' is-clan-narrow' : ''}" style="${overlayStageStyle(presented.scale, presented.logicalWidth)}; --mc-logical-height:${logicalHeight}">
        ${back}
        <div class="mc-panel mc-clan-panel" data-container-kind="clan">
          ${this.presentClanBody(state)}
        </div>
        ${this.closeButtonHtml()}
        <div class="mc-item-tooltip"></div>
      </div>`;
    this.bindClanChrome();
    if (state.screen !== 'member-card' && this.publicRosterPosition) {
      const main = modal.querySelector<HTMLElement>('.mc-clan-public .mc-clan-main');
      if (main && this.publicRosterPosition.clanId === state.card?.clanId) main.scrollTop = this.publicRosterPosition.top;
      this.publicRosterPosition = undefined;
    }
    this.modal?.querySelector<HTMLElement>('.mc-stage')?.setAttribute('data-logical-height', String(logicalHeight));
    this.modal?.querySelector<HTMLElement>('.mc-stage')?.setAttribute('data-logical-width', String(logicalWidth));
    this.modal?.querySelector<HTMLElement>('.mc-clan-tab.is-on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    this.resetFieldEcho(this.modal!);
    this.restoreClanInputFocus(keep);
    const deposit = this.modal?.querySelector<HTMLInputElement>('[data-clan-deposit]');
    if (deposit && depositDraft && !deposit.value) deposit.value = depositDraft;
  }

  /** Two content columns need room for actions as well as quest titles. */
  private clanWindowLayout(state: ServerClanMessage | undefined, field: ReturnType<typeof readLiveInterfaceField>): {
    narrow: boolean;
    logicalWidth: number;
    logicalHeight: number;
  } {
    const card = state?.screen === 'card';
    const narrow = card && field.fieldWidth < 760;
    const logicalWidth = card && !narrow ? 480 : 220;
    const logicalHeight = card ? (narrow ? 340 : 308)
      : state?.screen === 'create' || state?.screen === 'member-card' || state?.screen === 'announce' ? 268
      : state?.screen === 'ranking' || state?.screen === 'requests' || state?.screen === 'accept' ? 252
        : 220;
    return { narrow, logicalWidth, logicalHeight };
  }

  /** Both clan views have their chrome inside the hero. Other screens need outside controls. */
  private presentClanWindow(
    state: ServerClanMessage | undefined,
    layout: { logicalWidth: number; logicalHeight: number },
    field: ReturnType<typeof readLiveInterfaceField>,
  ): { scale: number; logicalWidth: number } {
    if (state?.screen === 'card') {
      // No inventory slots to fit: use the same window geometry for every pointer.
      return this.presentWindow(layout.logicalWidth, layout.logicalHeight, { ...field, touchWindows: false });
    }
    const presented = this.presentWindow(layout.logicalWidth, layout.logicalHeight, field);
    if (!state || !showsClanBack(state.screen, state.source)) return presented;
    let scale = presented.scale;
    const available = Math.max(160, field.fieldWidth - 16);
    while (scale > 0.5) {
      const chrome = Math.max(44, 22 * scale);
      const gap = 4 * scale;
      const occupied = presented.logicalWidth * scale + 2 * (gap + chrome);
      if (occupied <= available) break;
      scale = Math.max(0.5, scale - 0.5);
    }
    return { scale, logicalWidth: presented.logicalWidth };
  }

  private captureClanInputFocus(): { kind: 'search' | 'name' | 'invite' | 'announce' | 'deposit'; value: string; start: number; end: number } | undefined {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement) || !this.modal?.contains(el)) return undefined;
    if (el.hasAttribute('data-clan-search')) {
      return { kind: 'search', value: el.value, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length };
    }
    if (el.hasAttribute('data-clan-name')) {
      return { kind: 'name', value: el.value, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length };
    }
    if (el.hasAttribute('data-clan-invite-name')) {
      return { kind: 'invite', value: el.value, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length };
    }
    if (el.hasAttribute('data-clan-announce-text')) {
      return { kind: 'announce', value: el.value, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length };
    }
    if (el.hasAttribute('data-clan-deposit')) {
      return { kind: 'deposit', value: el.value, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length };
    }
    return undefined;
  }

  private restoreClanInputFocus(keep: ReturnType<GameUI['captureClanInputFocus']>): void {
    if (!keep || !this.modal) return;
    const selector = keep.kind === 'search' ? '[data-clan-search]'
      : keep.kind === 'invite' ? '[data-clan-invite-name]'
        : keep.kind === 'announce' ? '[data-clan-announce-text]'
          : keep.kind === 'deposit' ? '[data-clan-deposit]'
            : '[data-clan-name]';
    const input = this.modal.querySelector<HTMLInputElement>(selector);
    if (!input) return;
    input.value = keep.value;
    input.focus();
    try { input.setSelectionRange(keep.start, keep.end); } catch { /* ignore */ }
  }

  private clanBodyHtml(state: ServerClanMessage): string {
    const message = `<div class="mc-ah-message" data-clan-message${state.message ? '' : ' hidden'}>${this.escape(state.message ?? '')}</div>`;
    if (state.screen === 'ranking') {
      return `<div class="mc-ah-body mc-clan-body" data-clan-screen="ranking">
        <div class="mc-label">${this.escape(state.title)}</div>
        <div class="mc-ah-toolbar">
          <label class="mc-ah-search"><input data-clan-search type="text" maxlength="32" placeholder="Поиск клана" value="${this.escape(state.search)}" autocomplete="off" spellcheck="false" name="clan-search" aria-label="Поиск клана" /></label>
          <button type="button" class="mc-ah-btn" data-clan-action="refresh">Обновить</button>
        </div>
        ${clanSortButtonsHtml(state.rankingSort, 'data-clan-ranking-sort')}
        <div class="mc-clan-list" data-clan-list>${this.clanListHtml(state)}</div>
        ${this.clanNavHtml(state)}
        <div class="mc-ah-empty" data-clan-empty${state.totalCount === 0 ? '' : ' hidden'}>Кланов пока нет.</div>
        ${message}
      </div>`;
    }
    if (state.screen === 'create' || state.screen === 'create-confirm') {
      const selected = state.create?.icon ?? 'swords';
      const icons = clanIconIds().map((id) => {
        const sample = state.create?.nameText?.trim() || 'Название клана';
        return `<button type="button" class="mc-clan-icon-pick${id === selected ? ' is-selected' : ''}" data-clan-icon="${id}">
          ${clanIconHtml(id)}<span>${this.escape(sample)}</span>
        </button>`;
      }).join('');
      if (state.screen === 'create-confirm') {
        return `<div class="mc-ah-body mc-clan-body" data-clan-screen="create-confirm">
          <div class="mc-label">${this.escape(state.title)}</div>
          <p class="mc-ah-prompt">${this.escape(state.selected?.prompt ?? '')}</p>
          <div class="mc-ah-actions">
            <button type="button" class="mc-ah-btn" data-clan-action="confirm_create">Да</button>
            <button type="button" class="mc-ah-btn" data-clan-action="cancel_create">Нет</button>
          </div>
          ${message}
        </div>`;
      }
      return `<div class="mc-ah-body mc-clan-body" data-clan-screen="create">
        <div class="mc-label">${this.escape(state.title)}</div>
        <label class="mc-ah-field">Название клана
          <input data-clan-name type="text" maxlength="16" value="${this.escape(state.create?.nameText ?? '')}" autocomplete="off" spellcheck="false" name="clan-name" />
        </label>
        <div class="mc-clan-icons">${icons}</div>
        <div class="mc-ah-actions">
          <button type="button" class="mc-ah-btn mc-clan-btn-2line" data-clan-action="create">
            <span>Создать клан</span><small>10 000 Мегакоинов</small>
          </button>
        </div>
        ${message}
      </div>`;
    }
    if (this.clanConfirmScreen(state.screen)) {
      const confirmLabel = state.screen === 'set-base-confirm' ? 'Подтвердить' : 'Да';
      const cancelLabel = state.screen === 'set-base-confirm' ? 'Отмена' : 'Нет';
      return `<div class="mc-ah-body mc-clan-body" data-clan-screen="${state.screen}">
        <div class="mc-label">${this.escape(state.title)}</div>
        <p class="mc-ah-prompt">${this.escape(state.selected?.prompt ?? '').replace(/\n/g, '<br>')}</p>
        <div class="mc-ah-actions">
          <button type="button" class="mc-ah-btn" data-clan-action="${this.clanConfirmAction(state.screen)}">${confirmLabel}</button>
          <button type="button" class="mc-ah-btn" data-clan-action="${this.clanCancelAction(state.screen)}">${cancelLabel}</button>
        </div>
        ${message}
      </div>`;
    }
    if (state.screen === 'requests') {
      const canInvite = state.card?.canInvite || state.viewer?.canInvite || state.viewer?.isOwner;
      const invite = canInvite ? `<div class="mc-menu-add mc-clan-invite">
        <input data-clan-invite-name type="text" maxlength="24" value="${this.escape(state.inviteName ?? '')}" placeholder="Введите ник игрока..." autocomplete="off" spellcheck="false" name="clan-invite" />
        <button type="button" class="mc-ah-btn" data-clan-action="invite_by_name">Пригласить</button>
      </div>
      <div class="mc-ah-message" data-clan-invite-message${state.inviteMessage ? '' : ' hidden'}>${this.escape(state.inviteMessage ?? '')}</div>` : '';
      return `<div class="mc-ah-body mc-clan-body" data-clan-screen="requests">
        <div class="mc-label">${this.escape(state.title)}</div>
        ${invite}
        <div class="mc-clan-list" data-clan-list>${this.clanListHtml(state)}</div>
        ${this.clanNavHtml(state)}
        <div class="mc-ah-empty" data-clan-empty${state.totalCount === 0 ? '' : ' hidden'}>${this.clanEmptyText(state.screen)}</div>
        ${message}
      </div>`;
    }
    if (state.screen === 'member-card') {
      return this.clanPlayerCardHtml(state, message);
    }
    if (state.screen === 'announce') {
      const cooling = !!state.announceCooldownLabel;
      const sendDisabled = cooling ? ' disabled' : '';
      const cooldown = state.announceCooldownLabel
        ? `<div class="mc-clan-cooldown">${this.escape(state.announceCooldownLabel)}</div>`
        : '';
      return `<div class="mc-ah-body mc-clan-body" data-clan-screen="announce">
        <div class="mc-label">Напишите объявление клану</div>
        <div class="mc-menu-add">
          <input data-clan-announce-text type="text" maxlength="${MAX_CHAT_LENGTH}" value="${this.escape(state.announceText ?? '')}" placeholder="Текст объявления" autocomplete="off" spellcheck="false" name="clan-announce" />
          <button type="button" class="mc-ah-btn" data-clan-action="send_announcement"${sendDisabled}>Отправить</button>
        </div>
        ${cooldown}
        ${message}
      </div>`;
    }
    if (state.screen === 'add' || state.screen === 'makeleader' || state.screen === 'accept') {
      const placeholder = state.screen === 'add' ? 'Поиск по нику' : state.screen === 'accept' ? '' : 'Поиск';
      const search = state.screen === 'accept' ? '' : `<div class="mc-ah-toolbar">
        <label class="mc-ah-search"><input data-clan-search type="text" maxlength="32" placeholder="${placeholder}" value="${this.escape(state.search)}" autocomplete="off" spellcheck="false" name="clan-search" /></label>
      </div>`;
      return `<div class="mc-ah-body mc-clan-body" data-clan-screen="${state.screen}">
        <div class="mc-label">${this.escape(state.title)}</div>
        ${search}
        <div class="mc-clan-list" data-clan-list>${this.clanListHtml(state)}</div>
        ${state.screen === 'accept' ? '' : this.clanNavHtml(state)}
        <div class="mc-ah-empty" data-clan-empty${state.totalCount === 0 ? '' : ' hidden'}>${this.clanEmptyText(state.screen)}</div>
        ${message}
      </div>`;
    }
    const card = state.card;
    if (!card?.isMember) return this.clanPublicCardHtml(state, message);
    const tabs = this.clanTabsHtml(card.tab ?? 'overview');
    if (card.tab === 'tasks') return this.clanTasksHtml(state, tabs, message);
    if (card.tab === 'treasury') return this.clanTreasuryHtml(state, tabs, message);
    if (card.tab === 'appearance') return this.clanAppearanceHtml(state, tabs, message);
    return this.clanOverviewHtml(state, tabs, message);
  }

  private clanPublicCardHtml(state: ServerClanMessage, message: string): string {
    const card = state.card;
    if (!card) return `<div class="mc-ah-body mc-clan-body" data-clan-screen="card">${message}</div>`;
    const disabled = clanJoinDisabled(card);
    const owner = state.members?.some(row => row.playerId === card.ownerId)
      ? `<button type="button" class="mc-ah-btn" data-clan-member="${this.escape(card.ownerId)}">${this.escape(card.ownerName)} →</button>`
      : `<b>${this.escape(card.ownerName)}</b>`;
    return `<div class="mc-ah-body mc-clan-body mc-clan-screen mc-clan-public" data-clan-screen="card">
      ${this.clanHeroHtml(state)}
      <div class="mc-clan-main mc-ah-body">
        <div class="clan-public-summary">
          <div class="mc-clan-stats">
            <div class="mc-clan-stat">${CLAN_COIN_HTML}<div>Баланс участников<b>${this.escape(card.totalLabel)} МК</b></div></div>
            ${card.killsLabel ? `<div class="mc-clan-stat"><span class="clan-art duels"></span><div>Убийства<b>${clanKillsHtml(this.escape(card.killsLabel))}</b></div></div>` : ''}
            <div class="mc-clan-stat"><span class="clan-art people"></span><div>Участники<b>${clanMembersHtml(card.memberCount, card.maxMembers)}</b></div></div>
            ${card.progression ? `<div class="mc-clan-stat"><span class="clan-art overview"></span><div>Уровень клана<b>${card.progression.level}</b></div></div>` : ''}
          </div>
          <section class="mc-clan-block mc-clan-owner">
            <span class="clan-art crown"></span>Глава клана ${owner}
          </section>
        </div>
        ${this.clanRosterHtml(state)}
      </div>
      <footer class="clan-join">
        ${message}
        <button type="button" class="mc-ah-btn${disabled ? '' : ' mc-btn-positive'}" data-clan-action="join"${disabled ? ' disabled' : ''}>${this.escape(clanJoinCaption(card))}</button>
      </footer>
    </div>`;
  }

  private clanListHtml(state: ServerClanMessage): string {
    if (state.screen === 'ranking') {
      return (state.clans ?? []).map((row) => `<button type="button" class="mc-clan-row" data-clan-id="${this.escape(row.clanId)}">
        ${clanRankHtml(row.rank)}
        <span class="mc-clan-row-name">${clanCrestHtml(row.appearance, row.icon)}<span>${this.escape(row.name)}</span></span>
        ${(state.rankingSort ?? row.sort) === 'kills'
          ? clanKillsHtml(row.killsLabel ?? '🗡️ 0 Уб.')
          : clanBalanceHtml(row.totalLabel)}
        ${clanMembersHtml(row.memberCount)}
      </button>`).join('');
    }
    if (state.screen === 'accept') {
      return (state.invitations ?? []).map((row) => `<div class="mc-clan-row mc-clan-invite-row">
        <div class="mc-player-main">
          <span class="mc-clan-row-name">${clanIconHtml(row.icon)}<span>${this.escape(row.clanName)}</span></span>
          <span class="mc-clan-invite-meta">Пригласил: ${this.escape(row.fromName ?? row.ownerName)}</span>
          ${row.remainingLabel ? `<span class="mc-clan-invite-meta">Осталось: ${this.escape(row.remainingLabel)}</span>` : ''}
        </div>
        <span class="mc-menu-row-actions">
          <button type="button" class="mc-ah-btn mc-btn-positive" data-clan-action="confirm_accept" data-clan-invitation-id="${this.escape(row.invitationId)}">Принять</button>
          <button type="button" class="mc-ah-btn mc-btn-danger" data-clan-action="reject_invitation" data-clan-invitation-id="${this.escape(row.invitationId)}">Отклонить</button>
        </span>
      </div>`).join('');
    }
    const rows = state.screen === 'requests' ? state.requests : state.screen === 'makeleader' ? state.members : state.players;
    if (state.screen === 'makeleader') {
      return (state.members ?? []).map((row) => `<button type="button" class="mc-clan-row" data-clan-member="${this.escape(row.playerId)}">
        <span class="mc-clan-row-name">${this.escape(row.name)}</span>
        ${clanBalanceHtml(row.balanceLabel)}
      </button>`).join('');
    }
    const attr = state.screen === 'requests' ? 'data-clan-request' : 'data-clan-player';
    return (rows ?? []).map((row) => {
      const id = 'requestId' in row && row.requestId ? row.requestId : row.playerId;
      return `<button type="button" class="mc-clan-row" ${attr}="${this.escape(id)}">
        <span class="mc-clan-row-name">${this.escape(row.name)}</span>
        ${clanBalanceHtml(row.balanceLabel)}
      </button>`;
    }).join('');
  }

  private clanMemberHtml(state: ServerClanMessage): string {
    const sort = state.memberSort ?? state.card?.memberSort ?? 'money';
    return (state.members ?? []).map((row) => {
      const metric = sort === 'kills' ? clanKillsHtml(this.escape(row.killsLabel)) : clanBalanceHtml(this.escape(row.balanceLabel));
      return `<button type="button" class="mc-clan-row${row.isOwner ? ' is-owner' : ''}${state.card?.selectedMemberId === row.playerId ? ' is-selected' : ''}" data-clan-member="${this.escape(row.playerId)}">
      <span class="mc-status-dot ${row.online ? 'is-online' : 'is-offline'}" role="img" aria-label="${row.online ? 'В сети' : 'Не в сети'}"></span>
      <span class="mc-clan-row-name">${this.escape(row.name)}${state.card?.isMember && row.weeklyActive ? ' · активен' : ''}</span>
      <span class="mc-clan-role">${this.escape(row.roleLabel)}</span>
      ${metric}
    </button>`;
    }).join('');
  }

  private clanPlayerCardHtml(state: ServerClanMessage, message: string): string {
    const card = state.playerCard;
    if (!card) return `<div class="mc-ah-body mc-clan-body" data-clan-screen="member-card">${message}</div>`;
    const status = `<div class="mc-clan-player-status">
      <span class="mc-status-dot ${card.online ? 'is-online' : 'is-offline'}" aria-hidden="true"></span>
      <span>${this.escape(card.statusLabel)}</span>
    </div>`;
    let friends = '';
    if (card.isSelf) {
      friends = `<div class="mc-clan-self">${FRIENDS_SELF_CARD_LABEL}</div>`;
    } else if (card.friendState === 'friend') {
      friends = `<button type="button" class="mc-ah-btn" disabled>${FRIENDS_ALREADY_LABEL}</button>`;
    } else if (card.friendState === 'outgoing') {
      friends = `<div class="mc-ah-actions">
        <button type="button" class="mc-ah-btn" disabled>${FRIENDS_OUTGOING_LABEL}</button>
        <button type="button" class="mc-ah-btn" data-clan-action="friends_cancel">Отменить</button>
      </div>`;
    } else {
      friends = `<button type="button" class="mc-ah-btn" data-clan-action="friends_request">Добавить в друзья</button>`;
    }
    const kick = card.canKick ? `<button type="button" class="mc-ah-btn mc-btn-danger" data-clan-action="kick">Выгнать</button>` : '';
    const promote = card.canPromote ? `<button type="button" class="mc-ah-btn" data-clan-action="promote_veteran">Назначить ветераном</button>` : '';
    const demote = card.canDemote ? `<button type="button" class="mc-ah-btn" data-clan-action="demote_veteran">Снять роль ветерана</button>` : '';
    const transfer = card.canTransfer ? `<button type="button" class="mc-ah-btn" data-clan-action="transfer_leader">Передать главу</button>` : '';
    return `<div class="mc-ah-body mc-clan-body" data-clan-screen="member-card">
      <div class="mc-label">Игрок: ${this.escape(card.name)}</div>
      ${status}
      <div class="mc-clan-player-meta">Роль: ${this.escape(card.roleLabel)}</div>
      <div class="mc-clan-player-meta">Монет: ${this.escape(card.balanceLabel)}</div>
      <div class="mc-clan-player-meta mc-rank-kills">Убийств: ${this.escape(String(card.kills))}</div>
      <div class="mc-ah-actions mc-clan-player-actions">
        ${friends}
        ${promote}
        ${demote}
        ${transfer}
        ${kick}
      </div>
      ${message}
    </div>`;
  }

  private clanTabsHtml(current: 'overview' | 'tasks' | 'treasury' | 'appearance'): string {
    const labels = { overview: 'Обзор', tasks: 'Задания', treasury: 'Казна', appearance: 'Внешний вид' };
    return `<nav class="mc-clan-tabs" aria-label="Клан">${CLAN_TABS.map((tab) =>
      `<button type="button" class="mc-clan-tab${current === tab ? ' is-on' : ''}" data-clan-tab="${tab}" aria-pressed="${current === tab}">
        <span class="clan-art ${tab}" aria-hidden="true"></span>${labels[tab]}
      </button>`).join('')}</nav>`;
  }

  private clanHeroHtml(state: ServerClanMessage): string {
    const card = state.card;
    const progression = card?.progression;
    const xpTip = progression
      ? (progression.maxLevel
        ? `Уровень ${progression.level}. Максимальный уровень.`
        : `Уровень ${progression.level}. Опыт ${progression.totalXp} / ${progression.xpNext}.`)
      : '';
    return `<header class="mc-clan-hero">
        ${clanCrestHtml(card?.appearance, card?.icon)}
        <div class="mc-clan-hero-copy">
          <div class="mc-clan-hero-name">${this.escape(card?.name ?? state.title)}</div>
          <div class="mc-clan-hero-meta"><span class="clan-art people" aria-hidden="true"></span>
            ${clanMembersHtml(card?.memberCount ?? 0, card?.maxMembers)} участников</div>
        </div>
        ${progression ? `<div class="mc-clan-hero-level" ${clanTipAttr(xpTip)}>
          <span class="mc-clan-level-badge">${progression.level}</span>
          <div class="mc-clan-hero-xp">
            ${progression.maxLevel ? '<b class="clan-max-level">Максимальный уровень</b>' : `
            <div><strong>Уровень клана</strong>
              <span>${progression.totalXp} / ${progression.xpNext} XP</span></div>
            ${clanProgressBarHtml('', progression.totalXp, progression.xpNext)}`}
          </div>
          ${clanTipButtonHtml(xpTip)}
        </div>` : ''}
      </header>`;
  }

  private clanManageShell(state: ServerClanMessage, tabs: string, body: string, message: string): string {
    return `<div class="mc-ah-body mc-clan-body mc-clan-screen mc-clan-manage" data-clan-screen="card">
      ${this.clanHeroHtml(state)}
      ${tabs}
      <div class="mc-clan-main mc-ah-body">${message}${body}</div>
    </div>`;
  }

  private clanQuestCardHtml(task: {
    title: string;
    description: string;
    category: string;
    difficulty?: string;
    progress: number;
    target: number;
    xp: number;
    creditedXp: number;
    status: string;
  }, personal: boolean, preview = false): string {
    const done = task.status === 'complete' || task.status === 'xp_cap';
    const kind = personal ? 'Личное' : 'Недельное';
    const tip = [
      task.title,
      [kind, clanCategoryLabel(task.category), task.difficulty && clanDifficultyLabel(task.difficulty)].filter(Boolean).join(' · '),
      preview ? task.description : '',
      `${task.progress} / ${task.target} · ${clanTaskStatusLabel(task.status)}`,
      done ? `Начислено ${task.creditedXp} из ${task.xp} XP` : `Награда: +${task.xp} XP`,
    ].filter(Boolean).join('\n');
    return `<div class="mc-clan-task${done ? ' is-done' : ''}" ${clanTipAttr(tip)}>
      <span class="clan-art ${clanCategoryIcon(task.category)}" aria-hidden="true"></span>
      <div class="mc-clan-task-copy">
        <div class="mc-clan-task-title"><b>${this.escape(task.title)}</b>
          <span class="mc-clan-task-xp">${done ? '✓ ' : ''}+${done ? task.creditedXp : task.xp} XP</span></div>
        ${preview || !task.description ? '' : `<div class="clan-detail">${this.escape(task.description)}</div>`}
        <div class="clan-task-progress">
          ${preview ? '' : `<span>${this.escape(clanTaskStatusLabel(task.status))}</span>`}
          <span>${task.progress} / ${task.target}</span>
        </div>
        ${clanProgressBarHtml('', task.progress, task.target)}
      </div>
      ${clanTipButtonHtml(tip)}
    </div>`;
  }

  private clanOverviewHtml(state: ServerClanMessage, tabs: string, message: string): string {
    const card = state.card;
    const treasury = card?.treasury;
    const progression = card?.progression;
    const paid = (treasury?.shortfall ?? 0) <= 0 && progression?.status !== 'inactive';
    const balanceTip = `Баланс клана: ${card?.totalBalance ?? 0} Мегакоинов`;
    const activeTip = `Активные участники: ${treasury?.activeMembers ?? 0} из ${treasury?.rosterCount ?? card?.memberCount ?? 0}. Активность считается за прошлую неделю.`;
    const upkeepTip = `${treasury?.statusLabel ?? 'Содержание'}. Сумма ${treasury?.maintenance ?? 0} МК. Недостача ${treasury?.shortfall ?? 0} МК. Снятие из казны недоступно.`;
    const quests = card?.dailyTasks ?? [];
    const done = quests.filter((task) => task.status === 'complete' || task.status === 'xp_cap').length;
    const preview = quests.slice(0, 3).map((task) => this.clanQuestCardHtml(task, true, true)).join('');
    const requests = card?.canInvite || card?.isOwner
      ? `<button type="button" class="mc-ah-btn" data-clan-action="open_requests">Запросы</button>`
      : '';
    const announce = card?.canAnnounce
      ? `<button type="button" class="mc-ah-btn" data-clan-action="open_announce" aria-label="Объявление соклановцам">Объявление</button>`
      : '';
    const setBaseDisabled = card?.setBaseDisabled ? ' disabled' : '';
    const setBase = card?.canSetBase
      ? `<button type="button" class="mc-ah-btn" data-clan-action="set_base"${setBaseDisabled}>${this.escape(card.setBaseLabel ?? 'Добавить точку базы клана')}</button>`
      : '';
    const teleportBase = card?.canTeleportToBase
      ? `<button type="button" class="mc-ah-btn" data-clan-action="teleport_to_base" aria-label="Телепорт на базу клана">Телепорт на базу</button>`
      : '';
    const controls = requests + announce + setBase + teleportBase;
    const body = `
      <div class="mc-clan-stats">
        <div class="mc-clan-stat" ${clanTipAttr(balanceTip)}>${CLAN_COIN_HTML}<div>Баланс клана<b>${this.escape(card?.totalLabel ?? '0')} МК</b></div>${clanTipButtonHtml(balanceTip)}</div>
        <div class="mc-clan-stat" ${clanTipAttr(activeTip)}><span class="clan-art people"></span><div>Активны<b>${treasury?.activeMembers ?? 0} из ${treasury?.rosterCount ?? card?.memberCount ?? 0}</b></div>${clanTipButtonHtml(activeTip)}</div>
        <div class="mc-clan-stat${paid ? ' is-ok' : ' is-warn'}" ${clanTipAttr(upkeepTip)}><span class="clan-art treasury"></span>
          <div>Содержание<b>${treasury?.maintenance ?? 0} МК ${paid ? '✓' : '!'}</b></div>${clanTipButtonHtml(upkeepTip)}</div>
        ${card?.killsLabel ? `<div class="mc-clan-stat"><span class="clan-art duels"></span><div>Убийства<b>${clanKillsHtml(card.killsLabel)}</b></div></div>` : ''}
      </div>
      <div class="clan-columns clan-overview">
        <section class="mc-clan-block">
          <div class="mc-clan-block-head"><span class="clan-art tasks"></span>Личные задания <small>${done} / ${quests.length}</small>
            <button type="button" class="clan-link" data-clan-tab="tasks">Все →</button>
          </div>
          ${preview || '<div class="mc-ah-empty">Заданий пока нет.</div>'}
        </section>
        <div class="clan-tools">
          <section class="mc-clan-block">
            <div class="mc-clan-block-head"><span class="clan-art crown"></span>Глава: ${this.escape(card?.ownerName ?? '')}</div>
            ${controls ? `<div class="clan-actions">${controls}</div>` : ''}
            ${card?.baseLabel ? `<div class="clan-detail">${this.escape(card.baseLabel)}</div>` : ''}
            ${card?.canSetBase && card.baseCooldownLabel ? `<div class="clan-detail">${this.escape(card.baseCooldownLabel)}</div>` : ''}
          </section>
          ${treasury ? `<section class="mc-clan-block clan-vault">
            <span class="clan-art treasury"></span><div>Казна<b>${treasury.balance} МК</b></div>
            <button type="button" class="mc-ah-btn mc-btn-positive" data-clan-tab="treasury">Внести</button>
          </section>` : ''}
        </div>
      </div>
      ${this.clanRosterHtml(state)}
    `;
    return this.clanManageShell(state, tabs, body, message);
  }

  private clanRosterHtml(state: ServerClanMessage): string {
    return `<section class="mc-clan-block clan-roster">
        <div class="mc-clan-block-head"><span class="clan-art people"></span>Участники
          ${clanSortButtonsHtml(state.memberSort ?? state.card?.memberSort, 'data-clan-member-sort')}</div>
        <div class="mc-clan-list" data-clan-list>${this.clanMemberHtml(state)}</div>
      </section>`;
  }

  private clanTasksHtml(state: ServerClanMessage, tabs: string, message: string): string {
    const card = state.card;
    const progression = card?.progression;
    const meter = (label: string, value: number, cap: number) => {
      const tip = `${label}. За неделю начислено ${value} из ${cap} XP.`;
      return `<div class="mc-clan-meter" ${clanTipAttr(tip)}>
        <div>${label}${clanTipButtonHtml(tip)}</div><b>${value} / ${cap} XP</b>
        ${clanProgressBarHtml('', value, cap)}</div>`;
    };
    const meters = progression ? `<div class="mc-clan-meters">
      ${meter('Всего за неделю', progression.totalWeekXp, CLAN_TOTAL_XP_WEEK_CAP)}
      ${meter('Личные', progression.dailyXp, CLAN_DAILY_XP_WEEK_CAP)}
      ${meter('Недельные', progression.weeklyXp, CLAN_WEEKLY_XP_WEEK_CAP)}
    </div>` : '';
    const daily = (card?.dailyTasks ?? []).map((task) => this.clanQuestCardHtml(task, true)).join('');
    const weekly = (card?.weeklyTasks ?? []).map((task) => this.clanQuestCardHtml(task, false)).join('');
    const empty = '<div class="mc-ah-empty">Заданий пока нет.</div>';
    return this.clanManageShell(state, tabs, `${meters}<div class="clan-columns">
      <section class="mc-clan-block"><div class="mc-clan-block-head"><span class="clan-art tasks"></span>Личные задания</div>${daily || empty}</section>
      <section class="mc-clan-block"><div class="mc-clan-block-head"><span class="clan-art appearance"></span>Задания недели</div>${weekly || empty}</section>
    </div>`, message);
  }

  private clanTreasuryHtml(state: ServerClanMessage, tabs: string, message: string): string {
    const treasury = state.card?.treasury;
    const paid = (treasury?.shortfall ?? 0) <= 0;
    const upkeepTip = `${treasury?.statusLabel ?? ''}. Активные участники ${treasury?.activeMembers ?? 0} / ${treasury?.rosterCount ?? 0}. Содержание ${treasury?.maintenance ?? 0} МК. Недостача ${treasury?.shortfall ?? 0} МК.`;
    const ledger = (treasury?.ledger ?? []).map((row) => {
      const tip = `${clanLedgerTypeLabel(row.type)}. ${row.amount} МК. ${row.actorName ?? 'Система'}. Остаток ${row.resultingBalance} МК.`;
      const when = clanLedgerTimeLabel(row.timestamp);
      return `<div class="mc-clan-ledger" ${clanTipAttr(tip)}>
        <span aria-hidden="true">${clanLedgerGlyph(row.type)}</span>
        <span>${this.escape(clanLedgerTypeLabel(row.type))}</span>
        <b>${row.amount} МК</b>
        <span>${this.escape(row.actorName ?? 'Система')}</span>
        <span>${this.escape(when)}</span>
        ${clanTipButtonHtml(tip)}
      </div>`;
    }).join('');
    const body = `
      <div class="clan-columns">
      <section class="mc-clan-block">
      <div class="mc-clan-block-head"><span class="clan-art treasury"></span>Баланс казны</div>
      <div class="mc-clan-treasury-balance" ${clanTipAttr(`Баланс казны: ${treasury?.balance ?? 0} Мегакоинов`)}>
        ${CLAN_COIN_HTML}<b>${treasury?.balance ?? 0} МК</b>${clanTipButtonHtml(`Баланс казны: ${treasury?.balance ?? 0} Мегакоинов. Снять деньги нельзя.`)}
      </div>
      <div class="mc-clan-upkeep${paid ? ' is-ok' : ' is-warn'}" ${clanTipAttr(upkeepTip)}>
        <div>${paid ? '✓' : '!'} ${this.escape(treasury?.statusLabel ?? 'Содержание')}
          <div class="clan-detail">За неделю: ${treasury?.maintenance ?? 0} МК · Активны: ${treasury?.activeMembers ?? 0}/${treasury?.rosterCount ?? 0}</div>
          ${(treasury?.shortfall ?? 0) > 0 ? `<span>Не хватает: ${treasury?.shortfall} МК</span>` : ''}</div>
        ${clanTipButtonHtml(upkeepTip)}
      </div>
      ${treasury?.canRestore ? `<button type="button" class="mc-ah-btn" data-clan-action="confirm_restore" data-clan-request-id="${crypto.randomUUID()}" ${clanTipAttr(`Восстановление: ${treasury.restorationFee} МК`)}>Восстановить · ${treasury.restorationFee}</button>` : ''}
      </section>
      <section class="mc-clan-block">
      <div class="mc-clan-block-head">${CLAN_COIN_HTML}Пополнение</div>
      <label class="mc-ah-search"><input data-clan-deposit type="number" min="1" step="1" inputmode="numeric" aria-label="Сумма в МК" placeholder="Сумма в МК" /></label>
      <div class="mc-clan-deposit-row">
        <button type="button" class="mc-ah-btn" data-clan-deposit-quick="100">100</button>
        <button type="button" class="mc-ah-btn" data-clan-deposit-quick="500">500</button>
        <button type="button" class="mc-ah-btn" data-clan-deposit-quick="1000">1000</button>
        <button type="button" class="mc-ah-btn mc-btn-positive" data-clan-action="deposit_treasury">Внести</button>
      </div>
      </section>
      </div>
      <section class="mc-clan-block">
      <div class="mc-clan-block-head"><span class="clan-art tasks"></span>История операций</div>
      ${ledger || '<div class="mc-ah-empty">Операций пока нет.</div>'}
      </section>
    `;
    return this.clanManageShell(state, tabs, body, message);
  }

  private clanAppearanceHtml(state: ServerClanMessage, tabs: string, message: string): string {
    const appearance = state.card?.appearance;
    const canEdit = appearance?.canEdit === true;
    const option = (kind: string, id: string, unlocked: boolean, level: number, selected: boolean, preview: string) => {
      const tip = `${clanAppearanceLabel(id)}${unlocked ? '' : `. Откроется на уровне ${level}`}${canEdit ? '' : '. Менять оформление может только глава'}`;
      return `<span class="mc-clan-swatch-wrap">
        <button type="button" class="mc-clan-swatch${selected ? ' is-on' : ''}${unlocked ? '' : ' is-locked'}" aria-pressed="${selected}" aria-label="${this.escape(tip)}" data-clan-${kind}="${this.escape(id)}" ${!canEdit || !unlocked ? 'disabled' : ''} ${clanTipAttr(tip)}>
          ${preview}
          ${unlocked ? '' : `<small>УР. ${level}</small>`}
        </button>
        ${clanTipButtonHtml(tip)}
      </span>`;
    };
    const crest = (patch: { backgroundId?: string; frameId?: string; emblemStyleId?: string }) => clanCrestHtml({
      backgroundId: patch.backgroundId ?? appearance?.backgroundId,
      frameId: patch.frameId ?? appearance?.frameId,
      emblemStyleId: patch.emblemStyleId ?? appearance?.emblemStyleId,
      emblemIcon: appearance?.emblemIcon,
    }, appearance?.emblemIcon);
    const bannerTip = appearance?.firstBannerFree
      ? 'Первый выбор знамени бесплатный'
      : `Смена знамени: ${appearance?.bannerChangeCost ?? 500} МК из казны`;
    const body = `<div class="clan-columns clan-look">
      <section class="mc-clan-block mc-clan-look-preview">
        <div class="mc-clan-block-head">Герб и знамя</div>
        <div class="clan-preview-art">${clanCrestHtml(appearance, state.card?.icon)}
          ${appearance?.bannerDesignId ? clanBannerHtml(appearance.bannerDesignId) : ''}</div>
        <b>${this.escape(appearance?.bannerDesignId ? clanAppearanceLabel(appearance.bannerDesignId) : 'Знамя не выбрано')}</b>
        <div class="clan-detail">${this.escape(clanAppearanceLabel(appearance?.backgroundId ?? 'bg_plain'))} · ${this.escape(clanAppearanceLabel(appearance?.frameId ?? 'frame_plain'))}</div>
        <div class="clan-detail">${this.escape(clanAppearanceLabel(appearance?.emblemStyleId ?? 'emblem_plain'))}</div>
        <div class="clan-price">${bannerTip} ${clanTipButtonHtml(bannerTip)}</div>
        ${canEdit ? '' : '<div class="clan-detail">Менять оформление может только глава.</div>'}
      </section>
      <section class="mc-clan-block">
      <div class="mc-clan-block-head">Фоны</div>
      <div class="mc-clan-choice">${(appearance?.backgrounds ?? []).map((row) => option('background', row.id, row.unlocked, row.level, row.id === appearance?.backgroundId, crest({ backgroundId: row.id }))).join('')}</div>
      <div class="mc-clan-block-head"><span>Рамки</span></div>
      <div class="mc-clan-choice">${(appearance?.frames ?? []).map((row) => option('frame', row.id, row.unlocked, row.level, row.id === appearance?.frameId, crest({ frameId: row.id }))).join('')}</div>
      <div class="mc-clan-block-head"><span>Эмблемы</span></div>
      <div class="mc-clan-choice">${(appearance?.emblems ?? []).map((row) => option('emblem', row.id, row.unlocked, row.level, row.id === appearance?.emblemStyleId, crest({ emblemStyleId: row.id }))).join('')}</div>
      </section></div>
      <section class="mc-clan-block"><div class="mc-clan-block-head"><span class="clan-art appearance"></span>Знамёна</div>
      <div class="mc-clan-choice">${(appearance?.banners ?? []).map((row) => option('banner', row.id, row.unlocked, row.level, row.id === appearance?.bannerDesignId, clanBannerHtml(row.id))).join('')}</div>
      </section>
    `;
    return this.clanManageShell(state, tabs, body, message);
  }

  private clanNavHtml(state: ServerClanMessage): string {
    return `<div class="mc-ah-nav">
      <button type="button" class="mc-slot mc-ah-icon" data-clan-page="prev" ${state.page <= 1 ? 'disabled' : ''}>←</button>
      <span class="mc-ah-page" data-clan-page-label>Страница ${state.page} из ${state.totalPages}</span>
      <button type="button" class="mc-slot mc-ah-icon" data-clan-page="next" ${state.page >= state.totalPages ? 'disabled' : ''}>→</button>
    </div>`;
  }

  private clanEmptyText(screen: ServerClanMessage['screen']): string {
    if (screen === 'add') return 'Нет подходящих игроков в сети.';
    if (screen === 'accept') return 'Нет приглашений.';
    if (screen === 'requests') return 'Нет заявок.';
    if (screen === 'makeleader') return 'Нет участников для передачи лидерства.';
    return 'Пусто.';
  }

  private clanConfirmScreen(screen: ServerClanMessage['screen']): boolean {
    return screen === 'delete-confirm'
      || screen === 'invite-confirm'
      || screen === 'accept-confirm'
      || screen === 'leave-confirm'
      || screen === 'makeleader-confirm'
      || screen === 'kick-confirm'
      || screen === 'join-confirm'
      || screen === 'replace-request-confirm'
      || screen === 'request-confirm'
      || screen === 'transfer-confirm'
      || screen === 'set-base-confirm';
  }

  private clanConfirmAction(screen: ServerClanMessage['screen']): string {
    if (screen === 'delete-confirm') return 'confirm_delete';
    if (screen === 'invite-confirm') return 'confirm_invite';
    if (screen === 'accept-confirm') return 'confirm_accept';
    if (screen === 'leave-confirm') return 'confirm_leave';
    if (screen === 'makeleader-confirm') return 'confirm_makeleader';
    if (screen === 'transfer-confirm') return 'confirm_transfer_leader';
    if (screen === 'kick-confirm') return 'confirm_kick';
    if (screen === 'join-confirm') return 'confirm_join';
    if (screen === 'replace-request-confirm') return 'confirm_replace_request';
    if (screen === 'set-base-confirm') return 'confirm_set_base';
    return 'confirm_accept_request';
  }

  private clanCancelAction(screen: ServerClanMessage['screen']): string {
    if (screen === 'delete-confirm') return 'cancel_delete';
    if (screen === 'invite-confirm') return 'cancel_invite';
    if (screen === 'accept-confirm') return 'cancel_accept';
    if (screen === 'leave-confirm') return 'cancel_leave';
    if (screen === 'makeleader-confirm') return 'cancel_makeleader';
    if (screen === 'transfer-confirm') return 'cancel_transfer_leader';
    if (screen === 'kick-confirm') return 'cancel_kick';
    if (screen === 'join-confirm') return 'cancel_join';
    if (screen === 'replace-request-confirm') return 'cancel_replace_request';
    if (screen === 'set-base-confirm') return 'cancel_set_base';
    return 'cancel_accept_request';
  }

  private bindClanChrome(): void {
    this.itemTooltip = attachItemTooltip(this.modal!);
    this.bindOverlayPointerShield(this.modal!);
    this.modal!.querySelector('[data-ui="close"]')?.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.clanActions?.close();
    });
    const bindField = (selector: string, action: 'search' | 'set_name') => {
      const input = this.modal!.querySelector<HTMLInputElement>(selector);
      if (input) watchFieldComposition(input);
      input?.addEventListener('pointerdown', (event) => event.stopPropagation());
      input?.addEventListener('keydown', (event) => event.stopPropagation());
      input?.addEventListener('keyup', (event) => event.stopPropagation());
      input?.addEventListener('input', () => {
        this.noteFieldSend(input);
        window.clearTimeout(this.clanSearchTimer);
        this.clanSearchTimer = window.setTimeout(() => {
          if (action === 'search') this.clanActions?.send({ type: 'clan_action', action: 'search', search: input.value });
          else this.clanActions?.send({ type: 'clan_action', action: 'set_name', name: input.value });
        }, 160);
      });
    };
    bindField('[data-clan-search]', 'search');
    bindField('[data-clan-name]', 'set_name');
    const invite = this.modal!.querySelector<HTMLInputElement>('[data-clan-invite-name]');
    if (invite) watchFieldComposition(invite);
    invite?.addEventListener('pointerdown', (event) => event.stopPropagation());
    invite?.addEventListener('keydown', (event) => event.stopPropagation());
    invite?.addEventListener('keyup', (event) => event.stopPropagation());
    invite?.addEventListener('input', () => {
      this.noteFieldSend(invite);
      window.clearTimeout(this.clanSearchTimer);
      this.clanSearchTimer = window.setTimeout(() => {
        this.clanActions?.send({ type: 'clan_action', action: 'set_invite_name', name: invite.value });
      }, 160);
    });
    const announce = this.modal!.querySelector<HTMLInputElement>('[data-clan-announce-text]');
    if (announce) watchFieldComposition(announce);
    announce?.addEventListener('pointerdown', (event) => event.stopPropagation());
    announce?.addEventListener('keydown', (event) => event.stopPropagation());
    announce?.addEventListener('keyup', (event) => event.stopPropagation());
    announce?.addEventListener('input', () => {
      this.noteFieldSend(announce);
      window.clearTimeout(this.clanSearchTimer);
      this.clanSearchTimer = window.setTimeout(() => {
        this.clanActions?.send({ type: 'clan_action', action: 'set_announce_text', text: announce.value });
      }, 160);
    });
    this.bindClanTips();
    this.modal!.addEventListener('click', (event) => {
      event.stopPropagation();
      const current = this.clanState;
      const actions = this.clanActions;
      if (!current || !actions) return;
      const target = event.target as HTMLElement;
      const tipButton = target.closest<HTMLElement>('.mc-clan-tip');
      if (tipButton) {
        event.preventDefault();
        const host = tipButton.closest<HTMLElement>('[data-clan-tip]') ?? tipButton;
        if (this.clanTipOpen === host && this.modal?.querySelector('.mc-clan-tip-pop.is-pinned')) this.hideClanTip();
        else this.showClanTip(host);
        return;
      }
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.closest('input, textarea, label')) {
        return;
      }
      if (target.closest('[data-ui="close"]')) {
        event.preventDefault();
        actions.close();
        return;
      }
      const back = target.closest<HTMLElement>('[data-clan-action="back"]');
      if (back) {
        event.preventDefault();
        actions.send({ type: 'clan_action', action: 'back' });
        return;
      }
      const clan = target.closest<HTMLElement>('[data-clan-id]');
      if (clan?.dataset.clanId) {
        event.preventDefault();
        actions.send({ type: 'clan_action', action: 'select_clan', clanId: clan.dataset.clanId });
        return;
      }
      const invitation = target.closest<HTMLElement>('[data-clan-invitation]');
      if (invitation?.dataset.clanInvitation) {
        actions.send({ type: 'clan_action', action: 'select_invitation', invitationId: invitation.dataset.clanInvitation });
        return;
      }
      const request = target.closest<HTMLElement>('[data-clan-request]');
      if (request?.dataset.clanRequest) {
        actions.send({ type: 'clan_action', action: 'select_request', requestId: request.dataset.clanRequest });
        return;
      }
      const player = target.closest<HTMLElement>('[data-clan-player]');
      if (player?.dataset.clanPlayer) {
        actions.send({ type: 'clan_action', action: 'select_player', playerId: player.dataset.clanPlayer });
        return;
      }
      const member = target.closest<HTMLElement>('[data-clan-member]');
      if (member?.dataset.clanMember) {
        actions.send({ type: 'clan_action', action: 'select_member', playerId: member.dataset.clanMember });
        return;
      }
      const tab = target.closest<HTMLElement>('[data-clan-tab]');
      if (tab?.dataset.clanTab) {
        actions.send({ type: 'clan_action', action: 'open_tab', tab: tab.dataset.clanTab as 'overview' | 'tasks' | 'treasury' | 'appearance' });
        return;
      }
      const quick = target.closest<HTMLElement>('[data-clan-deposit-quick]');
      if (quick?.dataset.clanDepositQuick) {
        const input = this.modal?.querySelector<HTMLInputElement>('[data-clan-deposit]');
        if (input) input.value = quick.dataset.clanDepositQuick;
        for (const button of this.modal?.querySelectorAll<HTMLElement>('[data-clan-deposit-quick]') ?? []) {
          button.classList.toggle('is-on', button.dataset.clanDepositQuick === quick.dataset.clanDepositQuick);
        }
        return;
      }
      const background = target.closest<HTMLElement>('[data-clan-background]');
      if (background?.dataset.clanBackground) {
        actions.send({ type: 'clan_action', action: 'select_crest', backgroundId: background.dataset.clanBackground });
        return;
      }
      const frame = target.closest<HTMLElement>('[data-clan-frame]');
      if (frame?.dataset.clanFrame) {
        actions.send({ type: 'clan_action', action: 'select_crest', frameId: frame.dataset.clanFrame });
        return;
      }
      const emblem = target.closest<HTMLElement>('[data-clan-emblem]');
      if (emblem?.dataset.clanEmblem) {
        actions.send({ type: 'clan_action', action: 'select_crest', emblemStyleId: emblem.dataset.clanEmblem });
        return;
      }
      const banner = target.closest<HTMLElement>('[data-clan-banner]');
      if (banner?.dataset.clanBanner) {
        actions.send({ type: 'clan_action', action: 'select_banner', bannerDesignId: banner.dataset.clanBanner, clientRequestId: crypto.randomUUID() });
        return;
      }
      const rankingSort = target.closest<HTMLElement>('[data-clan-ranking-sort]');
      if (rankingSort?.dataset.clanRankingSort === 'money' || rankingSort?.dataset.clanRankingSort === 'kills') {
        event.preventDefault();
        actions.send({ type: 'clan_action', action: 'set_ranking_sort', sort: rankingSort.dataset.clanRankingSort });
        return;
      }
      const memberSort = target.closest<HTMLElement>('[data-clan-member-sort]');
      if (memberSort?.dataset.clanMemberSort === 'money' || memberSort?.dataset.clanMemberSort === 'kills') {
        event.preventDefault();
        actions.send({ type: 'clan_action', action: 'set_member_sort', sort: memberSort.dataset.clanMemberSort });
        return;
      }
      const icon = target.closest<HTMLElement>('.mc-clan-icon-pick[data-clan-icon]');
      if (icon?.dataset.clanIcon) {
        actions.send({ type: 'clan_action', action: 'select_icon', icon: icon.dataset.clanIcon });
        return;
      }
      const page = target.closest<HTMLElement>('[data-clan-page]');
      if (page?.dataset.clanPage === 'prev' && current.page > 1) {
        actions.send({ type: 'clan_action', action: 'page', page: current.page - 1 });
        return;
      }
      if (page?.dataset.clanPage === 'next' && current.page < current.totalPages) {
        actions.send({ type: 'clan_action', action: 'page', page: current.page + 1 });
        return;
      }
      const button = target.closest<HTMLElement>('[data-clan-action]');
      const kind = button?.dataset.clanAction;
      if (!kind || kind === 'back' || !isClanActionKind(kind)) return;
      if (button instanceof HTMLButtonElement && button.disabled) return;
      if (kind === 'join') {
        if (clanJoinDisabled(current.card)) return;
        // Suppress a second tap until the server replaces or patches this button.
        if (button instanceof HTMLButtonElement) button.disabled = true;
      }
      event.preventDefault();
      const inviteName = this.modal?.querySelector<HTMLInputElement>('[data-clan-invite-name]')?.value;
      const announceText = this.modal?.querySelector<HTMLInputElement>('[data-clan-announce-text]')?.value;
      const depositAmount = Number(this.modal?.querySelector<HTMLInputElement>('[data-clan-deposit]')?.value ?? '');
      actions.send({
        type: 'clan_action',
        action: kind,
        ...(current.card?.clanId ? { clanId: current.card.clanId } : {}),
        ...(current.selected?.playerId || current.card?.selectedMemberId || current.playerCard?.playerId
          ? { playerId: current.selected?.playerId ?? current.card?.selectedMemberId ?? current.playerCard?.playerId }
          : {}),
        ...(button.dataset.clanInvitationId || current.selected?.invitationId
          ? { invitationId: button.dataset.clanInvitationId ?? current.selected?.invitationId }
          : {}),
        ...(current.selected?.requestId ? { requestId: current.selected.requestId } : {}),
        ...(kind === 'invite_by_name' && inviteName !== undefined ? { name: inviteName } : {}),
        ...(kind === 'send_announcement' && announceText !== undefined ? { text: announceText } : {}),
        ...(kind === 'deposit_treasury' || kind === 'confirm_restore' ? { clientRequestId: crypto.randomUUID() } : {}),
        ...(kind === 'deposit_treasury' && Number.isFinite(depositAmount) ? { amount: Math.floor(depositAmount) } : {}),
      });
    });
  }

  private clanTipTimer = 0;
  private clanTipOpen: HTMLElement | undefined;

  private bindClanTips(): void {
    const modal = this.modal;
    if (!modal) return;
    modal.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'mouse' || modal.querySelector('.mc-clan-tip-pop.is-pinned:not([hidden])')) return;
      const tip = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-clan-tip]');
      window.clearTimeout(this.clanTipTimer);
      if (!tip) return;
      this.clanTipTimer = window.setTimeout(() => this.showClanTip(tip, false), 280);
    });
    modal.addEventListener('pointerout', (event) => {
      if (event.pointerType !== 'mouse' || modal.querySelector('.mc-clan-tip-pop.is-pinned:not([hidden])')) return;
      const next = (event.relatedTarget as HTMLElement | null)?.closest?.('[data-clan-tip]');
      if (next && next === this.clanTipOpen) return;
      this.hideClanTip();
    });
    modal.addEventListener('pointerdown', (event) => {
      const tip = (event.target as HTMLElement | null)?.closest('.mc-clan-tip, .mc-clan-tip-pop');
      if (!tip) this.hideClanTip();
    });
    for (const el of modal.querySelectorAll('.mc-clan-main, .mc-clan-tabs')) {
      el.addEventListener('scroll', () => this.hideClanTip(), { passive: true });
    }
  }

  private showClanTip(anchor: HTMLElement, pinned = true): void {
    window.clearTimeout(this.clanTipTimer);
    const text = anchor.getAttribute('data-clan-tip');
    const stage = this.modal?.querySelector<HTMLElement>('.mc-clan-stage');
    if (!text || !stage?.contains(anchor)) return;
    let pop = stage.querySelector<HTMLElement>('.mc-clan-tip-pop');
    if (!pop) {
      pop = document.createElement('div');
      pop.className = 'mc-clan-tip-pop';
      pop.innerHTML = '<button type="button" class="mc-clan-tip-close" aria-label="Закрыть">×</button><div class="mc-clan-tip-text"></div>';
      stage.appendChild(pop);
      pop.querySelector('.mc-clan-tip-close')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.hideClanTip();
      });
    }
    const body = pop.querySelector('.mc-clan-tip-text');
    if (body) body.textContent = text;
    pop.classList.toggle('is-pinned', pinned);
    pop.hidden = false;
    // The clan stage is not CSS-transformed. Scale only multiplies lengths through
    // --mc-ui-scale, so getBoundingClientRect deltas and absolute left/top share CSS pixels.
    const scale = Number.parseFloat(stage.style.getPropertyValue('--mc-ui-scale')) || 1;
    const rect = anchor.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const anchorLeft = rect.left - stageRect.left;
    const anchorRight = rect.right - stageRect.left;
    const anchorTop = rect.top - stageRect.top;
    const anchorBottom = rect.bottom - stageRect.top;
    const gap = 8;
    // A narrow but readable side placement keeps the XP meters above a task visible.
    const sideSpace = Math.max(anchorLeft, stageRect.width - anchorRight) - 2 * gap;
    const popWidth = Math.min(Math.max(286, 132 * scale), stageRect.width - 2 * gap,
      sideSpace >= 240 ? sideSpace : Infinity);
    pop.style.width = `${popWidth}px`;
    let left = anchorRight + gap;
    if (left + popWidth > stageRect.width - gap) left = anchorLeft - popWidth - gap;
    if (left < gap) left = Math.min(Math.max(gap, anchorLeft), Math.max(gap, stageRect.width - popWidth - gap));
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(gap, anchorTop)}px`;
    const popHeight = pop.offsetHeight;
    const beside = left >= anchorRight || left + popWidth <= anchorLeft;
    let top = anchorTop;
    if (!beside) {
      const below = anchorBottom + gap;
      const above = anchorTop - popHeight - gap;
      top = below + popHeight <= stageRect.height - gap ? below : Math.max(gap, above);
    }
    if (top + popHeight > stageRect.height - gap) top = Math.max(gap, stageRect.height - popHeight - gap);
    pop.style.top = `${top}px`;
    this.clanTipOpen = anchor;
  }

  private hideClanTip(): void {
    window.clearTimeout(this.clanTipTimer);
    const pop = this.modal?.querySelector<HTMLElement>('.mc-clan-tip-pop');
    if (pop) pop.hidden = true;
    this.clanTipOpen = undefined;
  }

  private buyerStack(value: unknown): ItemStack | null {
    try {
      return parseSerializedItemStack(value);
    } catch {
      return null;
    }
  }

  private buyerInventoryCells(state: ServerBuyerMessage): string {
    const slots = state.inventorySlots ?? [];
    const cell = (index: number) => {
      const stack = this.buyerStack(slots[index]);
      return `<div data-buyer-slot="${index}">${this.slotHtml(stack, `buyer-inv-${index}`)}</div>`;
    };
    const main = Array.from({ length: 27 }, (_unused, index) => cell(index + 9)).join('');
    const hotbar = Array.from({ length: 9 }, (_unused, index) => cell(index)).join('');
    return `<div class="mc-grid mc-grid-9">${main}</div><div class="mc-grid mc-grid-9 mc-hotbar-row">${hotbar}</div>`;
  }

  private buyerMessageHtml(message: string | undefined): string {
    return message ? `<div class="mc-ah-message" data-buyer-message>${this.escape(message)}</div>` : '<div class="mc-ah-message" data-buyer-message hidden></div>';
  }

  private patchBuyer(state: ServerBuyerMessage): void {
    const prev = this.buyerState;
    if (!this.modal || !prev || prev.screen !== state.screen || prev.buyerId !== state.buyerId || prev.role !== state.role) {
      this.buyerState = state;
      this.renderBuyer();
      return;
    }
    this.buyerState = state;
    const name = this.modal.querySelector<HTMLInputElement>('[data-buyer-name]');
    if (name) this.applyEchoValue(name, state.name, false);
    const price = this.modal.querySelector<HTMLInputElement>('[data-buyer-price]');
    if (price) this.applyEchoValue(price, state.priceText, false);
    const stockInput = this.modal.querySelector<HTMLInputElement>('[data-buyer-stock]');
    if (stockInput) this.applyEchoValue(stockInput, state.stockText ?? '', false);
    const stock = this.modal.querySelector('[data-buyer-stock-count]');
    if (stock) stock.textContent = String(state.stock ?? 0);
    const itemHost = this.modal.querySelector('[data-buyer-item]');
    if (itemHost) patchItemGrid(itemHost, this.slotHtml(this.buyerStack(state.item), 'buyer-item'));
    const tradeHost = this.modal.querySelector('[data-buyer-trade]');
    if (tradeHost) patchItemGrid(tradeHost, this.slotHtml(this.buyerStack(state.tradeSlot), 'buyer-trade'));
    const qty = this.modal.querySelector('[data-buyer-qty]');
    if (qty) qty.textContent = String(state.quantity);
    const total = this.modal.querySelector('[data-buyer-total]');
    if (total) total.textContent = state.totalLabel;
    const priceLine = this.modal.querySelector('[data-buyer-price-line]');
    if (priceLine) priceLine.textContent = buyerPriceEachLabel(state.pricePerItem);
    const minus = this.modal.querySelector<HTMLButtonElement>('[data-buyer-delta="-1"]');
    const plus = this.modal.querySelector<HTMLButtonElement>('[data-buyer-delta="1"]');
    if (minus) minus.disabled = state.quantity <= 1;
    if (plus) plus.disabled = state.quantity >= state.maxQuantity;
    const sell = this.modal.querySelector<HTMLButtonElement>('[data-buyer-action="sell"], [data-buyer-action="buy"]');
    if (sell) sell.disabled = !state.configured || state.quantity < 1;
    const inventory = this.modal.querySelector('[data-buyer-inventory]');
    if (inventory) patchItemGrid(inventory, this.buyerInventoryCells(state));
    const message = this.modal.querySelector<HTMLElement>('[data-buyer-message]');
    if (message) {
      message.hidden = !state.message;
      message.textContent = state.message ?? '';
    }
  }

  private presentBuyerBody(state: ServerBuyerMessage): string {
    return stampScreenContext(this.buyerBodyHtml(state), 'data-buyer-id', state.buyerId, 'data-buyer-screen=');
  }

  private tryPatchBuyerBody(state: ServerBuyerMessage): boolean {
    const live = this.modal?.querySelector<HTMLElement>('[data-buyer-screen]');
    if (!live || live.getAttribute('data-buyer-screen') !== state.screen) return false;
    if ((live.dataset.buyerId ?? '') !== state.buyerId) return false;
    const nextRole = state.role === 'seller' ? 'seller' : 'buyer';
    if (state.screen !== 'pick-item' && (live.dataset.buyerRole ?? 'buyer') !== nextRole) return false;
    const fresh = parseMarkup(this.presentBuyerBody(state));
    patchPreservingFocus(live, fresh, document.activeElement, (current, incoming) => {
      this.syncEchoField(current, incoming, false);
    });
    return true;
  }

  private renderBuyer(): void {
    const state = this.buyerState;
    const actions = this.buyerActions;
    if (!state || !actions || state.screen === 'closed') return;
    if (this.tryPatchBuyerBody(state)) return;
    const liveBuyer = this.modal?.querySelector<HTMLElement>('[data-buyer-screen]');
    const nextRole = state.role === 'seller' ? 'seller' : 'buyer';
    const sameBuyer = liveBuyer?.getAttribute('data-buyer-screen') === state.screen
      && (liveBuyer.dataset.buyerId ?? '') === state.buyerId
      && (state.screen === 'pick-item' || (liveBuyer?.dataset.buyerRole ?? 'buyer') === nextRole);
    const keep = sameBuyer ? this.captureBuyerInputFocus() : undefined;
    const logicalHeight = state.screen === 'pick-item' ? 222
      : state.screen === 'trade' ? (state.role === 'seller' ? 268 : 248)
        : state.role === 'seller' ? 318 : 286;
    const presented = this.presentWindow(176, logicalHeight);
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    this.resetOverlayModal();
    this.modal!.innerHTML = `
      <div class="mc-stage" style="${overlayStageStyle(presented.scale, presented.logicalWidth)}">
        <div class="mc-panel" data-container-kind="chest">
          ${this.presentBuyerBody(state)}
        </div>
        ${this.closeButtonHtml()}
        <div class="mc-item-tooltip"></div>
      </div>`;
    this.bindBuyerChrome();
    this.modal?.querySelector<HTMLElement>('.mc-stage')?.setAttribute('data-logical-height', String(logicalHeight));
    this.resetFieldEcho(this.modal!);
    this.restoreBuyerInputFocus(keep);
  }

  private buyerBodyHtml(state: ServerBuyerMessage): string {
    return buyerScreenHtml({
      screen: state.screen,
      title: state.title,
      name: state.name,
      itemName: state.itemName,
      hologramText: state.hologramText,
      priceText: state.priceText,
      priceLine: buyerPriceEachLabel(state.pricePerItem),
      quantity: state.quantity,
      maxQuantity: state.maxQuantity,
      totalLabel: state.totalLabel,
      configured: state.configured,
      role: state.role,
      stock: state.stock,
      stockText: state.stockText,
      messageHtml: this.buyerMessageHtml(state.message),
      itemSlotHtml: this.slotHtml(this.buyerStack(state.item), 'buyer-item'),
      tradeSlotHtml: this.slotHtml(this.buyerStack(state.tradeSlot), 'buyer-trade'),
      inventoryHtml: this.buyerInventoryCells(state),
    });
  }

  private bindBuyerChrome(): void {
    this.itemTooltip = attachItemTooltip(this.modal!);
    this.bindOverlayPointerShield(this.modal!);
    this.modal!.querySelector('[data-ui="close"]')?.addEventListener('click', () => this.buyerActions?.close());
    const bindDraft = (selector: string, send: (value: string) => void) => {
      const input = this.modal!.querySelector<HTMLInputElement>(selector);
      if (input) watchFieldComposition(input);
      input?.addEventListener('pointerdown', (event) => event.stopPropagation());
      input?.addEventListener('keydown', (event) => event.stopPropagation());
      input?.addEventListener('keyup', (event) => event.stopPropagation());
      input?.addEventListener('input', () => {
        this.noteFieldSend(input);
        send(input.value);
      });
    };
    bindDraft('[data-buyer-name]', (name) => this.buyerActions?.send({ type: 'buyer_action', action: 'set_name', name }));
    const stock = this.modal!.querySelector<HTMLInputElement>('[data-buyer-stock]');
    if (stock) watchFieldComposition(stock);
    stock?.addEventListener('pointerdown', (event) => event.stopPropagation());
    stock?.addEventListener('keydown', (event) => event.stopPropagation());
    stock?.addEventListener('keyup', (event) => event.stopPropagation());
    stock?.addEventListener('input', () => {
      if (!stock) return;
      const digits = stock.value.replace(/[^\d]/g, '').slice(0, 7);
      if (stock.value !== digits) stock.value = digits;
      this.noteFieldSend(stock, digits);
      this.buyerActions?.send({ type: 'buyer_action', action: 'set_stock', stock: digits });
    });
    const price = this.modal!.querySelector<HTMLInputElement>('[data-buyer-price]');
    if (price) watchFieldComposition(price);
    price?.addEventListener('pointerdown', (event) => event.stopPropagation());
    price?.addEventListener('keydown', (event) => event.stopPropagation());
    price?.addEventListener('keyup', (event) => event.stopPropagation());
    price?.addEventListener('input', () => {
      const digits = price.value.replace(/[^\d]/g, '');
      if (price.value !== digits) price.value = digits;
      this.noteFieldSend(price, digits);
      this.buyerActions?.send({ type: 'buyer_action', action: 'set_price', price: digits });
    });
    this.modal!.addEventListener('click', (event) => {
      const current = this.buyerState;
      const actions = this.buyerActions;
      if (!current || !actions) return;
      const target = event.target as HTMLElement;
      const slot = target.closest<HTMLElement>('[data-buyer-slot]');
      if (slot?.dataset.buyerSlot) {
        actions.send({ type: 'buyer_action', action: 'select_slot', slot: Number(slot.dataset.buyerSlot) });
        return;
      }
      const trade = target.closest<HTMLElement>('[data-buyer-trade]');
      if (trade) {
        actions.send({ type: 'buyer_action', action: 'select_slot', slot: -1 });
        return;
      }
      const delta = target.closest<HTMLElement>('[data-buyer-delta]');
      if (delta?.dataset.buyerDelta) {
        const next = clampBuyerAmount(
          (current.quantity ?? 0) + Number(delta.dataset.buyerDelta),
          0,
          current.maxQuantity,
        );
        actions.send({ type: 'buyer_action', action: 'set_amount', amount: next });
        return;
      }
      const button = target.closest<HTMLElement>('[data-buyer-action]');
      const kind = button?.dataset.buyerAction;
      if (!kind) return;
      if (button instanceof HTMLButtonElement && button.disabled) return;
      if (kind === 'set_role') {
        const role = button.dataset.buyerRole === 'seller' ? 'seller' : 'buyer';
        for (const candidate of this.modal?.querySelectorAll<HTMLButtonElement>('[data-buyer-action="set_role"]') ?? []) {
          const on = candidate.dataset.buyerRole === role;
          candidate.classList.toggle('is-on', on);
          candidate.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        actions.send({ type: 'buyer_action', action: 'set_role', role });
        return;
      }
      if (kind === 'save') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-buyer-name]')?.value ?? current.name;
        const priceText = this.modal?.querySelector<HTMLInputElement>('[data-buyer-price]')?.value ?? current.priceText;
        const selected = this.modal?.querySelector<HTMLButtonElement>('[data-buyer-action="set_role"].is-on');
        const role = selected?.dataset.buyerRole === 'seller' ? 'seller' : 'buyer';
        const stockText = this.modal?.querySelector<HTMLInputElement>('[data-buyer-stock]')?.value ?? current.stockText;
        actions.send({
          type: 'buyer_action',
          action: 'save',
          name,
          price: priceText,
          role,
          ...(role === 'seller' && stockText !== undefined ? { stock: stockText } : {}),
        });
        return;
      }
      actions.send({ type: 'buyer_action', action: kind as ClientBuyerActionMessage['action'] });
    });
  }

  private captureBuyerInputFocus(): { kind: 'name' | 'price' | 'stock'; value: string; start: number; end: number } | undefined {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement) || !this.modal?.contains(el)) return undefined;
    const kind = el.hasAttribute('data-buyer-name') ? 'name'
      : el.hasAttribute('data-buyer-price') ? 'price'
        : el.hasAttribute('data-buyer-stock') ? 'stock'
          : undefined;
    if (!kind) return undefined;
    return {
      kind,
      value: el.value,
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }

  private restoreBuyerInputFocus(
    keep: { kind: 'name' | 'price' | 'stock'; value: string; start: number; end: number } | undefined,
  ): void {
    if (!keep || !this.modal) return;
    const selector = keep.kind === 'name' ? '[data-buyer-name]'
      : keep.kind === 'stock' ? '[data-buyer-stock]'
        : '[data-buyer-price]';
    const input = this.modal.querySelector<HTMLInputElement>(selector);
    if (!input) return;
    input.value = keep.value;
    input.focus();
    input.setSelectionRange(keep.start, keep.end);
  }

  private renderGameMenu(): void {
    const state = this.menuState;
    const actions = this.menuActions;
    if (!state || !actions || state.screen === 'closed') return;
    if (!this.menuForceRender && this.tryPatchFriendChat(state)) return;
    if (!this.menuForceRender && this.tryPatchMenuBody(state)) return;
    if (state.screen === 'friend-chat') this.rememberFriendsPanelHeight();
    else this.friendChatLogicalHeight = undefined;
    const sameChat = state.screen === 'friend-chat'
      && !!state.activeFriendId
      && this.friendChat?.friendId === state.activeFriendId;
    const preservedScroll = sameChat ? this.captureFriendChatScroll() : undefined;
    if (!sameChat) this.friendChat = undefined;
    const liveMenu = this.modal?.querySelector<HTMLElement>('.mc-menu-body');
    const sameMenu = liveMenu?.getAttribute('data-menu-screen') === state.screen
      && (liveMenu.dataset.menuContext ?? '') === (state.screen === 'claim-settings' ? (state.claimId ?? '') : (liveMenu?.dataset.menuContext ?? ''))
      && (state.screen !== 'friend-chat' || liveMenu?.dataset.friendId === (state.activeFriendId ?? ''));
    const keep = sameMenu ? this.captureMenuInputFocus() : undefined;
    const { scale, logicalWidth } = this.presentMenu(state.screen, menuLogicalHeight(state.screen));
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    const panelClass = state.screen === 'friend-chat' || state.screen === 'dm-review'
      ? 'mc-panel mc-menu-panel mc-menu-panel-chat'
      : 'mc-panel mc-menu-panel';
    const modal = this.resetOverlayModal();
    modal.innerHTML = `
      <div class="mc-stage mc-menu-stage" style="${overlayStageStyle(scale, logicalWidth)}">
        <div class="${panelClass}" data-container-kind="chest" data-menu-panel>
          ${menuChromeHtml(menuBackHtml(state.screen), this.closeButtonHtml())}
          ${menuBodyHtml(state, (value) => this.escape(value))}
        </div>
      </div>`;
    this.bindGameMenuChrome();
    this.pinDirectMessageReview();
    this.applyFriendChatPanelHeight();
    this.prefillReferralCode();
    this.applyLocalReferralLink();
    settleReferralIntent(state.referral);
    this.reconcileDonateLocalState();
    this.resetFieldEcho(this.modal!);
    this.restoreFriendChatDraft();
    this.restoreMenuInputFocus(keep);
    if (sameChat && this.friendChat && this.friendChat.messages.length > 0) {
      this.paintFriendChatLog('restore', preservedScroll);
    }
  }

  private pinDirectMessageReview(): void {
    if (this.menuState?.screen !== 'dm-review') return;
    const log = this.modal?.querySelector<HTMLElement>('[data-dm-review-log]');
    if (!log) return;
    log.scrollTop = log.scrollHeight;
  }

  private prefillReferralCode(): void {
    if (this.menuState?.screen !== 'friends-invites') return;
    const input = this.modal?.querySelector<HTMLInputElement>('[data-referral-code-input]');
    if (!input || input.value.trim()) return;
    const code = referralIntentCode();
    if (code) input.value = code;
  }

  private applyLocalReferralLink(): void {
    if (this.menuState?.screen !== 'friends-invites') return;
    const button = this.modal?.querySelector<HTMLButtonElement>('[data-referral-copy="link"]');
    if (!button || button.dataset.referralValue) return;
    const code = this.menuState.referral?.code;
    const link = referralLinkFromApp(code);
    if (!link) return;
    button.dataset.referralValue = link;
    button.disabled = false;
    button.hidden = false;
  }

  private async copyReferralValue(value: string): Promise<void> {
    const note = this.modal?.querySelector<HTMLElement>('[data-referral-copy-note]');
    if (!value) {
      if (note) {
        note.hidden = false;
        note.textContent = 'Ссылка недоступна. Передайте код вручную.';
      }
      return;
    }
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else throw new Error('clipboard');
      if (note) {
        note.hidden = false;
        note.textContent = 'Скопировано.';
      }
    } catch {
      if (note) {
        note.hidden = false;
        note.textContent = 'Не удалось скопировать. Выделите код вручную.';
      }
    }
  }

  private rememberFriendsPanelHeight(): void {
    const panel = this.modal?.querySelector<HTMLElement>('[data-menu-panel]');
    const friends = this.modal?.querySelector('[data-menu-screen="friends"]');
    const stage = this.modal?.querySelector<HTMLElement>('.mc-menu-stage');
    if (!panel || !friends || !stage) return;
    const scale = Number(stage.style.getPropertyValue('--mc-ui-scale'));
    if (!Number.isFinite(scale) || scale <= 0) return;
    const height = panel.getBoundingClientRect().height;
    if (height < 40) return;
    this.friendChatLogicalHeight = height / scale;
  }

  private applyFriendChatPanelHeight(): void {
    if (this.menuState?.screen !== 'friend-chat') return;
    const logical = this.friendChatLogicalHeight;
    const panel = this.modal?.querySelector<HTMLElement>('[data-menu-panel]');
    if (!panel || logical === undefined) return;
    panel.style.height = `calc(${logical}px * var(--mc-ui-scale, 3))`;
  }

  /** Same open chat: refresh heading and presence without rebuilding the log or composer. */
  private tryPatchFriendChat(state: ServerMenuMessage): boolean {
    if (state.screen !== 'friend-chat' || !state.activeFriendId || !this.modal) return false;
    const body = this.modal.querySelector<HTMLElement>('[data-menu-screen="friend-chat"]');
    if (!body || body.dataset.friendId !== state.activeFriendId) return false;
    const heading = body.querySelector('.mc-menu-heading');
    if (heading) heading.textContent = `Чат с ${state.activeFriendName ?? ''}`;
    const online = state.activeFriendOnline === true;
    const dot = body.querySelector('.mc-status-dot');
    dot?.classList.toggle('is-online', online);
    dot?.classList.toggle('is-offline', !online);
    const presence = body.querySelector('[data-friend-chat-presence]');
    if (presence) {
      presence.textContent = online ? 'Онлайн' : 'Оффлайн';
      presence.classList.toggle('mc-menu-online', online);
      presence.classList.toggle('mc-menu-offline', !online);
    }
    return true;
  }

  private friendChatLog(): HTMLElement | null {
    return this.modal?.querySelector<HTMLElement>('[data-friend-chat-log]') ?? null;
  }

  private friendChatInput(): HTMLInputElement | null {
    return this.modal?.querySelector<HTMLInputElement>('[data-friend-chat-input]') ?? null;
  }

  private captureFriendChatScroll(): { scrollTop: number; scrollHeight: number; clientHeight: number; pinned: boolean } | undefined {
    const log = this.friendChatLog();
    if (!log) return undefined;
    return {
      scrollTop: log.scrollTop,
      scrollHeight: log.scrollHeight,
      clientHeight: log.clientHeight,
      pinned: chatScrollPinnedToBottom(log.scrollTop, log.scrollHeight, log.clientHeight),
    };
  }

  private restoreFriendChatDraft(): void {
    const input = this.friendChatInput();
    const friendId = this.menuState?.activeFriendId;
    if (!input || !friendId) return;
    const draft = this.friendChatComposer.drafts.get(friendId);
    if (draft === undefined) return;
    input.value = draft;
  }

  private bindFriendChatComposer(): void {
    const input = this.friendChatInput();
    if (input) {
      watchFieldComposition(input);
      input.addEventListener('pointerdown', (event) => event.stopPropagation());
      input.addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (event.isComposing || event.key === 'Process') return;
        if (event.key !== 'Enter' || event.shiftKey) return;
        event.preventDefault();
        this.submitFriendChat();
      });
      input.addEventListener('keyup', (event) => event.stopPropagation());
      input.addEventListener('input', () => {
        const friendId = this.menuState?.activeFriendId;
        if (!friendId) return;
        noteFriendChatDraft(this.friendChatComposer, friendId, input.value);
      });
    }
    const log = this.friendChatLog();
    log?.addEventListener('scroll', () => {
      const view = this.friendChat;
      if (!view || !view.hasMore || view.loadingOlder || view.messages.length === 0) return;
      if (log.scrollHeight <= log.clientHeight + 1) return;
      if (!chatShouldRequestOlder(log.scrollTop)) return;
      const oldest = view.messages[0];
      if (!oldest) return;
      view.loadingOlder = true;
      this.menuActions?.sendDirect?.({
        type: 'direct_message_action',
        action: 'history',
        friendId: view.friendId,
        beforeSeq: oldest.seq,
      });
    });
  }

  private submitFriendChat(): void {
    const input = this.friendChatInput();
    const friendId = this.menuState?.activeFriendId;
    if (!input || !friendId) return;
    if (friendChatSendAlreadyPending(this.friendChatComposer, friendId)) return;
    const clientRequestId = crypto.randomUUID?.()
      ?? `dm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    trackFriendChatSend(this.friendChatComposer, friendId, clientRequestId);
    this.menuActions?.sendDirect?.({
      type: 'direct_message_action',
      action: 'send',
      friendId,
      text: input.value,
      clientRequestId,
    });
  }

  private paintFriendChatLog(
    reason: 'replace' | 'append' | 'prepend' | 'restore',
    preserved?: { scrollTop: number; scrollHeight: number; clientHeight: number; pinned: boolean },
  ): void {
    const log = this.friendChatLog();
    const view = this.friendChat;
    if (!log || !view) return;
    const before = preserved ?? {
      scrollTop: log.scrollTop,
      scrollHeight: log.scrollHeight,
      clientHeight: log.clientHeight,
      pinned: chatScrollPinnedToBottom(log.scrollTop, log.scrollHeight, log.clientHeight),
    };
    const selfId = this.menuActions?.selfId ?? '';
    if (view.messages.length === 0) {
      log.innerHTML = `<p class="mc-friend-chat-empty">${this.escape(DIRECT_MESSAGE_EMPTY_HISTORY)}</p>`;
    } else {
      log.innerHTML = view.messages
        .map((message) => friendChatMessageHtml(message, selfId, (value) => this.escape(value)))
        .join('');
    }
    const nextTop = planDirectMessageScroll({
      reason,
      pinnedToBottom: reason === 'replace' ? true : before.pinned,
      scrollTop: before.scrollTop,
      scrollHeight: before.scrollHeight,
      nextScrollHeight: log.scrollHeight,
    });
    log.scrollTop = nextTop;
    if (reason === 'replace') {
      const pin = () => {
        if (!log.isConnected) return;
        log.scrollTop = log.scrollHeight;
      };
      requestAnimationFrame(pin);
    }
  }

  private showFriendChatError(text: string): void {
    const line = this.modal?.querySelector<HTMLElement>('[data-friend-chat-error]');
    if (!line) return;
    if (!text) {
      line.hidden = true;
      line.textContent = '';
      return;
    }
    line.hidden = false;
    line.textContent = text;
    line.classList.toggle('is-warn', text === CHAT_COOLDOWN_MESSAGE || isTeleportRestrictionMessage(text));
  }

  private clearSettledFriendChatInput(friendId: string): void {
    if (!directMessageTargetsOpenChat(this.menuState?.screen, this.menuState?.activeFriendId, friendId)) return;
    const input = this.friendChatInput();
    if (input) input.value = '';
  }

  /**
   * Same menu screen: refresh lists, counts, and messages around the focused field.
   * A different screen, or another claim, rebuilds so the old draft cannot leak.
   */
  private tryPatchMenuBody(state: ServerMenuMessage): boolean {
    if (state.screen === 'friend-chat' || state.screen === 'dm-review') return false;
    const live = this.modal?.querySelector<HTMLElement>('.mc-menu-body');
    if (!live) return false;
    const fresh = parseMarkup(menuBodyHtml(state, (value) => this.escape(value)));
    const liveScreen = live.getAttribute('data-menu-screen');
    const freshScreen = fresh.getAttribute('data-menu-screen');
    if (!liveScreen || liveScreen !== freshScreen || liveScreen !== state.screen) return false;
    if ((live.dataset.menuContext ?? '') !== (fresh.dataset.menuContext ?? '')) return false;
    patchPreservingFocus(live, fresh, document.activeElement, (current, incoming) => {
      this.syncEchoField(current, incoming, false);
    });
    this.reconcileDonateLocalState();
    this.prefillReferralCode();
    this.applyLocalReferralLink();
    settleReferralIntent(state.referral);
    return true;
  }

  /** Applied nick color comes from the server. A picked swatch stays until confirm, reset, or leave. */
  private reconcileDonateLocalState(): void {
    const screen = this.menuState?.screen;
    const choices = this.menuState?.donate?.nickChoices ?? [];
    if (screen !== 'donate-color' || (this.pendingNickColor !== null && !choices.includes(this.pendingNickColor))) {
      this.pendingNickColor = null;
    } else if (this.pendingNickColor !== null && this.menuState?.donate?.nickColor === this.pendingNickColor) {
      this.pendingNickColor = null;
    }
    this.paintPendingNickColor();
    if ((screen === 'donate-invsee' || screen === 'donate-invsee-op') && this.modal) {
      applyDonatePlayerFilter(this.modal);
    }
  }

  private paintPendingNickColor(): void {
    if (!this.modal || this.menuState?.screen !== 'donate-color') return;
    const pick = this.modal.querySelector<HTMLElement>('[data-donate-color-pick]');
    if (!pick) {
      this.pendingNickColor = null;
      return;
    }
    const id = this.pendingNickColor;
    const preview = this.modal.querySelector<HTMLElement>('[data-donate-preview]');
    if (!id) {
      delete pick.dataset.selected;
      for (const entry of this.modal.querySelectorAll<HTMLElement>('[data-donate-swatch]')) {
        entry.classList.remove('is-selected');
      }
      const applied = this.menuState.donate?.nickColor;
      if (preview && applied && isDonationColorId(applied)) preview.style.color = DONATION_COLORS[applied];
      return;
    }
    pick.dataset.selected = id;
    if (preview && isDonationColorId(id)) preview.style.color = DONATION_COLORS[id];
    for (const entry of this.modal.querySelectorAll<HTMLElement>('[data-donate-swatch]')) {
      entry.classList.toggle('is-selected', entry.dataset.donateSwatch === id);
    }
  }

  private resetFieldEcho(root: ParentNode): void {
    this.fieldEcho.clear();
    for (const field of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      const key = echoFieldKey(field);
      if (!key) continue;
      this.fieldEcho.set(key, { echo: field.value, pending: null });
    }
  }

  private noteFieldSend(field: HTMLInputElement | HTMLTextAreaElement, sent = field.value): void {
    const key = echoFieldKey(field);
    if (!key) return;
    const slot = this.fieldEcho.get(key) ?? { echo: '', pending: null };
    slot.pending = sent;
    this.fieldEcho.set(key, slot);
  }

  private applyEchoValue(
    live: HTMLInputElement | HTMLTextAreaElement,
    server: string,
    rejected: boolean,
  ): void {
    const fresh = document.createElement(live.tagName.toLowerCase()) as HTMLInputElement;
    fresh.value = server;
    const key = echoFieldKey(live);
    if (key) fresh.setAttribute(key, '');
    this.syncEchoField(live, fresh, rejected);
  }

  private syncEchoField(
    live: HTMLInputElement | HTMLTextAreaElement,
    fresh: HTMLInputElement | HTMLTextAreaElement,
    rejected: boolean,
  ): void {
    const key = echoFieldKey(live);
    if (!key) return;
    const slot = this.fieldEcho.get(key) ?? { echo: fresh.value, pending: null };
    const planned = planAuthoritativeField({
      focused: document.activeElement === live,
      composing: fieldIsComposing(live),
      current: live.value,
      server: fresh.value,
      lastEcho: slot.echo,
      pendingSent: slot.pending,
      rejectedPending: rejected,
    });
    if (planned.value !== live.value) live.value = planned.value;
    this.fieldEcho.set(key, { echo: planned.lastEcho, pending: planned.pendingSent });
  }

  private captureMenuInputFocus(): { selector: string; value: string; start: number; end: number } | undefined {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement) || !this.modal?.contains(el)) return undefined;
    const selector = el.hasAttribute('data-menu-home-name') ? '[data-menu-home-name]'
      : el.hasAttribute('data-menu-friend-name') ? '[data-menu-friend-name]'
        : el.hasAttribute('data-menu-claim-name') ? '[data-menu-claim-name]'
          : el.hasAttribute('data-menu-claim-member') ? '[data-menu-claim-member]'
            : el.hasAttribute('data-menu-trade-name') ? '[data-menu-trade-name]'
              : el.hasAttribute('data-friend-chat-input') ? '[data-friend-chat-input]'
                : undefined;
    if (!selector) return undefined;
    return {
      selector,
      value: el.value,
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }

  private restoreMenuInputFocus(
    keep: { selector: string; value: string; start: number; end: number } | undefined,
  ): void {
    if (!keep || !this.modal) return;
    const input = this.modal.querySelector<HTMLInputElement>(keep.selector);
    if (!input) return;
    input.value = keep.value;
    input.focus();
    try { input.setSelectionRange(keep.start, keep.end); } catch { /* ignore */ }
  }

  private bindGameMenuChrome(): void {
    this.bindOverlayPointerShield(this.modal!);
    this.modal!.querySelector('[data-ui="close"]')?.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.menuActions?.close();
    });
    const bindDraft = (selector: string, send: (value: string) => void) => {
      const input = this.modal!.querySelector<HTMLInputElement>(selector);
      if (input) watchFieldComposition(input);
      input?.addEventListener('pointerdown', (event) => event.stopPropagation());
      input?.addEventListener('keydown', (event) => event.stopPropagation());
      input?.addEventListener('keyup', (event) => event.stopPropagation());
      input?.addEventListener('input', () => {
        this.noteFieldSend(input);
        send(input.value);
      });
    };
    bindDraft('[data-menu-home-name]', (name) => this.menuActions?.send({ type: 'menu_action', action: 'set_home_name', name }));
    bindDraft('[data-menu-friend-name]', (name) => this.menuActions?.send({ type: 'menu_action', action: 'set_friend_name', name }));
    bindDraft('[data-menu-claim-name]', (name) => this.menuActions?.send({ type: 'menu_action', action: 'set_claim_name', name }));
    bindDraft('[data-menu-claim-member]', (name) => this.menuActions?.send({ type: 'menu_action', action: 'set_claim_member', name }));
    bindDraft('[data-menu-trade-name]', (name) => this.menuActions?.send({ type: 'menu_action', action: 'set_trade_name', name }));
    for (const field of this.modal!.querySelectorAll<HTMLElement>('[data-donate-field]')) {
      watchFieldComposition(field);
      field.addEventListener('pointerdown', (event) => event.stopPropagation());
      field.addEventListener('keydown', (event) => event.stopPropagation());
      field.addEventListener('keyup', (event) => event.stopPropagation());
    }
    this.modal!.querySelector<HTMLInputElement>('[data-donate-search]')?.addEventListener('input', () => {
      applyDonatePlayerFilter(this.modal!);
    });
    this.bindFriendChatComposer();
    const lists = this.modal!.querySelectorAll<HTMLElement>('.mc-menu-list, .mc-friend-chat-log');
    for (const list of lists) {
      list.addEventListener('wheel', (event) => {
        event.stopPropagation();
        list.scrollTop += event.deltaY;
        event.preventDefault();
      }, { passive: false });
    }
    this.modal!.addEventListener('click', (event) => {
      event.stopPropagation();
      const actions = this.menuActions;
      const current = this.menuState;
      if (!actions || !current) return;
      const target = event.target as HTMLElement;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.closest('input, textarea, label')) {
        return;
      }
      if (target.closest('[data-ui="close"]')) {
        event.preventDefault();
        actions.close();
        return;
      }
      const copy = target.closest<HTMLElement>('[data-referral-copy]');
      if (copy?.dataset.referralCopy) {
        if (copy instanceof HTMLButtonElement && copy.disabled) return;
        event.preventDefault();
        const value = copy.dataset.referralValue ?? '';
        void this.copyReferralValue(value);
        return;
      }
      const open = target.closest<HTMLElement>('[data-menu-open]');
      if (open?.dataset.menuOpen) {
        if (open instanceof HTMLButtonElement && open.disabled) return;
        event.preventDefault();
        const id = open.dataset.menuOpen;
        if (id === 'spawn') actions.send({ type: 'menu_action', action: 'spawn' });
        else if (id === 'rating') actions.send({ type: 'menu_action', action: 'open', screen: 'rating' });
        else if (isGameMenuScreenKind(id) && id !== 'closed') {
          const code = id === 'friends-invites' ? referralIntentCode() : undefined;
          actions.send({ type: 'menu_action', action: 'open', screen: id, ...(code ? { name: code } : {}) });
        }
        return;
      }
      const home = target.closest<HTMLElement>('[data-menu-home]');
      if (home?.dataset.menuHome) {
        actions.send({ type: 'menu_action', action: 'home_teleport', name: home.dataset.menuHome });
        return;
      }
      const homeDelete = target.closest<HTMLElement>('[data-menu-home-delete]');
      if (homeDelete?.dataset.menuHomeDelete) {
        actions.send({ type: 'menu_action', action: 'home_delete', name: homeDelete.dataset.menuHomeDelete });
        return;
      }
      const friendAccept = target.closest<HTMLElement>('[data-menu-friend-accept]');
      if (friendAccept?.dataset.menuFriendAccept) {
        actions.send({ type: 'menu_action', action: 'friends_accept', requestId: friendAccept.dataset.menuFriendAccept });
        return;
      }
      const friendReject = target.closest<HTMLElement>('[data-menu-friend-reject]');
      if (friendReject?.dataset.menuFriendReject) {
        actions.send({ type: 'menu_action', action: 'friends_reject', requestId: friendReject.dataset.menuFriendReject });
        return;
      }
      const friendTp = target.closest<HTMLElement>('[data-menu-friend-tp]');
      if (friendTp?.dataset.menuFriendTp) {
        actions.send({ type: 'menu_action', action: 'friends_teleport', playerId: friendTp.dataset.menuFriendTp });
        return;
      }
      const friendDelete = target.closest<HTMLElement>('[data-menu-friend-delete]');
      if (friendDelete?.dataset.menuFriendDelete) {
        actions.send({ type: 'menu_action', action: 'friends_delete', playerId: friendDelete.dataset.menuFriendDelete });
        return;
      }
      const friendChat = target.closest<HTMLElement>('[data-menu-friend-chat]');
      if (friendChat?.dataset.menuFriendChat) {
        actions.send({ type: 'menu_action', action: 'friends_chat', playerId: friendChat.dataset.menuFriendChat });
        return;
      }
      if (target.closest('[data-friend-chat-send]')) {
        event.preventDefault();
        this.submitFriendChat();
        return;
      }
      const tp = target.closest<HTMLElement>('[data-menu-tp]');
      if (tp?.dataset.menuTp) {
        actions.send({ type: 'menu_action', action: 'friends_set_tp', enabled: tp.dataset.menuTp === 'on' });
        return;
      }
      const claim = target.closest<HTMLElement>('[data-menu-claim]');
      if (claim?.dataset.menuClaim) {
        actions.send({ type: 'menu_action', action: 'claim_open', claimId: claim.dataset.menuClaim });
        return;
      }
      const claimKick = target.closest<HTMLElement>('[data-menu-claim-kick]');
      if (claimKick?.dataset.menuClaimKick) {
        actions.send({ type: 'menu_action', action: 'claim_remove_member', playerId: claimKick.dataset.menuClaimKick });
        return;
      }
      const claimPvp = target.closest<HTMLElement>('[data-menu-claim-pvp]');
      if (claimPvp?.dataset.menuClaimPvp) {
        actions.send({ type: 'menu_action', action: 'claim_set_pvp', enabled: claimPvp.dataset.menuClaimPvp === 'on' });
        return;
      }
      const tradeNearby = target.closest<HTMLElement>('[data-menu-trade-nearby]');
      if (tradeNearby?.dataset.menuTradeNearby) {
        actions.send({ type: 'menu_action', action: 'trade_request', name: tradeNearby.dataset.menuTradeNearby });
        return;
      }
      const tradeAccept = target.closest<HTMLElement>('[data-menu-trade-accept]');
      if (tradeAccept?.dataset.menuTradeAccept) {
        actions.send({ type: 'menu_action', action: 'trade_accept', requestId: tradeAccept.dataset.menuTradeAccept });
        return;
      }
      const duelChallenge = target.closest<HTMLElement>('[data-menu-duel-challenge]');
      if (duelChallenge?.dataset.menuDuelChallenge) {
        if (duelChallenge instanceof HTMLButtonElement && duelChallenge.disabled) return;
        actions.send({ type: 'menu_action', action: 'duel_challenge', playerId: duelChallenge.dataset.menuDuelChallenge });
        return;
      }
      const duelAccept = target.closest<HTMLElement>('[data-menu-duel-accept]');
      if (duelAccept?.dataset.menuDuelAccept) {
        if (duelAccept instanceof HTMLButtonElement && duelAccept.disabled) return;
        actions.send({ type: 'menu_action', action: 'duel_accept', requestId: duelAccept.dataset.menuDuelAccept });
        return;
      }
      const duelDecline = target.closest<HTMLElement>('[data-menu-duel-decline]');
      if (duelDecline?.dataset.menuDuelDecline) {
        if (duelDecline instanceof HTMLButtonElement && duelDecline.disabled) return;
        actions.send({ type: 'menu_action', action: 'duel_decline', requestId: duelDecline.dataset.menuDuelDecline });
        return;
      }
      const tradeReject = target.closest<HTMLElement>('[data-menu-trade-reject]');
      if (tradeReject?.dataset.menuTradeReject) {
        actions.send({ type: 'menu_action', action: 'trade_reject', requestId: tradeReject.dataset.menuTradeReject });
        return;
      }
      const ratingKind = target.closest<HTMLElement>('[data-menu-rating]');
      if (ratingKind?.dataset.menuRating) {
        actions.send({ type: 'menu_action', action: 'rating_set', ratingKind: ratingKind.dataset.menuRating });
        return;
      }
      const ratingPage = target.closest<HTMLElement>('[data-menu-rating-page]');
      if (ratingPage?.dataset.menuRatingPage === 'prev' && (current.ratingPage ?? 1) > 1) {
        actions.send({ type: 'menu_action', action: 'rating_page', page: (current.ratingPage ?? 1) - 1 });
        return;
      }
      if (ratingPage?.dataset.menuRatingPage === 'next' && (current.ratingPage ?? 1) < (current.ratingTotalPages ?? 1)) {
        actions.send({ type: 'menu_action', action: 'rating_page', page: (current.ratingPage ?? 1) + 1 });
        return;
      }
      const swatch = target.closest<HTMLElement>('[data-donate-swatch]');
      if (swatch?.dataset.donateSwatch) {
        const choices = current.donate?.nickChoices ?? [];
        if (!choices.includes(swatch.dataset.donateSwatch)) return;
        this.pendingNickColor = swatch.dataset.donateSwatch;
        this.paintPendingNickColor();
        return;
      }
      const button = target.closest<HTMLElement>('[data-menu-action]');
      const kind = button?.dataset.menuAction;
      if (!kind || !isMenuActionKind(kind)) return;
      if (button instanceof HTMLButtonElement && button.disabled) return;
      event.preventDefault();
      if (kind === 'home_create') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-menu-home-name]')?.value ?? current.homeNameText;
        actions.send({ type: 'menu_action', action: 'home_create', name });
        return;
      }
      if (kind === 'friends_request') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-menu-friend-name]')?.value ?? current.friendNameText;
        actions.send({ type: 'menu_action', action: 'friends_request', name });
        return;
      }
      if (kind === 'referral_accept') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-referral-code-input]')?.value ?? current.referral?.codeDraft ?? '';
        actions.send({ type: 'menu_action', action: 'referral_accept', name });
        return;
      }
      if (kind === 'referral_refresh' || kind === 'referral_claim') {
        const page = Number(button?.dataset.referralPage);
        actions.send({
          type: 'menu_action',
          action: kind,
          ...(Number.isInteger(page) && page > 0 ? { page } : {}),
        });
        return;
      }
      if (kind === 'claim_rename') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-menu-claim-name]')?.value ?? current.claimNameText;
        actions.send({ type: 'menu_action', action: 'claim_rename', name });
        return;
      }
      if (kind === 'claim_add_member') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-menu-claim-member]')?.value ?? current.claimMemberText;
        actions.send({ type: 'menu_action', action: 'claim_add_member', name });
        return;
      }
      if (kind === 'trade_request') {
        const name = this.modal?.querySelector<HTMLInputElement>('[data-menu-trade-name]')?.value ?? current.tradeNameText;
        actions.send({ type: 'menu_action', action: 'trade_request', name });
        return;
      }
      if (kind === 'donate_color') {
        if (button?.dataset.donateColor === 'reset') {
          this.pendingNickColor = null;
          this.paintPendingNickColor();
          actions.send({ type: 'menu_action', action: 'donate_color', color: 'reset', name: 'reset' });
          return;
        }
        const selected = this.pendingNickColor;
        const choices = current.donate?.nickChoices ?? [];
        if (!selected || !choices.includes(selected)) {
          this.pendingNickColor = null;
          const note = this.modal?.querySelector<HTMLElement>('[data-menu-message]');
          if (note) {
            note.hidden = false;
            note.textContent = 'Выберите цвет.';
          }
          return;
        }
        actions.send({ type: 'menu_action', action: 'donate_color', color: selected, name: selected });
        return;
      }
      if (kind === 'donate_announce') {
        const text = this.modal?.querySelector<HTMLTextAreaElement>('[data-donate-announce]')?.value ?? '';
        actions.send({ type: 'menu_action', action: 'donate_announce', text });
        return;
      }
      if (kind === 'donate_tp') {
        const raw = (selector: string) => this.modal?.querySelector<HTMLInputElement>(selector)?.value.trim() ?? '';
        const x = Number(raw('[data-donate-x]'));
        const y = Number(raw('[data-donate-y]'));
        const z = Number(raw('[data-donate-z]'));
        if (!raw('[data-donate-x]') || !raw('[data-donate-y]') || !raw('[data-donate-z]') || ![x, y, z].every(Number.isFinite)) {
          const note = this.modal?.querySelector<HTMLElement>('[data-menu-message]');
          if (note) {
            note.hidden = false;
            note.textContent = 'Введите координаты X, Y и Z.';
          }
          return;
        }
        actions.send({ type: 'menu_action', action: 'donate_tp', x, y, z });
        return;
      }
      if (kind === 'donate_invsee' || kind === 'donate_invseeop') {
        const name = button?.dataset.donatePlayer;
        if (!name) return;
        actions.send({ type: 'menu_action', action: kind, name });
        return;
      }
      if (kind === 'donate_kit') {
        const name = button?.dataset.donateKit;
        if (!name) return;
        actions.send({ type: 'menu_action', action: 'donate_kit', name });
        return;
      }
      if (kind === 'donate_pet') {
        const name = button?.dataset.donatePet;
        if (!name) return;
        actions.send({ type: 'menu_action', action: 'donate_pet', name });
        return;
      }
      actions.send({ type: 'menu_action', action: kind });
    });
  }

  /** Same trade session: both offers, ready state, and buttons update around the money field. */
  private tryPatchTrade(): boolean {
    const state = this.tradeState;
    if (!state || state.screen !== 'session' || !this.modal) return false;
    const live = this.modal.querySelector<HTMLElement>('[data-trade-screen="session"]');
    if (!live) return false;
    if ((live.dataset.tradeId ?? '') !== (state.tradeId ?? '')) return false;
    if ((live.dataset.partnerId ?? '') !== (state.partnerId ?? '')) return false;
    const fresh = parseMarkup(tradeWindowChrome(state, (value) => this.escape(value), {
      self: this.tradeSlotCells(state.selfSlots, 'self'),
      partner: this.tradeSlotCells(state.partnerSlots, 'partner'),
      inventory: this.tradeInventoryCells(state),
    }));
    const rejected = state.message === TRADE_MONEY_ERROR;
    patchPreservingFocus(live, fresh, document.activeElement, (current, incoming) => {
      this.syncEchoField(current, incoming, rejected && echoFieldKey(current) === 'data-trade-money');
    });
    return true;
  }

  private renderTrade(): void {
    const state = this.tradeState;
    const actions = this.tradeActions;
    if (!state || !actions || state.screen === 'closed') return;
    if (this.tryPatchTrade()) return;
    const liveTrade = this.modal?.querySelector<HTMLElement>('[data-trade-screen="session"]');
    const sameTrade = (liveTrade?.dataset.tradeId ?? '') === (state.tradeId ?? '')
      && (liveTrade?.dataset.partnerId ?? '') === (state.partnerId ?? '');
    const keep = sameTrade ? this.captureTradeInputFocus() : undefined;
    const { scale, logicalWidth } = tradeLayout(readLiveInterfaceField());
    this.itemTooltip?.dispose();
    this.itemTooltip = undefined;
    this.resetOverlayModal();
    this.modal!.innerHTML = `
      <div class="mc-stage trade-stage" style="${overlayStageStyle(scale, logicalWidth)}">
        <div class="mc-panel trade-scroll" data-container-kind="chest">
          ${tradeWindowChrome(state, (value) => this.escape(value), {
            self: this.tradeSlotCells(state.selfSlots, 'self'),
            partner: this.tradeSlotCells(state.partnerSlots, 'partner'),
            inventory: this.tradeInventoryCells(state),
          })}
        </div>
        <div class="mc-container-side-rail trade-rail">
          ${this.closeButtonHtml()}
          <button type="button" class="mc-ah-btn" data-trade-split aria-pressed="false" aria-label="Взять половину или положить один предмет">½ / 1</button>
          <div id="cursor-stack" style="pointer-events:none"></div>
        </div>
        <div class="mc-item-tooltip"></div>
      </div>`;
    this.bindTradeChrome();
    this.resetFieldEcho(this.modal!);
    this.restoreTradeInputFocus(keep);
  }

  private tradeStack(value: unknown): ItemStack | null {
    try {
      return parseSerializedItemStack(value);
    } catch {
      return null;
    }
  }

  private tradeSlotCells(slots: readonly unknown[] | undefined, side: 'self' | 'partner'): string {
    return Array.from({ length: tradeSlotCount() }, (_unused, index) => {
      const stack = this.tradeStack(slots?.[index]);
      const attr = side === 'self' ? ` data-trade-slot="${index}"` : '';
      return `<div${attr}>${this.slotHtml(stack, `trade-${side}-${index}`)}</div>`;
    }).join('');
  }

  private tradeInventoryCells(state: ServerTradeMessage): string {
    const slots = state.inventorySlots ?? [];
    const cell = (index: number) => {
      const stack = this.tradeStack(slots[index]);
      return `<div data-trade-inv="${index}">${this.slotHtml(stack, `trade-inv-${index}`, index === state.selectedSlot)}</div>`;
    };
    const main = Array.from({ length: 27 }, (_unused, index) => cell(index + 9)).join('');
    const hotbar = Array.from({ length: 9 }, (_unused, index) => cell(index)).join('');
    return `<div class="mc-grid mc-grid-9">${main}</div>
    <div class="mc-grid mc-grid-9 mc-hotbar-row">${hotbar}</div>`;
  }

  private captureTradeInputFocus(): { value: string; start: number; end: number } | undefined {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement) || !this.modal?.contains(el) || !el.hasAttribute('data-trade-money')) {
      return undefined;
    }
    return {
      value: el.value,
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }

  private restoreTradeInputFocus(keep: { value: string; start: number; end: number } | undefined): void {
    if (!keep || !this.modal) return;
    const input = this.modal.querySelector<HTMLInputElement>('[data-trade-money]');
    if (!input) return;
    input.value = keep.value;
    input.focus();
    try { input.setSelectionRange(keep.start, keep.end); } catch { /* ignore */ }
  }

  private bindTradeChrome(): void {
    this.itemTooltip = attachItemTooltip(this.modal!);
    this.bindOverlayPointerShield(this.modal!);
    this.modal!.querySelector('[data-ui="close"]')?.addEventListener('click', () => this.tradeActions?.close());
    const money = this.modal!.querySelector<HTMLInputElement>('[data-trade-money]');
    if (money) watchFieldComposition(money);
    money?.addEventListener('pointerdown', (event) => event.stopPropagation());
    money?.addEventListener('keydown', (event) => event.stopPropagation());
    money?.addEventListener('keyup', (event) => event.stopPropagation());
    money?.addEventListener('input', () => {
      const digits = money.value.replace(/[^\d]/g, '');
      if (money.value !== digits) money.value = digits;
      this.noteFieldSend(money, digits || '0');
      this.tradeActions?.send({ type: 'trade_action', action: 'set_money', tradeId: this.tradeState?.tradeId, money: digits || '0' });
    });
    const modal = this.modal!;
    const split = modal.querySelector<HTMLButtonElement>('[data-trade-split]')!;
    split.onclick = () => split.setAttribute('aria-pressed', String(split.getAttribute('aria-pressed') !== 'true'));
    const cursor = modal.querySelector<HTMLElement>('#cursor-stack')!;
    const follow = (event: MouseEvent): void => {
      const position = cursorStackClientPosition(event.clientX, event.clientY, 'mouse');
      cursor.style.left = `${position.left}px`;
      cursor.style.top = `${position.top}px`;
    };
    modal.addEventListener('pointermove', follow);
    const clickCell = (event: MouseEvent, button: 'left' | 'right'): boolean => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-trade-inv], [data-trade-slot]');
      if (!cell) return false;
      follow(event);
      const target = cell.dataset.tradeInv !== undefined
        ? { slot: Number(cell.dataset.tradeInv) } : { tradeSlot: Number(cell.dataset.tradeSlot) };
      this.tradeActions?.send({ type: 'trade_action', action: 'click_slot', tradeId: this.tradeState?.tradeId, button, ...target });
      return true;
    };
    modal.addEventListener('contextmenu', event => {
      if (!this.touchControls) clickCell(event, 'right');
    });
    modal.addEventListener('click', (event) => {
      const actions = this.tradeActions;
      if (!actions) return;
      if (clickCell(event, split.getAttribute('aria-pressed') === 'true' ? 'right' : 'left')) return;
      const target = event.target as HTMLElement;
      const button = target.closest<HTMLElement>('[data-trade-action]');
      const kind = button?.dataset.tradeAction;
      if (!kind) return;
      if (button instanceof HTMLButtonElement && button.disabled) return;
      actions.send({ type: 'trade_action', tradeId: this.tradeState?.tradeId, action: kind as ClientTradeActionMessage['action'] });
    });
  }

  private bindOnlineNickname(actions: OnlineServersActions, currentNickname?: string): void {
    const form = this.screen?.querySelector<HTMLFormElement>('#online-nickname-form');
    const input = this.screen?.querySelector<HTMLInputElement>('#online-nickname');
    const button = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
    const message = this.screen?.querySelector<HTMLElement>('#online-nickname-message');
    if (!form || !input || !button || !message) return;
    let saved = currentNickname ?? '';
    input.value = saved;
    let savedFlashTimer: number | undefined;
    const paint = (submitError?: string, savedFlash = false): void => {
      const state = onlineNicknameMessage({
        draft: input.value,
        saved: saved || undefined,
        submitError,
        savedFlash,
      });
      button.disabled = !state.canSave;
      message.textContent = state.text;
      message.classList.toggle('is-error', state.tone === 'error');
      message.classList.toggle('is-saved', state.tone === 'saved');
      if (state.tone === 'error') {
        message.setAttribute('role', 'alert');
        input.setAttribute('aria-invalid', 'true');
      } else {
        message.removeAttribute('role');
        input.removeAttribute('aria-invalid');
      }
    };
    const clearFlash = (): void => {
      if (savedFlashTimer === undefined) return;
      window.clearTimeout(savedFlashTimer);
      savedFlashTimer = undefined;
    };
    input.addEventListener('input', () => {
      clearFlash();
      paint();
    });
    const submit = (): void => {
      clearFlash();
      const draft = input.value;
      const error = playerNicknameError(draft);
      if (error) {
        paint(error);
        return;
      }
      if (draft === saved) {
        paint();
        return;
      }
      const result = actions.saveNickname(draft);
      if (!result.ok) {
        paint(result.error);
        return;
      }
      saved = result.name;
      input.value = result.name;
      paint(undefined, true);
      savedFlashTimer = window.setTimeout(() => {
        savedFlashTimer = undefined;
        if (!input.isConnected) return;
        paint();
      }, 1600);
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submit();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !button.disabled) return;
      event.preventDefault();
      submit();
    });
    paint();
  }

  private bindSkinPreviewDrag(canvas: HTMLCanvasElement, actions: SkinSelectorActions): void {
    const drag = new SkinPreviewDragTracker();
    const stop = (pointerId: number): void => {
      if (!drag.end(pointerId)) return;
      canvas.classList.remove('is-dragging');
      actions.setPreviewRotationActive(false);
    };
    canvas.addEventListener('pointerdown', (event) => {
      if (!drag.begin(event)) return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('is-dragging');
      actions.setPreviewRotationActive(true);
    });
    canvas.addEventListener('pointermove', (event) => {
      const delta = drag.move(event);
      if (delta === undefined || delta === 0) return;
      actions.rotatePreview(delta);
    });
    canvas.addEventListener('pointerup', (event) => stop(event.pointerId));
    canvas.addEventListener('pointercancel', (event) => stop(event.pointerId));
    canvas.addEventListener('lostpointercapture', (event) => stop(event.pointerId));
  }

  private settingRange(label: string, name: string, min: number, max: number, step: number, value: number): string {
    return `<label class="setting-row"><span><strong>${label}</strong><output data-setting-output="${name}">${formatSettingValue(name, value)}</output></span><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" /></label>`;
  }

  private readSettingsForm(form: HTMLFormElement): ClientSettings {
    const data = new FormData(form);
    return {
      volume: Number(data.get('volume')),
      sensitivity: Number(data.get('sensitivity')),
      renderDistance: Number(data.get('renderDistance')),
      fov: Number(data.get('fov')),
      clouds: readCloudSetting(data.get('clouds')),
      controlMode: readControlMode(data.get('controlMode')),
    };
  }

  private captureSettingsDraft(): void {
    const form = this.screen?.querySelector<HTMLFormElement>('#settings-form');
    if (!form) return;
    this.settingsDraft = this.readSettingsForm(form);
  }

  private bindWikiScreen(): void {
    const article = this.screen?.querySelector<HTMLElement>('.wiki-article');
    const search = this.screen?.querySelector<HTMLInputElement>('[data-wiki-search]');
    const select = this.screen?.querySelector<HTMLSelectElement>('[data-wiki-select]');
    if (!article) return;

    const visibleSections = (): HTMLElement[] =>
      [...article.querySelectorAll<HTMLElement>('[data-wiki-section]')].filter((section) => !section.hidden);

    const setActive = (id: string): void => {
      for (const item of this.screen?.querySelectorAll<HTMLElement>('[data-wiki-target]') ?? []) {
        const active = Boolean(id) && item.dataset.wikiTarget === id && !item.hidden;
        item.classList.toggle('is-active', active);
        if (active) item.scrollIntoView({ block: 'nearest' });
      }
      if (select && id && select.value !== id) select.value = id;
    };

    const scrollToSection = (id: string): void => {
      const section = article.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
      if (!section || section.hidden) return;
      const articleBox = article.getBoundingClientRect();
      const sectionBox = section.getBoundingClientRect();
      article.scrollTop += sectionBox.top - articleBox.top;
      setActive(id);
    };

    const updateActiveFromScroll = (): void => {
      const sections = visibleSections();
      if (!sections.length) {
        setActive('');
        return;
      }
      const articleTop = article.getBoundingClientRect().top;
      let current = sections[0]!.id;
      for (const section of sections) {
        if (section.getBoundingClientRect().top - articleTop <= 24) current = section.id;
      }
      setActive(current);
    };

    const applySearch = (query: string): void => {
      const needle = query.trim().toLocaleLowerCase('ru');
      const matches = filterGameWikiSections(GAME_WIKI_DOCUMENT.sections, query);
      const visible = new Set(matches.map((section) => section.id));
      const intro = article.querySelector<HTMLElement>('[data-wiki-intro]');
      const empty = article.querySelector<HTMLElement>('[data-wiki-empty]');
      if (intro) intro.hidden = needle.length > 0 && !GAME_WIKI_DOCUMENT.introSearchText.includes(needle);
      for (const section of article.querySelectorAll<HTMLElement>('[data-wiki-section]')) {
        section.hidden = !visible.has(section.dataset.wikiSection ?? '');
      }
      for (const item of this.screen?.querySelectorAll<HTMLElement>('[data-wiki-target]') ?? []) {
        item.hidden = !visible.has(item.dataset.wikiTarget ?? '');
      }
      if (select) {
        for (const option of select.options) option.hidden = !visible.has(option.value);
      }
      if (empty) empty.hidden = matches.length > 0;
      if (!needle) {
        updateActiveFromScroll();
        return;
      }
      if (matches[0]) {
        scrollToSection(matches[0].id);
        return;
      }
      article.scrollTop = 0;
      setActive('');
    };

    for (const item of this.screen?.querySelectorAll<HTMLButtonElement>('[data-wiki-target]') ?? []) {
      item.addEventListener('click', () => scrollToSection(item.dataset.wikiTarget ?? ''));
    }
    select?.addEventListener('change', () => scrollToSection(select.value));
    search?.addEventListener('input', () => applySearch(search.value));
    search?.addEventListener('keydown', (event) => event.stopPropagation());
    article.addEventListener('scroll', () => updateActiveFromScroll());
    const first = GAME_WIKI_DOCUMENT.sections[0]?.id;
    if (first) setActive(first);
  }

  private setScreen(html: string, onEscape?: () => void): void {
    this.removeScreen();
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    this.screen = template.content.firstElementChild as HTMLElement;
    this.onScreenEscape = onEscape;
    this.root.append(this.screen);
    this.setControlsSuppressed(true);
  }

  private removeScreen(): void {
    this.screen?.remove();
    this.screen = undefined;
    this.onScreenEscape = undefined;
  }

  private bindAction(action: string, callback: () => void): void {
    this.screen?.querySelector(`[data-action="${action}"]`)?.addEventListener('click', callback);
  }

  private paintSkinThumbs(): void {
    for (const canvas of this.screen?.querySelectorAll<HTMLCanvasElement>('[data-skin-thumb]') ?? []) {
      const skinId = canvas.dataset.skinThumb;
      const model = canvas.dataset.skinModel === 'slim' ? 'slim' : 'classic';
      if (!skinId) continue;
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        const context = canvas.getContext('2d');
        if (!context) return;
        drawSkinPortrait(context, image, model, canvas.width);
      };
      image.src = TextureAtlas.url(`player/skins/${skinId}`);
    }
  }

  private setControlsSuppressed(suppressed: boolean): void {
    this.root.parentElement?.classList.toggle('controls-suppressed', suppressed);
  }

  private escape(value: string): string {
    return value.replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]!);
  }
}
