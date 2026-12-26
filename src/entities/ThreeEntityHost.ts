/**
 * Client EntityHost: Three.js meshes, materials, and lighting.
 * Simulation managers must not construct these themselves.
 */

import * as THREE from 'three';
import { EntityBatches } from '../rendering/EntityBatches';
import { useCentroidUVs } from '../rendering/TexturedCuboid';
import { ArrowVisualFactory, ARROW_FORWARD } from '../rendering/ArrowVisualFactory';
import { SharedFireTexture } from '../rendering/fireTexture';
import { ItemVisualFactory } from '../rendering/ItemVisualFactory';
import { MinecartVisualFactory } from '../rendering/minecartGeometry';
import {
  applySampledEntityLight,
  bindEntityLightReceiver,
  createEntityMaterial,
  disposeOwnedEntityMaterials,
  worldDaylightUniform,
} from '../rendering/worldLighting';
import { TextureAtlas } from '../rendering/TextureAtlas';
import type { VoxelWorld } from '../world/World';
import type { EntityHost, EntityVisual, MobCreateOptions, MobModel, MobVisualState } from './EntityHost';
import {
  humanoidDeathProgress,
  humanoidDeathRotationZ,
  humanoidDeathScale,
} from './humanoidDeath';
import type { MobKind } from './mobDefinitions';
import { bindCrystalGlow, poseCreeper } from './creeperVisual';
import { BOW_HAND_Y } from './skeletonModels';
import { poseSkeleton } from './skeletonPose';
import { createMobModel } from './mobModels';
import { VoxelVisualFactory } from './voxelVisuals';
import { petAppearanceKey, petBodyTexturePath, WOLF_COLLAR_COLOR } from './petAppearance';
import { applyCatVisualPose, applyWolfVisualPose } from './petPoses';
import { PET_BEE_MODEL_SCALE } from './cosmeticPets';
import { beeBodyPitch, beeBobOffset, beeLegRadians, beeWingRadians } from './beeVisual';
import { MEGA_ZOMBIE_FOOT_LIFT, MEGA_ZOMBIE_MODEL_SCALE } from './megaZombie';
import { TitanEffects, type TitanSoundPlayer } from './megaZombieVisual';
import { applyMegaZombiePose } from './megaZombiePose';
import { PRIMED_TNT_TEXTURE_KEY } from '../blocks/tnt';

export interface ThreeEntityHostOptions {
  readonly onBossSound?: TitanSoundPlayer;
  readonly itemVisuals?: ItemVisualFactory;
  readonly arrowVisuals?: ArrowVisualFactory;
  readonly ownsItemVisuals?: boolean;
  readonly ownsArrowVisuals?: boolean;
}

function asObject3D(visual: EntityVisual): THREE.Object3D {
  return visual as THREE.Object3D;
}

// Under MSAA a pixel centre can be outside the face and sample a neighbouring
// UV island. Interpolate at a covered point, keeping the full texels at the edges.
function bindCentroidUVs(head: THREE.Object3D): void {
  // Rigid cuboids are merged per material. The head shares its skin (and wool) with the body.
  for (const mesh of head.children) {
    if (!(mesh instanceof THREE.Mesh)) continue;
    useCentroidUVs(mesh.material);
  }
}

// The eye overlay stays fullbright. Tint the surrounding shell only in low voxel light.
function bindSpiderEyeGlow(head: THREE.Object3D): void {
  const mesh = head.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const material = mesh.material;
  const compile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'night-spider-eye-glow-v1';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `// Mirror both groups around the middle of the 16px face on the 128x64 sheet.
      vec2 face = vec2(abs(vMapUv.x * 128.0 - 88.0), (1.0 - vMapUv.y) * 64.0 - 24.0);
      vec2 mainEye = face - vec2(3.75, 5.25);
      vec2 smallEyes = face - vec2(6.0, 7.7);
      float halo = max(0.0, 1.0 - dot(mainEye, mainEye) / 22.0);
      float rim = max(0.0, 1.0 - dot(smallEyes, smallEyes) / 12.0);
      float darkness = 1.0 - smoothstep(0.12, 0.65, uEntityLight.r);
      outgoingLight += vec3(0.145, 0.0015, 0.004) * darkness * (halo * halo * halo + 0.65 * rim * rim * rim);
      #include <opaque_fragment>`,
    );
  };
}

export const SKELETON_BOW_SCALE = 1;
export const SKELETON_BOW_HAND_Y = BOW_HAND_Y;

export { creeperFuseVisualScale } from './creeperVisual';

export class ThreeEntityHost implements EntityHost {
  readonly hasVisuals = true;
  readonly batches: EntityBatches;
  private readonly batchableMobs = new WeakSet<THREE.Object3D>();
  private readonly drops = new WeakSet<THREE.Object3D>();
  private itemVisuals?: ItemVisualFactory;
  private readonly providedItemVisuals?: ItemVisualFactory;
  private readonly ownsItemVisuals: boolean;
  private arrowVisuals?: ArrowVisualFactory;
  private readonly providedArrowVisuals?: ArrowVisualFactory;
  private readonly ownsArrowVisuals: boolean;
  private voxelVisuals?: VoxelVisualFactory;
  private minecartVisuals?: MinecartVisualFactory;
  private tntGeometry?: THREE.BoxGeometry;
  private readonly tntMaps = new Map<string, THREE.Texture>();
  private readonly tntMaterials: THREE.Material[] = [];
  private readonly onBossSound?: TitanSoundPlayer;
  private readonly titans = new WeakMap<THREE.Object3D, TitanEffects>();
  private disposed = false;

  constructor(
    private readonly scene: THREE.Object3D,
    options: ThreeEntityHostOptions = {},
  ) {
    this.batches = new EntityBatches(scene);
    this.onBossSound = options.onBossSound;
    this.providedItemVisuals = options.itemVisuals;
    this.ownsItemVisuals = options.ownsItemVisuals ?? options.itemVisuals === undefined;
    this.providedArrowVisuals = options.arrowVisuals;
    this.ownsArrowVisuals = options.ownsArrowVisuals ?? options.arrowVisuals === undefined;
  }

  private items(): ItemVisualFactory {
    return this.itemVisuals ??= this.providedItemVisuals ?? new ItemVisualFactory();
  }

  private arrows(): ArrowVisualFactory {
    return this.arrowVisuals ??= this.providedArrowVisuals ?? new ArrowVisualFactory();
  }

  get itemVisualFactory(): ItemVisualFactory {
    return this.items();
  }

  get arrowVisualFactory(): ArrowVisualFactory {
    return this.arrows();
  }

  createDroppedItem(itemId: string, count: number, enchanted = false): EntityVisual {
    const root = this.items().createDroppedItemVisual(itemId, count, enchanted);
    this.drops.add(root);
    return root;
  }

  updateDroppedItem(visual: EntityVisual, itemId: string, count: number, enchanted = false): void {
    const root = asObject3D(visual) as THREE.Group;
    const first = root.children[0];
    this.items().updateDroppedItemVisual(root, itemId, count, enchanted);
    if (root.parent === this.scene && root.children[0] !== first) this.batches.track(root);
  }

  createFallingBlock(itemKey: string): EntityVisual {
    const visual = this.items().createItemModel(itemKey);
    visual.scale.setScalar(0.98);
    return visual;
  }

  createMinecart(variant: 'normal' | 'tnt', tntTextureKey?: string): EntityVisual {
    const visual = (this.minecartVisuals ??= new MinecartVisualFactory()).create();
    this.minecartVisuals.setVariant(visual, variant, tntTextureKey);
    return visual;
  }

  setMinecartVariant(visual: EntityVisual, variant: 'normal' | 'tnt', tntTextureKey?: string): void {
    (this.minecartVisuals ??= new MinecartVisualFactory()).setVariant(asObject3D(visual), variant, tntTextureKey);
  }

  pulseMinecartTnt(visual: EntityVisual, fuseRatio: number): void {
    (this.minecartVisuals ??= new MinecartVisualFactory()).pulsePrimed(asObject3D(visual), fuseRatio);
  }

  createMob(kind: MobKind, options?: MobCreateOptions): { visual: EntityVisual; model: MobModel } {
    let model = createMobModel(this.voxelVisuals ??= new VoxelVisualFactory(), kind, options);
    if (kind === 'cow' || kind === 'pig' || kind === 'sheep' || kind === 'chicken'
      || kind === 'cat' || kind === 'wolf' || kind === 'pet_bee') {
      bindCentroidUVs(asObject3D(model.head!));
    }
    if (kind === 'mega_zombie') {
      const head = asObject3D(model.head!);
      bindCentroidUVs(head);
      const root = asObject3D(model.root);
      this.titans.set(root, new TitanEffects(root, head, asObject3D(model.parts.get('chest')!),
        this.voxelVisuals.texture('entity/titan_discharge')));
    }
    if (kind === 'spider') bindSpiderEyeGlow(asObject3D(model.head!));
    if (kind === 'creeper') bindCrystalGlow(asObject3D(model.head!));
    if (kind === 'skeleton') {
      const bowArm = asObject3D(model.parts.get('rightForearm')!);
      const anchor = new THREE.Group();
      anchor.name = 'mob:skeleton:bow-anchor';
      anchor.position.set(0, SKELETON_BOW_HAND_Y, 0);
      const bow = this.items().createItemModel('bow');
      bow.name = 'mob:skeleton:held-bow';
      bow.scale.setScalar(SKELETON_BOW_SCALE);
      // The centre of the grip on the original bow sheet is at x = 1/4.
      bow.position.x = SKELETON_BOW_SCALE * 0.25;
      anchor.add(bow);
      bowArm.add(anchor);
      model = { ...model, heldItemAnchor: anchor, heldItem: bow };
    }
    // Only rigs with stable skin materials. Equipment and fire have no
    // voxel template key and stay on their individual render paths.
    if (kind === 'cow' || kind === 'pig' || kind === 'sheep' || kind === 'chicken'
      || kind === 'zombie' || kind === 'skeleton' || kind === 'nether_skeleton') {
      this.batchableMobs.add(asObject3D(model.root));
    }
    return { visual: model.root, model };
  }

  createArrow(flaming = false, kind: 'normal' | 'fire' | 'wh' = flaming ? 'fire' : 'normal'): EntityVisual {
    return this.arrows().create(kind);
  }

  createPrimedTnt(id: string, textureKey = PRIMED_TNT_TEXTURE_KEY): EntityVisual {
    this.tntGeometry ??= new THREE.BoxGeometry(0.92, 0.92, 0.92);
    const map = this.tntTexture(textureKey);
    const material = createEntityMaterial({
      map,
      color: 0xffffff,
      transparent: false,
      depthWrite: true,
    });
    this.tntMaterials.push(material);
    const visual = new THREE.Mesh(this.tntGeometry, material);
    visual.name = `primed-tnt:${id}`;
    bindEntityLightReceiver(visual);
    return visual;
  }

  pulsePrimedTnt(visual: EntityVisual, elapsed: number, urgency: number): void {
    const mesh = asObject3D(visual);
    const pulse = Math.sin(elapsed * (10 + urgency * 26)) > 0 ? 1.06 + urgency * 0.08 : 1;
    mesh.scale.setScalar(pulse);
    mesh.rotation.y = elapsed * 0.75;
    const material = (mesh as THREE.Mesh).material;
    if (material instanceof THREE.MeshBasicMaterial) {
      const flash = Math.sin(elapsed * (12 + urgency * 28)) > 0;
      material.color.setHex(flash ? 0xffffff : 0xffe7b0);
    }
  }

  attach(visual: EntityVisual): void {
    const root = asObject3D(visual);
    this.scene.add(root);
    if (this.drops.has(root)) this.batches.track(root);
    else if (this.batchableMobs.has(root)) this.batches.track(root, true);
  }

  detach(visual: EntityVisual): void {
    this.batches.remove(asObject3D(visual));
    asObject3D(visual).removeFromParent();
  }

  setPosition(visual: EntityVisual, x: number, y: number, z: number): void {
    asObject3D(visual).position.set(x, y, z);
  }

  setRotation(visual: EntityVisual, x: number, y: number, z: number): void {
    asObject3D(visual).rotation.set(x, y, z);
  }

  setScale(visual: EntityVisual, x: number, y: number, z: number): void {
    asObject3D(visual).scale.set(x, y, z);
  }

  setScalarScale(visual: EntityVisual, scale: number): void {
    asObject3D(visual).scale.setScalar(scale);
  }

  orientArrow(visual: EntityVisual, vx: number, vy: number, vz: number): void {
    const lengthSq = vx * vx + vy * vy + vz * vz;
    if (lengthSq <= 1e-8) return;
    const length = Math.sqrt(lengthSq);
    asObject3D(visual).quaternion.setFromUnitVectors(
      ARROW_FORWARD,
      new THREE.Vector3(vx / length, vy / length, vz / length),
    );
  }

  applyLight(
    visual: EntityVisual,
    world: VoxelWorld,
    x: number,
    y: number,
    z: number,
    height: number,
  ): void {
    applySampledEntityLight(
      asObject3D(visual),
      world,
      x,
      y,
      z,
      height,
      worldDaylightUniform.value,
    );
  }

  applyMobHurtLight(
    visual: EntityVisual,
    world: VoxelWorld,
    x: number,
    y: number,
    z: number,
    height: number,
    flash: number,
  ): void {
    const sample = applySampledEntityLight(
      asObject3D(visual),
      world,
      x,
      y,
      z,
      height,
      worldDaylightUniform.value,
    );
    if (flash <= 0) return;
    const tinted = [
      Math.min(1.2, sample.rgb[0] * (1 - flash * 0.12) + flash * 0.95),
      sample.rgb[1] * (1 - flash * 0.82),
      sample.rgb[2] * (1 - flash * 0.82),
    ] as const;
    const light = asObject3D(visual).userData.entityLight as THREE.Vector3 | undefined;
    if (light instanceof THREE.Vector3) light.set(tinted[0], tinted[1], tinted[2]);
  }

  syncMob(state: MobVisualState): EntityVisual | undefined {
    const visual = asObject3D(state.visual);
    if (state.kind === 'mega_zombie') return this.syncMegaZombie(state, visual);
    if (state.kind === 'pet_bee') return this.syncBee(state, visual);
    const model = state.model;
    const legs = model.legs as readonly THREE.Object3D[];
    const arms = model.arms as readonly THREE.Object3D[];
    const wings = model.wings as readonly THREE.Object3D[];
    const speed = state.sitting ? 0 : state.locomotionSpeed;
    const walkPhase = state.sitting ? 0 : state.walkPhase;
    const gait = state.kind === 'sheep' ? 0.78 : state.kind === 'cow' ? 0.62 : state.kind === 'pig' ? 0.94 : 1;
    const swing = Math.sin(walkPhase) * Math.min(0.65, speed * 0.22) * gait;
    visual.rotation.y = state.yaw;
    this.applyPetAppearance(state);
    if (state.kind === 'creeper' || state.kind === 'pet_creeper') {
      poseCreeper(state);
    } else if (state.kind === 'skeleton' || state.kind === 'nether_skeleton') {
      poseSkeleton(state);
    } else if (state.kind === 'wolf') {
      applyWolfVisualPose(model, state.sitting === true, walkPhase, speed, {
        angry: state.angry,
        ownerId: state.ownerId,
        health: state.health,
        maxHealth: state.maxHealth,
      });
    } else if (state.kind === 'cat') {
      applyCatVisualPose(model, state.sitting === true, walkPhase, speed, state.visualAge);
    } else if (state.kind === 'chicken') {
      const moving = Math.min(1, speed / 1.8);
      // Keep the broad feet level and lift only the one travelling forward.
      const lift = Math.cos(walkPhase) * moving * 0.05;
      legs.forEach((leg, index) => {
        const direction = model.legSwingSigns[index]!;
        leg.position.z = leg.userData.basePositionZ - direction * swing * 0.26;
        leg.position.y = leg.userData.basePositionY + Math.max(0, direction * lift);
      });
      const step = walkPhase * 2;
      const nod = Math.sin(step) * moving;
      const head = asObject3D(model.head!);
      head.position.z = head.userData.basePositionZ - nod * 0.028;
      head.position.y = head.userData.basePositionY + Math.cos(step) * moving * 0.012;
      head.rotation.x = -nod * 0.085;
      head.rotation.z = swing * 0.08;
      const flap = Math.sin(state.visualAge * 4) * 0.025 - moving * 0.08 - nod * 0.055;
      wings.forEach((wing, index) => {
        wing.rotation.x = Number(wing.userData.baseRotationX ?? 0);
        wing.rotation.y = Number(wing.userData.baseRotationY ?? 0);
        wing.rotation.z = Number(wing.userData.baseRotationZ ?? 0) + (index === 0 ? flap : -flap);
      });
    } else if (state.kind === 'spider') {
      const stride = state.state === 'attack' ? 0 : Math.min(1, speed / 2);
      legs.forEach((leg, index) => {
        const side = index % 2 === 0 ? -1 : 1;
        const row = Math.floor(index / 2);
        // Opposite legs alternate. Only lift the foot on the forward stroke.
        const phase = walkPhase + row * 2.7 + (side < 0 ? Math.PI : 0);
        leg.rotation.y = leg.userData.baseRotationY + side * Math.sin(phase) * stride * 0.19;
        leg.rotation.z = side * Math.max(0, Math.cos(phase)) * stride * 0.15;
      });
    } else {
      legs.forEach((leg, index) => {
        leg.rotation.x = Number(leg.userData.baseRotationX ?? 0)
          + swing * (model.legSwingSigns[index] ?? (index % 2 === 0 ? 1 : -1));
        leg.rotation.y = Number(leg.userData.baseRotationY ?? 0);
        leg.rotation.z = Number(leg.userData.baseRotationZ ?? 0);
      });
    }
    if (state.kind === 'sheep' || state.kind === 'cow' || state.kind === 'pig') {
      const moving = Math.min(1, speed / 2);
      const head = model.head ? asObject3D(model.head) : undefined;
      const body = model.parts.get('body');
      if (head) {
        const nod = state.kind === 'pig' ? 0.09 : state.kind === 'sheep' ? 0.065 : 0.032;
        head.rotation.x = Number(head.userData.baseRotationX ?? 0)
          + Math.sin(walkPhase * (state.kind === 'pig' ? 2 : 1)) * moving * nod;
        head.rotation.y = Number(head.userData.baseRotationY ?? 0);
        head.rotation.z = Number(head.userData.baseRotationZ ?? 0)
          + (state.kind === 'sheep' ? Math.sin(walkPhase) * moving * 0.05 : 0);
      }
      if (body) {
        const bodyObject = asObject3D(body);
        const roll = state.kind === 'pig' ? 0.055 : state.kind === 'sheep' ? 0.04 : 0.028;
        bodyObject.rotation.x = Number(bodyObject.userData.baseRotationX ?? 0);
        bodyObject.rotation.y = Number(bodyObject.userData.baseRotationY ?? 0)
          + (state.kind === 'cow' ? Math.sin(walkPhase) * moving * 0.035 : 0);
        bodyObject.rotation.z = Number(bodyObject.userData.baseRotationZ ?? 0)
          + Math.sin(walkPhase) * moving * roll;
      }
    }
    if (state.kind === 'zombie') {
      const torso = model.parts.get('body')!;
      torso.rotation.z = swing * 0.085;
      torso.rotation.y = swing * 0.1;
      arms[0]!.rotation.x = (state.state === 'attack' ? 1.55 : 1.2) + swing * 0.1;
      arms[1]!.rotation.x = 0.06 + swing * 0.4;
    }
    if (state.state === 'die') {
      const progress = humanoidDeathProgress(state.deathSeconds);
      visual.rotation.z = humanoidDeathRotationZ(progress);
      visual.scale.setScalar(humanoidDeathScale(progress));
    } else if (state.kind === 'creeper' || state.kind === 'pet_creeper') {
      visual.rotation.z = 0;
    } else {
      visual.scale.setScalar(1);
      visual.rotation.z = 0;
    }
    const hurtJolt = state.state === 'hurt' ? Math.sin(state.stateSeconds * 45) * 0.035 : 0;
    visual.position.set(state.x + hurtJolt, state.y, state.z);
    return this.syncFireOverlay(state, visual);
  }

  disposeVisual(visual: EntityVisual, options?: { readonly materials?: boolean }): void {
    const object = asObject3D(visual);
    this.batches.remove(object);
    object.traverse((child) => {
      if (child instanceof THREE.Mesh && (child.name === 'fire-overlay' || child.name === 'fire-overlay-plane')) {
        child.geometry.dispose();
      }
    });
    this.titans.get(object)?.dispose();
    this.titans.delete(object);
    if (options?.materials) disposeOwnedEntityMaterials(object);
    object.removeFromParent();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.batches.dispose();
    if (this.ownsItemVisuals) this.itemVisuals?.dispose();
    if (this.ownsArrowVisuals) this.arrowVisuals?.dispose();
    this.voxelVisuals?.dispose();
    this.minecartVisuals?.dispose();
    this.tntGeometry?.dispose();
    for (const map of this.tntMaps.values()) map.dispose();
    this.tntMaps.clear();
    for (const material of this.tntMaterials) material.dispose();
    this.tntMaterials.length = 0;
  }

  private syncBee(state: MobVisualState, visual: THREE.Object3D): EntityVisual | undefined {
    const model = state.model;
    const previousAge = Number(visual.userData.beeVisualAge ?? state.visualAge);
    let delta = state.visualAge - previousAge;
    if (delta < 0) delta += 60;
    if (!Number.isFinite(delta) || delta < 0) delta = 0;
    visual.userData.beeVisualAge = state.visualAge;
    const previousPitch = Number(visual.userData.beeTilt ?? 0);
    const pitch = beeBodyPitch(state.locomotionSpeed, previousPitch, delta);
    visual.userData.beeTilt = pitch;
    visual.rotation.set(0, state.yaw, 0);
    visual.scale.setScalar(PET_BEE_MODEL_SCALE);
    const body = model.parts.get('body');
    if (body) {
      const bodyObject = asObject3D(body);
      bodyObject.rotation.x = Number(bodyObject.userData.baseRotationX ?? 0) + pitch;
      bodyObject.rotation.y = Number(bodyObject.userData.baseRotationY ?? 0);
      bodyObject.rotation.z = Number(bodyObject.userData.baseRotationZ ?? 0);
    }
    model.wings.forEach((wing, index) => {
      const wingObject = asObject3D(wing);
      const side = index === 0 ? 'right' : 'left';
      wingObject.rotation.x = Number(wingObject.userData.baseRotationX ?? 0);
      wingObject.rotation.y = Number(wingObject.userData.baseRotationY ?? 0);
      wingObject.rotation.z = Number(wingObject.userData.baseRotationZ ?? 0) + beeWingRadians(state.visualAge, side);
    });
    model.legs.forEach((leg, index) => {
      const legObject = asObject3D(leg);
      legObject.rotation.x = Number(legObject.userData.baseRotationX ?? 0) + beeLegRadians(state.visualAge, index);
      legObject.rotation.y = Number(legObject.userData.baseRotationY ?? 0);
      legObject.rotation.z = Number(legObject.userData.baseRotationZ ?? 0);
    });
    visual.position.set(state.x, state.y + beeBobOffset(state.visualAge), state.z);
    return this.syncFireOverlay(state, visual);
  }

  private syncMegaZombie(state: MobVisualState, visual: THREE.Object3D): EntityVisual | undefined {
    this.titans.get(visual)?.update(state, this.onBossSound);
    const pose = applyMegaZombiePose(state.model.parts, state);
    const fallRadians = pose.fall * (80 * Math.PI / 180);
    visual.rotation.x = 0;
    visual.rotation.y = state.yaw;
    visual.rotation.z = -fallRadians;
    visual.scale.setScalar(MEGA_ZOMBIE_MODEL_SCALE);
    const hurtJolt = state.state === 'hurt' ? Math.sin(state.stateSeconds * 45) * 0.06 : 0;
    // Roll onto the pauldron instead of burying the lower arm below the floor.
    visual.position.set(state.x + hurtJolt + pose.shake, state.y + MEGA_ZOMBIE_FOOT_LIFT + 1.36 * pose.fall, state.z);
    visual.userData.megaDeathTint = pose.tint;
    return this.syncFireOverlay(state, visual);
  }

  private syncFireOverlay(state: MobVisualState, visual: THREE.Object3D): EntityVisual | undefined {
    if (state.onFire) {
      if (!state.fireOverlay) {
        const overlay = state.kind === 'mega_zombie'
          ? SharedFireTexture.instance().createMegaZombieFireOverlay(
            state.width / MEGA_ZOMBIE_MODEL_SCALE,
            state.height / MEGA_ZOMBIE_MODEL_SCALE,
          )
          : SharedFireTexture.instance().createScaledOverlay(state.width, state.height);
        visual.add(overlay);
        state.fireOverlay = overlay;
      }
      const overlay = asObject3D(state.fireOverlay);
      overlay.visible = true;
      overlay.rotation.y = -visual.rotation.y;
      return state.fireOverlay;
    }
    if (state.fireOverlay) asObject3D(state.fireOverlay).visible = false;
    return state.fireOverlay;
  }

  private applyPetAppearance(state: MobVisualState): void {
    const visual = asObject3D(state.visual);
    const key = petAppearanceKey({
      kind: state.kind,
      ownerId: state.ownerId,
      angry: state.angry,
      variant: state.variant,
    });
    if (visual.userData.petAppearanceKey === key) return;
    const texturePath = petBodyTexturePath({
      kind: state.kind,
      ownerId: state.ownerId,
      angry: state.angry,
      variant: state.variant,
    });
    const factory = this.voxelVisuals ??= new VoxelVisualFactory();
    const map = texturePath ? factory.texture(texturePath) : undefined;
    const showCollar = state.kind === 'wolf' && Boolean(state.ownerId);
    visual.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.userData.petLayer === 'collar') {
        object.visible = showCollar;
        const material = object.material;
        if (material instanceof THREE.MeshBasicMaterial && material.userData.entityMaterialOwned) {
          material.color.setHex(showCollar ? WOLF_COLLAR_COLOR : 0xffffff);
        }
        return;
      }
      if (!map) return;
      const material = object.material;
      if (!(material instanceof THREE.MeshBasicMaterial) || !material.userData.entityMaterialOwned) return;
      if (material.map === map) return;
      material.map = map;
      material.needsUpdate = true;
    });
    visual.userData.petAppearanceKey = key;
  }

  private tntTexture(textureKey: string): THREE.Texture {
    const existing = this.tntMaps.get(textureKey);
    if (existing) return existing;
    const map = this.createTntTexture(textureKey);
    this.tntMaps.set(textureKey, map);
    return map;
  }

  private createTntTexture(textureKey: string): THREE.Texture {
    const map = typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(TextureAtlas.url(textureKey));
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.name = textureKey;
    return map;
  }
}

export function createThreeEntityHost(
  scene: THREE.Object3D,
  options?: ThreeEntityHostOptions,
): ThreeEntityHost {
  return new ThreeEntityHost(scene, options);
}
