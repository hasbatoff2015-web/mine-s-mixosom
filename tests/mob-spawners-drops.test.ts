import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { HeadlessEntityHost, MOB_DEATH_ANIMATION_SECONDS, MobManager } from '../src/entities';
import { SPAWNER_MOB_KINDS } from '../src/spawners';
import { VoxelWorld } from '../src/world/World';

function sequence(values: number[]): () => number {
  let index = 0;
  return () => values[index++] ?? 0.5;
}

function arena(random: () => number): { world: VoxelWorld; mobs: MobManager } {
  const world = new VoxelWorld('spawner-drops');
  world.getChunk(0, 0);
  for (let x = 2; x <= 10; x += 1) {
    for (let z = 2; z <= 10; z += 1) world.setBlock(x, 40, z, BlockId.GrassBlock);
  }
  const mobs = new MobManager(new HeadlessEntityHost(), world, {
    automaticSpawning: false,
    random,
  });
  return { world, mobs };
}

function finishDeath(mobs: MobManager): void {
  const ticks = Math.ceil(MOB_DEATH_ANIMATION_SECONDS / 0.05) + 2;
  for (let i = 0; i < ticks; i += 1) mobs.update(0.05);
}

describe('mob spawner drops', () => {
  it('drops one matching spawner when the chance roll is below 0.001', () => {
    const { mobs } = arena(sequence([
      0.5, 0.5, 0.5,
      0.0005, 0,
      0.1, 0.2, 0.3, 0.4,
    ]));
    const mob = mobs.spawn('zombie', { x: 4.5, y: 41, z: 4.5 }, { force: true })!;
    expect(mobs.damage(mob, 40)).toBe(true);
    finishDeath(mobs);
    const drops = mobs.consumeDrops();
    expect(drops.filter((drop) => drop.stack.itemId === 'zombie_spawner')).toEqual([
      expect.objectContaining({ stack: expect.objectContaining({ itemId: 'zombie_spawner', count: 1 }) }),
    ]);
    expect(mobs.consumeDrops()).toHaveLength(0);
    mobs.dispose();
  });

  it('does not drop a spawner when the chance roll is above 0.001', () => {
    const { mobs } = arena(sequence([0.5, 0.5, 0.5, 0.0011]));
    const mob = mobs.spawn('zombie', { x: 4.5, y: 41, z: 4.5 }, { force: true })!;
    mobs.damage(mob, 40);
    finishDeath(mobs);
    expect(mobs.consumeDrops().some((drop) => drop.stack.itemId === 'zombie_spawner')).toBe(false);
    mobs.dispose();
  });

  it('rolls the spawner chance once per death and never again after the corpse is gone', () => {
    let rolls = 0;
    const random = () => {
      rolls += 1;
      return 0.5;
    };
    const { mobs } = arena(random);
    const mob = mobs.spawn('zombie', { x: 4.5, y: 41, z: 4.5 }, { force: true })!;
    mobs.damage(mob, 40);
    finishDeath(mobs);
    const afterDeath = rolls;
    finishDeath(mobs);
    expect(rolls).toBe(afterDeath);
    expect(mobs.count).toBe(0);
    mobs.dispose();
  });

  it('maps each ordinary kind to its own spawner item', () => {
    for (const kind of SPAWNER_MOB_KINDS) {
      const { mobs } = arena(() => 0);
      const mob = mobs.spawn(kind, { x: 4.5, y: 41, z: 4.5 }, { force: true })!;
      mobs.damage(mob, 40);
      finishDeath(mobs);
      const spawners = mobs.consumeDrops().filter((drop) => drop.stack.itemId.endsWith('_spawner'));
      expect(spawners, kind).toHaveLength(1);
      expect(spawners[0]?.stack.itemId).toBe(`${kind}_spawner`);
      expect(spawners[0]?.stack.count).toBe(1);
      mobs.dispose();
    }
  });

  it('keeps ordinary cow loot and does not drop on despawn or explicit remove', () => {
    const { mobs } = arena(() => 0);
    const cow = mobs.spawn('cow', { x: 4.5, y: 41, z: 4.5 }, { force: true })!;
    mobs.damage(cow, 40);
    finishDeath(mobs);
    const drops = mobs.consumeDrops();
    expect(drops.some((drop) => drop.stack.itemId === 'beef')).toBe(true);
    expect(drops.some((drop) => drop.stack.itemId === 'cow_spawner')).toBe(true);

    const zombie = mobs.spawn('zombie', { x: 5.5, y: 41, z: 5.5 }, { force: true })!;
    expect(mobs.remove(zombie.id)).toBe(true);
    expect(mobs.consumeDrops()).toHaveLength(0);
    mobs.dispose();
  });
});
