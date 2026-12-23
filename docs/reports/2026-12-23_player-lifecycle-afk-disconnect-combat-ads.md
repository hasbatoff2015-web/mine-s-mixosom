# Жизненный цикл игрока, AFK, disconnect, Combat Tag и реклама · 2026-12-23

## Goal

Собрать одну серверную модель Active / AFK / Combat Tag / Connection Lost и подключить interstitial + rewarded рекламу Яндекса без второй системы PvP-таймера, без клиентской защиты от урона и без переноса PR #138.

Этот follow-up исправляет слишком широкую фиксацию AFK-активности и возвращает rewarded-награду как серверное предложение случайного золотого инструмента.

## Result

Реализовано на ветке `cursor/player-lifecycle-afk-disconnect-combat-ads-e278` от `main` `ace9eaefb5fcf2c324654ddbd27a1fc0928987a9`. Ручной двухклиентный QA и настоящий ролик в черновике Яндекса не запускались.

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
- Rewarded common skin.

Follow-up аудита:

- Симуляция получает только connected players. Ghost не тикается и не является целью.
- Nether portal и `PlayerView.teleport` проходят Combat Tag gate.
- Online interstitial AFK берётся с сервера.
- Interstitial clock не считает BACKGROUND и длинный frame gap.
- Skin callback привязан к исходной selector session.

Rewarded safety follow-up ранее отключил выдачу `golden_pickaxe`, потому что у Yandex нет серверной квитанции просмотра.

Этот follow-up:

- Убрано правило «любое сообщение кроме input/ping/view/pose_resync считается активностью».
- AFK обновляется после проверки значимого действия или принятого пользовательского намерения.
- Ping, view, pose_resync, join, auth_link, rewarded-пакеты, idle input, повторные и отклонённые запросы AFK не снимают.
- Вход, поворот камеры, mining/use, чат, команды, инвентарь и взаимодействие с миром по-прежнему снимают AFK.
- `Rewarded Golden Tools Offer` заменяет выдачу только кирки.
- Раз в 10 минут активной survival-игры сервер создаёт одно предложение.
- На принятие даётся 60 секунд.
- Сервер выбирает один предмет из `golden_pickaxe`, `golden_axe`, `golden_shovel`, `golden_hoe`, `golden_sword`.
- Клиент передаёт только `requestId`.
- После server `accept` клиент запускает официальный Yandex Rewarded Video.
- Награду выдаёт сервер один раз на `requestId`.
- Interstitial не пересекается с карточкой предложения и другими rewarded-сессиями.

## Changed files

Основные слои: `shared/playerLifecycle.ts`, `shared/protocol.ts`, `server/AnarchyServer.ts`, `server/WorldInstance.ts`, `server/services/playerActivity.ts`, `server/services/rewardedToolOffer.ts`, `src/core/Game.ts`, `src/ui/GameUI.ts`, `src/ui/rewardedToolOfferHud.ts`, `src/yandex/*`, persistence types/snapshot, tests, docs.

## Architecture decisions

- Состояния не являются взаимоисключающим enum.
- `CLIENT OWNS INTENT / SERVER OWNS RESULT`.
- Cadence предложения: 10 минут активной игры, не времени TCP/WebSocket.
- TTL принятия: 60 секунд серверного времени.
- TTL уже принятого рекламного запроса: `AD_CALLBACK_TIMEOUT_MS` / `REWARDED_TOOL_CLAIM_TTL_MS`.
- Набор предметов совпадает с `GOLD_TOOLS` в `tests/golden-tools.test.ts`.
- Случайный выбор делает только сервер.
- Выдача одноразовая и идемпотентная.
- Yandex `ysdk.adv.showRewardedVideo()` документирует только клиентские callback `onOpen` / `onRewarded` / `onClose` / `onError`. Подписанной серверной квитанции нет.
- Клиентский `onRewarded` не является доказательством, которое сервер может проверить сам. Модель ограничивает злоупотребление одним предметом на одно серверное предложение.
- Interstitial откладывается, пока видна карточка или открыта другая реклама.
- Старые сохранения с `rewardedPickaxeReceipts` загружаются в `rewardedToolReceipts`.

## Tests

Локальные команды, не GitHub CI. В репозитории нет `.github/workflows`.

Этот follow-up:

- `npx vitest run tests/server/player-lifecycle.test.ts tests/server/player-lifecycle-protocol.test.ts tests/player-lifecycle.test.ts tests/pause-overlay.test.ts`: 4 files, 43 tests, passed
- `npm run typecheck`, `npm run typecheck:client`, `npm run typecheck:server`: passed
- `npm run build`: passed

Полный `npm test` после последних правок AFK не перезапускался.

Ручной QA не запускался.

## Visual QA

Карточка предложения покрыта unit-тестами разметки и клиентского контроллера. Живой desktop/mobile/touch проход в браузере не запускался.

## Performance

Один sweep AFK и один sweep предложений на flush tick. Отдельных interval на игрока нет.

## Known issues

- Rewarded callback нельзя проверить на сервере.
- Изменённый клиент может отправить `claim` после поддельного `onRewarded`. Сервер всё равно выдаёт только сохранённый `itemId` и только один раз на принятое предложение.
- Rewarded и платные скины ограничивает клиентский selector. Серверный `setAppearance` принимает любой зарегистрированный `skinId`.
- Реферальный AFK 5 минут не совпадает с мировым AFK 4 минуты.

## Deferred

- Ручной QA.
- Проверка настоящего Yandex ads в черновике.
- Серверная модель владения скинами.

## Manual QA checklist

Не выполнялось. Нужно проверить владельцу:

- два клиента;
- Anarchy и Survival;
- AFK;
- обычный disconnect/reconnect;
- Combat Tag;
- Nether portal;
- `/spawn` и plugin teleport;
- rewarded skins;
- случайные золотые предложения;
- принятие на последних секундах;
- истечение предложения;
- отказ от рекламы;
- просмотр рекламы;
- отсутствие двойной выдачи;
- desktop;
- mobile;
- touch;
- настоящий рекламный SDK в черновике Yandex Games.

## Next work

Владелец проверяет Draft PR. Merge и production не входят в эту задачу.

## Git

База: `main` `ace9eaef`. PR #138 не сливался и не переносился. PR #168 не затрагивался.
