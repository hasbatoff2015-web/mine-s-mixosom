import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { PlayerArrowManager } from '../src/combat/PlayerArrowManager';
import { MobManager } from '../src/entities/MobManager';
import { ThreeEntityHost } from '../src/entities/ThreeEntityHost';
import { MOB_DEFINITIONS } from '../src/entities/mobDefinitions';
import { forwardStepVerdict } from '../src/entities/mobRoute';
import { moveVoxelBody } from '../src/entities/voxelPhysics';
import { Vec3 } from '../src/math/vec3';
import { VoxelWorld } from '../src/world/World';

function lane() {
  const world = new VoxelWorld('crystal-detonator');
  for (let z = 0; z < 9; z++) {
    world.setBlock(2, 71, z, BlockId.Stone);
    world.setBlock(2, 72, z, BlockId.Air);
    world.setBlock(2, 73, z, BlockId.Air);
  }
  return world;
}

describe('crystal detonator', () => {
  it.each(['creeper', 'pet_creeper'] as const)('keeps %s grounded at rest and alternates the feet', (kind) => {
    const host = new ThreeEntityHost(new THREE.Scene());
    const mob = host.createMob(kind);
    const { width, height } = MOB_DEFINITIONS[kind];
    const pose = (visualAge: number, locomotionSpeed = 0, walkPhase = 0) => host.syncMob({
      ...mob, kind, width, height, visualAge, walkPhase, locomotionSpeed,
      x: 0, y: 0, z: 0, yaw: 0, state: 'wander', stateSeconds: visualAge,
      deathSeconds: 0, fuseSeconds: kind === 'pet_creeper' ? 1.49 : 0, onFire: false, hurtFlashSeconds: 0,
    });
    pose(0);
    expect([...mob.model.parts.keys()]).toEqual(['head', 'leg1', 'leg2']);
    const bounds = new THREE.Box3().setFromObject(mob.visual as THREE.Object3D);
    expect(bounds.max.y).toBeCloseTo(height);
    expect(bounds.max.x - bounds.min.x).toBeCloseTo(width);
    const [a, b] = mob.model.legs as THREE.Object3D[];
    pose(0.5);
    expect(mob.model.head!.rotation.z).not.toBe(0);
    for (const leg of [a!, b!]) {
      leg.updateWorldMatrix(true, true);
      expect(new THREE.Box3().setFromObject(leg).min.y).toBeCloseTo(0);
    }
    pose(1, 2, 0);
    expect(a!.position.y).toBeGreaterThan(b!.position.y);
    pose(1.2, 2, Math.PI / 2);
    expect(a!.position.y).toBeLessThan(b!.position.y);
    host.disposeVisual(mob.visual, { materials: true });
    host.dispose();
  });

  it.each(['arrow', 'melee'])('%s hits the cube and misses above the new top', (attack) => {
    const world = lane();
    const scene = new THREE.Scene();
    const mobs = new MobManager(scene, world, { automaticSpawning: false });
    const mob = mobs.spawn('creeper', new Vec3(2.5, 72, 3.5), { force: true })!;
    const arrows = new PlayerArrowManager(scene, world, mobs);
    const strike = (y: number) => {
      const from = new Vec3(2.5, 72 + y, 1);
      const dir = new Vec3(0, 0, 1);
      if (attack === 'melee') mobs.attackTarget(from, dir, 4, 3);
      else {
        arrows.spawn(from, dir, 3, 4, false, false, undefined, 'player', 0);
        arrows.tick(0.05);
      }
    };
    strike(0.91);
    expect(mob.health).toBe(20);
    strike(0.6);
    expect(mob.health).toBeLessThan(20);
    arrows.dispose();
    mobs.dispose();
  });

  it('routes through a one-block gap and stops at a wall', () => {
    const world = lane();
    world.setBlock(2, 73, 3, BlockId.Stone);
    world.setBlock(2, 72, 4, BlockId.Stone);
    world.setBlock(2, 73, 4, BlockId.Stone);
    const pos = new Vec3(2.5, 72, 2.5);
    const shape = MOB_DEFINITIONS.creeper;
    expect(forwardStepVerdict(world, pos, shape, 0, 1)).toBe('clear');
    const velocity = new Vec3(0, 0, 2);
    for (let i = 0; i < 10; i++) moveVoxelBody(world, pos, velocity, 0.05, shape);
    expect(pos.z).toBeCloseTo(3.5);
    expect(forwardStepVerdict(world, pos, shape, 0, 1)).toBe('blocked');
    for (let i = 0; i < 4; i++) moveVoxelBody(world, pos, velocity, 0.05, shape);
    expect(pos.z).toBeCloseTo(4 - shape.width / 2);
  });

  it('sees a player, winds down on retreat and detonates after 30 uninterrupted ticks', () => {
    const mobs = new MobManager(new THREE.Scene(), lane(), { automaticSpawning: false });
    const mob = mobs.spawn('creeper', new Vec3(2.5, 72, 2.5), { force: true })!;
    const tick = (z: number) => mobs.update(0.05, { playerPosition: new Vec3(2.5, 72, z) });
    for (let i = 0; i < 8; i++) tick(4);
    expect(mob.fuseSeconds).toBeCloseTo(0.4);
    for (let i = 0; i < 5; i++) tick(8);
    expect(mob.fuseSeconds).toBe(0);
    expect(mob.position.z).toBeGreaterThan(2.5);
    for (let i = 0; i < 29; i++) tick(5);
    expect(mobs.consumeExplosions()).toHaveLength(0);
    tick(5);
    expect(mobs.consumeExplosions()).toMatchObject([{ radius: 3.5, power: 3 }]);
    mobs.dispose();
  });
});
