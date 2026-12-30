export type ToolType = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'shears';

export type ToolTier = 'hand' | 'wood' | 'stone' | 'iron' | 'gold' | 'diamond' | 'ruby' | 'titanium';

export type BlockRenderLayer = 'opaque' | 'cutout' | 'translucent';

/** How Lambert/scene lights should treat this block's mesh normals. */
export type BlockLightingMode = 'standard' | 'vegetation';

/** Optional biome grass-color multiply, independent of texture-name heuristics. */
export type BlockBiomeTint = 'grass';

export type BlockRenderShape =
  | 'cube'
  | 'torch'
  | 'wire'
  | 'lever'
  | 'button'
  | 'pressure_plate'
  | 'cross'
  | 'fire'
  | 'door'
  | 'ladder'
  | 'stairs'
  | 'slab'
  | 'chest'
  | 'fence'
  | 'rail'
  | 'lantern'
  | 'chain'
  | 'farmland'
  | 'enchanting_table'
  | 'bed'
  | 'sign'
  | 'painting'
  | 'announcement'
  | 'portal'
  | 'mob_spawner';

export type RailShape =
  | 'north_south'
  | 'east_west'
  | 'north_east'
  | 'north_west'
  | 'south_east'
  | 'south_west'
  | 'ascending_north'
  | 'ascending_south'
  | 'ascending_east'
  | 'ascending_west';

export type DoorHalf = 'lower' | 'upper';
export type DoorHinge = 'left' | 'right';
export type SlabType = 'bottom' | 'top' | 'double';
export type StairHalf = 'bottom' | 'top';
export type StairShape = 'straight' | 'inner_left' | 'inner_right' | 'outer_left' | 'outer_right';
export type PressurePlateTrigger = 'all' | 'living';

export type TranslucentMaterial = 'glass' | 'water';
export type BlockAttachment = 'floor' | 'wall' | 'ceiling';
export type HorizontalFacing = 'north' | 'south' | 'east' | 'west';

/** Runtime-only visual state resolved independently from the numeric block ID. */
export interface BlockRenderState {
  readonly powered?: boolean;
  readonly power?: number;
  readonly attachment?: BlockAttachment;
  readonly facing?: HorizontalFacing;
  readonly open?: boolean;
  readonly half?: DoorHalf;
  readonly hinge?: DoorHinge;
  /** Independent of door `half`. Missing in old saves → bottom. */
  readonly slabType?: SlabType;
  /** Independent of door `half`. Missing in old saves → bottom. */
  readonly stairHalf?: StairHalf;
  /**
   * Fluid depth. Missing on water/lava → source (8). Flowing water 1–7,
   * flowing lava typically 2/4/6. Old saves stay sources.
   */
  readonly fluidLevel?: number;
  readonly fluidFalling?: boolean;
  readonly railShape?: RailShape;
  /** Farming V1 state. Missing values preserve old saves as dry / age zero. */
  readonly hydrated?: boolean;
  readonly age?: number;
  /** Decorative two-cell bed geometry; text and spawn state never live here. */
  readonly bedPart?: 'foot' | 'head';
  readonly signRotation?: number;
  /**
   * Wall-clock milliseconds when a sapling was planted.
   * Missing on older saves and on every non-sapling state.
   */
  readonly plantedAtMs?: number;
  /**
   * Canonical collectible item id. Only the twenty catalog ids are stored.
   * Missing on every non-painting state and on older saves.
   */
  readonly paintingItemId?: string;
  /**
   * Physical instance of a placed collectible painting.
   * Missing on older saves. Texture still comes from paintingItemId.
   */
  readonly paintingInstanceId?: string;
  /**
   * Shared id of one 4×3 announcement board. The image itself is not stored here.
   * Missing on every other block and on older saves.
   */
  readonly announcementBoardId?: string;
  /** Column 0..3 inside the board. 0 is the viewer's left. */
  readonly boardU?: number;
  /** Row 0..2 inside the board. 0 is the bottom. */
  readonly boardV?: number;
}

export interface BlockTextures {
  readonly all?: string;
  readonly top?: string;
  readonly bottom?: string;
  readonly side?: string;
  readonly front?: string;
  /** Burning furnace (and similar) front face. Not used as default cube front. */
  readonly litFront?: string;
  readonly moist?: string;
  readonly stage0?: string;
  readonly stage1?: string;
  readonly stage2?: string;
  readonly stage3?: string;
  readonly stage4?: string;
  readonly stage5?: string;
  readonly stage6?: string;
  readonly stage7?: string;
  readonly attached?: string;
  /** Alternate texture for a curved rail surface. */
  readonly corner?: string;
}

export interface BlockDrop {
  readonly item: string;
  readonly count?: number;
  readonly min?: number;
  readonly max?: number;
  readonly requiresCorrectTool?: boolean;
  readonly silkTouchItem?: string;
  /** Replaces `item` when the roll succeeds. Absent rolls keep the primary drop. */
  readonly substitute?: { readonly item: string; readonly chance: number };
  /** Independent extra stack. Does not replace or remove the primary drop. */
  readonly bonus?: { readonly item: string; readonly chance: number; readonly count?: number };
}

export type BlockCategory =
  | 'air'
  | 'terrain'
  | 'wood'
  | 'ore'
  | 'building'
  | 'decoration'
  | 'utility'
  | 'wool'
  | 'redstone'
  | 'liquid';

/** Shared SFX family. Many BlockIds reuse one small sample set. */
export type BlockSoundGroup = 'stone' | 'wood' | 'dirt' | 'sand' | 'wool' | 'glass';

export interface BlockDefinition {
  readonly id: BlockId;
  readonly key: string;
  readonly name: string;
  readonly category: BlockCategory;
  readonly hardness: number;
  readonly solid: boolean;
  /** Light/visibility property retained independently from material selection. */
  readonly opaque: boolean;
  /** Whether a full cube face behind this block may be culled. */
  readonly occludesFaces: boolean;
  readonly renderLayer: BlockRenderLayer;
  readonly renderShape: BlockRenderShape;
  readonly lightingMode?: BlockLightingMode;
  readonly biomeTint?: BlockBiomeTint;
  readonly translucentMaterial?: TranslucentMaterial;
  readonly tool?: ToolType;
  readonly tier?: ToolTier;
  readonly drop?: BlockDrop;
  readonly textures: BlockTextures;
  readonly emission?: number;
  readonly flammable?: boolean;
  readonly gravity?: boolean;
  readonly replaceable?: boolean;
  /** Fluid displacement is independent from placement replacement / solidity. */
  readonly fluidDisplaceable?: boolean;
  readonly liquid?: boolean;
  readonly breakable?: boolean;
  readonly hasItem?: boolean;
  readonly redstonePower?: number;
  /** Damage dealt by contact; consumed by the survival/collision system. */
  readonly contactDamage?: number;
  /**
   * Hidden from Creative/recipes/obtainable UI. Numeric ID stays for old saves.
   * Copied onto the matching block item when `hasItem !== false`.
   */
  readonly hiddenFromGameplay?: boolean;
  readonly pressurePlateTrigger?: PressurePlateTrigger;
  /** Material family for hit/break/place/step samples. Absent = silent (air/liquids). */
  readonly soundGroup?: BlockSoundGroup;
}

export function blockLightingMode(
  definition: Pick<BlockDefinition, 'lightingMode' | 'renderShape'>,
): BlockLightingMode {
  return definition.lightingMode ?? (definition.renderShape === 'cross' ? 'vegetation' : 'standard');
}

/** Stable numeric IDs intended for compact chunk storage and network saves. */
export enum BlockId {
  Air = 0,
  Stone = 1,
  GrassBlock = 2,
  Dirt = 3,
  Cobblestone = 4,
  Bedrock = 5,
  Sand = 6,
  Gravel = 7,
  Clay = 8,
  SnowBlock = 9,
  Ice = 10,
  Water = 11,
  Lava = 12,
  Sandstone = 13,
  Cactus = 14,

  OakLog = 16,
  BirchLog = 17,
  SpruceLog = 18,
  OakLeaves = 19,
  BirchLeaves = 20,
  SpruceLeaves = 21,
  OakPlanks = 22,
  BirchPlanks = 23,
  SprucePlanks = 24,

  CoalOre = 32,
  IronOre = 33,
  GoldOre = 34,
  DiamondOre = 35,
  RedstoneOre = 38,

  Glass = 48,
  Bricks = 49,
  StoneBricks = 50,
  Bookshelf = 51,
  Obsidian = 52,

  CraftingTable = 64,
  Chest = 65,
  Furnace = 66,
  Torch = 67,
  Ladder = 68,
  WhiteBed = 69,
  OakDoor = 70,

  WhiteWool = 80,
  OrangeWool = 81,
  MagentaWool = 82,
  LightBlueWool = 83,
  YellowWool = 84,
  LimeWool = 85,
  PinkWool = 86,
  GrayWool = 87,
  LightGrayWool = 88,
  CyanWool = 89,
  PurpleWool = 90,
  BlueWool = 91,
  BrownWool = 92,
  GreenWool = 93,
  RedWool = 94,
  BlackWool = 95,

  RedstoneWire = 104,
  RedstoneTorch = 105,
  Lever = 106,
  StoneButton = 107,
  OakPressurePlate = 108,
  Tnt = 109,
  StonePressurePlate = 110,

  OakSlab = 120,
  StoneSlab = 121,
  CobblestoneSlab = 122,
  OakStairs = 123,
  StoneStairs = 124,
  CobblestoneStairs = 125,
  BirchSlab = 126,
  SpruceSlab = 127,
  BrickSlab = 128,
  StoneBrickSlab = 129,

  TallGrass = 130,
  Fern = 131,
  Dandelion = 132,
  Poppy = 133,
  OxeyeDaisy = 134,
  DeadBush = 135,

  BirchStairs = 136,
  SpruceStairs = 137,
  BrickStairs = 138,
  StoneBrickStairs = 139,

  Fire = 140,
  Cobweb = 141,
  OakFence = 142,
  BirchFence = 143,
  SpruceFence = 144,
  Rail = 145,
    Glowstone = 146,
  Lantern = 147,
  Chain = 148,
  DiamondBlock = 149,
  Farmland = 150,
  WheatCrop = 151,
  CarrotCrop = 152,
  PotatoCrop = 153,
  MelonStem = 154,
  PumpkinStem = 155,
  Melon = 156,
  Pumpkin = 157,
  PortalChest = 158,
  GoldBlock = 159,
  IronBlock = 160,
  TitaniumOre = 161,
  TntPowerful = 162,
  TntDestructive = 163,
  SugarCane = 164,
  OakSign = 165,
  EventChest = 166,
  OakSapling = 167,
  BirchSapling = 168,
  SpruceSapling = 169,
  CollectiblePainting = 170,
  Netherrack = 171,
  SoulSand = 172,
  SoulFire = 173,
  MythrilOre = 174,
  NetherMushroomCap = 175,
  NetherMushroomStem = 176,
  EnchantmentFlower = 177,
  NetherPortal = 178,
  NetherBrick = 179,
  CorruptedStone = 180,
  CorruptedMushroomCap = 181,
  CorruptedMushroomStem = 182,
  /** Decorative. Portal frames and obsidian recipes ignore this id. */
  CorruptedObsidian = 183,
  /** Teal fire for the corrupted biome. Same rules as ordinary fire. */
  CorruptedFire = 184,
  /** Nether brick with gold veining. A full block, not a texture variant. */
  GildedNetherBrick = 185,
  /** Hell-biome surface stone with red-hot cracks. */
  EmberNetherrack = 186,
  /** Corrupted-biome surface stone with purple veins. */
  VeinedCorruptedStone = 187,
  /** Operator wall for server announcements. Occupancy only; the image is not a block texture. */
  AnnouncementBoard = 188,
  EnchantingTable = 189,
  ZombieSpawner = 190,
  SkeletonSpawner = 191,
  NetherSkeletonSpawner = 192,
  CreeperSpawner = 193,
  SpiderSpawner = 194,
  CowSpawner = 195,
  PigSpawner = 196,
  ChickenSpawner = 197,
  SheepSpawner = 198,
  WolfSpawner = 199,
  CatSpawner = 200,
}
