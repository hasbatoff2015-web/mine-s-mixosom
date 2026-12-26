import * as THREE from 'three';
import { cloneOwnedEntityMaterial, findEntityLight } from './worldLighting';

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
interface Batch {
  sources: Set<Part>;
  instances?: THREE.InstancedMesh;
}

/** Sources remain the authoritative scene graph for motion, picking and effects.
 * Three has updated world matrices by Scene.onBeforeRender, before projection. */
export class EntityBatches {
  private readonly batches = new Map<string, Batch>();
  private readonly membership = new Map<THREE.Object3D, { key: string; part: Part }[]>();
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly visible: Part[] = [];
  private readonly hidden: Part[] = [];
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Object3D) {}

  track(root: THREE.Object3D): void {
    this.remove(root);
    if (root.userData.enchanted) return;
    const entries: { key: string; part: Part }[] = [];
    root.traverse(child => {
      if (!(child instanceof THREE.Mesh) || child.children.length || child instanceof THREE.InstancedMesh) return;
      const material = child.material;
      if (!(material instanceof THREE.MeshBasicMaterial) || material.transparent || !material.depthWrite
        || material.opacity !== 1 || child.renderOrder !== 0 || child.layers.mask !== 1) return;
      const key = child.geometry.id + '/' + material.uuid;
      let batch = this.batches.get(key);
      if (!batch) this.batches.set(key, batch = { sources: new Set() });
      batch.sources.add(child);
      entries.push({ key, part: child });
    });
    if (entries.length) this.membership.set(root, entries);
  }

  remove(root: THREE.Object3D): void {
    const entries = this.membership.get(root);
    if (!entries) return;
    for (const { key, part } of entries) {
      const batch = this.batches.get(key)!;
      batch.sources.delete(part);
      if (!batch.sources.size) {
        this.release(batch);
        this.batches.delete(key);
      }
    }
    this.membership.delete(root);
  }

  begin(camera: THREE.Camera): void {
    if (!this.batches.size || !camera.layers.isEnabled(0)) return;
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const batch of this.batches.values()) {
      if (batch.sources.size < 2) continue;
      const visible = this.visible;
      for (const part of batch.sources) {
        if (!part.material.visible || !this.inScene(part)) continue;
        if (part.frustumCulled && !this.frustum.intersectsObject(part)) continue;
        visible.push(part);
      }
      if (visible.length >= 2) {
        const mesh = this.reserve(batch, visible[0]!, visible.length);
        mesh.count = visible.length;
        mesh.visible = true;
        for (let i = 0; i < visible.length; i++) {
          const part = visible[i]!;
          mesh.setMatrixAt(i, part.matrixWorld);
          const light = findEntityLight(part);
          mesh.setColorAt(i, this.color.setRGB(light.x, light.y, light.z));
          part.visible = false;
          this.hidden.push(part);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
      visible.length = 0;
    }
  }

  end(): void {
    for (const part of this.hidden) part.visible = true;
    this.hidden.length = 0;
    for (const batch of this.batches.values()) {
      if (batch.instances) batch.instances.visible = false;
    }
  }

  dispose(): void {
    this.end();
    for (const batch of this.batches.values()) this.release(batch);
    this.batches.clear();
    this.membership.clear();
  }

  private inScene(part: Part): boolean {
    let node: THREE.Object3D | null = part;
    while (node && node !== this.scene && node.visible) node = node.parent;
    return node === this.scene;
  }

  private reserve(batch: Batch, part: Part, count: number): THREE.InstancedMesh {
    if (batch.instances && batch.instances.instanceMatrix.count >= count) return batch.instances;
    this.release(batch);
    // Keep an independent identity uEntityLight. The standard instanceColor
    // attribute carries the per-source light; ordinary draws still use their uniform.
    const material = cloneOwnedEntityMaterial(part.material);
    material.customProgramCacheKey = part.material.customProgramCacheKey;
    const mesh = new THREE.InstancedMesh(part.geometry, material, THREE.MathUtils.ceilPowerOfTwo(count));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, this.color);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    // Each original bounding sphere was culled before compaction.
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return batch.instances = mesh;
  }

  private release(batch: Batch): void {
    batch.instances?.removeFromParent();
    if (batch.instances) {
      batch.instances.dispose();
      (batch.instances.material as THREE.Material).dispose();
      batch.instances = undefined;
    }
  }
}
