import { getBlockDefinition, isPressurePlateBlock } from '../blocks';
import { blockKey } from '../core/constants';
import type { Vec3Like } from '../math/vec3';
import type { VoxelWorld } from '../world/World';

/**
 * Java Edition pressure-plate sensitive box: a 0.75×0.25×0.75 volume
 * inset from the block edges. Entities activate the plate only when their
 * AABB actually intersects this volume.
 */
export interface PressureBody {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
  readonly living: boolean;
}

export function pressurePlateSensitiveBox(x: number, y: number, z: number): PressureBody {
  return {
    minX: x + 0.125,
    minY: y,
    minZ: z + 0.125,
    maxX: x + 0.875,
    maxY: y + 0.25,
    maxZ: z + 0.875,
    living: false,
  };
}

function boxesOverlap(body: PressureBody, plate: PressureBody): boolean {
  return body.maxX > plate.minX
    && body.minX < plate.maxX
    && body.maxY > plate.minY
    && body.minY < plate.maxY
    && body.maxZ > plate.minZ
    && body.minZ < plate.maxZ;
}

/** True when a feet point lies inside the sensitive box. Used by the legacy API. */
export function pointOnPressurePlate(x: number, y: number, z: number, position: Vec3Like): boolean {
  const plate = pressurePlateSensitiveBox(x, y, z);
  return position.x >= plate.minX && position.x <= plate.maxX
    && position.y >= plate.minY && position.y <= plate.maxY
    && position.z >= plate.minZ && position.z <= plate.maxZ;
}

/**
 * Plates whose sensitive box intersects at least one body.
 * Stone plates ignore non-living bodies. A body standing on the block above
 * the plate does not qualify, even if it overhangs the plate's column.
 */
export function pressurePlateActivationKeys(
  world: Pick<VoxelWorld, 'getBlock'>,
  bodies: readonly PressureBody[],
): Set<string> {
  const occupied = new Set<string>();
  for (const body of bodies) {
    if (!Number.isFinite(body.minX) || !Number.isFinite(body.minY) || !Number.isFinite(body.minZ)) continue;
    const minX = Math.floor(body.minX);
    const maxX = Math.floor(body.maxX - 1e-4);
    const minZ = Math.floor(body.minZ);
    const maxZ = Math.floor(body.maxZ - 1e-4);
    const minY = Math.floor(body.minY);
    const maxY = Math.floor(body.maxY);
    for (let y = minY; y <= maxY; y += 1) {
      if (body.minY >= y + 0.25 || body.maxY <= y) continue;
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const block = world.getBlock(x, y, z, false);
          if (!isPressurePlateBlock(block)) continue;
          const trigger = getBlockDefinition(block).pressurePlateTrigger ?? 'all';
          if (trigger === 'living' && !body.living) continue;
          if (!boxesOverlap(body, pressurePlateSensitiveBox(x, y, z))) continue;
          occupied.add(blockKey(x, y, z));
        }
      }
    }
  }
  return occupied;
}
