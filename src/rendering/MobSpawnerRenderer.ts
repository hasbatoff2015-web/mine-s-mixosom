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
export const SPAWNER_PARTICLE_CAP = 96;
export const SPAWNER_PARTICLES_PER_CAGE = 7;
const PARTICLE_ORBIT_MIN = 0.27;
const PARTICLE_ORBIT_MAX = 0.34;
const PARTICLE_INNER = 0.38;
const FLAME_SIZE = 8;

interface FlameSpeck {
  key: string;
  x: number;
  y: number;
  z: number;
  angle: number;
  radius: number;
  rise: number;
  spin: number;
  life: number;
  maxLife: number;
  size: number;
}

function visualRandom(): number {
  return Math.random();
}

function createFlameTexture(): THREE.DataTexture {
  const pixels = new Uint8Array(FLAME_SIZE * FLAME_SIZE * 4);
  const paint = (x: number, y: number, r: number, g: number, b: number, a: number): void => {
    const i = (y * FLAME_SIZE + x) * 4;
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
    pixels[i + 3] = a;
  };
  // Original 8×8 pixel flame: yellow core, amber body, orange rim.
  const rows: Array<Array<[number, number, number, number] | null>> = [
    [null, null, null, [255, 214, 72, 180], [255, 196, 48, 210], null, null, null],
    [null, null, [255, 176, 36, 220], [255, 232, 96, 255], [255, 220, 80, 255], [255, 160, 28, 210], null, null],
    [null, [255, 148, 24, 230], [255, 196, 40, 255], [255, 244, 140, 255], [255, 236, 110, 255], [255, 176, 32, 255], [240, 120, 18, 210], null],
    [null, [236, 112, 16, 240], [255, 168, 28, 255], [255, 220, 64, 255], [255, 208, 48, 255], [255, 148, 22, 255], [220, 96, 14, 220], null],
    [null, [210, 84, 12, 220], [244, 128, 18, 255], [255, 168, 32, 255], [255, 152, 24, 255], [232, 108, 16, 255], [196, 72, 10, 200], null],
    [null, null, [196, 72, 10, 210], [228, 96, 14, 240], [220, 88, 12, 230], [188, 64, 8, 200], null, null],
    [null, null, null, [176, 56, 8, 180], [168, 48, 6, 160], null, null, null],
    [null, null, null, null, [140, 36, 4, 90], null, null, null],
  ];
  for (let y = 0; y < FLAME_SIZE; y += 1) {
    for (let x = 0; x < FLAME_SIZE; x += 1) {
      const color = rows[y]![x];
      if (color) paint(x, y, color[0], color[1], color[2], color[3]);
    }
  }
  const texture = new THREE.DataTexture(pixels, FLAME_SIZE, FLAME_SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export class MobSpawnerRenderer {
  readonly group = new THREE.Group();
  private readonly visuals = new VoxelVisualFactory();
  private readonly baseGeometry: THREE.BufferGeometry;
  private readonly metalGeometry: THREE.BufferGeometry;
  private readonly topGeometry: THREE.BufferGeometry;
  private readonly materials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly instances = new Map<string, SpawnerInstance>();
  private readonly flameTexture: THREE.DataTexture;
  private readonly flameMaterials: THREE.SpriteMaterial[] = [];
  private readonly sprites: THREE.Sprite[] = [];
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
    this.flameTexture = createFlameTexture();
    for (let i = 0; i < SPAWNER_PARTICLE_CAP; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: this.flameTexture,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.08,
        opacity: 1,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.frustumCulled = false;
      sprite.renderOrder = 3;
      this.flameMaterials.push(material);
      this.sprites.push(sprite);
      this.group.add(sprite);
    }
  }

  get instanceCount(): number {
    return this.instances.size;
  }

  get particleCount(): number {
    return this.specks.length;
  }

  particleCountFor(key: string): number {
    return this.specks.filter((speck) => speck.key === key).length;
  }

  particleWorldPositions(): Array<{ x: number; y: number; z: number }> {
    return this.specks.map((speck) => {
      const px = speck.x + Math.cos(speck.angle) * speck.radius;
      const pz = speck.z + Math.sin(speck.angle) * speck.radius;
      return {
        x: Math.min(speck.x + PARTICLE_INNER, Math.max(speck.x - PARTICLE_INNER, px)),
        y: speck.y,
        z: Math.min(speck.z + PARTICLE_INNER, Math.max(speck.z - PARTICLE_INNER, pz)),
      };
    });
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
    const active: Array<{ key: string; x: number; y: number; z: number; flash: number }> = [];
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
      active.push({ key, x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5, flash: instance.flash });
    }
    for (const [key, instance] of this.instances) {
      if (seen.has(key)) continue;
      this.disposeInstance(instance);
      this.instances.delete(key);
    }
    this.stepParticles(dt, seen);
    const perCage = this.fairParticleBudget(active.length);
    for (const cell of active) this.emitFlames(cell.key, cell.x, cell.y, cell.z, perCage, cell.flash);
    this.writeSprites();
  }

  dispose(): void {
    for (const instance of this.instances.values()) this.disposeInstance(instance);
    this.instances.clear();
    this.group.clear();
    this.baseGeometry.dispose();
    this.metalGeometry.dispose();
    this.topGeometry.dispose();
    this.flameTexture.dispose();
    for (const material of this.flameMaterials) material.dispose();
    this.flameMaterials.length = 0;
    this.sprites.length = 0;
    this.specks.length = 0;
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

  private fairParticleBudget(cageCount: number): number {
    if (cageCount <= 0) return 0;
    const share = Math.floor(SPAWNER_PARTICLE_CAP / cageCount);
    return Math.max(1, Math.min(SPAWNER_PARTICLES_PER_CAGE, share));
  }

  private emitFlames(key: string, x: number, y: number, z: number, perCage: number, flash: number): void {
    const target = flash > 0.6 ? Math.min(8, perCage + 1) : perCage;
    while (this.particleCountFor(key) < target && this.specks.length < SPAWNER_PARTICLE_CAP) {
      this.specks.push(this.spawnSpeck(key, x, y, z));
    }
  }

  private spawnSpeck(key: string, x: number, y: number, z: number): FlameSpeck {
    const maxLife = 0.72 + visualRandom() * 0.48;
    return {
      key,
      x,
      y: y + 0.30 + visualRandom() * 0.20,
      z,
      angle: visualRandom() * Math.PI * 2,
      radius: PARTICLE_ORBIT_MIN + visualRandom() * (PARTICLE_ORBIT_MAX - PARTICLE_ORBIT_MIN),
      rise: 0.07 + visualRandom() * 0.08,
      spin: 1.35 + visualRandom() * 1.55,
      life: maxLife,
      maxLife,
      size: 0.070 + visualRandom() * 0.018,
    };
  }

  private stepParticles(dt: number, liveKeys: Set<string>): void {
    for (let i = this.specks.length - 1; i >= 0; i -= 1) {
      const speck = this.specks[i]!;
      if (!liveKeys.has(speck.key)) {
        this.specks.splice(i, 1);
        continue;
      }
      speck.life -= dt;
      speck.angle += speck.spin * dt;
      speck.y += speck.rise * dt;
      const floorY = Math.floor(speck.y);
      const localY = speck.y - floorY;
      if (speck.life <= 0 || localY > 0.80) this.specks.splice(i, 1);
    }
  }

  private writeSprites(): void {
    for (let i = 0; i < this.sprites.length; i += 1) {
      const sprite = this.sprites[i]!;
      const speck = this.specks[i];
      if (!speck) {
        sprite.visible = false;
        continue;
      }
      const age = 1 - speck.life / speck.maxLife;
      const fadeIn = Math.min(1, age / 0.10);
      const fadeOut = Math.min(1, speck.life / 0.16);
      const fade = Math.min(fadeIn, fadeOut);
      sprite.visible = fade > 0.04;
      const px = speck.x + Math.cos(speck.angle) * speck.radius;
      const pz = speck.z + Math.sin(speck.angle) * speck.radius;
      sprite.position.set(
        Math.min(speck.x + PARTICLE_INNER, Math.max(speck.x - PARTICLE_INNER, px)),
        speck.y,
        Math.min(speck.z + PARTICLE_INNER, Math.max(speck.z - PARTICLE_INNER, pz)),
      );
      const scale = speck.size * (0.88 + fade * 0.18);
      sprite.scale.set(scale, scale * 1.12, 1);
      const material = this.flameMaterials[i]!;
      material.opacity = 0.78 + fade * 0.22;
      material.color.setRGB(1, 0.95 + fade * 0.05, 0.80 + fade * 0.16);
    }
  }
}

export { SPAWNER_PREVIEW_CENTER_Y };
