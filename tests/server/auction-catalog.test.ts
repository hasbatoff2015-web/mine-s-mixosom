import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Inventory, createItemStack } from '../../src/inventory';
import { auctionCategoryOf, formatAuctionUnitPrice } from '../../src/items/auctionCategories';
import { parseClientMessage } from '../../shared/protocol';
import { JsonFileStore } from '../../server/services/jsonStore';
import { EconomyService } from '../../server/services/economy';
import { syncAuction, AuctionService } from '../../server/services/auction';

describe('auction categories', () => {
  it('keeps every registry kind visible and does not drop unknown ids', () => {
    expect(auctionCategoryOf('stone')).toBe('blocks');
    expect(auctionCategoryOf('diamond')).toBe('resources');
    expect(auctionCategoryOf('iron_sword')).toBe('gear');
    expect(auctionCategoryOf('iron_pickaxe')).toBe('tools');
    expect(auctionCategoryOf('bread')).toBe('food');
    expect(auctionCategoryOf('wheat_seeds')).toBe('food');
    expect(auctionCategoryOf('potion_regeneration')).toBe('potions');
    expect(auctionCategoryOf('white_wool')).toBe('decor');
    expect(auctionCategoryOf('painting_01_villager_hmm')).toBe('decor');
    expect(auctionCategoryOf('not_a_real_item_yet')).toBe('resources');
    expect(formatAuctionUnitPrice(100, 64)).toBe('1,56');
    expect(formatAuctionUnitPrice(80, 8)).toBe('10');
    expect(formatAuctionUnitPrice(1, 1)).toBe('1');
  });
});

describe('auction catalog query', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function setup() {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ah-cat-'));
    dirs.push(dir);
    const store = new JsonFileStore(dir);
    const economy = new EconomyService(store);
    economy.setBalance('buyer', 5000, 'ADMIN_SET');
    const auction = new AuctionService(store, economy);
    return { economy, auction };
  }

  function list(auction: AuctionService, seller: string, itemId: string, count: number, price: number, slot = 0) {
    const inventory = new Inventory();
    inventory.setSlot(slot, createItemStack(itemId, count));
    return syncAuction(auction.createListing(seller, seller, inventory, slot, count, price));
  }

  it('filters by category, sorts by unit price, and counts the full catalog', async () => {
    const { auction } = await setup();
    list(auction, 'seller', 'stone', 8, 80);
    list(auction, 'seller', 'diamond', 2, 100, 1);
    list(auction, 'other', 'bread', 4, 40, 0);
    const blocks = auction.queryBrowse({ category: 'blocks', excludeSellerId: 'other' });
    expect(blocks.listings.map((row) => row.item.itemId)).toEqual(['stone']);
    const priced = auction.queryBrowse({ sort: 'price_asc' });
    const units = priced.listings.map((row) => row.price / row.item.count);
    expect(units).toEqual([...units].sort((a, b) => a - b));
    const counts = auction.categoryCounts('nobody');
    expect(counts.find((row) => row.id === 'all')?.count).toBe(3);
    expect(counts.find((row) => row.id === 'blocks')?.count).toBe(1);
    expect(counts.find((row) => row.id === 'food')?.count).toBe(1);
  });

  it('records a completed sale once and hides the other player history', async () => {
    const { auction, economy } = await setup();
    economy.setBalance('buyer', 5000, 'ADMIN_SET');
    const created = list(auction, 'seller', 'diamond', 1, 100);
    const buyer = new Inventory();
    const result = syncAuction(auction.buyListing('buyer', 'Buyer', buyer, created.listing!.listingId));
    expect(result.ok).toBe(true);
    expect(auction.historyEntries('buyer')).toHaveLength(1);
    expect(auction.historyEntries('seller')).toHaveLength(1);
    expect(auction.historyEntries('buyer')[0]?.type).toBe('buy');
    expect(auction.historyRows('buyer', 'sell')).toHaveLength(0);
    expect(auction.historyRows('stranger')).toHaveLength(0);
    auction.openHistory('buyer');
    const message = auction.buildMessage('buyer', buyer);
    expect(message.screen).toBe('history');
    expect(message.history).toHaveLength(1);
    expect(message.balance).toBe(economy.getBalance('buyer'));
    expect(message.history?.some((row) => row.kind === 'sell')).toBe(false);
  });

  it('keeps the seller lot in the catalog and still refuses the purchase', async () => {
    const { auction } = await setup();
    const created = list(auction, 'seller', 'stone', 64, 100);
    const visible = auction.queryBrowse({});
    expect(visible.listings.map((row) => row.sellerPlayerId)).toEqual(['seller']);
    auction.openBrowse('seller');
    const message = auction.buildMessage('seller', new Inventory());
    expect(message.listings).toHaveLength(1);
    expect(message.listings[0]?.own).toBe(true);
    expect(message.listings[0]?.tooltip).toContain('Ваш лот');
    expect(message.listings[0]?.tooltip).toContain('1,56');
    expect(message.listings[0]?.price).toBe(100);
    const denied = syncAuction(auction.buyListing('seller', 'Seller', new Inventory(), created.listing!.listingId));
    expect(denied.ok).toBe(false);
    expect(denied.error).toContain('собственн');
  });

  it('drops a catalog request that is older than the one already applied', async () => {
    const { auction } = await setup();
    auction.noteViewSeq('buyer', 4);
    auction.setCategory('buyer', 'tools');
    expect(auction.isStaleView('buyer', 4)).toBe(false);
    expect(auction.isStaleView('buyer', 3)).toBe(true);
    auction.noteViewSeq('buyer', 3);
    expect(auction.session('buyer').viewSeq).toBe(4);
    expect(auction.session('buyer').category).toBe('tools');
  });

  it('accepts catalog actions and ignores a forged price on browse filters', () => {
    const parsed = parseClientMessage({
      type: 'auction_action',
      action: 'category',
      category: 'tools',
      sort: 'price_desc',
      price: -1,
    });
    expect(parsed).toMatchObject({ type: 'auction_action', action: 'category', category: 'tools' });
    if (parsed && 'type' in parsed) expect(parsed.type).toBe('auction_action');
  });
});
