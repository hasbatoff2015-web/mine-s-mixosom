import { BLOCK_FAMILIES } from './blockFamilies';
import { BlockId, type BlockSoundGroup, type ToolType } from './types';

export const woods = ['oak', 'birch', 'spruce'] as const;
const woodNames = ['дуб', 'берёза', 'ель'];
export const colors = [
  'white',
  'orange',
  'magenta',
  'light_blue',
  'yellow',
  'lime',
  'pink',
  'gray',
  'light_gray',
  'cyan',
  'purple',
  'blue',
  'brown',
  'green',
  'red',
  'black',
] as const;
const shades = [
  'белый',
  'оранжевый',
  'пурпурный',
  'голубой',
  'жёлтый',
  'лаймовый',
  'розовый',
  'серый',
  'светло-серый',
  'бирюзовый',
  'фиолетовый',
  'синий',
  'коричневый',
  'зелёный',
  'красный',
  'чёрный',
];

export interface Decor {
  id: BlockId;
  key: string;
  name: string;
  kind: string;
  texture: string;
  tool: ToolType;
  full?: BlockId;
  sound: BlockSoundGroup;
  floor?: boolean;
  seat?: boolean;
  interactive?: boolean;
  display?: boolean;
  tall?: boolean;
  light?: number;
  toggle?: BlockId;
  drop?: string;
  candles?: number;
}

export const decor: Decor[] = [];
function add(id: number, key: string, name: string, texture: string, options: Partial<Decor> = {}) {
  decor.push({ id, key, name, texture, kind: key, tool: 'axe', sound: 'wood', ...options });
}

// Fixed ranges. Only append variants, never reorder the material/color palettes.
woods.forEach((wood, i) => {
  const title = (noun: string) => noun + ' · ' + woodNames[i];
  const texture = wood + '_planks';
  add(400 + i, wood + '_chair', title('Стул'), texture, { kind: 'chair', seat: true, floor: true });
  add(403 + i, wood + '_bench', title('Скамейка'), texture, { kind: 'bench', seat: true, floor: true });
  add(406 + i, wood + '_table', title('Обеденный стол'), texture, { kind: 'table', floor: true });
});
add(409, 'throne', 'Королевский трон', 'spruce_planks', { seat: true, floor: true, tall: true });
colors.forEach((color, i) => {
  add(410 + i, color + '_sofa', 'Диван · ' + shades[i], color + '_wool', {
    kind: 'sofa',
    sound: 'wool',
    seat: true,
    floor: true,
  });
});

const lights = [
  ['candle', 'Восковая свеча', 'white_wool', 9],
  ['fireplace', 'Камин', 'stone_bricks', 15],
  ['campfire', 'Костёр', 'oak_log', 14],
  ['crystal_lamp', 'Мифриловый светильник', 'diamond_block', 15],
] as const;
lights.forEach(([kind, name, texture, light], i) => {
  const id = 430 + i * 2;
  const props: Partial<Decor> = {
    kind,
    floor: true,
    interactive: true,
    tool: i === 2 ? 'axe' : 'pickaxe',
    sound: i === 2 ? 'wood' : 'stone',
  };
  add(id, kind, name, texture, { ...props, light, toggle: id + 1 });
  add(id + 1, kind + '_off', name + ' (выкл.)', texture, { ...props, toggle: id, drop: kind });
});
add(BlockId.LanternOff, 'lantern_off', 'Светильник (выкл.)', 'lantern_off', {
  toggle: BlockId.Lantern,
  drop: 'lantern',
  interactive: true,
  tool: 'pickaxe',
  sound: 'glass',
});
export function toggleTarget(id: number) {
  return id === BlockId.Lantern ? BlockId.LanternOff : decorOf(id)?.toggle;
}

colors.forEach((color, i) => {
  add(440 + i, color + '_carpet', 'Ковёр · ' + shades[i], color + '_wool', {
    kind: 'carpet',
    sound: 'wool',
    tool: 'shears',
    floor: true,
  });
  if (i)
    add(
      460 + i,
      color + '_bed',
      'Кровать · ' + shades[i]?.replace(/[ыо]й$/, 'ая').replace(/ий$/, 'яя'),
      color + '_wool',
      { kind: 'bed', interactive: true },
    );
});
export function isBed(id: number) {
  return id === BlockId.WhiteBed || decorOf(id)?.kind === 'bed';
}

export const flowers = [
  ['rose_bush', 'Розовый куст', 'pink_wool'],
  ['lavender', 'Лаванда', 'purple_wool'],
  ['sunflower', 'Подсолнух', 'yellow_wool'],
  ['cornflower', 'Василёк', 'blue_wool'],
  ['lily', 'Белая лилия', 'white_wool'],
  ['heather', 'Вереск', 'magenta_wool'],
] as const;
flowers.forEach(([key, name, texture], i) =>
  add(480 + i, key, name, texture, { kind: 'flower', floor: true, tool: 'shears', sound: 'dirt' }),
);
add(486, 'flower_pot', 'Глиняный горшок', 'bricks', {
  interactive: true,
  display: true,
  floor: true,
  tool: 'pickaxe',
  sound: 'stone',
});
export function pottable(key: string) {
  return (
    flowers.some((f) => f[0] === key) ||
    [
      'dandelion',
      'poppy',
      'oxeye_daisy',
      'fern',
      'oak_sapling',
      'birch_sapling',
      'spruce_sapling',
      'enchantment_flower',
    ].includes(key)
  );
}

const masonry = { tool: 'pickaxe', sound: 'stone' } as const;
add(BlockId.GlassPane, 'glass_pane', 'Стеклянная панель', 'glass', { ...masonry, sound: 'glass' });
add(BlockId.IronBars, 'iron_bars', 'Железная решётка', 'iron_block', masonry);
add(BlockId.Chimney, 'chimney', 'Кирпичный дымоход', 'bricks', masonry);
woods.forEach((wood, i) =>
  add(493 + i, wood + '_trapdoor', 'Люк · ' + woodNames[i], wood + '_planks', {
    kind: 'trapdoor',
    interactive: true,
  }),
);
const materials = ['дуб', 'берёза', 'ель', 'камень', 'булыжник', 'кирпич', 'каменный кирпич'];
BLOCK_FAMILIES.forEach((family, i) => {
  const props = { tool: family.tool, sound: family.tool === 'axe' ? 'wood' : 'stone' } as const;
  add(500 + i, family.key + '_vertical_slab', 'Вертикальная плита · ' + materials[i], family.sourceItem, {
    ...props,
    kind: 'vertical',
    full: family.sourceBlockId,
  });
  add(510 + i, family.key + '_column', 'Колонна · ' + materials[i], family.sourceItem, {
    ...props,
    kind: 'column',
  });
});
add(BlockId.Barrel, 'barrel', 'Бочка', 'spruce_planks', { interactive: true });
add(BlockId.ArmorStand, 'armor_stand', 'Стойка для брони', 'oak_planks', {
  interactive: true,
  display: true,
  floor: true,
  tall: true,
});
add(BlockId.ToolRack, 'tool_rack', 'Настенное крепление', 'spruce_planks', { interactive: true, display: true });
add(BlockId.Aquarium, 'aquarium', 'Аквариум', 'glass', { sound: 'glass', tool: 'pickaxe', floor: true });
for (const [i, [metal, name, texture]] of (
  [
    ['bronze', 'Бронзовый', 'bronze'],
    ['silver', 'Серебряный', 'iron_block'],
    ['gold', 'Золотой', 'gold_block'],
  ] as const
).entries())
  add(526 + i, metal + '_trophy', name + ' кубок', texture, { ...masonry, kind: 'trophy', floor: true });
export function isTrophy(id: number) {
  return decorOf(id)?.kind === 'trophy';
}
// Extra candle counts are block-only variants. Switching preserves the stack size.
for (const count of [2, 3]) {
  const lit = 530 + (count - 2) * 2;
  for (const off of [0, 1])
    add(lit + off, 'candles_' + count + (off ? '_off' : ''), 'Свечи × ' + count, 'white_wool', {
      kind: 'candle',
      candles: count,
      drop: 'candle',
      light: off ? undefined : 9 + count,
      toggle: lit + 1 - off,
      interactive: true,
      floor: true,
    });
}
export function candleOffsets(count = 1) {
  return count === 3
    ? ([
        [-3, 2, 7],
        [3, 2, 6],
        [0, -3, 9],
      ] as const)
    : count === 2
      ? ([
          [-3, 1, 7],
          [3, -1, 9],
        ] as const)
      : ([[0, 1, 8]] as const);
}

const byId = new Map(decor.map((entry) => [entry.id, entry]));
export function decorOf(id: number) {
  return id < 400 ? undefined : byId.get(id);
}
export function interactiveDecor(id: number) {
  const entry = decorOf(id);
  return id === BlockId.Lantern || Boolean(entry?.seat || entry?.interactive);
}
