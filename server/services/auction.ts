import { randomUUID } from 'node:crypto';
import { isRetiredItem } from '../../src/inventory/legacyItems';
import { displayNameFor } from '../../src/i18n/displayNames';
import {
  Inventory,
  canStacksMerge,
  cloneStack,
  parseSerializedItemStack,
  splitItemStack,
  type ItemStack,
} from '../../src/inventory';
import { getItemDefinition } from '../../src/items';
import {
  AUCTION_CATEGORIES,
  auctionCategoryOf,
  auctionUnitPrice,
  formatAuctionUnitPrice,
  isAuctionCategoryId,
  isAuctionSortId,
  type AuctionCategoryId,
  type AuctionSortId,
} from '../../src/items/auctionCategories';
import type { NetworkAuctionHistoryRow, NetworkAuctionListing, ServerAuctionMessage } from '../../shared/protocol';
import {
  AUCTION_HISTORY_UI_LIMIT,
  auctionHistoryTitle,
  formatHoursAgo,
  isAuctionHistoryFresh,
  isAuctionHistoryKind,
  type AuctionHistoryKind,
} from '../../shared/auctionHistory';
import type { NotificationCategory } from '../../shared/notifications';
import { formatMegacoins } from './economy';
import { AUCTION_FEE_BPS, auctionFee, auctionSellerPayout } from '../../shared/auctionFee';
import { isPromise, thenResult, type CurrencyPort, type EconomyCommandRequest } from '../economy/currencyPort';
import { isClientMoneyRequestId, MONEY_REQUEST_REQUIRED } from '../economy/moneyRequest';
import type { SettlementService } from '../settlements/service';
import { auctionClaimReceipt, auctionDeliveryReceipt, auctionListingReceipt, stackRecord } from '../settlements/receipts';
import type { ItemDurability } from '../settlements/durability';
import { SETTLEMENT_RECOVERING } from '../settlements/messages';
import type { JsonFileStore } from './jsonStore';

export const AUCTION_PLUGIN_NAME = 'auction';
export const AUCTION_DURATION_MS = 2 * 24 * 60 * 60 * 1000;
export const AUCTION_MAX_ACTIVE = 30;
export const AUCTION_MIN_PRICE = 10;
export const AUCTION_MAX_PRICE = 100_000_000;
export const AUCTION_PAGE_SIZE = 27;

export type AuctionView = 'browse' | 'sell' | 'list';

export type AuctionListingStatus =
  | 'PENDING_ESCROW'
  | 'ACTIVE'
  | 'SOLD'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'RELISTED'
  | 'CLAIMED';

export type AuctionScreen =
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

export interface AuctionListing {
  listingId: string;
  /**
   * Server-owned sale identity. One listing settlement, independent of buyer.
   * Not derived from `listingId` and not accepted from the client.
   */
  economySettlementId: string;
  sellerPlayerId: string;
  sellerName: string;
  item: ItemStack;
  price: number;
  createdAt: number;
  expiresAt: number;
  updatedAt: number;
  status: AuctionListingStatus;
  soldToPlayerId?: string;
  salePairId?: string;
}

export interface AuctionHistoryEntry {
  id: string;
  playerId: string;
  type: AuctionHistoryKind;
  itemId: string;
  quantity: number;
  totalPrice: number;
  timestamp: number;
  readonly fee?: number;
  readonly sellerPayout?: number;
}

export interface AuctionRuntime {
  notifyUnread?(playerId: string, category: NotificationCategory): void;
  /** Keeps an extracted stack when it cannot return to the seller inventory. */
  retainStack?(playerId: string, stack: ItemStack): boolean;
}

export interface AuctionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly listing?: AuctionListing;
  readonly previous?: AuctionListing;
}

/** Reads a listing result that the caller already knows is synchronous. */
export function syncAuction(result: AuctionResult | Promise<AuctionResult>): AuctionResult {
  if (isPromise(result)) throw new Error('auction operation is still pending');
  return result;
}

export interface AuctionQuery {
  readonly search?: string;
  readonly page?: number;
  readonly pageSize?: number;
  readonly excludeSellerId?: string;
  readonly category?: AuctionCategoryId;
  readonly sort?: AuctionSortId;
}

export interface AuctionPage {
  readonly listings: AuctionListing[];
  readonly totalCount: number;
  readonly page: number;
  readonly totalPages: number;
}

export interface AuctionSession {
  screen: AuctionScreen;
  search: string;
  page: number;
  category: AuctionCategoryId;
  sort: AuctionSortId;
  historyFilter: 'all' | 'buy' | 'sell';
  /** Latest catalog request the client has sent. Older replies must not win. */
  viewSeq?: number;
  listingLimit?: number;
  listingId?: string;
  slot?: number;
  expectedItem?: ItemStack;
  amount?: number;
  priceText: string;
  message?: string;
  openedFromMenu?: boolean;
}

interface AuctionFile {
  nextId: number;
  listings: unknown[];
}

interface AuctionHistoryFile {
  nextId: number;
  entries: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function inventoryCanAccept(inventory: Inventory, stack: ItemStack): boolean {
  const copy = inventory.clone();
  return copy.add(cloneStack(stack)!) === null;
}

export const AUCTION_PRICE_EMPTY_ERROR = 'Укажите цену этого предмета';
export const AUCTION_PRICE_RANGE_ERROR =
  'Доступная цена для выставления на продажу - от 10 до 100 000 000 Мегакоинов';

export function parseAuctionPrice(raw: string | number | undefined): number | undefined {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < AUCTION_MIN_PRICE || raw > AUCTION_MAX_PRICE) return undefined;
    return raw;
  }
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < AUCTION_MIN_PRICE || value > AUCTION_MAX_PRICE) return undefined;
  return value;
}

export function isAuctionPriceEmpty(raw: string | number | undefined): boolean {
  if (raw === undefined) return true;
  if (typeof raw === 'string') return raw.trim() === '';
  return false;
}

/** Authoritative user-facing price rejection. Empty is distinct from out-of-range. */
export function auctionPriceError(raw: string | number | undefined): string | undefined {
  if (isAuctionPriceEmpty(raw)) return AUCTION_PRICE_EMPTY_ERROR;
  if (parseAuctionPrice(raw) !== undefined) return undefined;
  return AUCTION_PRICE_RANGE_ERROR;
}

function compareAuctionListings(sort: AuctionSortId) {
  return (a: AuctionListing, b: AuctionListing): number => {
    if (sort === 'oldest') return a.createdAt - b.createdAt || a.listingId.localeCompare(b.listingId);
    if (sort === 'price_asc' || sort === 'price_desc') {
      const delta = auctionUnitPrice(a.price, a.item.count) - auctionUnitPrice(b.price, b.item.count);
      if (delta !== 0) return sort === 'price_asc' ? delta : -delta;
    }
    return b.createdAt - a.createdAt || a.listingId.localeCompare(b.listingId);
  };
}

export function itemSearchText(stack: ItemStack): string {
  const definition = getItemDefinition(stack.itemId);
  return [
    definition.name,
    stack.itemId,
    displayNameFor(stack.itemId, 'ru'),
    displayNameFor(stack.itemId, 'en'),
  ].join('\n').toLowerCase();
}

export function listingMatchesSearch(listing: AuctionListing, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return itemSearchText(listing.item).includes(needle);
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Срок истёк';
  const total = Math.floor(ms / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return hours > 0 ? `${days} д ${hours} ч` : `${days} д`;
  if (hours > 0) return minutes > 0 ? `${hours} ч ${minutes} мин` : `${hours} ч`;
  if (minutes > 0) return `${minutes} мин`;
  return `${Math.max(1, seconds)} с`;
}

export function isReturnableStatus(status: AuctionListingStatus): boolean {
  return status === 'CANCELLED' || status === 'EXPIRED';
}

function sameReturnedStack(left: ItemStack | null, right: ItemStack | null): boolean {
  if (left === null || right === null) return left === right;
  return left.count === right.count && canStacksMerge(left, right);
}

function samePurchasePayload(
  stored: Readonly<Record<string, unknown>>,
  next: {
    buyerId: string;
    sellerId: string;
    price: number;
    listingId: string;
    item: Record<string, unknown>;
    fee?: number;
    sellerPayout?: number;
  },
): boolean {
  if (
    stored.buyerId !== next.buyerId
    || stored.sellerId !== next.sellerId
    || stored.listingId !== next.listingId
    || stored.price !== next.price
    || !sameStackRecord(stored.item, next.item)
  ) return false;
  if (typeof stored.fee === 'number' && stored.fee !== next.fee) return false;
  if (typeof stored.sellerPayout === 'number' && stored.sellerPayout !== next.sellerPayout) return false;
  return true;
}

function frozenAuctionFee(price: number, stored?: Readonly<Record<string, unknown>>): number {
  if (stored && typeof stored.fee === 'number' && Number.isInteger(stored.fee) && stored.fee >= 0 && stored.fee < price) {
    return stored.fee;
  }
  return auctionFee(price);
}

function auctionPurchasePayload(
  buyerId: string,
  listing: AuctionListing,
  fee: number,
): {
  buyerId: string;
  sellerId: string;
  price: number;
  listingId: string;
  item: Record<string, unknown>;
  fee: number;
  sellerPayout: number;
  feeBps: number;
} {
  return {
    buyerId,
    sellerId: listing.sellerPlayerId,
    price: listing.price,
    listingId: listing.listingId,
    item: stackRecord(listing.item),
    fee,
    sellerPayout: listing.price - fee,
    feeBps: AUCTION_FEE_BPS,
  };
}

function sameStackRecord(stored: unknown, next: Record<string, unknown>): boolean {
  if (!stored || typeof stored !== 'object') return false;
  const row = stored as Record<string, unknown>;
  return row.itemId === next.itemId
    && row.count === next.count
    && row.durability === next.durability
    && jsonSame(row.metadata ?? null, next.metadata ?? null);
}

function jsonSame(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((value, index) => jsonSame(value, right[index]));
  }
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (!jsonSame(a[key], b[key])) return false;
  }
  return true;
}

export function listingTooltip(listing: AuctionListing, now: number, own = false): string {
  const definition = getItemDefinition(listing.item.itemId);
  const name = definition.name;
  const remaining = listing.expiresAt - now;
  const lines = [
    name,
    `${listing.item.count} шт.`,
    `Цена: ${formatMegacoins(listing.price)}`,
    `За штуку: ${formatAuctionUnitPrice(listing.price, listing.item.count)}`,
    `Продавец: ${listing.sellerName}`,
  ];
  if (own) lines.push('Ваш лот');
  const maxDurability = 'durability' in definition ? definition.durability : undefined;
  if (listing.item.durability !== undefined && typeof maxDurability === 'number' && maxDurability > 0) {
    lines.push(`Прочность: ${listing.item.durability}/${maxDurability}`);
  }
  if (listing.status === 'ACTIVE') lines.push(`Осталось: ${formatRemaining(remaining)}`);
  else if (listing.status === 'EXPIRED') lines.push('Срок истёк');
  else if (listing.status === 'CANCELLED') lines.push('Товар снят с продажи');
  else lines.push(`Статус: ${listing.status}`);
  return lines.join('\n');
}

function parseListing(value: unknown): { listing: AuctionListing; upgraded: boolean } | undefined {
  if (!isRecord(value) || typeof value.listingId !== 'string') return undefined;
  if (typeof value.sellerPlayerId !== 'string' || typeof value.sellerName !== 'string') return undefined;
  let item: ItemStack;
  try {
    const parsed = parseSerializedItemStack(value.item);
    if (!parsed) return undefined;
    item = parsed;
  } catch {
    return undefined;
  }
  const price = Number(value.price);
  const createdAt = Number(value.createdAt);
  const expiresAt = Number(value.expiresAt);
  const updatedAt = Number(value.updatedAt ?? createdAt);
  const status = value.status;
  if (!Number.isInteger(price) || !Number.isFinite(createdAt) || !Number.isFinite(expiresAt)) return undefined;
  if (
    status !== 'PENDING_ESCROW' && status !== 'ACTIVE' && status !== 'SOLD' && status !== 'CANCELLED'
    && status !== 'EXPIRED' && status !== 'RELISTED' && status !== 'CLAIMED'
  ) return undefined;
  const settlement = readSettlementId(value.economySettlementId);
  return {
    upgraded: settlement.upgraded,
    listing: {
      listingId: value.listingId,
      economySettlementId: settlement.id,
      sellerPlayerId: value.sellerPlayerId,
      sellerName: value.sellerName,
      item,
      price,
      createdAt,
      expiresAt,
      updatedAt,
      status,
      ...(typeof value.soldToPlayerId === 'string' ? { soldToPlayerId: value.soldToPlayerId } : {}),
      ...(typeof value.salePairId === 'string' ? { salePairId: value.salePairId } : {}),
    },
  };
}

function readSettlementId(value: unknown): { id: string; upgraded: boolean } {
  if (typeof value === 'string' && isClientMoneyRequestId(value)) return { id: value.toLowerCase(), upgraded: false };
  return { id: randomUUID(), upgraded: true };
}

export class AuctionService {
  private listings = new Map<string, AuctionListing>();
  private nextId = 1;
  private history: AuctionHistoryEntry[] = [];
  private nextHistoryId = 1;
  private readonly sessions = new Map<string, AuctionSession>();
  private readonly listingLocks = new Set<string>();
  private readonly playerLocks = new Set<string>();
  private runtime: AuctionRuntime = {};
  private durability?: ItemDurability;
  private settlements?: SettlementService;
  haltAfter?: string;

  setStage2C(input: { durability?: ItemDurability; settlements?: SettlementService }): void {
    this.durability = input.durability;
    this.settlements = input.settlements;
  }

  constructor(
    private readonly store: JsonFileStore,
    private readonly economy: CurrencyPort,
    private readonly now: () => number = Date.now,
  ) {
    this.load();
  }

  setRuntime(runtime: AuctionRuntime): void {
    this.runtime = runtime;
  }

  load(): void {
    const file = this.store.load<AuctionFile>('auction/listings', { nextId: 1, listings: [] });
    this.nextId = Number.isInteger(file.nextId) && file.nextId > 0 ? file.nextId : 1;
    this.listings.clear();
    let upgraded = false;
    for (const entry of Array.isArray(file.listings) ? file.listings : []) {
      const parsed = parseListing(entry);
      if (!parsed) continue;
      if (parsed.upgraded) upgraded = true;
      this.listings.set(parsed.listing.listingId, parsed.listing);
    }
    if (upgraded) this.persistListings();
    this.loadHistory();
    this.expireDue();
  }

  persist(): void {
    this.persistListings();
    this.persistHistory();
  }

  private persistListings(): void {
    this.store.save('auction/listings', {
      nextId: this.nextId,
      listings: [...this.listings.values()],
    });
  }

  expireDue(now = this.now()): number {
    let changed = 0;
    for (const listing of this.listings.values()) {
      if (listing.status !== 'ACTIVE') continue;
      if (listing.expiresAt > now) continue;
      listing.status = 'EXPIRED';
      listing.updatedAt = now;
      changed += 1;
    }
    if (changed) this.persist();
    return changed;
  }

  session(playerId: string): AuctionSession {
    const existing = this.sessions.get(playerId);
    if (existing) return existing;
    const created: AuctionSession = {
      screen: 'closed',
      search: '',
      page: 1,
      category: 'all',
      sort: 'newest',
      historyFilter: 'all',
      viewSeq: 0,
      priceText: '',
    };
    this.sessions.set(playerId, created);
    return created;
  }

  closeSession(playerId: string): void {
    const session = this.sessions.get(playerId);
    if (session) {
      session.screen = 'closed';
      session.message = undefined;
      session.listingId = undefined;
      session.slot = undefined;
      session.expectedItem = undefined;
      session.openedFromMenu = undefined;
    }
  }

  markOpenedFromMenu(playerId: string): void {
    this.session(playerId).openedFromMenu = true;
  }

  openBrowse(playerId: string, search = ''): AuctionSession {
    const session = this.session(playerId);
    session.screen = 'browse';
    session.search = search;
    session.page = 1;
    session.listingId = undefined;
    session.message = undefined;
    session.priceText = '';
    return session;
  }

  openSell(playerId: string): AuctionSession {
    const session = this.session(playerId);
    session.screen = 'sell-pick';
    session.slot = undefined;
    session.expectedItem = undefined;
    session.amount = undefined;
    session.priceText = '';
    session.message = undefined;
    session.listingId = undefined;
    return session;
  }

  openMine(playerId: string): AuctionSession {
    const session = this.session(playerId);
    session.screen = 'mine';
    session.page = 1;
    session.listingId = undefined;
    session.message = undefined;
    return session;
  }

  openHistory(playerId: string): AuctionSession {
    const session = this.session(playerId);
    session.screen = 'history';
    session.page = 1;
    session.listingId = undefined;
    session.message = undefined;
    return session;
  }

  noteViewSeq(playerId: string, viewSeq: number | undefined): void {
    if (viewSeq === undefined || !Number.isFinite(viewSeq)) return;
    const session = this.session(playerId);
    const next = Math.max(0, Math.floor(viewSeq));
    if (next > (session.viewSeq ?? 0)) session.viewSeq = next;
  }

  /** True when a later catalog request already moved the session past this reply. */
  isStaleView(playerId: string, viewSeq: number | undefined): boolean {
    if (viewSeq === undefined || !Number.isFinite(viewSeq)) return false;
    return Math.floor(viewSeq) < (this.session(playerId).viewSeq ?? 0);
  }

  setCategory(playerId: string, category: string): AuctionSession {
    const session = this.session(playerId);
    session.category = isAuctionCategoryId(category) ? category : 'all';
    session.page = 1;
    if (session.screen !== 'browse') session.screen = 'browse';
    return session;
  }

  setSort(playerId: string, sort: string): AuctionSession {
    const session = this.session(playerId);
    session.sort = isAuctionSortId(sort) ? sort : 'newest';
    session.page = 1;
    if (session.screen !== 'browse') session.screen = 'browse';
    return session;
  }

  setHistoryFilter(playerId: string, filter: string): AuctionSession {
    const session = this.session(playerId);
    session.historyFilter = filter === 'buy' || filter === 'sell' ? filter : 'all';
    session.screen = 'history';
    return session;
  }

  noteListingLimit(playerId: string, limit: number): void {
    const session = this.session(playerId);
    session.listingLimit = Number.isInteger(limit) && limit > 0 ? limit : session.listingLimit;
  }

  setSearch(playerId: string, search: string): AuctionSession {
    const session = this.session(playerId);
    session.search = search;
    session.page = 1;
    if (session.screen !== 'browse') session.screen = 'browse';
    session.listingId = undefined;
    session.message = undefined;
    return session;
  }

  setPage(playerId: string, page: number): AuctionSession {
    const session = this.session(playerId);
    session.page = Math.max(1, Math.floor(page));
    session.message = undefined;
    return session;
  }

  getListing(listingId: string): AuctionListing | undefined {
    this.expireDue();
    return this.listings.get(listingId);
  }

  /** Listings that still hold the item. Sold, claimed, and relisted rows are history. */
  holdingListings(): readonly AuctionListing[] {
    const holding = new Set(['ACTIVE', 'PENDING_ESCROW', 'CANCELLED', 'EXPIRED']);
    return [...this.listings.values()].filter((listing) => holding.has(listing.status));
  }

  activeCount(playerId: string): number {
    this.expireDue();
    let count = 0;
    for (const listing of this.listings.values()) {
      if (listing.sellerPlayerId === playerId && listing.status === 'ACTIVE') count += 1;
    }
    return count;
  }

  queryBrowse(query: AuctionQuery = {}): AuctionPage {
    this.expireDue();
    const pageSize = Math.max(1, Math.min(query.pageSize ?? AUCTION_PAGE_SIZE, AUCTION_PAGE_SIZE));
    const search = query.search ?? '';
    const category = query.category && query.category !== 'all' ? query.category : undefined;
    const sort = query.sort ?? 'newest';
    const matched = [...this.listings.values()]
      .filter((listing) => listing.status === 'ACTIVE')
      .filter((listing) => listing.expiresAt > this.now())
      .filter((listing) => !query.excludeSellerId || listing.sellerPlayerId !== query.excludeSellerId)
      .filter((listing) => listingMatchesSearch(listing, search))
      .filter((listing) => !category || auctionCategoryOf(listing.item.itemId) === category)
      .sort(compareAuctionListings(sort));
    return paginate(matched, query.page ?? 1, pageSize);
  }

  categoryCounts(excludeSellerId?: string): { id: AuctionCategoryId; count: number }[] {
    this.expireDue();
    const counts = new Map<AuctionCategoryId, number>(AUCTION_CATEGORIES.map((entry) => [entry.id, 0]));
    for (const listing of this.listings.values()) {
      if (listing.status !== 'ACTIVE' || listing.expiresAt <= this.now()) continue;
      if (excludeSellerId && listing.sellerPlayerId === excludeSellerId) continue;
      const category = auctionCategoryOf(listing.item.itemId);
      counts.set('all', (counts.get('all') ?? 0) + 1);
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return AUCTION_CATEGORIES.map((entry) => ({ id: entry.id, count: counts.get(entry.id) ?? 0 }));
  }

  queryMine(playerId: string, page = 1): AuctionPage {
    this.expireDue();
    const matched = [...this.listings.values()]
      .filter((listing) => listing.sellerPlayerId === playerId)
      .filter((listing) => listing.status === 'ACTIVE' || isReturnableStatus(listing.status))
      .sort((a, b) => {
        const aActive = a.status === 'ACTIVE' ? 0 : 1;
        const bActive = b.status === 'ACTIVE' ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return b.updatedAt - a.updatedAt || a.listingId.localeCompare(b.listingId);
      });
    return paginate(matched, page, AUCTION_PAGE_SIZE);
  }

  createListing(
    playerId: string,
    sellerName: string,
    inventory: Inventory,
    slot: number,
    amount: number,
    price: number,
    expected?: ItemStack,
    maxActive = AUCTION_MAX_ACTIVE,
  ): AuctionResult | Promise<AuctionResult> {
    return this.withPlayerLock(playerId, () => {
      this.expireDue();
      const priceError = auctionPriceError(price);
      if (priceError) return { ok: false, error: priceError };
      const parsedPrice = parseAuctionPrice(price)!;
      if (!Number.isInteger(slot) || slot < 0 || slot >= Inventory.SLOT_COUNT) {
        return { ok: false, error: 'Предмет больше недоступен для продажи.' };
      }
      const cap = Number.isInteger(maxActive) && maxActive > 0 ? maxActive : AUCTION_MAX_ACTIVE;
      if (this.activeCount(playerId) >= cap) {
        return { ok: false, error: `У вас уже максимальное количество товаров на аукционе: ${cap}.` };
      }
      const current = inventory.getSlot(slot);
      if (!current) return { ok: false, error: 'Предмет больше недоступен для продажи.' };
      if (expected && !canStacksMerge(current, expected)) {
        return { ok: false, error: 'Предмет больше недоступен для продажи.' };
      }
      if (!Number.isInteger(amount) || amount < 1 || amount > current.count) {
        return { ok: false, error: 'Предмет больше недоступен для продажи.' };
      }
      const original = cloneStack(current)!;
      const { taken, remainder } = splitItemStack(current, amount);
      inventory.setSlot(slot, remainder);
      const now = this.now();
      const listing: AuctionListing = {
        listingId: `ah-${this.nextId++}`,
        economySettlementId: randomUUID(),
        sellerPlayerId: playerId,
        sellerName,
        item: taken,
        price: parsedPrice,
        createdAt: now,
        expiresAt: now + AUCTION_DURATION_MS,
        updatedAt: now,
        status: 'ACTIVE',
      };
      listing.status = this.durability ? 'PENDING_ESCROW' : 'ACTIVE';
      this.listings.set(listing.listingId, listing);
      try {
        this.persist();
      } catch (error) {
        this.listings.delete(listing.listingId);
        inventory.setSlot(slot, original);
        throw error;
      }
      if (!this.durability) return { ok: true, listing };
      if (this.haltAfter === 'listing-pending') return { ok: false, error: 'halt:listing-pending' };
      const durability = this.durability;
      const receipt = auctionListingReceipt(listing.economySettlementId);
      const saved = durability.escrow(playerId, receipt);
      return Promise.resolve(saved).then(() => {
        if (this.haltAfter === 'listing-removed') return { ok: false as const, error: 'halt:listing-removed' };
        listing.status = 'ACTIVE';
        listing.updatedAt = this.now();
        this.persistListings();
        return { ok: true as const, listing };
      }).catch((error: unknown) => {
        if (!durability.hasReceipt(playerId, receipt)) {
          const restored = this.restoreUnlistedItem(playerId, inventory, slot, remainder, original, taken);
          if (restored) {
            this.listings.delete(listing.listingId);
            try {
              this.persistListings();
            } catch {
              // The pending row may still be on disk. Recovery drops it when the receipt is absent.
            }
          }
        }
        throw error;
      });
    });
  }

  /**
   * Puts the extracted stack back when the listing file or the seller receipt
   * did not become durable. Does not overwrite a slot that changed during the await.
   */
  private restoreUnlistedItem(
    playerId: string,
    inventory: Inventory,
    slot: number,
    remainder: ItemStack | null,
    original: ItemStack,
    taken: ItemStack,
  ): boolean {
    const now = inventory.getSlot(slot);
    if (sameReturnedStack(now, remainder)) {
      inventory.setSlot(slot, cloneStack(original)!);
      return true;
    }
    const copy = inventory.clone();
    if (copy.add(cloneStack(taken)!) === null) {
      inventory.restore(copy.serialize());
      return true;
    }
    return this.runtime.retainStack?.(playerId, taken) === true;
  }

  /**
   * Pending listings are not for sale. A receipt means the seller inventory
   * write already dropped the item, so the listing becomes ACTIVE. Without a
   * receipt the pending row is discarded and the seller keeps the item.
   */
  recoverPendingListings(): number {
    let changed = 0;
    for (const listing of [...this.listings.values()]) {
      if (listing.status !== 'PENDING_ESCROW') continue;
      const receipt = auctionListingReceipt(listing.economySettlementId);
      if (this.durability?.hasReceipt(listing.sellerPlayerId, receipt)) {
        listing.status = 'ACTIVE';
        listing.updatedAt = this.now();
      } else {
        this.listings.delete(listing.listingId);
      }
      changed += 1;
    }
    if (changed) this.persistListings();
    return changed;
  }

  buyListing(
    buyerId: string,
    buyerName: string,
    inventory: Inventory,
    listingId: string,
    request?: EconomyCommandRequest,
  ): AuctionResult {
    return this.withLocks(buyerId, listingId, () => {
      this.expireDue();
      const listing = this.listings.get(listingId);
      if (!listing) return { ok: false, error: 'Этот товар уже продан.' };
      if (listing.status === 'EXPIRED') return { ok: false, error: 'Срок продажи этого товара истёк.' };
      if (listing.status === 'CANCELLED' || listing.status === 'CLAIMED' || listing.status === 'RELISTED') {
        return { ok: false, error: 'Этот товар уже продан.' };
      }
      if (listing.status !== 'ACTIVE') return { ok: false, error: 'Этот товар уже продан.' };
      if (listing.expiresAt <= this.now()) {
        listing.status = 'EXPIRED';
        listing.updatedAt = this.now();
        this.persist();
        return { ok: false, error: 'Срок продажи этого товара истёк.' };
      }
      if (listing.sellerPlayerId === buyerId) {
        return { ok: false, error: 'Нельзя купить собственный товар.' };
      }
      if (!inventoryCanAccept(inventory, listing.item)) {
        return { ok: false, error: 'Недостаточно места в инвентаре.' };
      }
      if (this.economy.backend === 'postgres' && !isClientMoneyRequestId(request?.requestId)) {
        return { ok: false, error: MONEY_REQUEST_REQUIRED };
      }
      if (!isClientMoneyRequestId(listing.economySettlementId)) {
        listing.economySettlementId = randomUUID();
        this.persistListings();
      }
      if (this.settlements && this.durability) {
        return this.buyDurable(buyerId, buyerName, inventory, listing, request);
      }
      const fee = auctionFee(listing.price);
      const moved = this.economy.settleWithFee(
        buyerId,
        listing.sellerPlayerId,
        listing.price,
        fee,
        'AUCTION_PURCHASE',
        'AUCTION_SALE',
        listing.listingId,
        request,
        listing.economySettlementId,
      );
      return thenResult(moved, (result) => {
        if (!result.ok || result.replayed) {
          return { ok: false as const, error: result.ok ? 'conflict' : (result.error ?? 'Недостаточно Мегакоинов.') };
        }
        const leftover = inventory.add(cloneStack(listing.item)!);
        if (leftover) {
          const refund = this.economy.refundWithFee(
            listing.sellerPlayerId,
            buyerId,
            listing.price,
            fee,
            listing.listingId,
            undefined,
            listing.economySettlementId,
          );
          const fail = { ok: false as const, error: 'Недостаточно места в инвентаре.' };
          return thenResult(refund, () => fail);
        }
        listing.status = 'SOLD';
        listing.updatedAt = this.now();
        listing.soldToPlayerId = buyerId;
        listing.salePairId = listing.listingId;
        const named = this.economy.rememberName(buyerId, buyerName);
        const finish = () => {
          this.persistListings();
          this.recordCompletedSale(listing, buyerId);
          this.runtime.notifyUnread?.(listing.sellerPlayerId, 'auction');
          return { ok: true as const, listing };
        };
        return thenResult(named, finish);
      });
    }) as AuctionResult;
  }

  cancelListing(playerId: string, listingId: string): AuctionResult {
    return this.withLocks(playerId, listingId, () => {
      this.expireDue();
      const listing = this.listings.get(listingId);
      if (!listing || listing.sellerPlayerId !== playerId) {
        return { ok: false, error: 'Этот товар уже продан.' };
      }
      if (listing.status !== 'ACTIVE') {
        return { ok: false, error: 'Этот товар уже продан.' };
      }
      listing.status = 'CANCELLED';
      listing.updatedAt = this.now();
      this.persist();
      return { ok: true, listing };
    });
  }

  relist(playerId: string, listingId: string, price: number): AuctionResult {
    return this.withLocks(playerId, listingId, () => {
      this.expireDue();
      const priceError = auctionPriceError(price);
      if (priceError) return { ok: false, error: priceError };
      const parsedPrice = parseAuctionPrice(price)!;
      const old = this.listings.get(listingId);
      if (!old || old.sellerPlayerId !== playerId || old.status !== 'ACTIVE') {
        return { ok: false, error: 'Этот товар уже продан.' };
      }
      const now = this.now();
      const created: AuctionListing = {
        listingId: `ah-${this.nextId++}`,
        economySettlementId: randomUUID(),
        sellerPlayerId: old.sellerPlayerId,
        sellerName: old.sellerName,
        item: cloneStack(old.item)!,
        price: parsedPrice,
        createdAt: now,
        expiresAt: now + AUCTION_DURATION_MS,
        updatedAt: now,
        status: 'ACTIVE',
      };
      old.status = 'RELISTED';
      old.updatedAt = now;
      this.listings.set(created.listingId, created);
      this.persist();
      return { ok: true, listing: created, previous: old };
    });
  }

  claimListing(playerId: string, inventory: Inventory, listingId: string): AuctionResult | Promise<AuctionResult> {
    return this.withLocks(playerId, listingId, () => {
      this.expireDue();
      const listing = this.listings.get(listingId);
      if (!listing || listing.sellerPlayerId !== playerId) {
        return { ok: false, error: 'Этот товар уже продан.' };
      }
      if (!isReturnableStatus(listing.status)) {
        return { ok: false, error: 'Этот товар уже продан.' };
      }
      if (!inventoryCanAccept(inventory, listing.item)) {
        return { ok: false, error: 'Недостаточно места в инвентаре.' };
      }
      if (this.durability?.hasReceipt(playerId, auctionClaimReceipt(listing.economySettlementId))) {
        listing.status = 'CLAIMED';
        listing.updatedAt = this.now();
        this.persist();
        return { ok: true, listing };
      }
      if (this.haltAfter === 'claim-started') return { ok: false, error: 'halt:claim-started' };
      if (!this.durability) {
        const leftover = inventory.add(cloneStack(listing.item)!);
        if (leftover) return { ok: false, error: 'Недостаточно места в инвентаре.' };
        listing.status = 'CLAIMED';
        listing.updatedAt = this.now();
        this.persist();
        return { ok: true, listing };
      }
      const durability = this.durability;
      const receipt = auctionClaimReceipt(listing.economySettlementId);
      const saved = durability.deliver(playerId, receipt, listing.item);
      return Promise.resolve(saved).then((delivered) => {
        if (delivered === 'full' || delivered === 'missing') {
          return { ok: false as const, error: 'Недостаточно места в инвентаре.' };
        }
        if (this.haltAfter === 'claim-delivered') return { ok: false as const, error: 'halt:claim-delivered' };
        listing.status = 'CLAIMED';
        listing.updatedAt = this.now();
        this.persist();
        return { ok: true as const, listing };
      }).catch(() => {
        return { ok: false as const, error: SETTLEMENT_RECOVERING };
      });
    });
  }

  selectSellSlot(playerId: string, inventory: Inventory, slot: number): AuctionResult {
    if (!Number.isInteger(slot) || slot < 0 || slot >= Inventory.SLOT_COUNT) {
      return { ok: false, error: 'Предмет больше недоступен для продажи.' };
    }
    const current = inventory.getSlot(slot);
    if (!current) return { ok: false, error: 'Предмет больше недоступен для продажи.' };
    const session = this.session(playerId);
    session.screen = 'sell-confirm';
    session.slot = slot;
    session.expectedItem = cloneStack(current)!;
    session.amount = current.count;
    session.priceText = '';
    session.message = undefined;
    return { ok: true };
  }

  private withPlayerLock(
    playerId: string,
    fn: () => AuctionResult | Promise<AuctionResult>,
  ): AuctionResult | Promise<AuctionResult> {
    if (this.playerLocks.has(playerId)) return { ok: false, error: 'Предмет больше недоступен для продажи.' };
    this.playerLocks.add(playerId);
    let asyncResult = false;
    try {
      const result = fn();
      if (isPromise(result)) {
        asyncResult = true;
        return result.finally(() => {
          this.playerLocks.delete(playerId);
        });
      }
      return result;
    } finally {
      if (!asyncResult) this.playerLocks.delete(playerId);
    }
  }

  /**
   * A PREPARED row belongs to its original buyer. A different buyer is rejected
   * and is not charged. A CANCELLED row is already terminal, so the listing
   * receives a new settlement id before any later purchase.
   * The seller listing receipt stays on the id that escrowed the item.
   */
  private async bindPurchaseBuyer(
    listing: AuctionListing,
    payload: {
      buyerId: string;
      sellerId: string;
      price: number;
      listingId: string;
      item: Record<string, unknown>;
      fee?: number;
      sellerPayout?: number;
    },
  ): Promise<'ok' | 'conflict'> {
    const settlements = this.settlements;
    if (!settlements) return 'conflict';
    const existing = await settlements.get(listing.economySettlementId);
    if (!existing) return 'ok';
    if (existing.phase === 'RECOVERY_REQUIRED') return 'conflict';
    const same = samePurchasePayload(existing.payload, payload);
    if (existing.phase === 'PREPARED') return same ? 'ok' : 'conflict';
    if (existing.phase === 'CANCELLED') {
      listing.economySettlementId = randomUUID();
      listing.updatedAt = this.now();
      this.persistListings();
      return 'ok';
    }
    if (!same) return 'conflict';
    return 'ok';
  }

  private buyDurable(
    buyerId: string,
    buyerName: string,
    inventory: Inventory,
    listing: AuctionListing,
    request?: EconomyCommandRequest,
  ): AuctionResult | Promise<AuctionResult> {
    const settlements = this.settlements;
    const durability = this.durability;
    if (!settlements || !durability) return { ok: false, error: SETTLEMENT_RECOVERING };
    const started = (async () => {
      const preview = await settlements.get(listing.economySettlementId);
      const fee = frozenAuctionFee(listing.price, preview?.payload);
      const payload = auctionPurchasePayload(buyerId, listing, fee);
      const bound = await this.bindPurchaseBuyer(listing, payload);
      if (bound === 'conflict') return { ok: false as const, error: 'conflict' };
      if (this.haltAfter === 'purchase-prepared') {
        const prepared = await settlements.get(listing.economySettlementId);
        if (!prepared) {
          await settlements.begin({
            settlementId: listing.economySettlementId,
            kind: 'AUCTION_PURCHASE',
            payload,
            ...(request ? { requestId: request.requestId } : {}),
          });
        }
        return { ok: false as const, error: 'halt:purchase-prepared' };
      }
      const existing = await settlements.get(listing.economySettlementId);
      if (existing?.phase === 'RECOVERY_REQUIRED' || existing?.phase === 'CANCELLED') {
        return { ok: false as const, error: 'conflict' };
      }
      if (existing && String(existing.payload.buyerId ?? '') !== buyerId) {
        return { ok: false as const, error: 'conflict' };
      }
      if (!existing || existing.phase === 'PREPARED') {
        const settledFee = frozenAuctionFee(listing.price, existing?.payload ?? payload);
        const moved = await this.economy.settleWithFee(
          buyerId,
          listing.sellerPlayerId,
          listing.price,
          settledFee,
          'AUCTION_PURCHASE',
          'AUCTION_SALE',
          listing.listingId,
          request,
          listing.economySettlementId,
        );
        if (!moved.ok) return { ok: false as const, error: moved.error ?? 'Недостаточно Мегакоинов.' };
        listing.status = 'SOLD';
        listing.updatedAt = this.now();
        listing.soldToPlayerId = buyerId;
        listing.salePairId = listing.listingId;
        this.persistListings();
        if (this.haltAfter === 'purchase-paid') return { ok: false as const, error: SETTLEMENT_RECOVERING };
        const row = existing ?? await settlements.begin({
          settlementId: listing.economySettlementId,
          kind: 'AUCTION_PURCHASE',
          payload,
          ...(request ? { requestId: request.requestId } : {}),
        });
        if (row.phase === 'PREPARED') {
          await settlements.advance(listing.economySettlementId, 'PREPARED', 'MONEY_COMMITTED');
        }
      } else if (existing.payload.buyerId !== buyerId) {
        return { ok: false as const, error: 'conflict' };
      }
      if (durability.hasReceipt(buyerId, auctionDeliveryReceipt(listing.economySettlementId))
        && (await settlements.get(listing.economySettlementId))?.phase === 'COMPLETE') {
        return { ok: true as const, listing };
      }
      if (this.haltAfter === 'purchase-money') return { ok: false as const, error: SETTLEMENT_RECOVERING };
      listing.status = 'SOLD';
      listing.updatedAt = this.now();
      listing.soldToPlayerId = buyerId;
      listing.salePairId = listing.listingId;
      this.persistListings();
      await settlements.advance(listing.economySettlementId, 'MONEY_COMMITTED', 'DOMAIN_DURABLE');
      if (this.haltAfter === 'purchase-sold') return { ok: false as const, error: SETTLEMENT_RECOVERING };
      const delivered = await durability.deliver(buyerId, auctionDeliveryReceipt(listing.economySettlementId), listing.item);
      if (delivered === 'full') return { ok: false as const, error: SETTLEMENT_RECOVERING };
      if (delivered === 'missing') return { ok: false as const, error: SETTLEMENT_RECOVERING };
      if (this.haltAfter === 'purchase-delivered') return { ok: false as const, error: SETTLEMENT_RECOVERING };
      await settlements.advance(listing.economySettlementId, 'DOMAIN_DURABLE', 'COMPLETE');
      this.economy.rememberName(buyerId, buyerName);
      this.recordCompletedSale(listing, buyerId);
      this.runtime.notifyUnread?.(listing.sellerPlayerId, 'auction');
      return { ok: true as const, listing };
    })();
    return started;
  }

  async recoverPurchases(findBuyer: (settlementId: string) => Promise<string | null>): Promise<number> {
    if (!this.settlements || !this.durability) return 0;
    let changed = 0;
    for (const listing of [...this.listings.values()]) {
      if (listing.status === 'CANCELLED' || listing.status === 'CLAIMED' || listing.status === 'RELISTED') continue;
      const buyerId = await findBuyer(listing.economySettlementId);
      const row = await this.settlements.get(listing.economySettlementId);
      if (!buyerId) {
        if (row?.phase === 'PREPARED') await this.settlements.transition(listing.economySettlementId, 'PREPARED', 'CANCELLED');
        continue;
      }
      if (row && row.payload.buyerId !== buyerId) {
        if (row.phase !== 'RECOVERY_REQUIRED') {
          await this.settlements.transition(listing.economySettlementId, row.phase, 'RECOVERY_REQUIRED');
        }
        continue;
      }
      listing.status = 'SOLD';
      listing.soldToPlayerId = buyerId;
      listing.updatedAt = this.now();
      this.persistListings();
      if (!row) {
        await this.settlements.begin({
          settlementId: listing.economySettlementId,
          kind: 'AUCTION_PURCHASE',
          payload: auctionPurchasePayload(buyerId, listing, auctionFee(listing.price)),
        });
        await this.settlements.advance(listing.economySettlementId, 'PREPARED', 'MONEY_COMMITTED');
      }
      const delivered = await this.durability.deliver(buyerId, auctionDeliveryReceipt(listing.economySettlementId), listing.item);
      if (delivered !== 'delivered' && delivered !== 'already') continue;
      await this.completePurchase(listing.economySettlementId);
      changed += 1;
    }
    return changed;
  }

  /** Walk a paid purchase to COMPLETE. Illegal jumps are not attempted. */
  private async completePurchase(settlementId: string): Promise<void> {
    const settlements = this.settlements;
    if (!settlements) return;
    let current = await settlements.get(settlementId);
    const steps = [
      ['PREPARED', 'MONEY_COMMITTED'],
      ['ESCROW_DURABLE', 'MONEY_COMMITTED'],
      ['MONEY_COMMITTED', 'DOMAIN_DURABLE'],
      ['DOMAIN_DURABLE', 'COMPLETE'],
      ['DELIVERY_DURABLE', 'COMPLETE'],
    ] as const;
    for (const [from, to] of steps) {
      if (current?.phase !== from) continue;
      current = await settlements.advance(settlementId, from, to);
    }
  }

  recoverClaims(): number {
    if (!this.durability) return 0;
    let changed = 0;
    for (const listing of this.listings.values()) {
      if (listing.status === 'CLAIMED') continue;
      if (!isReturnableStatus(listing.status)) continue;
      if (!this.durability.hasReceipt(listing.sellerPlayerId, auctionClaimReceipt(listing.economySettlementId))) continue;
      listing.status = 'CLAIMED';
      listing.updatedAt = this.now();
      changed += 1;
    }
    if (changed) this.persistListings();
    return changed;
  }

  private withLocks<T extends AuctionResult | Promise<AuctionResult>>(playerId: string, listingId: string, fn: () => T): T {
    if (this.listingLocks.has(listingId) || this.playerLocks.has(playerId)) {
      return { ok: false, error: 'Этот товар уже продан.' } as T;
    }
    this.listingLocks.add(listingId);
    this.playerLocks.add(playerId);
    let asyncResult = false;
    const release = (): void => {
      this.listingLocks.delete(listingId);
      this.playerLocks.delete(playerId);
    };
    try {
      const result = fn();
      if (isPromise(result)) {
        asyncResult = true;
        return result.finally(release) as T;
      }
      return result;
    } finally {
      if (!asyncResult) release();
    }
  }

  historyRows(playerId: string, filter: 'all' | 'buy' | 'sell' = 'all'): NetworkAuctionHistoryRow[] {
    this.purgeHistory();
    const now = this.now();
    return this.history
      // Retain completed transactions on disk without exposing retired items to clients.
      .filter((entry) => !isRetiredItem(entry.itemId))
      .filter((entry) => entry.playerId === playerId)
      .filter((entry) => filter === 'all' || entry.type === filter)
      .sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id))
      .slice(0, AUCTION_HISTORY_UI_LIMIT)
      .map((entry) => ({
        id: entry.id,
        kind: entry.type,
        itemId: entry.itemId,
        quantity: entry.quantity,
        totalPrice: entry.totalPrice,
        unitPrice: auctionUnitPrice(entry.totalPrice, entry.quantity),
        title: auctionHistoryTitle(
          entry.type,
          entry.quantity,
          displayNameFor(entry.itemId, 'ru'),
          formatMegacoins(entry.totalPrice),
          entry.type === 'sell' && entry.fee !== undefined && entry.sellerPayout !== undefined
            ? { feeLabel: formatMegacoins(entry.fee), payoutLabel: formatMegacoins(entry.sellerPayout) }
            : undefined,
        ),
        ...(entry.fee !== undefined ? { fee: entry.fee } : {}),
        ...(entry.sellerPayout !== undefined ? { sellerPayout: entry.sellerPayout } : {}),
        ago: formatHoursAgo(entry.timestamp, now),
        timestamp: entry.timestamp,
      }));
  }

  historyEntries(playerId?: string): AuctionHistoryEntry[] {
    this.purgeHistory();
    const rows = playerId ? this.history.filter((entry) => entry.playerId === playerId) : [...this.history];
    return rows.sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id));
  }

  private recordCompletedSale(listing: AuctionListing, buyerId: string): void {
    const timestamp = this.now();
    const quantity = listing.item.count;
    const totalPrice = listing.price;
    const itemId = listing.item.itemId;
    const fee = auctionFee(listing.price);
    const sellerPayout = auctionSellerPayout(listing.price);
    this.addHistory({
      playerId: listing.sellerPlayerId, type: 'sell', itemId, quantity, totalPrice, timestamp, fee, sellerPayout,
    });
    this.addHistory({ playerId: buyerId, type: 'buy', itemId, quantity, totalPrice, timestamp });
  }

  private addHistory(entry: Omit<AuctionHistoryEntry, 'id'>): void {
    this.purgeHistory();
    this.history.push({
      id: `ahist-${this.nextHistoryId++}`,
      ...entry,
    });
    this.persistHistory();
  }

  private loadHistory(): void {
    const file = this.store.load<AuctionHistoryFile>('auction/history', { nextId: 1, entries: [] });
    this.nextHistoryId = Number.isInteger(file.nextId) && file.nextId > 0 ? file.nextId : 1;
    this.history = [];
    for (const raw of Array.isArray(file.entries) ? file.entries : []) {
      const parsed = parseHistoryEntry(raw);
      if (parsed) this.history.push(parsed);
    }
    const before = this.history.length;
    this.purgeHistory(false);
    if (this.history.length !== before) this.persistHistory();
  }

  private persistHistory(): void {
    this.store.save('auction/history', {
      nextId: this.nextHistoryId,
      entries: this.history,
    });
  }

  private purgeHistory(persist = true): void {
    const now = this.now();
    const next = this.history.filter((entry) => isAuctionHistoryFresh(entry.timestamp, now));
    if (next.length === this.history.length) return;
    this.history = next;
    if (persist) this.persistHistory();
  }

  toNetworkListing(listing: AuctionListing, now = this.now(), viewerId?: string): NetworkAuctionListing {
    const own = viewerId !== undefined && listing.sellerPlayerId === viewerId;
    return {
      listingId: listing.listingId,
      sellerName: listing.sellerName,
      sellerPlayerId: listing.sellerPlayerId,
      price: listing.price,
      createdAt: listing.createdAt,
      expiresAt: listing.expiresAt,
      remainingMs: Math.max(0, listing.expiresAt - now),
      status: listing.status,
      item: cloneStack(listing.item),
      itemName: getItemDefinition(listing.item.itemId).name,
      tooltip: listingTooltip(listing, now, own),
      ...(own ? { own: true } : {}),
    };
  }

  private marketFields(playerId: string): Pick<
    ServerAuctionMessage,
    'balance' | 'listingLimit' | 'activeListingCount' | 'categories' | 'category' | 'sort'
  > {
    const session = this.session(playerId);
    return {
      balance: this.economy.getBalance(playerId),
      listingLimit: session.listingLimit,
      activeListingCount: this.activeCount(playerId),
      categories: this.categoryCounts(),
      category: session.category,
      sort: session.sort,
    };
  }

  buildMessage(playerId: string, inventory: Inventory): ServerAuctionMessage {
    const session = this.session(playerId);
    const withSource = (message: ServerAuctionMessage): ServerAuctionMessage => ({
      ...message,
      ...(session.openedFromMenu ? { source: 'menu' as const } : {}),
      viewSeq: session.viewSeq ?? 0,
    });
    if (session.screen === 'closed') {
      return withSource({
        type: 'auction',
        screen: 'closed',
        title: '',
        search: session.search,
        page: 1,
        totalPages: 1,
        totalCount: 0,
        listings: [],
      });
    }
    const now = this.now();
    if (session.screen === 'browse' || session.screen === 'buy') {
      const page = this.queryBrowse({
        search: session.search,
        page: session.page,
        category: session.category,
        sort: session.sort,
      });
      session.page = page.page;
      const selected = session.listingId ? this.listings.get(session.listingId) : undefined;
      const balance = this.economy.getBalance(playerId);
      const buyPrompt = selected
        ? `${selected.item.count} шт. · ${formatAuctionUnitPrice(selected.price, selected.item.count)} / шт · всего ${formatMegacoins(selected.price)}`
          + (balance < selected.price ? '. Недостаточно средств.' : '. Подтвердите покупку.')
        : '';
      return withSource({
        type: 'auction',
        screen: session.screen === 'buy' && selected ? 'buy' : 'browse',
        title: session.screen === 'buy' ? 'Подтверждение покупки' : 'Аукцион',
        search: session.search,
        page: page.page,
        totalPages: page.totalPages,
        totalCount: page.totalCount,
        listings: page.listings.map((listing) => this.toNetworkListing(listing, now, playerId)),
        ...this.marketFields(playerId),
        ...(session.message ? { message: session.message } : {}),
        ...(selected ? {
          selected: {
            listingId: selected.listingId,
            item: cloneStack(selected.item),
            prompt: buyPrompt,
          },
        } : {}),
      });
    }
    if (session.screen === 'history') {
      const history = this.historyRows(playerId, session.historyFilter);
      return withSource({
        type: 'auction',
        screen: 'history',
        title: 'История',
        search: '',
        page: 1,
        totalPages: 1,
        totalCount: history.length,
        listings: [],
        history,
        historyFilter: session.historyFilter,
        ...this.marketFields(playerId),
        ...(session.message ? { message: session.message } : {}),
      });
    }
    if (session.screen === 'sell-pick' || session.screen === 'sell-confirm') {
      const slot = session.slot;
      const current = slot !== undefined ? inventory.getSlot(slot) : null;
      const maxAmount = current?.count ?? session.expectedItem?.count ?? 1;
      const amount = Math.min(session.amount ?? maxAmount, maxAmount);
      return withSource({
        type: 'auction',
        screen: session.screen,
        title: session.screen === 'sell-confirm' ? 'Подтверждение продажи' : 'Выставить на продажу',
        search: '',
        page: 1,
        totalPages: 1,
        totalCount: 0,
        listings: [],
        inventorySlots: inventory.slots,
        ...(session.message ? { message: session.message } : {}),
        selected: {
          ...(slot !== undefined ? { slot } : {}),
          amount,
          maxAmount,
          priceText: session.priceText,
          ...(current || session.expectedItem
            ? {
              item: {
                ...cloneStack(current ?? session.expectedItem!)!,
                count: amount,
              },
            }
            : {}),
        },
      });
    }
    if (session.screen === 'mine' || session.screen === 'manage' || session.screen === 'claim' || session.screen === 'relist') {
      const page = this.queryMine(playerId, session.page);
      session.page = page.page;
      const selected = session.listingId ? this.listings.get(session.listingId) : undefined;
      if (session.screen === 'manage' && selected && isReturnableStatus(selected.status)) {
        session.screen = 'claim';
      }
      const title = session.screen === 'claim' ? 'Возврат предмета'
        : session.screen === 'relist' ? 'Изменить цену'
          : session.screen === 'manage' ? 'Ваш товар'
            : 'Мои товары';
      return withSource({
        type: 'auction',
        screen: session.screen,
        title,
        search: '',
        page: page.page,
        totalPages: page.totalPages,
        totalCount: page.totalCount,
        listings: page.listings.map((listing) => this.toNetworkListing(listing, now)),
        ...this.marketFields(playerId),
        ...(session.message ? { message: session.message } : {}),
        ...(selected ? {
          selected: {
            listingId: selected.listingId,
            item: cloneStack(selected.item),
            priceText: session.priceText,
            prompt: selected.status === 'EXPIRED'
              ? 'Срок продажи истёк'
              : selected.status === 'CANCELLED'
                ? 'Товар снят с продажи'
                : `Цена: ${formatMegacoins(selected.price)}`,
          },
        } : {}),
      });
    }
    return withSource({
      type: 'auction',
      screen: 'closed',
      title: '',
      search: '',
      page: 1,
      totalPages: 1,
      totalCount: 0,
      listings: [],
    });
  }
}

function parseHistoryEntry(value: unknown): AuctionHistoryEntry | undefined {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.playerId !== 'string') return undefined;
  if (typeof value.type !== 'string' || !isAuctionHistoryKind(value.type)) return undefined;
  if (typeof value.itemId !== 'string' || !value.itemId) return undefined;
  const quantity = Number(value.quantity);
  const totalPrice = Number(value.totalPrice);
  const timestamp = Number(value.timestamp);
  if (!Number.isInteger(quantity) || quantity < 1) return undefined;
  if (!Number.isInteger(totalPrice) || totalPrice < 0) return undefined;
  if (!Number.isFinite(timestamp)) return undefined;
  const fee = Number(value.fee);
  const sellerPayout = Number(value.sellerPayout);
  return {
    id: value.id,
    playerId: value.playerId,
    type: value.type,
    itemId: value.itemId,
    quantity,
    totalPrice,
    timestamp,
    ...(Number.isInteger(fee) && fee >= 0 ? { fee } : {}),
    ...(Number.isInteger(sellerPayout) && sellerPayout >= 0 ? { sellerPayout } : {}),
  };
}

function paginate(listings: AuctionListing[], requestedPage: number, pageSize: number): AuctionPage {
  const totalCount = listings.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize) || 1);
  const page = totalCount === 0 ? 1 : Math.min(Math.max(1, requestedPage), totalPages);
  const start = (page - 1) * pageSize;
  return {
    listings: listings.slice(start, start + pageSize),
    totalCount,
    page,
    totalPages: totalCount === 0 ? 1 : totalPages,
  };
}
