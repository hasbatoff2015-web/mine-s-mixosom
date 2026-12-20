import * as THREE from 'three';
import { useCentroidUVs } from './TexturedCuboid';
import {
  bowPullingTexturePath,
  isSwordItem,
  itemRenderProfile,
  type ItemRenderCategory,
} from '../items';
import {
  DEFAULT_PLAYER_APPEARANCE,
  createPlayerAppearance,
  type PlayerAppearance,
} from '../player/appearance/PlayerAppearance';
import {
  MinecraftSkinRegistry,
  type SkinTextureHandle,
} from './player/MinecraftSkin';
import { setEnchantGlint } from './EnchantedGlint';
import { applyItemViewTransform, ItemVisualFactory } from './ItemVisualFactory';
import {
  applyFirstPersonSwordBlockingOverlay,
  advanceSwordBlockingProgress,
} from './player/swordBlockingVisual';
import { PlayerSkinGeometryCache } from './player/PlayerSkinGeometry';
import {
  formatHeldItemQaQuery,
  heldItemQaValuesFromTransform,
  readDevHeldItemQaOverride,
  resolveHeldItemTransform,
  type HeldItemQaOverride,
} from './heldItemQa';
import {
  composeVanilla1218IdleFirstPersonRightHand,
  composeVanillaIdleFirstPersonRightHand,
  formatHeldItemMatrixOverlay,
  frontFacingMetrics,
  projectGeneratedReferencePoints,
  transformUnitAxes,
  type HeldItemMatrixDebugSnapshot,
} from './heldItemVanillaTransform';
import {
  compareLandmarksToScreenshot,
  extractIronPickaxeLandmarks,
  projectSilhouetteLandmarks,
  REFERENCE_F2_IRON_PICKAXE,
} from './heldItemLandmarks';
import type { GeneratedItemMask } from './GeneratedItemGeometry';
import { SharedFireTexture } from './fireTexture';
import {
  SharedPotionParticles,
  type PotionParticleKind,
} from './potionParticles';
import {
  FIRST_PERSON_SWING_DURATION,
  SwingAnimationState,
} from './swingAnimation';
import { LOCOMOTION_RADIANS_PER_BLOCK } from './player/locomotionPose';

export interface FirstPersonFrameState {
  visible: boolean;
  movementSpeed: number;
  /** Signed strafe in view space. Viewmodel only; the camera is not shifted. */
  strafe?: number;
  knocked?: boolean;
  onGround: boolean;
  sprinting: boolean;
  mining: boolean;
  foodUseProgress: number;
  bowCharge: number;
  swordBlocking?: boolean;
  onFire?: boolean;
  invisible?: boolean;
  potionActive?: boolean;
  potionKind?: PotionParticleKind;
}

const ARM_BASE_POSITION = Object.freeze([0.53, -0.48, -0.84] as const);
const ARM_BASE_ROTATION = Object.freeze([-0.48, 0.18, -0.30] as const);

/** Separate camera-space scene rendered after the world with a fresh depth buffer. */
export class FirstPersonRenderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.01, 12);
  readonly root = new THREE.Group();
  private readonly armPivot = new THREE.Group();
  private readonly itemHolder = new THREE.Group();
  private readonly armMesh: THREE.Mesh;
  private readonly armOuterMesh: THREE.Mesh;
  private readonly skins: MinecraftSkinRegistry;
  private readonly skinGeometries: PlayerSkinGeometryCache;
  private readonly ownsSkinRegistry: boolean;
  private readonly ownsSkinGeometries: boolean;
  private skinHandle: SkinTextureHandle;
  private appearance: PlayerAppearance;
  private readonly armMaterial: THREE.MeshLambertMaterial;
  private mainModel?: THREE.Group;
  private mainItem?: string;
  private mainEnchanted = false;
  private mainCategory?: ItemRenderCategory;
  private elapsedSeconds = 0;
  private walkPhase = 0;
  private walkStrength = 0;
  private readonly swingState = new SwingAnimationState(FIRST_PERSON_SWING_DURATION);
  private equipProgress = 1;
  private blockingProgress = 0;
  private bowTexturePath = 'item/bow';
  private readonly fireOverlay: THREE.Object3D;
  private readonly potionOverlay: THREE.Group;
  private invisible = false;
  private disposed = false;
  private heldQaOverride?: HeldItemQaOverride;
  private loggedHeldQa = false;
  private readonly heldQaFromUrl: boolean;
  private readonly onSwing?: () => void;

  /** QA-only: drop residual idle bob / equip dip so matrices are comparable. */
  private readonly freezeIdleMotion: boolean;

  constructor(
    private readonly visuals: ItemVisualFactory,
    options: {
      readonly qaOverride?: HeldItemQaOverride;
      readonly freezeIdleMotion?: boolean;
      readonly skinRegistry?: MinecraftSkinRegistry;
      readonly skinGeometries?: PlayerSkinGeometryCache;
      readonly appearance?: PlayerAppearance;
      readonly onSwing?: () => void;
    } = {},
  ) {
    const fromUrl = options.qaOverride === undefined ? readDevHeldItemQaOverride() : undefined;
    this.heldQaOverride = options.qaOverride ?? fromUrl;
    this.heldQaFromUrl = fromUrl !== undefined;
    this.freezeIdleMotion = options.freezeIdleMotion === true;
    this.onSwing = options.onSwing;
    this.scene.add(new THREE.HemisphereLight(0xe8f2ff, 0x4a382d, 1.75));
    const key = new THREE.DirectionalLight(0xffe4c2, 1.9);
    key.position.set(-2, 4, 3);
    this.scene.add(key, this.root);
    this.root.add(this.armPivot, this.itemHolder);
    this.ownsSkinRegistry = options.skinRegistry === undefined;
    this.ownsSkinGeometries = options.skinGeometries === undefined;
    this.skins = options.skinRegistry ?? new MinecraftSkinRegistry();
    this.skinGeometries = options.skinGeometries ?? new PlayerSkinGeometryCache();
    this.appearance = createPlayerAppearance(options.appearance ?? DEFAULT_PLAYER_APPEARANCE);
    this.skinHandle = this.skins.acquire(this.appearance.skinId);
    this.armMaterial = new THREE.MeshLambertMaterial({ map: this.skinHandle.texture, flatShading: true, transparent: true, alphaTest: 0.01 });
    useCentroidUVs(this.armMaterial);
    this.armMesh = new THREE.Mesh(
      this.skinGeometries.get('rightArm', this.appearance.model, 'base', 'firstPerson', this.skinHandle.textureModel),
      this.armMaterial,
    );
    this.armMesh.name = 'first-person:right-arm';
    this.armMesh.position.y = -0.22;
    this.armOuterMesh = new THREE.Mesh(
      this.skinGeometries.get('rightArm', this.appearance.model, 'outer', 'firstPerson', this.skinHandle.textureModel),
      this.armMaterial,
    );
    this.armOuterMesh.name = 'first-person:right-sleeve';
    this.armOuterMesh.position.y = -0.22;
    this.armOuterMesh.renderOrder = 1;
    this.armPivot.add(this.armMesh, this.armOuterMesh);
    this.fireOverlay = SharedFireTexture.instance().createFirstPersonOverlay();
    this.fireOverlay.visible = false;
    this.scene.add(this.fireOverlay);
    this.potionOverlay = SharedPotionParticles.instance().createFirstPersonOverlay();
    this.potionOverlay.visible = false;
    this.scene.add(this.potionOverlay);
  }

  get heldItemId(): string | undefined {
    return this.mainItem;
  }

  get heldCategory(): ItemRenderCategory | undefined {
    return this.mainCategory;
  }

  get swordBlockingProgress(): number {
    return this.blockingProgress;
  }

  get objectCount(): number {
    let count = 0;
    this.root.traverse(() => { count += 1; });
    return count;
  }

  /** QA-only live override. Does not write production `FIRST_PERSON_SPRITE_POSE`. */
  setHeldQaOverride(override?: HeldItemQaOverride): void {
    this.heldQaOverride = override;
  }

  setHeldItems(mainItemId?: string, enchanted = false): void {
    if (mainItemId !== this.mainItem || enchanted !== this.mainEnchanted) {
      this.mainModel?.removeFromParent();
      this.mainModel = mainItemId ? this.visuals.createItemModel(mainItemId) : undefined;
      if (this.mainModel) {
        setEnchantGlint(this.mainModel, enchanted);
        this.itemHolder.add(this.mainModel);
      }
      this.mainItem = mainItemId;
      this.mainEnchanted = enchanted;
      this.mainCategory = mainItemId ? itemRenderProfile(mainItemId).category : undefined;
      this.syncArmVisibility();
      this.bowTexturePath = 'item/bow';
      this.equipProgress = 0;
      if (!isSwordItem(mainItemId)) this.blockingProgress = 0;
    }
  }

  setAppearance(appearance: PlayerAppearance): void {
    if (this.disposed) return;
    const next = createPlayerAppearance(appearance);
    const nextHandle = this.skins.acquire(next.skinId);
    const previous = this.skinHandle;
    this.skinHandle = nextHandle;
    this.appearance = next;
    this.armMaterial.map = nextHandle.texture;
    this.armMaterial.needsUpdate = true;
    this.armMesh.geometry = this.skinGeometries.get('rightArm', next.model, 'base', 'firstPerson', nextHandle.textureModel);
    this.armOuterMesh.geometry = this.skinGeometries.get('rightArm', next.model, 'outer', 'firstPerson', nextHandle.textureModel);
    this.armOuterMesh.visible = next.layers.rightSleeve;
    previous.release();
  }

  get isSwinging(): boolean {
    return this.swingState.isSwinging;
  }

  get swingProgress(): number {
    return this.swingState.progress;
  }

  swing(): void {
    this.swingState.trigger();
    this.onSwing?.();
  }

  update(deltaSeconds: number, state: Readonly<FirstPersonFrameState>): void {
    if (this.disposed) return;
    const delta = THREE.MathUtils.clamp(deltaSeconds, 0, 0.1);
    this.elapsedSeconds += delta;
    this.equipProgress = Math.min(1, this.equipProgress + delta * 7.5);
    if (this.freezeIdleMotion) {
      this.equipProgress = 1;
      this.swingState.reset();
      this.walkStrength = 0;
      this.walkPhase = 0;
    }
    this.root.visible = state.visible;
    this.invisible = state.invisible === true;
    this.syncArmVisibility();
    this.fireOverlay.visible = state.visible && state.onFire === true;
    const potionActive = state.potionActive === true;
    this.potionOverlay.visible = state.visible && potionActive;
    if (potionActive) {
      SharedPotionParticles.instance().update(delta, state.potionKind ?? 'invisibility');
    }
    const blocking = state.swordBlocking === true && isSwordItem(this.mainItem);
    this.blockingProgress = advanceSwordBlockingProgress(this.blockingProgress, blocking, delta);
    if (!state.visible) return;

    const bobbing = state.onGround && state.knocked !== true;
    const targetWalk = bobbing ? THREE.MathUtils.clamp(state.movementSpeed / 4.3, 0, 1) : 0;
    this.walkStrength += (targetWalk - this.walkStrength) * Math.min(1, delta * 12);
    const step = Math.min(Math.max(0, state.movementSpeed) * delta, 0.6);
    if (bobbing) this.walkPhase += step * LOCOMOTION_RADIANS_PER_BLOCK;
    const sprintFactor = state.sprinting ? 1.15 : 1;
    const strafe = THREE.MathUtils.clamp(state.strafe ?? 0, -1, 1);
    const bobX = Math.sin(this.walkPhase) * 0.022 * this.walkStrength * sprintFactor + strafe * 0.012 * this.walkStrength;
    const bobY = -Math.abs(Math.cos(this.walkPhase)) * 0.016 * this.walkStrength * sprintFactor;
    const idle = this.freezeIdleMotion ? 0 : Math.sin(this.elapsedSeconds * 1.35) * 0.004;

    const swingSample = this.freezeIdleMotion
      ? { active: false, progress: 1, arc: 0, dip: 0 }
      : this.swingState.advance(delta, state.mining, 3.15);
    const swingArc = swingSample.arc;
    const swingDip = swingSample.dip;

    this.root.position.set(bobX - swingArc * 0.19, bobY - swingDip * 0.07 + idle, 0);
    this.root.rotation.set(
      bobY * 0.8 + swingArc * 0.12,
      -bobX * 1.5 + swingArc * 0.38,
      bobX * 0.9 - swingArc * 0.34,
    );

    this.armPivot.position.set(
      ARM_BASE_POSITION[0] + swingArc * 0.05,
      ARM_BASE_POSITION[1] - (1 - this.equipProgress) * 0.20 - swingArc * 0.08,
      ARM_BASE_POSITION[2] + swingArc * 0.04,
    );
    this.armPivot.rotation.set(
      ARM_BASE_ROTATION[0] - swingArc * 0.52,
      ARM_BASE_ROTATION[1] + swingArc * 0.16,
      ARM_BASE_ROTATION[2] - swingArc * 0.34,
    );

    if (this.mainModel && this.mainItem) {
      const base = itemRenderProfile(this.mainItem).transforms.firstPersonRightHand;
      const resolved = resolveHeldItemTransform(base, this.heldQaOverride);
      applyItemViewTransform(this.mainModel, resolved);
      if (this.heldQaFromUrl && !this.loggedHeldQa) {
        this.loggedHeldQa = true;
        console.info(`[held-qa] ${formatHeldItemQaQuery(heldItemQaValuesFromTransform(resolved))}`);
      }
      this.mainModel.position.y -= (1 - this.equipProgress) * 0.22;
      applyFirstPersonSwordBlockingOverlay(this.mainModel, this.blockingProgress);
      if (state.foodUseProgress > 0) this.applyEatPose(this.mainModel, state.foodUseProgress);
      if (this.mainCategory === 'bow') this.updateBowTexture(this.mainModel, state.bowCharge);
    }

  }

  render(renderer: THREE.WebGLRenderer): void {
    if (!this.root.visible || this.disposed) return;
    const previousAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = previousAutoClear;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Idle alignment of the generated +Z front against the viewmodel camera.
   * 1 means the sprite faces the camera; walk/swing parent rotations reduce it.
   */
  measureHeldFrontCameraDot(): number | undefined {
    if (!this.mainModel) return undefined;
    this.mainModel.updateWorldMatrix(true, true);
    this.camera.updateMatrixWorld();
    const front = new THREE.Vector3(0, 0, 1).transformDirection(this.mainModel.matrixWorld).normalize();
    const view = new THREE.Vector3();
    this.camera.getWorldDirection(view);
    return -front.dot(view);
  }

  heldFrontWorldNormal(): THREE.Vector3 | undefined {
    if (!this.mainModel) return undefined;
    this.mainModel.updateWorldMatrix(true, true);
    return new THREE.Vector3(0, 0, 1).transformDirection(this.mainModel.matrixWorld).normalize();
  }

  /**
   * Snapshot of the live held-item matrices plus the proposed vanilla idle
   * right-hand matrix. The vanilla matrix is diagnostic only and is not
   * written onto the mesh.
   */
  captureHeldItemMatrixDebug(mask?: GeneratedItemMask): HeldItemMatrixDebugSnapshot | undefined {
    if (!this.mainModel) return undefined;
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
    this.root.updateWorldMatrix(true, true);
    const itemLocal = this.mainModel.matrix.clone();
    const itemWorld = this.mainModel.matrixWorld.clone();
    const modelView = new THREE.Matrix4().multiplyMatrices(this.camera.matrixWorldInverse, itemWorld);
    const vanillaModelView = composeVanillaIdleFirstPersonRightHand();
    const vanilla1218ModelView = composeVanilla1218IdleFirstPersonRightHand();
    const landmarks = mask ? extractIronPickaxeLandmarks(mask) : undefined;
    const silhouetteProduction = landmarks
      ? projectSilhouetteLandmarks(landmarks, modelView, this.camera)
      : undefined;
    const silhouetteVanilla = landmarks
      ? projectSilhouetteLandmarks(landmarks, vanillaModelView, this.camera)
      : undefined;
    const f2Camera = new THREE.PerspectiveCamera(
      REFERENCE_F2_IRON_PICKAXE.handFovDegrees,
      REFERENCE_F2_IRON_PICKAXE.aspect,
      this.camera.near,
      this.camera.far,
    );
    f2Camera.updateProjectionMatrix();
    const screenshotComparison = landmarks
      ? compareLandmarksToScreenshot(
        projectSilhouetteLandmarks(landmarks, modelView, f2Camera),
        projectSilhouetteLandmarks(landmarks, vanillaModelView, f2Camera),
      )
      : undefined;
    return {
      itemId: this.mainItem,
      freezeIdleMotion: this.freezeIdleMotion,
      camera: {
        type: this.camera.type,
        fov: this.camera.fov,
        aspect: this.camera.aspect,
        near: this.camera.near,
        far: this.camera.far,
      },
      itemLocal,
      itemWorld,
      modelView,
      productionPoints: projectGeneratedReferencePoints(modelView, this.camera),
      productionBasis: transformUnitAxes(modelView),
      productionFacing: frontFacingMetrics(modelView),
      vanillaModelView,
      vanilla1218ModelView,
      vanillaPoints: projectGeneratedReferencePoints(vanillaModelView, this.camera),
      vanillaBasis: transformUnitAxes(vanillaModelView),
      vanillaFacing: frontFacingMetrics(vanillaModelView),
      silhouetteProduction,
      silhouetteVanilla,
      screenshotComparison,
    };
  }

  formatHeldItemMatrixOverlay(mask?: GeneratedItemMask): string | undefined {
    const snapshot = this.captureHeldItemMatrixDebug(mask);
    return snapshot ? formatHeldItemMatrixOverlay(snapshot) : undefined;
  }

  dispose(): void {
    if (this.disposed) return;
    this.mainModel?.removeFromParent();
    this.armMaterial.dispose();
    this.skinHandle.release();
    if (this.ownsSkinGeometries) this.skinGeometries.dispose();
    if (this.ownsSkinRegistry) this.skins.dispose();
    this.fireOverlay.removeFromParent();
    this.fireOverlay.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.potionOverlay.removeFromParent();
    SharedPotionParticles.instance().release(this.potionOverlay);
    this.disposed = true;
  }

  private syncArmVisibility(): void {
    this.armPivot.visible = this.mainItem === undefined && !this.invisible;
    this.armOuterMesh.visible = this.appearance.layers.rightSleeve;
  }

  private applyEatPose(model: THREE.Object3D, progress: number): void {
    const cadence = Math.abs(Math.cos(progress * Math.PI * 8));
    const settle = Math.sin(Math.min(1, progress * 1.5) * Math.PI * 0.5);
    model.position.x -= 0.08 * settle;
    model.position.y += 0.10 * settle + cadence * 0.018;
    model.position.z += 0.11 * settle;
    model.rotation.x += 0.38 * settle;
    model.rotation.y += 0.25 * settle;
    model.rotation.z += 0.18 * cadence;
  }

  private updateBowTexture(model: THREE.Group, charge: number): void {
    const texturePath = bowPullingTexturePath(charge);
    if (texturePath === this.bowTexturePath) return;
    this.visuals.setGeneratedTextureVariant(model, texturePath);
    this.bowTexturePath = texturePath;
  }

}
