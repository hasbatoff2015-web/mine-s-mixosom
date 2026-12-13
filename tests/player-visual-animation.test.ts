import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/constants';
import { LocalPlayerRenderState } from '../src/core/localPlayerRenderState';
import { DEFAULT_PLAYER_APPEARANCE } from '../src/player/appearance/PlayerAppearance';
import { applyMobHurtTint } from '../src/entities/MobManager';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import { MinecraftSkinRegistry } from '../src/rendering/player/MinecraftSkin';
import { PlayerSkinGeometryCache } from '../src/rendering/player/PlayerSkinGeometry';
import { PlayerVisual, UPPER_BODY_PIVOT_Y } from '../src/rendering/player/PlayerVisual';
import { defaultThirdPersonHeldItemTransformForItem } from '../src/rendering/player/thirdPersonHeldItem';
import { PlayerVisualAnimator } from '../src/rendering/player/PlayerVisualAnimator';
import {
  applySeatVisualRoot,
  MINECART_RIDER_GAMEPLAY_Y,
  MINECART_SEAT_BACK_OFFSET,
  MINECART_SEAT_VISUAL,
  PLAYER_SEAT_HIP_HEIGHT,
  seatedLocalPlayerVisualOrigin,
  seatVisualOffset,
} from '../src/rendering/player/seatVisual';
import { MINECART_FLOOR_TOP } from '../src/rendering/minecartGeometry';
import {
  FIRST_PERSON_SPRITE_POSE,
  classifyThirdPersonItemPose,
  itemRenderProfile,
  thirdPersonItemPose,
} from '../src/items';
import { bedRestPosition } from '../src/world/bed';

const idle = {
  viewYaw: 0,
  viewPitch: 0,
  movementSpeed: 0,
  onGround: true,
  sneaking: false,
  sprinting: false,
  verticalVelocity: 0,
  mining: false,
  bowCharge: 0,
  swordBlocking: false,
  foodUseProgress: 0,
};

describe('player visual animator', () => {
  it.each([-1, 1])('turns the torso toward strafe %i while keeping the head on target', (side) => {
    for (const viewYaw of [0, Math.PI / 2, -Math.PI * 0.9]) {
      const animator = new PlayerVisualAnimator();
      const direction = new THREE.Vector3(Math.cos(viewYaw), 0, -Math.sin(viewYaw)).multiplyScalar(side);
      const pose = animator.advance(0.1, {
        ...idle, viewYaw, velocityX: direction.x * 4, velocityZ: direction.z * 4, movementSpeed: 4,
      });
      const front = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.bodyYaw);
      expect(front.dot(direction)).toBeGreaterThan(0);
      expect(pose.bodyYaw + pose.headYaw).toBeCloseTo(viewYaw);
    }
  });

  it('keeps head turn bounded and lets the body follow large look changes', () => {
    const animator = new PlayerVisualAnimator();
    animator.advance(0, idle);
    let pose = animator.advance(1 / 60, { ...idle, viewYaw: Math.PI });
    expect(Math.abs(pose.headYaw)).toBeLessThanOrEqual(72 * Math.PI / 180 + 1e-8);
    for (let frame = 0; frame < 90; frame += 1) pose = animator.advance(1 / 60, { ...idle, viewYaw: Math.PI });
    expect(Math.abs(pose.bodyYaw)).toBeGreaterThan(1);
  });

  it('swings opposite arms and legs while walking and leans on sneak from the hip', () => {
    const animator = new PlayerVisualAnimator();
    let pose = animator.advance(1 / 60, { ...idle, movementSpeed: 4 });
    for (let frame = 0; frame < 12; frame += 1) pose = animator.advance(1 / 60, { ...idle, movementSpeed: 4 });
    expect(Math.sign(pose.rightArmX)).toBe(-Math.sign(pose.rightLegX));
    expect(Math.sign(pose.leftArmX)).toBe(-Math.sign(pose.leftLegX));
    const sneak = animator.advance(1 / 60, { ...idle, sneaking: true });
    expect(sneak.bodyPitch).toBeLessThan(0);
    expect(sneak.bodyYOffset).toBe(0);
    expect(sneak.bodyZOffset).toBe(0);
  });

  it('sits with a 90° hip, straight horizontal legs, and an upright torso', () => {
    const animator = new PlayerVisualAnimator();
    const seated = animator.advance(1 / 60, { ...idle, seated: true, movementSpeed: 3 });
    const limbTip = (rotationX: number): THREE.Vector3 => (
      new THREE.Vector3(0, -1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), rotationX)
    );
    const tip = limbTip(seated.rightLegX);
    expect(seated.rightLegX).toBeCloseTo(Math.PI / 2);
    expect(seated.leftLegX).toBeCloseTo(Math.PI / 2);
    expect(seated.bodyPitch).toBe(0);
    expect(seated.bodyYOffset).toBe(0);
    expect(Math.abs(seated.rightArmX)).toBeLessThan(0.05);
    expect(Math.abs(seated.leftArmX)).toBeLessThan(0.05);
    expect(tip.z).toBeLessThan(0);
    expect(tip.y).toBeCloseTo(0);
    expect(limbTip(seated.leftLegX).z).toBeLessThan(0);
    expect(seated.rightLegX).toBeCloseTo(seated.leftLegX);
    const stillSeated = animator.advance(1 / 60, { ...idle, seated: true, movementSpeed: 3 });
    expect(stillSeated.rightLegX).toBeCloseTo(Math.PI / 2);
    const standing = new PlayerVisualAnimator().advance(1 / 60, idle);
    expect(standing.bodyYOffset).toBe(0);
    expect(standing.rightLegX).toBeCloseTo(0);
    expect(standing.bodyPitch).toBe(0);
  });

  it('offsets a seated visual root backward relative to yaw by the seat-back distance', () => {
    expect(PLAYER_SEAT_HIP_HEIGHT).toBeCloseTo(UPPER_BODY_PIVOT_Y);
    const north = seatVisualOffset(0, MINECART_SEAT_VISUAL);
    expect(north.x).toBeCloseTo(0);
    expect(north.z).toBeCloseTo(MINECART_SEAT_BACK_OFFSET);
    expect(Math.hypot(north.x, north.z)).toBeCloseTo(MINECART_SEAT_BACK_OFFSET);
    expect(north.y).toBeCloseTo(MINECART_FLOOR_TOP - MINECART_RIDER_GAMEPLAY_Y - PLAYER_SEAT_HIP_HEIGHT);
    const east = seatVisualOffset(Math.PI / 2, MINECART_SEAT_VISUAL);
    expect(east.x).toBeCloseTo(MINECART_SEAT_BACK_OFFSET);
    expect(east.z).toBeCloseTo(0);
    const root = { position: new THREE.Vector3() };
    applySeatVisualRoot(root, { x: 10, y: 40.2, z: 8 }, 0, true);
    expect(root.position.x).toBeCloseTo(10);
    expect(root.position.z).toBeCloseTo(8 + MINECART_SEAT_BACK_OFFSET);
    applySeatVisualRoot(root, { x: 10, y: 40.2, z: 8 }, 0, false);
    expect(root.position.toArray()).toEqual([10, 40.2, 8]);
  });

  it('anchors a local seated rider to the render-sampled ride pose, not the current cart tick', () => {
    const previousCart = { x: 8.5, y: 40, z: 10.0 };
    const currentCart = { x: 8.5, y: 40, z: 10.3 };
    const render = new LocalPlayerRenderState();
    render.reset({
      x: previousCart.x,
      y: previousCart.y + MINECART_RIDER_GAMEPLAY_Y,
      z: previousCart.z,
    });
    render.pushAfterTick({
      x: currentCart.x,
      y: currentCart.y + MINECART_RIDER_GAMEPLAY_Y,
      z: currentCart.z,
      vx: 0,
      vy: 0,
      vz: 6,
    });
    const sampled = render.sample(FIXED_DT * 0.5);
    expect(sampled.alpha).toBeCloseTo(0.5);
    expect(sampled.z).toBeCloseTo(10.15);
    expect(sampled.y).toBeCloseTo(40 + MINECART_RIDER_GAMEPLAY_Y);
    const origin = seatedLocalPlayerVisualOrigin(sampled);
    expect(origin.z).toBeCloseTo(10.15);
    expect(origin.z).not.toBeCloseTo(currentCart.z);
    expect(origin.y).toBeCloseTo(sampled.y);
    const root = { position: new THREE.Vector3() };
    applySeatVisualRoot(root, origin, 0, true);
    expect(root.position.z).toBeCloseTo(10.15 + MINECART_SEAT_BACK_OFFSET);
    expect(root.position.z).not.toBeCloseTo(currentCart.z + MINECART_SEAT_BACK_OFFSET);
  });

  it('overlays attack, bow, sword block and food poses without touching simulation state', () => {
    const animator = new PlayerVisualAnimator();
    animator.advance(0, idle);
    animator.triggerSwing();
    const attack = animator.advance(0.12, idle);
    const handDirection = (pose: typeof attack) => new THREE.Vector3(0, -1, 0)
      .applyEuler(new THREE.Euler(pose.rightArmX, pose.rightArmY, pose.rightArmZ, 'YXZ'));
    expect(handDirection(attack).x).toBeLessThan(0);
    expect(attack.swingProgress).toBeLessThan(1);
    expect(attack.rightArmX).toBeGreaterThan(0.5);
    const raising = animator.advance(0.05, { ...idle, swordBlocking: true });
    expect(raising.blockingProgress).toBeCloseTo(0.5);
    expect(raising.rightArmY).toBeLessThan(0.62);
    expect(raising.rightArmY).toBeGreaterThan(0);
    const block = animator.advance(0.1, { ...idle, swordBlocking: true });
    expect(handDirection(block).x).toBeLessThan(0);
    expect(block.blockingProgress).toBe(1);
    expect(block.rightArmY).toBeCloseTo(0.62);
    animator.advance(0.1, idle);
    const eat = animator.advance(1 / 60, { ...idle, foodUseProgress: 0.5 });
    expect(handDirection(eat).x).toBeLessThan(0);
    expect(eat.rightArmX).toBeGreaterThan(1);
    const bow = animator.advance(1 / 60, { ...idle, bowCharge: 0.8, viewPitch: 0.2 });
    expect(bow.rightArmX).toBeCloseTo(Math.PI / 2 + 0.2);
    expect(bow.leftArmX).toBeCloseTo(bow.rightArmX);
    expect(handDirection(bow).x).toBeLessThan(0);
    const support = new THREE.Vector3(0, -1, 0)
      .applyEuler(new THREE.Euler(bow.leftArmX, bow.leftArmY, bow.leftArmZ, 'YXZ'));
    expect(support.x).toBeGreaterThan(0);
  });

  it('moves both bow arms monotonically with positive-up pitch, including sneaking parent pitch', () => {
    for (const sneaking of [false, true]) {
      const down = new PlayerVisualAnimator().advance(0, { ...idle, bowCharge: 0.8, viewPitch: -0.6, sneaking });
      const level = new PlayerVisualAnimator().advance(0, { ...idle, bowCharge: 0.8, viewPitch: 0, sneaking });
      const up = new PlayerVisualAnimator().advance(0, { ...idle, bowCharge: 0.8, viewPitch: 0.6, sneaking });
      expect(down.rightArmX).toBeLessThan(level.rightArmX);
      expect(level.rightArmX).toBeLessThan(up.rightArmX);
      expect(down.leftArmX).toBeCloseTo(down.rightArmX);
      expect(up.leftArmX).toBeCloseTo(up.rightArmX);
      expect(down.bodyPitch + down.rightArmX).toBeCloseTo(Math.PI / 2 - 0.6, 6);
      expect(up.bodyPitch + up.rightArmX).toBeCloseTo(Math.PI / 2 + 0.6, 6);
    }
  });
});

describe('third-person held item grip profiles', () => {
  it('classifies sword/tool/bow/generic/block without changing first-person constants', () => {
    expect(classifyThirdPersonItemPose('diamond_sword')).toBe('sword');
    expect(classifyThirdPersonItemPose('iron_pickaxe')).toBe('tool');
    expect(classifyThirdPersonItemPose('bow')).toBe('bow');
    expect(classifyThirdPersonItemPose('apple')).toBe('generic');
    expect(classifyThirdPersonItemPose('stone')).toBe('block');
    expect(FIRST_PERSON_SPRITE_POSE).toEqual({
      position: [0.67, -0.29, -0.70], rotationDeg: [1, -90, 34], scale: 0.60,
    });
    expect(itemRenderProfile('diamond_sword').transforms.firstPersonRightHand.position)
      .toEqual(FIRST_PERSON_SPRITE_POSE.position);
  });

  it('keeps representative items raised at the wrist with bounded category-specific transforms', () => {
    const categories = ['diamond_sword', 'iron_pickaxe', 'bow', 'apple', 'stone'] as const;
    const rotations = new Set<number>();
    for (const itemId of categories) {
      const pose = thirdPersonItemPose(itemId);
      expect(pose.position[1], itemId).toBeGreaterThan(0);
      expect(Math.hypot(...pose.position), itemId).toBeLessThan(0.25);
      expect(Math.max(...pose.scale), itemId).toBeLessThanOrEqual(0.54);
      rotations.add(pose.rotation[2]);
    }
    expect(rotations.size).toBe(categories.length);
  });

  it('applies every category profile to the actual model parented at the right wrist', () => {
    const skins = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);

    for (const itemId of ['diamond_sword', 'iron_pickaxe', 'bow', 'apple', 'stone']) {
      visual.setHeldItem(itemId);
      const model = visual.rig.heldItem.children[0] as THREE.Group;
      const pose = defaultThirdPersonHeldItemTransformForItem(itemId);
      expect(model.parent, itemId).toBe(visual.rig.heldItem);
      expect(model.position.toArray(), itemId).toEqual([pose.position.x, pose.position.y, pose.position.z]);
      expect(model.rotation.toArray().slice(0, 3), itemId).toEqual([pose.rotation.x, pose.rotation.y, pose.rotation.z]);
      expect(model.scale.toArray(), itemId).toEqual([pose.scale.x, pose.scale.y, pose.scale.z]);
    }

    visual.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });
});

const visualFrame = {
  ...idle,
  invisible: false,
  hurtFlash: 0,
};

describe('player visual rig hierarchy', () => {
  it.each([
    ['north', 0, -1], ['south', 0, 1], ['east', 1, 0], ['west', -1, 0],
  ] as const)('lies face-up toward bed %s with torso on the mattress and fully stands after exit', (facing, dx, dz) => {
    const skins = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const rest = { x: 5, y: 70, z: 5, facing };
    visual.root.position.fromArray(bedRestPosition(rest));
    visual.update(1 / 60, { ...visualFrame, bedRest: rest,
      movementSpeed: 4, mining: true, bowCharge: 1 });
    visual.root.updateMatrixWorld(true);
    const head = visual.rig.head.getWorldPosition(new THREE.Vector3());
    const foot = visual.rig.rightLeg.getWorldPosition(new THREE.Vector3());
    expect((head.x - foot.x) * dx + (head.z - foot.z) * dz).toBeGreaterThan(0.4);
    expect(Math.abs(head.y - foot.y)).toBeLessThan(0.1);
    const restRoot = visual.root.getObjectByName('player-visual:rest-pose')!;
    const restRotation = restRoot.getWorldQuaternion(new THREE.Quaternion());
    const worldFront = new THREE.Vector3(0, 0, -1).applyQuaternion(restRotation);
    const worldBack = new THREE.Vector3(0, 0, 1).applyQuaternion(restRotation);
    expect(worldFront.y).toBeGreaterThan(0.99);
    expect(worldBack.y).toBeLessThan(-0.99);
    const mattressTop = rest.y + 9 / 16;
    // Include the rendered base cuboids, not invisible armor meshes under the pivots.
    const torsoBottom = new THREE.Box3().setFromObject(visual.rig.body.getObjectByName('player:body:base')!).min.y;
    const headBottom = new THREE.Box3().setFromObject(visual.rig.head.getObjectByName('player:head:base')!).min.y;
    expect(torsoBottom - mattressTop).toBeGreaterThanOrEqual(-0.02);
    expect(torsoBottom - mattressTop).toBeLessThan(0.035);
    expect(headBottom - mattressTop).toBeGreaterThan(-0.15);
    expect(headBottom - mattressTop).toBeLessThan(0);
    visual.update(1 / 60, visualFrame);
    visual.root.updateMatrixWorld(true);
    expect(restRoot.rotation.x).toBe(0);
    expect(restRoot.rotation.y).toBe(0);
    expect(restRoot.position.toArray()).toEqual([0, 0, 0]);
    expect(visual.rig.head.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(
      visual.rig.rightLeg.getWorldPosition(new THREE.Vector3()).y,
    );
    visual.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });
  it.each(['classic', 'slim'] as const)('keeps %s armor and both held items attached through rest and exit', (model) => {
    const skins = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, { ...DEFAULT_PLAYER_APPEARANCE, model });
    visual.setArmor({ head: 'iron_helmet', chest: 'iron_chestplate', legs: 'iron_leggings', feet: 'iron_boots' });
    visual.setHeldItem('apple');
    visual.setOffhandItem('totem_of_undying');
    visual.update(1 / 60, { ...visualFrame, bedRest: { x: 5, y: 70, z: 5, facing: 'east' } });
    visual.root.updateMatrixWorld(true);
    const restRoot = visual.root.getObjectByName('player-visual:rest-pose')!;
    expect(new THREE.Vector3(0, 0, -1).applyQuaternion(restRoot.getWorldQuaternion(new THREE.Quaternion())).y)
      .toBeGreaterThan(0.99);
    expect(visual.armor.meshes('chest').length).toBeGreaterThan(0);
    expect(visual.rig.heldItem.visible).toBe(true);
    expect(visual.rig.offhandItem.visible).toBe(true);
    visual.update(1 / 60, visualFrame);
    expect(restRoot.position.toArray()).toEqual([0, 0, 0]);
    expect(restRoot.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
    expect(visual.rig.heldItem.visible).toBe(true);
    expect(visual.rig.offhandItem.visible).toBe(true);
    visual.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });
  it('parents head, arms and held item to upper body and crouches over the legs', () => {
    const skins = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    expect(visual.rig.head.parent).toBe(visual.rig.upperBody);
    expect(visual.rig.body.parent).toBe(visual.rig.upperBody);
    expect(visual.rig.rightArm.parent).toBe(visual.rig.upperBody);
    expect(visual.rig.leftArm.parent).toBe(visual.rig.upperBody);
    expect(visual.rig.heldItem.parent).toBe(visual.rig.rightArm);
    expect(visual.rig.rightLeg.parent).toBe(visual.rig.upperBody.parent);
    expect(visual.rig.leftLeg.parent).toBe(visual.rig.upperBody.parent);

    visual.update(1 / 60, visualFrame);
    visual.root.updateMatrixWorld(true);
    const standHead = new THREE.Vector3();
    const standArm = new THREE.Vector3();
    const standHip = new THREE.Vector3();
    const standFoot = new THREE.Vector3();
    visual.rig.head.getWorldPosition(standHead);
    visual.rig.rightArm.getWorldPosition(standArm);
    visual.rig.upperBody.getWorldPosition(standHip);
    visual.rig.rightLeg.getWorldPosition(standFoot);

    for (let frame = 0; frame < 8; frame += 1) visual.update(1 / 60, { ...visualFrame, sneaking: true });
    visual.root.updateMatrixWorld(true);
    expect(visual.rig.upperBody.rotation.x).toBeLessThan(0);
    expect(visual.rig.upperBody.position.x).toBe(0);
    expect(visual.rig.upperBody.position.z).toBe(0);
    expect(visual.rig.upperBody.position.y).toBeCloseTo(UPPER_BODY_PIVOT_Y);
    const sneakHead = new THREE.Vector3();
    const sneakArm = new THREE.Vector3();
    const sneakHip = new THREE.Vector3();
    const sneakFoot = new THREE.Vector3();
    visual.rig.head.getWorldPosition(sneakHead);
    visual.rig.rightArm.getWorldPosition(sneakArm);
    visual.rig.upperBody.getWorldPosition(sneakHip);
    visual.rig.rightLeg.getWorldPosition(sneakFoot);
    expect(sneakHead.y).toBeLessThan(standHead.y - 0.02);
    expect(sneakArm.y).toBeLessThan(standArm.y - 0.02);
    expect(sneakHip.x).toBeCloseTo(standHip.x, 5);
    expect(sneakHip.z).toBeCloseTo(standHip.z, 5);
    expect(sneakFoot.x).toBeCloseTo(standFoot.x, 5);
    expect(sneakFoot.z).toBeCloseTo(standFoot.z, 5);
    expect(visual.root.getObjectByName('player-armor:head:head')).toBeFalsy();
    expect(visual.root.getObjectByName('player-armor:chest:body')).toBeFalsy();

    visual.setHeldItem('apple');
    visual.update(1 / 60, { ...visualFrame, sneaking: true, mining: true });
    visual.swing();
    visual.update(0.12, { ...visualFrame, sneaking: true });
    expect(visual.rig.rightArm.rotation.x).toBeGreaterThan(0.5);
    expect(visual.rig.heldItem.parent).toBe(visual.rig.rightArm);

    visual.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });

  it('uses the same hurt tint as mobs at full flash intensity', () => {
    const sample: [number, number, number] = [0.5, 0.5, 0.5];
    expect(applyMobHurtTint(sample, 1)[0]).toBeGreaterThan(sample[0] + 0.3);
    expect(applyMobHurtTint(sample, 1)[1]).toBeLessThan(sample[1] * 0.25);
  });
});
