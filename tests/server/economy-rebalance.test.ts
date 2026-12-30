import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { MOB_DEFINITIONS } from '../../src/entities/mobDefinitions';
import { Inventory, createItemStack } from '../../src/inventory';
import { auctionFee, auctionSellerPayout } from '../../shared/auctionFee';
import { JsonFileStore } from '../../server/services/jsonStore';
import {
  ECONOMY_INITIAL_BALANCE,
  EconomyService,
  MOB_REWARDS,
  blockReward,
  mobReward,
} from '../../server/services/economy';
import { syncAuction, AuctionService } from '../../server/services/auction';

const FEE_CASES: ReadonlyArray<readonly [number, number, number]> = [
  [10, 0, 10],
  [49, 0, 49],
  [50, 1, 49],
  [99, 1, 98],
  [100, 2, 98],
  [999, 19, 980],
  [1_000, 20, 980],
  [10_000, 200, 9_800],
  [100_000, 2_000, 98_000],
];

describe('economy rebalance: mining, mobs, auction fee', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function stores() {
    const dir = await mkdtemp(join(tmpdir(), 'fc-rebalance-'));
    dirs.push(dir);
    const store = new JsonFileStore(dir);
    const economy = new EconomyService(store);
    const auction = new AuctionService(store, economy);
    return { store, economy, auction };
  }

  it('never pays Megacoins for any block id', async () => {
    const { economy } = await stores();
    const ids = [
      BlockId.Dirt, BlockId.GrassBlock, BlockId.Sand, BlockId.Gravel, BlockId.Clay, BlockId.Sandstone,
      BlockId.Stone, BlockId.OakLog, BlockId.BirchLog, BlockId.SpruceLog, BlockId.CoalOre, BlockId.IronOre,
      BlockId.GoldOre, BlockId.RedstoneOre, BlockId.DiamondOre, BlockId.TitaniumOre,
    ];
    for (const blockId of ids) {
      expect(blockReward(blockId)).toBe(0);
      expect(economy.rewardBlockBreak('miner', blockId).amount).toBe(0);
      expect(economy.rewardBlockBreak('miner', blockId, { placed: true }).amount).toBe(0);
      expect(economy.rewardBlockBreak('miner', blockId, { source: 'automine' }).amount).toBe(0);
    }
    expect(economy.getBalance('miner')).toBe(ECONOMY_INITIAL_BALANCE);
    expect(economy.getTransactionHistory('miner').some((tx) => tx.reason === 'BLOCK_BREAK')).toBe(false);
  });

  it('pays the approved mob table once per death and leaves item loot unchanged', async () => {
    const { economy } = await stores();
    const paid: Record<string, number> = {
      chicken: 2, pig: 3, sheep: 3, cow: 4, spider: 8, zombie: 10, skeleton: 12, creeper: 15, nether_skeleton: 20,
    };
    let expected = ECONOMY_INITIAL_BALANCE;
    for (const [kind, amount] of Object.entries(paid)) {
      expect(MOB_REWARDS[kind as keyof typeof MOB_REWARDS]).toBe(amount);
      expect(mobReward(kind)).toBe(amount);
      expect(economy.rewardMobKill('hunter', kind, `${kind}-1`).amount).toBe(amount);
      expect(economy.rewardMobKill('hunter', kind, `${kind}-1`).ok).toBe(false);
      expected += amount;
    }
    for (const kind of ['mega_zombie', 'wolf', 'cat', 'pet_bee', 'pet_creeper']) {
      expect(mobReward(kind)).toBe(0);
      expect(economy.rewardMobKill('hunter', kind, `${kind}-1`).ok).toBe(false);
    }
    expect(economy.getBalance('hunter')).toBe(expected);
    expect(MOB_DEFINITIONS.nether_skeleton.loot).toEqual([
      { itemId: 'fire_arrow', min: 1, max: 1, chance: 0.2 },
      { itemId: 'enchantment_shard', min: 1, max: 1, chance: 1 },
      { itemId: 'nether_skeleton_spawner', min: 1, max: 1, chance: 0.001 },
    ]);
    expect(MOB_DEFINITIONS.mega_zombie.loot).toEqual([]);
    expect(MOB_DEFINITIONS.chicken.loot).toEqual([
      { itemId: 'chicken', min: 1, max: 1 },
      { itemId: 'feather', min: 0, max: 2 },
      { itemId: 'chicken_spawner', min: 1, max: 1, chance: 0.001 },
    ]);
  });

  it.each(FEE_CASES)('charges floor 2%% on a completed sale of %i', async (price, fee, payout) => {
    expect(auctionFee(price)).toBe(fee);
    expect(auctionSellerPayout(price)).toBe(payout);
    const { economy, auction } = await stores();
    economy.setBalance('buyer', 200_000, 'ADMIN_SET');
    economy.setBalance('seller', 100, 'ADMIN_SET');
    const sellerInv = new Inventory();
    sellerInv.setSlot(0, createItemStack('dirt', 1));
    const listed = syncAuction(auction.createListing('seller', 'Ada', sellerInv, 0, 1, price));
    expect(listed.ok).toBe(true);
    const bought = auction.buyListing('buyer', 'Bob', new Inventory(), listed.listing!.listingId);
    expect(bought.ok).toBe(true);
    expect(economy.getBalance('buyer')).toBe(200_000 - price);
    expect(economy.getBalance('seller')).toBe(100 + payout);
    expect(economy.getBalance('buyer') + economy.getBalance('seller')).toBe(200_100 - fee);
    const sell = auction.historyEntries('seller')[0]!;
    expect(sell.totalPrice).toBe(price);
    expect(sell.fee).toBe(fee);
    expect(sell.sellerPayout).toBe(payout);
    expect(auction.historyEntries('buyer')[0]!.totalPrice).toBe(price);
  });

  it('does not take a fee for failed, cancelled, expired, or self-buy attempts', async () => {
    const { economy, auction } = await stores();
    const sellerInv = new Inventory();
    sellerInv.setSlot(0, createItemStack('iron_ingot', 1));
    const listed = syncAuction(auction.createListing('seller', 'Ada', sellerInv, 0, 1, 1_000));
    const listingId = listed.listing!.listingId;
    economy.setBalance('broke', 10, 'ADMIN_SET');
    expect(auction.buyListing('broke', 'Bob', new Inventory(), listingId).ok).toBe(false);
    expect(auction.buyListing('seller', 'Ada', new Inventory(), listingId).ok).toBe(false);
    const full = new Inventory();
    for (let i = 0; i < Inventory.SLOT_COUNT; i += 1) full.setSlot(i, createItemStack('dirt', 64));
    economy.setBalance('full', 5_000, 'ADMIN_SET');
    expect(auction.buyListing('full', 'Carl', full, listingId).error).toBe('Недостаточно места в инвентаре.');
    expect(economy.getBalance('full')).toBe(5_000);
    expect(economy.getBalance('seller')).toBe(ECONOMY_INITIAL_BALANCE);
    expect(auction.cancelListing('seller', listingId).ok).toBe(true);
    economy.setBalance('buyer', 5_000, 'ADMIN_SET');
    expect(auction.buyListing('buyer', 'Bob', new Inventory(), listingId).ok).toBe(false);
    expect(economy.getBalance('buyer')).toBe(5_000);
    expect(economy.getBalance('seller')).toBe(ECONOMY_INITIAL_BALANCE);
  });

  it('refunds the full price and restores the destroyed fee when delivery fails', async () => {
    const { economy, auction } = await stores();
    economy.setBalance('buyer', 2_000, 'ADMIN_SET');
    economy.setBalance('seller', 100, 'ADMIN_SET');
    const sellerInv = new Inventory();
    sellerInv.setSlot(0, createItemStack('diamond', 1));
    const listed = syncAuction(auction.createListing('seller', 'Ada', sellerInv, 0, 1, 1_000));
    const buyerInv = new Inventory();
    const originalAdd = buyerInv.add.bind(buyerInv);
    buyerInv.add = () => createItemStack('diamond', 1);
    const bought = auction.buyListing('buyer', 'Bob', buyerInv, listed.listing!.listingId);
    buyerInv.add = originalAdd;
    expect(bought.ok).toBe(false);
    expect(economy.getBalance('buyer')).toBe(2_000);
    expect(economy.getBalance('seller')).toBe(100);
    expect(auction.getListing(listed.listing!.listingId)?.status).toBe('ACTIVE');
  });

  it('keeps Anarchy, Survival, and Peaceful balances independent', async () => {
    const anarchy = await stores();
    const survival = await stores();
    const peaceful = await stores();
    anarchy.economy.setBalance('p', 500, 'ADMIN_SET');
    survival.economy.setBalance('p', 700, 'ADMIN_SET');
    peaceful.economy.setBalance('p', 900, 'ADMIN_SET');
    anarchy.economy.rewardMobKill('p', 'zombie', 'z-a');
    expect(anarchy.economy.getBalance('p')).toBe(510);
    expect(survival.economy.getBalance('p')).toBe(700);
    expect(peaceful.economy.getBalance('p')).toBe(900);
  });
});
