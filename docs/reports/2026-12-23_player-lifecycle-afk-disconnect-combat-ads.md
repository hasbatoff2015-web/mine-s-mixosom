# Жизненный цикл игрока, AFK, disconnect, Combat Tag и реклама · 2026-12-23

## Goal

Собрать одну серверную модель Active / AFK / Combat Tag / Connection Lost и подключить interstitial + rewarded рекламу Яндекса без второй системы PvP-таймера, без клиентской защиты от урона и без переноса PR #138.

## Result

Реализовано на ветке `cursor/player-lifecycle-afk-disconnect-combat-ads-e278` от `main` `ace9eaefb5fcf2c324654ddbd27a1fc0928987a9`. Ручной двухклиентный QA и настоящий ролик в черновике Яндекса не запускались.

## Implemented

- Общие константы в `shared/playerLifecycle.ts`.
- AFK 4 мин / kick 10 мин по реальной активности, не по idle input.
- Combat Tag 15 с через существующий `PlayerRules`.
- Обычный disconnect оставляет видимый защищённый ghost на 5 минут.
- Anarchy combat logout убивает через `survival.damage` + `respawnIfDead`.
- Survival combat logout скрывает игрока без смерти и сохраняет deadline.
- Shutdown и Peaceful не применяют смертный штраф.
- Interstitial раз в 10 активных минут `PLAYING`.
- Rewarded common skin и одна `golden_pickaxe`. Предварительный выбор золотого инструмента зафиксирован как `golden_pickaxe`, не весь золотой набор.

## Changed files

См. git diff ветки. Основные слои: `shared/playerLifecycle.ts`, `shared/playerRules.ts`, `shared/protocol.ts`, `server/WorldInstance.ts`, `server/AnarchyServer.ts`, `server/gameplay.ts`, `server/playerReplication.ts`, `server/services/playerActivity.ts`, `server/services/activePlaytime.ts`, `src/core/Game.ts`, `src/yandex/*`, nameplate/remote view, skin action state, tests, docs.

## Architecture decisions

- Состояния не являются взаимоисключающим enum.
- `connectedPlayers()` не расширялся ради отрисовки ghost.
- Presence идёт отдельным сообщением: у `poseColumns` уже 31 колонка, новая колонка сломала бы 32-битную маску.
- `REFERRAL_AFK_MS` оставлен 5 минут: это правило реферальной квалификации, не статус AFK в мире.
- Награда `golden_pickaxe` может быть передана, продана и выброшена как обычный предмет. Модифицированный клиент может подделать `onRewarded`. Безопасный следующий шаг — soulbound-флаг или серверная квитанция платформы, которой сейчас нет.

## Tests

Локальные команды, не GitHub CI. В репозитории нет `.github/workflows`.

- `npm run typecheck`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size` — успешно.
- Целевые наборы lifecycle/PvP/skins/replication/appearance/nameplate/reconnect — успешно после правок ожиданий ghost/leave.
- Полный `npm test`: 9 failed. `arrow-visual-cleanup`, `player-drop-distance`, `player-main-integration`, `ui-main-integration` уже отмечались на `main`. `game-menu-gui` упал из-за отсутствия PIL. `release-deploy` требует `dist/server/index.mjs`. Три `friend-join-chat` падения были из-за нового ghost leave и исправлены; повторный прогон файла — 8 passed.

## Visual QA

Не запускалось. Nameplate получил строку статуса, отдельный крупный HUD не добавлялся.

## Performance

Один sweep AFK на flush tick. Presence шлётся только при смене статуса. Ghost не тикается как connected. Отдельных interval на игрока нет.

## Known issues

- Rewarded callback нельзя проверить на сервере.
- Nether portal по-прежнему идёт через `enterDimension`, не через governed teleport.
- `PlayerView.teleport()` остаётся административным обходом TeleportService.
- Реферальный AFK 5 минут не совпадает с мировым AFK 4 минуты.

## Deferred

- Ручной QA.
- Проверка настоящего Yandex ads в черновике.
- Soulbound для рекламной кирки, если экономика потребует.

## Independent audit follow-up

- Симуляция получает только connected players. Ghost не тикается и не является целью.
- Nether portal и `PlayerView.teleport` проходят Combat Tag gate.
- Online interstitial AFK берётся с сервера.
- Interstitial clock не считает BACKGROUND и длинный frame gap.
- Rewarded prepare имеет TTL 120 с, повторный prepare с другим id отклоняется.
- Skin callback привязан к исходной selector session.
- SDK hang завершается timeout без награды, если не было `onRewarded`.

Ограничения: `onRewarded` по-прежнему клиентский callback. `prepare` + `claim` можно отправить без SDK. `golden_pickaxe` передаваема, продаваема и выбрасываема, поэтому модифицированный клиент может массово создавать предметы. Idempotency не закрывает эту дыру.

## Next work

Владелец проверяет Draft PR. Merge и production не входят в эту задачу.

## Git

База: `main` `ace9eaef`. PR #138 не сливался и не переносился. PR #168 не затрагивался.
