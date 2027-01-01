import {decorOf} from '../blocks/decor';
import { Vec3, type Vec3Like } from '../math/vec3';
import {
  BlockId,
  getBlockDefinition,
  isPressurePlateBlock,
  isTntBlock,
  tntTextureKey,
  type BlockAttachment,
  type BlockRenderState,
  type HorizontalFacing,
} from '../blocks';
import { blockKey, lerp } from '../core/constants';
import { pointOnPressurePlate } from './pressurePlates';
import { attachmentNormal } from '../world/blockGeometry';
import type { VoxelWorld } from '../world/World';
import {
  getTntProfile,
  tntFallDistance,
  tntMaxFall,
} from '../world/tnt';
import { moveVoxelBody } from '../entities/voxelPhysics';
import { HeadlessEntityHost, type EntityHost, type EntityVisual } from '../entities/EntityHost';
import type {
  RedstoneExplosionEvent,
  RedstoneSourceKind,
  RedstoneSourceSnapshot,
  RedstoneUpdateStats,
  SerializedPrimedTnt,
  SerializedRedstoneState,
} from './types';

const NEIGHBOURS = Object.freeze([
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
] as const);

export { PRIMED_TNT_TEXTURE_KEY } from '../blocks/tnt';

interface MutableSourceState {
  readonly kind: RedstoneSourceKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  active: boolean;
  remainingSeconds: number;
  attachment: BlockAttachment;
  facing: HorizontalFacing;
}

export interface RedstoneSystemOptions {
  /** Optional entity host for primed-TNT visuals. Server omits this (headless). */
  readonly host?: EntityHost;
  readonly maxSources?: number;
  readonly maxPrimedTnt?: number;
  readonly maxPropagationStepsPerUpdate?: number;
  readonly maxQueuedUpdates?: number;
  readonly buttonPulseSeconds?: number;
  readonly tntFuseSeconds?: number;
  readonly onTntPrimed?: (entity: Readonly<PrimedTnt>) => void;
  readonly onExplosion?: (event: RedstoneExplosionEvent) => void;
  readonly onSourceChanged?: (x: number, y: number, z: number) => void;
}

export class PrimedTnt {
  readonly position: Vec3;
  readonly previousPosition: Vec3;
  readonly velocity: Vec3;
  fuseSeconds: number;
  readonly totalFuseSeconds: number;
  readonly visual?: EntityVisual;
  readonly blockId: BlockId;
  /** Present only for primed TNT that came from a placed block. Minecart cargo must not set these. */
  readonly launchOriginY?: number;
  readonly maxFallBlocks?: number;

  constructor(
    readonly id: string,
    position: Vec3Like,
    fuseSeconds: number,
    visual?: EntityVisual,
    velocity?: Vec3Like,
    blockId: BlockId = BlockId.Tnt,
    launch?: { readonly originY: number; readonly maxFallBlocks: number },
  ) {
    this.position = new Vec3(position.x, position.y, position.z);
    this.previousPosition = this.position.clone();
    this.velocity = velocity
      ? new Vec3(velocity.x, velocity.y, velocity.z)
      : new Vec3(0, 4, 0);
    this.fuseSeconds = fuseSeconds;
    this.totalFuseSeconds = fuseSeconds;
    this.visual = visual;
    this.blockId = isTntBlock(blockId) ? blockId : BlockId.Tnt;
    this.launchOriginY = launch?.originY;
    this.maxFallBlocks = launch?.maxFallBlocks;
  }
}

/**
 * Small, bounded redstone simulation. Call `notifyBlockChanged` after placing or
 * removing redstone content; propagation then discovers connected dust lazily.
 */
export class RedstoneSystem {
  private readonly sources = new Map<string, MutableSourceState>();
  private readonly wirePower = new Map<string, number>();
  private readonly primedById = new Map<string, PrimedTnt>();
  private readonly dirtyQueue: string[] = [];
  private readonly dirtySet = new Set<string>();
  private readonly explosionEvents: RedstoneExplosionEvent[] = [];
  private readonly maxSources: number;
  private readonly maxPrimedTnt: number;
  private readonly maxPropagationStepsPerUpdate: number;
  private readonly maxQueuedUpdates: number;
  private readonly defaultButtonPulseSeconds: number;
  private readonly defaultTntFuseSeconds: number;
  private dirtyHead = 0;
  private tntIdCounter = 0;
  private disposed = false;
  private readonly host: EntityHost;

  constructor(
    private readonly world: VoxelWorld,
    private readonly options: RedstoneSystemOptions = {},
  ) {
    this.host = options.host ?? new HeadlessEntityHost();
    this.maxSources = Math.max(1, Math.floor(options.maxSources ?? 2_048));
    this.maxPrimedTnt = Math.max(1, Math.floor(options.maxPrimedTnt ?? 64));
    this.maxPropagationStepsPerUpdate = Math.max(
      1,
      Math.floor(options.maxPropagationStepsPerUpdate ?? 512),
    );
    this.maxQueuedUpdates = Math.max(
      this.maxPropagationStepsPerUpdate,
      Math.floor(options.maxQueuedUpdates ?? 8_192),
    );
    this.defaultButtonPulseSeconds = Math.max(0.05, options.buttonPulseSeconds ?? 1);
    this.defaultTntFuseSeconds = Math.max(0.05, options.tntFuseSeconds ?? 4);
  }

  get sourceCount(): number {
    return this.sources.size;
  }

  get primedTntCount(): number {
    return this.primedById.size;
  }

  get pendingPropagation(): number {
    return this.dirtySet.size;
  }

  get primedTnt(): readonly PrimedTnt[] {
    return [...this.primedById.values()];
  }

  syncNetworkPrimed(
    entries: ReadonlyArray<{
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly z: number;
      readonly vx: number;
      readonly vy: number;
      readonly vz: number;
      readonly fuse: number;
      readonly blockId?: number;
    }>,
    options?: { readonly snapVisual?: boolean },
  ): void {
    const seen = new Set<string>();
    const snapVisual = options?.snapVisual !== false;
    for (const entry of entries) {
      seen.add(entry.id);
      const existing = this.primedById.get(entry.id);
      if (existing) {
        existing.previousPosition.copy(existing.position);
        existing.position.set(entry.x, entry.y, entry.z);
        existing.velocity.set(entry.vx, entry.vy, entry.vz);
        existing.fuseSeconds = Math.max(0.05, entry.fuse);
        if (snapVisual && existing.visual) {
          this.host.setPosition(existing.visual, existing.position.x, existing.position.y + 0.49, existing.position.z);
        }
        continue;
      }
      this.createPrimedTnt(
        entry.id,
        new Vec3(entry.x, entry.y, entry.z),
        Math.max(0.05, entry.fuse),
        [entry.vx, entry.vy, entry.vz],
        entry.blockId,
      );
    }
    for (const [id, entity] of this.primedById) {
      if (seen.has(id)) continue;
      if (entity.visual) this.host.detach(entity.visual);
      this.primedById.delete(id);
    }
  }

  /** Registers/reconciles a changed coordinate and its six neighbours. */
  notifyBlockChanged(x: number, y: number, z: number): void {
    this.notifyBlocksChanged([{ x, y, z }]);
  }

  /** Dedupes coordinates and neighbours so one explosion does not enqueue the same cell hundreds of times. */
  notifyBlocksChanged(changes: ReadonlyArray<Readonly<{ x: number; y: number; z: number }>>): void {
    this.assertActive();
    for (const change of changes) {
      this.reconcileSource(change.x, change.y, change.z);
      this.enqueue(change.x, change.y, change.z);
      this.enqueueNeighbours(change.x, change.y, change.z);
    }
  }

  registerBlock(x: number, y: number, z: number): void {
    this.notifyBlockChanged(x, y, z);
  }

  /** Scans at most `maxBlocks` coordinates in a box, useful once after loading a chunk. */
  registerRegion(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    maxBlocks = this.maxQueuedUpdates,
  ): number {
    this.assertActive();
    let registered = 0;
    let scanned = 0;
    const fromX = Math.min(Math.floor(minX), Math.floor(maxX));
    const toX = Math.max(Math.floor(minX), Math.floor(maxX));
    const fromY = Math.min(Math.floor(minY), Math.floor(maxY));
    const toY = Math.max(Math.floor(minY), Math.floor(maxY));
    const fromZ = Math.min(Math.floor(minZ), Math.floor(maxZ));
    const toZ = Math.max(Math.floor(minZ), Math.floor(maxZ));
    const limit = Math.max(0, Math.floor(maxBlocks));
    for (let y = fromY; y <= toY && scanned < limit; y += 1) {
      for (let z = fromZ; z <= toZ && scanned < limit; z += 1) {
        for (let x = fromX; x <= toX && scanned < limit; x += 1) {
          scanned += 1;
          const block = this.world.getBlock(x, y, z);
          if (!this.isRelevantBlock(block)) continue;
          this.notifyBlockChanged(x, y, z);
          registered += 1;
        }
      }
    }
    return registered;
  }

  getPower(x: number, y: number, z: number): number {
    const block = this.world.getBlock(x, y, z);
    if (block === BlockId.RedstoneWire) return this.wirePower.get(blockKey(x, y, z)) ?? 0;
    return this.sourcePowerAt(x, y, z, block);
  }

  /** Highest signal entering this coordinate from its six direct neighbours. */
  getReceivedPower(x: number, y: number, z: number): number {
    let power = 0;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      power = Math.max(power, this.getPower(x + dx, y + dy, z + dz));
      if (power >= 15) break;
    }
    return power;
  }

  isPowered(x: number, y: number, z: number): boolean {
    return Math.max(this.getPower(x, y, z), this.getReceivedPower(x, y, z)) > 0;
  }

  getSource(x: number, y: number, z: number): RedstoneSourceSnapshot | undefined {
    const source = this.sources.get(blockKey(x, y, z));
    if (!source) return undefined;
    return this.snapshotSource(source);
  }

  getBlockRenderState(x: number, y: number, z: number): BlockRenderState | undefined {
    const block = this.world.getBlock(x, y, z, false);
    if (block === BlockId.RedstoneWire) {
      return { power: this.wirePower.get(blockKey(x, y, z)) ?? 0 };
    }
    const source = this.sources.get(blockKey(x, y, z));
    if (!source) return undefined;
    return {
      powered: source.active,
      ...(source.kind === 'lever' || source.kind === 'button'
        ? { attachment: source.attachment, facing: source.facing }
        : {}),
    };
  }

  setLeverOrientation(
    x: number,
    y: number,
    z: number,
    attachment: BlockAttachment,
    facing: HorizontalFacing,
  ): boolean {
    this.assertActive();
    if (this.world.getBlock(x, y, z) !== BlockId.Lever) return false;
    const source = this.ensureSource(x, y, z, 'lever');
    if (!source) return false;
    if (source.attachment !== attachment || source.facing !== facing) {
      if (source.active) this.enqueueStrongListeners(source);
      source.attachment = attachment;
      source.facing = facing;
      this.publishSourceState(x, y, z);
      this.options.onSourceChanged?.(x, y, z);
      if (source.active) this.enqueueStrongListeners(source);
    }
    return true;
  }

  setButtonOrientation(
    x: number,
    y: number,
    z: number,
    attachment: BlockAttachment,
    facing: HorizontalFacing,
  ): boolean {
    this.assertActive();
    if (this.world.getBlock(x, y, z) !== BlockId.StoneButton) return false;
    const source = this.ensureSource(x, y, z, 'button');
    if (!source) return false;
    if (source.attachment !== attachment || source.facing !== facing) {
      if (source.active) this.enqueueStrongListeners(source);
      source.attachment = attachment;
      source.facing = facing;
      this.publishSourceState(x, y, z);
      this.options.onSourceChanged?.(x, y, z);
      if (source.active) this.enqueueStrongListeners(source);
    }
    return true;
  }

  toggleLever(x: number, y: number, z: number): boolean | undefined {
    this.assertActive();
    if (this.world.getBlock(x, y, z) !== BlockId.Lever) return undefined;
    const source = this.ensureSource(x, y, z, 'lever');
    if (!source) return undefined;
    source.active = !source.active;
    this.sourceOutputChanged(source);
    return source.active;
  }

  setLever(x: number, y: number, z: number, active: boolean): boolean {
    this.assertActive();
    if (this.world.getBlock(x, y, z) !== BlockId.Lever) return false;
    const source = this.ensureSource(x, y, z, 'lever');
    if (!source) return false;
    if (source.active !== active) {
      source.active = active;
      this.sourceOutputChanged(source);
    }
    return true;
  }

  pressButton(
    x: number,
    y: number,
    z: number,
    durationSeconds = this.defaultButtonPulseSeconds,
  ): boolean {
    this.assertActive();
    if (this.world.getBlock(x, y, z) !== BlockId.StoneButton) return false;
    const source = this.ensureSource(x, y, z, 'button');
    if (!source) return false;
    const wasActive = source.active;
    source.active = true;
    source.remainingSeconds = Math.max(0.05, durationSeconds);
    if (!wasActive) this.sourceOutputChanged(source);
    return true;
  }

  setPressurePlate(x: number, y: number, z: number, active: boolean): boolean {
    this.assertActive();
    if (!isPressurePlateBlock(this.world.getBlock(x, y, z))) return false;
    const source = this.ensureSource(x, y, z, 'pressure_plate');
    if (!source) return false;
    if (source.active !== active) {
      source.active = active;
      this.sourceOutputChanged(source);
    }
    return true;
  }

  setPressurePlateOccupied(x: number, y: number, z: number, occupied: boolean): boolean {
    return this.setPressurePlate(x, y, z, occupied);
  }

  /** True when a feet point lies in the plate's sensitive box. */
  updatePressurePlateOccupancy(
    x: number,
    y: number,
    z: number,
    entityPositions: readonly Vec3Like[],
  ): boolean {
    const occupied = entityPositions.some((position) => pointOnPressurePlate(x, y, z, position));
    return this.setPressurePlate(x, y, z, occupied);
  }

  get primedCapacityRemaining(): number {
    return Math.max(0, this.maxPrimedTnt - this.primedById.size);
  }

  primeTnt(
    x: number,
    y: number,
    z: number,
    fuseSeconds = this.defaultTntFuseSeconds,
    options: { readonly blockAlreadyRemoved?: boolean; readonly blockId?: BlockId } = {},
  ): PrimedTnt | undefined {
    this.assertActive();
    if (this.primedById.size >= this.maxPrimedTnt) return undefined;
    let blockId = options.blockId;
    if (!options.blockAlreadyRemoved) {
      const block = this.world.getBlock(x, y, z);
      if (!isTntBlock(block)) return undefined;
      blockId = block;
      if (!this.world.setBlock(x, y, z, BlockId.Air)) return undefined;
      this.notifyBlockChanged(x, y, z);
    }
    const resolved = blockId !== undefined && isTntBlock(blockId) ? blockId : BlockId.Tnt;
    const originY = y;
    return this.createPrimedTnt(
      undefined,
      new Vec3(x + 0.5, y, z + 0.5),
      Math.max(0.05, fuseSeconds),
      undefined,
      resolved,
      { originY, maxFallBlocks: tntMaxFall(resolved) },
    );
  }

  /**
   * TNT ejected from a minecart by a fire arrow. Same primed hop/fuse as before
   * the fall-cap work; does not use placed-TNT startY/maxFallBlocks.
   */
  launchMinecartTnt(
    position: Vec3Like,
    velocity: Vec3Like,
    blockId: number,
  ): PrimedTnt | undefined {
    this.assertActive();
    if (this.primedById.size >= this.maxPrimedTnt) return undefined;
    const resolved = isTntBlock(blockId) ? blockId : BlockId.Tnt;
    return this.createPrimedTnt(
      undefined,
      position,
      this.defaultTntFuseSeconds,
      [velocity.x, 4, velocity.z],
      resolved,
    );
  }

  update(deltaSeconds: number): RedstoneUpdateStats {
    if (this.disposed || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
      return this.stats(0);
    }
    this.updateSources(deltaSeconds);
    const propagationSteps = this.processPropagation(this.maxPropagationStepsPerUpdate);
    this.updatePrimedTnt(deltaSeconds);
    return this.stats(propagationSteps);
  }

  /** Processes queued dust changes immediately, still bounded by `maxSteps`. */
  flushPropagation(maxSteps = this.maxQueuedUpdates * 16): number {
    this.assertActive();
    return this.processPropagation(Math.max(0, Math.floor(maxSteps)));
  }

  consumeExplosionEvents(): RedstoneExplosionEvent[] {
    return this.explosionEvents.splice(0);
  }

  serialize(): SerializedRedstoneState {
    return {
      version: 2,
      sources: [...this.sources.values()].map((source) => this.snapshotSource(source)),
      primedTnt: [...this.primedById.values()].map((entity): SerializedPrimedTnt => ({
        id: entity.id,
        position: [entity.position.x, entity.position.y, entity.position.z],
        fuseSeconds: entity.fuseSeconds,
        velocity: [entity.velocity.x, entity.velocity.y, entity.velocity.z],
        ...(entity.blockId !== BlockId.Tnt ? { blockId: entity.blockId } : {}),
        ...(entity.maxFallBlocks !== undefined && entity.launchOriginY !== undefined
          ? { launchOriginY: entity.launchOriginY, maxFallBlocks: entity.maxFallBlocks }
          : {}),
      })),
    };
  }

  restore(serialized: SerializedRedstoneState, clearExisting = true): number {
    this.assertActive();
    if (serialized.version !== 1 && serialized.version !== 2) {
      throw new RangeError(`Unsupported redstone state version: ${serialized.version}`);
    }
    if (clearExisting) this.clear();
    let restored = 0;
    for (const snapshot of serialized.sources.slice(-this.maxSources)) {
      if (!this.validTuple(snapshot.position)) continue;
      const [x, y, z] = snapshot.position;
      const expectedKind = this.sourceKindForBlock(this.world.getBlock(x, y, z));
      if (expectedKind !== snapshot.kind) continue;
      const source = this.ensureSource(x, y, z, snapshot.kind);
      if (!source) continue;
      source.active = snapshot.kind === 'torch' ? true : snapshot.active;
      source.remainingSeconds = snapshot.kind === 'button' && source.active
        ? Math.max(0, snapshot.remainingSeconds ?? this.defaultButtonPulseSeconds)
        : 0;
      if (snapshot.kind === 'lever' || snapshot.kind === 'button') {
        source.attachment = snapshot.attachment ?? 'floor';
        source.facing = snapshot.facing ?? 'north';
      }
      this.sourceOutputChanged(source);
      restored += 1;
    }
    for (const snapshot of serialized.primedTnt.slice(-this.maxPrimedTnt)) {
      if (!this.validTuple(snapshot.position) || !Number.isFinite(snapshot.fuseSeconds)
        || snapshot.fuseSeconds <= 0) continue;
      this.createPrimedTnt(
        snapshot.id,
        new Vec3(...snapshot.position),
        snapshot.fuseSeconds,
        snapshot.velocity,
        snapshot.blockId,
        snapshot.maxFallBlocks !== undefined && snapshot.launchOriginY !== undefined
          ? { originY: snapshot.launchOriginY, maxFallBlocks: snapshot.maxFallBlocks }
          : undefined,
      );
      restored += 1;
    }
    return restored;
  }

  bindWorld(world: VoxelWorld): void {
    (this as unknown as { world: VoxelWorld }).world = world;
  }

  clear(): void {
    this.sources.clear();
    this.wirePower.clear();
    this.dirtyQueue.length = 0;
    this.dirtySet.clear();
    this.dirtyHead = 0;
    for (const entity of this.primedById.values()) {
      if (entity.visual) this.host.detach(entity.visual);
    }
    this.primedById.clear();
    this.explosionEvents.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
  }

  private updateSources(deltaSeconds: number): void {
    for (const [key, source] of [...this.sources]) {
      if (this.sourceKindForBlock(this.world.getBlock(source.x, source.y, source.z)) !== source.kind) {
        const wasActive = source.active;
        this.sources.delete(key);
        if (wasActive) this.enqueueNeighbours(source.x, source.y, source.z);
        continue;
      }
      if (source.kind !== 'button' || !source.active) continue;
      source.remainingSeconds -= deltaSeconds;
      if (source.remainingSeconds <= 0) {
        source.remainingSeconds = 0;
        source.active = false;
        this.sourceOutputChanged(source);
      }
    }
  }

  private updatePrimedTnt(deltaSeconds: number): void {
    for (const entity of [...this.primedById.values()]) {
      entity.previousPosition.copy(entity.position);
      entity.fuseSeconds -= deltaSeconds;
      if (entity.fuseSeconds <= 1e-9) {
        this.detonate(entity);
        continue;
      }
      const falling = entity.velocity.y < 0;
      entity.velocity.y -= 32 * deltaSeconds;
      entity.velocity.x *= Math.exp(-0.5 * deltaSeconds);
      entity.velocity.z *= Math.exp(-0.5 * deltaSeconds);
      const result = moveVoxelBody(
        this.world,
        entity.position,
        entity.velocity,
        deltaSeconds,
        { width: 0.98, height: 0.98 },
      );
      if (result.hitX) entity.velocity.x = 0;
      if (result.hitZ) entity.velocity.z = 0;
      if (result.hitY) entity.velocity.y = 0;
      const landed = result.onGround || (falling && result.hitY);
      if (this.shouldDetonatePlacedFall(entity, falling, landed)) {
        this.detonate(entity);
        continue;
      }
      if (entity.visual) {
        const elapsed = entity.totalFuseSeconds - entity.fuseSeconds;
        const urgency = 1 - entity.fuseSeconds / entity.totalFuseSeconds;
        this.host.pulsePrimedTnt?.(entity.visual, elapsed, urgency);
        this.host.setPosition(entity.visual, entity.position.x, entity.position.y + 0.49, entity.position.z);
        this.host.applyLight(
          entity.visual,
          this.world,
          entity.position.x,
          entity.position.y,
          entity.position.z,
          0.98,
        );
      }
    }
  }

  interpolatePrimedTnt(alpha: number): void {
    const t = Math.max(0, Math.min(1, alpha));
    for (const entity of this.primedById.values()) {
      if (!entity.visual) continue;
      const x = lerp(entity.previousPosition.x, entity.position.x, t);
      const y = lerp(entity.previousPosition.y, entity.position.y, t);
      const z = lerp(entity.previousPosition.z, entity.position.z, t);
      const elapsed = entity.totalFuseSeconds - entity.fuseSeconds;
      const urgency = 1 - entity.fuseSeconds / entity.totalFuseSeconds;
      this.host.pulsePrimedTnt?.(entity.visual, elapsed, urgency);
      this.host.setPosition(entity.visual, x, y + 0.49, z);
      this.host.applyLight(entity.visual, this.world, x, y, z, 0.98);
    }
  }

  private processPropagation(maxSteps: number): number {
    let steps = 0;
    while (steps < maxSteps && this.dirtyHead < this.dirtyQueue.length) {
      const key = this.dirtyQueue[this.dirtyHead];
      this.dirtyHead += 1;
      if (key === undefined) break;
      this.dirtySet.delete(key);
      const position = this.parseKey(key);
      this.processCoordinate(position[0], position[1], position[2]);
      steps += 1;
    }
    if (this.dirtyHead >= this.dirtyQueue.length) {
      this.dirtyQueue.length = 0;
      this.dirtyHead = 0;
    } else if (this.dirtyHead > 2_048) {
      this.dirtyQueue.splice(0, this.dirtyHead);
      this.dirtyHead = 0;
    }
    return steps;
  }

  private processCoordinate(x: number, y: number, z: number): void {
    const key = blockKey(x, y, z);
    const block = this.world.getBlock(x, y, z);
    this.reconcileSource(x, y, z, block);
    if (decorOf(block)?.kind === 'trapdoor') {
      const state = this.world.getBlockState(x, y, z);
      const powered =
        this.getReceivedPower(x, y, z) > 0 ||
        NEIGHBOURS.some(([i, j, k]) => this.isStronglyPowered(x + i, y + j, z + k));
      if (powered !== Boolean(state?.powered))
        this.world.setBlockState(x, y, z, { ...state, powered, open: powered });
      return;
    }
    if (block === BlockId.OakDoor) {
      if (this.wirePower.delete(key)) this.enqueueNeighbours(x, y, z);
      this.applyDoorSignal(x, y, z);
      return;
    }
    if (block === BlockId.RedstoneWire) {
      const previousPower = this.wirePower.get(key) ?? 0;
      const nextPower = this.calculateWirePower(x, y, z);
      if (nextPower !== previousPower) {
        if (nextPower > 0) this.wirePower.set(key, nextPower);
        else this.wirePower.delete(key);
        this.options.onSourceChanged?.(x, y, z);
        this.enqueueNeighbours(x, y, z);
      }
      if (nextPower > 0) this.primeAdjacentTnt(x, y, z);
      return;
    }
    if (this.wirePower.delete(key)) this.enqueueNeighbours(x, y, z);
    if (isTntBlock(block) && this.getReceivedPower(x, y, z) > 0) this.primeTnt(x, y, z);
  }

  /**
   * Wooden doors follow the redstone power on either half.
   * `open` changes only when the powered flag changes, so a manual toggle
   * sticks until the signal itself changes. Both halves stay in lockstep.
   * There is no metal door block; a future one would ignore manual use.
   */
  private applyDoorSignal(x: number, y: number, z: number): void {
    const halves = this.doorHalves(x, y, z);
    if (!halves) return;
    const { lowerY, upperY } = halves;
    const receiving = this.doorHalfReceivesPower(x, lowerY, z) || this.doorHalfReceivesPower(x, upperY, z);
    const lower = this.world.getBlockState(x, lowerY, z);
    const upper = this.world.getBlockState(x, upperY, z);
    const wasPowered = lower?.powered === true;
    const open = lower?.open === true;
    const upperDrifted = this.world.getBlock(x, upperY, z, false) === BlockId.OakDoor
      && (upper?.open !== open || upper?.powered !== wasPowered);
    if (wasPowered === receiving && !upperDrifted) return;
    const nextOpen = wasPowered === receiving ? open : receiving;
    const facing = lower?.facing ?? upper?.facing ?? 'north';
    const hinge = lower?.hinge ?? upper?.hinge ?? 'left';
    const shared = { facing, hinge, open: nextOpen, powered: receiving };
    this.world.setBlockState(x, lowerY, z, { ...shared, half: 'lower' });
    if (this.world.getBlock(x, upperY, z, false) === BlockId.OakDoor) {
      this.world.setBlockState(x, upperY, z, { ...shared, half: 'upper' });
    }
  }

  private doorHalfReceivesPower(x: number, y: number, z: number): boolean {
    if (this.world.getBlock(x, y, z, false) !== BlockId.OakDoor) return false;
    if (this.getReceivedPower(x, y, z) > 0) return true;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      if (this.isStronglyPowered(x + dx, y + dy, z + dz)) return true;
    }
    return false;
  }

  /**
   * A lever, button, or plate strongly powers only the block it is attached to.
   * A door beside that block reacts. Power does not travel through a second block.
   */
  private isStronglyPowered(x: number, y: number, z: number): boolean {
    const block = this.world.getBlock(x, y, z, false);
    if (!getBlockDefinition(block).solid) return false;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      const source = this.sources.get(blockKey(x + dx, y + dy, z + dz));
      if (!source?.active) continue;
      if (source.kind !== 'lever' && source.kind !== 'button' && source.kind !== 'pressure_plate') continue;
      const support = this.supportOf(source);
      if (support.x === x && support.y === y && support.z === z) return true;
    }
    return false;
  }

  private supportOf(source: MutableSourceState): { x: number; y: number; z: number } {
    const normal = attachmentNormal(source.attachment, source.facing);
    return {
      x: source.x - normal.x,
      y: source.y - normal.y,
      z: source.z - normal.z,
    };
  }

  private enqueueStrongListeners(source: MutableSourceState): void {
    const support = this.supportOf(source);
    this.enqueue(support.x, support.y, support.z);
    this.enqueueNeighbours(support.x, support.y, support.z);
  }

  private doorHalves(x: number, y: number, z: number): { lowerY: number; upperY: number } | undefined {
    if (this.world.getBlock(x, y, z, false) !== BlockId.OakDoor) return undefined;
    const half = this.world.getBlockState(x, y, z)?.half
      ?? (this.world.getBlock(x, y - 1, z, false) === BlockId.OakDoor ? 'upper' : 'lower');
    const lowerY = half === 'upper' ? y - 1 : y;
    if (this.world.getBlock(x, lowerY, z, false) !== BlockId.OakDoor) return undefined;
    return { lowerY, upperY: lowerY + 1 };
  }

  private calculateWirePower(x: number, y: number, z: number): number {
    let result = 0;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      const neighbourBlock = this.world.getBlock(nx, ny, nz);
      if (neighbourBlock === BlockId.RedstoneWire) {
        result = Math.max(result, (this.wirePower.get(blockKey(nx, ny, nz)) ?? 0) - 1);
      } else {
        result = Math.max(result, this.sourcePowerAt(nx, ny, nz, neighbourBlock));
      }
      if (result >= 15) return 15;
    }
    return Math.max(0, Math.min(15, result));
  }

  private primeAdjacentTnt(x: number, y: number, z: number): void {
    for (const [dx, dy, dz] of NEIGHBOURS) {
      if (isTntBlock(this.world.getBlock(x + dx, y + dy, z + dz))) {
        this.primeTnt(x + dx, y + dy, z + dz);
      }
    }
  }

  private sourceOutputChanged(source: MutableSourceState): void {
    this.publishSourceState(source.x, source.y, source.z);
    this.options.onSourceChanged?.(source.x, source.y, source.z);
    this.enqueue(source.x, source.y, source.z);
    this.enqueueNeighbours(source.x, source.y, source.z);
    this.enqueueStrongListeners(source);
    if (source.active) this.primeAdjacentTnt(source.x, source.y, source.z);
  }

  private reconcileSource(x: number, y: number, z: number, knownBlock?: BlockId): void {
    const key = blockKey(x, y, z);
    const block = knownBlock ?? this.world.getBlock(x, y, z);
    const kind = this.sourceKindForBlock(block);
    const existing = this.sources.get(key);
    if (!kind) {
      if (existing) {
        this.sources.delete(key);
        if (existing.active) {
          this.enqueueNeighbours(x, y, z);
          this.enqueueStrongListeners(existing);
        }
      }
      return;
    }
    if (existing?.kind === kind) {
      if (kind === 'torch' && !existing.active) {
        existing.active = true;
        this.sourceOutputChanged(existing);
      }
      return;
    }
    if (existing) this.sources.delete(key);
    const source = this.ensureSource(x, y, z, kind);
    if (source?.active) this.sourceOutputChanged(source);
  }

  private ensureSource(
    x: number,
    y: number,
    z: number,
    kind: RedstoneSourceKind,
  ): MutableSourceState | undefined {
    const key = blockKey(x, y, z);
    const existing = this.sources.get(key);
    if (existing?.kind === kind) return existing;
    if (existing) this.sources.delete(key);
    if (this.sources.size >= this.maxSources) return undefined;
    const state = this.world.getBlockState(x, y, z);
    const source: MutableSourceState = {
      kind,
      x,
      y,
      z,
      active: kind === 'torch',
      remainingSeconds: 0,
      attachment: state?.attachment ?? 'floor',
      facing: state?.facing ?? 'north',
    };
    this.sources.set(key, source);
    this.publishSourceState(x, y, z);
    return source;
  }

  /** Publish geometry-affecting state to the world: DDA, support integrity and
   * outline/mesher must see the same orientation and pressed/tilted state.
   * The redstone source/timer remains authoritative for power simulation.
   */
  private publishSourceState(x: number, y: number, z: number): void {
    const state = this.getBlockRenderState(x, y, z);
    if (!state) return;
    const previous = this.world.getBlockState(x, y, z);
    if (Object.entries(state).every(([key, value]) => previous?.[key as keyof BlockRenderState] === value)) return;
    this.world.setBlockState(x, y, z, { ...previous, ...state });
  }

  private sourcePowerAt(x: number, y: number, z: number, knownBlock?: BlockId): number {
    const block = knownBlock ?? this.world.getBlock(x, y, z);
    const kind = this.sourceKindForBlock(block);
    if (kind === 'torch') return getBlockDefinition(block).redstonePower ?? 15;
    if (!kind) return 0;
    const source = this.sources.get(blockKey(x, y, z));
    return source?.kind === kind && source.active
      ? getBlockDefinition(block).redstonePower ?? 15
      : 0;
  }

  private sourceKindForBlock(block: BlockId): RedstoneSourceKind | undefined {
    switch (block) {
      case BlockId.RedstoneTorch: return 'torch';
      case BlockId.Lever: return 'lever';
      case BlockId.StoneButton: return 'button';
      case BlockId.OakPressurePlate:
      case BlockId.StonePressurePlate: return 'pressure_plate';
      default: return undefined;
    }
  }

  private isRelevantBlock(block: BlockId): boolean {
    return block === BlockId.RedstoneWire
      || decorOf(block)?.kind==='trapdoor'
      || block === BlockId.OakDoor
      || isTntBlock(block)
      || this.sourceKindForBlock(block) !== undefined;
  }

  private enqueue(x: number, y: number, z: number): void {
    const key = blockKey(x, y, z);
    if (this.dirtySet.has(key) || this.dirtySet.size >= this.maxQueuedUpdates) return;
    this.dirtySet.add(key);
    this.dirtyQueue.push(key);
  }

  private enqueueNeighbours(x: number, y: number, z: number): void {
    for (const [dx, dy, dz] of NEIGHBOURS) this.enqueue(x + dx, y + dy, z + dz);
  }

  private createPrimedTnt(
    requestedId: string | undefined,
    position: Vec3Like,
    fuseSeconds: number,
    velocity?: readonly [number, number, number],
    blockId: number = BlockId.Tnt,
    launch?: { readonly originY: number; readonly maxFallBlocks: number },
  ): PrimedTnt {
    const id = this.allocateTntId(requestedId);
    const resolvedBlock = isTntBlock(blockId) ? blockId : BlockId.Tnt;
    const visual = this.host.createPrimedTnt?.(id, tntTextureKey(resolvedBlock));
    if (visual) {
      this.host.setPosition(visual, position.x, position.y + 0.49, position.z);
      this.host.attach(visual);
      this.host.applyLight(visual, this.world, position.x, position.y, position.z, 0.98);
    }
    const entity = new PrimedTnt(
      id,
      position,
      fuseSeconds,
      visual,
      velocity ? new Vec3(...velocity) : undefined,
      resolvedBlock,
      launch,
    );
    this.primedById.set(id, entity);
    // Snapshots and saves supply an existing id. Only fresh activations make sound.
    if (requestedId === undefined) this.options.onTntPrimed?.(entity);
    return entity;
  }

  /** Placed TNT only. Minecart-ejected TNT has no launch fields and uses fuse. */
  private shouldDetonatePlacedFall(
    entity: PrimedTnt,
    falling: boolean,
    landed: boolean,
  ): boolean {
    if (entity.maxFallBlocks === undefined || entity.launchOriginY === undefined) return false;
    const drop = tntFallDistance(entity.launchOriginY, entity.position.y);
    if (drop >= entity.maxFallBlocks) return true;
    return landed && falling;
  }

  private detonate(entity: PrimedTnt): void {
    if (!this.primedById.delete(entity.id)) return;
    if (entity.visual) this.host.detach(entity.visual);
    const profile = getTntProfile(entity.blockId);
    const event: RedstoneExplosionEvent = {
      id: entity.id,
      source: 'tnt',
      position: entity.position.clone().setY(entity.position.y + 0.49),
      power: profile.power,
      radius: profile.radius,
      blockId: entity.blockId,
    };
    this.explosionEvents.push(event);
    this.options.onExplosion?.(event);
  }

  private snapshotSource(source: MutableSourceState): RedstoneSourceSnapshot {
    return {
      kind: source.kind,
      position: [source.x, source.y, source.z],
      active: source.active,
      ...(source.kind === 'button' && source.active
        ? { remainingSeconds: source.remainingSeconds }
        : {}),
      ...(source.kind === 'lever' || source.kind === 'button'
        ? { attachment: source.attachment, facing: source.facing }
        : {}),
    };
  }

  private stats(propagationSteps: number): RedstoneUpdateStats {
    let activeSources = 0;
    for (const source of this.sources.values()) if (source.active) activeSources += 1;
    return {
      propagationSteps,
      pendingPropagation: this.pendingPropagation,
      activeSources,
      primedTnt: this.primedById.size,
    };
  }

  private allocateTntId(requested: string | undefined): string {
    if (requested && !this.primedById.has(requested)) {
      const suffix = Number(requested.split('-').at(-1));
      if (Number.isFinite(suffix)) this.tntIdCounter = Math.max(this.tntIdCounter, suffix);
      return requested;
    }
    let id: string;
    do {
      this.tntIdCounter += 1;
      id = `tnt-${this.tntIdCounter}`;
    } while (this.primedById.has(id));
    return id;
  }

  private parseKey(key: string): readonly [number, number, number] {
    const parts = key.split(',');
    return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
  }

  private validTuple(tuple: readonly number[]): tuple is readonly [number, number, number] {
    return tuple.length === 3 && tuple.every(Number.isFinite);
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('RedstoneSystem has been disposed');
  }
}
