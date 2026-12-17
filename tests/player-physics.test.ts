import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition } from '../src/blocks';
import {
  PLAYER_HEIGHT,
  PLAYER_MOVE_SPEED,
  PLAYER_SNEAK_EYE_HEIGHT,
  PLAYER_SNEAK_HEIGHT,
  SNEAK_SPEED,
  SPRINT_SPEED,
  WALK_SPEED,
  WATER_MOVE_SPEED,
} from '../src/core/constants';
import { MINECART_MAX_SPEED } from '../src/entities/MinecartManager';
import type { MoveInput } from '../src/input/InputManager';
import { PlayerController, type PlayerInputSource } from '../src/player';
import type { VoxelWorld } from '../src/world/World';

class TestWorld {
  readonly blocks = new Map<string, BlockId>();
  readonly states = new Map<string, { facing?: 'north' | 'south' | 'east' | 'west'; stairHalf?: 'bottom' | 'top'; slabType?: 'bottom' | 'top' | 'double' }>();

  set(x: number, y: number, z: number, block: BlockId): void {
    this.blocks.set(`${x},${y},${z}`, block);
  }

  setState(x: number, y: number, z: number, state: TestWorld['states'] extends Map<string, infer V> ? V : never): void {
    this.states.set(`${x},${y},${z}`, state);
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (y < 0) return BlockId.Bedrock;
    return this.blocks.get(`${x},${y},${z}`) ?? BlockId.Air;
  }

  getBlockState(x: number, y: number, z: number) {
    return this.states.get(`${x},${y},${z}`);
  }

  isSolid(x: number, y: number, z: number): boolean {
    return getBlockDefinition(this.getBlock(x, y, z)).solid;
  }
}

const idle: MoveInput = { forward: 0, right: 0, jump: false, sprint: false, sneak: false };

function input(movement: Partial<MoveInput> = {}, yaw = 0, pitch = 0): PlayerInputSource {
  return { yaw, pitch, movement: () => ({ ...idle, ...movement }) };
}

function flatWorld(): TestWorld {
  const world = new TestWorld();
  for (let z = -4; z <= 4; z += 1) {
    for (let x = -4; x <= 4; x += 1) world.set(x, 0, z, BlockId.Stone);
  }
  return world;
}

describe('PlayerController voxel physics', () => {
  it('stands on a floor and slides without entering a wall', () => {
    const world = new TestWorld();
    for (let z = -24; z <= 24; z += 1) {
      for (let x = -4; x <= 4; x += 1) world.set(x, 0, z, BlockId.Stone);
    }
    for (let y = 1; y <= 3; y += 1) {
      for (let z = -24; z <= 24; z += 1) world.set(1, y, z, BlockId.Stone);
    }
    const player = new PlayerController({ position: [0.5, 1, 0.5] });
    for (let tick = 0; tick < 30; tick += 1) {
      player.tick(world as unknown as VoxelWorld, input({ forward: 1, right: 1 }), 0.05);
    }
    expect(player.onGround).toBe(true);
    expect(player.position.x).toBeLessThanOrEqual(0.700001);
    expect(player.position.z).toBeLessThan(-0.5);
  });

  it('jumps, lands and reports fall damage only beyond three blocks', () => {
    const world = flatWorld();
    const player = new PlayerController({ position: [0.5, 7, 0.5] });
    const damage: number[] = [];
    for (let tick = 0; tick < 100 && !player.onGround; tick += 1) {
      player.tick(world as unknown as VoxelWorld, input(), 0.05, (amount) => damage.push(amount));
    }
    expect(player.position.y).toBeCloseTo(1, 6);
    expect(damage).toEqual([1]);
    expect(player.lastFallDistance).toBeCloseTo(6, 1);
  });

  it('uses the half-block collision height for slabs and steps onto them', () => {
    const world = flatWorld();
    world.set(1, 1, 0, BlockId.StoneSlab);
    const player = new PlayerController({ position: [0.5, 1, 0.5] });
    for (let tick = 0; tick < 20 && player.position.x < 1.3; tick += 1) {
      player.tick(world as unknown as VoxelWorld, input({ right: 1 }), 0.05);
    }
    expect(player.position.x).toBeGreaterThan(1);
    expect(player.position.y).toBeCloseTo(1.5, 5);
  });

  it('walks onto east-facing stairs via generic step-up instead of treating them as a full cube', () => {
    const world = flatWorld();
    world.set(1, 1, 0, BlockId.OakStairs);
    world.setState(1, 1, 0, { facing: 'east', stairHalf: 'bottom' });
    const player = new PlayerController({ position: [0.5, 1, 0.5] });
    for (let tick = 0; tick < 24 && player.position.x < 1.35; tick += 1) {
      player.tick(world as unknown as VoxelWorld, input({ right: 1 }), 0.05);
    }
    expect(player.position.x).toBeGreaterThan(1);
    expect(player.position.y).toBeGreaterThan(1.45);
  });

  it('reports a held jump only on the takeoff tick', () => {
    const world = flatWorld();
    const player = new PlayerController({ position: [0.5, 1, 0.5] });
    const first = player.tick(world as unknown as VoxelWorld, input({ jump: true }), 0.05);
    const second = player.tick(world as unknown as VoxelWorld, input({ jump: true }), 0.05);
    expect(first.jumped).toBe(true);
    expect(second.jumped).toBe(false);
  });

  it('does not apply a normal ground jump while the player overlaps a cobweb', () => {
    const world = flatWorld();
    world.set(0, 1, 0, BlockId.Cobweb);
    const player = new PlayerController({ position: [0.5, 1, 0.5] });

    const result = player.tick(world as unknown as VoxelWorld, input({ jump: true }), 0.05);

    expect(player.inCobweb).toBe(true);
    expect(result.jumped).toBe(false);
    expect(player.position.y).toBeCloseTo(1, 6);
    expect(player.velocity.y).toBeLessThanOrEqual(0);

    world.set(0, 1, 0, BlockId.Air);
    player.tick(world as unknown as VoxelWorld, input(), 0.05);
    const afterExit = player.tick(world as unknown as VoxelWorld, input({ jump: true }), 0.05);
    expect(player.inCobweb).toBe(false);
    expect(afterExit.jumped).toBe(true);
    expect(player.velocity.y).toBeGreaterThan(0);
  });

  it('slows existing downward velocity while the player overlaps a cobweb', () => {
    const world = flatWorld();
    world.set(0, 3, 0, BlockId.Cobweb);
    const player = new PlayerController({ position: [0.5, 3, 0.5] });
    player.velocity.y = -8;

    player.tick(world as unknown as VoxelWorld, input(), 0.05);

    expect(player.inCobweb).toBe(true);
    expect(player.position.y).toBeGreaterThan(2.9);
  });

  it('clears a short fall session when grounded after repeated low-ceiling jumps', () => {
    const world = flatWorld();
    world.set(0, 3, 0, BlockId.Stone);
    const player = new PlayerController({ position: [0.5, 1, 0.5] });
    const damage: number[] = [];

    for (let jump = 0; jump < 24; jump += 1) {
      player.tick(world as unknown as VoxelWorld, input({ jump: true }), 0.05, (amount) => damage.push(amount));
      for (let tick = 0; tick < 8 && !player.onGround; tick += 1) {
        player.tick(world as unknown as VoxelWorld, input(), 0.05, (amount) => damage.push(amount));
      }
      player.tick(world as unknown as VoxelWorld, input(), 0.05, (amount) => damage.push(amount));
      expect(player.onGround).toBe(true);
      expect(player.fallDistance).toBe(0);
    }

    expect(damage).toEqual([]);
  });

  it('finishes fall tracking when the ground probe finds support without a landing collision', () => {
    const world = flatWorld();
    const player = new PlayerController({ position: [0.5, 1.07, 0.5] });
    player.fallDistance = 0.25;
    player.velocity.y = -0.1;

    const result = player.tick(world as unknown as VoxelWorld, input(), 0.05);

    expect(result.landed).toBe(false);
    expect(player.onGround).toBe(true);
    expect(player.fallDistance).toBe(0);
    expect(result.fallDamage).toBe(0);
  });
});

describe('PlayerController always-run / crouch speeds', () => {
  function wideFlatWorld(): TestWorld {
    const world = new TestWorld();
    for (let z = -24; z <= 24; z += 1) {
      for (let x = -24; x <= 24; x += 1) world.set(x, 0, z, BlockId.Stone);
    }
    return world;
  }

  function horizontalSpeed(player: PlayerController): number {
    return Math.hypot(player.velocity.x, player.velocity.z);
  }

  function settle(movement: Partial<MoveInput>, ticks = 16): PlayerController {
    const player = new PlayerController({ position: [0.5, 1, 0.5] });
    const world = wideFlatWorld();
    for (let tick = 0; tick < ticks; tick += 1) {
      player.tick(world as unknown as VoxelWorld, input(movement), 0.05);
    }
    return player;
  }

  it('uses Java sprint pace as default ground speed and keeps crouch 2 and the minecart walk cap', () => {
    expect(PLAYER_MOVE_SPEED).toBe(5.612);
    expect(PLAYER_MOVE_SPEED).toBe(SPRINT_SPEED);
    expect(SNEAK_SPEED).toBe(2);
    expect(WALK_SPEED).toBe(4.317);
    expect(MINECART_MAX_SPEED).toBeCloseTo(WALK_SPEED * 1.5);
    expect(PLAYER_MOVE_SPEED).not.toBe(WALK_SPEED);
  });

  it('uses always-run speed without sneak and does not need a sprint flag', () => {
    const running = settle({ forward: 1 });
    const sprintFlag = settle({ forward: 1, sprint: true });
    expect(running.onGround).toBe(true);
    expect(running.sneaking).toBe(false);
    expect(running.sprinting).toBe(false);
    expect(running.height).toBe(PLAYER_HEIGHT);
    expect(horizontalSpeed(running)).toBeCloseTo(5.612, 3);
    expect(horizontalSpeed(sprintFlag)).toBeCloseTo(5.612, 3);
    expect(horizontalSpeed(running)).toBeCloseTo(PLAYER_MOVE_SPEED, 3);
  });

  it('uses the new crouch speed while Shift/sneak keeps the existing stance', () => {
    const crouched = settle({ forward: 1, sneak: true });
    expect(crouched.onGround).toBe(true);
    expect(crouched.sneaking).toBe(true);
    expect(crouched.sprinting).toBe(false);
    expect(crouched.height).toBe(PLAYER_SNEAK_HEIGHT);
    expect(crouched.eyeHeight).toBe(PLAYER_SNEAK_EYE_HEIGHT);
    expect(horizontalSpeed(crouched)).toBeCloseTo(2, 3);
    expect(horizontalSpeed(crouched)).toBeCloseTo(SNEAK_SPEED, 3);
    expect(horizontalSpeed(crouched)).toBeLessThan(PLAYER_MOVE_SPEED * 0.5);
  });

  it('allows a jump while sneaking without changing jump velocity', () => {
    const world = wideFlatWorld();
    const standing = new PlayerController({ position: [0.5, 1, 0.5] });
    const crouched = new PlayerController({ position: [0.5, 1, 0.5] });
    crouched.tick(world as unknown as VoxelWorld, input({ sneak: true }), 0.05);
    expect(crouched.sneaking).toBe(true);
    expect(crouched.onGround).toBe(true);
    const standingJump = standing.tick(world as unknown as VoxelWorld, input({ jump: true }), 0.05);
    const crouchedJump = crouched.tick(world as unknown as VoxelWorld, input({ sneak: true, jump: true }), 0.05);
    expect(standingJump.jumped).toBe(true);
    expect(crouchedJump.jumped).toBe(true);
    expect(crouched.sneaking).toBe(true);
    expect(crouched.velocity.y).toBeGreaterThan(0);
    expect(crouched.velocity.y).toBeCloseTo(standing.velocity.y, 6);
  });

  it('normalizes diagonal wish so W+A matches single-axis always-run speed', () => {
    const forward = settle({ forward: 1 });
    const strafe = settle({ right: 1 });
    const diagonal = settle({ forward: 1, right: 1 });
    const back = settle({ forward: -1 });
    expect(horizontalSpeed(forward)).toBeCloseTo(PLAYER_MOVE_SPEED, 3);
    expect(horizontalSpeed(back)).toBeCloseTo(PLAYER_MOVE_SPEED, 3);
    expect(horizontalSpeed(strafe)).toBeCloseTo(PLAYER_MOVE_SPEED, 3);
    expect(horizontalSpeed(diagonal)).toBeCloseTo(PLAYER_MOVE_SPEED, 3);
    expect(horizontalSpeed(diagonal)).toBeCloseTo(horizontalSpeed(forward), 3);
  });
});

describe('PlayerController water speed', () => {
  function horizontalSpeed(player: PlayerController): number {
    return Math.hypot(player.velocity.x, player.velocity.z);
  }

  function fluidColumn(block: BlockId): TestWorld {
    const world = new TestWorld();
    for (let z = -30; z <= 8; z += 1) {
      for (let x = -4; x <= 4; x += 1) {
        world.set(x, 0, z, BlockId.Stone);
        for (let y = 1; y <= 4; y += 1) world.set(x, y, z, block);
      }
    }
    return world;
  }

  function run(world: TestWorld, movement: Partial<MoveInput>, ticks: number, y = 1): PlayerController {
    const player = new PlayerController({ position: [0.5, y, 0.5] });
    for (let tick = 0; tick < ticks; tick += 1) {
      player.tick(world as unknown as VoxelWorld, input(movement), 0.05);
    }
    return player;
  }

  it('settles near 0.8× land speed and leaves land, air, lava, and sneak alone', () => {
    const land = run(flatWorld(), { forward: 1 }, 40);
    const water = run(fluidColumn(BlockId.Water), { forward: 1 }, 40);
    const waterSprint = run(fluidColumn(BlockId.Water), { forward: 1, sprint: true }, 40);
    const waterSneak = run(fluidColumn(BlockId.Water), { forward: 1, sneak: true }, 40);
    const lava = run(fluidColumn(BlockId.Lava), { forward: 1 }, 40);
    const air = run(new TestWorld(), { forward: 1 }, 12, 40);
    const landSpeed = horizontalSpeed(land);
    const waterSpeed = horizontalSpeed(water);

    expect(land.onGround).toBe(true);
    expect(land.inWater).toBe(false);
    expect(landSpeed).toBeCloseTo(PLAYER_MOVE_SPEED, 2);
    expect(water.inWater).toBe(true);
    expect(water.inLava).toBe(false);
    expect(water.sprinting).toBe(false);
    expect(waterSprint.sprinting).toBe(false);
    expect(waterSpeed).toBeCloseTo(WATER_MOVE_SPEED, 2);
    expect(waterSpeed / landSpeed).toBeGreaterThan(0.75);
    expect(waterSpeed / landSpeed).toBeLessThan(0.85);
    expect(horizontalSpeed(waterSprint)).toBeCloseTo(waterSpeed, 2);
    expect(horizontalSpeed(waterSneak)).toBeCloseTo(waterSpeed, 2);
    expect(lava.inLava).toBe(true);
    expect(horizontalSpeed(lava)).toBeLessThan(1.2);
    expect(horizontalSpeed(lava)).toBeGreaterThan(0.05);
    expect(air.inWater).toBe(false);
    expect(air.onGround).toBe(false);
    expect(horizontalSpeed(air)).toBeGreaterThan(WATER_MOVE_SPEED);
  });

  it('climbs faster while jump is held and leaves lava, sink, and horizontal swim alone', () => {
    const water = run(fluidColumn(BlockId.Water), { jump: true }, 30, 1.2);
    const sink = run(fluidColumn(BlockId.Water), {}, 12, 3);
    const lava = run(fluidColumn(BlockId.Lava), { jump: true }, 80, 1.2);
    const passive = run(fluidColumn(BlockId.Water), {}, 20, 3);
    expect(water.inWater).toBe(true);
    expect(water.velocity.y).toBeGreaterThan(1.25);
    expect(water.velocity.y).toBeLessThan(1.4);
    expect(water.position.y).toBeGreaterThan(1.2 + 1.5);
    expect(sink.velocity.y).toBeLessThan(0);
    expect(passive.velocity.y).toBeLessThan(-0.5);
    expect(lava.inLava).toBe(true);
    expect(lava.velocity.y).toBeLessThan(0.3);
    expect(lava.velocity.y).toBeGreaterThan(0);
    expect(horizontalSpeed(water)).toBeLessThan(0.2);
  });
});
