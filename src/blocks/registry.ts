import { decor } from './decor';
import {
  BlockId,
  type BlockBiomeTint,
  type BlockCategory,
  type BlockDefinition,
  type BlockDrop,
  type BlockLightingMode,
  type BlockTextures,
  type BlockRenderLayer,
  type BlockRenderShape,
  type TranslucentMaterial,
  type ToolTier,
  type ToolType,
  type PressurePlateTrigger,
  type BlockSoundGroup,
} from './types';
import { BLOCK_FAMILIES } from './blockFamilies';
import { inferBlockSoundGroup } from './soundGroups';
import { GRAVEL_FLINT_CHANCE, LEAF_SAPLING_CHANCE } from './dropTables';
import { requiredDisplayName } from '../i18n';

interface BlockOptions {
  category?: BlockCategory;
  hardness?: number;
  solid?: boolean;
  opaque?: boolean;
  occludesFaces?: boolean;
  renderLayer?: BlockRenderLayer;
  renderShape?: BlockRenderShape;
  lightingMode?: BlockLightingMode;
  biomeTint?: BlockBiomeTint;
  translucentMaterial?: TranslucentMaterial;
  tool?: ToolType;
  tier?: ToolTier;
  drop?: BlockDrop | false;
  textures?: BlockTextures;
  emission?: number;
  flammable?: boolean;
  gravity?: boolean;
  replaceable?: boolean;
  fluidDisplaceable?: boolean;
  liquid?: boolean;
  breakable?: boolean;
  hasItem?: boolean;
  redstonePower?: number;
  contactDamage?: number;
  hiddenFromGameplay?: boolean;
  pressurePlateTrigger?: PressurePlateTrigger;
  soundGroup?: BlockSoundGroup | false;
}

function block(id: BlockId, key: string, options: BlockOptions = {}): BlockDefinition {
  const drop = options.drop === false
    ? undefined
    : options.drop ?? { item: key, count: 1 };

  const renderShape = options.renderShape ?? 'cube';
  const lightingMode = options.lightingMode ?? (renderShape === 'cross' ? 'vegetation' : undefined);
  const soundGroup = inferBlockSoundGroup(id, key, options);

  return Object.freeze({
    id,
    key,
    name: requiredDisplayName(key),
    category: options.category ?? 'building',
    hardness: options.hardness ?? 1,
    solid: options.solid ?? true,
    opaque: options.opaque ?? true,
    occludesFaces: options.occludesFaces ?? options.opaque ?? true,
    renderLayer: options.renderLayer ?? 'opaque',
    renderShape,
    ...(lightingMode === undefined ? {} : { lightingMode }),
    ...(options.biomeTint === undefined ? {} : { biomeTint: options.biomeTint }),
    textures: Object.freeze(options.textures ?? { all: `block/${key}` }),
    ...(options.tool === undefined ? {} : { tool: options.tool }),
    ...(options.tier === undefined ? {} : { tier: options.tier }),
    ...(drop === undefined ? {} : { drop: Object.freeze(drop) }),
    ...(options.emission === undefined ? {} : { emission: options.emission }),
    ...(options.flammable === undefined ? {} : { flammable: options.flammable }),
    ...(options.gravity === undefined ? {} : { gravity: options.gravity }),
    ...(options.replaceable === undefined ? {} : { replaceable: options.replaceable }),
    ...(options.fluidDisplaceable === undefined ? {} : { fluidDisplaceable: options.fluidDisplaceable }),
    ...(options.liquid === undefined ? {} : { liquid: options.liquid }),
    ...(options.breakable === undefined ? {} : { breakable: options.breakable }),
    ...(options.hasItem === undefined ? {} : { hasItem: options.hasItem }),
    ...(options.redstonePower === undefined ? {} : { redstonePower: options.redstonePower }),
    ...(options.contactDamage === undefined ? {} : { contactDamage: options.contactDamage }),
    ...(options.translucentMaterial === undefined ? {} : { translucentMaterial: options.translucentMaterial }),
    ...(options.hiddenFromGameplay === undefined ? {} : { hiddenFromGameplay: options.hiddenFromGameplay }),
    ...(options.pressurePlateTrigger === undefined ? {} : { pressurePlateTrigger: options.pressurePlateTrigger }),
    ...(soundGroup === undefined ? {} : { soundGroup }),
  });
}

const stone = (
  id: BlockId,
  key: string,
  hardness: number,
  tier: ToolTier = 'wood',
  category: BlockCategory = 'terrain',
): BlockDefinition => block(id, key, {
  category,
  hardness,
  tool: 'pickaxe',
  tier,
  drop: { item: key, count: 1, requiresCorrectTool: true },
});

const wood = (id: BlockId, key: string, textures?: BlockTextures): BlockDefinition =>
  block(id, key, {
    category: 'wood',
    hardness: 2,
    tool: 'axe',
    tier: 'hand',
    flammable: true,
    ...(textures === undefined ? {} : { textures }),
  });

const ore = (
  id: BlockId,
  key: string,
  tier: ToolTier,
  hardness = 3,
  min = 1,
  max = min,
  item = key,
): BlockDefinition => block(id, key, {
  category: 'ore',
  hardness,
  tool: 'pickaxe',
  tier,
  drop: { item, min, max, requiresCorrectTool: true, silkTouchItem: key },
});

const woolColors = [
  ['white', BlockId.WhiteWool],
  ['orange', BlockId.OrangeWool],
  ['magenta', BlockId.MagentaWool],
  ['light_blue', BlockId.LightBlueWool],
  ['yellow', BlockId.YellowWool],
  ['lime', BlockId.LimeWool],
  ['pink', BlockId.PinkWool],
  ['gray', BlockId.GrayWool],
  ['light_gray', BlockId.LightGrayWool],
  ['cyan', BlockId.CyanWool],
  ['purple', BlockId.PurpleWool],
  ['blue', BlockId.BlueWool],
  ['brown', BlockId.BrownWool],
  ['green', BlockId.GreenWool],
  ['red', BlockId.RedWool],
  ['black', BlockId.BlackWool],
] as const;

const woolBlocks = woolColors.map(([color, id]) => block(id, `${color}_wool`, {
  category: 'wool',
  hardness: 0.8,
  tool: 'shears',
  tier: 'hand',
  flammable: true,
}));

export const BLOCKS: readonly BlockDefinition[] = Object.freeze([
  block(BlockId.Air, 'air', {
    category: 'air', hardness: 0, solid: false, opaque: false, drop: false,
    textures: { all: 'block/air' }, replaceable: true, breakable: false, hasItem: false,
  }),
  block(BlockId.Stone, 'stone', {
    category: 'terrain', hardness: 1.5, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'cobblestone', count: 1, requiresCorrectTool: true, silkTouchItem: 'stone' },
  }),
  block(BlockId.GrassBlock, 'grass_block', {
    category: 'terrain', hardness: 0.6, tool: 'shovel', tier: 'hand',
    drop: { item: 'dirt' },
    textures: { top: 'block/grass_block_top', side: 'block/grass_block_side', bottom: 'block/dirt' },
  }),
  block(BlockId.Dirt, 'dirt', { category: 'terrain', hardness: 0.5, tool: 'shovel', tier: 'hand' }),
  stone(BlockId.Cobblestone, 'cobblestone', 2),
  block(BlockId.Bedrock, 'bedrock', {
    category: 'terrain', hardness: -1, drop: false, breakable: false,
  }),
  block(BlockId.Sand, 'sand', { category: 'terrain', hardness: 0.5, tool: 'shovel', tier: 'hand', gravity: true }),
  block(BlockId.Gravel, 'gravel', {
    category: 'terrain', hardness: 0.6, tool: 'shovel', tier: 'hand', gravity: true,
    drop: {
      item: 'gravel',
      count: 1,
      substitute: { item: 'flint', chance: GRAVEL_FLINT_CHANCE },
    },
  }),
  block(BlockId.Clay, 'clay', {
    category: 'terrain', hardness: 0.6, tool: 'shovel', tier: 'hand',
    drop: { item: 'clay_ball', min: 4, max: 4 },
  }),
  block(BlockId.SnowBlock, 'snow_block', { category: 'terrain', hardness: 0.2, tool: 'shovel', tier: 'hand' }),
  block(BlockId.Ice, 'ice', {
    category: 'terrain', hardness: 0.5, opaque: false, drop: false,
    renderLayer: 'translucent', translucentMaterial: 'glass',
  }),
  block(BlockId.Water, 'water', {
    category: 'liquid', hardness: -1, solid: false, opaque: false, drop: false,
    liquid: true, replaceable: true, breakable: false, hasItem: false,
    renderLayer: 'translucent', translucentMaterial: 'water',
  }),
  block(BlockId.Lava, 'lava', {
    category: 'liquid', hardness: -1, solid: false, opaque: false, drop: false,
    liquid: true, replaceable: true, breakable: false, hasItem: false, emission: 15,
  }),
  block(BlockId.Sandstone, 'sandstone', {
    category: 'terrain', hardness: 0.8, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'sandstone', count: 1, requiresCorrectTool: true },
    textures: { all: 'block/sandstone' },
  }),
  block(BlockId.Cactus, 'cactus', {
    category: 'terrain', hardness: 0.4, opaque: false, contactDamage: 1,
    textures: { top: 'block/cactus_top', bottom: 'block/cactus', side: 'block/cactus' },
  }),

  wood(BlockId.OakLog, 'oak_log', { top: 'block/oak_log_top', bottom: 'block/oak_log_top', side: 'block/oak_log' }),
  wood(BlockId.BirchLog, 'birch_log', { top: 'block/birch_log_top', bottom: 'block/birch_log_top', side: 'block/birch_log' }),
  wood(BlockId.SpruceLog, 'spruce_log', { top: 'block/spruce_log_top', bottom: 'block/spruce_log_top', side: 'block/spruce_log' }),
  block(BlockId.OakLeaves, 'oak_leaves', {
    category: 'wood', hardness: 0.2, opaque: false, renderLayer: 'cutout', tool: 'shears', tier: 'hand', flammable: true,
    drop: { item: 'oak_leaves', count: 1, bonus: { item: 'oak_sapling', chance: LEAF_SAPLING_CHANCE } },
  }),
  block(BlockId.BirchLeaves, 'birch_leaves', {
    category: 'wood', hardness: 0.2, opaque: false, renderLayer: 'cutout', tool: 'shears', tier: 'hand', flammable: true,
    drop: { item: 'birch_leaves', count: 1, bonus: { item: 'birch_sapling', chance: LEAF_SAPLING_CHANCE } },
  }),
  block(BlockId.SpruceLeaves, 'spruce_leaves', {
    category: 'wood', hardness: 0.2, opaque: false, renderLayer: 'cutout', tool: 'shears', tier: 'hand', flammable: true,
    drop: { item: 'spruce_leaves', count: 1, bonus: { item: 'spruce_sapling', chance: LEAF_SAPLING_CHANCE } },
  }),
  wood(BlockId.OakPlanks, 'oak_planks'),
  wood(BlockId.BirchPlanks, 'birch_planks'),
  wood(BlockId.SprucePlanks, 'spruce_planks'),

  ore(BlockId.CoalOre, 'coal_ore', 'wood', 3, 1, 1, 'coal'),
  ore(BlockId.IronOre, 'iron_ore', 'stone'),
  ore(BlockId.GoldOre, 'gold_ore', 'iron'),
  ore(BlockId.DiamondOre, 'diamond_ore', 'iron', 3, 1, 1, 'diamond'),
  ore(BlockId.RedstoneOre, 'redstone_ore', 'iron', 3, 4, 5, 'redstone_dust'),
  ore(BlockId.TitaniumOre, 'titanium_ore', 'ruby', 5),

  block(BlockId.Glass, 'glass', {
    category: 'building', hardness: 0.3, opaque: false, drop: false,
    renderLayer: 'translucent', translucentMaterial: 'glass',
  }),
  stone(BlockId.Bricks, 'bricks', 2, 'wood', 'building'),
  stone(BlockId.StoneBricks, 'stone_bricks', 1.5, 'wood', 'building'),
  block(BlockId.Bookshelf, 'bookshelf', { category: 'decoration', hardness: 1.5, tool: 'axe', tier: 'hand', flammable: true, drop: { item: 'book', count: 1 } }),
  stone(BlockId.Obsidian, 'obsidian', 50, 'diamond', 'building'),

  block(BlockId.CraftingTable, 'crafting_table', {
    category: 'utility', hardness: 2.5, tool: 'axe', tier: 'hand', flammable: true,
    textures: { top: 'block/crafting_table_top', bottom: 'block/oak_planks', side: 'block/crafting_table', front: 'block/crafting_table' },
  }),
  block(BlockId.Chest, 'chest', {
    category: 'utility', hardness: 2.5, tool: 'axe', tier: 'hand', flammable: true,
    textures: { all: 'block/chest_front' },
    opaque: false, occludesFaces: false, renderShape: 'chest',
  }),
  block(BlockId.PortalChest, 'portal_chest', {
    category: 'utility', hardness: 2.5, tool: 'axe', tier: 'hand',
    opaque: false, occludesFaces: false, renderShape: 'chest',
  }),
  block(BlockId.EventChest, 'event_chest', {
    category: 'utility', hardness: 2.5, tool: 'axe', tier: 'hand',
    opaque: false, occludesFaces: false, renderShape: 'chest',
  }),
  block(BlockId.Furnace, 'furnace', {
    category: 'utility', hardness: 3.5, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'furnace', count: 1, requiresCorrectTool: true },
    textures: {
      top: 'block/furnace_top',
      bottom: 'block/furnace_top',
      side: 'block/furnace_side',
      front: 'block/furnace_front',
      litFront: 'block/furnace_front_on',
    },
  }),
  block(BlockId.Torch, 'torch', {
    fluidDisplaceable: true,
    category: 'utility', hardness: 0, solid: false, opaque: false, emission: 14,
    renderLayer: 'cutout', renderShape: 'torch',
  }),
  block(BlockId.Ladder, 'ladder', {
    category: 'utility', hardness: 0.4, solid: false, opaque: false,
    renderLayer: 'cutout', renderShape: 'ladder', occludesFaces: false,
    tool: 'axe', tier: 'hand', flammable: true,
  }),
  block(BlockId.WhiteBed, 'white_bed', {
    category: 'utility', hardness: 0.2, opaque: false, occludesFaces: false,
    renderShape: 'bed', tool: 'axe', tier: 'hand', flammable: true,
    textures: { all: 'block/bed_pillow' },
  }),
  block(BlockId.OakSign, 'oak_sign', {
    category: 'utility', hardness: 1, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'sign', tool: 'axe', tier: 'hand', flammable: true,
    textures: { all: 'block/oak_sign' },
  }),
  block(BlockId.OakDoor, 'oak_door', {
    category: 'utility', hardness: 3, opaque: false, tool: 'axe', tier: 'hand',
    flammable: true, renderLayer: 'cutout', renderShape: 'door', occludesFaces: false,
    textures: { all: 'block/oak_door', bottom: 'block/oak_door', top: 'block/oak_door_upper' },
  }),

  ...woolBlocks,
  ...decor.map((entry) => block(entry.id, entry.key, {
    category: 'decoration',
    hardness: entry.kind === 'flower' ? 0.05 : entry.kind === 'bed' ? 0.2
      : entry.kind === 'lantern_off' ? 3.5 : entry.sound === 'wool' ? 0.6 : 1.5,
    flammable: entry.kind === 'bed',
    opaque: false,
    renderShape: entry.kind === 'bed' ? 'bed' : entry.kind === 'lantern_off' ? 'lantern' : 'decor',
    solid: entry.kind !== 'flower',
    renderLayer: entry.kind === 'lantern_off' ? 'cutout' : entry.id === BlockId.GlassPane ? 'translucent' : 'opaque',
    ...(entry.id === BlockId.GlassPane ? { translucentMaterial: 'glass' } as const : {}),
    emission: entry.light,
    ...(entry.drop ? { hasItem: false, drop: { item: entry.drop, count: entry.candles ?? 1 } } : {}),
    tool: entry.tool, tier: 'hand', soundGroup: entry.sound,
    textures: { all: 'block/' + entry.texture },
  })),

  block(BlockId.RedstoneWire, 'redstone_wire', {
    fluidDisplaceable: true,
    category: 'redstone', hardness: 0, solid: false, opaque: false,
    drop: { item: 'redstone_dust' }, hasItem: false,
    renderLayer: 'cutout', renderShape: 'wire',
  }),
  block(BlockId.RedstoneTorch, 'redstone_torch', {
    fluidDisplaceable: true,
    category: 'redstone', hardness: 0, solid: false, opaque: false, emission: 7, redstonePower: 15,
    renderLayer: 'cutout', renderShape: 'torch',
  }),
  block(BlockId.Lever, 'lever', {
    fluidDisplaceable: true,
    category: 'redstone', hardness: 0.5, solid: false, opaque: false, redstonePower: 15,
    renderLayer: 'cutout', renderShape: 'lever',
  }),
  block(BlockId.StoneButton, 'stone_button', {
    fluidDisplaceable: true,
    category: 'redstone', hardness: 0.5, solid: false, opaque: false, tool: 'pickaxe', tier: 'hand', redstonePower: 15,
    renderShape: 'button',
  }),
  block(BlockId.OakPressurePlate, 'oak_pressure_plate', {
    category: 'redstone', hardness: 0.5, solid: false, opaque: false, tool: 'axe', tier: 'hand', flammable: true, redstonePower: 15,
    renderShape: 'pressure_plate', pressurePlateTrigger: 'all',
    textures: { all: 'block/oak_planks' },
  }),
  block(BlockId.StonePressurePlate, 'stone_pressure_plate', {
    category: 'redstone', hardness: 0.5, solid: false, opaque: false, tool: 'pickaxe', tier: 'hand', redstonePower: 15,
    renderShape: 'pressure_plate', pressurePlateTrigger: 'living',
    textures: { all: 'block/stone' },
  }),
  block(BlockId.Tnt, 'tnt', {
    category: 'redstone', hardness: 0, flammable: true,
    textures: { all: 'block/tnt' },
  }),
  block(BlockId.TntPowerful, 'tnt_powerful', {
    category: 'redstone', hardness: 0, flammable: true,
    textures: { all: 'block/tnt_powerful' },
  }),
  block(BlockId.TntDestructive, 'tnt_destructive', {
    category: 'redstone', hardness: 0, flammable: true,
    textures: { all: 'block/tnt_destructive' },
  }),
  block(BlockId.Fire, 'fire', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'fire', lightingMode: 'standard',
    replaceable: true, breakable: true, hasItem: false, drop: false, emission: 14,
  }),
  block(BlockId.Cobweb, 'cobweb', {
    category: 'decoration', hardness: 4, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'standard',
    tool: 'shears', tier: 'hand', drop: { item: 'string', count: 1 },
  }),
  block(BlockId.Rail, 'rail', {
    fluidDisplaceable: true,
    category: 'utility', hardness: 0.7, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'rail',
    textures: { all: 'block/rail', corner: 'block/rail_corner' },
    drop: { item: 'rail', count: 1 },
  }),
  block(BlockId.Glowstone, 'glowstone', {
    category: 'building', hardness: 0.3, tool: 'pickaxe', tier: 'hand',
    emission: 15, soundGroup: 'glass',
  }),
  block(BlockId.Lantern, 'lantern', {
    category: 'utility', hardness: 3.5, tool: 'pickaxe', tier: 'hand',
    solid: true, opaque: false, occludesFaces: false, emission: 15,
    renderLayer: 'cutout', renderShape: 'lantern',
  }),
  block(BlockId.Chain, 'chain', {
    category: 'building', hardness: 5, tool: 'pickaxe', tier: 'hand',
    solid: true, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'chain',
  }),
  stone(BlockId.DiamondBlock, 'diamond_block', 5, 'iron', 'building'),
  stone(BlockId.GoldBlock, 'gold_block', 5, 'iron', 'building'),
  stone(BlockId.IronBlock, 'iron_block', 5, 'iron', 'building'),
  block(BlockId.Farmland, 'farmland', {
    category: 'terrain', hardness: 0.6, tool: 'shovel', tier: 'hand',
    opaque: false, occludesFaces: false, renderShape: 'farmland',
    drop: { item: 'dirt', count: 1 },
    textures: {
      top: 'block/farmland', moist: 'block/farmland_moist',
      bottom: 'block/dirt', side: 'block/dirt',
    },
  }),
  block(BlockId.WheatCrop, 'wheat_crop', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    fluidDisplaceable: true, renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', hasItem: false, drop: false,
    textures: {
      stage0: 'block/wheat_stage0', stage1: 'block/wheat_stage1', stage2: 'block/wheat_stage2',
      stage3: 'block/wheat_stage3', stage4: 'block/wheat_stage4', stage5: 'block/wheat_stage5',
      stage6: 'block/wheat_stage6', stage7: 'block/wheat_stage7',
    },
  }),
  block(BlockId.CarrotCrop, 'carrot_crop', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    fluidDisplaceable: true, renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', hasItem: false, drop: false,
    textures: {
      stage0: 'block/carrots_stage0', stage1: 'block/carrots_stage1',
      stage2: 'block/carrots_stage2', stage3: 'block/carrots_stage3',
    },
  }),
  block(BlockId.PotatoCrop, 'potato_crop', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    fluidDisplaceable: true, renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', hasItem: false, drop: false,
    textures: {
      stage0: 'block/potatoes_stage0', stage1: 'block/potatoes_stage1',
      stage2: 'block/potatoes_stage2', stage3: 'block/potatoes_stage3',
    },
  }),
  block(BlockId.MelonStem, 'melon_stem', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    fluidDisplaceable: true, renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', hasItem: false, drop: false,
    textures: { all: 'block/melon_stem', attached: 'block/attached_melon_stem' },
  }),
  block(BlockId.PumpkinStem, 'pumpkin_stem', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    fluidDisplaceable: true, renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', hasItem: false, drop: false,
    textures: { all: 'block/pumpkin_stem', attached: 'block/attached_pumpkin_stem' },
  }),
  block(BlockId.Melon, 'melon', {
    category: 'terrain', hardness: 1, tool: 'axe', tier: 'hand', drop: false,
    textures: { top: 'block/melon_top', bottom: 'block/melon_top', side: 'block/melon' },
  }),
  block(BlockId.Pumpkin, 'pumpkin', {
    category: 'terrain', hardness: 1, tool: 'axe', tier: 'hand', drop: false,
    textures: { top: 'block/pumpkin_top', bottom: 'block/pumpkin_top', side: 'block/pumpkin' },
  }),

  ...BLOCK_FAMILIES.flatMap((family) => {
    const shaped: BlockDefinition[] = [];
    if (family.slabId !== undefined) {
      shaped.push(block(family.slabId, `${family.key}_slab`, {
        category: 'building',
        hardness: family.hardness,
        opaque: false,
        occludesFaces: false,
        tool: family.tool,
        tier: family.tier,
        flammable: family.flammable,
        renderShape: 'slab',
        textures: { all: family.texture },
        drop: {
          item: `${family.key}_slab`,
          count: 1,
          ...(family.requiresCorrectTool ? { requiresCorrectTool: true } : {}),
        },
      }));
    }
    if (family.stairId !== undefined) {
      shaped.push(block(family.stairId, `${family.key}_stairs`, {
        category: 'building',
        hardness: family.hardness,
        opaque: false,
        occludesFaces: false,
        tool: family.tool,
        tier: family.tier,
        flammable: family.flammable,
        renderShape: 'stairs',
        textures: { all: family.texture },
        hiddenFromGameplay: family.hideStairs === true,
        drop: {
          item: `${family.key}_stairs`,
          count: 1,
          ...(family.requiresCorrectTool ? { requiresCorrectTool: true } : {}),
        },
      }));
    }
    if (family.fenceId !== undefined) {
      shaped.push(block(family.fenceId, `${family.key}_fence`, {
        category: 'building',
        hardness: family.hardness,
        opaque: false,
        occludesFaces: false,
        tool: family.tool,
        tier: family.tier,
        flammable: family.flammable,
        renderShape: 'fence',
        textures: { all: family.texture },
        drop: { item: `${family.key}_fence`, count: 1 },
      }));
    }
    return shaped;
  }),

  block(BlockId.TallGrass, 'tall_grass', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', biomeTint: 'grass',
    replaceable: true, drop: false, hasItem: false,
  }),
  block(BlockId.Fern, 'fern', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation', biomeTint: 'grass',
    replaceable: true,
  }),
  block(BlockId.Dandelion, 'dandelion', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation',
    replaceable: true,
  }),
  block(BlockId.Poppy, 'poppy', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation',
    replaceable: true,
  }),
  block(BlockId.OxeyeDaisy, 'oxeye_daisy', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation',
    replaceable: true,
  }),
  block(BlockId.DeadBush, 'dead_bush', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation',
    replaceable: true, drop: false, hasItem: false,
  }),
  block(BlockId.SugarCane, 'sugar_cane', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation',
    textures: { all: 'block/sugar_cane' },
  }),
  ...([
    [BlockId.OakSapling, 'oak_sapling'],
    [BlockId.BirchSapling, 'birch_sapling'],
    [BlockId.SpruceSapling, 'spruce_sapling'],
  ] as const).map(([id, key]) => block(id, key, {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', lightingMode: 'vegetation',
    fluidDisplaceable: true,
    drop: { item: key, count: 1 },
    textures: { all: `block/${key}` },
  })),
  block(BlockId.Netherrack, 'netherrack', {
    category: 'terrain', hardness: 1.5, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'netherrack', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.EmberNetherrack, 'netherrack_ember', {
    category: 'terrain', hardness: 1.5, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'netherrack_ember', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.SoulSand, 'soul_sand', {
    category: 'terrain', hardness: 0.5, tool: 'shovel', tier: 'hand',
    soundGroup: 'sand',
  }),
  block(BlockId.SoulFire, 'soul_fire', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'fire', lightingMode: 'standard',
    replaceable: true, breakable: true, hasItem: false, drop: false, emission: 14,
    textures: { all: 'block/soul_fire' },
  }),
  ore(BlockId.MythrilOre, 'mythril_ore', 'titanium', 3),
  block(BlockId.NetherMushroomCap, 'nether_mushroom_cap', {
    category: 'decoration', hardness: 0, tool: 'axe', tier: 'hand',
  }),
  block(BlockId.NetherMushroomStem, 'nether_mushroom_stem', {
    category: 'decoration', hardness: 0, tool: 'axe', tier: 'hand',
  }),
  block(BlockId.EnchantmentFlower, 'enchantment_flower', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'cross', emission: 7, hasItem: false, drop: false,
    textures: {
      all: 'block/enchantment_flower',
      stage0: 'block/enchantment_flower_root',
      stage1: 'block/enchantment_flower',
    },
  }),
  block(BlockId.NetherBrick, 'nether_brick', {
    category: 'terrain', hardness: 2, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'nether_brick', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.GildedNetherBrick, 'gilded_nether_brick', {
    category: 'terrain', hardness: 2, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'gilded_nether_brick', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.EnchantingTable, 'enchanting_table', {
    category: 'utility', hardness: 5, tool: 'pickaxe', tier: 'wood',
    renderShape: 'enchanting_table',
    textures: {
      top: 'block/enchanting_table_top',
      bottom: 'block/enchanting_table_bottom',
      side: 'block/enchanting_table_side',
      front: 'block/enchanting_table_side',
    },
  }),
  block(BlockId.CorruptedStone, 'corrupted_stone', {
    category: 'terrain', hardness: 2, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'corrupted_stone', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.VeinedCorruptedStone, 'corrupted_stone_veined', {
    category: 'terrain', hardness: 2, tool: 'pickaxe', tier: 'wood',
    drop: { item: 'corrupted_stone_veined', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.CorruptedMushroomCap, 'corrupted_mushroom_cap', {
    category: 'decoration', hardness: 0, tool: 'axe', tier: 'hand',
  }),
  block(BlockId.CorruptedMushroomStem, 'corrupted_mushroom_stem', {
    category: 'decoration', hardness: 0, tool: 'axe', tier: 'hand',
  }),
  block(BlockId.CorruptedObsidian, 'corrupted_obsidian', {
    category: 'building', hardness: 50, tool: 'pickaxe', tier: 'diamond',
    drop: { item: 'corrupted_obsidian', count: 1, requiresCorrectTool: true },
  }),
  block(BlockId.CorruptedFire, 'corrupted_fire', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'cutout', renderShape: 'fire', lightingMode: 'standard',
    replaceable: true, breakable: true, hasItem: false, drop: false, emission: 14,
    textures: { all: 'block/corrupted_fire' },
  }),
  block(BlockId.NetherPortal, 'nether_portal', {
    category: 'decoration', hardness: 0, solid: false, opaque: false, occludesFaces: false,
    renderLayer: 'translucent', renderShape: 'portal', hasItem: false, drop: false,
    textures: { all: 'block/nether_portal' }, emission: 11,
  }),
  block(BlockId.AnnouncementBoard, 'announcement_board', {
    category: 'decoration',
    hardness: 0,
    solid: false,
    opaque: false,
    occludesFaces: false,
    renderLayer: 'cutout',
    renderShape: 'announcement',
    breakable: true,
    drop: false,
    hasItem: false,
    hiddenFromGameplay: true,
    soundGroup: 'wood',
    textures: { all: 'block/oak_planks' },
  }),
  block(BlockId.CollectiblePainting, 'collectible_painting', {
    category: 'decoration',
    hardness: 0,
    solid: false,
    opaque: false,
    occludesFaces: false,
    renderLayer: 'cutout',
    renderShape: 'painting',
    breakable: true,
    drop: false,
    hasItem: false,
    hiddenFromGameplay: true,
    soundGroup: 'wood',
    textures: { all: 'block/oak_planks' },
  }),
]);

function buildRegistry<K>(keyOf: (definition: BlockDefinition) => K): ReadonlyMap<K, BlockDefinition> {
  const registry = new Map<K, BlockDefinition>();
  for (const definition of BLOCKS) {
    const key = keyOf(definition);
    if (registry.has(key)) throw new Error(`Duplicate block registry key: ${String(key)}`);
    registry.set(key, definition);
  }
  return registry;
}

export const BLOCK_REGISTRY = buildRegistry((definition) => definition.id);
export const BLOCKS_BY_KEY = buildRegistry((definition) => definition.key);

const UNKNOWN_BLOCK_MAX_ID = 0xffff;
const BLOCK_DEFINITIONS_BY_ID: Array<BlockDefinition | undefined> = new Array(UNKNOWN_BLOCK_MAX_ID + 1);
for (const definition of BLOCKS) BLOCK_DEFINITIONS_BY_ID[definition.id] = definition;

const unknownBlockDefinitions = new Map<number, BlockDefinition>();
const warnedUnknownBlockIds = new Set<number>();
let adoptUnknownBlockLight: ((id: number) => void) | undefined;

const STORABLE_BLOCK_ID = /^(0|[1-9][0-9]*)$/;

/**
 * Coerce JSON/network voxel IDs to a Uint16. String `"165"` from a snapshot must
 * not miss the placeholder (Number.isInteger("165") is false).
 */
export function normalizeStorableBlockId(id: unknown): number | undefined {
  if (typeof id === 'number') {
    if (!Number.isInteger(id) || id < 0 || id > UNKNOWN_BLOCK_MAX_ID) return undefined;
    return id;
  }
  if (typeof id === 'string' && STORABLE_BLOCK_ID.test(id)) {
    const numeric = Number(id);
    if (numeric > UNKNOWN_BLOCK_MAX_ID) return undefined;
    return numeric;
  }
  return undefined;
}

/** LightEngine fills FILTER/OCCLUDES for unknown IDs without importing this module from lighting. */
export function bindUnknownBlockLight(adopt: (id: number) => void): void {
  adoptUnknownBlockLight = adopt;
  for (const unknownId of unknownBlockDefinitions.keys()) adopt(unknownId);
}

/**
 * Runtime-only stand-in for a numeric ID that this build has not registered.
 * The voxel keeps the original ID in chunk/save data; this object is not added
 * to BLOCK_REGISTRY, so a later build that registers the same ID wins.
 */
function unknownBlockDefinition(id: number): BlockDefinition {
  const cached = unknownBlockDefinitions.get(id);
  if (cached) return cached;
  if (!warnedUnknownBlockIds.has(id)) {
    warnedUnknownBlockIds.add(id);
    console.warn(`[blocks] keeping unregistered block id ${id} (dev compat; voxel ID is unchanged)`);
  }
  const definition: BlockDefinition = Object.freeze({
    id: id as BlockId,
    key: `unknown_${id}`,
    name: `Unknown (${id})`,
    category: 'building',
    hardness: -1,
    solid: true,
    opaque: true,
    occludesFaces: true,
    renderLayer: 'opaque',
    renderShape: 'cube',
    textures: Object.freeze({ all: 'block/stone' }),
    breakable: false,
    hasItem: false,
    hiddenFromGameplay: true,
    soundGroup: 'stone',
  });
  unknownBlockDefinitions.set(id, definition);
  adoptUnknownBlockLight?.(id);
  return definition;
}

export function tryGetBlockDefinition(id: unknown): BlockDefinition | undefined {
  const numeric = normalizeStorableBlockId(id);
  return numeric === undefined ? undefined : BLOCK_DEFINITIONS_BY_ID[numeric];
}

export function getBlockDefinition(id: BlockId): BlockDefinition {
  if (typeof id === 'number') {
    const known = BLOCK_DEFINITIONS_BY_ID[id];
    if (known !== undefined) return known;
  }
  const numeric = normalizeStorableBlockId(id);
  if (numeric === undefined) throw new RangeError(`Invalid block id: ${id}`);
  const registered = BLOCK_DEFINITIONS_BY_ID[numeric];
  if (registered !== undefined) return registered;
  return unknownBlockDefinition(numeric);
}

export function getBlockByKey(key: string): BlockDefinition | undefined {
  return BLOCKS_BY_KEY.get(key);
}

export function isKnownBlockId(id: number): id is BlockId {
  return BLOCK_REGISTRY.has(id as BlockId);
}

/** Canonical torch light level. Lit furnace uses this instead of a copied constant. */
export function torchBlockEmission(): number {
  return getBlockDefinition(BlockId.Torch).emission ?? 0;
}

/** Vanilla Java glowstone / lantern block light (15). */
export function glowstoneBlockEmission(): number {
  return getBlockDefinition(BlockId.Glowstone).emission ?? 0;
}

export function lanternBlockEmission(): number {
  return getBlockDefinition(BlockId.Lantern).emission ?? 0;
}
