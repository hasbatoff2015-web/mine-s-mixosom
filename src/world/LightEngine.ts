import {
  BLOCKS,
  BlockId,
  bindUnknownBlockLight,
  getBlockDefinition,
  isKnownBlockId,
  normalizeStorableBlockId,
  type BlockDefinition,
} from '../blocks';
import { CHUNK_SIZE, LATERAL_SKY_RADIUS, WORLD_HEIGHT, chunkKey, floorDiv, positiveMod } from '../core/constants';
import { Chunk, sectionsReadingY } from './Chunk';
import type { VoxelWorld } from './World';

const COLUMNS = CHUNK_SIZE * CHUNK_SIZE;
const VOLUME = COLUMNS * WORLD_HEIGHT;
const SLOT_SHIFT = Math.ceil(Math.log2(VOLUME));
const SLOT_SIZE = 2 ** SLOT_SHIFT;
const SLOT_MASK = SLOT_SIZE - 1;
const SNAPSHOT_PAGE_SIZE = 4096;
const SNAPSHOT_PAGE_SHIFT = Math.round(Math.log2(SNAPSHOT_PAGE_SIZE));
const SNAPSHOT_PAGE_MASK = SNAPSHOT_PAGE_SIZE - 1;
const RETAINED_FLAG_BUFFERS = 16;
const DX = [1, -1, 0, 0, 0, 0] as const;
const DZ = [0, 0, 0, 0, 1, -1] as const;
const HORIZONTAL = [0, 1, 4, 5] as const;
export const MAX_LIGHT_COLUMNS_PER_SLICE = 256;
export const MAX_LIGHT_NODES_PER_SLICE = 4096;

export interface LightRegion {
  readonly minX: number; readonly minY: number; readonly minZ: number;
  readonly maxX: number; readonly maxY: number; readonly maxZ: number;
}
export const LIGHT_FLOOD_REGION = 'region';
export const LIGHT_FLOOD_ADD_EMITTER = 'add-emitter';
export type LightJobOrigin = 'fluid' | 'edit' | 'other';
export interface PendingLightJob {
  region: LightRegion;
  sky: boolean;
  block: boolean;
  origin: LightJobOrigin;
}
export interface LightFrameStats {
  jobsActive: number; jobsPending: number; columns: number; nodes: number;
  ms: number; maxSlice: number; dirtyLightChunks: number;
}
export const lightEngineStats = { skyRecomputes: 0, blockPropagations: 0 };
/** Region floods restarted while one was already running. A healthy edit queue stays near zero. */
export const lightSchedulerStats = { restarts: 0 };
export const lightFrameStats: LightFrameStats = {
  jobsActive: 0, jobsPending: 0, columns: 0, nodes: 0, ms: 0, maxSlice: 0, dirtyLightChunks: 0,
};

export function skyOcclusionClass(definition: BlockDefinition | undefined): 'block' | 'attenuate' | 'pass' {
  if (!definition || definition.id === BlockId.Air) return 'pass';
  if (definition.occludesFaces) return 'block';
  if (definition.liquid || (definition.renderLayer === 'cutout' && definition.renderShape === 'cube')) return 'attenuate';
  return 'pass';
}
export function skyAttenuation(definition: BlockDefinition): number {
  const kind = skyOcclusionClass(definition);
  return kind === 'block' ? 16 : kind === 'attenuate' ? 1 : 0;
}
const FILTER = new Uint8Array(65536);
const EMISSION = new Uint8Array(65536);
const OCCLUDES = new Uint8Array(65536);
for (const definition of BLOCKS) {
  FILTER[definition.id] = skyAttenuation(definition);
  EMISSION[definition.id] = definition.emission ?? 0;
  OCCLUDES[definition.id] = Number(definition.occludesFaces);
}

/** Opaque cube lighting for IDs this build has not registered. Does not change stored voxels. */
export function adoptUnknownBlockLight(id: number): void {
  const numeric = normalizeStorableBlockId(id);
  if (numeric === undefined || numeric < 1 || isKnownBlockId(numeric)) return;
  FILTER[numeric] = 16;
  OCCLUDES[numeric] = 1;
  EMISSION[numeric] = 0;
}

bindUnknownBlockLight(adoptUnknownBlockLight);

export type LightingInvalidation = 'none' | 'addEmitter' | 'region';
export function lightingInvalidation(previous: BlockId, next: BlockId): LightingInvalidation {
  if (FILTER[previous] !== FILTER[next] || OCCLUDES[previous] !== OCCLUDES[next]) return 'region';
  if (EMISSION[next]! > EMISSION[previous]!) return 'addEmitter';
  if (EMISSION[next]! < EMISSION[previous]!) return 'region';
  return 'none';
}

type LightPages = Array<Uint8Array | undefined>;
interface Snapshot { sky?: LightPages; block?: LightPages; initial: boolean }
interface Entry {
  readonly chunk: Chunk;
  readonly slot: number;
  readonly queued: Uint32Array;
  readonly neighbors: Array<Entry | undefined>;
  snapshot?: Snapshot;
}
type Phase = 'sky-clear' | 'sky-seed' | 'sky-flood' | 'block-clear' | 'block-seed' | 'block-flood' | 'done';
interface LightState {
  readonly world: VoxelWorld;
  owner: string;
  phase: Phase;
  channel: 'sky' | 'block';
  cursor: number;
  block: boolean;
  region?: LightRegion;
  initial?: Chunk;
  job?: PendingLightJob;
  targets: Chunk[];
  entries: Entry[];
  readonly entryMap: Map<Chunk, Entry>;
  readonly flagPool: Uint32Array[];
  readonly skyNeighbors: Uint32Array;
  queue: Uint32Array;
  head: number;
  size: number;
  readonly touched: Map<Chunk, Snapshot>;
  emitters: Array<readonly [number, number, number]>;
  emitterCursor: number;
  /**
   * Blocks changed after the active region or add-emitter flood started.
   * The flood keeps reading these ids so its commit matches one block view.
   * Sparse: one entry per edited cell, not a second chunk buffer.
   */
  blockView?: Map<Chunk, Map<number, number>>;
  emissionView?: Map<Chunk, Map<number, number>>;
  snapshotBytes: number;
  peakSnapshotBytes: number;
  peakFlagsBytes: number;
  peakQueueBytes: number;
}
const states = new WeakMap<VoxelWorld, LightState>();
let lastState: LightState | undefined;
/** Session teardown must also release the legacy diagnostic reference to the last world. */
export function disposeWorldLighting(world: VoxelWorld): void {
  if (lastState === states.get(world)) lastState = undefined;
  states.delete(world);
}
function stateFor(world: VoxelWorld): LightState {
  let state = states.get(world);
  if (!state) {
    state = {
      world, owner: '', phase: 'done', channel: 'block', cursor: 0, block: false,
      targets: [], entries: [], entryMap: new Map(), flagPool: [], skyNeighbors: new Uint32Array(4), queue: new Uint32Array(32768),
      head: 0, size: 0, touched: new Map(), emitters: [], emitterCursor: 0,
      snapshotBytes: 0, peakSnapshotBytes: 0, peakFlagsBytes: 0, peakQueueBytes: 32768 * 4,
    };
    states.set(world, state);
  }
  lastState = state;
  return state;
}
function entryFor(state: LightState, chunk: Chunk): Entry {
  let entry = state.entryMap.get(chunk);
  if (entry) return entry;
  const slot = state.entries.length;
  const queued = state.flagPool[slot] ?? (state.flagPool[slot] = new Uint32Array(Math.ceil(VOLUME / 32)));
  state.peakFlagsBytes = Math.max(state.peakFlagsBytes, state.flagPool.length * queued.byteLength);
  queued.fill(0);
  entry = { chunk, slot, queued, neighbors: [] };
  state.entries.push(entry);
  state.entryMap.set(chunk, entry);
  return entry;
}
function loadedChunk(world: VoxelWorld, x: number, z: number): Chunk | undefined {
  return world.chunks.get(chunkKey(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
}
/** Block id the active flood is allowed to see. Empty view means the live world. */
function viewedBlock(state: LightState | undefined, chunk: Chunk, index: number): number {
  const view = state?.blockView;
  if (view === undefined) return chunk.blocks[index]!;
  const pinned = view.get(chunk)?.get(index);
  return pinned !== undefined ? pinned : chunk.blocks[index]!;
}
function clearBlockView(state: LightState): void {
  state.blockView = undefined;
  state.emissionView = undefined;
}
/**
 * Pin the pre-edit block while a region or add-emitter flood is already running.
 * Later edits of the same cell keep the first pin (the id at flood start).
 * The in-progress flood commits that one view. A later job reads the live world.
 */
export function noteLightingBlockOverride(
  world: VoxelWorld,
  x: number,
  y: number,
  z: number,
  blockId: number,
  emission?: number,
): void {
  const state = states.get(world);
  if (!state || (state.owner !== LIGHT_FLOOD_REGION && state.owner !== LIGHT_FLOOD_ADD_EMITTER)) return;
  const chunk = loadedChunk(world, x, z);
  if (!chunk) return;
  const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
  const view = state.blockView ?? (state.blockView = new Map());
  let page = view.get(chunk);
  if (!page) {
    page = new Map();
    view.set(chunk, page);
  }
  if (!page.has(index)) page.set(index, blockId);
  if (emission === undefined) return;
  const emissions = state.emissionView ?? (state.emissionView = new Map());
  let levels = emissions.get(chunk);
  if (!levels) {
    levels = new Map();
    emissions.set(chunk, levels);
  }
  if (!levels.has(index)) levels.set(index, emission);
}
export function lightingBlockOverrideCount(world: VoxelWorld): number {
  const view = states.get(world)?.blockView;
  if (!view) return 0;
  let count = 0;
  for (const page of view.values()) count += page.size;
  return count;
}
/** The region job whose working arrays are mid-flood, if any. */
export function activeRegionLightJob(world: VoxelWorld): PendingLightJob | undefined {
  const state = states.get(world);
  if (!state || state.owner !== LIGHT_FLOOD_REGION) return undefined;
  return state.job;
}
// A materialized sky page has no implicit 15s. Check once per column
// instead of reconstructing every byte on snapshot and comparison.
function storedSkyPage(chunk: Chunk, page: number): boolean {
  const end = (page + 1) * SNAPSHOT_PAGE_SIZE / COLUMNS;
  for (const height of chunk.skyStoredHeights) {
    if ((height || chunk.occupancyTop + 1) < end) return false;
  }
  return true;
}
function touch(state: LightState, entry: Entry, index: number, channel: 'sky' | 'block'): void {
  const chunk = entry.chunk;
  let snapshot = entry.snapshot ?? state.touched.get(chunk);
  if (!snapshot) {
    snapshot = { initial: !chunk.lightingReady };
    state.touched.set(chunk, snapshot);
  }
  entry.snapshot = snapshot;
  if (!snapshot.initial) {
    const pages = snapshot[channel] ?? (snapshot[channel] = []);
    const page = Math.floor(index / SNAPSHOT_PAGE_SIZE);
    if (!pages[page]) {
      // First mutation of this page freezes the committed logical light. Mesh
      // reads that copy until the job commits; the working arrays may be partial.
      const values = channel === 'sky' ? chunk.skyLight : chunk.blockLight;
      pages[page] = values.slice(page * SNAPSHOT_PAGE_SIZE, (page + 1) * SNAPSHOT_PAGE_SIZE);
      if (channel === 'sky' && !storedSkyPage(chunk, page)) {
        const before = pages[page]!;
        for (let offset = 0; offset < before.length; offset += 1) before[offset] = chunk.skyLightAtIndex(page * SNAPSHOT_PAGE_SIZE + offset);
      }
      state.snapshotBytes += pages[page]!.byteLength;
      state.peakSnapshotBytes = Math.max(state.peakSnapshotBytes, state.snapshotBytes);
    }
  }
  chunk.lightPending = true;
}
function write(state: LightState, entry: Entry, index: number, value: number, channel: 'sky' | 'block'): void {
  const values = channel === 'sky' ? entry.chunk.skyLight : entry.chunk.blockLight;
  const previous = channel === 'sky' ? entry.chunk.skyLightAtIndex(index) : values[index];
  if (previous !== value) touch(state, entry, index, channel);
  if (values[index] === value) return;
  values[index] = value;
  if (channel === 'sky' && value > 0 && entry.chunk.lightSpans) {
    // Lateral spill can only lower this bound until the next direct pass.
    const { darkBelow: bottom, clearAbove } = entry.chunk.lightSpans;
    const column = index % COLUMNS;
    if (clearAbove[column] === 1) clearAbove[column] = 2;
    bottom[column] = Math.min(bottom[column]!, Math.floor(index / COLUMNS));
  }
  if (channel === 'block' && value > 0) entry.chunk.blockLightTop = Math.max(entry.chunk.blockLightTop, Math.floor(index / COLUMNS));
}
function changedBorders(pages: LightPages | undefined, chunk: Chunk, sky: boolean): number {
  if (!pages) return -1;
  let mask = -1;
  for (let page = 0; page < pages.length; page += 1) {
    const before = pages[page];
    if (!before) continue;
    const implicit = sky && !storedSkyPage(chunk, page);
    const bytes = sky ? chunk.skyLight : chunk.blockLight;
    const start = page * SNAPSHOT_PAGE_SIZE;
    // Flooding often restores a whole page to exactly its original values.
    const original = new Uint32Array(before.buffer, before.byteOffset, before.length / 4);
    const current = new Uint32Array(bytes.buffer, bytes.byteOffset + start, original.length);
    for (let offset = 0; offset < before.length; offset += 1) {
      if (!implicit && !(offset & 3) && original[offset >>> 2] === current[offset >>> 2]) {
        offset += 3;
        continue;
      }
      const i = start + offset;
      if (before[offset] === (implicit ? chunk.skyLightAtIndex(i) : bytes[i])) continue;
      if (mask < 0) mask = 0;
      const x = i % CHUNK_SIZE;
      const z = Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE;
      const sections = sectionsReadingY(Math.floor(i / COLUMNS));
      chunk.changedLightSections |= sections;
      const east = x === CHUNK_SIZE - 1;
      const south = z === CHUNK_SIZE - 1;
      let borders = (east ? 1 : x === 0 ? 2 : 0) | (south ? 4 : z === 0 ? 8 : 0);
      if ((east || x === 0) && (south || z === 0)) borders |= south ? (east ? 16 : 32) : (east ? 64 : 128);
      mask |= borders;
      while (borders) {
        const bit = 31 - Math.clz32(borders);
        chunk.borderLightSections[bit] = chunk.borderLightSections[bit]! | sections;
        borders ^= 1 << bit;
      }
    }
  }
  return mask;
}
export function consumeLightTouched(world?: VoxelWorld): Chunk[] {
  const state = world ? stateFor(world) : lastState;
  if (!state) return [];
  const result: Chunk[] = [];
  for (const [chunk, snapshot] of state.touched) {
    chunk.changedLightSections = snapshot.initial ? 0xffff : 0;
    chunk.borderLightSections.fill(chunk.changedLightSections);
    const sky = changedBorders(snapshot.sky, chunk, true);
    const block = changedBorders(snapshot.block, chunk, false);
    if (!snapshot.initial && sky < 0 && block < 0) continue;
    chunk.changedLightBorders = snapshot.initial ? 255 : Math.max(0, sky) | Math.max(0, block);
    result.push(chunk);
  }
  state.touched.clear();
  state.snapshotBytes = 0;
  for (const entry of state.entries) entry.snapshot = undefined;
  if (!state.owner) {
    state.entries = [];
    state.entryMap.clear();
    state.targets = [];
    state.initial = undefined;
    state.job = undefined;
    state.region = undefined;
    state.flagPool.length = Math.min(RETAINED_FLAG_BUFFERS, state.flagPool.length);
    if (state.queue.length > 32768) state.queue = new Uint32Array(32768);
  }
  return result;
}
export function peekLightTouched(world?: VoxelWorld): ReadonlySet<Chunk> {
  return new Set((world ? stateFor(world) : lastState)?.touched.keys());
}
export function resetLightEngineStats(): void {
  lightEngineStats.skyRecomputes = 0;
  lightEngineStats.blockPropagations = 0;
}
export function resetLightSchedulerStats(): void {
  lightSchedulerStats.restarts = 0;
}
export function resetLightFrameStats(): void {
  for (const key of Object.keys(lightFrameStats) as Array<keyof LightFrameStats>) lightFrameStats[key] = 0;
}
function recordSlice(started: number): void {
  const elapsed = performance.now() - started;
  lightFrameStats.ms += elapsed;
  lightFrameStats.maxSlice = Math.max(lightFrameStats.maxSlice, elapsed);
}
function clearQueue(state: LightState): void {
  state.head = 0;
  state.size = 0;
  for (const entry of state.entries) entry.queued.fill(0);
}
function push(state: LightState, entry: Entry, index: number): void {
  const word = index >>> 5;
  const bit = 1 << (index & 31);
  if (entry.queued[word]! & bit) return;
  // One pending entry per voxel. Capacity is bounded by loaded job voxels;
  // unlike the old append-only 8192 cap, exhaustion never discards light.
  if (state.size === state.queue.length) {
    const next = new Uint32Array(Math.min(state.queue.length * 2, state.entries.length * VOLUME));
    for (let i = 0; i < state.size; i += 1) next[i] = state.queue[(state.head + i) % state.queue.length]!;
    state.queue = next;
    state.peakQueueBytes = Math.max(state.peakQueueBytes, next.byteLength);
    state.head = 0;
  }
  state.queue[(state.head + state.size) % state.queue.length] = entry.slot * SLOT_SIZE + index;
  state.size += 1;
  entry.queued[word] = entry.queued[word]! | bit;
}
function neighbor(state: LightState, entry: Entry, index: number, dir: number): number {
  const x = index % CHUNK_SIZE;
  const z = Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE;
  const y = Math.floor(index / COLUMNS);
  if (dir === 2) return y + 1 < WORLD_HEIGHT ? entry.slot * SLOT_SIZE + index + COLUMNS : -1;
  if (dir === 3) return y > 0 ? entry.slot * SLOT_SIZE + index - COLUMNS : -1;
  if (dir === 0 && x < CHUNK_SIZE - 1) return entry.slot * SLOT_SIZE + index + 1;
  if (dir === 1 && x > 0) return entry.slot * SLOT_SIZE + index - 1;
  if (dir === 4 && z < CHUNK_SIZE - 1) return entry.slot * SLOT_SIZE + index + CHUNK_SIZE;
  if (dir === 5 && z > 0) return entry.slot * SLOT_SIZE + index - CHUNK_SIZE;
  let other = entry.neighbors[dir];
  if (!other) {
    const chunk = state.world.chunks.get(chunkKey(entry.chunk.x + DX[dir]!, entry.chunk.z + DZ[dir]!));
    if (!chunk) return -1;
    other = entryFor(state, chunk);
    entry.neighbors[dir] = other;
  }
  const offset = dir === 0 ? -(CHUNK_SIZE - 1) : dir === 1 ? CHUNK_SIZE - 1
    : dir === 4 ? -(CHUNK_SIZE - 1) * CHUNK_SIZE : (CHUNK_SIZE - 1) * CHUNK_SIZE;
  return other.slot * SLOT_SIZE + index + offset;
}
function inside(state: LightState, entry: Entry, index: number, sky: boolean): boolean {
  const region = state.region;
  if (!region) return true;
  const x = entry.chunk.x * CHUNK_SIZE + index % CHUNK_SIZE;
  const z = entry.chunk.z * CHUNK_SIZE + Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE;
  const y = Math.floor(index / COLUMNS);
  return x >= region.minX && x <= region.maxX && z >= region.minZ && z <= region.maxZ
    && (sky || (y >= region.minY && y <= region.maxY));
}
const NEIGHBOR_STEP = [1, -1, COLUMNS, -COLUMNS, CHUNK_SIZE, -CHUNK_SIZE];
function floodNode(state: LightState): void {
  const packed = state.queue[state.head]!;
  state.head = (state.head + 1) % state.queue.length;
  state.size -= 1;
  const entry = state.entries[packed >>> SLOT_SHIFT]!;
  const index = packed & SLOT_MASK;
  entry.queued[index >>> 5] = entry.queued[index >>> 5]! & ~(1 << (index & 31));
  const sky = state.channel === 'sky';
  const level = sky ? entry.chunk.skyLightAtIndex(index) : entry.chunk.blockLight[index]!;
  if (level <= 1) return;
  const x = index % CHUNK_SIZE;
  const z = Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE;
  const interior = x > 0 && x < CHUNK_SIZE - 1 && z > 0 && z < CHUNK_SIZE - 1
    && index >= COLUMNS && index < VOLUME - COLUMNS;
  for (let dir = 0; dir < 6; dir += 1) {
    const cell = interior ? packed + NEIGHBOR_STEP[dir]! : neighbor(state, entry, index, dir);
    if (cell < 0) continue;
    const target = state.entries[cell >>> SLOT_SHIFT]!;
    const at = cell & SLOT_MASK;
    if (sky && !target.chunk.skyReady && !state.region) continue;
    // Every edge loses at least one unit, even through transparent air.
    const value = sky ? target.chunk.skyLightAtIndex(at) : target.chunk.blockLight[at]!;
    if (level - 1 <= value || !inside(state, target, at, sky)) continue;
    const id = viewedBlock(state, target.chunk, at);
    if (sky ? FILTER[id] === 16 : OCCLUDES[id] && !EMISSION[id]) continue;
    const next = level - 1 - (sky ? FILTER[id]! : 0);
    if (sky && next < 15 - LATERAL_SKY_RADIUS) continue;
    if (next <= value) continue;
    write(state, target, at, next, state.channel);
    push(state, target, at);
  }
}
function emissionAt(state: LightState, entry: Entry, index: number): number {
  const id = viewedBlock(state, entry.chunk, index);
  if (id !== BlockId.Furnace) return EMISSION[id]!;
  const pinned = state.emissionView?.get(entry.chunk)?.get(index);
  if (pinned !== undefined) return pinned;
  return state.world.blockEmissionAt(entry.chunk.x * CHUNK_SIZE + index % CHUNK_SIZE, Math.floor(index / COLUMNS),
    entry.chunk.z * CHUNK_SIZE + Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE);
}
function indexColumns(chunk: Chunk): void {
  chunk.lightSpans = {
    darkBelow: new Uint16Array(COLUMNS),
    clearAbove: new Uint8Array(COLUMNS),
    noSourceFrom: new Uint16Array(COLUMNS).fill(WORLD_HEIGHT),
  };
}
function fillColumn(chunk: Chunk, x: number, z: number, state?: LightState): void {
  let sky = 15;
  let filterHeight = 0;
  const entry = state ? entryFor(state, chunk) : undefined;
  const column = z * CHUNK_SIZE + x;
  const storedEnd = (chunk.skyStoredHeights[column] || chunk.occupancyTop + 1) * COLUMNS;
  const spans = chunk.lightSpans;
  const top = chunk.scanMaxY() + 1;
  const savedFloor = spans?.darkBelow[column] ?? 0;
  // Above the highest filter every stored voxel already has direct level
  // 15. A write to this column, growth or a pinned flood forbids reuse.
  const start = spans?.clearAbove[column] && chunk.skyStoredHeights[column] === top && !state?.blockView
    ? chunk.skyFilterHeights[column]!
    : top;
  // Clean direct columns have no lateral values to erase. Still seed
  // them below, since a changed neighbor may now need their light.
  if (spans?.clearAbove[column] === 1 && chunk.skyStoredHeights[column] === top && !state?.blockView) return;
  let floor = 0;
  for (let index = (start - 1) * COLUMNS + column; index >= 0; index -= COLUMNS) {
    // Direct light cannot recover below an opaque cell. Clear any old
    // lateral spill, including implicit sky above a previous stored extent.
    if (sky === 0) {
      if (index < savedFloor * COLUMNS && index < storedEnd) break;
      if (state && entry) {
        if (index >= storedEnd || chunk.skyLight[index]) write(state, entry, index, 0, 'sky');
      } else chunk.skyLight[index] = 0;
      continue;
    }
    const attenuation = FILTER[viewedBlock(state, chunk, index)]!;
    if (attenuation > 0 && filterHeight === 0) filterHeight = Math.floor(index / COLUMNS) + 1;
    if (attenuation === 16) sky = 0;
    if (sky <= attenuation) floor = Math.floor(index / COLUMNS) + (sky === 0 ? 1 : 0);
    if (state && entry) write(state, entry, index, sky, 'sky');
    else chunk.skyLight[index] = sky;
    sky = Math.max(0, sky - attenuation);
  }
  if (spans) {
    spans.darkBelow[column] = floor;
    spans.clearAbove[column] = state?.blockView ? 0 : 1;
  }
  chunk.skyFilterHeights[z * CHUNK_SIZE + x] = filterHeight;
  chunk.skyStoredHeights[z * CHUNK_SIZE + x] = chunk.scanMaxY() + 1;
}
export function fillColumnSky(chunk: Chunk, x: number, z: number): void { fillColumn(chunk, x, z); }
export function continueSkyFill(chunk: Chunk, deadline?: number): boolean {
  if (chunk.skyReady) return true;
  let columns = 0;
  while (chunk.skyFillCursor < COLUMNS) {
    if (deadline !== undefined && columns > 0 && (columns >= MAX_LIGHT_COLUMNS_PER_SLICE
      || (columns % 4 === 0 && performance.now() >= deadline))) return false;
    fillColumn(chunk, chunk.skyFillCursor % CHUNK_SIZE, Math.floor(chunk.skyFillCursor / CHUNK_SIZE));
    chunk.skyFillCursor += 1;
    columns += 1;
    lightFrameStats.columns += 1;
  }
  chunk.skyReady = true;
  chunk.skyLateralReady = false;
  lightEngineStats.skyRecomputes += 1;
  return true;
}
function acceptsSky(chunk: Chunk, at: number, level: number): boolean {
  const other = chunk.skyLightAtIndex(at);
  return level > other && level - FILTER[chunk.blocks[at]!]! > other;
}
function seedSkyColumn(state: LightState, entry: Entry, column: number): void {
  const chunk = entry.chunk;
  let maxY = chunk.skyFilterHeights[column]!;
  let boundary = false;
  let low = chunk.lightSpans?.darkBelow[column] ?? 0;
  // Interior columns only enqueue outgoing seeds. The queue is a
  // bitset, so finding one receiving neighbour suffices. External donors
  // and pinned block views need the ordered boundary pass below.
  const x = column % CHUNK_SIZE;
  const z = Math.floor(column / CHUNK_SIZE);
  const r = state.region;
  if (chunk.lightSpans && !state.blockView && chunk.skyReady &&
      x > 0 && x < CHUNK_SIZE - 1 && z > 0 && z < CHUNK_SIZE - 1) {
    const wx = chunk.x * CHUNK_SIZE + x;
    const wz = chunk.z * CHUNK_SIZE + z;
    if (!r || (wx - 1 >= r.minX && wx + 1 <= r.maxX && wz - 1 >= r.minZ && wz + 1 <= r.maxZ)) {
      const tops = chunk.skyFilterHeights;
      const end = Math.max(maxY, tops[column - 1]!, tops[column + 1]!,
        tops[column - CHUNK_SIZE]!, tops[column + CHUNK_SIZE]!);
      for (let at = low * COLUMNS + column; at < end * COLUMNS; at += COLUMNS) {
        const level = chunk.skyLightAtIndex(at) - 1;
        if (level <= 0 || FILTER[chunk.blocks[at]!] === 16) continue;
        if (acceptsSky(chunk, at + 1, level) || acceptsSky(chunk, at - 1, level)
          || acceptsSky(chunk, at + CHUNK_SIZE, level) || acceptsSky(chunk, at - CHUNK_SIZE, level)) {
          push(state, entry, at);
        }
      }
      return;
    }
  }
  // Sky membership only depends on X/Z. Resolve each horizontal neighbor
  // once per column and preserve direction order throughout this sweep.
  const neighbors = state.skyNeighbors;
  let count = 0;
  let externalMask = 0;
  for (const dir of HORIZONTAL) {
    const packed = neighbor(state, entry, column, dir);
    if (packed < 0) continue;
    const other = state.entries[packed >>> SLOT_SHIFT]!;
    const at = packed & SLOT_MASK;
    maxY = Math.max(maxY, other.chunk.skyFilterHeights[at]!);
    const external = state.region ? !inside(state, other, at, true) : other.chunk !== chunk;
    boundary ||= external;
    if (!other.chunk.skyReady && (!state.region || external)) continue;
    if (external) {
      externalMask |= 1 << count;
      low = Math.min(low, other.chunk.lightSpans?.darkBelow[at] ?? 0);
    }
    neighbors[count++] = packed;
  }
  // Below low neither this column nor any exterior donor has light.
  for (let index = low * COLUMNS + column; index < Math.min(WORLD_HEIGHT, maxY) * COLUMNS; index += COLUMNS) {
    let value = chunk.skyLightAtIndex(index);
    if (value <= 1 && !boundary) continue;
    const filter = FILTER[viewedBlock(state, chunk, index)]!;
    if (filter === 16) continue;
    for (let i = 0; i < count; i++) {
      const packed = neighbors[i]! + index - column;
      const other = state.entries[packed >>> SLOT_SHIFT]!;
      const at = packed & SLOT_MASK;
      const adjacent = other.chunk.skyLightAtIndex(at);
      const incoming = adjacent - 1 - filter;
      if ((externalMask & (1 << i)) && incoming > value && incoming >= 15 - LATERAL_SKY_RADIUS) {
        write(state, entry, index, incoming, 'sky');
        value = incoming;
        push(state, entry, index);
      }
      if (value - 1 > adjacent && value - 1 - FILTER[viewedBlock(state, other.chunk, at)]! > adjacent) {
        push(state, entry, index);
      }
    }
  }
}
function seedBlockColumn(state: LightState, entry: Entry, column: number): void {
  const minY = Math.max(0, Math.ceil(state.region?.minY ?? 0));
  let lightTop = entry.chunk.blockLightTop;
  // All four donors of an interior column have the same high water mark.
  const xLocal = column % CHUNK_SIZE;
  const zLocal = Math.floor(column / CHUNK_SIZE);
  if (entry.chunk.lightSpans && minY > lightTop + 1 &&
      xLocal > 0 && xLocal < CHUNK_SIZE - 1 && zLocal > 0 && zLocal < CHUNK_SIZE - 1) return;
  for (const dir of HORIZONTAL) {
    const packed = neighbor(state, entry, column, dir);
    if (packed >= 0) lightTop = Math.max(lightTop, state.entries[packed >>> SLOT_SHIFT]!.chunk.blockLightTop);
  }
  // Block clear has already planted every emitter. Neither a source nor
  // an incoming neighbor can exist above the high water mark plus one.
  if (entry.chunk.lightSpans && minY > lightTop + 1) return;
  const top = Math.max(entry.chunk.scanMaxY(), lightTop);
  const maxY = Math.min(top, entry.chunk.lightSpans ? lightTop + 1 : top, Math.floor(state.region?.maxY ?? WORLD_HEIGHT - 1));
  const x = entry.chunk.x * CHUNK_SIZE + column % CHUNK_SIZE;
  const z = entry.chunk.z * CHUNK_SIZE + Math.floor(column / CHUNK_SIZE);
  const minX = state.region?.minX ?? entry.chunk.x * CHUNK_SIZE;
  const maxX = state.region?.maxX ?? (entry.chunk.x + 1) * CHUNK_SIZE - 1;
  const minZ = state.region?.minZ ?? entry.chunk.z * CHUNK_SIZE;
  const maxZ = state.region?.maxZ ?? (entry.chunk.z + 1) * CHUNK_SIZE - 1;
  for (let y = minY; y <= maxY; y += 1) {
    const index = y * COLUMNS + column;
    const id = viewedBlock(state, entry.chunk, index);
    if ((EMISSION[id] || id === BlockId.Furnace) && entry.chunk.blockLight[index]! > 0) push(state, entry, index);
    if (OCCLUDES[id] && !EMISSION[id]) continue;
    if (x !== minX && x !== maxX && z !== minZ && z !== maxZ && y !== minY && y !== maxY) continue;
    for (let dir = 0; dir < 6; dir += 1) {
      if (dir === 0 ? x !== maxX : dir === 1 ? x !== minX : dir === 2 ? y !== maxY
        : dir === 3 ? y !== minY : dir === 4 ? z !== maxZ : z !== minZ) continue;
      const packed = neighbor(state, entry, index, dir);
      if (packed < 0) continue;
      const other = state.entries[packed >>> SLOT_SHIFT]!;
      const at = packed & SLOT_MASK;
      // Invalidated import chunks still contain old arrays until their own clear stage.
      if (state.initial && !other.chunk.blockLightReady) continue;
      const external = state.region ? !inside(state, other, at, false) : other.chunk !== entry.chunk;
      if (!external) continue;
      const incoming = other.chunk.blockLight[at]! - 1;
      if (incoming <= entry.chunk.blockLight[index]!) continue;
      write(state, entry, index, incoming, 'block');
      push(state, entry, index);
    }
  }
}
function regionTargets(world: VoxelWorld, r: LightRegion): Chunk[] {
  const x0 = floorDiv(r.minX, CHUNK_SIZE), x1 = floorDiv(r.maxX, CHUNK_SIZE);
  const z0 = floorDiv(r.minZ, CHUNK_SIZE), z1 = floorDiv(r.maxZ, CHUNK_SIZE);
  const targets: Chunk[] = [];
  // Local edits are independent of the number of explored chunks. Fall
  // back for sparse, very large imports and preserve client slice order.
  if (world.indexLightColumns && (x1 - x0 + 1) * (z1 - z0 + 1) <= world.chunks.size
    && Number.isSafeInteger(x1) && Number.isSafeInteger(z1)) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const chunk = world.chunks.get(chunkKey(x, z));
        if (chunk) targets.push(chunk);
      }
    }
  } else {
    for (const chunk of world.chunks.values()) {
      if (chunk.x >= x0 && chunk.x <= x1 && chunk.z >= z0 && chunk.z <= z1) targets.push(chunk);
    }
  }
  return targets;
}
function startWork(state: LightState, owner: string, sky: boolean, block: boolean, initial?: Chunk, job?: PendingLightJob): void {
  clearQueue(state);
  state.emitters = [];
  state.emitterCursor = 0;
  state.entries = [];
  state.entryMap.clear();
  state.owner = owner;
  state.initial = initial;
  state.job = job;
  state.region = job?.region;
  state.targets = initial ? [initial] : regionTargets(state.world, state.region!);
  state.phase = sky ? (initial ? 'sky-seed' : 'sky-clear') : 'block-clear';
  state.channel = sky ? 'sky' : 'block';
  state.block = block;
  state.cursor = 0;
}
function finishWork(state: LightState): void {
  for (const chunk of state.touched.keys()) chunk.lightPending = false;
  for (const chunk of state.targets) chunk.lightPending = false;
  state.owner = '';
  state.phase = 'done';
  state.emitters = [];
  state.emitterCursor = 0;
  clearBlockView(state);
}
function advancePhase(state: LightState): void {
  state.cursor = 0;
  switch (state.phase) {
    case 'sky-clear': state.phase = 'sky-seed'; lightEngineStats.skyRecomputes += 1; break;
    case 'sky-seed': state.phase = 'sky-flood'; break;
    case 'sky-flood':
      if (state.initial) state.initial.skyLateralReady = true;
      state.phase = state.block ? 'block-clear' : 'done';
      state.channel = 'block';
      break;
    case 'block-clear': state.phase = 'block-seed'; break;
    case 'block-seed': state.phase = 'block-flood'; break;
    case 'block-flood':
      if (state.initial) state.initial.blockLightReady = true;
      lightEngineStats.blockPropagations += 1;
      state.phase = 'done';
      break;
  }
}
function continueWork(state: LightState, deadline?: number): boolean {
  let columns = 0;
  let nodes = 0;
  while (state.emitterCursor < state.emitters.length) {
    if (deadline !== undefined && (nodes >= MAX_LIGHT_NODES_PER_SLICE
      || (nodes > 0 && nodes % 32 === 0 && performance.now() >= deadline))) return false;
    const [x, y, z] = state.emitters[state.emitterCursor++]!;
    nodes += 1;
    lightFrameStats.nodes += 1;
    if (y < 0 || y >= WORLD_HEIGHT) continue;
    const chunk = loadedChunk(state.world, x, z);
    if (!chunk) continue;
    const entry = entryFor(state, chunk);
    const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
    const value = emissionAt(state, entry, index);
    if (value <= 0) continue;
    write(state, entry, index, value, 'block');
    push(state, entry, index);
  }
  while (state.phase !== 'done') {
    const flood = state.phase === 'sky-flood' || state.phase === 'block-flood';
    if (flood) {
      while (state.size > 0) {
        if (deadline !== undefined && (nodes >= MAX_LIGHT_NODES_PER_SLICE
          || (nodes > 0 && nodes % 32 === 0 && performance.now() >= deadline))) return false;
        floodNode(state);
        nodes += 1;
        lightFrameStats.nodes += 1;
      }
    } else {
      let active: Entry | undefined;
      while (state.cursor < state.targets.length * COLUMNS) {
        if (deadline !== undefined && (columns >= MAX_LIGHT_COLUMNS_PER_SLICE
          || (columns > 0 && columns % 4 === 0 && performance.now() >= deadline))) return false;
        const chunk = state.targets[Math.floor(state.cursor / COLUMNS)]!;
        const column = state.cursor % COLUMNS;
        state.cursor += 1;
        columns += 1;
        if (active?.chunk !== chunk) active = entryFor(state, chunk);
        const entry = active;
        if (!inside(state, entry, column, true)) continue;
        lightFrameStats.columns += 1;
        if (state.world.indexLightColumns && !chunk.lightSpans) indexColumns(chunk);
        if (state.phase === 'sky-clear') fillColumn(chunk, column % CHUNK_SIZE, Math.floor(column / CHUNK_SIZE), state);
        else if (state.phase === 'sky-seed') seedSkyColumn(state, entry, column);
        else if (state.phase === 'block-clear') {
          const minY = Math.max(0, Math.ceil(state.region?.minY ?? 0));
          const maxY = Math.min(Math.max(chunk.scanMaxY(), chunk.blockLightTop), Math.floor(state.region?.maxY ?? WORLD_HEIGHT - 1));
          const bounds = chunk.lightSpans?.noSourceFrom;
          const cached = bounds && !state.blockView && !state.emissionView;
          if (!cached || minY < bounds[column]! || minY <= chunk.blockLightTop) {
            let from = minY;
            for (let y = minY; y <= maxY; y += 1) {
              const index = y * COLUMNS + column;
              const level = emissionAt(state, entry, index);
              // A furnace can ignite without replacing its voxel.
              if (level || chunk.blocks[index] === BlockId.Furnace) from = y + 1;
              write(state, entry, index, level, 'block');
            }
            if (cached && maxY >= chunk.scanMaxY()) bounds[column] = from;
          }
          if (state.initial) state.initial.blockScanCursor = state.cursor;
        } else seedBlockColumn(state, entry, column);
      }
    }
    advancePhase(state);
    if (deadline !== undefined && (columns + nodes > 0) && performance.now() >= deadline && (state.phase as Phase) !== 'done') return false;
  }
  finishWork(state);
  return true;
}
export function lightingFloodOwner(world?: VoxelWorld): string { return (world ? stateFor(world) : lastState)?.owner ?? ''; }
export function abandonLightingFloodIfOrphaned(keepOwner: (key: string) => boolean, world?: VoxelWorld): boolean {
  const state = world ? stateFor(world) : lastState;
  if (!state || !state.owner || state.owner === LIGHT_FLOOD_REGION || state.owner === LIGHT_FLOOD_ADD_EMITTER || keepOwner(state.owner)) return false;
  clearQueue(state);
  finishWork(state);
  return true;
}
export function resetRegionLightFlood(world?: VoxelWorld): void {
  const state = world ? stateFor(world) : lastState;
  if (!state || state.owner !== LIGHT_FLOOD_REGION) return;
  clearQueue(state);
  state.owner = '';
}
export function resetIncompleteBlockLighting(chunk: Chunk): void {
  if (!chunk.blockLightReady) chunk.blockScanCursor = 0;
}
/** Imports invalidate cursors, not individual voxels; queued emission work must survive a restart. */
export function restartLightingAfterImport(world: VoxelWorld): Array<readonly [number, number, number]> {
  const state = states.get(world);
  if (!state?.owner) return [];
  const emitters = state.emitters;
  if (state.initial) {
    state.initial.skyReady = false;
    state.initial.skyLateralReady = false;
    state.initial.blockLightReady = false;
    state.initial.skyFillCursor = 0;
    state.initial.blockScanCursor = 0;
  }
  clearQueue(state);
  finishWork(state);
  return emitters;
}
export function processChunkLighting(world: VoxelWorld, chunk: Chunk, deadline?: number): boolean {
  if (chunk.lightingReady) return true;
  const started = performance.now();
  const state = stateFor(world);
  const owner = chunkKey(chunk.x, chunk.z);
  lightFrameStats.jobsActive += 1;
  if (state.owner && state.owner !== owner) return false;
  // Build darkBelow during the first direct fill too. Otherwise the
  // initial seed pass visits every layer down to bedrock.
  if (world.indexLightColumns && !chunk.lightSpans) indexColumns(chunk);
  if (!continueSkyFill(chunk, deadline)) { recordSlice(started); return false; }
  if (state.owner !== owner) startWork(state, owner, !chunk.skyLateralReady, !chunk.blockLightReady, chunk);
  const done = continueWork(state, deadline);
  recordSlice(started);
  return done;
}
export function recomputeChunkSky(world: VoxelWorld, chunk: Chunk): void {
  const state = stateFor(world);
  chunk.skyReady = false;
  chunk.skyLateralReady = false;
  chunk.skyFillCursor = 0;
  continueSkyFill(chunk);
  startWork(state, chunkKey(chunk.x, chunk.z), true, false, chunk);
  continueWork(state);
}
export function ensureChunkSky(world: VoxelWorld, chunk: Chunk): void {
  if (!chunk.skyReady || !chunk.skyLateralReady) recomputeChunkSky(world, chunk);
}
export function seedChunkBlockLight(world: VoxelWorld, chunk: Chunk): void {
  chunk.blockLightReady = false;
  chunk.blockScanCursor = 0;
  const state = stateFor(world);
  startWork(state, chunkKey(chunk.x, chunk.z), false, true, chunk);
  continueWork(state);
}
export function ensureChunkBlockLight(world: VoxelWorld, chunk: Chunk): void {
  if (!chunk.blockLightReady) seedChunkBlockLight(world, chunk);
}
export function relightRegion(world: VoxelWorld, region: LightRegion, sky = true, block = true, deadline?: number, job?: PendingLightJob): boolean {
  const started = performance.now();
  const state = stateFor(world);
  if (state.owner !== LIGHT_FLOOD_REGION || !job || state.job !== job) {
    if (state.owner === LIGHT_FLOOD_REGION) lightSchedulerStats.restarts += 1;
    startWork(state, LIGHT_FLOOD_REGION, sky, block, undefined, job ?? { region, sky, block, origin: 'other' });
    if (!sky && !block) state.phase = 'done';
  }
  const done = continueWork(state, deadline);
  recordSlice(started);
  return done;
}
export function relightAround(world: VoxelWorld, x: number, y: number, z: number, radius = 14, sky = true): void {
  relightRegion(world, { minX: x - radius, minY: y - radius, minZ: z - radius, maxX: x + radius, maxY: y + radius, maxZ: z + radius }, sky);
}
export function recomputeSkyColumnAt(world: VoxelWorld, x: number, z: number): void {
  relightRegion(world, { minX: x - LATERAL_SKY_RADIUS, maxX: x + LATERAL_SKY_RADIUS, minZ: z - LATERAL_SKY_RADIUS,
    maxZ: z + LATERAL_SKY_RADIUS, minY: 0, maxY: WORLD_HEIGHT - 1 }, true, false);
}
export function addBlockLightEmitters(world: VoxelWorld, emitters: ReadonlyArray<readonly [number, number, number]>, deadline?: number): boolean {
  const started = performance.now();
  lightFrameStats.jobsActive += 1;
  const state = stateFor(world);
  if (state.owner !== LIGHT_FLOOD_ADD_EMITTER) {
    clearQueue(state);
    state.entries = [];
    state.entryMap.clear();
    state.targets = [];
    state.region = undefined;
    state.job = undefined;
    state.initial = undefined;
    clearBlockView(state);
    state.owner = LIGHT_FLOOD_ADD_EMITTER;
    state.phase = 'block-flood';
    state.channel = 'block';
    // Copy: the caller may clear its queue. Sources that arrive later are a new batch.
    state.emitters = emitters.slice();
    state.emitterCursor = 0;
  }
  const done = continueWork(state, deadline);
  recordSlice(started);
  return done;
}
export function continuePendingLight(world: VoxelWorld, job: PendingLightJob, deadline?: number): boolean {
  lightFrameStats.jobsActive += 1;
  return relightRegion(world, job.region, job.sky, job.block, deadline, job);
}
/** True only when this chunk has lazy snapshot pages the mesher must prefer. */
export function chunkNeedsCommittedMeshLight(world: VoxelWorld, chunk: Chunk): boolean {
  return committedPages(world, chunk, 'sky') !== undefined || committedPages(world, chunk, 'block') !== undefined;
}

function committedPages(world: VoxelWorld, chunk: Chunk, channel: 'sky' | 'block'): LightPages | undefined {
  if (!chunk.lightPending || !chunk.lightingReady) return undefined;
  const snapshot = states.get(world)?.touched.get(chunk);
  if (!snapshot || snapshot.initial) return undefined;
  return snapshot[channel];
}

/** Last committed channel byte, or undefined when this page has not been copied yet. Zero is a real level. */
function committedLightAt(world: VoxelWorld, chunk: Chunk, index: number, channel: 'sky' | 'block'): number | undefined {
  const pages = committedPages(world, chunk, channel);
  const page = pages?.[index >>> SNAPSHOT_PAGE_SHIFT];
  return page ? page[index & SNAPSHOT_PAGE_MASK] : undefined;
}

export interface MeshLightSample {
  skyAt(index: number): number;
  blockAt(index: number): number;
}

/**
 * Per-chunk light reader for one mesh build.
 * Idle chunks stay on the live arrays. A chunk inside an uncommitted flood
 * reads lazy snapshot pages, then the live array for pages the job has not touched.
 * Initial unlit floods (`snapshot.initial`) are not a committed view.
 */
export function bindMeshLightSample(world: VoxelWorld, chunk: Chunk): MeshLightSample {
  const skyPages = committedPages(world, chunk, 'sky');
  const blockPages = committedPages(world, chunk, 'block');
  return {
    skyAt: skyPages
      ? (index) => skyPages[index >>> SNAPSHOT_PAGE_SHIFT]?.[index & SNAPSHOT_PAGE_MASK] ?? chunk.skyLightAtIndex(index)
      : (index) => chunk.skyLightAtIndex(index),
    blockAt: blockPages
      ? (index) => blockPages[index >>> SNAPSHOT_PAGE_SHIFT]?.[index & SNAPSHOT_PAGE_MASK] ?? chunk.blockLight[index]!
      : (index) => chunk.blockLight[index]!,
  };
}

/** Mesh/visual sky. Unchanged pages and settled chunks match `skyLightAtIndex`. */
export function readMeshSkyLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0) return 0;
  if (y >= WORLD_HEIGHT) return 15;
  const chunk = loadedChunk(world, x, z);
  if (!chunk) return 0;
  const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
  return committedLightAt(world, chunk, index, 'sky') ?? chunk.skyLightAtIndex(index);
}

/** Mesh/visual block light. Simulation `getBlockLight` still sees the working flood. */
export function readMeshBlockLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0 || y >= WORLD_HEIGHT) return 0;
  const chunk = loadedChunk(world, x, z);
  if (!chunk) return 0;
  const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
  return committedLightAt(world, chunk, index, 'block') ?? chunk.blockLight[index]!;
}

function visualSkyLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0) return 0;
  if (y >= WORLD_HEIGHT) return 15;
  const chunk = loadedChunk(world, x, z);
  if (chunk) {
    const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
    const stable = committedLightAt(world, chunk, index, 'sky');
    if (stable !== undefined) return stable;
  }
  return getSkyLight(world, x, y, z);
}

function visualBlockLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0 || y >= WORLD_HEIGHT) return 0;
  const chunk = loadedChunk(world, x, z);
  if (chunk) {
    const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
    const stable = committedLightAt(world, chunk, index, 'block');
    if (stable !== undefined) return stable;
  }
  return getBlockLight(world, x, y, z);
}

export function getSkyLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0) return 0;
  if (y >= WORLD_HEIGHT) return 15;
  const chunk = loadedChunk(world, x, z);
  if (!chunk) return 0;
  if (y > chunk.occupancyTop) return 15;
  if (!world.deferredLighting && !chunk.skyReady && !lightingFloodOwner(world)) ensureChunkSky(world, chunk);
  return chunk.skyLightAtIndex(Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE)));
}
export function getBlockLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0 || y >= WORLD_HEIGHT) return 0;
  const chunk = loadedChunk(world, x, z);
  if (!chunk) return 0;
  if (!world.deferredLighting && !chunk.blockLightReady && !lightingFloodOwner(world)) ensureChunkBlockLight(world, chunk);
  return chunk.blockLight[Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE))]!;
}
/** Direct exposure for gameplay, distinct from the stored direct + lateral field. */
export function getDirectSkyLight(world: VoxelWorld, x: number, y: number, z: number): number {
  if (y < 0) return 0;
  if (y >= WORLD_HEIGHT) return 15;
  const chunk = loadedChunk(world, x, z);
  if (!chunk) return 0;
  let sky = 15;
  const column = positiveMod(z, CHUNK_SIZE) * CHUNK_SIZE + positiveMod(x, CHUNK_SIZE);
  for (let cy = chunk.scanMaxY(); cy >= y; cy -= 1) {
    const attenuation = FILTER[chunk.blocks[cy * COLUMNS + column]!]!;
    if (attenuation === 16) return 0;
    if (cy === y) return sky;
    sky = Math.max(0, sky - attenuation);
    if (sky === 0) return 0;
  }
  return sky;
}
export function combinedLight(world: VoxelWorld, x: number, y: number, z: number, daylight = 1): number {
  return Math.max(getSkyLight(world, x, y, z) * Math.max(0, Math.min(1, daylight)), getBlockLight(world, x, y, z));
}

/** On-demand CPU/DEV accounting only; excludes JS object overhead and GPU allocations. */
export function lightingMemoryUsage(world: VoxelWorld): {
  flagsBytes: number; queueBytes: number; snapshotBytes: number; snapshotPages: number; entries: number;
  peakSnapshotBytes: number; peakFlagsBytes: number; peakQueueBytes: number;
} {
  const state = states.get(world);
  const snapshotBytes = state?.snapshotBytes ?? 0;
  return { flagsBytes: state?.flagPool.reduce((sum, flags) => sum + flags.byteLength, 0) ?? 0,
    queueBytes: state?.queue.byteLength ?? 0, snapshotBytes, snapshotPages: snapshotBytes / SNAPSHOT_PAGE_SIZE,
    entries: state?.entries.length ?? 0, peakSnapshotBytes: state?.peakSnapshotBytes ?? 0,
    peakFlagsBytes: state?.peakFlagsBytes ?? 0, peakQueueBytes: state?.peakQueueBytes ?? 0 };
}
export function sampleVoxelLightLevels(world: VoxelWorld, x: number, y: number, z: number): { sky: number; block: number } {
  let sky = visualSkyLight(world, x, y, z);
  let block = visualBlockLight(world, x, y, z);
  if (sky || block || !getBlockDefinition(world.getBlock(x, y, z, false)).occludesFaces) return { sky, block };
  for (let dir = 0; dir < 6; dir += 1) {
    const ny = y + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
    sky = Math.max(sky, visualSkyLight(world, x + DX[dir]!, ny, z + DZ[dir]!));
    block = Math.max(block, visualBlockLight(world, x + DX[dir]!, ny, z + DZ[dir]!));
  }
  return { sky, block };
}
