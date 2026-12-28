import * as THREE from 'three';
import { ItemId, bowPullingTexturePath, isSwordItem, itemRenderProfile } from '../../items';
import {
  applyThirdPersonHeldItemTransform,
  cloneThirdPersonHeldItemTransform,
  defaultThirdPersonHeldItemTransformForItem,
  readThirdPersonHeldItemTransform,
  type ThirdPersonHeldItemTransform,
} from './thirdPersonHeldItem';
import type { VoxelWorld } from '../../world/World';
import {
  createPlayerAppearance,
  type PlayerAppearance,
  type PlayerSkinLayers,
} from '../../player/appearance/PlayerAppearance';
import {
  PlayerSkinRegistry,
  type SkinTextureHandle,
} from './PlayerSkin';
import { useCentroidUVs } from '../TexturedCuboid';
import { setEnchantGlint } from '../EnchantedGlint';
import { ItemVisualFactory } from '../ItemVisualFactory';
import {
  applySampledEntityLight,
  bindEntityLightReceiver,
  createEntityMaterial,
  setEntityLight,
} from '../worldLighting';
import { applyMobHurtTint } from '../../entities/MobManager';
import { playerHurtFlashIntensity } from '../hurtFeedback';
import {
  PLAYER_MODEL_PIXEL,
  PlayerSkinGeometryCache,
  type PlayerSkinLayer,
  type PlayerSkinPart,
} from './PlayerSkinGeometry';
import {
  PlayerVisualAnimator,
  type PlayerAnimationState,
  type PlayerVisualPose,
} from './PlayerVisualAnimator';
import {
  PlayerArmorGeometryCache,
  PlayerArmorMaterialCache,
  PlayerArmorVisual,
  type PlayerArmorResources,
} from './PlayerArmorVisual';
import type { PlayerEquipmentState } from '../../../shared/protocol';
import { BED_REST_ANCHOR_HEIGHT, type BedRestState } from '../../world/bed';
import {
  humanoidDeathRotationZ,
  humanoidDeathScale,
} from '../../entities/humanoidDeath';
import { SharedFireTexture } from '../fireTexture';
import { InvisibilityWorldParticles } from '../InvisibilityWorldParticles';

export interface PlayerVisualFrameState extends PlayerAnimationState {
  readonly bedRest?: BedRestState | null;
  readonly invisible: boolean;
  /** Hide the body without the invisibility potion swirls. */
  readonly spectator?: boolean;
  readonly hurtFlash: number;
  /** 0 = living pose. 1 = completed humanoid death tilt. */
  readonly deathProgress?: number;
  /** Authoritative burning flag. Discrete; not interpolated. */
  readonly onFire?: boolean;
}

export const UPPER_BODY_PIVOT_Y = 12 * PLAYER_MODEL_PIXEL;
/**
 * Squash only the burning-player overlay on Y. Width stays 1; geometry and
 * PlayerVisual body scale are unchanged. Mobs use ThreeEntityHost.
 */
export const PLAYER_FIRE_OVERLAY_SCALE_Y = 0.5;
// Bed top is 6/16 + half of its 6/16 body height. Rest the 4px-deep torso
// on that surface with 0.01 clearance; the authoritative anchor stays fixed.
const BED_REST_VISUAL_Y_OFFSET = 9 / 16 + 2 * PLAYER_MODEL_PIXEL + 0.01 - BED_REST_ANCHOR_HEIGHT;

export interface PlayerVisualRig {
  readonly upperBody: THREE.Group;
  readonly head: THREE.Group;
  readonly body: THREE.Group;
  readonly rightArm: THREE.Group;
  readonly leftArm: THREE.Group;
  readonly rightLeg: THREE.Group;
  readonly leftLeg: THREE.Group;
  readonly heldItem: THREE.Group;
  readonly offhandItem: THREE.Group;
}

interface SkinPartMeshes {
  base: THREE.Mesh;
  outer: THREE.Mesh;
}

const PARTS: readonly PlayerSkinPart[] = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];
export const SKIN_BASE_RENDER_ORDER = 0;
export const SKIN_OUTER_RENDER_ORDER = 10;
export const SKIN_PART_RENDER_RANK: Readonly<Record<PlayerSkinPart, number>> = Object.freeze({
  body: 0,
  head: 1,
  rightLeg: 2,
  leftLeg: 3,
  rightArm: 4,
  leftArm: 5,
});
export const SKIN_PART_DEPTH_BIAS: Readonly<Record<PlayerSkinPart, number>> = Object.freeze({
  head: 0,
  body: 0,
  rightArm: 1,
  leftArm: 2,
  rightLeg: 1,
  leftLeg: 2,
});
const LAYER_KEY: Readonly<Record<PlayerSkinPart, keyof PlayerSkinLayers>> = Object.freeze({
  head: 'hat',
  body: 'jacket',
  rightArm: 'rightSleeve',
  leftArm: 'leftSleeve',
  rightLeg: 'rightPants',
  leftLeg: 'leftPants',
});

// Object3D.updateMatrixWorld normally descends even through hidden groups.
// Only suspend this subtree for an explicit, current-camera rejection.
class PlayerRoot extends THREE.Group {
  outsideCamera = false;
  override updateMatrixWorld(force?: boolean): void {
    if (!this.outsideCamera) super.updateMatrixWorld(force);
  }
}

/** Canonical 64x64 player rig shared by local third person and future remote players. */
export class PlayerVisual {
  readonly root = new PlayerRoot();
  batchRevision = 0;
  handRevision = 0;
  readonly rig: PlayerVisualRig;
  readonly animator = new PlayerVisualAnimator();
  readonly armor: PlayerArmorVisual;
  private readonly bodyYawRoot = new THREE.Group();
  private readonly restPoseRoot = new THREE.Group();
  private readonly baseMaterial: THREE.MeshBasicMaterial;
  private readonly outerMaterial: THREE.MeshBasicMaterial;
  private readonly outerMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private readonly partMeshes = new Map<PlayerSkinPart, SkinPartMeshes>();
  private appearanceValue: PlayerAppearance;
  private skinHandle: SkinTextureHandle;
  private heldModel?: THREE.Group;
  private heldItemId?: string;
  private heldEnchanted = false;
  private suppressHeldItem = false;
  private heldBaseTransform?: ThirdPersonHeldItemTransform;
  private lastBlockingProgress = 0;
  private offhandModel?: THREE.Group;
  private offhandItemId?: string;
  private bowTexturePath = 'item/bow';
  private invisible = false;
  private spectator = false;
  private hurtFlash = 0;
  private hurtFlashStartedAt = -1;
  private disposed = false;
  private fireOverlay?: THREE.Mesh;
  private worldParticles?: InvisibilityWorldParticles;
  private readonly ownedArmorResources?: PlayerArmorResources;

  constructor(
    private readonly skins: PlayerSkinRegistry,
    private readonly geometries: PlayerSkinGeometryCache,
    private readonly itemVisuals: ItemVisualFactory,
    appearance: PlayerAppearance,
    options: { readonly armorResources?: PlayerArmorResources } = {},
  ) {
    this.appearanceValue = createPlayerAppearance(appearance);
    this.skinHandle = skins.acquire(this.appearanceValue.skinId);
    this.baseMaterial = createEntityMaterial({
      map: this.skinHandle.texture,
      alphaTest: 0.01,
      transparent: false,
      depthWrite: true,
    });
    useCentroidUVs(this.baseMaterial);
    this.baseMaterial.name = 'player-skin-material:base';
    const translucentOuter = this.skinHandle.outerLayerAlpha === 'translucent';
    this.outerMaterial = this.createOuterMaterial(0, translucentOuter);
    this.outerMaterials.set(0, this.outerMaterial);
    this.outerMaterials.set(1, this.createOuterMaterial(1, translucentOuter));
    this.outerMaterials.set(2, this.createOuterMaterial(2, translucentOuter));
    this.root.name = 'player-visual';
    this.restPoseRoot.name = 'player-visual:rest-pose';
    this.bodyYawRoot.name = 'player-visual:yaw';
    const upperBody = new THREE.Group();
    const head = new THREE.Group();
    const body = new THREE.Group();
    const rightArm = new THREE.Group();
    const leftArm = new THREE.Group();
    const rightLeg = new THREE.Group();
    const leftLeg = new THREE.Group();
    const heldItem = new THREE.Group();
    const offhandItem = new THREE.Group();
    upperBody.name = 'player:upper-body';
    head.name = 'player:head-pivot';
    body.name = 'player:body-pivot';
    rightArm.name = 'player:right-arm-pivot';
    leftArm.name = 'player:left-arm-pivot';
    rightLeg.name = 'player:right-leg-pivot';
    leftLeg.name = 'player:left-leg-pivot';
    heldItem.name = 'player:right-hand-item';
    offhandItem.name = 'player:left-hand-item';
    this.rig = { upperBody, head, body, rightArm, leftArm, rightLeg, leftLeg, heldItem, offhandItem };
    this.root.add(this.restPoseRoot);
    this.restPoseRoot.add(this.bodyYawRoot);
    this.bodyYawRoot.add(upperBody, rightLeg, leftLeg);
    upperBody.add(head, body, rightArm, leftArm);
    rightArm.add(heldItem);
    leftArm.add(offhandItem);
    this.configurePivots();
    const armorResources = options.armorResources ?? {
      materials: new PlayerArmorMaterialCache(),
      geometries: new PlayerArmorGeometryCache(),
    };
    if (!options.armorResources) this.ownedArmorResources = armorResources;
    this.armor = new PlayerArmorVisual(this.rig, armorResources, this.appearanceValue.model);
    this.rebuildMeshes();
    bindEntityLightReceiver(this.root);
    setEntityLight(this.root, [1, 1, 1]);
  }

  get invisibilityParticles(): InvisibilityWorldParticles {
    if (!this.worldParticles) {
      this.worldParticles = new InvisibilityWorldParticles();
      this.root.add(this.worldParticles.group);
    }
    return this.worldParticles;
  }

  get appearance(): PlayerAppearance {
    return this.appearanceValue;
  }

  get heldItem(): string | undefined {
    return this.heldItemId;
  }

  get heldItemBlockingProgress(): number {
    return this.lastBlockingProgress;
  }

  get offhandItem(): string | undefined {
    return this.offhandItemId;
  }

  setAppearance(appearance: PlayerAppearance): void {
    this.assertActive();
    const next = createPlayerAppearance(appearance);
    const nextHandle = this.skins.acquire(next.skinId);
    const modelChanged = next.model !== this.appearanceValue.model;
    const previous = this.skinHandle;
    this.skinHandle = nextHandle;
    this.batchRevision++;
    this.appearanceValue = next;
    this.syncSkinMaterials(nextHandle);
    if (modelChanged) {
      this.configurePivots();
      this.rebuildMeshes();
      this.armor.setModel(next.model);
      bindEntityLightReceiver(this.root);
    } else {
      if (previous.textureModel !== nextHandle.textureModel) {
        for (const part of ['leftArm', 'rightArm'] as const) {
          const meshes = this.partMeshes.get(part)!;
          for (const layer of ['base', 'outer'] as const) {
            meshes[layer].geometry = this.geometries.get(part, next.model, layer, 'world', nextHandle.textureModel);
          }
        }
      }
      this.syncLayerVisibility();
    }
    previous.release();
  }

  setHeldItem(itemId?: string, enchanted = false): void {
    this.assertActive();
    if (itemId === this.heldItemId && enchanted === this.heldEnchanted) return;
    this.handRevision++;
    this.heldEnchanted = enchanted;
    const keepBlocking = isSwordItem(this.heldItemId) && isSwordItem(itemId);
    if (!keepBlocking) this.animator.snapBlockingProgress(0);
    this.heldModel?.removeFromParent();
    this.heldItemId = itemId;
    this.heldModel = itemId ? this.itemVisuals.createItemModel(itemId) : undefined;
    this.bowTexturePath = 'item/bow';
    this.heldBaseTransform = itemId
      ? defaultThirdPersonHeldItemTransformForItem(itemId)
      : undefined;
    if (!this.heldModel || !itemId || !this.heldBaseTransform) {
      this.lastBlockingProgress = 0;
      return;
    }
    this.rig.heldItem.add(this.heldModel);
    setEnchantGlint(this.heldModel, this.heldEnchanted);
    this.applyHeldItemVisual();
    if (!keepBlocking) this.lastBlockingProgress = 0;
  }

  /** Live overlay for the `/moveitems` calibrator. Does not change production defaults. */
  applyHeldItemCalibration(transform: ThirdPersonHeldItemTransform): void {
    this.assertActive();
    this.heldBaseTransform = cloneThirdPersonHeldItemTransform(transform);
    if (!this.heldModel) return;
    this.applyHeldItemVisual();
  }

  readHeldItemTransform(): ThirdPersonHeldItemTransform | undefined {
    return this.heldModel ? readThirdPersonHeldItemTransform(this.heldModel) : undefined;
  }

  setOffhandItem(itemId?: string): void {
    this.assertActive();
    const visibleItem = itemId === ItemId.TotemOfUndying ? itemId : undefined;
    if (visibleItem === this.offhandItemId) return;
    this.offhandModel?.removeFromParent();
    this.handRevision++;
    this.offhandItemId = visibleItem;
    this.offhandModel = visibleItem ? this.itemVisuals.createItemModel(visibleItem) : undefined;
    if (!this.offhandModel) return;
    this.rig.offhandItem.add(this.offhandModel);
    this.offhandModel.position.set(0, -0.04, -0.06);
    this.offhandModel.rotation.set(-0.16, 0, 0.72);
    this.offhandModel.scale.setScalar(0.4);
  }

  setArmor(equipment: PlayerEquipmentState): void {
    this.assertActive();
    if (!this.armor.setEquipment(equipment)) return;
    this.batchRevision++;
    // At grazing angles a slope bias can pull the top of a sleeve or trousers
    // through opaque armour. The fixed depth units still separate skin seams.
    const covered = equipment.chest || equipment.legs || equipment.feet;
    for (const [bias, material] of this.outerMaterials) {
      material.polygonOffsetFactor = covered ? 0 : -bias;
    }
  }

  swing(): void {
    this.animator.triggerSwing();
  }

  cancelSwing(): void {
    this.animator.cancelSwing();
  }

  triggerHurtFlash(nowMs = typeof performance !== 'undefined' ? performance.now() : 0): void {
    this.hurtFlashStartedAt = nowMs;
  }

  update(deltaSeconds: number, state: Readonly<PlayerVisualFrameState>): PlayerVisualPose {
    this.assertActive();
    const hidden = state.invisible || state.spectator === true;
    if (this.invisible !== hidden) this.batchRevision++;
    this.invisible = hidden;
    this.spectator = state.spectator === true;
    this.armor.setHidden(this.invisible);
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const timedFlash = this.hurtFlashStartedAt >= 0 ? playerHurtFlashIntensity(nowMs - this.hurtFlashStartedAt) : 0;
    this.hurtFlash = Math.max(THREE.MathUtils.clamp(state.hurtFlash, 0, 1), timedFlash);
    const dying = (state.deathProgress ?? 0) > 0;
    const resting = !dying && Boolean(state.bedRest);
    this.suppressHeldItem = Boolean(state.emote) && !dying && !resting;
    if (dying || resting) this.animator.snapBlockingProgress(0);
    const blocking = !dying && !resting && state.swordBlocking && isSwordItem(this.heldItemId);
    const pose = this.animator.advance(deltaSeconds, dying || resting
      ? {
        ...state,
        movementSpeed: 0,
        sprinting: false,
        verticalVelocity: 0,
        mining: false,
        bowCharge: 0,
        swordBlocking: false,
        foodUseProgress: 0,
        emote: null,
      }
      : { ...state, swordBlocking: blocking });
    this.lastBlockingProgress = blocking ? pose.blockingProgress : 0;
    if (this.root.outsideCamera) return pose;
    this.applyPose(resting ? {
      ...pose, bodyYaw: 0, headYaw: 0, headPitch: 0, bodyPitch: 0, bodyYOffset: 0, bodyZOffset: 0,
      rightArmX: 0, rightArmY: 0, rightArmZ: 0, leftArmX: 0, leftArmY: 0, leftArmZ: 0,
      rightLegX: 0, leftLegX: 0, rightLegZ: 0, leftLegZ: 0, swingProgress: 0, blockingProgress: 0,
    } : pose);
    const restYaw = state.bedRest?.facing === 'east' ? -Math.PI / 2
      : state.bedRest?.facing === 'south' ? Math.PI
        : state.bedRest?.facing === 'west' ? Math.PI / 2 : 0;
    // +X puts the model's front (-Z) upward; adding PI preserves head direction.
    this.restPoseRoot.rotation.set(resting ? Math.PI / 2 : 0, resting ? restYaw + Math.PI : 0, 0, 'YXZ');
    this.restPoseRoot.position.set(0, resting ? BED_REST_VISUAL_Y_OFFSET : 0, 0);
    this.syncFireOverlay(state.onFire === true);
    if (dying) {
      const progress = Math.min(1, Math.max(0, state.deathProgress ?? 0));
      this.root.rotation.z = humanoidDeathRotationZ(progress);
      this.root.scale.setScalar(humanoidDeathScale(progress));
    } else {
      this.root.rotation.z = 0;
      this.root.scale.setScalar(1);
    }
    this.syncLayerVisibility();
    if (this.heldModel && this.heldItemId && itemRenderProfile(this.heldItemId).category === 'bow') {
      const texturePath = bowPullingTexturePath(state.bowCharge);
      if (texturePath !== this.bowTexturePath) {
        this.itemVisuals.setGeneratedTextureVariant(this.heldModel, texturePath);
        this.bowTexturePath = texturePath;
        this.handRevision++;
      }
    }
    return pose;
  }

  /**
   * Call after PlayerVisual.root has its final render position.
   * Spawned swirls stay in world space while the parent keeps moving.
   */
  updateWorldParticles(deltaSeconds: number): void {
    this.assertActive();
    const active = this.invisible && !this.spectator;
    if (!active && !this.worldParticles) return;
    const particles = this.invisibilityParticles;
    particles.setActive(active);
    particles.update(deltaSeconds);
  }

  applyWorldLight(world: VoxelWorld, x: number, y: number, z: number, daylight = 1): void {
    const sample = applySampledEntityLight(this.root, world, x, y, z, 1.8, daylight);
    if (this.hurtFlash <= 0) return;
    setEntityLight(this.root, applyMobHurtTint(sample.rgb, this.hurtFlash));
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  get fireOverlayVisible(): boolean {
    return this.fireOverlay?.visible === true;
  }

  get fireOverlayScaleY(): number | undefined {
    return this.fireOverlay?.scale.y;
  }

  dispose(): void {
    if (this.disposed) return;
    this.worldParticles?.dispose();
    this.root.removeFromParent();
    this.heldModel?.removeFromParent();
    this.offhandModel?.removeFromParent();
    this.fireOverlay?.removeFromParent();
    this.fireOverlay?.geometry.dispose();
    this.fireOverlay = undefined;
    this.armor.dispose();
    this.baseMaterial.dispose();
    for (const material of this.outerMaterials.values()) material.dispose();
    this.outerMaterials.clear();
    this.skinHandle.release();
    this.partMeshes.clear();
    this.ownedArmorResources?.materials.dispose();
    this.ownedArmorResources?.geometries.dispose();
    this.disposed = true;
  }

  private configurePivots(): void {
    const pixel = PLAYER_MODEL_PIXEL;
    const slim = this.appearanceValue.model === 'slim';
    this.rig.upperBody.position.set(0, UPPER_BODY_PIVOT_Y, 0);
    this.rig.upperBody.rotation.set(0, 0, 0);
    this.rig.head.position.set(0, 12 * pixel, 0);
    this.rig.body.position.set(0, 0, 0);
    this.rig.body.rotation.set(0, 0, 0);
    // The model faces −Z, so anatomical right is +X.
    this.rig.rightLeg.position.set(1.9 * pixel, 12 * pixel, 0);
    this.rig.leftLeg.position.set(-1.9 * pixel, 12 * pixel, 0);
    const shoulderY = (slim ? 21.5 : 22) * pixel - UPPER_BODY_PIVOT_Y;
    this.rig.rightArm.position.set(5 * pixel, shoulderY, 0);
    this.rig.leftArm.position.set(-5 * pixel, shoulderY, 0);
    const armCenterX = (slim ? 0.5 : 1) * pixel;
    this.rig.heldItem.position.set(armCenterX, -10 * pixel, -1.5 * pixel);
    this.rig.offhandItem.position.set(-armCenterX, -10 * pixel, -1.5 * pixel);
  }

  private rebuildMeshes(): void {
    for (const meshes of this.partMeshes.values()) {
      meshes.base.removeFromParent();
      meshes.outer.removeFromParent();
    }
    this.partMeshes.clear();
    for (const part of PARTS) {
      const pivot = this.rig[part];
      const base = this.createPartMesh(part, 'base');
      const outer = this.createPartMesh(part, 'outer');
      this.positionPartMeshes(part, base, outer);
      pivot.add(base, outer);
      this.partMeshes.set(part, { base, outer });
    }
    this.syncLayerVisibility();
  }

  private createPartMesh(part: PlayerSkinPart, layer: PlayerSkinLayer): THREE.Mesh {
    const renderRank = SKIN_PART_RENDER_RANK[part];
    const depthBias = SKIN_PART_DEPTH_BIAS[part];
    const mesh = new THREE.Mesh(
      this.geometries.get(part, this.appearanceValue.model, layer, 'world', this.skinHandle.textureModel),
      layer === 'base' ? this.baseMaterial : this.outerMaterials.get(depthBias)!,
    );
    mesh.name = `player:${part}:${layer}`;
    mesh.renderOrder = (layer === 'outer' ? SKIN_OUTER_RENDER_ORDER : SKIN_BASE_RENDER_ORDER) + renderRank;
    return mesh;
  }

  private createOuterMaterial(depthBias: number, transparent: boolean): THREE.MeshBasicMaterial {
    // The small seam bias is independent from the unique transparent painter rank.
    // Opaque armor writes depth first; later translucent outer pixels must pass depthTest.
    const material = createEntityMaterial({
      map: this.skinHandle.texture,
      alphaTest: 0.01,
      transparent,
      depthWrite: true,
    });
    useCentroidUVs(material);
    material.name = `player-skin-material:outer:depth-bias-${depthBias}`;
    material.polygonOffset = depthBias > 0;
    material.polygonOffsetFactor = -depthBias;
    material.polygonOffsetUnits = -depthBias;
    return material;
  }

  private syncSkinMaterials(handle: SkinTextureHandle): void {
    this.baseMaterial.map = handle.texture;
    this.baseMaterial.needsUpdate = true;
    const translucentOuter = handle.outerLayerAlpha === 'translucent';
    for (const material of this.outerMaterials.values()) {
      material.map = handle.texture;
      material.transparent = translucentOuter;
      material.needsUpdate = true;
    }
  }

  private positionPartMeshes(part: PlayerSkinPart, ...meshes: THREE.Mesh[]): void {
    const pixel = PLAYER_MODEL_PIXEL;
    const slim = this.appearanceValue.model === 'slim';
    let x = 0;
    let y = 0;
    if (part === 'head') y = 4 * pixel;
    else if (part === 'body') y = 6 * pixel;
    else if (part === 'rightLeg' || part === 'leftLeg') y = -6 * pixel;
    else {
      x = (part === 'rightArm' ? 1 : -1) * (slim ? 0.5 : 1) * pixel;
      y = -4 * pixel;
    }
    for (const mesh of meshes) mesh.position.set(x, y, 0);
  }

  private syncLayerVisibility(): void {
    for (const [part, meshes] of this.partMeshes) {
      meshes.base.visible = !this.invisible;
      meshes.outer.visible = !this.invisible && this.appearanceValue.layers[LAYER_KEY[part]];
    }
    const showHeld = !this.invisible && !this.suppressHeldItem;
    this.rig.heldItem.visible = this.heldModel !== undefined && showHeld;
    this.rig.offhandItem.visible = this.offhandModel !== undefined && !this.invisible;
  }

  private syncFireOverlay(onFire: boolean): void {
    if (this.invisible) {
      if (this.fireOverlay) this.fireOverlay.visible = false;
      return;
    }
    if (onFire) {
      if (!this.fireOverlay) {
        const overlay = SharedFireTexture.instance().createScaledOverlay(0.7, 1.85);
        overlay.position.y = 0.15;
        overlay.scale.y = PLAYER_FIRE_OVERLAY_SCALE_Y;
        this.root.add(overlay);
        this.fireOverlay = overlay;
      }
      this.fireOverlay.visible = true;
      return;
    }
    if (this.fireOverlay) this.fireOverlay.visible = false;
  }

  private applyPose(pose: PlayerVisualPose): void {
    this.bodyYawRoot.rotation.y = pose.bodyYaw;
    this.rig.upperBody.rotation.x = pose.bodyPitch;
    this.rig.upperBody.position.set(0, UPPER_BODY_PIVOT_Y + pose.bodyYOffset, pose.bodyZOffset);
    this.rig.head.rotation.set(pose.headPitch, pose.headYaw, 0, 'YXZ');
    this.rig.body.rotation.set(0, 0, 0);
    this.rig.rightArm.rotation.set(pose.rightArmX, pose.rightArmY, pose.rightArmZ, 'YXZ');
    this.rig.leftArm.rotation.set(pose.leftArmX, pose.leftArmY, pose.leftArmZ, 'YXZ');
    this.rig.rightLeg.rotation.x = pose.rightLegX;
    this.rig.leftLeg.rotation.x = pose.leftLegX;
    this.rig.rightLeg.rotation.z = pose.rightLegZ;
    this.rig.leftLeg.rotation.z = pose.leftLegZ;
  }

  private applyHeldItemVisual(): void {
    if (!this.heldModel || !this.heldBaseTransform) return;
    applyThirdPersonHeldItemTransform(this.heldModel, this.heldBaseTransform);
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('PlayerVisual is disposed.');
  }
}
