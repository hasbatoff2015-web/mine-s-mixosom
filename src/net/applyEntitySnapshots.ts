import * as THREE from 'three';
import { BlockId, isKnownBlockId, isTntBlock } from '../blocks';
import type { PlayerArrowManager } from '../combat/PlayerArrowManager';
import {
  DroppedItemManager,
  FallingBlockManager,
  MinecartManager,
  MobManager,
  MOB_DEFINITIONS,
  fallbackCatVariant,
  fallbackWolfCoat,
  type MobKind,
} from '../entities';
import { createItemStack } from '../inventory';
import { isKnownItemId } from '../items';
import type { RedstoneSystem } from '../redstone';
import type { EntitySnapshot, NetworkEntityEvent } from '../../shared/protocol';
import { EntityInterpolationBuffer } from './entitySnapshotInterpolation';
import { createMegaZombieRuntime } from '../entities/megaZombie';

export interface EntitySnapshotTarget {
  drops: DroppedItemManager;
  falling: FallingBlockManager;
  mobs: MobManager;
  arrows: PlayerArrowManager;
  minecarts: MinecartManager;
  redstone: RedstoneSystem;
}

function isMegaZombieMotionState(value: string | undefined): value is 'idle' | 'wander' | 'chase' | 'attack' | 'hurt' {
  return value === 'idle' || value === 'wander' || value === 'chase' || value === 'attack' || value === 'hurt';
}

function isMobKind(value: string | undefined): value is MobKind {
  return typeof value === 'string' && value in MOB_DEFINITIONS;
}

function ingestPose(
  interpolator: EntityInterpolationBuffer | undefined,
  snap: EntitySnapshot,
  tick: number,
  now: number,
  presentationVelocity?: { readonly x: number; readonly y: number; readonly z: number },
): void {
  interpolator?.ingest(snap.id, {
    x: snap.x,
    y: snap.y,
    z: snap.z,
    yaw: snap.yaw,
    pitch: snap.pitch,
    vx: presentationVelocity?.x ?? snap.vx,
    vy: presentationVelocity?.y ?? snap.vy,
    vz: presentationVelocity?.z ?? snap.vz,
  }, tick, now);
}

/**
 * Applies server entity interest snapshots onto existing client visual managers.
 * Does not run AI, fluids, combat, or pickup. Pose history goes into the interpolator;
 * simulation `position` stores the latest accepted snapshot. Interaction raycasts
 * use interpolated `networkRenderPose` so the hitbox matches the visible model.
 */
export function applyEntitySnapshots(
  session: EntitySnapshotTarget,
  entities: readonly EntitySnapshot[],
  options?: {
    readonly interpolator?: EntityInterpolationBuffer;
    readonly tick?: number;
    readonly now?: number;
  },
): boolean {
  const interpolator = options?.interpolator;
  const tick = options?.tick ?? 0;
  const now = options?.now ?? 0;
  if (interpolator && options?.tick !== undefined && !interpolator.acceptPacketTick(tick)) {
    return false;
  }

  const seen = new Set<string>();
  const tnt: Array<{
    id: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number; blockId?: number;
  }> = [];

  for (const snap of entities) {
    seen.add(snap.id);
    switch (snap.kind) {
      case 'item': {
        if (!snap.itemId || !isKnownItemId(snap.itemId)) break;
        const existing = session.drops.get(snap.id);
        if (existing) {
          existing.position.set(snap.x, snap.y, snap.z);
          if (existing.velocity) existing.velocity.set(snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0);
          existing.stack = createItemStack(snap.itemId, Math.max(1, snap.count ?? 1));
          ingestPose(interpolator, snap, tick, now);
          break;
        }
        session.drops.spawn(createItemStack(snap.itemId, Math.max(1, snap.count ?? 1)), new THREE.Vector3(snap.x, snap.y, snap.z), {
          id: snap.id,
          velocity: new THREE.Vector3(snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0),
          pickupDelaySeconds: 999,
          merge: false,
          replica: true,
        });
        ingestPose(interpolator, snap, tick, now);
        break;
      }
      case 'mob': {
        if (!isMobKind(snap.mobKind)) break;
        let mob = session.mobs.get(snap.id);
        if (mob && mob.kind !== snap.mobKind) {
          session.mobs.remove(mob.id);
          mob = undefined;
        }
        if (!mob) {
          mob = session.mobs.spawn(snap.mobKind, new THREE.Vector3(snap.x, snap.y, snap.z), {
            id: snap.id,
            force: true,
            health: snap.health,
            velocity: new THREE.Vector3(snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0),
            state: snap.state === 'die' ? 'die' : 'idle',
            ownerId: snap.ownerId,
            sitting: snap.sitting,
            catVariant: snap.mobKind === 'cat' ? fallbackCatVariant(snap.variant) : undefined,
            wolfCoat: snap.mobKind === 'wolf' ? fallbackWolfCoat(snap.variant) : undefined,
            angry: snap.angry,
          });
        }
        if (!mob) break;
        session.mobs.applyPetNetworkState(mob, {
          ownerId: snap.ownerId,
          sitting: snap.sitting,
          variant: snap.variant,
          angry: snap.angry,
        });
        mob.position.set(snap.x, snap.y, snap.z);
        if (mob.velocity) mob.velocity.set(snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0);
        if (snap.yaw !== undefined) mob.facingYaw = snap.yaw;
        if (snap.health !== undefined) mob.health = snap.health;
        if (snap.mobKind === 'creeper') {
          const fuse = snap.fuse;
          mob.fuseSeconds = typeof fuse === 'number' && Number.isFinite(fuse) ? Math.max(0, fuse) : 0;
        }
        const hurt = snap.hurt === true;
        if (hurt && !mob.networkHurt) session.mobs.applyAuthoritativeHurt(mob.id);
        mob.networkHurt = hurt;
        if (snap.state === 'die' || (snap.health !== undefined && snap.health <= 0)) {
          session.mobs.applyAuthoritativeDeath(mob.id);
        } else if ((mob.kind === 'skeleton' || mob.kind === 'nether_skeleton' || mob.kind === 'spider') && mob.state !== 'die') {
          const pose = snap.state === 'attack' ? 'attack' : 'idle';
          if (mob.state !== pose) {
            mob.state = pose;
            mob.stateSeconds = 0;
          }
        } else if (mob.kind === 'mega_zombie' && isMegaZombieMotionState(snap.state) && mob.state !== snap.state) {
          mob.state = snap.state;
          mob.stateSeconds = 0;
        }
        if (mob.boss && snap.bossStrike !== undefined && snap.bossStrikeAge !== undefined) {
          mob.boss.strikes = snap.bossStrike;
          mob.attackCooldownSeconds = Math.max(0, mob.definition.attackCooldownSeconds - snap.bossStrikeAge);
        }
        if (mob.kind === 'mega_zombie' && snap.anchorX !== undefined && snap.anchorY !== undefined && snap.anchorZ !== undefined) {
          mob.boss ??= createMegaZombieRuntime();
          mob.boss.configuredSpawn = { x: snap.anchorX, y: snap.anchorY, z: snap.anchorZ };
        }
        if (snap.onFire) mob.fireTicks = Math.max(mob.fireTicks, 20);
        else {
          mob.fireTicks = 0;
          mob.contactBurning = false;
          mob.sunlightBurning = false;
        }
        ingestPose(interpolator, snap, tick, now);
        break;
      }
      case 'minecart': {
        let cart = session.minecarts.get(snap.id);
        const variant = snap.variant === 'tnt' ? 'tnt' as const : 'normal' as const;
        const tntBlockId = variant === 'tnt'
          ? (snap.blockId !== undefined && isTntBlock(snap.blockId) ? snap.blockId : BlockId.Tnt)
          : undefined;
        if (!cart) {
          cart = session.minecarts.spawn(snap.x - 0.5, snap.y, snap.z - 0.5, snap.id, variant, tntBlockId);
        }
        if (!cart) break;
        cart.position.set(snap.x, snap.y, snap.z);
        if (cart.velocity) cart.velocity.set(snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0);
        cart.yaw = snap.yaw ?? cart.yaw;
        cart.pitch = snap.pitch ?? cart.pitch;
        session.minecarts.applyNetworkSnapshot(cart, {
          variant,
          tntBlockId,
          primed: snap.primed,
          fuse: snap.fuse,
          rider: Boolean(snap.passengerId),
        });
        ingestPose(interpolator, snap, tick, now);
        break;
      }
      case 'arrow': {
        const impactVelocity = snap.state === 'embedded'
          ? { x: snap.impactVx ?? 0, y: snap.impactVy ?? 0, z: snap.impactVz ?? 0 }
          : undefined;
        session.arrows.applyNetwork(
          snap.id, snap.x, snap.y, snap.z,
          snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0,
          snap.onFire === true,
          {
            snapVisual: false,
            kind: snap.variant === 'wh' ? 'wh' : snap.onFire ? 'fire' : 'normal',
            impactVelocity,
          },
        );
        ingestPose(interpolator, snap, tick, now, impactVelocity);
        break;
      }
      case 'firework':
        ingestPose(interpolator, snap, tick, now);
        break;
      case 'falling': {
        if (snap.blockId === undefined || !isKnownBlockId(snap.blockId)) break;
        let entity = session.falling.get(snap.id);
        if (!entity) {
          entity = session.falling.spawn(snap.blockId as BlockId, snap.x - 0.5, snap.y, snap.z - 0.5, snap.id);
        }
        if (!entity) break;
        entity.position.set(snap.x, snap.y, snap.z);
        if (entity.velocity) entity.velocity.set(snap.vx ?? 0, snap.vy ?? 0, snap.vz ?? 0);
        ingestPose(interpolator, snap, tick, now);
        break;
      }
      case 'tnt':
        tnt.push({
          id: snap.id, x: snap.x, y: snap.y, z: snap.z,
          vx: snap.vx ?? 0, vy: snap.vy ?? 0, vz: snap.vz ?? 0,
          fuse: snap.fuse ?? 1,
          blockId: snap.blockId,
        });
        ingestPose(interpolator, snap, tick, now);
        break;
    }
  }

  session.redstone.syncNetworkPrimed(tnt, { snapVisual: false });
  interpolator?.retain(seen);
  session.arrows.retain(seen);
  for (const item of [...session.drops.entities]) {
    if (!seen.has(item.id)) session.drops.remove(item.id);
  }
  for (const mob of [...session.mobs.entities]) {
    if (seen.has(mob.id)) continue;
    if (session.mobs.shouldKeepRemoteDeath(mob.id)) continue;
    session.mobs.remove(mob.id);
  }
  for (const cart of [...session.minecarts.entities]) {
    if (!seen.has(cart.id)) session.minecarts.removeById(cart.id);
  }
  for (const falling of [...session.falling.list]) {
    if (!seen.has(falling.id)) session.falling.remove(falling.id);
  }
  return true;
}

export function applyNetworkEntityEvents(
  session: EntitySnapshotTarget,
  events: readonly NetworkEntityEvent[],
): void {
  for (const event of events) {
    switch (event.kind) {
      case 'hurt':
        session.mobs.applyAuthoritativeHurt(event.entityId);
        break;
      case 'death':
        session.mobs.applyAuthoritativeDeath(event.entityId);
        break;
      case 'projectile_spawn':
      case 'projectile_hit':
        break;
    }
  }
  for (const event of events) {
    if (event.kind !== 'projectile_hit') continue;
    session.arrows.removeById(event.entityId);
  }
}

/**
 * Render-time: sample buffered snapshots onto existing meshes. No clones or allocations
 * beyond the sampled pose object.
 */
export function applyInterpolatedEntityVisuals(
  session: EntitySnapshotTarget,
  interpolator: EntityInterpolationBuffer,
  now: number,
): void {
  for (const mob of session.mobs.entities) {
    const pose = interpolator.sample(mob.id, now);
    if (pose) session.mobs.setNetworkRenderPose(mob.id, pose.x, pose.y, pose.z, pose.yaw, pose.resolvedTick);
    else if (!session.mobs.shouldKeepRemoteDeath(mob.id)) {
      session.mobs.setNetworkRenderPose(mob.id, undefined);
    }
  }
  session.mobs.interpolateVisuals(1);

  for (const item of session.drops.entities) {
    const pose = interpolator.sample(item.id, now);
    if (!pose) continue;
    item.previousPosition.set(pose.x, pose.y, pose.z);
    item.position.set(pose.x, pose.y, pose.z);
  }
  session.drops.interpolateVisuals(1);

  for (const cart of session.minecarts.entities) {
    const pose = interpolator.sample(cart.id, now);
    if (!pose) continue;
    session.minecarts.applyInterpolatedRenderPose(cart, pose);
  }
  session.minecarts.interpolateVisuals(1);

  for (const falling of session.falling.list) {
    const pose = interpolator.sample(falling.id, now);
    if (!pose) continue;
    falling.previousPosition.set(pose.x, pose.y, pose.z);
    falling.position.set(pose.x, pose.y, pose.z);
  }
  session.falling.interpolate(1);

  for (const tnt of session.redstone.primedTnt) {
    const pose = interpolator.sample(tnt.id, now);
    if (!pose) continue;
    tnt.previousPosition.set(pose.x, pose.y, pose.z);
    tnt.position.set(pose.x, pose.y, pose.z);
  }
  session.redstone.interpolatePrimedTnt(1);

  for (const arrow of session.arrows.entities) {
    const pose = interpolator.sample(arrow.id, now);
    if (!pose) continue;
    session.arrows.applyRenderPose(arrow.id, pose.x, pose.y, pose.z, pose.vx, pose.vy, pose.vz);
  }
}
