export type GameMode = 'survival' | 'creative' | 'spectator';

/** Serialized gameplay state schema. Independent of network protocol and schematic import version. */
export const WORLD_SCHEMA_VERSION = 1;
export type WorldSchemaVersion = typeof WORLD_SCHEMA_VERSION;

export interface WorldSummary {
  id: string;
  name: string;
  seed: string;
  mode: GameMode;
  createdAt: number;
  updatedAt: number;
  playTimeSeconds: number;
  /** Absent/undefined = ordinary singleplayer world. */
  kind?: 'singleplayer' | 'server';
  serverId?: string;
}

/** Singleplayer local player, and the host blob in IndexedDB Anarchy dumps. */
export interface SerializedPlayerState {
  position: [number, number, number];
  velocity: [number, number, number];
  yaw: number;
  pitch: number;
  health: number;
  hunger: number;
  saturation: number;
  absorption?: number;
  absorptionTicks?: number;
  selectedSlot: number;
  spawnPoint?: [number, number, number];
  inventory: unknown;
  /** Personal portal-chest slots. Missing on old saves means empty. */
  portalChest?: unknown;
  /** Local player skin metadata. Missing on old saves uses the default explorer. */
  appearance?: unknown;
  /** Absent on saves from before the Nether. Those players are in the overworld. */
  dimension?: 'overworld' | 'nether';
}

/** Blocks and entities of one dimension. Singleplayer stores the Nether beside the overworld. */
export interface DimensionPocket {
  modifications: Record<string, Record<string, number>>;
  chests: Record<string, unknown>;
  furnaces: Record<string, unknown>;
  signs?: Record<string, readonly string[]>;
  droppedItems: unknown[];
  mobs?: unknown[];
  redstone?: unknown;
  blockStates?: Record<string, unknown>;
  minecarts?: unknown[];
  fallingBlocks?: unknown[];
  timeOfDay?: number;
}

/**
 * Authoritative multiplayer player row (filesystem `players.json`).
 * Session token is identity for reconnect, not a visual field.
 */
export interface SerializedPersistedPlayer {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly health: number;
  readonly gamemode: GameMode;
  readonly selectedSlot: number;
  readonly inventory: unknown;
  readonly sessionToken?: string;
  readonly updatedAt: number;
  readonly survival?: unknown;
  readonly cursor?: unknown;
  /** Personal portal-chest slots. Missing on old saves means empty. */
  readonly portalChest?: unknown;
  /** Authoritative online skin metadata. Missing on old saves uses the default explorer. */
  readonly appearance?: unknown;
  /** Idempotency markers for item effects. Missing on old saves means none. */
  readonly settlementReceipts?: readonly string[];
  /** One rewarded golden-tool grant per requestId. Missing on old saves means none. */
  readonly rewardedToolReceipts?: readonly string[];
  /** Granted itemId per requestId. Missing on old saves; retry then reports already_claimed without a second grant. */
  readonly rewardedToolGrantItems?: Readonly<Record<string, string>>;
  /** Legacy pickaxe-only receipts. Loaded into `rewardedToolReceipts` and rewritten on save. */
  readonly rewardedPickaxeReceipts?: readonly string[];
  /** Active-play milliseconds toward the next golden-tool offer. Missing on old saves means 0. */
  readonly rewardedToolOfferActiveMs?: number;
  /**
   * Referral starter kits already saved with this inventory.
   * Missing on old saves means none. One id per accepted invite.
   */
  readonly referralKitReceipts?: readonly string[];
  /**
   * Monitored resources included in a saved referral kit grant.
   * Written in the same player snapshot as the receipt and the inventory.
   */
  readonly referralKitGrants?: readonly {
    referralId: string;
    items: readonly { itemId: string; count: number }[];
  }[];
  /**
   * Player-owned stacks that did not fit in `inventory` at save time.
   * Missing on old saves means none. Not a second copy of inventory stacks.
   */
  readonly heldReturns?: readonly unknown[];
  /**
   * Decorative pet chosen by this player on this world. Missing on old saves
   * means none. The runtime entity is not stored in the mob list.
   */
  readonly cosmeticPet?: 'bee' | 'creeper';
  /**
   * Dimension the saved coordinates belong to. Missing on old saves means the overworld.
   */
  readonly dimension?: 'overworld' | 'nether';
}

export interface SerializedServerWorld {
  id: string;
  initialized: boolean;
  spawnImported: boolean;
  importVersion: number;
  spawn: readonly [number, number, number];
  report?: unknown;
}

/**
 * Canonical gameplay snapshot. Storage adapters map this to IndexedDB or
 * meta.json / world.json / players.json. Not a Three.js / input / HUD dump.
 */
export interface WorldSnapshot {
  schemaVersion: WorldSchemaVersion;
  /** Natural generator recipe metadata. Missing on pre-Worldgen-V2 saves. Does not select a legacy generator. */
  worldgenVersion?: number;
  summary: WorldSummary;
  timeOfDay: number;
  weather: 'clear';
  player: SerializedPlayerState;
  /** Server roster. Omitted on ordinary singleplayer IndexedDB records. */
  players?: Record<string, SerializedPersistedPlayer>;
  modifications: Record<string, Record<string, number>>;
  chests: Record<string, unknown>;
  furnaces: Record<string, unknown>;
  signs?: Record<string, readonly string[]>;
  droppedItems: unknown[];
  mobs?: unknown[];
  redstone?: unknown;
  blockStates?: Record<string, unknown>;
  minecarts?: unknown[];
  fallingBlocks?: unknown[];
  serverWorld?: SerializedServerWorld;
  /** Nether pocket. Absent means the player has not opened the Nether in this save. */
  nether?: DimensionPocket;
}

/** Historical name of the IndexedDB record. Same object as `WorldSnapshot`. */
export type SerializedWorldState = WorldSnapshot;
