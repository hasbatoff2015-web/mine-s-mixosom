import type { ItemMetadata } from '../inventory/types';
import { getItemDefinition } from '../items';
import { hasEnchantment } from './metadata';
import { DURABILITY_MULTIPLIER } from './types';

function baseDurability(itemId: string): number | undefined {
  try {
    const definition = getItemDefinition(itemId);
    return 'durability' in definition ? definition.durability : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Maximum remaining durability for this stack. Durability enchantment raises
 * the base definition by 50%, rounded. Other items keep the registry value.
 */
export function effectiveMaxDurability(stack: { readonly itemId: string; readonly metadata?: ItemMetadata }): number | undefined {
  const base = baseDurability(stack.itemId);
  if (base === undefined) return undefined;
  if (!hasEnchantment(stack, 'durability')) return base;
  return Math.round(base * DURABILITY_MULTIPLIER);
}
