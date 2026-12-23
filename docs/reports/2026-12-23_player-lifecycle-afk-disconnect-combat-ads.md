# Жизненный цикл игрока, AFK, disconnect, Combat Tag и реклама · 2026-12-23

## Goal

Собрать одну серверную модель Active / AFK / Combat Tag / Connection Lost и подключить interstitial + rewarded рекламу Яндекса без второй системы PvP-таймера, без клиентской защиты от урона и без переноса PR #138.

## Result

Реализовано на ветке `cursor/player-lifecycle-afk-disconnect-combat-ads-e278` от `main` `ace9eaefb5fcf2c324654ddbd27a1fc0928987a9`. Ручной двухклиентный QA и настоящий ролик в черновике Яндекса не запускались.

Первый коммит добавил lifecycle, ghost, Combat Tag 15 с и рекламу. Follow-up аудита закрыл обходы симуляции, портала, AFK и interstitial. Этот follow-up отключил выдачу `golden_pickaxe` за rewarded, потому что у Yandex нет серверной квитанции просмотра.

## Implemented

Первый коммит:

- Общие константы в `shared/playerLifecycle.ts`.
- AFK 4 мин / kick 10 мин по реальной активности, не по idle input.
- Combat Tag 15 с через существующий `PlayerRules`.
- Обычный disconnect оставляет видимый защищённый ghost на 5 минут.
- Anarchy combat logout убивает через `survival.damage` + `respawnIfDead`.
- Survival combat logout скрывает игрока без смерти и сохраняет deadline.
- Shutdown и Peaceful не применяют смертный штраф.
- Interstitial раз в 10 активных минут `PLAYING`.
- Rewarded common skin. Выдача `golden_pickaxe` за рекламу была в первом коммите и снята этим follow-up.

Follow-up аудита:

- Симуляция получает только connected players. Ghost не тикается и не является целью.
- Nether portal и `PlayerView.teleport` проходят Combat Tag gate.
- Online interstitial AFK берётся с сервера.
- Interstitial clock не считает BACKGROUND и длинный frame gap.
- Skin callback привязан к исходной selector session.

Этот follow-up:

- `rewarded_pickaxe` принимает `cancel` и чистит только совпавший leftover pending.
- Disconnect, AFK kick и reconnect сбрасывают leftover pending.
- Pause menu больше не показывает кнопку золотой кирки.
- Клиент больше не отправляет `prepare` / `claim`.
- Сервер отклоняет `prepare` и `claim` с `disabled` и не меняет инвентарь.
- Сам предмет `golden_pickaxe` остаётся в каталоге и крафте.

## Changed files

См. git diff ветки. Основные слои: `shared/playerLifecycle.ts`, `shared/playerRules.ts`, `shared/protocol.ts`, `server/WorldInstance.ts`, `server/AnarchyServer.ts`, `server/gameplay.ts`, `server/playerReplication.ts`, `server/services/playerActivity.ts`, `server/services/activePlaytime.ts`, `src/core/Game.ts`, `src/yandex/*`, nameplate/remote view, skin action state, tests, docs.

## Architecture decisions

- Состояния не являются взаимоисключающим enum.
- `connectedPlayers()` не расширялся ради отрисовки ghost.
- Presence идёт отдельным сообщением: у `poseColumns` уже 31 колонка, новая колонка сломала бы 32-битную маску.
- `REFERRAL_AFK_MS` оставлен 5 минут: это правило реферальной квалификации, не статус AFK в мире.
- Yandex `ysdk.adv.showRewardedVideo()` документирует только клиентские callback `onOpen` / `onRewarded` / `onClose` / `onError`. Подписанная квитанция есть у покупок и `getPlayer({ signed: true })`, не у rewarded video.
- `golden_pickaxe` передаваема, продаваема и выбрасываема. Soulbound не закрыл бы создание предмета модифицированным клиентом. Поэтому rewarded-выдача отключена, пока не появится серверная проверка просмотра.
- Вернуть награду можно только после реального серверного receipt/signature, который сервер проверяет сам. Клиентский `onRewarded` для этого недостаточен.

## Tests

Локальные команды, не GitHub CI. В репозитории нет `.github/workflows`.

Этот follow-up:

- `npm run typecheck`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size` — успешно.
- Целевые тесты lifecycle, appearance, skin selector, pause overlay, golden tools, inventory, anarchy-server protocol — успешно.
- Полный `npm test` с JSON reporter: 4821 tests, 4735 passed, 5 failed, 81 pending.
- Упавшие тесты: `arrow-visual-cleanup` minecart UV, `player-drop-distance`, `game-menu-gui` без PIL, `player-main-integration` `setHeldItem`, `ui-main-integration` `stampInventorySubmission(... action: 'recipe')`. Те же 5 падений воспроизводятся на `main` `ace9eaef`.
- Первый полный `npm test` в этом follow-up также уронил `release-deploy`, потому что не было `dist/server/index.mjs`. На `main` этот тест падает по той же причине. Повторный полный прогон после появления bundle этот файл уже не ронял.

Ручной QA не запускался.

## Visual QA

Не запускалось. Nameplate получил строку статуса, отдельный крупный HUD не добавлялся.

## Performance

Один sweep AFK на flush tick. Presence шлётся только при смене статуса. Ghost не тикается как connected. Отдельных interval на игрока нет.

## Known issues

- Rewarded callback нельзя проверить на сервере.
- Rewarded `golden_pickaxe` отключена: `prepare` / `claim` не создают предмет.
- Rewarded и платные скины ограничивает клиентский selector. Серверный `setAppearance` принимает любой зарегистрированный `skinId`. `evaluateServerSkinEquip` на живом сервере не вызывается.
- Реферальный AFK 5 минут не совпадает с мировым AFK 4 минуты.

Nether portal и `PlayerView.teleport` больше не обходят Combat Tag.

## Deferred

- Ручной QA.
- Проверка настоящего Yandex ads в черновике.
- Серверная модель владения скинами. Включать её отдельно: старые сохранения уже могут носить rare/epic без покупки.
- Возврат rewarded `golden_pickaxe` только после серверной квитанции платформы.

## Independent audit follow-up

- Симуляция получает только connected players. Ghost не тикается и не является целью.
- Nether portal channel проверяет `PlayerRules.teleportBlockReason` и завершается через `TeleportService.now(..., 'portal')`.
- `PlayerView.teleport` спрашивает тот же Combat Tag gate.
- Online interstitial AFK берётся с сервера.
- Interstitial clock не считает BACKGROUND и длинный frame gap.
- Skin callback привязан к исходной selector session.
- SDK hang завершается timeout без награды, если не было `onRewarded`.

## Rewarded safety follow-up

- `cancel` идемпотентен и не сбрасывает pending с другим `requestId`.
- Поздний callback закрытой rewarded session не завершает новую session.
- `prepare` и `claim` отклоняются, инвентарь не меняется.
- Клиентский путь claim удалён вместе с кнопкой pause menu.

## Manual QA checklist

Не выполнялось. Нужно проверить владельцу:

- два клиента;
- AFK nameplate;
- ghost «Потеряна связь»;
- Anarchy combat logout;
- Survival combat logout;
- Nether portal во время Combat Tag;
- `/spawn` и plugin teleport во время Combat Tag;
- interstitial после возврата из скрытой вкладки;
- rewarded skin: success / cancel / смена скина / закрытие selector;
- rewarded pickaxe: кнопки нет, клиентский `prepare` / `claim` не создаёт кирку;
- desktop;
- mobile;
- touch;
- настоящий рекламный SDK в черновике Yandex Games.

## Next work

Владелец проверяет Draft PR. Merge и production не входят в эту задачу.

## Git

База: `main` `ace9eaef`. PR #138 не сливался и не переносился. PR #168 не затрагивался.
