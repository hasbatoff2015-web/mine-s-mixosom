import { menuAssetUrl } from './gameMenuGui';
import { MC_SLOT_PITCH } from './containerTheme';
import type { InterfaceField } from './interfaceScale';
import { TRADE_SLOT_COUNT } from '../../shared/trade';
import type { ServerTradeMessage } from '../../shared/protocol';

export function tradeReadyLabel(selfReady: boolean | undefined, partnerReady: boolean | undefined): string {
  const self = selfReady ? 'Вы готовы' : 'Вы не готовы';
  const partner = partnerReady ? 'Партнёр готов' : 'Партнёр не готов';
  const status = (text: string, ready?: boolean) => `<span${ready ? ' class="mc-menu-online"' : ''}>${text}</span>`;
  return status(self, selfReady) + status(partner, partnerReady);
}

export function tradeAcceptEnabled(state: Pick<ServerTradeMessage, 'bothReady' | 'selfAccepted' | 'partnerAccepted'>): boolean {
  return state.bothReady === true && state.selfAccepted !== true;
}

export function tradeSlotCount(): number {
  return TRADE_SLOT_COUNT;
}

export function tradeMoneyCaption(amount: number | string | undefined): string {
  return `Монет: ${amount ?? 0}`;
}

export function tradeWindowChrome(state: ServerTradeMessage, escape: (value: string) => string, slots: {
  self: string;
  partner: string;
  inventory: string;
}): string {
  const acceptDisabled = tradeAcceptEnabled(state) ? '' : ' disabled';
  const tradeId = state.tradeId ?? '';
  const partnerId = state.partnerId ?? '';
  const coin = `<img class="trade-coin" src="${menuAssetUrl('icon_coin.png')}" alt="" draggable="false">`;
  const name = escape(state.partnerName ?? 'Игрок');
  const extra = [state.selfSlots, state.partnerSlots].some(row =>
    row && (row.slice(3).some(Boolean) || (row.length >= 3 && row.slice(0, 3).every(Boolean))));
  return `<div class="mc-trade-body" data-trade-screen="session" data-trade-id="${escape(tradeId)}" data-partner-id="${escape(partnerId)}">
    <div class="trade-sheet${extra ? ' expanded' : ''}">
      <div class="mc-trade-boards">
        <div class="mc-trade-side">
          <div class="trade-name">Вы отдаёте</div>
          <div class="mc-trade-grid" data-trade-self>${slots.self}</div>
          <label class="mc-trade-money">${coin}
            <input data-trade-money aria-label="Монет:" type="text" inputmode="numeric" maxlength="9" value="${escape(state.moneyText ?? '0')}" autocomplete="off" spellcheck="false">
          </label>
          <div class="trade-balance">Баланс: ${escape(String(state.balance ?? 0))} монет</div>
        </div>
        <svg class="mc-trade-swap" viewBox="0 0 32 24" aria-hidden="true"><path fill="currentColor" d="M1 4h23V0l8 6-8 6V8H1zM31 16H8v-4l-8 6 8 6v-4h23z"/></svg>
        <div class="mc-trade-side">
          <div class="trade-name" title="${name}">${name}</div>
          <div class="mc-trade-grid" data-trade-partner>${slots.partner}</div>
          <div class="mc-trade-money mc-trade-money-partner" data-trade-partner-money aria-label="${escape(tradeMoneyCaption(state.partnerMoneyText ?? state.partnerMoney))}">${coin}${escape(String(state.partnerMoneyText ?? state.partnerMoney ?? 0))}</div>
        </div>
      </div>
      <div class="mc-trade-ready">${tradeReadyLabel(state.selfReady, state.partnerReady)}</div>
      <div class="trade-buttons">
        <button type="button" class="mc-ah-btn" data-trade-action="ready"${state.heldStack ? ' disabled' : ''}>Готов</button>
        <button type="button" class="mc-ah-btn mc-btn-positive" data-trade-action="accept"${acceptDisabled}>${state.selfAccepted ? 'Ожидание…' : 'Принять обмен'}</button>
        <button type="button" class="mc-ah-btn mc-btn-danger" data-trade-action="cancel">Отклонить</button>
      </div>
      <div data-trade-message role="status"${state.message ? '' : ' hidden'}>${escape(state.message ?? '')}</div>
    </div>
    ${slots.inventory}
  </div>`;
}

/** Nine slots plus the outside close rail, five rows of chrome and four inventory rows. */
export function tradeLayout(field: InterfaceField) {
  const pitch = Math.min(100, (field.fieldWidth - 16) / 10.3, (field.fieldHeight - 20) / 9.5);
  const scale = Math.max(field.touchWindows ? 44 : 32, pitch) / MC_SLOT_PITCH;
  return { scale: scale * field.cssComp, logicalWidth: 9 * MC_SLOT_PITCH };
}
