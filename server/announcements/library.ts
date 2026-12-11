import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { BlockId, type HorizontalFacing } from '../../src/blocks';
import type { DimensionId } from '../../src/world/dimension';
import type { VoxelWorld } from '../../src/world/World';
import {
  announcementCells,
  announcementSupportOf,
} from '../../src/world/announcementGeometry';
import { clearAnnouncementOccupancy } from '../../src/world/announcementBoard';
import {
  ANNOUNCEMENT_IMAGE_HASH,
  ANNOUNCEMENT_MAX_BOARDS,
  ANNOUNCEMENT_MAX_STORAGE_BYTES,
  announcementImageFile,
  isAnnouncementBoardId,
  isAnnouncementImageHash,
  type AnnouncementBoardNet,
  type AnnouncementImageVariant,
} from '../../shared/announcementBoard';
import { processAnnouncementImage } from './image';

export interface StoredAnnouncement {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: HorizontalFacing;
  readonly version: number;
  readonly image: string | null;
  readonly updatedAt: number;
}

export interface AnnouncementPlacement {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: HorizontalFacing;
}

const FACINGS = new Set<HorizontalFacing>(['north', 'south', 'east', 'west']);

/**
 * Boards and their images live beside the world snapshot, never inside chunk block data.
 * One directory per world id. Nether records are a separate file in that world's nether folder.
 */
export class AnnouncementLibrary {
  private readonly boards = new Map<string, StoredAnnouncement & { dimension: DimensionId }>();
  private readonly byCell = new Map<string, string>();
  private readonly bySupport = new Map<string, Set<string>>();
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly worldDir: string,
    private readonly log: (line: string) => void = () => undefined,
  ) {}

  async load(overworld: VoxelWorld, nether: VoxelWorld): Promise<void> {
    this.boards.clear();
    await this.readDimension('overworld', overworld);
    await this.readDimension('nether', nether);
    this.reindex();
    await this.collectGarbage();
  }

  canPlace(dimension: DimensionId): boolean {
    let count = 0;
    for (const board of this.boards.values()) if (board.dimension === dimension) count += 1;
    return count < ANNOUNCEMENT_MAX_BOARDS;
  }

  get(dimension: DimensionId, id: string): StoredAnnouncement | undefined {
    const board = this.boards.get(id.toLowerCase());
    if (!board || board.dimension !== dimension) return undefined;
    return board;
  }

  networkBoards(dimension: DimensionId): AnnouncementBoardNet[] {
    const list: AnnouncementBoardNet[] = [];
    for (const board of this.boards.values()) {
      if (board.dimension !== dimension) continue;
      list.push({ id: board.id, version: board.version, image: board.image });
    }
    list.sort((a, b) => a.id.localeCompare(b.id));
    return list;
  }

  add(dimension: DimensionId, placement: AnnouncementPlacement): boolean {
    if (!isAnnouncementBoardId(placement.id) || !this.canPlace(dimension)) return false;
    const id = placement.id.toLowerCase();
    if (this.boards.has(id)) return false;
    this.boards.set(id, {
      id,
      dimension,
      x: placement.x,
      y: placement.y,
      z: placement.z,
      facing: placement.facing,
      version: 0,
      image: null,
      updatedAt: Date.now(),
    });
    this.reindex();
    this.scheduleSave(dimension);
    return true;
  }

  /**
   * Decode, re-encode, and store an image. The previous hash stays in place until this succeeds.
   * Image work stays on the HTTP request, not the simulation tick.
   */
  async publish(
    dimension: DimensionId,
    id: string,
    bytes: Buffer,
  ): Promise<{ ok: true; board: StoredAnnouncement } | { ok: false; status: number; message: string }> {
    const current = this.get(dimension, id);
    if (!current) return { ok: false, status: 404, message: 'Картина не найдена.' };
    const processed = processAnnouncementImage(bytes);
    if (!processed.ok) return processed;
    const extra = await this.extraBytes(processed.hash, processed.full, processed.display, processed.low);
    const used = await this.totalImageBytes();
    if (used + extra > ANNOUNCEMENT_MAX_STORAGE_BYTES) {
      return { ok: false, status: 507, message: 'Хранилище объявлений заполнено.' };
    }
    await this.writeImage(announcementImageFile(processed.hash, 'full')!, processed.full);
    if (processed.display) await this.writeImage(announcementImageFile(processed.hash, 'display')!, processed.display);
    if (processed.low) await this.writeImage(announcementImageFile(processed.hash, 'low')!, processed.low);
    const next: StoredAnnouncement & { dimension: DimensionId } = {
      ...current,
      dimension,
      version: current.version + 1,
      image: processed.hash,
      updatedAt: Date.now(),
    };
    this.boards.set(current.id, next);
    this.scheduleSave(dimension);
    await this.collectGarbage();
    return { ok: true, board: next };
  }

  async clearImage(dimension: DimensionId, id: string): Promise<StoredAnnouncement | undefined> {
    const current = this.get(dimension, id);
    if (!current || current.image === null) return current;
    const next: StoredAnnouncement & { dimension: DimensionId } = {
      ...current,
      dimension,
      version: current.version + 1,
      image: null,
      updatedAt: Date.now(),
    };
    this.boards.set(current.id, next);
    this.scheduleSave(dimension);
    await this.collectGarbage();
    return next;
  }

  /**
   * A broken occupancy cell or a broken supporting block.
   * Gameplay already cleared occupancy. A lost support clears the whole board here.
   * Garbage collection is queued off the simulation tick.
   */
  onWorldRemoval(
    dimension: DimensionId,
    world: VoxelWorld,
    x: number,
    y: number,
    z: number,
  ): Array<{ readonly id: string; readonly kind: 'break' | 'support' }> {
    const key = cellKey(dimension, x, y, z);
    const occupied = this.byCell.get(key);
    if (occupied) {
      this.forget(occupied);
      return [{ id: occupied, kind: 'break' }];
    }
    const supported = [...(this.bySupport.get(key) ?? [])];
    if (supported.length === 0) return [];
    for (const id of supported) {
      const board = this.boards.get(id);
      if (!board) continue;
      const anchor = world.getBlockState(board.x, board.y, board.z);
      if (anchor?.announcementBoardId === board.id) {
        clearAnnouncementOccupancy(world, board.x, board.y, board.z);
        continue;
      }
      for (const cell of announcementCells(board.x, board.y, board.z, board.facing)) {
        if (world.getBlock(cell.x, cell.y, cell.z, false) === BlockId.AnnouncementBoard) {
          world.setBlock(cell.x, cell.y, cell.z, BlockId.Air);
        }
      }
    }
    for (const id of supported) this.forget(id);
    return supported.map((id) => ({ id, kind: 'support' as const }));
  }

  async readImage(name: string): Promise<Buffer | undefined> {
    const file = this.resolveImageName(name);
    if (!file) return undefined;
    try {
      return await readFile(file);
    } catch {
      const fallback = this.fallbackName(name);
      if (!fallback) return undefined;
      const alt = this.resolveImageName(fallback);
      if (!alt) return undefined;
      try {
        return await readFile(alt);
      } catch {
        const full = this.fallbackName(fallback);
        if (!full) return undefined;
        const fullPath = this.resolveImageName(full);
        if (!fullPath) return undefined;
        try {
          return await readFile(fullPath);
        } catch {
          return undefined;
        }
      }
    }
  }

  async flush(): Promise<void> {
    await this.chain;
  }

  private gcQueued = false;

  private forget(id: string): void {
    const board = this.boards.get(id);
    if (!board) return;
    this.boards.delete(id);
    this.reindex();
    this.scheduleSave(board.dimension);
    this.queueGarbageCollection();
  }

  private queueGarbageCollection(): void {
    if (this.gcQueued) return;
    this.gcQueued = true;
    setImmediate(() => {
      this.gcQueued = false;
      void this.collectGarbage();
    });
  }

  private async readDimension(dimension: DimensionId, world: VoxelWorld): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(this.boardPath(dimension), 'utf8'));
    } catch {
      parsed = undefined;
    }
    const fromFile = new Map<string, StoredAnnouncement>();
    const list = parsed && typeof parsed === 'object' && Array.isArray((parsed as { boards?: unknown }).boards)
      ? (parsed as { boards: unknown[] }).boards
      : [];
    for (const entry of list) {
      const board = parseStored(entry);
      if (board) fromFile.set(board.id, board);
    }
    const anchors = new Map<string, StoredAnnouncement>();
    for (const [key, state] of world.blockStates) {
      if (state.boardU !== 0 || state.boardV !== 0) continue;
      if (!isAnnouncementBoardId(state.announcementBoardId)) continue;
      const parts = key.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) continue;
      const facing = state.facing ?? 'south';
      if (!FACINGS.has(facing)) continue;
      const id = state.announcementBoardId.toLowerCase();
      const saved = fromFile.get(id);
      anchors.set(id, saved && saved.x === x && saved.y === y && saved.z === z && saved.facing === facing
        ? saved
        : {
          id,
          x,
          y,
          z,
          facing,
          version: saved?.version ?? 0,
          image: saved?.image ?? null,
          updatedAt: saved?.updatedAt ?? Date.now(),
        });
    }
    let changed = anchors.size !== fromFile.size;
    for (const [id, board] of anchors) {
      const saved = fromFile.get(id);
      if (!saved || saved.image !== board.image || saved.version !== board.version) changed = true;
      this.boards.set(id, { ...board, dimension });
    }
    if (changed) this.scheduleSave(dimension);
  }

  private reindex(): void {
    this.byCell.clear();
    this.bySupport.clear();
    for (const board of this.boards.values()) {
      for (const cell of announcementCells(board.x, board.y, board.z, board.facing)) {
        this.byCell.set(cellKey(board.dimension, cell.x, cell.y, cell.z), board.id);
        const support = announcementSupportOf(cell.x, cell.y, cell.z, board.facing);
        const key = cellKey(board.dimension, support.x, support.y, support.z);
        let set = this.bySupport.get(key);
        if (!set) {
          set = new Set();
          this.bySupport.set(key, set);
        }
        set.add(board.id);
      }
    }
  }

  private scheduleSave(dimension: DimensionId): void {
    const boards = [...this.boards.values()]
      .filter((board) => board.dimension === dimension)
      .map(({ dimension: _dimension, ...board }) => board);
    const file = this.boardPath(dimension);
    const body = `${JSON.stringify({ version: 1, boards }, null, 2)}\n`;
    this.chain = this.chain.then(() => writeAtomic(file, body)).catch((error: unknown) => {
      this.log(`announcement save failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private boardPath(dimension: DimensionId): string {
    return dimension === 'nether'
      ? join(this.worldDir, 'nether', 'announcements', 'boards.json')
      : join(this.worldDir, 'announcements', 'boards.json');
  }

  private imageDir(): string {
    return join(this.worldDir, 'announcements', 'images');
  }

  private resolveImageName(name: string): string | undefined {
    if (!/^[a-f0-9]{64}(?:\.(?:display|low))?\.png$/.test(name)) return undefined;
    const root = resolve(this.imageDir());
    const file = resolve(root, name);
    if (file !== root && !file.startsWith(root + sep)) return undefined;
    return file;
  }

  private fallbackName(name: string): string | undefined {
    const display = name.match(/^([a-f0-9]{64})\.display\.png$/);
    if (display?.[1]) return `${display[1]}.png`;
    const low = name.match(/^([a-f0-9]{64})\.low\.png$/);
    if (low?.[1]) return `${low[1]}.display.png`;
    return undefined;
  }

  private async writeImage(name: string, bytes: Buffer): Promise<void> {
    const file = this.resolveImageName(name);
    if (!file) throw new Error('rejected image name');
    try {
      await stat(file);
      return;
    } catch {
      // new content
    }
    await writeAtomic(file, bytes);
  }

  private async extraBytes(hash: string, full: Buffer, display?: Buffer, low?: Buffer): Promise<number> {
    let extra = 0;
    extra += await this.missingSize(announcementImageFile(hash, 'full')!, full.length);
    if (display) extra += await this.missingSize(announcementImageFile(hash, 'display')!, display.length);
    if (low) extra += await this.missingSize(announcementImageFile(hash, 'low')!, low.length);
    return extra;
  }

  private async missingSize(name: string, size: number): Promise<number> {
    const file = this.resolveImageName(name);
    if (!file) return size;
    try {
      await stat(file);
      return 0;
    } catch {
      return size;
    }
  }

  private async totalImageBytes(): Promise<number> {
    let total = 0;
    let names: string[];
    try {
      names = await readdir(this.imageDir());
    } catch {
      return 0;
    }
    for (const name of names) {
      if (!/^[a-f0-9]{64}(?:\.(?:display|low))?\.png$/.test(name)) continue;
      try {
        const info = await stat(join(this.imageDir(), name));
        if (info.isFile()) total += info.size;
      } catch {
        // vanished between listing and stat
      }
    }
    return total;
  }

  private async collectGarbage(): Promise<void> {
    const used = new Set<string>();
    for (const board of this.boards.values()) {
      if (board.image && isAnnouncementImageHash(board.image)) used.add(board.image);
    }
    let names: string[];
    try {
      names = await readdir(this.imageDir());
    } catch {
      return;
    }
    for (const name of names) {
      const hash = name.slice(0, 64);
      if (!ANNOUNCEMENT_IMAGE_HASH.test(hash) || used.has(hash)) continue;
      const file = this.resolveImageName(name);
      if (!file) continue;
      await rm(file, { force: true });
    }
  }
}

function cellKey(dimension: DimensionId, x: number, y: number, z: number): string {
  return `${dimension}:${x},${y},${z}`;
}

function parseStored(raw: unknown): StoredAnnouncement | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  if (!isAnnouncementBoardId(typeof record.id === 'string' ? record.id : undefined)) return undefined;
  if (!Number.isInteger(record.x) || !Number.isInteger(record.y) || !Number.isInteger(record.z)) return undefined;
  if (typeof record.facing !== 'string' || !FACINGS.has(record.facing as HorizontalFacing)) return undefined;
  if (!Number.isInteger(record.version) || (record.version as number) < 0) return undefined;
  if (record.image !== null && !isAnnouncementImageHash(typeof record.image === 'string' ? record.image : undefined)) {
    return undefined;
  }
  return {
    id: (record.id as string).toLowerCase(),
    x: record.x as number,
    y: record.y as number,
    z: record.z as number,
    facing: record.facing as HorizontalFacing,
    version: record.version as number,
    image: record.image === null ? null : (record.image as string),
    updatedAt: Number.isFinite(record.updatedAt) ? (record.updatedAt as number) : Date.now(),
  };
}

async function writeAtomic(file: string, body: Buffer | string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, body);
  await rename(temp, file);
}

export function imageVariantFromName(name: string): AnnouncementImageVariant | undefined {
  if (/^[a-f0-9]{64}\.png$/.test(name)) return 'full';
  if (/^[a-f0-9]{64}\.display\.png$/.test(name)) return 'display';
  if (/^[a-f0-9]{64}\.low\.png$/.test(name)) return 'low';
  return undefined;
}
