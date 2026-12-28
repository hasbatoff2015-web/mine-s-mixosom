import * as THREE from 'three';
import { blockKey } from '../core/constants';
import { createMobModel } from '../entities/mobModels';
import { VoxelVisualFactory } from '../entities/voxelVisuals';
import type { VoxelWorld } from '../world/World';
import { spawnerMobKindForBlock, type SpawnerMobKind } from '../spawners/spawnerRegistry';
import { spawnerPreviewMobTexturePaths } from './ItemVisualFactory';
import { TextureAtlas } from './TextureAtlas';
import {
  applySampledEntityLight,
  bindEntityLightReceiver,
  createEntityMaterial,
  worldDaylightUniform,
} from './worldLighting';
import {
  MOB_SPAWNER_CUBOIDS,
  SPAWNER_PREVIEW_BOB,
  SPAWNER_PREVIEW_CENTER_Y,
  SPAWNER_PREVIEW_MAX_HEIGHT,
  SPAWNER_PREVIEW_MAX_WIDTH,
  fitSpawnerPreview,
  mergeSpawnerGeometries,
} from './mobSpawnerGeometry';

export interface SpawnerRenderCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly block: number;
  readonly delayTicks?: number;
  readonly delaySpan?: number;
  readonly flashTicks?: number;
}

interface SpawnerInstance {
  readonly key: string;
  kind: SpawnerMobKind;
  readonly group: THREE.Group;
  readonly preview: THREE.Group;
  yaw: number;
  bob: number;
  flash: number;
}

const SPIN = 1.15;
const PARTICLE_CAP = 96;

interface FlameSpeck {
  x: number;
  y: number;
  z: number;
  angle: number;
  radius: number;
  rise: number;
  spin: number;
  life: number;
  smoke: boolean;
}

function visualRandom(): number {
  return Math.random();
}

export class MobSpawnerRenderer {
  readonly group = new THREE.Group();
  private readonly visuals = new VoxelVisualFactory();
  private readonly baseGeometry: THREE.BufferGeometry;
  private readonly metalGeometry: THREE.BufferGeometry;
  private readonly topGeometry: THREE.BufferGeometry;
  private readonly materials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly instances = new Map<string, SpawnerInstance>();
  private readonly particleGeometry = new THREE.BufferGeometry();
  private readonly particlePositions = new Float32Array(PARTICLE_CAP * 3);
  private readonly particleColors = new Float32Array(PARTICLE_CAP * 3);
  private readonly particleMaterial: THREE.PointsMaterial;
  private readonly specks: FlameSpeck[] = [];

  constructor() {
    this.group.name = 'mob-spawners';
    this.baseGeometry = mergeSpawnerGeometries(MOB_SPAWNER_CUBOIDS.filter((part) => part.texture === 'base'));
    this.metalGeometry = mergeSpawnerGeometries(MOB_SPAWNER_CUBOIDS.filter((part) => part.texture === 'metal'));
    this.topGeometry = mergeSpawnerGeometries(MOB_SPAWNER_CUBOIDS.filter((part) => part.texture === 'top'));
    this.materialFor('block/mob_spawner_base');
    this.materialFor('block/mob_spawner_metal');
    this.materialFor('block/mob_spawner_top');
    void this.visuals.preload(spawnerPreviewMobTexturePaths());
    this.particleGeometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeometry.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    this.particleMaterial = new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.058,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(this.particleGeometry, this.particleMaterial);
    points.frustumCulled = false;
    points.renderOrder = 2;
    this.group.add(points);
  }

  get instanceCount(): number {
    return this.instances.size;
  }

  get particleCount(): number {
    return this.specks.length;
  }

  particleWorldPositions(): Array<{ x: number; y: number; z: number }> {
    return this.specks.map((speck) => ({
      x: speck.x + Math.cos(speck.angle) * speck.radius,
      y: speck.y,
      z: speck.z + Math.sin(speck.angle) * speck.radius,
    }));
  }

  previewBounds(key: string): THREE.Box3 | undefined {
    const instance = this.instances.get(key);
    if (!instance) return undefined;
    instance.group.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(instance.preview);
  }

  sync(cells: readonly SpawnerRenderCell[], dtSeconds: number, world?: VoxelWorld): void {
    const seen = new Set<string>();
    const dt = Math.max(0, Math.min(0.1, dtSeconds));
    for (const cell of cells) {
      const kind = spawnerMobKindForBlock(cell.block);
      if (!kind) continue;
      const key = blockKey(cell.x, cell.y, cell.z);
      seen.add(key);
      let instance = this.instances.get(key);
      if (instance && instance.kind !== kind) {
        this.disposeInstance(instance);
        this.instances.delete(key);
        instance = undefined;
      }
      if (!instance) {
        instance = this.createInstance(key, kind);
        this.instances.set(key, instance);
        this.group.add(instance.group);
      }
      instance.group.position.set(cell.x + 0.5, cell.y, cell.z + 0.5);
      instance.yaw += dt * SPIN;
      instance.bob += dt * 2.1;
      instance.preview.rotation.y = instance.yaw;
      instance.preview.position.y = Math.sin(instance.bob) * SPAWNER_PREVIEW_BOB;
      instance.flash = Math.max(instance.flash, (cell.flashTicks ?? 0) > 0 ? 1 : 0);
      if (instance.flash > 0) instance.flash = Math.max(0, instance.flash - dt * 3);
      if (world) {
        applySampledEntityLight(
          instance.group,
          world,
          cell.x + 0.5,
          cell.y,
          cell.z + 0.5,
          0.7,
          worldDaylightUniform.value,
        );
      }
      this.emitFlames(cell.x + 0.5, cell.y, cell.z + 0.5, dt, instance.flash);
    }
    for (const [key, instance] of this.instances) {
      if (seen.has(key)) continue;
      this.disposeInstance(instance);
      this.instances.delete(key);
    }
    this.stepParticles(dt);
  }

  dispose(): void {
    for (const instance of this.instances.values()) this.disposeInstance(instance);
    this.instances.clear();
    this.group.clear();
    this.baseGeometry.dispose();
    this.metalGeometry.dispose();
    this.topGeometry.dispose();
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();
    for (const material of this.materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.materials.clear();
    this.visuals.dispose();
  }

  private createInstance(key: string, kind: SpawnerMobKind): SpawnerInstance {
    const group = new THREE.Group();
    group.name = `mob-spawner:${key}`;
    const base = new THREE.Mesh(this.baseGeometry, this.materialFor('block/mob_spawner_base'));
    const metal = new THREE.Mesh(this.metalGeometry, this.materialFor('block/mob_spawner_metal'));
    const top = new THREE.Mesh(this.topGeometry, this.materialFor('block/mob_spawner_top'));
    bindEntityLightReceiver(base);
    bindEntityLightReceiver(metal);
    bindEntityLightReceiver(top);
    group.add(base, metal, top);
    const model = createMobModel(this.visuals, kind);
    const root = model.root as unknown as THREE.Object3D;
    fitSpawnerPreview(root, SPAWNER_PREVIEW_MAX_HEIGHT, SPAWNER_PREVIEW_MAX_WIDTH);
    const preview = new THREE.Group();
    preview.position.y = 0;
    preview.add(root);
    group.add(preview);
    return { key, kind, group, preview, yaw: 0, bob: 0, flash: 0 };
  }

  private disposeInstance(instance: SpawnerInstance): void {
    this.group.remove(instance.group);
    const seen = new Set<THREE.Material>();
    instance.preview.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material || seen.has(material)) continue;
        seen.add(material);
        material.dispose();
      }
    });
  }

  private materialFor(textureKey: string): THREE.MeshBasicMaterial {
    const existing = this.materials.get(textureKey);
    if (existing) return existing;
    const texture = typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(TextureAtlas.url(textureKey));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    const material = createEntityMaterial({ map: texture });
    material.polygonOffset = true;
    material.polygonOffsetFactor = 1;
    material.polygonOffsetUnits = 1;
    this.materials.set(textureKey, material);
    return material;
  }

  private emitFlames(x: number, y: number, z: number, dt: number, flash: number): void {
    if (this.specks.length >= PARTICLE_CAP) return;
    const count = flash > 0.6 ? 2 : 1;
    for (let i = 0; i < count; i += 1) {
      if (this.specks.length >= PARTICLE_CAP) return;
      if (visualRandom() >= dt * (flash > 0.6 ? 22 : 14)) continue;
      this.specks.push({
        x,
        y: y + 0.28 + visualRandom() * 0.36,
        z,
        angle: visualRandom() * Math.PI * 2,
        radius: 0.08 + visualRandom() * 0.16,
        rise: 0.10 + visualRandom() * 0.12,
        spin: 1.4 + visualRandom() * 1.6,
        life: 0.40 + visualRandom() * 0.28,
        smoke: false,
      });
    }
  }

  private stepParticles(dt: number): void {
    let write = 0;
    for (let i = this.specks.length - 1; i >= 0; i -= 1) {
      const speck = this.specks[i]!;
      speck.life -= dt;
      speck.angle += speck.spin * dt;
      speck.y += speck.rise * dt;
      if (speck.y > Math.floor(speck.y) + 0.86) speck.y = Math.floor(speck.y) + 0.28;
      if (speck.life <= 0) {
        this.specks.splice(i, 1);
        continue;
      }
      if (write >= PARTICLE_CAP) continue;
      const fade = Math.min(1, speck.life / 0.22);
      this.particlePositions[write * 3] = speck.x + Math.cos(speck.angle) * speck.radius;
      this.particlePositions[write * 3 + 1] = speck.y;
      this.particlePositions[write * 3 + 2] = speck.z + Math.sin(speck.angle) * speck.radius;
      const color = speck.smoke
        ? [0.28, 0.22, 0.16]
        : speck.life > 0.35
          ? [1.0, 0.82, 0.28]
          : [0.98, 0.48, 0.12];
      this.particleColors[write * 3] = color[0]! * fade;
      this.particleColors[write * 3 + 1] = color[1]! * fade;
      this.particleColors[write * 3 + 2] = color[2]! * fade;
      write += 1;
    }
    this.particleGeometry.setDrawRange(0, write);
    (this.particleGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}

export { SPAWNER_PREVIEW_CENTER_Y };
