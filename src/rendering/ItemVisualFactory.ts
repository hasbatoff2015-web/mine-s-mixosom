import * as THREE from 'three';
import { setEnchantGlint } from './EnchantedGlint';
import { getBlockDefinition, type BlockDefinition } from '../blocks';
import { createMobModel, MOB_MODEL_DESCRIPTORS } from '../entities/mobModels';
import { VoxelVisualFactory } from '../entities/voxelVisuals';
import { SPAWNER_MOB_KINDS, spawnerMobKindForBlock } from '../spawners/spawnerRegistry';
import {
  MOB_SPAWNER_CUBOIDS,
  SPAWNER_HELD_PREVIEW_MAX_HEIGHT,
  SPAWNER_HELD_PREVIEW_MAX_WIDTH,
  fitSpawnerPreview,
  mergeSpawnerGeometries,
} from './mobSpawnerGeometry';
import {
  ITEMS,
  generatedHeldTexturePath,
  getItemDefinition,
  itemHeldMeshKind,
  isSwordItem,
  itemIconDescriptor,
  itemRenderProfile,
  itemUsesGeneratedHeldGeometry,
  type ItemRenderContext,
  type ItemViewTransform,
} from '../items';
import {
  slabLocalBoxes,
  stairLocalBoxes,
  fenceLocalBoxes,
  railRenderQuads,
  lanternMeshCuboids,
  lanternHangerPlanes,
  chainMeshPlanes,
  bedItemVisualParts,
  FARMLAND_BOX,
  type BedFaceDirection,
  type LocalBox,
  type TextureUvRect,
} from './specialBlockGeometry';
import {
  createGeneratedItemGeometry,
  type GeneratedItemMask,
} from './GeneratedItemGeometry';
import { TextureAtlas, type AtlasTile, BED_SHEET_KEY } from './TextureAtlas';
import { bindEntityLightReceiver, createEntityMaterial } from './worldLighting';
import { vegetationTextureTint, WHITE_TINT } from './vegetationTint';
import { CHEST_TEXTURE_KEY, chestTextureKeyForBlock, createClosedChestGeometry } from './chestModel';
import { ENCHANTING_TABLE_HEIGHT } from '../world/blockGeometry';

const TOOL_TEXTURES = new Set(ITEMS.filter(item => item.kind === 'tool' || isSwordItem(item))
  .map(item => generatedHeldTexturePath(item)));

interface AtlasSource {
  readonly texture: THREE.Texture;
  tile(key: string): AtlasTile;
}

interface ItemVisualFactoryOptions {
  readonly atlas?: AtlasSource;
}

interface CubeFace {
  readonly normal: readonly [number, number, number];
  readonly corners: readonly (readonly [number, number, number])[];
  readonly texture: 'top' | 'bottom' | 'side' | 'front';
}

const CUBE_FACES: readonly CubeFace[] = [
  { normal: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], texture: 'side' },
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], texture: 'side' },
  { normal: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], texture: 'top' },
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], texture: 'bottom' },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], texture: 'side' },
  { normal: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], texture: 'front' },
];

const BED_FACE_DIRECTIONS: readonly BedFaceDirection[] = ['east', 'west', 'up', 'down', 'south', 'north'];
const FULL_TILE: AtlasTile = Object.freeze({ u0: 0, v0: 0, u1: 1, v1: 1 });
const DROPPED_OFFSETS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0], [0.07, 0.025, 0.055], [-0.055, 0.045, -0.045], [0.025, 0.075, -0.07],
];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function heldLocalFaceUv(
  normal: readonly [number, number, number],
  box: LocalBox,
): readonly [number, number, number, number] {
  const nx = normal[0];
  const ny = normal[1];
  const nz = normal[2];
  if (nx > 0) return [box.maxZ, box.minY, box.minZ, box.maxY];
  if (nx < 0) return [box.minZ, box.minY, box.maxZ, box.maxY];
  if (ny > 0) return [box.minX, box.maxZ, box.maxX, box.minZ];
  if (ny < 0) return [box.minX, box.minZ, box.maxX, box.maxZ];
  if (nz > 0) return [box.minX, box.minY, box.maxX, box.maxY];
  return [box.maxX, box.minY, box.minX, box.maxY];
}

export function specialPreviewEntityTexturePaths(): string[] {
  const paths = new Set<string>();
  for (const item of ITEMS) {
    if (item.kind === 'block' && getBlockDefinition(item.blockId).renderShape === 'mob_spawner') {
      paths.add('block/mob_spawner_base');
      paths.add('block/mob_spawner_metal');
      paths.add('block/mob_spawner_top');
    }
    if (itemIconDescriptor(item).kind !== 'special_preview') continue;
    if (item.kind === 'block' && getBlockDefinition(item.blockId).renderShape === 'chest') {
      paths.add(chestTextureKeyForBlock(item.blockId));
    }
    if (item.kind === 'block' && getBlockDefinition(item.blockId).renderShape === 'bed') {
      paths.add(BED_SHEET_KEY);
    }
  }
  for (const kind of SPAWNER_MOB_KINDS) {
    const descriptor = MOB_MODEL_DESCRIPTORS[kind];
    paths.add(descriptor.texturePath);
    for (const overlay of descriptor.overlayTexturePaths ?? []) paths.add(overlay);
  }
  return [...paths];
}

export function spawnerPreviewMobTexturePaths(): string[] {
  const paths = new Set<string>();
  for (const kind of SPAWNER_MOB_KINDS) {
    const descriptor = MOB_MODEL_DESCRIPTORS[kind];
    paths.add(descriptor.texturePath);
    for (const overlay of descriptor.overlayTexturePaths ?? []) paths.add(overlay);
  }
  return [...paths];
}

export function droppedVisualCopyCount(stackCount: number): number {
  if (stackCount > 32) return 4;
  if (stackCount > 16) return 3;
  if (stackCount > 1) return 2;
  return 1;
}

export function applyItemViewTransform(object: THREE.Object3D, transform: ItemViewTransform): void {
  object.position.set(...transform.position);
  object.rotation.set(...transform.rotation);
  object.scale.set(...transform.scale);
}

/** Shared cached item-model source for first-person and world item entities. */
export class ItemVisualFactory {
  private readonly blockGeometries = new Map<number, THREE.BufferGeometry>();
  private readonly blockMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly itemMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly itemTextures = new Map<string, THREE.Texture>();
  private readonly generatedGeometries = new Map<string, THREE.BufferGeometry>();
  private readonly generatedMasks = new Map<string, GeneratedItemMask>();
  private readonly specialHeldGeometries = new Map<string, THREE.BufferGeometry>();
  private readonly chestEntityMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly fallbackTexture: THREE.Texture;
  private readonly atlas?: AtlasSource;
  private readonly spawnerVisuals = new VoxelVisualFactory();
  private spawnerBaseGeometry?: THREE.BufferGeometry;
  private spawnerMetalGeometry?: THREE.BufferGeometry;
  private spawnerTopGeometry?: THREE.BufferGeometry;
  private readonly spawnerMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private disposed = false;

  constructor(options: ItemVisualFactoryOptions = {}) {
    this.atlas = options.atlas;
    this.fallbackTexture = this.createFallbackTexture();
  }

  async preload(): Promise<void> {
    if (typeof document === 'undefined') return;
    const paths = new Set(
      ITEMS.filter((item) => itemUsesGeneratedHeldGeometry(item)).map((item) => generatedHeldTexturePath(item)),
    );
    paths.add('item/bow_pulling_0');
    paths.add('item/bow_pulling_1');
    paths.add('item/bow_pulling_2');
    await Promise.all([
      ...[...paths].map((path) => this.loadGeneratedAsset(path)),
      ...specialPreviewEntityTexturePaths().map((path) => this.ensureDecodedTexture(path)),
      this.spawnerVisuals.preload(spawnerPreviewMobTexturePaths()),
    ]);
  }

  createItemModel(itemId: string): THREE.Group {
    this.assertActive();
    const definition = getItemDefinition(itemId);
    const root = new THREE.Group();
    root.name = `item-model:${itemId}`;
    root.userData.itemId = itemId;
    root.userData.itemKind = definition.kind;
    root.userData.itemGlintVariant = definition.kind === 'tool' || isSwordItem(definition) ? 'tool' : 'standard';
    root.userData.renderCategory = itemRenderProfile(definition).category;
    root.userData.heldMeshKind = itemHeldMeshKind(definition);
    root.userData.texturePath = generatedHeldTexturePath(definition);

    const meshKind = itemHeldMeshKind(definition);
    if (meshKind === 'generated') {
      const mesh = this.generatedMesh(generatedHeldTexturePath(definition));
      mesh.name = `${root.name}:generated`;
      bindEntityLightReceiver(mesh);
      root.add(mesh);
    } else if (meshKind === 'special_model' && definition.kind === 'block') {
      const block = getBlockDefinition(definition.blockId);
      if (block.renderShape === 'mob_spawner') {
        root.add(this.spawnerHeldModel(definition.id));
      } else {
        const mesh = block.renderShape === 'chest'
          ? new THREE.Mesh(this.specialHeldGeometry(definition.id), this.chestMaterial(chestTextureKeyForBlock(block.id)))
          : block.renderShape === 'bed'
            ? new THREE.Mesh(this.specialHeldGeometry(definition.id), this.chestMaterial(BED_SHEET_KEY))
            : new THREE.Mesh(this.specialHeldGeometry(definition.id), this.blockMaterial(block));
        mesh.name = `${root.name}:special`;
        bindEntityLightReceiver(mesh);
        root.add(mesh);
      }
    } else if (definition.kind === 'block') {
      const block = getBlockDefinition(definition.blockId);
      const mesh = new THREE.Mesh(this.blockGeometry(block), this.blockMaterial(block));
      mesh.name = `${root.name}:block`;
      bindEntityLightReceiver(mesh);
      root.add(mesh);
    } else {
      throw new Error(`Item ${definition.id} has no held visual path`);
    }
    return root;
  }

  setGeneratedTextureVariant(root: THREE.Group, texturePath: string): void {
    if (root.userData.texturePath === texturePath) return;
    const previous = root.children[0];
    if (!previous || !(previous instanceof THREE.Mesh)) return;
    const replacement = this.generatedMesh(texturePath);
    replacement.name = previous.name;
    bindEntityLightReceiver(replacement);
    root.remove(previous);
    root.add(replacement);
    root.userData.texturePath = texturePath;
  }

  createDroppedItemVisual(itemId: string, stackCount = 1, enchanted = false): THREE.Group {
    const root = new THREE.Group();
    root.name = `dropped-item:${itemId}`;
    root.userData.itemId = itemId;
    this.updateDroppedItemVisual(root, itemId, stackCount, enchanted);
    return root;
  }

  updateDroppedItemVisual(root: THREE.Group, itemId: string, stackCount: number, enchanted = false): void {
    const copies = droppedVisualCopyCount(stackCount);
    if (root.userData.itemId === itemId && root.userData.visualCopies === copies && root.userData.enchanted === enchanted) return;
    root.clear();
    root.userData.itemId = itemId;
    root.userData.visualCopies = copies;
    root.userData.enchanted = enchanted;
    const groundTransform = itemRenderProfile(itemId).transforms.ground;
    for (let index = 0; index < copies; index += 1) {
      const model = this.createItemModel(itemId);
      if (enchanted) setEnchantGlint(model, true);
      applyItemViewTransform(model, groundTransform);
      const offset = DROPPED_OFFSETS[index]!;
      model.position.x += offset[0];
      model.position.y += offset[1];
      model.position.z += offset[2];
      model.rotation.y += index * 0.18;
      model.rotation.z += index % 2 === 0 ? index * 0.035 : -index * 0.035;
      root.add(model);
    }
  }

  applyContextTransform(object: THREE.Object3D, itemId: string, context: ItemRenderContext): void {
    applyItemViewTransform(object, itemRenderProfile(itemId).transforms[context]);
  }

  getGeneratedMask(texturePath: string): GeneratedItemMask | undefined {
    return this.generatedMasks.get(texturePath);
  }

  getGeneratedGeometry(texturePath: string): THREE.BufferGeometry | undefined {
    return this.generatedGeometries.get(texturePath);
  }

  generatedTextureDataUrl(texturePath: string): string | undefined {
    const image = this.itemTextures.get(texturePath)?.image as { toDataURL?: () => string } | undefined;
    return typeof image?.toDataURL === 'function' ? image.toDataURL() : undefined;
  }

  get cacheStats(): Readonly<{ blockGeometries: number; itemTextures: number; generatedGeometries: number; materials: number }> {
    return {
      blockGeometries: this.blockGeometries.size,
      itemTextures: this.itemTextures.size,
      generatedGeometries: this.generatedGeometries.size,
      materials: this.blockMaterials.size + this.itemMaterials.size,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    for (const geometry of this.blockGeometries.values()) geometry.dispose();
    for (const geometry of this.generatedGeometries.values()) geometry.dispose();
    for (const geometry of this.specialHeldGeometries.values()) geometry.dispose();
    for (const material of this.blockMaterials.values()) material.dispose();
    for (const material of this.itemMaterials.values()) material.dispose();
    for (const texture of this.itemTextures.values()) texture.dispose();
    this.fallbackTexture.dispose();
    this.blockGeometries.clear();
    this.blockMaterials.clear();
    this.itemMaterials.clear();
    this.itemTextures.clear();
    this.generatedGeometries.clear();
    this.generatedMasks.clear();
    this.specialHeldGeometries.clear();
    for (const material of this.chestEntityMaterials.values()) material.dispose();
    this.chestEntityMaterials.clear();
    this.spawnerBaseGeometry?.dispose();
    this.spawnerMetalGeometry?.dispose();
    this.spawnerTopGeometry?.dispose();
    for (const material of this.spawnerMaterials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.spawnerMaterials.clear();
    this.spawnerVisuals.dispose();
    this.disposed = true;
  }

  private spawnerHeldModel(itemId: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `item-model:${itemId}:spawner`;
    if (!this.spawnerBaseGeometry) {
      this.spawnerBaseGeometry = mergeSpawnerGeometries(MOB_SPAWNER_CUBOIDS.filter((part) => part.texture === 'base'));
      this.spawnerMetalGeometry = mergeSpawnerGeometries(MOB_SPAWNER_CUBOIDS.filter((part) => part.texture === 'metal'));
      this.spawnerTopGeometry = mergeSpawnerGeometries(MOB_SPAWNER_CUBOIDS.filter((part) => part.texture === 'top'));
    }
    const base = new THREE.Mesh(this.spawnerBaseGeometry, this.spawnerMaterial('block/mob_spawner_base'));
    const metal = new THREE.Mesh(this.spawnerMetalGeometry!, this.spawnerMaterial('block/mob_spawner_metal'));
    const top = new THREE.Mesh(this.spawnerTopGeometry!, this.spawnerMaterial('block/mob_spawner_top'));
    bindEntityLightReceiver(base);
    bindEntityLightReceiver(metal);
    bindEntityLightReceiver(top);
    group.add(base, metal, top);
    group.position.y = -0.5;
    const item = getItemDefinition(itemId);
    if (item.kind === 'block') {
      const kind = spawnerMobKindForBlock(item.blockId);
      if (kind) {
        const model = createMobModel(this.spawnerVisuals, kind);
        const root = model.root as unknown as THREE.Object3D;
        fitSpawnerPreview(root, SPAWNER_HELD_PREVIEW_MAX_HEIGHT, SPAWNER_HELD_PREVIEW_MAX_WIDTH);
        root.rotation.y = Math.PI * 0.22;
        group.add(root);
      }
    }
    return group;
  }

  private spawnerMaterial(textureKey: string): THREE.MeshBasicMaterial {
    const existing = this.spawnerMaterials.get(textureKey);
    if (existing) return existing;
    const decoded = this.itemTextures.get(textureKey);
    const texture = decoded ?? (typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(TextureAtlas.url(textureKey)));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    const material = createEntityMaterial({
      map: texture,
      transparent: textureKey.endsWith('_top'),
      alphaTest: textureKey.endsWith('_top') ? 0.42 : 0,
    });
    this.spawnerMaterials.set(textureKey, material);
    return material;
  }

  private specialHeldGeometry(itemId: string): THREE.BufferGeometry {
    let geometry = this.specialHeldGeometries.get(itemId);
    if (geometry) return geometry;
    const item = getItemDefinition(itemId);
    if (item.kind !== 'block') throw new Error(`No special held model for ${itemId}`);
    const block = getBlockDefinition(item.blockId);
    const texture = block.textures.all ?? block.textures.side ?? `block/${block.key}`;
    switch (block.renderShape) {
      case 'button':
        geometry = this.atlasCuboidGeometry([6 / 16, 4 / 16, 4 / 16], [0, 0, 0], texture);
        break;
      case 'pressure_plate':
        geometry = this.atlasCuboidGeometry(
          [14 / 16, 1 / 16, 14 / 16],
          [0, -0.5 + 1 / 32, 0],
          texture,
        );
        break;
      case 'stairs':
        geometry = this.geometryFromLocalBoxes(stairLocalBoxes('east', 'bottom', 'straight'), texture);
        break;
      case 'slab':
        geometry = this.geometryFromLocalBoxes(slabLocalBoxes('bottom'), texture);
        break;
      case 'chest':
        geometry = createClosedChestGeometry();
        break;
      case 'fence':
        geometry = this.geometryFromLocalBoxes(
          fenceLocalBoxes({ north: true, south: true, east: false, west: false }, 1),
          texture,
        );
        break;
      case 'rail':
        geometry = this.geometryFromAtlasParts([], railRenderQuads('north_south'), texture);
        break;
      case 'lantern':
        geometry = this.geometryFromAtlasParts(
          lanternMeshCuboids({ attachment: 'floor' }),
          lanternHangerPlanes({ attachment: 'floor' }),
          texture,
        );
        break;
      case 'chain':
        geometry = this.geometryFromAtlasParts([], chainMeshPlanes(), texture);
        break;
      case 'farmland':
        geometry = this.geometryFromBlockBox(FARMLAND_BOX, block);
        geometry.userData.iconBlockHeight = FARMLAND_BOX.maxY - FARMLAND_BOX.minY;
        geometry.userData.iconTopTexture = this.textureForFace(block, 'top');
        geometry.userData.iconSideTexture = this.textureForFace(block, 'side');
        break;
      case 'bed':
        geometry = this.geometryFromBedParts();
        break;
      default:
        throw new Error(`No special held model for ${itemId}`);
    }
    this.specialHeldGeometries.set(itemId, geometry);
    return geometry;
  }

  private geometryFromLocalBoxes(boxes: readonly LocalBox[], textureKey: string): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const tile = this.atlas?.tile(textureKey) ?? FULL_TILE;
    for (const box of boxes) {
      for (const face of CUBE_FACES) {
        this.appendHeldQuad(
          positions, normals, uvs, indices,
          face.corners.map((corner) => [
            box.minX + corner[0] * (box.maxX - box.minX) - 0.5,
            box.minY + corner[1] * (box.maxY - box.minY) - 0.5,
            box.minZ + corner[2] * (box.maxZ - box.minZ) - 0.5,
          ]),
          face.normal,
          heldLocalFaceUv(face.normal, box),
          tile,
        );
      }
    }
    return this.finishSpecialHeldGeometry(positions, normals, uvs, indices, boxes.length);
  }

  private geometryFromBlockBox(box: LocalBox, block: BlockDefinition): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (const face of CUBE_FACES) {
      this.appendHeldQuad(
        positions, normals, uvs, indices,
        face.corners.map((corner) => [
          box.minX + corner[0] * (box.maxX - box.minX) - 0.5,
          box.minY + corner[1] * (box.maxY - box.minY) - 0.5,
          box.minZ + corner[2] * (box.maxZ - box.minZ) - 0.5,
        ]),
        face.normal,
        heldLocalFaceUv(face.normal, box),
        this.atlas?.tile(this.textureForFace(block, face.texture)) ?? FULL_TILE,
      );
    }
    return this.finishSpecialHeldGeometry(positions, normals, uvs, indices, 1);
  }

  private geometryFromBedParts(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const parts = bedItemVisualParts();
    for (const piece of parts) {
      for (let index = 0; index < CUBE_FACES.length; index += 1) {
        const face = CUBE_FACES[index]!;
        const surface = piece.faces[BED_FACE_DIRECTIONS[index]!];
        if (!surface) continue;
        this.appendHeldQuad(
          positions, normals, uvs, indices,
          face.corners.map((corner) => [
            (corner[0] - 0.5) * piece.size[0] + piece.center[0],
            (corner[1] - 0.5) * piece.size[1] + piece.center[1],
            (corner[2] - 0.5) * piece.size[2] + piece.center[2],
          ]),
          face.normal,
          surface.uv,
          FULL_TILE,
          false,
          surface.rotation,
        );
      }
    }
    return this.finishSpecialHeldGeometry(positions, normals, uvs, indices, parts.length);
  }

  /**
   * Held/GUI mesh for UV-atlas blocks (lantern, chain). Uses the same tile
   * rectangles as ChunkMesher instead of stretching the full PNG across each cuboid.
   */
  private geometryFromAtlasParts(
    cuboids: readonly { readonly box: LocalBox; readonly uvDown: TextureUvRect; readonly uvUp: TextureUvRect; readonly uvSide: TextureUvRect }[],
    planes: readonly { readonly corners: readonly (readonly [number, number, number])[]; readonly uv: TextureUvRect }[],
    textureKey: string,
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const tile = this.atlas?.tile(textureKey) ?? FULL_TILE;
    for (const part of cuboids) {
      for (const face of CUBE_FACES) {
        const ny = face.normal[1];
        const uv = ny > 0.5 ? part.uvUp : ny < -0.5 ? part.uvDown : part.uvSide;
        this.appendHeldQuad(
          positions, normals, uvs, indices,
          face.corners.map((corner) => [
            part.box.minX + corner[0] * (part.box.maxX - part.box.minX) - 0.5,
            part.box.minY + corner[1] * (part.box.maxY - part.box.minY) - 0.5,
            part.box.minZ + corner[2] * (part.box.maxZ - part.box.minZ) - 0.5,
          ]),
          face.normal,
          uv,
          tile,
        );
      }
    }
    for (const plane of planes) {
      const corners = plane.corners.map((corner) => [
        corner[0] - 0.5,
        corner[1] - 0.5,
        corner[2] - 0.5,
      ] as [number, number, number]);
      const ax = corners[1]![0] - corners[0]![0];
      const ay = corners[1]![1] - corners[0]![1];
      const az = corners[1]![2] - corners[0]![2];
      const bx = corners[3]![0] - corners[0]![0];
      const by = corners[3]![1] - corners[0]![1];
      const bz = corners[3]![2] - corners[0]![2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const normal: [number, number, number] = [nx / len, ny / len, nz / len];
      this.appendHeldQuad(positions, normals, uvs, indices, corners, normal, plane.uv, tile);
      this.appendHeldQuad(
        positions, normals, uvs, indices,
        [corners[0]!, corners[3]!, corners[2]!, corners[1]!],
        [-normal[0], -normal[1], -normal[2]],
        plane.uv,
        tile,
        true,
      );
    }
    const geometry = this.finishSpecialHeldGeometry(
      positions, normals, uvs, indices, cuboids.length + planes.length,
    );
    geometry.userData.specialHeldAtlasUv = true;
    return geometry;
  }

  private appendHeldQuad(
    positions: number[],
    normals: number[],
    uvs: number[],
    indices: number[],
    corners: readonly (readonly [number, number, number])[],
    normal: readonly [number, number, number],
    textureUv: readonly [number, number, number, number],
    tile: AtlasTile,
    backFace = false,
    uvRotation: 0 | 90 | 180 | 270 = 0,
  ): void {
    const base = positions.length / 3;
    const u0 = lerp(tile.u0, tile.u1, textureUv[0]);
    const v0 = lerp(tile.v0, tile.v1, textureUv[1]);
    const u1 = lerp(tile.u0, tile.u1, textureUv[2]);
    const v1 = lerp(tile.v0, tile.v1, textureUv[3]);
    const baseUv = backFace
      ? [[u0, v0], [u0, v1], [u1, v1], [u1, v0]] as const
      : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const;
    const uv = uvRotation === 0 ? baseUv : baseUv.map((_, index) =>
      baseUv[(index + uvRotation / 90) % 4]!);
    for (let index = 0; index < 4; index += 1) {
      positions.push(...corners[index]!);
      normals.push(...normal);
      uvs.push(...uv[index]!);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  private finishSpecialHeldGeometry(
    positions: number[],
    normals: number[],
    uvs: number[],
    indices: number[],
    partCount: number,
  ): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    geometry.userData.specialHeldModel = true;
    geometry.userData.specialHeldBoxes = partCount;
    return geometry;
  }

  private atlasCuboidGeometry(
    size: readonly [number, number, number],
    center: readonly [number, number, number],
    textureKey: string,
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const tile = this.atlas?.tile(textureKey) ?? FULL_TILE;
    for (const face of CUBE_FACES) {
      const base = positions.length / 3;
      for (const corner of face.corners) {
        positions.push(
          (corner[0] - 0.5) * size[0] + center[0],
          (corner[1] - 0.5) * size[1] + center[1],
          (corner[2] - 0.5) * size[2] + center[2],
        );
        normals.push(...face.normal);
      }
      uvs.push(tile.u0, tile.v0, tile.u1, tile.v0, tile.u1, tile.v1, tile.u0, tile.v1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    geometry.userData.specialHeldModel = true;
    return geometry;
  }

  private blockGeometry(block: BlockDefinition): THREE.BufferGeometry {
    let geometry = this.blockGeometries.get(block.id);
    if (geometry) return geometry;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const table = block.renderShape === 'enchanting_table';
    const height = table ? ENCHANTING_TABLE_HEIGHT : 1;
    const tableBox: LocalBox = { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: height, maxZ: 1 };
    let vegetation = false;
    for (const face of CUBE_FACES) {
      const base = positions.length / 3;
      const tint = this.faceTint(block, face.texture);
      if (tint !== WHITE_TINT) vegetation = true;
      for (const corner of face.corners) {
        positions.push(corner[0] - 0.5, corner[1] * height - 0.5, corner[2] - 0.5);
        normals.push(...face.normal);
        colors.push(tint[0], tint[1], tint[2]);
      }
      const tile = this.atlas?.tile(this.textureForFace(block, face.texture)) ?? FULL_TILE;
      if (!table) {
        uvs.push(tile.u0, tile.v0, tile.u1, tile.v0, tile.u1, tile.v1, tile.u0, tile.v1);
      } else {
        const rect = heldLocalFaceUv(face.normal, tableBox);
        const u0 = lerp(tile.u0, tile.u1, rect[0]);
        const v0 = lerp(tile.v0, tile.v1, rect[1]);
        const u1 = lerp(tile.u0, tile.u1, rect[2]);
        const v1 = lerp(tile.v0, tile.v1, rect[3]);
        uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (vegetation) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    this.blockGeometries.set(block.id, geometry);
    return geometry;
  }

  private faceTint(
    block: BlockDefinition,
    face: CubeFace['texture'],
  ): readonly [number, number, number] {
    return vegetationTextureTint(block.biomeTint, this.textureForFace(block, face));
  }

  private blockUsesVegetationTint(block: BlockDefinition): boolean {
    if (block.renderShape !== 'cube') return false;
    return CUBE_FACES.some((face) => this.faceTint(block, face.texture) !== WHITE_TINT);
  }

  private blockMaterial(block: BlockDefinition): THREE.MeshBasicMaterial {
    const vegetation = this.blockUsesVegetationTint(block);
    const layer = vegetation ? `${block.renderLayer}:vegetation-tint` : block.renderLayer;
    let material = this.blockMaterials.get(layer);
    if (material) return material;
    const map = this.atlas?.texture ?? this.fallbackTexture;
    material = createEntityMaterial({
      map,
      alphaTest: block.renderLayer === 'cutout' ? 0.42 : 0,
      transparent: block.renderLayer === 'translucent',
      opacity: block.renderLayer === 'translucent' ? 0.72 : 1,
      depthWrite: block.renderLayer !== 'translucent',
    });
    if (vegetation) {
      material.vertexColors = true;
      const baseKey = material.customProgramCacheKey;
      material.customProgramCacheKey = () => `${baseKey()}:vegetation-tint`;
    }
    this.blockMaterials.set(layer, material);
    return material;
  }

  private chestMaterial(textureKey = CHEST_TEXTURE_KEY): THREE.MeshBasicMaterial {
    const existing = this.chestEntityMaterials.get(textureKey);
    if (existing) return existing;
    const material = createEntityMaterial({
      map: this.itemTexture(textureKey),
      wrap: false,
    });
    material.userData.chestEntityTexture = textureKey;
    this.chestEntityMaterials.set(textureKey, material);
    return material;
  }

  private generatedMesh(texturePath: string): THREE.Mesh {
    let geometry = this.generatedGeometries.get(texturePath);
    if (!geometry) {
      geometry = createGeneratedItemGeometry({ width: 1, height: 1, alpha: new Uint8Array([255]) });
      this.generatedGeometries.set(texturePath, geometry);
    }
    let surface = this.itemMaterials.get(texturePath);
    if (!surface) {
      surface = createEntityMaterial({
        map: this.itemTexture(texturePath),
        alphaTest: 0.08,
        side: THREE.FrontSide,
        wrap: false,
      });
      this.itemMaterials.set(texturePath, surface);
    }
    return new THREE.Mesh(geometry, surface);
  }

  async loadGeneratedAsset(texturePath: string): Promise<void> {
    if (this.generatedGeometries.has(texturePath) && this.itemTextures.has(texturePath)) return;
    const image = new Image();
    image.decoding = 'async';
    image.src = TextureAtlas.url(texturePath);
    if (typeof image.decode === 'function') await image.decode();
    else await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(`Unable to load item texture: ${texturePath}`));
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error(`Unable to inspect item texture: ${texturePath}`);
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0);
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const alpha = new Uint8Array(canvas.width * canvas.height);
    for (let index = 0; index < alpha.length; index += 1) alpha[index] = rgba[index * 4 + 3]!;
    const previousGeometry = this.generatedGeometries.get(texturePath);
    previousGeometry?.dispose();
    const mask: GeneratedItemMask = {
      width: canvas.width,
      height: canvas.height,
      alpha,
    };
    this.generatedMasks.set(texturePath, mask);
    const contourFaces = TOOL_TEXTURES.has(texturePath);
    this.generatedGeometries.set(texturePath, createGeneratedItemGeometry(mask, { contourFaces }));
    const texture = new THREE.Texture(image);
    if (contourFaces) texture.channel = 1;
    texture.needsUpdate = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.itemTextures.get(texturePath)?.dispose();
    this.itemTextures.set(texturePath, texture);
  }

  private loadImageElement(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Unable to load ${url}`));
      image.src = url;
    });
  }

  private async ensureDecodedTexture(texturePath: string): Promise<void> {
    const existing = this.itemTextures.get(texturePath);
    if (existing?.image) return;
    const image = await this.loadImageElement(TextureAtlas.url(texturePath));
    const texture = new THREE.Texture(image);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.itemTextures.get(texturePath)?.dispose();
    this.itemTextures.set(texturePath, texture);
  }

  private itemTexture(texturePath: string): THREE.Texture {
    let texture = this.itemTextures.get(texturePath);
    if (texture) return texture;
    texture = typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(TextureAtlas.url(texturePath));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.itemTextures.set(texturePath, texture);
    return texture;
  }

  private textureForFace(block: BlockDefinition, face: CubeFace['texture']): string {
    const textures = block.textures;
    if (face === 'top') return textures.top ?? textures.all ?? textures.side ?? 'block/missing';
    if (face === 'bottom') return textures.bottom ?? textures.all ?? textures.side ?? 'block/missing';
    if (face === 'front') return textures.front ?? textures.side ?? textures.all ?? 'block/missing';
    return textures.side ?? textures.all ?? textures.top ?? 'block/missing';
  }

  private createFallbackTexture(): THREE.Texture {
    if (typeof document === 'undefined') return new THREE.Texture();
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#d332ce';
    context.fillRect(0, 0, 2, 2);
    context.fillStyle = '#171419';
    context.fillRect(0, 0, 1, 1);
    context.fillRect(1, 1, 1, 1);
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('ItemVisualFactory has been disposed');
  }
}
