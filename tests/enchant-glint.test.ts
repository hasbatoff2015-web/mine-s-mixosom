import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ItemId } from '../src/items';
import { FirstPersonRenderer } from '../src/rendering/FirstPersonRenderer';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import {
  GLINT_FIELD_ALPHA,
  GLINT_SCROLL_SPEED,
  GLINT_STRIPE_ALPHA,
  GLINT_TOOL_ROTATION,
  enchantGlintMaterial,
  setEnchantGlint,
  tickEnchantGlint,
} from '../src/rendering/EnchantedGlint';

const STYLE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/style.css'), 'utf8');

function glintOf(mesh: THREE.Object3D): THREE.Mesh | undefined {
  return mesh.children.find((child) => child.name === 'enchant-glint') as THREE.Mesh | undefined;
}

function heldGlintMap(view: FirstPersonRenderer): THREE.Texture {
  let map: THREE.Texture | undefined;
  view.root.traverse((object) => {
    const node = object as THREE.Mesh;
    if (node.isMesh && node.name === 'enchant-glint') map = (node.material as THREE.MeshBasicMaterial).map ?? undefined;
  });
  if (!map) throw new Error('missing held glint');
  return map;
}

/** Screen angle of the glint bands after the real idle first-person pose. Canvas flipY mirrors V. */
function firstPersonStripeAngle(view: FirstPersonRenderer): number {
  const theta = heldGlintMap(view).rotation;
  let mesh: THREE.Mesh | undefined;
  view.root.traverse((object) => {
    const node = object as THREE.Mesh;
    if (node.isMesh && node.name.includes('generated')) mesh = node;
  });
  if (!mesh) throw new Error('missing held mesh');
  mesh.updateWorldMatrix(true, true);
  view.camera.updateMatrixWorld();
  view.camera.updateProjectionMatrix();
  const depth = mesh.geometry.getAttribute('position').getZ(0);
  const project = (x: number, y: number) => new THREE.Vector3(x, y, depth).applyMatrix4(mesh!.matrixWorld).project(view.camera);
  const phase = (u: number, v: number) => {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const u2 = c * (u - 0.5) + s * (v - 0.5) + 0.5;
    const v2 = -s * (u - 0.5) + c * (v - 0.5) + 0.5;
    return u2 - v2;
  };
  const h = 0.05;
  const samples: Array<[number, number]> = [[0, 0], [h, 0], [0, h]];
  const scr = samples.map(([x, y]) => project(x, y));
  const ph = samples.map(([x, y]) => phase(x + 0.5, y + 0.5));
  const sx = scr[1]!.x - scr[0]!.x;
  const sy = scr[1]!.y - scr[0]!.y;
  const tx = scr[2]!.x - scr[0]!.x;
  const ty = scr[2]!.y - scr[0]!.y;
  const dpx = ph[1]! - ph[0]!;
  const dpy = ph[2]! - ph[0]!;
  const det = sx * ty - sy * tx;
  const gxs = (dpx * ty - dpy * sy) / det;
  const gys = (sx * dpy - tx * dpx) / det;
  let degrees = Math.atan2(gxs, -gys) * 180 / Math.PI;
  if (degrees > 90) degrees -= 180;
  if (degrees < -90) degrees += 180;
  return degrees;
}

describe('enchant glint depth pass', () => {
  it('draws only where the source depth matches and keeps each surface offset', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const flat = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ alphaTest: 0.08, depthWrite: true }));
    const biased = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      alphaTest: 0.08,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }));
    const root = new THREE.Group();
    root.add(flat, biased);
    setEnchantGlint(root, true);

    const flatGlint = glintOf(flat)!;
    const biasedGlint = glintOf(biased)!;
    const flatMaterial = flatGlint.material as THREE.MeshBasicMaterial;
    const biasedMaterial = biasedGlint.material as THREE.MeshBasicMaterial;
    expect(flatGlint.geometry).toBe(flat.geometry);
    expect(biasedGlint.geometry).toBe(biased.geometry);
    expect(flatGlint.position.toArray()).toEqual([0, 0, 0]);
    expect(biasedGlint.position.toArray()).toEqual([0, 0, 0]);
    expect(flatGlint.renderOrder).toBeGreaterThan(flat.renderOrder);
    expect(flatMaterial.depthFunc).toBe(THREE.EqualDepth);
    expect(flatMaterial.depthTest).toBe(true);
    expect(flatMaterial.depthWrite).toBe(false);
    expect(flatMaterial.polygonOffset).toBe(false);
    expect(biasedMaterial.depthFunc).toBe(THREE.EqualDepth);
    expect(biasedMaterial.depthWrite).toBe(false);
    expect(biasedMaterial.polygonOffset).toBe(true);
    expect(biasedMaterial.polygonOffsetFactor).toBe(-2);
    expect(biasedMaterial.polygonOffsetUnits).toBe(-2);
    expect(flatMaterial).not.toBe(biasedMaterial);
    expect(flatMaterial.map).toBe(biasedMaterial.map);

    (flat.material as THREE.MeshBasicMaterial).polygonOffset = true;
    (flat.material as THREE.MeshBasicMaterial).polygonOffsetFactor = -4;
    (flat.material as THREE.MeshBasicMaterial).polygonOffsetUnits = -4;
    setEnchantGlint(root, true);
    const refreshed = glintOf(flat)!.material as THREE.MeshBasicMaterial;
    expect(refreshed.polygonOffsetFactor).toBe(-4);
    expect((glintOf(biased)!.material as THREE.MeshBasicMaterial).polygonOffsetFactor).toBe(-2);

    setEnchantGlint(root, false);
    expect(glintOf(flat)).toBeUndefined();
    expect(glintOf(biased)).toBeUndefined();
    geometry.dispose();
  });

  it('keeps the saturated stripe and the slower shared scroll', () => {
    const standard = enchantGlintMaterial(new THREE.MeshBasicMaterial());
    const tool = enchantGlintMaterial(new THREE.MeshBasicMaterial(), 'tool');
    const image = standard.map!.image as { data?: Uint8Array };
    const data = image.data;
    expect(data).toBeTruthy();
    expect(GLINT_SCROLL_SPEED).toBeCloseTo(0.07);
    expect(GLINT_STRIPE_ALPHA).toBe(150);
    expect(GLINT_FIELD_ALPHA).toBe(28);
    expect([data![0], data![1], data![2], data![3]]).toEqual([186, 120, 255, 150]);
    expect(data![5 * 4 + 3]).toBe(28);
    expect(standard.map).not.toBe(tool.map);
    expect(standard.map!.rotation).toBe(0);
    expect(tool.map!.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect(tool.map!.rotation).toBeLessThan(0);
    const beforeStandard = standard.map!.offset.x;
    const beforeTool = tool.map!.offset.x;
    const versions = [standard.map!.version, tool.map!.version];
    tickEnchantGlint(1);
    expect([standard.map!.version, tool.map!.version]).toEqual(versions);
    const moved = (after: number, before: number) => (after - before + 1) % 1;
    expect(moved(standard.map!.offset.x, beforeStandard)).toBeCloseTo(0.07);
    expect(moved(tool.map!.offset.x, beforeTool)).toBeCloseTo(0.07);
    expect(standard.map!.rotation).toBe(0);
  });

  it('tilts tool glint to about 45 degrees in the idle first-person frame', () => {
    const items = new ItemVisualFactory();
    const glintMap = (model: THREE.Object3D): THREE.Texture => {
      const mesh = model.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
      return (glintOf(mesh)!.material as THREE.MeshBasicMaterial).map!;
    };
    const tools = [ItemId.IronPickaxe, ItemId.IronAxe, ItemId.IronShovel, ItemId.IronHoe];
    let toolMap: THREE.Texture | undefined;
    for (const itemId of tools) {
      const model = items.createItemModel(itemId);
      expect(model.userData.itemGlintVariant).toBe('tool');
      setEnchantGlint(model, true);
      const map = glintMap(model);
      toolMap ??= map;
      expect(map).toBe(toolMap);
      expect(map.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    }
    for (const itemId of [ItemId.WoodenSword, ItemId.IronSword, ItemId.DiamondSword, ItemId.GodSword]) {
      const model = items.createItemModel(itemId);
      expect(model.userData.itemGlintVariant).toBe('tool');
      setEnchantGlint(model, true);
      const map = glintMap(model);
      expect(map).toBe(toolMap);
      expect(map.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    }
    const bow = items.createItemModel(ItemId.Bow);
    expect(bow.userData.itemGlintVariant).toBe('standard');
    setEnchantGlint(bow, true);
    const bowMap = glintMap(bow);
    expect(bowMap.rotation).toBe(0);
    expect(bowMap).not.toBe(toolMap);
    expect(enchantGlintMaterial().map).toBe(bowMap);
    expect(enchantGlintMaterial().map!.rotation).toBe(0);

    const view = new FirstPersonRenderer(items, { freezeIdleMotion: true });
    const frame = {
      onGround: true, movementSpeed: 0, sprinting: false, mining: false, visible: true, bowCharge: 0, foodUseProgress: 0,
    };
    view.setHeldItems(ItemId.IronPickaxe, true);
    view.update(0.05, frame);
    expect(heldGlintMap(view).rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect(Math.abs(Math.abs(firstPersonStripeAngle(view)) - 45)).toBeLessThan(2);
    view.setHeldItems(ItemId.IronSword, true);
    view.update(0.05, frame);
    expect(heldGlintMap(view).rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect(heldGlintMap(view)).toBe(toolMap);
    expect(Math.abs(Math.abs(firstPersonStripeAngle(view)) - 45)).toBeLessThan(2);
    view.dispose();
    items.dispose();
  });

  it('masks a generated held item, a remote hand, and every dropped copy', () => {
    const items = new ItemVisualFactory();
    const held = items.createItemModel(ItemId.IronSword);
    setEnchantGlint(held, true);
    const heldMesh = held.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
    const heldGlint = glintOf(heldMesh)!;
    const source = heldMesh.material as THREE.MeshBasicMaterial;
    const glintMaterial = heldGlint.material as THREE.MeshBasicMaterial;
    expect(source.alphaTest).toBeGreaterThan(0);
    expect(source.depthWrite).toBe(true);
    expect(glintMaterial.depthFunc).toBe(THREE.EqualDepth);
    expect(glintMaterial.depthWrite).toBe(false);
    expect(glintMaterial.polygonOffset).toBe(source.polygonOffset);
    expect(heldGlint.geometry).toBe(heldMesh.geometry);
    expect(glintMaterial.map!.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect(enchantGlintMaterial().map!.rotation).toBe(0);
    expect(enchantGlintMaterial().map).not.toBe(glintMaterial.map);

    const tool = items.createItemModel(ItemId.DiamondPickaxe);
    setEnchantGlint(tool, true);
    const toolMesh = tool.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
    const toolGlint = glintOf(toolMesh)!;
    expect((toolGlint.material as THREE.MeshBasicMaterial).map).toBe(glintMaterial.map);
    expect((toolGlint.material as THREE.MeshBasicMaterial).map!.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect((toolGlint.material as THREE.MeshBasicMaterial).depthFunc).toBe(THREE.EqualDepth);
    expect(enchantGlintMaterial().map!.rotation).toBe(0);
    setEnchantGlint(tool, false);
    expect(glintOf(toolMesh)).toBeUndefined();

    const view = new FirstPersonRenderer(items);
    view.setHeldItems(ItemId.DiamondPickaxe, true);
    let firstPersonGlint = 0;
    view.root.traverse((node) => {
      if (node.name === 'enchant-glint') firstPersonGlint += 1;
    });
    expect(firstPersonGlint).toBe(1);
    view.setHeldItems(ItemId.DiamondPickaxe, false);
    firstPersonGlint = 0;
    view.root.traverse((node) => {
      if (node.name === 'enchant-glint') firstPersonGlint += 1;
    });
    expect(firstPersonGlint).toBe(0);

    const dropped = items.createDroppedItemVisual(ItemId.IronSword, 20, true);
    const copies = dropped.children.length;
    expect(copies).toBeGreaterThan(1);
    for (const copy of dropped.children) {
      const mesh = copy.children.find((child) => (child as THREE.Mesh).isMesh && child.name !== 'enchant-glint') as THREE.Mesh;
      const glint = glintOf(mesh)!;
      expect((glint.material as THREE.MeshBasicMaterial).depthFunc).toBe(THREE.EqualDepth);
      expect((glint.material as THREE.MeshBasicMaterial).map!.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
      expect(glint.geometry).toBe(mesh.geometry);
    }
    items.updateDroppedItemVisual(dropped, ItemId.IronSword, 20, false);
    for (const copy of dropped.children) {
      const mesh = copy.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
      expect(glintOf(mesh)).toBeUndefined();
    }
    view.dispose();
    items.dispose();
  });
});

describe('enchant glint icon mask', () => {
  it('sizes the css mask to the icon instead of the slot', () => {
    const rule = STYLE.slice(STYLE.indexOf('.enchant-glint {'), STYLE.indexOf('@keyframes enchant-glint-shift'));
    expect(rule).toContain('mask-image: var(--enchant-mask)');
    expect(rule).toContain('z-index: 1');
    expect(rule).toContain('mask-mode: alpha');
    const enchanted = STYLE.slice(STYLE.indexOf('.slot.enchanted,'), STYLE.indexOf('.enchant-glint {'));
    expect(enchanted).not.toContain('overflow');
    expect(STYLE).toMatch(/\.slot \{\s*position:\s*relative;[\s\S]*?padding:\s*0;/);
    expect(rule).toContain('mask-size: 100% 100%');
    expect(rule).toContain('mask-repeat: no-repeat');
    expect(rule).toContain('rgba(196, 130, 255, 0.62)');
    expect(rule).toContain('enchant-glint-shift 2.9s');
    expect(rule).toContain('background-size: 16px 16px');
    expect(rule).not.toContain('inset:');
    expect(rule).not.toContain('0.34');
    expect(STYLE).toContain('.mc-panel .mc-slot[data-slot="result"]');
    expect(STYLE).toContain('width: calc(24px * var(--mc-ui-scale))');
    expect(STYLE).toContain('.mc-panel[data-container-kind="enchanting-table"] .mc-enchant-output .mc-slot[data-slot="result"]');
    expect(STYLE).toContain('#hotbar .slot .enchant-glint');
    expect(STYLE).toContain('width: 84%');
    expect(STYLE).toContain('.mc-enchant-preview .enchant-glint');
    expect(STYLE).toContain('width: var(--mc-item)');
  });
});
