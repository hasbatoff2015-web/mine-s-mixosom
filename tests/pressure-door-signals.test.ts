import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { PLAYER_HEIGHT, PLAYER_SNEAK_HEIGHT, PLAYER_WIDTH } from '../src/core/constants';
import { aabbFromBody } from '../src/combat/fireSources';
import { RedstoneSystem } from '../src/redstone';
import { pressurePlateActivationKeys, type PressureBody } from '../src/redstone/pressurePlates';
import { toggleDoorState } from '../src/gameplay/useInteraction';
import { doorLocalBox } from '../src/world/blockGeometry';
import { VoxelWorld } from '../src/world/World';

function bodyAt(x: number, y: number, z: number, height: number, living = true): PressureBody {
  return { ...aabbFromBody(x, y, z, PLAYER_WIDTH, height), living };
}

function placeDoor(world: VoxelWorld, x: number, y: number, z: number): void {
  world.setBlock(x, y, z, BlockId.OakDoor);
  world.setBlock(x, y + 1, z, BlockId.OakDoor);
  world.setBlockState(x, y, z, { facing: 'north', hinge: 'left', open: false, half: 'lower' });
  world.setBlockState(x, y + 1, z, { facing: 'north', hinge: 'left', open: false, half: 'upper' });
}

function doorOpen(world: VoxelWorld, x: number, y: number, z: number): boolean {
  return world.getBlockState(x, y, z)?.open === true && world.getBlockState(x, y + 1, z)?.open === true;
}

describe('pressure plate activation volume', () => {
  it('does not activate when a sneaking player only overhangs from the block above', () => {
    const world = new VoxelWorld('plate-overhang');
    const plateY = 70;
    world.setBlock(2, plateY, 2, BlockId.OakPressurePlate);
    world.setBlock(1, plateY, 2, BlockId.Stone);
    const standing = bodyAt(1.72, plateY + 1, 2.5, PLAYER_SNEAK_HEIGHT);
    expect(standing.maxX).toBeGreaterThan(2);
    expect(pressurePlateActivationKeys(world, [standing]).size).toBe(0);

    const onPlate = bodyAt(2.5, plateY, 2.5, PLAYER_SNEAK_HEIGHT);
    expect([...pressurePlateActivationKeys(world, [onPlate])]).toEqual(['2,70,2']);

    world.setBlock(2, plateY, 2, BlockId.StonePressurePlate);
    const item = {
      ...aabbFromBody(2.5, plateY, 2.5, 0.28, 0.28),
      living: false,
    };
    expect(pressurePlateActivationKeys(world, [item]).size).toBe(0);
    expect(pressurePlateActivationKeys(world, [onPlate, item]).size).toBe(1);
    world.setBlock(2, plateY, 2, BlockId.OakPressurePlate);
    expect(pressurePlateActivationKeys(world, [item]).size).toBe(1);
    expect(pressurePlateActivationKeys(world, []).size).toBe(0);
  });
});

describe('doors follow redstone power', () => {
  it('opens and closes from a lever, a button and a plate, and keeps both halves together', () => {
    const world = new VoxelWorld('door-signals');
    const y = 70;
    placeDoor(world, 4, y, 4);
    world.setBlock(3, y, 4, BlockId.Lever);
    world.setBlock(5, y + 1, 4, BlockId.StoneButton);
    world.setBlock(4, y, 3, BlockId.OakPressurePlate);
    const redstone = new RedstoneSystem(world);
    redstone.notifyBlockChanged(4, y, 4);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    redstone.setLever(3, y, 4, true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    expect(world.getBlockState(4, y, 4)?.powered).toBe(true);
    expect(world.getBlockState(4, y + 1, 4)?.powered).toBe(true);
    const closedBox = doorLocalBox({ facing: 'north', hinge: 'left', open: false, half: 'lower' });
    const openBox = doorLocalBox(world.getBlockState(4, y, 4));
    expect(openBox.maxZ).not.toBe(closedBox.maxZ);

    redstone.setLever(3, y, 4, false);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    expect(toggleDoorState(world, 4, y, 4)).toBe(true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);

    redstone.pressButton(5, y + 1, 4, 0.2);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    redstone.setLever(3, y, 4, true);
    redstone.flushPropagation();
    redstone.update(0.25);
    redstone.flushPropagation();
    expect(redstone.getSource(5, y + 1, 4)?.active).toBe(false);
    expect(doorOpen(world, 4, y, 4)).toBe(true);

    redstone.setLever(3, y, 4, false);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    redstone.setPressurePlate(4, y, 3, true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    redstone.setPressurePlate(4, y, 3, false);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    world.setBlock(3, y, 4, BlockId.Air);
    redstone.notifyBlockChanged(3, y, 4);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);
    redstone.dispose();
  });

  it('opens from a lever beside the upper half and from adjacent dust', () => {
    const world = new VoxelWorld('door-upper');
    const y = 70;
    placeDoor(world, 4, y, 4);
    world.setBlock(5, y + 1, 4, BlockId.Lever);
    const redstone = new RedstoneSystem(world);
    redstone.setLever(5, y + 1, 4, true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    redstone.setLever(5, y + 1, 4, false);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    world.setBlock(4, y, 5, BlockId.RedstoneWire);
    world.setBlock(4, y, 6, BlockId.RedstoneTorch);
    redstone.notifyBlockChanged(4, y, 6);
    redstone.flushPropagation();
    expect(redstone.getPower(4, y, 5)).toBeGreaterThan(0);
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    redstone.dispose();
  });

  it('opens from a lever or button on the block beside the door, not from a farther block', () => {
    const world = new VoxelWorld('door-support');
    const y = 70;
    placeDoor(world, 4, y, 4);
    world.setBlock(5, y, 4, BlockId.Stone);
    world.setBlock(6, y, 4, BlockId.Lever);
    world.setBlockState(6, y, 4, { attachment: 'wall', facing: 'east' });
    world.setBlock(5, y, 5, BlockId.StoneButton);
    world.setBlockState(5, y, 5, { attachment: 'wall', facing: 'south' });
    const redstone = new RedstoneSystem(world);
    redstone.setLeverOrientation(6, y, 4, 'wall', 'east');
    redstone.setButtonOrientation(5, y, 5, 'wall', 'south');
    redstone.notifyBlockChanged(4, y, 4);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    redstone.setLever(6, y, 4, true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    expect(world.getBlockState(4, y + 1, 4)?.open).toBe(true);

    redstone.setLever(6, y, 4, false);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    redstone.pressButton(5, y, 5, 0.2);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    redstone.setLever(6, y, 4, true);
    redstone.flushPropagation();
    redstone.update(0.25);
    redstone.flushPropagation();
    expect(redstone.getSource(5, y, 5)?.active).toBe(false);
    expect(doorOpen(world, 4, y, 4)).toBe(true);

    redstone.setLever(6, y, 4, false);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    world.setBlock(7, y, 4, BlockId.Stone);
    world.setBlock(8, y, 4, BlockId.Lever);
    world.setBlockState(8, y, 4, { attachment: 'wall', facing: 'east' });
    redstone.setLeverOrientation(8, y, 4, 'wall', 'east');
    redstone.setLever(8, y, 4, true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(false);

    world.setBlock(5, y + 1, 4, BlockId.Lever);
    world.setBlockState(5, y + 1, 4, { attachment: 'floor', facing: 'north' });
    redstone.setLever(5, y + 1, 4, true);
    redstone.flushPropagation();
    expect(doorOpen(world, 4, y, 4)).toBe(true);
    redstone.dispose();
  });
});
