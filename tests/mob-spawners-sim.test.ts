import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { HeadlessEntityHost, MobManager } from '../src/entities';
import {
  MobSpawnerSystem,
  SPAWNER_MAX_DELAY_TICKS,
  SPAWNER_MAX_NEARBY,
  SPAWNER_MIN_DELAY_TICKS,
  SPAWNER_SPAWN_COUNT,
  SPAWNER_SPAWN_RANGE,
  SPAWNER_TICK_BUDGET,
  spawnerAttemptPosition,
  SPAWNER_MOB_KINDS,
} from '../src/spawners';
import { Chunk } from '../src/world/Chunk';
import { VoxelWorld } from '../src/world/World';
import { WORLD_BORDER_MAX } from '../src/world/worldBorder';
import { selectionBoxesForBlock } from '../src/rendering/specialBlockGeometry';
import { blockCollisionBoxes } from '../src/world/collision';
import { MOB_SPAWNER_CUBOIDS } from '../src/rendering/mobSpawnerGeometry';
import { floorDiv, CHUNK_SIZE } from '../src/core/constants';
import { Vec3 } from '../src/math/vec3';

function always(value: number): () => number {
  return () => value;
}

/** First value seeds the delay; later triples land beside the cage on stone. */
function spawnBeside(): () => number {
  let index = 0;
  return () => {
    index += 1;
    if (index === 1) return 0;
    return (index - 2) % 3 === 1 ? 0.5 : 0.75;
  };
}

function makeWorld(name: string): VoxelWorld {
  const world = new VoxelWorld(name);
  world.chunks.set('0,0', new Chunk(0, 0));
  for (let x = 0; x < 16; x += 1) {
    for (let z = 0; z < 16; z += 1) world.setBlock(x, 40, z, BlockId.Stone, false);
  }
  return world;
}

function makeSystem(world: VoxelWorld, random: () => number, mobs?: MobManager): {
  mobs: MobManager;
  spawners: MobSpawnerSystem;
} {
  const manager = mobs ?? new MobManager(new HeadlessEntityHost(), world, {
    automaticSpawning: false,
    random,
  });
  return { mobs: manager, spawners: new MobSpawnerSystem(world, manager, { random }) };
}

function placeSpawner(world: VoxelWorld, x = 8, y = 41, z = 8, block = BlockId.ZombieSpawner): void {
  world.setBlock(x, y, z, block);
}

function tickUntilSpawn(
  spawners: MobSpawnerSystem,
  player: { x: number; y: number; z: number; spectator?: boolean; alive?: boolean },
  limit = SPAWNER_MAX_DELAY_TICKS + 8,
): number {
  let spawned = 0;
  for (let i = 0; i < limit; i += 1) spawned += spawners.tick([player]).spawned;
  return spawned;
}

describe('mob spawner simulation', () => {
  it('uses the Java delay window, four attempts, and a local cap of six', () => {
    expect(SPAWNER_MIN_DELAY_TICKS).toBe(200);
    expect(SPAWNER_MAX_DELAY_TICKS).toBe(799);
    expect(SPAWNER_SPAWN_COUNT).toBe(4);
    expect(SPAWNER_MAX_NEARBY).toBe(6);
  });

  it('activates inside 16 blocks and stays idle outside that radius', () => {
    const world = makeWorld('spawner-range');
    placeSpawner(world);
    const { mobs, spawners } = makeSystem(world, spawnBeside());
    const near = { x: 8.5, y: 41, z: 8.5 };
    expect(tickUntilSpawn(spawners, near)).toBeGreaterThan(0);
    expect(mobs.countByKind('zombie')).toBeGreaterThan(0);

    const farWorld = makeWorld('spawner-far');
    placeSpawner(farWorld);
    const far = makeSystem(farWorld, spawnBeside());
    expect(tickUntilSpawn(far.spawners, { x: 8.5 + 17, y: 41, z: 8.5 })).toBe(0);
    expect(far.mobs.count).toBe(0);
    spawners.dispose();
    far.spawners.dispose();
    mobs.dispose();
    far.mobs.dispose();
  });

  it('ignores spectators, accepts creative, and does not multiply work for extra players', () => {
    const world = makeWorld('spawner-modes');
    placeSpawner(world);
    const { mobs, spawners } = makeSystem(world, spawnBeside());
    expect(tickUntilSpawn(spawners, { x: 8.5, y: 41, z: 8.5, spectator: true })).toBe(0);
    const delay = spawners.visualState(8, 41, 8)?.delayTicks;
    spawners.tick([{ x: 8.5, y: 41, z: 8.5, spectator: true }]);
    expect(spawners.visualState(8, 41, 8)?.delayTicks).toBe(delay);

    const creativeWorld = makeWorld('spawner-creative');
    placeSpawner(creativeWorld);
    const creative = makeSystem(creativeWorld, spawnBeside());
    expect(tickUntilSpawn(creative.spawners, { x: 8.5, y: 41, z: 8.5 })).toBeGreaterThan(0);

    const multiWorld = makeWorld('spawner-multi');
    placeSpawner(multiWorld);
    const multi = makeSystem(multiWorld, spawnBeside());
    for (let i = 0; i < SPAWNER_MAX_DELAY_TICKS + 8; i += 1) {
      multi.spawners.tick([
        { x: 8.5, y: 41, z: 8.5 },
        { x: 9.5, y: 41, z: 8.5 },
      ]);
    }
    expect(multi.mobs.countByKind('zombie')).toBeGreaterThan(0);
    expect(multi.mobs.countByKind('zombie')).toBeLessThanOrEqual(SPAWNER_SPAWN_COUNT);
    spawners.dispose();
    creative.spawners.dispose();
    multi.spawners.dispose();
    mobs.dispose();
    creative.mobs.dispose();
    multi.mobs.dispose();
  });

  it('refuses blocked cells, respects the local cap, and retries after a failed cycle', () => {
    const blocked = makeWorld('spawner-blocked');
    placeSpawner(blocked);
    for (let x = 4; x <= 12; x += 1) {
      for (let z = 4; z <= 12; z += 1) {
        for (let y = 41; y <= 43; y += 1) {
          if (x === 8 && y === 41 && z === 8) continue;
          blocked.setBlock(x, y, z, BlockId.Stone);
        }
      }
    }
    const blockedSys = makeSystem(blocked, spawnBeside());
    expect(tickUntilSpawn(blockedSys.spawners, { x: 8.5, y: 44, z: 8.5 })).toBe(0);
    expect(blockedSys.spawners.visualState(8, 41, 8)?.delayTicks).toBe(0);
    for (let x = 4; x <= 12; x += 1) {
      for (let z = 4; z <= 12; z += 1) {
        for (let y = 41; y <= 43; y += 1) {
          if (x === 8 && y === 41 && z === 8) continue;
          blocked.setBlock(x, y, z, BlockId.Air);
        }
      }
    }
    expect(blockedSys.spawners.tick([{ x: 8.5, y: 41, z: 8.5 }]).spawned).toBeGreaterThan(0);

    const capped = makeWorld('spawner-cap');
    placeSpawner(capped);
    const cap = makeSystem(capped, always(0.99));
    for (let i = 0; i < 6; i += 1) {
      cap.mobs.spawn('zombie', { x: 8.5, y: 41, z: 8.5 }, { force: true });
    }
    expect(tickUntilSpawn(cap.spawners, { x: 8.5, y: 41, z: 8.5 })).toBe(0);
    expect(cap.mobs.countByKind('zombie')).toBe(6);
    expect(cap.spawners.visualState(8, 41, 8)?.delayTicks).toBeGreaterThanOrEqual(SPAWNER_MIN_DELAY_TICKS);

    const globalWorld = makeWorld('spawner-global');
    placeSpawner(globalWorld);
    const globalMobs = new MobManager(new HeadlessEntityHost(), globalWorld, {
      automaticSpawning: false,
      maxMobs: 1,
      hostileCap: 1,
      random: always(0.99),
    });
    const globalSys = makeSystem(globalWorld, always(0.99), globalMobs);
    globalMobs.spawn('zombie', { x: 7.5, y: 41, z: 7.5 }, { force: true });
    expect(tickUntilSpawn(globalSys.spawners, { x: 8.5, y: 41, z: 8.5 })).toBe(0);
    blockedSys.spawners.dispose();
    cap.spawners.dispose();
    globalSys.spawners.dispose();
    blockedSys.mobs.dispose();
    cap.mobs.dispose();
    globalMobs.dispose();
  });

  it('indexes placed spawners, survives unload/reload, and restores from modifications', () => {
    const world = makeWorld('spawner-save');
    placeSpawner(world, 8, 41, 8, BlockId.CowSpawner);
    const { mobs, spawners } = makeSystem(world, always(0.5));
    spawners.tick([]);
    expect(spawners.size).toBe(1);
    const chunk = world.chunks.get('0,0')!;
    world.chunks.delete('0,0');
    spawners.tick([]);
    expect(spawners.size).toBe(0);
    world.chunks.set('0,0', chunk);
    spawners.tick([]);
    expect(spawners.size).toBe(1);
    expect(spawners.visualState(8, 41, 8)?.delayTicks).toBeGreaterThanOrEqual(SPAWNER_MIN_DELAY_TICKS);

    const restored = new VoxelWorld('spawner-restore');
    restored.restore({
      timeOfDay: 0.2,
      modifications: world.serializeModifications(),
      chests: {},
      furnaces: {},
    });
    restored.getChunk(0, 0);
    expect(restored.getBlock(8, 41, 8, false)).toBe(BlockId.CowSpawner);
    const restoredSys = makeSystem(restored, always(0.5));
    restoredSys.spawners.tick([]);
    expect(restoredSys.spawners.size).toBe(1);

    world.setBlock(8, 41, 8, BlockId.Air);
    spawners.tick([]);
    expect(spawners.size).toBe(0);
    spawners.dispose();
    restoredSys.spawners.dispose();
    mobs.dispose();
    restoredSys.mobs.dispose();
  });

  it('keeps collision and selection as a full cube and cage parts inside the cell', () => {
    const world = makeWorld('spawner-collision');
    placeSpawner(world);
    expect(blockCollisionBoxes(world, 8, 41, 8)).toEqual([
      { minX: 8, minY: 41, minZ: 8, maxX: 9, maxY: 42, maxZ: 9 },
    ]);
    expect(selectionBoxesForBlock({ renderShape: 'mob_spawner' }, undefined, 8, 41, 8)).toHaveLength(1);
    for (const part of MOB_SPAWNER_CUBOIDS) {
      expect(part.center[0] - part.size[0] / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(part.center[1] - part.size[1] / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(part.center[2] - part.size[2] / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(part.center[0] + part.size[0] / 2).toBeLessThanOrEqual(1 + 1e-6);
      expect(part.center[1] + part.size[1] / 2).toBeLessThanOrEqual(1 + 1e-6);
      expect(part.center[2] + part.size[2] / 2).toBeLessThanOrEqual(1 + 1e-6);
    }
  });

  it('does not create mobs or rewrite the delay when spawn is disabled', () => {
    const world = makeWorld('spawner-visual-only');
    placeSpawner(world);
    const { mobs, spawners } = makeSystem(world, always(0.99));
    const player = { x: 8.5, y: 41, z: 8.5 };
    spawners.tick([player], { spawn: false });
    const delay = spawners.visualState(8, 41, 8)?.delayTicks;
    for (let i = 0; i < SPAWNER_MAX_DELAY_TICKS + 8; i += 1) {
      expect(spawners.tick([player], { spawn: false }).spawned).toBe(0);
    }
    expect(mobs.count).toBe(0);
    expect(spawners.visualState(8, 41, 8)?.delayTicks).toBe(delay);
    spawners.dispose();
    mobs.dispose();
  });

  it('tries at most four positions inside the 9×3×9 box and stays inside the world border', () => {
    const world = makeWorld('spawner-attempts');
    placeSpawner(world);
    for (let x = 4; x <= 12; x += 1) {
      for (let z = 4; z <= 12; z += 1) {
        for (let y = 41; y <= 43; y += 1) {
          if (x === 8 && y === 41 && z === 8) continue;
          world.setBlock(x, y, z, BlockId.Stone);
        }
      }
    }
    let seed = 1;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const { mobs, spawners } = makeSystem(world, random);
    const attempts: Array<{ x: number; y: number; z: number }> = [];
    const original = mobs.canSpawnAt.bind(mobs);
    mobs.canSpawnAt = (kind, position, reason) => {
      attempts.push({ x: position.x, y: position.y, z: position.z });
      return original(kind, position, reason);
    };
    const player = { x: 8.5, y: 44, z: 8.5 };
    for (let i = 0; i < SPAWNER_MAX_DELAY_TICKS + 8; i += 1) {
      if (spawners.visualState(8, 41, 8)?.delayTicks === 0) break;
      spawners.tick([player]);
    }
    attempts.length = 0;
    expect(spawners.tick([player]).spawned).toBe(0);
    expect(attempts.length).toBe(SPAWNER_SPAWN_COUNT);
    for (const point of attempts) {
      expect(point.x).toBeGreaterThanOrEqual(8 - SPAWNER_SPAWN_RANGE);
      expect(point.x).toBeLessThan(8 + SPAWNER_SPAWN_RANGE);
      expect(point.z).toBeGreaterThanOrEqual(8 - SPAWNER_SPAWN_RANGE);
      expect(point.z).toBeLessThan(8 + SPAWNER_SPAWN_RANGE);
      expect(Number.isInteger(point.y)).toBe(true);
      expect(point.y).toBeGreaterThanOrEqual(40);
      expect(point.y).toBeLessThanOrEqual(42);
    }

    const border = new VoxelWorld('spawner-border');
    const edgeChunk = floorDiv(WORLD_BORDER_MAX - 2, CHUNK_SIZE);
    for (const cx of [edgeChunk, edgeChunk + 1]) {
      border.chunks.set(`${cx},0`, new Chunk(cx, 0));
    }
    for (let x = WORLD_BORDER_MAX - 8; x < WORLD_BORDER_MAX + 8; x += 1) {
      for (let z = 0; z < 16; z += 1) border.setBlock(x, 40, z, BlockId.Stone, false);
    }
    border.setBlock(WORLD_BORDER_MAX - 2, 41, 8, BlockId.ZombieSpawner);
    const borderSys = makeSystem(border, random);
    const borderPlayer = { x: WORLD_BORDER_MAX - 1.5, y: 41, z: 8.5 };
    for (let i = 0; i < SPAWNER_MAX_DELAY_TICKS * 3; i += 1) borderSys.spawners.tick([borderPlayer]);
    for (const mob of borderSys.mobs.entities) {
      expect(Math.floor(mob.position.x)).toBeLessThan(WORLD_BORDER_MAX);
    }
    spawners.dispose();
    borderSys.spawners.dispose();
    mobs.dispose();
    borderSys.mobs.dispose();
  });

  it('shares the local same-kind cap across neighbouring spawners', () => {
    const world = makeWorld('spawner-neighbours');
    placeSpawner(world, 6, 41, 8);
    placeSpawner(world, 10, 41, 8);
    const { mobs, spawners } = makeSystem(world, always(0.99));
    for (let i = 0; i < 6; i += 1) {
      mobs.spawn('zombie', { x: 8.5, y: 41, z: 8.5 }, { force: true });
    }
    expect(tickUntilSpawn(spawners, { x: 8.5, y: 41, z: 8.5 })).toBe(0);
    expect(mobs.countByKind('zombie')).toBe(6);
    spawners.dispose();
    mobs.dispose();
  });

  it('uses a uniform X/Z formula and only three integer Y levels', () => {
    expect(spawnerAttemptPosition(8, 41, 8, 0, 0, 0)).toEqual({ x: 4, y: 40, z: 4 });
    expect(spawnerAttemptPosition(8, 41, 8, 0.5, 0.34, 0.5)).toEqual({ x: 8, y: 41, z: 8 });
    const high = spawnerAttemptPosition(8, 41, 8, 0.999, 0.999, 0.999);
    expect(high.x).toBeCloseTo(11.992, 5);
    expect(high.y).toBe(42);
    expect(high.z).toBeCloseTo(11.992, 5);
    expect([0, 0.34, 0.67, 0.99].map((value) => spawnerAttemptPosition(8, 41, 8, 0.5, value, 0.5).y))
      .toEqual([40, 41, 42, 42]);
  });

  it('can create several mobs in one cycle and keeps trying after the first success', () => {
    const world = makeWorld('spawner-multi-spawn');
    placeSpawner(world);
    const spots = [0.12, 0.34, 0.56, 0.78];
    let index = 0;
    const random = () => {
      const value = spots[index % spots.length]!;
      index += 1;
      return value;
    };
    const { mobs, spawners } = makeSystem(world, random);
    const player = { x: 8.5, y: 41, z: 8.5 };
    let spawned = 0;
    for (let i = 0; i < SPAWNER_MAX_DELAY_TICKS + 8; i += 1) {
      spawned += spawners.tick([player]).spawned;
      if (spawned > 0) break;
    }
    expect(spawned).toBeGreaterThan(1);
    expect(mobs.countByKind('zombie')).toBe(spawned);
    spawners.dispose();
    mobs.dispose();
  });

  it('lets every supported kind use a solid stone floor from a spawner', () => {
    const world = makeWorld('spawner-all-kinds');
    const { mobs, spawners } = makeSystem(world, always(0.5));
    const stoneFloor = new Vec3(8.5, 41, 6.5);
    for (const kind of SPAWNER_MOB_KINDS) {
      expect(mobs.canSpawnAt(kind, stoneFloor, 'spawner'), kind).toBe(true);
    }
    expect(mobs.canSpawnAt('cow', stoneFloor, 'natural')).toBe(false);
    expect(mobs.canSpawnAt('wolf', stoneFloor, 'natural')).toBe(false);
    expect(mobs.canSpawnAt('zombie', stoneFloor, 'natural')).toBe(true);
    spawners.dispose();
    mobs.dispose();
  });

  it('lets a cow spawner use a solid stone floor and still requires grass for natural cows', () => {
    const world = makeWorld('spawner-passive-floor');
    placeSpawner(world, 8, 41, 8, BlockId.CowSpawner);
    const { mobs, spawners } = makeSystem(world, spawnBeside());
    expect(mobs.canSpawnAt('cow', new Vec3(8.5, 41, 6.5), 'natural')).toBe(false);
    expect(mobs.canSpawnAt('cow', new Vec3(8.5, 41, 6.5), 'spawner')).toBe(true);
    expect(tickUntilSpawn(spawners, { x: 8.5, y: 41, z: 8.5 })).toBeGreaterThan(0);
    expect(mobs.countByKind('cow')).toBeGreaterThan(0);
    spawners.dispose();
    mobs.dispose();
  });

  it('honours allowSpawn once per attempt and never force-spawns from a cage', () => {
    const world = makeWorld('spawner-allow');
    placeSpawner(world);
    let calls = 0;
    const allowed = new MobManager(new HeadlessEntityHost(), world, {
      automaticSpawning: false,
      random: spawnBeside(),
      allowSpawn: () => {
        calls += 1;
        return true;
      },
    });
    const allowedSys = makeSystem(world, spawnBeside(), allowed);
    expect(tickUntilSpawn(allowedSys.spawners, { x: 8.5, y: 41, z: 8.5 })).toBeGreaterThan(0);
    expect(calls).toBeGreaterThan(0);
    const allowedCalls = calls;

    const deniedWorld = makeWorld('spawner-deny');
    placeSpawner(deniedWorld);
    let deniedCalls = 0;
    const denied = new MobManager(new HeadlessEntityHost(), deniedWorld, {
      automaticSpawning: false,
      random: spawnBeside(),
      allowSpawn: () => {
        deniedCalls += 1;
        return false;
      },
    });
    const deniedSys = makeSystem(deniedWorld, spawnBeside(), denied);
    expect(tickUntilSpawn(deniedSys.spawners, { x: 8.5, y: 41, z: 8.5 })).toBe(0);
    expect(denied.count).toBe(0);
    expect(deniedCalls).toBeGreaterThan(0);
    expect(allowedCalls).toBe(calls);
    allowedSys.spawners.dispose();
    deniedSys.spawners.dispose();
    allowed.dispose();
    denied.dispose();
  });

  it('does not rescan loaded chunks every tick and honours the visit budget', () => {
    const world = makeWorld('spawner-budget');
    let placed = 0;
    for (let z = 1; z < 15 && placed < 30; z += 1) {
      for (let x = 1; x < 15 && placed < 30; x += 1) {
        world.setBlock(x, 41, z, BlockId.ZombieSpawner);
        placed += 1;
      }
    }
    const { mobs, spawners } = makeSystem(world, always(0.5));
    const first = spawners.tick([{ x: 8.5, y: 41, z: 8.5 }]);
    expect(first.indexed).toBe(30);
    expect(first.scannedBlocks).toBeGreaterThan(0);
    expect(first.visited).toBe(SPAWNER_TICK_BUDGET);
    const second = spawners.tick([{ x: 8.5, y: 41, z: 8.5 }]);
    expect(second.scannedBlocks).toBe(0);
    expect(second.visited).toBe(SPAWNER_TICK_BUDGET);
    spawners.dispose();
    mobs.dispose();
  });
});
