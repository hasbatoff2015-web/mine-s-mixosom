import {
  clanDayKey,
  clanWeekKey,
  clanWeekKeysBetween,
  nextClanWeekKey,
  normalizeClanTimeZone,
} from '../../shared/clanCalendar';
import {
  CLAN_ACTIVE_SECONDS,
  CLAN_BANNER_CHANGE_COST,
  CLAN_DAILY_XP_WEEK_CAP,
  CLAN_MAX_TOTAL_XP,
  CLAN_TOTAL_XP_WEEK_CAP,
  CLAN_WEEKLY_XP_WEEK_CAP,
  DEFAULT_CLAN_APPEARANCE,
  clanBannerUnlocked,
  clanBackgroundUnlocked,
  clanEmblemStyleUnlocked,
  clanFrameUnlocked,
  clanLevelFromXp,
  clanMaxMembersForLevel,
  clanPrivilegeLockLevel,
  clanRestorationFee,
  clanScaledWeeklyTarget,
  clanWeeklyMaintenance,
  clanWeeklyScale,
  clanXpFloorForLevel,
  isClanBackgroundId,
  isClanBannerId,
  isClanEmblemStyleId,
  isClanFrameId,
  type ClanAppearance,
  type ClanBannerId,
  type ClanStatus,
} from '../../shared/clanProgression';
import {
  CLAN_DAILY_QUESTS,
  CLAN_WEEKLY_QUESTS,
  clanDailyQuestById,
  clanDailyQuestsByDifficulty,
  clanWeeklyQuestById,
  clanWeeklySlotXp,
  type ClanDailyQuestDef,
  type ClanQuestDifficulty,
  type ClanQuestMetric,
} from '../../shared/clanQuests';
import { isClanIconId, type ClanIconId } from '../../shared/clans';
import type { JsonFileStore } from './jsonStore';
import {
  clanQuestBlockGroup,
  clanQuestBlockMatches,
  clanQuestItemMatches,
  clanQuestMobMatches,
  clanQuestResolvedBiomeTarget,
  clanQuestResourceGroup,
  isConvertibleOre,
} from './clanQuestTargets';

export interface ClanWeeklyTaskState {
  id: string;
  slot: number;
  baseTarget: number;
  target: number;
  progress: number;
  completed: boolean;
  rewardXp: number;
  creditedXp: number;
  victims?: string[];
  groups?: string[];
}

export interface ClanProgressRecord {
  level: number;
  totalXp: number;
  dailyQuestXpThisWeek: number;
  weeklyQuestXpThisWeek: number;
  totalQuestXpThisWeek: number;
  weekKey: string;
  lastProcessedWeekKey: string;
  weekLevelSnapshot: number;
  activeMembersSnapshot: number;
  weeklyScale: number;
  weeklyTasks: ClanWeeklyTaskState[];
  recentWeeklyIds: string[];
  treasuryBalance: number;
  status: ClanStatus;
  delinquencyWeeks: number;
  privilegesEnabled: boolean;
  lastMaintenance?: {
    weekKey: string;
    requiredFee: number;
    paid: boolean;
    shortfall: number;
    activeMemberCount: number;
    weekLevelSnapshot: number;
  };
  appearance: ClanAppearance;
  bannerDesignId?: ClanBannerId;
  banner?: {
    designId: ClanBannerId;
    worldId: string;
    dimension?: 'nether';
    x: number;
    y: number;
    z: number;
  };
}

export interface ClanDailyAssignment {
  playerId: string;
  clanId: string;
  dayKey: string;
  quests: Array<{
    id: string;
    progress: number;
    completed: boolean;
    creditedXp: number;
    victims?: string[];
    groups?: string[];
  }>;
}

export interface ClanLedgerEntry {
  transactionId: string;
  clanId: string;
  actorPlayerId?: string;
  amount: number;
  type: 'member_deposit' | 'weekly_maintenance' | 'inactive_restoration' | 'banner_change';
  timestamp: number;
  resultingBalance: number;
  metadata?: Record<string, string | number | boolean>;
}

interface ProgressFile {
  clans: Record<string, ClanProgressRecord>;
  daily: Record<string, ClanDailyAssignment>;
  dailyHistory: Record<string, Array<{ dayKey: string; ids: string[] }>>;
  playtimeWeek: Record<string, number>;
  playtimeDay: Record<string, number>;
  playtimeClanWeek: Record<string, number>;
  playtimeClanDay: Record<string, number>;
  playtimeAttributionVersion: number;
  receipts: string[];
  ledger: ClanLedgerEntry[];
  pendingDeposits: Array<{
    requestId: string;
    playerId: string;
    clanId: string;
    amount: number;
    status: 'prepared' | 'withdrawn' | 'committed';
  }>;
  conversionCredit: Record<string, number>;
  exploreDay: Record<string, { chunks: string[]; biomes: string[]; dimensions: string[]; distance: number; distanceSeq?: number; distanceKeys?: string[] }>;
  exploreWeek: Record<string, { chunks: string[]; biomes: string[] }>;
  lastDayKey: string;
}

export interface ClanQuestEvent {
  readonly eventId: string;
  readonly playerId: string;
  readonly metric: ClanQuestMetric;
  readonly amount?: number;
  readonly itemId?: string;
  readonly mobKind?: string;
  readonly victimId?: string;
  readonly blockId?: number;
  readonly chunkKey?: string;
  readonly biome?: string;
  readonly dimension?: string;
}

export interface ClanBannerWorld {
  readonly clanId: string;
  readonly designId: ClanBannerId;
  readonly worldId: string;
  readonly dimension?: 'nether';
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function emptyFile(): ProgressFile {
  return {
    clans: {},
    daily: {},
    dailyHistory: {},
    playtimeWeek: {},
    playtimeDay: {},
    playtimeClanWeek: {},
    playtimeClanDay: {},
    playtimeAttributionVersion: 2,
    receipts: [],
    ledger: [],
    pendingDeposits: [],
    conversionCredit: {},
    exploreDay: {},
    exploreWeek: {},
    lastDayKey: '',
  };
}

function hashSeed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pickIndex(rand: () => number, length: number): number {
  return Math.min(length - 1, Math.floor(rand() * length));
}

export function defaultClanProgress(icon: ClanIconId, weekKey: string): ClanProgressRecord {
  return {
    level: 1,
    totalXp: 0,
    dailyQuestXpThisWeek: 0,
    weeklyQuestXpThisWeek: 0,
    totalQuestXpThisWeek: 0,
    weekKey,
    lastProcessedWeekKey: '',
    weekLevelSnapshot: 1,
    activeMembersSnapshot: 0,
    weeklyScale: 0.25,
    weeklyTasks: [],
    recentWeeklyIds: [],
    treasuryBalance: 0,
    status: 'active',
    delinquencyWeeks: 0,
    privilegesEnabled: true,
    appearance: { ...DEFAULT_CLAN_APPEARANCE, emblemIcon: icon },
  };
}

export function parseClanProgress(value: unknown, icon: ClanIconId, weekKey: string): ClanProgressRecord {
  const fallback = defaultClanProgress(icon, weekKey);
  if (!value || typeof value !== 'object') return fallback;
  const raw = value as Record<string, unknown>;
  const totalXp = Number.isFinite(Number(raw.totalXp)) ? Math.max(0, Math.min(CLAN_MAX_TOTAL_XP, Math.floor(Number(raw.totalXp)))) : 0;
  const level = clanLevelFromXp(totalXp);
  const appearanceRaw = raw.appearance && typeof raw.appearance === 'object' ? raw.appearance as Record<string, unknown> : {};
  const appearance: ClanAppearance = {
    backgroundId: isClanBackgroundId(String(appearanceRaw.backgroundId ?? '')) ? appearanceRaw.backgroundId as ClanAppearance['backgroundId'] : 'bg_plain',
    frameId: isClanFrameId(String(appearanceRaw.frameId ?? '')) ? appearanceRaw.frameId as ClanAppearance['frameId'] : 'frame_plain',
    emblemStyleId: isClanEmblemStyleId(String(appearanceRaw.emblemStyleId ?? '')) ? appearanceRaw.emblemStyleId as ClanAppearance['emblemStyleId'] : 'emblem_plain',
    emblemIcon: isClanIconId(String(appearanceRaw.emblemIcon ?? '')) ? appearanceRaw.emblemIcon as ClanIconId : icon,
  };
  const weeklyTasks = Array.isArray(raw.weeklyTasks) ? raw.weeklyTasks.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const task = entry as Record<string, unknown>;
    if (typeof task.id !== 'string' || !clanWeeklyQuestById(task.id)) return [];
    return [{
      id: task.id,
      slot: Number.isInteger(Number(task.slot)) ? Number(task.slot) : 0,
      baseTarget: Math.max(1, Math.floor(Number(task.baseTarget) || 1)),
      target: Math.max(1, Math.floor(Number(task.target) || 1)),
      progress: Math.max(0, Number.isFinite(Number(task.progress)) ? Number(task.progress) : 0),
      completed: task.completed === true,
      rewardXp: Math.max(0, Math.floor(Number(task.rewardXp) || 0)),
      creditedXp: Math.max(0, Math.floor(Number(task.creditedXp) || 0)),
      ...(Array.isArray(task.victims) ? { victims: task.victims.filter((id): id is string => typeof id === 'string') } : {}),
      ...(Array.isArray(task.groups) ? { groups: task.groups.filter((id): id is string => typeof id === 'string') } : {}),
    }];
  }) : [];
  const bannerDesignId = isClanBannerId(String(raw.bannerDesignId ?? '')) ? raw.bannerDesignId as ClanBannerId : undefined;
  const bannerRaw = raw.banner && typeof raw.banner === 'object' ? raw.banner as Record<string, unknown> : undefined;
  const banner = bannerRaw && isClanBannerId(String(bannerRaw.designId ?? ''))
    && typeof bannerRaw.worldId === 'string'
    && Number.isInteger(Number(bannerRaw.x))
    && Number.isInteger(Number(bannerRaw.y))
    && Number.isInteger(Number(bannerRaw.z))
    ? {
      designId: bannerRaw.designId as ClanBannerId,
      worldId: bannerRaw.worldId,
      ...(bannerRaw.dimension === 'nether' ? { dimension: 'nether' as const } : {}),
      x: Number(bannerRaw.x),
      y: Number(bannerRaw.y),
      z: Number(bannerRaw.z),
    }
    : undefined;
  return {
    ...fallback,
    level,
    totalXp,
    dailyQuestXpThisWeek: Math.max(0, Math.floor(Number(raw.dailyQuestXpThisWeek) || 0)),
    weeklyQuestXpThisWeek: Math.max(0, Math.floor(Number(raw.weeklyQuestXpThisWeek) || 0)),
    totalQuestXpThisWeek: Math.max(0, Math.floor(Number(raw.totalQuestXpThisWeek) || 0)),
    weekKey: typeof raw.weekKey === 'string' ? raw.weekKey : weekKey,
    lastProcessedWeekKey: typeof raw.lastProcessedWeekKey === 'string' ? raw.lastProcessedWeekKey : '',
    weekLevelSnapshot: Number.isFinite(Number(raw.weekLevelSnapshot)) ? Math.max(1, Math.min(10, Math.floor(Number(raw.weekLevelSnapshot)))) : level,
    activeMembersSnapshot: Math.max(0, Math.floor(Number(raw.activeMembersSnapshot) || 0)),
    weeklyScale: Number.isFinite(Number(raw.weeklyScale)) ? Number(raw.weeklyScale) : 0.25,
    weeklyTasks,
    recentWeeklyIds: Array.isArray(raw.recentWeeklyIds) ? raw.recentWeeklyIds.filter((id): id is string => typeof id === 'string') : [],
    treasuryBalance: Math.max(0, Math.floor(Number(raw.treasuryBalance) || 0)),
    status: raw.status === 'inactive' ? 'inactive' : 'active',
    delinquencyWeeks: Math.max(0, Math.floor(Number(raw.delinquencyWeeks) || 0)),
    privilegesEnabled: raw.privilegesEnabled !== false && raw.status !== 'inactive' && Math.floor(Number(raw.delinquencyWeeks) || 0) < 2,
    lastMaintenance: raw.lastMaintenance && typeof raw.lastMaintenance === 'object'
      ? raw.lastMaintenance as ClanProgressRecord['lastMaintenance']
      : undefined,
    appearance,
    ...(bannerDesignId ? { bannerDesignId } : {}),
    ...(banner ? { banner } : {}),
  };
}

export class ClanProgressionEngine {
  readonly timeZone: string;
  pvpAllowed = true;
  private file: ProgressFile = emptyFile();
  private dirty = false;

  constructor(
    private readonly store: JsonFileStore,
    timeZone?: string,
    private readonly now: () => number = Date.now,
  ) {
    this.timeZone = normalizeClanTimeZone(timeZone ?? process.env.FC_CLAN_TIME_ZONE, 'Europe/Moscow');
    this.load();
  }

  currentDayKey(): string {
    return clanDayKey(this.now(), this.timeZone);
  }

  currentWeekKey(): string {
    return clanWeekKey(this.now(), this.timeZone);
  }

  load(): void {
    const loaded = this.store.load<ProgressFile>('clans/progress', emptyFile());
    this.file = {
      ...emptyFile(),
      ...loaded,
      clans: loaded.clans && typeof loaded.clans === 'object' ? loaded.clans : {},
      daily: loaded.daily && typeof loaded.daily === 'object' ? loaded.daily : {},
      dailyHistory: loaded.dailyHistory && typeof loaded.dailyHistory === 'object' ? loaded.dailyHistory : {},
      playtimeWeek: loaded.playtimeWeek && typeof loaded.playtimeWeek === 'object' ? loaded.playtimeWeek : {},
      playtimeDay: loaded.playtimeDay && typeof loaded.playtimeDay === 'object' ? loaded.playtimeDay : {},
      playtimeClanWeek: loaded.playtimeClanWeek && typeof loaded.playtimeClanWeek === 'object' ? loaded.playtimeClanWeek : {},
      playtimeClanDay: loaded.playtimeClanDay && typeof loaded.playtimeClanDay === 'object' ? loaded.playtimeClanDay : {},
      playtimeAttributionVersion: 2,
      receipts: Array.isArray(loaded.receipts) ? loaded.receipts.filter((id) => typeof id === 'string').slice(-20_000) : [],
      ledger: Array.isArray(loaded.ledger) ? loaded.ledger : [],
      pendingDeposits: Array.isArray(loaded.pendingDeposits) ? loaded.pendingDeposits : [],
      conversionCredit: loaded.conversionCredit && typeof loaded.conversionCredit === 'object' ? loaded.conversionCredit : {},
      exploreDay: loaded.exploreDay && typeof loaded.exploreDay === 'object' ? loaded.exploreDay : {},
      exploreWeek: loaded.exploreWeek && typeof loaded.exploreWeek === 'object' ? loaded.exploreWeek : {},
      lastDayKey: typeof loaded.lastDayKey === 'string' ? loaded.lastDayKey : '',
    };
  }

  persist(): void {
    this.store.save('clans/progress', this.file);
    this.dirty = false;
  }

  persistIfDirty(): void {
    if (this.dirty) this.persist();
  }

  private markDirty(): void {
    this.dirty = true;
  }

  hydrateClan(clanId: string, icon: ClanIconId, raw: unknown): void {
    if (this.file.clans[clanId]) return;
    this.file.clans[clanId] = parseClanProgress(raw, icon, this.currentWeekKey());
  }

  pendingDeposits() {
    return [...this.file.pendingDeposits];
  }

  progressOf(clanId: string, icon: ClanIconId): ClanProgressRecord {
    const weekKey = this.currentWeekKey();
    const existing = this.file.clans[clanId];
    const parsed = parseClanProgress(existing, icon, weekKey);
    this.file.clans[clanId] = parsed;
    return parsed;
  }

  dropClan(clanId: string): void {
    delete this.file.clans[clanId];
    this.persist();
  }

  memberCap(clanId: string, icon: ClanIconId): number {
    const progress = this.progressOf(clanId, icon);
    return clanMaxMembersForLevel(progress.level, progress.privilegesEnabled);
  }

  ensureClan(clanId: string, icon: ClanIconId, memberIds: readonly string[]): ClanProgressRecord {
    const progress = this.progressOf(clanId, icon);
    this.rolloverClan(clanId, icon, memberIds);
    this.ensureWeekly(clanId, icon, memberIds);
    for (const playerId of memberIds) this.ensureDaily(playerId, clanId, icon);
    return this.progressOf(clanId, icon);
  }

  onMemberJoined(playerId: string, clanId: string, icon: ClanIconId, memberIds: readonly string[]): void {
    this.ensureClan(clanId, icon, memberIds);
    this.ensureDaily(playerId, clanId, icon);
    this.persist();
  }

  addPlaySeconds(
    playerId: string,
    clanId: string | undefined,
    seconds: number,
    dayKey = this.currentDayKey(),
    weekKey = this.currentWeekKey(),
  ): void {
    if (seconds <= 0 || !clanId) return;
    const dayStore = `${clanId}:${playerId}:${dayKey}`;
    const weekStore = `${clanId}:${playerId}:${weekKey}`;
    this.file.playtimeClanDay[dayStore] = (this.file.playtimeClanDay[dayStore] ?? 0) + seconds;
    this.file.playtimeClanWeek[weekStore] = (this.file.playtimeClanWeek[weekStore] ?? 0) + seconds;
    this.applyEvent({
      eventId: `time:${clanId}:${playerId}:${dayKey}:${this.file.playtimeClanDay[dayStore]}`,
      playerId,
      metric: 'active_play_seconds',
      amount: seconds,
    }, clanId);
    this.markDirty();
  }

  playSecondsDay(playerId: string, dayKey = this.currentDayKey(), clanId?: string): number {
    if (!clanId) return 0;
    return this.file.playtimeClanDay[`${clanId}:${playerId}:${dayKey}`] ?? 0;
  }

  playSecondsWeek(playerId: string, weekKey = this.currentWeekKey(), clanId?: string): number {
    if (!clanId) return 0;
    return this.file.playtimeClanWeek[`${clanId}:${playerId}:${weekKey}`] ?? 0;
  }

  isActiveMember(playerId: string, weekKey: string, clanId: string): boolean {
    return this.playSecondsWeek(playerId, weekKey, clanId) >= CLAN_ACTIVE_SECONDS;
  }

  applyEvent(event: ClanQuestEvent, clanId: string): void {
    const receipt = `${event.eventId}:${event.metric}:${clanId}`;
    if (this.file.receipts.includes(receipt)) return;
    this.file.receipts.push(receipt);
    if (this.file.receipts.length > 20_000) this.file.receipts.splice(0, this.file.receipts.length - 20_000);
    const progress = this.file.clans[clanId];
    if (!progress) return;
    this.ensureDaily(event.playerId, clanId, progress.appearance.emblemIcon);
    const daily = this.file.daily[`${event.playerId}:${clanId}:${this.currentDayKey()}`];
    if (daily) {
      for (const quest of daily.quests) {
        const def = clanDailyQuestById(quest.id);
        if (!def || quest.completed) continue;
        const delta = this.eventDelta(def.metric, def.targetKey, event, quest, `daily:${event.playerId}:${daily.dayKey}:${quest.id}`);
        if (delta <= 0) continue;
        quest.progress = Math.min(def.target, quest.progress + delta);
        if (quest.progress >= def.target) this.completeDaily(clanId, progress, quest, def);
      }
    }
    for (const task of progress.weeklyTasks) {
      const def = clanWeeklyQuestById(task.id);
      if (!def || task.completed) continue;
      const delta = this.eventDelta(def.metric, def.targetKey, event, task, `weekly:${clanId}:${progress.weekKey}:${task.id}`);
      if (delta <= 0) continue;
      task.progress = Math.min(task.target, task.progress + delta);
      if (task.progress >= task.target) this.completeWeekly(progress, task);
    }
    this.markDirty();
  }

  noteExplore(playerId: string, clanId: string, input: {
    chunkKey: string;
    biome: string;
    dimension: string;
    distance: number;
    teleported: boolean;
    segmentKey?: string;
  }): void {
    const dayKey = this.currentDayKey();
    const weekKey = this.currentWeekKey();
    const dayId = `${playerId}:${dayKey}`;
    const weekId = `${clanId}:${weekKey}`;
    const day = this.file.exploreDay[dayId] ?? { chunks: [], biomes: [], dimensions: [], distance: 0, distanceSeq: 0, distanceKeys: [] };
    const week = this.file.exploreWeek[weekId] ?? { chunks: [], biomes: [] };
    let dayChunkAdded = false;
    let weekChunkAdded = false;
    let biomeAddedDay = false;
    let biomeAddedWeek = false;
    let dimensionAdded = false;
    if (!day.chunks.includes(input.chunkKey)) {
      day.chunks.push(input.chunkKey);
      dayChunkAdded = true;
    }
    if (!week.chunks.includes(input.chunkKey)) {
      week.chunks.push(input.chunkKey);
      weekChunkAdded = true;
    }
    if (!day.biomes.includes(input.biome)) {
      day.biomes.push(input.biome);
      biomeAddedDay = true;
    }
    if (!week.biomes.includes(input.biome)) {
      week.biomes.push(input.biome);
      biomeAddedWeek = true;
    }
    if (!day.dimensions.includes(input.dimension)) {
      day.dimensions.push(input.dimension);
      dimensionAdded = true;
    }
    const distanceAccepted = !input.teleported && input.distance > 0 && input.distance < 12;
    let distanceEventId: string | undefined;
    if (distanceAccepted) {
      const keys = day.distanceKeys ?? [];
      const replayKey = input.segmentKey && input.segmentKey.length > 0 ? input.segmentKey : undefined;
      if (!replayKey) {
        const seq = (day.distanceSeq ?? 0) + 1;
        const segment = `seq:${seq}`;
        day.distanceSeq = seq;
        day.distance += input.distance;
        day.distanceKeys = [...keys, segment].slice(-256);
        distanceEventId = `dist:${dayId}:${segment}`;
      }
    }
    this.file.exploreDay[dayId] = day;
    this.file.exploreWeek[weekId] = week;
    if (dayChunkAdded) {
      this.applyEvent({ eventId: `chunk:${dayId}:${input.chunkKey}`, playerId, metric: 'unique_chunks_visited', amount: 1, chunkKey: input.chunkKey }, clanId);
    }
    if (weekChunkAdded) {
      this.applyEvent({ eventId: `chunkw:${weekId}:${input.chunkKey}`, playerId, metric: 'unique_chunks_visited', amount: 1, chunkKey: `week:${input.chunkKey}` }, clanId);
    }
    if (!dayChunkAdded && !weekChunkAdded) this.markDirty();
    if (biomeAddedDay) this.applyEvent({ eventId: `biome:${dayId}:${input.biome}`, playerId, metric: 'unique_biomes_visited', amount: 1, biome: input.biome }, clanId);
    if (biomeAddedWeek) this.applyEvent({ eventId: `biomew:${weekId}:${input.biome}`, playerId, metric: 'unique_biomes_visited', amount: 1, biome: `week:${input.biome}` }, clanId);
    if (dimensionAdded) this.applyEvent({ eventId: `dim:${dayId}:${input.dimension}`, playerId, metric: 'dimension_visits', amount: 1, dimension: input.dimension }, clanId);
    if (distanceEventId) {
      this.applyEvent({
        eventId: distanceEventId,
        playerId,
        metric: 'horizontal_distance_m',
        amount: input.distance,
      }, clanId);
    }
  }

  dayExploreDistance(playerId: string): number {
    const day = this.file.exploreDay[`${playerId}:${this.currentDayKey()}`];
    return day?.distance ?? 0;
  }

  lastDistanceSegmentKey(playerId: string): string | undefined {
    const day = this.file.exploreDay[`${playerId}:${this.currentDayKey()}`];
    const seq = day?.distanceSeq ?? 0;
    return seq > 0 ? `seq:${seq}` : undefined;
  }

  pinDailyQuests(playerId: string, clanId: string, ids: readonly string[]): void {
    const dayKey = this.currentDayKey();
    this.file.daily[`${playerId}:${clanId}:${dayKey}`] = {
      playerId,
      clanId,
      dayKey,
      quests: ids.map((id) => ({ id, progress: 0, completed: false, creditedXp: 0 })),
    };
    this.persist();
  }

  pinWeeklyQuests(clanId: string, icon: ClanIconId, ids: readonly string[]): void {
    const progress = this.progressOf(clanId, icon);
    progress.weekKey = this.currentWeekKey();
    progress.weeklyTasks = ids.map((id, index) => ({
      id,
      slot: index,
      baseTarget: clanWeeklyQuestById(id)?.baseTarget20 ?? 1,
      target: clanWeeklyQuestById(id)?.baseTarget20 ?? 1,
      progress: 0,
      completed: false,
      rewardXp: 300,
      creditedXp: 0,
    }));
    this.persist();
  }

  dailyView(playerId: string, clanId: string, icon: ClanIconId) {
    this.ensureDaily(playerId, clanId, icon);
    const assignment = this.file.daily[`${playerId}:${clanId}:${this.currentDayKey()}`];
    const progress = this.progressOf(clanId, icon);
    return (assignment?.quests ?? []).map((quest) => {
      const def = clanDailyQuestById(quest.id)!;
      const capReached = quest.completed && quest.creditedXp === 0;
      return {
        id: quest.id,
        title: def.title,
        description: def.description,
        category: def.category,
        difficulty: def.difficulty,
        progress: quest.progress,
        target: def.metric === 'unique_biomes_visited' ? clanQuestResolvedBiomeTarget(def.target) : def.target,
        xp: def.xp,
        status: quest.completed ? (capReached ? 'xp_cap' : 'complete') : quest.progress > 0 ? 'in_progress' : 'available',
        creditedXp: quest.creditedXp,
      };
    }).concat(progress ? [] : []);
  }

  weeklyView(clanId: string, icon: ClanIconId) {
    const progress = this.progressOf(clanId, icon);
    return progress.weeklyTasks.map((task) => {
      const def = clanWeeklyQuestById(task.id)!;
      return {
        id: task.id,
        title: def.title,
        description: def.description,
        category: def.category,
        progress: task.progress,
        target: task.target,
        xp: task.rewardXp,
        status: task.completed ? (task.creditedXp === 0 ? 'xp_cap' : 'complete') : task.progress > 0 ? 'in_progress' : 'available',
        creditedXp: task.creditedXp,
        slot: task.slot,
      };
    });
  }

  ledgerFor(clanId: string, limit = 40): ClanLedgerEntry[] {
    return this.file.ledger.filter((row) => row.clanId === clanId).slice(-limit).reverse();
  }

  pendingDeposit(requestId: string) {
    return this.file.pendingDeposits.find((row) => row.requestId === requestId);
  }

  prepareDeposit(requestId: string, playerId: string, clanId: string, amount: number): boolean {
    const existing = this.file.pendingDeposits.find((row) => row.requestId === requestId);
    if (existing) {
      return existing.playerId === playerId && existing.clanId === clanId && existing.amount === amount;
    }
    this.file.pendingDeposits.push({ requestId, playerId, clanId, amount, status: 'prepared' });
    this.persist();
    return true;
  }

  markDepositWithdrawn(requestId: string): void {
    const row = this.file.pendingDeposits.find((entry) => entry.requestId === requestId);
    if (row) row.status = 'withdrawn';
    this.persist();
  }

  commitDeposit(requestId: string, icon: ClanIconId): { ok: true; balance: number } | { ok: false } {
    const row = this.file.pendingDeposits.find((entry) => entry.requestId === requestId);
    if (!row) return { ok: false };
    const progress = this.progressOf(row.clanId, icon);
    if (row.status !== 'committed') {
      progress.treasuryBalance += row.amount;
      this.file.ledger.push({
        transactionId: requestId,
        clanId: row.clanId,
        actorPlayerId: row.playerId,
        amount: row.amount,
        type: 'member_deposit',
        timestamp: this.now(),
        resultingBalance: progress.treasuryBalance,
      });
      row.status = 'committed';
    }
    this.file.pendingDeposits = this.file.pendingDeposits.filter((entry) => entry.requestId !== requestId || entry.status !== 'committed');
    this.persist();
    return { ok: true, balance: progress.treasuryBalance };
  }

  debitTreasury(
    clanId: string,
    icon: ClanIconId,
    amount: number,
    type: ClanLedgerEntry['type'],
    transactionId: string,
    actorPlayerId?: string,
    metadata?: Record<string, string | number | boolean>,
  ): boolean {
    const existing = this.file.ledger.find((row) => row.transactionId === transactionId);
    if (existing) {
      const designMatches = metadata?.designId === undefined
        || existing.metadata?.designId === undefined
        || existing.metadata.designId === metadata.designId;
      return existing.clanId === clanId
        && existing.type === type
        && existing.amount === -amount
        && (existing.actorPlayerId ?? undefined) === (actorPlayerId ?? undefined)
        && designMatches;
    }
    if (!Number.isInteger(amount) || amount <= 0) return false;
    const progress = this.progressOf(clanId, icon);
    if (progress.treasuryBalance < amount) return false;
    progress.treasuryBalance -= amount;
    this.file.ledger.push({
      transactionId,
      clanId,
      ...(actorPlayerId ? { actorPlayerId } : {}),
      amount: -amount,
      type,
      timestamp: this.now(),
      resultingBalance: progress.treasuryBalance,
      ...(metadata ? { metadata } : {}),
    });
    this.persist();
    return true;
  }

  ledgerEntry(transactionId: string): ClanLedgerEntry | undefined {
    return this.file.ledger.find((row) => row.transactionId === transactionId);
  }

  restoreClan(clanId: string, icon: ClanIconId, actorPlayerId: string, requestId: string, activeMemberCount: number): { ok: true } | { ok: false; error: string } {
    const progress = this.progressOf(clanId, icon);
    const existing = this.ledgerEntry(requestId);
    if (existing) {
      const fee = clanRestorationFee(progress.level, activeMemberCount);
      if (existing.clanId === clanId && existing.type === 'inactive_restoration' && existing.amount === -fee && existing.actorPlayerId === actorPlayerId) {
        return { ok: true };
      }
      return { ok: false, error: 'Этот идентификатор запроса уже использован другой операцией.' };
    }
    if (progress.status !== 'inactive') return { ok: false, error: 'Клан не находится в неактивном статусе.' };
    const fee = clanRestorationFee(progress.level, activeMemberCount);
    if (!this.debitTreasury(clanId, icon, fee, 'inactive_restoration', requestId, actorPlayerId)) {
      return { ok: false, error: `В казне не хватает ${fee - progress.treasuryBalance} монет.` };
    }
    progress.status = 'active';
    progress.privilegesEnabled = true;
    progress.delinquencyWeeks = 0;
    this.persist();
    return { ok: true };
  }

  selectAppearance(clanId: string, icon: ClanIconId, next: { backgroundId?: string; frameId?: string; emblemStyleId?: string; emblemIcon?: string }): { ok: true } | { ok: false; error: string } {
    const progress = this.progressOf(clanId, icon);
    if (!progress.privilegesEnabled) return { ok: false, error: 'Оформление временно недоступно.' };
    const backgroundId = next.backgroundId ?? progress.appearance.backgroundId;
    const frameId = next.frameId ?? progress.appearance.frameId;
    const emblemStyleId = next.emblemStyleId ?? progress.appearance.emblemStyleId;
    const emblemIcon = next.emblemIcon ?? progress.appearance.emblemIcon;
    if (!isClanBackgroundId(backgroundId) || !clanBackgroundUnlocked(backgroundId, progress.level, progress.privilegesEnabled)) {
      return { ok: false, error: 'Этот фон ещё не открыт.' };
    }
    if (!isClanFrameId(frameId) || !clanFrameUnlocked(frameId, progress.level, progress.privilegesEnabled)) {
      return { ok: false, error: 'Эта рамка ещё не открыта.' };
    }
    if (!isClanEmblemStyleId(emblemStyleId) || !clanEmblemStyleUnlocked(emblemStyleId, progress.level, progress.privilegesEnabled)) {
      return { ok: false, error: 'Этот стиль эмблемы ещё не открыт.' };
    }
    if (!isClanIconId(emblemIcon)) return { ok: false, error: 'Некорректная эмблема.' };
    progress.appearance = { backgroundId, frameId, emblemStyleId, emblemIcon };
    this.persist();
    return { ok: true };
  }

  selectBanner(clanId: string, icon: ClanIconId, designId: string, actorPlayerId: string, requestId: string): { ok: true; charged: number } | { ok: false; error: string } {
    const progress = this.progressOf(clanId, icon);
    if (!progress.privilegesEnabled) return { ok: false, error: 'Смена знамени временно недоступна.' };
    if (!isClanBannerId(designId) || !clanBannerUnlocked(designId, progress.level, progress.privilegesEnabled)) {
      return { ok: false, error: 'Это знамя ещё не открыто.' };
    }
    if (progress.bannerDesignId === designId) return { ok: true, charged: 0 };
    const existing = this.ledgerEntry(requestId);
    if (existing) {
      const recordedDesign = typeof existing.metadata?.designId === 'string' ? existing.metadata.designId : undefined;
      if (
        existing.clanId === clanId
        && existing.type === 'banner_change'
        && existing.amount === -CLAN_BANNER_CHANGE_COST
        && existing.actorPlayerId === actorPlayerId
        && (recordedDesign === undefined || recordedDesign === designId)
      ) {
        if (recordedDesign === undefined && progress.bannerDesignId !== designId) {
          return { ok: false, error: 'Этот идентификатор запроса уже использован другой операцией.' };
        }
        const live = this.progressOf(clanId, icon);
        live.bannerDesignId = designId;
        if (live.banner) live.banner = { ...live.banner, designId };
        this.persist();
        return { ok: true, charged: 0 };
      }
      return { ok: false, error: 'Этот идентификатор запроса уже использован другой операцией.' };
    }
    const first = !progress.bannerDesignId;
    if (!first) {
      if (!this.debitTreasury(clanId, icon, CLAN_BANNER_CHANGE_COST, 'banner_change', requestId, actorPlayerId, { designId })) {
        return { ok: false, error: 'В казне недостаточно монет для смены знамени.' };
      }
    }
    const live = this.progressOf(clanId, icon);
    live.bannerDesignId = designId;
    if (live.banner) live.banner = { ...live.banner, designId };
    this.persist();
    return { ok: true, charged: first ? 0 : CLAN_BANNER_CHANGE_COST };
  }

  placeBanner(clanId: string, icon: ClanIconId, worldId: string, x: number, y: number, z: number, dimension?: 'nether'): void {
    const progress = this.progressOf(clanId, icon);
    if (!progress.bannerDesignId) {
      progress.banner = undefined;
      this.persist();
      return;
    }
    progress.banner = {
      designId: progress.bannerDesignId,
      worldId,
      ...(dimension ? { dimension } : {}),
      x,
      y: y + 1,
      z,
    };
    this.persist();
  }

  banners(): ClanBannerWorld[] {
    return Object.entries(this.file.clans).flatMap(([clanId, progress]) => {
      if (!progress.banner) return [];
      return [{ clanId, ...progress.banner }];
    });
  }

  rolloverAll(clans: Array<{ clanId: string; icon: ClanIconId; memberIds: readonly string[] }>): void {
    for (const clan of clans) this.ensureClan(clan.clanId, clan.icon, clan.memberIds);
    this.file.lastDayKey = this.currentDayKey();
    this.persist();
  }

  private rolloverClan(clanId: string, icon: ClanIconId, memberIds: readonly string[]): void {
    const progress = this.progressOf(clanId, icon);
    const currentWeek = this.currentWeekKey();
    if (!progress.lastProcessedWeekKey) {
      progress.lastProcessedWeekKey = currentWeek;
      progress.weekKey = currentWeek;
      progress.weekLevelSnapshot = progress.level;
      this.persist();
      return;
    }
    if (progress.lastProcessedWeekKey === currentWeek) return;
    const missed = clanWeekKeysBetween(progress.lastProcessedWeekKey, currentWeek);
    for (const finishedWeek of missed) {
      this.closeWeek(progress, clanId, memberIds, finishedWeek);
      progress.weekLevelSnapshot = progress.level;
      progress.lastProcessedWeekKey = nextClanWeekKey(finishedWeek);
      this.persist();
    }
    progress.lastProcessedWeekKey = currentWeek;
    progress.weekKey = currentWeek;
    progress.weekLevelSnapshot = progress.level;
    progress.dailyQuestXpThisWeek = 0;
    progress.weeklyQuestXpThisWeek = 0;
    progress.totalQuestXpThisWeek = 0;
    progress.weeklyTasks = [];
    this.persist();
  }

  private closeWeek(progress: ClanProgressRecord, clanId: string, memberIds: readonly string[], finishedWeek: string): void {
    if (progress.lastMaintenance?.weekKey === finishedWeek) return;
    const activeMemberCount = memberIds.filter((id) => this.isActiveMember(id, finishedWeek, clanId)).length;
    const requiredFee = clanWeeklyMaintenance(progress.weekLevelSnapshot || progress.level, activeMemberCount);
    let paid = requiredFee === 0
      ? activeMemberCount > 0
      : progress.treasuryBalance >= requiredFee;
    if (requiredFee > 0 && progress.treasuryBalance >= requiredFee) {
      paid = this.debitTreasury(clanId, progress.appearance.emblemIcon, requiredFee, 'weekly_maintenance', `maint:${clanId}:${finishedWeek}`);
    }
    if (paid) {
      progress.delinquencyWeeks = 0;
      if (progress.status !== 'inactive') progress.privilegesEnabled = true;
    } else {
      progress.delinquencyWeeks += 1;
      this.applyPenalty(progress);
    }
    progress.lastMaintenance = {
      weekKey: finishedWeek,
      requiredFee,
      paid,
      shortfall: paid ? 0 : Math.max(0, requiredFee - progress.treasuryBalance),
      activeMemberCount,
      weekLevelSnapshot: progress.weekLevelSnapshot || progress.level,
    };
    progress.activeMembersSnapshot = activeMemberCount;
    progress.weeklyScale = clanWeeklyScale(activeMemberCount);
  }

  private applyPenalty(progress: ClanProgressRecord): void {
    if (progress.delinquencyWeeks >= 2) progress.privilegesEnabled = false;
    if (progress.delinquencyWeeks >= 3) {
      progress.level = Math.max(1, progress.level - 1);
      progress.totalXp = clanXpFloorForLevel(progress.level);
    }
    if (progress.delinquencyWeeks >= 4) progress.status = 'inactive';
  }

  private ensureWeekly(clanId: string, icon: ClanIconId, memberIds: readonly string[]): void {
    const progress = this.progressOf(clanId, icon);
    const weekKey = this.currentWeekKey();
    if (progress.weekKey === weekKey && progress.weeklyTasks.length === 3) return;
    const previousWeekActive = memberIds.filter((id) => this.isActiveMember(id, progress.lastMaintenance?.weekKey ?? '', clanId)).length;
    const snapshot = progress.lastMaintenance?.weekKey ? progress.activeMembersSnapshot : previousWeekActive;
    progress.activeMembersSnapshot = snapshot;
    progress.weeklyScale = clanWeeklyScale(snapshot);
    const rand = mulberry32(hashSeed(`${clanId}:${weekKey}:weekly`));
    const recent = new Set(progress.recentWeeklyIds.slice(-12));
    const pool = CLAN_WEEKLY_QUESTS.filter((quest) => this.pvpAllowed || !quest.requiresPvp);
    const chosen: string[] = [];
    const candidates = [...pool];
    while (chosen.length < 3 && candidates.length > 0) {
      const preferred = candidates.filter((quest) => !recent.has(quest.id) && !chosen.includes(quest.id));
      const source = preferred.length > 0 ? preferred : candidates.filter((quest) => !chosen.includes(quest.id));
      if (source.length === 0) break;
      const picked = source[pickIndex(rand, source.length)]!;
      chosen.push(picked.id);
    }
    progress.weeklyTasks = chosen.map((id, slot) => {
      const def = clanWeeklyQuestById(id)!;
      let base = def.baseTarget20;
      if (def.metric === 'unique_biomes_visited') base = clanQuestResolvedBiomeTarget(base);
      return {
        id,
        slot,
        baseTarget: base,
        target: clanScaledWeeklyTarget(base, snapshot),
        progress: 0,
        completed: false,
        rewardXp: clanWeeklySlotXp(slot),
        creditedXp: 0,
      };
    });
    progress.recentWeeklyIds = [...progress.recentWeeklyIds, ...chosen].slice(-12);
    progress.weekKey = weekKey;
    this.persist();
  }

  private ensureDaily(playerId: string, clanId: string, icon: ClanIconId): void {
    const dayKey = this.currentDayKey();
    const key = `${playerId}:${clanId}:${dayKey}`;
    if (this.file.daily[key]?.quests.length === 3) return;
    const historyKey = `${playerId}:${clanId}`;
    const recent = new Set((this.file.dailyHistory[historyKey] ?? []).slice(-7).flatMap((row) => row.ids));
    const rand = mulberry32(hashSeed(`${playerId}:${clanId}:${dayKey}:daily`));
    const quests: ClanDailyAssignment['quests'] = [];
    const usedKeys = new Set<string>();
    for (const difficulty of ['EASY', 'MEDIUM', 'HARD'] as ClanQuestDifficulty[]) {
      const pool = clanDailyQuestsByDifficulty(difficulty).filter((quest) => this.pvpAllowed || !quest.requiresPvp);
      const unique = pool.filter((quest) => !usedKeys.has(`${quest.metric}:${quest.targetKey}`));
      const preferred = unique.filter((quest) => !recent.has(quest.id));
      const source = preferred.length > 0 ? preferred : unique.length > 0 ? unique : pool;
      const picked = source[pickIndex(rand, source.length)] ?? CLAN_DAILY_QUESTS[0]!;
      usedKeys.add(`${picked.metric}:${picked.targetKey}`);
      quests.push({ id: picked.id, progress: 0, completed: false, creditedXp: 0 });
    }
    this.file.daily[key] = { playerId, clanId, dayKey, quests };
    const history = this.file.dailyHistory[historyKey] ?? [];
    history.push({ dayKey, ids: quests.map((quest) => quest.id) });
    this.file.dailyHistory[historyKey] = history.slice(-7);
    this.progressOf(clanId, icon);
    this.persist();
  }

  private eventDelta(
    metric: ClanQuestMetric,
    targetKey: string,
    event: ClanQuestEvent,
    state: { victims?: string[]; groups?: string[] },
    scope: string,
  ): number {
    if (metric !== event.metric && !(metric === 'resource_items_acquired' && event.metric === 'resource_items_acquired')) return 0;
    if (metric !== event.metric) return 0;
    if (metric === 'resource_items_acquired') {
      if (!event.itemId || !clanQuestItemMatches(targetKey, event.itemId)) {
        if (targetKey !== 'mixed_resources' || !event.itemId || !clanQuestResourceGroup(event.itemId)) return 0;
      }
      const converted = event.itemId ? isConvertibleOre(event.itemId) : undefined;
      if (converted && (targetKey === 'iron_ingot_or_ore' || targetKey === 'gold_ingot_or_ore')) {
        const creditKey = `${scope}:${converted}`;
        if (event.itemId?.endsWith('_ore')) {
          this.file.conversionCredit[creditKey] = (this.file.conversionCredit[creditKey] ?? 0) + (event.amount ?? 1);
          return event.amount ?? 1;
        }
        const credit = this.file.conversionCredit[creditKey] ?? 0;
        const amount = event.amount ?? 1;
        if (credit > 0) {
          this.file.conversionCredit[creditKey] = Math.max(0, credit - amount);
          return Math.max(0, amount - credit);
        }
      }
      if (targetKey === 'mixed_resources' && event.itemId) {
        const group = clanQuestResourceGroup(event.itemId);
        if (!group) return 0;
        state.groups = state.groups ?? [];
        if (!state.groups.includes(group)) state.groups.push(group);
        return event.amount ?? 1;
      }
      return event.amount ?? 1;
    }
    if (metric === 'mob_kills') return event.mobKind && clanQuestMobMatches(targetKey, event.mobKind) ? 1 : 0;
    if (metric === 'pvp_kills') return event.victimId ? 1 : 0;
    if (metric === 'pvp_distinct_victims') {
      if (!event.victimId) return 0;
      state.victims = state.victims ?? [];
      if (state.victims.includes(event.victimId)) return 0;
      state.victims.push(event.victimId);
      return 1;
    }
    if (metric === 'blocks_placed') {
      if (event.blockId === undefined || !clanQuestBlockMatches(targetKey, event.blockId)) return 0;
      if (targetKey === 'mixed_building_materials') {
        const group = clanQuestBlockGroup(event.blockId);
        if (!group) return 0;
        state.groups = state.groups ?? [];
        if (!state.groups.includes(group)) state.groups.push(group);
      }
      return 1;
    }
    if (metric === 'unique_chunks_visited') {
      if (targetKey === 'clan_week') return event.chunkKey?.startsWith('week:') ? 1 : 0;
      return event.chunkKey && !event.chunkKey.startsWith('week:') ? 1 : 0;
    }
    if (metric === 'unique_biomes_visited') {
      if (targetKey === 'clan_week') return event.biome?.startsWith('week:') ? 1 : 0;
      return event.biome && !event.biome.startsWith('week:') ? 1 : 0;
    }
    if (metric === 'dimension_visits' || metric === 'active_play_seconds' || metric === 'horizontal_distance_m'
      || metric === 'completed_auction_transactions' || metric === 'completed_player_trades'
      || metric === 'successful_auction_sales' || metric === 'successful_auction_purchases'
      || metric === 'auction_currency_volume') {
      return Math.max(0, event.amount ?? 1);
    }
    return 0;
  }

  private completeDaily(
    clanId: string,
    progress: ClanProgressRecord,
    quest: ClanDailyAssignment['quests'][number],
    def: ClanDailyQuestDef,
  ): void {
    if ((def.targetKey === 'mixed_building_materials' || def.targetKey === 'mixed_resources') && (quest.groups?.length ?? 0) < 3) {
      quest.progress = Math.min(quest.progress, def.target - 1);
      return;
    }
    quest.completed = true;
    const remainingSource = Math.max(0, CLAN_DAILY_XP_WEEK_CAP - progress.dailyQuestXpThisWeek);
    const remainingTotal = Math.max(0, CLAN_TOTAL_XP_WEEK_CAP - progress.totalQuestXpThisWeek);
    const roomXp = Math.max(0, CLAN_MAX_TOTAL_XP - progress.totalXp);
    const credited = Math.min(def.xp, remainingSource, remainingTotal, roomXp);
    quest.creditedXp = credited;
    if (credited <= 0) return;
    progress.dailyQuestXpThisWeek += credited;
    progress.totalQuestXpThisWeek += credited;
    progress.totalXp += credited;
    progress.level = clanLevelFromXp(progress.totalXp);
    void clanId;
  }

  private completeWeekly(progress: ClanProgressRecord, task: ClanWeeklyTaskState): void {
    if (task.id === 'W-RES-05' || clanWeeklyQuestById(task.id)?.targetKey === 'mixed_resources' || clanWeeklyQuestById(task.id)?.targetKey === 'mixed_building_materials') {
      if ((task.groups?.length ?? 0) < 3) {
        task.progress = Math.min(task.progress, task.target - 1);
        return;
      }
    }
    task.completed = true;
    const remainingSource = Math.max(0, CLAN_WEEKLY_XP_WEEK_CAP - progress.weeklyQuestXpThisWeek);
    const remainingTotal = Math.max(0, CLAN_TOTAL_XP_WEEK_CAP - progress.totalQuestXpThisWeek);
    const roomXp = Math.max(0, CLAN_MAX_TOTAL_XP - progress.totalXp);
    const credited = Math.min(task.rewardXp, remainingSource, remainingTotal, roomXp);
    task.creditedXp = credited;
    if (credited <= 0) return;
    progress.weeklyQuestXpThisWeek += credited;
    progress.totalQuestXpThisWeek += credited;
    progress.totalXp += credited;
    progress.level = clanLevelFromXp(progress.totalXp);
  }
}
