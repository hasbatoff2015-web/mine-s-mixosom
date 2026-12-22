import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MOB_DEFINITIONS } from '../src/entities/mobDefinitions';
import { raycastMobTarget } from '../src/entities/mobTargetBounds';
import type { MobVisualState } from '../src/entities/EntityHost';
import {
  SKELETON_BOW_HAND_Y,
  SKELETON_BOW_SCALE,
  createThreeEntityHost,
} from '../src/entities/ThreeEntityHost';

function visualState(
  created: ReturnType<ReturnType<typeof createThreeEntityHost>['createMob']>,
  state: 'idle' | 'attack',
): MobVisualState {
  return {
    kind: 'skeleton', model: created!.model, visual: created!.visual,
    x: 2, y: 40, z: 3, yaw: 0.4, walkPhase: 0.7, visualAge: 1,
    locomotionSpeed: 1, state, stateSeconds: 0.1, deathSeconds: 0,
    fuseSeconds: 0, onFire: false, width: 0.6, height: 1.8, hurtFlashSeconds: 0,
  };
}

describe('skeleton ranged presentation', () => {
  it('creates one ItemVisualFactory bow on a right-arm hand anchor for the visual lifetime', () => {
    const scene = new THREE.Scene();
    const host = createThreeEntityHost(scene);
    const created = host.createMob('skeleton');
    const arm = created.model.arms[0] as THREE.Object3D;
    const anchor = created.model.heldItemAnchor as THREE.Object3D;
    const bow = created.model.heldItem as THREE.Object3D;
    expect(anchor.name).toBe('mob:skeleton:bow-anchor');
    expect(anchor.parent).toBe(created.model.parts.get('rightForearm'));
    expect(anchor.parent?.parent).toBe(arm);
    expect(anchor.position.y).toBe(SKELETON_BOW_HAND_Y);
    expect(bow.name).toBe('mob:skeleton:held-bow');
    expect(bow.userData.itemId).toBe('bow');
    expect(bow.parent).toBe(anchor);
    expect(bow.scale.x).toBe(SKELETON_BOW_SCALE);
    host.syncMob(visualState(created, 'idle'));
    host.syncMob(visualState(created, 'attack'));
    expect(created.visual.getObjectByName('mob:skeleton:held-bow')).toBe(bow);
    expect((created.visual.getObjectByName('mob:skeleton:bow-anchor') as THREE.Object3D).children).toHaveLength(1);
    host.disposeVisual(created.visual, { materials: true });
    host.dispose();
  });

  it('keeps the hand on the grip through the stride and release', () => {
    const host = createThreeEntityHost(new THREE.Scene());
    const created = host.createMob('skeleton');
    const anchor = created.model.heldItemAnchor as THREE.Object3D;
    const bow = created.model.heldItem as THREE.Object3D;
    const scarf = created.model.parts.get('scarf')!;
    const start = scarf.rotation.x;
    for (const state of ['idle', 'attack'] as const) {
      host.syncMob(visualState(created, state));
      const grip = bow.localToWorld(new THREE.Vector3(-0.25, 0, 0));
      expect(grip.distanceTo(anchor.getWorldPosition(new THREE.Vector3()))).toBeLessThan(1e-6);
      if (state === 'attack') {
        expect(bow.localToWorld(new THREE.Vector3(-0.25, 1, 0)).sub(grip).y).toBeCloseTo(SKELETON_BOW_SCALE);
      }
    }
    expect(scarf.rotation.x).not.toBe(start);
    host.dispose();
  });

  it.each(['skeleton', 'nether_skeleton'] as const)('keeps %s grounded with unchanged targeting and moving arms', (kind) => {
    const host = createThreeEntityHost(new THREE.Scene());
    const created = host.createMob(kind);
    const { width, height, eyeHeight } = MOB_DEFINITIONS[kind];
    expect([width, height, eyeHeight]).toEqual([0.6, 1.8, 1.62]);
    const state = { ...visualState(created, 'idle'), kind, x: 0, y: 0, z: 0, yaw: 0 };
    const root = created.visual as THREE.Object3D;
    for (const walkPhase of [0, 1, 2, 3, 4, 5]) {
      host.syncMob({ ...state, walkPhase, locomotionSpeed: 2.35 });
      root.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(root, true);
      expect(bounds.min.y).toBeCloseTo(0, 4);
      expect(Math.abs((created.model.head as THREE.Object3D).getWorldPosition(new THREE.Vector3()).y - eyeHeight)).toBeLessThan(0.06);
    }
    const ray = (y: number) => raycastMobTarget({ x: 0, y, z: -2 }, { x: 0, y: 0, z: 1 }, state, kind);
    expect(ray(eyeHeight)).toBeDefined();
    expect(ray(height + 0.01)).toBeUndefined();
    const arm = created.model.arms[0]!;
    host.syncMob({ ...state, state: 'attack', stateSeconds: 0 });
    const release = arm.rotation.x;
    host.syncMob({ ...state, state: 'attack', stateSeconds: 0.45 });
    expect(arm.rotation.x).not.toBeCloseTo(release);
    if (kind === 'nether_skeleton') expect(created.model.heldItem).toBeUndefined();
    host.dispose();
  });
});
