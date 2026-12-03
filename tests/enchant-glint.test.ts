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

  it('keeps a quieter stripe and scrolls the standard and tool maps together', () => {
    const standard = enchantGlintMaterial(new THREE.MeshBasicMaterial());
    const tool = enchantGlintMaterial(new THREE.MeshBasicMaterial(), 'tool');
    const image = standard.map!.image as { data?: Uint8Array };
    const data = image.data;
    expect(data).toBeTruthy();
    expect(data![3]).toBe(GLINT_STRIPE_ALPHA);
    expect(data![3 + 3 * 4]).toBe(GLINT_FIELD_ALPHA);
    expect(data![0]).toBeLessThan(170);
    expect(data![2]).toBeGreaterThan(data![0]!);
    expect(standard.map).not.toBe(tool.map);
    expect(standard.map!.rotation).toBe(0);
    expect(tool.map!.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    const beforeStandard = standard.map!.offset.x;
    const beforeTool = tool.map!.offset.x;
    tickEnchantGlint(1);
    const moved = (after: number, before: number) => (after - before + 1) % 1;
    expect(moved(standard.map!.offset.x, beforeStandard)).toBeCloseTo(GLINT_SCROLL_SPEED);
    expect(moved(tool.map!.offset.x, beforeTool)).toBeCloseTo(GLINT_SCROLL_SPEED);
    expect(standard.map!.rotation).toBe(0);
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
    expect(glintMaterial.map!.rotation).toBe(0);

    const tool = items.createItemModel(ItemId.DiamondPickaxe);
    setEnchantGlint(tool, true);
    const toolMesh = tool.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
    const toolGlint = glintOf(toolMesh)!;
    expect((toolGlint.material as THREE.MeshBasicMaterial).map!.rotation).toBeCloseTo(GLINT_TOOL_ROTATION);
    expect((toolGlint.material as THREE.MeshBasicMaterial).depthFunc).toBe(THREE.EqualDepth);
    expect(glintMaterial.map!.rotation).toBe(0);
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
    expect(rule).toContain('mask-mode: alpha');
    expect(rule).toContain('mask-size: 100% 100%');
    expect(rule).toContain('mask-repeat: no-repeat');
    expect(rule).toContain('rgba(176, 140, 214, 0.34)');
    expect(rule).toContain('enchant-glint-shift 2.9s');
    expect(rule).not.toContain('inset:');
    expect(rule).not.toContain('0.62');
    expect(STYLE).toContain('#hotbar .slot .enchant-glint');
    expect(STYLE).toContain('width: 84%');
    expect(STYLE).toContain('.mc-enchant-preview .enchant-glint');
    expect(STYLE).toContain('width: var(--mc-item)');
  });
});
