import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { pickAim } from '../src/core/Game';
import { Vec3 } from '../src/math/vec3';
import { PLAYER_REACH } from '../src/core/constants';
import type { GameSession } from '../src/core/Game';
import type { VoxelHit } from '../src/world/World';

function hit(distance: number, block = BlockId.Stone): VoxelHit {
  return {
    x: 2, y: 70, z: 4, block,
    normal: new Vec3(0, 0, -1),
    point: new Vec3(2.5, 70.5, 4),
    distance,
  };
}

function session(options: {
  block?: VoxelHit;
  mobDistance?: number;
  onRaycast?: (origin: Vec3, direction: Vec3, reach: number) => void;
}) {
  return {
    ridingCartId: undefined,
    world: {
      raycast: (origin: Vec3, direction: Vec3, reach: number) => {
        options.onRaycast?.(origin, direction, reach);
        return options.block;
      },
    },
    minecarts: { raycast: () => undefined },
    mobs: {
      raycastRendered: () => options.mobDistance === undefined ? undefined : { distance: options.mobDistance, mob: { id: 'mob' } },
    },
    online: undefined,
  } as unknown as GameSession;
}

describe('pickAim uses the supplied eye and look', () => {
  const eye = new Vec3(1.2, 71.62, 3.4);
  const look = new Vec3(0, 0, 1);

  it('casts from the given eye along the given look at attack reach', () => {
    const seen: Array<{ reach: number; ox: number; oz: number; dx: number; dz: number }> = [];
    const aim = session({
      block: hit(2),
      onRaycast: (origin, direction, reach) => {
        seen.push({ reach, ox: origin.x, oz: origin.z, dx: direction.x, dz: direction.z });
      },
    });
    const result = pickAim(aim, { origin: eye, direction: look, yaw: 0, pitch: 0 });
    expect(seen).toEqual([{ reach: PLAYER_REACH, ox: eye.x, oz: eye.z, dx: 0, dz: 1 }]);
    expect(result.block?.distance).toBe(2);
    expect(result.attack?.kind).toBe('block');
  });

  it('keeps a block that stands in front of a farther mob', () => {
    const result = pickAim(session({ block: hit(1.2), mobDistance: 2.4 }), {
      origin: eye, direction: look, yaw: 0, pitch: 0,
    });
    expect(result.attack?.kind).toBe('block');
    expect(result.mobTarget).toBeDefined();
  });

  it('selects the nearer mob when nothing blocks it, including an offset touch look', () => {
    const offset = new Vec3(0.2, 0, 0.98).normalize();
    const result = pickAim(session({ mobDistance: 1.4 }), {
      origin: eye, direction: offset, yaw: 0.2, pitch: 0,
    });
    expect(result.attack?.kind).toBe('mob');
    expect(result.block).toBeUndefined();
  });
});
