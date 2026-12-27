/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Inventory, createItemStack } from '../src/inventory';
import { ItemId, getItemDefinition } from '../src/items';
import {
  RU_ITEM_DESCRIPTIONS,
  RU_ITEM_SPECIAL_HINTS,
  itemDescriptionFor,
  itemSpecialHintFor,
} from '../src/i18n';
import { GameUI } from '../src/ui/GameUI';
import { AUCTION_CLAIM_HINT, auctionSlotHint } from '../src/ui/auctionGui';
import {
  copyItemHoverAttributes,
  fillItemTooltipNode,
  itemHoverAttributeString,
  joinTooltipHints,
} from '../src/ui/itemTooltip';
import type { ServerAuctionMessage } from '../shared/protocol';

const STYLE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/style.css'), 'utf8');
const TOKENS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/uiTokens.css'), 'utf8');

const EXPECTED_DESCRIPTIONS = Object.freeze({
  tnt: 'Радиус взрыва — 4 блока. Не разрушает обсидиан, блок-приваты и обычные приваты /claim.',
  tnt_powerful: 'Радиус взрыва — 6 блоков. Разрушает блок-приваты, но не обсидиан и обычные приваты /claim.',
  tnt_destructive: 'Радиус взрыва — 4 блока. Разрушает обсидиан и блок-приваты, но не обычные приваты /claim.',
  wh_arrow: 'При успешном попадании по игроку помечает его для вас на 10 секунд: вокруг цели появляется контур.',
  fire_arrow: 'Поджигает попавшую под выстрел живую цель на 5 секунд. Активирует TNT любого типа, но не поджигает обычные блоки.',
  totem_of_undying: 'Спасает от смертельной атаки, оставляя 1 HP. Должен находиться во второй руке; после срабатывания расходуется.',
  portal_chest: 'Личное хранилище на 27 слотов. Любой ваш портальный сундук открывает одно хранилище: оно сохраняется после выхода из игры и недоступно другим игрокам.',
  milk_bucket: 'Снимает все действующие эффекты персонажа. После использования остаётся пустое ведро.',
  enchantment_shard: 'Нужен для создания стола зачарования и оплаты зачарований.',
  enchantment_flower: 'Расходуется при выборе зачарования. Можно найти зрелым в Пекле или выращивать на пепельном песке.',
} as const);

const sessions: GameUI[] = [];

afterEach(() => {
  for (const ui of sessions.splice(0)) {
    ui.closeInventory(false);
    ui.closeAuction();
  }
  document.body.replaceChildren();
});

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  })[character]!);
}

function mountStyle(): void {
  const style = document.createElement('style');
  style.textContent = `${TOKENS}\n${STYLE}`;
  document.head.append(style);
}

function openInventory(inventory: Inventory): { root: HTMLElement; ui: GameUI } {
  const root = document.createElement('div');
  document.body.append(root);
  const ui = new GameUI(root);
  sessions.push(ui);
  ui.openInventory({
    kind: 'inventory',
    mode: 'survival',
    inventory,
    onClose() {},
    onDrop() {},
    onChanged() {},
  });
  return { root, ui };
}

describe('item descriptions', () => {
  it('registers the ten functional descriptions on stable item IDs', () => {
    for (const [id, text] of Object.entries(EXPECTED_DESCRIPTIONS)) {
      expect(RU_ITEM_DESCRIPTIONS[id], id).toBe(text);
      expect(itemDescriptionFor(id), id).toBe(text);
      expect(getItemDefinition(id).description, id).toBe(text);
      expect(getItemDefinition(id).specialHint, id).toBeUndefined();
    }
  });

  it('copies descriptions onto block, resource, and food definitions', () => {
    expect(getItemDefinition('tnt').kind).toBe('block');
    expect(getItemDefinition('tnt').description).toBe(EXPECTED_DESCRIPTIONS.tnt);
    expect(getItemDefinition('portal_chest').kind).toBe('block');
    expect(getItemDefinition('portal_chest').description).toBe(EXPECTED_DESCRIPTIONS.portal_chest);
    expect(getItemDefinition(ItemId.WHArrow).kind).toBe('resource');
    expect(getItemDefinition(ItemId.WHArrow).description).toBe(EXPECTED_DESCRIPTIONS.wh_arrow);
    expect(getItemDefinition(ItemId.EnchantmentShard).kind).toBe('resource');
    expect(getItemDefinition(ItemId.MilkBucket).kind).toBe('food');
    expect(getItemDefinition(ItemId.MilkBucket).description).toBe(EXPECTED_DESCRIPTIONS.milk_bucket);
    expect(getItemDefinition(ItemId.PotionRepair).description).toBe(
      'Восстанавливает 50% максимальной прочности всех повреждённых предметов',
    );
  });

  it('keeps unique items on yellow special hints instead of descriptions', () => {
    expect(RU_ITEM_SPECIAL_HINTS.god_sword).toBe('Смертельный удар. Спасает только тотем Пекла. Одноразовый.');
    expect(getItemDefinition(ItemId.GodSword).specialHint).toBe(itemSpecialHintFor(ItemId.GodSword));
    expect(getItemDefinition(ItemId.GodSword).description).toBeUndefined();
    expect(getItemDefinition(ItemId.AnnouncementBoard).specialHint).toBe('Только для оператора сервера');
    expect(getItemDefinition(ItemId.AnnouncementBoard).description).toBeUndefined();
    expect(getItemDefinition(ItemId.Painting18LynxRabbit).specialHint).toBe('коллекционный предмет');
    expect(getItemDefinition(ItemId.Painting18LynxRabbit).description).toBeUndefined();
  });

  it('leaves items without a description showing only the name', () => {
    const stone = getItemDefinition('stone');
    expect(stone.description).toBeUndefined();
    expect(stone.specialHint).toBeUndefined();
    const markup = itemHoverAttributeString({
      name: stone.name,
      itemId: stone.id,
      escapeHtml,
    });
    expect(markup).toContain(`data-item-tooltip="${stone.name}"`);
    expect(markup).not.toContain('data-item-tooltip-description');
    expect(markup).not.toContain('data-item-tooltip-hint');
    const node = document.createElement('div');
    fillItemTooltipNode(node, stone.name);
    expect(node.textContent).toBe(stone.name);
    expect(node.querySelector('.mc-item-tooltip-description')).toBeNull();
    expect(node.querySelector('.mc-item-tooltip-hint')).toBeNull();
  });

  it('renders ordinary descriptions in the neutral secondary color', () => {
    mountStyle();
    expect(STYLE).toMatch(/\.mc-item-tooltip-description\s*\{[^}]*color:\s*var\(--mc-text-secondary\)/);
    expect(STYLE).toMatch(/\.mc-item-tooltip-description\s*\{[^}]*font-size:\s*13px/);
    expect(TOKENS).toMatch(/--mc-text-secondary:\s*#d0d4dc/);
    const node = document.createElement('div');
    document.body.append(node);
    fillItemTooltipNode(node, 'Динамит', '', undefined, EXPECTED_DESCRIPTIONS.tnt);
    const description = node.querySelector<HTMLElement>('.mc-item-tooltip-description')!;
    expect(description.textContent).toBe(EXPECTED_DESCRIPTIONS.tnt);
    expect(getComputedStyle(description).color.replace(/\s/g, '').toLowerCase()).toMatch(/#d0d4dc|rgb\(208,212,220\)/);
  });

  it('keeps special hints yellow and separate from descriptions', () => {
    mountStyle();
    expect(STYLE).toMatch(/\.mc-item-tooltip-hint\s*\{[^}]*color:\s*#ffff55/);
    const node = document.createElement('div');
    document.body.append(node);
    fillItemTooltipNode(
      node,
      'Меч последнего удара',
      'Смертельный удар. Спасает только тотем Пекла. Одноразовый.',
    );
    const hint = node.querySelector<HTMLElement>('.mc-item-tooltip-hint')!;
    expect(hint.textContent).toBe('Смертельный удар. Спасает только тотем Пекла. Одноразовый.');
    expect(getComputedStyle(hint).color.replace(/\s/g, '').toLowerCase()).toMatch(/#ffff55|rgb\(255,255,85\)/);
    expect(node.querySelector('.mc-item-tooltip-description')).toBeNull();
  });

  it('shows a description and a special hint together', () => {
    const markup = itemHoverAttributeString({
      name: 'Зелье починки',
      itemId: ItemId.PotionRepair,
      escapeHtml,
      description: getItemDefinition(ItemId.PotionRepair).description,
      hint: 'Острота',
    });
    expect(markup).toContain('data-item-tooltip-description=');
    expect(markup).toContain('data-item-tooltip-hint="Острота"');
    const node = document.createElement('div');
    fillItemTooltipNode(
      node,
      'Зелье починки',
      'Острота',
      undefined,
      getItemDefinition(ItemId.PotionRepair).description,
    );
    expect(node.querySelector('.mc-item-tooltip-body')?.textContent).toBe('Зелье починки');
    expect(node.querySelector('.mc-item-tooltip-description')?.textContent).toBe(
      getItemDefinition(ItemId.PotionRepair).description,
    );
    expect(node.querySelector('.mc-item-tooltip-hint')?.textContent).toBe('Острота');
  });

  it('shows an enchanted item description together with the enchantment name', () => {
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack(ItemId.IronSword, 1, { metadata: { enchantment: 'sharpness' } }));
    inventory.setSlot(1, createItemStack(ItemId.PotionRepair));
    inventory.setSlot(2, createItemStack('tnt', 4));
    const { root } = openInventory(inventory);
    const enchanted = root.querySelector<HTMLElement>('[data-slot="inventory-0"]')!;
    const potion = root.querySelector<HTMLElement>('[data-slot="inventory-1"]')!;
    const tnt = root.querySelector<HTMLElement>('[data-slot="inventory-2"]')!;
    expect(enchanted.dataset.itemTooltip).toBe(getItemDefinition(ItemId.IronSword).name);
    expect(enchanted.dataset.itemTooltipHint).toBe('Острота');
    expect(potion.dataset.itemTooltipDescription).toBe(getItemDefinition(ItemId.PotionRepair).description);
    expect(potion.dataset.itemTooltipHint).toBeUndefined();
    expect(tnt.dataset.itemTooltipDescription).toBe(EXPECTED_DESCRIPTIONS.tnt);

    const markup = itemHoverAttributeString({
      name: getItemDefinition(ItemId.PotionRepair).name,
      itemId: ItemId.PotionRepair,
      escapeHtml,
      description: getItemDefinition(ItemId.PotionRepair).description,
      hint: joinTooltipHints('Острота'),
    });
    expect(markup).toContain(`data-item-tooltip-description="${getItemDefinition(ItemId.PotionRepair).description}"`);
    expect(markup).toContain('data-item-tooltip-hint="Острота"');
    const uiSource = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/ui/GameUI.ts'), 'utf8');
    expect(uiSource).toContain('description: definition.description');
    expect(uiSource).toContain('joinTooltipHints(hint, definition.specialHint)');
  });

  it('keeps auction descriptions beside yellow service marks', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    sessions.push(ui);
    const tnt = getItemDefinition('tnt');
    const painting = getItemDefinition(ItemId.Painting18LynxRabbit);
    const browse = (listings: ServerAuctionMessage['listings']): ServerAuctionMessage => ({
      type: 'auction',
      screen: 'browse',
      title: 'Аукцион',
      search: '',
      page: 1,
      totalPages: 1,
      totalCount: listings.length,
      listings,
    });
    ui.openAuction(browse([
      {
        listingId: 'lot-tnt',
        sellerName: 'Боб',
        sellerPlayerId: 'bob',
        price: 10,
        createdAt: 1,
        expiresAt: 2,
        remainingMs: 1,
        status: 'CANCELLED',
        item: { itemId: 'tnt', count: 1 },
        itemName: tnt.name,
        tooltip: `${tnt.name}\nЦена: 10 Мегакоинов\nПродавец: Боб`,
      },
      {
        listingId: 'lot-own',
        sellerName: 'Я',
        sellerPlayerId: 'me',
        price: 20,
        createdAt: 1,
        expiresAt: 2,
        remainingMs: 1,
        status: 'ACTIVE',
        own: true,
        item: { itemId: ItemId.Painting18LynxRabbit, count: 1 },
        itemName: painting.name,
        tooltip: `${painting.name}\nЦена: 20 Мегакоинов\nПродавец: Я`,
      },
    ]), { send() {}, close() {} });

    const claim = root.querySelector<HTMLElement>('[data-ah-listing="lot-tnt"] .mc-slot')!;
    expect(claim.dataset.itemTooltipDescription).toBe(tnt.description);
    expect(claim.dataset.itemTooltipHint).toBe(AUCTION_CLAIM_HINT);
    expect(claim.dataset.itemTooltip).toContain('Цена: 10 Мегакоинов');
    expect(auctionSlotHint('CANCELLED')).toBe(AUCTION_CLAIM_HINT);

    const own = root.querySelector<HTMLElement>('[data-ah-listing="lot-own"] .mc-slot')!;
    expect(own.dataset.itemTooltipHint).toBe(joinTooltipHints('Ваш лот', painting.specialHint));
    expect(own.dataset.itemTooltipDescription).toBeUndefined();
  });

  it('copies and clears the new tooltip attributes when a slot is patched', () => {
    const current = document.createElement('button');
    current.dataset.itemTooltip = 'Камень';
    current.dataset.itemTooltipDescription = 'Старое описание';
    current.dataset.itemTooltipHint = 'Старая отметка';
    const incoming = document.createElement('button');
    incoming.dataset.itemTooltip = 'Динамит';
    incoming.dataset.itemId = 'tnt';
    incoming.dataset.itemTooltipDescription = EXPECTED_DESCRIPTIONS.tnt;
    incoming.setAttribute('aria-label', `Динамит. ${EXPECTED_DESCRIPTIONS.tnt}`);
    copyItemHoverAttributes(current, incoming);
    expect(current.dataset.itemTooltip).toBe('Динамит');
    expect(current.dataset.itemTooltipDescription).toBe(EXPECTED_DESCRIPTIONS.tnt);
    expect(current.dataset.itemTooltipHint).toBeUndefined();

    const plain = document.createElement('button');
    plain.dataset.itemTooltip = 'Камень';
    copyItemHoverAttributes(current, plain);
    expect(current.dataset.itemTooltipDescription).toBeUndefined();
    expect(current.dataset.itemTooltipHint).toBeUndefined();
  });

  it('escapes description and hint text in HTML attributes', () => {
    const markup = itemHoverAttributeString({
      name: 'Имя <script>',
      itemId: 'tnt',
      escapeHtml,
      description: 'Текст & "кавычки"',
      hint: "Метка 'опасность'",
    });
    expect(markup).toContain('data-item-tooltip="Имя &lt;script&gt;"');
    expect(markup).toContain('data-item-tooltip-description="Текст &amp; &quot;кавычки&quot;"');
    expect(markup).toContain('data-item-tooltip-hint="Метка &#39;опасность&#39;"');
    expect(markup).not.toContain('<script>');
    const node = document.createElement('div');
    fillItemTooltipNode(node, 'Имя <script>', "Метка 'опасность'", undefined, 'Текст & "кавычки"');
    expect(node.querySelector('.mc-item-tooltip-description')?.textContent).toBe('Текст & "кавычки"');
    expect(node.innerHTML).not.toContain('<script>');
  });
});
