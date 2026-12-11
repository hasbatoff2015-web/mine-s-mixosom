import * as THREE from 'three';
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
  private activeLoads = 0;
  private generation = 0;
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
  private readonly placeholder: THREE.Texture;
  private woodTexture: THREE.Texture | undefined;

  constructor(
    private readonly world: VoxelWorld,
    private readonly hasChunk: (key: string) => boolean,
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
    this.placeholder = placeholderTexture();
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
    this.generation += 1;
    this.queue.length = 0;
    for (const id of [...this.visuals.keys()]) this.removeVisual(id);
    this.backplate.dispose();
    this.artPlane.dispose();
    this.railWide.dispose();
    this.railTall.dispose();
    this.placeholder.dispose();
    this.woodTexture?.dispose();
    this.woodTexture = undefined;
    for (const cached of this.textures.values()) disposeTexture(cached.texture);
    this.textures.clear();
  }

  private rebuild(): void {
    const generation = ++this.generation;
    this.queue.length = 0;
    const found = this.findBoards();
    found.sort((a, b) => a.distance - b.distance);
    const low = this.renderDistance <= 3;
    let fullLeft = ANNOUNCEMENT_FULL_TEXTURE_BUDGET;
    const wanted = new Set<string>();
    for (const board of found) {
      wanted.add(board.id);
      const variant: AnnouncementImageVariant = low ? 'low' : fullLeft > 0 ? 'full' : 'display';
      if (!low && fullLeft > 0) fullLeft -= 1;
      const record = this.catalog.get(board.id);
      const hash = record?.image && isAnnouncementImageHash(record.image) ? record.image : '';
      const structure = `${board.facing}|${board.x}|${board.y}|${board.z}`;
      const imageKey = `${hash}|${variant}|${record?.version ?? 0}`;
      const existing = this.visuals.get(board.id);
      if (existing && existing.structure === structure) {
        if (existing.imageKey !== imageKey) this.bindImage(existing, hash, variant, generation);
        continue;
      }
      if (existing) this.removeVisual(board.id);
      const visual = this.createVisual(board, structure);
      this.visuals.set(board.id, visual);
      this.bindImage(visual, hash, variant, generation);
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
    const frame = announcementFrameSize();
    const back = new THREE.Mesh(this.backplate, wood);
    back.position.set(0, 0, paintingPlaneCenterZ(PAINTING_BACK_Z0, PAINTING_BACK_Z1));
    const picture = new THREE.Mesh(this.artPlane, art);
    picture.position.set(0, 0, paintingPlaneCenterZ(PAINTING_ART_Z0, PAINTING_ART_Z1));
    const railZ = paintingPlaneCenterZ(PAINTING_RAIL_Z0, PAINTING_RAIL_Z1);
    const railHalf = PAINTING_RAIL / 2;
    const top = new THREE.Mesh(this.railWide, wood);
    top.position.set(0, frame.height / 2 - railHalf, railZ);
    const bottom = new THREE.Mesh(this.railWide, wood);
    bottom.position.set(0, -(frame.height / 2 - railHalf), railZ);
    const left = new THREE.Mesh(this.railTall, wood);
    left.position.set(-(frame.width / 2 - railHalf), 0, railZ);
    const right = new THREE.Mesh(this.railTall, wood);
    right.position.set(frame.width / 2 - railHalf, 0, railZ);
    for (const mesh of [back, picture, top, bottom, left, right]) {
      mesh.frustumCulled = true;
      root.add(mesh);
    }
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

  private bindImage(
    visual: BoardVisual,
    hash: string,
    variant: AnnouncementImageVariant,
    generation: number,
  ): void {
    const imageKey = `${hash}|${variant}`;
    visual.imageKey = `${imageKey}|${this.catalog.get(visual.id)?.version ?? 0}`;
    visual.ticket += 1;
    const ticket = visual.ticket;
    this.releaseHeld(visual);
    if (!hash || !this.origin) {
      visual.art.map = this.placeholder;
      visual.art.needsUpdate = true;
      return;
    }
    const file = announcementImageFile(hash, variant);
    if (!file) return;
    const url = `${this.origin}/announcements/images/${file}`;
    const cacheKey = `${hash}:${variant}`;
    const cached = this.textures.get(cacheKey);
    if (cached) {
      this.hold(visual, cacheKey, cached);
      return;
    }
    this.enqueue(cacheKey, url, () => {
      if (generation !== this.generation || visual.ticket !== ticket) return;
      const ready = this.textures.get(cacheKey);
      if (!ready || this.visuals.get(visual.id) !== visual) return;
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
    if (this.textures.has(cacheKey)) {
      apply();
      return;
    }
    const waiting = this.waiters.get(cacheKey) ?? [];
    waiting.push(apply);
    this.waiters.set(cacheKey, waiting);
    if (this.loading.has(cacheKey)) return;
    this.loading.add(cacheKey);
    this.queue.push(() => {
      this.activeLoads += 1;
      void this.fetchTexture(cacheKey, url).catch(() => undefined).finally(() => {
        this.loading.delete(cacheKey);
        this.activeLoads -= 1;
        const pending = this.waiters.get(cacheKey) ?? [];
        this.waiters.delete(cacheKey);
        for (const notify of pending) notify();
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

  private async fetchTexture(cacheKey: string, url: string): Promise<void> {
    if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return;
    const response = await fetch(url, { cache: 'force-cache' });
    if (!response.ok) return;
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    if (this.textures.has(cacheKey)) {
      bitmap.close?.();
      return;
    }
    const texture = new THREE.Texture(bitmap);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    this.textures.set(cacheKey, { texture, refs: 0, lastUsed: performance.now() });
    this.evict();
  }

  private evict(): void {
    if (this.textures.size <= MAX_TEXTURES) return;
    const unused = [...this.textures.entries()]
      .filter(([, cached]) => cached.refs === 0)
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    while (this.textures.size > MAX_TEXTURES && unused.length > 0) {
      const next = unused.shift();
      if (!next) break;
      const [key, cached] = next;
      if (cached.refs > 0) continue;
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
