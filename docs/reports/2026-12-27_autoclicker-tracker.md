# AutoClicker Tracker · 2026-12-27

Ветка `cursor/autoclicker-tracker-bf07` от `main` `a7cee1a7175d88613574887ec508e8eb853a789d`.

## Цель

Серверная observe-only система обнаружения автокликеров в PvP. Отслеживаются только автоматические ритмы физических нажатий. AimAssist, анализ прицела, макросы и поиск программ на устройстве игрока не входят в задачу.

Боевые правила, очередь `MeleeClicks`, `commandSeq`, `beforeInput`, `eyeAlpha` и таймлайн PvP не менялись.

## Результат

MegaCraft Online получил отдельный серверный AutoClicker Tracker. Он собирает подтверждённые PvP-попытки, считает клиентские и серверные интервалы раздельно, открывает объяснимые эпизоды `watch` / `suspicious` и показывает их во вкладке «Автокликер». Автоматических банов, киков и отмены ударов нет.

## Архитектура

Модуль: `server/anticheat/autoclicker/`.

- `types.ts` — события, статистика, кейсы.
- `config.ts` — предварительные пороги.
- `intervalStats.ts` — CPS, mean, median, stdev, CV, MAD, повторы, гистограмма.
- `detector.ts` — окна, качество данных, оценка 0–100.
- `tracker.ts` — кольцевой буфер, сессии, lifecycle.
- `store.ts` — память и PostgreSQL.
- `index.ts` — публичный интерфейс.

`WorldInstance` создаёт один трекер. Запись идёт из `attackSequenced()` после успешного `capturePendingMeleeAttack()`, если `pending.target.kind === 'player'`. Регистрация одна на `actionSeq`, до разрешения удара, поэтому промахи тоже попадают в выборку. Повторное разрешение pending-атаки событие не дублирует.

Не записываются мобы, вагонетки, воздух, spectator, мёртвые/отключённые игроки, дуэли на входе, режимы без PvP (`pvpAllowed`) и повтор `actionSeq`.

## Телеметрия

Клиент передаёт необязательное `clientClickAtMs` из `MeleeClicks.press()` (`performance.now()` в момент физического нажатия). Поле проходит `captureAttack()`, `attackMessageFromAttack()`, `ClientActionMessage` и `parseClientMessage()`. Некорректное значение отбрасывается и не отклоняет атаку.

Клиентская метка **недоверенная**. Сервер сравнивает только последовательные значения одной `connectionId`. Абсолютное клиентское время с серверным не сравнивается. Одной клиентской серии недостаточно для вывода.

Сервер в начале `attackSequenced()` фиксирует `performance.now()`, `tickNumber`, `actionSeq`, `commandSeq` и `connectionId`. Короткие интервалы считаются по монотонным часам, не по `Date.now()`.

## Batch-события

`MeleeClicks.drain()` может отправить несколько атак с одним `commandSeq`. Такие группы помечаются как batch. Серверные интервалы внутри группы и на её границах не используются для регулярности. Клиентские интервалы сохраняются отдельно и остаются недоверенными.

## Математика

Считаются CPS, средний и медианный интервал, стандартное отклонение, CV, MAD, MAD/median, доля интервалов около моды, доля почти одинаковых интервалов и устойчивость по нескольким окнам.

CPS — только контекст. 10, 15 или 20 CPS сами по себе не повышают оценку.

Статусы: `observing`, `watch`, `suspicious`. `reviewed` зарезервирован. Автоматического `confirmed_cheater` нет.

Пороги в `config.ts` предварительные и требуют калибровки на живых PvP-данных.

## Ложные срабатывания

Учитываются batch, пропуски и немонотонные клиентские времена, смена `connectionId`, короткий всплеск и нехватка выборки. Оценка не растёт только из-за высокого CPS, числа попаданий или нескольких атак в одном тике.

## Хранение

Каждое нажатие в PostgreSQL не пишется. В памяти: до 256 событий на сессию, ограниченные Map сессий и кейсов, очистка при disconnect.

Миграция `0013` `autoclicker_cases`: агрегаты эпизода, `evidence JSONB`, изоляция по `deployment_id`, `server_mode`, `world_id`. Upsert не чаще чем раз в 2 секунды на кейс. При остановке мира `flush()` дописывает последний отложенный агрегат. Без PostgreSQL работает только память процесса; такие записи не переживают перезапуск.

`admin_audit_log` для кликов не используется.

## Админка

Вкладка «Автокликер» отдельно от «Антидюп».

- `GET /admin/api/autoclicker/incidents`
- `GET /admin/api/autoclicker/incidents/:caseId`

Список: ник, playerId, режим, мир, статус, оценка, длительность, выборка, CPS, медиана, CV, MAD/median, повторы, время. Детали: клиентские и серверные интервалы, гистограммы, batch, качество данных, признаки, история оценки. Текст прямо говорит, что это наблюдение, не доказанный факт. При выключенном PostgreSQL панель показывает ограничение памяти.

Авторизация та же, что у остальных read-only маршрутов панели.

## Режим

Только наблюдение. Детектор не банит, не кикает, не режет PvP, не отменяет удары и не добавляет кулдаун.

## Проверки

Проверено 27 декабря 2026. Запуск команды не считался успехом: у каждой проверки ниже есть код завершения или явный итог Vitest.

- `npm run typecheck` — exit 0.
- `npm run typecheck:server` после правки `store.ts` — exit 0.
- `npm run check:boundaries` — OK.
- `npm run build:admin` — exit 0.
- `npm run build:server` после правки `store.ts` — exit 0.
- Обновлённые AutoClicker-тесты: `tests/autoclicker-detector.test.ts` 16/16, `tests/autoclicker-admin.test.ts` 4/4, `tests/server/autoclicker-tracker.test.ts` 7/7, `tests/admin-panel-ui.test.ts` 1/1, `tests/admin-panel-behavior.test.ts` 4/4, `tests/melee-action-intent.test.ts` 9/9. В том же прогоне упал только заранее существующий `tests/player-main-integration.test.ts`.
- Изолированный повтор: `tests/server/anarchy-server.test.ts` 33/33, `tests/server/anarchy-gameplay.test.ts` 35/35, `tests/server/migration-manifest.test.ts` 6/6, `tests/melee-action-intent.test.ts` 9/9. Всего 4 файла, 83 теста, exit 0.
- Повтор после последних правок store/detector: `tests/combat.test.ts` 50/50, `tests/server/pending-melee-lifecycle.test.ts` 10/10, `tests/server/pvp-game-feel-integration.test.ts` 3/3, `tests/server/stage5-admin-panel.test.ts` 3/3, `tests/server/database-lifecycle.test.ts` 6/6, `tests/server/player-actions.test.ts` 32/32. Всего 6 файлов, 104 теста, exit 0.
- Более ранний целевой прогон AutoClicker/протокол/миграции/админка: 8 файлов, 52 теста, все прошли. Более ранние регрессии PvP и админки: 8 файлов, 123 теста, все прошли.

`npm run test:server` завершился с кодом 1. Упали средовые проверки, которые так же падают на неизменённом `main` `a7cee1a7` в этой VM: `FsWorldStore` restart (лимит 5 с, фактически ~6.4–6.7 с), schematic restore timeout, `tick-load-flight`. AutoClicker-тесты в этих падениях не участвовали.

Полный `npm run test` завершился с кодом 1 за 1605303 мс. Vitest сообщил Failed Suites 1 и Failed Tests 44, плюс 2 unhandled timeout `onTaskUpdate`. Итоговой строки `Test Files` / `Tests` в логе нет. В списке падений нет AutoClicker-ассертов. Падения относятся к лимиту 5 с и perf-порогам на этой VM, отсутствующему PIL, Chrome-suite `online-menu-layout` и двум source-contract тестам, которые так же падают на `main`: `player-main-integration` ищет `session.playerVisual.setHeldItem(selected?.itemId)`, а в `main` уже стоит вызов с `getItemEnchantment(...)`; `ui-main-integration` ищет устаревший `action: 'recipe'`. Два серверных теста, упавшие только внутри полного прогона (`anarchy-server` mining welcome и `anarchy-gameplay` isolated give), в изолированном повторе прошли.

PostgreSQL integration в этой среде не выполнялся: `FC_TEST_DATABASE_URL` не задан. Миграция `0013` проверена unit-тестами манифеста и checksum.

## Ограничения

- Пороги не калиброваны на реальных игроках.
- Клиент может не прислать или подделать `clientClickAtMs`.
- Сильный сетевой джиттер снижает качество серверных интервалов.
- Человек с очень ровным ритмом теоретически может попасть в `watch`.
- In-memory режим теряется при рестарте.
- Нет кнопки «проверено» и нет санкций.

## Git

`main` не изменялся. Merge и deploy не выполнялись.
