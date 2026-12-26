import { Vec3, type Vec3Like } from '../math/vec3';
import { migrateLegacyStack } from '../inventory/legacyItems';
import { BlockId } from '../blocks';
import { aabbFromBody, aabbOverlapsBlockType } from '../combat/fireSources';
import { getItemEnchantment } from '../enchanting/metadata';
import {
  canStacksMerge,
  cloneStack,
  validateItemStack,
  type ItemStack,
} from '../inventory';
import { getItemDefinition } from '../items';
import type { VoxelWorld } from '../world/World';
import { interpolateVec3 } from '../core/entityInterpolation';
import { moveVoxelBody } from './voxelPhysics';
import type { EntityHost, EntityVisual } from './EntityHost';
import { isEntityHost } from './EntityHost';
import { resolveEntityHost } from './resolveEntityHost';

export const DROPPED_ITEM_WIDTH = 0.28;
export const DROPPED_ITEM_HEIGHT = 0.28;
/** ground spin: one radian per second. */
export const DROPPED_ITEM_SPIN_RADIANS_PER_SECOND = 1;
/** Vertical bob amplitude. The same amount is added as hover so the mesh stays above the ground. */
export const DROPPED_ITEM_BOB_AMPLITUDE = 0.1;
/** Angular frequency of the bob, radians per second. Period is about 3.14s. */
export const DROPPED_ITEM_BOB_FREQUENCY = 2;
const ITEM_WIDTH = DROPPED_ITEM_WIDTH;
const ITEM_HEIGHT = DROPPED_ITEM_HEIGHT;
/** Horizontal toss speed for a level Q drop. Twice the previous 3.2. */
export const PLAYER_DROP_HORIZONTAL_SPEED = 6.4;
/** Look contribution on Y. Kept at the previous full-vector scale so pitch does not double. */
export const PLAYER_DROP_LOOK_SPEED = 3.2;
export const PLAYER_DROP_HOP = 1.6;

/** Q-drop velocity. Horizontal distance scales with `horizontalSpeed`; the hop does not. */
export function playerDropVelocity(direction: Vec3Like, horizontalSpeed = PLAYER_DROP_HORIZONTAL_SPEED): Vec3 {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  const velocity = new Vec3();
  if (!(length > 1e-8)) {
    velocity.y = PLAYER_DROP_HOP;
    return velocity;
  }
  const inv = 1 / length;
  velocity.x = direction.x * inv * Math.max(0, horizontalSpeed);
  velocity.z = direction.z * inv * Math.max(0, horizontalSpeed);
  velocity.y = direction.y * inv * PLAYER_DROP_LOOK_SPEED + PLAYER_DROP_HOP;
  return velocity;
}
const ITEM_SHAPE = Object.freeze({ width: ITEM_WIDTH, height: ITEM_HEIGHT });
export const DROPPED_ITEM_MAX_HEALTH = 5;
/** Item meshes created during one render. The rest wait on the visual queue. */
export const DROPPED_ITEM_VISUALS_PER_FRAME = 6;
const ENVIRONMENT_DAMAGE_TICK_SECONDS = 0.05;

export type DroppedItemRemovalReason = 'picked-up' | 'despawned' | 'merged' | 'capacity' | 'removed' | 'cleared' | 'burned';
export type PickupDecision = number | boolean | void;

export interface SerializedDroppedItem {
  readonly id: string;
  readonly stack: ItemStack;
  /** Feet-anchored world position. */
  readonly position: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
  readonly ageSeconds: number;
  readonly pickupDelaySeconds: number;
  /** Optional for backward compatibility with saves made before item fire damage. */
  readonly environmentHealth?: number;
  /** Boss piles stay separate across saves. Absent on ordinary drops. */
  readonly lockMerge?: boolean;
  /** Server provenance. `false` means pickup must not credit clan resource quests. */
  readonly questCredit?: boolean;
}

export interface DroppedItemSpawnOptions {
  readonly velocity?: Vec3Like;
  readonly pickupDelaySeconds?: number;
  readonly ageSeconds?: number;
  readonly environmentHealth?: number;
  /** Used by restore; normal callers should let the manager assign an ID. */
  readonly id?: string;
  /** Network snapshots must keep server IDs and must not merge into a different entity. */
  readonly merge?: boolean;
  /** Server piles that must not collapse back together in mergeNearby. */
  readonly lockMerge?: boolean;
  /** Client copy of a server item. Pickup and merging stay on the server. */
  readonly replica?: boolean;
  /** Server-owned. Administrative leftovers set this to false. */
  readonly questCredit?: boolean;
}

export interface DroppedItemUpdateContext {
  readonly collectorPosition?: Vec3Like;
  /**
   * Return the number accepted by inventory, `true` for all, or false/void for none.
   * This overrides the manager-level callback for this update.
   */
  readonly onPickup?: DroppedItemPickupHandler;
}

export type DroppedItemPickupHandler = (
  stack: Readonly<ItemStack>,
  entity: Readonly<DroppedItemEntity>,
) => PickupDecision;

export interface DroppedItemManagerOptions {
  readonly maxItems?: number;
  readonly pickupDelaySeconds?: number;
  readonly despawnSeconds?: number;
  readonly mergeRadius?: number;
  readonly pickupRadius?: number;
  readonly gravity?: number;
  /** Shared with the first-person renderer in the game runtime. */
  /** Client-only; ignored when an EntityHost is already provided. */
  readonly visualFactory?: unknown;
  readonly onSpawn?: (entity: Readonly<DroppedItemEntity>) => void;
  readonly onPickup?: DroppedItemPickupHandler;
  readonly onRemove?: (
    entity: Readonly<DroppedItemEntity>,
    reason: DroppedItemRemovalReason,
  ) => void;
}

export class DroppedItemEntity {
  stack: ItemStack;
  readonly position: Vec3;
  readonly previousPosition = new Vec3();
  readonly velocity: Vec3;
  ageSeconds: number;
  previousAgeSeconds: number;
  /** Render clock for replicas whose simulation age is not ticked on this client. */
  visualSpinSeconds: number;
  pickupDelaySeconds: number;
  environmentHealth: number;
  environmentDamageSeconds = 0;
  onGround = false;
  visual?: EntityVisual;
  readonly bobPhase: number;
  /** Persisted. Boss loot piles set this so later merge passes leave them alone. */
  lockMerge: boolean;
  /** Not persisted. Set on items spawned from a network snapshot. */
  replica: boolean;
  /** Server provenance for clan resource quests. Default true. */
  questCredit: boolean;

  constructor(
    readonly id: string,
    stack: ItemStack,
    position: Vec3Like,
    velocity: Vec3Like,
    ageSeconds: number,
    pickupDelaySeconds: number,
    environmentHealth: number,
    visual: EntityVisual | undefined,
    bobPhase: number,
    lockMerge = false,
    replica = false,
    questCredit = true,
  ) {
    this.stack = stack;
    this.position = new Vec3(position.x, position.y, position.z);
    this.previousPosition.copy(this.position);
    this.velocity = new Vec3(velocity.x, velocity.y, velocity.z);
    this.ageSeconds = ageSeconds;
    this.previousAgeSeconds = ageSeconds;
    this.visualSpinSeconds = ageSeconds;
    this.pickupDelaySeconds = pickupDelaySeconds;
    this.environmentHealth = environmentHealth;
    this.visual = visual;
    this.bobPhase = bobPhase;
    this.lockMerge = lockMerge;
    this.replica = replica;
    this.questCredit = questCredit;
  }
}

/** Lightweight, capped item-entity simulation suitable for the fixed 20 TPS game loop. */
export class DroppedItemManager {
  private readonly itemsById = new Map<string, DroppedItemEntity>();
  private readonly host: EntityHost;
  private readonly ownsHost: boolean;
  private readonly maxItems: number;
  private readonly defaultPickupDelay: number;
  private readonly despawnSeconds: number;
  private readonly mergeRadiusSquared: number;
  private readonly pickupRadiusSquared: number;
  private readonly gravity: number;
  private idCounter = 0;
  private mergeTimer = 0;
  private disposed = false;
  private readonly visualQueue: DroppedItemEntity[] = [];
  private immediateVisualsLeft = DROPPED_ITEM_VISUALS_PER_FRAME;
  private visualClockMs: number | undefined;

  /** Hover and spin from age only. Does not read the frame counter. */
  static visualMotion(ageSeconds: number, phase: number, onGround: boolean): { yaw: number; bob: number } {
    const yaw = ageSeconds * DROPPED_ITEM_SPIN_RADIANS_PER_SECOND + phase;
    const bob = onGround
      ? Math.sin(ageSeconds * DROPPED_ITEM_BOB_FREQUENCY + phase) * DROPPED_ITEM_BOB_AMPLITUDE
        + DROPPED_ITEM_BOB_AMPLITUDE
      : 0;
    return { yaw, bob };
  }

  constructor(
    sceneOrHost: EntityHost | object,
    private readonly world: VoxelWorld,
    private readonly options: DroppedItemManagerOptions = {},
  ) {
    this.ownsHost = !isEntityHost(sceneOrHost);
    this.host = resolveEntityHost(sceneOrHost, {
      itemVisuals: options.visualFactory,
      ownsItemVisuals: options.visualFactory ? false : undefined,
    });
    this.maxItems = Math.max(1, Math.floor(options.maxItems ?? 128));
    this.defaultPickupDelay = Math.max(0, options.pickupDelaySeconds ?? 0.6);
    this.despawnSeconds = Math.max(1, options.despawnSeconds ?? 300);
    const mergeRadius = Math.max(0, options.mergeRadius ?? 0.9);
    const pickupRadius = Math.max(0, options.pickupRadius ?? 1.35);
    this.mergeRadiusSquared = mergeRadius * mergeRadius;
    this.pickupRadiusSquared = pickupRadius * pickupRadius;
    this.gravity = options.gravity ?? -18;
  }

  get count(): number {
    return this.itemsById.size;
  }

  get entities(): readonly DroppedItemEntity[] {
    return [...this.itemsById.values()];
  }

  get(id: string): DroppedItemEntity | undefined {
    return this.itemsById.get(id);
  }

  spawn(
    stack: Readonly<ItemStack>,
    position: Vec3Like,
    spawnOptions: DroppedItemSpawnOptions = {},
  ): DroppedItemEntity {
    this.assertActive();
    validateItemStack(stack as ItemStack);
    const clonedStack = cloneStack(stack as ItemStack) as ItemStack;
    const merged = spawnOptions.merge === false
      ? undefined
      : this.mergeSpawnIntoNearby(clonedStack, position, spawnOptions.questCredit !== false);
    if (merged) return merged;

    if (this.itemsById.size >= this.maxItems) this.evictOldest();
    const id = this.allocateId(spawnOptions.id);
    const velocity = spawnOptions.velocity ? new Vec3(spawnOptions.velocity.x, spawnOptions.velocity.y, spawnOptions.velocity.z) : new Vec3();
    const entity = new DroppedItemEntity(
      id,
      clonedStack,
      position,
      velocity,
      Math.max(0, spawnOptions.ageSeconds ?? 0),
      Math.max(0, spawnOptions.pickupDelaySeconds ?? this.defaultPickupDelay),
      this.normalizedEnvironmentHealth(spawnOptions.environmentHealth),
      undefined,
      this.idCounter * 1.618,
      spawnOptions.lockMerge === true,
      spawnOptions.replica === true,
      spawnOptions.questCredit !== false,
    );
    this.itemsById.set(id, entity);
    this.enqueueOrAttachVisual(entity);
    this.options.onSpawn?.(entity);
    return entity;
  }

  /** Spawns a Q-style tossed item. `speed` is the horizontal scale, not the full 3D vector. */
  drop(
    stack: Readonly<ItemStack>,
    origin: Vec3Like,
    direction: Vec3Like,
    speed = PLAYER_DROP_HORIZONTAL_SPEED,
    pickupDelaySeconds = 1.25,
    questCredit = true,
  ): DroppedItemEntity {
    return this.spawn(stack, origin, {
      velocity: playerDropVelocity(direction, speed),
      pickupDelaySeconds,
      questCredit,
    });
  }

  update(deltaSeconds: number, context: DroppedItemUpdateContext = {}): void {
    if (this.disposed || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const totalDelta = Math.min(deltaSeconds, 0.25);
    const substeps = Math.max(1, Math.ceil(totalDelta / 0.05));
    const step = totalDelta / substeps;
    const expired: Array<{ entity: DroppedItemEntity; reason: 'despawned' | 'burned' }> = [];

    for (const entity of this.itemsById.values()) {
      entity.previousPosition.copy(entity.position);
      entity.previousAgeSeconds = entity.ageSeconds;
      entity.ageSeconds += totalDelta;
      entity.pickupDelaySeconds = Math.max(0, entity.pickupDelaySeconds - totalDelta);
      let burned = false;
      for (let substep = 0; substep < substeps; substep += 1) {
        if (this.simulateEntity(entity, step)) {
          burned = true;
          break;
        }
      }
      if (burned) {
        expired.push({ entity, reason: 'burned' });
        continue;
      }
      if (this.host.hasVisuals && entity.visual) {
        this.host.applyLight(
          entity.visual,
          this.world,
          entity.position.x,
          entity.position.y,
          entity.position.z,
          ITEM_HEIGHT,
        );
      }
      if (entity.ageSeconds >= this.despawnSeconds || entity.position.y < -32) {
        expired.push({ entity, reason: 'despawned' });
      }
    }
    for (const removal of expired) this.removeEntity(removal.entity, removal.reason);

    this.mergeTimer += totalDelta;
    if (this.mergeTimer >= 0.25) {
      this.mergeTimer %= 0.25;
      this.mergeNearby();
    }

    if (context.collectorPosition) {
      this.collectNearby(
        context.collectorPosition,
        context.onPickup ?? this.options.onPickup,
      );
    }
  }

  collectNearby(
    collectorPosition: Vec3Like,
    onPickup: DroppedItemPickupHandler | undefined = this.options.onPickup,
  ): number {
    if (!onPickup) return 0;
    let acceptedTotal = 0;
    for (const entity of [...this.itemsById.values()]) {
      if (entity.pickupDelaySeconds > 0) continue;
      if (entity.position.distanceToSquared(collectorPosition) > this.pickupRadiusSquared) continue;
      const decision = onPickup(cloneStack(entity.stack) as ItemStack, entity);
      const accepted = this.acceptedCount(decision, entity.stack.count);
      if (accepted <= 0) continue;
      acceptedTotal += accepted;
      if (accepted >= entity.stack.count) {
        this.removeEntity(entity, 'picked-up');
      } else {
        entity.stack = { ...entity.stack, count: entity.stack.count - accepted };
        this.updateCountScale(entity);
      }
    }
    return acceptedTotal;
  }

  remove(id: string): boolean {
    const entity = this.itemsById.get(id);
    if (!entity) return false;
    this.removeEntity(entity, 'removed');
    return true;
  }

  serialize(): SerializedDroppedItem[] {
    return [...this.itemsById.values()].map((entity) => ({
      id: entity.id,
      stack: cloneStack(entity.stack) as ItemStack,
      position: [entity.position.x, entity.position.y, entity.position.z],
      velocity: [entity.velocity.x, entity.velocity.y, entity.velocity.z],
      ageSeconds: entity.ageSeconds,
      pickupDelaySeconds: entity.pickupDelaySeconds,
      environmentHealth: entity.environmentHealth,
      ...(entity.lockMerge ? { lockMerge: true } : {}),
      ...(entity.questCredit ? {} : { questCredit: false }),
    }));
  }

  restore(serialized: readonly SerializedDroppedItem[], clearExisting = true): number {
    this.assertActive();
    if (clearExisting) this.clear();
    let restored = 0;
    for (const entry of serialized.slice(-this.maxItems)) {
      try {
        const stack = migrateLegacyStack(entry.stack);
        if (!stack) continue;
        if (!this.validTuple(entry.position) || !this.validTuple(entry.velocity)) continue;
        if (!Number.isFinite(entry.ageSeconds) || entry.ageSeconds >= this.despawnSeconds) continue;
        this.spawn(
          stack,
          new Vec3(...entry.position),
          {
            id: entry.id,
            velocity: new Vec3(...entry.velocity),
            ageSeconds: entry.ageSeconds,
            pickupDelaySeconds: entry.pickupDelaySeconds,
            environmentHealth: entry.environmentHealth,
            lockMerge: entry.lockMerge === true,
            questCredit: entry.questCredit !== false,
          },
        );
        restored += 1;
      } catch {
        // A single corrupt/obsolete stack must not prevent the rest of a world from loading.
      }
    }
    return restored;
  }

  bindWorld(world: VoxelWorld): void {
    (this as unknown as { world: VoxelWorld }).world = world;
  }

  clear(): void {
    for (const entity of [...this.itemsById.values()]) this.removeEntity(entity, 'cleared');
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    if (this.ownsHost) this.host.dispose();
    this.disposed = true;
  }

  private simulateEntity(entity: DroppedItemEntity, deltaSeconds: number): boolean {
    const beforeBox = aabbFromBody(
      entity.position.x,
      entity.position.y,
      entity.position.z,
      ITEM_WIDTH,
      ITEM_HEIGHT,
    );
    const wasInLava = aabbOverlapsBlockType(this.world, beforeBox, BlockId.Lava);
    if (wasInLava) {
      // EntityItem in Java 1.9 receives an upward lava kick; water has no
      // equivalent modern item-buoyancy rule.
      entity.velocity.y = Math.max(entity.velocity.y, 4);
      const lavaDrag = Math.exp(-0.4 * deltaSeconds);
      entity.velocity.x *= lavaDrag;
      entity.velocity.z *= lavaDrag;
    } else {
      entity.velocity.y += this.gravity * deltaSeconds;
      const airDrag = Math.exp(-0.45 * deltaSeconds);
      entity.velocity.x *= airDrag;
      entity.velocity.z *= airDrag;
    }

    const result = moveVoxelBody(this.world, entity.position, entity.velocity, deltaSeconds, ITEM_SHAPE);
    entity.onGround = result.onGround;
    if (result.hitX) entity.velocity.x *= -0.25;
    if (result.hitZ) entity.velocity.z *= -0.25;
    if (result.hitY) {
      if (entity.velocity.y < -1.2) entity.velocity.y *= -0.28;
      else entity.velocity.y = 0;
    }
    if (entity.onGround) {
      const friction = Math.exp(-8 * deltaSeconds);
      entity.velocity.x *= friction;
      entity.velocity.z *= friction;
    }

    const afterBox = aabbFromBody(
      entity.position.x,
      entity.position.y,
      entity.position.z,
      ITEM_WIDTH,
      ITEM_HEIGHT,
    );
    const inLava = wasInLava || aabbOverlapsBlockType(this.world, afterBox, BlockId.Lava);
    const inFire = aabbOverlapsBlockType(this.world, beforeBox, BlockId.Fire)
      || aabbOverlapsBlockType(this.world, afterBox, BlockId.Fire);
    const damage = inLava ? 4 : (inFire ? 1 : 0);
    if (damage <= 0) {
      entity.environmentDamageSeconds = 0;
      return false;
    }
    entity.environmentDamageSeconds += deltaSeconds;
    while (entity.environmentDamageSeconds + 1e-9 >= ENVIRONMENT_DAMAGE_TICK_SECONDS) {
      entity.environmentDamageSeconds -= ENVIRONMENT_DAMAGE_TICK_SECONDS;
      entity.environmentHealth -= damage;
      if (entity.environmentHealth <= 0) return true;
    }
    return false;
  }

  interpolateVisuals(
    alpha: number,
    nowMs = typeof performance === 'undefined' ? 0 : performance.now(),
    beforeSync?: (entity: DroppedItemEntity) => void,
  ): void {
    this.realizeQueuedVisuals(DROPPED_ITEM_VISUALS_PER_FRAME);
    this.immediateVisualsLeft = DROPPED_ITEM_VISUALS_PER_FRAME;
    const t = Math.max(0, Math.min(1, alpha));
    const frameDelta = this.consumeVisualDelta(nowMs);
    for (const entity of this.itemsById.values()) {
      beforeSync?.(entity);
      if (entity.replica) entity.visualSpinSeconds += frameDelta;
      this.syncVisual(entity, t);
    }
  }

  private consumeVisualDelta(nowMs: number): number {
    if (!Number.isFinite(nowMs)) return 0;
    if (this.visualClockMs === undefined) {
      this.visualClockMs = nowMs;
      return 0;
    }
    const delta = Math.min(0.1, Math.max(0, (nowMs - this.visualClockMs) / 1000));
    this.visualClockMs = nowMs;
    return delta;
  }

  private presentationAge(entity: DroppedItemEntity, alpha: number): number {
    if (entity.replica) return entity.visualSpinSeconds;
    return entity.previousAgeSeconds + (entity.ageSeconds - entity.previousAgeSeconds) * alpha;
  }

  private syncVisual(entity: DroppedItemEntity, alpha = 1): void {
    if (!entity.visual) return;
    const visual = interpolateVec3(
      entity.previousPosition.x,
      entity.previousPosition.y,
      entity.previousPosition.z,
      entity.position.x,
      entity.position.y,
      entity.position.z,
      alpha,
    );
    const age = this.presentationAge(entity, alpha);
    const motion = DroppedItemManager.visualMotion(age, entity.bobPhase, entity.onGround);
    this.host.setPosition(
      entity.visual,
      visual.x,
      visual.y + ITEM_HEIGHT * 0.5 + motion.bob,
      visual.z,
    );
    this.host.setRotation(entity.visual, 0, motion.yaw, 0);
    this.host.applyLight(
      entity.visual,
      this.world,
      visual.x,
      visual.y,
      visual.z,
      ITEM_HEIGHT,
    );
  }

  private mergeSpawnIntoNearby(
    incoming: ItemStack,
    position: Vec3Like,
    spawnQuestCredit = true,
  ): DroppedItemEntity | undefined {
    const maximum = getItemDefinition(incoming.itemId).maxStack;
    for (const entity of this.itemsById.values()) {
      if (entity.lockMerge || entity.replica) continue;
      if (!canStacksMerge(entity.stack, incoming)) continue;
      if (entity.questCredit !== (spawnQuestCredit ?? true)) continue;
      if (entity.position.distanceToSquared(position) > this.mergeRadiusSquared) continue;
      const space = maximum - entity.stack.count;
      if (space < incoming.count) continue;
      entity.stack = { ...entity.stack, count: entity.stack.count + incoming.count };
      entity.pickupDelaySeconds = Math.max(entity.pickupDelaySeconds, this.defaultPickupDelay * 0.5);
      this.updateCountScale(entity);
      return entity;
    }
    return undefined;
  }

  private mergeNearby(): void {
    const entities = [...this.itemsById.values()];
    for (let sourceIndex = 0; sourceIndex < entities.length; sourceIndex += 1) {
      const target = entities[sourceIndex];
      if (!target || !this.itemsById.has(target.id) || target.lockMerge || target.replica) continue;
      const maximum = getItemDefinition(target.stack.itemId).maxStack;
      if (target.stack.count >= maximum) continue;
      for (let incomingIndex = sourceIndex + 1; incomingIndex < entities.length; incomingIndex += 1) {
        const incoming = entities[incomingIndex];
        if (!incoming || !this.itemsById.has(incoming.id) || incoming.lockMerge || incoming.replica) continue;
        if (!canStacksMerge(target.stack, incoming.stack)) continue;
        if (target.questCredit !== incoming.questCredit) continue;
        if (target.position.distanceToSquared(incoming.position) > this.mergeRadiusSquared) continue;
        const moved = Math.min(maximum - target.stack.count, incoming.stack.count);
        if (moved <= 0) break;
        target.stack = { ...target.stack, count: target.stack.count + moved };
        target.ageSeconds = Math.min(target.ageSeconds, incoming.ageSeconds);
        target.pickupDelaySeconds = Math.max(target.pickupDelaySeconds, incoming.pickupDelaySeconds);
        if (moved === incoming.stack.count) this.removeEntity(incoming, 'merged');
        else incoming.stack = { ...incoming.stack, count: incoming.stack.count - moved };
        this.updateCountScale(target);
        if (target.stack.count >= maximum) break;
      }
    }
  }

  private updateCountScale(entity: DroppedItemEntity): void {
    if (!entity.visual) return;
    this.host.updateDroppedItem(entity.visual, entity.stack.itemId, entity.stack.count, getItemEnchantment(entity.stack) !== undefined);
    const maximum = getItemDefinition(entity.stack.itemId).maxStack;
    const fullness = maximum <= 1 ? 0 : entity.stack.count / maximum;
    this.host.setScalarScale(entity.visual, 0.9 + Math.min(0.22, fullness * 0.22));
  }

  private evictOldest(): void {
    let oldest: DroppedItemEntity | undefined;
    for (const entity of this.itemsById.values()) {
      if (!oldest || entity.ageSeconds > oldest.ageSeconds) oldest = entity;
    }
    if (oldest) this.removeEntity(oldest, 'capacity');
  }

  private removeEntity(entity: DroppedItemEntity, reason: DroppedItemRemovalReason): void {
    if (!this.itemsById.delete(entity.id)) return;
    const queued = this.visualQueue.indexOf(entity);
    if (queued >= 0) this.visualQueue.splice(queued, 1);
    if (entity.visual) this.host.detach(entity.visual);
    this.options.onRemove?.(entity, reason);
  }

  private enqueueOrAttachVisual(entity: DroppedItemEntity): void {
    if (!this.host.hasVisuals) return;
    if (this.visualQueue.length === 0 && this.immediateVisualsLeft > 0) {
      this.immediateVisualsLeft -= 1;
      this.attachVisual(entity);
      return;
    }
    this.visualQueue.push(entity);
  }

  private realizeQueuedVisuals(limit: number): void {
    let created = 0;
    while (this.visualQueue.length > 0 && created < limit) {
      const entity = this.visualQueue.shift();
      if (!entity || !this.itemsById.has(entity.id) || entity.visual) continue;
      this.attachVisual(entity);
      created += 1;
    }
  }

  private attachVisual(entity: DroppedItemEntity): void {
    if (entity.visual || !this.host.hasVisuals) return;
    const visual = this.host.createDroppedItem(entity.stack.itemId, entity.stack.count, getItemEnchantment(entity.stack) !== undefined);
    if (!visual) return;
    entity.visual = visual;
    this.host.attach(visual);
    this.updateCountScale(entity);
    this.syncVisual(entity, 1);
  }

  private acceptedCount(decision: PickupDecision, available: number): number {
    if (decision === true) return available;
    if (decision === false || decision === undefined || !Number.isFinite(decision)) return 0;
    return Math.max(0, Math.min(available, Math.floor(decision)));
  }

  private allocateId(requested: string | undefined): string {
    if (requested && !this.itemsById.has(requested)) {
      const numericSuffix = Number(requested.split('-').at(-1));
      if (Number.isFinite(numericSuffix)) this.idCounter = Math.max(this.idCounter, numericSuffix);
      return requested;
    }
    let id: string;
    do {
      this.idCounter += 1;
      id = `item-${this.idCounter}`;
    } while (this.itemsById.has(id));
    return id;
  }

  private validTuple(tuple: readonly number[]): tuple is readonly [number, number, number] {
    return tuple.length === 3 && tuple.every(Number.isFinite);
  }

  private normalizedEnvironmentHealth(value: number | undefined): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return DROPPED_ITEM_MAX_HEALTH;
    return Math.max(1, Math.min(DROPPED_ITEM_MAX_HEALTH, Math.floor(value)));
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('DroppedItemManager has been disposed');
  }
}
