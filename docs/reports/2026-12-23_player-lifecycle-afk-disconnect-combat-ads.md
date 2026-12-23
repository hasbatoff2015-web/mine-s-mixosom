# Жизненный цикл игрока, AFK, disconnect, Combat Tag и реклама · 2026-12-23

## Goal

Собрать одну серверную модель Active / AFK / Combat Tag / Connection Lost и подключить interstitial + rewarded рекламу Яндекса без второй системы PvP-таймера, без клиентской защиты от урона и без переноса PR #138.

Этот follow-up исправляет слишком широкую фиксацию AFK-активности и возвращает rewarded-награду как серверное предложение случайного золотого инструмента.

Следующий follow-up закрывает оставшиеся AFK-дыры после отказа, восстанавливает клиент после неудачного claim и убирает гонку принятия на последних секундах.

Третий follow-up закрывает пустой pickup, отказ клана и рассинхрон accept/claim после потери ответа.

Четвёртый follow-up проверяет конкурентные clan actions: AFK смотрит на результат конкретного запроса, а не на общее `session.lastActionOk`.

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

Второй follow-up:

- `lastActivityAt` пишется только после успешной обработки. Отказ чата, команды, auction `viewSeq`, bow `renderTick`, меню, inventory и DM AFK не снимает.
- Неудачный claim закрывает локальную сессию того же `requestId`. Старый ответ не закрывает новое предложение.
- Клиент входит в `accepting` до ответа сервера и не шлёт `cancel` из-за локального таймера.
- TTL принятого claim увеличен до 120 секунд. SDK timeout остаётся 90 секунд.

Третий follow-up:

- `pickup` снимает AFK только если `collectFor` принял хотя бы один предмет. Пустой подбор, полный инвентарь и отмена `itemPickup` таймер не трогают. Частичный подбор считается успехом. Автосбор в tick не менялся.
- `handleClanAction` снимает AFK только при `lastActionOk`. Отказ прав, бизнес-отказ и отклонённый Promise таймер не сбрасывают. Успешное закрытие клана остаётся активностью.

Четвёртый follow-up:

- До исправления `finishClan()` читал общее `session.lastActionOk`. Параллельный успешный запрос мог оставить AFK даже после успеха другого запроса, а отказ мог увидеть чужой успех.
- `ClanService.handleAction()` теперь возвращает `boolean` или `Promise<boolean>` конкретного запроса. `WorldInstance.handleClanAction()` снимает AFK только по этому результату.
- Проверены сценарии: успех затем отказ; отказ затем успех; отказ, пока второй запрос ещё не завершился, AFK остаётся; два async в разном порядке завершения; оба отказа; отклонённый Promise, пока успешный запрос ещё не завершился, AFK остаётся; успешный `close` параллельно с отказом; реальный `deposit_treasury` параллельно с отказом или `refresh`. Отказ одного запроса сам AFK не снимает.
- Повторный аудит rewarded: повторный accept не продлевает TTL, cancel не снимает уже выданный предмет, потерянный claim повторяется тем же `requestId`, повторный claim не выдаёт второй стак, старый ответ не закрывает новую сессию, recovery останавливается после окончательного ответа или claim TTL, interstitial освобождается после ограниченных повторов.
- Потерянный accept повторяется тем же `requestId`. Повторный accept уже принятого предложения не продлевает TTL. Если подтверждения нет, клиент отменяет тот же id.
- Потерянный claim повторяется тем же `requestId`. Повтор после выдачи возвращает `already_claimed` и тот же `itemId` без второго стака. Cancel после выдачи предмет не откатывает.
- После reconnect сервер повторно подтверждает accepted offer. Interstitial держится на `accepting`, claim и открытой карточке. Если claim-ответ так и не пришёл, после ограниченных повторов interstitial освобождается, а клиент продолжает claim того же `requestId` до окончательного ответа или claim TTL.

## Changed files

Основные слои: `shared/playerLifecycle.ts`, `shared/protocol.ts`, `server/AnarchyServer.ts`, `server/WorldInstance.ts`, `server/services/playerActivity.ts`, `server/services/rewardedToolOffer.ts`, `src/core/Game.ts`, `src/ui/GameUI.ts`, `src/ui/rewardedToolOfferHud.ts`, `src/yandex/*`, persistence types/snapshot, tests, docs.

## Architecture decisions

- Состояния не являются взаимоисключающим enum.
- `CLIENT OWNS INTENT / SERVER OWNS RESULT`.
- Cadence предложения: 10 минут активной игры, не времени TCP/WebSocket.
- TTL принятия: 60 секунд серверного времени.
- TTL уже принятого рекламного запроса: `REWARDED_TOOL_CLAIM_TTL_MS = 120_000`. SDK callback timeout остаётся `AD_CALLBACK_TIMEOUT_MS = 90_000`.
- Клиентский `accepting` держит исходный `requestId` до ответа сервера или 5-секундного timeout.
- Набор предметов совпадает с `GOLD_TOOLS` в `tests/golden-tools.test.ts`.
- Случайный выбор делает только сервер.
- Выдача одноразовая и идемпотентная.
- Yandex `ysdk.adv.showRewardedVideo()` документирует только клиентские callback `onOpen` / `onRewarded` / `onClose` / `onError`. Подписанной серверной квитанции нет.
- Клиентский `onRewarded` не является доказательством, которое сервер может проверить сам. Модель ограничивает злоупотребление одним предметом на одно серверное предложение.
- Interstitial откладывается, пока видна карточка или открыта другая реклама.
- Старые сохранения с `rewardedPickaxeReceipts` загружаются в `rewardedToolReceipts`.

## Tests

Локальные команды, не GitHub CI. В репозитории нет `.github/workflows`.

Первый follow-up:

- `npx vitest run tests/server/player-lifecycle.test.ts tests/server/player-lifecycle-protocol.test.ts tests/player-lifecycle.test.ts tests/pause-overlay.test.ts`: 4 files, 43 tests, passed
- `npm run typecheck`, `npm run typecheck:client`, `npm run typecheck:server`: passed
- `npm run build`: passed

Второй follow-up:

- `npx vitest run tests/server/player-lifecycle.test.ts tests/server/player-lifecycle-protocol.test.ts tests/player-lifecycle.test.ts tests/pause-overlay.test.ts`: 4 files, 49 tests, passed
- `npm run typecheck`, `npm run typecheck:client`, `npm run typecheck:server`, `npm run check:boundaries`: passed
- `npm run build`, `npm run check:size`: passed, production build 21.49 MiB
- `npm test`: 7 failed / 4756 passed / 81 skipped. Пять падений совпали с актуальным `main` `ace9eaef`: `arrow-visual-cleanup`, `game-menu-gui` (нет PIL), `player-drop-distance`, `player-main-integration`, `ui-main-integration`. `cosmetic-pets` в полном прогоне упёрся в 5 с timeout и прошёл при изолированном повторе на ветке и на `main`. `release-deploy` упал без `dist/server` и прошёл после `build:admin` + `build:server`.

Третий follow-up:

- `npx vitest run tests/server/player-lifecycle.test.ts tests/server/player-lifecycle-protocol.test.ts tests/player-lifecycle.test.ts tests/pause-overlay.test.ts`: 4 files, 57 tests, passed
- `npm run typecheck`, `npm run typecheck:client`, `npm run typecheck:server`, `npm run check:boundaries`: passed
- `npm run build`, `npm run check:size`: passed, production build 21.49 MiB
- `npm test`: 5 failed / 4766 passed / 81 skipped. Все пять падений совпали с актуальным `main` `ace9eaef` и повторились при изолированном запуске: `arrow-visual-cleanup`, `game-menu-gui` (нет PIL), `player-drop-distance`, `player-main-integration`, `ui-main-integration`. Первый полный прогон дополнительно уронил `urgent-block-mesh` и `release-deploy`; оба прошли при изолированном повторе на ветке, `urgent-block-mesh` также прошёл на `main`. `release-deploy` требует `dist/admin` и `dist/server`, которых нет после одного только `npm run build`.

Четвёртый follow-up:

- `npx vitest run tests/server/player-lifecycle.test.ts tests/server/player-lifecycle-protocol.test.ts tests/player-lifecycle.test.ts tests/pause-overlay.test.ts`: 4 files, 58 tests, passed
- `npm run typecheck`, `npm run typecheck:client`, `npm run typecheck:server`, `npm run check:boundaries`: passed
- `npm run build`, `npm run check:size`: passed, production build 21.49 MiB
- `npm test`: 8 failed / 4764 passed / 81 skipped. Пять падений повторились при изолированном запуске и совпадают с прошлым follow-up на `main` `ace9eaef`: `arrow-visual-cleanup`, `game-menu-gui` (нет PIL), `player-drop-distance`, `player-main-integration`, `ui-main-integration`. В полном прогоне дополнительно упали `entities`, `anarchy-gameplay` и `release-deploy`; все три прошли при изолированном повторе. `release-deploy` в полном прогоне не нашёл `dist/admin`.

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
- Если cancel после accept-timeout тоже потерян, сервер остаётся в `accepted` до claim TTL, а reconnect повторно подтверждает то же предложение.
- Для старых receipt без `itemId` повторный claim отвечает `already_claimed` и не восстанавливает `itemId`.
- Auction `set_amount` / `set_price` по-прежнему считают правку открытой сессии активностью.
- Полный `npm test` на этой машине сохраняет пять падений, которые уже есть на актуальном `main`.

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
