import { readdirSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FirstPersonRenderer } from '../src/rendering/FirstPersonRenderer';
import { createTexturedCuboidGeometry } from '../src/rendering/TexturedCuboid';
import {
  ALL_PLAYER_SKIN_LAYERS,
  DEFAULT_PLAYER_APPEARANCE,
  createPlayerAppearance,
  type PlayerModelVariant,
} from '../src/player/appearance/PlayerAppearance';
import {
  BUILTIN_MINECRAFT_SKINS,
  MinecraftSkinRegistry,
  validateMinecraftSkinDimensions,
} from '../src/rendering/player/MinecraftSkin';
import { PRODUCTION_PLAYER_SKINS } from '../src/player/appearance/builtinSkins';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import {
  PLAYER_MODEL_PIXEL,
  PlayerSkinGeometryCache,
  playerSkinPartDefinition,
  playerSkinPartSize,
  playerSkinUvRects,
  type PlayerSkinLayer,
  type PlayerSkinPart,
  type PlayerSkinPresentation,
} from '../src/rendering/player/PlayerSkinGeometry';
import { axisSpan, sideEdgeU, sideEdgeUv } from './cuboidUvSample';
import {
  PlayerVisual,
  SKIN_BASE_RENDER_ORDER,
  SKIN_OUTER_RENDER_ORDER,
  SKIN_PART_DEPTH_BIAS,
  SKIN_PART_RENDER_RANK,
} from '../src/rendering/player/PlayerVisual';
import { ARMOR_BASE_RENDER_ORDER } from '../src/rendering/player/PlayerArmorVisual';

const PLAYER_SKIN_ASSETS = import.meta.glob('../public/textures/**/*.png');
const SKIN_PARTS = Object.keys(SKIN_PART_RENDER_RANK) as PlayerSkinPart[];
const PART_LAYER_KEY = {
  head: 'hat',
  body: 'jacket',
  rightArm: 'rightSleeve',
  leftArm: 'leftSleeve',
  rightLeg: 'rightPants',
  leftLeg: 'leftPants',
} as const;

function skinMesh(visual: PlayerVisual, part: PlayerSkinPart, layer: 'base' | 'outer'): THREE.Mesh {
  return visual.rig[part].getObjectByName(`player:${part}:${layer}`) as THREE.Mesh;
}

function createVisual(appearance = DEFAULT_PLAYER_APPEARANCE) {
  const registry = new MinecraftSkinRegistry();
  const geometries = new PlayerSkinGeometryCache();
  const items = new ItemVisualFactory();
  const visual = new PlayerVisual(registry, geometries, items, appearance);
  return {
    visual,
    registry,
    geometries,
    items,
    dispose: () => {
      visual.dispose();
      geometries.dispose();
      items.dispose();
      registry.dispose();
    },
  };
}

describe('Minecraft-compatible player skins', () => {
  it('accepts modern 64x64 and rejects legacy or arbitrary dimensions', () => {
    expect(validateMinecraftSkinDimensions(64, 64)).toEqual({ ok: true });
    expect(validateMinecraftSkinDimensions(64, 32)).toMatchObject({ ok: false });
    expect(validateMinecraftSkinDimensions(128, 128)).toMatchObject({ ok: false });
  });

  it('ships every unique archive skin and the authored QA sheet under its registry path', () => {
    const folderCount = readdirSync('public/textures/player/skins').filter((name) => name.endsWith('.png')).length;
    expect(BUILTIN_MINECRAFT_SKINS).toHaveLength(folderCount + 1);
    expect(PRODUCTION_PLAYER_SKINS).toHaveLength(folderCount - 1);
    expect(new Set(BUILTIN_MINECRAFT_SKINS.map((skin) => skin.id)).size).toBe(folderCount + 1);
    for (const skin of BUILTIN_MINECRAFT_SKINS) {
      expect(
        Object.keys(PLAYER_SKIN_ASSETS).some((path) => path.endsWith(`/textures/${skin.texturePath}.png`)),
        skin.id,
      ).toBe(true);
    }
  });

  it('uses canonical part sizes and distinct modern left/right and outer UV islands', () => {
    expect(playerSkinPartSize('head', 'classic')).toEqual([8, 8, 8]);
    expect(playerSkinPartSize('body', 'classic')).toEqual([8, 12, 4]);
    expect(playerSkinPartSize('rightArm', 'classic')).toEqual([4, 12, 4]);
    expect(playerSkinPartSize('rightArm', 'slim')).toEqual([3, 12, 4]);
    expect(playerSkinUvRects('rightArm', 'classic', 'base').front).toEqual({ u: 44, v: 20, width: 4, height: 12 });
    expect(playerSkinUvRects('leftArm', 'classic', 'base').front).toEqual({ u: 36, v: 52, width: 4, height: 12 });
    expect(playerSkinUvRects('rightArm', 'classic', 'outer').front).toEqual({ u: 44, v: 36, width: 4, height: 12 });
    expect(playerSkinUvRects('leftLeg', 'classic', 'outer').front).toEqual({ u: 4, v: 52, width: 4, height: 12 });
    expect(playerSkinPartDefinition('head', 'classic', 'outer').inflate).toBeCloseTo(0.5 * PLAYER_MODEL_PIXEL);
    expect(playerSkinPartDefinition('body', 'classic', 'outer').inflate).toBeCloseTo(0.25 * PLAYER_MODEL_PIXEL);
  });

  it('configures nearest filtering and reuses one texture until its final reference is released', () => {
    const registry = new MinecraftSkinRegistry();
    const first = registry.acquire(DEFAULT_PLAYER_APPEARANCE.skinId);
    const second = registry.acquire(DEFAULT_PLAYER_APPEARANCE.skinId);
    expect(first.texture).toBe(second.texture);
    expect(first.texture.magFilter).toBe(THREE.NearestFilter);
    expect(first.texture.minFilter).toBe(THREE.NearestFilter);
    expect(first.texture.generateMipmaps).toBe(false);
    expect(first.outerLayerAlpha).toBe('binary');
    expect(registry.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(2);
    first.release();
    expect(registry.cacheSize).toBe(1);
    second.release();
    expect(registry.cacheSize).toBe(0);
    registry.dispose();
  });

  it('swaps appearance without recreating the world rig and releases old skin references', () => {
    const registry = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(registry, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const root = visual.root;
    const slim = createPlayerAppearance({
      skinId: 'e3eb6f99ea1c3fe1',
      model: 'slim',
      layers: { ...ALL_PLAYER_SKIN_LAYERS, hat: false },
    });
    expect(registry.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(1);
    visual.setAppearance(slim);
    expect(visual.root).toBe(root);
    expect(visual.appearance).toEqual(slim);
    expect(registry.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(0);
    expect(registry.referenceCount(slim.skinId)).toBe(1);
    const armBase = visual.rig.rightArm.getObjectByName('player:rightArm:base') as THREE.Mesh;
    const armWidth = new THREE.Box3().setFromBufferAttribute(
      armBase.geometry.getAttribute('position') as THREE.BufferAttribute,
    ).getSize(new THREE.Vector3()).x;
    expect(armWidth).toBeCloseTo(3 * PLAYER_MODEL_PIXEL);
    visual.dispose();
    expect(registry.cacheSize).toBe(0);
    geometries.dispose();
    items.dispose();
    registry.dispose();
  });

  it('uses entity-owned base/outer materials on one shared texture with data-driven alpha semantics', () => {
    const first = createVisual();
    const second = new PlayerVisual(first.registry, first.geometries, first.items, DEFAULT_PLAYER_APPEARANCE);
    const firstBase = skinMesh(first.visual, 'body', 'base').material as THREE.MeshBasicMaterial;
    const secondBase = skinMesh(second, 'body', 'base').material as THREE.MeshBasicMaterial;
    expect(firstBase).not.toBe(secondBase);

    const binaryMaterials = SKIN_PARTS.flatMap((part) => [
      skinMesh(first.visual, part, 'base').material as THREE.MeshBasicMaterial,
      skinMesh(first.visual, part, 'outer').material as THREE.MeshBasicMaterial,
    ]);
    expect(new Set(binaryMaterials.map((material) => material.map))).toEqual(new Set([firstBase.map]));
    expect(new Set(SKIN_PARTS.map((part) => skinMesh(first.visual, part, 'base').material))).toHaveLength(1);
    expect(new Set(SKIN_PARTS.map((part) => skinMesh(first.visual, part, 'outer').material))).toHaveLength(3);
    for (const part of SKIN_PARTS) {
      const base = skinMesh(first.visual, part, 'base').material as THREE.MeshBasicMaterial;
      const outer = skinMesh(first.visual, part, 'outer').material as THREE.MeshBasicMaterial;
      expect(base.alphaTest, `${part}:base:alphaTest`).toBeGreaterThan(0);
      expect(base.transparent, `${part}:base:transparent`).toBe(false);
      expect(base.depthTest, `${part}:base:depthTest`).toBe(true);
      expect(base.depthWrite, `${part}:base:depthWrite`).toBe(true);
      expect(outer.alphaTest, `${part}:outer:alphaTest`).toBeGreaterThan(0);
      expect(outer.transparent, `${part}:outer:transparent`).toBe(false);
      expect(outer.depthTest, `${part}:outer:depthTest`).toBe(true);
      expect(outer.depthWrite, `${part}:outer:depthWrite`).toBe(true);
    }

    const materialObjects = new Set(binaryMaterials);
    const previousTexture = firstBase.map;
    first.visual.setAppearance(createPlayerAppearance({
      skinId: '0f15ad5e5c148f40',
      model: 'slim',
    }));
    expect(first.registry.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(1);
    expect(first.registry.referenceCount('0f15ad5e5c148f40')).toBe(1);
    const translucentMaterials = SKIN_PARTS.flatMap((part) => [
      skinMesh(first.visual, part, 'base').material as THREE.MeshBasicMaterial,
      skinMesh(first.visual, part, 'outer').material as THREE.MeshBasicMaterial,
    ]);
    expect(new Set(translucentMaterials)).toEqual(materialObjects);
    expect(new Set(translucentMaterials.map((material) => material.map))).toHaveLength(1);
    expect(translucentMaterials[0]!.map).not.toBe(previousTexture);
    for (const part of SKIN_PARTS) {
      expect((skinMesh(first.visual, part, 'base').material as THREE.MeshBasicMaterial).transparent).toBe(false);
      expect((skinMesh(first.visual, part, 'outer').material as THREE.MeshBasicMaterial).transparent).toBe(true);
    }

    first.visual.setAppearance(createPlayerAppearance({ skinId: 'e3eb6f99ea1c3fe1', model: 'slim' }));
    expect(first.registry.referenceCount('0f15ad5e5c148f40')).toBe(0);
    for (const part of SKIN_PARTS) {
      expect((skinMesh(first.visual, part, 'outer').material as THREE.MeshBasicMaterial).transparent).toBe(false);
    }
    second.dispose();
    first.dispose();
  });

  it('derives translucent outer policy from the acquired custom registry descriptor', () => {
    const registry = new MinecraftSkinRegistry([]);
    registry.registerValidated({
      id: 'custom_translucent',
      texturePath: 'player/skins/astra_06',
      defaultModel: 'classic',
      outerLayerAlpha: 'translucent',
    }, 64, 64);
    const handle = registry.acquire('custom_translucent');
    expect(handle.outerLayerAlpha).toBe('translucent');
    handle.release();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(registry, geometries, items, createPlayerAppearance({
      skinId: 'custom_translucent',
      model: 'classic',
    }));
    for (const part of SKIN_PARTS) {
      expect((skinMesh(visual, part, 'base').material as THREE.MeshBasicMaterial).transparent).toBe(false);
      expect((skinMesh(visual, part, 'outer').material as THREE.MeshBasicMaterial).transparent).toBe(true);
    }
    visual.dispose();
    geometries.dispose();
    items.dispose();
    registry.dispose();
  });

  it('keeps unique render ranks and a separate small outer seam depth bias', () => {
    const fixture = createVisual();
    expect(SKIN_PART_RENDER_RANK).toEqual({
      body: 0, head: 1, rightLeg: 2, leftLeg: 3, rightArm: 4, leftArm: 5,
    });
    expect(SKIN_PART_DEPTH_BIAS).toEqual({
      head: 0, body: 0, rightArm: 1, leftArm: 2, rightLeg: 1, leftLeg: 2,
    });
    expect(Math.max(...Object.values(SKIN_PART_DEPTH_BIAS))).toBe(2);
    for (const { skinId, model } of [
      { skinId: DEFAULT_PLAYER_APPEARANCE.skinId, model: 'classic' },
      { skinId: DEFAULT_PLAYER_APPEARANCE.skinId, model: 'slim' },
      { skinId: '5bc8ad7edfb7ee86', model: 'slim' },
    ] as const) {
      fixture.visual.setAppearance(createPlayerAppearance({
        skinId,
        model,
      }));
      const baseOrders = SKIN_PARTS.map((part) => skinMesh(fixture.visual, part, 'base').renderOrder);
      const outerOrders = SKIN_PARTS.map((part) => skinMesh(fixture.visual, part, 'outer').renderOrder);
      expect(new Set(baseOrders), `${skinId}:${model}:base`).toHaveLength(6);
      expect(new Set(outerOrders), `${skinId}:${model}:outer`).toHaveLength(6);
      expect(Math.max(...baseOrders)).toBeLessThan(Math.min(...outerOrders));
      // Numeric namespace invariant only: opaque armor and translucent outer use different render queues.
      expect(Math.max(...outerOrders)).toBeLessThan(ARMOR_BASE_RENDER_ORDER);
      expect(skinMesh(fixture.visual, 'head', 'outer').renderOrder)
        .not.toBe(skinMesh(fixture.visual, 'body', 'outer').renderOrder);
      expect(skinMesh(fixture.visual, 'rightArm', 'outer').renderOrder)
        .not.toBe(skinMesh(fixture.visual, 'rightLeg', 'outer').renderOrder);
      expect(skinMesh(fixture.visual, 'leftArm', 'outer').renderOrder)
        .not.toBe(skinMesh(fixture.visual, 'leftLeg', 'outer').renderOrder);
      for (const part of SKIN_PARTS) {
        const renderRank = SKIN_PART_RENDER_RANK[part];
        const depthBias = SKIN_PART_DEPTH_BIAS[part];
        const base = skinMesh(fixture.visual, part, 'base');
        const outer = skinMesh(fixture.visual, part, 'outer');
        const baseMaterial = base.material as THREE.MeshBasicMaterial;
        const outerMaterial = outer.material as THREE.MeshBasicMaterial;
        expect(base.renderOrder, `${model}:${part}:base`).toBe(SKIN_BASE_RENDER_ORDER + renderRank);
        expect(outer.renderOrder, `${model}:${part}:outer`).toBe(SKIN_OUTER_RENDER_ORDER + renderRank);
        expect(outer.renderOrder).toBeGreaterThan(base.renderOrder);
        expect(baseMaterial.polygonOffset, `${model}:${part}:base:polygonOffset`).toBe(false);
        expect(outerMaterial.polygonOffset, `${model}:${part}:outer:polygonOffset`).toBe(depthBias > 0);
        expect(outerMaterial.polygonOffsetFactor, `${model}:${part}:outer:factor`).toBe(-depthBias);
        expect(outerMaterial.polygonOffsetUnits, `${model}:${part}:outer:units`).toBe(-depthBias);
      }
      if (skinId === '5bc8ad7edfb7ee86') {
        expect(SKIN_PARTS.every((part) => (
          skinMesh(fixture.visual, part, 'outer').material as THREE.MeshBasicMaterial
        ).transparent)).toBe(true);
      }
    }
    fixture.dispose();
  });

  it('honors every independent outer-layer visibility toggle', () => {
    const fixture = createVisual();
    for (const disabledLayer of Object.values(PART_LAYER_KEY)) {
      fixture.visual.setAppearance(createPlayerAppearance({
        ...DEFAULT_PLAYER_APPEARANCE,
        layers: { ...ALL_PLAYER_SKIN_LAYERS, [disabledLayer]: false },
      }));
      for (const part of SKIN_PARTS) {
        expect(skinMesh(fixture.visual, part, 'base').visible, `${disabledLayer}:${part}:base`).toBe(true);
        expect(skinMesh(fixture.visual, part, 'outer').visible, `${disabledLayer}:${part}:outer`)
          .toBe(PART_LAYER_KEY[part] !== disabledLayer);
      }
    }
    fixture.dispose();
  });

  it('leaves the separate first-person arm material path stable across appearance changes', () => {
    const registry = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const renderer = new FirstPersonRenderer(items, {
      skinRegistry: registry,
      skinGeometries: geometries,
      appearance: DEFAULT_PLAYER_APPEARANCE,
    });
    const arm = renderer.root.getObjectByName('first-person:right-arm') as THREE.Mesh;
    const sleeve = renderer.root.getObjectByName('first-person:right-sleeve') as THREE.Mesh;
    const material = arm.material as THREE.MeshLambertMaterial;
    const previousMap = material.map;
    expect(sleeve.material).toBe(material);
    expect(material.transparent).toBe(true);
    expect(material.alphaTest).toBeGreaterThan(0);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(true);
    renderer.setAppearance(createPlayerAppearance({ skinId: '0f15ad5e5c148f40', model: 'slim' }));
    expect(arm.material).toBe(material);
    expect(sleeve.material).toBe(material);
    expect(material.map).not.toBe(previousMap);
    expect(registry.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(0);
    expect(registry.referenceCount('0f15ad5e5c148f40')).toBe(1);
    renderer.dispose();
    expect(registry.cacheSize).toBe(0);
    geometries.dispose();
    items.dispose();
    registry.dispose();
  });

  it('uses the skin layout for palms and sleeves independently of the selected arm width', () => {
    const fixture = createVisual();
    const renderer = new FirstPersonRenderer(fixture.items, {
      skinRegistry: fixture.registry,
      skinGeometries: fixture.geometries,
      appearance: DEFAULT_PLAYER_APPEARANCE,
    });
    for (const [skinId, layout, model] of [
      ['0f15ad5e5c148f40', 'slim', 'classic'],
      ['astra_06', 'classic', 'slim'],
      ['0f15ad5e5c148f40', 'slim', 'slim'],
    ] as const) {
      expect(createPlayerAppearance({ skinId }).model).toBe(layout);
      const appearance = createPlayerAppearance({ skinId, model });
      fixture.visual.setAppearance(appearance);
      renderer.setAppearance(appearance);
      for (const layer of ['base', 'outer'] as const) {
        const width = (model === 'slim' ? 3 : 4) + (layer === 'outer' ? 0.5 : 0);
        for (const arm of ['rightArm', 'leftArm'] as const) {
          const geometry = skinMesh(fixture.visual, arm, layer).geometry;
          expect(axisSpan(geometry, 'x')).toBeCloseTo(width * PLAYER_MODEL_PIXEL);
          expect(geometry.getAttribute('uv').array)
            .toEqual(fixture.geometries.get(arm, layout, layer).getAttribute('uv').array);
        }
        const name = layer === 'base' ? 'first-person:right-arm' : 'first-person:right-sleeve';
        const hand = renderer.root.getObjectByName(name) as THREE.Mesh;
        expect(axisSpan(hand.geometry, 'x')).toBeCloseTo(width * 0.04);
        expect(hand.geometry.getAttribute('uv').array)
          .toEqual(fixture.geometries.get('rightArm', layout, layer, 'firstPerson').getAttribute('uv').array);
      }
    }
    renderer.dispose();
    fixture.dispose();
  });

  it('aligns both hands, skin layers and armor on classic and slim rigs facing −Z', () => {
    const fixture = createVisual();
    const { visual } = fixture;
    const { rig } = visual;
    visual.setHeldItem('diamond_sword');
    visual.setOffhandItem('totem_of_undying');
    visual.setArmor({ head: null, chest: 'iron_chestplate', legs: 'iron_leggings', feet: 'iron_boots' });
    const worldX = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3()).x;
    for (const model of ['classic', 'slim'] as const) {
      visual.setAppearance(createPlayerAppearance({ ...DEFAULT_PLAYER_APPEARANCE, model }));
      for (const [arm, leg, hand, sign] of [
        ['rightArm', 'rightLeg', rig.heldItem, 1],
        ['leftArm', 'leftLeg', rig.offhandItem, -1],
      ] as const) {
        expect(hand.parent).toBe(rig[arm]);
        expect(worldX(hand)).toBeCloseTo(sign * (model === 'slim' ? 5.5 : 6) * PLAYER_MODEL_PIXEL);
        expect(worldX(rig[leg]) * sign).toBeGreaterThan(0);
        for (const layer of ['base', 'outer'] as const) {
          expect(worldX(skinMesh(visual, arm, layer))).toBeCloseTo(worldX(hand));
          expect(worldX(skinMesh(visual, leg, layer))).toBeCloseTo(worldX(rig[leg]));
          expect(skinMesh(visual, arm, layer).matrixWorld.determinant()).toBeGreaterThan(0);
        }
        for (const slot of ['chest', 'legs', 'feet'] as const) {
          const part = slot === 'chest' ? arm : leg;
          const mesh = visual.armor.meshes(slot).find(piece => piece.part === part)!.base;
          expect(mesh.parent).toBe(rig[part]);
          expect(worldX(mesh)).toBeCloseTo(worldX(skinMesh(visual, part, 'base')));
        }
      }
    }
    fixture.dispose();
  });

  it('places feet at the root and keeps the canonical base model 1.8 blocks tall', () => {
    const registry = new MinecraftSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(registry, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    for (const object of [visual.rig.head, visual.rig.body, visual.rig.rightArm, visual.rig.leftArm, visual.rig.rightLeg, visual.rig.leftLeg]) {
      for (const child of object.children) if (child.name.endsWith(':outer')) child.visible = false;
    }
    visual.root.updateMatrixWorld(true);
    const baseMeshes: THREE.Object3D[] = [];
    visual.root.traverse((object) => {
      if (object.name.endsWith(':base')) baseMeshes.push(object);
    });
    const bounds = baseMeshes.reduce((box, object) => box.union(new THREE.Box3().setFromObject(object)), new THREE.Box3());
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(1.8);
    expect(bounds.max.x - bounds.min.x).toBeGreaterThan(0.8);
    visual.dispose();
    geometries.dispose();
    items.dispose();
    registry.dispose();
  });
});

const SKIN_VARIANTS = ['classic', 'slim'] as const satisfies readonly PlayerModelVariant[];
const SKIN_LAYERS = ['base', 'outer'] as const satisfies readonly PlayerSkinLayer[];

function expectSideUvFrontBack(
  geometries: PlayerSkinGeometryCache,
  part: PlayerSkinPart,
  variant: PlayerModelVariant,
  layer: PlayerSkinLayer,
  presentation: PlayerSkinPresentation = 'world',
): void {
  const geometry = geometries.get(part, variant, layer, presentation);
  const rects = playerSkinUvRects(part, variant, layer);
  const label = `${presentation}:${variant}:${part}:${layer}`;
  for (const yEdge of ['top', 'bottom'] as const) {
    expect(sideEdgeU(geometry, -1, 'front', yEdge), `${label}:-X front ${yEdge}`)
      .toBeCloseTo((rects.left.u + rects.left.width) / 64);
    expect(sideEdgeU(geometry, -1, 'back', yEdge), `${label}:-X back ${yEdge}`)
      .toBeCloseTo(rects.left.u / 64);
    expect(sideEdgeU(geometry, 1, 'front', yEdge), `${label}:+X front ${yEdge}`)
      .toBeCloseTo(rects.right.u / 64);
    expect(sideEdgeU(geometry, 1, 'back', yEdge), `${label}:+X back ${yEdge}`)
      .toBeCloseTo((rects.right.u + rects.right.width) / 64);
  }
}

describe('player skin side-face UV orientation', () => {
  it('keeps the canonical head islands and maps their front edge onto model −Z', () => {
    expect(playerSkinUvRects('head', 'classic', 'base')).toMatchObject({
      left: { u: 0, v: 8, width: 8, height: 8 },
      front: { u: 8, v: 8, width: 8, height: 8 },
      right: { u: 16, v: 8, width: 8, height: 8 },
      back: { u: 24, v: 8, width: 8, height: 8 },
    });
    expect(playerSkinUvRects('head', 'classic', 'outer')).toMatchObject({
      left: { u: 32, v: 8, width: 8, height: 8 },
      right: { u: 48, v: 8, width: 8, height: 8 },
    });

    const geometries = new PlayerSkinGeometryCache();
    const base = geometries.get('head', 'classic', 'base');
    const hat = geometries.get('head', 'classic', 'outer');
    for (const yEdge of ['top', 'bottom'] as const) {
      expect(sideEdgeU(base, -1, 'front', yEdge)).toBeCloseTo(8 / 64);
      expect(sideEdgeU(base, -1, 'back', yEdge)).toBeCloseTo(0 / 64);
      expect(sideEdgeU(base, 1, 'front', yEdge)).toBeCloseTo(16 / 64);
      expect(sideEdgeU(base, 1, 'back', yEdge)).toBeCloseTo(24 / 64);
      expect(sideEdgeU(hat, -1, 'front', yEdge)).toBeCloseTo(40 / 64);
      expect(sideEdgeU(hat, -1, 'back', yEdge)).toBeCloseTo(32 / 64);
      expect(sideEdgeU(hat, 1, 'front', yEdge)).toBeCloseTo(48 / 64);
      expect(sideEdgeU(hat, 1, 'back', yEdge)).toBeCloseTo(56 / 64);
    }
    expect(sideEdgeUv(base, -1, 'front', 'bottom')[1]).toBeCloseTo(1 - 16 / 64);
    expect(sideEdgeUv(base, -1, 'front', 'top')[1]).toBeCloseTo(1 - 8 / 64);
    expect(sideEdgeUv(hat, 1, 'back', 'top')[1]).toBeCloseTo(1 - 8 / 64);
    geometries.dispose();
  });

  it('corrects side orientation for every part, layer, classic and slim model', () => {
    const geometries = new PlayerSkinGeometryCache();
    for (const variant of SKIN_VARIANTS) {
      for (const part of SKIN_PARTS) {
        for (const layer of SKIN_LAYERS) {
          expectSideUvFrontBack(geometries, part, variant, layer);
          const definition = playerSkinPartDefinition(part, variant, layer);
          const { faceUvFlipU: _sideFlip, ...historical } = definition;
          const actual = geometries.get(part, variant, layer);
          const reference = createTexturedCuboidGeometry(historical);
          const position = actual.getAttribute('position');
          const normal = actual.getAttribute('normal');
          const uv = actual.getAttribute('uv');
          const referencePosition = reference.getAttribute('position');
          const referenceNormal = reference.getAttribute('normal');
          const referenceUv = reference.getAttribute('uv');
          expect(position.array).toEqual(referencePosition.array);
          expect(normal.array).toEqual(referenceNormal.array);
          let flippedSideTexels = 0;
          for (let index = 0; index < uv.count; index += 1) {
            expect(uv.getY(index), `${variant}:${part}:${layer}:v`).toBeCloseTo(referenceUv.getY(index));
            if (Math.abs(normal.getX(index)) === 1) {
              if (Math.abs(uv.getX(index) - referenceUv.getX(index)) > 1e-6) flippedSideTexels += 1;
            } else {
              expect(uv.getX(index), `${variant}:${part}:${layer}:non-side-u`).toBeCloseTo(referenceUv.getX(index));
            }
          }
          expect(flippedSideTexels, `${variant}:${part}:${layer}`).toBe(8);
          reference.dispose();
        }
      }
    }
    const classicFront = sideEdgeU(geometries.get('rightArm', 'classic', 'base'), 1, 'front', 'bottom');
    const slimFront = sideEdgeU(geometries.get('rightArm', 'slim', 'base'), 1, 'front', 'bottom');
    expect(classicFront).toBeCloseTo(48 / 64);
    expect(slimFront).toBeCloseTo(47 / 64);
    geometries.dispose();
  });

  it('uses the same side UV orientation on the first-person right arm', () => {
    const geometries = new PlayerSkinGeometryCache();
    for (const variant of SKIN_VARIANTS) {
      for (const layer of SKIN_LAYERS) {
        expectSideUvFrontBack(geometries, 'rightArm', variant, layer, 'firstPerson');
        const world = geometries.get('rightArm', variant, layer, 'world');
        const firstPerson = geometries.get('rightArm', variant, layer, 'firstPerson');
        for (const normalX of [-1, 1] as const) {
          for (const zEdge of ['front', 'back'] as const) {
            for (const yEdge of ['top', 'bottom'] as const) {
              expect(sideEdgeUv(firstPerson, normalX, zEdge, yEdge))
                .toEqual(sideEdgeUv(world, normalX, zEdge, yEdge));
            }
          }
        }
        expect(axisSpan(firstPerson, 'x')).not.toBeCloseTo(axisSpan(world, 'x'));
      }
    }
    expect(axisSpan(geometries.get('rightArm', 'classic', 'base', 'world'), 'x')).toBeCloseTo(4 * PLAYER_MODEL_PIXEL);
    expect(axisSpan(geometries.get('rightArm', 'classic', 'base', 'firstPerson'), 'x')).toBeCloseTo(4 * 0.04);
    expect(axisSpan(geometries.get('rightArm', 'slim', 'base', 'firstPerson'), 'x')).toBeCloseTo(3 * 0.04);
    geometries.dispose();
  });
});
