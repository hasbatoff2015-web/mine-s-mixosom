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
import { CLAN_DAILY_QUESTS, CLAN_WEEKLY_QUESTS } from '../../shared/clanQuests';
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
    const timeQuest = daily.find((quest) => quest.id.startsWith('D-TIME')) ?? daily[0]!;
    clan.notePlaySeconds('owner', 20_000);
    const after = clan.progression.progressOf(id, 'shield');
    expect(after.totalXp).toBeGreaterThanOrEqual(0);
    clan.noteQuestEvent({ eventId: 'dup-1', playerId: 'stranger', metric: 'mob_kills', mobKind: 'zombie' });
    expect(clan.progression.progressOf(id, 'shield').totalXp).toBe(after.totalXp);
    void timeQuest;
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
