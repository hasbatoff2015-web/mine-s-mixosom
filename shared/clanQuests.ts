import { CLAN_DAILY_XP, CLAN_WEEKLY_SLOT_XP } from './clanProgression';

export type ClanQuestDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type ClanQuestMetric =
  | 'resource_items_acquired'
  | 'mob_kills'
  | 'pvp_kills'
  | 'pvp_distinct_victims'
  | 'active_play_seconds'
  | 'unique_chunks_visited'
  | 'horizontal_distance_m'
  | 'unique_biomes_visited'
  | 'dimension_visits'
  | 'blocks_placed'
  | 'completed_auction_transactions'
  | 'completed_player_trades'
  | 'successful_auction_sales'
  | 'successful_auction_purchases'
  | 'auction_currency_volume';

export type ClanQuestCategory =
  | 'RESOURCES'
  | 'MOB_HUNT'
  | 'PVP'
  | 'ACTIVE_TIME'
  | 'EXPLORATION'
  | 'BUILDING'
  | 'TRADE_ECONOMY';

export interface ClanDailyQuestDef {
  readonly id: string;
  readonly category: ClanQuestCategory;
  readonly difficulty: ClanQuestDifficulty;
  readonly metric: ClanQuestMetric;
  readonly targetKey: string;
  readonly target: number;
  readonly xp: number;
  readonly title: string;
  readonly description: string;
  readonly requiresPvp?: boolean;
}

export interface ClanWeeklyQuestDef {
  readonly id: string;
  readonly category: ClanQuestCategory;
  readonly metric: ClanQuestMetric;
  readonly targetKey: string;
  readonly baseTarget20: number;
  readonly title: string;
  readonly description: string;
  readonly requiresPvp?: boolean;
}

/**
 * Canonical library. IDs match docs/gameplay/clan_quests_library.txt.
 * Substitutions required by the live registries:
 * - D-RES-05 copper → gold (copper is not in the item registry)
 * - W-EXP-03 biome weekly base stays 12 in the library; runtime caps to available biomes
 */
export const CLAN_DAILY_QUESTS: readonly ClanDailyQuestDef[] = [
  { id: 'D-RES-01', category: 'RESOURCES', difficulty: 'EASY', metric: 'resource_items_acquired', targetKey: 'logs', target: 32, xp: CLAN_DAILY_XP.EASY, title: 'Заготовка древесины', description: 'Получить 32 единицы древесины из обычных деревьев.' },
  { id: 'D-RES-02', category: 'RESOURCES', difficulty: 'EASY', metric: 'resource_items_acquired', targetKey: 'common_stone', target: 64, xp: CLAN_DAILY_XP.EASY, title: 'Каменная кладка', description: 'Получить 64 единицы обычного камня или булыжника.' },
  { id: 'D-RES-03', category: 'RESOURCES', difficulty: 'EASY', metric: 'resource_items_acquired', targetKey: 'coal', target: 8, xp: CLAN_DAILY_XP.EASY, title: 'Немного угля', description: 'Получить 8 единиц угля из разрешённых игровых источников добычи.' },
  { id: 'D-RES-04', category: 'RESOURCES', difficulty: 'MEDIUM', metric: 'resource_items_acquired', targetKey: 'iron_ingot_or_ore', target: 16, xp: CLAN_DAILY_XP.MEDIUM, title: 'Железный запас', description: 'Получить суммарно 16 единиц железной руды или слитков без двойного учёта переплавки.' },
  { id: 'D-RES-05', category: 'RESOURCES', difficulty: 'MEDIUM', metric: 'resource_items_acquired', targetKey: 'gold_ingot_or_ore', target: 24, xp: CLAN_DAILY_XP.MEDIUM, title: 'Золотая жила', description: 'Получить суммарно 24 единицы золотой руды или слитков без двойного учёта переплавки.' },
  { id: 'D-RES-06', category: 'RESOURCES', difficulty: 'MEDIUM', metric: 'resource_items_acquired', targetKey: 'redstone', target: 24, xp: CLAN_DAILY_XP.MEDIUM, title: 'Красная пыль', description: 'Получить 24 единицы редстоуна.' },
  { id: 'D-RES-07', category: 'RESOURCES', difficulty: 'MEDIUM', metric: 'resource_items_acquired', targetKey: 'any_registered_ore', target: 32, xp: CLAN_DAILY_XP.MEDIUM, title: 'Поиск руды', description: 'Получить 32 единицы ресурсов из списка рудных ресурсов.' },
  { id: 'D-RES-08', category: 'RESOURCES', difficulty: 'HARD', metric: 'resource_items_acquired', targetKey: 'obsidian', target: 24, xp: CLAN_DAILY_XP.HARD, title: 'Обсидиановый запас', description: 'Получить 24 единицы обычного обсидиана.' },
  { id: 'D-RES-09', category: 'RESOURCES', difficulty: 'HARD', metric: 'resource_items_acquired', targetKey: 'logs', target: 192, xp: CLAN_DAILY_XP.HARD, title: 'Лесозаготовка', description: 'Получить 192 единицы древесины.' },
  { id: 'D-RES-10', category: 'RESOURCES', difficulty: 'HARD', metric: 'resource_items_acquired', targetKey: 'building_materials', target: 256, xp: CLAN_DAILY_XP.HARD, title: 'Материалы для базы', description: 'Получить 256 единиц строительных материалов: дерево, камень и их базовые разновидности.' },

  { id: 'D-MOB-01', category: 'MOB_HUNT', difficulty: 'EASY', metric: 'mob_kills', targetKey: 'any_supported_mob', target: 8, xp: CLAN_DAILY_XP.EASY, title: 'Первая охота', description: 'Убить 8 мобов, зарегистрированных игровой системой как обычные сущности.' },
  { id: 'D-MOB-02', category: 'MOB_HUNT', difficulty: 'EASY', metric: 'mob_kills', targetKey: 'passive_animals', target: 6, xp: CLAN_DAILY_XP.EASY, title: 'Заготовка провизии', description: 'Убить 6 животных из существующего набора мирных мобов.' },
  { id: 'D-MOB-03', category: 'MOB_HUNT', difficulty: 'EASY', metric: 'mob_kills', targetKey: 'common_hostile', target: 5, xp: CLAN_DAILY_XP.EASY, title: 'Ночная вылазка', description: 'Убить 5 обычных враждебных мобов.' },
  { id: 'D-MOB-04', category: 'MOB_HUNT', difficulty: 'MEDIUM', metric: 'mob_kills', targetKey: 'any_supported_mob', target: 20, xp: CLAN_DAILY_XP.MEDIUM, title: 'Охотничий день', description: 'Убить 20 мобов.' },
  { id: 'D-MOB-05', category: 'MOB_HUNT', difficulty: 'MEDIUM', metric: 'mob_kills', targetKey: 'skeleton_family', target: 10, xp: CLAN_DAILY_XP.MEDIUM, title: 'Костяная армия', description: 'Убить 10 скелетов из поддерживаемого семейства.' },
  { id: 'D-MOB-06', category: 'MOB_HUNT', difficulty: 'MEDIUM', metric: 'mob_kills', targetKey: 'spider_family', target: 12, xp: CLAN_DAILY_XP.MEDIUM, title: 'Паутина', description: 'Убить 12 пауков из поддерживаемого семейства.' },
  { id: 'D-MOB-07', category: 'MOB_HUNT', difficulty: 'MEDIUM', metric: 'mob_kills', targetKey: 'zombie_family', target: 15, xp: CLAN_DAILY_XP.MEDIUM, title: 'Зомби-рейд', description: 'Убить 15 зомби из поддерживаемого семейства.' },
  { id: 'D-MOB-08', category: 'MOB_HUNT', difficulty: 'HARD', metric: 'mob_kills', targetKey: 'any_supported_mob', target: 45, xp: CLAN_DAILY_XP.HARD, title: 'Большая зачистка', description: 'Убить 45 мобов.' },
  { id: 'D-MOB-09', category: 'MOB_HUNT', difficulty: 'HARD', metric: 'mob_kills', targetKey: 'hostile_or_special_mobs', target: 25, xp: CLAN_DAILY_XP.HARD, title: 'Опасная территория', description: 'Убить 25 мобов из поддерживаемых враждебных или особых семейств.' },
  { id: 'D-MOB-10', category: 'MOB_HUNT', difficulty: 'HARD', metric: 'mob_kills', targetKey: 'any_supported_mob', target: 70, xp: CLAN_DAILY_XP.HARD, title: 'Мастер охоты', description: 'Убить 70 мобов.' },

  { id: 'D-PVP-01', category: 'PVP', difficulty: 'EASY', metric: 'pvp_kills', targetKey: 'players', target: 1, xp: CLAN_DAILY_XP.EASY, title: 'Первая победа', description: 'Совершить 1 подтверждённое PvP-убийство.', requiresPvp: true },
  { id: 'D-PVP-02', category: 'PVP', difficulty: 'EASY', metric: 'pvp_kills', targetKey: 'players', target: 2, xp: CLAN_DAILY_XP.EASY, title: 'Две победы', description: 'Совершить 2 подтверждённых PvP-убийства.', requiresPvp: true },
  { id: 'D-PVP-03', category: 'PVP', difficulty: 'MEDIUM', metric: 'pvp_kills', targetKey: 'players', target: 3, xp: CLAN_DAILY_XP.MEDIUM, title: 'Дуэльный счёт', description: 'Совершить 3 подтверждённых PvP-убийства.', requiresPvp: true },
  { id: 'D-PVP-04', category: 'PVP', difficulty: 'MEDIUM', metric: 'pvp_kills', targetKey: 'players', target: 4, xp: CLAN_DAILY_XP.MEDIUM, title: 'Охотник на игроков', description: 'Совершить 4 подтверждённых PvP-убийства.', requiresPvp: true },
  { id: 'D-PVP-05', category: 'PVP', difficulty: 'MEDIUM', metric: 'pvp_kills', targetKey: 'players', target: 5, xp: CLAN_DAILY_XP.MEDIUM, title: 'Пять противников', description: 'Совершить 5 подтверждённых PvP-убийств.', requiresPvp: true },
  { id: 'D-PVP-06', category: 'PVP', difficulty: 'HARD', metric: 'pvp_kills', targetKey: 'players', target: 6, xp: CLAN_DAILY_XP.HARD, title: 'Серия побед', description: 'Совершить 6 подтверждённых PvP-убийств.', requiresPvp: true },
  { id: 'D-PVP-07', category: 'PVP', difficulty: 'HARD', metric: 'pvp_kills', targetKey: 'players', target: 8, xp: CLAN_DAILY_XP.HARD, title: 'Опасный соперник', description: 'Совершить 8 подтверждённых PvP-убийств.', requiresPvp: true },
  { id: 'D-PVP-08', category: 'PVP', difficulty: 'HARD', metric: 'pvp_kills', targetKey: 'players', target: 10, xp: CLAN_DAILY_XP.HARD, title: 'Десять побед', description: 'Совершить 10 подтверждённых PvP-убийств.', requiresPvp: true },
  { id: 'D-PVP-09', category: 'PVP', difficulty: 'MEDIUM', metric: 'pvp_distinct_victims', targetKey: 'players', target: 2, xp: CLAN_DAILY_XP.MEDIUM, title: 'Разные противники', description: 'Победить 2 разных игроков.', requiresPvp: true },
  { id: 'D-PVP-10', category: 'PVP', difficulty: 'HARD', metric: 'pvp_distinct_victims', targetKey: 'players', target: 4, xp: CLAN_DAILY_XP.HARD, title: 'Охотник за трофеями', description: 'Победить 4 разных игроков.', requiresPvp: true },

  { id: 'D-TIME-01', category: 'ACTIVE_TIME', difficulty: 'EASY', metric: 'active_play_seconds', targetKey: 'current_player', target: 1800, xp: CLAN_DAILY_XP.EASY, title: 'Полчаса в игре', description: 'Набрать 30 минут серверно подтверждённого активного игрового времени за день.' },
  { id: 'D-TIME-02', category: 'ACTIVE_TIME', difficulty: 'EASY', metric: 'active_play_seconds', targetKey: 'current_player', target: 2700, xp: CLAN_DAILY_XP.EASY, title: 'Время для клана', description: 'Набрать 45 минут активного игрового времени за день.' },
  { id: 'D-TIME-03', category: 'ACTIVE_TIME', difficulty: 'EASY', metric: 'active_play_seconds', targetKey: 'current_player', target: 3600, xp: CLAN_DAILY_XP.EASY, title: 'Час активности', description: 'Набрать 60 минут активного игрового времени за день.' },
  { id: 'D-TIME-04', category: 'ACTIVE_TIME', difficulty: 'MEDIUM', metric: 'active_play_seconds', targetKey: 'current_player', target: 4500, xp: CLAN_DAILY_XP.MEDIUM, title: 'Полтора часа рядом', description: 'Набрать 75 минут активного игрового времени за день.' },
  { id: 'D-TIME-05', category: 'ACTIVE_TIME', difficulty: 'MEDIUM', metric: 'active_play_seconds', targetKey: 'current_player', target: 5400, xp: CLAN_DAILY_XP.MEDIUM, title: 'Долгая смена', description: 'Набрать 90 минут активного игрового времени за день.' },
  { id: 'D-TIME-06', category: 'ACTIVE_TIME', difficulty: 'MEDIUM', metric: 'active_play_seconds', targetKey: 'current_player', target: 7200, xp: CLAN_DAILY_XP.MEDIUM, title: 'Два часа дела', description: 'Набрать 120 минут активного игрового времени за день.' },
  { id: 'D-TIME-07', category: 'ACTIVE_TIME', difficulty: 'HARD', metric: 'active_play_seconds', targetKey: 'current_player', target: 9000, xp: CLAN_DAILY_XP.HARD, title: 'Долгая экспедиция', description: 'Набрать 150 минут активного игрового времени за день.' },
  { id: 'D-TIME-08', category: 'ACTIVE_TIME', difficulty: 'HARD', metric: 'active_play_seconds', targetKey: 'current_player', target: 10800, xp: CLAN_DAILY_XP.HARD, title: 'Три часа в строю', description: 'Набрать 180 минут активного игрового времени за день.' },
  { id: 'D-TIME-09', category: 'ACTIVE_TIME', difficulty: 'HARD', metric: 'active_play_seconds', targetKey: 'current_player', target: 12600, xp: CLAN_DAILY_XP.HARD, title: 'Полная смена', description: 'Набрать 210 минут активного игрового времени за день.' },
  { id: 'D-TIME-10', category: 'ACTIVE_TIME', difficulty: 'HARD', metric: 'active_play_seconds', targetKey: 'current_player', target: 14400, xp: CLAN_DAILY_XP.HARD, title: 'Четыре часа активности', description: 'Набрать 240 минут активного игрового времени за день.' },

  { id: 'D-EXP-01', category: 'EXPLORATION', difficulty: 'EASY', metric: 'unique_chunks_visited', targetKey: 'current_player_day', target: 3, xp: CLAN_DAILY_XP.EASY, title: 'Новые места', description: 'Посетить 3 разных игровых чанка за день.' },
  { id: 'D-EXP-02', category: 'EXPLORATION', difficulty: 'EASY', metric: 'horizontal_distance_m', targetKey: 'current_player_day', target: 500, xp: CLAN_DAILY_XP.EASY, title: 'Небольшой маршрут', description: 'Пройти 500 метров по горизонтали с реальным управлением. Телепорты не засчитываются.' },
  { id: 'D-EXP-03', category: 'EXPLORATION', difficulty: 'EASY', metric: 'unique_chunks_visited', targetKey: 'current_player_day', target: 5, xp: CLAN_DAILY_XP.EASY, title: 'За пределы дома', description: 'Посетить 5 разных чанков.' },
  { id: 'D-EXP-04', category: 'EXPLORATION', difficulty: 'MEDIUM', metric: 'unique_chunks_visited', targetKey: 'current_player_day', target: 10, xp: CLAN_DAILY_XP.MEDIUM, title: 'Разведка', description: 'Посетить 10 разных чанков.' },
  { id: 'D-EXP-05', category: 'EXPLORATION', difficulty: 'MEDIUM', metric: 'horizontal_distance_m', targetKey: 'current_player_day', target: 1200, xp: CLAN_DAILY_XP.MEDIUM, title: 'Дальний путь', description: 'Пройти 1 200 метров по горизонтали. Телепорты не засчитываются.' },
  { id: 'D-EXP-06', category: 'EXPLORATION', difficulty: 'MEDIUM', metric: 'unique_biomes_visited', targetKey: 'current_player_day', target: 2, xp: CLAN_DAILY_XP.MEDIUM, title: 'Смена пейзажа', description: 'Посетить 2 разных биома.' },
  { id: 'D-EXP-07', category: 'EXPLORATION', difficulty: 'MEDIUM', metric: 'dimension_visits', targetKey: 'current_player_day', target: 2, xp: CLAN_DAILY_XP.MEDIUM, title: 'Между измерениями', description: 'Посетить два доступных измерения.' },
  { id: 'D-EXP-08', category: 'EXPLORATION', difficulty: 'HARD', metric: 'unique_chunks_visited', targetKey: 'current_player_day', target: 20, xp: CLAN_DAILY_XP.HARD, title: 'Картограф', description: 'Посетить 20 разных чанков.' },
  { id: 'D-EXP-09', category: 'EXPLORATION', difficulty: 'HARD', metric: 'horizontal_distance_m', targetKey: 'current_player_day', target: 2500, xp: CLAN_DAILY_XP.HARD, title: 'Длинная экспедиция', description: 'Пройти 2 500 метров по горизонтали без учёта телепортов.' },
  { id: 'D-EXP-10', category: 'EXPLORATION', difficulty: 'HARD', metric: 'unique_biomes_visited', targetKey: 'current_player_day', target: 4, xp: CLAN_DAILY_XP.HARD, title: 'Исследователь биомов', description: 'Посетить 4 разных биома.' },

  { id: 'D-BUILD-01', category: 'BUILDING', difficulty: 'EASY', metric: 'blocks_placed', targetKey: 'any_buildable', target: 32, xp: CLAN_DAILY_XP.EASY, title: 'Первые блоки', description: 'Успешно разместить 32 блока.' },
  { id: 'D-BUILD-02', category: 'BUILDING', difficulty: 'EASY', metric: 'blocks_placed', targetKey: 'any_buildable', target: 48, xp: CLAN_DAILY_XP.EASY, title: 'Строительный набор', description: 'Успешно разместить 48 блоков.' },
  { id: 'D-BUILD-03', category: 'BUILDING', difficulty: 'EASY', metric: 'blocks_placed', targetKey: 'wood_family', target: 32, xp: CLAN_DAILY_XP.EASY, title: 'Деревянная конструкция', description: 'Успешно разместить 32 деревянных блока.' },
  { id: 'D-BUILD-04', category: 'BUILDING', difficulty: 'MEDIUM', metric: 'blocks_placed', targetKey: 'any_buildable', target: 80, xp: CLAN_DAILY_XP.MEDIUM, title: 'Новая постройка', description: 'Успешно разместить 80 блоков.' },
  { id: 'D-BUILD-05', category: 'BUILDING', difficulty: 'MEDIUM', metric: 'blocks_placed', targetKey: 'stone_family', target: 64, xp: CLAN_DAILY_XP.MEDIUM, title: 'Каменная кладка', description: 'Успешно разместить 64 каменных блока.' },
  { id: 'D-BUILD-06', category: 'BUILDING', difficulty: 'MEDIUM', metric: 'blocks_placed', targetKey: 'any_buildable', target: 128, xp: CLAN_DAILY_XP.MEDIUM, title: 'Расширение базы', description: 'Успешно разместить 128 блоков.' },
  { id: 'D-BUILD-07', category: 'BUILDING', difficulty: 'MEDIUM', metric: 'blocks_placed', targetKey: 'decorative_family', target: 24, xp: CLAN_DAILY_XP.MEDIUM, title: 'Детали интерьера', description: 'Успешно разместить 24 декоративных или световых блока.' },
  { id: 'D-BUILD-08', category: 'BUILDING', difficulty: 'HARD', metric: 'blocks_placed', targetKey: 'any_buildable', target: 192, xp: CLAN_DAILY_XP.HARD, title: 'Большая стройка', description: 'Успешно разместить 192 блока.' },
  { id: 'D-BUILD-09', category: 'BUILDING', difficulty: 'HARD', metric: 'blocks_placed', targetKey: 'any_buildable', target: 256, xp: CLAN_DAILY_XP.HARD, title: 'Архитектор', description: 'Успешно разместить 256 блоков.' },
  { id: 'D-BUILD-10', category: 'BUILDING', difficulty: 'HARD', metric: 'blocks_placed', targetKey: 'mixed_building_materials', target: 160, xp: CLAN_DAILY_XP.HARD, title: 'Разнообразная постройка', description: 'Успешно разместить не менее 160 блоков как минимум из 3 разных строительных групп.' },

  { id: 'D-TRADE-01', category: 'TRADE_ECONOMY', difficulty: 'EASY', metric: 'completed_auction_transactions', targetKey: 'any', target: 1, xp: CLAN_DAILY_XP.EASY, title: 'Первая сделка', description: 'Завершить 1 успешную покупку или продажу на аукционе.' },
  { id: 'D-TRADE-02', category: 'TRADE_ECONOMY', difficulty: 'EASY', metric: 'completed_player_trades', targetKey: 'any', target: 1, xp: CLAN_DAILY_XP.EASY, title: 'Обмен', description: 'Завершить 1 подтверждённую сделку через обмен игроков.' },
  { id: 'D-TRADE-03', category: 'TRADE_ECONOMY', difficulty: 'EASY', metric: 'successful_auction_sales', targetKey: 'seller', target: 1, xp: CLAN_DAILY_XP.EASY, title: 'Удачная продажа', description: 'Завершить 1 успешную продажу собственного лота на аукционе.' },
  { id: 'D-TRADE-04', category: 'TRADE_ECONOMY', difficulty: 'MEDIUM', metric: 'completed_auction_transactions', targetKey: 'any', target: 3, xp: CLAN_DAILY_XP.MEDIUM, title: 'Торговый день', description: 'Завершить 3 успешные аукционные транзакции.' },
  { id: 'D-TRADE-05', category: 'TRADE_ECONOMY', difficulty: 'MEDIUM', metric: 'successful_auction_purchases', targetKey: 'buyer', target: 2, xp: CLAN_DAILY_XP.MEDIUM, title: 'Покупатель', description: 'Купить 2 лота на аукционе.' },
  { id: 'D-TRADE-06', category: 'TRADE_ECONOMY', difficulty: 'MEDIUM', metric: 'successful_auction_sales', targetKey: 'seller', target: 2, xp: CLAN_DAILY_XP.MEDIUM, title: 'Торговец', description: 'Продать 2 собственных лота на аукционе.' },
  { id: 'D-TRADE-07', category: 'TRADE_ECONOMY', difficulty: 'MEDIUM', metric: 'completed_player_trades', targetKey: 'any', target: 3, xp: CLAN_DAILY_XP.MEDIUM, title: 'Посредник', description: 'Завершить 3 сделки через обмен игроков.' },
  { id: 'D-TRADE-08', category: 'TRADE_ECONOMY', difficulty: 'HARD', metric: 'completed_auction_transactions', targetKey: 'any', target: 6, xp: CLAN_DAILY_XP.HARD, title: 'Активная торговля', description: 'Завершить 6 успешных аукционных транзакций.' },
  { id: 'D-TRADE-09', category: 'TRADE_ECONOMY', difficulty: 'HARD', metric: 'auction_currency_volume', targetKey: 'any', target: 5000, xp: CLAN_DAILY_XP.HARD, title: 'Оборот капитала', description: 'Провести успешные аукционные сделки на общую сумму не менее 5 000 монет.' },
  { id: 'D-TRADE-10', category: 'TRADE_ECONOMY', difficulty: 'HARD', metric: 'completed_player_trades', targetKey: 'any', target: 5, xp: CLAN_DAILY_XP.HARD, title: 'Торговые связи', description: 'Завершить 5 сделок через обмен игроков.' },
];

export const CLAN_WEEKLY_QUESTS: readonly ClanWeeklyQuestDef[] = [
  { id: 'W-RES-01', category: 'RESOURCES', metric: 'resource_items_acquired', targetKey: 'building_materials', baseTarget20: 2000, title: 'Общий запас', description: 'Клан должен суммарно получить 2 000 единиц строительных ресурсов.' },
  { id: 'W-RES-02', category: 'RESOURCES', metric: 'resource_items_acquired', targetKey: 'any_registered_ore', baseTarget20: 600, title: 'Рудный обоз', description: 'Клан должен суммарно получить 600 единиц ресурсов из списка руд.' },
  { id: 'W-RES-03', category: 'RESOURCES', metric: 'resource_items_acquired', targetKey: 'logs', baseTarget20: 1200, title: 'Лес для крепости', description: 'Клан должен суммарно получить 1 200 единиц древесины.' },
  { id: 'W-RES-04', category: 'RESOURCES', metric: 'resource_items_acquired', targetKey: 'stone_and_cobble', baseTarget20: 1800, title: 'Каменный фундамент', description: 'Клан должен суммарно получить 1 800 единиц камня или булыжника.' },
  { id: 'W-RES-05', category: 'RESOURCES', metric: 'resource_items_acquired', targetKey: 'mixed_resources', baseTarget20: 3000, title: 'Материалы на всю неделю', description: 'Клан должен суммарно получить 3 000 ресурсов как минимум из 3 разных групп.' },

  { id: 'W-MOB-01', category: 'MOB_HUNT', metric: 'mob_kills', targetKey: 'any_supported_mob', baseTarget20: 500, title: 'Большая охота', description: 'Участники клана должны суммарно убить 500 доступных игровых мобов.' },
  { id: 'W-MOB-02', category: 'MOB_HUNT', metric: 'mob_kills', targetKey: 'passive_animals', baseTarget20: 300, title: 'Провизия', description: 'Участники клана должны суммарно убить 300 животных.' },
  { id: 'W-MOB-03', category: 'MOB_HUNT', metric: 'mob_kills', targetKey: 'common_mob_families', baseTarget20: 400, title: 'Зачистка окрестностей', description: 'Участники клана должны суммарно убить 400 мобов из поддерживаемых семейств.' },
  { id: 'W-MOB-04', category: 'MOB_HUNT', metric: 'mob_kills', targetKey: 'any_supported_mob', baseTarget20: 900, title: 'Неделя охотников', description: 'Участники клана должны суммарно убить 900 доступных игровых мобов.' },

  { id: 'W-PVP-01', category: 'PVP', metric: 'pvp_kills', targetKey: 'players', baseTarget20: 40, title: 'Клановый счёт', description: 'Совершить 40 подтверждённых PvP-убийств суммарно.', requiresPvp: true },
  { id: 'W-PVP-02', category: 'PVP', metric: 'pvp_kills', targetKey: 'players', baseTarget20: 70, title: 'Противостояние', description: 'Совершить 70 подтверждённых PvP-убийств суммарно.', requiresPvp: true },
  { id: 'W-PVP-03', category: 'PVP', metric: 'pvp_distinct_victims', targetKey: 'players', baseTarget20: 25, title: 'Много противников', description: 'Победить 25 разных игроков суммарно.', requiresPvp: true },
  { id: 'W-PVP-04', category: 'PVP', metric: 'pvp_kills', targetKey: 'players', baseTarget20: 100, title: 'Клан доминирует', description: 'Совершить 100 подтверждённых PvP-убийств суммарно.', requiresPvp: true },

  { id: 'W-TIME-01', category: 'ACTIVE_TIME', metric: 'active_play_seconds', targetKey: 'clan_members_total', baseTarget20: 36000, title: 'Десять часов активности клана', description: 'Набрать 10 часов активного игрового времени суммарно всеми участниками клана.' },
  { id: 'W-TIME-02', category: 'ACTIVE_TIME', metric: 'active_play_seconds', targetKey: 'clan_members_total', baseTarget20: 72000, title: 'Командная смена', description: 'Набрать 20 часов активного игрового времени суммарно.' },
  { id: 'W-TIME-03', category: 'ACTIVE_TIME', metric: 'active_play_seconds', targetKey: 'clan_members_total', baseTarget20: 108000, title: 'Долгая неделя', description: 'Набрать 30 часов активного игрового времени суммарно.' },
  { id: 'W-TIME-04', category: 'ACTIVE_TIME', metric: 'active_play_seconds', targetKey: 'clan_members_total', baseTarget20: 180000, title: 'Клан живёт в игре', description: 'Набрать 50 часов активного игрового времени суммарно.' },

  { id: 'W-EXP-01', category: 'EXPLORATION', metric: 'unique_chunks_visited', targetKey: 'clan_week', baseTarget20: 80, title: 'Новая карта', description: 'Посетить 80 разных чанков суммарно участниками клана.' },
  { id: 'W-EXP-02', category: 'EXPLORATION', metric: 'horizontal_distance_m', targetKey: 'clan_week', baseTarget20: 20000, title: 'Длинная экспедиция', description: 'Пройти 20 000 метров суммарно. Телепортации не входят в дистанцию.' },
  { id: 'W-EXP-03', category: 'EXPLORATION', metric: 'unique_biomes_visited', targetKey: 'clan_week', baseTarget20: 12, title: 'Атлас биомов', description: 'Посетить разные биомы суммарно. Один биом учитывается один раз за неделю.' },
  { id: 'W-EXP-04', category: 'EXPLORATION', metric: 'unique_chunks_visited', targetKey: 'clan_week', baseTarget20: 180, title: 'Дальний дозор', description: 'Посетить 180 разных чанков суммарно участниками клана.' },

  { id: 'W-BUILD-01', category: 'BUILDING', metric: 'blocks_placed', targetKey: 'any_buildable', baseTarget20: 1600, title: 'Стены клана', description: 'Успешно разместить 1 600 блоков.' },
  { id: 'W-BUILD-02', category: 'BUILDING', metric: 'blocks_placed', targetKey: 'wood_family', baseTarget20: 1000, title: 'Деревянный аванпост', description: 'Успешно разместить 1 000 деревянных блоков.' },
  { id: 'W-BUILD-03', category: 'BUILDING', metric: 'blocks_placed', targetKey: 'stone_family', baseTarget20: 1400, title: 'Каменная цитадель', description: 'Успешно разместить 1 400 каменных блоков.' },
  { id: 'W-BUILD-04', category: 'BUILDING', metric: 'blocks_placed', targetKey: 'mixed_building_materials', baseTarget20: 2400, title: 'Большая стройка', description: 'Успешно разместить 2 400 блоков как минимум из 3 разных строительных групп.' },

  { id: 'W-TRADE-01', category: 'TRADE_ECONOMY', metric: 'completed_auction_transactions', targetKey: 'any', baseTarget20: 25, title: 'Рынок клана', description: 'Завершить 25 успешных аукционных транзакций.' },
  { id: 'W-TRADE-02', category: 'TRADE_ECONOMY', metric: 'successful_auction_sales', targetKey: 'seller', baseTarget20: 20, title: 'Торговая лавка', description: 'Завершить 20 успешных продаж лотов участников.' },
  { id: 'W-TRADE-03', category: 'TRADE_ECONOMY', metric: 'successful_auction_purchases', targetKey: 'buyer', baseTarget20: 20, title: 'Закупка ресурсов', description: 'Завершить 20 успешных покупок на аукционе.' },
  { id: 'W-TRADE-04', category: 'TRADE_ECONOMY', metric: 'completed_player_trades', targetKey: 'any', baseTarget20: 20, title: 'Союз торговцев', description: 'Завершить 20 сделок через обмен игроков.' },
  { id: 'W-TRADE-05', category: 'TRADE_ECONOMY', metric: 'auction_currency_volume', targetKey: 'any', baseTarget20: 100000, title: 'Большой оборот', description: 'Провести успешные аукционные сделки на сумму 100 000 монет суммарно.' },
];

const dailyById = new Map(CLAN_DAILY_QUESTS.map((quest) => [quest.id, quest]));
const weeklyById = new Map(CLAN_WEEKLY_QUESTS.map((quest) => [quest.id, quest]));

export function clanDailyQuestById(id: string): ClanDailyQuestDef | undefined {
  return dailyById.get(id);
}

export function clanWeeklyQuestById(id: string): ClanWeeklyQuestDef | undefined {
  return weeklyById.get(id);
}

export function clanDailyQuestsByDifficulty(difficulty: ClanQuestDifficulty): readonly ClanDailyQuestDef[] {
  return CLAN_DAILY_QUESTS.filter((quest) => quest.difficulty === difficulty);
}

export function clanWeeklySlotXp(slot: number): number {
  return CLAN_WEEKLY_SLOT_XP[slot] ?? 0;
}

export const CLAN_AVAILABLE_BIOME_COUNT = 6;
