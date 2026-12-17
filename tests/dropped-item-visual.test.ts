import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DROPPED_ITEM_BOB_AMPLITUDE,
  DROPPED_ITEM_BOB_FREQUENCY,
  DROPPED_ITEM_SPIN_RADIANS_PER_SECOND,
  DroppedItemManager,
} from '../src/entities/DroppedItemManager';
import { createItemStack } from '../src/inventory';
import { VoxelWorld } from '../src/world/World';

describe('dropped item presentation', () => {
  it('spins at 1 rad/s and bobs by 0.1 from age, independent of the frame counter', () => {
    const phase = 0.4;
    const grounded = DroppedItemManager.visualMotion(0, phase, true);
    const later = DroppedItemManager.visualMotion(1, phase, true);
    expect(later.yaw - grounded.yaw).toBeCloseTo(DROPPED_ITEM_SPIN_RADIANS_PER_SECOND, 6);
    expect(DROPPED_ITEM_BOB_AMPLITUDE).toBe(0.1);
    expect(DROPPED_ITEM_BOB_FREQUENCY).toBe(2);
    const low = DroppedItemManager.visualMotion(0, 0, true).bob;
    const high = DroppedItemManager.visualMotion(Math.PI / 4, 0, true).bob;
    expect(low).toBeCloseTo(0.1, 6);
    expect(high).toBeCloseTo(0.2, 6);
    expect(DroppedItemManager.visualMotion(1.2, phase, false).bob).toBe(0);
    expect(DroppedItemManager.visualMotion(3, phase, true).yaw)
      .toBeCloseTo(DroppedItemManager.visualMotion(3, phase, true).yaw, 8);
  });

  it('interpolates age between ticks and advances replica spin from the render clock only', () => {
    const world = new VoxelWorld('item-spin');
    const manager = new DroppedItemManager(new THREE.Scene(), world, { pickupDelaySeconds: 10 });
    const item = manager.spawn(createItemStack('dirt', 1), new THREE.Vector3(0.5, 72, 0.5))!;
    const before = item.position.clone();
    item.onGround = true;
    item.previousAgeSeconds = 0;
    item.ageSeconds = 1;
    manager.interpolateVisuals(0, 0);
    const yawAtPrevious = item.visual!.rotation.y;
    manager.interpolateVisuals(1, 0);
    expect(item.visual!.rotation.y - yawAtPrevious).toBeCloseTo(1, 5);
    expect(item.position.distanceTo(before)).toBe(0);
    expect(item.stack.count).toBe(1);

    const replica = manager.spawn(createItemStack('stone', 4), new THREE.Vector3(3, 72, 0.5), { replica: true })!;
    replica.onGround = true;
    manager.interpolateVisuals(1, 0);
    const replicaYaw = replica.visual!.rotation.y;
    for (let step = 1; step <= 10; step += 1) manager.interpolateVisuals(1, step * 100);
    expect(replica.visual!.rotation.y - replicaYaw).toBeCloseTo(1, 4);
    expect(replica.position.x).toBe(3);
    manager.dispose();
  });
});
