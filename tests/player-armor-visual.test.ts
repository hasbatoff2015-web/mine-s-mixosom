import * as THREE from 'three';
import { EntityBatches } from '../src/rendering/EntityBatches';
import { describe, expect, it } from 'vitest';
import type { PlayerEquipmentState } from '../shared/protocol';
import { GLINT_TOOL_ROTATION } from '../src/rendering/EnchantedGlint';
import { FirstPersonRenderer } from '../src/rendering/FirstPersonRenderer';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import { DEFAULT_PLAYER_APPEARANCE, createPlayerAppearance } from '../src/player/appearance/PlayerAppearance';
import { PlayerSkinRegistry } from '../src/rendering/player/PlayerSkin';
import {
  ARMOR_BASE_RENDER_ORDER,
  ARMOR_PART_RENDER_PRIORITY,
  ARMOR_TEXTURE_URLS,
  ARMOR_VISUAL_MATERIALS,
  PlayerArmorGeometryCache,
  PlayerArmorMaterialCache,
  armorVisualItemId,
  resolveArmorVisual,
} from '../src/rendering/player/PlayerArmorVisual';
import { PLAYER_MODEL_PIXEL, PlayerSkinGeometryCache } from '../src/rendering/player/PlayerSkinGeometry';
import {
  PlayerVisual,
  SKIN_BASE_RENDER_ORDER,
  SKIN_OUTER_RENDER_ORDER,
  SKIN_PART_RENDER_RANK,
} from '../src/rendering/player/PlayerVisual';

const ARMOR_ASSETS = import.meta.glob('../assets/megacraft/armor/*.png');
const EMPTY: PlayerEquipmentState = { head: null, chest: null, legs: null, feet: null };

function createVisual() {
  const skins = new PlayerSkinRegistry();
  const skinGeometries = new PlayerSkinGeometryCache();
  const items = new ItemVisualFactory();
  const materials = new PlayerArmorMaterialCache();
  const geometries = new PlayerArmorGeometryCache();
  const armorResources = { materials, geometries };
  const visual = new PlayerVisual(
    skins,
    skinGeometries,
    items,
    DEFAULT_PLAYER_APPEARANCE,
    { armorResources },
  );
  return {
    visual,
    skins,
    skinGeometries,
    items,
    materials,
    geometries,
    dispose: () => {
      visual.dispose();
      skins.dispose();
      skinGeometries.dispose();
      items.dispose();
      materials.dispose();
      geometries.dispose();
    },
  };
}

function visibleBaseCount(visual: PlayerVisual, slot: 'head' | 'chest' | 'legs' | 'feet'): number {
  return visual.armor.meshes(slot).filter((pair) => pair.base.visible).length;
}

function materialName(mesh: THREE.Mesh): string {
  return (mesh.material as THREE.Material).name;
}

function updateVisibility(visual: PlayerVisual, invisible: boolean): void {
  visual.update(0, {
    viewYaw: 0, viewPitch: 0, movementSpeed: 0, onGround: true, sneaking: false,
    sprinting: false, verticalVelocity: 0, mining: false, bowCharge: 0,
    swordBlocking: false, foodUseProgress: 0, invisible, hurtFlash: 0,
  });
}

function skinMeshes(visual: PlayerVisual, layer: 'base' | 'outer'): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  visual.root.traverse((object) => {
    if (object instanceof THREE.Mesh && object.name.match(new RegExp(`^player:[^:]+:${layer}$`))) {
      meshes.push(object);
    }
  });
  return meshes;
}

describe('armor item presentation mapping', () => {
  it('resolves every material and slot', () => {
    for (const material of ARMOR_VISUAL_MATERIALS) {
      expect(resolveArmorVisual(armorVisualItemId(material, 'head'))).toMatchObject({ material, slot: 'head' });
      expect(resolveArmorVisual(armorVisualItemId(material, 'chest'))).toMatchObject({ material, slot: 'chest' });
      expect(resolveArmorVisual(armorVisualItemId(material, 'legs'))).toMatchObject({ material, slot: 'legs' });
      expect(resolveArmorVisual(armorVisualItemId(material, 'feet'))).toMatchObject({ material, slot: 'feet' });
    }
  });

  it('does not present blocks, weapons, food, unknown ids, or a piece in the wrong slot', () => {
    for (const itemId of ['stone', 'bow', 'apple', 'missing_helmet']) {
      expect(resolveArmorVisual(itemId)).toBeUndefined();
    }
    const fixture = createVisual();
    fixture.visual.setArmor({ ...EMPTY, head: 'iron_boots' });
    expect(visibleBaseCount(fixture.visual, 'head')).toBe(0);
    fixture.dispose();
  });
});

describe('MegaCraft armor geometry and resources', () => {
  it('fits both arm widths and keeps the helmet outside the hat layer', () => {
    const cache = new PlayerArmorGeometryCache();
    const bounds = (g: THREE.BufferGeometry) => {
      g.computeBoundingBox();
      return g.boundingBox!.getSize(new THREE.Vector3()).divideScalar(PLAYER_MODEL_PIXEL);
    };
    for (const heavy of [false, true]) {
      const helmet = cache.get('head', 'head', heavy, 'classic');
      expect(cache.get('head', 'head', heavy, 'slim')).toBe(helmet);
      expect(bounds(helmet).x).toBeGreaterThan(9);
      expect(bounds(helmet).z).toBeGreaterThan(9);
      for (const part of ['leftArm', 'rightArm'] as const) {
        const classic = bounds(cache.get('chest', part, heavy, 'classic'));
        const slim = bounds(cache.get('chest', part, heavy, 'slim'));
        expect(classic.x - slim.x).toBeCloseTo(1);
        expect(slim.x).toBeGreaterThan(3.5);
        expect(slim.z).toBeGreaterThan(4.5);
      }
    }
    cache.dispose();
    expect(cache.size).toBe(0);
  });

  it('keeps the belt under the chest edge for all combinations, with a single mesh per joint', () => {
    const fixture = createVisual();
    const { visual } = fixture;
    for (const chest of ['iron_chestplate', 'titanium_chestplate']) {
      for (const legs of ['diamond_leggings', 'titanium_leggings']) {
        visual.setArmor({ chest, legs, head: 'titanium_helmet', feet: 'titanium_boots' });
        const meshes = (['head', 'chest', 'legs', 'feet'] as const)
          .flatMap(slot => visual.armor.meshes(slot).map(pair => pair.base));
        expect(meshes).toHaveLength(9);
        for (const mesh of meshes) {
          expect(mesh.visible).toBe(true);
          expect(mesh.geometry.groups).toHaveLength(0);
          mesh.geometry.computeBoundingBox();
        }
        const body = visual.armor.meshes('chest')[0]!.base;
        const belt = visual.armor.meshes('legs')[0]!.base;
        expect(belt.parent).toBe(body.parent);
        expect(belt.geometry.boundingBox!.max.y + belt.position.y)
          .toBeGreaterThan(body.geometry.boundingBox!.min.y + body.position.y);
        expect(belt.geometry.boundingBox!.max.z).toBeLessThan(body.geometry.boundingBox!.max.z);
      }
    }
    fixture.dispose();
  });

  it('updates glint with the geometry on equipment and model changes', () => {
    const fixture = createVisual();
    const { visual } = fixture;
    const enchanted = { head: true, chest: true, legs: false, feet: false };
    visual.setArmor({ ...EMPTY, head: 'iron_helmet', chest: 'gold_chestplate', enchanted });
    const head = visual.armor.meshes('head')[0]!;
    const arm = visual.armor.meshes('chest')[1]!;
    const original = head.base.geometry;
    visual.setArmor({ ...EMPTY, head: 'ruby_helmet', chest: 'gold_chestplate', enchanted });
    expect(head.base.geometry).toBe(original);
    visual.setArmor({ ...EMPTY, head: 'titanium_helmet', chest: 'titanium_chestplate', enchanted });
    expect(head.base.geometry).not.toBe(original);
    expect(head.glint?.geometry).toBe(head.base.geometry);
    const previous = arm.base.geometry;
    const model = visual.appearance.model === 'slim' ? 'classic' : 'slim';
    visual.setAppearance(createPlayerAppearance({ skinId: '0f15ad5e5c148f40', model }));
    expect(arm.base.geometry).not.toBe(previous);
    expect(arm.glint?.geometry).toBe(arm.base.geometry);
    fixture.dispose();
  });

  it('shares one nearest-neighbour cutout atlas per material', () => {
    const cache = new PlayerArmorMaterialCache();
    const paths = Object.keys(ARMOR_ASSETS);
    for (const material of ARMOR_VISUAL_MATERIALS) {
      expect(paths.some(path => path.endsWith('/' + material + '.png'))).toBe(true);
      const base = cache.template(material);
      expect(cache.template(material)).toBe(base);
      expect(base.map?.magFilter).toBe(THREE.NearestFilter);
      expect(base.map?.minFilter).toBe(THREE.NearestFilter);
      expect(base.map?.generateMipmaps).toBe(false);
      expect(base.alphaTest).toBeGreaterThan(0);
      expect(base.transparent).toBe(false);
      expect(base.depthWrite && base.depthTest).toBe(true);
    }
    expect(new Set(Object.values(ARMOR_TEXTURE_URLS)).size).toBe(ARMOR_VISUAL_MATERIALS.length);
    expect(cache.textureCount).toBe(ARMOR_VISUAL_MATERIALS.length);
    cache.dispose();
  });
});

describe('PlayerArmorVisual slot visibility', () => {
  it('uses deterministic part render order independent of armor material', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    expect(ARMOR_PART_RENDER_PRIORITY).toEqual({
      head: 0, body: 0, rightArm: 1, leftArm: 2, rightLeg: 1, leftLeg: 2,
    });

    for (const material of ARMOR_VISUAL_MATERIALS) {
      visual.setArmor({
        head: `${material}_helmet`,
        chest: `${material}_chestplate`,
        legs: `${material}_leggings`,
        feet: `${material}_boots`,
      });
      for (const slot of ['head', 'chest', 'legs', 'feet'] as const) {
        for (const pair of visual.armor.meshes(slot)) {
          const priority = ARMOR_PART_RENDER_PRIORITY[pair.part];
          const baseMaterial = pair.base.material as THREE.MeshBasicMaterial;
          expect(pair.base.renderOrder, `${material}:${slot}:${pair.part}:base`)
            .toBe(ARMOR_BASE_RENDER_ORDER + priority);
          expect(baseMaterial.transparent, `${material}:${slot}:${pair.part}:transparent`).toBe(false);
          expect(baseMaterial.depthWrite, `${material}:${slot}:${pair.part}:depthWrite`).toBe(true);
          expect(baseMaterial.depthTest, `${material}:${slot}:${pair.part}:depthTest`).toBe(true);
          expect(baseMaterial.polygonOffset, `${material}:${slot}:${pair.part}:polygonOffset`)
            .toBe(priority > 0);
          expect(baseMaterial.polygonOffsetFactor, `${material}:${slot}:${pair.part}:polygonOffsetFactor`)
            .toBe(0);
          expect(baseMaterial.polygonOffsetUnits, `${material}:${slot}:${pair.part}:polygonOffsetUnits`)
            .toBe(-priority);
        }
      }
    }

    const chest = Object.fromEntries(visual.armor.meshes('chest').map((pair) => [pair.part, pair.base.renderOrder]));
    expect(chest).toMatchObject({ body: 20, rightArm: 21, leftArm: 22 });
    const legs = Object.fromEntries(visual.armor.meshes('legs').map((pair) => [pair.part, pair.base.renderOrder]));
    expect(legs).toMatchObject({ body: 20, rightLeg: 21, leftLeg: 22 });
    const feet = Object.fromEntries(visual.armor.meshes('feet').map((pair) => [pair.part, pair.base.renderOrder]));
    expect(feet).toEqual({ rightLeg: 21, leftLeg: 22 });
    fixture.dispose();
  });

  it('keeps numeric skin/armor namespaces disjoint without asserting cross-queue draw order', () => {
    const fixture = createVisual();
    for (const model of ['classic', 'slim'] as const) {
      fixture.visual.setAppearance(createPlayerAppearance({
        skinId: '0f15ad5e5c148f40',
        model,
      }));
      fixture.visual.setArmor({
        head: 'iron_helmet',
        chest: 'gold_chestplate',
        legs: 'diamond_leggings',
        feet: 'titanium_boots',
      });
      const skinBase = Object.keys(SKIN_PART_RENDER_RANK).map((part) => (
        fixture.visual.rig[part as keyof typeof fixture.visual.rig]
          .getObjectByName(`player:${part}:base`) as THREE.Mesh
      ));
      const skinOuter = Object.keys(SKIN_PART_RENDER_RANK).map((part) => (
        fixture.visual.rig[part as keyof typeof fixture.visual.rig]
          .getObjectByName(`player:${part}:outer`) as THREE.Mesh
      ));
      const armorBase = (['head', 'chest', 'legs', 'feet'] as const)
        .flatMap((slot) => fixture.visual.armor.meshes(slot).filter((pair) => pair.base.visible).map((pair) => pair.base));
      expect(Math.min(...skinBase.map((mesh) => mesh.renderOrder))).toBe(SKIN_BASE_RENDER_ORDER);
      expect(Math.max(...skinBase.map((mesh) => mesh.renderOrder)))
        .toBe(SKIN_BASE_RENDER_ORDER + 5);
      expect(Math.min(...skinOuter.map((mesh) => mesh.renderOrder))).toBe(SKIN_OUTER_RENDER_ORDER);
      // Namespace invariant only: translucent outer draws after all opaque armor despite lower numbers.
      expect(Math.max(...skinBase.map((mesh) => mesh.renderOrder)))
        .toBeLessThan(Math.min(...skinOuter.map((mesh) => mesh.renderOrder)));
      expect(Math.max(...skinOuter.map((mesh) => mesh.renderOrder)))
        .toBeLessThan(Math.min(...armorBase.map((mesh) => mesh.renderOrder)));
      expect(skinOuter.every((mesh) => (mesh.material as THREE.MeshBasicMaterial).depthTest)).toBe(true);
      expect(skinOuter.every((mesh) => (mesh.material as THREE.MeshBasicMaterial).depthWrite)).toBe(true);
      expect(armorBase.every((mesh) => !(mesh.material as THREE.MeshBasicMaterial).transparent)).toBe(true);
    }
    fixture.dispose();
  });

  it('suspends slope bias under armor and restores it on unequip', () => {
    const fixture = createVisual();
    const materials = skinMeshes(fixture.visual, 'outer').map(mesh => mesh.material as THREE.Material);
    const before = materials.map(m => m.polygonOffsetFactor);
    expect(before.some(value => value < 0)).toBe(true);
    fixture.visual.setArmor({ ...EMPTY, legs: 'iron_leggings' });
    expect(materials.every(m => m.polygonOffsetFactor === 0)).toBe(true);
    fixture.visual.setArmor(EMPTY);
    expect(materials.map(m => m.polygonOffsetFactor)).toEqual(before);
    fixture.dispose();
  });

  it('shows only the shell group selected by each independent slot', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    visual.setArmor({ ...EMPTY, head: 'iron_helmet' });
    expect(visibleBaseCount(visual, 'head')).toBe(1);
    expect(visibleBaseCount(visual, 'chest')).toBe(0);
    expect(visibleBaseCount(visual, 'legs')).toBe(0);
    expect(visibleBaseCount(visual, 'feet')).toBe(0);

    visual.setArmor({ ...EMPTY, chest: 'iron_chestplate' });
    expect(visibleBaseCount(visual, 'head')).toBe(0);
    expect(visibleBaseCount(visual, 'chest')).toBe(3);

    visual.setArmor({ ...EMPTY, legs: 'iron_leggings' });
    expect(visibleBaseCount(visual, 'legs')).toBe(3);

    visual.setArmor({ ...EMPTY, feet: 'iron_boots' });
    expect(visibleBaseCount(visual, 'feet')).toBe(2);
    fixture.dispose();
  });

  it('keeps meshes stable while equip, unequip, full, and mixed sets change materials', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    expect(visual.armor.meshes('head')).toHaveLength(0);
    expect(visual.root.getObjectByName('player-armor:head:head:shell-base')).toBeUndefined();
    const mixed: PlayerEquipmentState = {
      head: 'ruby_helmet',
      chest: 'titanium_chestplate',
      legs: 'ruby_leggings',
      feet: 'titanium_boots',
    };
    visual.setArmor(mixed);
    const helmet = visual.armor.meshes('head')[0]!.base;
    expect(helmet.parent).toBe(visual.rig.head);
    expect(materialName(helmet)).toContain(':ruby:base');
    expect(materialName(visual.armor.meshes('chest')[0]!.base)).toContain(':titanium:base');
    expect(materialName(visual.armor.meshes('legs')[0]!.base)).toContain(':ruby:base');
    expect(materialName(visual.armor.meshes('feet')[0]!.base)).toContain(':titanium:base');
    expect(visibleBaseCount(visual, 'head')).toBe(1);
    expect(visibleBaseCount(visual, 'chest')).toBe(3);
    expect(visibleBaseCount(visual, 'legs')).toBe(3);
    expect(visibleBaseCount(visual, 'feet')).toBe(2);

    visual.setArmor({ ...mixed, chest: null });
    expect(visual.armor.meshes('head')[0]!.base).toBe(helmet);
    expect(visibleBaseCount(visual, 'chest')).toBe(0);
    expect(visibleBaseCount(visual, 'head')).toBe(1);
    expect(visibleBaseCount(visual, 'legs')).toBe(3);
    expect(visibleBaseCount(visual, 'feet')).toBe(2);
    fixture.dispose();
  });

  it('hides enchanted armor and the held item during invisibility and restores them afterwards', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    visual.setArmor({
      ...EMPTY, head: 'ruby_helmet', chest: 'titanium_chestplate',
      enchanted: { head: true, chest: true, legs: false, feet: false },
    });
    visual.setHeldItem('titanium_sword', true);

    updateVisibility(visual, false);
    expect(skinMeshes(visual, 'base').every((mesh) => mesh.visible)).toBe(true);
    expect(skinMeshes(visual, 'outer').every((mesh) => mesh.visible)).toBe(true);
    expect(visibleBaseCount(visual, 'head')).toBe(1);
    expect(visibleBaseCount(visual, 'chest')).toBe(3);
    expect(visual.rig.heldItem.visible).toBe(true);

    updateVisibility(visual, true);
    expect(skinMeshes(visual, 'base').every((mesh) => !mesh.visible)).toBe(true);
    expect(skinMeshes(visual, 'outer').every((mesh) => !mesh.visible)).toBe(true);
    expect(visibleBaseCount(visual, 'head')).toBe(0);
    expect(visibleBaseCount(visual, 'chest')).toBe(0);
    expect(visual.rig.heldItem.visible).toBe(false);
    expect(visual.armor.equipment).toMatchObject({ head: 'ruby_helmet', chest: 'titanium_chestplate' });
    expect(visual.armor.meshes('head')[0]!.glint?.visible).toBe(false);

    updateVisibility(visual, false);
    expect(visual.armor.meshes('head')[0]!.glint?.visible).toBe(true);
    expect(visual.rig.heldItem.visible).toBe(true);
    expect(skinMeshes(visual, 'base').every((mesh) => mesh.visible)).toBe(true);
    expect(skinMeshes(visual, 'outer').every((mesh) => mesh.visible)).toBe(true);
    expect(visibleBaseCount(visual, 'head')).toBe(1);
    expect(visibleBaseCount(visual, 'chest')).toBe(3);
    expect(visual.rig.heldItem.visible).toBe(true);
    fixture.dispose();
  });

  it('inherits animation from the canonical pivots without copying armor rotations', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    visual.setArmor({ ...EMPTY, chest: 'iron_chestplate' });
    const armArmor = visual.armor.meshes('chest').find((pair) => pair.part === 'rightArm')!.base;
    expect(armArmor.parent).toBe(visual.rig.rightArm);
    visual.update(0.05, {
      viewYaw: 0.7, viewPitch: 0.25, movementSpeed: 4, onGround: true, sneaking: false,
      sprinting: true, verticalVelocity: 0, mining: true, bowCharge: 0,
      swordBlocking: false, foodUseProgress: 0, invisible: false, hurtFlash: 0,
    });
    expect(visual.rig.rightArm.rotation.x).not.toBe(0);
    expect(armArmor.rotation.x).toBe(0);
    fixture.dispose();
  });
});

describe('enchanted armor glint', () => {
  it('shows glint only on enchanted pieces and drops it when the piece is removed', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    const glint = (slot: 'head' | 'chest' | 'legs' | 'feet') =>
      visual.armor.meshes(slot).some((pair) => pair.glint?.visible === true);
    visual.setArmor({
      head: 'diamond_helmet',
      chest: 'diamond_chestplate',
      legs: 'diamond_leggings',
      feet: 'diamond_boots',
    });
    expect(glint('head')).toBe(false);
    expect(glint('chest')).toBe(false);
    expect(glint('legs')).toBe(false);
    expect(glint('feet')).toBe(false);
    visual.setArmor({
      head: 'diamond_helmet',
      chest: 'diamond_chestplate',
      legs: 'diamond_leggings',
      feet: 'diamond_boots',
      enchanted: { head: false, chest: true, legs: false, feet: false },
    });
    expect(glint('head')).toBe(false);
    expect(glint('chest')).toBe(true);
    expect(glint('legs')).toBe(false);
    expect(glint('feet')).toBe(false);
    visual.setArmor({
      head: 'diamond_helmet',
      chest: 'diamond_chestplate',
      legs: 'diamond_leggings',
      feet: 'diamond_boots',
      enchanted: { head: true, chest: false, legs: true, feet: true },
    });
    expect(glint('head')).toBe(true);
    expect(glint('chest')).toBe(false);
    expect(glint('legs')).toBe(true);
    expect(glint('feet')).toBe(true);
    visual.setArmor({ head: null, chest: null, legs: null, feet: null });
    expect(glint('head')).toBe(false);
    expect(glint('chest')).toBe(false);
    expect(glint('legs')).toBe(false);
    expect(glint('feet')).toBe(false);
    fixture.dispose();
  });

  it('keeps glint on the visible armor surface and copies each part depth bias', () => {
    const fixture = createVisual();
    const visual = fixture.visual;
    const enchanted = { head: true, chest: true, legs: true, feet: true };
    visual.setArmor({
      head: 'diamond_helmet',
      chest: 'diamond_chestplate',
      legs: 'diamond_leggings',
      feet: 'diamond_boots',
      enchanted,
    });
    for (const slot of ['head', 'chest', 'legs', 'feet'] as const) {
      for (const pair of visual.armor.meshes(slot)) {
        const glint = pair.glint;
        const material = glint?.material as THREE.MeshBasicMaterial;
        const base = pair.base.material as THREE.MeshBasicMaterial;
        expect(glint?.visible, slot).toBe(true);
        expect(glint?.parent, slot).toBe(pair.base);
        expect(glint?.geometry, slot).toBe(pair.base.geometry);
        expect(glint?.position.toArray(), slot).toEqual([0, 0, 0]);
        expect(material.depthFunc, slot).toBe(THREE.EqualDepth);
        expect(material.depthWrite, slot).toBe(false);
        expect(material.depthTest, slot).toBe(true);
        expect(material.polygonOffset, `${slot}:${pair.part}`).toBe(base.polygonOffset);
        expect(material.polygonOffsetFactor, `${slot}:${pair.part}`).toBe(base.polygonOffsetFactor);
        expect(material.polygonOffsetUnits, `${slot}:${pair.part}`).toBe(base.polygonOffsetUnits);
        expect((material as THREE.MeshBasicMaterial).map?.rotation ?? 0, slot).toBe(0);
        expect(glint!.renderOrder, slot).toBeGreaterThan(pair.base.renderOrder);
      }
    }
    const chest = visual.armor.meshes('chest');
    const body = chest.find((pair) => pair.part === 'body')!;
    const arm = chest.find((pair) => pair.part === 'rightArm')!;
    expect((body.base.material as THREE.Material).polygonOffset).toBe(false);
    expect((arm.base.material as THREE.Material).polygonOffsetFactor).toBe(0);
    expect(body.glint!.material).not.toBe(arm.glint!.material);

    visual.setHeldItem('iron_sword', true);
    let heldGlint: THREE.Mesh | undefined;
    visual.root.traverse((node) => {
      if (node.name === 'enchant-glint' && node.parent?.name.includes('item-model')) heldGlint = node as THREE.Mesh;
    });
    expect((heldGlint?.material as THREE.MeshBasicMaterial).depthFunc).toBe(THREE.EqualDepth);
    expect((heldGlint?.material as THREE.MeshBasicMaterial).depthWrite).toBe(false);
    expect((heldGlint?.material as THREE.MeshBasicMaterial).map?.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect(heldGlint?.position.toArray()).toEqual([0, 0, 0]);
    visual.setHeldItem('iron_sword', false);
    heldGlint = undefined;
    visual.root.traverse((node) => {
      if (node.name === 'enchant-glint' && node.parent?.name.includes('item-model')) heldGlint = node as THREE.Mesh;
    });
    expect(heldGlint).toBeUndefined();

    visual.setArmor({
      head: 'iron_helmet',
      chest: 'iron_chestplate',
      legs: 'iron_leggings',
      feet: 'iron_boots',
      enchanted,
    });
    for (const slot of ['head', 'chest', 'legs', 'feet'] as const) {
      for (const pair of visual.armor.meshes(slot)) {
        expect(pair.glint!.renderOrder, slot).toBe(pair.base.renderOrder + 1);
        const material = pair.glint!.material as THREE.MeshBasicMaterial;
        const base = pair.base.material as THREE.MeshBasicMaterial;
        expect(material.polygonOffsetFactor, `${slot}:${pair.part}`).toBe(base.polygonOffsetFactor);
        expect(material.depthFunc).toBe(THREE.EqualDepth);
        expect(material.map?.rotation ?? 0).toBe(0);
      }
    }
    fixture.dispose();
  });
});

describe('first-person armor presentation', () => {
  it('keeps a full armor set out of the first-person player arm scene', () => {
    const fixture = createVisual();
    const renderer = new FirstPersonRenderer(fixture.items);
    fixture.visual.setArmor({
      head: 'ruby_helmet', chest: 'titanium_chestplate', legs: 'ruby_leggings', feet: 'titanium_boots',
    });
    expect(visibleBaseCount(fixture.visual, 'head')).toBe(1);
    expect(visibleBaseCount(fixture.visual, 'chest')).toBe(3);
    expect(visibleBaseCount(fixture.visual, 'legs')).toBe(3);
    expect(visibleBaseCount(fixture.visual, 'feet')).toBe(2);
    const names: string[] = [];
    renderer.root.traverse((object) => names.push(object.name));
    expect(names.some((name) => name.includes('armor'))).toBe(false);
    expect('setArmor' in renderer).toBe(false);
    renderer.dispose();
    fixture.dispose();
  });
});

it('pairs instanced armour with its exact glint transforms and removes stale shells', () => {
  const fixture = createVisual();
  const a = fixture.visual;
  const b = new PlayerVisual(fixture.skins, fixture.skinGeometries, fixture.items,
    DEFAULT_PLAYER_APPEARANCE, { armorResources: fixture });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
  const batches = new EntityBatches(scene);
  for (const v of [a, b]) {
    v.setArmor({ ...EMPTY, head: 'iron_helmet', enchanted: { head: true, chest: false, legs: false, feet: false } });
    v.root.position.z = -7;
    scene.add(v.root);
    batches.trackPlayer(v);
  }
  scene.updateMatrixWorld();
  const draws = () => scene.children.filter((o): o is THREE.InstancedMesh =>
    o instanceof THREE.InstancedMesh && o.visible && o.renderOrder >= ARMOR_BASE_RENDER_ORDER);
  batches.begin(camera);
  const [base, glint] = draws();
  expect(base!.count).toBe(2);
  expect(glint!.instanceMatrix).toBe(base!.instanceMatrix);
  expect(glint!.renderOrder).toBe(base!.renderOrder + 1);
  batches.end();
  updateVisibility(b, true);
  batches.begin(camera);
  expect(draws()).toHaveLength(0);
  expect(visibleBaseCount(a, 'head')).toBe(1);
  batches.end();
  updateVisibility(b, false);
  b.setArmor(EMPTY);
  batches.begin(camera);
  expect(draws()).toHaveLength(0);
  expect(visibleBaseCount(b, 'head')).toBe(0);
  batches.end();
  batches.removePlayer(a);
  batches.removePlayer(b);
  expect(scene.children).toHaveLength(2);
  b.dispose();
  fixture.dispose();
});

it('batches paired enchanted weapons and stops on a hand swap', () => {
  const fixture = createVisual();
  const a = fixture.visual;
  const b = new PlayerVisual(fixture.skins, fixture.skinGeometries, fixture.items,
    DEFAULT_PLAYER_APPEARANCE, { armorResources: fixture });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 650);
  const batches = new EntityBatches(scene);
  for (const v of [a, b]) {
    v.setHeldItem('diamond_sword', true);
    updateVisibility(v, false);
    v.root.position.z = -5;
    scene.add(v.root);
    batches.trackPlayer(v);
  }
  scene.updateMatrixWorld();
  batches.begin(camera);
  const draws = scene.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);
  expect(draws).toHaveLength(2);
  expect(draws[0]!.instanceMatrix).toBe(draws[1]!.instanceMatrix);
  batches.end();
  a.setHeldItem('iron_pickaxe');
  scene.updateMatrixWorld();
  batches.begin(camera);
  expect(scene.children.some(o => o instanceof THREE.InstancedMesh && o.visible)).toBe(false);
  batches.end();
  batches.dispose();
  b.dispose();
  fixture.dispose();
});
