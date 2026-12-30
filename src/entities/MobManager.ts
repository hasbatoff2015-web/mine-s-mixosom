import { Vec3, type Vec3Like } from '../math/vec3';
import { embedArrow, arrowSupportIntact, releaseEmbeddedArrow, type EmbeddedArrowState } from '../combat/ArrowPhysics';
import { BlockId, getBlockDefinition } from '../blocks';
import { applyArrowDragAndGravity, arrowDamageFromVelocity, inaccurateArrowDirection } from '../combat/ArrowPhysics';
import { applyExtraKnockback, applyKnockback, applyMeleeDrag } from '../combat/CombatSystem';
import { HurtResistance } from '../combat/HurtResistance';
import {
  aabbFromBody,
  aabbOverlapsBlockType,
  FIRE_DAMAGE_INTERVAL_SECONDS,
  hasDirectSkyLight,
  isSunHighEnough,
} from '../combat/fireSources';
import { createItemStack, type ItemStack } from '../inventory';
import { combinedLight } from '../world/lightingState';
import type { VoxelWorld } from '../world/World';
import { isInsidePlayableBlock } from '../world/worldBorder';
import {
  MOB_DEFINITIONS,
  getMobDefinition,
  isHostileMob,
  type MobDefinition,
  type MobDisposition,
  type MobKind,
  type MobState,
} from './mobDefinitions';
import {
  clampBossToArena,
  createMegaZombieRuntime,
  MEGA_ZOMBIE_DEATH_SECONDS,
  noteMegaZombieHit,
  pointInArena,
  selectMegaZombieTarget,
  type ArenaAabb,
  type ArenaPoint,
  type BossFocus,
  type MegaZombieRuntime,
} from './megaZombie';
import { hasVoxelLineOfSight, isSpaceClear, moveVoxelBody } from './voxelPhysics';
import {
  MOB_AGGRO_MEMORY_SECONDS,
  MOB_ROUTE_RECHECK_SECONDS,
  MOB_UNREACHABLE_SECONDS,
  footprintTouchesLava,
  forwardStepVerdict,
  hasMobVisibility,
  lavaEscapeDirection,
  mobIgnoresLava,
  mobUsesGroundRoute,
  pickSafeDirection,
  trappedExitDirection,
} from './mobRoute';
import { interpolatePose, interpolateVec3, shouldSnapPose } from '../core/entityInterpolation';
import {
  CHUNK_SIZE,
  FIXED_DT,
  GRAVITY,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  clamp,
  floorDiv,
} from '../core/constants';
import { daylightFactor } from '../gameplay/daylight';
import { systemRandomFn } from '../gameplay/random';
import type { EntityHost, EntityVisual, MobModel, MobVisualState } from './EntityHost';
import { isEntityHost } from './EntityHost';
import { resolveEntityHost } from './resolveEntityHost';
import { rayAabbDistance } from '../world/collision';
import { HUMANOID_DEATH_ANIMATION_SECONDS } from './humanoidDeath';
import { pickCatVariant, pickPassiveSpawnKind, pickWolfCoat } from './petSpawn';
import {
  CAT_FEAR_DISTANCE_SQ,
  CAT_FEAR_SECONDS,
  PET_COMBAT_ABANDON_OWNER_DISTANCE_SQ,
  PET_COMBAT_SPEED_FACTOR,
  PET_COMBAT_TARGET_TIMEOUT_SECONDS,
  PET_FLEE_SPEED_FACTOR,
  PET_FOLLOW_SPEED_FACTOR,
  PET_FOLLOW_STOP_DISTANCE_SQ,
  PET_TELEPORT_COOLDOWN_SECONDS,
  PET_TELEPORT_DISTANCE_SQ,
  WILD_PET_WANDER_RADIUS_SQ,
  WILD_WOLF_ANGER_SECONDS,
  WOLF_ATTACK_DAMAGE,
} from './petConstants';
import { COSMETIC_PET_WORLD_CAP, isCosmeticPetKind } from './cosmeticPets';
import { stepBeeFlight, stepMiniCreeperFollow } from './cosmeticPetMotion';
import { advanceBeeAnimSeconds } from './beeVisual';
import { fallbackCatVariant, fallbackWolfCoat, isPetKind, samePetOwner, type CatVariant, type PetCombatPriority, type PetCombatTargetKind, type WolfCoat } from './petTypes';
import { petBodyTexturePath } from './petAppearance';
import { findSafePetTeleport, lastPetTeleportSearchStats, resetPetTeleportSearchStats } from './petTeleport';
import { isCatFearSuppressed, resolvePetInteract, sanitizeTameProgress, type PetInteractResult } from './petTaming';
import { recordMobPose, rewindMobPose, type MobPoseSample, type RewoundMobPose } from './mobPoseHistory';
import { raycastMobTarget } from './mobTargetBounds';
import { DEFAULT_MAX_TAMED_PETS } from '../gameplay/petLimit';

export const MOB_HURT_FLASH_SECONDS = 0.22;
/** Client death pose duration. Simulation removal uses the same window. */
export const MOB_DEATH_ANIMATION_SECONDS = HUMANOID_DEATH_ANIMATION_SECONDS;
/** Night surface hostile attempts relative to the previous unrestricted rate. */
export const SURFACE_NIGHT_HOSTILE_SPAWN_FACTOR = 0.5;
/** Skip a new cave hostile if another living hostile is already this close. */
export const CAVE_HOSTILE_DENSITY_RADIUS = 12;
/** At most one newly spawned cave hostile per chunk in a single spawn event. */
export const MAX_NEW_CAVE_HOSTILES_PER_CHUNK_EVENT = 1;
export const LOCAL_PLAYER_FOCUS_ID = 'local-player';
export const SKELETON_ARROW_MUZZLE_HEIGHT = 1.36;
export const SKELETON_ARROW_MUZZLE_SIDE = 0.30;
export const SKELETON_ARROW_MUZZLE_FORWARD = 0.18;
const HOSTILE_SPAWN_LIGHT_MAX = 7;
const PASSIVE_SPAWN_LIGHT_MIN = 9;
const CAVE_SPAWN_SKY_MAX = 7;

export function mobHurtFlashIntensity(secondsLeft: number): number {
  if (!Number.isFinite(secondsLeft) || secondsLeft <= 0) return 0;
  return Math.min(1, secondsLeft / MOB_HURT_FLASH_SECONDS);
}

export function applyMobHurtTint(
  rgb: readonly [number, number, number],
  intensity: number,
): [number, number, number] {
  const t = Math.max(0, Math.min(1, intensity));
  return [
    Math.min(1.2, rgb[0] * (1 - t * 0.12) + t * 0.95),
    rgb[1] * (1 - t * 0.82),
    rgb[2] * (1 - t * 0.82),
  ];
}

/**
 * Death pose clock for rendering. Prefer a render-loop elapsed time so the fall
 * is not quantized to 20 TPS. Tests that never call `advanceDeathVisuals` keep
 * the tick-interpolated `deathSeconds` fallback (same curve, chicken-flap style).
 */
export function mobDeathVisualSeconds(
  deathSeconds: number,
  alpha = 1,
  renderElapsed?: number,
): number {
  if (renderElapsed !== undefined && Number.isFinite(renderElapsed)) {
    return Math.max(0, renderElapsed);
  }
  const t = Math.max(0, Math.min(1, alpha));
  return Math.max(0, deathSeconds - FIXED_DT * (1 - t));
}

function walkRate(kind: MobKind, speed: number): number {
  // Short steps track distance even at low speed near the owner or target.
  if (kind === 'creeper' || kind === 'pet_creeper') return speed * 4.5;
  return Math.max(3, speed * 4.5);
}

export const HOSTILE_KINDS: readonly MobKind[] = ['zombie', 'skeleton', 'creeper', 'spider'];
const UP = new Vec3(0, 1, 0);
/** Soft horizontal steering budget. Pets do not raise this even if the tamed ceiling grows. */
export const MAX_SEPARATION_PAIR_CHECKS = 1_024;
const MAX_SEPARATION_PAIRS = MAX_SEPARATION_PAIR_CHECKS;

export type MobRemovalReason = 'death' | 'explosion' | 'despawn' | 'removed' | 'cleared' | 'capacity';
export type MobDamageSource = 'player' | 'projectile' | 'fire' | 'explosion' | 'environment' | 'mob';

export interface MobSpawnOptions {
  readonly id?: string;
  readonly velocity?: Vec3Like;
  readonly health?: number;
  readonly ageSeconds?: number;
  readonly state?: MobState;
  /** Bypasses population caps; intended for restore and debug commands. */
  readonly force?: boolean;
  readonly ownerId?: string;
  readonly sitting?: boolean;
  readonly catVariant?: CatVariant;
  readonly wolfCoat?: WolfCoat;
  readonly angry?: boolean;
  readonly tameProgress?: number;
  readonly tameProgressPlayerId?: string;
  /**
   * Stable economic identity. Not the visual `mob-N` id.
   * Restored from a save. Generated once when missing.
   */
  readonly economyInstanceId?: string;
  /** Arena for a mega zombie. Ignored by every other kind. */
  readonly bossArena?: ArenaAabb;
  /** Configured `/boss setspawn` point. HP-bar range uses this. */
  readonly bossSpawn?: ArenaPoint;
}

export interface MobDamageOptions {
  readonly source?: MobDamageSource;
  readonly attackerPosition?: Vec3Like;
  readonly attackerYaw?: number;
  readonly extraKnockbackLevel?: number;
  /** Existing projectile/explosion impulse only; never used for melee. Blocks/s. */
  readonly knockback?: number;
  readonly igniteTicks?: number;
  readonly attackerId?: string;
  /** Authoritative god-sword hit. Ignores i-frames and starts the normal death. */
  readonly lethal?: boolean;
}

export interface MobPlayerDamageEvent {
  readonly targetPlayerId: string;
  readonly amount: number;
  readonly source: 'melee' | 'arrow';
  readonly mobId: string;
  readonly mobKind: MobKind;
  readonly position: Vec3;
  /** Projectile impulse only. Melee uses the canonical full-hurt transform. */
  readonly knockback?: Vec3;
  readonly attackerPlayerId?: string;
}

export interface MobExplosionEvent {
  readonly sourceId: string;
  readonly position: Vec3;
  readonly radius: number;
  readonly power: number;
}

export interface MobDrop {
  readonly sourceId: string;
  readonly stack: ItemStack;
  readonly position: Vec3;
  readonly velocity: Vec3;
}

export interface MobProjectileSpawnEvent {
  readonly projectileId: string;
  readonly ownerId: string;
  readonly position: Vec3;
  readonly velocity: Vec3;
}

export interface MobPlayerFocus {
  readonly id: string;
  readonly position: Readonly<Vec3>;
  readonly eyePosition?: Readonly<Vec3>;
  readonly alive?: boolean;
  /** False keeps the player in spawn/despawn interest but disables hostile targeting. */
  readonly targetable?: boolean;
  readonly heldItemId?: string;
  readonly name?: string;
}

export interface MobUpdateContext {
  /** Feet-anchored player position. Omitting it pauses player-aware AI and auto-spawning. */
  readonly playerPosition?: Readonly<Vec3>;
  readonly playerEyePosition?: Readonly<Vec3>;
  readonly playerAlive?: boolean;
  /** False keeps spawning/despawning centred on the player but disables hostile targeting. */
  readonly playerTargetable?: boolean;
  readonly heldItemId?: string;
  /**
   * Multiplayer foci. When present, each mob targets the nearest targetable player
   * and despawn uses the nearest living player. Automatic spawn still runs once per
   * interval against one randomly chosen living player so density is not doubled.
   */
  readonly players?: readonly MobPlayerFocus[];
  /** 0..1; if omitted it is derived from `world.timeOfDay`. */
  readonly daylight?: number;
  readonly lightLevelAt?: (position: Readonly<Vec3>) => number;
  readonly onPlayerDamage?: (event: MobPlayerDamageEvent) => void;
  readonly onExplosion?: (event: MobExplosionEvent) => void;
  readonly onProjectileSpawn?: (event: MobProjectileSpawnEvent) => void;
}

export interface MobManagerOptions {
  readonly maxMobs?: number;
  readonly passiveCap?: number;
  readonly hostileCap?: number;
  /** Protected tamed-pet safety ceiling. Does not replace per-player `pets.limit.N`. */
  readonly maxTamedPets?: number;
  readonly maxProjectiles?: number;
  readonly automaticSpawning?: boolean;
  /** Nether worlds spawn only surface nether skeletons and do not sunburn them. */
  readonly spawnProfile?: 'overworld' | 'nether';
  readonly spawnIntervalSeconds?: number;
  readonly minimumSpawnDistance?: number;
  readonly maximumSpawnDistance?: number;
  /** Test override. Production night surface hostiles use `SURFACE_NIGHT_HOSTILE_SPAWN_FACTOR`. */
  readonly surfaceHostileSpawnFactor?: number;
  readonly caveHostileDensityRadius?: number;
  readonly random?: () => number;
  readonly arrowVisualFactory?: unknown;
  readonly onSpawn?: (mob: Readonly<MobEntity>) => void;
  readonly onRemove?: (mob: Readonly<MobEntity>, reason: MobRemovalReason) => void;
  readonly onDrop?: (drop: MobDrop) => void;
  readonly onPlayerDamage?: (event: MobPlayerDamageEvent) => void;
  readonly onExplosion?: (event: MobExplosionEvent) => void;
  readonly onProjectileSpawn?: (event: MobProjectileSpawnEvent) => void;
  /** Server-authoritative visual events (one entity id). */
  readonly onHurt?: (mob: Readonly<MobEntity>) => void;
  readonly onDeath?: (mob: Readonly<MobEntity>) => void;
  readonly onPersistentStateChanged?: () => void;
  readonly onProjectileRemove?: (id: string) => void;
  /** Fired once when a skeleton arrow embeds in a collision block. */
  readonly onArrowBlockHit?: (x: number, y: number, z: number) => void;
  /**
   * Return false to skip creating a new mob. Restore / `force` spawn bypasses this.
   * Existing mobs are never removed by this callback.
   */
  readonly allowSpawn?: (kind: MobKind, x: number, y: number, z: number) => boolean;
}

export interface MobRaycastHit {
  readonly mob: MobEntity;
  readonly distance: number;
  readonly point: Vec3;
  readonly renderTick?: number;
}

export type MobRaycastPose = 'sim' | 'render';

export interface SerializedMob {
  readonly id: string;
  readonly kind: MobKind;
  readonly position: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
  readonly health: number;
  readonly state: MobState;
  readonly ageSeconds: number;
  readonly fuseSeconds: number;
  readonly ownerId?: string;
  readonly sitting?: boolean;
  readonly variant?: string;
  readonly angry?: boolean;
  readonly tameProgress?: number;
  readonly tameProgressPlayerId?: string;
  readonly economyInstanceId?: string;
}

interface MobProjectile {
  readonly id: string;
  readonly ownerId: string;
  readonly ownerKind: MobKind;
  readonly visual?: EntityVisual;
  readonly position: Vec3;
  readonly previousPosition: Vec3;
  readonly velocity: Vec3;
  /** Rendered flight direction: this tick's movement, retained on embed. */
  readonly visualDirection: Vec3;
  ageSeconds: number;
  damage: number;
  inGround: boolean;
  embedded?: EmbeddedArrowState;
}

export interface MobProjectilePlayerHit {
  readonly focus: MobPlayerFocus;
  readonly distance: number;
}

/** Deterministic simulation-space bow hand; visuals consume the same projectile origin. */
export function skeletonArrowMuzzle(position: Vec3Like, yaw: number): Vec3 {
  return new Vec3(
    position.x - Math.cos(yaw) * SKELETON_ARROW_MUZZLE_SIDE - Math.sin(yaw) * SKELETON_ARROW_MUZZLE_FORWARD,
    position.y + SKELETON_ARROW_MUZZLE_HEIGHT,
    position.z + Math.sin(yaw) * SKELETON_ARROW_MUZZLE_SIDE - Math.cos(yaw) * SKELETON_ARROW_MUZZLE_FORWARD,
  );
}

/** Nearest living/targetable canonical player AABB intersected by one swept segment. */
export function nearestMobProjectilePlayerHit(
  from: Vec3Like,
  to: Vec3Like,
  foci: readonly MobPlayerFocus[],
): MobProjectilePlayerHit | undefined {
  const movement = new Vec3().subVectors(to, from);
  const span = movement.length();
  if (span <= 1e-8) return undefined;
  const direction = movement.normalize();
  let nearest: MobProjectilePlayerHit | undefined;
  const halfWidth = PLAYER_WIDTH / 2;
  for (const focus of foci) {
    if (focus.alive === false || focus.targetable === false) continue;
    const hit = rayAabbDistance(from, direction, {
      minX: focus.position.x - halfWidth,
      minY: focus.position.y,
      minZ: focus.position.z - halfWidth,
      maxX: focus.position.x + halfWidth,
      maxY: focus.position.y + PLAYER_HEIGHT,
      maxZ: focus.position.z + halfWidth,
    });
    if (!hit || hit.distance < 0 || hit.distance > span) continue;
    if (!nearest || hit.distance < nearest.distance) nearest = { focus, distance: hit.distance };
  }
  return nearest;
}

type HostileIntent =
  | { kind: 'idle' }
  | { kind: 'visible'; target: MobPlayerFocus; distance: number; horizontal: Vec3 }
  | { kind: 'remembered'; horizontal: Vec3; distanceToMemory: number };

export class MobEntity {
  readonly definition: MobDefinition;
  readonly position: Vec3;
  readonly previousPosition = new Vec3();
  readonly velocity: Vec3;
  readonly visual?: EntityVisual;
  readonly model?: MobModel;
  health: number;
  state: MobState;
  ageSeconds: number;
  onGround = false;
  attackCooldownSeconds = 0;
  spiderPounced = false;
  spiderPounce?: { targetId: string; launch: Vec3; windup: number };
  stateSeconds = 0;
  decisionSeconds = 0;
  hurtSeconds = 0;
  readonly hurtResistance = new HurtResistance();
  /** Transient melee motion: AI must not replace an airborne hurt impulse. */
  meleeKnockback = false;
  hurtFlashSeconds = 0;
  deathSeconds = 0;
  /**
   * Client-only render elapsed for the death pose. Advanced from the frame loop,
   * not from server snapshots or the 20 TPS tick.
   */
  deathVisualElapsed = 0;
  deathVisualActive = false;
  fuseSeconds = 0;
  burnAccumulator = 0;
  fireDamageTimer = 0;
  farSeconds = 0;
  walkPhase = 0;
  /** AI locomotion intent, never recoil/separation velocity. */
  locomotionSpeed = 0;
  previousWalkPhase = 0;
  facingYaw = 0;
  previousFacingYaw = 0;
  fleeSeconds = 0;
  fireTicks = 0;
  contactBurning = false;
  sunlightBurning = false;
  fireOverlay?: EntityVisual;
  readonly wanderDirection = new Vec3();
  resumeState: MobState = 'idle';
  deathDropsEmitted = false;
  /** Last snapshot `hurt` flag; rising edge starts a per-entity flash. */
  networkHurt = false;
  /** Render pose from snapshot interpolation; physics keep `position`. */
  networkRenderPose?: { x: number; y: number; z: number; yaw: number };
  /** Server tick corresponding to `networkRenderPose`. */
  networkRenderTick?: number;
  /** Bounded presentation history. Not serialized. */
  readonly poseHistory: MobPoseSample[] = [];
  ownerId?: string;
  sitting = false;
  tameProgress = 0;
  tameProgressPlayerId?: string;
  catVariant?: CatVariant;
  wolfCoat?: WolfCoat;
  angry = false;
  angrySeconds = 0;
  /** Server-only mega zombie combat memory. Not serialized. */
  boss?: MegaZombieRuntime;
  combatTargetId?: string;
  combatTargetKind?: PetCombatTargetKind;
  combatPriority?: PetCombatPriority;
  combatTargetSeconds = 0;
  teleportCooldown = 0;
  /** Hard pet relocation. Pose history must not interpolate across it. */
  poseEpoch = 0;
  petHomeX?: number;
  petHomeZ?: number;
  /** Server-owned reward identity. Never derived from `mob-N`. */
  economyInstanceId = '';
  /** Hysteresis for the mini creeper. Not serialized. */
  cosmeticFollowActive = false;
  cosmeticAnchorX?: number;
  cosmeticAnchorY?: number;
  cosmeticAnchorZ?: number;
  /** Render-only bee clock. Not part of the 20 TPS snapshot. */
  beeAnimSeconds = 0;
  beeClockMs?: number;
  /** Hostile sight memory. Not serialized: a reload may look again. */
  aggroTargetId?: string;
  aggroSeenX = 0;
  aggroSeenY = 0;
  aggroSeenZ = 0;
  aggroSeen = false;
  sinceSeenSeconds = 0;
  unreachableSeconds = 0;
  goalDistance = -1;
  progressSampleSeconds = 0;
  /** Cached safe heading. Recomputed on MOB_ROUTE_RECHECK_SECONDS, not every tick. */
  routeCooldown = 0;
  routeX = 0;
  routeZ = 0;
  routeValid = false;
  yieldSeconds = 0;
  stuckSeconds = 0;

  constructor(
    readonly id: string,
    readonly kind: MobKind,
    position: Vec3Like,
    velocity: Vec3Like,
    health: number,
    state: MobState,
    ageSeconds: number,
    model?: MobModel,
    visual?: EntityVisual,
  ) {
    this.definition = getMobDefinition(kind);
    this.position = new Vec3(position.x, position.y, position.z);
    this.previousPosition.copy(this.position);
    this.velocity = new Vec3(velocity.x, velocity.y, velocity.z);
    this.health = health;
    this.state = state;
    this.ageSeconds = ageSeconds;
    this.model = model;
    this.visual = visual ?? model?.root;
  }

  get alive(): boolean {
    return this.state !== 'die' && this.health > 0;
  }

  get isOnFire(): boolean {
    return this.alive && (this.fireTicks > 0 || this.contactBurning || this.sunlightBurning);
  }

  get eyePosition(): Vec3 {
    return this.position.clone().addScaledVector(UP, this.definition.eyeHeight);
  }
}

/**
 * Bounded voxel-mob simulation. It deliberately uses direct steering rather than
 * heavyweight pathfinding, keeping 20 TPS updates inexpensive in a browser.
 */
export class MobManager {
  private readonly mobsById = new Map<string, MobEntity>();
  private readonly projectiles = new Map<string, MobProjectile>();
  private readonly host: EntityHost;
  private readonly ownsHost: boolean;
  private readonly pendingDrops: MobDrop[] = [];
  private readonly pendingPlayerDamage: MobPlayerDamageEvent[] = [];
  private readonly pendingExplosions: MobExplosionEvent[] = [];
  private readonly maxMobs: number;
  private readonly passiveCap: number;
  private readonly hostileCap: number;
  private readonly maxTamedPets: number;
  private readonly maxProjectiles: number;
  private readonly automaticSpawning: boolean;
  private readonly spawnIntervalSeconds: number;
  private readonly minimumSpawnDistance: number;
  private readonly maximumSpawnDistance: number;
  private readonly surfaceHostileSpawnFactor: number;
  private readonly caveHostileDensityRadius: number;
  private readonly random: () => number;
  private mobIdCounter = 0;
  private projectileIdCounter = 0;
  private spawnTimer = 0;
  private disposed = false;
  private playerById = new Map<string, MobPlayerFocus>();
  private readonly bossFocusScratch: BossFocus[] = [];
  private readonly bossEye = new Vec3();
  private readonly bossTargetEye = new Vec3();
  teleportCandidateChecks = 0;
  teleportSearches = 0;
  lastSeparationPairChecks = 0;
  private spawnProfile: 'overworld' | 'nether' | undefined;

  constructor(
    sceneOrHost: EntityHost | object,
    private readonly world: VoxelWorld,
    private readonly options: MobManagerOptions = {},
  ) {
    this.ownsHost = !isEntityHost(sceneOrHost);
    this.host = resolveEntityHost(sceneOrHost, {
      arrowVisuals: options.arrowVisualFactory,
      ownsArrowVisuals: options.arrowVisualFactory ? false : undefined,
    });
    this.maxMobs = Math.max(1, Math.floor(options.maxMobs ?? 48));
    this.passiveCap = Math.max(0, Math.min(this.maxMobs, Math.floor(options.passiveCap ?? 20)));
    this.hostileCap = Math.max(0, Math.min(this.maxMobs, Math.floor(options.hostileCap ?? 28)));
    this.maxTamedPets = Math.max(1, Math.floor(options.maxTamedPets ?? DEFAULT_MAX_TAMED_PETS));
    this.maxProjectiles = Math.max(1, Math.floor(options.maxProjectiles ?? 64));
    this.automaticSpawning = options.automaticSpawning ?? true;
    this.spawnIntervalSeconds = Math.max(0.25, options.spawnIntervalSeconds ?? 2);
    this.minimumSpawnDistance = Math.max(4, options.minimumSpawnDistance ?? 14);
    this.maximumSpawnDistance = Math.max(
      this.minimumSpawnDistance + 1,
      options.maximumSpawnDistance ?? 34,
    );
    this.surfaceHostileSpawnFactor = Math.max(
      0,
      Math.min(1, options.surfaceHostileSpawnFactor ?? SURFACE_NIGHT_HOSTILE_SPAWN_FACTOR),
    );
    this.caveHostileDensityRadius = Math.max(
      4,
      options.caveHostileDensityRadius ?? CAVE_HOSTILE_DENSITY_RADIUS,
    );
    this.random = options.random ?? systemRandomFn;
    this.spawnProfile = options.spawnProfile;
  }

  /** Singleplayer swaps the voxel world without rebuilding the manager. */
  bindWorld(world: VoxelWorld): void {
    (this as unknown as { world: VoxelWorld }).world = world;
  }

  setSpawnProfile(profile: 'overworld' | 'nether' | undefined): void {
    this.spawnProfile = profile;
  }

  get count(): number {
    return this.mobsById.size;
  }

  get projectileCount(): number {
    return this.projectiles.size;
  }

  get entities(): readonly MobEntity[] {
    return [...this.mobsById.values()];
  }

  get(id: string): MobEntity | undefined {
    return this.mobsById.get(id);
  }

  networkProjectiles(): ReadonlyArray<{
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly vx: number;
    readonly vy: number;
    readonly vz: number;
    readonly inGround: boolean;
    readonly impactVx: number;
    readonly impactVy: number;
    readonly impactVz: number;
  }> {
    return [...this.projectiles.values()].map((projectile) => ({
      id: projectile.id,
      x: projectile.position.x,
      y: projectile.position.y,
      z: projectile.position.z,
      vx: projectile.velocity.x,
      vy: projectile.velocity.y,
      vz: projectile.velocity.z,
      inGround: projectile.inGround,
      impactVx: projectile.visualDirection.x,
      impactVy: projectile.visualDirection.y,
      impactVz: projectile.visualDirection.z,
    }));
  }

  applyAuthoritativeHurt(id: string): boolean {
    const mob = this.mobsById.get(id);
    if (!mob) return false;
    mob.hurtFlashSeconds = MOB_HURT_FLASH_SECONDS;
    this.applyMobLight(mob);
    return true;
  }

  applyAuthoritativeDeath(id: string): boolean {
    const mob = this.mobsById.get(id);
    if (!mob) return false;
    if (mob.state !== 'die') this.beginDeath(mob);
    return true;
  }

  shouldKeepRemoteDeath(id: string): boolean {
    const mob = this.mobsById.get(id);
    if (!mob || mob.state !== 'die') return false;
    const limit = mob.kind === 'mega_zombie' ? MEGA_ZOMBIE_DEATH_SECONDS : MOB_DEATH_ANIMATION_SECONDS;
    return mob.deathSeconds < limit;
  }

  setNetworkRenderPose(id: string, x?: number, y?: number, z?: number, yaw?: number, tick?: number): void {
    const mob = this.mobsById.get(id);
    if (!mob) return;
    if (x === undefined || y === undefined || z === undefined) {
      mob.networkRenderPose = undefined;
      mob.networkRenderTick = undefined;
      return;
    }
    mob.networkRenderPose = { x, y, z, yaw: yaw ?? mob.facingYaw };
    mob.networkRenderTick = tick;
  }

  tickRemoteVisuals(delta: number): void {
    for (const mob of this.mobsById.values()) {
      if (mob.hurtFlashSeconds > 0) {
        mob.hurtFlashSeconds = Math.max(0, mob.hurtFlashSeconds - delta);
        this.applyMobLight(mob);
      }
      const skeleton = mob.kind === 'skeleton' || mob.kind === 'nether_skeleton';
      if (skeleton || mob.boss || mob.kind === 'creeper' || mob.kind === 'pet_creeper') mob.ageSeconds += delta;
      if (mob.boss) mob.attackCooldownSeconds = Math.max(0, mob.attackCooldownSeconds - delta);
      const speed = Math.hypot(mob.velocity.x, mob.velocity.z);
      mob.locomotionSpeed = mob.sitting ? 0 : speed;
      if (!mob.sitting && speed > 0.05) {
        mob.previousWalkPhase = mob.walkPhase;
        mob.walkPhase += delta * walkRate(mob.kind, speed);
      }
      if (mob.state === 'die') {
        mob.deathSeconds += delta;
      } else if (skeleton || mob.kind === 'mega_zombie') {
        mob.stateSeconds += delta;
      }
    }
  }

  /**
   * Render-loop death pose clock. Call once per frame with the real frame dt.
   * Does not start or restart on snapshots; `beginDeath` arms the clock once.
   */
  advanceDeathVisuals(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const dt = Math.min(deltaSeconds, 0.25);
    for (const mob of this.mobsById.values()) {
      if (mob.state !== 'die') {
        mob.deathVisualActive = false;
        mob.deathVisualElapsed = 0;
        continue;
      }
      if (!mob.deathVisualActive) {
        mob.deathVisualElapsed = mob.deathSeconds;
        mob.deathVisualActive = true;
      }
      mob.deathVisualElapsed += dt;
    }
  }

  countByDisposition(disposition: MobDisposition): number {
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || mob.definition.disposition !== disposition) continue;
      if (mob.ownerId) continue;
      count += 1;
    }
    return count;
  }

  countOwnedPets(playerId: string): number {
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (mob.alive && mob.ownerId === playerId && isPetKind(mob.kind)) count += 1;
    }
    return count;
  }

  countTamedPets(): number {
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (!mob.ownerId || isCosmeticPetKind(mob.kind)) continue;
      count += 1;
    }
    return count;
  }

  countCosmeticPets(): number {
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (mob.alive && isCosmeticPetKind(mob.kind)) count += 1;
    }
    return count;
  }

  countWildMobs(): number {
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (!mob.ownerId) count += 1;
    }
    return count;
  }

  isTamedPet(mob: MobEntity): boolean {
    return Boolean(mob.ownerId) && isPetKind(mob.kind);
  }

  countByKind(kind: MobKind): number {
    let count = 0;
    for (const mob of this.mobsById.values()) if (mob.alive && mob.kind === kind) count += 1;
    return count;
  }

  /** Shared spawn-space test used by natural spawning and placed spawners. */
  canSpawnAt(kind: MobKind, position: Readonly<Vec3>, reason: 'natural' | 'spawner' = 'natural'): boolean {
    const definition = getMobDefinition(kind);
    if (!isInsidePlayableBlock(Math.floor(position.x), Math.floor(position.z))) return false;
    return this.spawnPositionIsValid(position, definition, definition.disposition, kind, reason);
  }

  hasSpawnRoom(kind: MobKind): boolean {
    const definition = getMobDefinition(kind);
    if (isCosmeticPetKind(kind)) return false;
    if (!this.hasPopulationRoom(definition.disposition)) return false;
    return this.countWildMobs() < this.maxMobs;
  }

  countKindNear(kind: MobKind, x: number, y: number, z: number, inflate: number): number {
    const minX = x - inflate;
    const maxX = x + inflate;
    const minY = y - inflate;
    const maxY = y + inflate;
    const minZ = z - inflate;
    const maxZ = z + inflate;
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || mob.kind !== kind) continue;
      if (mob.position.x < minX || mob.position.x > maxX) continue;
      if (mob.position.y < minY || mob.position.y > maxY) continue;
      if (mob.position.z < minZ || mob.position.z > maxZ) continue;
      count += 1;
    }
    return count;
  }

  spawn(
    kind: MobKind,
    position: Vec3Like,
    spawnOptions: MobSpawnOptions = {},
  ): MobEntity | undefined {
    this.assertActive();
    const definition = getMobDefinition(kind);
    const cosmetic = isCosmeticPetKind(kind);
    if (cosmetic && !spawnOptions.ownerId) return undefined;
    if (cosmetic && this.countCosmeticPets() >= COSMETIC_PET_WORLD_CAP) return undefined;
    const tamed = Boolean(spawnOptions.ownerId) && !cosmetic;
    if (!spawnOptions.force && tamed && this.countTamedPets() >= this.maxTamedPets) {
      return undefined;
    }
    if (!spawnOptions.force && !tamed && !cosmetic && !this.hasPopulationRoom(definition.disposition)) {
      return undefined;
    }
    if (!spawnOptions.force && this.options.allowSpawn
      && !this.options.allowSpawn(kind, position.x, position.y, position.z)) {
      return undefined;
    }
    if (!cosmetic && !spawnOptions.force && !isInsidePlayableBlock(Math.floor(position.x), Math.floor(position.z))) {
      return undefined;
    }
    if (cosmetic && !isInsidePlayableBlock(Math.floor(position.x), Math.floor(position.z))) {
      return undefined;
    }
    if (!tamed && !cosmetic && this.countWildMobs() >= this.maxMobs) {
      if (!spawnOptions.force) return undefined;
      this.evictFarthestOrOldest(position);
      if (this.countWildMobs() >= this.maxMobs) return undefined;
    }
    const catVariant = kind === 'cat'
      ? fallbackCatVariant(spawnOptions.catVariant ?? pickCatVariant(this.random))
      : undefined;
    const wolfCoat = kind === 'wolf'
      ? (spawnOptions.wolfCoat !== undefined
        ? fallbackWolfCoat(spawnOptions.wolfCoat)
        : pickWolfCoat(this.random))
      : undefined;
    const texturePath = petBodyTexturePath({
      kind,
      ownerId: spawnOptions.ownerId,
      angry: spawnOptions.angry,
      variant: catVariant ?? wolfCoat,
    });
    const created = this.host.createMob(kind, texturePath ? { texturePath } : undefined);
    const visual = created?.visual as EntityVisual | undefined;
    const model = created?.model;
    const id = this.allocateMobId(spawnOptions.id);
    if (visual) {
      visual.userData.entityId = id;
      visual.userData.mobKind = kind;
      this.host.attach(visual);
    }
    const velocity = spawnOptions.velocity ?? new Vec3();
    const health = clamp(
      spawnOptions.health ?? definition.maxHealth,
      0,
      definition.maxHealth,
    );
    const state = health <= 0 ? 'die' : spawnOptions.state ?? 'idle';
    const mob = new MobEntity(
      id,
      kind,
      position,
      velocity,
      health,
      state,
      Math.max(0, spawnOptions.ageSeconds ?? 0),
      model,
      visual,
    );
    if (spawnOptions.ownerId) mob.ownerId = spawnOptions.ownerId;
    mob.sitting = spawnOptions.sitting === true;
    const progress = sanitizeTameProgress(
      spawnOptions.tameProgress,
      spawnOptions.tameProgressPlayerId,
      spawnOptions.ownerId,
    );
    mob.tameProgress = progress.progress;
    mob.tameProgressPlayerId = progress.playerId;
    if (catVariant) mob.catVariant = catVariant;
    if (wolfCoat) mob.wolfCoat = wolfCoat;
    mob.angry = spawnOptions.angry === true;
    if (mob.sitting) {
      mob.velocity.x = 0;
      mob.velocity.z = 0;
    }
    mob.economyInstanceId = isEconomyInstanceId(spawnOptions.economyInstanceId)
      ? spawnOptions.economyInstanceId
      : globalThis.crypto.randomUUID();
    if (kind === 'mega_zombie') {
      mob.boss = createMegaZombieRuntime(spawnOptions.bossArena ?? null, spawnOptions.bossSpawn ?? null);
      if (mob.boss.arena) {
        clampBossToArena(mob.position, mob.velocity, mob.boss.arena, mob.definition.width, mob.definition.height);
      }
    }
    this.mobsById.set(id, mob);
    this.syncVisual(mob, 0, 1);
    this.applyMobLight(mob);
    this.options.onSpawn?.(mob);
    return mob;
  }

  update(deltaSeconds: number, context: MobUpdateContext = {}): void {
    if (this.disposed || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const delta = Math.min(deltaSeconds, 0.25);
    const daylight = clamp(context.daylight ?? daylightFactor(this.world.timeOfDay), 0, 1);
    const foci = this.resolvePlayerFoci(context);
    this.playerById.clear();
    for (const focus of foci) this.playerById.set(focus.id, focus);
    const spawnCandidates = foci.filter((focus) => focus.alive !== false);

    if (this.automaticSpawning && spawnCandidates.length > 0) {
      this.spawnTimer += delta;
      while (this.spawnTimer >= this.spawnIntervalSeconds) {
        this.spawnTimer -= this.spawnIntervalSeconds;
        const focus = spawnCandidates[Math.floor(this.random() * spawnCandidates.length)]!;
        this.tryAutomaticSpawn(focus.position, daylight, context.lightLevelAt);
      }
    }

    this.applyBoundedSeparation(delta);

    for (const mob of [...this.mobsById.values()]) {
      mob.previousPosition.copy(mob.position);
      mob.previousFacingYaw = mob.facingYaw;
      mob.previousWalkPhase = mob.walkPhase;
      mob.locomotionSpeed = 0;
      mob.ageSeconds += delta;
      mob.hurtResistance.advance(delta);
      mob.attackCooldownSeconds = Math.max(0, mob.attackCooldownSeconds - delta);
      mob.stateSeconds += delta;
      mob.decisionSeconds -= delta;
      mob.routeCooldown = Math.max(0, mob.routeCooldown - delta);
      mob.yieldSeconds = Math.max(0, mob.yieldSeconds - delta);
      mob.progressSampleSeconds = Math.max(0, mob.progressSampleSeconds - delta);
      mob.fleeSeconds = Math.max(0, mob.fleeSeconds - delta);
      mob.teleportCooldown = Math.max(0, mob.teleportCooldown - delta);
      if (mob.combatTargetSeconds > 0) {
        mob.combatTargetSeconds = Math.max(0, mob.combatTargetSeconds - delta);
        if (mob.combatTargetSeconds === 0) this.clearCombatTarget(mob);
      }
      if (mob.angrySeconds > 0) {
        mob.angrySeconds = Math.max(0, mob.angrySeconds - delta);
        if (mob.angrySeconds === 0) mob.angry = false;
      }

      if (mob.state === 'die') {
        mob.deathSeconds += delta;
        this.snapMobRender(mob);
        const deathLimit = mob.kind === 'mega_zombie' ? MEGA_ZOMBIE_DEATH_SECONDS : MOB_DEATH_ANIMATION_SECONDS;
        if (mob.deathSeconds >= deathLimit) this.finishDeath(mob);
        continue;
      }

      const nearestAlive = this.nearestFocus(mob, foci, false);
      const nearestTarget = this.nearestFocus(mob, foci, true);
      if (mob.hurtSeconds > 0) {
        mob.hurtSeconds = Math.max(0, mob.hurtSeconds - delta);
        if (mob.hurtSeconds === 0 && mob.alive) this.changeState(mob, mob.resumeState);
      }
      // Mega Zombie stays in its attack cycle while hurt. Other mobs still pause.
      if (mob.kind === 'mega_zombie' || (mob.hurtSeconds <= 0 && !mob.meleeKnockback)) {
        this.updateAi(mob, delta, nearestTarget, context, daylight);
      }
      if (mob.hurtFlashSeconds > 0) {
        mob.hurtFlashSeconds = Math.max(0, mob.hurtFlashSeconds - delta);
      }

      this.updateBurning(mob, delta, daylight);
      if (!mob.alive) {
        this.snapMobRender(mob);
        continue;
      }
      if (!mob.spiderPounce) this.releaseTrappedMob(mob);
      this.simulateMobPhysics(mob, delta, context);
      if (mob.kind === 'creeper' || mob.kind === 'pet_creeper') {
        mob.locomotionSpeed = Math.hypot(mob.velocity.x, mob.velocity.z);
      }
      if (mob.kind === 'mega_zombie' && mob.boss?.arena) {
        clampBossToArena(mob.position, mob.velocity, mob.boss.arena, mob.definition.width, mob.definition.height);
      }
      const speed = mob.sitting ? 0 : mob.locomotionSpeed;
      if (speed > 0.05) {
        mob.walkPhase += delta * walkRate(mob.kind, speed);
      }
      this.snapIfTeleported(mob);
      this.updateDistanceDespawn(mob, delta, nearestAlive?.position);
      this.applyMobLight(mob);
    }

    this.updateProjectiles(delta, foci, context);
  }

  /**
   * Render-only interpolation. Gameplay/AI/physics keep using simulation transforms.
   * Interaction raycasts may opt into `networkRenderPose` so the hitbox matches the model.
   */
  interpolateVisuals(alpha: number, nowMs = typeof performance === 'undefined' ? 0 : performance.now()): void {
    const t = Math.max(0, Math.min(1, alpha));
    for (const mob of this.mobsById.values()) {
      if (mob.kind === 'pet_bee') this.advanceBeeClock(mob, nowMs);
      this.syncVisual(mob, 0, t);
    }
    for (const projectile of this.projectiles.values()) {
      const visual = interpolateVec3(
        projectile.previousPosition.x,
        projectile.previousPosition.y,
        projectile.previousPosition.z,
        projectile.position.x,
        projectile.position.y,
        projectile.position.z,
        t,
      );
      projectile.visual && this.host.setPosition(
        projectile.visual,
        visual.x,
        visual.y,
        visual.z,
      );
    }
  }

  private snapMobRender(mob: MobEntity): void {
    mob.previousPosition.copy(mob.position);
    mob.previousFacingYaw = mob.facingYaw;
    mob.previousWalkPhase = mob.walkPhase;
  }

  private snapIfTeleported(mob: MobEntity): void {
    if (shouldSnapPose(
      { x: mob.previousPosition.x, y: mob.previousPosition.y, z: mob.previousPosition.z, yaw: mob.previousFacingYaw, walkPhase: mob.previousWalkPhase },
      { x: mob.position.x, y: mob.position.y, z: mob.position.z, yaw: mob.facingYaw, walkPhase: mob.walkPhase },
    )) {
      this.snapMobRender(mob);
    }
  }

  /**
   * The hard mob cap keeps this allocation-free pair pass below 1,024 checks.
   * It is intentionally a soft horizontal steering approximation, not rigid-body collision.
   */
  private applyBoundedSeparation(delta: number): void {
    let checked = 0;
    for (const first of this.mobsById.values()) {
      if (!first.alive || isCosmeticPetKind(first.kind)) continue;
      for (const second of this.mobsById.values()) {
        if (second === first) break;
        if (!second.alive || isCosmeticPetKind(second.kind)) continue;
        if (checked >= MAX_SEPARATION_PAIRS) {
          this.lastSeparationPairChecks = checked;
          return;
        }
        checked += 1;
        const verticalOverlap = Math.min(
          first.position.y + first.definition.height,
          second.position.y + second.definition.height,
        ) - Math.max(first.position.y, second.position.y);
        if (verticalOverlap <= 0) continue;
        const dx = first.position.x - second.position.x;
        const dz = first.position.z - second.position.z;
        const minimumDistance = (first.definition.width + second.definition.width) * 0.48;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared >= minimumDistance * minimumDistance) continue;
        const distance = Math.sqrt(distanceSquared);
        const directionX = distance > 1e-5 ? dx / distance : (first.id < second.id ? -1 : 1);
        const directionZ = distance > 1e-5 ? dz / distance : 0;
        const impulse = Math.min(1.8, (minimumDistance - distance) * 7.5) * delta;
        first.velocity.x += directionX * impulse;
        first.velocity.z += directionZ * impulse;
        second.velocity.x -= directionX * impulse;
        second.velocity.z -= directionZ * impulse;
      }
    }
    this.lastSeparationPairChecks = checked;
  }

  damage(
    target: string | MobEntity,
    amount: number,
    damageOptions: MobDamageOptions = {},
  ): boolean {
    return this.damageWithResult(target, amount, damageOptions).accepted;
  }

  damageWithResult(
    target: string | MobEntity,
    amount: number,
    damageOptions: MobDamageOptions = {},
  ): { readonly accepted: boolean; readonly fullHurt: boolean; readonly dealt: number; readonly killed: boolean } {
    const mob = typeof target === 'string' ? this.mobsById.get(target) : target;
    if (!mob || !this.mobsById.has(mob.id) || !mob.alive || !Number.isFinite(amount) || amount <= 0) {
      return { accepted: false, fullHurt: false, dealt: 0, killed: false };
    }
    if (isCosmeticPetKind(mob.kind)) {
      return { accepted: false, fullHurt: false, dealt: 0, killed: false };
    }
    const healthBefore = mob.health;
    if (damageOptions.lethal === true) {
      this.noteBossAttacker(mob, damageOptions);
      mob.health = 0;
      this.beginDeath(mob);
      return { accepted: true, fullHurt: true, dealt: healthBefore, killed: true };
    }
    const hurt = mob.hurtResistance.receive(amount);
    if (!hurt.accepted) return { accepted: false, fullHurt: false, dealt: 0, killed: false };
    if (hurt.fullHurt) mob.spiderPounce = undefined;
    mob.health = Math.max(0, mob.health - hurt.rawDamage);
    const dealt = Math.max(0, healthBefore - mob.health);
    mob.resumeState = mob.definition.disposition === 'hostile' || (mob.kind === 'wolf' && !mob.ownerId && mob.angry)
      ? 'chase'
      : 'wander';
    if (damageOptions.attackerId && mob.kind === 'wolf' && !mob.ownerId && mob.alive) {
      mob.angry = true;
      mob.angrySeconds = WILD_WOLF_ANGER_SECONDS;
      this.setCombatTarget(mob, damageOptions.attackerId, 'player', 'defend');
    }
    if (
      damageOptions.attackerId
      && (damageOptions.source === 'player' || damageOptions.source === 'projectile')
    ) {
      this.assignOwnedWolfTarget(damageOptions.attackerId, mob.id, 'mob', 'assist');
    }
    if (damageOptions.attackerPosition && mob.kind !== 'mega_zombie') {
      const dx = mob.position.x - damageOptions.attackerPosition.x;
      const dz = mob.position.z - damageOptions.attackerPosition.z;
      const length = Math.hypot(dx, dz);
      const nx = length > 1e-8 ? dx / length : 1;
      const nz = length > 1e-8 ? dz / length : 0;
      if (hurt.fullHurt) {
        if (damageOptions.source === 'projectile' || damageOptions.source === 'explosion') {
          const impulse = Math.max(0, damageOptions.knockback ?? 3.2);
          mob.velocity.x += nx * impulse;
          mob.velocity.z += nz * impulse;
          mob.velocity.y = Math.max(mob.velocity.y, 3.2);
        } else {
          applyKnockback(mob.velocity, { x: dx, z: dz }, { random: this.random });
          mob.meleeKnockback = true;
        }
      }
      mob.wanderDirection.set(nx, 0, nz);
      if (damageOptions.attackerPosition && isHostileMob(mob.kind)) {
        mob.aggroSeen = true;
        mob.aggroTargetId = damageOptions.attackerId ?? mob.aggroTargetId;
        mob.aggroSeenX = damageOptions.attackerPosition.x;
        mob.aggroSeenY = damageOptions.attackerPosition.y;
        mob.aggroSeenZ = damageOptions.attackerPosition.z;
        mob.sinceSeenSeconds = 0;
        mob.unreachableSeconds = 0;
      }
      if (mob.definition.disposition === 'passive' && !isPetKind(mob.kind)) {
        mob.fleeSeconds = 3;
      } else if (mob.kind === 'cat' && !mob.ownerId) {
        mob.fleeSeconds = CAT_FEAR_SECONDS;
      }
    }
    if (damageOptions.source === 'player' && mob.kind !== 'mega_zombie') {
      applyExtraKnockback(mob.velocity, damageOptions.attackerYaw ?? 0, damageOptions.extraKnockbackLevel ?? 0);
      if ((damageOptions.extraKnockbackLevel ?? 0) > 0) mob.meleeKnockback = true;
    }
    if (damageOptions.igniteTicks) {
      mob.fireTicks = Math.max(mob.fireTicks, damageOptions.igniteTicks);
    }
    this.noteBossAttacker(mob, damageOptions);
    if (mob.health <= 0) {
      if (hurt.fullHurt && damageOptions.source !== 'fire') {
        mob.hurtFlashSeconds = MOB_HURT_FLASH_SECONDS;
        this.applyMobLight(mob);
        this.options.onHurt?.(mob);
      }
      this.beginDeath(mob);
    } else if (hurt.fullHurt && damageOptions.source !== 'fire') {
      mob.locomotionSpeed = 0;
      // Periodic fire/sunlight DOT must not stun-lock AI (creeper fuse, chase).
      mob.hurtSeconds = 0.28;
      mob.hurtFlashSeconds = MOB_HURT_FLASH_SECONDS;
      this.changeState(mob, 'hurt');
      this.applyMobLight(mob);
      this.options.onHurt?.(mob);
    }
    return { accepted: true, fullHurt: hurt.fullHurt, dealt, killed: !mob.alive || mob.health <= 0 };
  }

  damageMob(
    target: string | MobEntity,
    amount: number,
    damageOptions: MobDamageOptions = {},
  ): boolean {
    return this.damage(target, amount, damageOptions);
  }

  raycast(
    origin: Vec3Like,
    direction: Vec3Like,
    maxDistance = 4.5,
    options?: { readonly pose?: MobRaycastPose },
  ): MobRaycastHit | undefined {
    const normalized = new Vec3(direction.x, direction.y, direction.z);
    if (normalized.lengthSq() <= 1e-8 || maxDistance <= 0) return undefined;
    normalized.normalize();
    const rayOrigin = new Vec3(origin.x, origin.y, origin.z);
    const blockHit = this.world.raycast(rayOrigin, normalized, maxDistance);
    const limit = Math.min(maxDistance, blockHit?.distance ?? maxDistance);
    const poseMode = options?.pose ?? 'sim';
    let closest: MobRaycastHit | undefined;
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || isCosmeticPetKind(mob.kind)) continue;
      const pose = poseMode === 'render' && mob.networkRenderPose
        ? mob.networkRenderPose
        : {
          x: mob.position.x,
          y: mob.position.y,
          z: mob.position.z,
          yaw: mob.facingYaw,
        };
      const hit = raycastMobTarget(rayOrigin, normalized, pose, mob.kind);
      if (!hit || hit.distance < 0) continue;
      const distance = hit.distance;
      if (distance > limit || (closest && distance >= closest.distance)) continue;
      closest = {
        mob,
        distance,
        point: new Vec3(
          rayOrigin.x + normalized.x * distance,
          rayOrigin.y + normalized.y * distance,
          rayOrigin.z + normalized.z * distance,
        ),
        ...(poseMode === 'render' && mob.networkRenderTick !== undefined
          ? { renderTick: mob.networkRenderTick }
          : {}),
      };
    }
    return closest;
  }

  /** Interaction/crosshair helper that prefers the pose the player actually sees. */
  raycastRendered(
    origin: Vec3Like,
    direction: Vec3Like,
    maxDistance = 4.5,
  ): MobRaycastHit | undefined {
    return this.raycast(origin, direction, maxDistance, { pose: 'render' });
  }

  recordPoseHistory(serverTick: number): void {
    if (!Number.isFinite(serverTick)) return;
    for (const mob of this.mobsById.values()) {
      recordMobPose(mob.poseHistory, {
        tick: serverTick,
        x: mob.position.x,
        y: mob.position.y,
        z: mob.position.z,
        yaw: mob.facingYaw,
        poseEpoch: mob.poseEpoch,
      });
    }
  }

  rewindPose(id: string, requestedTick: number, currentTick: number): RewoundMobPose | undefined {
    const mob = this.mobsById.get(id);
    if (!mob) return undefined;
    return rewindMobPose(mob.poseHistory, requestedTick, currentTick);
  }

  applyPetNetworkState(
    mob: MobEntity,
    state: {
      readonly ownerId?: string;
      readonly sitting?: boolean;
      readonly variant?: string;
      readonly angry?: boolean;
    },
  ): void {
    mob.ownerId = state.ownerId;
    mob.sitting = state.sitting === true;
    if (mob.kind === 'cat') mob.catVariant = fallbackCatVariant(state.variant);
    if (mob.kind === 'wolf') mob.wolfCoat = fallbackWolfCoat(state.variant);
    mob.angry = state.angry === true;
    if (mob.sitting) {
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      mob.locomotionSpeed = 0;
    }
  }

  tryPetInteract(
    mob: MobEntity,
    request: {
      readonly playerId: string;
      readonly heldItemId?: string;
      readonly gamemode: 'survival' | 'creative' | 'spectator';
      readonly petLimit: number;
    },
  ): PetInteractResult {
    if (!isPetKind(mob.kind) || !mob.alive) {
      return { ok: false, reason: 'invalid', consume: false };
    }
    const result = resolvePetInteract({
      kind: mob.kind,
      alive: mob.alive,
      ownerId: mob.ownerId,
      sitting: mob.sitting,
      tameProgress: mob.tameProgress,
      tameProgressPlayerId: mob.tameProgressPlayerId,
    }, {
      playerId: request.playerId,
      heldItemId: request.heldItemId,
      gamemode: request.gamemode,
      ownedCount: this.countOwnedPets(request.playerId),
      petLimit: request.petLimit,
      tamedCount: this.countTamedPets(),
      maxTamedPets: this.maxTamedPets,
    });
    if (!result.ok) return result;
    if (result.kind === 'feed') {
      mob.tameProgress = result.progress;
      mob.tameProgressPlayerId = request.playerId;
      this.options.onPersistentStateChanged?.();
    } else if (result.kind === 'tame') {
      mob.ownerId = request.playerId;
      mob.sitting = true;
      mob.tameProgress = 0;
      mob.tameProgressPlayerId = undefined;
      mob.angry = false;
      mob.angrySeconds = 0;
      this.clearCombatTarget(mob);
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      mob.locomotionSpeed = 0;
      this.changeState(mob, 'idle');
      this.options.onPersistentStateChanged?.();
    } else if (result.kind === 'sit') {
      mob.sitting = true;
      this.clearCombatTarget(mob);
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      mob.locomotionSpeed = 0;
      this.changeState(mob, 'idle');
      this.options.onPersistentStateChanged?.();
    } else {
      mob.sitting = false;
      this.options.onPersistentStateChanged?.();
    }
    return result;
  }

  assignOwnedWolfTarget(
    ownerId: string,
    targetId: string,
    kind: PetCombatTargetKind,
    priority: PetCombatPriority,
  ): void {
    if (!ownerId || ownerId === targetId) return;
    if (kind === 'mob') {
      const target = this.mobsById.get(targetId);
      if (target && (target.ownerId === ownerId || isCosmeticPetKind(target.kind))) return;
    }
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || mob.kind !== 'wolf' || mob.ownerId !== ownerId || mob.sitting) continue;
      if (mob.id === targetId) continue;
      if (kind === 'mob') {
        const target = this.mobsById.get(targetId);
        if (target && samePetOwner(mob, target)) continue;
      }
      if (priority === 'assist' && mob.combatPriority === 'defend' && mob.combatTargetId) continue;
      this.setCombatTarget(mob, targetId, kind, priority);
    }
  }

  attackTarget(
    origin: Vec3Like,
    direction: Vec3Like,
    damage: number,
    reach = 3,
  ): MobRaycastHit | undefined {
    const hit = this.raycast(origin, direction, reach);
    if (!hit) return undefined;
    this.damage(hit.mob, damage, { source: 'player', attackerPosition: origin });
    return hit;
  }

  remove(id: string): boolean {
    const mob = this.mobsById.get(id);
    if (!mob) return false;
    this.removeMob(mob, 'removed');
    return true;
  }

  serialize(): SerializedMob[] {
    return [...this.mobsById.values()].filter((mob) => mob.kind !== 'mega_zombie' && !isCosmeticPetKind(mob.kind)).map((mob) => ({
      id: mob.id,
      kind: mob.kind,
      position: [mob.position.x, mob.position.y, mob.position.z],
      velocity: [mob.velocity.x, mob.velocity.y, mob.velocity.z],
      health: mob.health,
      state: mob.state,
      ageSeconds: mob.ageSeconds,
      fuseSeconds: mob.fuseSeconds,
      ...(mob.ownerId ? { ownerId: mob.ownerId } : {}),
      ...(mob.sitting ? { sitting: true } : {}),
      ...(mob.kind === 'cat' ? { variant: fallbackCatVariant(mob.catVariant) } : {}),
      ...(mob.kind === 'wolf' ? { variant: fallbackWolfCoat(mob.wolfCoat) } : {}),
      ...(mob.angry ? { angry: true } : {}),
      ...(!mob.ownerId && mob.tameProgress > 0 ? { tameProgress: mob.tameProgress } : {}),
      ...(!mob.ownerId && mob.tameProgressPlayerId ? { tameProgressPlayerId: mob.tameProgressPlayerId } : {}),
      ...(mob.economyInstanceId ? { economyInstanceId: mob.economyInstanceId } : {}),
    }));
  }

  restore(serialized: readonly SerializedMob[], clearExisting = true): number {
    this.assertActive();
    if (clearExisting) this.clear();
    let restored = 0;
    const tamed: SerializedMob[] = [];
    const wild: SerializedMob[] = [];
    for (const entry of serialized) {
      if (entry.ownerId && isPetKind(entry.kind)) tamed.push(entry);
      else wild.push(entry);
    }
    for (const entry of tamed) {
      if (this.restoreOne(entry, true)) restored += 1;
    }
    for (const entry of wild) {
      if (this.countWildMobs() >= this.maxMobs) break;
      if (this.restoreOne(entry, true)) restored += 1;
    }
    return restored;
  }

  private restoreOne(entry: SerializedMob, force: boolean): boolean {
    if (entry.kind === 'mega_zombie' || isCosmeticPetKind(entry.kind)) return false;
    if (!(entry.kind in MOB_DEFINITIONS)) return false;
    if (!this.validTuple(entry.position) || !this.validTuple(entry.velocity)) return false;
    if (!Number.isFinite(entry.health) || entry.health <= 0) return false;
    const mob = this.spawn(entry.kind, new Vec3(...entry.position), {
      id: entry.id,
      velocity: new Vec3(...entry.velocity),
      health: entry.health,
      state: entry.state,
      ageSeconds: entry.ageSeconds,
      force,
      ownerId: entry.ownerId,
      sitting: entry.sitting === true,
      catVariant: entry.kind === 'cat' ? fallbackCatVariant(entry.variant) : undefined,
      wolfCoat: entry.kind === 'wolf' ? fallbackWolfCoat(entry.variant) : undefined,
      angry: entry.angry === true,
      tameProgress: entry.tameProgress,
      tameProgressPlayerId: entry.tameProgressPlayerId,
      economyInstanceId: entry.economyInstanceId,
    });
    if (!mob) return false;
    mob.fuseSeconds = clamp(entry.fuseSeconds ?? 0, 0, 1.5);
    return true;
  }

  getApproximateLight(position: Readonly<Vec3>, daylight = daylightFactor(this.world.timeOfDay)): number {
    return clamp(
      Math.round(combinedLight(
        this.world,
        Math.floor(position.x),
        Math.floor(position.y),
        Math.floor(position.z),
        daylight,
      )),
      0,
      15,
    );
  }

  consumeDrops(): MobDrop[] {
    return this.pendingDrops.splice(0);
  }

  consumePlayerDamage(): MobPlayerDamageEvent[] {
    return this.pendingPlayerDamage.splice(0);
  }

  consumeExplosions(): MobExplosionEvent[] {
    return this.pendingExplosions.splice(0);
  }

  clear(): void {
    for (const mob of [...this.mobsById.values()]) this.removeMob(mob, 'cleared');
    for (const projectile of this.projectiles.values()) {
      if (projectile.visual) this.host.detach(projectile.visual);
    }
    this.projectiles.clear();
    this.pendingDrops.length = 0;
    this.pendingPlayerDamage.length = 0;
    this.pendingExplosions.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    if (this.ownsHost) this.host.dispose();
    this.disposed = true;
  }

  private updateAi(
    mob: MobEntity,
    delta: number,
    target: MobPlayerFocus | undefined,
    context: MobUpdateContext,
    daylight: number,
  ): void {
    if (mob.kind === 'mega_zombie') {
      this.updateMegaZombie(mob, delta, context);
      return;
    }
    if (isCosmeticPetKind(mob.kind)) {
      this.updateCosmeticPet(mob, delta);
      return;
    }
    if (isPetKind(mob.kind)) {
      this.updatePetAi(mob, delta, target, context);
      return;
    }
    if (mob.definition.disposition === 'passive') {
      this.updatePassiveAi(mob, delta);
      return;
    }
    if (mob.spiderPounce) {
      this.advanceSpiderPounce(mob, delta);
      return;
    }
    const intent = this.perceiveHostile(mob, delta, target);
    if (intent.kind === 'idle') {
      mob.fuseSeconds = Math.max(0, mob.fuseSeconds - delta * 2);
      this.updateWander(mob, delta, 0.55);
      return;
    }
    const horizontal = intent.horizontal;
    if (horizontal.lengthSq() > 1e-8) mob.facingYaw = Math.atan2(horizontal.x, horizontal.z) + Math.PI;
    const daylightNeutral = mob.kind === 'spider'
      && daylight > 0.8
      && (intent.kind !== 'visible' || intent.distance > 5);
    if (daylightNeutral) {
      this.updateWander(mob, delta, 0.65);
      return;
    }

    if (mob.kind === 'creeper') {
      this.updateCreeper(mob, delta, intent, context);
      return;
    }
    if (mob.kind === 'skeleton') {
      this.updateSkeleton(mob, intent, context);
      return;
    }

    if (mob.kind === 'spider' && !mob.spiderPounced && mob.attackCooldownSeconds <= 0
      && intent.kind === 'visible' && intent.distance <= 3.2 && this.attackSight(mob, intent.target)) {
      // Newly spawned bodies get their first ground contact on the next physics step.
      if (!mob.onGround && mob.velocity.y === 0) return;
      if (mob.onGround) {
        // Aim once. At 20 TPS a vertical speed of 5 gives 0.45 s of flight and a 0.5-block apex.
        const speed = Math.max(0.6, (horizontal.length() - 0.6) / 0.45);
        const launch = horizontal.normalize().multiplyScalar(speed).setY(5);
        mob.spiderPounce = { targetId: intent.target.id, launch, windup: 0.3 };
        mob.spiderPounced = true;
        this.changeState(mob, 'attack');
        mob.velocity.set(0, 0, 0);
        return;
      }
    }
    if (intent.kind === 'visible' && intent.distance <= mob.definition.attackRange && this.attackSight(mob, intent.target)) {
      this.changeState(mob, 'attack');
      mob.velocity.x *= 0.25;
      mob.velocity.z *= 0.25;
      if (mob.attackCooldownSeconds <= 0) {
        if (mob.kind === 'spider') mob.spiderPounced = true;
        this.emitPlayerDamage(mob, intent.target, mob.definition.attackDamage, 'melee', context);
        mob.attackCooldownSeconds = mob.definition.attackCooldownSeconds;
      }
      return;
    }
    this.changeState(mob, 'chase');
    this.steerToward(mob, horizontal, mob.definition.speed * (mob.kind === 'spider' ? 1.05 : 1));
  }

  private advanceSpiderPounce(mob: MobEntity, delta: number): void {
    const pounce = mob.spiderPounce!;
    if (pounce.windup === 0) return; // Ballistic flight, resolved by normal voxel physics.
    mob.velocity.x = mob.velocity.z = 0;
    pounce.windup -= delta;
    if (pounce.windup > 1e-6) return;
    const target = this.playerById.get(pounce.targetId);
    if (!mob.onGround || !target || target.alive === false || target.targetable === false
      || !this.attackSight(mob, target)) {
      mob.spiderPounce = undefined;
      return;
    }
    pounce.windup = 0;
    mob.velocity.copy(pounce.launch);
  }

  private resolveSpiderPounce(mob: MobEntity, blocked: boolean, context: MobUpdateContext): void {
    const target = this.playerById.get(mob.spiderPounce!.targetId);
    const reach = (mob.definition.width + PLAYER_WIDTH) / 2;
    const hit = !blocked && target && target.alive !== false && target.targetable !== false
      && Math.abs(mob.position.x - target.position.x) < reach
      && Math.abs(mob.position.z - target.position.z) < reach
      && mob.position.y < target.position.y + PLAYER_HEIGHT
      && mob.position.y + mob.definition.height > target.position.y
      && this.attackSight(mob, target);
    if (!hit && !blocked && !mob.onGround) return;
    mob.spiderPounce = undefined;
    mob.velocity.x = mob.velocity.z = 0;
    // A miss consumes the same attack window as a bite.
    mob.attackCooldownSeconds = mob.definition.attackCooldownSeconds;
    if (hit) this.emitPlayerDamage(mob, target, mob.definition.attackDamage, 'melee', context);
  }

  private attackSight(mob: MobEntity, target: MobPlayerFocus): boolean {
    return hasVoxelLineOfSight(this.world, mob.eyePosition, this.focusEye(target));
  }

  /**
   * Visibility, short memory, and giving up are separate from steering.
   * Distance alone never starts a chase through an opaque wall.
   */
  private perceiveHostile(
    mob: MobEntity,
    delta: number,
    target: MobPlayerFocus | undefined,
  ): HostileIntent {
    const forget = (): void => {
      mob.aggroSeen = false;
      mob.spiderPounced = false;
      mob.aggroTargetId = undefined;
      mob.unreachableSeconds = 0;
      mob.goalDistance = -1;
    };
    if (!target) {
      forget();
      return { kind: 'idle' };
    }
    const playerEye = this.focusEye(target);
    const distance = mob.eyePosition.distanceTo(playerEye);
    const horizontalToPlayer = new Vec3().subVectors(target.position, mob.position);
    horizontalToPlayer.y = 0;
    if (distance > mob.definition.detectionRange) {
      forget();
      return { kind: 'idle' };
    }

    const noteProgress = (goalDistance: number): void => {
      if (mob.progressSampleSeconds > 0) return;
      if (mob.goalDistance >= 0 && mob.goalDistance - goalDistance < 0.25) {
        mob.unreachableSeconds += 0.5;
      } else {
        mob.unreachableSeconds = 0;
      }
      mob.goalDistance = goalDistance;
      mob.progressSampleSeconds = 0.5;
    };

    if (hasMobVisibility(this.world, mob.eyePosition, playerEye)) {
      mob.aggroSeen = true;
      mob.aggroTargetId = target.id;
      mob.aggroSeenX = target.position.x;
      mob.aggroSeenY = target.position.y;
      mob.aggroSeenZ = target.position.z;
      mob.sinceSeenSeconds = 0;
      const goal = Math.hypot(horizontalToPlayer.x, horizontalToPlayer.z);
      if (distance > mob.definition.attackRange + 0.35) noteProgress(goal);
      else mob.unreachableSeconds = 0;
      if (mob.unreachableSeconds >= MOB_UNREACHABLE_SECONDS) {
        return { kind: 'idle' };
      }
      return { kind: 'visible', target, distance, horizontal: horizontalToPlayer };
    }

    const remembers = mob.aggroSeen
      && mob.aggroTargetId === target.id
      && mob.sinceSeenSeconds < MOB_AGGRO_MEMORY_SECONDS;
    if (remembers) {
      mob.sinceSeenSeconds += delta;
      const dx = mob.aggroSeenX - mob.position.x;
      const dz = mob.aggroSeenZ - mob.position.z;
      const memoryDistance = Math.hypot(dx, dz);
      if (memoryDistance < 1.15) {
        forget();
        return { kind: 'idle' };
      }
      noteProgress(memoryDistance);
      if (mob.unreachableSeconds >= MOB_UNREACHABLE_SECONDS) {
        forget();
        return { kind: 'idle' };
      }
      return { kind: 'remembered', horizontal: new Vec3(dx, 0, dz), distanceToMemory: memoryDistance };
    }

    forget();
    return { kind: 'idle' };
  }

  private updateMegaZombie(mob: MobEntity, delta: number, context: MobUpdateContext): void {
    const runtime = mob.boss;
    if (!runtime) {
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      this.changeState(mob, 'idle');
      return;
    }
    if (runtime.revengeSeconds > 0) {
      runtime.revengeSeconds = Math.max(0, runtime.revengeSeconds - delta);
      if (runtime.revengeSeconds === 0) runtime.revengePlayerId = null;
    }
    let count = 0;
    for (const focus of this.playerById.values()) {
      let slot = this.bossFocusScratch[count];
      if (!slot) {
        slot = { id: '', x: 0, y: 0, z: 0, eyeY: 0, alive: true, targetable: true };
        this.bossFocusScratch[count] = slot;
      }
      slot.id = focus.id;
      slot.x = focus.position.x;
      slot.y = focus.position.y;
      slot.z = focus.position.z;
      slot.eyeY = focus.eyePosition?.y ?? focus.position.y + 1.62;
      slot.alive = focus.alive !== false;
      slot.targetable = focus.targetable !== false;
      count += 1;
    }
    this.bossFocusScratch.length = count;
    const chosen = selectMegaZombieTarget(
      mob.position.x,
      mob.position.y,
      mob.position.z,
      runtime.arena,
      this.bossFocusScratch,
      runtime.revengePlayerId,
      runtime.revengeSeconds > 0,
    );
    if (runtime.revengePlayerId && chosen?.id !== runtime.revengePlayerId) {
      runtime.revengePlayerId = null;
      runtime.revengeSeconds = 0;
    }
    if (!chosen) {
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      mob.locomotionSpeed = 0;
      this.changeState(mob, 'idle');
      return;
    }
    mob.wanderDirection.set(chosen.x - mob.position.x, 0, chosen.z - mob.position.z);
    this.bossEye.set(mob.position.x, mob.position.y + mob.definition.eyeHeight, mob.position.z);
    this.bossTargetEye.set(chosen.x, chosen.eyeY, chosen.z);
    const distance = this.bossEye.distanceTo(this.bossTargetEye);
    const lineOfSight = hasVoxelLineOfSight(this.world, this.bossEye, this.bossTargetEye);
    if (distance <= mob.definition.attackRange && lineOfSight) {
      if (mob.wanderDirection.lengthSq() > 1e-8) {
        mob.facingYaw = Math.atan2(mob.wanderDirection.x, mob.wanderDirection.z) + Math.PI;
      }
      this.changeState(mob, 'attack');
      mob.velocity.x *= 0.25;
      mob.velocity.z *= 0.25;
      if (mob.attackCooldownSeconds <= 0) {
        const focus = this.playerById.get(chosen.id);
        if (focus) this.emitPlayerDamage(mob, focus, mob.definition.attackDamage, 'melee', context);
        runtime.strikes++;
        mob.attackCooldownSeconds = mob.definition.attackCooldownSeconds;
      }
      return;
    }
    this.changeState(mob, 'chase');
    this.steerToward(mob, mob.wanderDirection, mob.definition.speed);
  }

  private updateCosmeticPet(mob: MobEntity, delta: number): void {
    const owner = mob.ownerId ? this.playerById.get(mob.ownerId) : undefined;
    const result = mob.kind === 'pet_bee'
      ? stepBeeFlight(mob, owner, this.world, delta)
      : stepMiniCreeperFollow(mob, owner, this.world, delta);
    if (result.teleported) {
      mob.previousPosition.copy(mob.position);
      mob.previousFacingYaw = mob.facingYaw;
      mob.poseHistory.length = 0;
      this.snapMobRender(mob);
    }
    mob.fuseSeconds = 0;
    this.changeState(mob, mob.locomotionSpeed > 0.2 ? 'wander' : 'idle');
  }

  private advanceBeeClock(mob: MobEntity, nowMs: number): void {
    if (!Number.isFinite(nowMs)) return;
    if (mob.beeClockMs === undefined) {
      mob.beeClockMs = nowMs;
      return;
    }
    const deltaSeconds = (nowMs - mob.beeClockMs) / 1000;
    mob.beeClockMs = nowMs;
    mob.beeAnimSeconds = advanceBeeAnimSeconds(mob.beeAnimSeconds, deltaSeconds);
  }

  private updatePassiveAi(mob: MobEntity, delta: number): void {
    if (mob.fleeSeconds > 0 && mob.wanderDirection.lengthSq() > 0) {
      this.changeState(mob, 'wander');
      this.steerToward(mob, mob.wanderDirection, mob.definition.speed * 1.55);
      return;
    }
    this.updateWander(mob, delta, 0.72);
  }

  private updatePetAi(
    mob: MobEntity,
    delta: number,
    nearestTargetable: MobPlayerFocus | undefined,
    context: MobUpdateContext,
  ): void {
    void nearestTargetable;
    if (mob.sitting) {
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      mob.locomotionSpeed = 0;
      this.changeState(mob, 'idle');
      return;
    }

    if (mob.ownerId) {
      const owner = this.playerById.get(mob.ownerId);
      if (mob.kind === 'wolf' && this.updateOwnedWolfCombat(mob, owner, context)) return;
      if (owner && owner.alive !== false) {
        this.updateOwnedFollow(mob, owner);
        return;
      }
      this.updateOwnedIdle(mob, delta);
      return;
    }

    if (mob.kind === 'wolf' && mob.angry) {
      const target = mob.combatTargetId ? this.playerById.get(mob.combatTargetId) : undefined;
      if (target && target.alive !== false && target.id !== mob.ownerId) {
        this.chaseAndAttackPlayer(mob, target, context);
        return;
      }
      mob.angry = false;
    }

    if (mob.kind === 'cat') {
      const feared = this.nearestFearFocus(mob);
      if (feared) {
        const dx = mob.position.x - feared.position.x;
        const dz = mob.position.z - feared.position.z;
        if (dx * dx + dz * dz > 1e-8) {
          mob.wanderDirection.set(dx, 0, dz);
          mob.fleeSeconds = CAT_FEAR_SECONDS;
        }
      }
    }

    if (mob.fleeSeconds > 0 && mob.wanderDirection.lengthSq() > 0) {
      this.changeState(mob, 'wander');
      this.steerToward(mob, mob.wanderDirection, mob.definition.speed * PET_FLEE_SPEED_FACTOR);
      return;
    }
    this.updateWander(mob, delta, 0.72);
  }

  private updateOwnedFollow(mob: MobEntity, owner: MobPlayerFocus): void {
    mob.petHomeX = undefined;
    mob.petHomeZ = undefined;
    const dx = owner.position.x - mob.position.x;
    const dz = owner.position.z - mob.position.z;
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared > PET_TELEPORT_DISTANCE_SQ) {
      const beforeX = mob.position.x;
      const beforeZ = mob.position.z;
      this.tryPetTeleport(mob, owner);
      if (mob.position.x !== beforeX || mob.position.z !== beforeZ) return;
    }
    if (distanceSquared <= PET_FOLLOW_STOP_DISTANCE_SQ) {
      this.updateWander(mob, 0.05, 0.35);
      return;
    }
    this.changeState(mob, 'wander');
    this.steerToward(mob, new Vec3(dx, 0, dz), mob.definition.speed * PET_FOLLOW_SPEED_FACTOR);
  }

  private updateOwnedIdle(mob: MobEntity, delta: number): void {
    if (mob.petHomeX === undefined) {
      mob.petHomeX = mob.position.x;
      mob.petHomeZ = mob.position.z;
    }
    const dx = mob.position.x - (mob.petHomeX ?? mob.position.x);
    const dz = mob.position.z - (mob.petHomeZ ?? mob.position.z);
    if (dx * dx + dz * dz > WILD_PET_WANDER_RADIUS_SQ) {
      this.steerToward(mob, new Vec3(-dx, 0, -dz), mob.definition.speed * 0.45);
      return;
    }
    this.updateWander(mob, delta, 0.4);
  }

  private updateOwnedWolfCombat(
    mob: MobEntity,
    owner: MobPlayerFocus | undefined,
    context: MobUpdateContext,
  ): boolean {
    if (!mob.combatTargetId || mob.kind !== 'wolf') return false;
    if (owner && owner.alive !== false) {
      const odx = owner.position.x - mob.position.x;
      const odz = owner.position.z - mob.position.z;
      if (odx * odx + odz * odz > PET_COMBAT_ABANDON_OWNER_DISTANCE_SQ) {
        this.clearCombatTarget(mob);
        return false;
      }
    }
    if (mob.combatTargetKind === 'player') {
      const target = this.playerById.get(mob.combatTargetId);
      if (!target || target.alive === false || target.targetable === false || target.id === mob.ownerId) {
        this.clearCombatTarget(mob);
        return false;
      }
      this.chaseAndAttackPlayer(mob, target, context);
      return true;
    }
    const targetMob = this.mobsById.get(mob.combatTargetId);
    if (!targetMob || !targetMob.alive || targetMob.id === mob.id || samePetOwner(mob, targetMob) || isCosmeticPetKind(targetMob.kind)) {
      this.clearCombatTarget(mob);
      return false;
    }
    this.chaseAndAttackMob(mob, targetMob);
    return true;
  }

  private chaseAndAttackPlayer(
    mob: MobEntity,
    target: MobPlayerFocus,
    context: MobUpdateContext,
  ): void {
    const playerEye = this.focusEye(target);
    const horizontal = new Vec3().subVectors(target.position, mob.position);
    horizontal.y = 0;
    const distance = mob.eyePosition.distanceTo(playerEye);
    if (horizontal.lengthSq() > 1e-8) mob.facingYaw = Math.atan2(horizontal.x, horizontal.z) + Math.PI;
    const lineOfSight = hasVoxelLineOfSight(this.world, mob.eyePosition, playerEye);
    if (distance <= mob.definition.attackRange && lineOfSight) {
      this.changeState(mob, 'attack');
      mob.velocity.x *= 0.25;
      mob.velocity.z *= 0.25;
      if (mob.attackCooldownSeconds <= 0) {
        this.emitPlayerDamage(mob, target, WOLF_ATTACK_DAMAGE, 'melee', context);
        mob.attackCooldownSeconds = mob.definition.attackCooldownSeconds;
      }
    } else {
      this.changeState(mob, 'chase');
      this.steerToward(mob, horizontal, mob.definition.speed * PET_COMBAT_SPEED_FACTOR);
    }
  }

  private chaseAndAttackMob(mob: MobEntity, target: MobEntity): void {
    const horizontal = new Vec3().subVectors(target.position, mob.position);
    horizontal.y = 0;
    const distance = mob.position.distanceTo(target.position);
    if (horizontal.lengthSq() > 1e-8) mob.facingYaw = Math.atan2(horizontal.x, horizontal.z) + Math.PI;
    if (distance <= mob.definition.attackRange) {
      this.changeState(mob, 'attack');
      mob.velocity.x *= 0.25;
      mob.velocity.z *= 0.25;
      if (mob.attackCooldownSeconds <= 0) {
        this.damage(target, WOLF_ATTACK_DAMAGE, {
          source: 'mob',
          attackerPosition: mob.position,
          attackerId: mob.id,
        });
        mob.attackCooldownSeconds = mob.definition.attackCooldownSeconds;
      }
    } else {
      this.changeState(mob, 'chase');
      this.steerToward(mob, horizontal, mob.definition.speed * PET_COMBAT_SPEED_FACTOR);
    }
  }

  private nearestFearFocus(mob: MobEntity): MobPlayerFocus | undefined {
    let best: MobPlayerFocus | undefined;
    let bestDistance = CAT_FEAR_DISTANCE_SQ;
    for (const focus of this.playerById.values()) {
      if (focus.alive === false) continue;
      if (isCatFearSuppressed(focus.heldItemId)) continue;
      const dx = focus.position.x - mob.position.x;
      const dz = focus.position.z - mob.position.z;
      const distanceSquared = dx * dx + dz * dz;
      if (distanceSquared < bestDistance) {
        bestDistance = distanceSquared;
        best = focus;
      }
    }
    return best;
  }

  private tryPetTeleport(mob: MobEntity, owner: MobPlayerFocus): void {
    if (mob.sitting || mob.teleportCooldown > 0) return;
    this.teleportSearches += 1;
    resetPetTeleportSearchStats();
    const destination = findSafePetTeleport(this.world, owner.position);
    this.teleportCandidateChecks += lastPetTeleportSearchStats().candidateChecks;
    mob.teleportCooldown = PET_TELEPORT_COOLDOWN_SECONDS;
    if (!destination) return;
    mob.position.set(destination.x, destination.y, destination.z);
    mob.previousPosition.copy(mob.position);
    mob.velocity.set(0, 0, 0);
    mob.poseEpoch += 1;
    mob.poseHistory.length = 0;
    this.snapMobRender(mob);
    this.options.onPersistentStateChanged?.();
  }

  private setCombatTarget(
    mob: MobEntity,
    targetId: string,
    kind: PetCombatTargetKind,
    priority: PetCombatPriority,
  ): void {
    if (targetId === mob.ownerId || targetId === mob.id) return;
    if (kind === 'mob') {
      const target = this.mobsById.get(targetId);
      if (target && (samePetOwner(mob, target) || isCosmeticPetKind(target.kind))) return;
    }
    mob.combatTargetId = targetId;
    mob.combatTargetKind = kind;
    mob.combatPriority = priority;
    mob.combatTargetSeconds = PET_COMBAT_TARGET_TIMEOUT_SECONDS;
    if (!mob.ownerId && mob.kind === 'wolf') {
      mob.angry = true;
      mob.angrySeconds = Math.max(mob.angrySeconds, WILD_WOLF_ANGER_SECONDS);
    }
  }

  private clearCombatTarget(mob: MobEntity): void {
    mob.combatTargetId = undefined;
    mob.combatTargetKind = undefined;
    mob.combatPriority = undefined;
    mob.combatTargetSeconds = 0;
  }

  private updateWander(mob: MobEntity, delta: number, movementFraction: number): void {
    if (mob.decisionSeconds <= 0) {
      mob.decisionSeconds = 1.5 + this.random() * 3.5;
      if (this.random() < 0.38) {
        mob.wanderDirection.set(0, 0, 0);
        this.changeState(mob, 'idle');
      } else {
        const angle = this.random() * Math.PI * 2;
        mob.wanderDirection.set(Math.cos(angle), 0, Math.sin(angle));
        this.changeState(mob, 'wander');
      }
    }
    if (mob.state === 'wander' && mob.wanderDirection.lengthSq() > 0) {
      this.steerToward(mob, mob.wanderDirection, mob.definition.speed * movementFraction);
    } else {
      const damping = Math.exp(-8 * delta);
      mob.velocity.x *= damping;
      mob.velocity.z *= damping;
    }
  }

  private updateCreeper(
    mob: MobEntity,
    delta: number,
    intent: Exclude<HostileIntent, { kind: 'idle' }>,
    context: MobUpdateContext,
  ): void {
    const canFuse = intent.kind === 'visible'
      && intent.distance <= 3.2
      && this.attackSight(mob, intent.target);
    if (canFuse) {
      this.changeState(mob, 'attack');
      mob.velocity.x *= 0.2;
      mob.velocity.z *= 0.2;
      mob.fuseSeconds += delta;
      if (mob.fuseSeconds >= 1.5) this.explodeCreeper(mob, context);
      return;
    }
    mob.fuseSeconds = Math.max(0, mob.fuseSeconds - delta * 1.8);
    this.changeState(mob, 'chase');
    this.steerToward(mob, intent.horizontal, mob.definition.speed);
  }

  private updateSkeleton(
    mob: MobEntity,
    intent: Exclude<HostileIntent, { kind: 'idle' }>,
    context: MobUpdateContext,
  ): void {
    const canShoot = intent.kind === 'visible'
      && intent.distance <= mob.definition.attackRange
      && this.attackSight(mob, intent.target);
    if (canShoot && intent.kind === 'visible') {
      this.changeState(mob, 'attack');
      if (intent.distance < 5) this.steerToward(mob, intent.horizontal.clone().multiplyScalar(-1), mob.definition.speed, false);
      else {
        mob.velocity.x *= 0.5;
        mob.velocity.z *= 0.5;
      }
      if (mob.attackCooldownSeconds <= 0) {
        this.spawnArrow(mob, this.focusEye(intent.target), context);
        mob.attackCooldownSeconds = mob.definition.attackCooldownSeconds;
      }
      return;
    }
    this.changeState(mob, 'chase');
    this.steerToward(mob, intent.horizontal, mob.definition.speed);
  }

  private cancelHazardousStep(mob: MobEntity, step: number): void {
    if (!mobUsesGroundRoute(mob.kind) || mob.meleeKnockback) return;
    if (mob.locomotionSpeed < 0.15 && !mob.spiderPounce) return;
    const speed = Math.hypot(mob.velocity.x, mob.velocity.z);
    if (speed < 0.05) return;
    const shape = { width: mob.definition.width, height: mob.definition.height };
    if (
      !mobIgnoresLava(mob.kind)
      && footprintTouchesLava(this.world, mob.position.x, mob.position.y, mob.position.z, shape)
    ) {
      return;
    }
    const verdict = forwardStepVerdict(
      this.world,
      mob.position,
      shape,
      mob.velocity.x,
      mob.velocity.z,
      Math.min(0.9, speed * step + 0.4),
    );
    if (verdict === 'hazard' || verdict === 'unloaded') {
      mob.velocity.x = 0;
      mob.velocity.z = 0;
      mob.locomotionSpeed = 0;
      mob.routeValid = false;
    }
  }

  private simulateMobPhysics(mob: MobEntity, delta: number, context: MobUpdateContext): void {
    if (mob.kind === 'pet_bee') return;
    const substeps = Math.max(1, Math.ceil(delta / 0.05));
    const step = delta / substeps;
    for (let index = 0; index < substeps; index += 1) {
      const groundedBeforeMove = mob.onGround;
      const pouncing = mob.spiderPounce?.windup === 0;
      this.cancelHazardousStep(mob, step);
      const sampled = getBlockDefinition(this.world.getBlock(
        Math.floor(mob.position.x),
        Math.floor(mob.position.y + mob.definition.height * 0.5),
        Math.floor(mob.position.z),
      ));
      if (sampled.liquid) {
        mob.meleeKnockback = false;
        mob.velocity.y += 4.5 * step;
        mob.velocity.multiplyScalar(Math.exp(-2.8 * step));
        if (sampled.id === BlockId.Lava) {
          mob.fireTicks = Math.max(mob.fireTicks, 60);
        }
      } else if (!mob.meleeKnockback) {
        mob.velocity.y -= 20 * step;
      }
      const web = this.world.getBlock(
        Math.floor(mob.position.x),
        Math.floor(mob.position.y + 0.5),
        Math.floor(mob.position.z),
        false,
      );
      if (web === BlockId.Cobweb) {
        mob.velocity.multiplyScalar(0.15);
      }
      const beforeX = mob.position.x;
      const beforeZ = mob.position.z;
      const result = moveVoxelBody(
        this.world,
        mob.position,
        mob.velocity,
        step,
        { width: mob.definition.width, height: mob.definition.height },
        { stepHeight: pouncing ? 0 : 1.05 },
      );
      mob.onGround = result.onGround;
      if (pouncing) this.resolveSpiderPounce(mob, result.hitX || result.hitZ || result.inLiquid, context);
      if (result.hitY || result.stepped) mob.velocity.y = 0;
      const movedHorizontal = Math.hypot(mob.position.x - beforeX, mob.position.z - beforeZ);
      if ((result.hitX || result.hitZ) && !result.stepped && mob.locomotionSpeed > 0.15 && !mob.meleeKnockback) {
        mob.stuckSeconds += step;
      } else if (movedHorizontal > 0.02) {
        mob.stuckSeconds = 0;
      }
      if (mob.stuckSeconds > 1.2) {
        mob.velocity.x = 0;
        mob.velocity.z = 0;
        mob.wanderDirection.set(0, 0, 0);
        mob.stuckSeconds = 0;
        mob.yieldSeconds = 0.9;
        mob.routeValid = false;
        mob.routeCooldown = 0;
        mob.decisionSeconds = Math.min(mob.decisionSeconds, 0.35);
      }
      if (result.hitX) {
        mob.velocity.x = 0;
        if (!result.stepped) mob.wanderDirection.x *= -1;
      }
      if (result.hitZ) {
        mob.velocity.z = 0;
        if (!result.stepped) mob.wanderDirection.z *= -1;
      }
      if (mob.meleeKnockback) {
        // 1.8 living travel: move first, then gravity/drag. Ground friction is
        // ordinary block slipperiness 0.6 * 0.91; no second velocity conversion.
        applyMeleeDrag(mob.velocity, groundedBeforeMove, step);
        if (!result.hitY && !result.stepped) {
          mob.velocity.y = (mob.velocity.y - GRAVITY * step) * Math.pow(0.98, step / FIXED_DT);
        }
        if (result.onGround && mob.velocity.y <= 0) mob.meleeKnockback = false;
      }
    }
  }

  private updateBurning(
    mob: MobEntity,
    delta: number,
    daylight: number,
  ): void {
    if (isCosmeticPetKind(mob.kind)) {
      mob.fireTicks = 0;
      mob.contactBurning = false;
      mob.sunlightBurning = false;
      mob.fireDamageTimer = 0;
      return;
    }
    const box = aabbFromBody(
      mob.position.x, mob.position.y, mob.position.z,
      mob.definition.width, mob.definition.height,
    );
    const inWater = aabbOverlapsBlockType(this.world, box, BlockId.Water);
    mob.contactBurning = aabbOverlapsBlockType(this.world, box, BlockId.Fire)
      || aabbOverlapsBlockType(this.world, box, BlockId.CorruptedFire)
      || aabbOverlapsBlockType(this.world, box, BlockId.SoulFire);
    if (inWater) {
      mob.fireTicks = 0;
      mob.sunlightBurning = false;
    } else {
      const skyX = Math.floor(mob.position.x);
      const skyY = Math.floor(mob.position.y + mob.definition.height * 0.9);
      const skyZ = Math.floor(mob.position.z);
      mob.sunlightBurning = this.spawnProfile !== 'nether'
        && mob.kind !== 'mega_zombie'
        && mob.kind !== 'nether_skeleton'
        && isHostileMob(mob.kind)
        && isSunHighEnough(daylight)
        && hasDirectSkyLight(this.world, skyX, skyY, skyZ);
    }
    if (mob.fireTicks > 0) {
      mob.fireTicks = Math.max(0, mob.fireTicks - Math.round(delta * 20));
    }
    if (mob.isOnFire) {
      mob.fireDamageTimer += delta;
      if (mob.fireDamageTimer >= FIRE_DAMAGE_INTERVAL_SECONDS) {
        mob.fireDamageTimer = 0;
        this.damage(mob, 1, { source: 'fire' });
      }
    } else {
      mob.fireDamageTimer = 0;
      mob.burnAccumulator = 0;
    }
  }

  private updateDistanceDespawn(
    mob: MobEntity,
    delta: number,
    playerPosition: Readonly<Vec3> | undefined,
  ): void {
    if (isCosmeticPetKind(mob.kind)) return;
    if (mob.position.y < -32) {
      this.removeMob(mob, 'despawn');
      return;
    }
    if (mob.kind === 'mega_zombie' || mob.ownerId) return;
    if (!playerPosition) return;
    const distanceSquared = mob.position.distanceToSquared(playerPosition);
    if (distanceSquared > 72 * 72) mob.farSeconds += delta;
    else mob.farSeconds = 0;
    if (mob.farSeconds > 8 || mob.position.y < -32) this.removeMob(mob, 'despawn');
  }

  private syncVisual(mob: MobEntity, _delta: number, alpha = 1): void {
    if (!mob.visual || !mob.model) return;
    const pose = mob.networkRenderPose
      ? {
        x: mob.networkRenderPose.x,
        y: mob.networkRenderPose.y,
        z: mob.networkRenderPose.z,
        yaw: mob.networkRenderPose.yaw,
        walkPhase: mob.kind === 'creeper' || mob.kind === 'pet_creeper'
          ? mob.previousWalkPhase + (mob.walkPhase - mob.previousWalkPhase) * alpha
          : mob.walkPhase,
      }
      : interpolatePose(
        {
          x: mob.previousPosition.x,
          y: mob.previousPosition.y,
          z: mob.previousPosition.z,
          yaw: mob.previousFacingYaw,
          walkPhase: mob.previousWalkPhase,
        },
        {
          x: mob.position.x,
          y: mob.position.y,
          z: mob.position.z,
          yaw: mob.facingYaw,
          walkPhase: mob.walkPhase,
        },
        alpha,
      );
    const state: MobVisualState = {
      kind: mob.kind,
      model: mob.model,
      visual: mob.visual,
      x: pose.x,
      y: pose.y,
      z: pose.z,
      yaw: pose.yaw,
      walkPhase: pose.walkPhase,
      visualAge: mob.kind === 'pet_bee' ? mob.beeAnimSeconds : mob.ageSeconds - FIXED_DT * (1 - alpha),
      locomotionSpeed: mob.locomotionSpeed,
      state: mob.state,
      stateSeconds: mob.stateSeconds,
      bossStrike: mob.boss?.strikes,
      bossStrikeAge: mob.boss
        ? Math.max(0, mob.definition.attackCooldownSeconds - mob.attackCooldownSeconds - FIXED_DT * (1 - alpha))
        : undefined,
      deathSeconds: mobDeathVisualSeconds(
        mob.deathSeconds,
        alpha,
        mob.deathVisualActive ? mob.deathVisualElapsed : undefined,
      ),
      fuseSeconds: mob.fuseSeconds,
      onFire: mob.isOnFire,
      width: mob.definition.width,
      height: mob.definition.height,
      hurtFlashSeconds: mob.hurtFlashSeconds,
      sitting: mob.sitting,
      ownerId: mob.ownerId,
      variant: mob.kind === 'wolf' ? mob.wolfCoat : mob.catVariant,
      angry: mob.angry,
      health: mob.health,
      maxHealth: mob.definition.maxHealth,
      fireOverlay: mob.fireOverlay,
    };
    mob.fireOverlay = this.host.syncMob(state) as EntityVisual | undefined;
    // Online clients skip `update()`; visual sync is the only light refresh.
    // Sampling only on hurt left join-time mobs stuck at the unlit spawn sample.
    this.applyMobLight(mob, pose.x, pose.y, pose.z);
  }

  private applyMobLight(mob: MobEntity, x?: number, y?: number, z?: number): void {
    if (!mob.visual) return;
    const px = x ?? mob.position.x;
    const py = y ?? mob.position.y;
    const pz = z ?? mob.position.z;
    const deathTint = Number(mob.visual.userData.megaDeathTint ?? 0);
    const flash = Math.max(mobHurtFlashIntensity(mob.hurtFlashSeconds), Number.isFinite(deathTint) ? deathTint : 0);
    if (flash > 0) {
      this.host.applyMobHurtLight(
        mob.visual,
        this.world,
        px,
        py,
        pz,
        mob.definition.height,
        flash,
      );
      return;
    }
    this.host.applyLight(
      mob.visual,
      this.world,
      px,
      py,
      pz,
      mob.definition.height,
    );
  }

  private steerToward(mob: MobEntity, direction: Readonly<Vec3>, speed: number, faceMovement = true): void {
    if (!mobUsesGroundRoute(mob.kind)) {
      this.steerTowardRaw(mob, direction, speed, faceMovement);
      return;
    }
    const shape = { width: mob.definition.width, height: mob.definition.height };
    if (
      !mobIgnoresLava(mob.kind)
      && footprintTouchesLava(this.world, mob.position.x, mob.position.y, mob.position.z, shape)
    ) {
      const escape = lavaEscapeDirection(this.world, mob.position, shape);
      mob.routeCooldown = MOB_ROUTE_RECHECK_SECONDS;
      mob.routeValid = false;
      if (!escape) {
        mob.velocity.x = 0;
        mob.velocity.z = 0;
        mob.locomotionSpeed = 0;
        return;
      }
      this.steerTowardRaw(mob, escape, Math.max(speed, mob.definition.speed), faceMovement);
      return;
    }
    if (mob.yieldSeconds > 0) {
      mob.velocity.x *= 0.67;
      mob.velocity.z *= 0.67;
      mob.locomotionSpeed = 0;
      return;
    }
    const length = Math.hypot(direction.x, direction.z);
    if (length <= 1e-6) return;
    let dx = direction.x;
    let dz = direction.z;
    const aligned = mob.routeValid && (mob.routeX * direction.x + mob.routeZ * direction.z) > 0;
    if (mob.routeCooldown > 0 && aligned) {
      dx = mob.routeX;
      dz = mob.routeZ;
    } else {
      const safe = pickSafeDirection(this.world, mob.position, shape, direction.x, direction.z);
      mob.routeCooldown = MOB_ROUTE_RECHECK_SECONDS;
      if (!safe) {
        mob.routeValid = false;
        mob.velocity.x = 0;
        mob.velocity.z = 0;
        mob.locomotionSpeed = 0;
        return;
      }
      mob.routeX = safe.x;
      mob.routeZ = safe.z;
      mob.routeValid = true;
      dx = safe.x;
      dz = safe.z;
    }
    this.steerTowardRaw(mob, { x: dx, z: dz }, speed, faceMovement);
  }

  private steerTowardRaw(mob: MobEntity, direction: { x: number; z: number }, speed: number, faceMovement = true): void {
    const length = Math.hypot(direction.x, direction.z);
    if (length <= 1e-6) return;
    mob.locomotionSpeed = speed;
    if (faceMovement) mob.facingYaw = Math.atan2(direction.x, direction.z) + Math.PI;
    mob.velocity.x = direction.x / length * speed;
    mob.velocity.z = direction.z / length * speed;
  }

  /** Idle mobs already in lava or a walled hole look for a step out on the route interval. */
  private releaseTrappedMob(mob: MobEntity): void {
    if (!mobUsesGroundRoute(mob.kind) || mob.sitting || mob.meleeKnockback || mob.yieldSeconds > 0) return;
    if (mob.routeCooldown > 0) return;
    const shape = { width: mob.definition.width, height: mob.definition.height };
    const inLava = !mobIgnoresLava(mob.kind)
      && footprintTouchesLava(this.world, mob.position.x, mob.position.y, mob.position.z, shape);
    if (inLava) {
      const escape = lavaEscapeDirection(this.world, mob.position, shape);
      mob.routeCooldown = MOB_ROUTE_RECHECK_SECONDS;
      if (!escape) {
        mob.velocity.x = 0;
        mob.velocity.z = 0;
        mob.locomotionSpeed = 0;
        return;
      }
      mob.wanderDirection.set(escape.x, 0, escape.z);
      this.changeState(mob, 'wander');
      this.steerTowardRaw(mob, escape, mob.definition.speed);
      return;
    }
    if (Math.hypot(mob.velocity.x, mob.velocity.z) > 0.35) return;
    const exit = trappedExitDirection(this.world, mob.position, shape);
    if (!exit) return;
    mob.routeCooldown = MOB_ROUTE_RECHECK_SECONDS;
    mob.wanderDirection.set(exit.x, 0, exit.z);
    mob.decisionSeconds = Math.max(mob.decisionSeconds, 0.8);
    this.changeState(mob, 'wander');
    this.steerTowardRaw(mob, exit, mob.definition.speed * 0.85);
  }

  private tryAutomaticSpawn(
    playerPosition: Readonly<Vec3>,
    daylight: number,
    customLight: MobUpdateContext['lightLevelAt'],
  ): void {
    if (this.spawnProfile === 'nether') {
      this.tryNetherSkeletonSpawn(playerPosition);
      return;
    }
    const hostileRoom = this.hasPopulationRoom('hostile');
    const passiveRoom = this.hasPopulationRoom('passive');
    if (!hostileRoom && !passiveRoom) return;

    const preferHostile = hostileRoom && (daylight < 0.45 || !passiveRoom || this.random() < 0.22);
    if (!preferHostile) {
      this.tryPassiveSpawn(playerPosition, daylight, customLight);
      return;
    }

    const allowSurfaceHostile = daylight < 0.45 && this.random() < this.surfaceHostileSpawnFactor;
    const usedChunksThisEvent = new Set<string>();
    let spawnedCave = 0;
    let spawnedSurface = false;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const sample = this.randomSpawnColumn(playerPosition);
      if (!sample) continue;

      if (
        spawnedCave < MAX_NEW_CAVE_HOSTILES_PER_CHUNK_EVENT
        && this.tryCaveHostileSpawn(sample, playerPosition, daylight, customLight, usedChunksThisEvent)
      ) {
        spawnedCave += 1;
      }

      if (
        allowSurfaceHostile
        && !spawnedSurface
        && !usedChunksThisEvent.has(sample.chunkKey)
        && this.trySurfaceHostileSpawn(sample, daylight, customLight)
      ) {
        usedChunksThisEvent.add(sample.chunkKey);
        spawnedSurface = true;
      }

      if (
        (spawnedCave > 0 || !this.hasPopulationRoom('hostile'))
        && (spawnedSurface || !allowSurfaceHostile)
      ) {
        return;
      }
    }
  }

  private tryPassiveSpawn(
    playerPosition: Readonly<Vec3>,
    daylight: number,
    customLight: MobUpdateContext['lightLevelAt'],
  ): MobEntity | undefined {
    if (!this.hasPopulationRoom('passive')) return undefined;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const sample = this.randomSpawnColumn(playerPosition);
      if (!sample) continue;
      const biome = this.world.biomeAt(sample.x, sample.z);
      const kind = pickPassiveSpawnKind(biome, this.random);
      const definition = getMobDefinition(kind);
      const y = sample.surfaceY + 1;
      const position = new Vec3(sample.x + 0.5, y, sample.z + 0.5);
      if (!this.spawnPositionIsValid(position, definition, 'passive', kind)) continue;
      const light = customLight?.(position) ?? this.getApproximateLight(position, daylight);
      if (light < PASSIVE_SPAWN_LIGHT_MIN) continue;
      return this.spawn(kind, position);
    }
    return undefined;
  }

  private randomSpawnColumn(playerPosition: Readonly<Vec3>): {
    x: number;
    z: number;
    surfaceY: number;
    chunkKey: string;
  } | undefined {
    const angle = this.random() * Math.PI * 2;
    const distance = this.minimumSpawnDistance
      + this.random() * (this.maximumSpawnDistance - this.minimumSpawnDistance);
    const x = Math.floor(playerPosition.x + Math.cos(angle) * distance);
    const z = Math.floor(playerPosition.z + Math.sin(angle) * distance);
    if (!isInsidePlayableBlock(x, z)) return undefined;
    const dx = (x + 0.5) - playerPosition.x;
    const dz = (z + 0.5) - playerPosition.z;
    if (dx * dx + dz * dz < this.minimumSpawnDistance * this.minimumSpawnDistance) return undefined;
    return {
      x,
      z,
      surfaceY: this.world.surfaceY(x, z),
      chunkKey: `${floorDiv(x, CHUNK_SIZE)},${floorDiv(z, CHUNK_SIZE)}`,
    };
  }

  private tryCaveHostileSpawn(
    sample: { x: number; z: number; surfaceY: number; chunkKey: string },
    playerPosition: Readonly<Vec3>,
    daylight: number,
    customLight: MobUpdateContext['lightLevelAt'],
    caveChunksThisEvent: Set<string>,
  ): boolean {
    if (!this.hasPopulationRoom('hostile')) return false;
    if (caveChunksThisEvent.has(sample.chunkKey)) return false;
    if (sample.surfaceY <= 8) return false;
    if (this.chunkHasLivingHostile(sample.chunkKey)) return false;
    const y = this.findCaveSpawnY(sample.x, sample.z, sample.surfaceY);
    if (y === undefined) return false;
    const position = new Vec3(sample.x + 0.5, y, sample.z + 0.5);
    const distX = position.x - playerPosition.x;
    const distZ = position.z - playerPosition.z;
    if (distX * distX + distZ * distZ < this.minimumSpawnDistance * this.minimumSpawnDistance) {
      return false;
    }
    if (this.hostileCountNear(position.x, position.z, this.caveHostileDensityRadius) > 0) return false;
    const kind = HOSTILE_KINDS[Math.floor(this.random() * HOSTILE_KINDS.length)] ?? HOSTILE_KINDS[0]!;
    const definition = getMobDefinition(kind);
    if (!this.spawnPositionIsValid(position, definition, 'hostile', kind)) return false;
    if (!this.caveSpawnEnvironmentOk(position)) return false;
    const light = customLight?.(position) ?? this.getApproximateLight(position, daylight);
    if (light > HOSTILE_SPAWN_LIGHT_MAX) return false;
    if (!this.spawn(kind, position)) return false;
    caveChunksThisEvent.add(sample.chunkKey);
    return true;
  }

  /** About 2–4 living nether skeletons per 500×500 region, surface only. */
  private tryNetherSkeletonSpawn(playerPosition: Readonly<Vec3>): void {
    const region = 500;
    const rx = Math.floor(playerPosition.x / region);
    const rz = Math.floor(playerPosition.z / region);
    let living = 0;
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || mob.kind !== 'nether_skeleton') continue;
      if (Math.floor(mob.position.x / region) === rx && Math.floor(mob.position.z / region) === rz) living += 1;
    }
    if (living >= 3) return;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const sample = this.randomSpawnColumn(playerPosition);
      if (!sample) continue;
      const ground = this.world.getBlock(sample.x, sample.surfaceY, sample.z, false);
      if (ground === BlockId.Lava || ground === BlockId.SoulFire || ground === BlockId.Fire
        || ground === BlockId.CorruptedFire) continue;
      const position = new Vec3(sample.x + 0.5, sample.surfaceY + 1, sample.z + 0.5);
      const definition = getMobDefinition('nether_skeleton');
      if (!this.spawnPositionIsValid(position, definition, 'hostile', 'nether_skeleton')) continue;
      if (this.spawn('nether_skeleton', position)) return;
    }
  }

  private trySurfaceHostileSpawn(
    sample: { x: number; z: number; surfaceY: number },
    daylight: number,
    customLight: MobUpdateContext['lightLevelAt'],
  ): boolean {
    if (!this.hasPopulationRoom('hostile')) return false;
    const kind = HOSTILE_KINDS[Math.floor(this.random() * HOSTILE_KINDS.length)] ?? HOSTILE_KINDS[0]!;
    const definition = getMobDefinition(kind);
    const position = new Vec3(sample.x + 0.5, sample.surfaceY + 1, sample.z + 0.5);
    if (!this.spawnPositionIsValid(position, definition, 'hostile', kind)) return false;
    if (this.world.skyLightAt(sample.x, Math.floor(position.y), sample.z) < 8) return false;
    const light = customLight?.(position) ?? this.getApproximateLight(position, daylight);
    if (light > HOSTILE_SPAWN_LIGHT_MAX) return false;
    return this.spawn(kind, position) !== undefined;
  }

  private findCaveSpawnY(
    x: number,
    z: number,
    surfaceY: number,
  ): number | undefined {
    const minY = 4;
    const maxY = Math.max(minY, surfaceY - 6);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const y = minY + Math.floor(this.random() * Math.max(1, maxY - minY + 1));
      if (y >= surfaceY - 4) continue;
      if (!this.caveColumnLooksSpawnable(x, y, z)) continue;
      return y;
    }
    return undefined;
  }

  private caveColumnLooksSpawnable(x: number, y: number, z: number): boolean {
    const below = this.world.getBlock(x, y - 1, z);
    const belowDefinition = getBlockDefinition(below);
    if (!belowDefinition.solid || belowDefinition.liquid) return false;
    if (this.bodyTouchesLiquid(x + 0.5, y, z + 0.5, 1.8)) return false;
    if (this.world.getBlock(x, y, z) !== BlockId.Air) return false;
    if (this.world.getBlock(x, y + 1, z) !== BlockId.Air) return false;
    if (hasDirectSkyLight(this.world, x, y, z)) return false;
    if (this.world.skyLightAt(x, y, z) > CAVE_SPAWN_SKY_MAX) return false;
    return true;
  }

  private caveSpawnEnvironmentOk(position: Readonly<Vec3>): boolean {
    const x = Math.floor(position.x);
    const y = Math.floor(position.y);
    const z = Math.floor(position.z);
    return this.caveColumnLooksSpawnable(x, y, z);
  }

  private spawnPositionIsValid(
    position: Readonly<Vec3>,
    definition: MobDefinition,
    disposition: MobDisposition,
    kind?: MobKind,
    reason: 'natural' | 'spawner' = 'natural',
  ): boolean {
    if (!isSpaceClear(this.world, position, definition)) return false;
    if (this.bodyTouchesLiquid(position.x, position.y, position.z, definition.height)) return false;
    const below = this.world.getBlock(
      Math.floor(position.x),
      Math.floor(position.y) - 1,
      Math.floor(position.z),
    );
    const belowDefinition = getBlockDefinition(below);
    if (!belowDefinition.solid || belowDefinition.liquid) return false;
    if (reason === 'natural' && disposition === 'passive') {
      if (kind === 'wolf') {
        if (below !== BlockId.GrassBlock && below !== BlockId.SnowBlock) return false;
      } else if (below !== BlockId.GrassBlock) return false;
    }
    return true;
  }

  private bodyTouchesLiquid(x: number, y: number, z: number, height: number): boolean {
    const minX = Math.floor(x - 0.3);
    const maxX = Math.floor(x + 0.3);
    const minZ = Math.floor(z - 0.3);
    const maxZ = Math.floor(z + 0.3);
    const minY = Math.floor(y);
    const maxY = Math.floor(y + height - 0.01);
    for (let by = minY; by <= maxY; by += 1) {
      for (let bz = minZ; bz <= maxZ; bz += 1) {
        for (let bx = minX; bx <= maxX; bx += 1) {
          if (this.world.isLiquid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  private hostileCountNear(x: number, z: number, radius: number): number {
    const radiusSq = radius * radius;
    let count = 0;
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || mob.definition.disposition !== 'hostile') continue;
      const dx = mob.position.x - x;
      const dz = mob.position.z - z;
      if (dx * dx + dz * dz <= radiusSq) count += 1;
    }
    return count;
  }

  private chunkHasLivingHostile(chunkKey: string): boolean {
    for (const mob of this.mobsById.values()) {
      if (!mob.alive || mob.definition.disposition !== 'hostile') continue;
      const key = `${floorDiv(Math.floor(mob.position.x), CHUNK_SIZE)},${floorDiv(Math.floor(mob.position.z), CHUNK_SIZE)}`;
      if (key === chunkKey) return true;
    }
    return false;
  }

  private spawnArrow(
    owner: MobEntity,
    target: Readonly<Vec3>,
    context: MobUpdateContext,
  ): void {
    if (this.projectiles.size >= this.maxProjectiles) {
      const oldest = this.projectiles.values().next().value as MobProjectile | undefined;
      if (oldest) this.removeProjectile(oldest.id);
    }
    this.projectileIdCounter += 1;
    const id = `projectile-${this.projectileIdCounter}`;
    const position = skeletonArrowMuzzle(owner.position, owner.facingYaw);
    const aim = new Vec3().subVectors(target, position);
    const distance = aim.length();
    if (distance <= 1e-6) return;
    aim.y += distance * 0.025;
    const velocity = inaccurateArrowDirection(aim, this.random, 0.028).multiplyScalar(1.6);
    const visual = this.host.createArrow() as EntityVisual | undefined;
    if (visual) {
      this.host.setPosition(visual, position.x, position.y, position.z);
      this.host.orientArrow(visual, velocity.x, velocity.y, velocity.z);
      this.host.attach(visual);
    }
    const projectile: MobProjectile = {
      id,
      ownerId: owner.id,
      ownerKind: owner.kind,
      visual,
      position,
      previousPosition: position.clone(),
      velocity,
      visualDirection: velocity.clone(),
      ageSeconds: 0,
      damage: owner.definition.attackDamage,
      inGround: false,
    };
    this.projectiles.set(id, projectile);
    const event: MobProjectileSpawnEvent = {
      projectileId: id,
      ownerId: owner.id,
      position: position.clone(),
      velocity: velocity.clone(),
    };
    context.onProjectileSpawn?.(event);
    this.options.onProjectileSpawn?.(event);
  }

  private updateProjectiles(
    delta: number,
    playerFoci: readonly MobPlayerFocus[] | undefined,
    context: MobUpdateContext,
  ): void {
    for (const projectile of [...this.projectiles.values()]) {
      projectile.previousPosition.copy(projectile.position);
      projectile.ageSeconds += delta;
      if (projectile.ageSeconds > 8) {
        this.removeProjectile(projectile.id);
        continue;
      }
      if (projectile.inGround) {
        if (!projectile.embedded || arrowSupportIntact(this.world, projectile.embedded)) continue;
        releaseEmbeddedArrow(projectile.velocity, projectile.embedded, this.random);
        projectile.embedded = undefined;
        projectile.inGround = false;
      }
      const previous = projectile.position.clone();
      const movement = projectile.velocity.clone();
      const distance = movement.length();
      if (distance > 1e-8) projectile.visualDirection.copy(movement);
      const direction = distance > 0 ? movement.clone().normalize() : undefined;
      const destination = previous.clone().add(movement);
      const blockHit = direction
        ? this.world.raycast(previous, direction, distance, { geometry: 'collision' })
        : undefined;
      const playerHit = nearestMobProjectilePlayerHit(previous, destination, playerFoci ?? []);
      if (playerHit && (!blockHit || playerHit.distance < blockHit.distance)) {
        projectile.position.copy(previous).addScaledVector(direction!, playerHit.distance);
        const inWater = this.world.getBlock(
          Math.floor(projectile.position.x), Math.floor(projectile.position.y), Math.floor(projectile.position.z),
        ) === BlockId.Water;
        applyArrowDragAndGravity(projectile.velocity, inWater);
        this.syncProjectileVisual(projectile);
        const source = this.mobsById.get(projectile.ownerId);
        const damage = Math.max(projectile.damage, arrowDamageFromVelocity(projectile.velocity));
        if (source) this.emitPlayerDamage(source, playerHit.focus, damage, 'arrow', context);
        else {
          const knockback = projectile.velocity.clone().setY(0).normalize().multiplyScalar(2.4);
          const event: MobPlayerDamageEvent = {
            targetPlayerId: playerHit.focus.id,
            amount: damage,
            source: 'arrow',
            mobId: projectile.ownerId,
            mobKind: projectile.ownerKind,
            position: projectile.position.clone(),
            knockback,
          };
          this.pendingPlayerDamage.push(event);
          context.onPlayerDamage?.(event);
          this.options.onPlayerDamage?.(event);
        }
        this.removeProjectile(projectile.id);
        continue;
      }
      if (blockHit) {
        projectile.embedded = embedArrow(blockHit, projectile.velocity);
        projectile.visualDirection.copy(projectile.embedded.impactVelocity);
        projectile.position.addScaledVector(movement.clone().normalize(), Math.max(0, blockHit.distance - 0.035));
        projectile.velocity.set(0, 0, 0);
        projectile.inGround = true;
        this.syncProjectileVisual(projectile);
        this.options.onArrowBlockHit?.(blockHit.x, blockHit.y, blockHit.z);
        continue;
      }
      projectile.position.add(movement);
      const inWater = this.world.getBlock(
        Math.floor(projectile.position.x), Math.floor(projectile.position.y), Math.floor(projectile.position.z),
      ) === BlockId.Water;
      applyArrowDragAndGravity(projectile.velocity, inWater);
      this.syncProjectileVisual(projectile);
    }
  }

  private syncProjectileVisual(projectile: MobProjectile): void {
    if (!projectile.visual) return;
    this.host.setPosition(
      projectile.visual,
      projectile.position.x,
      projectile.position.y,
      projectile.position.z,
    );
    this.host.applyLight(
      projectile.visual,
      this.world,
      projectile.position.x,
      projectile.position.y,
      projectile.position.z,
      0.25,
    );
    if (projectile.visualDirection.lengthSq() > 0) {
      this.host.orientArrow(
        projectile.visual,
        projectile.visualDirection.x,
        projectile.visualDirection.y,
        projectile.visualDirection.z,
      );
    }
  }

  private emitPlayerDamage(
    mob: MobEntity,
    target: MobPlayerFocus | Vec3,
    amount: number,
    source: MobPlayerDamageEvent['source'],
    context: MobUpdateContext,
  ): void {
    const focus: MobPlayerFocus = 'id' in target
      ? target
      : { id: LOCAL_PLAYER_FOCUS_ID, position: target };
    // Projectile impulse is deliberately unchanged by the melee migration.
    const knockback = source === 'arrow'
      ? new Vec3().subVectors(focus.position, mob.position).setY(0).normalize().multiplyScalar(2.4).setY(0.5)
      : undefined;
    const event: MobPlayerDamageEvent = {
      targetPlayerId: focus.id,
      amount,
      source,
      mobId: mob.id,
      mobKind: mob.kind,
      position: mob.position.clone(),
      knockback,
      ...(mob.ownerId ? { attackerPlayerId: mob.ownerId } : {}),
    };
    this.pendingPlayerDamage.push(event);
    context.onPlayerDamage?.(event);
    this.options.onPlayerDamage?.(event);
  }

  private explodeCreeper(mob: MobEntity, context: MobUpdateContext): void {
    const event: MobExplosionEvent = {
      sourceId: mob.id,
      position: mob.position.clone().addScaledVector(UP, mob.definition.height * 0.45),
      radius: 3.5,
      power: 3,
    };
    this.pendingExplosions.push(event);
    context.onExplosion?.(event);
    this.options.onExplosion?.(event);
    this.removeMob(mob, 'explosion');
  }

  private noteBossAttacker(mob: MobEntity, damageOptions: MobDamageOptions): void {
    if (mob.kind !== 'mega_zombie' || !mob.boss) return;
    const focus = damageOptions.attackerId ? this.playerById.get(damageOptions.attackerId) : undefined;
    const inside = Boolean(
      focus
      && mob.boss.arena
      && pointInArena(mob.boss.arena, focus.position.x, focus.position.y, focus.position.z),
    );
    noteMegaZombieHit(
      mob.boss,
      damageOptions.source,
      damageOptions.attackerId,
      inside,
      focus?.name,
    );
  }

  private beginDeath(mob: MobEntity): void {
    mob.health = 0;
    mob.velocity.x = 0;
    mob.velocity.z = 0;
    mob.deathSeconds = 0;
    mob.deathVisualElapsed = 0;
    mob.deathVisualActive = false;
    mob.fuseSeconds = 0;
    this.changeState(mob, 'die');
    this.options.onDeath?.(mob);
  }

  private finishDeath(mob: MobEntity): void {
    if (!mob.deathDropsEmitted) {
      mob.deathDropsEmitted = true;
      this.emitDrops(mob);
    }
    this.removeMob(mob, 'death');
  }

  private emitDrops(mob: MobEntity): void {
    for (const loot of mob.definition.loot) {
      if (loot.chance !== undefined && this.random() > loot.chance) continue;
      const count = loot.min + Math.floor(this.random() * (loot.max - loot.min + 1));
      if (count <= 0) continue;
      const drop: MobDrop = {
        sourceId: mob.id,
        stack: createItemStack(loot.itemId, count),
        position: mob.position.clone().add(new Vec3(0, 0.3, 0)),
        velocity: new Vec3(
          (this.random() - 0.5) * 2,
          2 + this.random(),
          (this.random() - 0.5) * 2,
        ),
      };
      this.pendingDrops.push(drop);
      this.options.onDrop?.(drop);
    }
  }

  private changeState(mob: MobEntity, state: MobState): void {
    if (mob.state === state) return;
    mob.state = state;
    mob.stateSeconds = 0;
  }

  private removeMob(mob: MobEntity, reason: MobRemovalReason): void {
    if (!this.mobsById.delete(mob.id)) return;
    if (mob.ownerId) this.options.onPersistentStateChanged?.();
    if (mob.fireOverlay) this.host.disposeVisual(mob.fireOverlay);
    if (mob.visual) this.host.disposeVisual(mob.visual, { materials: true });
    this.options.onRemove?.(mob, reason);
  }

  private removeProjectile(id: string): void {
    const projectile = this.projectiles.get(id);
    if (!projectile) return;
    if (projectile.visual) this.host.detach(projectile.visual);
    this.projectiles.delete(id);
    this.options.onProjectileRemove?.(id);
  }

  private hasPopulationRoom(disposition: MobDisposition): boolean {
    if (this.countWildMobs() >= this.maxMobs) return false;
    const count = this.countByDisposition(disposition);
    return count < (disposition === 'passive' ? this.passiveCap : this.hostileCap);
  }

  private evictFarthestOrOldest(reference: Vec3Like): void {
    let selected: MobEntity | undefined;
    let bestScore = -Infinity;
    for (const mob of this.mobsById.values()) {
      if (mob.ownerId) continue;
      const score = mob.position.distanceToSquared(reference) + mob.ageSeconds;
      if (score > bestScore) {
        selected = mob;
        bestScore = score;
      }
    }
    if (selected) this.removeMob(selected, 'capacity');
  }

  private resolvePlayerFoci(context: MobUpdateContext): MobPlayerFocus[] {
    if (context.players && context.players.length > 0) return [...context.players];
    if (!context.playerPosition) return [];
    return [{
      id: LOCAL_PLAYER_FOCUS_ID,
      position: context.playerPosition,
      eyePosition: context.playerEyePosition,
      alive: context.playerAlive,
      targetable: context.playerTargetable,
      ...(context.heldItemId ? { heldItemId: context.heldItemId } : {}),
    }];
  }

  private nearestFocus(
    mob: MobEntity,
    foci: readonly MobPlayerFocus[],
    targetableOnly: boolean,
  ): MobPlayerFocus | undefined {
    let best: MobPlayerFocus | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const focus of foci) {
      if (focus.alive === false) continue;
      if (targetableOnly && focus.targetable === false) continue;
      const distance = mob.position.distanceToSquared(focus.position);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = focus;
      }
    }
    return best;
  }

  private focusEye(focus: MobPlayerFocus): Vec3 {
    return focus.eyePosition
      ? new Vec3(focus.eyePosition.x, focus.eyePosition.y, focus.eyePosition.z)
      : new Vec3(focus.position.x, focus.position.y + 1.62, focus.position.z);
  }

  private allocateMobId(requested: string | undefined): string {
    if (requested && !this.mobsById.has(requested)) {
      const numericSuffix = Number(requested.split('-').at(-1));
      if (Number.isFinite(numericSuffix)) this.mobIdCounter = Math.max(this.mobIdCounter, numericSuffix);
      return requested;
    }
    let id: string;
    do {
      this.mobIdCounter += 1;
      id = `mob-${this.mobIdCounter}`;
    } while (this.mobsById.has(id));
    return id;
  }

  private validTuple(tuple: readonly number[]): tuple is readonly [number, number, number] {
    return tuple.length === 3 && tuple.every(Number.isFinite);
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('MobManager has been disposed');
  }
}

const ECONOMY_INSTANCE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isEconomyInstanceId(value: string | undefined): value is string {
  return typeof value === 'string' && ECONOMY_INSTANCE_ID.test(value);
}
