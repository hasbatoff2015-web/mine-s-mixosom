import {decorOf} from '../src/blocks/decor';
import {clearTallDecor} from '../src/gameplay/useInteraction';
import { isBed } from '../src/blocks/decor';
import { entityInterest } from './entityInterest';
import type { CommittedCraft } from '../src/crafting/types';
import { deliverHarvestStacks } from '../src/enchanting/harvest';
import {
  enchantedMeleeDamage,
  fireAspectIgniteTicks,
  miningProgressForStack,
  toolHasMagnetism,
} from '../src/enchanting/effects';
import { MEGA_ZOMBIE_DEATH_FIREWORK_FLIGHTS, megaZombieLootMotion } from '../src/entities/megaZombie';
import { splitMegaZombieStacks } from '../src/entities/megaZombieLoot';
import { aabbFromBody } from '../src/combat/fireSources';
import { DROPPED_ITEM_HEIGHT, DROPPED_ITEM_WIDTH } from '../src/entities/DroppedItemManager';
import { pressurePlateActivationKeys, type PressureBody } from '../src/redstone/pressurePlates';
import { Vec3, type Vec3Like } from '../src/math/vec3';
import { clearMiningLock, survivalFinishLockReject } from './miningLock';
import { clearCarryState, replaceCarryState } from './carryState';
import {
  collectiblePaintingDroppedStack,
  ensureInventoryInstanceIds,
  ensureItemInstanceId,
  readItemInstanceId,
  requiresUniqueItemIdentity,
  withItemInstanceId,
} from '../src/inventory/itemInstance';
import { isSharedWorldChestBlock } from '../src/inventory/portalChest';
import {
  BlockId,
  getBlockDefinition,
  isSlabBlock,
  miningToolFromItemId,
  canHarvestBlock,
  type BlockRenderState,
} from '../src/blocks';
import type { DimensionId } from '../src/world/dimension';
import {
  completeMeleeAttack,
  CombatSystem,
  PlayerArrowManager,
  flamingArrowBlockHit,
  resolvePlayerAttackTarget,
} from '../src/combat';
import {
  FIXED_DT,
  PLAYER_NET_REACH,
  PLAYER_REACH,
  blockKey,
  clamp,
  isValidWorldY,
} from '../src/core/constants';
import { gameplayMayMutateBlock, isPlayerCenterInsidePlayableWorld } from '../src/world/worldBorder';
import { clearAnnouncementOccupancy } from '../src/world/announcementBoard';
import {
  applesForBrokenLeaves,
  clearDoorBlocks,
  doorHalves,
  daylightFactor,
  DEATH_DROP_SCATTER_MULTIPLIER,
  dropScatterVelocity,
  dropScatterOrigin,
  isLeafBlock,
  performUseHeld,
  placeBlockAt,
  rollBrokenBlockDrops,
  systemRandomFn,
  tickGameplayKernel,
  type UseSimulationContext,
} from '../src/gameplay';
import {
  DroppedItemManager,
  FallingBlockManager,
  HeadlessEntityHost,
  MinecartManager,
  MobManager,
  dropsForBrokenMinecart,
  extraMinecartOccupants,
  findMinecartPassenger,
  minecartDismountFromSprint,
  igniteMinecartTntFromFireArrow,
  PET_INTERACT_REACH,
  fallbackCatVariant,
  fallbackWolfCoat,
  isPetKind,
  raycastMobTarget,
  type MobEntity,
  type MobRemovalReason,
  type RewoundMobPose,
} from '../src/entities';
import { Inventory, createItemStack, damageItem, type ItemStack, type PortalChestInventory } from '../src/inventory';
import { applyInventoryUiAction, isManualDropAction, type InventoryWindow } from '../src/inventory/inventoryUiAction';
import { ItemId, collectiblePaintingDropItemId, losesDurabilityWhenBreakingBlocks, tryGetItemDefinition } from '../src/items';
import { fillBucketWithMilk } from '../src/items/bucketInteraction';
import { WhMarks } from '../src/combat/WhMarks';
import { FireworkManager, fireworkFlight } from '../src/entities/FireworkManager';
import type { ArrowKind } from '../src/combat/PlayerArrowManager';
import { FarmingSystem, farmingDropsForBlock } from '../src/farming';
import { enchantmentFlowerDrops } from '../src/world/enchantmentFlower';
import { PlayerController } from '../src/player';
import { RedstoneSystem } from '../src/redstone';
import {
  defaultSlabType,
} from '../src/world/blockGeometry';
import { SurvivalSystem } from '../src/survival';
import { ExplosionQueue } from '../src/world/ExplosionQueue';
import type { DestroyedBlock } from '../src/world/Explosion';
import { getTntProfile } from '../src/world/tnt';
import { volumeContains, type SelectionVolume } from './services/selection';
import { isFluidBlock } from '../src/world/fluids';
import type { VoxelHit, VoxelWorld } from '../src/world/World';
import {
  bedOtherCell,
  bedRestPosition,
  clearBedBlocks,
  findBedOccupant,
  isMatchingBedHalf,
  resolveBedRest,
  type BedRestState,
} from '../src/world/bed';
import { rayAabbDistance } from '../src/world/collision';
import type { ClientInputMessage, ClientInventoryActionMessage, EntitySnapshot, GameMode, NetworkEntityEvent, WorldSoundEvent } from '../shared/protocol';
import type { BlockTargetIntent, CombatActionDiagnostics, EntityUseAction } from '../shared/playerActions';
import type { ActionPoseSample } from '../shared/actionPoseHistory';
import { resolveActionEye } from '../shared/actionPoseHistory';
import { viewDirectionFromLook } from '../src/player/localAim';
import {
  validateBlockTargetIntent,
  type ActionEye,
} from '../src/gameplay/actionValidation';
import type { EventBus } from './events';
import { explosionsAllowed, pvpAllowed, type ServerMode } from './config';
import { bowDebug } from './log';
import type { WorldSnapshot } from '../src/save/types';
import { combatPoseAtTick, type CombatPoseSample, type RewoundCombatPose } from './combatPoseHistory';

export const ENTITY_INTEREST_RADIUS = 48;
const INTEREST_SQ = ENTITY_INTEREST_RADIUS * ENTITY_INTEREST_RADIUS;
export const ENTITY_SNAPSHOT_CAP = 96;

export function packEntitySnapshots(
  groups: {
    readonly arrows?: readonly EntitySnapshot[];
    readonly fireworks?: readonly EntitySnapshot[];
    readonly tnt?: readonly EntitySnapshot[];
    readonly falling?: readonly EntitySnapshot[];
    readonly minecarts?: readonly EntitySnapshot[];
    readonly mobs?: readonly EntitySnapshot[];
    readonly items?: readonly EntitySnapshot[];
  },
  cap = ENTITY_SNAPSHOT_CAP,
): EntitySnapshot[] {
  return [
    ...(groups.arrows ?? []),
    ...(groups.fireworks ?? []),
    ...(groups.tnt ?? []),
    ...(groups.falling ?? []),
    ...(groups.minecarts ?? []),
    ...(groups.mobs ?? []),
    ...(groups.items ?? []),
  ].slice(0, cap);
}

export { daylightFactor, rollBlockDropCount } from '../src/gameplay';

const PVP_CRITICAL_HORIZONTAL_KNOCKBACK_MULTIPLIER = 1.5;

export interface GameplayPlayer {
  restingBed?: BedRestState;
  readonly id: string;
  readonly dimension?: DimensionId;
  readonly name?: string;
  connected: boolean;
  connectionLost?: boolean;
  readonly controller: PlayerController;
  readonly inventory: Inventory;
  readonly portalChest: PortalChestInventory;
  readonly survival: SurvivalSystem;
  readonly combat: CombatSystem;
  gamemode: GameMode;
  selectedSlot: number;
  cursor: ItemStack | null;
  craftSlots: Array<ItemStack | null>;
  /** Present on authoritative players. Test doubles may omit it. */
  carryRevision?: number;
  window: InventoryWindow;
  ridingCartId?: string;
  miningTarget?: { x: number; y: number; z: number; blockId?: BlockId };
  presentSwing?(): void;
  currentHurtSeq?(): number;
  miningProgress: number;
  miningStartCommandSeq?: number;
  bowUseTicks: number;
  foodUseTicks: number;
  useStartCommandSeq?: number;
  useSelectedSlot?: number;
  useItemId?: string;
  foodUseBoundaryCommandConfirmed?: boolean;
  bowUseBoundaryCommandConfirmed?: boolean;
  lastUse: boolean;
  lastSprint: boolean;
  vehicleForward: number;
  inventoryDirty: boolean;
  lastInput?: ClientInputMessage;
  appliedCommandSeq?: number;
  actionPoseHistory?: ActionPoseSample[];
  combatPoseHistory?: CombatPoseSample[];
  /** True after death loot has been emitted for the current death. */
  deathLootDropped?: boolean;
  /**
   * Leaves broken toward the next apple, in 0..4.
   * Per player, authoritative, not a client prediction counter.
   */
  leafBreaksTowardApple?: number;
  pendingSignEdit?: { x: number; y: number; z: number };
  pendingAnnouncement?: { x: number; y: number; z: number };
}

export interface BowReleaseBoundary {
  readonly eyeX: number;
  readonly eyeY: number;
  readonly eyeZ: number;
  readonly selectedSlot: number;
  readonly itemId: string;
  readonly drawTicks: number;
}

export interface GameplayMetrics {
  tickMs: number;
  maxTickMs: number;
  entities: number;
  blockChanges: number;
}

export type SequencedMeleeTarget =
  | {
    readonly kind: 'player';
    readonly player: GameplayPlayer;
    readonly pose: RewoundCombatPose;
    readonly requestedRenderTick: number;
  }
  | {
    readonly kind: 'mob';
    readonly mob: MobEntity;
    readonly pose: RewoundMobPose;
    readonly requestedRenderTick: number;
  };

export interface SequencedMeleeOptions {
  readonly presentedEye?: boolean;
  readonly cartId?: string;
  readonly attackerPose: CombatPoseSample;
  readonly target?: SequencedMeleeTarget;
  /** Missing player hint preserves mob/minecart/block attacks, without target fallback. */
  readonly allowCurrentPlayerTargets?: boolean;
  /**
   * Click-time look from the action packet. Eye position stays on attackerPose.
   * Omit to use the command-boundary look (legacy / non-sequenced path).
   */
  readonly clickLook?: { readonly yaw: number; readonly pitch: number };
  /**
   * Click-time hotbar slot. The server reads its own inventory there.
   * Geometry stays on `attackerPose`; this does not trust a client item id.
   */
  readonly itemSlot?: number;
  /**
   * When true, the attacker plays authoritative melee feedback directly from
   * `action_result`, so omit the attacker from the broadcast `combat.hit`
   * world sound to eliminate duplicate audio.
   */
  readonly suppressAttackerWorldSound?: boolean;
}

export interface ServerWorldSoundEvent extends WorldSoundEvent {
  readonly excludePlayerIds?: readonly string[];
}

export class ServerGameplay {
  readonly host = new HeadlessEntityHost();
  readonly drops: DroppedItemManager;
  readonly falling: FallingBlockManager;
  readonly mobs: MobManager;
  readonly minecarts: MinecartManager;
  readonly arrows: PlayerArrowManager;
  readonly fireworks: FireworkManager;
  mobDeathListener?: (mob: MobEntity) => void;
  mobRemovedListener?: (mob: MobEntity, reason: MobRemovalReason) => void;
  readonly whMarks = new WhMarks();
  readonly redstone: RedstoneSystem;
  readonly farming: FarmingSystem;
  readonly explosions = new ExplosionQueue();
  readonly random = systemRandomFn;
  /** Authoritative rules for this process. Default keeps existing Anarchy behavior. */
  serverMode: ServerMode = 'anarchy';
  /** WorldInstance binds operator rights and the per-world board cap. Missing denies placement. */
  allowAnnouncement?: (playerId: string, dimension: DimensionId) => 'ok' | 'denied' | 'limit';
  mayOpenAnnouncement?: (playerId: string) => boolean;
  onAnnouncementPlaced?: (
    board: { id: string; x: number; y: number; z: number; facing: import('../src/blocks').HorizontalFacing },
    dimension: DimensionId,
  ) => void;
  /** This gameplay instance is bound to one world. Spatial events carry that world. */
  readonly dimension: DimensionId;
  /** Regular /claim volumes; block-claims are filtered by TNT profile instead. */
  loadRegularClaimVolumes?: () => readonly SelectionVolume[];
  /** Extra per-voxel explosion deny (active world-event area). */
  isExplosionProtected?: (x: number, y: number, z: number) => boolean;
  /** Live authoritative players; occupancy is derived from `restingBed` / `ridingCartId`. */
  listPlayers?: () => Iterable<GameplayPlayer>;
  lastTickMs = 0;
  onPersistentStateChanged?: () => void;
  /** Accepted survival harvest drop. Scanning must not call this again. */
  onAcceptedBlockDrop?: (itemId: string, count: number, sourceId: string, playerId?: string) => void;
  /** Fired only after the inventory actually accepted items. */
  onInventoryItemAccepted?: (playerId: string, itemId: string, count: number, sourceId: string) => void;
  /** A new monitored stack from boss loot or a detached block. Not a moved stack. */
  onProducedResource?: (itemId: string, count: number) => void;
  onCraftedResource?: (commit: CommittedCraft) => void;
  onCreativeResource?: (previous: ItemStack | null, next: ItemStack | null) => void;
  /** After survival death loot is spawned once. Duels bind these exact entity ids. */
  onDeathLoot?: (player: GameplayPlayer, droppedIds: readonly string[]) => void;
  /** Reject every manual world drop before the inventory mutates. */
  blocksManualItemDrop?: (playerId: string) => boolean;
  /** Loot-window winner is immune to blast damage. */
  suppressIncomingDamage?: (playerId: string) => boolean;
  /**
   * Pair check. True only when this attacker or this victim is in post-teleport safety.
   * A protected player does not disable PvP for everyone else nearby.
   */
  blocksPlayerStrike?: (attackerId: string, victimId: string) => boolean;
  /** Called only after a player melee or projectile hit has actually landed. */
  notePlayerStrike?: (attackerId: string, victimId: string) => void;
  private pendingUseReject: string | undefined;
  private lastVehicleEnterReject: string | undefined;
  maxTickMs = 0;
  private readonly blockDelta = new Map<string, { x: number; y: number; z: number; blockId: number }>();
  private activePressurePlates = new Set<string>();
  private readonly tmpEye = new Vec3();
  private readonly tmpDir = new Vec3();
  private readonly pendingEntityEvents: NetworkEntityEvent[] = [];
  private readonly pendingWorldSounds: ServerWorldSoundEvent[] = [];

  constructor(
    readonly world: VoxelWorld,
    readonly events: EventBus,
    private readonly flushPlayerLife?: (player: GameplayPlayer) => void,
    private readonly worldSpawn?: () => readonly [number, number, number],
    private readonly onBlockReplaced?: (x: number, y: number, z: number) => void,
    options?: { readonly maxTamedPets?: number; readonly spawnProfile?: 'overworld' | 'nether' },
  ) {
    this.dimension = options?.spawnProfile === 'nether' ? 'nether' : 'overworld';
    this.fireworks = new FireworkManager(world, (event, p) => this.emitWorldSound(event, p.x, p.y, p.z));
    world.deferredLighting = false;
    world.onCommittedBlocks = (changes) => {
      for (const change of changes) {
        if(change.previous===BlockId.Barrel)this.closeContainerViewers('chest',change.x,change.y,change.z);
        this.onBlockReplaced?.(change.x, change.y, change.z);
        this.noteBlockDelta(change.x, change.y, change.z, change.block);
        if (isFluidBlock(change.block) || isFluidBlock(change.previous)) {
          this.events.emit('fluidUpdate', {
            x: change.x, y: change.y, z: change.z, blockId: change.block,
          });
        }
      }
      if (changes.length > 0) this.redstone?.notifyBlocksChanged(changes);
    };
    world.onCommittedBlockState = (change) => {
      this.noteBlockDelta(change.x, change.y, change.z, change.block);
    };
    const host = this.host;
    world.onDecorDrop=(stack,x,y,z)=>this.spawnDroppedStack(stack,new Vec3(x+.5,y+.35,z+.5));
    this.drops = new DroppedItemManager(host, world);
    this.falling = new FallingBlockManager(host, world);
    this.mobs = new MobManager(host, world, {
      random: this.random,
      ...(options?.spawnProfile ? { spawnProfile: options.spawnProfile } : {}),
      ...(options?.maxTamedPets !== undefined ? { maxTamedPets: options.maxTamedPets } : {}),
      onHurt: (mob) => this.pushEntityEvent(mob.id, 'hurt'),
      onDeath: (mob) => {
        this.pushEntityEvent(mob.id, 'death');
        this.mobDeathListener?.(mob);
      },
      onRemove: (mob, reason) => {
        this.mobRemovedListener?.(mob, reason);
      },
      onProjectileSpawn: (event) => this.pushEntityEvent(event.projectileId, 'projectile_spawn'),
      onProjectileRemove: (id) => this.pushEntityEvent(id, 'projectile_hit'),
      onPersistentStateChanged: () => this.onPersistentStateChanged?.(),
      allowSpawn: (kind, x, y, z) => {
        const event = this.events.createMobSpawn(kind, x, y, z, this.dimension);
        this.events.emit('mobSpawn', event);
        return !event.cancelled;
      },
    });
    this.minecarts = new MinecartManager(host, world);
    this.arrows = new PlayerArrowManager(host, world, this.mobs, {
      minecarts: this.minecarts,
      random: this.random,
      onBlockHit: (x, y, z, flaming) => {
        this.events.emit('projectileHit', { entityId: 'projectile', x, y, z });
        this.emitWorldSound('arrow.hit', x + 0.5, y + 0.5, z + 0.5);
        if (flaming && flamingArrowBlockHit(this.world.getBlock(x, y, z, false)) === 'prime_tnt') {
          this.redstone.primeTnt(x, y, z);
        }
      },
      onMinecartHit: (cart, flaming) => {
        if (flaming) igniteMinecartTntFromFireArrow(this.minecarts, this.redstone, cart);
      },
      onSpawn: (id) => this.pushEntityEvent(id, 'projectile_spawn'),
      onRemove: (id) => this.pushEntityEvent(id, 'projectile_hit'),
      onMobHit: (accepted, position, mob, ownerId) => {
        if (accepted) this.emitWorldSound('combat.hit', position.x, position.y + 0.9, position.z);
        if (accepted && mob && !mob.alive && ownerId) {
          this.events.emit('entityDeath', {
            entityId: mob.id,
            cause: 'projectile',
            playerId: ownerId,
            attackerId: ownerId,
            mobKind: mob.kind,
            economyInstanceId: mob.economyInstanceId,
          });
        }
      },
    });
    this.redstone = new RedstoneSystem(world, {
      onTntPrimed: ({ position: p }) => this.emitWorldSound('tnt.prime', p.x, p.y + 0.5, p.z),
    });
    this.farming = new FarmingSystem(world, { random: this.random });
  }

  consumeBlockChanges(): Array<{ x: number; y: number; z: number; blockId: number; state?: BlockRenderState }> {
    const list: Array<{ x: number; y: number; z: number; blockId: number; state?: BlockRenderState }> = [];
    for (const pending of this.blockDelta.values()) {
      const blockId = this.world.getBlock(pending.x, pending.y, pending.z, false);
      const state = this.world.getBlockState(pending.x, pending.y, pending.z);
      list.push(state
        ? { x: pending.x, y: pending.y, z: pending.z, blockId, state }
        : { x: pending.x, y: pending.y, z: pending.z, blockId });
    }
    this.blockDelta.clear();
    return list;
  }

  private noteBlockDelta(x: number, y: number, z: number, blockId: number): void {
    this.blockDelta.set(`${x},${y},${z}`, { x, y, z, blockId });
  }

  consumeEntityEvents(): NetworkEntityEvent[] {
    const events = this.pendingEntityEvents.splice(0);
    return events;
  }

  consumeWorldSounds(): ServerWorldSoundEvent[] {
    return this.pendingWorldSounds.splice(0);
  }

  emitWorldSound(
    event: string,
    x: number,
    y: number,
    z: number,
    options?: {
      readonly pitch?: number;
      readonly volume?: number;
      readonly excludePlayerIds?: readonly string[];
    },
  ): void {
    if (this.pendingWorldSounds.length >= 32) return;
    this.pendingWorldSounds.push({
      event,
      x,
      y,
      z,
      ...(options?.pitch !== undefined ? { pitch: options.pitch } : {}),
      ...(options?.volume !== undefined ? { volume: options.volume } : {}),
      ...(options?.excludePlayerIds && options.excludePlayerIds.length > 0
        ? { excludePlayerIds: options.excludePlayerIds }
        : {}),
    });
  }

  private pushEntityEvent(entityId: string, kind: NetworkEntityEvent['kind']): void {
    this.pendingEntityEvents.push({ entityId, kind });
  }

  lookupEntity(id: string): { id: string; kind: 'mob' | 'minecart' | 'item' | 'falling' } | undefined {
    if (this.mobs.get(id)) return { id, kind: 'mob' };
    if (this.minecarts.get(id)) return { id, kind: 'minecart' };
    if (this.drops.get(id)) return { id, kind: 'item' };
    if (this.falling.get(id)) return { id, kind: 'falling' };
    return undefined;
  }

  tick(
    players: readonly GameplayPlayer[],
    dt: number,
    host: { readonly tickPlayers: () => void; readonly trace?: string[] },
  ): GameplayMetrics {
    const started = performance.now();
    const connected = players.filter((player) => player.connected);
    const focus = connected[0]?.controller.position;
    if (focus) this.world.setViewCenter(focus.x, focus.z, 8);

    tickGameplayKernel({
      tickWorld: () => {
        this.world.tick();
      },
      tickFarming: () => {
        this.farming.tick(connected.map((player) => ({
          x: player.controller.position.x,
          z: player.controller.position.z,
        })));
      },
      tickFalling: () => {
        for (const spawn of this.world.consumeFallingBlocks()) {
          this.falling.spawn(spawn.block, spawn.x, spawn.y, spawn.z);
        }
        this.falling.update(dt);
        this.processDetachedBlocks();
      },
      tickPlayers: () => {
        host.tickPlayers();
      },
      tickPlayerActions: () => {
        // Mining/use hold stay next to physics in WorldInstance.tickConnectedPlayers.
      },
      tickProjectiles: () => {
        this.arrows.tick(dt, this.arrowTickOptions(connected));
        this.fireworks.tick();
      },
      tickVehicles: () => {
        for (const player of connected) {
          if (player.gamemode === 'survival') {
            this.arrows.tryCollect(player.controller.aabb, {
              mode: player.gamemode,
              addItem: (itemId, count) => {
                const leftover = player.inventory.addItem(itemId, count);
                if (leftover < count) player.inventoryDirty = true;
                return leftover;
              },
            });
          }
          this.minecarts.tryPushFromPlayer(player.controller, player.ridingCartId);
        }

        this.reconcileMinecartOccupancy();
        const controls = new Map<string, { throttle: number; riderYaw: number }>();
        for (const player of connected) {
          const cartId = player.ridingCartId;
          if (!cartId || controls.has(cartId)) continue;
          const ridingCart = this.minecarts.get(cartId);
          const steer = Boolean(ridingCart && this.minecarts.isOnRail(ridingCart));
          controls.set(cartId, {
            throttle: steer ? player.vehicleForward : 0,
            riderYaw: player.controller.yaw,
          });
        }
        this.minecarts.update(dt, { controls });
        for (const boom of this.minecarts.consumeExplosions()) {
          this.enqueueExplosion(
            boom.position.x, boom.position.y, boom.position.z, boom.radius, boom.power, boom.blockId,
          );
          this.releaseAllFromCart(boom.id, false);
        }
      },
      tickMobs: () => {
        this.mobs.update(dt, {
          players: connected.map((player) => ({
            id: player.id,
            position: player.controller.position,
            eyePosition: player.controller.eyePosition(),
            alive: !player.survival.dead,
            targetable: player.gamemode === 'survival' && !player.survival.invisible,
            heldItemId: player.inventory.getSlot(player.selectedSlot)?.itemId,
            ...(player.name ? { name: player.name } : {}),
          })),
          daylight: daylightFactor(this.world.timeOfDay),
        });
      },
      handleMobEvents: () => {
        for (const drop of this.mobs.consumeDrops()) {
          this.drops.spawn(drop.stack, drop.position, { velocity: drop.velocity });
        }
        for (const event of this.mobs.consumePlayerDamage()) {
          const victim = connected.find((player) => player.id === event.targetPlayerId);
          if (!victim || victim.gamemode !== 'survival' || victim.survival.dead || victim.connectionLost) continue;
          if (this.suppressIncomingDamage?.(victim.id)) continue;
          const damageEvent = this.events.createPlayerDamage(
            victim.id,
            event.amount,
            event.source,
            event.attackerPlayerId,
          );
          this.events.emit('playerDamage', damageEvent);
          if (damageEvent.cancelled) continue;
          const result = victim.survival.damage(event.amount, event.source === 'arrow' ? 'projectile' : 'melee', {
            armor: victim.inventory,
          });
          this.events.emit('playerDamaged', {
            playerId: victim.id,
            amount: event.amount,
            cause: event.source,
            ...(event.attackerPlayerId ? { attackerId: event.attackerPlayerId } : {}),
          });
          if (result.accepted && event.attackerPlayerId && event.attackerPlayerId !== victim.id) {
            this.notePlayerStrike?.(event.attackerPlayerId, victim.id);
          }
          if (victim.survival.dead) {
            this.events.emit('entityDeath', {
              entityId: victim.id,
              cause: event.source,
              playerId: victim.id,
              deathEventId: victim.survival.deathEventId,
            });
          }
          if (result.fullHurt) {
            this.mobs.assignOwnedWolfTarget(victim.id, event.mobId, 'mob', 'defend');
          }
          if (result.fullHurt && event.source === 'melee') {
            victim.controller.receiveMeleeKnockback({
              x: victim.controller.position.x - event.position.x,
              z: victim.controller.position.z - event.position.z,
            });
          } else if (result.fullHurt && event.knockback) {
            victim.controller.velocity.add(event.knockback);
          }
          this.respawnIfDead(victim);
        }
        for (const boom of this.mobs.consumeExplosions()) {
          this.enqueueExplosion(boom.position.x, boom.position.y, boom.position.z, boom.radius, boom.power);
        }
      },
      tickPreDropSupport: () => {
        // Extra support after mid-tick explosions is a singleplayer-only pass.
      },
      tickDrops: () => {
        this.drops.update(dt);
        for (const player of connected) this.collectFor(player);
      },
      tickRedstone: () => {
        this.updateRedstone(connected);
      },
      processExplosions: () => {
        this.processExplosions(connected);
      },
    }, host.trace);

    const elapsed = performance.now() - started;
    this.lastTickMs = elapsed;
    this.maxTickMs = Math.max(this.maxTickMs, elapsed);
    return {
      tickMs: elapsed,
      maxTickMs: this.maxTickMs,
      entities: this.drops.count + this.mobs.count + this.minecarts.count
        + this.arrows.count + this.falling.count + this.redstone.primedTntCount,
      blockChanges: this.blockDelta.size,
    };
  }

  collectFor(player: GameplayPlayer): number {
    if (player.survival.dead || player.gamemode === 'spectator') return 0;
    return this.drops.collectNearby(player.controller.position, (stack, entity) => {
      const event = this.events.createItemPickup(player.id, entity.id, stack.itemId, stack.count);
      this.events.emit('itemPickup', event);
      if (event.cancelled) return 0;
      const stamped = ensureItemInstanceId(stack, () => globalThis.crypto.randomUUID());
      if (stamped !== stack) (entity as { stack: ItemStack }).stack = stamped;
      const remainder = player.inventory.add(stamped);
      const accepted = stack.count - (remainder?.count ?? 0);
      if (accepted > 0) {
        player.inventoryDirty = true;
        this.emitWorldSound('item.pickup', entity.position.x, entity.position.y, entity.position.z);
        const left = remainder?.count ?? 0;
        if (entity.questCredit !== false) {
          this.onInventoryItemAccepted?.(player.id, stamped.itemId, accepted, `pickup:${entity.id}:${player.id}:${left}:${accepted}`);
        }
      }
      return accepted;
    });
  }

  dropFromPlayer(player: GameplayPlayer, stack: ItemStack, options?: { readonly questCredit?: boolean }): void {
    const stamped = ensureItemInstanceId(stack, () => globalThis.crypto.randomUUID());
    const origin = player.controller.eyePosition();
    const event = this.events.createItemDrop(stamped.itemId, stamped.count, origin.x, origin.y, origin.z, player.id);
    this.events.emit('itemDrop', event);
    if (event.cancelled) return;
    this.drops.drop(stamped, origin, player.controller.viewDirection(), undefined, undefined, options?.questCredit !== false);
  }

  spawnDroppedStack(
    stack: ItemStack,
    position: Vec3,
    playerId?: string,
    options: { readonly merge?: boolean } = {},
  ): boolean {
    const stamped = ensureItemInstanceId(stack, () => globalThis.crypto.randomUUID());
    const event = this.events.createItemDrop(stamped.itemId, stamped.count, position.x, position.y, position.z, playerId);
    this.events.emit('itemDrop', event);
    if (event.cancelled) return false;
    this.drops.spawn(stamped, position, {
      velocity: new Vec3(...dropScatterVelocity(this.random)),
      ...(options.merge === false ? { merge: false } : {}),
    });
    return true;
  }

  /**
   * Survival death resources: hotbar, main inventory, armor, offhand, cursor, crafting.
   * Same scatter as a normal death. Returns the spawned entity ids (`merge: false`).
   */
  dropAllPlayerResources(player: GameplayPlayer): readonly string[] {
    const ids: string[] = [];
    const take = (stack: ItemStack | null | undefined): void => {
      if (!stack) return;
      const id = this.scatterDeathDrop(player, stack);
      if (id) ids.push(id);
    };
    for (const stack of player.inventory.slots) take(stack);
    for (const stack of Object.values(player.inventory.armor)) take(stack);
    take(player.inventory.offhand);
    take(player.cursor);
    for (const stack of player.craftSlots) take(stack);
    player.inventory.clear();
    clearCarryState(player);
    player.inventoryDirty = true;
    return ids;
  }

  removeDroppedItems(ids: readonly string[]): void {
    for (const id of ids) this.drops.remove(id);
  }

  private scatterDeathDrop(player: GameplayPlayer, stack: ItemStack): string | undefined {
    const origin = dropScatterOrigin(player.controller.position, this.random, {
      horizontalScale: DEATH_DROP_SCATTER_MULTIPLIER,
    });
    const position = new Vec3(origin[0], origin[1], origin[2]);
    const stamped = ensureItemInstanceId(stack, () => globalThis.crypto.randomUUID());
    const event = this.events.createItemDrop(stamped.itemId, stamped.count, position.x, position.y, position.z, player.id);
    this.events.emit('itemDrop', event);
    if (event.cancelled) return undefined;
    return this.drops.spawn(stamped, position, {
      velocity: new Vec3(...dropScatterVelocity(this.random, {
        horizontalScale: DEATH_DROP_SCATTER_MULTIPLIER,
      })),
      merge: false,
      pickupDelaySeconds: 1.25,
    }).id;
  }

  snapshotsNear(origin: Vec3, passengers?: ReadonlyMap<string, string>): EntitySnapshot[] {
    return this.collectSnapshots(origin,passengers);
  }

  snapshotIndex(passengers:ReadonlyMap<string,string>) {
    return entityInterest(this.collectSnapshots(undefined,passengers),ENTITY_INTEREST_RADIUS,ENTITY_SNAPSHOT_CAP);
  }

  private collectSnapshots(origin: Vec3|undefined, passengers?:ReadonlyMap<string,string>): EntitySnapshot[]{
    const inRange = (x: number, y: number, z: number): boolean => {
      if(!origin)return true;
      const dx = x - origin.x;
      const dy = y - origin.y;
      const dz = z - origin.z;
      return dx * dx + dy * dy + dz * dz <= INTEREST_SQ;
    };
    const arrows: EntitySnapshot[] = [];
    for (const arrow of this.arrows.entities) {
      if (!inRange(arrow.position.x, arrow.position.y, arrow.position.z)) continue;
      arrows.push({
        id: arrow.id, kind: 'arrow',
        x: arrow.position.x, y: arrow.position.y, z: arrow.position.z,
        vx: arrow.velocity.x, vy: arrow.velocity.y, vz: arrow.velocity.z,
        state: arrow.inGround ? 'embedded' : 'flight',
        ...(arrow.embedded ? {
          impactVx: arrow.embedded.impactVelocity.x,
          impactVy: arrow.embedded.impactVelocity.y,
          impactVz: arrow.embedded.impactVelocity.z,
        } : {}),
        onFire: arrow.flaming,
        variant: arrow.kind,
      });
    }
    for (const projectile of this.mobs.networkProjectiles()) {
      if (!inRange(projectile.x, projectile.y, projectile.z)) continue;
      arrows.push({
        id: projectile.id, kind: 'arrow',
        x: projectile.x, y: projectile.y, z: projectile.z,
        vx: projectile.vx, vy: projectile.vy, vz: projectile.vz,
        state: projectile.inGround ? 'embedded' : 'flight',
        ...(projectile.inGround ? {
          impactVx: projectile.impactVx,
          impactVy: projectile.impactVy,
          impactVz: projectile.impactVz,
        } : {}),
      });
    }
    const fireworks: EntitySnapshot[] = this.fireworks.entities
      .filter((rocket) => inRange(rocket.position.x, rocket.position.y, rocket.position.z))
      .map((rocket) => ({
        id: rocket.id, kind: 'firework',
        x: rocket.position.x, y: rocket.position.y, z: rocket.position.z,
        vx: rocket.velocity.x, vy: rocket.velocity.y, vz: rocket.velocity.z,
        variant: String(rocket.flight), state: rocket.exploded ? 'burst' : 'flight',
      }));
    const tnt: EntitySnapshot[] = [];
    for (const primed of this.redstone.primedTnt) {
      if (!inRange(primed.position.x, primed.position.y, primed.position.z)) continue;
      tnt.push({
        id: primed.id, kind: 'tnt',
        x: primed.position.x, y: primed.position.y, z: primed.position.z,
        vx: primed.velocity.x, vy: primed.velocity.y, vz: primed.velocity.z,
        primed: true, fuse: primed.fuseSeconds,
        blockId: primed.blockId,
      });
    }
    const falling: EntitySnapshot[] = [];
    for (const entity of this.falling.list) {
      if (!inRange(entity.position.x, entity.position.y, entity.position.z)) continue;
      falling.push({
        id: entity.id, kind: 'falling',
        x: entity.position.x, y: entity.position.y, z: entity.position.z,
        vx: entity.velocity.x, vy: entity.velocity.y, vz: entity.velocity.z,
        blockId: entity.block,
      });
    }
    const minecarts: EntitySnapshot[] = [];
    for (const cart of this.minecarts.entities) {
      if (!inRange(cart.position.x, cart.position.y, cart.position.z)) continue;
      minecarts.push({
        id: cart.id, kind: 'minecart',
        x: cart.position.x, y: cart.position.y, z: cart.position.z,
        yaw: cart.yaw, pitch: cart.pitch,
        vx: cart.velocity.x, vy: cart.velocity.y, vz: cart.velocity.z,
        variant: cart.variant, primed: cart.fuseTicks > 0, fuse: cart.fuseTicks,
        passengerId: passengers?.get(cart.id),
        ...(cart.variant === 'tnt'
          ? { blockId: cart.tntBlockId ?? BlockId.Tnt }
          : {}),
      });
    }
    const mobs: EntitySnapshot[] = [];
    for (const mob of this.mobs.entities) {
      if (mob.kind !== 'mega_zombie' && !inRange(mob.position.x, mob.position.y, mob.position.z)) continue;
      mobs.push({
        id: mob.id, kind: 'mob',
        x: mob.position.x, y: mob.position.y, z: mob.position.z, yaw: mob.facingYaw,
        vx: mob.velocity.x, vy: mob.velocity.y, vz: mob.velocity.z,
        mobKind: mob.kind, health: mob.health, maxHealth: mob.definition.maxHealth,
        onFire: mob.isOnFire, hurt: mob.hurtFlashSeconds > 0, state: mob.state,
        ...(mob.ownerId ? { ownerId: mob.ownerId } : {}),
        ...(mob.sitting ? { sitting: true } : {}),
        ...(mob.kind === 'cat' ? { variant: fallbackCatVariant(mob.catVariant) } : {}),
        ...(mob.kind === 'wolf' ? { variant: fallbackWolfCoat(mob.wolfCoat) } : {}),
        ...(mob.angry ? { angry: true } : {}),
        ...(mob.kind === 'creeper' ? { fuse: mob.fuseSeconds } : {}),
        ...(mob.boss && mob.state === 'attack' ? {
          bossStrike: mob.boss.strikes,
          bossStrikeAge: mob.definition.attackCooldownSeconds - mob.attackCooldownSeconds,
        } : {}),
        ...(mob.kind === 'mega_zombie' && mob.boss?.configuredSpawn ? {
          anchorX: mob.boss.configuredSpawn.x,
          anchorY: mob.boss.configuredSpawn.y,
          anchorZ: mob.boss.configuredSpawn.z,
        } : {}),
      });
    }
    const bossIndex = mobs.findIndex((snapshot) => snapshot.mobKind === 'mega_zombie');
    if (bossIndex > 0) {
      const [boss] = mobs.splice(bossIndex, 1);
      if (boss) mobs.unshift(boss);
    }
    const items: EntitySnapshot[] = [];
    for (const item of this.drops.entities) {
      if (!inRange(item.position.x, item.position.y, item.position.z)) continue;
      items.push({
        id: item.id, kind: 'item',
        x: item.position.x, y: item.position.y, z: item.position.z,
        vx: item.velocity.x, vy: item.velocity.y, vz: item.velocity.z,
        itemId: item.stack.itemId, count: item.stack.count,
      });
    }
    const packed = packEntitySnapshots({ arrows, fireworks, tnt, falling, minecarts, mobs, items }, origin ? ENTITY_SNAPSHOT_CAP : Infinity);
    const boss = mobs.find((snapshot) => snapshot.mobKind === 'mega_zombie');
    if (boss && !packed.some((snapshot) => snapshot.id === boss.id)) {
      return [boss, ...packed.slice(0, ENTITY_SNAPSHOT_CAP - 1)];
    }
    return packed;
  }

  scatterBossLoot(stacks: readonly ItemStack[], origin: Vec3Like): string[] {
    const ids: string[] = [];
    for (const stack of splitMegaZombieStacks(stacks, this.random)) {
      const motion = megaZombieLootMotion(this.random);
      const position = new Vec3(origin.x + motion.x, origin.y + motion.y, origin.z + motion.z);
      const event = this.events.createItemDrop(stack.itemId, stack.count, position.x, position.y, position.z);
      this.events.emit('itemDrop', event);
      if (event.cancelled) continue;
      ids.push(this.drops.spawn(stack, position, {
        velocity: new Vec3(motion.vx, motion.vy, motion.vz),
        merge: false,
        lockMerge: true,
        pickupDelaySeconds: 0.8,
      }).id);
      this.onProducedResource?.(stack.itemId, stack.count);
    }
    return ids;
  }

  launchBossFireworks(origin: Vec3Like): void {
    const spreads: readonly (readonly [number, number])[] = [[0, 0], [-1.25, 0.55], [1.05, -0.7]];
    for (let index = 0; index < spreads.length; index += 1) {
      const spread = spreads[index]!;
      const flight = MEGA_ZOMBIE_DEATH_FIREWORK_FLIGHTS[index] ?? 1;
      this.fireworks.spawn(new Vec3(origin.x + spread[0], origin.y + 1.5, origin.z + spread[1]), flight);
    }
  }

  persistEntities(): Pick<
    WorldSnapshot,
    'droppedItems' | 'mobs' | 'minecarts' | 'fallingBlocks' | 'redstone' | 'chests' | 'furnaces' | 'signs'
  > {
    return {
      droppedItems: this.drops.serialize(),
      mobs: this.mobs.serialize(),
      minecarts: this.minecarts.serialize(),
      fallingBlocks: this.falling.serialize(),
      redstone: this.redstone.serialize(),
      chests: Object.fromEntries(this.world.chests),
      furnaces: Object.fromEntries(this.world.furnaces),
      signs: this.world.serializeSigns(),
    };
  }

  restoreEntities(state: Pick<
    WorldSnapshot,
    'droppedItems' | 'mobs' | 'minecarts' | 'fallingBlocks' | 'redstone'
  >): void {
    if (state.droppedItems?.length) this.drops.restore(state.droppedItems as never);
    if (state.mobs?.length) this.mobs.restore(state.mobs as never);
    if (state.minecarts?.length) this.minecarts.restore(state.minecarts as never);
    if (state.fallingBlocks?.length) this.falling.restore(state.fallingBlocks as never);
    if (state.redstone) this.redstone.restore(state.redstone as never);
  }

  private chestForOpenWindow(player: GameplayPlayer): { slots: Array<ItemStack | null> } | undefined {
    const window = player.window;
    if (window.kind === 'portal-chest') return player.portalChest;
    if (window.kind !== 'chest' || window.x === undefined || window.y === undefined || window.z === undefined) {
      return undefined;
    }
    if (!isSharedWorldChestBlock(this.world.getBlock(window.x, window.y, window.z))) return undefined;
    return this.world.chests.get(blockKey(window.x, window.y, window.z));
  }

  private furnaceForOpenWindow(player: GameplayPlayer) {
    const window = player.window;
    if (window.kind !== 'furnace' || window.x === undefined || window.y === undefined || window.z === undefined) {
      return undefined;
    }
    if (this.world.getBlock(window.x, window.y, window.z) !== BlockId.Furnace) return undefined;
    return this.world.furnaces.get(blockKey(window.x, window.y, window.z));
  }

  applyInventory(player: GameplayPlayer, action: ClientInventoryActionMessage) {
    if (isManualDropAction(action) && this.blocksManualItemDrop?.(player.id)) {
      return { ok: false, dropped: [] };
    }
    const creativeGrant = action.action === 'click' && typeof action.key === 'string' && action.key.startsWith('creative-');
    const cursorBefore = creativeGrant ? player.cursor : null;
    const chest = this.chestForOpenWindow(player);
    const furnace = this.furnaceForOpenWindow(player);
    const state = {
      inventory: player.inventory,
      cursor: player.cursor,
      craftSlots: player.craftSlots,
      window: player.window,
      gamemode: player.gamemode,
      chest,
      furnace,
    };
    const result = applyInventoryUiAction(state, action);
    const mint = () => globalThis.crypto.randomUUID();
    ensureInventoryInstanceIds(player.inventory, mint);
    if (state.cursor) state.cursor = ensureItemInstanceId(state.cursor, mint);
    state.craftSlots = state.craftSlots.map((stack) => stack ? ensureItemInstanceId(stack, mint) : stack);
    if (chest) {
      for (let index = 0; index < chest.slots.length; index += 1) {
        const stack = chest.slots[index];
        if (stack) chest.slots[index] = ensureItemInstanceId(stack, mint);
      }
    }
    if (furnace) {
      furnace.slots = furnace.slots.map((stack) => stack ? ensureItemInstanceId(stack, mint) : stack) as typeof furnace.slots;
    }
    const dropped = result.dropped.map((stack) => ensureItemInstanceId(stack, mint));
    replaceCarryState(player, state.cursor, state.craftSlots);
    player.window = state.window;
    player.inventoryDirty = true;
    if (action.action === 'select' && action.slot !== undefined) player.selectedSlot = action.slot;
    for (const stack of dropped) this.dropFromPlayer(player, stack);
    for (const commit of result.committedCrafts ?? []) this.onCraftedResource?.(commit);
    if (result.crafted) {
      this.events.emit('craft', this.events.createCraft(
        player.id, result.crafted.itemId, result.crafted.count, result.crafted.recipeId,
      ));
    }
    if (creativeGrant && result.ok) this.onCreativeResource?.(cursorBefore, player.cursor);
    return { ...result, dropped };
  }

  breakBlock(player: GameplayPlayer, x: number, y: number, z: number): { ok: true } | { ok: false; reason: string } {
    if (player.gamemode === 'spectator') return { ok: false, reason: 'spectator' };
    if (!isValidWorldY(y) || !Number.isInteger(x) || !Number.isInteger(z)) return { ok: false, reason: 'bounds' };
    if (!gameplayMayMutateBlock(x, z)) return { ok: false, reason: 'bounds' };
    if (!this.inReach(player, x, y, z)) return { ok: false, reason: 'reach' };
    const block = this.world.getBlock(x, y, z);
    if (block === BlockId.Air) return { ok: false, reason: 'empty' };
    const definition = getBlockDefinition(block);
    const blockState = this.world.getBlockState(x, y, z);
    if (definition.breakable === false) return { ok: false, reason: 'unbreakable' };
    if (player.gamemode === 'survival' && definition.hardness > 0) {
      const lockReject = survivalFinishLockReject(player, x, y, z);
      if (lockReject) return { ok: false, reason: lockReject };
    }
    const event = this.events.createBlockBreak(player.id, x, y, z, block, player.miningStartCommandSeq);
    this.events.emit('blockBreak', event);
    if (event.cancelled) {
      clearMiningLock(player);
      return { ok: false, reason: 'cancelled' };
    }
    const harvestable = player.gamemode !== 'survival'
      || canHarvestBlock(definition, miningToolFromItemId(player.inventory.getSlot(player.selectedSlot)?.itemId));
    this.releaseContents(player, x, y, z, block);
    if (block === BlockId.AnnouncementBoard) {
      if (!clearAnnouncementOccupancy(this.world, x, y, z) && !this.world.setBlock(x, y, z, BlockId.Air)) {
        return { ok: false, reason: 'rejected' };
      }
    } else if (block === BlockId.OakDoor) this.removeDoor(x, y, z);
    else if(decorOf(block)?.tall)clearTallDecor(this.world,x,y,z);
    else if (isBed(block)) clearBedBlocks(this.world, x, y, z);
    else if (!this.world.setBlock(x, y, z, BlockId.Air)) return { ok: false, reason: 'rejected' };
    const rewardEventId = globalThis.crypto.randomUUID();
    this.events.emit('blockBroken', {
      playerId: player.id,
      x, y, z,
      blockId: block,
      dimension: this.dimension,
      rewardEventId,
    });
    if ((player.gamemode === 'survival'||decorOf(block)?.kind==='trophy') && harvestable) {
      const stacks: ItemStack[] = [];
      const paintingItemId = collectiblePaintingDropItemId(block, blockState);
      if (paintingItemId) {
        const paintingDrop = collectiblePaintingDroppedStack(block, blockState);
        if (paintingDrop) stacks.push(paintingDrop);
      } else {
        const farmingDrops = enchantmentFlowerDrops(block, blockState, this.random)
          ?? farmingDropsForBlock(block, blockState, this.random);
        if (farmingDrops !== undefined) {
          for (const drop of farmingDrops) if (drop.count > 0) stacks.push(createItemStack(drop.item, drop.count));
        } else if (definition.drop) {
          const doubleSlab = isSlabBlock(block) && defaultSlabType(blockState) === 'double';
          for (const rolled of rollBrokenBlockDrops(definition.drop, this.random)) {
            const count = doubleSlab && rolled.item === definition.drop.item ? rolled.count * 2 : rolled.count;
            if (count > 0) stacks.push(createItemStack(rolled.item, count));
          }
        }
        stacks.push(...this.leafAppleStacks(player, block));
      }
      const origin = new Vec3(x + 0.5, y + 0.3, z + 0.5);
      const tool = player.inventory.getSlot(player.selectedSlot);
      let magnetInsert = 0;
      const produced = deliverHarvestStacks(stacks, {
        magnetism: toolHasMagnetism(tool),
        authorize: (stack) => this.authorizeBlockDrop(stack, origin, player.id),
        insert: (stack) => {
          const remainder = player.inventory.add(stack);
          const inserted = stack.count - (remainder?.count ?? 0);
          if (inserted > 0) {
            player.inventoryDirty = true;
            magnetInsert += 1;
            this.onInventoryItemAccepted?.(player.id, stack.itemId, inserted, `magnet:${rewardEventId}:${stack.itemId}:${magnetInsert}`);
          }
          return remainder;
        },
        spawn: (stack) => {
          this.drops.spawn(stack, origin, {
            velocity: new Vec3(...dropScatterVelocity(this.random)),
          });
        },
      });
      for (const [itemId, count] of produced) this.onAcceptedBlockDrop?.(itemId, count, rewardEventId, player.id);
    }
    if (player.gamemode === 'survival') {
      const tool = player.inventory.getSlot(player.selectedSlot);
      const item = tool ? tryGetItemDefinition(tool.itemId) : undefined;
      if (tool && losesDurabilityWhenBreakingBlocks(item)) {
        player.inventory.setSlot(player.selectedSlot, damageItem(tool, 1));
        player.inventoryDirty = true;
      }
      player.survival.addExhaustion(0.005);
    }
    clearMiningLock(player);
    player.presentSwing?.();
    return { ok: true };
  }

  placeBlock(
    player: GameplayPlayer,
    x: number,
    y: number,
    z: number,
    requestedBlock?: number,
    intent?: BlockTargetIntent,
    commandSeq?: number,
  ): { ok: true } | { ok: false; reason: string } {
    if (player.gamemode === 'spectator') return { ok: false, reason: 'spectator' };
    if (player.survival.dead) return { ok: false, reason: 'dead' };
    if (!isValidWorldY(y) || !Number.isInteger(x) || !Number.isInteger(z)) return { ok: false, reason: 'bounds' };
    if (!gameplayMayMutateBlock(x, z)) return { ok: false, reason: 'bounds' };
    if (!intent && !this.inReach(player, x, y, z)) return { ok: false, reason: 'reach' };
    let hit: VoxelHit | undefined;
    if (intent) {
      const eye = this.intentEye(player, commandSeq);
      if (!eye.ok) return { ok: false, reason: eye.reason };
      const validated = validateBlockTargetIntent(this.world, eye.value, intent);
      if (!validated.ok) return { ok: false, reason: validated.reason };
      hit = validated.value.hit;
    } else {
      hit = this.lookHit(player);
    }
    const placed = placeBlockAt(this.useContext(player, hit, player.selectedSlot, commandSeq), x, y, z, requestedBlock, hit);
    if (placed.ok && player.gamemode === 'creative') {
      const held = player.inventory.getSlot(player.selectedSlot);
      if (held && requiresUniqueItemIdentity(held.itemId) && !readItemInstanceId(held)) {
        const placedId = this.world.getBlockState(x, y, z)?.paintingInstanceId;
        let next = ensureItemInstanceId(held, () => globalThis.crypto.randomUUID());
        if (readItemInstanceId(next) && readItemInstanceId(next) === placedId) {
          next = withItemInstanceId(next, globalThis.crypto.randomUUID());
        }
        player.inventory.setSlot(player.selectedSlot, next);
        player.inventoryDirty = true;
      }
    }
    return placed;
  }

  useHeld(
    player: GameplayPlayer,
    intent?: BlockTargetIntent,
    commandSeq?: number,
    selectedSlot = player.selectedSlot,
    boundaryCommandConfirmsUse = false,
  ): { ok: true } | { ok: false; reason: string } {
    this.pendingUseReject = undefined;
    if (player.survival.dead) return { ok: false, reason: 'dead' };
    let hit: VoxelHit | undefined;
    if (intent) {
      const eye = this.intentEye(player, commandSeq);
      if (!eye.ok) return { ok: false, reason: eye.reason };
      const validated = validateBlockTargetIntent(this.world, eye.value, intent);
      if (!validated.ok) return { ok: false, reason: validated.reason };
      hit = validated.value.hit;
    } else {
      hit = this.lookHit(player);
    }
    const beforeBow = player.bowUseTicks;
    const beforeFood = player.foodUseTicks;
    const heldItemId = player.inventory.getSlot(selectedSlot)?.itemId;
    if (heldItemId === ItemId.FireworkRocket) {
      if (hit) {
        const event = this.events.createPlayerInteract(player.id, hit.x, hit.y, hit.z, hit.block);
        this.events.emit('playerInteract', event);
        if (event.cancelled) return { ok: false, reason: 'protected' };
      }
      const stack = player.inventory.getSlot(selectedSlot)!;
      const origin = hit
        ? hit.point.clone().addScaledVector(hit.normal, 0.2)
        : player.controller.eyePosition().addScaledVector(player.controller.viewDirection(), 0.7);
      origin.y += 0.15;
      this.fireworks.spawn(origin, fireworkFlight(stack.metadata));
      if (player.gamemode === 'survival') {
        player.inventory.setSlot(selectedSlot, stack.count <= 1 ? null : { ...stack, count: stack.count - 1 });
        player.inventoryDirty = true;
      }
      player.presentSwing?.();
      return { ok: true };
    }
    if (heldItemId === ItemId.Bucket) {
      const eye = player.controller.eyePosition(this.tmpEye);
      const direction = player.controller.viewDirection(this.tmpDir);
      const cow = this.mobs.raycast(eye, direction, Math.min(3, PLAYER_REACH));
      if (cow?.mob.kind === 'cow' && (!hit || cow.distance <= hit.distance)) {
        const filled = fillBucketWithMilk({
          inventory: player.inventory, selectedSlot, mode: player.gamemode,
          onDrop: (stack) => this.dropFromPlayer(player, stack),
        });
        if (filled) { player.inventoryDirty = true; player.presentSwing?.(); return { ok: true }; }
      }
    }
    performUseHeld(this.useContext(player, hit, selectedSlot, commandSeq));
    if ((player.bowUseTicks === 1 && beforeBow !== 1) || (player.foodUseTicks === 1 && beforeFood !== 1)) {
      if (player.bowUseTicks === 1) player.foodUseTicks = 0;
      if (player.foodUseTicks === 1) player.bowUseTicks = 0;
      player.useStartCommandSeq = commandSeq ?? (
        player.appliedCommandSeq !== undefined && player.appliedCommandSeq >= 0
          ? player.appliedCommandSeq
          : undefined
      );
      player.useSelectedSlot = selectedSlot;
      player.useItemId = heldItemId;
      player.foodUseBoundaryCommandConfirmed = player.foodUseTicks === 1
        ? boundaryCommandConfirmsUse
        : undefined;
      player.bowUseBoundaryCommandConfirmed = player.bowUseTicks === 1
        ? boundaryCommandConfirmsUse
        : undefined;
    }
    if (player.bowUseTicks > 0 && beforeBow === 0) {
      bowDebug(player.id, 'server_press', `charge=${player.bowUseTicks}`);
    }
    if (this.pendingUseReject) {
      const reason = this.pendingUseReject;
      this.pendingUseReject = undefined;
      return { ok: false, reason };
    }
    return { ok: true };
  }

  useEntity(
    player: GameplayPlayer,
    action: EntityUseAction,
    selectedSlot: number,
    petLimit: number,
    look: {
      readonly eyeX: number;
      readonly eyeY: number;
      readonly eyeZ: number;
      readonly yaw: number;
      readonly pitch: number;
      readonly targetPose: RewoundMobPose;
    },
  ):
    | { ok: true; kind: 'feed' | 'tame' | 'sit' | 'stand'; mobKind: 'wolf' | 'cat'; consume: boolean; progress?: 1 | 2 }
    | { ok: false; reason: string; ownedCount?: number; petLimit?: number; consume?: boolean } {
    if (!player.connected || player.survival.dead) return { ok: false, reason: 'dead' };
    const mob = this.mobs.get(action.targetId);
    if (!mob || !mob.alive || !isPetKind(mob.kind)) return { ok: false, reason: 'invalid' };
    const direction = viewDirectionFromLook(look.yaw, look.pitch, this.tmpDir);
    const origin = this.tmpEye.set(look.eyeX, look.eyeY, look.eyeZ);
    const pose = look.targetPose;
    const hit = raycastMobTarget(origin, direction, pose, mob.kind);
    if (!hit || hit.distance < 0 || hit.distance > PET_INTERACT_REACH) {
      return { ok: false, reason: 'reach' };
    }
    const blockHit = this.world.raycast(origin, direction, hit.distance);
    if (blockHit && blockHit.distance + 1e-7 < hit.distance) return { ok: false, reason: 'los' };
    const held = player.inventory.getSlot(selectedSlot);
    const result = this.mobs.tryPetInteract(mob, {
      playerId: player.id,
      heldItemId: held?.itemId,
      gamemode: player.gamemode,
      petLimit,
    });
    if (result.consume && held) {
      player.inventory.setSlot(selectedSlot, held.count <= 1 ? null : { ...held, count: held.count - 1 });
      player.inventoryDirty = true;
    }
    if (result.ok) {
      player.presentSwing?.();
      return {
        ok: true,
        kind: result.kind,
        mobKind: mob.kind,
        consume: result.consume,
        ...(result.kind === 'feed' ? { progress: result.progress } : {}),
      };
    }
    return {
      ok: false,
      reason: result.reason,
      consume: result.consume,
      ...(result.ownedCount !== undefined ? { ownedCount: result.ownedCount } : {}),
      ...(result.petLimit !== undefined ? { petLimit: result.petLimit } : {}),
    };
  }

  beginMining(
    player: GameplayPlayer,
    intent: BlockTargetIntent,
    commandSeq?: number,
  ): { ok: true } | { ok: false; reason: string } {
    if (player.survival.dead) return { ok: false, reason: 'dead' };
    const eye = this.intentEye(player, commandSeq);
    if (!eye.ok) return { ok: false, reason: eye.reason };
    const validated = validateBlockTargetIntent(this.world, eye.value, intent, {
      requireMatchingFace: false,
    });
    if (!validated.ok) return { ok: false, reason: validated.reason };
    const hit = validated.value.hit;
    const definition = getBlockDefinition(hit.block);
    if (definition.breakable === false || definition.hardness < 0) {
      return { ok: false, reason: 'unbreakable' };
    }
    if (!gameplayMayMutateBlock(hit.x, hit.z)) return { ok: false, reason: 'bounds' };
    if (
      !player.miningTarget
      || player.miningTarget.x !== hit.x
      || player.miningTarget.y !== hit.y
      || player.miningTarget.z !== hit.z
      || player.miningTarget.blockId !== hit.block
    ) {
      player.miningTarget = { x: hit.x, y: hit.y, z: hit.z, blockId: hit.block };
      player.miningProgress = 0;
    }
    if (commandSeq !== undefined) player.miningStartCommandSeq = commandSeq;
    else if (player.appliedCommandSeq !== undefined && player.appliedCommandSeq >= 0) {
      player.miningStartCommandSeq = player.appliedCommandSeq;
    }
    return { ok: true };
  }

  validatePlayerIntent(
    player: GameplayPlayer,
    intent: BlockTargetIntent,
    commandSeq?: number,
    options?: { readonly requireMatchingFace?: boolean },
  ): { ok: true } | { ok: false; reason: string } {
    const eye = this.intentEye(player, commandSeq);
    if (!eye.ok) return eye;
    const validated = validateBlockTargetIntent(this.world, eye.value, intent, options);
    if (!validated.ok) return { ok: false, reason: validated.reason };
    return { ok: true };
  }

  private useContext(
    player: GameplayPlayer,
    hit?: VoxelHit,
    selectedSlot = player.selectedSlot,
    attemptId?: number,
  ): UseSimulationContext {
    const gameplay = this;
    let useSlot = selectedSlot;
    return {
      world: this.world,
      inventory: player.inventory,
      get selectedSlot() { return useSlot; },
      set selectedSlot(value) { useSlot = value; },
      gamemode: player.gamemode,
      reach: PLAYER_REACH,
      ...(hit ? { hit } : {}),
      eyePosition: () => player.controller.eyePosition(gameplay.tmpEye).clone(),
      viewDirection: () => player.controller.viewDirection(gameplay.tmpDir).clone(),
      sneaking:player.controller.sneaking,
      get yaw() { return player.controller.yaw; },
      get position() { return player.controller.position; },
      intersectsBlock: (x, y, z) => player.controller.intersectsBlock(x, y, z),
      intersectsCollisionBoxes: (boxes) => player.controller.intersectsCollisionBoxes(boxes),
      get foodUseTicks() { return player.foodUseTicks; },
      set foodUseTicks(value) { player.foodUseTicks = value; },
      get bowUseTicks() { return player.bowUseTicks; },
      set bowUseTicks(value) { player.bowUseTicks = value; },
      get ridingCartId() { return player.ridingCartId; },
      set ridingCartId(value) { player.ridingCartId = value; },
      minecarts: this.minecarts,
      redstone: this.redstone,
      random: this.random,
      mintInstanceId: () => globalThis.crypto.randomUUID(),
      allowInteract: (x, y, z, block) => {
        const relatedCells: Array<{ x: number; y: number; z: number }> = [];
        if(decorOf(block)?.tall)relatedCells.push({x,y:y+(gameplay.world.getBlockState(x,y,z)?.half==='upper'?-1:1),z});
        if (block === BlockId.OakDoor) {
          const halves = doorHalves(gameplay.world, x, y, z);
          for (const doorY of [halves.lowerY, halves.upperY]) {
            if (doorY !== y) relatedCells.push({ x, y: doorY, z });
          }
        } else if (isBed(block)) {
          const state = gameplay.world.getBlockState(x, y, z);
          if (state && isMatchingBedHalf(gameplay.world, x, y, z, state)) {
            const other = bedOtherCell(x, y, z, state);
            if (other) relatedCells.push(other);
          }
        }
        const event = gameplay.events.createPlayerInteract(
          player.id,
          x,
          y,
          z,
          block,
          attemptId,
          relatedCells,
        );
        gameplay.events.emit('playerInteract', event);
        if (event.cancelled) gameplay.pendingUseReject = 'protected';
        return !event.cancelled;
      },
      allowBreak: (x, y, z, block) => {
        const event = gameplay.events.createBlockBreak(player.id, x, y, z, block, attemptId);
        gameplay.events.emit('blockBreak', event);
        if (event.cancelled) gameplay.pendingUseReject = 'protected';
        return !event.cancelled;
      },
      mayPlaceAnnouncement: () => gameplay.allowAnnouncement?.(player.id, player.dimension ?? 'overworld') ?? 'denied',
      mayOpenAnnouncement: () => gameplay.mayOpenAnnouncement?.(player.id) === true,
      mintAnnouncementId: () => globalThis.crypto.randomUUID(),
      allowPlace: (x, y, z, block) => {
        const event = gameplay.events.createBlockPlace(player.id, x, y, z, block, attemptId);
        gameplay.events.emit('blockPlace', event);
        if (event.cancelled) gameplay.pendingUseReject = 'protected';
        return !event.cancelled;
      },
      enterVehicle: (cartId) => gameplay.enterVehicle(player, cartId),
      effects: {
        swing: () => player.presentSwing?.(),
        onBedUsed: (x, y, z) => {
          if (player.dimension === 'nether' && !resolveBedRest(gameplay.world,x,y,z)?.seat) {
            gameplay.pendingUseReject = 'nether-bed';
            return;
          }
          const rest = resolveBedRest(gameplay.world, x, y, z);
          if (!rest || player.survival.dead || player.ridingCartId) return;
          if (findBedOccupant(gameplay.listPlayers?.() ?? [], rest, player.id)) {
            gameplay.pendingUseReject = 'occupied';
            return;
          }
          player.restingBed = rest;
          player.controller.teleport(bedRestPosition(rest));
          player.presentSwing?.();
        },
        onSignUsed: (x, y, z) => { player.pendingSignEdit = { x, y, z }; },
        onAnnouncementUsed: (x, y, z) => { player.pendingAnnouncement = { x, y, z }; },
        onFlintIgnite: (target) => {
          player.presentSwing?.();
          if (target === 'tnt') return;
          const pos = player.controller.position;
          gameplay.emitWorldSound('fire.ignite', pos.x, pos.y + 1, pos.z);
        },
        playWorld: (event, x, y, z, options) => {
          gameplay.emitWorldSound(event, x, y, z, options);
        },
        openContainer: (kind, x, y, z) => {
          player.presentSwing?.();
          if (kind === 'crafting-table') {
            player.window = { kind: 'crafting-table', x, y, z };
            replaceCarryState(player, player.cursor, Array.from({ length: 9 }, () => null));
          } else if (kind === 'enchanting-table') {
            if (player.gamemode === 'spectator') return;
            for (const stack of player.craftSlots) {
              if (!stack) continue;
              const remainder = player.inventory.add(stack);
              if (remainder) gameplay.dropFromPlayer(player, remainder);
            }
            player.window = { kind: 'enchanting-table', x, y, z };
            replaceCarryState(player, player.cursor, [null, null]);
          } else if (kind === 'chest') {
            player.window = { kind: 'chest', x, y, z };
          } else if (kind === 'portal-chest') {
            player.window = { kind: 'portal-chest', x, y, z };
          } else {
            player.window = { kind: 'furnace', x, y, z };
          }
          player.inventoryDirty = true;
        },
        onInventoryChanged: () => { player.inventoryDirty = true; },
        dropOverflow: (stack) => gameplay.dropFromPlayer(player, stack),
        onPlaced: (x, y, z, blockId) => {
          if (blockId === BlockId.OakSign) player.pendingSignEdit = { x, y, z };
          gameplay.events.emit('blockPlaced', { playerId: player.id, x, y, z, blockId });
        },
        onAnnouncementPlaced: (board) => {
          gameplay.onAnnouncementPlaced?.(board, player.dimension ?? 'overworld');
        },
      },
    };
  }

  attack(
    player: GameplayPlayer,
    others: readonly GameplayPlayer[] = [],
    options?: SequencedMeleeOptions,
  ): CombatActionDiagnostics {
    const hintedTargetId = options?.target?.kind === 'player'
      ? options.target.player.id
      : options?.target?.kind === 'mob'
        ? options.target.mob.id
        : undefined;
    const timeline = options?.target
      ? {
        targetId: hintedTargetId,
        requestedRenderTick: options.target.requestedRenderTick,
        resolvedRenderTick: options.target.pose.resolvedTick,
        rewindTicks: options.target.pose.rewindTicks,
      }
      : {};
    if (player.gamemode === 'spectator') return { result: 'immune', ...timeline };
    if (!player.connected || player.survival.dead || options?.attackerPose.dead) {
      return { result: 'stale', ...timeline };
    }
    // A validated attack attempt swings even on a miss or damage immunity.
    player.presentSwing?.();
    const origin = options
      ? this.tmpEye.set(options.attackerPose.eyeX, options.attackerPose.eyeY, options.attackerPose.eyeZ)
      : player.controller.eyePosition(this.tmpEye);
    const clickLook = options
      ? (options.clickLook ?? { yaw: options.attackerPose.yaw, pitch: options.attackerPose.pitch })
      : undefined;
    const direction = clickLook
      ? viewDirectionFromLook(clickLook.yaw, clickLook.pitch, this.tmpDir)
      : player.controller.viewDirection(this.tmpDir);

    // The historic ray and the current eye must both see the contact through today's blocks.
    const occluded = (distance: number): boolean => {
      const block = this.world.raycast(origin, direction, distance);
      if (block && block.distance + 1e-7 < distance) return true;
      if (!options?.presentedEye) return false;
      const current = player.controller.eyePosition();
      const delta = origin.clone().addScaledVector(direction, distance).sub(current);
      const length = delta.length();
      if (length <= 1e-7) return false;
      const obstacle = this.world.raycast(current, delta.normalize(), length);
      return Boolean(obstacle && obstacle.distance + 1e-7 < length);
    };

    if (options?.target?.kind === 'player') {
      const target = options.target.player;
      if (target.id === player.id || !target.connected || target.survival.dead
        || target.gamemode !== 'survival' || options.target.pose.dead) {
        return { result: 'stale', ...timeline };
      }
      const playerHit = rayAabbDistance(origin, direction, options.target.pose.aabb);
      if (!playerHit || playerHit.distance < 0) return { result: 'miss', ...timeline };
      const distance = playerHit.distance;
      if (distance > 3) return { result: 'out_of_reach', distance, ...timeline };
      if (occluded(distance)) {
        return { result: 'occluded', distance, ...timeline };
      }
      const outcome = this.meleePlayerDetailed(
        player,
        target,
        options.attackerPose,
        options.itemSlot,
        options.suppressAttackerWorldSound,
      );
      return { ...outcome, distance, ...timeline };
    }

    if (options?.target?.kind === 'mob') {
      const targetMob = options.target.mob;
      if (!targetMob.alive) return { result: 'stale', ...timeline };
      const mobHit = raycastMobTarget(origin, direction, options.target.pose, targetMob.kind);
      if (!mobHit || mobHit.distance < 0) return { result: 'miss', ...timeline };
      const distance = mobHit.distance;
      if (distance > 3) return { result: 'out_of_reach', distance, ...timeline };
      if (occluded(distance)) {
        return { result: 'occluded', distance, ...timeline };
      }
      return {
        ...this.meleeMobDetailed(
          player,
          targetMob,
          options.attackerPose,
          options.itemSlot,
          options.suppressAttackerWorldSound,
        ),
        distance,
        ...timeline,
      };
    }

    if (options?.presentedEye && !options.cartId) return { result: 'miss' };
    const blockHit = this.world.raycast(origin, direction, PLAYER_REACH);
    const cartHit = this.minecarts.raycast(origin, direction, PLAYER_REACH, player.ridingCartId);
    const mobHit = this.mobs.raycast(origin, direction, Math.min(3, PLAYER_REACH));
    const playerHit = options?.allowCurrentPlayerTargets === false
      ? undefined
      : this.raycastPlayers(player, others, origin, direction, Math.min(3, PLAYER_REACH));
    const playerCloser = playerHit
      && (!mobHit || playerHit.distance <= mobHit.distance)
      && (!cartHit || playerHit.distance <= cartHit.distance)
      && (!blockHit || playerHit.distance < blockHit.distance);
    if (playerCloser && playerHit) {
      return {
        ...this.meleePlayerDetailed(
          player,
          playerHit.player,
          options?.attackerPose,
          options?.itemSlot,
          options?.suppressAttackerWorldSound,
        ),
        targetId: playerHit.player.id,
        distance: playerHit.distance,
      };
    }
    const attack = resolvePlayerAttackTarget(blockHit, cartHit, mobHit, player.ridingCartId);
    if (options?.presentedEye) {
      if (attack?.kind !== 'minecart' || attack.cart.id !== options.cartId) return { result: 'miss' };
      if (occluded(attack.distance)) return { result: 'occluded', distance: attack.distance };
    }
    if (attack?.kind === 'mob' && mobHit) {
      return {
        ...this.meleeMobDetailed(
          player,
          mobHit.mob,
          options?.attackerPose,
          options?.itemSlot,
          options?.suppressAttackerWorldSound,
        ),
        targetId: mobHit.mob.id,
        distance: mobHit.distance,
      };
    }
    if (attack?.kind === 'minecart') {
      const cartId = attack.cart.id;
      const broken = this.minecarts.breakCart(attack.cart, player.ridingCartId);
      if (!broken) return { result: 'miss', distance: cartHit?.distance };
      this.releaseAllFromCart(cartId, false);
      this.emitWorldSound('block.break.stone', broken.position.x, broken.position.y, broken.position.z);
      for (const itemId of dropsForBrokenMinecart(player.gamemode, broken.items)) {
        this.spawnDroppedStack(createItemStack(itemId), broken.position.clone().add(new Vec3(0, 0.2, 0)), player.id);
      }
      return { result: 'hit', targetKind: 'minecart', distance: cartHit?.distance };
    }
    return { result: 'miss' };
  }

  advanceMining(player: GameplayPlayer): void {
    const target = player.miningTarget;
    if (!target) return;
    const block = this.world.getBlock(target.x, target.y, target.z);
    if (block === BlockId.Air || (target.blockId !== undefined && block !== target.blockId)) {
      clearMiningLock(player);
      return;
    }
    const definition = getBlockDefinition(block);
    if (definition.breakable === false || definition.hardness < 0) return;
    player.miningProgress += player.gamemode === 'creative'
      ? 1
      : miningProgressForStack(definition, player.inventory.getSlot(player.selectedSlot));
    if (player.miningProgress >= 1) this.breakBlock(player, target.x, target.y, target.z);
  }

  advanceUseHold(
    player: GameplayPlayer,
    using: boolean,
    commandSeq = player.appliedCommandSeq ?? -1,
    selectedSlot = player.selectedSlot,
  ): void {
    const activeSlot = player.useSelectedSlot ?? player.selectedSlot;
    const stack = player.inventory.getSlot(activeSlot);
    const item = stack ? tryGetItemDefinition(stack.itemId) : undefined;
    const commandAware = player.useStartCommandSeq !== undefined;
    if (commandAware && (
      commandSeq < player.useStartCommandSeq!
      || (player.foodUseTicks > 0
        && commandSeq === player.useStartCommandSeq
        && player.foodUseBoundaryCommandConfirmed !== true)
      || (player.bowUseTicks > 0
        && !using
        && commandSeq === player.useStartCommandSeq
        && player.bowUseBoundaryCommandConfirmed !== true)
    )) return;
    const wrongSlot = player.useSelectedSlot !== undefined && selectedSlot !== player.useSelectedSlot;
    const wrongItem = player.useItemId !== undefined && stack?.itemId !== player.useItemId;
    if (wrongSlot || wrongItem || (!using && (player.foodUseTicks > 0 || player.bowUseTicks > 0))) {
      this.clearUseHold(player);
      return;
    }
    if (player.bowUseTicks > 0) {
      if (stack?.itemId !== ItemId.Bow) {
        bowDebug(player.id, 'draw_cancel', 'item');
        this.clearUseHold(player);
      } else {
        player.bowUseTicks += 1;
      }
    }
    if (player.foodUseTicks <= 0) return;
    if (!using || item?.kind !== 'food' || !player.survival.canConsumeFood(item.id)) {
      this.clearUseHold(player);
      return;
    }
    player.foodUseTicks += 1;
    if (player.foodUseTicks >= 32) {
      const current = player.inventory.getSlot(activeSlot);
      if (current?.itemId === item.id && player.survival.consumeFood(item)) {
        player.inventory.setSlot(activeSlot, current.count <= 1 ? null : { ...current, count: current.count - 1 });
        if (item.food.repairLostDurabilityFraction !== undefined) {
          player.inventory.repairLostDurability(item.food.repairLostDurabilityFraction);
        }
        if (item.food.returnsItem) {
          const overflow = player.inventory.addItem(item.food.returnsItem, 1);
          if (overflow > 0) {
            this.spawnDroppedStack(createItemStack(item.food.returnsItem, overflow), player.controller.position.clone(), player.id);
          }
        }
        player.inventoryDirty = true;
        if (item.id === ItemId.MilkBucket) this.whMarks.clearTarget(player.id);
      }
      this.clearUseHold(player);
    }
  }

  private clearUseHold(player: GameplayPlayer): void {
    player.bowUseTicks = 0;
    player.foodUseTicks = 0;
    player.useStartCommandSeq = undefined;
    player.useSelectedSlot = undefined;
    player.useItemId = undefined;
    player.foodUseBoundaryCommandConfirmed = undefined;
    player.bowUseBoundaryCommandConfirmed = undefined;
  }

  updateRiding(player: GameplayPlayer, sprint: boolean): void {
    const id = player.ridingCartId;
    if (!id) {
      player.lastSprint = sprint;
      return;
    }
    const cart = this.minecarts.get(id);
    if (!cart || !this.minecarts.isRideable(cart)) {
      this.forceReleaseVehicle(player, false);
      return;
    }
    const edge = minecartDismountFromSprint(sprint, player.lastSprint);
    player.lastSprint = edge.held;
    if (edge.dismount) {
      this.exitVehicle(player);
      return;
    }
    player.controller.position.set(cart.position.x, cart.position.y + 0.2, cart.position.z);
    player.controller.previousPosition.set(cart.previousPosition.x, cart.previousPosition.y + 0.2, cart.previousPosition.z);
    player.controller.velocity.copy(cart.velocity);
    player.controller.fallDistance = 0;
  }

  enterVehicle(player: GameplayPlayer, entityId: string): boolean {
    this.lastVehicleEnterReject = undefined;
    const cart = this.minecarts.get(entityId);
    if (!cart || !this.minecarts.isRideable(cart)) return false;
    if (!isPlayerCenterInsidePlayableWorld(cart.position.x, cart.position.z)) {
      this.rejectVehicleEnter('bounds');
      return false;
    }
    if (player.ridingCartId === entityId) return true;
    if (player.ridingCartId) {
      this.rejectVehicleEnter('already_riding');
      return false;
    }
    this.reconcileMinecartOccupancy();
    if (this.findMinecartPassenger(entityId)) {
      this.rejectVehicleEnter('vehicle_occupied');
      return false;
    }
    const event = this.events.createVehicleEnter(player.id, entityId);
    this.events.emit('vehicleEnter', event);
    if (event.cancelled) return false;
    player.ridingCartId = entityId;
    this.syncCartRiderFlag(entityId);
    player.controller.position.set(cart.position.x, cart.position.y + 0.2, cart.position.z);
    player.controller.velocity.set(0, 0, 0);
    return true;
  }

  consumeVehicleEnterReject(): string | undefined {
    const reason = this.lastVehicleEnterReject;
    this.lastVehicleEnterReject = undefined;
    return reason;
  }

  exitVehicle(player: GameplayPlayer): void {
    const id = player.ridingCartId;
    if (!id) return;
    const event = this.events.createVehicleExit(player.id, id);
    this.events.emit('vehicleExit', event);
    if (event.cancelled) return;
    this.forceReleaseVehicle(player);
  }

  /**
   * Non-cancellable occupancy cleanup for disconnect, death, and cart removal.
   * Does not emit `vehicleExit`.
   */
  forceReleaseVehicle(player: GameplayPlayer, relocate = true): void {
    const id = player.ridingCartId;
    if (!id) return;
    player.ridingCartId = undefined;
    player.vehicleForward = 0;
    const cart = this.minecarts.get(id);
    this.syncCartRiderFlag(id);
    if (!relocate || !cart) return;
    const exit = this.minecarts.findDismountPosition(cart);
    player.controller.position.copy(exit);
    player.controller.previousPosition.copy(exit);
    player.controller.velocity.set(0, 0, 0);
  }

  private rejectVehicleEnter(reason: 'vehicle_occupied' | 'already_riding' | 'bounds'): void {
    this.lastVehicleEnterReject = reason;
    this.pendingUseReject = reason;
  }

  findMinecartPassenger(cartId: string): GameplayPlayer | undefined {
    return findMinecartPassenger(this.listPlayers?.() ?? [], cartId);
  }

  private syncCartRiderFlag(cartId: string): void {
    const cart = this.minecarts.get(cartId);
    if (!cart) return;
    cart.rider = Boolean(this.findMinecartPassenger(cartId));
  }

  private releaseAllFromCart(cartId: string, relocate = true): void {
    for (const player of this.listPlayers?.() ?? []) {
      if (player.ridingCartId === cartId) this.forceReleaseVehicle(player, relocate);
    }
  }

  private reconcileMinecartOccupancy(): void {
    for (const extra of extraMinecartOccupants(this.listPlayers?.() ?? [])) {
      this.forceReleaseVehicle(extra);
    }
  }

  /**
   * Authoritative death: flush dead, drop loot once, freeze the corpse.
   * Does not auto-respawn; the client death screen sends `respawn`.
   */
  respawnIfDead(player: GameplayPlayer): void {
    if (!player.survival.dead) return;
    if (player.deathLootDropped) {
      this.flushPlayerLife?.(player);
      return;
    }
    player.deathLootDropped = true;
    this.flushPlayerLife?.(player);
    if (player.ridingCartId) this.forceReleaseVehicle(player);
    player.window = { kind: 'inventory' };
    clearMiningLock(player);
    player.bowUseTicks = 0;
    player.foodUseTicks = 0;
    player.useStartCommandSeq = undefined;
    player.useSelectedSlot = undefined;
    player.useItemId = undefined;
    player.foodUseBoundaryCommandConfirmed = undefined;
    player.bowUseBoundaryCommandConfirmed = undefined;
    player.lastUse = false;
    player.lastSprint = false;
    player.controller.velocity.set(0, 0, 0);
    player.controller.clearMeleeKnockback();
    if (player.lastInput) {
      player.lastInput = {
        ...player.lastInput,
        forward: 0,
        right: 0,
        jump: false,
        manualJump: false,
        sneak: false,
        sprint: false,
        descend: false,
        flySprint: false,
        mining: false,
        use: false,
        vehicleForward: 0,
      };
    }
    const droppedIds = player.gamemode === 'survival' ? this.dropAllPlayerResources(player) : [];
    this.onDeathLoot?.(player, droppedIds);
  }

  /** Client-requested respawn. Rejected unless the player is actually dead. */
  respawnPlayer(player: GameplayPlayer): boolean {
    if (!player.survival.dead) return false;
    this.respawnIfDead(player);
    player.survival.respawn(player.controller, this.worldSpawn?.() ?? player.survival.spawnPoint);
    player.deathLootDropped = false;
    this.flushPlayerLife?.(player);
    return true;
  }

  releaseBowWithAim(
    player: GameplayPlayer,
    yaw: number,
    pitch: number,
  ): { ok: true; yaw: number; pitch: number } | { ok: false; reason: string } {
    if (player.survival.dead) return { ok: false, reason: 'dead' };
    const stack = player.inventory.getSlot(player.selectedSlot);
    if (stack?.itemId !== ItemId.Bow) return { ok: false, reason: 'item' };
    if (player.bowUseTicks <= 0) return { ok: false, reason: 'no-draw' };
    const charge = player.combat.bowCharge(player.bowUseTicks);
    bowDebug(player.id, 'server_fire', `charge=${player.bowUseTicks} canFire=${charge.canFire} yaw=${yaw.toFixed(4)} pitch=${pitch.toFixed(4)}`);
    this.clearUseHold(player);
    if (!charge.canFire) return { ok: false, reason: 'charge' };
    const kind = this.consumeBowAmmo(player);
    if (!kind) return { ok: false, reason: 'ammo' };
    const flaming = kind === 'fire';
    const direction = viewDirectionFromLook(yaw, pitch);
    const origin = player.controller.eyePosition().addScaledVector(direction, 0.35);
    this.arrows.spawn(origin, direction, charge.launchSpeed, charge.baseDamage, charge.critical, flaming, undefined, player.id, 0, undefined, kind);
    this.emitWorldSound('bow.shoot', origin.x, origin.y, origin.z);
    player.presentSwing?.();
    bowDebug(player.id, 'arrow_spawn', `arrows=${this.arrows.count}`);
    return { ok: true, yaw, pitch };
  }

  releaseBowAtBoundary(
    player: GameplayPlayer,
    boundary: BowReleaseBoundary,
    yaw: number,
    pitch: number,
    players: readonly GameplayPlayer[],
    timelineTick?: number,
    catchUpTicks = 0,
    clearCurrentUse = false,
  ): { ok: true; yaw: number; pitch: number; drawTicks: number; charge: number; spawned: boolean }
    | { ok: false; reason: string } {
    if (!player.connected || player.survival.dead) return { ok: false, reason: 'dead' };
    if (boundary.itemId !== ItemId.Bow || player.inventory.getSlot(boundary.selectedSlot)?.itemId !== ItemId.Bow) {
      return { ok: false, reason: 'item' };
    }
    if (boundary.drawTicks <= 0) return { ok: false, reason: 'no-draw' };
    const charge = player.combat.bowCharge(boundary.drawTicks);
    if (clearCurrentUse) this.clearUseHold(player);
    if (!charge.canFire) return { ok: false, reason: 'charge' };
    const kind = this.consumeBowAmmo(player);
    if (!kind) return { ok: false, reason: 'ammo' };
    const flaming = kind === 'fire';
    const direction = viewDirectionFromLook(yaw, pitch);
    const origin = new Vec3(boundary.eyeX, boundary.eyeY, boundary.eyeZ).addScaledVector(direction, 0.35);
    const arrowId = this.arrows.spawn(
      origin, direction, charge.launchSpeed, charge.baseDamage, charge.critical,
      flaming, undefined, player.id, 0, timelineTick, kind,
    );
    this.emitWorldSound('bow.shoot', origin.x, origin.y, origin.z);
    if (catchUpTicks > 0) this.arrows.catchUp(arrowId, catchUpTicks, this.arrowTickOptions(players));
    player.presentSwing?.();
    bowDebug(
      player.id,
      'arrow_spawn',
      `arrows=${this.arrows.count} boundaryDraw=${boundary.drawTicks} catchUp=${catchUpTicks}`,
    );
    return { ok: true, yaw, pitch, drawTicks: boundary.drawTicks, charge: charge.power, spawned: true };
  }

  private arrowTickOptions(players: readonly GameplayPlayer[]) {
    const connected = players.filter((player) => player.connected);
    return {
      players: connected
        .filter((player) => player.gamemode === 'survival' && !player.survival.dead)
        .map((player) => ({ id: player.id, aabb: player.controller.aabb })),
      resolvePlayerAabb: (playerId: string, timelineTick: number) => {
        const target = connected.find((player) => player.id === playerId);
        if (!target || target.gamemode !== 'survival' || target.survival.dead) return undefined;
        const pose = combatPoseAtTick(target.combatPoseHistory ?? [], timelineTick);
        return pose && !pose.dead ? pose.aabb : undefined;
      },
      onPlayerHit: (playerId: string, damage: number, flaming: boolean, position: Vec3, attackerId?: string, kind?: ArrowKind) => {
        const victim = connected.find((player) => player.id === playerId);
        if (!victim) return;
        this.events.emit('projectileHit', {
          entityId: 'projectile', x: position.x, y: position.y, z: position.z, playerId,
        });
        const accepted = this.hurtPlayer(victim, damage, 'projectile', position, {
          knockback: flaming ? 4.2 : 2.4,
          ignite: flaming,
          attackerId,
        });
        if (accepted && kind === 'wh' && attackerId) this.whMarks.mark(attackerId, playerId, this.world.tickNumber);
        this.emitWorldSound('combat.hit', position.x, position.y + 0.9, position.z);
      },
    };
  }

  /** Existing deterministic priority: fire, then WH, then normal. */
  private consumeBowAmmo(player: GameplayPlayer): ArrowKind | undefined {
    const priorities: readonly [string, ArrowKind][] = [
      [ItemId.FireArrow, 'fire'], [ItemId.WHArrow, 'wh'], [ItemId.Arrow, 'normal'],
    ];
    if (player.gamemode !== 'survival') {
      return priorities.find(([id]) => player.inventory.has(id, 1))?.[1] ?? 'normal';
    }
    for (const [id, kind] of priorities) {
      if (player.inventory.remove(id, 1) !== 1) continue;
      player.inventoryDirty = true;
      return kind;
    }
    return undefined;
  }

  private intentEye(
    player: GameplayPlayer,
    commandSeq?: number,
  ): { ok: true; value: ActionEye } | { ok: false; reason: string } {
    const current = this.actionEye(player);
    const resolved = resolveActionEye(
      player.actionPoseHistory ?? [],
      player.appliedCommandSeq ?? -1,
      current,
      commandSeq,
    );
    if (!resolved.ok) return resolved;
    return { ok: true, value: resolved.eye };
  }

  private actionEye(player: GameplayPlayer): ActionEye {
    const eye = player.controller.eyePosition(this.tmpEye);
    return { x: eye.x, y: eye.y, z: eye.z };
  }

  private lookHit(player: GameplayPlayer): VoxelHit | undefined {
    return this.world.raycast(
      player.controller.eyePosition(this.tmpEye),
      player.controller.viewDirection(this.tmpDir),
      PLAYER_NET_REACH,
    );
  }

  blockWithinReach(player: GameplayPlayer, x: number, y: number, z: number): boolean {
    return this.inReach(player, x, y, z);
  }

  private inReach(player: GameplayPlayer, x: number, y: number, z: number): boolean {
    const eye = player.controller.eyePosition(this.tmpEye);
    const dx = eye.x - (x + 0.5);
    const dy = eye.y - (y + 0.5);
    const dz = eye.z - (z + 0.5);
    return dx * dx + dy * dy + dz * dz <= PLAYER_NET_REACH * PLAYER_NET_REACH;
  }

  /**
   * One apple on every 5th leaf this player breaks. The same counter is used
   * for a single break and for a counted batch, so a batch cannot mint one
   * apple per leaf or skip the cycle.
   */
  private leafAppleStacks(player: GameplayPlayer, block: number): ItemStack[] {
    if (!isLeafBlock(block)) return [];
    const award = applesForBrokenLeaves(player.leafBreaksTowardApple ?? 0, 1);
    player.leafBreaksTowardApple = award.next;
    if (award.apples <= 0) return [];
    return [createItemStack(ItemId.Apple, award.apples)];
  }

  /** One itemDrop event. Cancelled drops never enter the inventory or the world. */
  private authorizeBlockDrop(stack: ItemStack, position: Vec3, playerId?: string): ItemStack | null {
    const stamped = ensureItemInstanceId(stack, () => globalThis.crypto.randomUUID());
    const event = this.events.createItemDrop(stamped.itemId, stamped.count, position.x, position.y, position.z, playerId);
    this.events.emit('itemDrop', event);
    return event.cancelled ? null : stamped;
  }

  private removeDoor(x: number, y: number, z: number): void {
    clearDoorBlocks(this.world, x, y, z);
  }

  private closeContainerViewers(kind: 'chest' | 'furnace', x: number, y: number, z: number): void {
    for (const viewer of this.listPlayers?.() ?? []) {
      const window = viewer.window;
      if (window.kind !== kind || window.x !== x || window.y !== y || window.z !== z) continue;
      viewer.window = { kind: 'inventory' };
      viewer.inventoryDirty = true;
    }
  }

  private releaseContents(player: GameplayPlayer, x: number, y: number, z: number, block: number): void {
    const key = blockKey(x, y, z);
    if (block === BlockId.Chest || block === BlockId.EventChest) {
      const chest = this.world.chests.get(key);
      if (chest) for (const stack of chest.slots) if (stack) this.spawnDroppedStack(stack, new Vec3(x + 0.5, y + 0.6, z + 0.5), player.id);
      this.world.removeChestState(x, y, z);
      this.closeContainerViewers('chest', x, y, z);
    } else if (block === BlockId.PortalChest) {
      // Personal storage is player-owned; breaking the block never drops or wipes it.
    } else if (block === BlockId.Furnace) {
      const furnace = this.world.furnaces.get(key);
      const wasBurning = (furnace?.burnTime ?? 0) > 0;
      if (furnace) for (const stack of furnace.slots) if (stack) this.spawnDroppedStack(stack, new Vec3(x + 0.5, y + 0.6, z + 0.5), player.id);
      this.world.removeFurnaceState(x, y, z);
      this.closeContainerViewers('furnace', x, y, z);
      if (wasBurning) this.world.syncFurnaceBurnBit(x, y, z, true);
    }
  }

  private processDetachedBlocks(): void {
    const events = this.world.consumeDetachedBlocks();
    if (events.length) this.redstone.notifyBlocksChanged(events);
    for (const event of events) {
      if (event.reason === 'lava') continue;
      const paintingItemId = collectiblePaintingDropItemId(event.block, event.state);
      if (paintingItemId) {
        const paintingDrop = collectiblePaintingDroppedStack(event.block, event.state);
        if (paintingDrop) this.spawnDroppedStack(paintingDrop, new Vec3(event.x + 0.5, event.y + 0.3, event.z + 0.5));
        continue;
      }
      const farmingDrops = enchantmentFlowerDrops(event.block, event.state, this.random)
        ?? farmingDropsForBlock(event.block, event.state, this.random);
      if (farmingDrops !== undefined) {
        for (const drop of farmingDrops) if (drop.count > 0) {
          if (this.spawnDroppedStack(createItemStack(drop.item, drop.count), new Vec3(event.x + 0.5, event.y + 0.3, event.z + 0.5))) {
            this.onProducedResource?.(drop.item, drop.count);
          }
        }
        continue;
      }
      const drop = getBlockDefinition(event.block).drop;
      if (!drop) continue;
      for (const rolled of rollBrokenBlockDrops(drop, this.random)) {
        if (rolled.count > 0) {
          if (this.spawnDroppedStack(createItemStack(rolled.item, rolled.count), new Vec3(event.x + 0.5, event.y + 0.3, event.z + 0.5))) {
            this.onProducedResource?.(rolled.item, rolled.count);
          }
        }
      }
    }
  }

  private updateRedstone(players: readonly GameplayPlayer[]): void {
    const bodies: PressureBody[] = [];
    for (const player of players) {
      const box = player.controller.aabb;
      bodies.push({ ...box, living: true });
    }
    for (const mob of this.mobs.entities) {
      if (!mob.alive) continue;
      bodies.push({
        ...aabbFromBody(mob.position.x, mob.position.y, mob.position.z, mob.definition.width, mob.definition.height),
        living: true,
      });
    }
    for (const drop of this.drops.entities) {
      bodies.push({
        ...aabbFromBody(drop.position.x, drop.position.y, drop.position.z, DROPPED_ITEM_WIDTH, DROPPED_ITEM_HEIGHT),
        living: false,
      });
    }
    const occupied = pressurePlateActivationKeys(this.world, bodies);
    for (const key of occupied) {
      if (this.activePressurePlates.has(key)) continue;
      const [x, y, z] = key.split(',').map(Number) as [number, number, number];
      this.redstone.setPressurePlateOccupied(x, y, z, true);
    }
    for (const key of this.activePressurePlates) {
      if (occupied.has(key)) continue;
      const [x, y, z] = key.split(',').map(Number) as [number, number, number];
      this.redstone.setPressurePlateOccupied(x, y, z, false);
    }
    this.activePressurePlates = occupied;
    this.redstone.update(FIXED_DT);
    for (const event of this.redstone.consumeExplosionEvents()) {
      this.enqueueExplosion(
        event.position.x, event.position.y, event.position.z, event.radius, event.power, event.blockId,
      );
    }
  }

  private enqueueExplosion(
    x: number, y: number, z: number, radius: number, power: number, blockId?: number,
  ): void {
    const event = this.events.createExplosion(x, y, z, radius, power, this.dimension);
    if (!explosionsAllowed(this.serverMode)) event.cancel();
    this.events.emit('explosion', event);
    if (event.cancelled) return;
    const profile = getTntProfile(blockId);
    const volumes = profile.canBreakRegularClaims ? [] : (this.loadRegularClaimVolumes?.() ?? []);
    const hasEventProtect = this.isExplosionProtected !== undefined;
    this.explosions.enqueue({
      x, y, z, radius, power, profile,
      canDestroy: volumes.length === 0 && !hasEventProtect
        ? undefined
        : (cx, cy, cz) => {
          if (volumes.some((volume) => volumeContains(volume, cx, cy, cz))) return false;
          if (this.isExplosionProtected?.(cx, cy, cz)) return false;
          return true;
        },
    });
  }

  private processExplosions(players: readonly GameplayPlayer[]): void {
    if (this.explosions.pendingCount === 0) return;
    const destroyed: DestroyedBlock[] = [];
    this.explosions.process(this.world, {
      budgetMs: 3.5, maxJobs: 12, maxVoxels: 512,
      remainingPrimedCapacity: this.redstone.primedCapacityRemaining,
      random: this.random,
      onResolved: (job) => {
        this.emitWorldSound('explosion', job.x, job.y, job.z);
        this.applyExplosionDamage(players, job.x, job.y, job.z, job.radius, job.power);
      },
      onContents: (block) => { destroyed.push(block); },
      onChainedTnt: (tnt) => {
        this.redstone.primeTnt(tnt.x, tnt.y, tnt.z, tnt.fuseSeconds, {
          blockAlreadyRemoved: true,
          blockId: tnt.blockId,
        });
      },
    });
    // Same post-observation as player mining: Claims deletes by stored Claim.anchor coords.
    // Nearby blast that did not destroy a cell is not in `destroyed`.
    for (const entry of destroyed) {
      if (entry.previous === BlockId.Air) continue;
      this.events.emit('blockBroken', {
        x: entry.x,
        y: entry.y,
        z: entry.z,
        blockId: entry.previous,
        dimension: this.dimension,
      });
      const paintingItemId = collectiblePaintingDropItemId(entry.previous, entry.previousState);
      if (!paintingItemId) continue;
      const paintingDrop = collectiblePaintingDroppedStack(entry.previous, entry.previousState);
      if (paintingDrop) this.spawnDroppedStack(
        paintingDrop,
        new Vec3(entry.x + 0.5, entry.y + 0.3, entry.z + 0.5),
      );
    }
  }

  private applyExplosionDamage(
    players: readonly GameplayPlayer[],
    originX: number, originY: number, originZ: number, radius: number, power: number,
  ): void {
    for (const player of players) {
      if (player.gamemode !== 'survival' || player.connectionLost) continue;
      if (this.suppressIncomingDamage?.(player.id)) continue;
      const dx = player.controller.position.x - originX;
      const dy = player.controller.position.y + player.controller.height * 0.5 - originY;
      const dz = player.controller.position.z - originZ;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const exposure = clamp(1 - distance / (radius * 1.7), 0, 1);
      if (exposure <= 0) continue;
      player.survival.damage(Math.ceil(exposure * power * 5), 'explosion', { armor: player.inventory });
      const lengthSq = dx * dx + dy * dy + dz * dz;
      if (lengthSq > 1e-6) {
        const inverse = 1 / Math.sqrt(lengthSq);
        player.controller.velocity.x += dx * inverse * exposure * 8;
        player.controller.velocity.y += dy * inverse * exposure * 8 + exposure * 4;
        player.controller.velocity.z += dz * inverse * exposure * 8;
      }
      this.respawnIfDead(player);
    }
    const origin = new Vec3(originX, originY, originZ);
    for (const mob of this.mobs.entities) {
      const exposure = clamp(1 - mob.position.distanceTo(origin) / (radius * 1.5), 0, 1);
      if (exposure > 0) {
        this.mobs.damage(mob, exposure * power * 5, {
          source: 'explosion', attackerPosition: origin, knockback: exposure * 8,
        });
      }
    }
  }

  private raycastPlayers(
    attacker: GameplayPlayer,
    others: readonly GameplayPlayer[],
    origin: Vec3,
    direction: Vec3,
    maxDistance: number,
  ): { player: GameplayPlayer; distance: number } | undefined {
    let closest: { player: GameplayPlayer; distance: number } | undefined;
    for (const other of others) {
      if (other.id === attacker.id || !other.connected || other.survival.dead) continue;
      if (other.gamemode !== 'survival') continue;
      const hit = rayAabbDistance(origin, direction, other.controller.aabb);
      if (!hit || hit.distance < 0 || hit.distance > maxDistance) continue;
      if (closest && hit.distance >= closest.distance) continue;
      closest = { player: other, distance: hit.distance };
    }
    return closest;
  }

  private meleeMobDetailed(
    attacker: GameplayPlayer,
    mob: MobEntity,
    pose?: CombatPoseSample,
    itemSlot?: number,
    suppressAttackerWorldSound = false,
  ): Omit<CombatActionDiagnostics, 'distance' | 'targetId' | 'requestedRenderTick' | 'resolvedRenderTick' | 'rewindTicks'> {
    const selectedSlot = itemSlot ?? pose?.selectedSlot ?? attacker.selectedSlot;
    const stack = attacker.inventory.getSlot(selectedSlot);
    const result = attacker.combat.performMeleeAttack(stack?.itemId ?? null, {
      critical: {
        fallDistance: pose?.fallDistance ?? attacker.controller.fallDistance,
        onGround: pose?.onGround ?? attacker.controller.onGround,
        sprinting: pose?.sprinting ?? attacker.controller.sprinting,
        inWater: pose?.inWater ?? attacker.controller.inWater,
        onLadder: pose?.onLadder ?? attacker.controller.onLadder,
        riding: pose?.riding ?? Boolean(attacker.ridingCartId),
      },
      attackerSprinting: pose?.sprinting ?? attacker.controller.sprinting,
      attackerYaw: pose?.yaw ?? attacker.controller.yaw,
    });
    const dealt = enchantedMeleeDamage(result.damage, stack);
    const damageEvent = this.events.createEntityDamage(mob.id, dealt, 'melee');
    this.events.emit('entityDamage', damageEvent);
    if (damageEvent.cancelled) return { result: 'blocked', targetKind: 'mob' };
    const attackerPosition = pose
      ? new Vec3(pose.positionX, pose.positionY, pose.positionZ)
      : attacker.controller.position;
    const godSwordHit = stack?.itemId === ItemId.GodSword;
    const mobDamage = this.mobs.damageWithResult(mob, godSwordHit ? Math.max(dealt, 1) : dealt, {
      source: 'player',
      attackerPosition,
      attackerYaw: result.attackerYaw,
      extraKnockbackLevel: result.extraKnockbackLevel,
      attackerId: attacker.id,
      ...(godSwordHit && mob.kind === 'mega_zombie' ? { lethal: true } : {}),
    });
    const accepted = mobDamage.accepted;
    if (accepted) {
      this.events.emit('entityDamaged', { entityId: mob.id, amount: dealt, cause: 'melee' });
      const igniteTicks = fireAspectIgniteTicks(stack);
      if (igniteTicks > 0) mob.fireTicks = Math.max(mob.fireTicks, igniteTicks);
    }
    completeMeleeAttack(result, accepted, attacker.controller);
    if (accepted) {
      this.emitWorldSound(
        'combat.hit',
        mob.position.x,
        mob.position.y + 0.9,
        mob.position.z,
        suppressAttackerWorldSound ? { excludePlayerIds: [attacker.id] } : undefined,
      );
    }
    if (accepted && attacker.gamemode === 'survival') {
      if (stack && result.profile.durabilityCost > 0) {
        attacker.inventory.setSlot(selectedSlot, damageItem(stack, result.profile.durabilityCost));
        attacker.inventoryDirty = true;
      }
      attacker.survival.recordAttack();
    }
    if (accepted && !mob.alive) {
      this.events.emit('entityDeath', {
        entityId: mob.id,
        cause: 'melee',
        playerId: attacker.id,
        attackerId: attacker.id,
        mobKind: mob.kind,
        economyInstanceId: mob.economyInstanceId,
      });
    }
    if (!accepted) return { result: 'immune', targetKind: 'mob' };
    return {
      result: 'hit',
      targetKind: 'mob',
      damageDealt: Number(mobDamage.dealt.toFixed(3)),
      fullHurt: mobDamage.fullHurt,
      ...(result.critical ? { critical: true } : {}),
      ...(mobDamage.killed ? { killed: true } : {}),
    };
  }

  private meleePlayerDetailed(
    attacker: GameplayPlayer,
    victim: GameplayPlayer,
    pose?: CombatPoseSample,
    itemSlot?: number,
    suppressAttackerWorldSound = false,
  ): Omit<CombatActionDiagnostics, 'distance' | 'targetId' | 'requestedRenderTick' | 'resolvedRenderTick' | 'rewindTicks'> {
    const selectedSlot = itemSlot ?? pose?.selectedSlot ?? attacker.selectedSlot;
    const stack = attacker.inventory.getSlot(selectedSlot);
    const result = attacker.combat.performMeleeAttack(stack?.itemId ?? null, {
      critical: {
        fallDistance: pose?.fallDistance ?? attacker.controller.fallDistance,
        onGround: pose?.onGround ?? attacker.controller.onGround,
        sprinting: pose?.sprinting ?? attacker.controller.sprinting,
        inWater: pose?.inWater ?? attacker.controller.inWater,
        onLadder: pose?.onLadder ?? attacker.controller.onLadder,
        riding: pose?.riding ?? Boolean(attacker.ridingCartId),
      },
    });
    const attackerPosition = pose
      ? new Vec3(pose.positionX, pose.positionY, pose.positionZ)
      : attacker.controller.position;
    const godSwordHit = stack?.itemId === ItemId.GodSword;
    const dealt = enchantedMeleeDamage(result.damage, stack);
    const swordBlocked = victim.combat.swordBlocking;
    const damage = this.hurtPlayerDetailed(victim, dealt, 'melee', attackerPosition, {
      critical: result.critical,
      attackerId: attacker.id,
      ...(godSwordHit ? { forceLethal: true } : {}),
    });
    const accepted = damage.outcome === 'hit';
    if (accepted) {
      const igniteTicks = fireAspectIgniteTicks(stack);
      if (igniteTicks > 0) victim.survival.ignite(igniteTicks);
      const pos = victim.controller.position;
      const excludePlayerIds = suppressAttackerWorldSound
        ? [attacker.id, victim.id]
        : [victim.id];
      this.emitWorldSound('combat.hit', pos.x, pos.y + 0.9, pos.z, { excludePlayerIds });
    }
    if (accepted && attacker.gamemode === 'survival') {
      if (stack && result.profile.durabilityCost > 0) {
        attacker.inventory.setSlot(selectedSlot, damageItem(stack, result.profile.durabilityCost));
        attacker.inventoryDirty = true;
      }
      attacker.survival.recordAttack();
    }
    if (damage.outcome !== 'hit') return { result: damage.outcome, targetKind: 'player' };
    const targetHurtSeq = damage.fullHurt ? victim.currentHurtSeq?.() : undefined;
    return {
      result: 'hit',
      targetKind: 'player',
      damageDealt: Number(damage.damageDealt.toFixed(3)),
      fullHurt: damage.fullHurt,
      ...(result.critical ? { critical: true } : {}),
      ...(swordBlocked ? { swordBlocked: true } : {}),
      ...(damage.killed ? { killed: true } : {}),
      ...(targetHurtSeq !== undefined ? { targetHurtSeq } : {}),
    };
  }

  private hurtPlayer(
    victim: GameplayPlayer,
    amount: number,
    cause: 'melee' | 'projectile',
    from: Vec3,
    extras: {
      readonly knockback?: number;
      readonly critical?: boolean;
      readonly ignite?: boolean;
      readonly attackerId?: string;
      readonly forceLethal?: boolean;
    } = {},
  ): boolean {
    return this.hurtPlayerDetailed(victim, amount, cause, from, extras).outcome === 'hit';
  }

  private hurtPlayerDetailed(
    victim: GameplayPlayer,
    amount: number,
    cause: 'melee' | 'projectile',
    from: Vec3,
    extras: {
      readonly knockback?: number;
      readonly critical?: boolean;
      readonly ignite?: boolean;
      readonly attackerId?: string;
      readonly forceLethal?: boolean;
    } = {},
  ): {
    readonly outcome: 'hit' | 'immune' | 'blocked';
    readonly damageDealt: number;
    readonly fullHurt: boolean;
    readonly killed: boolean;
  } {
    if (victim.gamemode !== 'survival' || victim.survival.dead || victim.connectionLost) {
      return { outcome: 'immune', damageDealt: 0, fullHurt: false, killed: false };
    }
    const playerStrike = Boolean(
      extras.attackerId
      && extras.attackerId !== victim.id
      && (cause === 'melee' || cause === 'projectile'),
    );
    if (playerStrike && extras.attackerId && this.blocksPlayerStrike?.(extras.attackerId, victim.id)) {
      return { outcome: 'blocked', damageDealt: 0, fullHurt: false, killed: false };
    }
    const event = this.events.createPlayerDamage(victim.id, amount, cause, extras.attackerId);
    if (extras.attackerId && !pvpAllowed(this.serverMode)) event.cancel();
    this.events.emit('playerDamage', event);
    if (event.cancelled) return { outcome: 'blocked', damageDealt: 0, fullHurt: false, killed: false };
    const result = victim.survival.damage(amount, cause, {
      armor: victim.inventory,
      swordBlocking: victim.combat.swordBlocking,
      ...(extras.forceLethal ? { forceLethal: true } : {}),
    });
    if (!result.accepted) return { outcome: 'immune', damageDealt: 0, fullHurt: false, killed: false };
    if (playerStrike && extras.attackerId) this.notePlayerStrike?.(extras.attackerId, victim.id);
    this.events.emit('playerDamaged', {
      playerId: victim.id,
      amount,
      cause,
      ...(extras.attackerId ? { attackerId: extras.attackerId } : {}),
    });
    if (victim.survival.dead) {
      this.events.emit('entityDeath', {
        entityId: victim.id,
        cause,
        playerId: victim.id,
        deathEventId: victim.survival.deathEventId,
        ...(extras.attackerId ? { attackerId: extras.attackerId } : {}),
      });
    }
    if (extras.ignite) victim.survival.igniteFromArrow();
    if (result.fullHurt) {
      if (extras.attackerId && extras.attackerId !== victim.id) {
        this.mobs.assignOwnedWolfTarget(extras.attackerId, victim.id, 'player', 'assist');
        this.mobs.assignOwnedWolfTarget(victim.id, extras.attackerId, 'player', 'defend');
      }
      if (cause === 'melee') {
        victim.controller.receiveMeleeKnockback({
          x: victim.controller.position.x - from.x,
          z: victim.controller.position.z - from.z,
        }, extras.critical ? PVP_CRITICAL_HORIZONTAL_KNOCKBACK_MULTIPLIER : 1);
      } else if (extras.knockback) {
        const dx = victim.controller.position.x - from.x;
        const dz = victim.controller.position.z - from.z;
        const length = Math.hypot(dx, dz) || 1;
        victim.controller.velocity.x += (dx / length) * extras.knockback;
        victim.controller.velocity.z += (dz / length) * extras.knockback;
      }
    }
    this.respawnIfDead(victim);
    return {
      outcome: 'hit',
      damageDealt: Math.max(0, (result.deathProtected ? result.healthBefore : Math.max(0, result.healthBefore - result.healthAfter)) + result.absorbed),
      fullHurt: result.fullHurt,
      killed: result.killed,
    };
  }
}
