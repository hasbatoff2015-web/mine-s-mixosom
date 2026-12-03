/**
 * @vitest-environment happy-dom
 *
 * The enchanting window is patched in place. Replacing only the craft-0 slot
 * used to leave the offers, preview, price, and button on the empty-slot render.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Inventory, createItemStack } from '../src/inventory';
import { ItemId } from '../src/items';
import { GameUI } from '../src/ui/GameUI';
import { patchContainerDynamic } from '../src/ui/inventoryLayout';
import type { ClientInventoryActionMessage } from '../shared/protocol';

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
    expect(root.querySelector('.mc-enchant-preview .enchant-glint')).toBeTruthy();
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
});
