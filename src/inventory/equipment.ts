import { getItemEnchantment } from '../enchanting/metadata';
import type { PlayerEquipmentState } from '../../shared/protocol';
import type { Inventory } from './inventory';
import type { ItemStack } from './types';

export const EMPTY_PLAYER_EQUIPMENT: PlayerEquipmentState = Object.freeze({
  head: null,
  chest: null,
  legs: null,
  feet: null,
});

function wornEnchanted(stack: ItemStack | null): boolean {
  return getItemEnchantment(stack) !== undefined;
}

/** Item ids plus a glint bit. Full stacks stay in the inventory packet. */
export function playerEquipmentFromInventory(
  inventory: Pick<Inventory, 'armor'>,
): PlayerEquipmentState {
  const armor = inventory.armor;
  return {
    head: armor.head?.itemId ?? null,
    chest: armor.chest?.itemId ?? null,
    legs: armor.legs?.itemId ?? null,
    feet: armor.feet?.itemId ?? null,
    enchanted: {
      head: wornEnchanted(armor.head),
      chest: wornEnchanted(armor.chest),
      legs: wornEnchanted(armor.legs),
      feet: wornEnchanted(armor.feet),
    },
  };
}
