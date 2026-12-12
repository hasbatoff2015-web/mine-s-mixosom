import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BlockId, type HorizontalFacing } from '../blocks';
import { CHUNK_SIZE, chunkKey, floorDiv } from '../core/constants';
import { visibleGeometryDistance } from './distanceFog';
import { TextureAtlas } from './TextureAtlas';
import { composeWorldLight, worldDaylightUniform } from './worldLighting';
import type { VoxelWorld } from '../world/World';
import {
  announcementCells,
  announcementCenter,
  announcementFrameSize,
} from '../world/announcementGeometry';
import {
  PAINTING_ART_Z0,
  PAINTING_ART_Z1,
  PAINTING_BACK_Z0,
  PAINTING_BACK_Z1,
  PAINTING_RAIL,
  PAINTING_RAIL_Z0,
  PAINTING_RAIL_Z1,
  PAINTING_WOOD_TINT,
  paintingPlaneCenterZ,
  paintingYaw,
} from '../world/painting';
import {
  ANNOUNCEMENT_FULL_TEXTURE_BUDGET,
  announcementImageFile,
  isAnnouncementBoardId,
  isAnnouncementImageHash,
  type AnnouncementBoardNet,
  type AnnouncementImageVariant,
} from '../../shared/announcementBoard';

interface BoardVisual {
  readonly id: string;
  readonly root: THREE.Group;
  readonly art: THREE.MeshBasicMaterial;
  readonly wood: THREE.MeshBasicMaterial;
  structure: string;
  imageKey: string;
  ticket: number;
  heldKey: string | undefined;
  x: number;
  y: number;
  z: number;
}

interface CachedTexture {
  texture: THREE.Texture;
  refs: number;
  lastUsed: number;
  bytes: number;
}

export interface AnnouncementBitmap {
  readonly width: number;
  readonly height: number;
  close?: () => void;
}

interface FoundBoard {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: HorizontalFacing;
  readonly distance: number;
}

const PAD = '#2a2622';
const MAX_PARALLEL = 2;
const MAX_TEXTURES = 24;
const TEXTURE_BYTE_BUDGET = 64 * 1024 * 1024;
const FULL_TEXTURE_BYTES = Math.ceil(2048 * 1536 * 4 * 4 / 3);
const DISPLAY_TEXTURE_BYTES = Math.ceil(1024 * 768 * 4 * 4 / 3);
const LOW_TEXTURE_BYTES = Math.ceil(512 * 384 * 4 * 4 / 3);

/**
 * One mesh per board. The picture is its own texture, never a tile of the block atlas.
 * Geometry and the wooden frame are shared. Image fetches stay off the render loop's hot path:
 * `sync` only queues work when the camera bucket, the blocks, or the catalog change.
 */
export class AnnouncementBoardRenderer {
  readonly group = new THREE.Group();
  private readonly visuals = new Map<string, BoardVisual>();
  private readonly catalog = new Map<string, AnnouncementBoardNet>();
  private readonly textures = new Map<string, CachedTexture>();
  private readonly loading = new Set<string>();
  private readonly waiters = new Map<string, Array<() => void>>();
  private readonly queue: Array<() => void> = [];
  private readonly aborts = new Set<AbortController>();
  private activeLoads = 0;
  private disposed = false;
  private bucket = '';
  private imageEpoch = 0;
  private origin = '';
  private viewX = 0;
  private viewY = 0;
  private viewZ = 0;
  private renderDistance = 4;
  private readonly backplate: THREE.BoxGeometry;
  private readonly artPlane: THREE.PlaneGeometry;
  private readonly railWide: THREE.BoxGeometry;
  private readonly railTall: THREE.BoxGeometry;
  private readonly frameGeometry: THREE.BufferGeometry;
  private readonly placeholder: THREE.Texture;
  private woodTexture: THREE.Texture | undefined;

  constructor(
    private readonly world: VoxelWorld,
    private readonly hasChunk: (key: string) => boolean,
    private readonly loadBitmap: (url: string, signal: AbortSignal) => Promise<AnnouncementBitmap | null> = loadAnnouncementBitmap,
  ) {
    this.group.name = 'announcement-boards';
    const frame = announcementFrameSize();
    const backDepth = PAINTING_BACK_Z1 - PAINTING_BACK_Z0;
    const railDepth = PAINTING_RAIL_Z1 - PAINTING_RAIL_Z0;
    const innerH = frame.height - PAINTING_RAIL * 2;
    this.backplate = new THREE.BoxGeometry(frame.width - 0.08, frame.height - 0.08, backDepth);
    this.artPlane = new THREE.PlaneGeometry(frame.artWidth, frame.artHeight);
    this.railWide = new THREE.BoxGeometry(frame.width, PAINTING_RAIL, railDepth);
    this.railTall = new THREE.BoxGeometry(PAINTING_RAIL, innerH, railDepth);
    this.frameGeometry = buildFrameGeometry(this.backplate, this.railWide, this.railTall);
    this.placeholder = placeholderTexture();
  }

  /** Wood frame plus the picture. Shared frame geometry, two draw calls. */
  framePieceCount(): number {
    const root = this.group.children[0];
    return root instanceof THREE.Group ? root.children.length : 0;
  }

  artUsesPlaceholder(id: string): boolean {
    return this.visuals.get(id)?.art.map === this.placeholder;
  }

  activeTextureCount(): number {
    let count = 0;
    for (const cached of this.textures.values()) if (cached.refs > 0) count += 1;
    return count;
  }

  textureBytes(): number {
    let total = 0;
    for (const cached of this.textures.values()) total += cached.bytes;
    return total;
  }

  setOrigin(origin: string): void {
    if (origin === this.origin) return;
    this.origin = origin.replace(/\/$/, '');
    this.imageEpoch += 1;
  }

  setViewpoint(x: number, y: number, z: number, renderDistance: number): void {
    this.viewX = x;
    this.viewY = y;
    this.viewZ = z;
    this.renderDistance = renderDistance;
  }

  replaceCatalog(boards: readonly AnnouncementBoardNet[]): void {
    this.catalog.clear();
    for (const board of boards) this.catalog.set(board.id, board);
    this.imageEpoch += 1;
  }

  upsertCatalog(board: AnnouncementBoardNet): void {
    this.catalog.set(board.id, board);
    this.imageEpoch += 1;
  }

  removeCatalog(id: string): void {
    if (!this.catalog.delete(id)) return;
    this.imageEpoch += 1;
  }

  /** Called from the frame update. Network and decode run only when the bucket changes. */
  sync(): void {
    const bucket = [
      Math.floor(this.viewX / 4),
      Math.floor(this.viewZ / 4),
      this.renderDistance,
      this.world.announcementVersion,
      this.imageEpoch,
    ].join('|');
    if (bucket !== this.bucket) {
      this.bucket = bucket;
      this.rebuild();
    }
    this.refreshWood();
  }

  dispose(): void {
    this.disposed = true;
    for (const abort of this.aborts) abort.abort();
    this.aborts.clear();
    this.queue.length = 0;
    this.waiters.clear();
    this.loading.clear();
    for (const id of [...this.visuals.keys()]) this.removeVisual(id);
    this.backplate.dispose();
    this.artPlane.dispose();
    this.railWide.dispose();
    this.railTall.dispose();
    this.frameGeometry.dispose();
    this.placeholder.dispose();
    this.woodTexture?.dispose();
    this.woodTexture = undefined;
    for (const cached of this.textures.values()) disposeTexture(cached.texture);
    this.textures.clear();
  }

  private rebuild(): void {
    const found = this.findBoards();
    found.sort((a, b) => a.distance - b.distance);
    const variants = this.chooseVariants(found);
    const wanted = new Set<string>();
    for (const board of found) {
      wanted.add(board.id);
      const variant = variants.get(board.id) ?? 'none';
      const record = this.catalog.get(board.id);
      const hash = record?.image && isAnnouncementImageHash(record.image) ? record.image : '';
      const structure = `${board.facing}|${board.x}|${board.y}|${board.z}`;
      const imageKey = `${hash}|${variant}|${record?.version ?? 0}`;
      const existing = this.visuals.get(board.id);
      if (existing && existing.structure === structure) {
        if (existing.imageKey !== imageKey) this.bindImage(existing, hash, variant);
        continue;
      }
      if (existing) this.removeVisual(board.id);
      const visual = this.createVisual(board, structure);
      this.visuals.set(board.id, visual);
      this.bindImage(visual, hash, variant);
    }
    for (const id of this.visuals.keys()) {
      if (!wanted.has(id)) this.removeVisual(id);
    }
  }

  private findBoards(): FoundBoard[] {
    const limit = visibleGeometryDistance(this.renderDistance) + 8;
    const limitSq = limit * limit;
    const seen = new Set<string>();
    const found: FoundBoard[] = [];
    for (const [key, state] of this.world.blockStates) {
      if (state.boardU !== 0 || state.boardV !== 0) continue;
      if (!isAnnouncementBoardId(state.announcementBoardId)) continue;
      const parts = key.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) continue;
      const id = state.announcementBoardId.toLowerCase();
      if (seen.has(id)) continue;
      if (this.world.getBlock(x, y, z, false) !== BlockId.AnnouncementBoard) continue;
      const facing = state.facing ?? 'south';
      const cells = announcementCells(x, y, z, facing);
      const loaded = cells.some((cell) => this.hasChunk(chunkKey(floorDiv(cell.x, CHUNK_SIZE), floorDiv(cell.z, CHUNK_SIZE))));
      if (!loaded) continue;
      const center = announcementCenter(x, y, z, facing);
      const dx = center.x - this.viewX;
      const dy = center.y - this.viewY;
      const dz = center.z - this.viewZ;
      const distanceSq = dx * dx + dy * dy + dz * dz;
      if (distanceSq > limitSq) continue;
      seen.add(id);
      found.push({ id, x, y, z, facing, distance: Math.sqrt(distanceSq) });
    }
    return found;
  }

  private createVisual(board: FoundBoard, structure: string): BoardVisual {
    const center = announcementCenter(board.x, board.y, board.z, board.facing);
    const root = new THREE.Group();
    root.position.set(center.x, center.y, center.z);
    root.rotation.y = paintingYaw(board.facing);
    root.frustumCulled = true;
    const wood = this.woodMaterial();
    const art = new THREE.MeshBasicMaterial({
      map: this.placeholder,
      color: 0xffffff,
      side: THREE.FrontSide,
      fog: false,
    });
    const frameMesh = new THREE.Mesh(this.frameGeometry, wood);
    frameMesh.frustumCulled = true;
    const picture = new THREE.Mesh(this.artPlane, art);
    picture.position.set(0, 0, paintingPlaneCenterZ(PAINTING_ART_Z0, PAINTING_ART_Z1));
    picture.frustumCulled = true;
    root.add(frameMesh, picture);
    this.group.add(root);
    return {
      id: board.id,
      root,
      art,
      wood,
      structure,
      imageKey: '',
      ticket: 0,
      heldKey: undefined,
      x: board.x,
      y: board.y,
      z: board.z,
    };
  }

  private chooseVariants(found: readonly FoundBoard[]): Map<string, AnnouncementImageVariant | 'none'> {
    const chosen = new Map<string, AnnouncementImageVariant | 'none'>();
    const lowOnly = this.renderDistance <= 3;
    let remaining = TEXTURE_BYTE_BUDGET;
    let fullLeft = ANNOUNCEMENT_FULL_TEXTURE_BUDGET;
    for (const board of found) {
      const options: Array<readonly [AnnouncementImageVariant, number]> = lowOnly
        ? [['low', LOW_TEXTURE_BYTES]]
        : [
          ['full', FULL_TEXTURE_BYTES],
          ['display', DISPLAY_TEXTURE_BYTES],
          ['low', LOW_TEXTURE_BYTES],
        ];
      let pick: AnnouncementImageVariant | 'none' = 'none';
      for (const [variant, bytes] of options) {
        if (variant === 'full' && fullLeft <= 0) continue;
        if (bytes <= remaining) {
          pick = variant;
          remaining -= bytes;
          break;
        }
      }
      if (pick === 'full') fullLeft -= 1;
      chosen.set(board.id, pick);
    }
    return chosen;
  }

  private bindImage(
    visual: BoardVisual,
    hash: string,
    variant: AnnouncementImageVariant | 'none',
  ): void {
    const imageKey = `${hash}|${variant}|${this.catalog.get(visual.id)?.version ?? 0}`;
    if (variant === 'none' || !hash || !this.origin) {
      visual.imageKey = variant === 'none' ? imageKey : '';
      visual.ticket += 1;
      this.releaseHeld(visual);
      visual.art.map = this.placeholder;
      visual.art.needsUpdate = true;
      return;
    }
    const cacheKey = `${hash}:${variant}`;
    visual.imageKey = imageKey;
    if (visual.heldKey === cacheKey) return;
    visual.ticket += 1;
    const ticket = visual.ticket;
    const cached = this.textures.get(cacheKey);
    if (cached) {
      this.hold(visual, cacheKey, cached);
      return;
    }
    const file = announcementImageFile(hash, variant);
    if (!file) return;
    const url = `${this.origin}/announcements/images/${file}`;
    this.enqueue(cacheKey, url, () => {
      if (this.disposed || visual.ticket !== ticket || this.visuals.get(visual.id) !== visual) return;
      const ready = this.textures.get(cacheKey);
      if (!ready) return;
      this.hold(visual, cacheKey, ready);
    });
  }

  private hold(visual: BoardVisual, cacheKey: string, cached: CachedTexture): void {
    this.releaseHeld(visual);
    cached.refs += 1;
    cached.lastUsed = performance.now();
    visual.heldKey = cacheKey;
    visual.art.map = cached.texture;
    visual.art.needsUpdate = true;
  }

  private releaseHeld(visual: BoardVisual): void {
    if (!visual.heldKey) return;
    const cached = this.textures.get(visual.heldKey);
    visual.heldKey = undefined;
    if (!cached) return;
    cached.refs = Math.max(0, cached.refs - 1);
    this.evict();
  }

  private enqueue(cacheKey: string, url: string, apply: () => void): void {
    if (this.disposed) return;
    if (this.textures.has(cacheKey)) {
      apply();
      return;
    }
    const waiting = this.waiters.get(cacheKey) ?? [];
    waiting.push(apply);
    this.waiters.set(cacheKey, waiting);
    if (this.loading.has(cacheKey)) return;
    this.loading.add(cacheKey);
    const abort = new AbortController();
    this.aborts.add(abort);
    this.queue.push(() => {
      this.activeLoads += 1;
      void this.fetchTexture(cacheKey, url, abort.signal).finally(() => {
        this.aborts.delete(abort);
        this.loading.delete(cacheKey);
        this.activeLoads -= 1;
        const pending = this.waiters.get(cacheKey) ?? [];
        this.waiters.delete(cacheKey);
        if (!this.disposed) {
          for (const notify of pending) notify();
        }
        this.pump();
      });
    });
    this.pump();
  }

  private pump(): void {
    while (this.activeLoads < MAX_PARALLEL && this.queue.length > 0) {
      const job = this.queue.shift();
      job?.();
    }
  }

  private async fetchTexture(cacheKey: string, url: string, signal: AbortSignal): Promise<void> {
    const bitmap = await this.loadBitmap(url, signal);
    if (!bitmap || this.disposed || signal.aborted) {
      bitmap?.close?.();
      return;
    }
    if (this.textures.has(cacheKey)) {
      bitmap.close?.();
      return;
    }
    const texture = new THREE.Texture(bitmap as unknown as TexImageSource);
    // ImageBitmap ignores UNPACK_FLIP_Y_WEBGL. The loader flips with
    // imageOrientation:'flipY', so this stays false and a canvas is not flipped twice.
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    const bytes = Math.max(1, Math.ceil(bitmap.width * bitmap.height * 4 * 4 / 3));
    this.textures.set(cacheKey, { texture, refs: 0, bytes, lastUsed: performance.now() });
    this.evict();
  }

  private evict(): void {
    const unused = (): Array<[string, CachedTexture]> => [...this.textures.entries()]
      .filter(([, cached]) => cached.refs === 0)
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    const overBudget = (): boolean => this.textures.size > MAX_TEXTURES || this.textureBytes() > TEXTURE_BYTE_BUDGET;
    let spare = unused();
    while (overBudget() && spare.length > 0) {
      const next = spare.shift();
      if (!next) break;
      const [key, cached] = next;
      if (cached.refs > 0 || !this.textures.has(key)) continue;
      this.textures.delete(key);
      disposeTexture(cached.texture);
    }
  }

  private refreshWood(): void {
    const daylight = worldDaylightUniform.value;
    for (const visual of this.visuals.values()) {
      const sky = this.world.readMeshSkyLight(visual.x, visual.y, visual.z);
      const block = this.world.readMeshBlockLight(visual.x, visual.y, visual.z);
      const [r, g, b] = composeWorldLight(sky, block, 0, 1, daylight);
      visual.wood.color.setRGB(
        r * PAINTING_WOOD_TINT[0],
        g * PAINTING_WOOD_TINT[1],
        b * PAINTING_WOOD_TINT[2],
      );
    }
  }

  private woodMaterial(): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      map: this.sharedWood(),
      side: THREE.FrontSide,
      fog: true,
    });
  }

  private sharedWood(): THREE.Texture {
    if (!this.woodTexture) {
      this.woodTexture = new THREE.Texture();
      this.woodTexture.colorSpace = THREE.SRGBColorSpace;
      this.woodTexture.magFilter = THREE.NearestFilter;
      this.woodTexture.minFilter = THREE.NearestFilter;
      this.woodTexture.generateMipmaps = false;
      if (typeof Image !== 'undefined') {
        const loader = new THREE.TextureLoader();
        const texture = this.woodTexture;
        loader.load(TextureAtlas.url('block/oak_planks'), (loaded) => {
          texture.image = loaded.image;
          texture.needsUpdate = true;
          loaded.dispose();
        });
      }
    }
    return this.woodTexture;
  }

  private removeVisual(id: string): void {
    const visual = this.visuals.get(id);
    if (!visual) return;
    visual.ticket += 1;
    this.releaseHeld(visual);
    this.group.remove(visual.root);
    visual.art.dispose();
    visual.wood.dispose();
    this.visuals.delete(id);
  }
}

function buildFrameGeometry(
  backplate: THREE.BufferGeometry,
  railWide: THREE.BufferGeometry,
  railTall: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const frame = announcementFrameSize();
  const railZ = paintingPlaneCenterZ(PAINTING_RAIL_Z0, PAINTING_RAIL_Z1);
  const railHalf = PAINTING_RAIL / 2;
  const parts = [
    placed(backplate, 0, 0, paintingPlaneCenterZ(PAINTING_BACK_Z0, PAINTING_BACK_Z1)),
    placed(railWide, 0, frame.height / 2 - railHalf, railZ),
    placed(railWide, 0, -(frame.height / 2 - railHalf), railZ),
    placed(railTall, -(frame.width / 2 - railHalf), 0, railZ),
    placed(railTall, frame.width / 2 - railHalf, 0, railZ),
  ];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('announcement frame geometry');
  return merged;
}

function placed(source: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  const copy = source.clone();
  copy.translate(x, y, z);
  return copy;
}

async function loadAnnouncementBitmap(url: string, signal: AbortSignal): Promise<AnnouncementBitmap | null> {
  if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, { cache: 'force-cache', signal });
      if (response.status >= 500) throw new Error(String(response.status));
      if (!response.ok) return null;
      const blob = await response.blob();
      // ImageBitmap ignores UNPACK_FLIP_Y_WEBGL. Flipping the bitmap puts the
      // file's top row at texture v=1, which is the top of the plane.
      return await createImageBitmap(blob, { imageOrientation: 'flipY' });
    } catch {
      if (signal.aborted) return null;
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
  return null;
}

function placeholderTexture(): THREE.Texture {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : undefined;
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  if (!canvas) return texture;
  canvas.width = 4;
  canvas.height = 3;
  const context = canvas.getContext('2d');
  if (!context) return texture;
  context.fillStyle = PAD;
  context.fillRect(0, 0, 4, 3);
  texture.image = canvas;
  texture.needsUpdate = true;
  return texture;
}

function disposeTexture(texture: THREE.Texture): void {
  const image = texture.image as { close?: () => void } | undefined;
  image?.close?.();
  texture.dispose();
}
