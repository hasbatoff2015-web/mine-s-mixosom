import { BLOCK_FAMILIES } from '../blocks/blockFamilies';
import { colors, woods } from '../blocks/decor';
import type { Ingredient, Recipe } from './types';

export function decorRecipes(): Recipe[] {
  const recipes: Recipe[] = [];
  function craft(id: string, pattern: string[], key: Record<string, Ingredient>, count = 1) {
    recipes.push({
      id,
      type: 'shaped',
      pattern,
      key,
      output: { item: id, count },
      gridSize: pattern.length > 2 || pattern[0]!.length > 2 ? 3 : 2,
    });
  }
  const P = { tag: 'planks' },
    L = { tag: 'log' },
    S = 'stick',
    I = 'iron_ingot',
    B = 'bricks',
    G = 'glass';
  for (const wood of woods) {
    const M = wood + '_planks';
    craft(wood + '_chair', ['M ', 'MM', 'SS'], { M, S });
    craft(wood + '_bench', ['MMM', 'S S', ' S '], { M, S }, 2);
    craft(wood + '_table', ['MMM', 'S S'], { M, S });
    craft(wood + '_trapdoor', ['MSM', 'MSM'], { M, S }, 2);
  }
  for (const color of colors) {
    const W = color + '_wool';
    craft(color + '_carpet', ['WW'], { W }, 3);
    craft(color + '_sofa', ['WWW', 'PWP'], { W, P });
    if (color !== 'white') craft(color + '_bed', ['WW', 'PP'], { W, P });
  }
  craft('throne', ['GWG', 'PWP', 'PPP'], { G: 'gold_ingot', W: 'red_wool', P });
  craft('candle', ['S', 'W'], { S: 'string', W: 'white_wool' }, 3);
  craft('campfire', [' S ', 'SCS', 'LLL'], { S, C: 'coal', L });
  craft('fireplace', ['BBB', 'BLB', 'CCC'], { B, L, C: 'cobblestone' });
  craft('crystal_lamp', [' M ', ' G ', ' I '], { M: 'mithrite_ingot', G: 'glowstone', I });
  craft('flower_pot', ['C C', ' C '], { C: 'clay_ball' });
  // Propagate from common wildflowers. No changes to old chunk generation.
  for (const [id, F, H] of [
    ['rose_bush', 'poppy', 'poppy'],
    ['lavender', 'poppy', 'dandelion'],
    ['sunflower', 'dandelion', 'dandelion'],
    ['cornflower', 'oxeye_daisy', 'dandelion'],
    ['lily', 'oxeye_daisy', 'oxeye_daisy'],
    ['heather', 'poppy', 'oxeye_daisy'],
  ] as const)
    craft(id, ['FH', ' D'], { F, H, D: 'dirt' }, 2);
  craft('glass_pane', ['GGG', 'GGG'], { G }, 16);
  craft('iron_bars', ['III', 'III'], { I }, 12);
  craft('chimney', ['B B', 'B B'], { B }, 3);
  for (const family of BLOCK_FAMILIES) {
    const M = family.sourceItem;
    craft(family.key + '_vertical_slab', ['M', 'M', 'M'], { M }, 6);
    craft(family.key + '_column', [' M ', 'MMM', ' M '], { M }, 5);
  }
  craft('barrel', ['PSP', 'P P', 'PSP'], { P, S });
  craft('armor_stand', ['SSS', ' S ', 'SCS'], { S, C: 'cobblestone' });
  craft('tool_rack', ['I I', 'PPP'], { P, I });
  craft('aquarium', ['GGG', 'GSG', 'PPP'], { G, S: 'sand', P });
  return recipes;
}
