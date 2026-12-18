import type { BlockId } from '../src/blocks';
import { getItemEnchantment } from '../src/enchanting/metadata';
import type { ItemMetadata, ItemStack } from '../src/inventory';
import type { BedRestState } from '../src/world/bed';
import type { EmoteId } from './emotes';

export type PresentedArmorSlot = 'head' | 'chest' | 'legs' | 'feet';

export interface ArmorEnchantmentFlags {
  readonly head: boolean;
  readonly chest: boolean;
  readonly legs: boolean;
  readonly feet: boolean;
}

export interface EquippedArmorPresentation {
  readonly head: ItemStack['itemId'] | null;
  readonly chest: ItemStack['itemId'] | null;
  readonly legs: ItemStack['itemId'] | null;
  readonly feet: ItemStack['itemId'] | null;
  /** Absent on older snapshots. Missing means that piece is not enchanted. */
  readonly enchanted?: ArmorEnchantmentFlags;
}

export const EMPTY_EQUIPPED_ARMOR: EquippedArmorPresentation = Object.freeze({
  head: null,
  chest: null,
  legs: null,
  feet: null,
});

/** Latest authoritative state, separate from the spatial interpolation timeline. */
export interface PlayerPresentationState {
  /** Null means idle; progress is the server's normalized mining accumulator. */
  readonly mining: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly blockId: BlockId;
    readonly progress: number;
  } | null;
  readonly heldItemId: ItemStack['itemId'] | null;
  /** True when the held stack carries its one enchantment. Old snapshots omit it. */
  readonly heldEnchanted?: boolean;
  /** Authoritative second-hand item; currently rendered only for the Totem. */
  readonly offhandItemId?: ItemStack['itemId'] | null;
  readonly bowCharge: number;
  readonly foodUseProgress: number;
  readonly swordBlocking: boolean;
  /** Server-owned bed rest; head cell and orientation identify the pose. */
  readonly bedRest?: BedRestState | null;
  /** Server-owned swing counter. A join establishes a baseline, never replays history. */
  readonly swingSeq: number;
  /** Worn armor item ids. Missing on old snapshots means unequipped. */
  readonly armor?: EquippedArmorPresentation;
  /** Server-owned full-hurt counter. Join establishes a baseline, never replays history. */
  readonly hurtSeq?: number;
  /** Cosmetic one-shot. Null or absent means the player is not emoting. */
  readonly emote?: EmoteId | null;
  /** Increments on each accepted start so a repeated emote restarts remotely. */
  readonly emoteSeq?: number;
}

export interface ArmorSlotReader {
  getSlot(ref: { readonly section: 'armor'; readonly slot: PresentedArmorSlot }): {
    readonly itemId: string;
    readonly metadata?: ItemMetadata;
  } | null;
}

function wornStack(
  inventory: ArmorSlotReader,
  slot: PresentedArmorSlot,
): { readonly itemId: string; readonly metadata?: ItemMetadata } | null {
  return inventory.getSlot({ section: 'armor', slot });
}

export function equippedArmorFromInventory(inventory: ArmorSlotReader): EquippedArmorPresentation {
  const worn = {
    head: wornStack(inventory, 'head'),
    chest: wornStack(inventory, 'chest'),
    legs: wornStack(inventory, 'legs'),
    feet: wornStack(inventory, 'feet'),
  };
  const head = !!getItemEnchantment(worn.head);
  const chest = !!getItemEnchantment(worn.chest);
  const legs = !!getItemEnchantment(worn.legs);
  const feet = !!getItemEnchantment(worn.feet);
  return {
    head: worn.head?.itemId ?? null,
    chest: worn.chest?.itemId ?? null,
    legs: worn.legs?.itemId ?? null,
    feet: worn.feet?.itemId ?? null,
    ...(head || chest || legs || feet ? { enchanted: { head, chest, legs, feet } } : {}),
  };
}

export function equippedArmorFromPartial(armor?: EquippedArmorPresentation | null): EquippedArmorPresentation {
  return {
    head: armor?.head ?? null,
    chest: armor?.chest ?? null,
    legs: armor?.legs ?? null,
    feet: armor?.feet ?? null,
    ...(armor?.enchanted ? {
      enchanted: {
        head: armor.enchanted.head === true,
        chest: armor.enchanted.chest === true,
        legs: armor.enchanted.legs === true,
        feet: armor.enchanted.feet === true,
      },
    } : {}),
  };
}

export function armorEnchantmentFlags(armor?: EquippedArmorPresentation | null): ArmorEnchantmentFlags {
  return {
    head: armor?.enchanted?.head === true,
    chest: armor?.enchanted?.chest === true,
    legs: armor?.enchanted?.legs === true,
    feet: armor?.enchanted?.feet === true,
  };
}

export function presentationHurtSeq(state: PlayerPresentationState): number {
  return state.hurtSeq ?? 0;
}

/** Safety timeout only: never advances progress or predicts a break. */
export const REMOTE_ACTION_STALE_MS = 1500;

export const IDLE_PLAYER_PRESENTATION: PlayerPresentationState = Object.freeze({
  mining: null,
  heldItemId: null,
  offhandItemId: null,
  bowCharge: 0,
  foodUseProgress: 0,
  swordBlocking: false,
  bedRest: null,
  swingSeq: 0,
  armor: EMPTY_EQUIPPED_ARMOR,
  hurtSeq: 0,
});
