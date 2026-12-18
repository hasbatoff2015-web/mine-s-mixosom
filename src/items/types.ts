import type { BlockId } from '../blocks';

export type ItemId = string;

export type ItemKind = 'block' | 'resource' | 'food' | 'tool' | 'weapon' | 'armor';
export type ItemToolType = 'pickaxe' | 'axe' | 'shovel' | 'hoe';
export type ItemTier = 'wood' | 'stone' | 'iron' | 'gold' | 'diamond' | 'ruby' | 'titanium';
export type ArmorSlot = 'head' | 'chest' | 'legs' | 'feet';

export interface BaseItemDefinition {
  readonly id: ItemId;
  readonly name: string;
  readonly kind: ItemKind;
  readonly maxStack: number;
  readonly texture: string;
  readonly tags?: readonly string[];
  /** Optional block placed by using the item. */
  readonly placesBlockId?: BlockId;
  /**
   * Hidden from ordinary survival progression and from the default Creative catalog.
   * The registry entry may remain for combat, commands, and old saves.
   * `creativeCatalog: true` puts a hidden item back into Creative only.
   */
  readonly hiddenFromGameplay?: boolean;
  /**
   * Include this item in the Creative catalog even when it is hidden from
   * ordinary gameplay. Items without `hiddenFromGameplay` are already included.
   */
  readonly creativeCatalog?: boolean;
  /** Optional tooltip body under the display name. */
  readonly description?: string;
}

export interface BlockItemDefinition extends BaseItemDefinition {
  readonly kind: 'block';
  readonly blockId: BlockId;
  readonly maxStack: 64;
}

export interface ResourceItemDefinition extends BaseItemDefinition {
  readonly kind: 'resource';
  readonly durability?: number;
}

export interface FoodProperties {
  readonly nutrition: number;
  readonly saturation: number;
  readonly alwaysEdible?: boolean;
  readonly returnsItem?: string;
  readonly effects?: readonly StatusEffectSpec[];
  readonly clearsEffects?: boolean;
  /** Restore this fraction of each item's *maximum* durability on every damaged durability stack. */
  readonly repairLostDurabilityFraction?: number;
}

export type StatusEffectId = 'absorption' | 'regeneration' | 'invisibility' | 'fire_resistance';

export interface StatusEffectSpec {
  readonly id: StatusEffectId;
  readonly amplifier: number;
  readonly durationTicks: number;
}

export interface FoodItemDefinition extends BaseItemDefinition {
  readonly kind: 'food';
  readonly food: FoodProperties;
}

export interface ToolItemDefinition extends BaseItemDefinition {
  readonly kind: 'tool';
  readonly maxStack: 1;
  readonly tool: ItemToolType;
  readonly tier: ItemTier;
  readonly durability: number;
  readonly miningSpeed: number;
  readonly attackDamage: number;
}

export interface WeaponItemDefinition extends BaseItemDefinition {
  readonly kind: 'weapon';
  readonly maxStack: 1;
  readonly weapon: 'sword' | 'bow';
  readonly durability: number;
  readonly attackDamage: number;
  readonly tier?: ItemTier;
}

export interface ArmorItemDefinition extends BaseItemDefinition {
  readonly kind: 'armor';
  readonly maxStack: 1;
  readonly slot: ArmorSlot;
  readonly material: 'leather' | 'iron' | 'gold' | 'diamond' | 'ruby' | 'titanium';
  readonly durability: number;
  readonly defense: number;
  readonly toughness: number;
}

export type ItemDefinition =
  | BlockItemDefinition
  | ResourceItemDefinition
  | FoodItemDefinition
  | ToolItemDefinition
  | WeaponItemDefinition
  | ArmorItemDefinition;

/** Common non-block item keys. Block items use their block key (for example `stone`). */
export const ItemId = Object.freeze({
  Stick: 'stick',
  Coal: 'coal',
  Charcoal: 'charcoal',
  IronIngot: 'iron_ingot',
  GoldIngot: 'gold_ingot',
  Diamond: 'diamond',
  RubyIngot: 'ruby_ingot',
  TitaniumIngot: 'titanium_ingot',
  MithriteIngot: 'mithrite_ingot',
  RedstoneDust: 'redstone_dust',
  Flint: 'flint',
  ClayBall: 'clay_ball',
  Brick: 'brick',
  String: 'string',
  Feather: 'feather',
  Leather: 'leather',
  Gunpowder: 'gunpowder',
  Book: 'book',
  Paper: 'paper',
  FireworkRocket: 'firework_rocket',
  Arrow: 'arrow',
  FireArrow: 'fire_arrow',
  WHArrow: 'wh_arrow',
  TotemOfUndying: 'totem_of_undying',
  FlintAndSteel: 'flint_and_steel',
  EnchantmentFlower: 'enchantment_flower',
  EnchantmentShard: 'enchantment_shard',
  GoldenApple: 'golden_apple',
  GlassBottle: 'glass_bottle',
  PotionInvisibility: 'potion_invisibility',
  PotionRegeneration: 'potion_regeneration',
  PotionRepair: 'potion_repair',
  Bucket: 'bucket',
  WaterBucket: 'water_bucket',
  LavaBucket: 'lava_bucket',
  MilkBucket: 'milk_bucket',
  Minecart: 'minecart',

  Apple: 'apple',
  Bread: 'bread',
  WheatSeeds: 'wheat_seeds',
  Wheat: 'wheat',
  Carrot: 'carrot',
  Potato: 'potato',
  BakedPotato: 'baked_potato',
  MelonSeeds: 'melon_seeds',
  MelonSlice: 'melon_slice',
  PumpkinSeeds: 'pumpkin_seeds',
  PumpkinPie: 'pumpkin_pie',
  Bone: 'bone',
  BoneMeal: 'bone_meal',
  Beef: 'beef',
  CookedBeef: 'cooked_beef',
  Porkchop: 'porkchop',
  CookedPorkchop: 'cooked_porkchop',
  Chicken: 'chicken',
  CookedChicken: 'cooked_chicken',

  WoodenPickaxe: 'wooden_pickaxe',
  WoodenAxe: 'wooden_axe',
  WoodenShovel: 'wooden_shovel',
  StonePickaxe: 'stone_pickaxe',
  StoneAxe: 'stone_axe',
  StoneShovel: 'stone_shovel',
  IronPickaxe: 'iron_pickaxe',
  IronAxe: 'iron_axe',
  IronShovel: 'iron_shovel',
  GoldenPickaxe: 'golden_pickaxe',
  GoldenAxe: 'golden_axe',
  GoldenShovel: 'golden_shovel',
  DiamondPickaxe: 'diamond_pickaxe',
  DiamondAxe: 'diamond_axe',
  DiamondShovel: 'diamond_shovel',
  RubyPickaxe: 'ruby_pickaxe',
  RubyAxe: 'ruby_axe',
  RubyShovel: 'ruby_shovel',
  TitaniumPickaxe: 'titanium_pickaxe',
  TitaniumAxe: 'titanium_axe',
  TitaniumShovel: 'titanium_shovel',
  WoodenHoe: 'wooden_hoe',
  StoneHoe: 'stone_hoe',
  IronHoe: 'iron_hoe',
  GoldenHoe: 'golden_hoe',
  DiamondHoe: 'diamond_hoe',
  RubyHoe: 'ruby_hoe',
  TitaniumHoe: 'titanium_hoe',

  WoodenSword: 'wooden_sword',
  StoneSword: 'stone_sword',
  IronSword: 'iron_sword',
  GoldenSword: 'golden_sword',
  DiamondSword: 'diamond_sword',
  RubySword: 'ruby_sword',
  TitaniumSword: 'titanium_sword',
  /** Donation weapon. Not a mining tier and not part of the crafted sword line. */
  GodSword: 'god_sword',
  Bow: 'bow',

  LeatherHelmet: 'leather_helmet',
  LeatherChestplate: 'leather_chestplate',
  LeatherLeggings: 'leather_leggings',
  LeatherBoots: 'leather_boots',
  IronHelmet: 'iron_helmet',
  IronChestplate: 'iron_chestplate',
  IronLeggings: 'iron_leggings',
  IronBoots: 'iron_boots',
  GoldHelmet: 'gold_helmet',
  GoldChestplate: 'gold_chestplate',
  GoldLeggings: 'gold_leggings',
  GoldBoots: 'gold_boots',
  DiamondHelmet: 'diamond_helmet',
  DiamondChestplate: 'diamond_chestplate',
  DiamondLeggings: 'diamond_leggings',
  DiamondBoots: 'diamond_boots',
  RubyHelmet: 'ruby_helmet',
  RubyChestplate: 'ruby_chestplate',
  RubyLeggings: 'ruby_leggings',
  RubyBoots: 'ruby_boots',
  TitaniumHelmet: 'titanium_helmet',
  TitaniumChestplate: 'titanium_chestplate',
  TitaniumLeggings: 'titanium_leggings',
  TitaniumBoots: 'titanium_boots',

  Painting01VillagerHmm: 'painting_01_villager_hmm',
  Painting02NightGuardian: 'painting_02_night_guardian',
  Painting03SunsetCat: 'painting_03_sunset_cat',
  Painting04GrassCat: 'painting_04_grass_cat',
  Painting05DarkSteve: 'painting_05_dark_steve',
  Painting06GoldenCat: 'painting_06_golden_cat',
  Painting07SunnyBee: 'painting_07_sunny_bee',
  Painting08Smirk: 'painting_08_smirk',
  Painting09RainbowGhast: 'painting_09_rainbow_ghast',
  Painting10GiantZombie: 'painting_10_giant_zombie',
  Painting11CrowdScream: 'painting_11_crowd_scream',
  Painting12UnderwaterPatrick: 'painting_12_underwater_patrick',
  Painting13GucciCharacter: 'painting_13_gucci_character',
  Painting14MinecraftPortrait: 'painting_14_minecraft_portrait',
  Painting15ConfidentBeard: 'painting_15_confident_beard',
  Painting16GrassSteve: 'painting_16_grass_steve',
  Painting17TrollSmile: 'painting_17_troll_smile',
  Painting18LynxRabbit: 'painting_18_lynx_rabbit',
  Painting19BurningMask: 'painting_19_burning_mask',
  Painting20TigerMusya: 'painting_20_tiger_musya',
  /** Operator-only wall. Not crafted, traded, or shown in the creative catalog. */
  AnnouncementBoard: 'announcement_board',
} as const);
