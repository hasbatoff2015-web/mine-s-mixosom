import { CHUNK_SIZE, chunkKey, floorDiv } from '../core/constants';
import { systemRandomFn, type RandomFn } from '../gameplay/random';
import type { MobManager } from '../entities/MobManager';
import type { MobKind } from '../entities/mobDefinitions';
import { Vec3 } from '../math/vec3';
import { Chunk } from '../world/Chunk';
import type { CommittedBlockChange, VoxelWorld } from '../world/World';
import { isInsidePlayableBlock } from '../world/worldBorder';
import {
  isSpawnerBlock,
  spawnerMobKindForBlock,
  type SpawnerMobKind,
} from './spawnerRegistry';

export const SPAWNER_ACTIVATION_RANGE = 16;
export const SPAWNER_SPAWN_RANGE = 4;
export const SPAWNER_SPAWN_COUNT = 4;
export const SPAWNER_MIN_DELAY_TICKS = 200;
export const SPAWNER_MAX_DELAY_TICKS = 799;
export const SPAWNER_MAX_NEARBY = 6;
export const SPAWNER_TICK_BUDGET = 24;

export interface SpawnerPlayerFocus {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly alive?: boolean;
  readonly spectator?: boolean;
}

export interface SpawnerTickStats {
  readonly indexed: number;
  readonly visited: number;
  readonly activated: number;
  readonly spawned: number;
  readonly scannedBlocks: number;
}

interface SpawnerRecord {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  kind: SpawnerMobKind;
  delayTicks: number;
  delaySpan: number;
  flashTicks: number;
}

function positionKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function randomDelay(random: RandomFn): number {
  return SPAWNER_MIN_DELAY_TICKS
    + Math.floor(random() * (SPAWNER_MAX_DELAY_TICKS - SPAWNER_MIN_DELAY_TICKS + 1));
}

/** Uniform Java-style candidate: X/Z in [block-4, block+4), Y in {y-1, y, y+1}. */
export function spawnerAttemptPosition(
  blockX: number,
  blockY: number,
  blockZ: number,
  randomX: number,
  randomY: number,
  randomZ: number,
): { x: number; y: number; z: number } {
  return {
    x: blockX + randomX * (SPAWNER_SPAWN_RANGE * 2) - SPAWNER_SPAWN_RANGE,
    y: blockY + Math.floor(randomY * 3) - 1,
    z: blockZ + randomZ * (SPAWNER_SPAWN_RANGE * 2) - SPAWNER_SPAWN_RANGE,
  };
}

export class MobSpawnerSystem {
  private readonly spawnersByChunk = new Map<string, Map<string, SpawnerRecord>>();
  private readonly scannedChunks = new Set<string>();
  private stopObserving: () => void;
  private readonly random: RandomFn;
  private mobs: MobManager;
  private indexedCount = 0;
  private cursor = 0;
  private orderedCache: SpawnerRecord[] | undefined;
  lastTickStats: SpawnerTickStats = {
    indexed: 0, visited: 0, activated: 0, spawned: 0, scannedBlocks: 0,
  };

  constructor(
    private world: VoxelWorld,
    mobs: MobManager,
    options: { random?: RandomFn } = {},
  ) {
    this.mobs = mobs;
    this.random = options.random ?? systemRandomFn;
    this.stopObserving = world.observeCommittedBlocks((changes) => this.onBlocksChanged(changes));
  }

  bindWorld(world: VoxelWorld, mobs: MobManager = this.mobs): void {
    this.stopObserving();
    this.world = world;
    this.mobs = mobs;
    this.spawnersByChunk.clear();
    this.scannedChunks.clear();
    this.indexedCount = 0;
    this.cursor = 0;
    this.orderedCache = undefined;
    this.stopObserving = world.observeCommittedBlocks((changes) => this.onBlocksChanged(changes));
  }

  dispose(): void {
    this.stopObserving();
    this.spawnersByChunk.clear();
    this.scannedChunks.clear();
    this.indexedCount = 0;
    this.orderedCache = undefined;
  }

  get size(): number {
    return this.indexedCount;
  }

  visualState(x: number, y: number, z: number): { delayTicks: number; delaySpan: number; flashTicks: number } | undefined {
    const record = this.recordAt(x, y, z);
    if (!record) return undefined;
    return { delayTicks: record.delayTicks, delaySpan: record.delaySpan, flashTicks: record.flashTicks };
  }

  tick(players: readonly SpawnerPlayerFocus[], options: { spawn?: boolean } = {}): SpawnerTickStats {
    const allowSpawn = options.spawn !== false;
    const scannedBlocks = this.syncLoadedChunks();
    const live = players.filter((player) => player.alive !== false && player.spectator !== true);
    const ordered = this.orderedRecords();
    let visited = 0;
    let activated = 0;
    let spawned = 0;
    if (ordered.length === 0) {
      return this.lastTickStats = { indexed: this.indexedCount, visited, activated, spawned, scannedBlocks };
    }
    const budget = Math.min(SPAWNER_TICK_BUDGET, ordered.length);
    for (let step = 0; step < budget; step += 1) {
      const record = ordered[(this.cursor + step) % ordered.length]!;
      visited += 1;
      if (record.flashTicks > 0) record.flashTicks -= 1;
      if (!this.world.chunks.has(chunkKey(floorDiv(record.x, CHUNK_SIZE), floorDiv(record.z, CHUNK_SIZE)))) {
        continue;
      }
      const block = this.world.getBlock(record.x, record.y, record.z, false);
      const kind = spawnerMobKindForBlock(block);
      if (!kind) {
        this.remove(record.x, record.y, record.z);
        continue;
      }
      record.kind = kind;
      if (!this.isActivated(record, live)) continue;
      activated += 1;
      if (!allowSpawn) continue;
      if (record.delayTicks > 0) {
        record.delayTicks -= 1;
        continue;
      }
      const cycle = this.trySpawnCycle(record);
      spawned += cycle.created;
      if (cycle.resetDelay) {
        record.delaySpan = randomDelay(this.random);
        record.delayTicks = record.delaySpan;
        if (cycle.created > 0) record.flashTicks = 8;
      }
    }
    this.cursor = (this.cursor + budget) % Math.max(1, ordered.length);
    return this.lastTickStats = { indexed: this.indexedCount, visited, activated, spawned, scannedBlocks };
  }

  private nearbySameKind(record: SpawnerRecord): number {
    return this.mobs.countKindNear(record.kind, record.x + 0.5, record.y, record.z + 0.5, SPAWNER_SPAWN_RANGE);
  }

  private trySpawnCycle(record: SpawnerRecord): { created: number; resetDelay: boolean } {
    if (this.nearbySameKind(record) >= SPAWNER_MAX_NEARBY) {
      return { created: 0, resetDelay: true };
    }
    if (!this.mobs.hasSpawnRoom(record.kind)) {
      return { created: 0, resetDelay: true };
    }
    let created = 0;
    for (let attempt = 0; attempt < SPAWNER_SPAWN_COUNT; attempt += 1) {
      if (this.nearbySameKind(record) >= SPAWNER_MAX_NEARBY) {
        return { created, resetDelay: true };
      }
      if (!this.mobs.hasSpawnRoom(record.kind)) {
        return { created, resetDelay: created > 0 };
      }
      const point = spawnerAttemptPosition(record.x, record.y, record.z, this.random(), this.random(), this.random());
      if (!isInsidePlayableBlock(Math.floor(point.x), Math.floor(point.z))) continue;
      if (!this.world.chunks.has(chunkKey(floorDiv(Math.floor(point.x), CHUNK_SIZE), floorDiv(Math.floor(point.z), CHUNK_SIZE)))) {
        continue;
      }
      const position = new Vec3(point.x, point.y, point.z);
      if (!this.mobs.canSpawnAt(record.kind, position, 'spawner')) continue;
      if (this.mobs.spawn(record.kind, position)) created += 1;
    }
    return { created, resetDelay: created > 0 };
  }

  private isActivated(record: SpawnerRecord, players: readonly SpawnerPlayerFocus[]): boolean {
    const cx = record.x + 0.5;
    const cy = record.y + 0.5;
    const cz = record.z + 0.5;
    const rangeSq = SPAWNER_ACTIVATION_RANGE * SPAWNER_ACTIVATION_RANGE;
    for (const player of players) {
      const dx = player.x - cx;
      const dy = player.y - cy;
      const dz = player.z - cz;
      if (dx * dx + dy * dy + dz * dz <= rangeSq) return true;
    }
    return false;
  }

  private orderedRecords(): SpawnerRecord[] {
    if (this.orderedCache) return this.orderedCache;
    const ordered: SpawnerRecord[] = [];
    for (const positions of this.spawnersByChunk.values()) {
      for (const record of positions.values()) ordered.push(record);
    }
    ordered.sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z);
    this.orderedCache = ordered;
    return ordered;
  }

  private syncLoadedChunks(): number {
    let scannedBlocks = 0;
    for (const key of [...this.scannedChunks]) {
      if (this.world.chunks.has(key)) continue;
      this.scannedChunks.delete(key);
      const positions = this.spawnersByChunk.get(key);
      if (positions) this.indexedCount -= positions.size;
      this.spawnersByChunk.delete(key);
      this.orderedCache = undefined;
    }
    for (const [key, chunk] of this.world.chunks) {
      if (this.scannedChunks.has(key)) continue;
      this.scannedChunks.add(key);
      scannedBlocks += this.scanChunk(key, chunk);
    }
    return scannedBlocks;
  }

  private scanChunk(key: string, chunk: Chunk): number {
    let scanned = 0;
    const maxY = chunk.scanMaxY();
    for (let y = 0; y <= maxY; y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          scanned += 1;
          const block = chunk.get(x, y, z);
          if (!isSpawnerBlock(block)) continue;
          this.add(chunk.x * CHUNK_SIZE + x, y, chunk.z * CHUNK_SIZE + z, key);
        }
      }
    }
    return scanned;
  }

  private onBlocksChanged(changes: readonly CommittedBlockChange[]): void {
    for (const change of changes) {
      if (isSpawnerBlock(change.previous)) this.remove(change.x, change.y, change.z);
      if (isSpawnerBlock(change.block)) this.add(change.x, change.y, change.z);
    }
  }

  private add(x: number, y: number, z: number, knownChunkKey?: string): void {
    const kind = spawnerMobKindForBlock(this.world.getBlock(x, y, z, false));
    if (!kind) return;
    const key = knownChunkKey ?? chunkKey(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    let positions = this.spawnersByChunk.get(key);
    if (!positions) this.spawnersByChunk.set(key, positions = new Map());
    const id = positionKey(x, y, z);
    const existing = positions.get(id);
    if (existing) {
      existing.kind = kind;
      return;
    }
    const delaySpan = randomDelay(this.random);
    positions.set(id, { x, y, z, kind, delayTicks: delaySpan, delaySpan, flashTicks: 0 });
    this.indexedCount += 1;
    this.orderedCache = undefined;
  }

  private remove(x: number, y: number, z: number): void {
    const key = chunkKey(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    const positions = this.spawnersByChunk.get(key);
    if (!positions?.delete(positionKey(x, y, z))) return;
    this.indexedCount -= 1;
    this.orderedCache = undefined;
    if (positions.size === 0) this.spawnersByChunk.delete(key);
  }

  private recordAt(x: number, y: number, z: number): SpawnerRecord | undefined {
    const key = chunkKey(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
    return this.spawnersByChunk.get(key)?.get(positionKey(x, y, z));
  }
}

export function isSpawnerActivationPlayer(focus: SpawnerPlayerFocus): boolean {
  return focus.alive !== false && focus.spectator !== true;
}

export type { MobKind };
