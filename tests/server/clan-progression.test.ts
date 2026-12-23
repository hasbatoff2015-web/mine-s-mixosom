import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clanDayKey, clanWeekKey } from '../../shared/clanCalendar';
import {
  CLAN_BANNER_IDS,
  clanLevelFromXp,
  clanMaxMembersForLevel,
  clanRestorationFee,
  clanScaledWeeklyTarget,
  clanWeeklyMaintenance,
  clanXpFloorForLevel,
} from '../../shared/clanProgression';
import { CLAN_DAILY_QUESTS, CLAN_WEEKLY_QUESTS, clanDailyQuestById, clanWeeklyQuestById } from '../../shared/clanQuests';
import { BlockId } from '../../src/blocks';
import { CLAN_ACTIVE_SECONDS, CLAN_BANNER_CHANGE_COST } from '../../shared/clanProgression';
import { parseClientMessage } from '../../shared/protocol';
import { ClanService } from '../../server/services/clan';
import { EconomyService } from '../../server/services/economy';
import { JsonFileStore } from '../../server/services/jsonStore';
import { ActivePlayClock, ActivePlaytimeTracker } from '../../server/services/activePlaytime';
import { clanBannerPalette } from '../../src/rendering/clanBannerDesigns';

const dirs: string[] = [];

function tempStore(): JsonFileStore {
  const dir = mkdtempSync(join(tmpdir(), 'clan-prog-'));
  dirs.push(dir);
  return new JsonFileStore(dir);
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('clan progression rules', () => {
  it('maps all 10 XP thresholds and member caps', () => {
    expect(clanLevelFromXp(0)).toBe(1);
    expect(clanLevelFromXp(999)).toBe(1);
    expect(clanLevelFromXp(1000)).toBe(2);
    expect(clanLevelFromXp(3000)).toBe(3);
    expect(clanLevelFromXp(6000)).toBe(4);
    expect(clanLevelFromXp(10000)).toBe(5);
    expect(clanLevelFromXp(16000)).toBe(6);
    expect(clanLevelFromXp(25000)).toBe(7);
    expect(clanLevelFromXp(38000)).toBe(8);
    expect(clanLevelFromXp(56000)).toBe(9);
    expect(clanLevelFromXp(80000)).toBe(10);
    expect(clanLevelFromXp(90000)).toBe(10);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((level) => clanMaxMembersForLevel(level))).toEqual([20, 22, 22, 24, 24, 26, 26, 28, 28, 30]);
    expect(clanMaxMembersForLevel(10, false)).toBe(20);
  });

  it('keeps the quest library at 70 daily and 30 weekly ids', () => {
    expect(CLAN_DAILY_QUESTS).toHaveLength(70);
    expect(CLAN_WEEKLY_QUESTS).toHaveLength(30);
    expect(new Set(CLAN_DAILY_QUESTS.map((quest) => quest.id)).size).toBe(70);
    expect(new Set(CLAN_WEEKLY_QUESTS.map((quest) => quest.id)).size).toBe(30);
    expect(CLAN_BANNER_IDS).toHaveLength(30);
    expect(new Set(CLAN_BANNER_IDS.map((id) => clanBannerPalette(id).motif + clanBannerPalette(id).field)).size).toBeGreaterThan(8);
  });

  it('scales weekly targets and maintenance from the documented formulas', () => {
    expect(clanScaledWeeklyTarget(2000, 0)).toBe(500);
    expect(clanScaledWeeklyTarget(2000, 5)).toBe(500);
    expect(clanScaledWeeklyTarget(2000, 10)).toBe(1000);
    expect(clanScaledWeeklyTarget(2000, 20)).toBe(2000);
    expect(clanScaledWeeklyTarget(2000, 30)).toBe(3000);
    expect(clanWeeklyMaintenance(1, 20)).toBe(100);
    expect(clanWeeklyMaintenance(10, 20)).toBe(1000);
    expect(clanWeeklyMaintenance(10, 30)).toBe(1500);
    expect(clanWeeklyMaintenance(1, 5)).toBe(25);
    expect(clanWeeklyMaintenance(4, 0)).toBe(0);
    expect(clanRestorationFee(5, 0)).toBe(13);
    expect(clanXpFloorForLevel(4)).toBe(6000);
  });

  it('computes Monday week keys in an explicit timezone', () => {
    const monday = Date.UTC(2026, 11, 21, 0, 0, 0);
    expect(clanWeekKey(monday, 'UTC')).toBe('2026-12-21');
    expect(clanDayKey(monday, 'UTC')).toBe('2026-12-21');
    expect(clanWeekKey(Date.UTC(2026, 11, 20, 23, 0, 0), 'UTC')).toBe('2026-12-14');
  });
});

describe('clan progression persistence and quests', () => {
  it('migrates an old clan to level 1 with empty treasury and keeps the base', () => {
    const store = tempStore();
    store.save('clans/clans', {
      nextClanId: 2,
      nextInvitationId: 1,
      nextRequestId: 1,
      clans: [{
        clanId: 'clan-1',
        name: 'Старый',
        nameKey: 'старый',
        icon: 'shield',
        ownerId: 'owner',
        memberIds: ['owner'],
        roles: { owner: 'leader' },
        createdAt: 1,
        base: { worldId: 'world', x: 1, y: 2, z: 3, claimId: 'clan:clan-1:base' },
      }],
      invitations: [],
      requests: [],
    });
    const clan = new ClanService(store, new EconomyService(store));
    const record = clan.getClan('clan-1')!;
    const progress = clan.progression.progressOf('clan-1', record.icon);
    expect(progress.level).toBe(1);
    expect(progress.totalXp).toBe(0);
    expect(progress.treasuryBalance).toBe(0);
    expect(progress.appearance.emblemIcon).toBe('shield');
    expect(record.base?.claimId).toBe('clan:clan-1:base');
    const again = new ClanService(store, new EconomyService(store));
    expect(again.progression.progressOf('clan-1', 'shield').level).toBe(1);
    expect(again.getClan('clan-1')?.base?.x).toBe(1);
  });

  it('assigns three daily quests and three weekly quests after create', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    const created = clan.createClan('owner', 'Волки', 'swords');
    expect(created.ok).toBe(true);
    const id = created.clan!.clanId;
    expect(clan.progression.dailyView('owner', id, 'swords')).toHaveLength(3);
    expect(clan.progression.weeklyView(id, 'swords')).toHaveLength(3);
    const first = clan.progression.dailyView('owner', id, 'swords').map((quest) => quest.id);
    const reloaded = new ClanService(store, economy);
    expect(reloaded.progression.dailyView('owner', id, 'swords').map((quest) => quest.id)).toEqual(first);
  });

  it('credits daily XP once and respects membership', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    const created = clan.createClan('owner', 'Щит', 'shield');
    const id = created.clan!.clanId;
    const daily = clan.progression.dailyView('owner', id, 'shield');
    expect(daily).toHaveLength(3);
    const quest = daily[0]!;
    const beforeXp = clan.progression.progressOf(id, 'shield').totalXp;
    completeDailyQuest(clan, 'owner', quest.id, 'xp-once');
    const afterQuest = clan.progression.dailyView('owner', id, 'shield').find((row) => row.id === quest.id)!;
    expect(afterQuest.progress).toBe(afterQuest.target);
    expect(afterQuest.status === 'complete' || afterQuest.status === 'xp_cap').toBe(true);
    const credited = clan.progression.progressOf(id, 'shield').totalXp;
    expect(credited).toBe(beforeXp + quest.xp);
    completeDailyQuest(clan, 'owner', quest.id, 'xp-once');
    expect(clan.progression.progressOf(id, 'shield').totalXp).toBe(credited);
    clan.noteQuestEvent({ eventId: 'dup-1', playerId: 'stranger', metric: 'mob_kills', mobKind: 'zombie' });
    expect(clan.progression.progressOf(id, 'shield').totalXp).toBe(credited);
    expect(clan.progression.dailyView('owner', id, 'shield').find((row) => row.id === quest.id)?.progress).toBe(afterQuest.progress);
  });

  it('deposits treasury once and rejects withdraw', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'Казна', 'crown');
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 250,
      clientRequestId: 'dep-1',
    });
    expect(economy.getBalance('owner')).toBe(20_100 - 10_000 - 250);
    expect(clan.progression.progressOf(clan.playerClan('owner')!.clanId, 'crown').treasuryBalance).toBe(250);
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 250,
      clientRequestId: 'dep-1',
    });
    expect(economy.getBalance('owner')).toBe(20_100 - 10_000 - 250);
    expect(parseClientMessage({ type: 'clan_action', action: 'withdraw_treasury' })).toMatchObject({
      error: 'clan_action.action invalid',
    });
  });

  it('stores the JSON treasury debit pairId and recovers a crash without a second withdraw', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'КазнаПара', 'crown');
    const clanId = clan.playerClan('owner')!.clanId;
    const before = economy.getBalance('owner');
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 250,
      clientRequestId: 'dep-pair',
    });
    expect(economy.findTransactionByPairId('dep-pair')?.pairId).toBe('dep-pair');
    expect(economy.findTransactionByPairId('dep-pair')?.amount).toBe(250);
    expect(economy.getBalance('owner')).toBe(before - 250);

    const crashId = 'dep-crash';
    clan.progression.prepareDeposit(crashId, 'owner', clanId, 400);
    expect(economy.withdraw('owner', 400, 'CLAN_TREASURY', clanId, crashId).ok).toBe(true);
    const afterCrashDebit = economy.getBalance('owner');
    expect(clan.progression.pendingDeposit(crashId)?.status).toBe('prepared');

    const recovered = new ClanService(store, economy);
    await recovered.recoverPendingTreasuryDeposits();
    expect(economy.getBalance('owner')).toBe(afterCrashDebit);
    expect(recovered.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(650);
    expect(recovered.progression.pendingDeposits()).toEqual([]);
    expect(recovered.progression.ledgerEntry(crashId)?.amount).toBe(400);

    await recovered.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 400,
      clientRequestId: crashId,
    });
    expect(economy.getBalance('owner')).toBe(afterCrashDebit);
    expect(recovered.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(650);
  });

  it('rejects reused treasury request ids with a different amount, player, or clan', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    economy.deposit('other', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'КазнаА', 'crown');
    clan.createClan('other', 'КазнаБ', 'shield');
    const clanA = clan.playerClan('owner')!.clanId;
    const clanB = clan.playerClan('other')!.clanId;
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 250,
      clientRequestId: 'dep-shared',
    });
    const ownerBalance = economy.getBalance('owner');
    const otherBalance = economy.getBalance('other');
    const treasuryA = clan.progression.progressOf(clanA, 'crown').treasuryBalance;
    const treasuryB = clan.progression.progressOf(clanB, 'shield').treasuryBalance;

    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 300,
      clientRequestId: 'dep-shared',
    });
    await clan.handleAction('other', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 250,
      clientRequestId: 'dep-shared',
    });
    expect(economy.getBalance('owner')).toBe(ownerBalance);
    expect(economy.getBalance('other')).toBe(otherBalance);
    expect(clan.progression.progressOf(clanA, 'crown').treasuryBalance).toBe(treasuryA);
    expect(clan.progression.progressOf(clanB, 'shield').treasuryBalance).toBe(treasuryB);
    expect(clan.progression.ledgerEntry('dep-shared')?.clanId).toBe(clanA);
    expect(clan.progression.pendingDeposits()).toEqual([]);
  });

  it('does not double-debit concurrent treasury deposits with the same request id', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'КазнаГонка', 'crown');
    const clanId = clan.playerClan('owner')!.clanId;
    const before = economy.getBalance('owner');
    await Promise.all([
      clan.handleAction('owner', { type: 'clan_action', action: 'deposit_treasury', amount: 250, clientRequestId: 'dep-race' }),
      clan.handleAction('owner', { type: 'clan_action', action: 'deposit_treasury', amount: 250, clientRequestId: 'dep-race' }),
    ]);
    await clan.handleAction('owner', { type: 'clan_action', action: 'deposit_treasury', amount: 250, clientRequestId: 'dep-race' });
    expect(economy.getBalance('owner')).toBe(before - 250);
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(250);
    expect(clan.progression.ledgerFor(clanId).filter((row) => row.transactionId === 'dep-race')).toHaveLength(1);
    expect(clan.progression.pendingDeposits()).toEqual([]);
  });

  it('keeps postgres treasury request payload bound to the same request id', async () => {
    const store = tempStore();
    const inner = new EconomyService(store);
    inner.deposit('owner', 20_000, 'test');
    const seen = new Map<string, string>();
    const sources = new Set<string>();
    const economy = new Proxy(inner, {
      get(target, prop, receiver) {
        if (prop === 'backend') return 'postgres';
        if (prop === 'hasEconomicSource') {
          return async (_type: string, sourceId: string) => sources.has(sourceId);
        }
        if (prop === 'withdraw') {
          return (playerId: string, amount: number, reason: string, relatedPlayerId?: string, pairOrRequest?: string | { requestId: string; operation: string; actorId: string; payload: unknown }) => {
            if (pairOrRequest && typeof pairOrRequest === 'object') {
              const fingerprint = JSON.stringify(pairOrRequest);
              const previous = seen.get(pairOrRequest.requestId);
              if (previous && previous !== fingerprint) {
                return { ok: false, error: 'conflict', balance: target.getBalance(playerId) };
              }
              if (previous) return { ok: true, amount, balance: target.getBalance(playerId), replayed: true };
              seen.set(pairOrRequest.requestId, fingerprint);
              sources.add(pairOrRequest.requestId);
              return target.withdraw(playerId, amount, reason, relatedPlayerId, pairOrRequest.requestId);
            }
            return target.withdraw(playerId, amount, reason, relatedPlayerId, pairOrRequest);
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const clan = new ClanService(store, economy);
    const createId = '11111111-1111-4111-8111-111111111111';
    expect(clan.createClan('owner', 'КазнаПг', 'crown', {
      requestId: createId,
      operation: 'economy.clan_create',
      actorId: 'owner',
      payload: { name: 'КазнаПг' },
    }).ok).toBe(true);
    const clanId = clan.playerClan('owner')!.clanId;
    const requestId = '22222222-2222-4222-8222-222222222222';
    const before = inner.getBalance('owner');
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 250,
      clientRequestId: requestId,
    });
    expect(inner.getBalance('owner')).toBe(before - 250);
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(250);
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 400,
      clientRequestId: requestId,
    });
    expect(inner.getBalance('owner')).toBe(before - 250);
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(250);
    expect(clan.progression.pendingDeposits()).toEqual([]);
  });

  it('binds paid banner changes to the original design id', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'Знамя', 'crown');
    const clanId = clan.playerClan('owner')!.clanId;
    const progress = clan.progression.progressOf(clanId, 'crown');
    progress.totalXp = 1000;
    progress.level = 2;
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'deposit_treasury',
      amount: 1500,
      clientRequestId: 'banner-fund',
    });
    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'select_banner',
      bannerDesignId: 'BANNER-01',
      clientRequestId: 'banner-free',
    });
    expect(clan.progression.progressOf(clanId, 'crown').bannerDesignId).toBe('BANNER-01');
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(1500);

    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'select_banner',
      bannerDesignId: 'BANNER-02',
      clientRequestId: 'banner-paid',
    });
    expect(clan.progression.progressOf(clanId, 'crown').bannerDesignId).toBe('BANNER-02');
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(1500 - CLAN_BANNER_CHANGE_COST);
    expect(clan.progression.ledgerEntry('banner-paid')?.metadata?.designId).toBe('BANNER-02');

    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'select_banner',
      bannerDesignId: 'BANNER-02',
      clientRequestId: 'banner-paid',
    });
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(1000);

    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'select_banner',
      bannerDesignId: 'BANNER-03',
      clientRequestId: 'banner-paid',
    });
    expect(clan.progression.progressOf(clanId, 'crown').bannerDesignId).toBe('BANNER-02');
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(1000);

    await clan.handleAction('owner', {
      type: 'clan_action',
      action: 'select_banner',
      bannerDesignId: 'BANNER-03',
      clientRequestId: 'banner-next',
    });
    expect(clan.progression.progressOf(clanId, 'crown').bannerDesignId).toBe('BANNER-03');
    expect(clan.progression.progressOf(clanId, 'crown').treasuryBalance).toBe(500);
  });

  it('counts sub-meter explore segments once through noteExplore', () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'Путь', 'crown');
    const clanId = clan.playerClan('owner')!.clanId;
    clan.progression.pinDailyQuests('owner', clanId, ['D-EXP-02', 'D-EXP-05', 'D-EXP-09']);
    clan.progression.pinWeeklyQuests(clanId, 'crown', ['W-EXP-02', 'W-EXP-01', 'W-EXP-03']);
    const step = (distance: number, teleported = false, segmentKey?: string) => {
      clan.noteExplore('owner', {
        chunkKey: 'overworld:0:0',
        biome: 'plains',
        dimension: 'overworld',
        distance,
        teleported,
        ...(segmentKey ? { segmentKey } : {}),
      });
    };
    step(0.25);
    step(0.25);
    step(0.25);
    step(0.25);
    expect(clan.progression.dayExploreDistance('owner')).toBe(1);
    expect(clan.progression.dailyView('owner', clanId, 'crown').find((quest) => quest.id === 'D-EXP-02')?.progress).toBe(1);
    expect(clan.progression.weeklyView(clanId, 'crown').find((quest) => quest.id === 'W-EXP-02')?.progress).toBe(1);

    const lastKey = clan.progression.lastDistanceSegmentKey('owner');
    expect(lastKey).toBe('seq:4');
    step(0.25, false, lastKey);
    expect(clan.progression.dayExploreDistance('owner')).toBe(1);
    expect(clan.progression.dailyView('owner', clanId, 'crown').find((quest) => quest.id === 'D-EXP-02')?.progress).toBe(1);

    step(0.4);
    step(0.4);
    expect(clan.progression.dayExploreDistance('owner')).toBeCloseTo(1.8);
    expect(clan.progression.dailyView('owner', clanId, 'crown').find((quest) => quest.id === 'D-EXP-02')?.progress).toBeCloseTo(1.8);

    step(3, true);
    step(12);
    step(20);
    expect(clan.progression.dayExploreDistance('owner')).toBeCloseTo(1.8);
    expect(clan.progression.weeklyView(clanId, 'crown').find((quest) => quest.id === 'W-EXP-02')?.progress).toBeCloseTo(1.8);
  });

  it('counts a repeated A to B walk as a new movement event', () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.createClan('owner', 'Маршрут', 'crown');
    const clanId = clan.playerClan('owner')!.clanId;
    clan.progression.pinDailyQuests('owner', clanId, ['D-EXP-02', 'D-EXP-05', 'D-EXP-09']);
    clan.progression.pinWeeklyQuests(clanId, 'crown', ['W-EXP-02', 'W-EXP-01', 'W-EXP-03']);
    const walk = (distance: number) => {
      clan.noteExplore('owner', {
        chunkKey: 'overworld:1:1',
        biome: 'plains',
        dimension: 'overworld',
        distance,
        teleported: false,
      });
    };
    walk(2);
    walk(2);
    walk(2);
    expect(clan.progression.dayExploreDistance('owner')).toBe(6);
    expect(clan.progression.lastDistanceSegmentKey('owner')).toBe('seq:3');
    expect(clan.progression.dailyView('owner', clanId, 'crown').find((quest) => quest.id === 'D-EXP-02')?.progress).toBe(6);
    expect(clan.progression.weeklyView(clanId, 'crown').find((quest) => quest.id === 'W-EXP-02')?.progress).toBe(6);

    walk(1);
    walk(1);
    walk(2);
    expect(clan.progression.dayExploreDistance('owner')).toBe(10);
    expect(clan.progression.dailyView('owner', clanId, 'crown').find((quest) => quest.id === 'D-EXP-02')?.progress).toBe(10);
    expect(clan.progression.weeklyView(clanId, 'crown').find((quest) => quest.id === 'W-EXP-02')?.progress).toBe(10);

    clan.progression.persist();
    const restored = new ClanService(store, economy);
    expect(restored.progression.dayExploreDistance('owner')).toBe(10);
    restored.noteExplore('owner', {
      chunkKey: 'overworld:1:1',
      biome: 'plains',
      dimension: 'overworld',
      distance: 2,
      teleported: false,
      segmentKey: 'seq:6',
    });
    expect(restored.progression.dayExploreDistance('owner')).toBe(10);
    restored.noteExplore('owner', {
      chunkKey: 'overworld:1:1',
      biome: 'plains',
      dimension: 'overworld',
      distance: 2,
      teleported: false,
    });
    expect(restored.progression.dayExploreDistance('owner')).toBe(12);
    expect(restored.progression.lastDistanceSegmentKey('owner')).toBe('seq:7');
    expect(restored.progression.dailyView('owner', clanId, 'crown').find((quest) => quest.id === 'D-EXP-02')?.progress).toBe(12);
    expect(restored.progression.weeklyView(clanId, 'crown').find((quest) => quest.id === 'W-EXP-02')?.progress).toBe(12);
  });
});

describe('active play tracker', () => {
  it('does not credit idle standing and credits steered movement', () => {
    const clock = new ActivePlayClock(0);
    clock.observe({
      now: 0, x: 0, y: 64, z: 0, onGround: true, steered: false, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    clock.observe({
      now: 2000, x: 0, y: 64, z: 0, onGround: true, steered: false, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    expect(clock.pendingSeconds).toBe(0);
    clock.observe({
      now: 3000, x: 0, y: 64, z: 0, onGround: true, steered: true, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    clock.observe({
      now: 4500, x: 2, y: 64, z: 0, onGround: true, steered: true, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    clock.observe({
      now: 7000, x: 2, y: 64, z: 0, onGround: true, steered: false, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    expect(clock.pendingSeconds).toBeGreaterThan(0);
  });

  it('does not double-count a stale connection', () => {
    const tracker = new ActivePlaytimeTracker();
    tracker.own('p1', 'c1', 0);
    tracker.own('p1', 'c2', 0);
    tracker.mark('p1', 'c1', 1000);
    tracker.observe('p1', 'c2', {
      now: 0, x: 0, y: 64, z: 0, onGround: true, steered: true, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    expect(tracker.flush('p1', 'c1')).toBe(0);
  });
});

function onlineRuntime(ids: string[]) {
  return {
    onlinePlayers: () => ids.map((id) => ({ id, name: id })),
    isOnline: (id: string) => ids.includes(id),
    displayName: (id: string) => id,
    sendMessage: () => {},
  };
}

function completeDailyQuest(clan: ClanService, playerId: string, questId: string, eventPrefix: string): void {
  const def = clanDailyQuestById(questId)!;
  driveMetric(clan, playerId, def.metric, def.targetKey, def.target, eventPrefix);
}

function completeWeeklyQuest(clan: ClanService, playerId: string, questId: string, target: number, eventPrefix: string): void {
  const def = clanWeeklyQuestById(questId)!;
  driveMetric(clan, playerId, def.metric, def.targetKey, target, eventPrefix);
}

function driveMetric(
  clan: ClanService,
  playerId: string,
  metric: string,
  targetKey: string,
  target: number,
  eventPrefix: string,
): void {
  if (metric === 'active_play_seconds') {
    clan.notePlaySeconds(playerId, target);
    return;
  }
  if (metric === 'resource_items_acquired') {
    const itemId = targetKey === 'logs' || targetKey === 'building_materials' ? 'oak_log'
      : targetKey === 'common_stone' || targetKey === 'stone_and_cobble' ? 'cobblestone'
        : targetKey === 'coal' || targetKey === 'any_registered_ore' ? 'coal'
          : targetKey === 'iron_ingot_or_ore' ? 'iron_ore'
            : targetKey === 'gold_ingot_or_ore' ? 'gold_ore'
              : targetKey === 'redstone' ? 'redstone_dust'
                : targetKey === 'obsidian' ? 'obsidian'
                  : 'oak_log';
    if (targetKey === 'mixed_resources') {
      clan.noteQuestEvent({ eventId: `${eventPrefix}:wood`, playerId, metric: 'resource_items_acquired', itemId: 'oak_log', amount: target });
      clan.noteQuestEvent({ eventId: `${eventPrefix}:stone`, playerId, metric: 'resource_items_acquired', itemId: 'cobblestone', amount: target });
      clan.noteQuestEvent({ eventId: `${eventPrefix}:ore`, playerId, metric: 'resource_items_acquired', itemId: 'coal', amount: target });
      return;
    }
    clan.noteQuestEvent({ eventId: `${eventPrefix}:res`, playerId, metric: 'resource_items_acquired', itemId, amount: target });
    return;
  }
  if (metric === 'mob_kills') {
    const mobKind = targetKey === 'passive_animals' ? 'cow'
      : targetKey === 'skeleton_family' ? 'skeleton'
        : targetKey === 'spider_family' ? 'spider'
          : targetKey === 'zombie_family' ? 'zombie'
            : 'zombie';
    for (let i = 0; i < target; i += 1) {
      clan.noteQuestEvent({ eventId: `${eventPrefix}:mob:${i}`, playerId, metric: 'mob_kills', mobKind });
    }
    return;
  }
  if (metric === 'pvp_kills' || metric === 'pvp_distinct_victims') {
    for (let i = 0; i < target; i += 1) {
      clan.noteQuestEvent({ eventId: `${eventPrefix}:pvp:${i}`, playerId, metric: metric as 'pvp_kills', victimId: `victim-${i}` });
    }
    return;
  }
  if (metric === 'blocks_placed') {
    const blockId = targetKey === 'wood_family' ? BlockId.OakLog
      : targetKey === 'stone_family' ? BlockId.Cobblestone
        : targetKey === 'decorative_family' ? BlockId.Torch
          : BlockId.Dirt;
    if (targetKey === 'mixed_building_materials') {
      for (let i = 0; i < target; i += 1) {
        const mixed = i % 3 === 0 ? BlockId.OakLog : i % 3 === 1 ? BlockId.Cobblestone : BlockId.Dirt;
        clan.noteQuestEvent({ eventId: `${eventPrefix}:mix:${i}`, playerId, metric: 'blocks_placed', blockId: mixed });
      }
      return;
    }
    for (let i = 0; i < target; i += 1) {
      clan.noteQuestEvent({ eventId: `${eventPrefix}:place:${i}`, playerId, metric: 'blocks_placed', blockId });
    }
    return;
  }
  if (metric === 'unique_chunks_visited' || metric === 'unique_biomes_visited' || metric === 'dimension_visits' || metric === 'horizontal_distance_m') {
    if (metric === 'horizontal_distance_m') {
      let walked = 0;
      let step = 0;
      while (walked < target) {
        clan.noteExplore(playerId, {
          chunkKey: `overworld:${step}:0`,
          biome: 'plains',
          dimension: 'overworld',
          distance: 8,
          teleported: false,
        });
        walked += 8;
        step += 1;
      }
      return;
    }
    const biomes = ['plains', 'forest', 'desert', 'snowy_plains', 'hell', 'corrupted'];
    for (let i = 0; i < Math.max(target, 2); i += 1) {
      clan.noteExplore(playerId, {
        chunkKey: `overworld:${i}:1`,
        biome: biomes[i % biomes.length]!,
        dimension: i % 2 === 0 ? 'overworld' : 'nether',
        distance: 0,
        teleported: true,
      });
    }
    return;
  }
  if (metric === 'completed_auction_transactions' || metric === 'successful_auction_sales' || metric === 'successful_auction_purchases') {
    for (let i = 0; i < target; i += 1) {
      clan.noteQuestEvent({ eventId: `${eventPrefix}:ah:${i}`, playerId, metric: metric as 'completed_auction_transactions', amount: 1 });
    }
    return;
  }
  if (metric === 'completed_player_trades') {
    for (let i = 0; i < target; i += 1) {
      clan.noteQuestEvent({ eventId: `${eventPrefix}:trade:${i}`, playerId, metric: 'completed_player_trades', amount: 1 });
    }
    return;
  }
  if (metric === 'auction_currency_volume') {
    clan.noteQuestEvent({ eventId: `${eventPrefix}:vol`, playerId, metric: 'auction_currency_volume', amount: target });
  }
}

describe('clan unique chunk accounting', () => {
  it('counts first visits for day and clan week, and ignores repeats', () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    economy.deposit('bob', 100, 'test');
    let now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const previousZone = process.env.FC_CLAN_TIME_ZONE;
    process.env.FC_CLAN_TIME_ZONE = 'UTC';
    try {
      const clan = new ClanService(store, economy, () => now);
      clan.setRuntime(onlineRuntime(['owner', 'bob']));
      const created = clan.createClan('owner', 'Карта', 'swords');
      const id = created.clan!.clanId;
      clan.invitePlayer('owner', 'bob');
      clan.acceptInvitation('bob', clan.invitationsFor('bob')[0]!.invitationId);

      const visit = (playerId: string, chunk: string) => clan.noteExplore(playerId, {
        chunkKey: chunk,
        biome: 'plains',
        dimension: 'overworld',
        distance: 0,
        teleported: true,
      });

      visit('owner', 'overworld:1:1');
      const dailyAfterFirst = clan.progression.dailyView('owner', id, 'swords').find((quest) => clanDailyQuestById(quest.id)?.metric === 'unique_chunks_visited');
      let weeklyChunk = clan.progression.weeklyView(id, 'swords').find((quest) => clanWeeklyQuestById(quest.id)?.metric === 'unique_chunks_visited');
      for (let week = 0; week < 12 && !weeklyChunk; week += 1) {
        now += 7 * 24 * 60 * 60 * 1000;
        clan.load();
        weeklyChunk = clan.progression.weeklyView(id, 'swords').find((quest) => clanWeeklyQuestById(quest.id)?.metric === 'unique_chunks_visited');
        visit('owner', 'overworld:1:1');
      }
      expect(weeklyChunk).toBeDefined();
      weeklyChunk = clan.progression.weeklyView(id, 'swords').find((quest) => quest.id === weeklyChunk!.id);
      const currentDaily = () => clan.progression.dailyView('owner', id, 'swords').find((quest) => clanDailyQuestById(quest.id)?.metric === 'unique_chunks_visited');
      const currentWeekly = () => clan.progression.weeklyView(id, 'swords').find((quest) => clanWeeklyQuestById(quest.id)?.metric === 'unique_chunks_visited');
      if (currentDaily()) expect(currentDaily()!.progress).toBe(1);
      expect(currentWeekly()!.progress).toBe(1);

      visit('owner', 'overworld:1:1');
      if (currentDaily()) expect(currentDaily()!.progress).toBe(1);
      expect(currentWeekly()!.progress).toBe(1);

      visit('bob', 'overworld:1:1');
      const bobDaily = clan.progression.dailyView('bob', id, 'swords').find((quest) => clanDailyQuestById(quest.id)?.metric === 'unique_chunks_visited');
      if (bobDaily) expect(bobDaily.progress).toBe(1);
      expect(currentWeekly()!.progress).toBe(1);

      now += 24 * 60 * 60 * 1000;
      visit('owner', 'overworld:1:1');
      if (currentDaily()) expect(currentDaily()!.progress).toBe(1);
      expect(currentWeekly()!.progress).toBe(1);

      visit('owner', 'overworld:2:2');
      expect(currentWeekly()!.progress).toBe(2);
      visit('owner', 'overworld:2:2');
      expect(currentWeekly()!.progress).toBe(2);
    } finally {
      if (previousZone === undefined) delete process.env.FC_CLAN_TIME_ZONE;
      else process.env.FC_CLAN_TIME_ZONE = previousZone;
    }
  });
});

describe('clan missed week rollover', () => {
  function boot(nowRef: { value: number }) {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy, () => nowRef.value);
    const created = clan.createClan('owner', 'Неделя', 'shield');
    return { store, economy, clan, id: created.clan!.clanId };
  }

  it('closes one, two, and four missed weeks without duplicating ledger rows after restart', () => {
    const previousZone = process.env.FC_CLAN_TIME_ZONE;
    process.env.FC_CLAN_TIME_ZONE = 'UTC';
    try {
      for (const weeks of [1, 2, 4]) {
        const nowRef = { value: Date.UTC(2026, 11, 21, 12, 0, 0) };
        const { store, economy, clan, id } = boot(nowRef);
        clan.notePlaySeconds('owner', CLAN_ACTIVE_SECONDS);
        nowRef.value += weeks * 7 * 24 * 60 * 60 * 1000;
        clan.load();
        const progress = clan.progression.progressOf(id, 'shield');
        expect(progress.delinquencyWeeks).toBe(weeks);
        const maintenance = clan.progression.ledgerFor(id, 50).filter((row) => row.type === 'weekly_maintenance');
        expect(maintenance).toHaveLength(0);
        const reloaded = new ClanService(store, economy, () => nowRef.value);
        reloaded.load();
        expect(reloaded.progression.progressOf(id, 'shield').delinquencyWeeks).toBe(weeks);
        expect(reloaded.progression.ledgerFor(id, 50).filter((row) => row.type === 'weekly_maintenance')).toHaveLength(0);
      }
    } finally {
      if (previousZone === undefined) delete process.env.FC_CLAN_TIME_ZONE;
      else process.env.FC_CLAN_TIME_ZONE = previousZone;
    }
  });

  it('uses the post-penalty level for the next missed week maintenance', () => {
    const previousZone = process.env.FC_CLAN_TIME_ZONE;
    process.env.FC_CLAN_TIME_ZONE = 'UTC';
    try {
      const nowRef = { value: Date.UTC(2026, 11, 21, 12, 0, 0) };
      const { clan, id } = boot(nowRef);
      for (const quest of clan.progression.weeklyView(id, 'shield')) {
        completeWeeklyQuest(clan, 'owner', quest.id, quest.target, `w1:${quest.id}`);
      }
      expect(clan.progression.progressOf(id, 'shield').level).toBeGreaterThanOrEqual(2);
      clan.notePlaySeconds('owner', CLAN_ACTIVE_SECONDS);
      const levelBefore = clan.progression.progressOf(id, 'shield').level;
      for (let week = 0; week < 3; week += 1) {
        nowRef.value += 7 * 24 * 60 * 60 * 1000;
        clan.load();
        clan.notePlaySeconds('owner', CLAN_ACTIVE_SECONDS);
      }
      const afterDrop = clan.progression.progressOf(id, 'shield');
      expect(afterDrop.level).toBe(levelBefore - 1);
      nowRef.value += 7 * 24 * 60 * 60 * 1000;
      clan.load();
      const after = clan.progression.progressOf(id, 'shield');
      expect(after.lastMaintenance?.weekLevelSnapshot).toBe(levelBefore - 1);
      expect(after.lastMaintenance?.requiredFee).toBe(clanWeeklyMaintenance(levelBefore - 1, 1));
    } finally {
      if (previousZone === undefined) delete process.env.FC_CLAN_TIME_ZONE;
      else process.env.FC_CLAN_TIME_ZONE = previousZone;
    }
  });
});

describe('clan treasury debit idempotency', () => {
  it('rejects reused request ids with different parameters and survives restart', async () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    economy.deposit('other', 20_000, 'test');
    const clan = new ClanService(store, economy);
    const first = clan.createClan('owner', 'КазнаА', 'crown').clan!;
    const second = clan.createClan('other', 'КазнаБ', 'shield').clan!;
    await clan.handleAction('owner', { type: 'clan_action', action: 'deposit_treasury', amount: 1000, clientRequestId: 'dep-a' });
    await clan.handleAction('other', { type: 'clan_action', action: 'deposit_treasury', amount: 1000, clientRequestId: 'dep-b' });

    expect(clan.progression.debitTreasury(first.clanId, 'crown', 100, 'banner_change', 'tx-1', 'owner')).toBe(true);
    expect(clan.progression.progressOf(first.clanId, 'crown').treasuryBalance).toBe(900);
    expect(clan.progression.debitTreasury(first.clanId, 'crown', 100, 'banner_change', 'tx-1', 'owner')).toBe(true);
    expect(clan.progression.progressOf(first.clanId, 'crown').treasuryBalance).toBe(900);
    expect(clan.progression.debitTreasury(first.clanId, 'crown', 50, 'banner_change', 'tx-1', 'owner')).toBe(false);
    expect(clan.progression.debitTreasury(first.clanId, 'crown', 100, 'inactive_restoration', 'tx-1', 'owner')).toBe(false);
    expect(clan.progression.debitTreasury(second.clanId, 'shield', 100, 'banner_change', 'tx-1', 'other')).toBe(false);
    expect(clan.progression.progressOf(first.clanId, 'crown').treasuryBalance).toBe(900);
    expect(clan.progression.progressOf(second.clanId, 'shield').treasuryBalance).toBe(1000);

    const reloaded = new ClanService(store, economy);
    expect(reloaded.progression.debitTreasury(first.clanId, 'crown', 100, 'banner_change', 'tx-1', 'owner')).toBe(true);
    expect(reloaded.progression.progressOf(first.clanId, 'crown').treasuryBalance).toBe(900);
    expect(reloaded.progression.debitTreasury(first.clanId, 'crown', 25, 'banner_change', 'tx-1', 'owner')).toBe(false);
  });
});

describe('clan XP caps', () => {
  it('marks a completed daily quest as xp_cap after the daily pool is exhausted', () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    const clan = new ClanService(store, economy);
    clan.setRuntime(onlineRuntime(['owner', ...Array.from({ length: 19 }, (_u, i) => `p${i}`)]));
    const created = clan.createClan('owner', 'Лимит', 'swords');
    const id = created.clan!.clanId;
    const members = ['owner'];
    for (let i = 0; i < 19; i += 1) {
      const playerId = `p${i}`;
      economy.deposit(playerId, 100, 'test');
      clan.invitePlayer('owner', playerId);
      clan.acceptInvitation(playerId, clan.invitationsFor(playerId)[0]!.invitationId);
      members.push(playerId);
    }
    for (const playerId of members) {
      for (const quest of clan.progression.dailyView(playerId, id, 'swords')) {
        completeDailyQuest(clan, playerId, quest.id, `${playerId}:${quest.id}`);
      }
    }
    const progress = clan.progression.progressOf(id, 'swords');
    expect(progress.dailyQuestXpThisWeek).toBe(1000);
    const extra = members[0]!;
    const capped = clan.progression.dailyView(extra, id, 'swords');
    expect(capped.every((quest) => quest.status === 'complete' || quest.status === 'xp_cap')).toBe(true);
    expect(progress.totalXp).toBeLessThanOrEqual(2000);
  });
});

describe('clan membership playtime', () => {
  function boot(nowRef: { value: number }) {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    economy.deposit('other', 20_000, 'test');
    economy.deposit('bob', 100, 'test');
    const clan = new ClanService(store, economy, () => nowRef.value);
    clan.setRuntime(onlineRuntime(['owner', 'other', 'bob']));
    return { store, economy, clan };
  }

  it('counts only time spent inside the attributed clan and ignores legacy global seconds', () => {
    const previousZone = process.env.FC_CLAN_TIME_ZONE;
    process.env.FC_CLAN_TIME_ZONE = 'UTC';
    try {
      const nowRef = { value: Date.UTC(2026, 11, 21, 12, 0, 0) };
      const { store, economy, clan } = boot(nowRef);
      const first = clan.createClan('owner', 'Альфа', 'swords').clan!;
      const second = clan.createClan('other', 'Бета', 'shield').clan!;

      clan.notePlaySeconds('bob', 4_000);
      expect(clan.progression.playSecondsWeek('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(0);

      clan.invitePlayer('owner', 'bob');
      clan.acceptInvitation('bob', clan.invitationsFor('bob')[0]!.invitationId);
      expect(clan.progression.isActiveMember('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(false);

      clan.notePlaySeconds('bob', 2 * 3600, first.clanId);
      expect(clan.progression.isActiveMember('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(false);
      clan.notePlaySeconds('bob', 3600, first.clanId);
      expect(clan.progression.isActiveMember('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(true);

      clan.leaveClan('bob');
      clan.notePlaySeconds('bob', 3600);
      expect(clan.progression.playSecondsWeek('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(3 * 3600);

      clan.invitePlayer('other', 'bob');
      clan.acceptInvitation('bob', clan.invitationsFor('bob')[0]!.invitationId);
      clan.notePlaySeconds('bob', 2 * 3600, second.clanId);
      expect(clan.progression.playSecondsWeek('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(3 * 3600);
      expect(clan.progression.playSecondsWeek('bob', clan.progression.currentWeekKey(), second.clanId)).toBe(2 * 3600);
      expect(clan.progression.isActiveMember('bob', clan.progression.currentWeekKey(), second.clanId)).toBe(false);

      clan.leaveClan('bob');
      clan.invitePlayer('owner', 'bob');
      clan.acceptInvitation('bob', clan.invitationsFor('bob')[0]!.invitationId);
      clan.notePlaySeconds('bob', 600, first.clanId);
      expect(clan.progression.playSecondsWeek('bob', clan.progression.currentWeekKey(), first.clanId)).toBe(3 * 3600 + 600);

      const week = clan.progression.currentWeekKey();
      clan.progression.persist();
      const saved = store.load('clans/progress', {});
      store.save('clans/progress', {
        ...saved,
        playtimeWeek: { [`bob:${week}`]: 20_000 },
        playtimeDay: { [`bob:${clan.progression.currentDayKey()}`]: 20_000 },
      });
      const reloaded = new ClanService(store, economy, () => nowRef.value);
      expect(reloaded.progression.playSecondsWeek('bob', week, first.clanId)).toBe(3 * 3600 + 600);
      expect(reloaded.progression.isActiveMember('bob', week, first.clanId)).toBe(true);
      expect(reloaded.progression.isActiveMember('bob', week, second.clanId)).toBe(false);
    } finally {
      if (previousZone === undefined) delete process.env.FC_CLAN_TIME_ZONE;
      else process.env.FC_CLAN_TIME_ZONE = previousZone;
    }
  });

  it('keeps two hours in each of two clans below the activity threshold', () => {
    const store = tempStore();
    const economy = new EconomyService(store);
    economy.deposit('owner', 20_000, 'test');
    economy.deposit('other', 20_000, 'test');
    economy.deposit('bob', 100, 'test');
    const clan = new ClanService(store, economy);
    clan.setRuntime(onlineRuntime(['owner', 'other', 'bob']));
    const first = clan.createClan('owner', 'Альфа', 'swords').clan!;
    const second = clan.createClan('other', 'Бета', 'shield').clan!;
    clan.invitePlayer('owner', 'bob');
    clan.acceptInvitation('bob', clan.invitationsFor('bob')[0]!.invitationId);
    clan.notePlaySeconds('bob', 2 * 3600, first.clanId);
    clan.leaveClan('bob');
    clan.invitePlayer('other', 'bob');
    clan.acceptInvitation('bob', clan.invitationsFor('bob')[0]!.invitationId);
    clan.notePlaySeconds('bob', 2 * 3600, second.clanId);
    const week = clan.progression.currentWeekKey();
    expect(clan.progression.isActiveMember('bob', week, first.clanId)).toBe(false);
    expect(clan.progression.isActiveMember('bob', week, second.clanId)).toBe(false);
  });

  it('splits attributed seconds across day and week boundaries and credits time quests only for that clan', () => {
    const previousZone = process.env.FC_CLAN_TIME_ZONE;
    process.env.FC_CLAN_TIME_ZONE = 'UTC';
    try {
      const nowRef = { value: Date.UTC(2026, 11, 20, 23, 0, 0) };
      const { clan } = boot(nowRef);
      const created = clan.createClan('owner', 'Часы', 'swords').clan!;
      const sunday = clan.progression.currentDayKey();
      const oldWeek = clan.progression.currentWeekKey();
      clan.notePlaySeconds('owner', 120, created.clanId, sunday, oldWeek);
      nowRef.value = Date.UTC(2026, 11, 21, 0, 30, 0);
      const monday = clan.progression.currentDayKey();
      const newWeek = clan.progression.currentWeekKey();
      clan.notePlaySeconds('owner', 60, created.clanId, monday, newWeek);
      expect(sunday).not.toBe(monday);
      expect(oldWeek).not.toBe(newWeek);
      expect(clan.progression.playSecondsDay('owner', sunday, created.clanId)).toBe(120);
      expect(clan.progression.playSecondsDay('owner', monday, created.clanId)).toBe(60);
      expect(clan.progression.playSecondsWeek('owner', oldWeek, created.clanId)).toBe(120);
      expect(clan.progression.playSecondsWeek('owner', newWeek, created.clanId)).toBe(60);
      const daily = clan.progression.dailyView('owner', created.clanId, 'swords').find((quest) => quest.id.startsWith('D-TIME'));
      if (daily) expect(daily.progress).toBe(60);
    } finally {
      if (previousZone === undefined) delete process.env.FC_CLAN_TIME_ZONE;
      else process.env.FC_CLAN_TIME_ZONE = previousZone;
    }
  });
});
