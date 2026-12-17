/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ClientAuctionActionMessage, ServerAuctionMessage } from '../shared/protocol';
import { GameUI } from '../src/ui/GameUI';

const sessions: GameUI[] = [];

afterEach(() => {
  for (const ui of sessions) ui.closeAuction();
  sessions.length = 0;
  document.body.innerHTML = '';
});

function browse(patch: Partial<ServerAuctionMessage> = {}): ServerAuctionMessage {
  return {
    type: 'auction',
    screen: 'browse',
    title: 'Аукцион',
    search: '',
    page: 1,
    totalPages: 1,
    totalCount: 0,
    listings: [],
    category: 'all',
    categories: [
      { id: 'all', count: 0 },
      { id: 'blocks', count: 0 },
    ],
    ...patch,
  };
}

const lot = {
  listingId: 'lot-1',
  sellerName: 'Боб',
  sellerPlayerId: 'bob',
  price: 100,
  createdAt: 1,
  expiresAt: 2,
  remainingMs: 1,
  status: 'ACTIVE',
  item: { itemId: 'stone', count: 64 },
  itemName: 'Камень',
  tooltip: 'Камень\n64 шт.\nЗа штуку: 1,56',
};

describe('auction slot market', () => {
  it('keeps the latest category when an older reply arrives', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    sessions.push(ui);
    const sent: ClientAuctionActionMessage[] = [];
    ui.openAuction(browse({ viewSeq: 0 }), {
      send: (message) => sent.push(message),
      close() {},
    });
    root.querySelector<HTMLButtonElement>('[data-ah-category="blocks"]')!.click();
    expect(root.querySelector('[data-ah-category="blocks"]')?.classList.contains('is-on')).toBe(true);
    expect(sent.at(-1)).toMatchObject({ action: 'category', category: 'blocks', viewSeq: 1 });
    ui.applyAuction(browse({
      viewSeq: 0,
      category: 'all',
      totalCount: 1,
      listings: [{ ...lot, listingId: 'stale' }],
    }));
    expect(root.querySelector('[data-ah-listing="stale"]')).toBeNull();
    expect(root.querySelector('[data-ah-category="blocks"]')?.classList.contains('is-on')).toBe(true);
    ui.applyAuction(browse({
      viewSeq: 1,
      category: 'blocks',
      totalCount: 1,
      categories: [{ id: 'all', count: 1 }, { id: 'blocks', count: 1 }],
      listings: [lot],
    }));
    expect(root.querySelector('[data-ah-listing="lot-1"]')).toBeTruthy();
    expect(root.querySelector('.mc-ah-card')).toBeNull();
    expect(root.querySelector('.mc-grid-9')).toBeTruthy();
    expect(root.querySelector('[data-ah-category="blocks"]')?.classList.contains('is-on')).toBe(true);
  });

  it('shows an owned lot in the grid and a tapped detail line', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    sessions.push(ui);
    ui.openAuction(browse({
      totalCount: 1,
      listings: [{ ...lot, own: true, tooltip: 'Камень\nВаш лот' }],
    }), { send() {}, close() {} });
    const cell = root.querySelector<HTMLElement>('.mc-ah-own');
    expect(cell).toBeTruthy();
    cell!.click();
    expect(root.querySelector('[data-ah-detail-text]')?.textContent).toContain('Ваш лот');
  });

  it('refreshes a repeated notice instead of stacking copies', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ui = new GameUI(root);
    sessions.push(ui);
    ui.toast('Портал');
    ui.toast('Пвп');
    ui.toast('Портал');
    expect(root.querySelectorAll('.toast')).toHaveLength(2);
    expect(root.querySelector('#toast-stack')?.contains(root.querySelector('#pvp-badge') ?? null)).toBe(true);
    expect(root.querySelector('#portal-countdown')?.classList.contains('notice')).toBe(true);
  });
});
