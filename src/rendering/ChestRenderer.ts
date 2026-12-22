import * as THREE from 'three';
import { blockKey } from '../core/constants';
import type { HorizontalFacing } from '../blocks';
import type { VoxelWorld } from '../world/World';
import { TextureAtlas } from './TextureAtlas';
import { useCentroidUVs } from './TexturedCuboid';
import {
  applySampledEntityLight,
  bindEntityLightReceiver,
  createEntityMaterial,
  worldDaylightUniform,
} from './worldLighting';
import {
  CHEST_TEXTURE_KEY,
  chestLidAngle,
  chestLidPivot,
  chestYaw,
  createChestBodyGeometry,
  createChestLidGeometry,
  defaultChestFacing,
  stepChestOpenProgress,
} from './chestModel';

/** Collision height of a single chest. Feet, torso, and head samples stay in this block. */
const CHEST_LIGHT_HEIGHT = 14 / 16;

export interface ChestRenderCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing?: HorizontalFacing;
  readonly textureKey?: string;
}

interface ChestInstance {
  readonly key: string;
  readonly textureKey: string;
  readonly group: THREE.Group;
  readonly lidPivot: THREE.Mesh;
  targetOpen: number;
  progress: number;
}

export class ChestRenderer {
  readonly group = new THREE.Group();
  private readonly models = new Map<string, {
    body: THREE.BufferGeometry;
    lid: THREE.BufferGeometry;
    material: THREE.MeshBasicMaterial;
  }>();
  private readonly instances = new Map<string, ChestInstance>();
  private openKey?: string;

  constructor() {
    this.group.name = 'chests';
    this.modelFor(CHEST_TEXTURE_KEY);
  }

  setOpenTarget(key?: string): void {
    this.openKey = key;
  }

  getOpenTarget(): string | undefined {
    return this.openKey;
  }

  sync(cells: readonly ChestRenderCell[], dtSeconds: number, world?: VoxelWorld): void {
    const seen = new Set<string>();
    for (const cell of cells) {
      const key = blockKey(cell.x, cell.y, cell.z);
      const textureKey = cell.textureKey ?? CHEST_TEXTURE_KEY;
      seen.add(key);
      let instance = this.instances.get(key);
      if (instance && instance.textureKey !== textureKey) {
        this.group.remove(instance.group);
        this.instances.delete(key);
        instance = undefined;
      }
      if (!instance) {
        instance = this.createInstance(key, textureKey);
        this.instances.set(key, instance);
        this.group.add(instance.group);
      }
      instance.group.position.set(cell.x + 0.5, cell.y, cell.z + 0.5);
      instance.group.rotation.y = chestYaw(defaultChestFacing(cell.facing));
      if (world) {
        applySampledEntityLight(
          instance.group,
          world,
          cell.x + 0.5,
          cell.y,
          cell.z + 0.5,
          CHEST_LIGHT_HEIGHT,
          worldDaylightUniform.value,
        );
      }
      instance.targetOpen = this.openKey === key ? 1 : 0;
      instance.progress = stepChestOpenProgress(instance.progress, instance.targetOpen, dtSeconds);
      instance.lidPivot.rotation.x = chestLidAngle(instance.progress);
    }
    for (const [key, instance] of this.instances) {
      if (seen.has(key)) continue;
      this.group.remove(instance.group);
      this.instances.delete(key);
    }
  }

  progressFor(key: string): number {
    return this.instances.get(key)?.progress ?? 0;
  }

  targetFor(key: string): number {
    return this.instances.get(key)?.targetOpen ?? 0;
  }

  get instanceCount(): number {
    return this.instances.size;
  }

  dispose(): void {
    this.group.clear();
    this.instances.clear();
    for (const { body, lid, material } of this.models.values()) {
      body.dispose();
      lid.dispose();
      material.map?.dispose();
      material.dispose();
    }
    this.models.clear();
  }

  private modelFor(textureKey: string) {
    const existing = this.models.get(textureKey);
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
    useCentroidUVs(material);
    material.userData.chestEntityTexture = textureKey;
    const model = {
      body: createChestBodyGeometry(textureKey),
      lid: createChestLidGeometry(textureKey),
      material,
    };
    this.models.set(textureKey, model);
    return model;
  }

  private createInstance(key: string, textureKey: string): ChestInstance {
    const model = this.modelFor(textureKey);
    const group = new THREE.Group();
    group.name = `chest:${key}`;
    group.userData.chestKey = key;
    group.userData.chestTextureKey = textureKey;
    const body = new THREE.Mesh(model.body, model.material);
    body.position.set(-0.5, 0, -0.5);
    bindEntityLightReceiver(body);
    const lidPivot = new THREE.Mesh(model.lid, model.material);
    const pivot = chestLidPivot(textureKey);
    lidPivot.position.set(pivot.x - 0.5, pivot.y, pivot.z - 0.5);
    bindEntityLightReceiver(lidPivot);
    group.add(body, lidPivot);
    return { key, textureKey, group, lidPivot, targetOpen: 0, progress: 0 };
  }
}
