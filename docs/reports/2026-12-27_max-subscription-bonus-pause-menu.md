# Бонус за подписку MAX · 2026-12-27

## Goal

Встроить trust-based акцию «Бонус за подписку» в существующее Escape pause menu и один раз начислить награду через авторитетную серверную экономику. Подписку MAX, MAX Bot и MAX API не проверять и не подключать. После смены суммы награда составляет 25 Мегакоинов. Campaign id `max-subscription-250-v1` сохраняется, чтобы прежние получатели 250 не получили повторную выплату. Claim разрешён только после серверной фиксации «Открыть MAX» и 10 секунд ожидания.

## Result

Карточка показывается только в online pause. Её внешняя ширина совпадает с кнопками «Продолжить», «Настройки» и «Сохранить и выйти»: `.pause-window` задаёт `--pause-inline-inset: 22px`, `.pause-actions` использует его как padding, `.pause-max-bonus` — как горизонтальный margin, с `box-sizing: border-box`. «Открыть MAX» открывает канал и отправляет серверу `open`. Сервер один раз записывает время начала ожидания. Кнопка «Забрать 25 монет» видна сразу, остаётся disabled и не показывает отсчёт, пока сервер не подтвердит `available`. Сервер сам берёт `playerId` из текущей сессии и платит campaign `max-subscription-250-v1` один раз в текущем экономическом scope. Каждый запрос несёт UUID `requestId`, сервер возвращает тот же идентификатор. Канал открывается по `https://max.ru/channel_megacraft`.

## Implemented

- Карточка `.pause-max-bonus` внутри `.pause-window`, после `.pause-actions`.
- Общий `presentPauseMenu()` / `pauseMenuActions()` для первого открытия и возврата из настроек или вики.
- Протокол `subscription_bonus` со status/open/claim, обязательным `requestId` и серверным ответом с `serverNow` и `remainingMs`.
- Серверное ожидание 10 секунд: JSON `reward-claims.json` и PostgreSQL `one_time_reward_waits` (миграция `0014`). Повторный `open` не сдвигает старт.
- Сумма выплаты 25. Прежний claim на 250 закрывает ту же campaign.
- Клиент применяет только ответ текущего `requestId`; timeout и dispose сбрасывают ожидающий запрос.
- После async-начисления сервер отвечает только на исходный `connectionId`.
- `CurrencyPort.getOneTimeRewardStatus` и `claimOneTimeReward` для PostgreSQL и legacy JSON.
- Постоянные JSON-маркеры `economy/reward-claims.json` и journal recovery.
- Публичная проверка `VITE_MAX_CHANNEL_URL`: только HTTPS `max.ru` / `*.max.ru`.
- `.env.production` и `.env.development` задают `https://max.ru/channel_megacraft`.

## Changed files

- `shared/maxSubscriptionBonus.ts`
- `shared/protocol.ts`
- `server/economy/oneTimeReward.ts`
- `server/economy/currencyPort.ts`
- `server/economy/types.ts`
- `server/economy/repository.ts`
- `server/economy/postgresRepository.ts`
- `server/economy/service.ts`
- `server/economy/postgresAuthority.ts`
- `server/services/economy.ts`
- `server/AnarchyServer.ts`
- `server/WorldInstance.ts`
- `src/ui/maxChannelUrl.ts`
- `src/ui/GameUI.ts`
- `src/core/Game.ts`
- `src/style.css`
- `src/dev/UiQaHarness.ts`
- `src/vite-env.d.ts`
- `.env.production`
- `tests/max-subscription-bonus.test.ts`
- `tests/pause-max-bonus-ui.test.ts`
- `tests/pause-overlay.test.ts`
- `tests/server/one-time-reward-json.test.ts`
- `tests/server/one-time-reward.integration.test.ts`
- `tests/server/subscription-bonus-world.test.ts`
- `tests/server/money-request-boundary.test.ts`
- `docs/PROJECT_STATE.md`
- `docs/ROADMAP.md`
- `docs/ARCHITECTURE.md`
- `docs/LOCAL_SERVER.md`

## Architecture decisions

- Отдельный небольшой protocol message, не inventory FIFO и не GameMenu.
- Клиент не передаёт сумму, campaign, playerId или source.
- Идемпотентность PostgreSQL — unique source, не requestId.
- JSON не использует rotating transaction history как реестр claims.
- Singleplayer не показывает обещание серверных Мегакоинов.
- Подписка не проверяется: это сознательная trust-based акция.

## Tests

Прогон после суммы 25 и серверного ожидания 10 секунд, 2026-12-27:

- `npm run typecheck` — PASS
- `npm run typecheck:client` — PASS
- `npm run typecheck:server` — PASS
- protocol, correlation, pause UI, JSON reward, world authority, money-request boundary, migration manifest — PASS
- world tests покрывают отказ до `open`, отказ до 10 секунд, повторный `open`, reconnect, прежний claim 250 и один payout при двух claim
- PostgreSQL integration — 6/6 PASS, включая сохранение первого wait start
- `npm run build` — PASS; production bundle содержит `https://max.ru/channel_megacraft` и «Забрать 25 монет»
- `?qaUi=pause`: claim сначала «Забрать 25 монет» и disabled; после claimed «Открыть MAX» на всю ширину карточки на 1366×768 и 720×360. Карточка совпадает по внешней ширине с основными кнопками паузы. Видимого отсчёта нет.

Предыдущий прогон после корреляции `requestId` и официального URL:

- `npm run typecheck` — PASS
- `npm run typecheck:client` — PASS
- `npm run typecheck:server` — PASS
- `tests/max-subscription-bonus.test.ts`, `tests/subscription-bonus-correlation.test.ts`, `tests/pause-max-bonus-ui.test.ts`, `tests/pause-overlay.test.ts` — PASS
- `tests/server/subscription-bonus-world.test.ts` — 5/5 PASS, включая echo `requestId`, stale connection и payout после disconnect
- `tests/server/one-time-reward-json.test.ts`, `tests/server/money-request-boundary.test.ts` — PASS
- PostgreSQL integration — 5/5 PASS
- `npm run build` — PASS; production bundle содержит `https://max.ru/channel_megacraft`
- Production preview `?qaUi=pause`: кнопка «Открыть MAX» активна, `href` официальный, Settings/Wiki Back сохраняют ссылку

Предыдущий прогон recovery-сессии:

- `npm run typecheck` — PASS
- `npm run typecheck:client` — PASS
- `npm run typecheck:server` — PASS
- targeted Vitest: `tests/max-subscription-bonus.test.ts`, `tests/pause-max-bonus-ui.test.ts`, `tests/pause-overlay.test.ts`, `tests/server/one-time-reward-json.test.ts`, `tests/server/subscription-bonus-world.test.ts`, `tests/server/money-request-boundary.test.ts` — 6 files, 29/29 PASS
- `FC_TEST_DATABASE_URL=postgresql://fc_test:fc_test@127.0.0.1:5432/fc_test npx vitest run tests/server/one-time-reward.integration.test.ts` — 5/5 PASS
- `npm run build` — PASS

Полный `npm test` и `npm run test:server` на этой машине ранее завершались с чужими падениями (таймауты `fs-world-store` / `import-schematic`, порог `tick-load-flight`). Новые файлы акции в тех списках падений не было. GitHub Actions для этой ветки ещё не запускались.

## Visual QA

Проверено основным агентом через локальный Playwright, без отдельного QA-субагента.

- `?qaUi=pause`: карточка видна, статус «Награда доступна.», кнопка «Повторить» скрыта. Проверены 1366×768, 1280×720, 844×390 и 720×360. Горизонтального overflow нет. На низкой высоте окно паузы прокручивается, после прокрутки видны обе кнопки карточки.
- Singleplayer pause карточку не показывает.
- Локальный Anarchy: вход, Escape, карточка `available`, claim, статус «Бонус получен! 250 Мегакоинов уже начислены.», повторное открытие остаётся `claimed`. Settings → Back и Wiki → Back карточку сохраняют.
- JSON-экономика локального мира: баланс `100 → 350`, одна транзакция `MAX_SUBSCRIPTION_BONUS` на 250, один маркер в `reward-claims.json`.
- `/balance` в чате в этом прогоне не подтверждён: клавиша `T` открыла инвентарь. Сумма сверена по серверным файлам экономики.
- Кнопка «Открыть MAX» ведёт на `https://max.ru/channel_megacraft` с `target="_blank"` и `rel="noopener noreferrer"`. Подписка по-прежнему не проверяется.

## Performance

Карточка — статический DOM внутри уже существующего pause window. Отдельного рендер-цикла нет.

## Known issues

- Факт подписки и факт открытия канала не проверяются.
- Если `VITE_MAX_CHANNEL_URL` снять или задать неверно, кнопка канала снова станет недоступной.
- Полный `npm test` на этой машине ранее завершился с чужими падениями, не связанными с новыми файлами акции.

## Deferred

- Проверка на DEV после разрешения на выкладку.

## Next work

- Ручной QA на DEV.

## Git

Ветка `cursor/max-subscription-bonus-pause-menu-10d6` начата от `main` `a7cee1a7175d88613574887ec508e8eb853a789d`. На момент публикации `origin/main` уже содержит AutoClicker Tracker и описания предметов (`2d1f99441209d2e5517cf265e7ec1196cf77136f`); эти коммиты входят в feature-ветку обычным merge, без rebase. Merge в `main`, deploy и force push не выполнялись.
