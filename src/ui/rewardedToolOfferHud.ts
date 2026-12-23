import { displayNameFor } from '../i18n/displayNames';

export interface RewardedToolOfferHudModel {
  readonly itemId: string;
  readonly itemName: string;
  readonly iconUrl: string;
  readonly countdown: string;
}

export function rewardedToolOfferButtonLabel(itemName: string): string {
  return `Смотреть рекламу и получить ${itemName}`;
}

export function rewardedToolOfferHudHtml(model: RewardedToolOfferHudModel): string {
  const name = escapeHtml(model.itemName);
  return `
    <div class="rewarded-tool-frame">
      <img src="${escapeHtml(model.iconUrl)}" alt="" />
    </div>
    <div class="rewarded-tool-timer" data-rewarded-tool-timer>${escapeHtml(model.countdown)}</div>
    <div class="rewarded-tool-name">${name}</div>
    <div class="rewarded-tool-ad">Реклама</div>
    <button type="button" class="rewarded-tool-accept" data-rewarded-tool-accept>${escapeHtml(rewardedToolOfferButtonLabel(model.itemName))}</button>
    <button type="button" class="rewarded-tool-dismiss" data-rewarded-tool-dismiss aria-label="Закрыть предложение">Закрыть</button>
  `;
}

export function rewardedToolOfferModel(
  itemId: string,
  iconUrl: string,
  countdown: string,
): RewardedToolOfferHudModel {
  return {
    itemId,
    itemName: displayNameFor(itemId),
    iconUrl,
    countdown,
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
