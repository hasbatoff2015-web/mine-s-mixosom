/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServerClanMessage } from '../shared/protocol';
import { GameUI } from '../src/ui/GameUI';

type Card = NonNullable<ServerClanMessage['card']>;

// Include member-only fields deliberately: public markup must select only public values.
function cardState(patch: Partial<Card> = {}): ServerClanMessage {
  return {
    type: 'clan', screen: 'card', title: 'Волки', search: '', page: 1, totalPages: 1, totalCount: 1, clans: [],
    members: [{
      playerId: 'a', name: 'Ada', isOwner: true, role: 'leader', roleLabel: 'Глава', online: true,
      weeklyActive: true, balance: 500, balanceLabel: '500', kills: 7, killsLabel: '7 Уб.',
    }],
    card: {
      clanId: 'wolves', icon: 'swords', name: 'Волки', ownerId: 'a', ownerName: 'Ada', memberCount: 1,
      maxMembers: 22, isMember: false, isOwner: false, isFull: false, joinState: 'none',
      totalBalance: 500, totalLabel: '500', killsLabel: '7 Уб.', canInvite: true, canSetBase: true,
      canAnnounce: true, canTeleportToBase: true, baseLabel: 'PRIVATE_BASE',
      progression: {
        level: 2, totalXp: 1400, xpFloor: 1000, xpNext: 3000, maxLevel: false, dailyXp: 110,
        weeklyXp: 200, totalWeekXp: 310, status: 'active', delinquencyWeeks: 0, privilegesEnabled: true,
        timeZone: 'Europe/Moscow',
      },
      treasury: {
        balance: 98765, activeMembers: 1, rosterCount: 1, maintenance: 15, shortfall: 0,
        canRestore: false, restorationFee: 200, statusLabel: 'PRIVATE_UPKEEP', ledger: [],
      },
      dailyTasks: [{
        id: 'one', title: 'PRIVATE_TASK', description: '', category: 'RESOURCES', difficulty: 'EASY',
        progress: 0, target: 1, xp: 10, creditedXp: 0, status: 'available',
      }],
      ...patch,
    },
  };
}

function open(patch: Partial<Card> = {}) {
  document.body.innerHTML = '<div id="app"><div id="ui-root"></div></div>';
  const root = document.getElementById('ui-root')!;
  const ui = new GameUI(root);
  const send = vi.fn();
  ui.openClan(cardState(patch), { send, close: vi.fn() });
  const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!;
  return { ui, send, root, button };
}

describe('public clan screen', () => {
  afterEach(() => { document.body.replaceChildren(); });

  it('shows the public roster and XP but never member data or permissions, even with a stale tab', () => {
    const { root, button, send } = open({ tab: 'treasury' });
    const view = root.querySelector('.mc-clan-public')!;
    expect(view.textContent).toContain('1400 / 3000 XP');
    expect(view.innerHTML).not.toMatch(/PRIVATE_|98765|активен|Казна|Задания|Содержание/);
    expect(view.querySelector('[data-clan-tab],[data-clan-deposit],[data-clan-banner],.clan-actions')).toBeNull();
    expect([...view.querySelectorAll('[data-clan-action]')].map(el => el.getAttribute('data-clan-action'))).toEqual(['join']);
    button('.mc-clan-owner [data-clan-member]').click();
    button('.clan-roster [data-clan-member]').click();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith({ type: 'clan_action', action: 'select_member', playerId: 'a' });
  });

  it('patches sorting and join state without resetting the roster or resending the request', () => {
    const { root, ui, send, button } = open();
    const main = root.querySelector<HTMLElement>('.mc-clan-main')!;
    const sort = button('[data-clan-member-sort=kills]');
    sort.focus();
    sort.click();
    expect(send).toHaveBeenCalledWith({ type: 'clan_action', action: 'set_member_sort', sort: 'kills' });
    ui.applyClan(cardState({ memberSort: 'kills' }));
    expect(sort.classList.contains('is-on')).toBe(true);
    expect(document.activeElement).toBe(sort);
    const join = button('[data-clan-action=join]');
    join.click();
    join.click();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith({ type: 'clan_action', action: 'join', clanId: 'wolves' });
    ui.applyClan(cardState({ memberSort: 'kills', joinState: 'sent' }));
    expect(root.querySelector('.mc-clan-main')).toBe(main);
    expect(join.disabled).toBe(true);
    expect(join.textContent).toBe('Заявка отправлена');
    join.click();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('tracks focus by player id on reorder and removes a departed focused row', () => {
    const { ui, root, button } = open();
    const state = cardState({ memberCount: 2 });
    const leader = state.members![0]!;
    const member = { ...leader, playerId: 'b', name: 'Bob', isOwner: false, role: 'member' as const, roleLabel: 'Участник' };
    ui.applyClan({ ...state, members: [member, leader] });
    const selector = '.clan-roster [data-clan-member=b]';
    button(selector).focus();
    ui.applyClan({ ...state, members: [leader, member] });
    expect(document.activeElement).toBe(button(selector));
    ui.applyClan(cardState());
    expect(root.querySelector(selector)).toBeNull();
    expect(root.querySelectorAll('.clan-roster [data-clan-member]')).toHaveLength(1);
  });

  it('switches views only when the server changes membership, even in the same card context', () => {
    const { ui, root } = open({ joinState: 'invited' });
    ui.applyClan(cardState({ isMember: true, joinState: 'own' }));
    expect(root.querySelectorAll('.mc-clan-tab')).toHaveLength(4);
    expect(root.querySelector('[data-clan-action=join]')).toBeNull();
    expect(root.querySelector('.mc-clan-manage')?.textContent).toContain('PRIVATE_TASK');
    ui.applyClan(cardState({ joinState: 'full' }));
    expect(root.querySelectorAll('.mc-clan-tab')).toHaveLength(0);
    expect(root.querySelector('[data-clan-action=join]:disabled')?.textContent).toBe('Клан заполнен');
  });
});
