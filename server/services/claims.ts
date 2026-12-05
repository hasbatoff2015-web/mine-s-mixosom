import { volumeContains, type SelectionVolume } from './selection';
import { claimAnchorVolume } from './claimAnchors';
import { canonicalPlayerId, isPlayerId } from './permissionSubject';

export const CLAIM_FLAGS = [
  'pvp',
  'mob-spawn',
  'mob-damage',
  'block-break',
  'block-place',
  'explosions',
  'player-damage',
  'item-drop',
  'item-pickup',
] as const;

export type ClaimFlag = (typeof CLAIM_FLAGS)[number];

/** Explicit flags only. Missing keys inherit the global default via priority resolution. */
export type ClaimFlagMap = Partial<Record<ClaimFlag, boolean>>;

export const CLAIM_PRIORITY_MIN = -1_000_000;
export const CLAIM_PRIORITY_MAX = 1_000_000;
export const CLAIM_PRIORITY_DEFAULT = 0;
export { CLAIM_MAX_OWNED } from '../../shared/gameMenu';

export const DEFAULT_CLAIM_FLAGS: Record<ClaimFlag, boolean> = {
  pvp: false,
  'mob-spawn': true,
  'mob-damage': true,
  'block-break': false,
  'block-place': false,
  explosions: true,
  'player-damage': true,
  'item-drop': true,
  'item-pickup': true,
};

export const CLAIM_BREAK_DENIED_MESSAGE = 'Здесь нельзя ломать блоки: территория запривачена другим игроком.';
export const CLAIM_PLACE_DENIED_MESSAGE = 'Здесь нельзя ставить блоки: территория запривачена другим игроком.';
export const CLAIM_INTERACT_DENIED_MESSAGE = 'Здесь нельзя взаимодействовать с объектами: территория запривачена другим игроком.';

export type ClaimAnchorBlock = 'iron_block' | 'gold_block' | 'diamond_block';

export interface ClaimAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly block: ClaimAnchorBlock;
}

export interface Claim {
  readonly id: string;
  name: string;
  owner: string;
  readonly worldId: string;
  readonly volume: SelectionVolume;
  members: string[];
  priority: number;
  flags: ClaimFlagMap;
  /** Present only on claims created by placing an iron/gold/diamond block. */
  readonly anchor?: ClaimAnchor;
  /** Clan-owned diamond base. Access is live clan membership, not `members`. */
  readonly clanId?: string;
}

export interface ClaimStore {
  claims: Claim[];
  /** Last allocated per-owner block-claim number. Deleted names are not reused. */
  blockClaimSeq?: Record<string, number>;
}

export function isClaimFlag(raw: string): raw is ClaimFlag {
  return (CLAIM_FLAGS as readonly string[]).includes(raw.toLowerCase());
}

export function clampClaimPriority(value: number): number {
  if (!Number.isFinite(value)) return CLAIM_PRIORITY_DEFAULT;
  return Math.max(CLAIM_PRIORITY_MIN, Math.min(CLAIM_PRIORITY_MAX, Math.trunc(value)));
}

export function claimsAt(
  claims: readonly Claim[],
  worldId: string,
  x: number,
  y: number,
  z: number,
): Claim[] {
  return claims.filter((claim) => claim.worldId === worldId && volumeContains(claim.volume, x, y, z));
}

/** Highest priority first. Equal priority keeps original (stable) order. */
export function sortClaimsByPriority(claims: readonly Claim[]): Claim[] {
  return [...claims].sort((left, right) => right.priority - left.priority);
}

export function flagSetter(claims: readonly Claim[], flag: ClaimFlag): Claim | undefined {
  const setters = claims.filter((claim) => typeof claim.flags[flag] === 'boolean');
  if (setters.length === 0) return undefined;
  return sortClaimsByPriority(setters)[0];
}

export function effectiveFlag(claims: readonly Claim[], flag: ClaimFlag): boolean {
  const setter = flagSetter(claims, flag);
  if (!setter) return DEFAULT_CLAIM_FLAGS[flag];
  return setter.flags[flag] === true;
}

export function effectiveFlags(claims: readonly Claim[]): Record<ClaimFlag, boolean> {
  const resolved = {} as Record<ClaimFlag, boolean>;
  for (const flag of CLAIM_FLAGS) resolved[flag] = effectiveFlag(claims, flag);
  return resolved;
}

export function ownFlagLines(claim: Claim): string[] {
  const lines: string[] = [];
  for (const flag of CLAIM_FLAGS) {
    if (typeof claim.flags[flag] === 'boolean') lines.push(`${flag}: ${claim.flags[flag]}`);
  }
  return lines;
}

export const WORLD_EVENT_CLAIM_OWNER = '__world_events__';

export function isReservedClaimOwner(owner: string): boolean {
  return owner === WORLD_EVENT_CLAIM_OWNER || owner.startsWith('clan:');
}

/** Authoritative player access. A display nickname never matches. */
export function isTrusted(claim: Claim, playerId: string): boolean {
  if (!isPlayerId(playerId)) return false;
  const id = canonicalPlayerId(playerId);
  if (claim.owner === id) return true;
  return claim.members.some((member) => member === id);
}

export interface ClaimAccessOptions {
  readonly bypass: boolean;
  readonly isClanMember?: (clanId: string, playerId: string) => boolean;
  readonly flag?: ClaimFlag;
}

function trustedForAccess(claim: Claim, playerId: string, options: ClaimAccessOptions): boolean {
  return isTrusted(claim, playerId)
    || (!!claim.clanId && options.isClanMember?.(claim.clanId, playerId) === true);
}

/** Shared authoritative access rule for build flags and interactive objects. */
export function canAccessClaims(
  claims: readonly Claim[],
  playerId: string,
  options: ClaimAccessOptions,
): boolean {
  if (claims.length === 0 || options.bypass) return true;
  if (options.flag && effectiveFlag(claims, options.flag)) return true;
  const setter = options.flag ? flagSetter(claims, options.flag) : undefined;
  if (setter) return trustedForAccess(setter, playerId, options);
  if (!options.flag) return claims.every((claim) => trustedForAccess(claim, playerId, options));
  return claims.some((claim) => trustedForAccess(claim, playerId, options));
}

/** Boundaries that explain a denied interaction without introducing a new claim flag. */
export function interactionProtectionSources(
  claims: readonly Claim[],
  playerId: string,
  options: Pick<ClaimAccessOptions, 'isClanMember'> = {},
): Claim[] {
  return sortClaimsByPriority(claims).filter((claim) => !trustedForAccess(claim, playerId, {
    bypass: false,
    ...options,
  }));
}

export function canonicalClaimOwner(owner: string): string {
  const trimmed = owner.trim();
  if (trimmed === WORLD_EVENT_CLAIM_OWNER) return trimmed;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('clan:')) return lower;
  if (isPlayerId(trimmed)) return canonicalPlayerId(trimmed);
  return lower;
}

export function canonicalClaimMember(member: string): string {
  const trimmed = member.trim();
  if (!trimmed) return '';
  if (isPlayerId(trimmed)) return canonicalPlayerId(trimmed);
  return trimmed.toLowerCase();
}

/**
 * Claim that actually denied `flag` via per-flag priority.
 * Used for the temporary client wireframe — not “first overlapping claim”.
 */
export function protectionSource(
  claims: readonly Claim[],
  flag: ClaimFlag,
  playerId: string,
): Claim | undefined {
  return protectionSources(claims, flag, playerId)[0];
}

/**
 * Every overlapping untrusted claim that participates in this deny.
 * Explicit `flag=false` claims are all shown (nested spawn + arena).
 * When nobody set the flag, every untrusted overlapping region is shown.
 */
export function protectionSources(
  claims: readonly Claim[],
  flag: ClaimFlag,
  playerId: string,
): Claim[] {
  if (effectiveFlag(claims, flag)) return [];
  const setter = flagSetter(claims, flag);
  if (setter) {
    if (isTrusted(setter, playerId)) return [];
    return sortClaimsByPriority(claims).filter(
      (claim) => claim.flags[flag] === false && !isTrusted(claim, playerId),
    );
  }
  return sortClaimsByPriority(claims).filter((claim) => !isTrusted(claim, playerId));
}

/**
 * Old claims stored every flag as a boolean, including removed `fire-spread`.
 * Keep those stored booleans as explicit so previous behaviour is preserved.
 * Drop `fire-spread`. Default priority 0.
 */
export function migrateClaim(raw: unknown, fallbackWorldId?: string): Claim | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || typeof record.name !== 'string' || typeof record.owner !== 'string') {
    return undefined;
  }
  const worldId = typeof record.worldId === 'string' && record.worldId.trim()
    ? record.worldId
    : fallbackWorldId;
  if (!worldId || !isVolume(record.volume)) return undefined;
  const members = Array.isArray(record.members)
    ? record.members
      .filter((member): member is string => typeof member === 'string')
      .map(canonicalClaimMember)
      .filter((member) => member.length > 0)
    : [];
  const anchor = migrateAnchor(record.anchor);
  const clanId = typeof record.clanId === 'string' && record.clanId.trim() ? record.clanId : undefined;
  return {
    id: record.id,
    name: record.name,
    owner: canonicalClaimOwner(record.owner),
    worldId,
    volume: anchor
      ? claimAnchorVolume(anchor.x, anchor.y, anchor.z, anchor.block)
      : record.volume,
    members,
    priority: clampClaimPriority(typeof record.priority === 'number' ? record.priority : CLAIM_PRIORITY_DEFAULT),
    flags: migrateFlags(record.flags),
    ...(anchor ? { anchor } : {}),
    ...(clanId ? { clanId } : {}),
  };
}

export function migrateClaimStore(raw: unknown, fallbackWorldId?: string): ClaimStore {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { claims: [] };
  const claims = Array.isArray((raw as { claims?: unknown }).claims)
    ? (raw as { claims: unknown[] }).claims
      .map((claim) => migrateClaim(claim, fallbackWorldId))
      .filter((claim): claim is Claim => Boolean(claim))
    : [];
  const blockClaimSeq = migrateBlockClaimSeq((raw as { blockClaimSeq?: unknown }).blockClaimSeq);
  return blockClaimSeq ? { claims, blockClaimSeq } : { claims };
}

function migrateFlags(raw: unknown): ClaimFlagMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const flags: ClaimFlagMap = {};
  const record = raw as Record<string, unknown>;
  for (const flag of CLAIM_FLAGS) {
    if (typeof record[flag] === 'boolean') flags[flag] = record[flag];
  }
  return flags;
}

function isVolume(value: unknown): value is SelectionVolume {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const volume = value as Record<string, unknown>;
  return ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ'].every((key) => Number.isInteger(volume[key]));
}

function isClaimAnchorBlock(value: unknown): value is ClaimAnchorBlock {
  return value === 'iron_block' || value === 'gold_block' || value === 'diamond_block';
}

function migrateAnchor(raw: unknown): ClaimAnchor | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  if (!isClaimAnchorBlock(record.block)) return undefined;
  const x = record.x;
  const y = record.y;
  const z = record.z;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return undefined;
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return undefined;
  return { x, y, z, block: record.block };
}

function migrateBlockClaimSeq(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const seq: Record<string, number> = {};
  for (const [owner, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    seq[owner.toLowerCase()] = Math.trunc(value);
  }
  return Object.keys(seq).length > 0 ? seq : undefined;
}

export function migrateClaimOwner(
  store: ClaimStore,
  claimId: string,
  playerId: string,
): { ok: true } | { ok: false; error: string } {
  if (!isPlayerId(playerId)) return { ok: false, error: 'Player id is required.' };
  const claim = store.claims.find((entry) => entry.id === claimId);
  if (!claim) return { ok: false, error: 'Claim not found.' };
  if (isReservedClaimOwner(claim.owner)) return { ok: false, error: 'This claim is not a player claim.' };
  const id = canonicalPlayerId(playerId);
  if (claim.owner === id) return { ok: true };
  if (isPlayerId(claim.owner)) return { ok: false, error: 'This claim already has an id owner.' };
  claim.owner = id;
  return { ok: true };
}

export function migrateClaimMember(
  store: ClaimStore,
  claimId: string,
  legacyName: string,
  playerId: string,
): { ok: true } | { ok: false; error: string } {
  if (!isPlayerId(playerId)) return { ok: false, error: 'Player id is required.' };
  const name = legacyName.trim().toLowerCase();
  if (!name || isPlayerId(name)) return { ok: false, error: 'Legacy member was not found.' };
  const claim = store.claims.find((entry) => entry.id === claimId);
  if (!claim) return { ok: false, error: 'Claim not found.' };
  const id = canonicalPlayerId(playerId);
  const legacyIndex = claim.members.indexOf(name);
  const hasId = claim.members.includes(id);
  if (legacyIndex < 0 && hasId) return { ok: true };
  if (legacyIndex < 0) return { ok: false, error: 'Legacy member was not found.' };
  claim.members.splice(legacyIndex, 1);
  if (!claim.members.includes(id)) claim.members.push(id);
  return { ok: true };
}
