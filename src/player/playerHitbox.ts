import { PLAYER_HEIGHT, PLAYER_SNEAK_HEIGHT, PLAYER_WIDTH } from '../core/constants';
import type { Vec3Like } from '../math/vec3';
import { rayAabbDistance } from '../world/collision';

export interface PlayerHitboxAabb {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

/** Canonical physical and combat hitbox height for standing vs crouching players. */
export function playerHitboxHeight(sneaking: boolean): number {
  return sneaking ? PLAYER_SNEAK_HEIGHT : PLAYER_HEIGHT;
}

/** Canonical axis-aligned player hitbox centered on XZ at feet position `position`. */
export function playerHitboxAabbAt(
  position: Vec3Like,
  height = PLAYER_HEIGHT,
  width = PLAYER_WIDTH,
): PlayerHitboxAabb {
  const halfWidth = width * 0.5;
  return {
    minX: position.x - halfWidth,
    minY: position.y,
    minZ: position.z - halfWidth,
    maxX: position.x + halfWidth,
    maxY: position.y + height,
    maxZ: position.z + halfWidth,
  };
}

export interface RemoteRaycastTarget {
  readonly lastRenderTick: number | undefined;
  readonly group: { readonly position: Vec3Like };
  readonly renderedHitboxHeight?: number;
}

/**
 * Raycast against rendered remote players using each target's displayed historical pose
 * and stance-matched hitbox height (matching server `rewindCombatPose` AABB interpolation).
 */
export function raycastRemotePlayers(
  remotes: ReadonlyMap<string, RemoteRaycastTarget>,
  origin: Vec3Like,
  direction: Vec3Like,
  maxDistance: number,
): { id: string; distance: number; renderTick: number } | undefined {
  let closest: { id: string; distance: number; renderTick: number } | undefined;
  for (const [id, view] of remotes) {
    const renderTick = view.lastRenderTick;
    if (renderTick === undefined) continue;
    const height = view.renderedHitboxHeight ?? PLAYER_HEIGHT;
    const hit = rayAabbDistance(origin, direction, playerHitboxAabbAt(view.group.position, height));
    if (!hit || hit.distance < 0 || hit.distance > maxDistance) continue;
    if (closest && hit.distance >= closest.distance) continue;
    closest = { id, distance: hit.distance, renderTick };
  }
  return closest;
}
