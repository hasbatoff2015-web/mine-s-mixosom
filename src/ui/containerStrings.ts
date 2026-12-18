/** In-game container copy. The rest of GameUI is Russian-only; follow that policy. */
export const CONTAINER_STRINGS = Object.freeze({
  chest: 'Сундук',
  portalChest: 'Портальный сундук',
  eventChest: 'Сундук события',
  inventory: 'Инвентарь',
  catalog: 'Каталог',
  crafting: 'Создание',
  furnace: 'Печь',
  enchanting: 'Стол чар',
  enchant: 'ЗАЧАРОВАТЬ',
  enchantTake: 'Заберите предмет справа',
  alreadyEnchanted: 'Этот предмет уже зачарован',
  cannotEnchant: 'Этот предмет нельзя зачаровать',
  close: 'Закрыть',
  closeHotkey: 'E',
  search: 'Поиск...',
  showAll: 'Все',
  showCraftable: 'Можно создать',
  recipeBook: 'Книга рецептов',
  craft: 'Крафт',
  uncraftable: 'Данный предмет невозможно скрафтить.',
  all: 'Все',
  equipment: 'Снаряжение',
  building: 'Строительство',
  food: 'Еда',
  redstone: 'Сигналы',
  misc: 'Разное',
  foodFurnace: 'Еда',
  blocksFurnace: 'Блоки',
});

/** Overflow-contract labels. In-game copy stays Russian via CONTAINER_STRINGS. */
export const RECIPE_CATEGORY_LABELS_EN = Object.freeze({
  all: 'All',
  equipment: 'Equipment',
  building: 'Building',
  food: 'Food',
  redstone: 'Signals',
  misc: 'Miscellaneous',
});

export type ContainerStringKey = keyof typeof CONTAINER_STRINGS;
