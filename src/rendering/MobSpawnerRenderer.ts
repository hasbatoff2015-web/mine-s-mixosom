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
  flash: number;
}

const BASE_SPIN = 0.55;
const FAST_SPIN = 1.85;
const PARTICLE_CAP = 96;

interface FlameSpeck {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  smoke: boolean;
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
      size: 0.045,
      transparent: true,
      opacity: 0.7,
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
      const span = Math.max(1, cell.delaySpan ?? 400);
      const remaining = cell.delayTicks ?? span;
      const urgency = 1 - Math.max(0, Math.min(1, remaining / span));
      instance.yaw += dt * (BASE_SPIN + (FAST_SPIN - BASE_SPIN) * urgency);
      instance.preview.rotation.y = instance.yaw;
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
    preview.add(root);
    group.add(preview);
    return { key, kind, group, preview, yaw: 0, flash: 0 };
  }

  private disposeInstance(instance: SpawnerInstance): void {
    this.group.remove(instance.group);
    instance.preview.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        // Shared VoxelVisualFactory owns geometry/materials; only detach.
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
    const material = createEntityMaterial({
      map: texture,
      transparent: textureKey.endsWith('_top'),
      alphaTest: textureKey.endsWith('_top') ? 0.42 : 0,
    });
    this.materials.set(textureKey, material);
    return material;
  }

  private emitFlames(x: number, y: number, z: number, dt: number, flash: number): void {
    if (this.specks.length >= PARTICLE_CAP) return;
    if (Math.random() < dt * 6) {
      this.specks.push({
        x: x + (Math.random() - 0.5) * 0.28,
        y: y + 0.18 + Math.random() * 0.2,
        z: z + (Math.random() - 0.5) * 0.28,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.12 + Math.random() * 0.1,
        vz: (Math.random() - 0.5) * 0.08,
        life: 0.45 + Math.random() * 0.25,
        smoke: Math.random() < 0.28,
      });
    }
    if (flash > 0.6 && this.specks.length < PARTICLE_CAP) {
      this.specks.push({
        x, y: y + 0.45, z,
        vx: (Math.random() - 0.5) * 0.3,
        vy: 0.2,
        vz: (Math.random() - 0.5) * 0.3,
        life: 0.25,
        smoke: false,
      });
    }
  }

  private stepParticles(dt: number): void {
    let write = 0;
    for (let i = this.specks.length - 1; i >= 0; i -= 1) {
      const speck = this.specks[i]!;
      speck.life -= dt;
      speck.x += speck.vx * dt;
      speck.y += speck.vy * dt;
      speck.z += speck.vz * dt;
      if (speck.life <= 0) {
        this.specks.splice(i, 1);
        continue;
      }
      if (write >= PARTICLE_CAP) continue;
      const fade = Math.min(1, speck.life / 0.25);
      this.particlePositions[write * 3] = speck.x;
      this.particlePositions[write * 3 + 1] = speck.y;
      this.particlePositions[write * 3 + 2] = speck.z;
      const color = speck.smoke ? [0.22, 0.18, 0.14] : [0.92, 0.48, 0.14];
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
