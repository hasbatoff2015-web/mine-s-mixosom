import { getItemDefinition } from './registry';
import { getBlockDefinition } from '../blocks';
import type { ItemDefinition } from './types';
import { itemHeldMeshKind } from './itemRenderProfiles';

export type SpecialIconCategory = 'stairs' | 'slab' | 'button' | 'pressure_plate' | 'chest' | 'generic';

export interface SpecialIconPose {
  readonly rotationDeg: readonly [number, number, number];
}

/** Shared isometric preview angle. Size is auto-fit from bounds, not padding. */
export const SPECIAL_ICON_ROTATION_DEG = [30, 225, 0] as const;

/**
 * Dominant projected dimension occupies this fraction of the square target.
 * Leaves a small margin so the model does not touch the slot frame.
 */
export const SPECIAL_ICON_FILL = 0.86;

const sharedPose: SpecialIconPose = Object.freeze({ rotationDeg: SPECIAL_ICON_ROTATION_DEG });

export const SPECIAL_ICON_POSES: Readonly<Record<SpecialIconCategory, SpecialIconPose>> = Object.freeze({
  stairs: sharedPose,
  slab: sharedPose,
  button: sharedPose,
  pressure_plate: sharedPose,
  chest: sharedPose,
  generic: sharedPose,
});

export type ItemIconKind = 'texture' | 'special_preview';

export interface ItemIconDescriptor {
  readonly kind: ItemIconKind;
  readonly texturePath?: string;
  readonly category?: SpecialIconCategory;
  /** Tall sprites keep native aspect via CSS `object-fit: contain`; never square-stretch. */
  readonly preserveAspect?: boolean;
}

/**
 * Orthographic half-extent so the XY AABB fills `fill` of a square looking down -Z.
 * Smaller extent → larger on-screen model. No per-item scale.
 */
export function orthographicFitExtent(width: number, height: number, fill = SPECIAL_ICON_FILL): number {
  const half = Math.max(width, height, 1e-6) * 0.5;
  const safeFill = Math.min(0.94, Math.max(0.7, fill));
  return half / safeFill;
}

export function specialIconCategory(itemOrId: string | ItemDefinition): SpecialIconCategory | undefined {
  const item = typeof itemOrId === 'string' ? getItemDefinition(itemOrId) : itemOrId;
  if (item.kind !== 'block') return undefined;
  switch (getBlockDefinition(item.blockId).renderShape) {
    case 'stairs': return 'stairs';
    case 'slab': return 'slab';
    case 'button': return 'button';
    case 'pressure_plate': return 'pressure_plate';
    case 'chest': return 'chest';
    default: return undefined;
  }
}

export function specialIconPose(category: SpecialIconCategory | undefined): SpecialIconPose {
  return SPECIAL_ICON_POSES[category ?? 'generic'];
}

/**
 * Any special held model uses the canonical preview pipeline.
 * Unknown shapes fall back to `generic` pose; size/color-space stay automatic.
 */
/**
 * 3D GUI bake for placeable block models (cubes + special shapes).
 * Generated sprites (torch, door, ladder, plants) stay 2D item textures.
 */
export function usesBlockModelIcon(itemOrId: string | ItemDefinition): boolean {
  const item = typeof itemOrId === 'string' ? getItemDefinition(itemOrId) : itemOrId;
  if (item.kind !== 'block') return false;
  if (item.texture.startsWith('item/')) return false;
  return itemHeldMeshKind(item) !== 'generated';
}

export function itemIconDescriptor(itemOrId: string | ItemDefinition): ItemIconDescriptor {
  const item = typeof itemOrId === 'string' ? getItemDefinition(itemOrId) : itemOrId;
  if (usesBlockModelIcon(item)) {
    return { kind: 'special_preview', category: specialIconCategory(item) ?? 'generic' };
  }
  const preserveAspect = item.id === 'oak_door' || item.id === 'sugar_cane';
  // Inventory icon only. The held bow and its pull stages stay on `item/bow`.
  const texturePath = item.id === 'bow' ? 'item/bow_icon' : item.texture;
  return {
    kind: 'texture',
    texturePath,
    ...(preserveAspect ? { preserveAspect: true } : {}),
  };
}

/** Cube GUI tiles use `item.texture`, which prefers block `front` over `side`. */
export function usesFrontFacingGuiTexture(itemOrId: string | ItemDefinition): boolean {
  const item = typeof itemOrId === 'string' ? getItemDefinition(itemOrId) : itemOrId;
  if (item.kind !== 'block') return false;
  const front = getBlockDefinition(item.blockId).textures.front;
  return !!front && item.texture === front;
}

export function usesCanonicalSpecialPreview(itemOrId: string | ItemDefinition): boolean {
  return itemIconDescriptor(itemOrId).kind === 'special_preview';
}
