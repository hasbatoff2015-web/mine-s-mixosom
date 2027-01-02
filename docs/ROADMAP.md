# Roadmap

## AutoClicker automatic temporary bans · 2026-12-27

- [x] Добавить Enforcement Policy, миграцию `expires_at` и временный бан на 30 минут, выключенный по умолчанию.
- [x] Сделать PostgreSQL источником срока бана, восстанавливать evidence из аудита и не ослаблять high-confidence пороги через ENV.
- [x] Классифицировать неизвестный COMMIT по типу ошибки и кодам драйвера, адресно восстанавливать evidence текущего автобана и не показывать ложную синхронизацию кэша.
- [x] Исправить ложные отказы enforcement: lifetime-телеметрия, batch-группы, rolling-сегмент и диагностика причин в Admin UI.
- [x] Перестать считать одинаковый `commandSeq` транспортным batch, считать три строгих evaluation и писать DEV-диагностику в серверный журнал.
- [x] Требовать 90% полноты серверных интервалов и писать audit evidence high-confidence отдельно от detector observation.
- [x] Добавить раздельные ворота диагностики, observe-only robust-модель и DEV-only захват интервалов без ослабления санкционных порогов.
- [x] Дать администратору DEV экспорт interval trace и фиксированные маркеры ручного/автоматического участка.
- [x] Согласовать DEV interval trace с `usableInterval()`, pairwise-причинами, bounded session lookup и порядком маркеров.
- [ ] Провести ручную проверку реального AutoHotkey-сценария на DEV по серверному журналу. Unit-тесты этот сценарий не закрывают.

## Бонус за подписку MAX · 2026-12-27

- [x] Встроить карточку акции в существующее Escape pause menu, не меняя основные действия.
- [x] Начислять 25 Мегакоинов один раз через авторитетную экономику PostgreSQL и legacy JSON.
- [x] Требовать серверное ожидание 10 секунд после «Открыть MAX» и сохранять campaign `max-subscription-250-v1` для прежних получателей.
- [x] Выровнять ширину карточки с кнопками паузы и скрыть визуальный отсчёт, оставив разблокировку только после серверного `available`.
- [x] Не проверять подписку MAX и не подключать MAX Bot / MAX API.
- [x] Задать реальный `VITE_MAX_CHANNEL_URL=https://max.ru/channel_megacraft` для production и local dev.
- [ ] Провести ручной QA на DEV после разрешения на выкладку.

## AutoClicker Tracker · 2026-12-27

- [x] Добавить observe-only серверный трекер ритма PvP-кликов, миграцию `0013` и вкладку «Автокликер».
- [ ] Откалибровать предварительные пороги на реальных PvP-выборках. Санкции не включать без отдельной задачи.

## Жизненный цикл игрока · 2026-12-23

- [x] Ввести общие таймеры AFK, disconnect grace, Combat Tag 15 с и interstitial 10 мин.
- [x] Показывать AFK и «Потеряна связь» через существующий nameplate, не смешивая `connectedPlayers()` с видимыми призраками.
- [x] Развести обычный disconnect, Anarchy combat logout, Survival combat logout, AFK kick и shutdown.
- [x] Подключить interstitial и rewarded common skin через существующий Yandex SDK, без sticky banner.
- [x] Отключить старую выдачу только `golden_pickaxe` без серверного offer.
- [x] Вернуть Rewarded Golden Tools Offer: 10 минут активной игры, 60 секунд на принятие, серверный случайный золотой инструмент, одноразовая выдача.
- [x] Исправить AFK: служебные, повторные и отклонённые пакеты не считаются активностью.
- [x] Закрывать rewarded-сессию после любого окончательного claim-ответа и не отменять accept из-за локального таймера.
- [x] Не снимать AFK пустым pickup и отказом клана; восстанавливать потерянный accept/claim по тому же `requestId` без второй выдачи.
- [x] Снимать AFK только по результату конкретного clan action, даже если запросы одного игрока завершаются параллельно.
- [x] Синхронизировать remote AFK и Connection Lost через кэш presence и полные snapshots, без возврата устаревшего статуса из differential stream.
- [x] Поднять только трёхстрочный nameplate и выровнять интервалы ника, HP и статуса, не отключая depthTest.
- [ ] Провести ручной QA на двух клиентах, desktop/mobile и черновике Яндекса.
- [ ] Включить серверную проверку владения скинами отдельным rollout, не ломая уже сохранённые образы.

## Клановая прогрессия · 2026-12-20

- [x] Добавить уровни, задания, казну, содержание, оформление и знамёна в существующий `ClanService`.
- [x] Исправить учёт недельных чанков, последовательное закрытие пропущенных недель, идемпотентность казны и рассылку знамён.
- [x] Засчитывать ресурсы только после приёма в инвентарь и привязать активное время к членству в клане.
- [x] Исправить идемпотентность казны и знамён, исключить `/give` из ресурсных заданий и учитывать дистанцию меньше метра.
- [x] Не отбрасывать повторный проход по тому же маршруту при учёте клановой дистанции.
- [x] Довести адаптивность окна клана: вкладки, подсказки, смена размера и короткая высота экрана.
- [x] Разделить режим игрового HUD и размеры окон, проверить гибридный ввод и ручной выбор управления.
- [x] Собрать шапку и четыре раздела [экрана клана](reports/2026-12-21_clan-screen-and-controls.md), проверить обе роли и обновление казны в Chrome.
- [x] Привязать сетку главного меню к эффективному управлению. Отделить [публичный просмотр клана](reports/2026-12-22_public-clan-and-root-menu.md) от управления, проверить состав и состояния вступления.
- [x] Объединить ветку с актуальным `main` без потери клановой системы и изменений `main`. [Отчёт](reports/2026-12-23_clan-main-integration.md).
- [ ] Проверить вкладки клана, казну и знамя на базе вручную на DEV после разрешения на выкладку.

[Отчёт](reports/2026-12-20_clan-progression-treasury-quests-banners.md)

## До публикации

- [x] Показать краткие [описания неочевидных предметов](reports/2026-12-27_item-descriptions.md) в существующей подсказке, отдельно от жёлтых отметок уникальности, зачарования и аукциона.
- [x] Добавить внутриигровой экран [вики MegaCraft](reports/2026-12-25_in-game-wiki.md) в настройки, без серверных запросов и без изменения клиентских параметров.
- [x] [Растительность и тростник](reports/2026-12-22_vegetation.md): новые силуэты, проверка стадий и стыков на границе секций, отдельная иконка, снято исключение в проверке SHA-256. Тростник укладывается в исходный бюджет полигонов; замеры включают берег и плотные посадки.
- [ ] Проверить права на публичную раздачу исходников и коммерческое использование по реестрам, включая скриншоты старых версий.
- [ ] Отдельно согласовать очистку истории, релизных вложений и кэшей. Геометрия специальных предметов остаётся отдельной задачей.

## Стыки граней инструментов · 2026-12-21

Готово — стыки граней всех 36 инструментов проверены в движении с MSAA, с зачарованием и без него. Для остальных предметов сохранён прежний генератор по умолчанию.

## Контуры инструментов · 2026-12-21

- [x] Обновить контуры пяти семейств инструментов, титановых вариантов и Меча Бога. Проверить торцы, хват и зачарованные варианты.

## Бар сундука события · 2026-12-21

- [x] Показать оранжевый и зелёный бар сундука события в радиусе 100 блоков от точки `/events bar`.
- [x] Отдавать приоритет бару босса, если игрок рядом с ареной.

[Отчёт](reports/2026-12-21_event-chest-bar.md)

## Броня MegaCraft · 2026-12-20

- [x] Обновить пять игровых комплектов, иконки и совместимость со Slim, сохранив 9 вызовов отрисовки на комплект без зачарования.

- [x] Детализировать рубин и четыре его иконки. Проверить скины на обеих моделях, восстановить недостающие пиксели и закрыть случай смены разметки рук тестом.

- [x] Скорректировать контраст и кромки всех материалов кроме титана, сверить текстуры с иконками и исходной прозрачностью.

## Ребаланс экономики · 2026-12-20

- [x] Убрать денежные награды за добычу блоков и AutoMine, зафиксировать выплаты за мобов и ввести атомарную комиссию аукциона 2%.
- [ ] Проверить продажу и историю аукциона вручную на DEV после разрешения на выкладку.

[Отчёт](reports/2026-12-20_economy-rebalance-no-mining-reward-auction-fee.md)

## Титановый мутант · 2026-12-20

- [x] Обновить Титанового мутанта по варианту A, синхронизировать удары и добавить ярость, перегрузку и финальный звук.

[Модель, видео и проверки](reports/2026-12-20_titan.md)

## Овца, корова и кабан · 2026-12-20

- [x] Слегка индивидуализировать модели и походку овцы, коровы и кабана без смены хитбоксов и механик.

[Ракурсы и проверки](reports/2026-12-20_passive-mobs.md)

## Ночной паук · 2026-12-19

- [x] Обновить Ночного паука по варианту A и добавить прыжок в начале боя, от которого игрок может увернуться.

[Модель, видео и проверки](reports/2026-12-19_night-spider.md)

## Костяной лучник и Страж Пекла · 2026-12-18

- [x] Обновить Костяного лучника по варианту C и Стража Пекла по варианту D.

[Ракурсы и проверки](reports/2026-12-18_bone-archer.md)

## Каталог и картины · 2026-12-18

- [x] Обновить названия RU/EN, сохранить восемь дизайнов картин, убрать единичный кирпич и проверить старые сохранения.

[Отчёт и совместимость](reports/2026-12-18_content-refresh.md)

## Удаление кожаной брони · 2026-12-18

- [x] Удалить кожаную броню и проверить совместимость старых сохранений, возвратов и аукциона.

[Совместимость и проверки](reports/2026-12-18_leather-armor-removal.md)

## Крафт и интерфейс · 2026-12-17

- [x] Объединить интерфейсы крафта, обновить рецепты, добавить подсказки и бесшумное приседание.
- [ ] Проверить звуки и интерфейс вручную на DEV после разрешения на выкладку.

[Изменения рецептов и проверки](reports/2026-12-17_crafting-and-interface.md)

## Дополнение звукового пакета · 2026-12-17

- [x] Интегрировать пять исходников из `sounds mine.zip` и проверить звук в одиночной и сетевой симуляции.
- [ ] Оценить баланс на DEV в наушниках и на динамике телефона.

[Обработка и проверки](reports/2026-12-17_sound-pack-events.md)

## Звуковой пакет · 2026-12-14

- [x] Заменить семплы каталога подходящими файлами из архива, сохранив события, громкость, высоту, позиционирование и условия воспроизведения.
- [x] Пять вариантов `combat.hit`, отдельный взрыв TNT на единственном событии `explosion`, один моно `click`.
- [x] Поставлять моно MPEG-1 Layer III. Vorbis в сборку не класть.
- [x] Снять цифровую тишину с краёв и выровнять пик около −3 dBFS. Смещение старта оставить только у Totem.
- [x] Удалить заменённый `combat_hit.mp3` из `public/audio/sfx/`. Процедурный генератор не перезаписывает папку.
- [x] Рычаг: только `redstone.click`. Кнопки главного меню и паузы: отдельный `ui.click` без дубля. Песок тише на 20%.
- [ ] Прослушать пакет в игре на desktop и телефоне. Слияние и деплой не делались. [Отчёт](reports/2026-12-14_sound-pack-replacement.md).

## Связность V6 · 2026-12-16

- [x] Измерить [сети, проходы от поверхности и частоту находок](reports/2026-12-16_cave-v6.md), проверить вход со старой сборки и миграцию V5.
- [ ] Пройти входы alpha и juliet с обычным освещением, проверить старые постройки над изменившимися пещерами на тестовой копии.

## Баланс руд V5 · 2026-12-16

- [x] Сравнить [видимые жилы на маршрутах V3, V4 и V5](reports/2026-12-16_ore-v5.md) для шести ресурсов и убрать подавление возле воздуха.
- [x] Проверить неизменность пещер V4, сохранения и отказ при подключении старого клиента.
- [ ] При ручной приёмке оценить редкие жилы на глубоких маршрутах с обычным освещением.

## Контроль перед слиянием PR #158 · 2026-12-16

- [x] Интегрировать V4, сверить результат [с main на 26 seed](reports/2026-12-16_server-v4.md), проверить перенос V2/V3, повтор PvP и сравнить CPU при интенсивной генерации.
- [x] [Разобрать перелёт, освещение лавы и p99 при 3×200](reports/2026-12-16_server-closeout.md). Устранены повторная генерация между ручными тиками и лишние пересчёты в тёмных пещерах.
- [ ] Подтвердить пределы 50/80 мс при перелёте без повторных попыток. Разобрать [оставшиеся ошибки общего набора](reports/server-closeout/checks.csv) отдельно от оптимизации.
- [ ] Подтвердить устойчивую доставку и сохранения на изолированном [распределённом стенде](MULTIPLAYER_SCALING.md) с отдельным генератором и целевым VPS.

## Worldgen V4 · 2026-12-15

- [x] Заменить шумовую маску пещер на карверы: тоннели, ветки, noodles, камеры и редкие колонны.
- [x] Сохранить непрерывность на границах чанков и отрицательных координатах.
- [x] Снизить фактическое число алмазов и титана отдельными RNG-потоками и весом по высоте.
- [x] Оставить `WORLD_SCHEMA_VERSION` и перенос построек при `WORLDGEN_VERSION = 4`.
- [ ] Пройти три сида в игре камерой: развилки, редкая большая камера, алмаз на глубине, сохранение старого мира.

## Проверка перед запуском на V3 · 2026-12-15

[Итог цикла](reports/2026-12-15_server-final.md). До решения о слиянии разобрать оставшиеся ошибки тестов. До утверждения вместимости сравнить 0c39f0c9 и итоговую сборку на изолированном EPYC 7763 4 vCPU / 8 ГБ с независимыми генераторами. На каждом из трёх миров проверить 100 и 150 активных игроков, отдельно cold/warm explore, массовый бой и продолжительное сохранение. Учитывать частоту входа, доставки, хвосты задержек, пропуски и память по каждому миру. Пик 3×200 оценивать только после стабильного 3×150.

## Приоритет запуска · 2026-12-15

[Испытания на EPYC 9554 и изменения сервера](reports/2026-12-15_tick-delivery.md) завершены. Следующий контроль — [две машины](DISTRIBUTED_LOAD.md#сравнение-на-4-vcpu-после-изменения-планировщика) с игровым EPYC 7763, 4 vCPU, 8 ГБ. Сначала 3×100, 3×150 и 3×200, затем длительный тест при устойчивой нагрузке. Цель 3×300 остаётся долгосрочной. Для решения о запуске учитывать доставку, очередь и ACK, потерю времени, цикл P95 и CPU всей машины по каждому прогону.

## Распределённые испытания · 2026-12-14

[Стенд с удалённым VPS и несколькими процессами ботов](DISTRIBUTED_LOAD.md) подготовлен. До следующей оптимизации провести лестницу в один и три мира на тестовом Selectel, проверить узкие места генераторов и SSH, повторить пограничные ступени с длительным удержанием нагрузки.

## Стоимость симуляции · 2026-12-14

Проверить [профиль CPU](reports/2026-12-14_multiplayer-architecture.md) на выделенных физических ядрах с радиусом 4 и подтверждённым вводом. Следующие эксперименты — ограниченная предгенерация чистого рельефа, резидентность чанков и репликация плотных арен с измерением всех доставленных состояний. Цель 3×300 при 20 TPS остаётся открытой.

## Экономика мультиплеера · 2026-12-14

- [x] Сравнить двоичные кадры, JSON и deflate, внедрить гибрид 5/2 и проверить 91 сценарий боя.
- [x] Разделить нагрузки сервера и ботов, оценить бытовые сценарии, плотные группы, фермы и три одновременных мира. [Результаты](reports/2026-12-14_multiplayer-efficiency.md).
- [ ] Вынести генераторы с игрового узла. Проверить доставку 20 Гц при толпе, стоимость writev, хвосты сохранения и задержку на точной копии Selectel. Сравнить только после проверки полноты действий и подтверждений.

## Масштабирование · 2026-12-14

- [x] Изолированный WebSocket-стенд, разделение данных, AOI, восстановление дельт, ограничение очередей и затрат стриминга.
- [ ] Подтвердить на выделенных генераторах запас сервера при 300 активных игроках, P99 действий и кадров на целевых устройствах.
- [ ] До допуска 900 пользователей проверить три нагруженных мира с общей БД и реальным каналом. [Повторение](MULTIPLAYER_SCALING.md).


## Окно обмена · 2026-12-16

- [x] Выбор количества и ячейки обмена, серверный возврат курсора, проверка сделки через два WebSocket.
- [ ] Проверка обмена на DEV с сенсорными устройствами и рабочим хранилищем монет.

[Отчёт и проверки](reports/2026-12-16_trade-window.md)

## 2026-12-16 · Touch layout

- [x] Remove the 520 px switch for landscape touch panels and measure space beside the hotbar and offhand.
- [x] Test long names and focused fields with reduced visual viewport height.
- [ ] Check native keyboards, touch ergonomics and the actual Yandex Games host on DEV.


## 2026-12-15 · Responsive UI experiment

- [x] Share the window layout decision across TypeScript and CSS, ignore host frame width and test the auction through live resizes.
- [ ] Check the actual Yandex host, mobile keyboard, notches and browser zoom on real devices.
- [x] Review the 520/521 px touch transition and the space reserved for coordinates and status icons on small screens.

## 2026-12-15: Auction slots, door support power, UI scale

- [x] A lever or button on the block beside a door powers that door. A block farther away does not.
- [x] `/ah` uses inventory slots, shows the player's own lots, and blocks buying them on the server.
- [x] Unit price keeps two decimal digits. The lot total stays an integer coin amount.
- [x] A newer catalog request wins over an older reply.
- [x] HUD chrome shares `resolveHudScale`. Notices share one stack above the hotbar.
- [ ] Manual pass on DEV: closed house, diagonal lever, auction on a phone, browser zoom 80–125% and a short window. Not deployed.

## 2026-12-13: Gameplay fixes and auction marketplace

- [x] Hostile mobs acquire a target only with line of sight, keep a short last-seen memory, and drop a chase that makes no progress.
- [x] Ground mobs and pets avoid lava and pits deeper than one block. Route probes are cached and do not generate chunks.
- [x] Pressure plates use a hitbox intersection. A player standing on the block above no longer triggers the plate.
- [x] Oak doors follow levers, buttons, plates, and adjacent redstone dust. Both halves stay together. Manual use remains.
- [x] Dropped items spin and bob on the client only.
- [x] Default FOV is 85. Saved values stay.
- [x] Active water climb settles at 1.32 m/s. Lava and horizontal swim stay.
- [x] `/ah` catalog, my lots, and personal history use server-side filters. The existing anti-dupe path is unchanged.
- [ ] Live manual pass of the new mob behavior, doors, swim, and auction screens. Not deployed. PR #156 was not modified.

## PvP · 2026-12-13

- [x] Этап 2. Отдельные клики и касания, выбор в показанном кадре, реконструкция глаз и негативные проверки сервера. [Отчёт](reports/2026-12-13_pvp-hit-registration-stage2.md).
- [x] Этап 3. Адаптивное воспроизведение, проверка источника позы, ранняя отправка PvP и объединение пропусков. [Отчёт](reports/2026-12-13_pvp-network-sync-stage3.md).
- [x] Этап 4. Мгновенный локальный взмах на RAF, плавный автомат взмахов при высоком CPS, авторитетное подтверждение урона по `actionSeq`, дедупликация звуков, сдержанные крит-искры и синхронизация `hurt flash` с отображаемым knockback. [Отчёт](reports/2026-12-13_pvp-combat-game-feel-stage4.md).
- [x] Этап 5. Походка от пройденного пути, читаемые стрейфы и шаг назад, ограниченный доворот корпуса, сброс цикла на knockback. [Отчёт](reports/2026-12-13_pvp-player-animation-stage5.md).
- [x] Этап 5.1. Обычная скорость `5.612` блока/с и шаг `2.4` рад/блок после живого PvP. [Отчёт](reports/2026-12-13_pvp-speed-and-gait-stage5-1.md).
- [x] Этап 7. Совместимость сборок, пауза ввода при глубокой очереди, учёт урона и часть диагностики. V12 не входит. [Отчёт](reports/2026-12-13_pvp-audit-fixes-stage7.md).
- [x] Этап 7.1. Фронт прыжка в паузе очереди, эпоха эффекта удара, показ экипировки по `renderTick`, поведенческий `pickAim`, счётчик импульсов. [Отчёт](reports/2026-12-13_pvp-final-fixes-stage7-1.md).
- [ ] Ручные дуэли и решение по различию флага sprint на телефоне и ПК — после технического аудита. Это изменение баланса, в этапе 5 не делалось.

## 2026-12-11: Announcement boards

- [x] Operator-only `announcement_board`, 4×3 wall object, HTTP image publish, live socket invalidation, per-world files.
- [x] Ordinary players see the picture in the world. Right-click opens the editor for an operator only. Collectible paintings stay on their own renderer.
- [x] Image decode runs on a worker thread. Publish persists the catalog before deleting the previous file. The wood frame is one mesh. Active textures stay inside a 64 MiB estimate.
- [x] Headless Chrome measured 0/1/5/20 boards (draw calls 0/2/10/40, display 60 fps vsync). A 2048×1536 sync decode stalled a 20 ms timer for about 500 ms; the worker path kept the timer.
- [x] Synchronized with the merged Soft Natural pack, release-tested, and included in PR #154. Not deployed; production nginx and a Yandex Games origin were not exercised live.

## 2026-12-11: Soft-natural texture-pack experiment

- [x] Start from current `main` without inheriting the rejected texture experiment.
- [x] Map all 86 requested runtime paths to nine supplied sprite sheets with a deterministic nearest-neighbor importer.
- [x] Preserve runtime dimensions and alpha masks; keep ten vegetation sprites unchanged where the supplied silhouettes do not align.
- [x] Keep biome tint compatibility for grass tops and oak leaves and verify atlas registration, crop alpha, and related rendering contracts.
- [x] Produce a full before/after contact sheet and a machine-readable import report.
- [x] Integrate all 39 prepared part-two textures, including corrected ores and the ten previously skipped vegetation sprites.
- [x] Preserve exact alpha, dimensions, sign/torch UV contracts, biome/redstone tint bases, and a total of 110 changed runtime PNGs against `main`.
- [x] Make first-part reruns leave all 15 part-two replacements untouched.
- [x] Integrate the ten part-three runtime replacements while preserving every existing path and image dimension.
- [x] Build the eight-frame fire strip only from the two dedicated fire sheets; leave the single special-sheet fire cell unused.
- [x] Preserve bed/chest/lantern UV layout, non-fire alpha masks, and the 32-frame water / 20-frame lava strip dimensions without renderer changes.
- [x] Sample sky and block light onto every chest root so normal, portal, and event chests are not stuck at full brightness.
- [x] Replace the part-three chest sheet and glowstone from the part 3.2 sources, keeping the chest alpha mask, UV grid, 12×10 lock, 32×32 glowstone, and glowstone emission 15.
- [x] Integrate the 14 part-four food sprites at 32×32 with hard alpha, using the existing generated-item mesh. Poses, scale, thickness, and food gameplay stay unchanged.
- [x] Integrate the 42 part-five sprites: 41 item icons plus the minecart UV, with bow grips aligned, buckets sharing one footprint, and the minecart alpha mask unchanged.
- [x] Part six: separate bow icon, aligned potions, ruby and titanium ingots, arrow icons, grayscale grass, full-cell cobweb, chest lid trim, and one crafting-table side texture.
- [x] Recolor the 35 tool icons in place. Silhouettes stay on the original alpha masks.
- [x] Replace six hostile mob sheets. Zombie faces are fitted onto the original 64×64 UV grid. Alpha masks stay.
- [x] Replace peaceful mob sheets and give wolves two saved coats without a new mob kind.
- [x] Owner-approved PR #155 is merged. PR #154 keeps all 235 changed runtime PNGs and adds the accepted darker grass-only tint without changing foliage. Not deployed.

## 2026-12-05: Unified game menu redesign

- [x] Apply one dark forged-panel and lime-accent visual system to the main menu and every pre-game submenu.
- [x] Keep the main background clear and subtly animated; blur and dim it on inner screens with reduced-motion support.
- [x] Enlarge server, world, settings, controls, creation, and skin-selection windows while retaining responsive bounds.
- [x] Preserve character preview/rotation, skin flow, world operations, settings, server status/connect, authentication, and navigation callbacks.
- [x] Add deterministic dev QA scenes and Chrome geometry coverage for the redesigned screens.

## 2026-12-05: Claim interaction and dimension hardening

- [x] Server-authoritative protection covers every implemented interactive block, direct container packets, stale container sessions, bucket mutations, direct fire, and TNT priming.
- [x] Overworld and Nether claims, containers, furnace sync, selection state, sign editing, boundaries, and exploded anchors use their authoritative dimension.
- [x] One denial notice is emitted per held attempt; exact red Russian messages and 1.5 px claim wires are covered by regression tests.
- [ ] Not merged. Not deployed.

## 2026-12-03: Dimension-aware AutoMine and holograms

- [x] An AutoMine created in the Nether stores `worldId:nether`. Fill, reset, restore, and lighting use that world. An overworld player at the same coordinates is not evacuated.
- [x] A hologram created in the Nether is sent only to Nether players. Delete and move from the other dimension leave the record in place. A record with no `worldId` stays in the overworld.
- [ ] Not merged. Not deployed.

## 2026-12-02: Enchanting table

- [x] One `metadata.enchantment` id per item. No levels, books, anvil, or bookshelves.
- [x] Shapeless table recipe: 1 mithrite ingot (smelt one mythril ore), 5 enchantment shards, 5 obsidian.
- [x] Server transaction spends shards and flowers and writes the enchantment. Replay of the same request does not spend again.
- [x] Durability, sharpness, fire aspect, efficiency, magnetism, protection, and fireproofing change the existing combat, mining, and damage paths.
- [x] Integrated with V6, server-authoritative PvP and interpolated equipment updates. The table uses block ID 189.

## 2026-11-15: Referral menu UI

- [x] Friends and `friends-invites` call the referral screen «Бонус за друга». Clan invitations keep «Приглашения».
- [x] Those two screens use a smaller body padding and tighter groups. The referral list no longer keeps an empty minimum height.
- [x] The Anarchy note and the Yandex ID warning are not rendered. The copy-link button stays hidden until a real URL exists, including one filled from the Yandex SDK.
- [ ] Not merged. Not deployed.

## 2026-11-12: Operator transcript `/chat`

- [x] `/chat <nick1> <nick2>` is server-gated to OP and opens a read-only menu of one stored direct-message pair.
- [x] The view uses the saved censored text, works for offline players, and does not send, edit, or mark the conversation read.
- [ ] Not merged. Not deployed.

## 2026-11-10: Daily login rewards

- [x] One `DAILY_REWARD` source per player, Moscow date, economy scope, and deployment. The ledger insert and the balance update commit together.
- [x] Streaks reset after a missed Moscow day and stay on the last configured amount. Online players are checked about every 10 seconds.
- [x] `/dailyreward` edits the per-mode series without a restart. The feature ships disabled. JSON mode does not pay.
- [ ] The owner enables it on DEV and checks Anarchy, Survival, and Peaceful. This branch does not change production.

## 2026-11-09: Referral reliability

- [x] Reward phase writes are serialized per player. A stale snapshot cannot overwrite a newer `revision`.
- [x] One starter-kit delivery runs at a time. PostgreSQL is marked claimed only after the inventory save succeeds.
- [x] Two accepts of the same invitee return one `accepted` and one `already`.
- [x] A failed join reloads the activity tracker without a reconnect. The outage gap is not credited.
- [x] Monitored kit items are credited once in the resource ledger and replayed after restart. Their keys are not evicted by the ordinary 500-key window.
- [x] A stale reward read cannot replace a newer in-memory phase. Shutdown saves a reward created by the final activity flush.
- [ ] Yandex draft and the production migration remain for the owner. This branch does not deploy.

## 2026-11-08: Referral program

- [x] Server-owned referral code, Yandex `payload=ref_CODE`, and an explicit accept.
- [x] Three hours of active play qualify one invitee once. AFK, a held key, and a camera turn do not.
- [x] Three qualified friends grant VIP for 7 days. Five grant PREMIUM for 7 days. Each milestone once.
- [x] Paid ranks stay stored. The effective rank is the higher of the paid grant and the active referral grant.
- [x] `referral_starter` uses the existing kit store. A missing or empty kit stays pending. The receipt is saved with the inventory.
- [x] Friends menu keeps requests, chat, and teleport, and adds «Приглашения».
- [ ] The owner checks the Yandex draft, `FC_YANDEX_GAME_URL`, and the production migration `0011`. This branch does not deploy.

## 2026-11-04: Automatic Yandex identity

- [x] An authorized Yandex player is recognized on connect. No pause button binds the character. An unauthorized player stays a browser guest.
- [x] The server links the current guest or resumes the linked UUID. A second character is not created for the same signed id. Conflict asks which character to open.
- [x] `isAuthorized()` stays a client hint. The server accepts only a verified signed `uniqueID`. Referral rewards stay off.
- [x] A reconnect of an online player keeps one slot if the old socket drops during preparation.
- [x] `fc-backup.sh` strips a trailing CR and does not use `grep -q` on the manifest listing.
- [ ] The owner still checks the Yandex draft and replaces `/usr/local/sbin/fc-backup` on the next agreed deploy. This branch does not deploy.

## 2026-11-03: Yandex resume fail-closed

- [x] Welcome and the guest session token are sent only after the matching proof reservation is consumed.
- [x] A legacy `0009` text hash blocks that proof. New receipts use the canonical fingerprint. Cleanup stays inside one deployment, mode, and world.
- [x] Loopback is not a shared player limit. The verified subject limit uses `uniqueID`. `auth_link.requestId` is correlation only.
- [x] An already online player can replace that session on a full server without taking a second slot.
- [ ] Live PostgreSQL and the Yandex draft are still for the owner. Not merged. Not deployed.

## 2026-11-03: Yandex ID link and resume

- [x] Signed player proof is checked with HMAC-SHA256. `data.uniqueID` must match `data.id`. A client `verified: true` still cannot bind a player.
- [x] LINK uses the connected session. RESUME loads the linked UUID and does not create a guest. The same proof can resume once per deployment.
- [x] `issuedAt` older than 10 minutes or more than 2 minutes ahead is rejected. Auth stays off without the flag, secret, and PostgreSQL.
- [x] A later join lease wins. Stale cleanup uses the connection id captured at publish.
- [x] Server list has «Войти через Яндекс». The pause button «Привязать Яндекс ID» from this pass was removed on 2026-11-04.
- [ ] Live check inside the Yandex draft is still for the owner. Referral rewards are not included. Not merged.

## 2026-11-01: Chat limits, teleport cooldown, PvP timer, post-teleport safety

- Server timestamps own chat (3s), shared teleport (5s), PvP (10s) and personal safety (20s, not after spawn).
- Profanity dictionaries live in `server/data/chat-profanity-ru.json` and `server/data/chat-profanity-en.json`.
- The PvP badge is display-only. Direct messages use the same 3-second cooldown and are censored before they are stored.

## 2026-10-28: Integrate PR #129 with current main

- [x] Integration branch from `origin/main` `6c402836`, merge of PR #129 `c90d78d`, no rewrite of either history.
- [x] A settled seller purchase is stored in `buyers.json` and does not depend on the 100-line economy history. The same UUID does not debit again after that history is trimmed. A repeated UUID with a different player, item, quantity, or total is rejected.
- [x] Concurrent buyer gets `SELLER_BUSY_ERROR`. A failed debit grants nothing. Crash recovery grants a charged reservation once.
- [x] Protocol keeps `role`, `stock`, and `clientRequestId`. Claim kick stays on `playerId` and keeps `data-menu-context`.
- [ ] Not merged to `main`. No production deploy and no production or DEV migration.

## 2026-10-25: Mobile touch, menu chrome, auction back

- [x] Separate usable and breakable block facts. Hold mines a crafting table, furnace, or chest. Tap still opens it.
- [x] Creative catalog: vertical swipe scrolls, tap still grants one item, regular slot drags stay.
- [x] Buyer NPC joins the mobile use ray through the existing `buyer_interact` send.
- [x] Emote HUD control is a button and drives the existing wheel. Z stays on the keyboard.
- [x] Game-menu and trade chrome keeps back and close inside the panel. Auction back follows the server parent.
- [x] The same screen patches around the focused field. Trade money stays one DOM node. Donate text stays at least 12px.
- [ ] Not merged. A physical phone pass is still for the owner. Headless Chrome checked the menu rects and donate font sizes.

## 2026-10-25: Seller mode on buyer NPCs

- [x] Same `BuyerService` / `buyer` plugin. `role: seller` sells one item for Megacoins; missing role stays a buyer.
- [x] Admin GUI mode and unit price. `/buyer create seller <name>` creates a seller. `/buyer create <name>` stays a buyer.
- [x] Server purchase checks price, balance, and inventory room before withdraw. Seller stock is unlimited and is not decremented. `TRADER_PURCHASE` uses `pairId`. Owed items land in `returns` before the live inventory.
- [x] A saved `stock` value is left in place and does not limit sales. A paid journal row delivers the items once. The seller window has no «Количество» line.
- [ ] Live in-game click-through of the seller window was not run in this environment.

## 2026-10-13: упрощённый план админки

Дальше только маленький контур для двух равных администраторов. Не делаем IAM, роли модераторов, автобаны, графы расследований, живой межмирный реестр предметов, движок отката и отдельные сервисы.

- [x] Stage 4: закрытый вход двух равных администраторов. Слушатель только на `127.0.0.1`, личные токены, короткие сессии. Панели ещё нет. Draft PR **#129**.
- [x] Stage 5: маленькая панель на loopback — игроки, экономика, антидюп, журнал, статус сервера. Черновик, не влит. Draft PR **#129**.
- [x] Stage 6: VPS готовит архив трёх миров и дампа PostgreSQL, хранит 3 последние копии, владелец скачивает их сам. Таймер в репозитории, на VPS не включён. Черновик, не влит. Draft PR **#129**.
- [x] Stage A: гостевой `playerId` переживает новую вкладку и обычный перезапуск. Неизвестный ключ замену не создаёт. Отмена входа и зависший статус нового UUID не создают. Слоты браузера разделены по миру. Привязка Яндекса не делалась. Draft PR **#129**.
- [x] Stage B: в PostgreSQL есть реестр `player_identity_links` для уже проверенного внешнего id и существующего UUID. Вход через Яндекс и смена устройства не сделаны. Это Stage C. Draft PR **#129**.
- [ ] Stage C: сверка HMAC конверта есть, но схема подписанного профиля игрока не документирована и на 2026-11-03. Вход через Яндекс выключен. PR #129 уже в main через #141. Отдельная ветка привязки остаётся черновиком и вход не включает.

## 2026-10-13: Stage 4 private admin access

- [x] `FC_ADMIN_IDS` stays exactly two equal ids. Each id has its own high-entropy token. The server stores SHA-256 digests.
- [x] Admin HTTP binds `127.0.0.1` only when `FC_ADMIN_PORT` is set. The public gameplay listener does not grow admin routes.
- [x] Follow-up: gameplay OP, roles, and permission nodes use the server player id. A nickname no longer grants them. Legacy nickname rows stay inactive until `/permissions migrate`.
- [x] Claim menu shows a member nickname and removes that member by the full player id. A legacy nickname row stays inactive.
- [x] Sessions are memory-only, HttpOnly, SameSite=Strict, idle 30 minutes, absolute 8 hours. Logout requires Origin and a session CSRF token.
- [x] Read API is login, logout, `/admin/api/me`, and the existing player inspection. No admin writes.
- [ ] The admin panel is Stage 5. Backups are Stage 6. Not merged. Draft PR **#129**.

## 2026-10-12: Stage 3C valuable resource quantities

- [x] Diamond, gold ingot, ruby ingot, titanium ingot, mithrite ingot, and iron ingot quantities are counted from the same physical holders as Stage 3B.
- [x] The first observation is a baseline. Mining, grants, Creative, boss loot, event-chest loot, smelting, and crafting explain later changes.
- [x] Transfers, auction delivery, trade, and settlement return do not mint. An unexplained increase is stored and does not delete items.
- [x] A refused craft, a partial Shift-craft, a cancelled block drop, and a recovered buyer sale match the committed quantities.
- [x] Admin login is Stage 4, in the section above. The admin panel stays Stage 5. Not merged. Draft PR **#129**.

## 2026-10-12: Stage 3B unique item locations

- [x] One WorldInstance index of current physical holders for collectible paintings and the God Sword.
- [x] Confirmed duplicates and item-type conflicts are recorded. Save mirrors and settlement payloads are not second owners.
- [x] A fresh conflict blocks a new auction listing, purchase, trade accept, or buyer sale. Items and balances stay put.
- [x] A saved block override is visible when its chunk is not loaded. A failed incident write is retried at the next checkpoint.
- [x] Quantity monitoring is Stage 3C, in the section above. Admin tools stay later. Not merged. Draft PR **#129**.

## 2026-10-12: Stage 3A unique item identity

- [x] Collectible paintings and the God Sword carry `metadata.itemInstanceId`. Other items do not.
- [x] Creative grants, `/give`, and Creative painting placement mint a server UUID. Moves, trades, auctions, drops, and Survival placement keep the same UUID.
- [x] A placed painting stores `paintingInstanceId` in the existing block state. Old saves still load.
- [ ] Ownership, location, and duplicate detection stay Stage 3B. Quantity ledgers stay Stage 3C. Not merged. Draft PR **#129**.

## 2026-10-12: Stage 2C crash consistency

- [x] Migration `0006` gameplay settlement journal. Player receipts share `players.json` and the world save queue.
- [x] Auction listing escrow, purchase recovery, and claim receipts.
- [x] Buyer sale and trade escrow. Postgres trade money is one net transfer.
- [x] Clan creation resumes from a committed fee. Block rewards wait for a durable world save and are at-most-once across a crash.
- [x] Follow-up: trade journal before escrow, offline delivery that can stay unresolved, frozen final trade, one owner on a failed buyer credit, all-or-nothing delivery, clan id reserved before the first await.
- [x] Stage 3A now assigns instance ids to collectible paintings and the God Sword. See the section above. Stage 3B is not started. Not merged. Draft PR **#129**.

## 2026-10-11: Stage 2B follow-up — request ids, auction settlement, economy scope

- [x] Client money mutations in postgres mode require a UUID. A missing or invalid id is rejected before money moves. Console commands get a server-owned id.
- [x] Each auction listing has a persistent `economySettlementId`. Purchase source is that UUID, not `ah-N` and not the buyer.
- [x] Migration `0004` scopes accounts, operations, and ledger by `anarchy` / `survival` / `peaceful`. Older rows stay `legacy_global`.
- [x] Join prepares the PostgreSQL account before the player is online. Tracked background work consumes rejections.
- [x] Idempotency namespace is `global` or `economy:<serverMode>`. A committed money transaction stays a success without a later required read.
- [ ] Item-plus-money and world-reward crash recovery stay Stage 2C. Not merged. Draft PR **#129**.

## 2026-10-11: Gameplay Megacoins on PostgreSQL when configured

- [x] `FC_ECONOMY_BACKEND=legacy_json|postgres`. Postgres mode has no JSON currency writes and no fallback.
- [x] Durable sources: mob `economyInstanceId`, player `deathEventId`, block `rewardEventId`. Runtime `mob-N` is not a source.
- [x] Rewards, `/pay`, `/eco`, buyer, auction, trade money, and clan fee use `CurrencyPort`. PvP share is one transfer.
- [x] Display name updates do not append ledger rows. `npm run economy:import` is explicit and idempotent per batch.
- [ ] Item-plus-money crash recovery stays Stage 2C. Not merged. Draft PR **#129**.

## 2026-10-11: Megacoin ledger foundation (Stage 2A historical pass)

- [x] One inventory-intent stamp. `GameUI` owns revisions. `Game.sendInventoryAction` does not stamp again.
- [x] Migration `0003`: integer `economy_accounts`, append-only `economy_operations`, append-only `economy_ledger`.
- [x] `MegacoinService` posts initial 100, credit, debit, transfer, and adjustment in one transaction. Source identity pays once. Reconciliation does not repair.
- [x] Gameplay cutover is the following section. This section is the ledger-only pass.
- [ ] Not merged. Draft PR **#129**.

## 2026-10-11: PostgreSQL audit and idempotency foundation

- [x] Optional `pg` pool. Missing `FC_DATABASE_URL` keeps filesystem persistence and opens no connection.
- [x] `FC_DEPLOYMENT_ID` is required with the URL. A configured connection or migration failure aborts startup and releases the world lock.
- [x] Checksummed migrations under one session advisory lock. First migration: append-only `admin_audit_log` and `idempotency_requests`.
- [x] The release copies the `ws` and `pg` runtime closure. The VPS still does not `npm install`.
- [x] A startup failure before the canonical world load does not write `meta.json`, `world.json`, or `players.json`.
- [x] Exactly two equal admin ids. `AdminActionService` is internal. Audit attempts for one request id are immutable and can repeat after `0002`.
- [x] In-memory inventory and container revisions plus per-connection request replay. No auto-ban. No PostgreSQL economy cutover. No item UUID.
- [ ] Admin HTTP, Passkey, Tailscale, the gameplay economy cutover, and unique-item ids stay future work. The ledger schema is the following Stage 2A section.
- [ ] Not merged. Draft PR **#129**.
## 2026-10-20: Skin rarity catalog and store UI

- [x] Classify the 58 production skins as 34 common, 14 rare, 10 epic, and 0 legendary.
- [x] Sort the selector by rarity, with `astra_06` first, and keep the PNG generator as the texture source.
- [x] Show rarity frames, category headings, target pack prices, and disabled ad/purchase/legendary actions.
- [x] Keep preview separate from equip. Stage 1 does not grant ownership or call the Yandex ad/purchase SDK.
- [x] Fail the production build when a new gameplay PNG has no rarity metadata.
- [ ] Not merged. Server entitlement, rewarded ads, and Yandex payments stay in later stages. Desktop 1920 and 1366, phone landscape, and the portrait rotate overlay were checked in this environment. A real phone is still for the owner.

## 2026-10-19: Skin preview faces the camera

- [x] Initial preview yaw aims the skin's local −Z front at the menu camera.
- [x] Auto-spin, drag pause, and skin changes keep the existing turntable.
- [ ] Not merged. Owner still checks the face, a classic arm, a slim arm, and a translucent outer layer in the browser.

## 2026-10-19: Automatic player skin catalog

- [x] One build-time catalog from `public/textures/player/skins/*.png` for the client and the Node server.
- [x] Keep existing Classic/Slim assignments, the new starter `astra_06`, `buyer_merchant`, and `player_uv_test`.
- [x] Classify new 64×64 skins from the arm UV islands. Ambiguous sheets fall back to classic and still register.
- [x] Reuse the outer-alpha scan. `npm run skins:check` fails when the generated module is stale.
- [ ] Not merged. Owner QA of the selector, a slim arm, a translucent outer layer, and a second online client is still open.

## 2026-10-18: Decorative bee and mini creeper

- [x] Separate runtime kinds `pet_bee` and `pet_creeper`. They are not `isPetKind()` wolves or cats.
- [x] Original bee rig, 64×64 sheet, render-clock wing flap and server flight follow.
- [x] Bee head texels sit on -Z and each wing tip points outward. The sheet bytes are unchanged.
- [x] Хрустальный детонатор и подрывничек используют общую двухногую модель. Масштаб питомца 0.5, детонация отключена.
- [x] `/spawnpet bee|crystal|off`. `wolf` and `cat` no longer spawn. Bee is BOSS, mini creeper is TITAN, and OP can summon both.
- [x] Player `cosmeticPet` survives reconnect and restart. The runtime mob is not in the world mob list.
- [ ] Not merged. Browser DEV QA of the 3D bee was not run in this environment.

## 2026-10-17: Emotes

- [x] Hold Z for a four-sector wheel. Release plays the sector. The center plays nothing.
- [x] One-shot procedural poses on the existing player rig. Third-person back camera, hidden main-hand item, armor stays attached.
- [x] Movement, death, blur, and other UI cancel the emote. Mouse look does not.
- [x] Server `emote` start/stop on the existing presentation snapshot. No position or damage change. Protocol stays 4.

## 2026-10-13: Timed donate ranks

- [x] VIP, PREMIUM, BOSS, TITAN replace each other and expire to `default`.
- [x] Homes, claims, and auction lots use one server limit. Existing objects stay when the rank drops.
- [x] `/ec`, `/an`, `/invsee`, `/invseeop`, `/nickcolor`, and `/tp` share the rank service. Player `/tpa` stays a request.
- [x] Kit periods and command cooldowns survive restart. The stamp is saved before the action.
- [x] Menu tab «Донат» reads `DonationRankService.status()` and calls the same commands.
- [x] Card «Питомцы» lists the bee and the mini creeper and calls `/spawnpet`.
- [ ] Not merged. Draft PR **#131**. Wait for an explicit merge command.

## 2026-10-11: Water speed, automine, throw, kits, Mega Zombie knockback

- [x] Settled swim speed is 0.8× ground speed. Land, sneak, air, and lava caps stay on their previous constants.
- [x] Automine logs are halved; stone is 45%; iron ore matches coal at 5%. Weights still sum to 10 000.
- [x] An automine reset finishes on its own light token. A full region-light queue no longer holds `RESETTING`.
- [x] Player Q throws travel about twice as far horizontally. The vertical hop is unchanged.
- [x] Builtin `/kit` copies the creator inventory and gives `start` once.
- [x] `/holograms automine` counts down to that mine's real `nextResetAt`.
- [x] Mega Zombie ignores attack knockback. Other mobs do not.
- [ ] Not merged. Wait for an explicit merge command.

## 2026-10-08: Mega Zombie boss

- [x] Server-authoritative arena boss on the existing mob, damage, item, firework, and plugin paths.
- [x] 3D AABB, one scheduler, revenge, fixed loot copy, Mutant Zombie model.
- [x] HP 1500, melee 5, god-sword lethal hit, no sunlight burn, HP bar within 30 blocks of spawn, `/boss kill`, upward loot toss, safe spawn snap.
- [x] Retuned loot, server-side pile split, doubled horizontal scatter, staggered item meshes and firework flights.
- [ ] Not merged. Draft PR **#128**.

## 2026-10-08: Collectible painting display names

- [x] Russian names are `Коллекционная картина #1` through `#20`. English names are `Collectible Painting #1` through `#20`.
- [x] Every painting uses the description `коллекционный предмет` through the existing yellow hint.
- [x] Item ids, textures, placement, drops, and auction identity stay the same. No uniqueness ledger.
- [ ] Not merged. Draft PR **#126**. Wait for an explicit merge command.

## 2026-10-08: Collectible paintings at 64×64, explosion drop

- [x] Nearest-neighbor resize of all twenty PNGs to 64×64. No new runtime dependency.
- [x] `DestroyedBlock.previousState` is snapshotted in `resolveExplosion` before the batch clear.
- [x] Direct blast, support-only, and support-plus-painting each emit one exact item. A denied cell emits none.
- [ ] Not merged. Draft PR **#126**. Wait for an explicit merge command.

## 2026-10-08: Collectible paintings

- [x] Twenty hidden Creative resource items and one generic wall block. Survival has no recipe, mob drop, loot, or worldgen source.
- [x] Hand placement on a vertical solid face. The held stack is the only variant. Creative does not consume. Survival drops that exact item once.
- [x] `PaintingRenderer` draws one oak frame outside the 32px atlas. Save and network keep only the twenty known ids.
- [x] Auction lists them as ordinary stacks. The yellow description reuses the existing hint. Claim text still wins.
- [ ] No automatic world distribution, now or as a hook for a later pass. Admins hang copies themselves.
- [ ] Not merged. Draft PR **#126**. Wait for an explicit merge command.

## 2026-10-08: Furnace world-space lit sync

- [x] `furnace_lit` goes to every connected player when burn state crosses zero. No slots.
- [x] `welcome.furnacesLit` and `chunk_data.furnacesLit` carry only burning furnaces. Chunk reload replaces that column's lit bit.
- [x] The client does not tick fuel. `ChunkMesher` still reads `isFurnaceBurning`.
- [x] Checked in the DEV browser: a furnace shows lit without an open GUI.

## 2026-10-05: Apples, crafting and furnace

- [x] Every fifth leaf broken by a player drops one apple. The counter is per player and resets after the fifth.
- [x] Golden apple is 8 gold ingots around an apple. Fire arrows are 8 arrows plus a lava bucket, returning the bucket.
- [x] Cobblestone smelts to stone. A lava bucket burns for 16000 ticks and leaves an empty bucket in the fuel slot.
- [x] An open furnace keeps ticking. Online viewers receive `furnace_sync`. The arrow uses the smelting recipe time.

## 2026-10-07: Online shift bulk transfer and mobile drop zone

- [x] Shift+double-click sends a merge-identity hint so the server can finish the bulk after the origin slot is empty.
- [x] The hint only filters live stacks. Count and forged item fields do not create items.
- [x] The coarse drop zone is a centered receiver to the right of the panel. Fine pointers still hide it.
- [ ] Not merged. Draft PR **#125**. Wait for an explicit merge command.

## 2026-10-07: Inventory pointer hit-test, online double-click, shift matching

- [x] Captured move/up uses `elementFromPoint`. A drag onto another slot moves, merges, or swaps.
- [x] Empty panel and controls cancel. A real outside backdrop still drops the source stack.
- [x] Online double-click sends `collect_matching` before the inventory snapshot returns.
- [x] Shift+double-click keeps a fixed source side, so main and hotbar do not ping-pong.
- [ ] Not merged. Draft PR **#125**. Wait for an explicit merge command.

## 2026-10-07: Inventory controls, drag, and mobile split

- [x] Desktop click, shift quick-move, hovered Q / Ctrl+Q, 1–9, and F use one shared inventory action path.
- [x] Direct slot drag is `move_stack`. Left drag splits a carried stack evenly. Right drag places one per unique slot.
- [x] Fine pointer can drop a carried or dragged stack on the empty backdrop. Coarse pointer cannot.
- [x] Coarse drop target sits under the close control. Its hit box does not extend left.
- [x] Long-press amount dialog splits into an empty inventory slot or drops the selected count.
- [x] Duel drop lock covers `drop_selected`, `drop_cursor`, and `drop_slot` through `isManualDropAction`.
- [ ] Not merged. Draft PR. Wait for an explicit merge command.

## 2026-10-07: Player skin side UV orientation

- [x] Flip U only on cuboid side faces for every player skin part, layer, Classic/Slim, world and first-person.
- [x] Keep Java UV islands, front/back/top/bottom, and the existing whole-cuboid `mirror` used by armor and mobs.
- [x] Assert the correction on real `BufferGeometry` vertices, not only rectangle metadata.
- [ ] Not merged. Draft PR **#124**. Wait for an explicit merge command.

## 2026-10-05: Duels 1v1

- [x] Builtin `duels` plugin and server-authoritative `DuelService`.
- [x] Root menu is 3×3. Ninth tile is «Дуэли». Panel width stays 248.
- [x] Invites within 20 blocks, 30 s TTL, 10 s reject cooldown, one outgoing invite.
- [x] One arena, two `/duel setspawn` points, 5 s countdown hologram, 5 minute fight, 15 s loot.
- [x] Fighting disconnect forfeits. Timeout is a loss for both. Countdown and shutdown cancel write no result.
- [x] Duel death skips Megacoin transfer and economy kill count. Stats persist by player id.
- [x] Tracked loot is exact drop entity ids. Manual drop actions are blocked before the stack leaves the inventory. `isManualDropAction` covers `drop_selected`, `drop_cursor`, and `drop_slot`.
- [x] Countdown hologram is display font, size 2.8, and `interactive: false`. `HOLOGRAM_SIZE_MAX` stays 3.2.
- [x] No post-match cooldown. After the 15 s loot window, idle is committed before open duel menus refresh.
- [x] During loot both players can invite each other. Accept stays blocked until the arena is idle, and the same request survives.
- [x] Fight start sends one `duel_effect` burst. Velocity scale 0.5, life scale 0.75, point size 0.12. Ordinary fireworks stay 0.20. No rocket entity.
- [x] Accept faces each player toward the other spawn and sends one `player_look` / `duel_start`. Look is not locked afterward.
- [x] Countdown `preserveTextAspect` keeps size 2.8 and the one-line height, with width = height × 2.
- [x] `WorldInstance` owns the duel tick and combat hooks. Plugin disable blocks new matches.
- [x] Loot winner is protected for 15 s. Attacker-less melee, arrow, and projectile damage is cancelled in fighting.
- [x] Owner PNG `public/ui/menu/icon_duels.png` is in the tree.
- [x] `AnarchyServer.stop()` shuts the active duel down before socket disconnect. A restart is not a forfeit. A real fighting disconnect still is.
- [x] Survival preparation runs when the fight starts. Countdown cancel does not heal or cleanse. Countdown participants ignore environment damage.
- [x] A cancelled countdown or fight sends one `player_look` / `duel_restore` to each still-connected participant.
- [ ] Browser QA of this shutdown and countdown pass was not repeated.
- [ ] Not merged. Draft PR **#122**.

## 2026-10-06: Hostile balance, creeper fuse snapshots, inventory vegetation tint

- [x] Zombie 1.5 damage / 1.5s, skeleton 2 / 2.4s, spider 1 / 1.35s. Creeper fuse and passive/wolf attacks stay as they were.
- [x] Authoritative creeper `fuseSeconds` travels on `EntitySnapshot.fuse` into the existing client swell.
- [x] Inventory cube icons tint leaf faces and the grass-block top with the plains biome tint. Other faces and ordinary blocks stay untinted, on a separate material cache entry.

## 2026-10-05: Private friend chat

- [x] Green `Чат` button on every friend row, immediately left of `Удалить`.
- [x] Nested `friend-chat` screen at the friends menu width. Opening it from Friends keeps the panel footprint.
- [x] File-per-conversation history, 200-message cap, monotonic `seq`, per-player `lastReadSeq`.
- [x] Direct messages stay out of Global, Nearby, Clan, ChatLog, and player chat bubbles.
- [x] Merged as PR **#120** (`c621d804`).

## 2026-10-05: Invisibility world particles and air HUD

- [x] Sparse white swirl particles on `PlayerVisual.root` while `invisible` is true. Pool of 7, depth test on, no protocol field.
- [x] A spawned swirl stays at its world origin while the player moves. A relocation of 6 blocks reseeds the cloud.
- [x] First-person keeps the existing screen potion overlay. The world group follows the hidden third-person root.
- [x] Survival air row sits above hunger. Ten icons, bursting bubble on the left of the remaining cluster. Shown only with the head underwater.
- [x] `MAX_AIR_TICKS`, drain, refill and drowning damage stay at the existing numbers.

## 2026-10-05: God Sword texture and Creative catalog

- [x] Recolor the same 32×32 silhouette: dark metal with a short ridge, an authored crimson edge, two fissures, a dark grip, and a small guard core.
- [x] `creativeCatalog: true` shows the hidden sword in Creative. `obtainableItems()` still excludes it.

## 2026-10-05: God Sword

- [x] Register `god_sword` outside the crafted sword tiers. Durability 1, attack damage 10, hidden from ordinary progression.
- [x] Author a 32×32 sprite on the iron sword silhouette: dark metal, one red edge, sparse veins, two guard pixels.
- [x] Server melee sets `forceLethal` only from the authoritative attack slot. Totem death protection stays the existing offhand hook.
- [x] The sword breaks on an accepted living hit and stays intact on a miss, a rejected hit, and a block break.
- [ ] Donation shop, payment, and paid delivery are not part of this item.

## 2026-10-05: Responsive menu scale

- [x] Short landscape uses one `--menu-fit`: 0.65, and 0.55 below 430px.
- [x] Skin selector preview and card grid fill the window down to the footer in that layout.
- [x] Desktop main menu is larger. Logo, buttons, and the character panel stay inside 1366×768.

## 2026-10-05: Server PNG logos

- [x] Online server rows use the owner PNGs in `public/ui/server-logos/`. Inline server SVG is gone.

## 2026-10-05: Server icons and loading brand

- [x] Server icons are heavier block emblems. Shield and sword, house and leaf, broken shield and blast stay distinct.
- [x] Initial loading and world loading use the two-line «МЕГАКРАФТ / ОНЛАЙН» brand.

## 2026-10-05: Megacraft logo and nickname length

- [x] Main-menu logo is two lines: «МЕГАКРАФТ» and a smaller olive «ОНЛАЙН».
- [x] Main-menu buttons, center block, and character panel are larger. The background file is unchanged.
- [x] Shared nickname maximum is 13. The online hint says 2–13. Pattern and minimum stay the same.

## 2026-10-05: Megacraft menu polish

- [x] Loading title is larger and has no decorative mark.
- [x] World-load detail no longer repeats the percent under the bar.
- [x] Main menu is one centered group. The empty footer row is gone.
- [x] Preview yaw turns an outer group. The gameplay animator keeps a neutral view yaw.
- [x] Preview camera leaves the head and feet inside the canvas.
- [x] Setting names are 11px Press Start. That pass drew solid block icons; the PNG pass replaced them.

## 2026-10-04: Megacraft menu UI

First pass only. The 2026-10-05 sections above replace the one-line brand, the 2–20 nickname limit, and the inline SVG icons.

- [x] Player-visible menu brand started as one line, «МЕГАКРАФТ». The menu background file is unchanged.
- [x] Account screen is gone. Nickname editing is on the online-server screen.
- [x] The first shared nickname contract was 2–20 characters. The current maximum is 13.
- [x] Server rows started with inline SVG icons and a CSS caption cycle. Names and order are unchanged. The icons are now the owner PNGs.
- [x] Skin selector hides Classic/Slim. `defaultModel` still selects the arm geometry. The large preview can be yaw-dragged.
- [x] Controls help matches the current input code and omits the diagnostics hotkeys.
- [ ] Owner QA on a phone: portrait main menu, touch-drag the skin preview, and the mobile controls section.

## 2026-09-29: saplings, flint, silent glass steps, fall damage, chat Tab

Birch, oak and spruce saplings are normal blocks. Leaves keep their own drop and add a 0.2 sapling. Gravel is 0.1 flint or gravel. Growth uses the existing tree shape after two real minutes stored on the block state. Glass-group footsteps are silent. Fall damage is halved once and cannot kill. The chat close sprite says TAB and Tab still closes chat. Main HUD places TAB and CHAT ON with the editor coordinates from a 2560×1279 viewport (`#chat-close` right -6px / top 113.3px / 166.78×159.38, `#chat-visibility` right 7.61px / top 255.8px / 137.78×124.8).

## 2026-10-04: mobile flight descend

- [x] Ground crouch, including grounded creative, stays a toggle.
- [x] Creative Flight crouch is momentary. Releasing or cancelling the finger stops descend.
- [x] A ground latch cannot descend, and it is cleared when flight starts. Landing does not turn the in-air press into a crouch latch.
- [x] The existing `descend` bit stays server-authoritative. Compaction keeps the release.
- [ ] Owner QA on a phone: flight descend tap, hold, release, and crouch-then-fly.

## 2026-10-04: jump lock vs Creative Flight

- [x] Survival double-tap still latches jump. Creative double-tap toggles flight and does not latch.
- [x] Switching gamemode clears the latch immediately. Creative does not leave a tap that survival can inherit.
- [x] Auto-jump and the latch do not arm Creative Flight. Two physical presses do. Desktop double Space is unchanged.
- [x] The manual edge travels on the input command. Server and prediction use it. Replay of a held press does not toggle twice.
- [ ] Owner QA on a phone: survival latch, creative flight double-tap, auto-jump then one jump tap.

## 2026-10-03: mobile polish — bow, inventory, jump, look

- [x] Cloud drift is exactly 4× the previous 0.16 blocks/second. World lock is unchanged.
- [x] Sun and moon are alpha-cutout, so world geometry covers them. Clouds still draw afterwards.
- [x] A mobile bow draw rotates the camera and releases through the center crosshair. Mining and food still use the finger ray.
- [x] Container UI has one viewport scale. A creative tap places the cursor stack on the pointer immediately.
- [x] Jump and crouch sit further right. Grounded auto-jump works in survival and creative. Double-tap jump latches. Mobile look is 2× the old touch baseline. Page zoom is blocked.
- [ ] Owner QA on a phone: distant tree over the sun, bow while dragging, inventory size, double-tap jump, pinch zoom.

## 2026-10-03: pixel sun, camera-locked sky, light distance haze

- [x] Sun is a 16×16 nearest quad, 6.4 units, same depth order as the moon. The moon texture is unchanged.
- [x] Sun and moon offsets come from the render camera. `CELESTIAL_DISTANCE` keeps the old `(70 cos, 70 sin, 15)` orbit.
- [x] Directional light uses `sunDirection * 100` and an origin target. Intensity formulas are unchanged.
- [x] Distance fog blend at the far chunk corner is 12% for render distances 2, 4, and 8.
- [ ] Owner QA: run under the sun and the moon, first and third person, and check a forest at the render-distance edge by day and night.

## 2026-10-03: cloud field, night sky, larger touch controls

- [x] Cloud mask is a 512×512 two-scale field, 6.29% coverage, 40 components, large empty sectors. No full-width body stamp.
- [x] Cloud plane is 6144 blocks at `cameraY + 128`. Edge elevation is 2.39°. Outer 14% fades. Drift stays 0.16 blocks/second and world-locked.
- [x] Day zenith is saturated blue. Visual night is already night at tick 13000. Fog keeps the old curve and does not get darker. Gameplay daylight formulas are unchanged.
- [x] Stars are two point layers. The moon is a 16×16 billboard. Sun and moon still do not write depth.
- [x] Coarse stick is 124/116/108 px with travel capped at 36 px. Actions are 72/68/64 px, shifted left and up together. Inventory gap stays at least 20 px.
- [ ] Owner QA on a phone: stick travel, jump/crouch stack, `/time night` stars, clouds to the horizon, tree in front of a cloud.

## 2026-10-03: vertical actions, larger hotbar, tileable clouds, directional sunset

- [x] Jump sits directly above crouch. Same center X, shared action size and gap. No diagonal offset.
- [x] Coarse hotbar uses one clamp and stays 42px at 844×390 and 40px at 800×360. Inventory keeps the 20px mirror and a pixel backpack.
- [x] Renderer and camera use `viewportMetrics()`, the same visual viewport as `#app`.
- [x] Cloud mask is one 256×256 lobe tile, 11.71% coverage, 0.16 blocks/second, `cameraY + 96`. Sun and moon do not write depth.
- [x] Sunset warmth is stronger toward the sun. Fog uses the milder horizon.
- [ ] Owner QA on a phone: vertical buttons, larger hotbar, backpack, browser-bar resize, cloud drift, sun behind a cloud, tree in front, sunset vs opposite horizon.

## 2026-10-02: mobile HUD root cause, retarget, clouds, sunset

- [x] `#app` tracks `visualViewport` / `100dvh` so real-phone bottom anchors are not the tall `100vh` layout viewport.
- [x] Play-info is the bottom-left corner. The joystick is above it and shifted right. Inventory mirrors the offhand 20px gap on the right of the hotbar. Jump and crouch are bottom-right.
- [x] In-game menus keep the desktop grid and type. Short screens only zoom `.mc-stage`.
- [x] Hold starts at the current finger. Mining re-aims every tick. Bow release keeps the last touch aim until it is sampled.
- [x] Cloud V offset subtracts camera Z. The layer stays above the world and the camera. Drift is 0.35 blocks/second.
- [x] Sunset band is a tight saturated horizon stripe. Daylight and sunlight formulas are unchanged.
- [ ] Owner QA on a real phone: browser bars shown and hidden, menus, mine-then-drag, bow release, run on X and on Z, sunrise and sunset.

## 2026-10-02: mobile hold aim, buttons, visible clouds

- [x] `pointercancel` does not become a tap. A cancelled hold releases mining or a drawn use and does not press again.
- [x] A mining hold follows the finger. The camera stays put. Existing target-key mining retargets.
- [x] Bow, food and milk hold as `use-hold` over a block or a player. Milk is not a tap-use tool. Placement does not require a breakable face.
- [x] Touch crouch also sets creative `descend`.
- [x] Jump, crouch and inventory sit in the bottom-right cluster. The top-right stays `#hud-corner`.
- [x] Gameplay chrome does not select text. Chat and text fields still do.
- [x] Play-info is bottom-left on desktop, above the stick on mobile, with coordinates on one line.
- [x] Clouds are one plane. The sky fragment no longer draws them. The checkbox hides the plane.
- [ ] Owner manual QA on a real phone: hold-mine then slide to the next block, bow/food hold, creative down, long-press callout, browser-bar resize.

## 2026-10-02: mobile controls, sky gradient, play-info HUD

- [x] Touch chrome only for `(pointer: coarse)`. Horizontal hotbar via flex nowrap and a definite `--hotbar-slot`.
- [x] Jump is momentary, crouch toggles and highlights, world tap/hold/swipe share the existing attack, use and mine intents.
- [x] Mobile auto-jump arms the next `jump` bit only. Creative flight is unchanged.
- [x] One sky-dome draw: day, dawn, dusk, night, stars after sunset. Clouds moved to a separate plane in the follow-up above.
- [x] Compact online + floored coordinate HUD on desktop and mobile.
- [ ] Owner manual QA on a real phone remains open; see the follow-up checklist.

## 2026-09-30: add-emitter fairness during edits

- [x] Region edits and pending add-only emitters both make progress while mining continues. Fairness is at job boundaries. Budget stays 2 ms.
- [x] An in-progress add-emitter flood commits one pinned block view. Newer sources wait for the next batch.
- [x] Tests: torch and lantern during a 20 TPS stream, a wall edit mid-flood, torch place/break, and rapid source churn.
- [ ] Owner manual QA on DEV: place a torch or lantern while holding LMB, and confirm the new light appears before mining stops.

## 2026-09-30: continuous edit lighting queue

- [x] Remove the 80 ms quiet hold that starved region floods while edits arrived every 50 ms.
- [x] Spatial queue: merge overlapping regions, keep distant edits apart, finish the active flood before the next one, pin mid-flood block edits.
- [x] Tests for a 20 TPS stream at 60 FPS and 30 FPS, borders, coalescing, and committed mesh light across a superseding edit.
- [ ] Owner manual QA on DEV: hold LMB 5–10 s and confirm light updates before release, plus roof, emitters, and `?perf=1` `EDITQ`.

## 2026-09-30: lighting flicker and emitter audit

- [x] Urgent geometry updates while a sliced flood is open, and the mesh reads last committed snapshot pages instead of the partial working arrays.
- [x] Regression coverage for emitter remove/add, sky hole, borders, diagonal, high Y, edit burst, no-op relight, memory, and the initial unlit gate.
- [x] DEV `?perf=1` emitter census and a Node CPU many-emitter benchmark. No global brightness change and no spawn-block edits.
- [ ] Owner manual QA on DEV: rapid mining, emitter add/remove, roof, chunk border, high Y, and the spawn census checklist in the report.

## 2026-09-28: friend join notices and player chat bubbles

- [x] System chat to online mutual friends only on a real offline → online edge, and the matching leave line on a real disconnect.
- [x] Five-second billboard above the remote nickname, fed only by a delivered player chat message. A new line replaces the previous texture when the canvas size changes.
- [ ] Owner manual QA on DEV VPS with two or three clients (second tab, nearby, clan privacy, invisibility).

## 2026-09-24: complete golden tool set

- [x] Register `golden_pickaxe`, `golden_axe`, `golden_shovel`, `golden_sword` through the existing tier pipeline. Keep `golden_hoe`.
- [x] Craft all five from Gold Ingots and Sticks. Leave Titanium as a Ruby upgrade.
- [x] Publish the existing `gold_*.png` sprites as `golden_*.png` without recoloring.
- [ ] Owner manual QA on DEV VPS: Creative icons, held pose, crafting, fast low-tier mining, durability 32, sword block.

## 2026-09-23: production VPS readiness

- [x] First boot enables the three units without starting them, then `deploy-release.sh` switches `current` and starts them.
- [x] A dead `.instance.lock` pid is replaced on the next start and logged. A live pid still rejects the second process.
- [x] A failed rollback restores the previous `current` and runs the same three-server `/status` check. World directories stay outside the release.

## 2026-09-23: production release tooling

- [x] Pack a release with `dist/server/index.mjs` and the external runtime closure (`ws`, and `pg` plus its production dependencies). No world files, no `npm install` on the VPS.
- [x] `deploy-release.sh` installs, atomically switches `current`, restarts the three systemd units, and requires all three `/status` checks.
- [x] Failed deploy restores the previous `current`. `rollback-release.sh` and dry-run cleanup never delete world data.

## 2026-09-23: systemd deployment

- [x] Three systemd units run `dist/server/index.mjs` as user `frontier-cubes` (Anarchy 2567, Survival 2568, Peaceful 2569).
- [x] World directories stay at `/var/lib/frontier-cubes/worlds/<world>`, outside the release tree.
- [x] `SIGTERM` stop, `Restart=on-failure`, journald. `npm run status:servers` checks the three `/status` endpoints.
- [ ] Nginx, TLS/WSS, firewall, and a provider-specific VPS image stay later.

## 2026-09-23: Server fatal shutdown

- [x] Occupied port: log mode/world/host/port, `stop()` releases that process's `.instance.lock`, exit 1. The process that already holds the port keeps running.
- [x] `uncaughtException` and `unhandledRejection` use the same shutdown as SIGTERM, then exit 1. A second signal or fatal error does not start a second `stop()`.

## 2026-09-22: Production Node server bundle

- [x] `npm run build:server` → `dist/server/index.mjs`. `npm run start:server` runs it with plain `node`. Dev `vite-node` scripts stay.
- [x] Disk plugin `import()` is not inlined. Builtin plugins ship inside the bundle.
- [x] `smoke:server:prod` boots Anarchy, Survival, and Peaceful one at a time from that artifact, checks `/status`, and checks `.instance.lock` is removed after SIGTERM.
- [ ] `FC_EXAMPLE_PLUGIN` / on-disk `.ts` plugins under plain Node. PM2 and TLS stay later.

## 2026-09-21: Local multi-server modes

- [x] `SERVER_MODE=anarchy|survival|peaceful` on the existing server process. Default remains Anarchy.
- [x] One process owns one world directory (`WORLD` defaults to the mode; `.instance.lock` rejects a second opener).
- [x] Server-side PvP: Anarchy and Survival allowed, Peaceful denied. Mob and environment damage stay.
- [x] Server-side explosions: Anarchy allowed; Survival and Peaceful cancel the blast before voxels change (TNT, powerful, destructive, TNT minecart, creeper share `enqueueExplosion`).
- [x] Same builtin plugins. Plugin JSON stays under that world's `plugin-data/`.
- [x] `/status` includes `mode`. Local scripts `dev:server:anarchy|survival|peaceful`. Client `?server=`.
- [ ] Owner live QA: three local processes, two browsers, Peaceful sword does no damage, Survival TNT does not break stone, Anarchy still does both.

## 2026-09-23: Merge origin/main into wolves-cats-pets

- [x] Semantic merge of current `main` (`5d972cfc`) into `codex/wolves-cats-pets`.
- [x] Keep pets (taming, ownership, hit registration, models) and current-main Worldgen V3 / border / world-events / sword blocking / run-crouch-camera.

## 2026-09-22: pet hit registration / wolf tail / spawnpet

- [x] Click-time `action.yaw/pitch` for sequenced melee and `entity_use` rays; command-boundary eye/slot stay server-owned.
- [x] Receive-time `entity_use` target freeze (mirror pending melee); do not rewind against the later resolve tick.
- [x] `MAX_MOB_REWIND_TICKS = 8` (400 ms); `MAX_PVP_REWIND_TICKS` unchanged at 5.
- [x] Targeting AABB unions visual core with ±`MobDefinition.width/2`; physics width/height unchanged.
- [x] Wolf tail pose via `legacyRotationToThree` (wild/angry/tamed/sit, Y wag).
- [x] Operator `/spawnpet <wolf|cat>` (`/petspawn` alias); no spawn eggs; natural weights unchanged.
- [x] Owner live Anarchy QA: Bones/meats, moving hits, wolf tail (owner confirmed after latest fixes; latency not separately claimed).

## 2026-09-22: pet geometry / cat targeting

- [x] Wolf mane/collar at neck Z=-3; body rest Rx restored to `+π/2`; keep body-top UV remap.
- [x] Cat torso origin Z restored to `-8`; keep adapter-aware walk/sit.
- [x] Cat targeting AABB covers visible muzzle; pet RMB wins over food use.
- [x] Anarchy wild-cat 3-meat `entity_use` and moving-cat melee rewind.
- [ ] Owner live two-client Anarchy QA: cat meats + moving LMB/RMB.

## 2026-09-20: pet models, 3-step taming, rendered melee

- [x] Wolf torso continuity (body Rx `+π/2`, mane/collar neck pivot, empty top UV remap).
- [x] Cat legs under torso (body origin Z `-8`, sitting hind `+π/2` legacy, adapter-aware walk swing).
- [x] Deterministic 3-feed taming, candidate reset, persist, limit/capacity, chat/toast 1/3 2/3.
- [x] Online mob melee: rendered capture + server player|mob rewind; targeting-only AABB.
- [ ] Owner live two-client QA: 3-click tame feedback and moving-pet LMB.

## 2026-09-20: pet interaction / ownership hardening

- [x] Online `entity_use` raycasts the interpolated render pose and rewinds a bounded mob pose history.
- [x] Server uses command-boundary **eye** plus click-time `action.yaw/pitch`; it does not trust `targetId` alone.
- [x] Offline `petHome` recaptures at the latest owner-loss point.
- [x] Same-owner pets never auto-target each other; wild budget is separate from a tamed safety ceiling.

## 2026-09-20: tameable wolves and cats

- [x] `wolf` / `cat` kinds, biome-weighted passive spawn, legacy models + original 128×64 PNG.
- [x] Server-authoritative `entity_use` taming / sit-stand, `ownerId`, follow, bounded teleport.
- [x] Wild cat fear, tamed wolf combat through existing damage/PvP/claims, pet limit `pets.limit.N`.
- [x] Tamed pets excluded from wild cap / distance despawn; persistence + snapshots.
- [ ] Owner live two-client QA: tame, follow, teleport snap, guest cannot sit/stand.

## 2026-09-21: Merge origin/main into Worldgen V3

- [x] Semantic merge of current `main` (`d2d45e6`, sword blocking PR #99) into `cursor/worldgen-v3-water-gourds-border-74e7`.
- [x] Keep Worldgen V3 hydrology/border/gourds and current-main `syncLocalCombatUse` / sword-blocking visuals.

## 2026-09-21: Worldgen V3 — hydrology, gourds, playable border

- [x] Negative-only hydrology lakes/oceans on top of V2 land height (`hydrologyAt` / `applyHydrologyHeight`).
- [x] Keep climate biomes; `hydrologyRegion` is the mask label; `waterBiome` is wet-only none/lake/ocean.
- [x] Wild pumpkin/melon patches with separate RNG salts; no stems/farmland.
- [x] Gourd patch acceptance scaled to 25% of the original frequency (`GOURD_PATCH_DENSITY = 0.25`); 32-block lattice and patch size unchanged.
- [x] Migration A: V2 snapshots use V3 generator; modifications preserved; next save writes `WORLDGEN_VERSION = 3`.
- [x] Canonical playable border ±10000 with shared physics, gameplay guards, and a translucent red renderer.
- [x] Stream scenery chunks beyond the border via normal view distance; generator stays unclipped.
- [x] Audit harden: bucket/flint/farming/legacy use, mining, signs, minecart AABB enter/dismount, event journal one-shot rebase, seabed materials.
- [x] Owner live QA of Worldgen V3 generation and reduced wild gourd density (0.25); owner reports the result looks good.
- [ ] Owner live QA of underwater floors and border fade/collision on Anarchy (not claimed).

## 2026-09-21: Merge origin/main into sword-blocking

- [x] Semantic merge of current `main` (`cd8ecf3`) into `cursor/sword-blocking-animation-7e91`.
- [x] Keep sword-use visual animation and main world-events / always-run / KeyC camera.

## 2026-09-20: Sword blocking animation

- [x] Reuse existing `CombatSystem.swordBlocking` / RMB use-item for first- and third-person blocking poses.
- [x] Interpolate idle → block → idle (0.1 s) as an overlay on `/moveitems` and first-person idle calibration.
- [x] Replicate blocking to remote players via existing `presentation.swordBlocking`.
- [x] Anarchy `tickOnline` calls the same `syncLocalCombatUse` as SP so local FP/TP `swordBlocking` is actually true while RMB is held.
- [x] Live QA: first-person and local third-person blocking pose visible; live two-client `presentation.swordBlocking` true/false on the running Anarchy server.
- [x] Third-person RMB uses the same arm-child held-item attachment as LMB swing (`/moveitems` local pose unchanged).

## 2026-09-20: Merge origin/main into always-run / KeyC

- [x] Semantic merge of world-events `main` (`6447556`) into `cursor/player-run-crouch-camera-d1a5`.
- [x] Keep `PLAYER_MOVE_SPEED = 7`, `SNEAK_SPEED = 2`, KeyC camera, minecart `WALK_SPEED`.

## 2026-09-20: Fixed always-run 7 / crouch 2

- [x] `PLAYER_MOVE_SPEED = 7`, `SNEAK_SPEED = 2` as literal constants (no ×1.25 multiplier).
- [x] WASD still always-run; Shift still existing crouch; minecart still `WALK_SPEED`.
- [ ] Owner live speed feel QA.

## 2026-09-20: Always-run movement, Shift crouch, KeyC camera

- [x] Default WASD ground speed = previous walk `4.317 × 1.25` (`PLAYER_MOVE_SPEED`); no separate walk mode.
- [x] Shift is existing crouch; crouch speed = previous sneak `1.295 × 1.25`; jump-from-crouch kept; diagonal hypot kept.
- [x] Camera cycle on physical `KeyC`; F5 unbound from camera.
- [x] Shared client/server speed constants; minecart still uses `WALK_SPEED`.
- [ ] Owner live WASD/Shift/KeyC/F5 and Anarchy prediction QA.

## 2026-09-20: Sync origin/main into world-events

- [x] Semantic merge of current `main` (clan base, nameplates, minecart occupancy) into the world-events branch.
- [x] Keep reconnect overlay, transient `record: false`, and virtual event protection.

## 2026-09-20: Event overlay on reconnect

- [x] Network-only composition of persistent modifications + active event placement for welcome/`chunk_data`.
- [x] Reset `ServerPlayer.knownChunks` on connection epoch so reconnect resyncs streaming.
- [x] Keep `EVENT_TRANSIENT_BATCH.record === false` and `world.serializeModifications()` free of the overlay.
- [ ] Owner live Anarchy reconnect QA at the shrine.

## 2026-09-19: World events persistence/streaming races

- [x] Event placement/cleanup uses `applyBlockBatch(..., { record: false })` so the overlay is not a permanent modification.
- [x] Snapshot restore clears missing `BlockRenderState` via `replaceBlockState(x,y,z, state | undefined)`.
- [x] `Chunk.meshContentVersion` + finish-then-refresh MeshJob so a mutation inside an already-built section is remeshed.
- [x] Server event search pending candidate + `continueGeneration` (max 1 chunk commit / tick).
- [x] Failed search cannot place after `cleanupAt`; catch-up lock/announce follows actual `now`.
- [x] Fresh `SpawnValidationContext` immediately before `placeAt`.
- [ ] Owner live Anarchy QA of FPS at event distance with the new F3 latest/max lines.

## 2026-09-19: World events hardening + bounded streaming

- [x] Europe/Moscow IANA schedule, catch-up, failed-search retry, manual force does not eat the daily event.
- [x] Virtual full-height event protection; user/anchor claims cannot overlap the active event column.
- [x] In-memory spawn validation; crash journal `placing`/`cleaning`; persistent-block reject.
- [x] Resumable section meshing + staged generation slices; latest/max longtask and 33 ms frameSpike HUD.
- [ ] Owner live Anarchy QA of FPS at event distance with the new F3 latest/max lines.

## 2026-09-19: Timed world events + event chest

- [x] Real-time event scheduler (daily HH:MM, server-local or UTC) with warning / spawn / unlock / cleanup offsets.
- [x] First event type: daily resource chest + rotatable chest-anchored mini-location template.
- [x] Shared `/wand` + `/wand clear` without breaking AutoMine private selection.
- [x] Persist active event + snapshot; restore or cleanup after restart.
- [x] Crimson Relic event-chest texture with source UV/alpha compatibility test.
- [ ] Owner live Anarchy QA of `/wand`, template save, force spawn/unlock/cleanup, restart, and chest look.

## 2026-09-20: Nameplate clipping + nick max 13

- [x] Size nameplate canvas from measureText + stroke/padding so 13-char Press Start 2P nicks are not clipped.
- [x] `MAX_PLAYER_NAME_LENGTH` 16 → 13 (client + server reject 14+; clan names unchanged).
- [x] Lower nameplate offset `2.15 → 2.05`.
- [ ] Owner live Anarchy QA of a 13-char nick close-up.

## 2026-09-20: Player nameplate hologram visuals

- [x] Remove nameplate background panel; keep nick + heart/HP text only.
- [x] Reuse hologram `display` pixel font (Press Start 2P) and hologram canvas supersample helpers.
- [x] 2× world/text size, bright-red HP `#ff1f1f`, existing nick/HP/hide/distance logic unchanged.
- [ ] Owner live Anarchy QA: walk up to another player; nick stays sharp, no plate, HP bright red.

## 2026-09-20: Clan base point

- [x] One persistent clan diamond base (same radius as personal diamond claim).
- [x] Leader-only set/move with 24h clan cooldown; overlap with any existing claim denied.
- [x] Bedrock is never replaced; members teleport via TeleportService.
- [ ] Owner live Anarchy QA of clan base place/move/teleport.

## 2026-09-19: Auction history + menu unread badges

- [x] Clan announcement format `[ОБЪЯВЛЕНИЕ ОТ ГЛАВЫ КЛАНА] - text` (no quotes).
- [x] Auction deal history (confirmed buy/sell only, 24h, max 20 UI, `plugin-data/auction/history.json`).
- [x] Server-authoritative unread badges on Friends/Clans/Auction/Trade tiles; persist `plugin-data/notifications/unread.json`.
- [x] Opening a tab clears that category; one domain event increments once.

## 2026-09-19: Clan invitations + leader announcement

- [x] Ranking money rows use `icon_coin.png` instead of Unicode 🪙.
- [x] Menu Кланы **Приглашения** (accept/reject, TTL, server checks); invite chat points to the menu.
- [x] Leader-only clan announcement, chat limit 128, turquoise style, 3h persisted per-clan cooldown.
- [x] Agent live Anarchy QA of invites inbox, announce cooldown after restart, transfer button visibility, and ranking coin icons.

## 2026-09-19: Clan roles + Rating menu

- [x] Roles Глава / Ветеран / Участник on existing `ClanService` (no parallel clan system).
- [x] Veteran invite + kick members; leader-only promote/demote/transfer; transfer only to veteran.
- [x] Nickname invite on Requests with inline errors; 24h TTL; `/clan add` stays online-only.
- [x] Member list: role, online snapshot, leader first, money/kills sort; player card with friends + rights.
- [x] Persistent PvP kills on `EconomyService`; clan kills = live sum of current members.
- [x] Main-menu Рейтинг (4 rankings, top 50 / 10 per page); 4+4 grid; `icon_rating.png`.
- [ ] Owner live Anarchy QA of rating, invites, transfer, and kill increment.

## 2026-09-20: minecart occupancy + stable vehicle controls

- [x] One passenger per cart on the authoritative server; occupancy from `ridingCartId`.
- [x] Per-cart rider input in a single `MinecartManager.update`.
- [x] W launches from camera only on a new press from a stop; S brakes to zero.
- [ ] Owner live: two-client same-cart / two-cart / disconnect / slope QA.

## 2026-09-19: minecart visual pose interpolation

- [x] Interpolate cart yaw/pitch with position; shortest-angle wrap.
- [x] Slope pitch on local Z so local +X follows the 3D rail tangent (all four ascending shapes).
- [ ] Owner live: third-person max-speed corners and slopes.

## 2026-09-19: minecart rider interpolation + 1.5× speed

- [x] Local seated origin uses render-sampled ride pose, not current `cart.position`.
- [x] `MINECART_MAX_SPEED = WALK_SPEED * 1.5`; keep 0.5 s accel time.
- [ ] Owner live: third-person ride on straight/corners/slopes; Anarchy observer.

## 2026-09-19: minecart visual yaw

- [x] Visual-only −π/2 so ModelMinecart local +X follows the rail tangent.
- [ ] Owner live: cart hull along NS/EW and around corners.

## 2026-09-18: rail corner UV south-east + straight seated pose

- [x] Identity `RAIL_CORNER_UV` = south+east (asset bottom+right); SW/NE/NW are H/V/180 flips.
- [x] Seated hip `π/2`, upright torso, relaxed arms; seat visual offset instead of `bodyYOffset`.
- [ ] Owner live: four-corner texture joins, side-view seated cart.

## 2026-09-18: seated pose sign, door outside facing, rail connectivity

- [x] Flip seated limb X rotations so tips go to local −Z (forward).
- [x] Store door `facing` as closed-door outward normal; `doorHingeEdge` is the open occupied edge.
- [x] Reciprocal rail endpoints for resolve/path; curve length `π/4`; bounded neighbor refresh.
- [ ] Owner live: seated cart third-person, four door facings, straight→corner minecart tracks.

## 2026-09-18: rail corners / sign / door hinge / minecart visual / seated pose

- [x] Align `rail_corner` UV with south+west authored L; keep live `resolveRailShape` + `railPath`.
- [x] Fit standing/wall OakSign mesh and selection inside the cell; wall flush to attached face.
- [x] Open doors around the outside-left hinge (south+left → west).
- [x] Rebuild minecart from `entity/minecart` ModelMinecart floor+walls.
- [x] Reusable `seated` animator pose for minecart passengers (local + remote `ridingEntityId`).
- [ ] Owner live: four-corner ride, wall sign against a real block, left/right door swing, sit in cart third-person.

## 2026-09-18: merge current main into entity-special-visual-fixes

- [x] Semantic merge `origin/main` into `codex/entity-special-visual-fixes` without shifting OakSign off 165 or dropping unknown-block compatibility.
- [ ] Owner review of the synchronized feature branch before any merge to main.

## 2026-09-10: special blocks, mob presentation, skeleton hit routing

- [x] Give torch/redstone torch explicit authored side/top/bottom UV while preserving floor/four-wall attachment and light gameplay.
- [x] Rebuild standing/hanging lantern silhouette from authored body/cap/hanger regions.
- [x] Separate ten-shape rail render surfaces from simulation collision boxes; add true slopes and authored curved tile.
- [x] Keep current main chicken `[29, 0]` yellow-island UV with two grounded opposite-gait legs.
- [x] Attach one shared-factory bow to skeleton hand and add distinct bounded bow/draw arm pose.
- [x] Sweep skeleton projectiles against every living/targetable canonical player AABB, compare block distance and route exact `targetPlayerId` without nearest fallback.
- [x] Add independent third-person sword/tool/bow/generic/block grips and correct bow pitch/sneak composition without changing first person.
- [x] Adapt flying/embedded arrow orientation onto current `visualDirection` / `impactVx` without restoring `visualVx`.
- [ ] Owner manual: two simultaneous Anarchy clients with skeleton fire and visible health attribution.
- [ ] Owner manual: continuous minecart ride through break/rebuild/high/curve/save-load scenario.

## 2026-09-18: Third-person axe 180° handle flip

- [x] Axes keep the shared tool position/scale/tilt and add a local 180° roll around sprite handle axis `(1, 1, 0)`.
- [x] Pickaxes, shovels, hoes, swords, block/generated/bow, first-person unchanged.

## 2026-09-18: Third-person sword vs tool poses

- [x] Production third-person: all swords share one pose; all other `kind: 'tool'` items share the iron_pickaxe pose.
- [x] Leave block / generated / bow / first-person unchanged.

## 2026-09-18: Third-person held-item calibrator

## 2026-09-18: Repair potion max-durability + armor bar

- [x] Зелье починки: 50% **максимальной** durability (`current + round(max * 0.5)`), clamp, без изменения целых предметов.
- [x] Та же формула в Anarchy и Singleplayer.
- [x] Durability bar на armor slots через существующий slot renderer.
- [x] Equipped armor wear on armor-mitigated hits so the bar can appear and update live.

## 2026-09-18: Repair potion

- [x] Добавить consumable «Зелье починки» на существующем potion drink path: 50% of max remaining durability по всему player inventory, server-authoritative в Anarchy.
- [x] Тот же bottle mesh/geometry, teal overlay tint, tooltip, no recipe, Buyer example price 500 МК.
- [x] Regression tests for math, slots, armor/hotbar, consume, no recipe, buyer sell, inventory sync.

## 2026-09-17: Bugfix/performance gameplay pass

- [x] AutoMine incremental top-down reset with deferred lighting (no 2–3s frame freeze from a full-cuboid write).
- [x] AutoMine reset no longer remeshes the full 16×256×16 column per batch; lighting is time-sliced and held during voxel bursts.
- [x] Burning-player fire overlay height halved via `scale.y` (width unchanged).
- [x] Hotbar select + immediate use/click without selected-slot rollback.
- [x] Remote player fire overlay from authoritative `PlayerSnapshot.onFire`.
- [x] Selected skin on first remote spawn / resume without requiring reconnect.
- [x] RTP keeps searching until a valid column or a real attempt budget.
- [x] Health 0 is always death; HUD matches living HP above 0. Totem still intercepts lethal hits first.

## 2026-09-18: Merge Utility Items V1 into current main

- [x] Semantic merge feature `codex/utility-items-v1@475acc6` into current main without shifting OakSign off 165 or dropping unknown-block compatibility.
- [ ] Live smoke: save with 165 as OakSign, bed occupancy, Totem, menu/friends/trade.

## 2026-09-18: Totem particle spread / quieter sound

- [x] Увеличить разлёт Totem burst примерно в 2 раза через initial speed, count 48, меньший point size, слегка сильнее вверх; volume `0.45 → 0.225`.
- [ ] Live two-client visual/audio QA: 10 activations, spread/size/volume.

## 2026-09-18: Bed occupancy / Totem particles / utility icons

- [x] Authoritative one-player-per-bed occupancy from `ServerPlayer.restingBed` and canonical HEAD identity; reject occupied HEAD/FOOT clicks without a second occupancy map.
- [x] Totem world particle burst after authoritative activation; broadcast `totem_activate` with playerId/position to owner and nearby clients.
- [x] Targeted inventory icons: White Bed 3D sheet preview, Oak Door and Sugar Cane item sprites with preserved aspect, Farmland shallow 3D block.
- [ ] Live two-client QA: occupancy, 10 Totem activations, hotbar/inventory/creative icons.

## 2026-09-15: Utility Items final polish

- [x] Временно показывать `thirdPersonBack` на каждом resting frame, скрыть first-person руки и показать world-модель, сохранив preference и игнорируя F5 во время сна.
- [x] Totem: `volume 0.9 → 0.45`, проигрывание сразу с `sample time 0.7s` без перекодирования и без таймера; остальные звуки/короткие буферы сохраняют безопасный старт.
- [x] Сдвинуть только HUD offhand на 12 CSS px влево через существующий gap; hotbar остаётся центрированным на четырёх проверенных размерах окна.
- [ ] Проверить в игровом клиенте интерактивный bed enter/Space exit с F5 и 10 Totem activations у owner+nearby слушателя. In-app browser не получил pointer lock; code-level frame test и браузерный single-event audio probe пройдены.

## 2026-09-15: Utility Items bed pose / Totem audio admission

- [x] Исправить ошибочный front/back bed test и развернуть rest-позу лицом вверх во всех четырёх направлениях, сохранив голову у подушки.
- [x] Опустить только визуальный rest rig до контакта торса с матрасом; authoritative `y + 0.81` оставить прежним и полностью сбрасывать transform после выхода.
- [x] При насыщении combat bus дать Totem priority 9 вытеснять более слабый combat voice; проверить точную owner-последовательность и nearby event без двойного старта.
- [x] Разделить permanent missing sample и transient fetch/decode failure с bounded backoff; показывать причины отброса в audio debug.
- [ ] Провести в живом Anarchy 10 owner+nearby активаций Totem и ещё 5 после рестарта owner с проверкой, что оба клиента слышат ровно один звук на каждую активацию. При пропуске снять `recentDrops`/`recentPlays`/`transientFailures` и повторно диагностировать. Проверить bed rest/Space глазами второго игрока.

## 2026-09-14: Utility Items bed rest / Sign post / SFX race / Book

- [x] RMB по foot/head валидной кровати → горизонтальная pose и камера у подушки в SP и Anarchy; Space выходит через применённую команду, server presentation передаёт rest, local prediction стоит на месте.
- [x] Очищать rest при сломанной половине, смерти, respawn, teleport, disconnect и закрытии мира; время и spawnPoint не менять.
- [x] Укоротить стойку напольной Sign до нижней поверхности доски, убрать перекрывающиеся cap faces и сохранить wall/text.
- [x] Не терять первый звук до preload/fetch/decode; дедуплицировать файл, ограничить ожидающие one-shots, перепроверять admission на старте.
- [x] Book: приоритет интерактивного блока, единый SP/online editor, draft Done, title+confirmation Sign, server-owned author/lock, read-only signed pages.
- [ ] Реальный двухклиентный слуховой тест Anarchy и multiplayer/mобильный visual QA оставлены на ручной проход перед merge review.

## 2026-09-14: Utility Items pillow/sign/Totem/firework follow-up

- [x] Исправить только ориентацию pillow UV у bed head; сохранить соединение половин и проверить четыре facing.
- [x] Подключить полный sign entity sheet и face-specific UV для доски/стойки; standing/wall и текст проверены в dev-сцене `/?qaSign=1`.
- [x] Показывать Totem в main hand, активировать защиту только из offhand в Singleplayer и Anarchy; оба слота покрыты тестами.
- [x] Проверить MP3 через браузерный decode и parsed `world_sound` playback; привести SFX URL к Vite `BASE_URL`; подтвердить серверную доставку owner/nearby/distant.
- [x] Смешивать 70 белых и 18 частиц одного насыщенного акцента на burst; использовать canonical rocket asset URL.
- [ ] Провести реальный двухклиентный слуховой тест в Anarchy и мобильный landscape QA перед merge review.

## 2026-09-14: Utility Items bed/offhand/SFX follow-up

- [x] Зарегистрировать полный White Bed entity sheet в runtime atlas; развернуть head/foot, верх, боковины, торцы, низ и ножки по исходным UV. Проверить через `/?qaBed=1` и regression tests.
- [x] Один насыщенный акцент на Firework burst при прежних 20 TPS, лимитах и общем particle material; текущая пропорция 70 white / 18 accent.
- [x] Серверный offhand Totem в remote/third-person левой руке; выбранный mainhand Totem также рисуется в first-person и third-person.
- [x] Пользовательский `totem-sound.mp3` через существующий positional `world_sound` для владельца и соседей без дубля.
- [ ] Трёхклиентный интерактивный PvP QA в браузере с реальным звуком и снятием Totem, а также мобильный landscape QA; unit/server проверки есть.

## 2026-09-14: Utility Items live QA fixes

- [x] Firework: блокирующий raycast на fixed tick, интерполяция локально и по сетевым снапшотам, крупный многоцветный burst.
- [x] WH: единое имя в item/protocol/assets/docs; один контур base skin с пересборкой на Classic/Slim; застрявшая сетевая стрела без случайного разворота.
- [x] Bed: отдельная соединённая head/foot геометрия и правильные UV; Sugar Cane: только настоящий водный берег, не лёд.
- [x] Offhand HUD и inventory; заметная анимация Totem с отдельным звуком.
- [ ] Ручной визуальный QA по checklist из `docs/reports/2026-09-14_utility-items-live-qa-fixes.md` в браузере с pointer lock и тремя клиентами.

## 2026-09-13: Utility Items V1

- [x] Paper recipe, wet-shore Sugar Cane generation/growth/placement; Book draft metadata, sign text and world persistence.
- [x] Two-cell bed placement/break/support integrity; no spawn/home/time side effects. Rest interaction added in the 2026-09-14 follow-up above.
- [x] Cow milk and 32-tick drink, effect clearing, fire resistance and central Totem death interception.
- [x] Decorative Flight 1–3 fireworks with bounded client particles and server entity snapshots.
- [x] WH Arrow through the existing bow/arrow authority, viewer-only 200-tick marks, wall-visible outline and invisibility compatibility.
- [x] Focused authority tests, typechecks, boundaries, build and archive size check.
- [ ] Three interactive clients visual QA for WH outline, fireworks, sign and book flows.
- [x] Seller mode is the trader. A totem is an ordinary item an admin can put in `stock`; there is no separate totem shop.

## 2026-09-17: Pause heading off + Creative graphite tabs

- [x] Pause overlay is actions-only: Continue / Settings / Save and quit. No «Игра на паузе» / «Пауза» heading.
- [x] Creative Catalog/Inventory tabs use graphite chrome; catalog scrollbar is hidden while wheel and touch pan still scroll all 9 columns.

## 2026-09-17: Pause overlay + larger HUD/chat/pause buttons

- [x] In-game TAB Pause overlays the live world canvas; it does not switch to the Main Menu photo.
- [x] Chat tab/side sprites and pause actions are ~2× larger; HUD Pause/Chat/Menu settled at 76 logical px squares.

## 2026-09-17: Menu coin asset + chat PNG sprites

- [x] Main Menu balance coin uses the attached padded PNG and is fully visible next to unchanged «Баланс» copy.
- [x] Open-chat tabs and side controls use the attached PNG faces (`public/ui/chat/`), not CSS-drawn bevels.
- [x] Chat channel routing, T/Enter/TAB/X, ON/OFF, history and scrolling stay on the existing client path.

## 2026-09-17: Trade partner coins, chat chrome, home limit 3, menu coin

- [x] Trade snapshot + GUI show both players' coin offers; server remains source of truth.
- [x] Open chat log has no message-area panel fill.
- [x] Ordinary home cap is `HOME_MAX_DEFAULT = 3` for commands and UI.

## 2026-09-17: Unknown-block save load compat

- [x] Runtime placeholder for any unregistered storable voxel ID, including JSON string `"165"`.
- [x] Saved-world load regression (IndexedDB snapshot + Anarchy `WorldInstance.initialize`) without rewriting ID 165 or adding it to `BLOCK_REGISTRY`.

## 2026-09-16: Unified in-game UI chrome

- [x] Shared graphite panel/button/input/list/close chrome for every existing overlay.
- [x] Friends and Trade lobby match the attached reference without new social systems.
- [x] Inventory, craft, chat, auction, clan, buyer, pause, settings restyled; functionality kept.

## 2026-09-16: Merge unknown-block compat into menu visual

- [x] Merge `--no-ff` `cursor/unknown-block-compat-31b4` into `cursor/main-menu-visual-31b4` without dropping menu chrome.

## 2026-09-16: Main Menu visual restyle

- [x] Dark compact Main Menu panel with live Megacoin balance and 4+3 icon grid.
- [x] Reuse `closeButtonHtml()`, nested ←, and existing social systems (visual chrome only).
- [x] HUD Pause/Chat/Menu sprites from the provided button sheet.

## 2026-09-16: Unknown block load compat

- [x] World load keeps unregistered voxel IDs instead of throwing `Unknown block id`.
- [x] Placeholder is runtime-only; save/chunk data is not rewritten to a known BlockId.

## 2026-09-16: Main Menu + Friends + Trade

- [x] HUD Pause/Chat/Menu (TAB / T / M) without replacing existing Pause or Chat.
- [x] Inventory-style main menu: Spawn, Homes, Friends, Clans, Claims, Trade, Auction. No "Топ".
- [x] Friends plugin (mutual, 50, teleport permission) and server-authoritative P2P Trade.
- [x] Reuse Home / Clan / Claims / Auction; nested ← returns to the previous menu page.

## 2026-09-13: Merge Crafting UI into main

- [x] Fetch current `origin/main`; no teammate commits after Chat merge `1c802ab`.
- [x] Merge `--no-ff` `cursor/crafting-ui-a8dc` into `main` (`7e8b928`) without rebase/squash/force push.
- [x] Keep Chat / Buyer / Auction House / Economy / Worldgen V2 / Clan together with the dedicated craft menu.

## 2026-09-13: Close X inner E

- [x] Inventory-style close is a slightly larger square: large red ×, small white E in the bottom-right **inside** the button.

## 2026-09-13: Crafting UI UX patch

- [x] Square close X with E inside the button (not a wrap / caption underneath).
- [x] Craftable-now items first, then locked recipes, then items with no recipe; list re-sorts after inventory changes.
- [x] Lighter craft-menu search field (`#8b8b8b`) with readable text/placeholder.
- [x] Compact inventory «Крафт» button; craft panel width 256 so the last column fits; hidden scrollbar with wheel/touch scrolling.

## 2026-09-12: Crafting UI overhaul

- [x] Remove Survival 2×2 grid and recipe book from ordinary inventory; replace with CRAFT button (crafting-table icon).
- [x] Inventory-style craft menu: all obtainable items, name search, no category tabs, green availability, one craft per click.
- [x] Server-authoritative `craft_recipe` + `recipeId` only; atomic full-inventory reject; keep crafting-table 3×3 `recipe` + result click.
- [x] Unified close control: red × with E caption on inventory-style UIs; clan back arrow unchanged.
- [x] Tests: catalog/once/UI/server craft_recipe; `test:server` 47/481; four typechecks; boundaries; build.

## 2026-09-12: Chat fullscreen transparent

- [x] Open `#chat` spans available HUD width; side buttons sit on the right edge.
- [x] Transparent message-area background; red close X; closed state stays compact top-left.
- [x] Do not change Global / Nearby / Clan server routing.

## 2026-09-12: Chat layout top-left

- [x] Anchor `#chat` top-left; fixed open message-area height; hide native scrollbar.
- [x] Larger input, ENTER/TAB hotkey buttons, CHAT ON/OFF toggle.
- [x] Do not change Global / Nearby / Clan server routing.

## 2026-09-12: Chat channels (Global / Nearby / Clan)

- [x] Extend existing chat (no second ChatLog / protocol / ClanService).
- [x] T opens on General; Enter sends and keeps open; Tab/X close and discard draft.
- [x] Server-authoritative Global, Nearby ≤20 3D blocks, Clan via `ClanService.playerClan`.
- [x] General aggregation with yellow/purple markers; 128-char server reject; ~40 history per tab.

## 2026-09-12: Merge Buyer System into main

- [x] Fetch current `origin/main`; no teammate commits after Clan merge `5492846`.
- [x] Merge `--no-ff` `cursor/buyer-system-a8dc` into `main` (`c4d0ca6`) without rebase/squash/force push.
- [x] Keep Auction House / Economy / Worldgen V2 / Clan together with Buyer NPCs.
- [x] Pre-merge gates: `test:server` 45/470, four typechecks, boundaries, build PASS.

## 2026-09-12: Buyer merchant skin cache-bust

- [x] Diagnose buyer_merchant load chain; do not replace the current public PNG.
- [x] Content-hash query on existing `TextureAtlas.url` for `player/skins/*` (Buyer + player skins).
- [x] Use a Vite virtual hash module (DEV `define` did not reach TextureLoader).
- [x] Test that TextureLoader URL for buyer_merchant matches current file hash and is not astra_06.

## 2026-09-12: Buyer hologram editor

- [x] Admin GUI button «Настроить голограмму» opens the existing hologram editor (no second hologram system).
- [x] Buyer hologram `buyer-<id>` keeps full appearance across move/item-price/restart; NPC yaw ≠ hologram yaw.
- [x] Only `buyer.edit` / `buyer.*` / OP can edit the bound hologram; `/holograms` and `holograms.create` cannot.

## 2026-09-11: Buyer NPC system

- [x] Builtin `buyer` plugin + `BuyerService` on PluginManager / JsonFileStore / EconomyService / HologramNetwork (no second wallet, no second hologram renderer).
- [x] Commands `/buyer create|move|delete|list`; aliases `/buyers` `/скупщик`.
- [x] Permissions `buyer.use` `buyer.create` `buyer.delete` `buyer.move` `buyer.list` `buyer.edit` `buyer.*`; OP bypass.
- [x] Static NPC: player model + `buyer_merchant` skin; no physics, damage, look-at, or HP nameplate.
- [x] Inventory-style admin + trade GUIs; 1 NPC = 1 item; atomic sell; close/E returns the trade slot.
- [x] Bound hologram `buyer-<id>`; move/delete with the NPC; hologram plugin cannot orphan or edit it. Appearance uses the shared hologram editor.
- [x] Live Anarchy QA of create Farmer / admin GUI / Pumpkin 50 / sell 32 for 1600 (move/restart/two-NPC still on owner checklist).

## 2026-09-11: Merge Clan System into main

- [x] Fetch current `origin/main`; no teammate commits after Auction House merge `750a3b7`.
- [x] Merge `--no-ff` `cursor/clan-system-a8dc` into `main` (`ae904a3`) without rebase/squash/force push.
- [x] Keep Auction House / Economy / Worldgen V2 together with Clan System.
- [x] Pre-merge gates: clan 20/20, clan-plugin 7/7, clan-gui 7/7, auction 24/24, economy 15/15, `test:server` 43/447, four typechecks, boundaries, build PASS.

## 2026-09-11: Clan QA fixes

- [x] Brighter two-line create button; invite chat to target; card «Вступить в клан»; makeleader→leave→create; CSS rank cups + aligned rank column.
- [x] Owner live Anarchy QA of clan create/invite/accept/request/leave/kick/delete (passed before merge).

## 2026-09-10: Clan system

- [x] Builtin `clan` plugin + `ClanService` on PluginManager / JsonFileStore / EconomyService (no clan wallet).
- [x] Commands `/clans` `/clan create|delete|add|accept|leave|makeleader|kick`.
- [x] Permissions `clan.use` `clan.create` `clan.delete` `clan.add` `clan.accept` `clan.leave` `clan.makeleader` `clan.kick` `clan.list` `clan.*`; OP bypass.
- [x] Inventory-style GUI matching Auction House (search/refresh/pagination, clan card, back arrow).
- [x] 10 000 create cost, 20 members, 24h invites/requests, ranking by live balances.
- [x] `canCreateClan` hook for future PlaytimeService (currently always true).
- [ ] Owner live Anarchy QA of clan create/invite/accept/request/leave/kick/delete (not run in this pass).

## 2026-09-10: Merge Worldgen V2 into Auction House

- [x] Fetch current `origin/main`; confirm teammate PR #83 (snowy plains / cave deposits) landed after the Auction branch base.
- [x] Merge `origin/main` into `cursor/auction-house-a8dc` without rebase/squash/force push.
- [x] Keep Worldgen V2 snapshot metadata and snowy spawn together with Auction House / Economy.
- [x] Auction/economy/`test:server`/typecheck/boundaries/build PASS after the Worldgen V2 merge.
- [x] Merge `--no-ff` `cursor/auction-house-a8dc` into `main` (`d329f1f`) and push `origin/main`.

## 2026-09-10: Worldgen V2 — snowy plains, mixed forests, cave deposits

- [x] Add exhaustive `snowy_plains` with biome code 3 and statistically calibrate the cold threshold to 9.104% of sampled land.
- [x] Preserve the former cold-forest terrain multiplier and all base/hill/mountain/cave constants.
- [x] Generate SnowBlock over Dirt and one exposed Ice layer over retained Water.
- [x] Mix Oak/Birch/Spruce by deterministic equal thirds in forest; keep plains Oak and sparse snowy Spruce only.
- [x] Make decoration density depend on each candidate column biome, not the chunk center.
- [x] Add bounded world-space Gravel/Clay cave-surface patches after ores with support, fluid, cap and seam safety.
- [x] Preserve `ORE_RULES` and ore RNG byte layout; add biome/tree/deposit/order/spawn/persistence regressions.
- [x] Add `WORLDGEN_VERSION = 2` metadata without a snapshot schema break and document old-world re-materialization.
- [x] Measure biome/tree/deposit distribution and generation performance; keep the representative batch regression to +5.2%.
- [x] Complete WebGL QA for four biomes, frozen shore, both deposit types and a fresh authoritative online world.
- [ ] Future only by explicit task: save-version selection/migration if old natural terrain must remain byte-identical after upgrades.

## 2026-09-10: Auction House UI polish

- [x] Inventory-style confirm buttons without text wrap; browse **Обновить**; in-place search patch (keep focus/caret).
- [x] Empty vs range price messages; sell icon amount follows ±; no GUI success line after buy.
- [ ] Owner live Anarchy QA of `/ah` browse/sell/buy/list/claim (not run in this pass).

## 2026-09-09: Auction House

- [x] Builtin `auction` plugin + `AuctionService` on PluginManager / JsonFileStore / EconomyService (no second wallet).
- [x] Commands `/ah` `/ah sell` `/ah list`; aliases `/auction` `/auctionhouse`.
- [x] Permissions `auction.use` `auction.sell` `auction.buy` `auction.list` `auction.*`; OP bypass.
- [x] Inventory-style GUI (chest slots, item icons, tooltips, close ×, E to close).
- [x] 2-day expiration, 30 ACTIVE listings, price 10…100 000 000, no commission.
- [x] Manual claim of cancelled/expired items; atomic relist with a fresh timer.
- [x] Server-authoritative create/buy/cancel/relist/claim; paged `auction` snapshots.
- [ ] Owner live Anarchy QA of `/ah` browse/sell/buy/list/claim (not run in this pass).

## 2026-09-10: Economy plugin (Мегакоин)

- [x] Builtin `economy` plugin + `EconomyService` on existing PluginManager / JsonFileStore / PermissionService / EventBus.
- [x] Player commands `/balance` `/bal` `/pay` `/baltop` `/transactions`; admin `/eco give|take|set|reset|balance|transactions`.
- [x] Permissions `economy.balance` `economy.pay` `economy.baltop` `economy.transactions` `economy.admin` `economy.*`; OP bypass.
- [x] Natural/AutoMine block rewards; no pay for player-placed or TNT-destroyed blocks.
- [x] Mob kill table + PvP `floor(10%)` with 5-minute same-pair anti-farm cooldown.
- [x] Integer Мегакоин, start 100, max 999 999 999, atomic transfer, persisted transactions.
- [ ] Owner live Anarchy QA of `/pay` offline, AutoMine diamond, TNT ore, PvP 10%.
- [x] Auction House uses EconomyService (this branch); Buyer NPCs use `deposit(..., 'TRADER_SELL')`.

## 2026-09-10: Integrate player layer z-fighting fix into current main

- [x] Record actual refs: main `4de89948`, feature `f1ed162f`, merge-base `9eaec6ba`.
- [x] Merge current main into the published skin feature without rebase or force push.
- [x] Preserve runtime descriptor alpha policy, six unique Classic/Slim ranks and independent depth bias.
- [x] Preserve current main bow/melee timelines, networking, AutoMine, holograms, appearance/nameplates and online polish.
- [x] Keep production skin geometry, first-person and armor renderer unchanged during integration.
- [x] Pass 45-skin alpha validation, 75 skin/armor tests, 314 newer-main tests, 65 shared-sim tests, four typechecks, boundaries, build and archive checks.
- [x] Compare the full-suite result to the exact current-main baseline without weakening timeouts or performance thresholds.

## 2026-09-09: Player skin layer z-fighting

- [x] Scan all 45 production 64×64 skins and classify intermediate alpha by base/outer/unused atlas region without changing PNG files.
- [x] Split the world-player base and outer materials while preserving one shared ref-counted texture and entity-owned light state.
- [x] Keep base always opaque cutout; blend only the four metadata-flagged skins with real translucent outer pixels and retain depth write.
- [x] Follow-up: give every skin part a unique rank — body/head/right leg/left leg/right arm/left arm `0..5`, hence base `0..5` and outer `10..15`.
- [x] Keep depth bias independent and small: body/head `0`, right side `-1/-1`, left side `-2/-2`; keep armor namespaces at `20+` / `30+`.
- [x] Correct cross-queue documentation: translucent outer is drawn after opaque armor and is occluded by armor's depth writes, not by lower numeric renderOrder.
- [x] Source runtime alpha policy from the acquired registry handle and cover a custom `registerValidated` translucent descriptor.
- [x] Preserve geometry, UVs, inflate, pivots, animation, invisibility and separate first-person/no-armor semantics.
- [x] Audit leather/chainmail/gold/iron/diamond/ruby/titanium armor without production changes; add composition/material/order/offset regressions.
- [x] Pass follow-up focused 50/50, four typechecks, alpha validation, boundaries, production build and browser QA including orbit/close/far translucent motion.

## 2026-09-10: Integrate bow PvP timeline into current main

- [x] Fetch actual refs and record main `27778cf3`, bow `fef66776`, merge-base `eb82417b`.
- [x] Merge current main into the published bow branch without rebase or force push.
- [x] Compose bow timeline/sequencing with main AutoMine, holograms, online polish, appearance and diagnostics.
- [x] Preserve release boundary N/N+1 semantics, receive-time rewind, authoritative boundary eye and canonical stepwise projectile catch-up.
- [x] Preserve main spatial bow sound, death/respawn, nameplate/appearance and plugin behavior.
- [x] Pass 259 targeted integration tests, 65 shared-sim tests, four typechecks, boundaries, build and archive checks.
- [x] Record and isolate pre-existing full-suite timeout/performance/extractor failures without weakening thresholds.

## 2026-09-09: Bow release actual input boundary

- [x] Track last input packet actually sent, including use state, in normal and idle input paths.
- [x] Bind render-frame release to current sent `use=false` or the next future command after sent `use=true`.
- [x] Preserve immediate captured aim/renderTick without synthetic input or input-sequence mutation.
- [x] Cover action-before-input, action-after-input and 20/20 deterministic 180 FPS phases through server spawn/ammo assertions.
- [x] Add F3 wire seq/use/chosen boundary/mode diagnostics.
- [ ] Owner/manual 20/20 fully charged browser air-shot gate with real pointer lock and right-button hold.

## 2026-09-09: Bow PvP client-timeline hit registration

- [x] Capture exact already-rendered remote tick under crosshair or median remote timeline for lead shots; omit when unavailable.
- [x] Validate explicit render timeline once at packet receipt with unchanged five-tick limit.
- [x] Resolve exact post-physics attacker boundary and server-owned pre-release Bow/slot/draw state; bound wait to eight ticks.
- [x] Spawn from boundary eye + `0.35` along captured aim and prevent pending charge inflation/duplicate ammo.
- [x] Add per-arrow historical player timeline and stepwise catch-up through the canonical physics/collision/damage pipeline.
- [x] Increase history storage to 20 without changing rewind authority, reach, hitboxes or combat tuning.
- [x] Cover boundary ordering, backlog, security, current-vs-historical collision, lead shot, owner exclusion and retained Claims/arrow suites.
- [ ] Owner live Anarchy QA with two clients and 0/50/100/150 ms latency scenarios; inspect F3 bow diagnostics.

## 2026-09-09: Melee PvP receive-time rewind regression

- [x] Measure the five-tick target rewind window at server packet receipt, not delayed FIFO execution.
- [x] Store `receivedServerTick` plus the server-authoritative rewound target pose in a `PendingMeleeAttack` envelope.
- [x] Resolve attacker only from the exact command boundary while reusing the frozen target pose without a second rewind.
- [x] Revalidate current attacker/target state and retain server raycast, 3-block reach, current-world LOS, claims and damage authority.
- [x] Keep `MAX_PVP_REWIND_TICKS = 5`; add an independent eight-tick pending lifetime and `pending_timeout` diagnostics.
- [x] Cover stationary and moving queue backlog, stale/future-at-receive, pending expiry, duplicate action and hurt immunity.
- [ ] Owner live Anarchy QA: two stationary clients with repeated LMB, then moving target and artificial input backlog; inspect F3 `recv`/`pending` classification.

## 2026-09-08: Melee PvP client-timeline hit registration

- [x] Replace production bare attack with sequenced attack intent carrying live look and command/slot context.
- [x] Attach only the actually rendered nearest remote player's `targetId` and render tick.
- [x] Resolve attacker from an exact authoritative command-boundary; bound pending actions and pose history.
- [x] Rewind target authoritative AABB by at most 5 ticks / 250 ms; interpolate fractional render ticks.
- [x] Revalidate reach, current-world voxel LOS, claims/plugins, blocking, immunity, armor and all existing melee effects server-side.
- [x] Preserve legacy safe fallback plus non-player mob/minecart hits and air swings; no bow changes.
- [x] Add deterministic diagnostics and automated coverage for lag, flick, stale/future, obstruction, reach, duplicate and protection cases.
- [ ] Owner live Anarchy QA: two clients under normal and throttled latency; flick-to-hit, moving target, wall rejection, mobile touch attack.

## 2026-09-09: AutoMine plugin

- [x] Builtin `/automine` wand/create/delete/list/info/reset/setinterval/setteleport on PluginManager.
- [x] Inclusive cuboid selection independent from Claims; wooden-axe wand clicks.
- [x] Fixed weighted composition (12 BlockId, 100%, Obsidian=Coal, Titanium rarest).
- [x] Batched `applyBlockBatch` reset, TeleportService evacuation, persist+restart timer.
- [x] Restore original voxels on delete; no second claims/teleport/network protocol.

## 2026-09-09: Hologram close-up text quality

- [x] Supersample hologram text canvas; keep world-space size.
- [x] Linear magFilter + mipmaps for close sharpness / far stability.
- [ ] Owner live QA: walk up to normal/timer/fixed holograms.

## 2026-09-09: Hologram background, fixed orientation, timer

- [x] Background on/off as a separate renderer layer; independent width/height.
- [x] Fully fixed holograms (no camera-facing); persist world yaw.
- [x] Timer hologram type with server `timerStartedAt` and client countdown.
- [x] `/hologram reset <name>` on the existing `/holograms` command (alias `hologram`).
- [ ] Owner live Anarchy QA: bg off, large/small bg, walk around fixed, two clients on one timer, reset, RMB vs chest/door.

## 2026-09-09: Hologram in-game editor

- [x] RMB on an existing Anarchy hologram opens the GameUI editor for that hologram.
- [x] Store font/size/style on the existing hologram record; server validates and persists.
- [x] Extend `HologramRenderer` canvas draw with local Inter / Press Start 2P / sans-serif.
- [x] Keep `/holograms` commands, IDs, billboards, range cull, and old records.
- [ ] Owner live Anarchy QA: OP edit, denied player, Save/Cancel, reconnect after style change.

## 2026-09-09: Death scatter 3× + spatial world_sound

- [x] Triple death-drop X/Z origin and horizontal velocity; keep `vy = 2.2`.
- [x] Stop broadcasting `bow.shoot` / `item.pickup` as global local one-shots.
- [x] Regression tests for scatter multiplier and false bow/pickup sounds.

## 2026-09-08: Online/Anarchy gameplay polish

- [x] Drive the existing SP first-person fire overlay from authoritative Online fire state.
- [x] Scatter death item entities around the corpse (server-authoritative, no duplicate loot).
- [x] Reuse zombie/humanoid death pose on `PlayerVisual` / `RemotePlayerView`; stay dead until `respawn`.
- [x] Show existing death UI («Вы умерли» / «Возродиться») and one-shot `{ type: 'respawn' }`.
- [x] Full SP→Online sound catalog audit; add missing authoritative `world_sound` calls.
- [x] Recipe-book selection without ingredients (ghost/missing red); keep server craft rejection.
- [ ] Owner live Anarchy QA: fire overlay, death scatter, remote death pose, TNT boom, recipe ghosts.

## 2026-09-08: Placed TNT fall distance (not minecart)

- [x] Apply 20/30 downward fall only to primed **placed** TNT (`primeTnt` sets `launchOriginY` + `maxFallBlocks`).
- [x] Remove the mistaken 20/30 vertical flight from TNT minecart (`launchMinecartTnt` has hop/fuse only).
- [x] Tests: placed ordinary 20, powerful/destructive 30, floor before cap, startY from primed Y; minecart does not fly down 20/30; `tntBlockId` + chain + fire-arrow-only stay.
- [x] Owner live QA: flint a placed TNT over a drop (20/30/30) vs fire-arrow a TNT cart (no forced fall).

## 2026-09-08: TNT minecart fall distance

- [x] Diagnose why 20/30 did not change live flight (hop-land on rail support at drop≈0).
- **Superseded:** that 20/30 cap belonged to placed TNT, not minecart cargo. See placed-TNT fall pass.

## 2026-09-08: TNT in minecart online + off-rail push

- [x] Store cargo as `tntBlockId` (ordinary/powerful/destructive), not a boolean variant.
- [x] Authoritative snapshot sync (`EntitySnapshot.blockId`) so cargo is visible immediately, including late joiners.
- [x] Allow all three TNT item IDs into a minecart; reuse the cargo mesh with `block/tnt*` textures.
- [x] Ignite cart TNT only from a fire arrow; flint and ordinary arrows must not.
- [x] Fire-arrow ignition works inside others' block-claims without weakening place/break protection.
- [x] Eject primed TNT of the stored type (`vy=4`, 4s fuse); chain keeps `blockId`. Fall cap 20/30 is placed TNT only.
- [x] Off-rail player push at 50% of `MINECART_PUSH_GAIN`; on-rail push unchanged.
- [ ] Owner live Anarchy QA: two clients, three TNT types in carts, fire-arrow vs flint, claim interior shot, off-rail shove.

## 2026-09-08: Anarchy TNT types

- [x] Keep ordinary TNT radius 4; never break iron/gold/diamond anchors or regular `/claim` voxels.
- [x] Add powerful TNT (`tnt_powerful` 162, radius 6): breaks anchors, obsidian still shields spatially.
- [x] Add destructive TNT (`tnt_destructive` 163, ordinary radius): breaks anchors and obsidian, no obsidian shield.
- [x] Extend `ExplosionJob` with `TntProfile` + optional `canDestroy`; voxel DDA obsidian occlusion; chain `blockId`.
- [x] Shapeless TNT+gold_block and shaped 8-obsidian+TNT recipes; recolor 32×32 textures; same primed mesh/pulse.
- [ ] Owner live Anarchy QA: craft both types, obsidian wall, block-claim vs `/claim`, mixed chain.

## 2026-09-08: Armor z-fighting + Titanium 20

- [x] Render all alpha-tested armor and leather overlay as opaque cutout with depth test/write enabled.
- [x] Stabilize intersecting armor cuboids with material-independent base `20/21/22`, overlay `30/31/32`, plus the smallest QA-justified per-part polygon depth bias `0/-1/-2`.
- [x] Preserve the existing armor geometry, UVs, atlases, pivots and inner/outer inflate values.
- [x] Raise Titanium leggings from 5 to 6: full set 20 points, 80% flat protection and 10 full HUD icons; Diamond 17 and Ruby 18 unchanged.
- [x] Add material/order/offset/HUD/balance regressions and pass focused 34/34, four typechecks, boundaries, production build and browser visual QA.

## 2026-09-08: Ruby / Titanium equipment progression

- [x] Register Ruby/Titanium resources, nine equipment IDs per tier and stable `BlockId.TitaniumOre = 161`.
- [x] Balance armor at Diamond 17, Ruby 18, Titanium 20 while preserving flat 4% protection and no penetration.
- [x] Add Ruby resource sink + nine normal Ruby recipes and nine matching-only Titanium upgrade recipes.
- [x] Add Titanium furnace recipe and canonical Ruby/Titanium mining ranks.
- [x] Generate Titanium at Y 4–12 with 0.75 × size-3 vein budget and preserve old ore RNG layout.
- [x] Integrate armor layers/icons, RU/EN names, Creative catalog and authoritative remote equipment presentation.
- [x] Add deterministic registry/armor/crafting/furnace/mining/worldgen/render/network regressions.
- [ ] Manual in-game two-client QA for craft/mining/combat/F5/remote/invisibility/death and old-world exploration.
- [ ] If strict visited-chunk identity across upgrades/restarts becomes required, design a persisted generation-manifest/version before another worldgen change.
- [ ] Future separate scope: boss/event Titanium sources. No boss drop, event chest or event loot is implemented here.

## 2026-09-08: Ruby / Titanium pixel assets

- [x] Generate Ruby armor from the existing Diamond UV layers with a six-level deep-red metal palette.
- [x] Normalize the exact 5× Netherite sheets to the renderer's 128×64 contract with nearest-neighbor and generate Titanium armor.
- [x] Generate Ruby/Titanium ingots and five tool sprites from Iron silhouettes while preserving the `stick.png` handle palette exactly.
- [x] Generate Titanium Ore from Emerald Ore by remapping only colored inclusions and keeping the grayscale stone matrix byte-for-pixel identical.
- [x] Add eight independent armor inventory icons, a repeatable Pillow generator, `--check` validation, and a nearest-neighbor contact sheet.
- [x] Keep gameplay integration out of this pass: no registry IDs, recipes, worldgen, tier stats, Creative catalog, or combat changes.
- [x] Integrate the approved equipment balance in the existing registries and gameplay systems.
- [ ] Confirm source/derivative asset licensing for publication.

## 2026-09-07: Claim-anchor blocks (Anarchy Claims)

- [x] Keep `diamond_block` id 149; add `gold_block` 159 and `iron_block` 160 with the same stone/pickaxe pattern.
- [x] Ship 16×16 diamond/gold/iron textures from the provided pixel-art sheets.
- [x] Add 3×3 recipes from diamond / gold ingot / iron ingot.
- [x] Create cuboid block-claims on `blockPlaced` (radii 10/20/30 on X, Y and Z) inside the existing Claims plugin.
- [x] Deny any block-claim ∩ block-claim overlap, including own iron vs own diamond; keep regular `/claim create` overlap on priority.
- [x] Persist optional `Claim.anchor` and per-owner `blockClaimSeq`; do not recreate claims from leftover blocks on load.
- [x] Delete the matching claim when the stored anchor cell is broken; reuse `/claim info|list|flag|…`.
- [x] ExplosionQueue voxel destroy emits `blockBroken` so a TNT-destroyed anchor deletes that block-claim; nearby miss does not.
- [x] Show existing `claim_boundary` wires on successful block-claim place and on overlap deny (existing claims, not the attempted volume).
- [x] Block-claim volume is cubic (±radius on Y, same as X/Z); load rebuilds volume from `Claim.anchor` so old full-height saves are not kept.
- [ ] Owner live Anarchy QA: craft, place, overlap deny, two-player protection, restart, OP break, TNT on the anchor.

## 2026-09-07: Portal Chest (personal Ender-style store)

- [x] Register `portal_chest` (`BlockId.PortalChest = 158`) with the existing chest model, lid, collision and container UI.
- [x] Author a distinct teal/purple entity texture.
- [x] Polish body/lid toward dark teal + purple portal accents; keep the gold/lime latch 1:1.
- [x] Recipe: redstone over chest over three obsidian → 1 portal chest.
- [x] Bind any physical portal chest to `player.portalChest` (27 slots, player UUID); never `VoxelWorld.chests`.
- [x] Persist on SP player snapshot and Anarchy `players.json`; missing field → empty store.
- [x] Breaking the block does not wipe personal contents; claims still use existing place/break/interact.
- [ ] Owner live QA: craft, open two portal chests, two players on one block, claim place/break, ordinary chest still shared.

## 2026-09-07: Vanilla-style visual armor for local and remote players

- [x] Audit and extend the canonical `PlayerVisual` pivot hierarchy; add no parallel player model or animator.
- [x] Render helmet, chestplate, leggings and boots as independent UV-correct cuboid shells using `layer_1` / `layer_2`, with mixed-set support.
- [x] Support leather tinted base + untinted overlay and alpha-cutout chainmail; preserve nearest filtering and shared geometry/texture/material caches.
- [x] Drive local third-person from authoritative inventory; keep all armor, including the chestplate sleeve, out of first-person camera-space geometry.
- [x] Add exact optional head/chest/legs/feet IDs to authoritative server player metadata/snapshots and apply live equip/unequip/death cleanup to existing remote views.
- [x] Verify Classic/Slim pivots, all locomotion/action poses, full/mixed/equip/unequip sets, leather and chainmail through `?qaPlayer=1` WebGL QA with a clean console.
- [x] Add visual/cache/UV/material and server→remote network regressions; final armor/player-focused 26/26 and related 117/117 pass, typechecks/boundaries/build pass.
- [x] Live two-client acceptance: distinct server players, mixed equip and chest unequip without reconnect, reverse iron-chest observation, Survival death/drop cleanup and disconnect removal; both browser consoles clean. Rejoin/reset equipment is also covered by the remote integration test.
- [x] Follow-up: invisibility hides only skin base/outer layers while armor and held item remain visible for local/remote players; first-person full equipment creates zero armor meshes. Focused regression 33/33, all typechecks/boundaries/build pass.
- [ ] Chainmail remains presentation/QA-only until a separately scoped gameplay registry/recipe/damage task explicitly adds it.

## 2026-09-07: PR #64 onto current main (PR #65)

- [x] Merge `origin/main` (PR #65) into `cursor/armor-crouch-swing-flash-3f93` without dropping cobweb/TNT/PvP/use-movement/consumables.
- [x] Delete PR #64 `heldItemEatPose` / `applyEatDrinkHeldItemPose` / `ownFoodUseProgress`; keep PR #65 `applyEatPose` + `localFoodUse`.
- [x] Keep crouch hip (`bodyYOffset`/`bodyZOffset` = 0), bright player hurt flash and air swing; keep the legacy PR #64 inflated overlay dropped while the new authoritative-equipment `PlayerArmorVisual` remains implemented.
- [x] Keep PR #62 claim wires 3px + depth test.
- [ ] Owner two-client QA of the union: crouch, PR #65 eat/drink, bright PvP flash, air swing, claim occlusion.

## 2026-09-07: Online consumable render-edge follow-up

- [x] Reproduce real order: applied pre-use command N → render-edge `interact(N)` → fixed input N+1.
- [x] Keep a newly accepted food/potion session through pre-use state `<= N`; let the first strictly newer command confirm or cancel it.
- [x] Accept an immediate captured hotbar switch only at the freshest action boundary; validate index and read the item exclusively from server inventory.
- [x] Preserve stale command, invalid slot, target block ID, face/reach and server inventory validation for targeted block interactions.
- [x] Keep delayed boundary snapshot N from clearing local eat/drink presentation; zero progress from `> N` may clear it.
- [x] Cover confirm, release cancel, slot cancel, potion completion/effect/bottle, delayed snapshot and targeted-use security regressions.
- [ ] Owner live QA: between-tick Apple/Potion use, immediate number-key/scroll switch + RMB, release/switch cancel, visible animation through the first delayed snapshot.

## 2026-09-07: six gameplay / Online regressions

- [x] Cobweb blocks ordinary jump and strongly damps vertical velocity; leaving the web restores normal jump.
- [x] Ground-support landing resets `fallDistance` after repeated low-ceiling jumps without hiding real fall damage.
- [x] Online primed TNT runs the existing render pulse while fuse/explosion remain server-authoritative.
- [x] Claims PvP checks both victim and real player attacker locations for melee, Arrow and FireArrow; wilderness stays allowed and mob/environment routing is unchanged.
- [x] Bow/sword use movement uses one shared Node-safe 0.2 transform in SP, Online prediction and server simulation, with sprint/fly-sprint disabled and no double application on wire input.
- [x] Online Apple, GoldenApple and both potions use a captured authoritative slot; stale FIFO input cannot cancel the new action; release/switch/death/reconnect do cancel; bottle overflow becomes a world drop.
- [x] Immediate local eat/drink presentation reconciles against action reject, inventory and authoritative food progress.
- [x] Automated regressions cover the six roots, PvP claim matrix, actual melee/Arrow/FireArrow, 20 bow cycles, consumable lifecycle/effects/bottles and TNT presentation/removal.
- [ ] Owner manual two-client QA: cobweb + low ceiling, TNT pulse/explosion/removal, attacker/victim claim edges, bow strafe/sprint, visible Apple/GoldenApple/potion use and cancel cases.

## 2026-09-07: Online arrow PvP + FireArrow pickup

- [x] Carry `PlayerArrow.ownerId` through `onPlayerHit` into pre/post player damage events as `attackerId`.
- [x] Route player arrows by Claims `pvp`; keep ownerless mob projectiles on `mob-damage`.
- [x] Keep authoritative swept player/block ordering, owner exclusion, Creative victim filter, FireArrow ignition and server health mutation.
- [x] Return embedded `flaming=true` projectiles to `ItemId.FireArrow`; normal arrows remain `ItemId.Arrow`.
- [x] Preserve Creative removal-only pickup, full-inventory leftover, exactly-once removal and ordinary authoritative inventory sync.
- [x] Automated regression: no-claim PvP, both Claims flag combinations, pre/post attacker, wall first/player first, miss/owner, Creative victim, fire damage/ignite, pickup identity/full/exactly-once/end-to-end sync.
- [ ] Owner manual two-client QA: wilderness Arrow/FireArrow hit, wall occlusion, FireArrow pickup counter, and `pvp=false`/`pvp=true + mob-damage=false` claim matrix.

## 2026-09-06: Integrate remote actions + Networking V2 into plugin/mining line

- [x] Merge `codex/remote-action-presentation-v2` into `cursor/claim-boundary-depth-3f93` (functional union, not file takeover).
- [x] Keep plugin platform, permissions/OP, claims, holograms, chat/nickname/console.
- [x] Keep mining lock / first-cycle / `in_progress` finish lifecycle.
- [x] Keep claim wires 3px + depth test (PR #62).
- [x] Keep Networking V2 (FIFO, commandSeq, prediction, serverTick remotes).
- [x] Add remote player action presentation (held item, cracks, swing, bow, food, block).
- [ ] Owner two-client live QA of the union (presentation checklist + mining first-cycle + claim occlusion).
- [ ] Merge this integration branch into `main` only after owner acceptance. Do not merge PR #54 directly.

## 2026-09-05: Remote action presentation v2

- [x] Authoritative presentation state в join и существующих player snapshots.
- [x] Mining/held item/bow/food/sword-block → canonical PlayerVisualAnimator.
- [x] Server-owned swing sequence; successful use effects; valid attack misses; observer dedupe.
- [x] Multi-breaker crack overlay, max stage на общем target, сохранение local path.
- [x] Lifecycle / voxel replacement / stale cleanup, deterministic server/client/overlay tests и wire join test.
- [ ] Полный ручной checklist двумя интерактивными клиентами: movement + held tool + mining hand + stages + abort/switch/finish + bow/release + disconnect. Выполненная часть описана в свежем report.
- [ ] Merge в main только отдельным решением владельца после live acceptance.

## 2026-09-06: Claim boundary depth and width

- [x] Halve screen-space claim wire width (6px → 3px).
- [x] Enable LineMaterial depth test/write; drop overlay `renderOrder` so blocks occlude the box.
- [ ] Owner QA: denied build shows a thin red AABB that disappears behind terrain and stays visible in open air.

## 2026-09-06: First FINISH at server progress 0

- [x] Distinguish missing lock (`reason: mining`) from START-accepted / not-yet-advanced (`reason: in_progress`).
- [x] Do not reset the client overlay or resend START on `in_progress`; wait for auto-break.
- [x] After `in_progress`, do not abandon via `MAX_FINISH_WAIT_TICKS` (catch-up); mouse-up still aborts.
- [x] Set `miningStartUnacked` on the first START, not only after a mining reject.
- [x] Do not treat `action_result` without `kind` as `block_break_finish`.
- [x] Regression: catch-up overlay 1.0 with 0 server ticks; short vs long A→B; A→B→C→D; dirt/stone/log/planks; 1-tick retarget; mouse-up still cancels.
- [ ] Owner QA: one client, `?miningTrace=1`, hold LMB on dirt/stone/log/planks; first overlay must break the block (pause at 100% then air is OK; restart from 0 is not). Fast and slow A→B. A→B→C→D while holding.

## 2026-09-06: First mining cycle / command-queue sync

- [x] Prove leftover idle commands applied after `beginMining` wipe `miningTarget` (cycle #1 dry, cycle #2 breaks).
- [x] Keep the lock when `appliedCommandSeq < miningStartCommandSeq`; omitted mining with `seq >= start` still cancels.
- [x] Advance mining during those stale ticks so dirt (15) is not starved by a deep FIFO.
- [x] After a successful break, a neighbor while LMB is held still breaks on the first cycle.
- [x] Bob connecting does not create the wipe; Ada leftover queue does.
- [ ] Owner QA: two Chrome clients `?miningTrace=1`; first LMB after idle must break on the first overlay; hold across A→B→C. Agent live: dirt and oak planks broke on the first overlay with B idle (FPS 4); not a ×5 matrix.

## 2026-09-06: Server mining lock hold (input.mining)

- [x] Keep `input.mining: true` while `buttonDown || miningFinishKey || miningLocked` (including `sendOnlineIdle`).
- [x] Do not turn bare idle / pause / inventory / mouse-up into mining.
- [x] After `reason: mining`, resend START, reset local progress, wait for start ack before FINISH.
- [x] Regression: 60/150-tick holds, omitted-mining wipe, resend-then-progress, mouse-up, retarget, A/B independence.
- [ ] Owner QA: two clients; B places oak planks; A holds LMB to 100% ×5; also log/stone/dirt; A mines X while B mines Y.

## 2026-09-06: Oak planks 100% overlay lock (after PR #57)

- [x] Trace dirt / stone / oak log / oak planks through the same mining pipeline (shared `miningProgressPerTick`).
- [x] Stop copying start `commandSeq` onto `block_break_finish`.
- [x] Do not skip the client mining tick while a finish is in flight just because a remote player is closer.
- [x] Resend `block_break_start` after `reason: mining` (wiped/never-started lock); finish-only retry cannot recover.
- [x] Coordinate-matched `block_update` clears finish wait; A/B mining maps stay independent.
- [ ] Owner QA: two clients; B places oak planks; overlay 100%; if the block stays, release and mine another block without waiting for B to break the planks.

## 2026-09-06: Mining lifecycle lock after 100% overlay

- [x] Split server-hold (`miningFinishKey`) from client wait (`clientWaitFinish` cleared on mouse-up).
- [x] Any finish `action_result` (ok / hard reject / `mining` / missing coords) clears finish wait + lock.
- [x] Next pointerdown on the same or another block starts mining without reconnect.
- [x] Timeout `MAX_FINISH_WAIT_TICKS` abandons a stuck in-flight finish.
- [ ] Owner QA: break dirt to 100% overlay; if it stays, release and LMB another block — crack overlay must start.

## 2026-09-06: Two-player unbreakable block

- [x] Eye inside the mined voxel skips LOS/face (DDA entry-face mismatch).
- [x] Mining ignores same-cell face mismatch; place/use still require the face.
- [x] Creative instant break ignores Survival miningTarget lock on a different cell.
- [x] Break-attempt reject logs: player, coords, blockId, stage, cancelled, miningTarget.
- [x] Two-player + claims lifecycle tests (no stale cancel, no duplicate listeners).
- [ ] Owner QA: A clips a placed dirt, B breaks it; A then breaks the next placed dirt without reconnect.

## 2026-09-05: Stuck Anarchy block after failed finish

- [x] Clear client `pendingBlockAction` on sequenced `action_result` (failed finish has no `block_update`).
- [x] Same-block retry after mouse-up / new start without looking away or reconnect.
- [x] Locked miningTarget finish skips LOS re-validation from a later commandSeq.
- [ ] Owner QA: place dirt, full crack overlay, block stays, release and break the same cell in Survival and Creative without reconnect.

## 2026-09-05: Anarchy block-break desync

- [x] Keep server mining held after client finish; do not abort that target on mouse-up.
- [x] Accept survival finish when mining started (`progress > 0`), not only at 0.95.
- [ ] Owner QA: break dirt/grass outside spawn; animation completion then release still removes the block.

## 2026-09-05: Claim boundary visibility

- [x] Unlit fog-free `#ff0000` wireframe (LineSegments2, 3px, depth-tested).
- [x] Show every overlapping claim that participates in the denied build flag.
- [ ] Owner QA: nested spawn+arena both `block-break=false` show two red boxes; sky stays pure red.

## 2026-09-05: Claim boundary wireframe on denied build

- [x] Server `claim_boundary` to the blocked player only after denied `block-break` / `block-place`.
- [x] Visualize the per-flag protection source AABB, not the first overlapping claim.
- [x] Client red 12-edge wireframe for 10s; reuse + reset expiry on repeat deny.
- [ ] Owner QA: stranger sees red claim box after a denied break/place; nearby players do not.

## 2026-09-05: Named claim commands, chat open-at-bottom, account nick typing

- [x] `/claim flag|members|addmember|removemember` accept an explicit claim name without standing inside it.
- [x] Keep standing `/claim flag <flag> <true|false>` and `/claim addmember <player>`.
- [x] Open chat always scrolls to latest messages (reveal + rAF).
- [x] Account nickname input is free-typed; InputManager no longer blurs menu fields.

## 2026-09-05: Claims overlap, chat scroll, 3D holograms, spawn respawn

- [x] Respawn at `/setspawn` world spawn, not SurvivalSystem.spawnPoint.
- [x] Claims V1 defaults, partial flags, overlapping regions, per-flag priority, `/claim priority`, richer `/claim info`.
- [x] Server-side `mobSpawn` cancel for `mob-spawn=false`; do not despawn existing mobs.
- [x] Scrollable GameUI chat (desktop wheel + mobile pan-y), stick-to-bottom, new-message hint, 200-message cap.
- [x] Networked Three.js hologram billboards; remove enter-range chat dump.
- [ ] Owner QA: spawn/arena overlap PvP, chat scroll on desktop/mobile, hologram visible in world, death→respawn at setspawn.

## 2026-09-05: Display nickname + server console

- [x] Main-menu Account panel for a locally stored display nickname (no accounts/auth).
- [x] Send valid nick on Anarchy join; keep `Player-XXXX` fallback; keep UUID `playerId`.
- [x] `ConsoleCommandSender` on server stdin with permission bypass through existing CommandRegistry.
- [ ] Owner QA: set nick, reconnect, `/op` from terminal, player without OP cannot `/op`.

## 2026-09-05: Anarchy plugin platform + base plugins

- [x] Evolve CommandRegistry + PermissionService (roles, wildcards, persistent OP/DEOP, FC_OPERATORS seed).
- [x] Plugin help standard (`/<plugin> help`) and in-game `/plugins` enable/disable/reload.
- [x] Shared TeleportService + history; TPA without replacing `/tp <x> <y> <z>`.
- [x] Spawn / Home / Back / RTP / RTP Portal using existing world spawn and bounded RTP search.
- [x] Claims with cancellable events and configurable flags (not WorldGuard).
- [x] Holograms MVP (named, lines, range, persistence). No Auction House.
- [x] Economy (Мегакоин) via EconomyService + builtin plugin. Auction House still later.
- [x] Auction House (fixed-price listings) via builtin `auction` + `AuctionService`.
- [ ] Owner in-game QA on a live Anarchy process: /op, homes, TPA, RTP portal water, claims PvP, 3D holograms.
- [x] Client hologram rendering (planes; billboard or fixed). Click actions / placeholders / pages — later.
- [x] In-game hologram editor (RMB, text/size/style/font, background, orientation, timer) on the existing plugin/renderer.
- [x] Auction House after inventory/GUI market framework.

## 2026-09-04: Anarchy spawn schematic → FsWorldStore


- [x] Extend `npm run server:import` to bake `frontier_spawn2.schem` via existing `importAnarchySpawn` into `FsWorldStore` (`ANARCHY_SPAWN_Y_SHIFT = -28`).
- [x] Refuse overwrite without `--force`; backup `dataDir/anarchy` before replacement; keep player roster.
- [x] Keep production startup as restore-only (no `.schem` on `dev:server`).
- [x] Owner/Cloud baked the real `frontier_spawn2.schem` into `server/data/worlds/anarchy` (file not in git).

## 2026-09-04: Farming V1 + Networking V2 union

- [x] Integrate PR #42 (`e5c77f3`) onto Farming `main` (`aa0ee07`) without dropping IDs 150–157 or `tickFarming`.
- [x] Keep V2 FIFO / `ackCommandSeq` / prediction / serverTick interpolation / protocol 3.
- [x] Keep Farming protocol `hydrated`/`age` and server/SP `FarmingSystem`.
- [x] Replace latest-input chase/snap characterization tests with the V2+Farming contract.
- [ ] Owner two-client walk/sprint/jump/remote/farming QA on a new world.

## 2026-09-04: Farming V1

- [x] Add stable appended block IDs 150–157 and farming item IDs without renumbering existing content.
- [x] Add dry/wet 15/16 Farmland, five crops/stems/fruits, exact pulse probabilities, Bone Meal, harvest tables, five hoes, foods, recipes, Russian names, and Survival acquisition.
- [x] Reuse canonical world block state, snapshots, interaction, drops, crafting/furnace/food, ItemVisualFactory, vegetation batching, and Online block delta paths.
- [x] Keep Anarchy server-authoritative and shared simulation Node-safe; no optimistic online mutation, per-crop timers, offline catch-up, light dependency, trampling, or moisture levels.
- [x] Cover water boundaries, planting/tilling matrix, inactive chunks, RNG/bounds, persistence, server concurrency/coalescing, rendering batches, recipes/food, and 1024/4096-position performance.
- [x] Add DEV `?qaFarming=1` and complete automated visual smoke for farmland, stages, stems/fruits, hoes, Bone Meal, and item sprites.
- [ ] Owner manual gameplay acceptance: native pointer lock, save/reload UX, furnace/crafting screens, F5/overlay, and two visible Online clients including reconnect/server restart.
- [x] Stop after Farming V1; Market/Economy/Farming V2 remain out of scope.

## 2026-09-04: Online networking v2 integration
- [x] Integration branch `cursor/online-networking-v2-integrated-3ff8` off BASE `cursor/online-networking-v2-3ff8` (no main merge).
- [x] Strict block intent: `targetBlockId`, historical `commandSeq` pose, A or reject.
- [x] Bow draw survives stale FIFO `use:false`; captured aim; 20× draw→release tests.
- [x] FIFO overflow compact continuous-state only; `queueCompacted` range; no silent drop.
- [x] Live-state invariant: checkpoint + pending == PlayerController after ACK/correction/compact/resync.
- [x] Adaptive remote interp on serverTick: 12 samples, delay grows only after underflow, bounded recovery, teleport snap.
- [x] Reconnect clears mining/bow hold; hidden-tab resync still snaps with empty pending.
- [ ] Owner two-client live QA on a real desktop (cloud VM ~4 FPS; remote delay hit 180 ms / underflow). Keep PR draft.
- [x] Farming V1 is on `main`; this union keeps it.
- [ ] Owner two-client live QA on Farming+V2 (new world).

## 2026-09-04: Online networking v2

- [x] Phase 0 baseline call graph / temporal axes (`docs/reports/2026-09-04_online-networking-v2-baseline.md`).
- [x] Explicit block action intent (validate A or reject, never B).
- [x] Explicit bow release aim (immutable after send).
- [x] FIFO movement command timeline + `ackCommandSeq` / `appliedSteps`.
- [x] Reconciliation: accepted ACK does not mutate live motion; mismatch replays.
- [x] Remote server-tick interpolation telemetry (PR #38 clock kept).
- [x] Session/reconnect: queue + actionSeq reset on `resetConnectionInput`; hide still sends idle.
- [x] Remove latest-input jump OR / use-edge bow fire / Model B extraTicks compare.
- [x] Protocol bump to 2. Tests + typecheck.
- [ ] Owner two-client live QA (local / block / bow / remote matrix). Keep PR draft until confirmed.
- [ ] Do not merge main.

## 2026-09-04: Local interaction aim (live look)

- [x] Trace camera RAF look vs 20 TPS `PlayerController.viewDirection` raycast/bow.
- [x] One `localInteractionAim` source: player eye + `InputManager` yaw/pitch.
- [x] Refresh selection outline every render; break/place/bow use the same aim.
- [x] Do not change fixed-tick physics, server authority, or remote interpolation.
- [x] Tests: live look vs stale tick look; selection===action; bow matches camera; unchanged look matches controller.
- [ ] Owner: look between two logs — outline matches crosshair; bow flies along first-person aim.
- [ ] Do not merge main.

## 2026-09-03: Remote player interpolation v1

- [x] Server-tick snapshot buffer per remote (`player_state.tick`), not packet arrival time.
- [x] Local render clock: `latestServerTick + elapsedSinceLatest - 2 ticks` (100 ms delay).
- [x] Linear xyz/pitch/velocity, shortest-path yaw, midpoint booleans. Bounded 100 ms velocity extrapolation, then hold the capped pose.
- [x] Hold the first snapshot until a timeline exists. Rejoin resets the buffer. Despawn disposes it.
- [x] Drive `PlayerVisualAnimator` from interpolated velocity + grounded/sprint/sneak. Actions stay false/0.
- [x] DEV F3 nearest-remote HUD + `?remoteDiag=1` 1 Hz timeline log.
- [x] Deterministic tests A–K + irregular arrival + yaw wrap + telemetry.
- [ ] Owner two-client QA: A walks/sprints/jumps/strafes/flies, B observes. F3/`?remoteDiag=1` buffer healthy, underflow ~0 on localhost.
- [ ] Remote attack/mining/bow/eating sync — **next PR**, not this one.
- [ ] Do not merge main. Do not touch local prediction / PlayerController / server TPS.

## 2026-09-03: Online Creative Flight permission (PR #37)

- [x] Prove live stationary-flight dump: server hover `fly=true vy=0`, client prediction `fly=false` + gravity.
- [x] Trace `creativeFlightAllowed` on live Online controller vs scratch vs snapshot gamemode. SP sets it every tick; Online did not.
- [x] Sync permission on welcome/startSession, tickOnline, snapshot-before-reconcile, inventory, respawn, reconnect. Copy it onto prediction scratch.
- [x] Stationary hover 10s / flight forward / SHIFT / reconnect / alt-tab / walk-jump tests. No Y-tolerance / smoothing / timeline redesign.
- [ ] Owner: Normal Online stationary Creative Flight — no rapid Y oscillation, `corr/s=0`, same as Singleplayer.
- [ ] Do not merge main.

## 2026-09-03: checkpoint extra source (PR #37)

- [x] Trace live `extra=3` with `tickGap=1 physicsTicks=1`: `extraTicks = simTicks = serverTick - lastAckedServerTick`, not seqGap.
- [x] Prove latest-only pending slot + lastStateTick-on-receive makes lastAckedServerTick stale.
- [x] Dump real extra assignment site, pending overwrites, applied per-tick input, checkpoint/comparable/server y/vy.
- [x] Stationary flight Y jitter was Creative Flight permission (not leftover vy / extra ticks).
- [ ] Do not merge main.

## 2026-09-03: prediction checkpoint (PR #37)

- [x] Timeline simulator: client seqs vs latest-input server ticks; reproduce `seq=545 gap=2 physicsTicks=1`.
- [x] Model B: compare last-accepted pose + `simTicks` of snapshot latest input. `inputSeq` is state, not the checkpoint. `serverTick` is the checkpoint.
- [x] Do not patch seqGap / tolerance / lerp / FIFO.
- [x] Lockstep 1:1 still accepts; coalesce 2-vs-1 now accepts on checkpoint (history[N] still one walk step ahead).
- [ ] Owner: one tab localhost walk/sprint/strafe/jump/flight/flight+SHIFT/stationary flight → `corr/s=0`, visually ≈ `predNoState`.
- [ ] Do not merge main.

## 2026-09-03: one-correction diagnostic (PR #37)

- [x] Full `[corrDiag:first]` dump: seq, timing, physicsTicks, input, history vs snapshot, world, firstDiff.
- [x] Prove `physicsTicks` compare path (`history[N]` vs `history[N]+extra`). Do not treat `inputSeq` as a physics tick.
- [x] Lockstep pose dumps 1/2/3/10/20: stationary, walk, strafe, jump, flight, flight+SHIFT. WorldInstance 1:1 vs `predictLocalMove` matches on Anarchy.
- [ ] Owner: `http://localhost:4173/?corrDiag=1`, one tab, W 5s, paste the first dump. No fix until that exists.
- [ ] Do not merge main.

## 2026-09-03: hidden-tab Page Visibility (PR #37)

- [x] Prove single-tab hide/show desync: BACKGROUND skips tickOnline, server keeps lastInput, duplicate-seq ignore, 4-tick catch-up.
- [x] DEV visibility probe + F3 `visibility/focus/hiddenDurationMs/resumeTicks/resumeSnapshots` + server `inGap/inBurst`.
- [x] Hide → one idle; resume → clock reset + authoritative resync (no physics/tolerance/TPS change).
- [x] Tests: 2 s freeze, 5× walk, flight+SHIFT; legacy corr storm vs policy corr=0.
- [ ] Owner: one game tab, switch away 1–2 s, return; walk then flight+SHIFT. Expect immediate stable movement, not a corr storm.
- [ ] Do not merge main.

## 2026-09-03: session isolation + event-loop / reconnect load (PR #37)

- [x] One logical player = one movement socket; resume invalidates the old connection.
- [x] DEV session fingerprint / connectionId / activeSockets on F3 (never log the token).
- [x] Per-chunk modification serialize; budget new chunk generates on the tick loop.
- [x] Client longtask/frameSpike + server lateness/ELD/callback diagnostics.
- [x] DEV `?quietWorld=1` for a 1-chunk load isolation run.
- [ ] Owner: **one tab only** — walk/sprint/jump/strafe/flight/fly+SHIFT; record F3 loop/sess lines.
- [ ] Do not merge main.

## 2026-09-03: 20 TPS server clock + catch-up comparable snapshots (PR #37)

- [x] Prove corr/s≈3 is 17 Hz snapshots vs 20 Hz prediction (catch-up 2-tick pose vs history[N]).
- [x] Absolute `setTimeout` slot so localhost outer loop stays ~20 Hz.
- [x] `player_state.physicsTicks` + coalesced compare; do not hide pose error with lerp/tolerance.
- [x] DEV tickClock on F3; log every correction.
- [ ] Owner localhost: walk/sprint/jump/strafe/flight/fly+SHIFT corr/s=0 vs `predNoState`.
- [ ] Do not merge main.

## 2026-09-03: Incoming local `player_state` side effects (PR #37)

- [x] Owner A/B: `predNoState` smooth vs normal jitter → isolate incoming `player_state`.
- [x] Pose-only accept (xz/y); speed/onGround/flying are softReject, not restore+replay.
- [x] Queue local snapshot apply to the next 20 TPS tick; skip unchanged survival restore.
- [x] DEV `?predStateObserve=1` + category skips; keep `predNoState` and `[firstBadEvent]`.
- [x] Regression: matching-pose snapshots with wrong `vy` do not rewind or jitter render.
- [ ] Owner localhost: Normal Online walk/sprint/jump/strafe/flight/fly+SHIFT should match `predNoState`.
- [ ] Do not merge main.

## 2026-09-03: Online network-path isolation (PR #37)

- [x] Split `predNoNet` into independent DEV `predNoState` / `predNoSend`; F3 labels.
- [x] Trace every local-player network mutation; first visible jitter dump.
- [x] Accepted local `player_state` is a motion/render no-op (no look/riding/gamemode writes unless changed).
- [x] Optional input `clientSentAt` and snapshot `netTiming` for localhost seq RTT.
- [ ] Owner localhost 4-mode matrix: normal / noState / noSend / noNet; walk/sprint/jump/strafe/flight/fly+SHIFT.
- [ ] Do not merge main.

## 2026-09-03: LocalPlayerRenderState (PR #37)

- [x] Revert frame-origin `previousPosition` restore (can move backward toward S1).
- [x] Separate render poses from physics `previousPosition`; interpolate adjacent sim states.
- [x] Prove 0/1/2/3-tick timelines; synthetic 60–165 FPS monotonic; SP vs no-net vs lockstep.
- [x] F3 signed render/camera deltas; `?predNoNet=1`.
- [ ] Owner localhost: Online vs SP vs `?predNoNet=1`; F3 `neg/s=0` on flat ground.
- [ ] Do not merge main.

## 2026-09-02: Fixed-step interpolation window (PR #37)

- [x] Prove leftover/dt lerp against last-inner `previousPosition` hitch-steps ~one physics tick on a 2-tick frame (`corr/s=0`).
- [x] Restore render origin to the pose before this frame's ticks in `Game.frame` (SP + Online).
- [x] Regression: two-tick hitch timeline + hitchy 60 Hz walk SP/Online; no extra lerp/smoothing/tolerance.
- [ ] Owner localhost QA: walk/sprint/jump/strafe/flight/fly+SHIFT; F3 `corr/s=0`; hitch should not teleport.
- [ ] Do not merge main.

## 2026-09-02: Diagnose Online corrections + 20 TPS catch-up (PR #37)

- [x] Instrument one `kind=corrected` dump (seq, history, snapshot, input, world hints, hypotheses).
- [x] Measure snap gen/sent/recv/drop; F3 `state/s=18` vs `prd/s=20` was server interval drift.
- [x] Lockstep client vs server PlayerController: identical; 2-vs-1 latest-input is ~one walk step.
- [x] Server catch-up with a single trailing `player_state` (no FIFO, no lerp, no tolerance change).
- [ ] Owner localhost QA: clean walk `corr/s≈0` `state/s≈20`; sprint/strafe/jump/flight; bow/stop/remesh still immediate.
- [ ] Do not merge main.

## 2026-09-02: Remove Online movement FIFO (PR #37)

- [x] Diagnose 300–400 ms feel + 3–4 s bow delay as `inputQueue` (64 × 50 ms).
- [x] Restore latest-input movement; latch jump and use-release; keep attack/break/place immediate.
- [x] Snapshot `inputSeq` = last received seq used this tick; do not replay skipped movement seqs.
- [x] DEV bow timing (`FC_DEBUG_BOW=1`, `?bowDiag=1`).
- [x] Tests: burst/latest seq, 64-packet no backlog, stop, jump latch, bow fire next tick.
- [ ] Owner localhost QA: immediate move/stop/look/flight; bow release within a tick; remesh still instant.
- [ ] Do not merge main.

## 2026-09-02: Online local-motion pipeline vs singleplayer (PR #37)

- [x] Trace SP vs Online input → fixed step → PlayerController.tick → previousPosition/position → alpha → camera.
- [x] Prove accept-path is side-effect free; remaining 20 Hz was lastInput coalescing rewinding onto previousPosition.
- [x] Server latest-input (FIFO queue reverted — it caused 300–400 ms feel and 3–4 s bow delay); do not collapse lerp except true snap.
- [x] DEV F3 local-player motion HUD + `?motionDiag=1` 2 s trace.
- [x] Pipeline numeric comparison (SP / 1:1 / coalesce / queue) + prediction/server/remesh tests.
- [ ] Owner localhost QA: walk/sprint/jump/strafe/flight vs singleplayer; F3 `corr/s=0`.
- [ ] Do not merge main.

## 2026-09-02: Online Anarchy prediction-history jitter fix (PR #37)

- [x] Store predicted movement state after each local `input.seq`.
- [x] Compare `player_state` to the predicted pose at that seq; skip rewind when within tolerance.
- [x] Duplicate/coalesced server `inputSeq` semantics (lastInput once per tick).
- [x] Focused tests: accept/no-touch, delayed snapshot, correction+replay, coalescing, walk/sprint/jump/fly/descend, snap, reconnect.
- [x] DEV F3 prediction debug line (`Pred accept|corrected|…`).
- [ ] Owner two-client localhost QA vs singleplayer feel.
- [ ] Do not merge main.

## 2026-09-02: Online Anarchy local prediction + urgent block remesh

- [x] Investigate client/server movement: `tickOnline` sent input, waited for `player_state`, then chased X/Y/Z with `stepTowardTarget`.
- [x] Client-side prediction + seq ack + rewind/replay on the existing `PlayerController`; no second physics system; GRAVITY/JUMP unchanged; SP physics unchanged.
- [x] Urgent live-mutation remesh (dirty chunk + border neighbors) without raising `WORLD_JOB_BUDGET_MS`.
- [x] DEV-only `FC_DEBUG_TICK_MS` plus measured walk/jump ticks; no production profiler; no guess-fix (ordinary ticks ≪ 50 ms).
- [x] Targeted tests for prediction, jump/landing, snap, reconnect, urgent remesh, server tick latency.
- [ ] Owner manual QA: walk/sprint/jump series, place/break (including underfoot and chunk border), door/slab/rail/torch, hitch feel.
- [ ] Do not merge main.

## 2026-09-02: integrate UI PR #22 with server + breaking + player main

- [x] Merge exact `origin/main` `020d9d3` into the existing `codex/ui-visual-system-pass` branch with an ordinary no-ff merge; no rebase/reset/force/new PR.
- [x] Preserve `GameUI` live online status, authoritative cursor/action/container flow, death/respawn/chat and every current caller while retaining the UI visual system.
- [x] Preserve `Game.tickOnline`, GameplayKernel, server authority, save/lifecycle ownership, PR #28 breaking overlay and PR #31 PlayerVisual/F5 without gameplay changes.
- [x] Keep Press Start 2P/Inter/OFL assets, UI tokens, larger responsive HUD and authored hunger icons, loading hierarchy, compact Creative, World Select hierarchy and all `?qaUi=` fixtures.
- [x] Complete delete-dialog accessibility with description, deterministic Tab/Shift+Tab loop, Escape and trigger-focus restoration.
- [x] Automated acceptance: UI 50/50, combined regression 241/241, sim 42/42, server 73/73, all typechecks/boundaries/smokes/build/size/archive PASS; exact-main comparison adds no failure class.
- [x] Browser acceptance: 28/28 responsive geometry cases plus HUD states, Creative interaction, World Select focus/cancel/Escape, online offline-state and retained player/breaking fixture routing.
- [ ] Native device/pointer-lock/touch acceptance and two visible Online clients remain owner QA; no skin selector, custom upload, touch perspective button or new gameplay belongs to this integration.

## 2026-08-30: UI visual system / HUD / loading / Creative / World Select

- [x] Self-host Press Start 2P + Inter Cyrillic/Latin WOFF2, add canonical UI tokens and preserve a dedicated debug monospace role.
- [x] Split loading brand/phase/progress/detail hierarchy; visible determinate percent and accessible progress semantics without remounting updates.
- [x] Unify desktop HUD/status width, enlarge the 9-slot hotbar, retain armor/red/absorption hearts and replace hunger glyphs with authored full/half/empty icons.
- [x] Remove Creative catalog dead space while retaining the existing stage, scroll host, dynamic patch path, context callback and pointer-lock lifecycle.
- [x] Keep the Creative close control outside the panel with a measured 44–56 px responsive target and no panel overlap.
- [x] Improve World Select hierarchy, mode badge, selected marker, primary Play and danger Delete; replace native confirm with an accessible in-game dialog using the same callbacks.
- [x] Add isolated DEV `?qaUi=` fixtures and automated UI/font/layout contracts; typecheck, targeted 46/46, build/size/archive pass.
- [x] Actual-browser 28-case desktop/mobile matrix plus Creative and World Select interaction smoke; zero browser console diagnostics.
- [ ] Native-device review with actual touch safe-area insets, OS browser chrome and gameplay pointer lock; automated viewport emulation does not close that hardware gate.
- [ ] Resolve unrelated full-suite CPU timeouts/fingerprint/parser/RPC baseline separately; do not relax them inside a UI task.
## 2026-09-08: player skin selector, appearance sync, nameplates

- [x] Main-menu «Персонаж» preview uses canonical `PlayerVisual` + `PlayerSkinRegistry` + `PlayerSkinGeometryCache`.
- [x] Skin selector lists all 45 production skins; preview/cancel/confirm; confirm goes through `Game.setPlayerAppearance()`.
- [x] Client stores `{ skinId, model, layers }` in `fc.player.appearance`; Online Anarchy is server-authoritative and persists in `players.json`.
- [x] Join/welcome/`player_joined` carry appearance metadata; live change uses `appearance` / `player_appearance`; never PNG/base64/texture bytes and never per-tick appearance.
- [x] Remote nameplates (nickname + ❤ HP) are player presentation, billboard sprites, interpolated with `RemotePlayerView`, hidden in first/third person for the local player, and follow existing invisibility + distance fade.
- [ ] Owner two-client visual QA of selector, live skin change, nameplate damage/heal, and invisibility.

## 2026-09-02: integrate PR #31 player presentation with authoritative main

- [x] Modern Java 64×64 skin contract; 45 unique supplied skins + authored UV QA sheet; Classic/Slim metadata and all six outer-layer toggles.
- [x] Canonical 1.8-block articulated `PlayerVisual`, independent modern left/right UV, 4 px Classic / 3 px Slim arms and correct Slim shoulder pivot.
- [x] Shared ref-counted skin textures and cached player geometry; runtime appearance swap without world reload; first-person arm shares appearance/right sleeve.
- [x] F5 first/back/front cycle in active gameplay only; 4-block camera, 8-probe collision through canonical block collision boxes, smooth restore, authoritative target unchanged.
- [x] Render-frame locomotion/use/combat poses, third-person held items from `ItemVisualFactory`, entity light/hurt/invisibility.
- [x] DEV `?qaPlayer=1`, automated skin/asset/animator/camera tests, live WebGL visual QA with clean console.
- [ ] Before publication, confirm ownership/licensing of every user-supplied skin; recognizable third-party character art is not cleared by code integration.
- [x] After UI PR integration: character/skin selector in the main menu using canonical `PlayerVisual` + `Game.setPlayerAppearance()`; localStorage appearance; no custom PNG import yet.
- [x] Later appearance metadata: rare `{ skinId, model, layers }` join/`appearance`/`player_appearance` events; never texture bytes in snapshots.
- [x] Merge authoritative Online Anarchy / GameplayKernel / EntityHost / tooling main and merged PR #28 without restoring client world simulation.
- [x] Replace the `RemotePlayerView` box with shared `PlayerVisual`; keep snapshot interpolation ownership and feed only available authoritative movement/state.
- [x] Keep protocol unchanged for this integration: default remote appearance, neutral empty hand, no guessed item and no raw/per-tick skin payload.
- [x] Preserve F5/input/pointer-lock/session recovery and authoritative eye/look targeting in all perspectives.
- [x] Automated acceptance: focused 41/41, expanded player/server/network/overlay 236/236, sim 42/42, server 73/73, typechecks/boundaries/smokes/build/size/archive PASS; exact-main full-suite comparison adds no new failure class.
- [x] DEV WebGL acceptance for Classic/Slim, outer layers, all poses, held categories, first/back/front and merged breaking-overlay harness.
- [ ] Hardware gameplay acceptance: native pointer-lock F5/camera collision against tight caves/stairs/fences, landscape mobile performance and two visible browser clients. Pure collision/server tests and standalone QA harness do not replace this final device pass.

## 2026-09-02: integrate PR #28 block breaking overlay with authoritative Anarchy main

- [x] Visual-only 10-stage crack overlay consuming `session.miningProgress`; mining gameplay unchanged.
- [x] Canonical `BlockBreakingOverlay` + `WorldRenderer.setBreakingProgress`; no chunk remesh on stage change.
- [x] Shape-aware overlay uses canonical `world/blockGeometry` selection contract (cube/slab/stairs/fence/door required; other selection shapes reuse the same path).
- [x] Original production masks at `public/textures/gui/destroy/`; checked against procedural pixels.
- [x] DEV `/?qaBreaking=1` harness; HUD mining bar kept for the parallel UI branch.
- [x] Merge current `origin/main` `a305dc5` into the existing PR #28 branch without rebase; preserve GameplayKernel, server-authoritative mining, block states/updates, interpolation and plugin platform.
- [ ] Native desktop/mobile visual QA of the report checklist (dirt/stone/tools, cancel, chunk border, cave, selection outline).

## 2026-09-01: Phase 8 plugin platform

- [x] Server-only PluginManager lifecycle, scoped ServerAPI, EventBus isolation, command unregister.
- [x] Shared semantic event catalog + server adapter. Pre-events actually cancel; post-events observe.
- [x] Discovery from `server/plugins/` (missing dir OK). `PLUGIN_API_VERSION` separate from protocol/schema.
- [x] Example/test plugin (`/hello` + join). Canonical copy: `server/plugin-examples/hello.ts`. Docs: `docs/PLUGINS.md`.
- [x] Stock `npm run dev:server` does not register `/hello`. Local QA: copy into `server/plugins/` or `FC_EXAMPLE_PLUGIN=1`.
- [x] Tests: plugin-platform 18 + boundaries 4; tsc + typecheck + boundaries PASS. Production client dist has no PluginManager.
- [ ] Owner local QA: no-plugin start (`/hello` unknown), then copy or `FC_EXAMPLE_PLUGIN=1`, `/hello`, join once, disable, broken plugin, Anarchy + two clients, Singleplayer has no plugins.
- [ ] Do not merge main. Do not implement homes / TPA / economy / kits. Do not start another architecture phase.
- [ ] Do not touch PR #22 / #28 / #31.

## 2026-09-01: inactive Anarchy client world sync

- [x] Drain lighting/remesh while online PAUSED/BACKGROUND; packets already applied VoxelWorld.
- [x] Do not run a second client simulation or packet replay queue.
- [x] Tests: `inactive-client-world-sync` + retained session/Anarchy/fluid packs.
- [ ] Owner local QA: inventory, pause, tab, fluid, two clients.
- [ ] Do not merge main.

## 2026-09-01: Phase 7 tooling split

- [x] Separate `tsconfig.sim.json` / `tsconfig.client.json` / `tsconfig.server.json`.
- [x] Shared sim compiles without DOM and without Three. Server does not import rendering/Three.
- [x] Neutral `Vec3` / `MoveInput` / `LifecycleState` adapters. No gameplay rewrite.
- [x] Import guards (`npm run check:boundaries`) + Node smokes (`smoke:sim`, `smoke:server`).
- [ ] Owner local QA: SP + Anarchy + two clients — **no intended gameplay change**.
- [ ] Do not merge main. Do not touch PR #22 / #28 / #31. Do not close #30 / #32.

## 2026-09-01: Online Anarchy initial entity lighting finalize

- [x] Review PR #30: join-time mobs/drops/falling/arrows/TNT re-sample on visual sync without hurt.
- [x] Minecart interpolate also re-samples (same online skip-`update` race as mobs).
- [x] Tests: two-mob isolation, minecart interpolate, skeleton snapshot restore. Budget stays 2.
- [ ] Owner local QA: A11 (day, night, hit already lit, later spawn, fly chunks, two clients, minecart if present).
- [ ] Do not merge main. Do not close PR #30. Phase 7 is a **separate** stacked branch.

## 2026-08-30: Online Anarchy initial entity lighting

- [x] Visual sync always samples current world light (not only hurt flash).
- [x] Join-time / restored mobs pick up light after chunk lighting without a hit.
- [x] Dynamic spawns stay correct. Drops/falling/arrows/TNT interpolate use the same contract.
- [x] No LightEngine rewrite. `WORLD_LIGHT_BUDGET_MS = 2`. Server remains headless.
- [x] Tests: `entity-initial-lighting` (join vs dynamic vs hurt-not-required, day/night, snapshot path).
- [ ] Owner local QA: A11 (day, night, hit already lit, later spawn, chunk move, two clients).
- [ ] Do not merge main. Phase 7 tooling split is a **separate** branch after this fix.

## 2026-08-30: Phase 6 RNG + lighting adapters

- [x] `RandomSource` / `RandomFn` for simulation; live hosts use `SYSTEM_RANDOM` (no world-seeded live stream).
- [x] Simulation call sites (drops, explosions, mobs, arrows, knockback resistance) go through the injected source. Visual/audio keep `Math.random`.
- [x] `LightingAdapter`: deferred client vs immediate server. `processDeferredLighting` is a no-op on immediate worlds.
- [x] LightEngine flood / lateral sky / `WORLD_LIGHT_BUDGET_MS = 2` unchanged.
- [x] Tests: `random-source` 6, `lighting-adapter` 4; targeted 12 files 167/167. `tsc` clean. Production 3.65 MiB / 221 files.
- [x] Full check 1169 passed / 8 failed (authored ENOENT + minecart 5s timeouts, same class as #27).
- [ ] Owner local QA: SP + Anarchy lighting look the same; spawn/loot not obviously reseeded; no client scheduler on server.
- [ ] Do not merge main. Do not start Phase 7. Draft PR **#29** stacked on **#27**.

## 2026-08-30: Online Anarchy chest GUI sync

- [x] Apply `inventory.window.slots` to the live chest/furnace object while the container GUI is already open.
- [x] Flush the existing `inventory` message to every connected player viewing the same chest/furnace.
- [x] No new protocol type. No GameplayKernel / persistence / Phase 6 changes.
- [x] Tests: `online-container-sync`, `anarchy-chest-sync`, existing container/inventory/anarchy packs.
- [ ] Owner local QA: put/take visible immediately; two clients; close/reopen still matches. Stacked under Phase 6. **Do not merge main.**

## 2026-08-30: Phase 5 persistence port

- [x] Canonical `WorldSnapshot` (`schemaVersion` 1) shared by Singleplayer and Server.
- [x] `WorldStore` + `IdbWorldStore` (existing IndexedDB names) + `FsWorldStore` (existing `meta`/`world`/`players` files).
- [x] Mapper layer; `server:import` goes dump → snapshot → store.
- [x] Corrupt FS save throws; empty dir still creates. Anarchy id/path/spawn policy unchanged.
- [x] Tests: `world-snapshot`, `idb-world-store`, `fs-world-store` + existing anarchy persist.
- [ ] Owner local QA: SP existing world round-trip; Anarchy restart; two clients after restart.
- [ ] Do not merge main. Do not start Phase 6 (RNG + lighting adapters). Draft PR stacked on **#25**.

## 2026-08-30: entity death animation smoothness

- [x] Client render-clock for mob death pose (`deathVisualElapsed` from `Game.frame` / `rawElapsed`). Simulation `deathSeconds` stays 20 TPS for lifetime/removal.
- [x] Same pose as before: 0.7 s, 90° fall, 25% shrink. No new animation. No 60 FPS server ticks.
- [x] Death event starts the visual clock once; repeated `dead` snapshots do not restart it.
- [x] Interpolation supplies base x/y/z/yaw; death rotation.z / scale applied on top in `syncMob`.
- [x] Regression tests in `tests/entity-death-animation.test.ts` (11, headless elapsed + mesh pose).
- [x] Targeted packs + `tsc` + production build 3.64 MiB / 221 files. Full check 1133/7 baseline failures unchanged.
- [x] Owner local QA: SP kill unchanged; Anarchy + two clients smooth death; other living mobs keep moving.
- [x] Phase 5 persistence port is on `cursor/shared-persistence-port-bbb1` (stacked on #25). **Do not start Phase 6.**

## 2026-08-30: Phase 4 EntityHost

- [x] `EntityHost` / `HeadlessEntityHost` / `ThreeEntityHost` — entity simulation without constructing Mesh / Geometry / Material.
- [x] Managers accept `Object3D | EntityHost`; SP shares one Three host; Anarchy server uses Headless (no `ItemVisualFactory`, no dummy scene, redstone without `root`).
- [x] Draft PR **#24** stacked on PR #23 (not origin/main).
- [ ] Owner local QA: SP mobs/drops/arrows/minecarts/TNT look the same; Anarchy server still simulates entities; death→respawn WASD and Anarchy→menu→Anarchy still work.
- [ ] Do not merge main. Do not start Phase 5+ (persistence envelopes, RNG, plugins, renderer folder moves, protocol).

## 2026-08-30: Phase 3 shared block geometry

- [x] Simulation AABB / neighbor shapes / attachment normals in `src/world/blockGeometry.ts` (no Three.js).
- [x] Rendering `specialBlockGeometry` keeps UV, torch matrices, outline, lantern/chain mesh; re-exports the same sim definitions (no second AABB table).
- [x] Server and world collision/selection/placement/use/rails/ladders import `world/blockGeometry`, not `rendering/specialBlockGeometry`.
- [x] Draft PR **#23** stacked on PR #21 (not origin/main).
- [x] Owner local QA: SP + Anarchy collision, selection, place torch/stair/slab/lantern/chain/fence/rail/button. Death→respawn WASD and Anarchy→menu→Anarchy still work.
- [x] Phase 4 EntityHost is on `cursor/shared-entity-host-bbb1` (stacked on #23). **Do not start Phase 5+.**

## 2026-08-29: Phase 2 shared interaction

- [x] One simulation `useHeld` / placement path for SP and Anarchy server (`src/gameplay/useInteraction.ts`).
- [x] Host effects stay split: SP UI/SFX vs server events/window/inventoryDirty.
- [x] Online client still sends `interact` only (no local place/use sim).
- [x] No Phase 4+ (EntityHost, persistence, RNG, plugins, renderer moves). Protocol unchanged.
- [x] Draft PR **#21** stacked on PR #20 (not origin/main).
- [x] Owner local QA: SP place/use (torch/door/lantern/slab/bucket) and Anarchy interact/place match; death→respawn WASD and Anarchy→menu→Anarchy still work.
- [x] Phase 3 geometry extraction is on `cursor/shared-block-geometry-bbb1` (stacked on #21). Phase 4 EntityHost is on `cursor/shared-entity-host-bbb1`.

## 2026-08-29: online session transition WASD

- [x] Resume/re-entry after Anarchy→SP→Anarchy accepts a new client input seq (server resets lastInputSeq).
- [x] Stale AnarchyClient / old websocket callbacks ignored.
- [x] PR #19 death→respawn contract kept. Draft PR **#20** stacked on #19 (not origin/main).
- [ ] Owner local QA (fresh / menu / SP / Anarchy transitions, repeat). **Do not merge main.**
- [x] Phase 2 interaction unify is on `cursor/shared-interaction-bbb1` (stacked on #20). Phase 3 geometry is on `cursor/shared-block-geometry-bbb1`. Phase 4 EntityHost is on `cursor/shared-entity-host-bbb1`.

## 2026-08-29: online respawn WASD (stabilization)

- [x] Canonical server death: every lethal path flushes `health` dead→alive then respawns (`respawnIfDead`).
- [x] Client stays PLAYING after respawn: no BACKGROUND from pointer-lock/focus blur; lock acquire resumes first.
- [x] Not a `/kill` special case; not client-authoritative movement; GameplayKernel / interpolation / fluids untouched.
- [x] Targeted tests: death paths, consecutive deaths, two clients, chat/tab/pointer-lock lifecycle. Draft PR **#19** stacked on #18 (not origin/main).
- [ ] Owner local QA (zombie/fall/fire/lava/TNT/`/kill`, chat, ESC, two clients, repeat deaths). **Stop for that QA. Do not merge main.**

## 2026-08-29: GameplayKernel (Phase 1)

- [x] Shared simulation order in `src/gameplay/GameplayKernel.ts` for SP `Game` and Anarchy server.
- [x] Unify `daylightFactor`; no second daylight curve for sky/mobs/sunlight.
- [x] Server player physics runs in the kernel `players` step (after world/falling).
- [x] Draft PR #18 stacked on PR #17 (not origin/main).
- [ ] Owner SP + two-client QA: movement, mobs, fluids, minecart, TNT, combat — behavior should match PR #17.
- [ ] Do not merge main until that QA.
- [x] Next: Phase 2 interaction unify (`useHeld` / `useTargetOrItem`) — see section above. Phase 3 geometry extracted. Phase 4 EntityHost is on `cursor/shared-entity-host-bbb1`.

## 2026-08-29: online blockstates / live fluids / respawn input

- [x] WASD after death/respawn: health dead→alive + restore PLAYING input lifecycle (not a per-key hack).
- [x] Network `BlockRenderState` on live block packets; server `onCommittedBlockState`.
- [x] Client `applyNetworkBlockChanges` so live fluids keep corner slopes (reuse `fluidCornerHeight`).
- [x] Server interact/placement from look + raycast; button/door state broadcast.
- [x] Targeted tests (respawn movement, directional states, live fluid remesh, persist) 35/35; production build/size PASS.
- [x] Draft PR #17 stacked on PR #16 (not origin/main).
- [ ] Owner two-client localhost QA (respawn WASD, directional place, button/door, live water/lava slope).
- [ ] Do not merge main until that QA.

## 2026-08-29: entity interpolation / input / visual sync

- [x] Time-based remote entity interpolation (snapshot history + delay, not FPS lerp).
- [x] WASD recovery after chat / blur / visibility / pointer lock / tab switch.
- [x] Server-driven hurt / death / bow visual / arrow render mapping.
- [x] Targeted interpolation + input + visual-event tests.
- [ ] Owner two-client localhost QA (smooth mobs, WASD after tab/chat, hurt/death/bow/arrow).
- [ ] Do not merge main until that QA.

## 2026-08-29: full Anarchy server gameplay

- [x] One integration pass: listed Anarchy systems request → server validate → mutate → sync. Reuse existing managers in `ServerGameplay`.
- [x] Online client skips local simulation; snapshots + inventory/health/effects/time/block_batch.
- [x] Shared inventory actions; melee PvP; death drops; potions/effects; TNT; fluids on server World.tick.
- [x] Persist entities/inventory; explicit `npm run server:import` only (no auto IndexedDB, no `.schem`).
- [x] Targeted tests 22/22 (`anarchy-server` + `anarchy-gameplay`). Docs + draft PR. **No main merge.**
- [ ] Owner two-client localhost QA before any main merge.
- [x] Explicit `npm run server:import -- --schem` of `frontier_spawn2.schem` (file stays local, not in git).
- [ ] Later: VPS deploy, accounts, anti-cheat beyond look/reach/mining checks.

## 2026-08-29: Anarchy server QA fixes (no new features)

- [x] Diagnose missing accepted spawn (IndexedDB vs procedural server world); do not fake `.schem` import.
- [x] Fix local rubber-banding: server-authoritative 20 TPS + smooth client chase, stale snapshot drop, client-side look.
- [x] Fix break/place: look-sync raycast, `block_result`, reach slack, broadcast + persist.
- [x] Regression tests for motion, break/place, two-client, reconnect, persist.
- [ ] Owner localhost QA (one client / two clients / restart / no-server toast) before any main merge.
- [ ] Explicit IndexedDB → server dump import of the accepted spawn map (owner export, then `npm run server:import`).

## 2026-08-29: local authoritative Anarchy server (foundation)

- [x] Architecture audit of actual `origin/main`; no Colyseus remnants; IndexedDB Anarchy was client-authoritative.
- [x] Separate Node server process, localhost WebSocket, configurable host/port, graceful shutdown.
- [x] Server-side Anarchy world lifecycle + filesystem persist; no silent `.schem` import.
- [x] Client connect from **Анархия PvP**; unavailable server → toast, stay in menu.
- [x] Authoritative join/spawn, input movement, two-client visibility, break/place, chat, command registry, PluginManager.
- [x] Singleplayer path kept; online vs SP ownership split documented.
- [x] Targeted server tests 14/14; tsc/build/size PASS. Full suite baseline failures unchanged (authored assets ENOENT, minecart timeouts).
- [ ] User localhost QA (two browsers, persistence, chat) before any main merge.
- [ ] Explicit IndexedDB → server dump import of the accepted spawn map (not in git).
- [ ] Later: VPS deploy; accounts. Gameplay systems from the foundation pass are on the server in the full-gameplay branch.

## 2026-08-29: lateral skylight / lighting quality

- [x] Vertical baseline + bounded resumable lateral frontier, 14-step falloff, typed ring and deadline/hard work caps; 2 ms PLAYING budget and render distances retained.
- [x] All eight mesh lighting dependencies; skip-blocked/near-unlock scheduling preserved.
- [x] Regional sky removal/recompute, six-face external block-light import, same-bounds restart, coalesced final versions and reader refresh.
- [x] Canonical cube/special exposed-cell sampling with separate modest AO; no ambient/gamma increase.
- [x] Gameplay lighting deferred, including furnace/getters; direct sun remains distinct from lateral light.
- [x] 228-test targeted pass, extended before/after CPU benchmark and existing DEV scene/browser checks.
- [x] Integrate main `25fb847` at height256: occupancy/implicit sky, paged snapshots, bitset queue flags, import restart and all four deferred Game paths. Same Draft PR #13, no merge to main.
- [x] Height256 high-roof/hole/emitter/border/import/save regressions, 274-test targeted pass, 22-case CPU256 benchmark and radius2/4/6 memory audit. Historical96 data retained separately.
- [ ] Native-device checklist and GPU soak: Creative flight/breaking, F8 borders and real mobile input.
- [ ] Resolve pre-existing full-suite CRLF/extractor/CPU-RPC failures separately. No main merge is part of this task.

## 2026-08-28: world height 256 + Anarchy spawn import

- [x] `WORLD_HEIGHT=256` (`Y 0..255`); generated surface still capped at 84; ores/bedrock/caves unscaled.
- [x] occupancyTop sky/emitter/fluid/mesh scans; light budget stays 2 ms.
- [x] Sponge `.schem` importer + Diamond Block fallback with replacement report.
- [x] Jungle log/wood → Oak Log (not planks); cocoa/jungle pods → Air; other unsupported stay Diamond.
- [x] Anarchy spawn extra `Y -= 28` after auto-fit; cocoa → Air; jungle → oak log.
- [x] Anarchy = persistent canonical IndexedDB world; **no runtime schematic import**; `importVersion` does not rebuild.
- [ ] Native QA: Anarchy opens without `.schem`, spawn/edits persist, no reimport.

## 2026-08-28: glowstone / lantern / chain

- [x] Glowstone cube light 15; lantern 3D model light 15; torch stays 14. Existing LightEngine, streaming budget and fluid lighting untouched.
- [x] Lantern standing/hanging via canonical raycast + `attachment` state; hanging attaches to chain or a sturdy ceiling.
- [x] Vertical chain with thin selection/collision; hanging columns use ceiling attachment so they are not self-supporting.
- [x] Custom recipes: Torch+Gold → Glowstone; Torch+Iron Ingot → Lantern; shaped iron/stick grid → 16 Chain.
- [x] Creative, RU names, 3D special_model icons/held items, drops, save/load.
- [ ] Native-browser visual QA of lantern hanging from chain, glowstone cave lighting, chunk-border seams and first-person scale.

## 2026-08-28: core sample-based SFX

- [x] Extend canonical `AudioManager` to cached AudioBuffer samples; keep pause/mute/masterVolume and Yandex lifecycle.
- [x] Data-driven sound events + block `soundGroup` (no per-BlockId files, no Game.ts sound switch).
- [x] ~26 short original MP3; mining cadence, footsteps, explosion dedupe, bow/arrow/combat/pickup/food/door/chest/click.
- [x] Headless Chromium session: 26/26 SFX decoded, real dirt/sand footsteps with pitch variation, catalog `play()` path, pause until PLAYING (`/?audioDebug=1`).
- [x] Interactive Chromium: `block.break.dirt` / `block.step.dirt`, pause/resume AudioContext, overlay `files ok` / `events ok`.
- [x] Player footsteps local (`positional: false`); catalog `block.step.*` remains positional; world SFX stay 3D.
- [ ] Native-device speaker listen of TNT/creeper, bow/arrow, combat, door/chest (Cloud VM has no audible output).

## 2026-08-28: creeper / fence / plants / tooltip / RU polish

- [x] Creeper generic death animation; primed fuse cancelled on player kill; self-explosion path unchanged.
- [x] Fence 1.5 collision broadphase so a jump cannot pass through; visual height stays 1; slabs/stairs unchanged.
- [x] Vegetation included in existing support integrity (no PlantSystem, no world scan).
- [x] Golden Apple absorption replenishes to 4 and never stacks; Creative HUD shows yellow hearts.
- [x] Custom item tooltip; native item `title` removed.
- [x] Explicit Russian display names for all obtainable items/blocks; Recipe Book Russian search.
- [ ] Native-browser visual QA of creeper death, fence jump, plant break, Golden Apple HUD, tooltips and Russian catalog names on a real GPU session.

## 2026-08-28: gameplay / UI / entity polish

- [x] Frontier vertical melee apex ~½ previous height; horizontal 1.8 impulse untouched.
- [x] Sprint persists after hit while W+sprint stay held; release latch removed.
- [x] Cached 3D isometric block icons in Creative/Inventory; generated items stay sprites.
- [x] Inventory close × outside the panel on the right; responsive gutter + 44px hit target.
- [x] Arrows pass through vegetation/fire; selection targeting unchanged; player+skeleton share collision raycast.
- [x] Chicken legs visible (pack UV `[29,0]`); other mob rigs unchanged.
- [x] Stair inner/outer occupancy corrected for all 4 facings × left/right; mesh/collision/selection agree.
- [x] Player-fired resting arrow pickup; full inventory keeps the entity; skeleton arrows not pickable.
- [x] Golden Apple yellow absorption hearts to the right of red hearts; effect expiry clears leftover HP.
- [ ] Native-browser visual QA of catalog 3D icons, close-button layout, chicken walk, stair corners, arrow pickup and golden apple HUD on a real GPU session.

## 2026-08-27: interaction / support / mouse / mob polish

- [x] Shared button/lever geometry + redstone geometry-state publication; real DDA all mount/state matrix.
- [x] Local bounded support-loss, exactly-once drops/redstone/light cleanup; real explosion integration.
- [x] Separate fluid-displaceable semantics; flowing water wash + unchanged routing/timing/bucket regression.
- [x] Player/skeleton embedded arrows resume existing physics when support disappears/changes shape.
- [x] Raw lock fallback + dev diagnostics + conservative mouse sanitation; AI-facing/gait separated from recoil.
- [x] 20-tick vertical reference audit, flat step=false; no undocumented Y adaptation or horizontal retuning.
- [x] Partial browser QA through explicit opt-in test-world UI: controls, support, water, five player arrows, normal/sprint mob recoil.
- [ ] Problem-PC native mouse/lock diagnostics, ordinary fast movement, Escape/inventory/chat lifecycle acceptance.
- [ ] Remaining real-input combat matrix (crit, wall, W-tap, sword block), skeleton arrow browser QA and GPU/mobile soak; component tests are not these acceptance results.
- [ ] User gameplay review before any commit/push. See `reports/2026-08-27_interaction-support-mouse-mob-polish.md` for measured results/limitations.

## 2026-08-27: classic combat и оставшаяся приёмка

- [x] No-cooldown melee; exact 1.8 damage totals; shared hurt resistance; falling+sprint crit; fixed armor.
- [x] Canonical base/extra KB, melee travel drag, attacker slowdown; sprint now persists while input remains (2026-08-28 polish). Unit/component flat/wall trajectory validation.
- [x] Transient sword blocking, 20% movement, cached first-person pose; input edges не теряются между fixed ticks; legacy save compatibility.
- [ ] Полная browser classic combat acceptance: spam click/W-tap/crit/armor/block pose, GPU/FPS и mobile input. Browser доступ восстановлен для partial polish QA; native lock всё ещё не получен автоматизированным сеансом.
- [ ] Отдельно расследовать baseline CRLF fingerprint и scheduler/CPU timeout failures полного suite; этот pass не меняет пороги/ожидания unrelated tests.

- [x] Authored bucket/potion/minecart pipeline, overwrite stale placeholders и защита от fallback.
- [x] Тонкий arrow shaft + tip + tail-only fins, shared +Z player/skeleton visual.
- [x] Placement-anchor отдельно от full sturdy attachment face; запрет опоры на torch/thin blocks.
- [x] Shield **полностью удалён** из runtime/render/combat/registry; legacy saves очищаются точечно.
- [ ] Полная browser acceptance A–F: inventory, held items, stuck arrows с разных углов, torch matrix, отсутствие shield. Partial polish QA не закрывает всю старую matrix.
- [x] Support-loss для Torch/RedstoneTorch/Button/Lever/Ladder/Wire/Plates/Rail при разрушении опоры реализован в polish pass.
- [x] Запрошенный после cleanup classic 1.8 melee pass реализован; remaining QA и отличия перечислены в `CLASSIC_COMBAT_REFERENCE.md` и свежем report. Multiplayer/netcode parity не заявляется.

Roadmap начинается от фактической playable alpha `0.1.0`. Приоритеты означают:

- **P0** — необходимо для надёжной публичной alpha и отправки в Яндекс Игры;
- **P1** — качество и глубина первой крупной alpha после стабилизации;
- **P2** — расширение продукта после подтверждённого P0/P1 foundation.

Feature creep не должен блокировать P0. Всё, что прямо исключено из текущего scope, не считается «почти готовым» из-за наличия текстуры или enum entry.

## P0 — release blockers и стабилизация

### P0.1 Воспроизводимая поставка

- [x] Локальный pipeline после lighting/physics/interaction polish: asset import `162/162`, typecheck, 95 tests, production build, size и archive green.
- [x] Локальный pipeline после TNT explosion batching: typecheck, 108 tests, production build 70 modules, 0.92 MiB / 165 files.
- [x] Локальный pipeline после lighting/torch/selection fix: typecheck, 117 tests, production build 72 modules, 0.92 MiB / 165 files.
- [x] Локальный pipeline после entity lighting / wall-torch followup: typecheck, 123 tests, production build.
- [x] Локальный pipeline после generated-items Phase 1: typecheck, 129 tests, production build 72 modules, 0.92 MiB / 165 files.
- [x] Локальный pipeline после vanilla FP transform audit: typecheck, 143 tests / 22 files, production build 74 modules, 0.93 MiB / 165 files.
- [x] Локальный pipeline после F2 1.21.8 held-item screenshot audit: typecheck, 150 tests / 22 files, production build 75 modules, 0.94 MiB / 165 files.
- [x] Локальный pipeline после shared held-item pose QA candidates: typecheck, 152 tests / 22 files, production build 75 modules, 0.94 MiB / 165 files.
- [x] Локальный pipeline после live held-item pose QA panel: typecheck, 156 tests / 22 files, production build 75 modules, 0.94 MiB / 165 files.
- [x] Локальный pipeline после special-item door/ladder/lever pass: typecheck, 165 tests / 23 files, production build 75 modules, 0.94 MiB / 165 files.
- [x] Локальный pipeline после stairs/slabs/special-icons pass: typecheck, 189 tests / 24 files, production build 78 modules, 0.96 MiB / 165 files.
- [x] Локальный pipeline после ladder/icon-fit/creative-scroll pass: typecheck, 206 tests / 26 files, production build 80 modules, 0.96 MiB / 165 files.
- [x] Локальный pipeline после special-icon preview lighting: typecheck, 208 tests / 26 files, production build 81 modules, 0.96 MiB / 165 files.
- [x] Локальный pipeline после inventory close pointer lock: typecheck, 211 tests / 27 files, production build 82 modules, 0.96 MiB / 165 files.
- [x] Локальный pipeline после pause resume pointer lock: typecheck, 214 tests / 27 files, production build 82 modules, 0.96 MiB / 165 files.
- [x] Локальный pipeline после pointer-lock Esc fallback: typecheck, 219 tests / 27 files, production build 82 modules, 0.97 MiB / 165 files.
- [x] Локальный pipeline после container UI / chest model / Recipe Book / Creative flight / sim-while-GUI-open: typecheck, 257 tests / 31 files, production build 90 modules, 1.00 MiB / 166 files.
- [x] Локальный pipeline после container visual/functional QA (Creative tabs, chest lid/facing, furnace lit/light, transactional Recipe Book, stable slot DOM): typecheck, 275 tests / 33 files, production build 90 modules, 1.01 MiB / 167 files.
- [x] Локальный pipeline после recipe-book layout / hover overlay / chest lid interior / furnace GUI front / Creative inventory polish: typecheck, 276 tests / 33 files, production build 90 modules, 1.01 MiB / 167 files.
- [x] Локальный pipeline после performance/world-loading/mob-smoothing pass: typecheck, 301 tests / 40 files, production build 95 modules, 1.03 MiB / 167 files.
- [x] Локальный pipeline после lighting performance / chunk seams pass: typecheck, 311 tests / 41 files, production build 96 modules, 1.04 MiB / 167 files.
- [x] Локальный pipeline после DEV chunk streaming inspector (diagnostic only, no scheduler change): typecheck, 323 tests / 42 files, production build 99 modules, 1.06 MiB / 167 files.
- [x] Локальный pipeline после chunk mesh starvation / obsolete pending cleanup: typecheck, 337 tests / 43 files, production build 100 modules, 1.07 MiB / 167 files.
- [x] Локальный pipeline после player-visible streaming latency metrics (inspector only, no scheduler change): typecheck, 349 tests / 43 files, production build 100 modules, 1.08 MiB / 167 files.
- [x] Локальный pipeline после lighting halo / flood-head scheduler fix: typecheck, 368 tests / 44 files, production build 100 modules, 1.08 MiB / 167 files.
- [x] Локальный pipeline после worldgen mountains / deeper bedrock / connected caves / vegetation density: typecheck, 382 tests / 45 files, production build 100 modules, 1.08 MiB / 167 files.
- [x] Локальный pipeline после fluids / lava lakes / new items pass: typecheck, 398 tests / 47 files, production build 102 modules, 1.11 MiB / 180 files.
- [x] Локальный pipeline после fluid surface + streaming regression fix: typecheck, 424 tests / 49 files, production build 103 modules, 1.11 MiB / 180 files.
- [x] Локальный pipeline после fire arrow / fire visual / item icons: typecheck, 429 tests / 50 files, production build 106 modules, 1.12 MiB / 180 files.
- [x] Локальный pipeline после fire-contact / sunlight / 3D minecart pass: typecheck, 453 tests / 51 files, production build 109 modules, 1.13 MiB / 180 files.
- [x] Локальный pipeline после minecart floor / derail / Shift dismount / TNT ignition + primed texture: typecheck, 464 tests / 51 files, production build 109 modules, 1.13 MiB / 180 files.
- [x] Локальный pipeline после shape-aware block targeting / minecart LMB break: typecheck, 485 tests / 52 files, production build 111 modules, 1.14 MiB / 180 files.
- [x] Локальный pipeline после chat commands / minecart drop polish: typecheck, 495 tests / 53 files, production build 116 modules, 1.15 MiB / 180 files.
- [x] Локальный pipeline после fire overlay / cave lava ponds / bedrock cap / hurt feedback / ore ×2: typecheck, 506 tests / 55 files, production build 117 modules, 1.15 MiB / 180 files.
- [x] Локальный pipeline после frozen-lava / lighting-flicker / Diamond /3 / Fire damage / mob hurt flash: typecheck, 517 tests / 56 files, production build 117 modules, 1.15 MiB / 180 files.
- [x] Локальный pipeline после enclosed cave lava / Fire-Lava armor rollback / hostile spawn rebalance: typecheck, 529 tests / 57 files, production build 117 modules, 1.16 MiB / 180 files.
- [x] Локальный pipeline после potion invis arm / effect HUD / swirl particles: typecheck, 535 tests / 58 files, production build 119 modules, 1.16 MiB / 180 files.
- [x] Локальный pipeline после armor HUD / canonical armor points: typecheck, 542 tests / 59 files, production build 120 modules, 1.16 MiB / 183 files.
- [x] Локальный pipeline после hearts HUD scale / per-entity mob hurt flash: typecheck, 548 tests / 60 files, production build 122 modules, 1.17 MiB / 186 files.
- [x] Локальный pipeline после merge Codex main-menu UI + Cursor PR #6: typecheck, 551 tests / 61 files, production build 123 modules, 3.44 MiB / 187 files.
- [ ] Зафиксировать фактические версии Node/npm для CI и README.
- [ ] Добавить CI с typecheck, tests, production build, archive/path/size checks.
- [ ] Сформировать ZIP, где `index.html` находится в корне, и проверить его распаковкой.
- [ ] Установить внутренний warning budget ниже официального лимита 100 MiB; текущая цель проекта — оставаться значительно ниже 20 MiB uncompressed.

Definition of done: чистая машина воспроизводит тот же green build без ручных правок.

### P0.2 Права на runtime assets

- [ ] Получить от владельца исходного texture pack письменные license/credits/provenance сведения.
- [ ] Зафиксировать manifest реально импортируемых файлов и их происхождение.
- [ ] Повторно проверить production bundle: logos, panorama, paintings, legacy patterns и сторонние product namespaces не должны попасть в `dist/`.
- [ ] Если права на среднерисковые textures не подтверждаются, заменить их собственными оригинальными assets.

Definition of done: для каждого production asset есть разрешение или собственный безопасный replacement.

### P0.3 Save integrity

- [ ] Добавить automated round-trip test полного `SerializedWorldState`: blocks, player, containers, drops и mobs.
- [ ] Ввести явный migration dispatcher для `schemaVersion`, даже если пока есть только version 1.
- [ ] Валидировать и восстанавливать повреждённые chest/furnace/mob records так же безопасно, как inventory.
- [ ] Расширить corrupt-record fixtures на redstone sources и primed TNT; invalid redstone state уже безопасно сбрасывается целиком.
- [ ] Сериализовать недостающий survival/combat state либо явно сбрасывать его и сообщать правило пользователю.
- [ ] Добавить recovery path: backup предыдущего save или экспорт/импорт JSON.
- [ ] Проверить pagehide/background save на Chrome, Safari/iOS и Android WebView-подобном окружении.

Definition of done: принудительный reload/закрытие вкладки не теряет подтверждённый progress, corrupted record не ломает список миров.

### P0.4 Runtime correctness

- [x] Runtime furnace переведён на `SMELTING_RECIPES` и `FUEL_BURN_TICKS`; glass и charcoal входят в общий path.
- [x] Последний visual QA pointer-lock overlay / icons / Creative scroll / ladder закрыт в PR #2 (`76ce4a1`). Container UI / Recipe Book / Creative flight — отдельный pass на `cursor/container-ui-recipebook-flight`.
- [ ] Проверить реальный attack meter, bow release, mob hit selection и weapon durability через browser smoke.
- [ ] Пройти end-to-end redstone scenario в browser: source → dust → TNT → visual fuse → explosion/chain → save/reload active fuse.
- [x] Закрыты targeted regressions: takeoff-only jump exhaustion, hunger sprint gate, Creative non-targetability, 3D+voxel-LOS melee и knockback only on dealt damage.
- [ ] Проверить lifecycle disposal при многократном create/load/quit: world meshes, mobs, arrows, drops и event listeners не должны накапливаться.
- [ ] Добавить интеграционные тесты seeded generation, chunk-boundary edits, placement inside player, chest/furnace content drops и respawn.
- [ ] Провести 10–15 minute soak: перемещение через chunks, несколько autosaves, бой, взрывы, смерть, reload.
- [ ] Исправить найденные blocker bugs без расширения feature scope.

Definition of done: основной survival loop воспроизводимо проходит дважды — до reload и после reload.

### P0.5 Yandex lifecycle и moderation QA

- [ ] Разделить причины паузы: user pause, platform pause/ad, document hidden и lost focus не должны взаимно отменять друг друга.
- [ ] Убедиться, что `LoadingAPI.ready()` вызывается один раз после исчезновения blocking loader.
- [ ] Сверить `GameplayAPI.start/stop` с реальным доступом игрока к управлению.
- [ ] Проверить Yandex pause/resume events поверх открытого pause menu и inventory.
- [ ] Проверить подавление browser-native gestures, context menu, scroll и accidental navigation.
- [ ] Пройти Yandex draft/debug panel и актуальный checklist из `YANDEX_REQUIREMENTS.md`.

Definition of done: draft не сообщает lifecycle/ready/path ошибок, а platform resume не запускает поставленную пользователем на паузу игру.

### P0.6 Обязательная browser/device matrix

- [x] Desktop `1920×1080`, `1366×768`, `1280×720`, `1024×768` и малое окно прошли browser visibility/count checks.
- [x] Mobile landscape `932×430`, `844×390`, `800×360`, `768×360`, `740×360`, `720×360`, `667×375` прошли browser visibility/count checks.
- [x] На representative `667×375` визуально проверены inventory, pause и settings; portrait overlay проверен отдельно.
- [x] Исправлено перекрытие menus/modals touch controls.
- [ ] На реальных устройствах проверить portrait → landscape без reload/потери state и multi-touch controls.
- [ ] Пройти функциональные keyboard/mouse и touch scenarios: mining, inventory, crafting, chest, furnace, combat, redstone и save/load.
- [ ] Зафиксировать minimum acceptable FPS/TPS и memory ceiling на слабом целевом устройстве.

Definition of done: нет overlap/cutoff/blocking input defects, simulation держит 20 TPS в установленном render distance.

## P1 — качество большой alpha

### P1.1 Rendering и world performance

- [ ] Перенести chunk generation/meshing в Web Workers с cancellable priority queue, если device profiling после текущего CPU pass подтвердит необходимость.
- [ ] Внедрить greedy meshing или эквивалентное объединение coplanar faces.
- [x] Добавить budgets по jobs/миллисекундам, generation/mesh scheduling и F3 telemetry для chunk rebuild; frustum/distance priority остаётся следующим этапом.
- [x] Adaptive per-frame world-job budget, dirty-mesh Set-dedupe, neighbor remesh только на X/Z boundary, `LOADING_WORLD` until initial radius ready, entity render interpolation at 20 TPS.
- [x] Vertical baseline + bounded lateral sky/block light, resumable jobs, eight-neighbor halo readiness and `lightVersion`/`meshedLightVersion`.
- [x] Lighting flood mutex no longer stops the queue on a blocked head; near unlock neighbors outrank distant halo; obsolete floods are abandoned.
- [x] Разделить opaque/cutout/glass/water passes; leaves переведены на depth-writing alpha test.
- [ ] Улучшить сортировку отдельных translucent water/glass faces.
- [x] Добавить lightweight skylight/block-light contribution в chunk meshing; torch/lava обновляют свет локально, без full-world rebuild.
- [x] Block-break path: skip unchanged filter/emission, coalesce bounded sliced sky/block recompute, no full-chunk six-pass or per-node remesh.
- [x] Убрать Lambert N·L с terrain (pitch-black bottoms), тёплый torch block-light в shader, shape-aware selection outline.
- [x] Wall torch flush to supporting face, thicker cuboid matching outline; entity lighting from voxel sky/block (feet/torso/head); cube-face 4-tap smooth lighting at cave openings.
- [x] Добавить power-of-two atlas, mipmaps, `4 px` padding/extrusion и ограниченную anisotropy для снижения bleeding/shimmer.

### P1.2 Block states и geometry

- [x] Тонкая 2-block oak door с open/close, collision и UV half/hinge; torch wall/floor; button floor/wall/ceiling; ladder world plane + side placement; stairs/slabs geometry+collision+icons. Bed и chest всё ещё ждут specialized meshes.
- [x] Расширить compact block states: door half/open/hinge/facing, torch attachment, button/lever orientation, ladder facing, slabType, stairHalf; stair corner shape derived; v1→v2 redstone fallback уже реализован.
- [x] Door open/close на use; ladder climbing (into-wall wish, slow descent, sneak hold). Корректный two-block bed и sleeping checks ещё нет.
- [x] Canonical selection shapes + DDA ray-vs-AABB: empty portion of occupied voxels is not a hit (rail/plate/ladder/slab/stairs/fence/torch/…). Outline, LMB and RMB share one VoxelHit. Survival LMB breaks a Minecart into a world drop.
- [x] Локальный чат + command registry (`/help` `/gamemode` `/time` `/give` `/tp` `/seed` `/clear` `/kill`); T и `/` open, death messages in chat.
- [x] Powered TNT ignition, visual 4-second fuse, explosion events и chain priming реализованы для alpha.
- [x] Mass TNT больше не вызывает per-block `relightAround`; `ExplosionQueue` + `applyBlockBatch` держат chain в budgeted ticks.
- [x] Минимальная bounded propagation `0–15` для wire/torch/lever/button/plate/TNT реализована и покрыта unit tests.
- [ ] Добавить корректные redstone connection meshes, orientation/support rules и более точную vertical topology без расширения в advanced components.

### P1.3 World simulation

- [x] Level-based liquids с bounded updates, боковым потоком и water/lava interaction (practical Java-like, не bit-exact; без infinite springs).
- [x] Gravity-driven primed TNT и falling-block entities для sand/gravel; unloaded-chunk queue всё ещё упрощена.
- [x] Более разнообразные terrain features без нарушения seed determinism (mountains + connected caves + density; без новых biomes/structures).
- [x] Spawn finder учитывает новый terrain height и избегает desert/caves/high mountains (покрыто `tests/worldgen-terrain.test.ts`).
- [ ] Сжатие/compaction chunk deltas при долгой игре.

### P1.4 Combat, AI и feedback

- [x] Практичный 1-block mob step-up без отдельного pathfinder; полный voxel-aware search всё ещё P1.
- [ ] Улучшить spawn/despawn/light rules и obstacle recovery; bounded soft separation между мобами уже реализована.
- [x] Подключить базовые first-person arm/item poses для swing/mining, walk, еды, bow charge (shield pose удалён 2026-08-27).
- [x] Убрать 20 TPS quantization из render camera, разделив live input look и fixed simulation state.
- [x] Добавить cached alpha-silhouette depth geometry для generated held/dropped items и три стадии bow texture.
- [x] Phase 1 vanilla-like `item/generated`: один front/back quad, толщина `1/16`, span detection `alpha == 0`, 32×32 в тех же 16×16 model units, общий first-person pose для generated/handheld, held torch sprite, bow pull `0.65/0.9`.
- [x] First-person sprite pose calibration: shared scale/position/roll, pitch/yaw 0, dev `held*` QA overrides.
- [x] Generated-item geometry audit: outer-shell winding, texel-center side UV, inspect/`qaSideDebug` harness, `iron_pickaxe.png` span diagnostics. Topology закрыта как baseline.
- [x] Vanilla idle first-person right-hand matrix reconstruction + held matrix QA overlay. Production pose не переключали: нет доказанного screenshot match projected points.
- [x] F2 Java 1.21.8 2048×1152 silhouette landmark audit: 1.9==1.21.8 idle matrix; «edge-on» = неверная метрика `front·look`; Y-bias vs F2 остаётся. Production не переключали.
- [x] Shared held-item pose: цель сменена с pixel-perfect F2 на visual Minecraft-like; QA candidates subtle/balanced/stronger + `qaPoseCompare`. Production pose не переключали.
- [x] Live held-item pose QA panel: sliders/numeric/copy/reset, item switch без сброса pose. Production pose и geometry не менялись.
- [x] Production shared held-item pose записан из manual visual QA: `[0.67, -0.29, -0.70]`, `[1, -90, 34]°`, scale `0.60`. Yaw −90° не заменять.
- [x] Special block-item pass: lever/ladder/door held generated; ladder world plane + climbing; door cuboid UV; button/plate/stairs/slab special inventory cuboids + auto-fit icons.
- [x] Chest world/item visual: entity atlas, body/lid/latch, held special_model. Double chest всё ещё вне scope.
- [x] Унифицировать player/skeleton arrow physics/visual basis и оставить попавшие в блок стрелы видимыми до timeout.
- [x] Добавить deterministic biome vegetation через chunk-batched crossed quads без отдельных scene objects.
- [x] Добавить damage flash, hit particles, расширенный bow feedback, use-анимации для дополнительных предметов и **core sample SFX** (2026-08-28). Music / ambients / mob voices remain later.
- [ ] Довести off-hand, все item categories и transforms до более точного vanilla parity без потери общего cache pipeline.
- [ ] Выверить projectile sweep и explosion exposure без дорогой полной физики.
- [ ] Расширить поведение существ: spider climbing, passive flee, burning drops, sheep shearing — только после core stability.
- [x] Component combat scenarios: full-damage spam, hurt resistance, crit+sprint, sword blocking, no shield, skeleton projectile, flat/wall KB. Browser/creeper-chain soak остаётся отдельной приёмкой.

### P1.5 UX и accessibility

- [x] Главное меню и связанные screens: оригинальный voxel background, крупный Frontier Cubes logo treatment, одиночная игра с выбранным миром, offline online-server mock, settings и read-only controls; mouse/Esc/back navigation без отдельной второй menu system.

- [ ] Settings persistence, fullscreen toggle, remappable controls и touch-layout presets.
- [x] Pixel container GUI для chest / furnace / crafting table / Survival inventory (CRAFT-кнопка вместо 2×2) + отдельное меню крафта всех предметов; Recipe Book слева только на верстаке (кнопка книги в craft row, icon categories, search, All/Craftable, transactional ghost vs placement); Furnace без Recipe Book; Creative Catalog/Inventory tabs (без offhand, armor silhouettes, catalog scrollbar gutter); close × with small white E inside the button.
- [x] Chest entity model + opposite-of-look facing + lid-up hinge; furnace facing + lit front + torch-equivalent block light from burn state.
- [x] Creative double-Space flight (7 ticks, collision, landing, Ctrl sprint, Shift descend, ladder override).
- [ ] Полный inventory drag UX, tooltips с характеристиками и vanilla advancement recipe unlocks.
- [ ] Масштаб UI, high-contrast mode, reduced motion и keyboard focus navigation в меню.
- [ ] Русская и английская localization tables с выбором через Yandex environment.
- [ ] Понятные save/error/loading states вместо console-only diagnostics.

### P1.6 Platform features по продуктовой необходимости

- [ ] Guest-safe optional authorization flow.
- [ ] Компактная cloud metadata sync; не пытаться помещать полный voxel save в 200 KB player data.
- [ ] Rewarded/interstitial ads только после корректного lifecycle и без влияния на основной survival loop.
- [ ] Privacy/consent/analytics policy до подключения telemetry.

## P2 — расширения после стабилизации

Возможные направления, не обещанные текущей alpha:

- weather и атмосферные эффекты;
- biome expansion, структуры и более глубокая exploration progression;
- experience, enchantments, brewing stand / full potion crafting;
- farming и animal breeding;
- advanced redstone, pistons, hoppers и automation;
- дополнительные dimensions, bosses и late-game progression;
- cloud world transfer и optional accounts;
- public dedicated servers / Survival PvP matchmaking (local Anarchy already exists);
- modding/data-pack API.

Каждое направление сначала получает отдельный scope, save migration plan, performance budget, asset provenance и tests. Наличие неиспользуемых textures в `assets/` не является основанием для автоматического включения feature.

## Метрики, которые стоит вести

| Метрика | P0 target | P1 direction |
| --- | ---: | ---: |
| Fixed simulation | без устойчивого падения ниже `20 TPS` | 20 TPS на слабом целевом mobile |
| Initial interactive menu | измерить в Yandex draft | уменьшать p95 |
| New-world time to control | измерить desktop/mobile | progressive generation без длинного freeze |
| Runtime JS errors | `0` в smoke/soak | `0` в release regression |
| Save round-trip loss | `0` для schema 1 fields | migrations + backup |
| Unit/component tests | текущие 83 + P0 browser/storage integration coverage | regression grows with features |
| Production archive | значительно ниже 20 MiB target | budget per asset/system |
| Asset provenance | 100% production manifest | автоматическая проверка manifest |
