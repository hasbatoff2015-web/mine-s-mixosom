import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ThreeEntityHost } from '../src/entities/ThreeEntityHost';
import { setEntityLight } from '../src/rendering/worldLighting';

const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);

it('compacts visible drops, retaining per-copy matrices, light and fallback state', () => {
  const scene = new THREE.Scene();
  const host = new ThreeEntityHost(scene);
  const items = [0, 1, 200].map(x => {
    const item = host.createDroppedItem('apple', 1) as THREE.Group;
    item.position.set(x, 0, -5);
    item.rotation.y = x * 0.5;
    setEntityLight(item, [x, 0.25, 0.5]);
    host.attach(item);
    return item;
  });
  const batches = () => scene.children.filter(o => o instanceof THREE.InstancedMesh) as THREE.InstancedMesh[];
  scene.updateMatrixWorld();
  host.batches.begin(camera);
  const mesh = batches()[0]!;
  expect(mesh.count).toBe(2);
  expect(mesh.instanceColor!.getX(0)).toBe(0);
  expect(mesh.instanceColor!.getX(1)).toBe(1);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(1, matrix);
  expect(matrix.elements).toEqual(items[1]!.children[0]!.children[0]!.matrixWorld.elements.map(Math.fround));
  expect(items[0]!.children[0]!.children[0]!.visible).toBe(false);
  host.batches.end();
  expect(items[0]!.children[0]!.children[0]!.visible).toBe(true);
  host.updateDroppedItem(items[0]!, 'apple', 64);
  scene.updateMatrixWorld();
  host.batches.begin(camera);
  expect(batches()[0]!.count).toBe(items[0]!.children.length + 1);
  host.batches.end();
  for (const item of items) host.detach(item);
  expect(batches()).toHaveLength(0);
  host.dispose();
});

it('keeps translucent and enchanted stacks on their original render path', () => {
  const scene = new THREE.Scene();
  const host = new ThreeEntityHost(scene);
  for (let i = 0; i < 2; i++) {
    for (const item of [host.createDroppedItem('glass', 1), host.createDroppedItem('apple', 1, true)]) {
      host.setPosition(item, i, 0, -5);
      host.attach(item);
    }
  }
  scene.updateMatrixWorld();
  host.batches.begin(camera);
  expect(scene.children.some(o => o instanceof THREE.InstancedMesh)).toBe(false);
  host.batches.end();
  host.dispose();
});
