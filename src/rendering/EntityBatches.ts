import * as THREE from 'three';
import { SkinArray } from './player/SkinArray';
import type { PlayerVisual } from './player/PlayerVisual';
import { cloneOwnedEntityMaterial, findEntityLight } from './worldLighting';

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
interface Batch {
  sources: Set<Part>;
  sharedMaterial: boolean;
  instances?: THREE.InstancedMesh;
  skin?: boolean;
  layer?: THREE.InstancedBufferAttribute;
  glint?: { material: THREE.Material; renderOrder: number };
  overlay?: THREE.InstancedMesh;
}

/** Sources remain the authoritative scene graph for motion, picking and effects.
 * Three has updated world matrices by Scene.onBeforeRender, before projection. */
export class EntityBatches {
  private readonly batches = new Map<string, Batch>();
  private readonly players = new Map<PlayerVisual, { rig: number; hands: number }>();
  private skins?: SkinArray;
  private readonly indices: number[] = [];
  private readonly membership = new Map<THREE.Object3D, { key: string; part: Part }[]>();
  private readonly frustum = new THREE.Frustum();
  private readonly relative = new THREE.Matrix4();
  private readonly projection = new THREE.Matrix4();
  private readonly visible: Part[] = [];
  private readonly hidden: Part[] = [];
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Object3D) {}

  track(root: THREE.Object3D, mob = false): void {
    this.remove(root);
    if (root.userData.enchanted) return;
    const entries: { key: string; part: Part }[] = [];
    root.traverse(child => {
      if (!(child instanceof THREE.Mesh) || child.children.length || child instanceof THREE.InstancedMesh) return;
      const material = child.material;
      if (!(material instanceof THREE.MeshBasicMaterial) || material.transparent || !material.depthWrite
        || material.opacity !== 1 || child.renderOrder !== 0 || child.layers.mask !== 1) return;
      const template = material.userData.entityTemplate;
      if (mob && !template) return;
      const key = child.geometry.id + '/' + (mob ? template + '/' + material.customProgramCacheKey() : material.uuid);
      let batch = this.batches.get(key);
      if (!batch) this.batches.set(key, batch = { sources: new Set(), sharedMaterial: !mob });
      batch.sources.add(child);
      entries.push({ key, part: child });
    });
    if (entries.length) this.membership.set(root, entries);
  }

  trackPlayer(visual: PlayerVisual): void {
    this.players.set(visual, { rig: -1, hands: -1 });
  }

  removePlayer(visual: PlayerVisual): void {
    this.players.delete(visual);
    this.remove(visual.rig.heldItem);
    this.remove(visual.rig.offhandItem);
    this.remove(visual.root);
    if (!this.players.size) {
      this.skins?.dispose();
      this.skins = undefined;
    }
  }

  // Re-index on equipment/model changes, never on a pose change. Use only
  // canonical shells with a known material and an optional matching glint.
  private indexPlayer(root: THREE.Group, held = false): void {
    this.remove(root);
    const entries: { key: string; part: Part }[] = [];
    root.traverse(child => {
      if (!(child instanceof THREE.Mesh) || !child.visible) return;
      const skin = child.geometry.name.startsWith('player-skin:') && child.name.startsWith('player:');
      if (held ? !child.name.startsWith('item-model:') : !skin && !child.name.startsWith('player-armor:')) return;
      const material = child.material;
      if (!(material instanceof THREE.MeshBasicMaterial) || material.transparent || !material.depthWrite
        || !material.map || material.opacity !== 1 || child.layers.mask !== 1) return;
      const glint = child.children.find(c => c.visible);
      if (glint && (!(glint instanceof THREE.Mesh) || glint.name !== 'enchant-glint'
        || glint.geometry !== child.geometry || child.children.length !== 1)) return;
      const surface = held ? material.uuid : skin ? 'skin' : material.map.id;
      const key = `player/${child.geometry.id}/${surface}/${child.renderOrder}/` +
        `${material.polygonOffsetFactor}/${material.polygonOffsetUnits}/${glint?.material.uuid ?? '-'}`;
      let batch = this.batches.get(key);
      if (!batch) this.batches.set(key, batch = {
        sources: new Set(), sharedMaterial: held, skin,
        glint: glint && { material: glint.material, renderOrder: glint.renderOrder },
      });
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
    for (const [visual, revision] of this.players) {
      if (revision.rig !== visual.batchRevision) {
        this.indexPlayer(visual.root);
        revision.rig = visual.batchRevision;
      }
      if (revision.hands !== visual.handRevision) {
        this.indexPlayer(visual.rig.heldItem, true);
        this.indexPlayer(visual.rig.offhandItem, true);
        revision.hands = visual.handRevision;
      }
    }
    if (!this.batches.size || !camera.layers.isEnabled(0)) return;
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const batch of this.batches.values()) {
      if (batch.sources.size < 2) continue;
      const visible = this.visible;
      for (const part of batch.sources) {
        if (!part.material.visible || !this.inScene(part)) continue;
        if (part.frustumCulled && !this.frustum.intersectsObject(part)) {
          // Avoid a second projection test by Three. Restore even culled
          // leaves after this pass, so movement and picking remain live.
          part.visible = false;
          this.hidden.push(part);
          continue;
        }
        if (batch.skin) {
          if (typeof document === 'undefined') continue;
          const layer = (this.skins ??= new SkinArray()).layer(part.material.map!);
          if (layer < 0) continue;
          this.indices[visible.length] = layer;
        }
        visible.push(part);
      }
      // Three can reuse a shared drop uniform across consecutive draws.
      // Keep that path when the visible copies span different light levels.
      if (visible.length >= 2 && (!batch.sharedMaterial || this.uniformLight(visible))) {
        const mesh = this.reserve(batch, visible[0]!, visible.length);
        // Keep float translations camera-relative even far from spawn.
        mesh.matrixWorld.copyPosition(camera.matrixWorld);
        const origin = camera.matrixWorld.elements;
        mesh.count = visible.length;
        mesh.visible = true;
        for (let i = 0; i < visible.length; i++) {
          const part = visible[i]!;
          const elements = this.relative.copy(part.matrixWorld).elements;
          elements[12] -= origin[12];
          elements[13] -= origin[13];
          elements[14] -= origin[14];
          mesh.setMatrixAt(i, this.relative);
          batch.layer?.setX(i, this.indices[i]!);
          const light = findEntityLight(part);
          mesh.setColorAt(i, this.color.setRGB(light.x, light.y, light.z));
          part.visible = false;
          this.hidden.push(part);
        }
        if (batch.overlay) {
          batch.overlay.matrixWorld.copy(mesh.matrixWorld);
          batch.overlay.count = mesh.count;
          batch.overlay.visible = true;
        }
        if (batch.layer) batch.layer.needsUpdate = true;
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
      if (batch.overlay) batch.overlay.visible = false;
    }
  }

  dispose(): void {
    this.end();
    for (const batch of this.batches.values()) this.release(batch);
    this.batches.clear();
    this.membership.clear();
    this.players.clear();
    this.skins?.dispose();
    this.skins = undefined;
  }

  private uniformLight(parts: Part[]): boolean {
    const light = findEntityLight(parts[0]!);
    for (let i = 1; i < parts.length; i++) {
      if (!light.equals(findEntityLight(parts[i]!))) return false;
    }
    return true;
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
    const capacity = THREE.MathUtils.ceilPowerOfTwo(count);
    let geometry = part.geometry;
    if (batch.skin) {
      this.skins!.bind(material);
      // The layer buffer belongs to this batch, never to the shared cuboid.
      geometry = geometry.clone();
      batch.layer = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
      batch.layer.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('skinLayer', batch.layer);
    }
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, this.color);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    // Each original bounding sphere was culled before compaction.
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = part.renderOrder;
    this.scene.add(mesh);
    if (batch.glint) {
      // EqualDepth requires identical vertex transforms. Share the instance
      // buffer between both draws, including camera-relative translation.
      const overlay = new THREE.InstancedMesh(part.geometry, batch.glint.material, 0);
      overlay.instanceMatrix = mesh.instanceMatrix;
      overlay.renderOrder = batch.glint.renderOrder;
      overlay.frustumCulled = false;
      overlay.matrixAutoUpdate = false;
      this.scene.add(overlay);
      batch.overlay = overlay;
    }
    return batch.instances = mesh;
  }

  private release(batch: Batch): void {
    if (batch.overlay) {
      batch.overlay.removeFromParent();
      batch.overlay.dispose();
      batch.overlay = undefined;
    }
    batch.instances?.removeFromParent();
    if (batch.instances) {
      if (batch.skin) {
        batch.instances.geometry.dispose();
        batch.layer = undefined;
      }
      batch.instances.dispose();
      (batch.instances.material as THREE.Material).dispose();
      batch.instances = undefined;
    }
  }
}
