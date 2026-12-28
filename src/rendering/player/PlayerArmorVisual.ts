import * as THREE from 'three';
import type { PlayerEquipmentState } from '../../../shared/protocol';
import chainmailUrl from '../../../assets/megacraft/armor/chainmail.png?url';
import goldUrl from '../../../assets/megacraft/armor/gold.png?url';
import ironUrl from '../../../assets/megacraft/armor/iron.png?url';
import diamondUrl from '../../../assets/megacraft/armor/diamond.png?url';
import rubyUrl from '../../../assets/megacraft/armor/ruby.png?url';
import titaniumUrl from '../../../assets/megacraft/armor/titanium.png?url';
import { enchantGlintMaterial } from '../EnchantedGlint';
import { tryGetItemDefinition, type ArmorSlot } from '../../items';
import { useCentroidUVs } from '../TexturedCuboid';
import { PlayerArmorGeometryCache } from './PlayerArmorGeometry';
import {
  bindEntityLightReceiver,
  cloneOwnedEntityMaterial,
  createEntityMaterial,
} from '../worldLighting';
import type { PlayerModelVariant } from '../../player/appearance/PlayerAppearance';
import { PLAYER_MODEL_PIXEL } from './PlayerSkinGeometry';

export { PlayerArmorGeometryCache };
export type ArmorVisualMaterial = 'chainmail' | 'gold' | 'iron' | 'diamond' | 'ruby' | 'titanium';
export type ArmorVisualPart = 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';

export interface ArmorVisualDescriptor {
  readonly itemId: string;
  readonly slot: ArmorSlot;
  readonly material: ArmorVisualMaterial;
}

export interface PlayerArmorRig {
  readonly head: THREE.Group;
  readonly body: THREE.Group;
  readonly rightArm: THREE.Group;
  readonly leftArm: THREE.Group;
  readonly rightLeg: THREE.Group;
  readonly leftLeg: THREE.Group;
}

export interface ArmorMeshPart {
  readonly part: ArmorVisualPart;
  readonly base: THREE.Mesh;
  glint?: THREE.Mesh;
}

const ARMOR_SLOT_NAMES: Readonly<Record<ArmorSlot, string>> = Object.freeze({
  head: 'helmet',
  chest: 'chestplate',
  legs: 'leggings',
  feet: 'boots',
});

const ARMOR_NAME_TO_SLOT: Readonly<Record<string, ArmorSlot>> = Object.freeze({
  helmet: 'head',
  chestplate: 'chest',
  leggings: 'legs',
  boots: 'feet',
});

export const ARMOR_VISUAL_MATERIALS: readonly ArmorVisualMaterial[] = Object.freeze([
  'chainmail',
  'gold',
  'iron',
  'diamond',
  'ruby',
  'titanium',
]);

export const ARMOR_BASE_RENDER_ORDER = 20;
export const ARMOR_PART_RENDER_PRIORITY: Readonly<Record<ArmorVisualPart, number>> = Object.freeze({
  head: 0,
  body: 0,
  rightArm: 1,
  leftArm: 2,
  rightLeg: 1,
  leftLeg: 2,
});

export const ARMOR_TEXTURE_URLS: Readonly<Record<ArmorVisualMaterial, string>> = Object.freeze({
  chainmail: chainmailUrl, gold: goldUrl, iron: ironUrl,
  diamond: diamondUrl, ruby: rubyUrl, titanium: titaniumUrl,
});

const SLOT_PARTS = Object.freeze({
  head: ['head'] as const,
  chest: ['body', 'rightArm', 'leftArm'] as const,
  legs: ['body', 'rightLeg', 'leftLeg'] as const,
  feet: ['rightLeg', 'leftLeg'] as const,
}) satisfies Readonly<Record<ArmorSlot, readonly ArmorVisualPart[]>>;

const EMPTY_EQUIPMENT: PlayerEquipmentState = Object.freeze({
  head: null,
  chest: null,
  legs: null,
  feet: null,
});

function isArmorVisualMaterial(value: string): value is ArmorVisualMaterial {
  return (ARMOR_VISUAL_MATERIALS as readonly string[]).includes(value);
}

/**
 * Resolves registered armor metadata. The chainmail ids are presentation-only
 * compatibility for the preview; chainmail is not added to the
 * gameplay registry, Creative catalog, recipes, defense, or durability here.
 */
export function resolveArmorVisual(itemId?: string | null): ArmorVisualDescriptor | undefined {
  if (!itemId) return undefined;
  const definition = tryGetItemDefinition(itemId);
  if (definition?.kind === 'armor' && isArmorVisualMaterial(definition.material)) {
    return {
      itemId,
      slot: definition.slot,
      material: definition.material,
    };
  }
  const match = /^(chainmail)_(helmet|chestplate|leggings|boots)$/.exec(itemId);
  if (!match) return undefined;
  const material = match[1]!;
  const slot = ARMOR_NAME_TO_SLOT[match[2]!];
  if (!slot || !isArmorVisualMaterial(material)) return undefined;
  return { itemId, slot, material };
}

export function armorVisualItemId(material: ArmorVisualMaterial, slot: ArmorSlot): string {
  return `${material}_${ARMOR_SLOT_NAMES[slot]}`;
}

/** Shared decoded textures and material templates; entity-owned clones keep voxel light isolated. */
export class PlayerArmorMaterialCache {
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly templates = new Map<string, THREE.MeshBasicMaterial>();
  private disposed = false;

  template(material: ArmorVisualMaterial): THREE.MeshBasicMaterial {
    if (this.disposed) throw new Error('PlayerArmorMaterialCache is disposed.');
    const url = ARMOR_TEXTURE_URLS[material];
    const key = material;
    let template = this.templates.get(key);
    if (!template) {
      let texture = this.textures.get(url);
      if (!texture) {
        texture = typeof document === 'undefined'
          ? new THREE.Texture()
          : new THREE.TextureLoader().load(
            url,
            undefined,
            undefined,
            (error) => console.error(`[player-armor] Unable to load ${url}.`, error),
          );
        texture.name = `player-armor-texture:${key}`;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        this.textures.set(url, texture);
      }
      template = createEntityMaterial({
        map: texture,
        alphaTest: 0.1,
        transparent: false,
        depthWrite: true,
      });
      template.name = `player-armor-material:${key}`;
      this.templates.set(key, template);
    }
    return template;
  }

  owned(material: ArmorVisualMaterial): THREE.MeshBasicMaterial {
    const owned = cloneOwnedEntityMaterial(this.template(material));
    useCentroidUVs(owned);
    return owned;
  }

  get textureCount(): number {
    return this.textures.size;
  }

  get materialCount(): number {
    return this.templates.size;
  }

  dispose(): void {
    if (this.disposed) return;
    for (const material of this.templates.values()) material.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.templates.clear();
    this.textures.clear();
    this.disposed = true;
  }
}

export interface PlayerArmorResources {
  readonly materials: PlayerArmorMaterialCache;
  readonly geometries: PlayerArmorGeometryCache;
}

function sameEquipment(a: PlayerEquipmentState, b: PlayerEquipmentState): boolean {
  return a.head === b.head && a.chest === b.chest && a.legs === b.legs && a.feet === b.feet
    && !!a.enchanted?.head === !!b.enchanted?.head && !!a.enchanted?.chest === !!b.enchanted?.chest
    && !!a.enchanted?.legs === !!b.enchanted?.legs && !!a.enchanted?.feet === !!b.enchanted?.feet;
}

/** Slot-independent cuboid shells parented to the canonical animated player pivots. */
export class PlayerArmorVisual {
  private readonly pieces = new Map<ArmorSlot, readonly ArmorMeshPart[]>();
  private readonly ownedMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private equipmentValue: PlayerEquipmentState = EMPTY_EQUIPMENT;
  private initialized = false;
  private hidden = false;
  private disposed = false;

  constructor(
    private readonly rig: PlayerArmorRig,
    private readonly resources: PlayerArmorResources,
    private model: PlayerModelVariant,
  ) {}

  get equipment(): PlayerEquipmentState {
    return { ...this.equipmentValue };
  }

  setEquipment(
    equipment: PlayerEquipmentState = EMPTY_EQUIPMENT,
  ): boolean {
    if (this.disposed) return false;
    if (this.initialized && sameEquipment(this.equipmentValue, equipment)) return false;
    this.initialized = true;
    this.equipmentValue = equipment.enchanted
      ? { ...equipment, enchanted: { ...equipment.enchanted } } : { ...equipment };
    this.syncVisibilityAndMaterials();
    return true;
  }

  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.syncVisibilityAndMaterials();
  }

  setModel(model: PlayerModelVariant): void {
    this.model = model;
    for (const pieces of this.pieces.values()) {
      for (const piece of pieces) this.positionPiece(piece);
    }
    this.syncVisibilityAndMaterials();
  }

  meshes(slot: ArmorSlot): readonly ArmorMeshPart[] {
    return this.pieces.get(slot) ?? [];
  }

  dispose(): void {
    if (this.disposed) return;
    for (const pieces of this.pieces.values()) {
      for (const piece of pieces) {
        piece.base.removeFromParent();
      }
    }
    for (const material of this.ownedMaterials.values()) material.dispose();
    this.ownedMaterials.clear();
    this.pieces.clear();
    this.disposed = true;
  }

  private ensureArmorGlint(piece: ArmorMeshPart): THREE.Mesh {
    let glint = piece.glint;
    if (!glint) {
      glint = new THREE.Mesh(piece.base.geometry, enchantGlintMaterial(piece.base.material));
      glint.name = 'enchant-glint';
      piece.base.add(glint);
      piece.glint = glint;
    }
    const material = enchantGlintMaterial(piece.base.material);
    glint.geometry = piece.base.geometry;
    if (glint.material !== material) glint.material = material;
    const coveredBy = piece.base.renderOrder;
    glint.renderOrder = coveredBy + 1;
    glint.position.set(0, 0, 0);
    glint.rotation.set(0, 0, 0);
    glint.scale.set(1, 1, 1);
    glint.frustumCulled = piece.base.frustumCulled;
    return glint;
  }

  private createPiece(descriptor: ArmorVisualDescriptor, part: ArmorVisualPart): ArmorMeshPart {
    const { slot } = descriptor;
    const geometry = this.resources.geometries.get(slot, part, descriptor.material === 'titanium', this.model);
    const base = new THREE.Mesh(geometry, this.ownedMaterial(descriptor, part));
    base.name = `player-armor:${slot}:${part}:shell-base`;
    const priority = ARMOR_PART_RENDER_PRIORITY[part];
    base.renderOrder = ARMOR_BASE_RENDER_ORDER + priority;
    base.visible = false;
    this.rig[part].add(base);
    bindEntityLightReceiver(base);
    const piece = { part, base };
    this.positionPiece(piece);
    return piece;
  }

  private positionPiece(piece: ArmorMeshPart): void {
    const part = piece.part;
    let x = 0;
    let y = 0;
    if (part === 'head') y = 4 * PLAYER_MODEL_PIXEL;
    else if (part === 'body') y = 6 * PLAYER_MODEL_PIXEL;
    else if (part === 'rightLeg' || part === 'leftLeg') y = -6 * PLAYER_MODEL_PIXEL;
    else {
      x = (part === 'rightArm' ? 1 : -1) * (this.model === 'slim' ? 0.5 : 1) * PLAYER_MODEL_PIXEL;
      y = -4 * PLAYER_MODEL_PIXEL;
    }
    piece.base.position.set(x, y, 0);
  }

  private ownedMaterial(
    descriptor: ArmorVisualDescriptor,
    part: ArmorVisualPart,
  ): THREE.MeshBasicMaterial {
    const priority = ARMOR_PART_RENDER_PRIORITY[part];
    const key = `${descriptor.material}:base:priority-${priority}`;
    let material = this.ownedMaterials.get(key);
    if (!material) {
      material = this.resources.materials.owned(descriptor.material);
      material.name = `player-armor-owned:${key}`;
      // Resolve ties at neighbouring limbs without pulling grazing faces
      // (especially the tops of the legs) through the plates above them.
      material.polygonOffset = priority > 0;
      material.polygonOffsetUnits = -priority;
      this.ownedMaterials.set(key, material);
    }
    return material;
  }

  private syncVisibilityAndMaterials(): void {
    for (const slot of Object.keys(SLOT_PARTS) as ArmorSlot[]) {
      const descriptor = resolveArmorVisual(this.equipmentValue[slot]);
      const visible = !this.hidden && descriptor?.slot === slot;
      // Build each slot on its first visible equip. Keep mesh identity for swaps.
      let pieces = this.pieces.get(slot);
      if (!pieces) {
        if (!visible || !descriptor) continue;
        pieces = SLOT_PARTS[slot].map(part => this.createPiece(descriptor, part));
        this.pieces.set(slot, pieces);
      }
      for (const piece of pieces) {
        piece.base.visible = visible;
        if (visible && descriptor) {
          piece.base.geometry = this.resources.geometries.get(slot, piece.part, descriptor.material === 'titanium', this.model);
          piece.base.material = this.ownedMaterial(descriptor, piece.part);
        }
        const enchanted = visible && this.equipmentValue.enchanted?.[slot] === true;
        if (enchanted) this.ensureArmorGlint(piece).visible = true;
        else if (piece.glint) piece.glint.visible = false;
      }
    }
  }
}
