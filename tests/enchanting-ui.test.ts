/**
 * @vitest-environment happy-dom
 *
 * The enchanting window is patched in place. Replacing only the craft-0 slot
 * used to leave the offers, preview, price, and button on the empty-slot render.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Inventory, createItemStack } from '../src/inventory';
import { ItemId, getItemDefinition } from '../src/items';
import { GameUI, type HudState } from '../src/ui/GameUI';
import { patchContainerDynamic } from '../src/ui/inventoryLayout';
import type { ClientInventoryActionMessage } from '../shared/protocol';

const STYLE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/style.css'), 'utf8');
const sessions: GameUI[] = [];

afterEach(() => {
  for (const ui of sessions.splice(0)) ui.closeInventory(false);
  document.body.replaceChildren();
});

function fire(element: Element): void {
  element.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: 12,
    clientY: 12,
  }));
}

function openTable(inventory = new Inventory(), sent?: ClientInventoryActionMessage[]) {
  const root = document.createElement('div');
  document.body.append(root);
  const ui = new GameUI(root);
  sessions.push(ui);
  ui.openInventory({
    kind: 'enchanting-table',
    mode: 'survival',
    inventory,
    onClose() {},
    onDrop() {},
    onChanged() {},
    ...(sent ? { submitAction: (message) => sent.push(message) } : {}),
  });
  return { root, ui, inventory };
}

function offerNames(root: ParentNode): string[] {
  return [...root.querySelectorAll('.mc-enchant-offer strong')].map((node) => node.textContent ?? '');
}

describe('enchanting table dynamic body', () => {
  it('replaces the whole enchanting body when the input slot key stays craft-0', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="mc-panel" data-container-kind="enchanting-table">
        <div data-container-body>
          <button class="mc-slot" data-slot="craft-0" data-sig="empty"></button>
          <p data-keep="crafting-only">старое тело</p>
        </div>
        <div data-player-inventory><button data-slot="inventory-0" data-sig="a"></button></div>
      </div>
      <div id="cursor-stack"></div>`;
    document.body.append(root);
    const nextBody = `
      <button class="mc-slot" data-slot="craft-0" data-sig="sword"></button>
      <button class="mc-enchant-offer" data-enchant-offer="0"><strong>Прочность</strong></button>
      <button class="mc-enchant-offer" data-enchant-offer="1"><strong>Острота</strong></button>
      <button class="mc-enchant-offer" data-enchant-offer="2"><strong>Заговор огня</strong></button>`;
    expect(patchContainerDynamic(root, {
      body: nextBody,
      player: '<button data-slot="inventory-0" data-sig="a"></button>',
      cursor: '',
    })).toBe(true);
    expect(offerNames(root)).toEqual(['Прочность', 'Острота', 'Заговор огня']);
    expect(root.querySelector('[data-keep]')).toBeNull();
    expect(root.querySelector<HTMLElement>('[data-slot="craft-0"]')?.dataset.sig).toBe('sword');
  });

  it('still patches ordinary containers by slot instead of discarding the rest of the body', () => {
    for (const kind of ['inventory', 'crafting-table', 'chest', 'furnace', 'portal-chest']) {
      const root = document.createElement('div');
      root.innerHTML = `
        <div class="mc-panel" data-container-kind="${kind}">
          <div data-container-body>
            <button data-slot="craft-0" data-sig="empty"></button>
            <p data-keep="yes">${kind}</p>
          </div>
          <div data-player-inventory></div>
        </div>
        <div id="cursor-stack"></div>`;
      document.body.append(root);
      patchContainerDynamic(root, {
        body: '<button data-slot="craft-0" data-sig="log"></button><p data-keep="no">замена</p>',
        player: '',
        cursor: '',
      });
      expect(root.querySelector('[data-keep]')?.textContent, kind).toBe(kind);
      expect(root.querySelector<HTMLElement>('[data-slot="craft-0"]')?.dataset.sig, kind).toBe('log');
    }
  });

  it('shows three offers, the preview, and the button after the input slot is filled', () => {
    const inventory = new Inventory();
    inventory.add(createItemStack(ItemId.EnchantmentShard, 5));
    inventory.add(createItemStack(ItemId.EnchantmentFlower, 3));
    const sent: ClientInventoryActionMessage[] = [];
    const { root, ui } = openTable(inventory, sent);

    expect(offerNames(root)).toEqual([]);
    expect(root.querySelector('.mc-enchant-preview')).toBeNull();
    expect(root.querySelector('[data-slot="craft-0"] img')).toBeNull();

    ui.applyAuthoritativeCursor(null, [createItemStack(ItemId.IronSword)]);

    expect(root.querySelector('[data-slot="craft-0"] img')).toBeTruthy();
    expect(offerNames(root)).toEqual(['Прочность', 'Острота', 'Заговор огня']);
    expect(root.querySelector('.mc-enchant-preview img')).toBeTruthy();
    expect(root.querySelector('.mc-enchant-cost')?.textContent).toContain('Выберите зачарование');
    expect(root.querySelector<HTMLButtonElement>('[data-enchant-confirm]')?.disabled).toBe(true);

    fire(root.querySelector('[data-enchant-offer="0"]')!);
    expect(root.querySelector('[data-enchant-offer="0"]')?.classList.contains('selected')).toBe(true);
    expect(root.querySelector('.mc-enchant-cost')?.textContent).toContain('5');
    expect(root.querySelector('.mc-enchant-cost')?.textContent).toContain('3');
    const previewGlint = root.querySelector<HTMLElement>('.mc-enchant-preview .enchant-glint');
    const previewIcon = root.querySelector<HTMLImageElement>('.mc-enchant-preview img');
    expect(previewGlint).toBeTruthy();
    expect(previewIcon?.nextElementSibling).toBe(previewGlint);
    expect(previewGlint?.style.getPropertyValue('--enchant-mask')).toContain(previewIcon?.getAttribute('src') ?? 'missing');
    expect(previewGlint?.querySelector('.count, .durability')).toBeNull();
    const confirm = root.querySelector<HTMLButtonElement>('[data-enchant-confirm]');
    expect(confirm?.disabled).toBe(false);
    fire(confirm!);
    expect(sent.at(-1)).toMatchObject({ action: 'enchant', enchantment: 'durability' });
  });

  it('keeps offers visible when resources are short and resets the choice for a new item', () => {
    const inventory = new Inventory();
    inventory.add(createItemStack(ItemId.EnchantmentShard, 1));
    const { root, ui } = openTable(inventory);
    ui.applyAuthoritativeCursor(null, [createItemStack(ItemId.DiamondSword)]);
    fire(root.querySelector('[data-enchant-offer="1"]')!);
    expect(offerNames(root)).toEqual(['Прочность', 'Острота', 'Заговор огня']);
    expect(root.querySelector('[data-enchant-offer="1"]')?.classList.contains('selected')).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-enchant-confirm]')?.disabled).toBe(true);

    ui.applyAuthoritativeCursor(null, [createItemStack(ItemId.IronPickaxe)]);
    expect(offerNames(root)).toEqual(['Прочность', 'Магнетизм', 'Эффективность']);
    expect(root.querySelector('.mc-enchant-offer.selected')).toBeNull();
    expect(root.querySelector('.mc-enchant-cost')?.textContent).toContain('Выберите зачарование');

    ui.applyAuthoritativeCursor(null, [null]);
    expect(offerNames(root)).toEqual([]);
    expect(root.querySelector('[data-slot="craft-0"] img')).toBeNull();

    ui.applyAuthoritativeCursor(null, [createItemStack(ItemId.DiamondChestplate)]);
    expect(offerNames(root)).toEqual(['Прочность', 'Защита', 'Огнеупорность']);

    ui.applyAuthoritativeCursor(null, [createItemStack(ItemId.IronSword, 1, {
      metadata: { enchantment: 'sharpness' },
    })]);
    expect(root.querySelector('.mc-enchant-cost')?.textContent).toContain('Этот предмет уже зачарован');
    expect(root.querySelector<HTMLButtonElement>('[data-enchant-confirm]')?.disabled).toBe(true);
    expect(root.querySelector('[data-slot="craft-0"]')?.classList.contains('enchanted')).toBe(true);
  });

  it('masks the hotbar and inventory icon without covering the count or durability', () => {
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack(ItemId.IronSword, 1, {
      durability: 40,
      metadata: { enchantment: 'sharpness' },
    }));
    inventory.setSlot(1, createItemStack(ItemId.Stick, 8));
    const { root, ui } = openTable(inventory);
    ui.updateHud({ inventory, selectedSlot: 0, health: 20, hunger: 20, miningProgress: 0 } satisfies HudState);

    const hotbar = root.querySelector<HTMLElement>('[data-slot="hotbar-0"]');
    const icon = hotbar?.querySelector('img');
    const glint = hotbar?.querySelector<HTMLElement>('.enchant-glint');
    expect(icon?.nextElementSibling).toBe(glint);
    expect(glint?.style.getPropertyValue('--enchant-mask')).toContain(icon?.getAttribute('src') ?? 'missing');
    expect(glint?.querySelector('.count, .durability, img')).toBeNull();
    expect(glint?.nextElementSibling?.classList.contains('durability')).toBe(true);
    expect(hotbar?.querySelector('.durability')).toBeTruthy();
    expect(root.querySelector('[data-slot="hotbar-1"] .enchant-glint')).toBeNull();
    expect(root.querySelector('[data-slot="hotbar-1"] .count')?.textContent).toBe('8');

    const stored = root.querySelector<HTMLElement>('[data-slot="inventory-0"]');
    expect(stored?.querySelector('.enchant-glint')?.getAttribute('style')).toContain('mask');
    expect(stored?.querySelector('.enchant-glint')?.nextElementSibling?.classList.contains('durability')).toBe(true);
    expect(stored?.querySelector('.durability')).toBeTruthy();
    expect(root.querySelector('[data-slot="inventory-1"] .enchant-glint')).toBeNull();
  });

  it('puts the enchanted sword, tool, and armor in the right result slot', () => {
    for (const itemId of [ItemId.IronSword, ItemId.IronPickaxe, ItemId.DiamondChestplate]) {
      const inventory = new Inventory();
      inventory.add(createItemStack(ItemId.EnchantmentShard, 5));
      inventory.add(createItemStack(ItemId.EnchantmentFlower, 3));
      const { root, ui } = openTable(inventory);
      ui.applyAuthoritativeCursor(null, [createItemStack(itemId), null]);
      expect(root.querySelector('.mc-enchant-preview'), itemId).toBeTruthy();
      expect(root.querySelector('[data-slot="result"]'), itemId).toBeNull();
      fire(root.querySelector('[data-enchant-offer="0"]')!);
      fire(root.querySelector('[data-enchant-confirm]')!);
      expect(root.querySelector('[data-slot="craft-0"] img'), itemId).toBeNull();
      expect(root.querySelector('.mc-enchant-preview'), itemId).toBeNull();
      const result = root.querySelector<HTMLElement>('[data-slot="result"]');
      expect(result?.classList.contains('enchanted'), itemId).toBe(true);
      expect(root.querySelector('.mc-enchant-cost')?.textContent).toContain('Заберите предмет справа');
      expect(root.querySelector<HTMLButtonElement>('[data-enchant-confirm]')?.disabled, itemId).toBe(true);
      const fromPoint = document.elementFromPoint.bind(document);
      document.elementFromPoint = () => result;
      document.elementsFromPoint = () => [result!];
      try {
        result!.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 3, pointerType: 'mouse', button: 0, clientX: 16, clientY: 16,
        }));
        result!.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, pointerId: 3, pointerType: 'mouse', button: 0, clientX: 16, clientY: 16,
        }));
      } finally {
        document.elementFromPoint = fromPoint;
      }
      expect(root.querySelector('[data-slot="result"]'), itemId).toBeNull();
      expect(root.querySelector('#cursor-stack img'), itemId).toBeTruthy();
    }
  });

  it('makes the enchanting result slot the same 40px square as the input', () => {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    const inventory = new Inventory();
    inventory.add(createItemStack(ItemId.EnchantmentShard, 5));
    inventory.add(createItemStack(ItemId.EnchantmentFlower, 3));
    const { root, ui } = openTable(inventory);
    ui.applyAuthoritativeCursor(null, [createItemStack(ItemId.IronSword), null]);
    fire(root.querySelector('[data-enchant-offer="0"]')!);
    fire(root.querySelector('[data-enchant-confirm]')!);
    const input = root.querySelector<HTMLElement>('.mc-enchant-input .mc-slot')!;
    const output = root.querySelector<HTMLElement>('.mc-enchant-output [data-slot="result"]')!;
    expect(output.dataset.slot).toBe('result');
    const inputStyle = getComputedStyle(input);
    const outputStyle = getComputedStyle(output);
    expect(outputStyle.width).toBe(inputStyle.width);
    expect(outputStyle.height).toBe(inputStyle.height);
    expect(outputStyle.width).toContain('40px');
    expect(outputStyle.maxWidth).toBe('none');
    const outputIcon = getComputedStyle(output.querySelector('img')!);
    const outputGlint = getComputedStyle(output.querySelector('.enchant-glint')!);
    expect(outputIcon.width).toContain('28px');
    expect(outputGlint.width).toBe(outputIcon.width);
    expect(outputGlint.height).toBe(outputIcon.height);
    const crafting = document.createElement('div');
    crafting.className = 'mc-panel';
    crafting.dataset.containerKind = 'crafting-table';
    crafting.innerHTML = '<button class="slot mc-slot" data-slot="result"></button>';
    document.body.append(crafting);
    expect(getComputedStyle(crafting.querySelector('.mc-slot')!).width).toContain('24px');
  });
});

describe('enchanted icon glint and tooltip', () => {
  const iconPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  function hud(inventory: Inventory, selectedSlot = 0): HudState {
    return { inventory, selectedSlot, health: 20, hunger: 20, miningProgress: 0 };
  }

  function mountStyle(): void {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
  }

  it('shows a masked glint above the icon and below the count and durability', () => {
    mountStyle();
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack(ItemId.TitaniumShovel, 1, {
      durability: 40,
      metadata: { enchantment: 'durability' },
    }));
    inventory.setSlot(1, createItemStack(ItemId.Stick, 8));
    inventory.setSlot({ section: 'offhand' }, createItemStack(ItemId.IronPickaxe, 1, {
      metadata: { enchantment: 'efficiency' },
    }));
    inventory.setSlot({ section: 'armor', slot: 'legs' }, createItemStack(ItemId.LeatherLeggings, 1, {
      durability: 20,
      metadata: { enchantment: 'protection' },
    }));
    const { root, ui } = openTable(inventory);
    const hotbar = root.querySelector('#hotbar');
    ui.updateHud(hud(inventory));
    expect(root.querySelector('#hotbar')).toBe(hotbar);

    const slot = root.querySelector<HTMLElement>('[data-slot="hotbar-0"]')!;
    const icon = slot.querySelector('img')!;
    const glint = slot.querySelector<HTMLElement>('.enchant-glint')!;
    const bar = slot.querySelector<HTMLElement>('.durability')!;
    expect(icon.nextElementSibling).toBe(glint);
    expect(glint.nextElementSibling).toBe(bar);
    expect(glint.style.getPropertyValue('--enchant-mask')).toContain(icon.getAttribute('src') ?? 'missing');
    expect(glint.style.maskImage).toContain(icon.getAttribute('src') ?? 'missing');
    expect(getComputedStyle(slot).overflow).not.toBe('hidden');
    expect(getComputedStyle(glint).zIndex).toBe('1');
    expect(Number(getComputedStyle(bar).zIndex)).toBeGreaterThan(1);
    const plain = root.querySelector<HTMLElement>('[data-slot="hotbar-1"]')!;
    expect(plain.querySelector('.enchant-glint')).toBeNull();
    expect(Number(getComputedStyle(plain.querySelector('.count')!).zIndex)).toBeGreaterThan(1);
    expect(root.querySelector('[data-slot="offhand-hud"] .enchant-glint')).toBeTruthy();

    inventory.setSlot(0, null);
    inventory.setSlot(2, createItemStack(ItemId.TitaniumShovel, 1, {
      durability: 40,
      metadata: { enchantment: 'durability' },
    }));
    ui.updateHud(hud(inventory));
    ui.applyAuthoritativeCursor(null);
    expect(root.querySelector('#hotbar')).toBe(hotbar);
    expect(root.querySelector('[data-slot="hotbar-0"] .enchant-glint')).toBeNull();
    expect(root.querySelector('[data-slot="hotbar-2"] .enchant-glint')).toBeTruthy();
    expect(root.querySelector('[data-slot="inventory-0"] .enchant-glint')).toBeNull();
    expect(root.querySelector('[data-slot="inventory-2"] .enchant-glint')).toBeTruthy();
  });

  it('loads a data-url mask that is the same image as the slot icon', async () => {
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack(ItemId.IronSword, 1, { metadata: { enchantment: 'sharpness' } }));
    const { root, ui } = openTable(inventory);
    ui.setItemIconResolver(() => iconPng);
    ui.updateHud(hud(inventory));
    const glint = root.querySelector<HTMLElement>('[data-slot="hotbar-0"] .enchant-glint')!;
    const icon = root.querySelector<HTMLImageElement>('[data-slot="hotbar-0"] img')!;
    expect(icon.getAttribute('src')).toBe(iconPng);
    expect(glint.style.maskImage.replace(/["']/g, '')).toContain(iconPng);
    const loaded = await new Promise<boolean>((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image.naturalWidth > 0);
      image.onerror = () => resolve(false);
      image.src = icon.getAttribute('src') ?? '';
    });
    expect(loaded).toBe(true);
  });

  it('puts the enchantment on a second yellow line and leaves other hints alone', () => {
    mountStyle();
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack(ItemId.IronSword));
    inventory.setSlot(1, createItemStack(ItemId.IronSword, 1, { metadata: { enchantment: 'sharpness' } }));
    inventory.setSlot(2, createItemStack(ItemId.Painting01VillagerHmm));
    const { root, ui } = openTable(inventory);
    ui.updateHud(hud(inventory));
    const plain = root.querySelector<HTMLElement>('[data-slot="inventory-0"]')!;
    const enchanted = root.querySelector<HTMLElement>('[data-slot="inventory-1"]')!;
    const painting = root.querySelector<HTMLElement>('[data-slot="inventory-2"]')!;
    const swordName = getItemDefinition(ItemId.IronSword).name;
    expect(plain.dataset.itemTooltip).toBe(swordName);
    expect(plain.dataset.itemTooltip ?? '').not.toContain('—');
    expect(enchanted.dataset.itemTooltip).toBe(swordName);
    expect(enchanted.dataset.itemTooltipHint).toBe('Острота');
    expect(enchanted.dataset.itemTooltipHint?.[0]).toBe(enchanted.dataset.itemTooltipHint?.[0]?.toLocaleUpperCase('ru-RU'));
    expect(`${enchanted.dataset.itemTooltip} ${enchanted.dataset.itemTooltipHint}`).not.toContain('—');
    expect(painting.dataset.itemTooltipHint).toBe('коллекционный предмет');
    expect(painting.dataset.itemTooltip).not.toContain('—');

    enchanted.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerType: 'mouse', clientX: 30, clientY: 40,
    }));
    const hint = root.querySelector('.mc-item-tooltip-hint');
    const body = root.querySelector('.mc-item-tooltip-body');
    expect(body?.textContent).toBe(swordName);
    expect(hint?.textContent).toBe('Острота');
    expect(hint?.classList.contains('mc-item-tooltip-hint')).toBe(true);
    expect(getComputedStyle(hint!).color.replace(/\s/g, '').toLowerCase()).toMatch(/#ffff55|rgb\(255,255,85\)/);
    expect(root.querySelector('.mc-item-tooltip')?.textContent).not.toContain('—');

    const preview = root.querySelector('.mc-enchant-preview');
    expect(preview).toBeNull();
  });

  it('keeps glint and the enchantment hint when a player slot is patched in place', () => {
    const inventory = new Inventory();
    inventory.setSlot(0, createItemStack(ItemId.IronSword));
    inventory.setSlot(1, createItemStack(ItemId.Painting01VillagerHmm));
    const { root, ui } = openTable(inventory);
    const slot = root.querySelector<HTMLElement>('[data-slot="inventory-0"]')!;
    const painting = root.querySelector<HTMLElement>('[data-slot="inventory-1"]')!;
    const swordName = getItemDefinition(ItemId.IronSword).name;
    const swordDescription = getItemDefinition(ItemId.IronSword).description;
    expect(slot.dataset.itemTooltip).toBe(swordName);
    expect(slot.dataset.itemTooltipHint).toBe(swordDescription);
    expect(slot.querySelector('.enchant-glint')).toBeNull();
    expect(painting.dataset.itemTooltipHint).toBe('коллекционный предмет');

    inventory.setSlot(0, createItemStack(ItemId.IronSword, 1, { metadata: { enchantment: 'sharpness' } }));
    ui.refreshOpenInventory();
    expect(root.querySelector('[data-slot="inventory-0"]')).toBe(slot);
    expect(slot.querySelector('.enchant-glint')).toBeTruthy();
    expect(slot.querySelector('img')?.getAttribute('src')).toBeTruthy();
    expect(slot.querySelector('.enchant-glint')?.getAttribute('style')).toContain(slot.querySelector('img')?.getAttribute('src') ?? 'missing');
    expect(slot.dataset.itemTooltip).toBe(swordName);
    expect(slot.dataset.itemTooltipHint).toBe('Острота');
    expect(slot.dataset.itemTooltip).not.toContain('—');
    expect(painting.dataset.itemTooltipHint).toBe('коллекционный предмет');

    inventory.setSlot(0, createItemStack(ItemId.Stick, 4));
    ui.refreshOpenInventory();
    expect(root.querySelector('[data-slot="inventory-0"]')).toBe(slot);
    expect(slot.querySelector('.enchant-glint')).toBeNull();
    expect(slot.dataset.itemTooltip).toBe(getItemDefinition(ItemId.Stick).name);
    expect(slot.dataset.itemTooltipHint).toBe(getItemDefinition(ItemId.Stick).description);
    expect(slot.dataset.itemTooltipHint).not.toBe('Острота');
    expect(slot.querySelector('.count')?.textContent).toBe('4');
  });

  it('shows the glint in creative, a chest, and on the carried result', () => {
    const stack = createItemStack(ItemId.DiamondChestplate, 1, { metadata: { enchantment: 'protection' } });
    const creativeInventory = new Inventory();
    creativeInventory.setSlot(0, stack);
    creativeInventory.setSlot({ section: 'armor', slot: 'legs' }, createItemStack(ItemId.LeatherLeggings, 1, {
      durability: 20,
      metadata: { enchantment: 'protection' },
    }));
    const creativeRoot = document.createElement('div');
    document.body.append(creativeRoot);
    const creative = new GameUI(creativeRoot);
    sessions.push(creative);
    creative.openInventory({
      kind: 'inventory',
      mode: 'creative',
      inventory: creativeInventory,
      onClose() {},
      onDrop() {},
      onChanged() {},
    });
    expect(creativeRoot.querySelector('[data-player-hotbar] [data-slot="inventory-0"] .enchant-glint')).toBeTruthy();
    const armor = creativeRoot.querySelector<HTMLElement>('[data-slot="armor-legs"]')!;
    expect(armor.querySelector('.enchant-glint')).toBeTruthy();
    expect(armor.querySelector('.durability')).toBeTruthy();
    expect(armor.querySelector('img')?.nextElementSibling?.classList.contains('enchant-glint')).toBe(true);

    const chestInventory = new Inventory();
    const chestRoot = document.createElement('div');
    document.body.append(chestRoot);
    const chest = new GameUI(chestRoot);
    sessions.push(chest);
    chest.openInventory({
      kind: 'chest',
      mode: 'survival',
      inventory: chestInventory,
      chest: { slots: [stack, createItemStack(ItemId.Stick, 4)] },
      onClose() {},
      onDrop() {},
      onChanged() {},
    });
    expect(chestRoot.querySelector('[data-slot="container-0"] .enchant-glint')).toBeTruthy();
    expect(chestRoot.querySelector('[data-slot="container-1"] .enchant-glint')).toBeNull();
    expect(chestRoot.querySelector('[data-slot="container-1"] .count')?.textContent).toBe('4');
  });
});
