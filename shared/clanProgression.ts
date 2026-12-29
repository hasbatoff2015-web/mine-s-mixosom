import { CLAN_MAX_MEMBERS, type ClanIconId } from './clans';

export const CLAN_MAX_LEVEL = 10;
export const CLAN_MAX_TOTAL_XP = 80_000;
export const CLAN_DAILY_XP_WEEK_CAP = 1_000;
export const CLAN_WEEKLY_XP_WEEK_CAP = 1_000;
export const CLAN_TOTAL_XP_WEEK_CAP = 2_000;
export const CLAN_ACTIVE_SECONDS = 10_800;
export const CLAN_BANNER_CHANGE_COST = 500;
export const CLAN_WEEKLY_SLOT_XP = [300, 300, 400] as const;
export const CLAN_DAILY_XP = { EASY: 10, MEDIUM: 15, HARD: 25 } as const;

export const CLAN_LEVEL_XP: readonly number[] = [
  0,
  1_000,
  3_000,
  6_000,
  10_000,
  16_000,
  25_000,
  38_000,
  56_000,
  80_000,
];

export const CLAN_LEVEL_MEMBERS: readonly number[] = [
  20, 22, 22, 24, 24, 26, 26, 28, 28, 30,
];

export type ClanTabId = 'overview' | 'tasks' | 'treasury' | 'appearance';
export const CLAN_TABS: readonly ClanTabId[] = ['overview', 'tasks', 'treasury', 'appearance'];

export type ClanStatus = 'active' | 'inactive';

export const CLAN_BACKGROUND_IDS = [
  'bg_plain',
  'bg_forest',
  'bg_dusk',
  'bg_ember',
  'bg_royal',
] as const;
export type ClanBackgroundId = (typeof CLAN_BACKGROUND_IDS)[number];

export const CLAN_FRAME_IDS = [
  'frame_plain',
  'frame_oak',
  'frame_iron',
  'frame_gold',
  'frame_obsidian',
] as const;
export type ClanFrameId = (typeof CLAN_FRAME_IDS)[number];

export const CLAN_EMBLEM_STYLE_IDS = [
  'emblem_plain',
  'emblem_round',
  'emblem_kite',
  'emblem_banneret',
  'emblem_seal',
] as const;
export type ClanEmblemStyleId = (typeof CLAN_EMBLEM_STYLE_IDS)[number];

export const CLAN_BANNER_IDS = [
  'BANNER-01', 'BANNER-02', 'BANNER-03', 'BANNER-04', 'BANNER-05', 'BANNER-06',
  'BANNER-07', 'BANNER-08', 'BANNER-09', 'BANNER-10', 'BANNER-11', 'BANNER-12',
  'BANNER-13', 'BANNER-14', 'BANNER-15', 'BANNER-16', 'BANNER-17', 'BANNER-18',
  'BANNER-19', 'BANNER-20', 'BANNER-21', 'BANNER-22', 'BANNER-23', 'BANNER-24',
  'BANNER-25', 'BANNER-26', 'BANNER-27', 'BANNER-28', 'BANNER-29', 'BANNER-30',
] as const;
export type ClanBannerId = (typeof CLAN_BANNER_IDS)[number];

export const CLAN_BANNER_UNLOCK_LEVEL: Record<ClanBannerId, number> = {
  'BANNER-01': 2, 'BANNER-02': 2, 'BANNER-03': 2, 'BANNER-04': 2, 'BANNER-05': 2, 'BANNER-06': 2,
  'BANNER-07': 4, 'BANNER-08': 4, 'BANNER-09': 4, 'BANNER-10': 4, 'BANNER-11': 4, 'BANNER-12': 4,
  'BANNER-13': 6, 'BANNER-14': 6, 'BANNER-15': 6, 'BANNER-16': 6, 'BANNER-17': 6, 'BANNER-18': 6,
  'BANNER-19': 8, 'BANNER-20': 8, 'BANNER-21': 8, 'BANNER-22': 8, 'BANNER-23': 8, 'BANNER-24': 8,
  'BANNER-25': 10, 'BANNER-26': 10, 'BANNER-27': 10, 'BANNER-28': 10, 'BANNER-29': 10, 'BANNER-30': 10,
};

export const CLAN_BACKGROUND_UNLOCK_LEVEL: Record<ClanBackgroundId, number> = {
  bg_plain: 1,
  bg_forest: 3,
  bg_dusk: 5,
  bg_ember: 7,
  bg_royal: 9,
};

export const CLAN_FRAME_UNLOCK_LEVEL: Record<ClanFrameId, number> = {
  frame_plain: 1,
  frame_oak: 3,
  frame_iron: 5,
  frame_gold: 7,
  frame_obsidian: 9,
};

export const CLAN_EMBLEM_UNLOCK_LEVEL: Record<ClanEmblemStyleId, number> = {
  emblem_plain: 1,
  emblem_round: 3,
  emblem_kite: 5,
  emblem_banneret: 7,
  emblem_seal: 9,
};

export interface ClanAppearance {
  readonly backgroundId: ClanBackgroundId;
  readonly frameId: ClanFrameId;
  readonly emblemStyleId: ClanEmblemStyleId;
  readonly emblemIcon: ClanIconId;
}

export const DEFAULT_CLAN_APPEARANCE: ClanAppearance = {
  backgroundId: 'bg_plain',
  frameId: 'frame_plain',
  emblemStyleId: 'emblem_plain',
  emblemIcon: 'swords',
};

export function clampClanLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(CLAN_MAX_LEVEL, Math.floor(level)));
}

export function clanLevelFromXp(totalXp: number): number {
  const xp = Math.max(0, Math.min(CLAN_MAX_TOTAL_XP, Math.floor(totalXp)));
  let level = 1;
  for (let i = 0; i < CLAN_LEVEL_XP.length; i += 1) {
    if (xp >= CLAN_LEVEL_XP[i]!) level = i + 1;
  }
  return level;
}

export function clanXpFloorForLevel(level: number): number {
  return CLAN_LEVEL_XP[clampClanLevel(level) - 1] ?? 0;
}

export function clanXpForNextLevel(level: number): number {
  const clamped = clampClanLevel(level);
  if (clamped >= CLAN_MAX_LEVEL) return CLAN_MAX_TOTAL_XP;
  return CLAN_LEVEL_XP[clamped] ?? CLAN_MAX_TOTAL_XP;
}

export function clanMaxMembersForLevel(level: number, privilegesEnabled = true): number {
  if (!privilegesEnabled) return CLAN_MAX_MEMBERS;
  return CLAN_LEVEL_MEMBERS[clampClanLevel(level) - 1] ?? CLAN_MAX_MEMBERS;
}

export function clanWeeklyScale(activeMembersSnapshot: number): number {
  const active = Math.max(0, Math.floor(activeMembersSnapshot));
  return Math.max(0.25, active / 20);
}

export function clanScaledWeeklyTarget(baseTarget20: number, activeMembersSnapshot: number): number {
  const scale = clanWeeklyScale(activeMembersSnapshot);
  return Math.max(1, Math.ceil(baseTarget20 * scale));
}

export function clanWeeklyMaintenance(level: number, activeMemberCount: number): number {
  const active = Math.max(0, Math.floor(activeMemberCount));
  if (active <= 0) return 0;
  return 5 * clampClanLevel(level) * active;
}

export function clanMinimumRestorationFee(level: number): number {
  return Math.ceil(0.5 * 5 * clampClanLevel(level));
}

export function clanRestorationFee(level: number, activeMemberCount: number): number {
  const maintenance = clanWeeklyMaintenance(level, activeMemberCount);
  if (maintenance <= 0) return clanMinimumRestorationFee(level);
  return maintenance + Math.ceil(maintenance * 0.5);
}

export function isClanTabId(value: string | undefined): value is ClanTabId {
  return value !== undefined && (CLAN_TABS as readonly string[]).includes(value);
}

export function isClanBackgroundId(value: string | undefined): value is ClanBackgroundId {
  return value !== undefined && (CLAN_BACKGROUND_IDS as readonly string[]).includes(value);
}

export function isClanFrameId(value: string | undefined): value is ClanFrameId {
  return value !== undefined && (CLAN_FRAME_IDS as readonly string[]).includes(value);
}

export function isClanEmblemStyleId(value: string | undefined): value is ClanEmblemStyleId {
  return value !== undefined && (CLAN_EMBLEM_STYLE_IDS as readonly string[]).includes(value);
}

export function isClanBannerId(value: string | undefined): value is ClanBannerId {
  return value !== undefined && (CLAN_BANNER_IDS as readonly string[]).includes(value);
}

export function clanBackgroundUnlocked(id: ClanBackgroundId, level: number, privilegesEnabled: boolean): boolean {
  if (!privilegesEnabled && id !== 'bg_plain') return CLAN_BACKGROUND_UNLOCK_LEVEL[id] <= 1;
  return CLAN_BACKGROUND_UNLOCK_LEVEL[id] <= clampClanLevel(level);
}

export function clanFrameUnlocked(id: ClanFrameId, level: number, privilegesEnabled: boolean): boolean {
  if (!privilegesEnabled && id !== 'frame_plain') return false;
  return CLAN_FRAME_UNLOCK_LEVEL[id] <= clampClanLevel(level);
}

export function clanEmblemStyleUnlocked(id: ClanEmblemStyleId, level: number, privilegesEnabled: boolean): boolean {
  if (!privilegesEnabled && id !== 'emblem_plain') return false;
  return CLAN_EMBLEM_UNLOCK_LEVEL[id] <= clampClanLevel(level);
}

export function clanBannerUnlocked(id: ClanBannerId, level: number, privilegesEnabled: boolean): boolean {
  if (!privilegesEnabled) return false;
  return CLAN_BANNER_UNLOCK_LEVEL[id] <= clampClanLevel(level);
}

export function clanPrivilegeLockLevel(delinquencyWeeks: number, status: ClanStatus): boolean {
  return status === 'inactive' || delinquencyWeeks >= 2;
}

export function formatClanXp(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('ru-RU');
}
