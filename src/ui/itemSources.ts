// Survival sources for catalog items without a recipe. Server offers depend
// on the configured seller and its stock. Creative includes every catalog item.
const loot = 'Также в сундуке события и у титанового мутанта.';
const seller = 'У торговца на сервере, если есть в продаже.';
const creative = 'Можно взять в творческом режиме.';
const sources: Record<string, string> = {
  stone: 'Переплавьте булыжник в печи. Также выпадает из титанового мутанта.',
  grass_block: 'При добыче выпадает земля. ' + creative,
  dirt: 'Выкопайте землю, дёрн или грядку.',
  cobblestone: 'Добудьте камень киркой или соедините воду с текущей лавой.',
  bedrock: 'В выживании не разрушается. ' + creative,
  sand: 'Встречается в пустыне и у воды.',
  gravel: 'Встречается под землёй и у воды.',
  snow_block: 'Встречается на снежных равнинах.',
  ice: 'При разрушении не выпадает. ' + creative,
  sandstone: 'Ищите под песком в пустыне. Нужна кирка.',
  cactus: 'Растёт на песке в пустыне.',
  coal_ore: 'Под землёй. При добыче выпадает уголь. ' + creative,
  iron_ore: 'Под землёй. Нужна каменная кирка или лучше.',
  gold_ore: 'Под землёй. Нужна железная кирка или лучше.',
  diamond_ore: 'В глубине пещер. Выпадает алмаз. ' + creative,
  redstone_ore: 'Под землёй. Выпадает красная пыль. ' + creative,
  titanium_ore: 'В глубине пещер. Нужна рубиновая кирка или лучше.',
  glass: 'Переплавьте песок в печи.',
  obsidian: 'Охладите источник лавы водой или найдите в измерении Пекло. Нужна алмазная кирка. ' + loot,
  event_chest: 'Появляется на серверном событии. ' + creative,
  white_wool: 'Выпадает из овец.',
  farmland: 'Вспашите землю мотыгой. Блок в инвентаре доступен в творческом режиме.',
  pumpkin: 'Вырастите из семян тыквы.',
  sugar_cane: 'Ищите на берегах водоёмов.',
  mythril_ore: 'Добывается в измерении Пекло титановой киркой.',
  mithrite_ingot: 'Получается при переплавке мифритовой руды в печи.',
  coal: 'Добудьте угольную руду киркой. ' + loot,
  charcoal: 'Переплавьте бревно в печи.',
  iron_ingot: 'Переплавьте железную руду в печи. Редко выпадает из мертвецов. ' + loot,
  gold_ingot: 'Переплавьте золотую руду в печи. ' + loot,
  diamond: 'Добудьте алмазную руду железной киркой или лучше. ' + loot,
  titanium_ingot: 'Переплавьте титановую руду в печи. ' + loot,
  redstone_dust: 'Добудьте красную руду железной киркой или лучше. Можно собрать красную дорожку.',
  flint: 'Выпадает из гравия с шансом 10 %.',
  clay_ball: 'Разбейте блок глины.',
  string: 'Выпадает из ночных пауков и паутины.',
  feather: 'Выпадает из кур.',
  leather: 'Выпадает из коров.',
  gunpowder: 'Выпадает из хрустальных детонаторов.',
  totem_of_undying: seller,
  enchantment_flower: 'Соберите зрелый цветок в измерении Пекло. Можно выращивать на пепельном песке.',
  enchantment_shard: 'Выпадает из Стража Пекла.',
  glass_bottle: 'Остаётся после использования зелья.',
  water_bucket: 'Наберите воду пустым ведром.',
  lava_bucket: 'Наберите лаву пустым ведром.',
  wheat_seeds: 'Выпадают из высокой травы, папоротника и посевов пшеницы.',
  wheat: 'Соберите созревшую пшеницу на грядке.',
  bone: 'Выпадает из костяных лучников.',
  milk_bucket: 'Используйте пустое ведро на корове.',
  apple: 'Выпадает за каждый пятый блок листвы. Три яблока выдаются в начале одиночной игры.',
  carrot: 'Соберите урожай с грядки. Редко выпадает из мертвецов.',
  potato: 'Соберите урожай с грядки. Редко выпадает из мертвецов.',
  baked_potato: 'Запеките картофель в печи.',
  melon_slice: 'Разбейте арбуз, выращенный из семян.',
  beef: 'Выпадает из коров.',
  cooked_beef: 'Приготовьте говядину в печи. ' + loot,
  porkchop: 'Выпадает из кабанов.',
  cooked_porkchop: 'Приготовьте мясо кабана в печи.',
  chicken: 'Выпадает из кур.',
  cooked_chicken: 'Приготовьте курятину в печи. Также выпадает из титанового мутанта.',
  potion_invisibility: seller + ' ' + loot,
  potion_regeneration: seller + ' ' + loot,
  potion_repair: seller + ' Также в сундуке события.',
  zombie_spawner: 'Редко выпадает из мертвецов. ' + creative,
  skeleton_spawner: 'Редко выпадает из костяных лучников. ' + creative,
  nether_skeleton_spawner: 'Редко выпадает из стражей Пекла. ' + creative,
  creeper_spawner: 'Редко выпадает из хрустальных детонаторов. ' + creative,
  spider_spawner: 'Редко выпадает из ночных пауков. ' + creative,
  cow_spawner: 'Редко выпадает из коров. ' + creative,
  pig_spawner: 'Редко выпадает из кабанов. ' + creative,
  chicken_spawner: 'Редко выпадает из кур. ' + creative,
  sheep_spawner: 'Редко выпадает из овец. ' + creative,
  wolf_spawner: 'Редко выпадает из собак. ' + creative,
  cat_spawner: 'Редко выпадает из кошек. ' + creative,
};

for (const wood of ['oak', 'birch', 'spruce']) {
  sources[wood + '_log'] = 'Срубите ствол дерева в лесу или вырастите дерево из саженца.';
  sources[wood + '_leaves'] = 'Соберите листву с дерева соответствующей породы.';
  sources[wood + '_sapling'] = 'Выпадает из листвы соответствующего дерева с шансом 20 %.';
}
for (const id of ['netherrack', 'netherrack_ember', 'soul_sand', 'nether_brick', 'gilded_nether_brick',
  'corrupted_stone', 'corrupted_stone_veined', 'corrupted_obsidian']) {
  sources[id] = 'Добывается в измерении Пекло.';
}
for (const id of ['nether_mushroom_cap', 'nether_mushroom_stem', 'corrupted_mushroom_cap', 'corrupted_mushroom_stem']) {
  sources[id] = 'Соберите часть большого гриба в измерении Пекло.';
}

export function itemSourceHint(itemId: string): string {
  return sources[itemId] ?? '';
}
