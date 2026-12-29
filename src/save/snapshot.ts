import { parseCosmeticPetSelection } from '../entities/cosmeticPets';
import { Inventory } from '../inventory';
import { PersistenceError } from './PersistenceError';
import {
  WORLD_SCHEMA_VERSION,
  type GameMode,
  type SerializedPersistedPlayer,
  type SerializedPlayerState,
  type SerializedServerWorld,
  type WorldSnapshot,
  type WorldSummary,
} from './types';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function parseVec3(value: unknown): [number, number, number] | undefined {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  const x = Number(value[0]);
  const y = Number(value[1]);
  const z = Number(value[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return undefined;
  return [x, y, z];
}

function requireVec3(value: unknown, label: string): [number, number, number] {
  const vec = parseVec3(value);
  if (!vec) throw new PersistenceError(`${label} is missing or invalid.`, 'corrupt');
  return vec;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseMode(value: unknown): GameMode {
  return value === 'creative' ? 'creative' : 'survival';
}

function parseSummary(value: unknown): WorldSummary {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.seed !== 'string') {
    throw new PersistenceError('World summary is missing id/seed.', 'corrupt');
  }
  return {
    id: value.id,
    name: typeof value.name === 'string' ? value.name : value.id,
    seed: value.seed,
    mode: parseMode(value.mode),
    createdAt: finiteNumber(value.createdAt, Date.now()),
    updatedAt: finiteNumber(value.updatedAt, Date.now()),
    playTimeSeconds: finiteNumber(value.playTimeSeconds, 0),
    ...(value.kind === 'server' || value.kind === 'singleplayer' ? { kind: value.kind } : {}),
    ...(typeof value.serverId === 'string' ? { serverId: value.serverId } : {}),
  };
}

function parsePlayer(value: unknown): SerializedPlayerState {
  if (!isRecord(value)) throw new PersistenceError('Player snapshot is missing.', 'corrupt');
  return {
    position: requireVec3(value.position, 'player.position'),
    velocity: parseVec3(value.velocity) ?? [0, 0, 0],
    yaw: finiteNumber(value.yaw, 0),
    pitch: finiteNumber(value.pitch, 0),
    health: finiteNumber(value.health, 20),
    hunger: finiteNumber(value.hunger, 20),
    saturation: finiteNumber(value.saturation, 5),
    ...(typeof value.absorption === 'number' ? { absorption: value.absorption } : {}),
    ...(typeof value.absorptionTicks === 'number' ? { absorptionTicks: value.absorptionTicks } : {}),
    selectedSlot: Math.max(0, Math.floor(finiteNumber(value.selectedSlot, 0))),
    ...(parseVec3(value.spawnPoint) ? { spawnPoint: parseVec3(value.spawnPoint) } : {}),
    inventory: value.inventory ?? emptyInventoryBlob(),
    ...(value.portalChest !== undefined ? { portalChest: value.portalChest } : {}),
    ...(value.appearance !== undefined ? { appearance: value.appearance } : {}),
    ...(value.dimension === 'nether' ? { dimension: 'nether' as const } : {}),
  };
}

function parsePersistedPlayer(id: string, value: unknown): SerializedPersistedPlayer | undefined {
  if (!isRecord(value)) return undefined;
  const x = finiteNumber(value.x, Number.NaN);
  const y = finiteNumber(value.y, Number.NaN);
  const z = finiteNumber(value.z, Number.NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return undefined;
  return {
    id: typeof value.id === 'string' ? value.id : id,
    name: typeof value.name === 'string' ? value.name : id.slice(0, 8),
    x,
    y,
    z,
    yaw: finiteNumber(value.yaw, 0),
    pitch: finiteNumber(value.pitch, 0),
    health: finiteNumber(value.health, 20),
    gamemode: parseMode(value.gamemode),
    selectedSlot: Math.max(0, Math.floor(finiteNumber(value.selectedSlot, 0))),
    inventory: value.inventory,
    ...(typeof value.sessionToken === 'string' ? { sessionToken: value.sessionToken } : {}),
    updatedAt: finiteNumber(value.updatedAt, Date.now()),
    ...(value.survival !== undefined ? { survival: value.survival } : {}),
    ...(value.cursor !== undefined ? { cursor: value.cursor } : {}),
    ...(value.portalChest !== undefined ? { portalChest: value.portalChest } : {}),
    ...(value.appearance !== undefined ? { appearance: value.appearance } : {}),
    ...(Array.isArray(value.settlementReceipts)
      ? { settlementReceipts: value.settlementReceipts.filter((receipt): receipt is string => typeof receipt === 'string') }
      : {}),
    ...(Array.isArray(value.rewardedToolReceipts)
      ? { rewardedToolReceipts: value.rewardedToolReceipts.filter((receipt): receipt is string => typeof receipt === 'string') }
      : {}),
    ...(value.rewardedToolGrantItems && typeof value.rewardedToolGrantItems === 'object' && !Array.isArray(value.rewardedToolGrantItems)
      ? {
        rewardedToolGrantItems: Object.fromEntries(
          Object.entries(value.rewardedToolGrantItems as Record<string, unknown>)
            .filter((entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string'),
        ),
      }
      : {}),
    ...(Array.isArray(value.rewardedPickaxeReceipts)
      ? { rewardedPickaxeReceipts: value.rewardedPickaxeReceipts.filter((receipt): receipt is string => typeof receipt === 'string') }
      : {}),
    ...(typeof value.rewardedToolOfferActiveMs === 'number' && Number.isFinite(value.rewardedToolOfferActiveMs)
      ? { rewardedToolOfferActiveMs: Math.max(0, Math.floor(value.rewardedToolOfferActiveMs)) }
      : {}),
    ...(Array.isArray(value.referralKitReceipts)
      ? {
        referralKitReceipts: value.referralKitReceipts.filter((receipt): receipt is string => (
          typeof receipt === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(receipt)
        )).slice(0, 4),
      }
      : {}),
    ...(Array.isArray(value.referralKitGrants)
      ? { referralKitGrants: parseReferralKitGrants(value.referralKitGrants) }
      : {}),
    ...(Array.isArray(value.heldReturns) ? { heldReturns: value.heldReturns } : {}),
    ...(parseCosmeticPetSelection(value.cosmeticPet)
      ? { cosmeticPet: parseCosmeticPetSelection(value.cosmeticPet)! }
      : {}),
    ...(value.dimension === 'nether' ? { dimension: 'nether' as const } : {}),
  };
}

function parseReferralKitGrants(raw: unknown[]): { referralId: string; items: { itemId: string; count: number }[] }[] {
  const grants: { referralId: string; items: { itemId: string; count: number }[] }[] = [];
  for (const entry of raw.slice(0, 4)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as { referralId?: unknown; items?: unknown };
    if (typeof row.referralId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.referralId)) {
      continue;
    }
    if (!Array.isArray(row.items)) continue;
    const items = row.items.slice(0, 16).flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const stack = item as { itemId?: unknown; count?: unknown };
      if (typeof stack.itemId !== 'string' || stack.itemId.length === 0 || stack.itemId.length > 64) return [];
      if (!Number.isInteger(stack.count) || (stack.count as number) < 1 || (stack.count as number) > 9_999) return [];
      return [{ itemId: stack.itemId, count: stack.count as number }];
    });
    grants.push({ referralId: row.referralId.toLowerCase(), items });
  }
  return grants;
}

function parsePlayers(value: unknown): Record<string, SerializedPersistedPlayer> | undefined {
  if (!isRecord(value)) return undefined;
  const players: Record<string, SerializedPersistedPlayer> = {};
  for (const [id, row] of Object.entries(value)) {
    const parsed = parsePersistedPlayer(id, row);
    if (parsed) players[id] = parsed;
  }
  return Object.keys(players).length > 0 ? players : undefined;
}

function parseDimensionPocket(value: unknown): WorldSnapshot['nether'] {
  if (!isRecord(value) || !isRecord(value.modifications)) return undefined;
  return {
    modifications: value.modifications as WorldSnapshot['modifications'],
    chests: asRecord(value.chests),
    furnaces: asRecord(value.furnaces),
    signs: asRecord(value.signs) as WorldSnapshot['signs'],
    droppedItems: asArray(value.droppedItems),
    mobs: asArray(value.mobs),
    minecarts: asArray(value.minecarts),
    fallingBlocks: asArray(value.fallingBlocks),
    blockStates: asRecord(value.blockStates),
    ...(value.redstone !== undefined ? { redstone: value.redstone } : {}),
    ...(typeof value.timeOfDay === 'number' && Number.isFinite(value.timeOfDay)
      ? { timeOfDay: value.timeOfDay }
      : {}),
  };
}

function parseServerWorld(value: unknown): SerializedServerWorld | undefined {
  if (!isRecord(value)) return undefined;
  const spawn = parseVec3(value.spawn);
  if (!spawn || typeof value.id !== 'string') return undefined;
  return {
    id: value.id,
    initialized: value.initialized !== false,
    spawnImported: value.spawnImported !== false,
    importVersion: Math.max(0, Math.floor(finiteNumber(value.importVersion, 0))),
    spawn,
    ...(value.report !== undefined ? { report: value.report } : {}),
  };
}

function emptyInventoryBlob(): unknown {
  return new Inventory().serialize();
}

/** Synthesized singleplayer-shaped player for server snapshots (required field). */
export function placeholderPlayer(spawn: readonly [number, number, number]): SerializedPlayerState {
  return {
    position: [spawn[0], spawn[1], spawn[2]],
    velocity: [0, 0, 0],
    yaw: 0,
    pitch: 0,
    health: 20,
    hunger: 20,
    saturation: 5,
    selectedSlot: 0,
    spawnPoint: [spawn[0], spawn[1], spawn[2]],
    inventory: emptyInventoryBlob(),
  };
}

/**
 * Accepts current IndexedDB dumps (`schemaVersion: 1`) and fills optional collections.
 * Unknown future schema versions fail loudly instead of resetting the world.
 */
export function parseWorldSnapshot(raw: unknown): WorldSnapshot {
  if (!isRecord(raw)) throw new PersistenceError('World snapshot is not an object.', 'corrupt');
  const version = raw.schemaVersion === undefined ? WORLD_SCHEMA_VERSION : raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isFinite(version)) {
    throw new PersistenceError('World snapshot schemaVersion is invalid.', 'corrupt');
  }
  if (version > WORLD_SCHEMA_VERSION) {
    throw new PersistenceError(
      `Unsupported world schemaVersion ${version} (supported ${WORLD_SCHEMA_VERSION}).`,
      'unsupported',
    );
  }
  if (version < 1) {
    throw new PersistenceError(`Unsupported world schemaVersion ${version}.`, 'unsupported');
  }
  const summary = parseSummary(raw.summary);
  const player = parsePlayer(raw.player);
  const players = parsePlayers(raw.players);
  const snapshot: WorldSnapshot = {
    schemaVersion: WORLD_SCHEMA_VERSION,
    ...(typeof raw.worldgenVersion === 'number' && Number.isFinite(raw.worldgenVersion) && raw.worldgenVersion >= 1
      ? { worldgenVersion: Math.floor(raw.worldgenVersion) }
      : {}),
    summary,
    timeOfDay: finiteNumber(raw.timeOfDay, 0),
    weather: 'clear',
    player,
    modifications: isRecord(raw.modifications) ? raw.modifications as WorldSnapshot['modifications'] : {},
    chests: asRecord(raw.chests),
    furnaces: asRecord(raw.furnaces),
    signs: asRecord(raw.signs) as WorldSnapshot['signs'],
    droppedItems: asArray(raw.droppedItems),
    mobs: asArray(raw.mobs),
    minecarts: asArray(raw.minecarts),
    fallingBlocks: asArray(raw.fallingBlocks),
    blockStates: asRecord(raw.blockStates),
  };
  if (players) snapshot.players = players;
  if (raw.redstone !== undefined) snapshot.redstone = raw.redstone;
  const nether = parseDimensionPocket(raw.nether);
  if (nether) snapshot.nether = nether;
  const serverWorld = parseServerWorld(raw.serverWorld);
  if (serverWorld) snapshot.serverWorld = serverWorld;
  return snapshot;
}

export function cloneWorldSnapshot(snapshot: WorldSnapshot): WorldSnapshot {
  return structuredClone(snapshot);
}

export function worldIdOf(snapshot: WorldSnapshot): string {
  return snapshot.summary.id;
}
