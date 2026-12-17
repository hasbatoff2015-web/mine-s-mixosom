import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { CHUNK_SIZE, floorDiv } from '../src/core/constants';
import { MobManager, type MobEntity } from '../src/entities';
import {
  consumeMobRouteProbes,
  forwardStepVerdict,
  hasMobVisibility,
} from '../src/entities/mobRoute';
import { Vec3 } from '../src/math/vec3';
import { VoxelWorld } from '../src/world/World';

const DT = 0.05;

function carve(
  world: VoxelWorld,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  floorY = 70,
): void {
  for (let x = x0; x <= x1; x += 1) {
    for (let z = z0; z <= z1; z += 1) {
      world.setBlock(x, floorY, z, BlockId.Stone);
      for (let y = floorY + 1; y <= floorY + 5; y += 1) world.setBlock(x, y, z, BlockId.Air);
    }
  }
}

function wall(
  world: VoxelWorld,
  x: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
): void {
  for (let z = z0; z <= z1; z += 1) {
    for (let y = y0; y <= y1; y += 1) world.setBlock(x, y, z, BlockId.Stone);
  }
}

function manager(world: VoxelWorld): MobManager {
  return new MobManager(new THREE.Scene(), world, { automaticSpawning: false, maxMobs: 8 });
}

function ticks(ai: MobManager, count: number, context: { playerPosition?: THREE.Vector3; playerTargetable?: boolean } = {}): void {
  for (let index = 0; index < count; index += 1) ai.update(DT, context);
}

function walk(mob: MobEntity, x: number, z: number): void {
  mob.decisionSeconds = 40;
  mob.wanderDirection.set(x, 0, z);
  mob.state = 'wander';
}

describe('mob visibility and route hazards', () => {
  it('does not aggro a player sealed inside opaque walls', () => {
    const world = new VoxelWorld('sealed-house');
    carve(world, 0, 10, 0, 10);
    wall(world, 3, 3, 7, 71, 74);
    wall(world, 7, 3, 7, 71, 74);
    for (let x = 3; x <= 7; x += 1) {
      for (let y = 71; y <= 74; y += 1) {
        world.setBlock(x, y, 3, BlockId.Stone);
        world.setBlock(x, y, 7, BlockId.Stone);
      }
    }
    const ai = manager(world);
    const zombie = ai.spawn('zombie', new THREE.Vector3(1.5, 71, 5.5), { force: true })!;
    const player = new THREE.Vector3(5.5, 71, 5.5);
    ticks(ai, 50, { playerPosition: player });
    expect(zombie.state === 'chase' || zombie.state === 'attack').toBe(false);
    expect(zombie.position.x).toBeLessThan(3);
    expect(ai.consumePlayerDamage()).toHaveLength(0);
    ai.dispose();
  });

  it('aggros again when the wall between the mob and the player is opened', () => {
    const world = new VoxelWorld('opened-house');
    carve(world, 0, 10, 0, 10);
    wall(world, 4, 2, 8, 71, 74);
    const ai = manager(world);
    const zombie = ai.spawn('zombie', new THREE.Vector3(1.5, 71, 5.5), { force: true })!;
    // Keep the zombie aligned with the one-block doorway until it can see the player.
    zombie.decisionSeconds = 2;
    const player = new THREE.Vector3(7.5, 71, 5.5);
    ticks(ai, 20, { playerPosition: player });
    expect(zombie.state === 'chase' || zombie.state === 'attack').toBe(false);
    for (let y = 71; y <= 74; y += 1) world.setBlock(4, y, 5, BlockId.Air);
    const xBefore = zombie.position.x;
    ticks(ai, 80, { playerPosition: player });
    expect(zombie.position.x).toBeGreaterThan(xBefore + 0.2);
    expect(zombie.state === 'chase' || zombie.state === 'attack').toBe(true);
    ai.dispose();
  });

  it('keeps a short memory of the last seen spot and then gives up behind a wall', () => {
    const world = new VoxelWorld('aggro-memory');
    carve(world, 0, 12, 0, 12);
    const ai = manager(world);
    const zombie = ai.spawn('zombie', new THREE.Vector3(1.5, 71, 4.5), { force: true })!;
    const player = new THREE.Vector3(6.5, 71, 4.5);
    ticks(ai, 10, { playerPosition: player });
    expect(zombie.state).toBe('chase');
    wall(world, 4, 0, 12, 71, 74);
    player.set(6.5, 71, 10.5);
    ticks(ai, 20, { playerPosition: player });
    expect(zombie.position.z).toBeLessThan(7);
    ticks(ai, 120, { playerPosition: player });
    expect(zombie.state === 'chase' || zombie.state === 'attack').toBe(false);
    expect(ai.consumePlayerDamage()).toHaveLength(0);
    ai.dispose();
  });

  it('does not melee through an opaque wall', () => {
    const world = new VoxelWorld('no-wall-hit');
    carve(world, 0, 6, 0, 6);
    wall(world, 3, 0, 6, 71, 74);
    const ai = manager(world);
    ai.spawn('zombie', new THREE.Vector3(2.4, 71, 3.5), { force: true });
    ticks(ai, 30, { playerPosition: new THREE.Vector3(3.7, 71, 3.5) });
    expect(ai.consumePlayerDamage()).toHaveLength(0);
    ai.dispose();
  });

  it('sees a player through glass but still cannot hit through it', () => {
    const world = new VoxelWorld('glass-sight');
    carve(world, 0, 8, 0, 6);
    for (let y = 71; y <= 74; y += 1) world.setBlock(4, y, 3, BlockId.Glass);
    const from = new Vec3(2.5, 72.62, 3.5);
    const to = new Vec3(6.5, 72.62, 3.5);
    expect(hasMobVisibility(world, from, to)).toBe(true);
    const ai = manager(world);
    ai.spawn('zombie', new THREE.Vector3(2.5, 71, 3.5), { force: true });
    ticks(ai, 20, { playerPosition: new THREE.Vector3(6.5, 71, 3.5) });
    expect(ai.consumePlayerDamage()).toHaveLength(0);
    ai.dispose();
  });

  it('walks around lava instead of stepping into it', () => {
    const world = new VoxelWorld('lava-avoid');
    carve(world, 0, 10, 0, 8);
    for (let z = 2; z <= 6; z += 1) {
      world.setBlock(5, 70, z, BlockId.Lava);
      world.setBlock(5, 71, z, BlockId.Lava);
    }
    const ai = manager(world);
    const zombie = ai.spawn('zombie', new THREE.Vector3(2.5, 71, 4.5), { force: true })!;
    walk(zombie, 1, 0);
    ticks(ai, 80);
    expect(zombie.position.x).toBeLessThan(4.8);
    expect(world.getBlock(Math.floor(zombie.position.x), 71, Math.floor(zombie.position.z), false)).not.toBe(BlockId.Lava);
    ai.dispose();
  });

  it('climbs out of lava onto a nearby stone shore', () => {
    const world = new VoxelWorld('lava-escape');
    carve(world, 0, 8, 2, 6);
    world.setBlock(5, 70, 4, BlockId.Lava);
    world.setBlock(5, 71, 4, BlockId.Lava);
    const ai = manager(world);
    const zombie = ai.spawn('zombie', new THREE.Vector3(5.5, 71, 4.5), { force: true })!;
    ticks(ai, 50);
    const feet = world.getBlock(Math.floor(zombie.position.x), 71, Math.floor(zombie.position.z), false);
    expect(feet).not.toBe(BlockId.Lava);
    expect(Math.floor(zombie.position.x)).not.toBe(5);
    ai.dispose();
  });

  it('does not walk into a pit it cannot step out of, but does take a one-block drop', () => {
    const deep = new VoxelWorld('deep-pit');
    carve(deep, 0, 4, 0, 6);
    for (let x = 5; x <= 9; x += 1) {
      for (let z = 0; z <= 6; z += 1) {
        for (let y = 66; y <= 75; y += 1) deep.setBlock(x, y, z, BlockId.Air);
        deep.setBlock(x, 66, z, BlockId.Stone);
      }
    }
    const deepAi = manager(deep);
    const zombie = deepAi.spawn('zombie', new THREE.Vector3(2.5, 71, 3.5), { force: true })!;
    walk(zombie, 1, 0);
    ticks(deepAi, 80);
    expect(zombie.position.x).toBeLessThan(4.8);
    expect(zombie.position.y).toBeGreaterThan(70.4);
    deepAi.dispose();

    const step = new VoxelWorld('one-block-drop');
    carve(step, 0, 4, 0, 6);
    for (let x = 5; x <= 9; x += 1) {
      for (let z = 0; z <= 6; z += 1) {
        for (let y = 70; y <= 75; y += 1) step.setBlock(x, y, z, BlockId.Air);
        step.setBlock(x, 69, z, BlockId.Stone);
      }
    }
    const stepAi = manager(step);
    const cow = stepAi.spawn('cow', new THREE.Vector3(2.5, 71, 3.5), { force: true })!;
    walk(cow, 1, 0);
    ticks(stepAi, 90);
    expect(cow.position.x).toBeGreaterThan(5.5);
    expect(cow.position.y).toBeLessThan(70.7);
    expect(cow.position.y).toBeGreaterThan(69.4);
    stepAi.dispose();
  });

  it('stops a small mob and a spider before a hole or a lava lip', () => {
    const world = new VoxelWorld('small-and-spider');
    carve(world, 0, 4, 0, 4);
    for (let x = 5; x <= 8; x += 1) {
      for (let z = 0; z <= 4; z += 1) {
        for (let y = 66; y <= 75; y += 1) world.setBlock(x, y, z, BlockId.Air);
        world.setBlock(x, 66, z, BlockId.Stone);
      }
    }
    const ai = manager(world);
    const chicken = ai.spawn('chicken', new THREE.Vector3(2.2, 71, 2.5), { force: true })!;
    walk(chicken, 1, 0);
    ticks(ai, 70);
    expect(chicken.position.y).toBeGreaterThan(70.4);
    expect(chicken.position.x).toBeLessThan(4.9);

    carve(world, 0, 8, 8, 14);
    for (let z = 10; z <= 13; z += 1) {
      world.setBlock(5, 70, z, BlockId.Lava);
      world.setBlock(5, 71, z, BlockId.Lava);
    }
    const spider = ai.spawn('spider', new THREE.Vector3(2.5, 71, 11.5), { force: true })!;
    walk(spider, 1, 0);
    ticks(ai, 70);
    expect(spider.position.x).toBeLessThan(4.6);
    ai.dispose();
  });

  it('does not grind into a dead-end wall forever', () => {
    const world = new VoxelWorld('dead-end');
    carve(world, 0, 6, 2, 6);
    for (let x = 0; x <= 6; x += 1) {
      for (let y = 71; y <= 73; y += 1) {
        world.setBlock(x, y, 2, BlockId.Stone);
        world.setBlock(x, y, 6, BlockId.Stone);
      }
    }
    wall(world, 5, 2, 6, 71, 73);
    const ai = manager(world);
    const pig = ai.spawn('pig', new THREE.Vector3(2.5, 71, 4.5), { force: true })!;
    walk(pig, 1, 0);
    ticks(ai, 60);
    expect(pig.position.x).toBeLessThan(4.6);
    expect(pig.position.x).toBeLessThan(3.4);
    ai.dispose();
  });

  it('lets a pet step toward its owner until lava blocks the straight path', () => {
    const world = new VoxelWorld('wolf-lava');
    carve(world, 0, 10, 0, 6);
    for (let z = 1; z <= 5; z += 1) {
      world.setBlock(5, 70, z, BlockId.Lava);
      world.setBlock(5, 71, z, BlockId.Lava);
    }
    const ai = manager(world);
    const wolf = ai.spawn('wolf', new THREE.Vector3(2.5, 71, 3.5), { force: true, ownerId: 'owner' })!;
    const owner = new THREE.Vector3(8.5, 71, 3.5);
    for (let index = 0; index < 40; index += 1) {
      ai.update(DT, { players: [{ id: 'owner', position: owner, alive: true }] });
    }
    expect(wolf.position.x).toBeLessThan(4.8);
    ai.dispose();
  });

  it('does not probe or generate an unloaded chunk just to test a step', () => {
    const world = new VoxelWorld('unloaded-route');
    world.setBlock(14, 70, 4, BlockId.Stone);
    world.setBlock(14, 71, 4, BlockId.Air);
    const chunkX = floorDiv(16, CHUNK_SIZE);
    expect(world.getChunk(chunkX, 0, false)).toBeUndefined();
    const verdict = forwardStepVerdict(
      world,
      { x: 15.2, y: 71, z: 4.5 },
      { width: 0.6, height: 1.8 },
      1,
      0,
      1.2,
    );
    expect(verdict).toBe('unloaded');
    expect(world.getChunk(chunkX, 0, false)).toBeUndefined();
  });

  it('reuses a route decision across ticks instead of searching every tick', () => {
    const world = new VoxelWorld('route-budget');
    carve(world, 0, 8, 0, 6);
    const ai = manager(world);
    const cow = ai.spawn('cow', new THREE.Vector3(2.5, 71, 3.5), { force: true })!;
    walk(cow, 1, 0);
    consumeMobRouteProbes();
    ticks(ai, 20);
    const probes = consumeMobRouteProbes();
    expect(probes).toBeGreaterThan(0);
    expect(probes).toBeLessThan(20 * 8);
    ai.dispose();
  });
});
