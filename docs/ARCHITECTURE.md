# Архитектура

## Клановая прогрессия · 2026-12-20

`ClanService` остаётся владельцем членства. Прогрессия, задания, казна и знамёна живут в `ClanProgressionEngine` и файлах `plugin-data/clans/clans.json` + `plugin-data/clans/progress.json`. Клиент шлёт только intent: вкладка, сумма, выбранные ID оформления. XP, прогресс заданий и баланс казны считает сервер. Неделя и день считаются в `FC_CLAN_TIME_ZONE`, по умолчанию `Europe/Moscow`. Активное время считает отдельный `ActivePlaytimeTracker`, реферальный clock не менялся. Знамя — серверный объект на якоре базы, клиент рисует его `ClanBannerRenderer`. Дневные чанки уникальны для игрока за день, недельные — для клана за неделю. Пропущенные недели закрываются последовательно, `weekLevelSnapshot` обновляется после каждой. Повтор списания казны принимается только при совпадении клана, типа, суммы и инициатора. `resource_items_acquired` пишется только после `inventory.add`. Активное время клана хранится в `playtimeClanDay`/`playtimeClanWeek` с ключом `clanId:playerId:period`. Интервал атрибутируется клану, зафиксированному на старте интервала.

[Отчёт](reports/2026-12-20_clan-progression-treasury-quests-banners.md)

## Ребаланс экономики · 2026-12-20

`blockReward` всегда возвращает 0, поэтому `rewardBlockBreak` и отложенный PostgreSQL pipeline больше не создают `BLOCK_BREAK`. Выплаты за мобов остаются в `MOB_REWARDS`. Покупка лота вызывает `CurrencyPort.settleWithFee`: покупатель списывается на `listing.price`, продавец получает `price - floor(price * 200 / 10000)`, комиссия уничтожается в той же операции. Возврат идёт через `refundWithFee` только если исходная продажа совпадает по pair/source, сторонам, цене и комиссии. Legacy JSON пишет пару балансов и истории через `economy/pair-journal`. Обычный `settle()` не менялся.

[Отчёт](reports/2026-12-20_economy-rebalance-no-mining-reward-auction-fee.md)

## Каталог и картины · 2026-12-18

Номер картины в каталоге независим от постоянного тега дизайна. Устаревшие ID фильтрует src/inventory/legacyItems.ts. При восстановлении мира удалённые картины очищаются в сохранённых изменениях чанков без генерации и дропа.

[Отчёт и совместимость](reports/2026-12-18_content-refresh.md)

## Удаление кожаной брони · 2026-12-18

Список устаревших предметов в src/inventory/legacyItems.ts используется при чтении сохранений, восстановлении выдач и показе истории аукциона.

[Совместимость и проверки](reports/2026-12-18_leather-armor-removal.md)

## Крафт и интерфейс · 2026-12-17

Оба входа в крафт используют GameUI и общий реестр рецептов. Сетевой craft_recipe проверяется на сервере через craftOnceByRecipeId. Подсказки собраны в src/ui/itemSources.ts, обновления ячеек используют patchItemGrid.

[Изменения рецептов и проверки](reports/2026-12-17_crafting-and-interface.md)

## Дополнение звукового пакета · 2026-12-17

Новые активации TNT и обе фазы ракеты передают координаты из `RedstoneSystem` и `FireworkManager`. В сети единственный источник этих звуков и тотема — серверный `world_sound`. Смерть и цикл воды обрабатывает клиент. `AudioManager` держит максимум один зацикленный источник на шине `ambience`.

[Обработка и проверки](reports/2026-12-17_sound-pack-events.md)

## Звуковой пакет · 2026-12-14

В `public/audio/sfx/` 36 моно MP3, включая новый тотем без смещения. `combat.hit` выбирает один из пяти ударов. Песок на 20% тише остальных материалов. `soundForNetworkBlockUpdate` не ставит звук установки, если id блока остаётся рычагом. `ui.click` играет с кнопок `.menu-screen` и `.pause-overlay` и слышен при `paused`, не снимая паузу с остальных событий. [Отчёт](reports/2026-12-14_sound-pack-replacement.md).

## Связная генерация V6 · 2026-12-16

[Алгоритм и проверка Survival](reports/2026-12-16_cave-v6.md). В src/world/caves.ts три слоя общих узлов. Каждая ячейка владеет исходящими связями и независимо воспроизводит конечный узел соседней ячейки. Наклонный ход верхнего слоя использует высоты естественной поверхности. Только такой ход может пересечь защитную кровлю. Генератор проверяет сухое окружение и площадь устья по координатам мира. Изменения длины ходов требуют проверки CAVE_FEATURE_REACH и стыков. Общая генерация на клиенте и сервере требует симуляцию 4 при протоколе 5. Схема сохранений 1.

## Генерация руд V5 · 2026-12-16

[Методика и эталоны](reports/2026-12-16_ore-v5.md). Рецепт мира 5, схема 1, протокол 5, ревизия симуляции 3. Клиент локально восстанавливает природный рельеф, поэтому несовпадение рецепта требует барьера совместимости до welcome. Уровень схемы сохранения от этого не зависит.

В src/world/ores.ts план жилы зависит от seed, соли материала, координат исходного чанка и параметров правила. План содержит кандидатов и может пересекать границы. В TerrainGenerator.generateOres чанк принимает только кандидатов своей области из окрестности 3×3. Материал проверяется после вырезания пещер, удаления остатков и заполнения лавой, до залежей глины и гравия. Защищены нижняя каменная прослойка и поверхность. Размер шага не более одного блока на ось, длина жилы меньше ширины чанка. При изменении этих границ пересмотреть ореол. Выбор кандидатов не запрашивает соседние чанки или повторные пробы маски пещер.

## Смена обзора и подземная лава · 2026-12-16

В WorldInstance без активного таймера setView может подписать игрока на готовые колонки. Новую генерацию при смене обзора допускает streamColumns в тике, все вызовы syncChunksFor задают лимит явно. В живом цикле приём пакета по-прежнему только обновляет обзор. Проверка времени между игроками не может прервать генерацию одной колонки.

В VoxelWorld отложенная группа замен только Air → Lava может идти через очередь добавления источников. В каждой клетке требуется готовый свет, нулевой skyLight и высота строго ниже верхнего фильтра. Очередь регионов должна быть пустой. Из активных обходов допускается только добавление источников. Изменения неба, смешанные правки и удаления требуют общего пути. [Инварианты и измерения](reports/2026-12-16_server-closeout.md).

## Колонки пещер V4 · 2026-12-16

[Измерения и проверка эквивалентности](reports/2026-12-16_server-v4.md). CaveField хранит границы планов XZ и 128×128 записей с полными координатами. TerrainGenerator хранит 8192 записи высот с вычисляемым потолком. При совпадении индекса и разных координатах данные вычисляются заново. Буфер WORLD_HEIGHT заполняется для целой колонки с теми же segmentHits и chamberHits, что и у одиночной пробы. Его нельзя сохранять в TerrainGenJob или использовать между двумя колонками без повторного заполнения. Сначала определяются все удаляемые остатки, затем применяются правки. Состояние кэшей не сериализуется. Изменения этого пути следует сверять с эталонами в tests/worldgen-v4-equivalence.test.ts и с миграцией мира.

## Подготовка колонок и восстановление игрока · 2026-12-15

[Контроль эквивалентности и измерения](reports/2026-12-15_server-final.md). В V4 поле CaveField заменило три слоя вертикального шума V3. Кэш высот переиспользуется в ореоле, планировании залежей и растительности. После наложения сохранённых блоков активатор жидкости читает внутренние клетки из этого чанка в прежнем порядке. На швах доступность соседа проверяется через мир. При включённом indexLightColumns нижняя граница света записывается уже при первичном заполнении. Для внутренних колонок в пределах области пересчёта достаточно одного получателя на источник в битовой очереди. Внешние доноры и закреплённые состояния блоков обслуживает общий алгоритм.

При создании игрока из записи на диске начальный lastInput сохраняет yaw/pitch контроллера до первой команды. Состояние очереди и порядок применения команд не изменены. Общие сетевые данные остаются ограничены публичной проекцией.

## Таймер и репликация · 2026-12-15

Срок пробуждения равен времени старта callback плюс шаг минус остаток аккумулятора. После опоздания следующий callback получает управление через таймер с нижней границей 1 мс. Физика по-прежнему выполняет до четырёх шагов за вызов, затем публикуется одно актуальное состояние с историей команд. В разреженном обзоре бинарный поток повторно использует состав подписки только при точном совпадении последовательности слотов экземпляров и базового тика. Байты публичных изменений вычисляются заново, частное состояние принадлежит владельцу.

В TerrainGenerator кэш высот и биомов хранит 8192 позиции с проверкой обеих координат. Локальные пересчёты LightEngine в индексируемом мире выбирают чанки в пределах области. При больших диапазонах остаётся обход загруженных чанков. Рабочие данные и оптимизации границ не сериализуются. [Замеры и условия эквивалентности](reports/2026-12-15_tick-delivery.md).

## Распределённые испытания · 2026-12-14

В scripts/scale распределённый координатор запускает прежний lab.ts в отдельных ролях через IPC. Один серверный процесс владеет каждым временным миром. На генераторе разделяются диапазоны целых пар игроков. Служебные команды идут по SSH, игровой WebSocket каждого бота через приватный Unix-сокет туннеля. Публичный протокол игры и её код не менялись. См. [схему запуска](DISTRIBUTED_LOAD.md).

## Вычислительная стоимость мира · 2026-12-14

Ветка #158 оставляет один авторитетный цикл на мир. Только серверные VoxelWorld включают консервативные границы прямого света и эмиссии на столбец. Все изменения блоков после генерации должны идти через Chunk.writeIndex, а боковой свет через LightEngine.write. Индексы производные и не сохраняются. Общая для получателей часть бинарного v5 ограничена временем тика и публичными строками. База владельца остаётся отдельной. TransactionHistory кэширует JSON неизменяемых локальных операций, переинициализируется при загрузке и обрезке. Запись через JsonFileStore остаётся синхронной. Отдельные потоки генерации есть только в стенде.

## Дополнительные форматы v5 · 2026-12-14

После валидации 5/2 при stateStream 1 клиент и сервер независимо согласуют poseCodec, sceneCodec и blockCodec через join и welcome. При отсутствии поддержки сохраняется JSON. Новый клиент разворачивает сетевые кадры до существующих игровых событий. Двоичный MCP1 несёт собственную контрольную точку получателя и список изменений публичных слотов с абсолютными Float64. Разрыв базы вызывает pose_resync. Публичные буферы повторно используются в пределах одной выдачи при точном совпадении видимости. Индекс сущностей существует одну выдачу, учитывает измерение, сферу и порядок приоритета. Маркеры видимости индивидуальны. Одиночные правки блоков разделены с массовыми и передаются до следующего пакета любого другого вида. [Подробности](reports/2026-12-14_multiplayer-efficiency.md).

## Репликация одного мира · 2026-12-14

Актуальная пара совместимости — 5/2. Игроки получают приватный checkpoint и публичные позы в области интереса. Поддержка stateStream 1 договаривается внутри v5. Состав удалённых игроков не является общим онлайном. [Жизненный цикл, восстановление и ограничения](MULTIPLAYER_SCALING.md).

## Окно обмена · 2026-12-16

В активной сделке серверный курсор TradeOffer.heldStack учитывается при сохранении и возврате, отдельно от предметов для расчёта. Сервер применяет Inventory.clickSlot и applySlotClick. Клиент передаёт идентификатор сделки, индекс и кнопку. Масштаб окна вычисляет tradeLayout из InterfaceField. Лобби сохраняет общую компоновку меню.

[Отчёт и проверки](reports/2026-12-16_trade-window.md)

## Игровое поле и адаптивные окна · 2026-12-15

`bindVisualViewport` задаёт размеры и смещение приложения. `GameUI.bindInterfaceResize` следит за размерами страницы, видимой области и основным указателем. При изменении `GameUI.relayoutOpenOverlays` передаёт один `InterfaceField` в расчёт HUD и активной панели. Ключ включает ширину, высоту, zoom и тип указателя. Открытая форма сохраняет DOM и фокус.

В iframe `window.self !== window.top` означает, что CSS-размеры принадлежат игре, а `outerWidth` может относиться к хосту. Компенсация равна 1 независимо от DPR. Размеры в физических пикселях при смене масштаба родительской страницы могут меняться. В отдельной вкладке оценка по рамке остаётся эвристикой.

Режим сенсорного окна выбирает `usesTouchWindowScale`. CSS читает `data-touch-windows` на корневом элементе. В новых окнах нужно ограничить панель доступным пространством, выбрать единственную область вертикальной прокрутки и привязать размеры кнопок к ячейкам сетки. У меню прокручивается тело под закреплёнными кнопками. У аукциона прокручивается панель, а закрытие остаётся снаружи. Вкладки категорий можно листать по горизонтали. Подробности и ограничения собраны в [аудите](reports/2026-12-15_responsive-ui-audit.md).

## Независимость от zoom браузера — 2026-12-15

`UI_BASE_SCALE` в `src/ui/interfaceScale.ts` задаёт базовый коэффициент. Часть размеров в CSS фиксирована. В отдельной вкладке `readBrowserZoom` оценивает zoom страницы по доступным данным. Функция делит внешнюю ширину в DIP на внутреннюю ширину в CSS-пикселях и учитывает шаги Chrome, рамку и DPR. `interfaceField` восстанавливает размер поля при zoom 100%. `resolveHudScale`, `containerUiScale` и `menuUiScale` считают по этому полю. В переменные `--hud-scale`, `--mc-ui-scale` и `--ui-css-comp` результат попадает уже разделённый на zoom. Повторного деления нет. При zoom 1 числа совпадают с прежним видом.

Ctrl+колёсико перехватывается в `bindBrowserZoomLock` и не уходит в zoom браузера. Колесо без Ctrl по-прежнему крутит хотбар и прокручивает списки.

Для окон GameUI функция `usesTouchWindowScale` выбирает сенсорную раскладку по основному указателю и альбомному формату. Порог высоты 520 px исключён. `touchPanelLogicalWidth` и `touchContainerUiScale` учитывают место для панели и закрытия. Меню M использует пять столбцов при сенсорном вводе и три при управлении мышью. Сетка каталога ограничивает ячейки диапазоном 44–56 CSS-пикселей. При нехватке высоты доступна прокрутка. В портрете остаётся подсказка о повороте устройства.

`GameUI.bindInterfaceResize` наблюдает за размерами хотбара, второй руки и координат. Если текст с зазором 4 px пересекает левую границу слотов, CSS перемещает плашку над джойстиком. После изменения видимой высоты активное поле сенсорного окна прокручивается в видимую область. В переписке единственная колонка ограничена шириной панели, длинное имя сокращается. См. [проверки адаптивности](reports/2026-12-16_responsive-ui-final.md).

Нижний HUD компьютера читает `--hud-cluster` (`HUD_CLUSTER_SCALE`, сейчас 1.12) только для хотбара и иконок состояния. `#toast-stack` стоит на `var(--hud-slot-size)` и `var(--hud-status-icon-size)`, поэтому поднимается вместе с ними. Плашка `#play-info` умножается на `--hud-play-info` (`HUD_PLAY_INFO_SCALE`, 1.5). На грубом указателе оба коэффициента равны 1.

## Масштаб интерфейса и плашки — 2026-12-15

`resolveHudScale` в `src/ui/interfaceScale.ts` читает визуальный вьюпорт и пишет `--hud-scale` на `#hud`. Хотбар, сердца, угловые кнопки, координаты, босс-бар и плашки используют эту одну переменную. Окна инвентаря, меню и аукциона по-прежнему вписываются в логический размер через `containerUiScale` и `menuUiScale`: это тот же вьюпорт, но другой логический прямоугольник. Грубая мышь не получает inline-переменную, чтобы не сбить сенсорные размеры из таблицы стилей.

`#toast-stack` — единственная колонка временных сообщений. Портал и значок PvP живут в ней постоянно и обновляются на месте. `GameUI.toast` повторяет уже показанный текст, не добавляя вторую плашку, и держит не больше четырёх тостов.

Дверь в `RedstoneSystem` считает сильное питание только у блока, к которому прикреплены рычаг, кнопка или плита. Сосед этой опоры реагирует. Следующий твёрдый блок сигнал не проводит.

Каталог аукциона — сетка из 27 ячеек. `viewSeq` в пакете `auction_action` отбрасывает устаревший запрос и на сервере, и на клиенте. Сумма сделки остаётся целым числом `listing.price`.

## Мобы, плиты, двери и аукцион — 2026-12-13

Навигация мобов остаётся прямым рулением в `MobManager`. Проверки видимости, лавы и опоры живут в `mobRoute.ts` и вызываются из `steerToward`, а не из второго поисковика пути. Видимость — луч `occludersOnly` по непрозрачным блокам и дверям. Шаг в незагруженный чанк отвергается через `getChunk(..., false)`.

Плиты и двери используют тот же `RedstoneSystem`. Занятость плиты считается в `pressurePlates.ts` и одинаково вызывается из одиночной игры и `ServerGameplay`. Дверь обновляется в `processCoordinate`, когда меняется соседний источник или пыль. Поле `powered` уже было в `BlockRenderState`.

Аукцион по-прежнему `AuctionService` и пакет `auction`. Категория предмета — `auctionCategoryOf`. Сортировка и страница применяются ко всему списку до отдачи страницы. Баланс и лимит лотов читаются на сервере в момент `flushAuction`. История не получила новую таблицу: это прежний `plugin-data/auction/history.json`.

## Очередь, эффект удара и показ удалённого игрока · 2026-12-13

`shouldHoldMovementCommand` получает только фронт прыжка. Пока снимок сообщает глубину больше 1, обычный шаг не уходит. `AttackFeedbackTracker` оставляет pending на служебном `duplicate`. `spatialPlayerFeedbackAllowed` сверяет эпоху цели. `RemotePlayerView` откладывает предмет, броню и флаг knockback до `pose.renderTick`; невидимость и spectator скрывают модель сразу. `meleeKnockbackSeq` растёт в `receiveMeleeKnockback` и не меняет импульс. Диагностика схемы 3 отделяет `requestedAgeTicks` от применённого rewind. [Отчёт](reports/2026-12-13_pvp-final-fixes-stage7-1.md).

## Совместимость клиента и сервера · 2026-12-13

`PROTOCOL_VERSION` теперь 5, `SIMULATION_REVISION` равен 1. Join без этой пары не создаёт игрока. `buildId` только для диагностики. Пока снимок сообщает `commandQueue > 1`, `tickOnline` не добавляет обычный шаг. [Отчёт](reports/2026-12-13_pvp-audit-fixes-stage7.md).

## Скорость и частота шага · 2026-12-13

`PLAYER_MOVE_SPEED` равен `SPRINT_SPEED` (`5.612`). Это потолок обычного WASD в `PlayerController.updateHorizontalVelocity` и на сервере, потому что сервер использует тот же контроллер. Клавиша спринта по-прежнему не прибавляет скорость. `SNEAK_SPEED` остаётся `2`. `WATER_MOVE_SPEED` по-прежнему `PLAYER_MOVE_SPEED * 0.8`. Полёт, гравитация и `JUMP_VELOCITY` не менялись. `LOCOMOTION_RADIANS_PER_BLOCK = 2.4` задаёт и ноги третьего лица, и покачивание руки от первого лица. Взмах атаки остаётся на `SwingAnimationState`.

## Походка игрока · 2026-12-13

`LocomotionCycle` (`src/rendering/player/locomotionPose.ts`) читает уже известные `vx/vz` и yaw. Фаза шага растёт от пройденных блоков и ограничена `0.6` блока за кадр, поэтому телепорт не разгоняет ноги. Знак шага переворачивается при движении назад. Небольшой `rotation.z` ног показывает стрейф. Доворот корпуса ограничен `0.42` рад и не заменяет направление луча атаки. `knocked` ставит короткую опорную позу вместо бега. `PlayerVisualAnimator` по-прежнему накладывает взмах, блок, лук, еду и эмоции поверх этой базы. Камера не сдвигается. [Отчёт](reports/2026-12-13_pvp-player-animation-stage5.md).

## Боевой отклик и обратная связь PvP · 2026-12-13

- `SwingAnimationState` (`src/rendering/swingAnimation.ts`) — общий Node-safe автомат взмахов для `FirstPersonRenderer` (0.30 с) и `PlayerVisualAnimator` (0.32 с). Порог перецепки `0.5` и сшивка `0.045` с с 1-уровневой очередью `queued` устраняют замирание руки на высоком CPS без ограничения частоты атак. В `Game.frame()` локальный взмах запускается на ближайшем RAF через `MeleeClicks.consumeVisualSwings()` (или `InputManager.pendingAttackPresses` в одиночной игре), а фиксированный шаг добирает только невыполненные взмахи.
- Авторитетное подтверждение попадания: `CombatActionDiagnostics` несёт опциональные серверные поля (`targetKind`, `resolvedServerTick`, `damageDealt`, `fullHurt`, `critical`, `swordBlocked`, `killed`, `targetHurtSeq`). Клиентский `AttackFeedbackTracker` (`src/net/combatFeedback.ts`) сопоставляет ответы по `actionSeq`, различает полный/критический/заблокированный/частичный урон и не допускает ложного подтверждения для `miss`, `immune`, `blocked`, `occluded`, `out_of_reach`, дубликатов и ответов прошлой сессии.
- Дедупликация аудио и согласование визуальной реакции: серверный `ServerWorldSoundEvent` поддерживает внутреннее (не сериализуемое) поле `excludePlayerIds`, исключая атакующего (получает один пространственный `combat.hit` и `CombatHitParticles` сразу по `action_result`) и жертву (получает один локальный `player.hurt` и hurt flash по снижению `health + absorption`), сохраняя один пространственный `world_sound` для сторонних наблюдателей в пределах 20 блоков. `RemotePlayerView` откладывает `hurtSeq`, `swingSeq` и старт смерти до достижения `pose.renderTick >= tick` в `interpolate()`, совмещая вспышку урона с началом визуального knockback и не воспроизводя исторические события при подключении/переподключении. [Технический отчёт](reports/2026-12-13_pvp-combat-game-feel-stage4.md).

## Синхронизация игроков · 2026-12-13

- `pendingLocalSnapshot` заменяет состояние и ACK последним снимком. Внутри одной movementEpoch функция `coalesceLocalSnapshot` сохраняет раздельные пропуски на ограниченной истории prediction. Ограничение пакета в 8 диапазонов и хвост переполнения сохранено.
- В `RemoteInterpolationBuffer` часы воспроизведения и тик источника различаются. При отсутствии точной интерполяции `Game.pickMeleeClick` требует пересечения видимой и подтверждаемой геометрии одного игрока. Отказ исключает выбор другого объекта за ним. [Подробности и измерения](reports/2026-12-13_pvp-network-sync-stage3.md).

## Онлайн-регистрация ударов · 2026-12-13

- После рендера Game сохраняет скалярные координаты глаз, номер кадра, последний inputSeq, движение и alpha. Клик сохраняет этот кадр и направление мыши или касания. В начале первого следующего RAF MeleeClicks.select однократно выбирает цель по представленным позам. Очередь вмещает 16 событий со сроком 150 мс. Блокирующий UI и смена контекста сбрасывают очередь.
- По умолчанию ввод C открывает отправку событий кадра C−1. Если в RAF нет шага и все клики указывают на игроков, допускается `beforeInput: true` с C ровно на единицу больше последнего полученного ввода. Нужна настоящая граница C−1 текущего тика либо команда в очереди. Сервер ждёт реальную C, проверяет слот и прежний бюджет. Пропущенная граница при сокращении очереди завершает ожидание отказом. Порядок ввода и момент локального взмаха остаются на фиксированном шаге.
- Поля action.attack включают eyeAlpha, movementEpoch и при ударе по вагонетке cartId. Сервер не принимает координаты глаз. Позиция ног интерполируется между C−2 и C−1, высота глаз берётся из C−1. Урон и отбрасывание сохраняют контекст C. Все три выборки должны быть последовательными, из одной сессии, жизни, эпохи движения и игрового режима в одном измерении.
- Цель и её серверная история фиксируются при получении. При исполнении снова проверяются участники, слот, предмет, правила и препятствия. Ветка legacy в сетевом диспетчере исключает урон. [Технический отчёт](reports/2026-12-13_pvp-hit-registration-stage2.md).

## Картина объявлений — 2026-12-11

Одна картина — запись `AnnouncementLibrary`, а не двенадцать картин. Чанк хранит только клетки `BlockId.AnnouncementBoard`: общий `announcementBoardId`, `facing`, `boardU`, `boardV`. Смена снимка не пишет блок и не увеличивает `announcementVersion`, поэтому меш чанка не перестраивается.

Рамка — тот же деревянный профиль, что у коллекционных картин (`PaintingRenderer` не трогается). Пять деревянных частей слиты в одну `BufferGeometry` на все доски, поэтому у доски два меша: рамка и снимок. Само изображение — отдельная `THREE.Texture`: sRGB, линейный фильтр, mipmaps, анизотропия 4, `flipY = false`. `createImageBitmap` вызывается с `imageOrientation: 'flipY'`, потому что WebGL не применяет `UNPACK_FLIP_Y` к ImageBitmap. Материал картинки не умножается на свет мира и не добавляет emission блоку.

Ближайшие доски берут полный файл до 2048×1536, пока хватает и счётчика (8), и бюджета 64 МиБ. Оценка полного кадра — 16 МиБ с mipmaps, поэтому в бюджет входят четыре полных снимка. Дальше доска остаётся на заглушке, а не на уменьшенном файле. При дальности прорисовки 3 и меньше все берут файл до 512×384, если он тоже помещается в бюджет. Увеличенный просмотр всегда запрашивает полный файл. Старая текстура висит, пока новая не декодирована. Повтор сети — три попытки на 5xx и обрыв, без повтора на 4xx. `dispose` закрывает уже запущенный bitmap.

Загрузка файла живёт в HTTP игрового сервера, не в вебсокете и не в тике. Проверка оператора, доски и дистанции выполняется до чтения тела. Одновременно на сервере не больше двух тел. Тело обрывается через 20 с. Декодирование делает один worker (`announcement-image-worker.mjs` в production-сборке), очередь не длиннее двух задач. Имя файла — SHA-256 перекодированных пикселей. Клиент сам собирает путь и не принимает внешний URL. Запись в `boards.json` подтверждается до удаления предыдущего файла. Сборщик мусора не трогает хеш, который ещё пишется, и не возвращает доску, удалённую пока шёл декод.

## Оболочка игровых меню — 2026-12-05

Предыгровые экраны по-прежнему создаёт один `GameUI`; навигация и callbacks не вынесены в новый роутер. `main-menu-screen` и `submenu-screen` различают только презентацию `public/ui/menu-background.png`: главный экран использует лёгкие transform/opacity keyframes, внутренние экраны — увеличенный псевдоэлемент с blur и затемнением. `prefers-reduced-motion` отключает цикл. Оригинальные `megacraft-logo.png` и `59-studios-logo.png` выводятся обычными `<img>` с сохранением пропорций и прозрачности. Панели, кнопки, списки, формы и состояния выбора получают тему через финальный слой CSS-переопределений, поэтому существующие DOM-контракты и обработчики остаются авторитетными.

Dev-only `UiQaHarness` предоставляет сцены `main-menu`, `online-servers`, `settings` и прежний `world-list`. Они изолируют визуальную проверку от запуска мира и не входят в production-путь из-за ветки `import.meta.env.DEV` в `main.ts`.

## Стол зачарования — 2026-12-02

В V6 стол имеет ID 189. Номера 186–188 остаются за двумя адскими блоками и доской объявлений. При открытии, подтверждении и получении результата сервер проверяет блок в измерении игрока. При интерполяции флаг зачарования меняется одновременно с предметом в руке. У обычных предметов и комплектов брони сервер опускает необязательные поля зачарования.

Зачарование живёт в `src/enchanting`. `metadata.enchantment` — одна строка `EnchantmentId`. `getItemEnchantment`, `canEnchantItem` и `effectiveMaxDurability` читают этот экземпляр. Базовые числа в `ItemDefinition` не меняются.

Клиент в окне `enchanting-table` выбирает один из трёх фиксированных вариантов и шлёт `inventory_action` `enchant` с id и `requestId`. Сервер в `WorldInstance` проверяет, что открыто окно этого стола, блок на месте и игрок в радиусе действия. `applyEnchantmentToInput` после этого списывает осколки и цветки только из 36 ячеек и записывает metadata. Повтор того же `requestId` не проходит в транзакцию. Creative платит ресурсами, как обычный крафт. Spectator получает отказ.

Прочность идёт через `effectiveMaxDurability` в проверке стака, уроне и ремонте. Острота умножает уже посчитанный удар, включая крит. Заговор огня ставит 100 тиков только после принятого урона. Эффективность умножает `miningProgressPerTick` на 1.7 у этого инструмента. Магнетизм кладёт дроп блока в инвентарь после одного события `itemDrop`; отмена этого события ничего не выдаёт. Защита умножает урон после обычной брони и не трогает источники, которые броню обходят. Огнеупорность гасит только `DamageSource = 'fire'` и не трогает лаву, `fireTicks` и зелье `fire_resistance`.

Чужим игрокам уходит не инвентарь, а бит `heldEnchanted` и флаги `equipment.enchanted`. Общий материал предмета не перекрашивается: glint — отдельный дочерний меш и CSS-маска.

## Измерение «Ад» — 2026-11-18

Один `AnarchyServer` и один `WorldInstance`. Обычный мир остаётся `this.world` и `this.gameplay`. Ад — второй `VoxelWorld` (`kind: 'nether'`, `NetherGenerator`) и второй `ServerGameplay` со `spawnProfile: 'nether'`. Игрок выбирается через `gp(player)` и `worldFor(player)`.

Сохранение Ада — `dataDir/<worldId>/nether/{meta,world}.json` тем же `WorldSnapshot`, без игроков. Игроки остаются в `players.json` обычного мира, поле `dimension` необязательное. Одиночная игра держит второй `VoxelWorld` в `session.parked` и пишет его в `WorldSnapshot.nether`, не поднимая `WORLD_SCHEMA_VERSION`. `createExplosion` и `createMobSpawn` получают измерение того `ServerGameplay`, который их создал. Клиент принимает пакет `dimension` и меняет `VoxelWorld` вместе со всеми менеджерами. Уже освещённые чанки припаркованного мира снова ставятся в очередь меша, потому что новый `WorldRenderer` их не содержит. Биом Ада считается в `NetherGenerator.biomeAt` от мировых координат, поэтому граница чанка не меняет биом. `fillColumn` кладёт базовый камень биома от Y=1 до поверхности; бедрок остаётся на Y=0. Последний шаг декора заменяет только верхний блок вне особых зон на вариант с вкраплениями. Естественный огонь проходит при `hash % 57`. Небо Ада включает дым купола флагом `setNether` и гасит его в обычном мире. Обсидиан, золото, лава и песок душ ставятся в фазе `decorate` после колонны. Золотая зона закрывает поверхность обычным и позолоченным кирпичом, лаву кладёт отдельными пятнами, а золотые блоки ставит последним шагом на видимый верх. Лавовая впадина не вырезает колонку золотого блока. Факелы в золотой зоне не ставятся. Песок душ внутри обсидиановой зоны не получает цветок: `placeSoulSandAndFlowers` и огонь пропускают клетки зоны. Обычный обсидиан выбирается один раз на чанк по мировым координатам чанка, поэтому пересечение зон не добавляет второй блок. Сохранение хранит только правки игрока: нетронутый чанк при загрузке строится заново тем же генератором.

Клиент после пакета `dimension` выбрасывает меши и собирает новый `VoxelWorld` с тем же seed и генератором Ада. Дельты этого измерения приходят в пакете целиком, как при welcome.

## Реферальная программа — 2026-11-08

Рефералы не заводят второй аккаунт. Ключ — серверный UUID. Scope — `deploymentId`, `serverMode`, `worldId`, как у привязки Яндекса.

`ReferralService` живёт на `WorldInstance`. Тик только обновляет маленький счётчик приглашённого, если связь уже принята и ещё не подтверждена. SQL уходит отдельным таймером, при выходе и при остановке. Подтверждение и пороги 3/5 пишутся одной транзакцией с сравнением уже сохранённых секунд.

Оплаченный ранг по-прежнему в `DonationRankService`. Реферальные VIP и PREMIUM — отдельные строки. `effectiveRank` берёт старший действующий ранг и не вызывает `grant()`. Узлы прав и лимиты читают этот ранг. OP по-прежнему короткое замыкание в `PermissionService.has`.

Кит `referral_starter` читается из `plugin-data/kit/store`. Выдача меняет инвентарь и квитанцию в одном `players.json`. Пока квитанции нет, повтор безопасен. Когда она есть, предметы второй раз не создаются.

Меню: экран `friends-invites` внутри «Друзья», подпись «Бонус за друга». Клиент не рисует `activityNote` и `guestWarning`; ссылка копирования появляется только вместе с URL, в том числе из Yandex SDK. `PROTOCOL_VERSION` не менялся.

Часы по умолчанию копит только Anarchy (`FC_REFERRAL_ACTIVITY_MODES`). Ручное начисление секунд требует `FC_REFERRAL_DEV=1` и оператора.

## Автоматический Яндекс ID — 2026-11-04

Один `YandexGamesService`. `YaGames.init()` один раз. Диалог `openAuthDialog()` открывается только из «Войти через Яндекс», и только если `isAuthorized()` ложно. «Подключиться» при уже авторизованном игроке вызывает `getPlayer({ signed: true })` без диалога. Подпись не пишется в `localStorage`, URL и лог.

Пакет `join` с `authMode: 'yandex_auto'` несёт подписанный профиль и, если он есть, гостевой `sessionToken`. Сервер проверяет HMAC и ищет строку в `player_identity_links` для `deployment_id`, `server_mode`, `world_id`. Найденный UUID открывается. Если локальный ключ указывает на другой UUID, ответ `yandex_character_conflict` и ничего не публикуется. Если связи нет, используется обычный гостевой вход, затем `bindVerifiedProviderIdentity` до welcome. Повтор той же пары — `already_linked`. Чужой UUID не затирается. При отказе базы welcome гостя есть, а `yandexSync` не говорит `linked`.

Старый `resume_yandex` и `auth_link` остаются для уже выпущенного клиента. Новый клиент их для кнопки паузы не шлёт. Кнопки «Привязать Яндекс ID» нет.

`FC_YANDEX_AUTH_ENABLED` по-прежнему выключает проверку. Survival и Peaceful при выключенном флаге принимают тот же пакет как гостевой вход и не возвращают успех привязки.

Слот сервера: переподключение уже подключённого UUID не увеличивает `pendingJoinSlots`. Если этот UUID отключается, пока переподключение ждёт, один слот переносится в `pendingJoinSlots`. Перед публикацией более новое соединение не вытесняет чужого игрока и не трогает чужой `connectionId`.

## PR #129 на актуальном main — 2026-10-28

Продавец и антидюп живут в одном `BuyerService`. `role: seller` и `stock` пришли с main. `stock` не лимит и не уменьшается. `sellDurable`, блокировки и `clientRequestId` пришли из PR #129.

`CurrencyPort.withdraw` принимает пятым аргументом либо строку, либо `EconomyCommandRequest`. JSON-продажа записывает строку как `pairId`. Postgres воспринимает объект как запрос, а строку как source id и не проводит её второй раз. Покупка у продавца в Postgres идёт через `withdrawSource(playerId, amount, 'TRADER_PURCHASE', purchaseId, request)`. Идентификатор покупки — UUID запроса. Без UUID Postgres отказывает с `MONEY_REQUEST_REQUIRED` и ничего не списывает.

Повтор того же UUID не создаёт второй стак и не проводит второе списание. Завершённая покупка остаётся в `settledPurchases` файла скупщика. Это не журнал `economy/transactions`: видимая история игрока — 100 строк, внутренний буфер обрезается после 20 000 до 10 000, и ни то ни другое не является защитой повтора. Другой игрок, предмет, количество или сумма с тем же UUID отклоняются. Пока блокировка `buyer:<id>` держится, второй игрок получает `SELLER_BUSY_ERROR`.

Сбой после записи резерва и до выдачи не удаляет postgres-строку в синхронном `recoverPurchases`. Неоплаченный UUID-резерв JSON тоже остаётся: другой количество, цена, игрок или NPC с тем же id отклоняются и не продолжают старую строку. `recoverSellerPurchases` держит те же блокировки, смотрит `hasEconomicSource('TRADER_PURCHASE')` и либо кладёт один стак в `returns`, либо удаляет неоплаченный резерв. Удаление NPC оставляет такой postgres-резерв до этого восстановления. JSON узнаёт оплату через `findTransactionByPairId`. Выдача, `settledPurchases` и снятие резерва пишутся одним `rename` файла скупщика. Если эта запись падает, память откатывается и клиенту не сообщается успех. Id в `grantedPurchaseIds` не выдаётся второй раз, даже если строка покупки ещё лежит рядом с уже сохранённым возвратом.

`ClientBuyerActionMessage` одновременно несёт `role`, `stock` и `clientRequestId`. Разбор `buyer_action` проверяет роль, принимает строковый или числовой запас и проверяет UUID запроса. В меню привата участник без `playerId` остаётся «Старая запись, нужна миграция» без кнопки исключения. Участник с id получает `data-menu-claim-kick` равный этому id. У контейнера остаётся `data-menu-context`.

## Mobile touch, menu chrome, auction back — 2026-10-25

`resolveMobileTouchIntent` keeps tap and hold on the same attack, use, and mine commands. `interactiveBlock` and `breakableBlock` are independent. A hold mines a breakable interactive block. A tap still uses it. Bow draw and food stay ahead of mining. Reach is unchanged.

`pickBuyerInteractTarget` is the only buyer choice. `Game.tryInteractBuyer` and `classifyWorldTouch` both call it with the current aim. A closer block, mob, cart, or remote player hides the NPC. The client sends one `buyer_interact`. The server still decides the trade.

Creative catalog slots set `catalogScroll` on the existing inventory gesture. A coarse vertical move past the 8px threshold becomes `scroll` and changes `scrollTop`. Pointerup and pointercancel do not grant the item. Other slots keep drag and drop.

`#hud-emote` calls `beginEmoteWheel`, `EmoteSession.point`, and `releaseEmoteWheel`. It does not synthesize Z. Pointer-lock mouse still nudges the same session.

Game menu and the trade lobby put back and close in `.mc-menu-chrome` inside the panel. `menuLogicalWidth` is the width both `renderGameMenu` and `relayoutGameMenu` scale. Auction `source: 'menu'` is set before the first `flushAuction`. Nested screens show one back control. The server parent map is unchanged: buy → browse, sell-confirm → sell-pick, manage/claim/relist → mine, and a menu-opened top screen restores the auction section.

A later snapshot of the same screen patches the open body with `patchPreservingFocus`. The focused text node stays in place, so the mobile keyboard is not recreated. Lists, counts, buttons, partner trade slots, and messages take the server state. `planAuthoritativeField` keeps a draft that is ahead of the last echo, clears it after that echo is accepted and the server sends an empty value, and replaces trade money only when the server returns `TRADE_MONEY_ERROR` for the exact amount just sent. A different screen, claim, listing, buyer, or trade partner still rebuilds the form and drops the old draft. Setting a field value during a patch does not dispatch `input`, so the patch does not send another action.

## Резервные копии — 2026-10-13

Снимок VPS делает `scripts/fc-backup.sh`, не игровой тик. Скрипт останавливает запущенные `frontier-cubes-*.service` через SIGTERM, копирует `/var/lib/frontier-cubes/worlds/{anarchy,survival,peaceful}` и при наличии файлов `/var/lib/frontier-cubes/plugins`, снимает `pg_dump -Fc` по `FC_DATABASE_URL` из env и снова запускает только те unit-ы, которые были активны. Архив лежит в `/var/backups/frontier-cubes`. Игровой HTTP его не отдаёт. `/etc/frontier-cubes/*.env` в архив не входит. Подробности: `docs/BACKUPS.md`.

## PostgreSQL — 2026-10-11

PostgreSQL is optional and server-only. `FC_DATABASE_URL` unset means `DisabledDatabase`: no pool and no socket. A set URL requires `FC_DEPLOYMENT_ID` (`dev` / `prod` are explicit; the hostname is not a scope). Connection or migration failure aborts startup and releases the world lock. There is no JSON fallback for a configured database.

`WorldInstance` owns the `Database` lifecycle. `initialize()` takes the world lock, runs `database.start()` (migrations), then loads the world. Canonical snapshot files are written only after that load or create finishes. A failure before then, including a configured database that never connects, releases the lock and closes the pool without writing `meta.json`, `world.json`, or `players.json`. After a successful load, `stop()` still saves, including when listen fails or a later fatal error shuts the process down. Tests pass `{ database }` into `AnarchyServer` / `WorldInstance`. `new WorldInstance(config)` without that option follows `config.database` and does not need a server when the URL is absent. The 20 TPS loop does not call the database. Currency reads and writes go through `CurrencyPort` only when an economic event or command runs.

`server/db/` is the SQL boundary: pool, transactions on one client, checksummed migrations, `AdminAuditService`, and `IdempotencyService`. Migration `0002` drops the unique `(deployment_id, request_id)` audit constraint so one logical request can keep several immutable attempts. Append-only triggers stay. An advisory lock serializes migrations across the three game processes. Details are in `docs/POSTGRESQL.md`.

`FC_ADMIN_IDS` names exactly two equal administrators, or admin writes stay disabled. Those ids are not `/op`, `FC_OPERATORS`, or nicknames. A network request does not become an admin by sending one of those ids. When `FC_ADMIN_PORT` is set, the same process binds a second HTTP listener to `127.0.0.1` only. Login resolves the id from that administrator's token. The session cookie is the later credential. Logout needs the loopback `Origin` and the session CSRF token. Sessions live in memory for at most 30 idle minutes and 8 hours. The public gameplay listener still has only `/status` and WebSocket. It does not serve `/admin`. Missing `FC_ADMIN_PORT` leaves that listener absent. Login does not query PostgreSQL. Later admin writes still go through `AdminActionService`: one transaction claims idempotency, runs the callback, and appends a success audit. A thrown callback rolls that transaction back and then appends a separate `success=false` audit. Stage 4 does not expose those writes. See `docs/ADMIN.md`. Gameplay `/op`, roles, and extra permission nodes use the server-issued player id. A display nickname is not a permission subject. Nickname keys already stored in `permissions.json` stay in `legacy` and do not authorize until `/permissions migrate`. `FC_OPERATORS` accepts player ids only. See `docs/PERMISSIONS.md`.

`FC_ECONOMY_BACKEND` selects the currency authority. Unset or `legacy_json` keeps the synchronous JSON `EconomyService`. `postgres` requires `FC_DATABASE_URL` and makes `PostgresGameplayEconomy` the only currency authority. A failed query does not fall back to JSON, and the same operation is never written to both. `legacy_json` is a temporary compatibility mode, not an anti-dupe fallback.

Gameplay talks to one `CurrencyPort`. Rewards, `/pay`, `/eco`, the buyer, auction settlement, trade money, and the clan fee all use it. Placed-block markers stay in `economy/placed-blocks.json`. PvP kill counts stay out of the ledger; postgres mode stores them in `economy/kills.json`. The 20 TPS loop does not query PostgreSQL. Money work is awaited on the command or UI action, or tracked when it starts from a world event, and `stop()` drains that work before closing the pool.

Source identity is not a runtime mob id, a coordinate, or `ah-N`. A mob has `economyInstanceId` (UUID, saved with the mob). A player death has `deathEventId` until respawn. An accepted block break has `rewardEventId`. An auction listing has `economySettlementId`, and the purchase source is that UUID for every buyer. Those sources are unique per `economy_scope` (`anarchy`, `survival`, `peaceful`), which is `serverMode`, together with `deployment_id`. Rows from before migration `0004` stay in `legacy_global` and are not a gameplay wallet.

In postgres mode a client money mutation requires a UUID request id. The server does not mint one for a network packet. Console commands get a server-owned id. That request is stored in a namespace: `global` for admin, and `economy:anarchy`, `economy:survival`, or `economy:peaceful` for gameplay money. The same UUID in two modes is two requests. `IdempotencyService.executeDetailed` commits that request with the ledger for `/pay`, `/eco`, buyer sell, auction buy, and the clan fee. A committed money transaction stays a success even if a later cache read would fail. Replaying an older request does not rewind the balance cache. Trade validates the request when money would move and keeps `settlementId` as the one net source. In postgres mode the trade journal is written before the escrow receipts; recovery uses stored inventories and does not mark the settlement complete when a delivery does not fit. A nickname change updates `display_name` in that scope and does not append a ledger row. Join calls `preparePlayer` before the player is published. `npm run economy:import --scope <mode>` is the only JSON balance import, and it does not run on startup.

Stage 2C is still the crash window between a committed money or reward row and the matching item, listing, clan file, or world snapshot. A random block `rewardEventId` does not close the case where the diamond is still in the old snapshot after restart.

Player inventories carry a runtime revision. Cursor and crafting-grid changes share that published revision through one carry replacement. Chests, furnaces, and portal chests have a container revision. A crafting table does not. Destroying a chest or furnace advances that generation and closes viewers; a stale GUI cannot recreate the container. Client mutations send `requestId` and `expectedInventoryRevision`, plus `expectedContainerRevision` only for those three container kinds. The old `craft` network message is gone. A repeated request does not apply twice. A stale revision resyncs. That is not a ban or a kick. Inventory clicks do not query PostgreSQL.

Voxel snapshots stay in `FsWorldStore` (`world.json`, `players.json`, `meta.json`). Plugin JSON stays in `dataDir/<worldId>/plugin-data/`. The public `/status` body is unchanged.
## Decorative pets — 2026-10-18

`pet_bee` and `pet_creeper` are `MobKind` values in the existing `MobManager`. They are not members of `PET_KINDS`. `isCosmeticPetKind()` is the gate for damage, raycasts, burning, separation, wolf targets, distance despawn, and mob-list serialization.

The saved choice is `ServerPlayer.cosmeticPet`: `'bee' | 'creeper' | null`. `WorldInstance.ensureCosmeticPet()` creates at most one runtime entity for a connected living owner. Disconnect removes that entity and keeps the choice. A hard relocate or respawn moves the same entity to a clear spot and bumps `poseEpoch`. Cosmetic mobs are omitted from `MobManager.serialize()` and rejected by `restore()`, so a restart cannot duplicate them.

Bee flight is `stepBeeFlight()` only. It does not change `simulateMobPhysics()` for other mobs. The root Y is `ownerFeet + 1.22 - bodyCenterLocalY * 0.5`, so the body center, not the root, sits at shoulder height. Wing flap, bob, and body tilt are render-only in `ThreeEntityHost.syncBee()` from a wrapped clock advanced in `interpolateVisuals()`. `syncBee` sets scale `0.5` every frame. The mini creeper reuses `CREEPER_MODEL` and `entity/creeper`. `syncMob()` sets scale `0.49` every frame. `updateCreeper()` is not called for it.

`/spawnpet` is a player command. `setCosmeticPet`, `ensureCosmeticPet`, and `snapCosmeticPet` call the same check: `pet.bee` for the bee and `pet.creeper` for the mini creeper. OP passes `PermissionService.has` before donate nodes are read. A lost rank removes the live entity on the next gameplay tick and keeps the saved choice. The donate card «Питомцы» sends `donate_pet`, which runs `/spawnpet`. Wolf and cat commands stay rejected.

## Emotes — 2026-10-17

`EmoteSession` is the local phase (`idle`, `wheel`, `playing`). `InputManager` reports Z only when the player is not typing and `canCapture()` is true. The wheel is a HUD overlay. It releases pointer lock while it is open and asks for it again on close. Primary-hand presses are swallowed for the whole session. Movement is zeroed only while the wheel is open, so a later WASD, jump, sneak, or descend intent can cancel playback. Look yaw and pitch are not an intent.

Playback writes one reused pose into `PlayerVisualAnimator` and hides `rig.heldItem`. Armor stays parented to the existing pivots. The camera uses `thirdPersonBack`, `availableThirdPersonDistance`, and a small upward bias on that same ray. The stored perspective preference is restored when the emote ends.

Other clients see `presentation.emote` and `presentation.emoteSeq` on the existing player snapshot. The client sends one `emote` start and one stop. The server ignores a second start, clears the id on a newer movement command, on death, on disconnect, and when the duration elapses. It does not move the player.

## Donate ranks — 2026-10-13

`DonationRankService` is the only timed rank store (`plugin-data/donation/ranks.json`). A player has one grant: rank, `grantedAt`, `expiresAt`, optional source, and a short history. `effectiveRank` is `default` when `expiresAt` is in the past, including for an offline player after restart. `PermissionService.setExtraNodes` adds that rank's nodes on every `has()` call. The nodes are cumulative and do not include `server.*`, `plugins.manage`, or `*`. OP still returns true before those nodes are read, so a donate rank cannot become OP.

Limits are `DonationRankService.limit(player, 'homes' | 'claims' | 'auction')`. `resolveHomeLimit` still honors an older manual `home.multiple` / `home.limit.premium` role and takes the higher number. Claim creation in `/claim create` and block anchors uses the same limit and does not delete extras. `AuctionService.createListing` takes `maxActive` inside the existing player lock. The live server passes the rank limit. Callers that omit it keep `AUCTION_MAX_ACTIVE` (30), which is also the operator floor.

`/ec` sets the player's window to `portal-chest` and flushes the same `player.portalChest`. `/invsee` and `/invseeop` are different window kinds. Read-only actions never call the inventory mutator. OP edits run `applyInventoryUiAction` against a copy of the target slots and write them back with `writeInvseeSlots`. A client `open` of `invsee-op` is ignored. `/tp <x> <y> <z>` and the donate coordinate form both call `attemptCoordinateTeleport`. `/tpa <player>` does not. `/back` applies the daily death counter only when the saved reason is `death`. The donate back button refuses to call `/back` unless that reason is `death`.

`consumeIf` writes the cooldown stamp before the action. A failed write skips the action and rolls the memory back. A failed action deletes the stamp when that second write succeeds. If the delete fails, the stamp stays in memory and on disk.

Chat `nameStyle` and the nameplate read server-built prefix and color ids. The client keeps a prefix only if it is one of `[VIP]`, `[PREMIUM]`, `[BOSS]`, `[TITAN]`, `[ADMIN]`. A stored nick color is applied only while the rank still has `nick.color` or the player is OP. Announcement text is sanitized before the server inserts the real name. `status()` is the donate menu payload: rank, expiry, limits, commands, kit cooldowns, and nick colors. It does not grant anything. `loadError` is set when the rank file cannot be read; the menu then shows a retry instead of a default rank.

`/nickcolor` is registered as `player` so the handler can name PREMIUM. The handler still checks `nick.color` or OP. `/ranktest` is always registered and returns the DEV-only error unless `ServerConfig.rankTestEnabled` is true. That flag is `FC_RANK_TEST=1` or `true`. Production startup does not set it.

## Water, automine reset, item throw, kits, Mega Zombie knockback — 2026-10-11

`PlayerController.updateHorizontalVelocity` is still the only walk/swim cap. Water uses `WATER_MOVE_SPEED` (`PLAYER_MOVE_SPEED * 0.8`). Lava still uses `WATER_SPEED * 0.55`. `updateFluidVerticalVelocity` keeps the 0.8 water Y drag and the 0.5 lava drag. Water no longer applies that 0.8 factor to XZ, because the blend target and the per-tick drag were stacking and the settled speed was about half the cap.

`VoxelWorld.queueLight` returns a monotonic token. The token settles when the job that owns it commits, including after a merge. `AutoMineManager.stepLighting` finishes on that token. It does not read `hasQueuedRegionLight`, so a fluid or furnace job left in the queue cannot pin a mine in `RESETTING`. `AUTOMINE_LIGHTING_TICK_LIMIT` (400) releases the schedule and logs if the token never commits. There is still one `tick()` caller in `WorldInstance`.

`DroppedItemManager.drop` builds velocity with `playerDropVelocity`. Horizontal scale is `PLAYER_DROP_HORIZONTAL_SPEED` 6.4. Look pitch still contributes `PLAYER_DROP_LOOK_SPEED` 3.2 on Y, then `PLAYER_DROP_HOP` 1.6. Mob loot, death scatter, and Mega Zombie piles do not call this function.

`/kit` is `createKitPlugin` on the existing `PluginManager`. State is `plugin-data/kit/store` through `loadData` / `saveData`. `/kit create` copies `PlayerView.contents()` and does not clear the inventory. `/kit <name>` gives that kit to any player. `PlayerJoinEvent.firstJoin` is true only for a newly created player id. `KitService.grantStart` marks `receivedStart` only after `deliver()` returns true, and a nested call for the same id returns `busy`. A failed give is stored in `pendingStart` and retried on the next join. Reconnect, death, and respawn do not grant `start` again. `deliverKit` splits counts on `maxStack` before `PlayerView.give`, so a full inventory uses the existing leftover drop.

A hologram with `automine` set is still a normal timer record. `HologramNetwork.list` reads that mine's `nextResetAt` and sends `timerEndsAt`. The client counts down to that server timestamp and stops at zero. `WorldInstance` calls `noteAutomineSchedule` after `autoMine.tick`, and a broadcast happens only when the deadline changes. Ordinary timers omit `timerEndsAt` and keep the looping countdown.

Mega Zombie damage skips `applyKnockback`, projectile/explosion impulse, and `applyExtraKnockback`. It also does not set `meleeKnockback`. The hurt timer still flashes, but `update` still calls `updateMegaZombie` during that window. Other mobs keep the old knockback and the hurt AI pause.

## Mega Zombie — 2026-10-08

`mega_zombie` is a `MobKind` in `MobManager`, not a second entity system. Stats live in `MOB_DEFINITIONS`. AI, arena clamp, revenge, and the last player attacker live on `MobEntity.boss` and run inside the existing 20 TPS `update`. Fire damage still goes through `MobManager.damage` with `source: 'fire'` and does not change that attacker. Client code only poses the rig, scales the fire overlay, and draws the HUD bar from replicated `health` / `maxHealth` / `onFire` / `state`.

`MegaZombieService` is constructed once on `WorldInstance` and ticked once per simulation step, after attacks. The builtin plugin `mega-zombie` only enables the service and registers `/boss`. Config is `plugin-data/mega-zombie/config.json`. The active boss is omitted from `MobManager.serialize`, so a restart cannot restore a ghost. Snapshots always include the one boss, ahead of the entity cap.

The rig is `MUTANT_ZOMBIE_MODEL`: hierarchical `LegacyModel` parts ported from Mutant Beasts (`MutantZombieModel.java`), texture `public/textures/entity/mutant_zombie.png` (128×128). Source is AGPL-3.0, Chumbanotz. The whole model uses scale 1.3, the original renderer callback. Loot is `MEGA_ZOMBIE_LOOT` in `src/entities/megaZombieLoot.ts`. It started from the event chest rows and does not call the chest roller. `scatterBossLoot` splits counts of 2 or more with `splitMegaZombieStacks` before spawning real item entities. Origin radius is 0.9 blocks and horizontal speed scale is 6.4; upward speed stays 7.5–10. Those piles set `lockMerge`. Client meshes for a burst are limited to `DROPPED_ITEM_VISUALS_PER_FRAME` (6) per `interpolateVisuals` call. Death fireworks are three existing firework rockets with flights 1, 2, and 3.

## Collectible paintings — 2026-10-08

Twenty item ids and one world block. `BlockId.CollectiblePainting = 170` has `hasItem: false`, so the generic block is not a twenty-first Creative entry. Each design is a `resource` with `maxStack: 1`, `hiddenFromGameplay: true`, `creativeCatalog: true`, and `placesBlockId` pointing at that block. Tags are `collectible`, `painting`, `collectible_painting`, and `painting:01`…`painting:20`. Display names are `Коллекционная картина #1` through `#20` and `Collectible Painting #1` through `#20`. Every design shares the description `коллекционный предмет`. `itemDescriptionFor` feeds `BaseItemDefinition.description`, and the tooltip hint stays `.mc-item-tooltip-hint` (`#ffff55`). English names exist so auction search can match them. The item ids stay the technical keys such as `painting_20_tiger_musya`. There is no instance id, original flag, or uniqueness ledger. `/give` still resolves through the item registry. Nothing in this path crafts, smelts, rolls mob loot, or asks the generator to place a painting.

Placement is the existing `placeBlockAt` branch. The variant is read only from the held stack, so a Creative `place_block` for block 170 while holding dirt does not invent a design. Floor, ceiling, liquids, and a face that fails `canAttachToFace` are rejected. Claims still use `allowPlace`. The world border stays half-open ±10000. Survival consumption happens inside `commitBlock`. Creative does not consume, and there is no cap on how many copies Creative or `/give` can mint. A placed painting is not marked original. There is no coordinate table, no startup spawn, and no respawn when a copy is picked up.

World state is `{ attachment: 'wall', facing, paintingItemId }` on the shared block-state map. `paintingVersion` increments only when a painting cell or a painting field changes. `sanitizeBlockRenderState` drops an unknown `paintingItemId` on restore, set, and replace, and the network parser copies the field only for the whitelist. Other state fields stay. `WORLD_SCHEMA_VERSION` stays 1. Chunk packets still omit block states; `blockStates` survives `pruneChunks`, and a regenerated chunk reapplies modifications. `ChunkMesher` emits nothing for `renderShape: 'painting'`.

`PaintingRenderer` follows `SignRenderer`: one group, shared oak-plank and per-design textures, `MeshBasicMaterial`, nearest filtering, no mipmaps, `FrontSide`. Art files stay out of the 32px atlas. The frame is one size for every design. Selection is a thin non-solid box, so the player walks through the cell. Survival break and support detachment call `collectiblePaintingDropItemId` and spawn that stack once. Creative player breaks spawn nothing. An environmental detach still drops, including when the player is in Creative. `resolveExplosion` copies `previousState` onto `DestroyedBlock` before any mutation. Local `Game.processExplosionQueue` and `ServerGameplay.processExplosions` then spawn that exact painting through their existing `spawnDroppedStack`. Ordinary blocks still do not drop from a blast. A protected cell never enters `destroyed`, so it does not drop. If the same blast removes both the painting and its support, the painting cell is already air when support cleanup runs, so the item is emitted once.

Auction does not special-case price. `auctionSlotHint` shows the item description in the existing yellow hint unless the lot is claimable, in which case «Заберите этот предмет» wins. Dev `/?qaPainting=1` builds a throwaway scene for the renderer. It is not a world seed and does not run on the server.

## Inventory controls — 2026-10-07

Slot keys are parsed once in `src/inventory/slotKey.ts`. A key is `mutable` (player, craft input, chest, furnace input/fuel), `output` (furnace result), `virtual` (craft result), `creative` (catalog grant), or `invalid`. New operations take keys, not a second parser in each listener.

`src/inventory/inventoryActions.ts` is the mutation helper. `applyInventoryUiAction` calls it for both the local `GameUI` path and `ServerGameplay.applyInventory`. The client message carries intent: keys, a button, an optional count, `all`, a hotbar index, and an optional signature. The server reads the live inventory, cursor, armor, offhand, craft grid, chest, furnace, gamemode, and window. For move, drop, and split, the signature is a compare-and-reject token. A mismatch cancels. `quick_move_matching` may also carry `signature` as a merge identity without count. The server uses that string only to select live stacks on the fixed source side when the clicked slot is already empty. It never builds an item from the hint. Count is clamped to the live stack. `PROTOCOL_VERSION` stays 4.

`isManualDropAction` is true for `drop_selected`, `drop_cursor`, and `drop_slot`. `ServerGameplay.applyInventory` checks it before any mutation. A duel participant in countdown or fighting gets `{ ok: false, dropped: [] }` and no drop entity. Moving, splitting, swapping, collecting, and distributing are not drops.

`splitStack` only accepts a player slot. The destination is the first empty main slot `9..35`, then the first empty hotbar slot `0..8`, skipping the source. It does not merge into a matching stack. `count >= live count` or no empty slot rejects with no mutation. The no-slot reason surfaces as «Нет свободной ячейки.»

Pointer policy lives in `src/ui/inventoryPointerGesture.ts`. Both pointer classes commit on `pointerup`. Coarse movement of 8 px before 350 ms becomes a drag and cannot later open the amount dialog. A long press wins if the finger is still inside 8 px, and later movement stays a dialog. `pointercancel` returns cancel and does not submit. Direct drag of a real occupied stack to another slot is one `move_stack`. A carried cursor dragged across two or more unique slots is one `drag_distribute`. Creative and virtual sources do not mint a drop.

`GameUI` calls `modal.setPointerCapture` on the backdrop so move, up, and cancel still arrive after the pointer leaves the source slot. After capture the browser retargets those events at the backdrop, so `event.target` is not the element under the pointer. `resolveInventoryPointerZone` in `src/ui/inventoryPointerHit.ts` classifies pointerdown from `event.target`. Move and pointerup use `document.elementFromPoint` and, if that hit is `#cursor-stack` or `.mc-item-tooltip`, the next element from `elementsFromPoint`. Both overlays keep `pointer-events: none`. Order is amount dialog, mobile drop coordinates, slot, blocked control, panel, backdrop. A release on a slot moves or clicks. A release on the panel or a control cancels. A release on the real backdrop drops. Capture stays.

`resolveSlotClick` remembers whether the first left click should pick a real stack into an empty cursor. A second left click on the same slot within 250 ms sends `collect_matching` when that pickup was expected, even if the local cursor is still empty because the server snapshot has not returned. It does not also send a second click. Empty slots, an already occupied cursor, right click, Shift, virtual results, and creative grants do not take that path. A second Shift+left click in that same window sends only `quick_move_matching`, with `signature` set to the merge identity seen on the first click. `AnarchyClient.send` writes one WebSocket frame per call. The server applies `inventory_action` messages in arrival order: the shift click moves the origin stack, then the hinted bulk scans the source group that was fixed before mutation.

`quickMoveMatchingSourceKeys` is fixed before any mutation. Plain player inventory and a crafting table use only the hotbar (`0..8`) or only the main inventory (`9..35`), matching the slot that was clicked. An open chest or portal chest uses the whole player inventory or the container slots. A furnace uses the whole player inventory or the furnace slots. Armor and offhand are their own group. Matching keys are snapshotted, and a candidate whose stack changed during the pass is skipped, so a destination cannot be moved back in the same action.

Coarse carried preview follows only the active drag pointer, with the existing +18 x / −36 y offset. An empty coarse backdrop does not move `cursorAnchor`. Fine pointers follow the pointer while a stack is carried. The mobile drop target is a `role="img"` receiver in the side rail, absolutely centered on the panel height, to the right of the panel. It is 26×34 logical pixels, with a thin red frame, a pixel down arrow, and a short receiver line. The armed state brightens that ink and adds an outer glow. It is visible only while `(pointer: coarse)` matches. Hit expansion is 0 left, 10 logical right, 4 logical up and down, multiplied by `--mc-ui-scale`.

## Duels 1v1 — 2026-10-07

One physical arena per world. `DuelService` (`server/services/duels.ts`) is constructed on `WorldInstance` before plugins load, so economy, teleport, damage, and pickup do not depend on plugin registration order. `WorldInstance` is the only owner of the duel world tick, the `playerDamage` hook, the `itemPickup` hook, and the quit call. The builtin `duels` plugin owns `/duel` plus enable/disable. `onEnable` calls `duels.enable()`. `onDisable` calls `duels.disable()`, which runs `DuelService.shutdown()` and then refuses new matches. `AnarchyServer.stop()` calls `WorldInstance.prepareForServerShutdown()` before it closes sockets. That method calls the same `shutdown()` while the participants are still connected, so the disconnect snapshot is not a forfeit. Plugin disable during `world.stop()` calls `shutdown()` again. The second call sees an idle phase and does not write a result. The plugin does not register a repeating timer. Reloading it does not add a second tick or a second damage listener. Active invites, the reject cooldown, and the match are memory. Restart drops them. Disk stores `plugin-data/duels/stats` and `plugin-data/duels/arena`. `disable()` clears invites and reject cooldowns. It does not clear stats or arena spawns. There is no post-match cooldown. Expired reject entries are pruned on tick, menu, challenge, and accept. A committed match id is deleted once the match is idle. `finishCleanup`, countdown cancel, and shutdown of a loot or timeout phase commit `idle` and delete that id before they refresh open duel menus.

The client sends `menu_action` (`duel_refresh`, `duel_challenge`, `duel_accept`, `duel_decline`) with a player id or request id. The server validates distance, gamemode, life, arena config, occupancy, and `enabled`. Distance is 3D Euclidean, radius 20. Invite TTL is 30 s. Reject cooldown is 10 s for that challenger→target pair. A reverse invite does not auto-accept. While the plugin is disabled, challenge and accept return «Дуэли временно недоступны.» The menu sets `duelAvailable: false`, shows that sentence, and disables the action buttons. Nearby rows also report `canChallenge: false`.

Phases are `idle`, `countdown`, `fighting`, `loot`, and `timeout_cleanup`. Countdown is a real 5 s from `startedAt`. The hologram glyph is equal thirds (`3`, `2`, `1`) and `БОЙ!` for 800 ms after the transition. The 5-minute deadline is `countdownStartedAt + 5000 + 300000`. A real player disconnect during fighting is a forfeit: the quitter loses, the opponent wins, the quitter's resources drop, and the winner gets the 15 s loot window. A real disconnect during countdown cancels the match. Plugin disable and `prepareForServerShutdown` during countdown or fighting also cancel: poses return, stats stay unchanged, and no forfeit loot is created. Server shutdown is not `onPlayerQuit`. Timeout is a loss for both and no win. A finished loot or timeout result is not rolled back on shutdown; remaining tracked drops are deleted and the winner (or both timeout players) is moved to world spawn.

Loot is the entity ids returned by `ServerGameplay.dropAllPlayerResources`, the same helper normal death uses. Pickup of those ids is winner-only during `loot` and nobody during `timeout_cleanup`. Cleanup removes those ids after 15 s, moves the winner to world spawn, then sets `idle` before refreshing open menus. Manual item drops are rejected before the inventory mutation while the participant is in countdown or fighting. `isManualDropAction` matches `drop_selected`, `drop_cursor` (including a count of one), and `drop_slot`. During `loot` the winner is protected from every incoming `playerDamage` event, cannot start melee or a projectile, and `suppressesIncomingDamage` skips survival environment damage plus explosion damage and knockback. The loser is already at world spawn and is not in that lock. The arena stays busy for those 15 s, so `accept()` returns `DUEL_ARENA_BUSY` and does not delete the invite, teleport, or change inventories. Invitation eligibility is separate: countdown and fighting participants, and both timeout-cleanup players, cannot send or receive a challenge. The loot winner and loser can. Nearby rows are not hidden because someone is the loot winner. `canChallenge` follows invitation rules, not arena occupancy. After cleanup the same `requestId` can start the next countdown if it is still inside the 30 s TTL and both players are in range.

`shouldSuppressNormalPvpSettlement` is true only for the fighting pair. Economy returns before `recordPvpKill` and `rewardPlayerKill`. Claim PvP is not bypassed. Pair damage still goes through the normal combat path. Countdown cancels all `playerDamage` to the participants and blocks melee and projectile release before a shot is queued. `suppressesIncomingDamage` is also true for those participants, so `SurvivalSystem.tick` skips environment damage and explosion damage is skipped. That protection ends when the phase leaves countdown. It does not heal. Food and potions stay usable. `accept()` teleports and faces the players, and it does not fill health, hunger, air, or clear fire and effects. `enterFighting` checks both participants, then `preparePlayers` normalizes both, and only then sets `fighting`, shows `БОЙ!`, emits the burst, and sends `DUEL_STARTED`. If either participant is no longer connected and alive, preparation does not run and the countdown is cancelled. During `fighting`, a third player is cancelled in both directions. Damage with no player attacker is cancelled only when the victim is a participant and `cause` is `melee`, `arrow`, or `projectile`. Fall stays allowed in fighting. Loot-winner protection is unchanged and is not a permanent invulnerability.

External teleport is one policy: `TeleportService.setExternalDeny` and `RtpSessionManager.setExternalDeny`. `reason: 'duel'` and `hardRelocatePlayer({ bypass: 'duel' })` are the server-only exceptions. The public plugin API does not gain inventory or drop methods. `DuelRuntime` is on `BuiltinPluginContext` only.

Countdown text is a transient hologram named `duel-countdown`. `HologramNetwork.list()` includes it. `persist()` and `listRecords()` do not. The record uses font `display` (Press Start 2P), style `normal`, size `DUEL_COUNTDOWN_HOLOGRAM_SIZE` (2.8), background off, billboard on, `interactive: false`, and `preserveTextAspect: true`. `HOLOGRAM_SIZE_MAX` stays 3.2 so the generic editor and parser still accept that size. The duel countdown uses 2.8 only. The default size stays 1. Stored holograms are not resized. A missing `interactive` flag means true. A missing `preserveTextAspect` flag means false, so older holograms keep `hologramSpriteWidth`. `pickHologramRayHit` skips `interactive === false`, so the countdown does not steal RMB. The editor does not expose either flag.

`HologramRenderer` scales text through `hologramTextPlaneSize`. Height is always `hologramSpriteHeight`. When `preserveTextAspect` is true, width is that height times `512 / 256`. At size 2.8 one line stays height 2.156 and the plane width is 4.312. The historical plane at that size is width 7.28. Background scale is separate. `БОЙ!` uses the same record flags.

`enterFighting` emits one `duel_effect` / `fight_start_burst` through `DuelRuntime.emitFightStartBurst`. The point is `duelStartBurstPosition`: the same midpoint as the hologram, plus `DUEL_START_BURST_Y_OFFSET` (0.75). Participants always receive it. Other connected players receive it inside `DUEL_HOLOGRAM_RANGE` (48). A later tick does not send it again. The client calls `FireworkVisuals.spawnBurst` with `DUEL_BURST_VELOCITY_SCALE` 0.5, `DUEL_BURST_LIFE_SCALE` 0.75, and `size: DUEL_BURST_PARTICLE_SIZE` (0.12). That call does not create a firework entity, rocket sprite, or trail. `FireworkVisuals` keeps two bounded point layers. The ordinary layer material size is 0.20 and still receives rocket bursts and trails. The compact layer material size is 0.12 and is selected only when the caller passes that size. Both layers share one integrate step. Ordinary rocket bursts call `spawnBurst` with both scales at 1 and no size: 88 particles, speed `2.6 + (i % 4) * 0.18`, life `1.1 + (i % 3) * 0.13`.

On accept, `duelLookToward` derives yaw and pitch from spawn 1 toward spawn 2 and the reverse. The basis matches `viewDirectionFromLook`: `x = -sin(yaw) cos(pitch)`, `y = sin(pitch)`, `z = -cos(yaw) cos(pitch)`. If the two positions are effectively the same, the stored spawn yaw and pitch are kept and the result is not NaN. Those angles are written onto the server controllers by `hardRelocateForDuel`. That path then sends one `player_look` with `reason: 'duel_start'` to that player only. When a countdown or fight is cancelled, `restorePreDuelPose` writes the saved pose and, if that player is still connected, sends one `player_look` with `reason: 'duel_restore'`. Neither packet is repeated on later ticks, and `duel_effect` is not reused for look. Ordinary snapshots still do not own aim. `applyDuelStartLook` handles both reasons. It sets `InputManager` yaw and pitch, clears a stored touch ray, clears `lastLocalAim`, and copies the angles onto the local player. The next `PlayerCommand` is built from that input. Mouse and touch deltas still turn immediately afterward. `rebasePredictedPlayerAfterMovementEpoch` still does not overwrite ordinary aim.

The root menu is three full rows of three tiles. `MC_MENU_WIDTH` stays 248. Root logical height is 238. `menuLogicalHeight('duels')` is 292. `menuUiScale` is still the only scale.

## Hostile balance, creeper fuse, inventory tint — 2026-10-06

Hostile damage and attack timing stay on `MobDefinition`. Zombie, skeleton and spider use half the previous `attackDamage` and `attackCooldownSeconds * 1.5`. Melee and the skeleton arrow both read those fields. Creeper `attackDamage` stays 0; the explosion is still the 1.5s fuse in `MobManager.updateCreeper`. Wolf and passive definitions are unchanged.

Online clients do not simulate creeper fuse. `ServerGameplay.snapshotsNear` copies `mob.fuseSeconds` onto the existing `EntitySnapshot.fuse` for creepers, including 0. `applyEntitySnapshots` writes that number to `MobEntity.fuseSeconds` and treats a missing or non-finite value as 0. The render frame already calls `interpolateVisuals` → `syncMob`. `creeperFuseVisualScale` is that same swell: progress `fuseSeconds / 1.5`, vertical scale `1 + progress * 0.08`, and the horizontal pulse. TNT and minecart snapshots still use `fuse` for their own timers.

Inventory cubes are `ItemVisualFactory.blockGeometry`. A face is tinted only when `vegetationTextureTint` says so — the same rule as `ChunkMesher.tintFor`. Icons have no column biome, so the tint is plains (`biomeGrassTint(0)`). Grass-block sides and bottoms stay white. The color lives on the block's cached geometry. The shared layer material is not recolored. Vegetation cubes take a separate cache key `${renderLayer}:vegetation-tint` with `vertexColors`. `prepareSpecialIconPreview` multiplies an existing vertex color by the GUI face shade instead of replacing it.

## Private friend chat — 2026-10-05

`DirectMessageService` is separate from `FriendsService`. It may call `isFriend`, and every send and history request does that again. The client sends `direct_message_action` with `send` or `history`, a friend id, and text or `beforeSeq`. A send may also carry optional `clientRequestId`. That token is echoed only on the sender's `append` or `error` so the composer can match one intent. It is not a message id, it is not stored, and the recipient copy omits it. The server still fills sender id, message id, `seq`, `createdAt`, and the normalized text. The composer clears a draft only when that request's draft revision is still current. There is no client `mark_read`: opening `friend-chat` marks that conversation read through the latest seq, and an append does the same when the recipient already has that exact chat open.

Storage is one JSON file per pair at `plugin-data/friends/messages/<key>.json`, next to `friends/friends.json`. `conversationKey` sorts the two player ids and hex-encodes them. The file keeps `version`, `participants`, `nextSeq`, `lastReadSeq`, and at most 200 messages. Trimming drops the oldest message and does not reset `nextSeq`. Unfriend does not delete the file. A later friendship can read the retained messages. Unknown schema versions are left on disk. Invalid records inside version 1 are skipped. A rate limit of 5 tokens, refilled once per second, stays in memory.

`/chat <nick1> <nick2>` is a builtin operator command. The server resolves both names with `resolvePermissionSubject`, including offline stored players, and rejects a missing, ambiguous, or identical pair before any file is read. `DirectMessageService.inspect` returns that pair's saved messages in `seq` order. It does not check friendship, mark `lastReadSeq`, create a file, or write a repair. The text is the stored body. The operator sees it in menu screen `dm-review`, which has no composer. A client `menu_action` cannot open that screen unless the server already attached the snapshot, and a non-operator flush drops it. `NotificationService` category `friends` is still cleared by opening the friends screen. The root Friends badge shown in the menu snapshot is that stored count plus `totalUnread` for current friends only. `CHAT_CHANNELS` stays `global | nearby | clan`. `PROTOCOL_VERSION` stays 4 because the new packets are additive: an old client never sends the action, and an unknown server packet is ignored by the existing client parser.

## God Sword — 2026-10-05

`ItemId.GodSword` (`god_sword`) is a `WeaponItemDefinition` registered after the tier sword list. It has no `tier`. `attackDamage` is 10, the same base as a titanium sword, and `getAttackProfile` still reports `durabilityCost: 1`. `hiddenFromGameplay` keeps it out of `obtainableItems()`. `creativeCatalog: true` adds it to `creativeCatalogItems()`, which is the only list `GameUI` and `creativeCatalogGrant` use for Creative slots and clicks. `/give` resolves it through `isKnownItemId`.

The sprite is generated from `iron_sword.png` without changing alpha. Blade gray follows source luminance into `#18232D` and `#263542`. Nine spine pixels use `#080A0E` or `#0E141B`. Seven authored pixels use `#384B5B` and `#52697A`. The wooden handle is remapped onto the four-step grip palette. Crimson pixels are fixed coordinates: an 18-pixel edge with an authored intensity list, two reflection pixels, two fissures, and a three-pixel guard core.

Rendering classifies every `kind: 'weapon', weapon: 'sword'` item as handheld with the third-person `sword` pose. God Sword does not add a mesh, scale, or grip.

`ServerGameplay.meleePlayer` reads `attacker.inventory.getSlot(selectedSlot)`, where `selectedSlot` is the attack action slot. If that stack is `god_sword`, `hurtPlayerResult` passes `forceLethal: true` into `SurvivalSystem.damage`. The client attack packet stays the existing `attack` intent. Mob melee sets `lethal` only for `mega_zombie`. Every other mob takes the normal 10 damage and can survive it. PvP permission, `playerDamage` cancellation, reach, line of sight, and Creative immunity still run before `damage()`.

`forceLethal` is not a large damage number. The branch ignores hurt resistance, sword blocking, armor, and absorption, does not wear armor, sets health to 0, and records `dealt` as the health that was present. The following lines are the existing death-protection hook: offhand Totem only, then 1 HP, Regeneration II for 900 ticks, Fire Resistance for 800 ticks, and Absorption II for 100 ticks. `WorldInstance` still emits `totem.activate` and `totem_activate` on the next tick from `totemActivated`.

One combat use removes the item through `damageItem`, because max durability is 1. `losesDurabilityWhenBreakingBlocks` is false only for this id, in both `ServerGameplay.breakBlock` and singleplayer `Game.breakTarget`. Other tools and swords still lose durability when they break a block.

## Saplings, drops, footsteps, fall damage — 2026-09-29

Saplings are `BlockId` 167–169 and normal block items. `plantedAtMs` lives on the existing `BlockRenderState` and is indexed in `VoxelWorld.saplingPlantedAt`. `VoxelWorld.tick` calls `tickSaplings`, which compares that timestamp to `Date.now()` (not the 20 TPS counter). A due sapling grows through `treeCells`, the same shape `TerrainGenerator.placeTree` writes, and only if every cell is air, replaceable, or the sapling itself. `applyBlockBatch` is the block update, so connected players get the usual committed-block deltas.

`rollBrokenBlockDrops` is the one break/detach loot roll. A `substitute` replaces the primary item (gravel → flint at 0.1). A `bonus` adds a stack (leaves → sapling at 0.2) and does not remove the primary drop. Blocks without those fields consume the same RNG as `rollDropCount`.

Footsteps call `footstepEventForGroup`. The glass group returns no step event. Break still uses `glass.break`.

`fallDamageFromDistance` is applied once in `PlayerController` and handed to `SurvivalSystem.damage`. For `source === 'fall'` only, health that would reach 0 becomes 1 before the death/totem check.
## Mobile crouch and flight descend — 2026-10-04

Ground crouch and flight descend are different bits. `MobileSneakState.latched` toggles on sneak `pointerdown` only while the mode is `toggle`. `pressed` is the finger, set on `pointerdown` and cleared on `pointerup`, `pointercancel`, `releaseActions`, and `clearHeldKeys`. A second pointer does not steal the first.

`mobileSneakIntent` sets `movement.sneak` from desktop Shift or the latch. `movement.descend` is desktop Shift or `pressed`. The latch is not an input to descend. `sneakButtonActive` is the latch on the ground and the finger in flight. The button still uses `.is-active`.

`syncLocalCreativeFlight` applies creative permission, jump-lock, and the crouch mode together, using the gamemode argument from the caller. An inventory or snapshot gamemode therefore updates the crouch button before that handler returns and before the next `movement()` sample. `syncMobileSneakMode` still runs after the singleplayer tick, after `predictLocalMove`, and after reconciliation, because those are the places `isFlying` changes. Entering or leaving flight-hold clears the latch. A repeat call with the same mode does not. The existing `descend` command field is unchanged and stays edge-sensitive, so a press and its release both survive compaction. The server still integrates that bit in `updateFlyVelocity`.

## Jump lock and Creative Flight — 2026-10-04

Survival may latch the jump button. Creative may not. `InputManager.setJumpLockAllowed` follows gamemode, and `syncLocalCreativeFlight` is the call site for session start, local `/gamemode`, inventory, player state, respawn, and the online tick. A change in either direction clears `jumpLock` and the pending tap time, then `syncJumpButton` drops `.is-active` and `aria-pressed`.

`movement().jump` is still Space, the physical button, the latch, or auto-jump. `movement().manualJump` is only Space or the physical button. `PlayerController` arms Creative Flight from the rising edge of `manualJumpLevel`. An omitted field still means `jump`, so older commands keep the old edge. The 320 ms latch window and the 7-tick flight window are unchanged; they are not used to tell the gestures apart.

The input command carries optional `manualJump`. Prediction stores the resolved bit and replays it. The server copies it through the FIFO and passes it into the same `PlayerController`. `isFlying` is still produced by that controller, not sent as a client claim. Compaction treats a `manualJump` change as an edge even when `jump` stays true.

## Mobile polish — 2026-10-03

`CLOUD_DRIFT_BLOCKS_PER_SECOND` is `0.16 * 4`. `cloudScrollOffset` still adds that wind only to U. Camera X/Z still cancel in `cloudWorldSample`.

`createCelestialMaterial` is alpha-tested, not blended. `transparent: false`, `alphaTest: 0.5` when a map is set, `depthWrite: false`, `depthTest: true`. Both discs use it and stay at render order -750. Opaque world geometry is order 0 and is drawn later, so it covers the disc even when the tree is farther than `CELESTIAL_DISTANCE`. Clouds stay a transparent pass at -500.

Coarse bow hold is `bow-hold`, not `use-hold`. `heldPointerEffect` rotates through the existing `rotate()` and clears `interactionAim`. `sampleLocalAim` therefore uses the camera. Mining and food still call `shouldFollowHoldAim` and do not rotate. `captureBowRelease` and `resolveBowReleaseCommandSeq` are unchanged; they receive whatever aim the sample produced.

Container scale is `containerUiScaleWithClose(viewportMetrics())`. There is no second `.mc-stage { zoom }`. `#cursor-stack` starts at `-9999px`. `pointerdown` stores the point, and `syncCursorStackElement` applies `cursorStackClientPosition` before the next move. Touch and pen are offset by `+18, -36`.

`movement().jump` is `jumpInputActive`: Space, physical jump, jump lock, or `autoJumpArmed`. Lock state is `jumpLockAfterRelease` on the jump button only. `releaseActions` clears it, and inventory, chat, session teardown and platform pause all call that. `mobileAutoJumpArmed` does not read gamemode. `isFlying` still blocks it. The arm is sampled, cleared, then set again after the player tick, and that sampled bit is what `PlayerController` jumps on.

`TOUCH_LOOK_SCALE` is `1.35 * 2`. It is applied once on swipe and once on bow drag. Desktop `mousemove` calls `rotate(dx, dy)` without it. The sensitivity slider and `setSensitivity` clamp are unchanged.

`bindBrowserZoomLock` prevents `gesturestart` / `gesturechange` / `gestureend` and a `touchmove` with two or more touches. A one-finger event is not cancelled. The viewport meta sets `maximum-scale=1` and `user-scalable=no`.

## Pixel sun, camera anchor, distance haze — 2026-10-03

`createSunMesh` follows `createMoonMesh`: one `PlaneGeometry`, one 16×16 `DataTexture`, nearest filters, no mipmaps, `depthWrite: false`, `depthTest: true`, render order `-750`. The sun quad is 6.4, the moon stays 5.6. The sun disc is a stepped gold / yellow / cream fill. It is not a tinted moon.

`celestialPositions(camera, sunDirection)` places both discs. `CELESTIAL_DISTANCE` is `hypot(70, 15)`, so the offset is the old orbit `(70 cos θ, 70 sin θ, 15)`. The camera is the interpolated render camera. The simulation position is not the anchor. Both meshes call `orientCelestialBillboard`, which is `lookAt(camera)`.

`DirectionalLight` does not follow the mesh. `sunlight.position` is `sunDirection * 100` and `target` stays at the origin. The travel direction is `-sunDirection` for any camera translation. Chunk color still comes from `setDaylight`. Ambient and sun intensities are the same formulas. Lambert mobs and the first-person arm do use this light. Their direction vector length is now constant 100. It used to be the distance from the origin to the sun mesh, so it grew as the player left the origin.

`distanceFogRange` replaces the fixed near of 38. The visible edge is `(renderDistance + 1) * 16 * sqrt(2)`. Near is `max(24, edge * 0.55)`. Far is set so the linear blend at that edge is 0.12. Settings recompute both near and far. Fog color is still `skyVisual.fog`.

## Cloud field, night sky, touch size — 2026-10-03

`cloudMask.ts` builds one 512×512 binary tile from a toroidal two-scale field. A 4-cell weather noise gates large clear regions. An 8-cell region noise and a ~18 texel detail lattice cut the blocky edge. The mix is `macro * 0.7 + detail * 0.3`, then a threshold. A 5×3 window removes spikes without bridging neighbors into one slab. Components smaller than 18 texels, and bars whose short side is 1–2 texels, are deleted. A blob wider than 52 texels or taller than 28 is split on the detail valleys. There is no blur and no `Math.random`. On the current seed: coverage 6.29%, 40 wrapped components, 32 of 64 macro sectors empty. At 2 blocks per texel the tile spans 1024 blocks.

`CloudLayer` is still one plane, one `DataTexture`, one draw. The plane is 6144 blocks and sits at `cameraY + 128`, so the edge is `atan(128 / 3072) ≈ 2.39°` above the horizon. The fragment fades only past 86% of the half-extent. UV offset is still `(cameraX + wind) / span` and `-cameraZ / span`. Both shaders set `glslVersion: GLSL3` so the custom `fragColor` is the only fragment output. Day tint is a warm light grey. Night tint follows `visualNight` and stays a dark blue-grey.

`skySample` splits the sky curve from the fog curve. `visualNight = smoothstep(0.03, -0.22, sunHeight)` drives zenith, horizon, stars and cloud tint. Fog still uses `smoothstep(0.08, -0.5, sunHeight)` and its own light-blue / navy endpoints, so night fog luminance does not follow the darker sky. `daylightFactor`, `0.14 + daylight * 0.32`, `0.18 + daylight * 1.55` and `worldRenderer.setDaylight` are unchanged.

Stars are two hash layers. Each star is a point inside the cell (`1 - smoothstep(0, radius, length(local))`), not a filled cell. A cheap night haze is `exp(-(dot(dir, axis) * 3)^2)`. The moon mesh is a camera-facing 5.6 quad with a 16×16 nearest texture. It keeps `depthWrite: false` and render order -750.

Touch size lives in the coarse custom properties. `--touch-stick` is 124 / 116 / 108. `touchStickRadius` is `min(width * 0.34, 36)`, so the larger hit target does not lengthen the sprint push. Jump and crouch share `--touch-action-size` (72 / 68 / 64) and the same right inset: `safe + --touch-action-right-offset`. Crouch bottom is `safe + --touch-action-bottom-offset`. Jump sits one size plus the gap above that. `#effect-hud` uses the same offsets, so it stays above the stack.

## Vertical actions, hotbar, clouds, sunset — 2026-10-03

Jump and crouch share `--touch-action-size` and the same `right` inset, so their centers match. Crouch sits on the bottom safe edge. Jump's bottom is that edge plus the button size plus `--touch-action-gap`. There is no diagonal `-16/-18` offset. Short landscape only shrinks the action size (58px under 430px tall, 56px under 360px). It does not force the hotbar back to 30px.

Coarse hotbar slots use one rule, `clamp(38px, 5vw, 42px)`, on both `#app` and `#hud`. `--hud-hotbar-half-width` is still `4.5 * slot + 4 * gap`, so the offhand and the inventory button stay 20px off the hotbar. The inventory control is a Minecraft-style slot shell with a 16×16 crisp-edge backpack SVG (`shape-rendering="crispEdges"`), `aria-label="Инвентарь"` and `title="Инвентарь"`.

`viewportMetrics()` is the single width/height. It prefers `visualViewport` and falls back to the layout viewport. `bindVisualViewport` writes `--app-width`, `--app-height` and the offsets. `Game.resize` uses the same helper for `renderer.setSize(..., false)` and `camera.aspect`, and it listens to `visualViewport` resize and scroll as well as `window` resize.

`cloudMask.ts` builds one 256×256 tile from a seeded generator (no `Math.random`). About 120 centers are placed with a toroidal minimum distance. Each cloud is 2–6 overlapping axis-aligned lobes, wrapped with modulo when a lobe crosses the tile edge, then a pass removes 1px spikes and fills single-pixel holes. There is no blur. Coverage on the current seed is 11.71%. At 2 blocks per texel the tile spans 512 blocks, so the 960-block plane repeats it 1.875 times per axis. Drift stays on +X at 0.16 blocks/second. Altitude is `cameraY + 96`. The V offset is still `-cameraZ / span`.

Draw order: sky dome renderOrder -1000, depth test off, depth write off. Sun and moon are opaque meshes at -750 with `depthWrite: false` and `depthTest: true`, so they do not occlude the later cloud sheet. `CloudLayer` stays one transparent plane at -500, depth test on, depth write off, one `DataTexture` built once. World geometry is the normal opaque pass and still covers both the sun and the clouds.

`SkyDome` takes `uSunDir` from the same day-cycle phase as the sun mesh. The warm weight is `verticalBand * mix(0.16, 1, sunFacing²) * bandStrength`, where `sunFacing` is the horizontal dot. `skySample` keeps the horizon only partly warm and feeds fog an even smaller share, so the far world does not take the full sun-facing orange. `daylightFactor` and the light intensities are unchanged.

## Mobile HUD, touch aim, clouds, sunset — 2026-10-02

`#app` is `position: fixed` and its height is `--app-height`, filled by `bindVisualViewport()` from `visualViewport.height` (fallback `100dvh`). `100vh` is the layout viewport. On a phone it stays tall while the browser bar covers the bottom, so `bottom: 0` controls and menu footers sat under that bar. Requesting the desktop site uses a wide layout viewport that the browser scales onto the screen, which is why that mode looked aligned and the real mobile viewport did not. Menu shells use `dvh` for the same reason.

In-game menus keep the desktop grid, type, padding and close/back metrics. The old `max-width` / `max-height` queries that turned `.mc-menu-grid-row-4` into two columns, stacked `.main-menu-center`, forced `.menu-window` to `100vh`, and shrank pause buttons are gone. A short or narrow screen sets `zoom` on `.mc-stage`. Under 520px tall, `.main-menu-layout`, `.menu-window` and `.pause-window` use `--menu-fit` (`0.65`, or `0.55` under 430px) so the same desktop structure fits the visual viewport. `--mc-ui-scale` stays 3.

Touch layout is still only `TOUCH_LAYOUT_QUERY` (`(pointer: coarse)`). Portrait coarse still shows the rotate overlay. `#hotbar` stays one non-wrapping row. On coarse, `--hotbar-slot` and `--hud-hotbar-half-width` are set on both `#app` and `#hud` because the touch buttons are not inside `#hud`. The inventory button's left edge is `50% + half-width + 20px` and its bottom matches the hotbar. That is the same 20px gap as `#offhand-hud`, mirrored to the right. Jump and crouch are absolute in the bottom-right. `#play-info` is the bottom-left corner on desktop and on coarse. The joystick sits above that block and 40px to the right. `#hud-corner` stays a top-right row. `selectstart` / `contextmenu` / `dragstart` on `#app` run only while `touchLayout` is on, and they still ignore `input`, `textarea` and `[contenteditable="true"]`.

A hold classifies `track.x` / `track.y`, not the pointerdown origin. While the hold is `mine` or `use-hold`, `refreshHoldAim` re-samples that finger every simulation tick and every render, after the camera matrix is current, so a broken block does not keep the old ray. Singleplayer still resets progress when `targetKey` changes. Online still uses `resolveOnlineMiningTick`. Reach is unchanged. `endWorldHold` keeps `interactionAim` when it sets `useReleased` (`releaseAimPending`). `dismissTapAim` does not clear that aim. Singleplayer calls `consumeReleaseAim` after `updateFoodUse`. Online calls it after `sendOnlineBowRelease`. Both `pointerup` and `pointercancel` write the final finger point into the track before that sample.

`CloudLayer` is one fogless plane. `PlaneGeometry` rotated by `-PI/2` maps local +Y to world -Z, so the V offset is `-cameraZ / span`. The previous `+cameraZ` made the mask slide with the player only on Z. X was already world-locked. Drift is `0.35` blocks/second on X. Altitude is `max(118, cameraY + 64)`, so the sheet stays above the 80-block world and above the camera. The mask is a set of small silhouettes, 2 world units per texel. No shadows, no collision, no lighting. The checkbox still toggles `object.visible`.

`skySample` keeps noon blue and midnight dark. The sunset band is a tight gaussian in `SkyDome` (`(dir.y - 0.035) * 8.6`, mix cap `0.98`) with a saturated orange horizon and a cool zenith. `daylightFactor`, ambient and sunlight intensities are unchanged.

## Mobile touch, sky dome, play-info — 2026-10-02

Touch layout follows `TOUCH_LAYOUT_QUERY` (`(pointer: coarse)`) in `InputManager`, `isCoarsePointerMedia`, and the same media query in CSS. `(any-pointer: coarse)` and `navigator.maxTouchPoints` also match a laptop whose touchscreen is secondary, so those stay desktop. Viewport width is not part of the query. Portrait coarse still shows the existing rotate overlay; there is no portrait gameplay layout.

`#hotbar` is a non-wrapping row. `--hotbar-slot` is a length. The same variable is set on `#app`, because `#touch-actions` is a sibling of `#hud` and would not inherit it. Slots set `aspect-ratio: auto` and a fixed flex basis. The previous `repeat(9, var(--hud-slot-size))` dropped its tracks when `--hud-scale` was `clamp(0.72, calc(0.52 + 0.03vw), 0.86)`, because a unitless number cannot be added to `vw`. With no columns, the grid auto-placed the nine `aspect-ratio: 1` slots into one column.

World touches are classified in `touchGesture.ts`: 10px deadzone, 18px swipe, 200ms hold. A swipe never calls `classifyWorldTouch`. A hold never feeds `swipeLookDelta`, so that finger does not rotate the camera. `sampleLocalAim` prefers `interactionAim` over the camera. Reach stays `PLAYER_REACH` (5) and melee 3.

`pointerup` uses `finishWorldTouch`. `pointercancel` uses `cancelWorldTouchGesture`: a pending or swipe cancel produces no tap, and a hold cancel ends mining/use with a release edge only if that flag was actually on. `releaseActions()` (blur, hidden tab) still clears the flags without inventing that edge.

Hold priority is bow and food (including milk) first, then attack, entity use, interactive block, breakable mine, then a sword's `use-hold`. A tap still attacks a player. Placement is `hasBlockTarget && tapUseItem`, including an unbreakable face. Mining requires `breakableBlock`.

Touch crouch toggles `touchSneak` and also sets `movement.descend`. `PlayerController` reads `descend` only inside `updateFlyVelocity`, which runs while `isFlying`. On the ground the same flag stays the crouch toggle.

Mobile auto-jump calls `armAutoJump` for the next `movement()` sample only, and that sample is cleared at the start of the following tick. It is not a new protocol field and it is not armed in creative.

`#play-info` prints `formatPlayInfo`: `Игроков: N` and one coordinate line `X: n  Y: n  Z: n`. Online count is `session.online.remotes.size + 1`. Singleplayer is 1. Coordinates use `Math.floor`.

## Golden tools — 2026-09-24

Gold is a row in the same `TierStats` list as wood, stone, iron, diamond, ruby and titanium. Prefix is `golden` (item ids `golden_pickaxe` / `golden_axe` / `golden_shovel` / `golden_hoe` / `golden_sword`). Tier value stays `gold`. Stats: durability 32, miningSpeed 12, damageBonus 0. Hoe attack is `1 + damageBonus`; other tools and the sword use the existing base-damage tables. There is no second golden-hoe definition.

`TOOL_TIER_RANK.gold` stays 1, equal to wood. `canHarvestBlock` compares that rank; `miningSpeedMultiplier` only checks the preferred tool. Crafting uses `toolMaterials` (Gold Ingot + Stick), including the hoe. Titanium remains the shapeless Ruby + Titanium Ingot upgrade and is not in `toolMaterials`. Armor ids stay `gold_helmet`, `gold_chestplate`, `gold_leggings`, `gold_boots`.

## Local server modes — 2026-09-21

One codebase, one Node process, one world directory. `loadServerConfig` reads `SERVER_MODE` / `FC_SERVER_MODE` into `ServerConfig.serverMode` (`anarchy` | `survival` | `peaceful`). Unset stays `anarchy`. An unknown non-blank value throws. `WORLD` still selects the directory; when it is unset the world id is the mode, so three processes do not share `server/data/worlds/anarchy`.

`WorldInstance.serverMode` and `ServerGameplay.serverMode` are the only gameplay reads. `hurtPlayerResult` cancels player-vs-player damage when `pvpAllowed` is false (Peaceful). Mob hits and fall/lava stay on their existing paths. `enqueueExplosion` cancels the blast when `explosionsAllowed` is false (Survival, Peaceful) before `ExplosionQueue` edits voxels. Claims and world-event listeners still see the same `explosion` / `playerDamage` events. Builtin plugins are not forked per mode. `plugin-data` remains `dataDir/<worldId>/plugin-data`.

`acquireWorldDirectoryLock` writes `<worldDir>/.instance.lock` during `initialize` and removes it in `stop`. A live pid that already owns that directory fails the second `initialize`. HTTP `/status` adds `mode`. Local presets (`shared/config.ts` `LOCAL_SERVER_PRESETS`) are 2567 / 2568 / 2569 for the client query `?server=`. `PORT` on the process is still the bind. Production reverse proxy, TLS, and process supervision are not part of this layout.

## Merge origin/main into wolves-cats-pets — 2026-09-23

Semantic merge of current `main` (`5d972cfc`) into `codex/wolves-cats-pets`. Keep pet hit-registration / taming / models and current-main Worldgen V3, world border, world-events overlays, sword blocking, and always-run/crouch/camera.

## Pet hit registration / wolf tail — 2026-09-22

Instant clicks keep **CLIENT OWNS INTENT / SERVER OWNS RESULT**. Command-boundary pose still owns eye position, movement, selected slot and alive/dead. Captured `action.yaw` / `action.pitch` own the click ray direction for sequenced melee and `entity_use`. The server still raycasts; `targetId` is a hint, not a hit.

`entity_use` freezes the rewound (or current) mob pose at packet receive against `receivedServerTick`, then may wait for `commandSeq`. Resolve uses that frozen pose for the ray, the live entity for taming/damage, command-boundary eye, and current-world LOS. It does not call `rewindPose(..., currentTick)` after the wait.

Mob-only rewind is `MAX_MOB_REWIND_TICKS = 8` (400 ms at 20 TPS). PvP stays `MAX_PVP_REWIND_TICKS = 5`. Targeting AABB is the union of the visual core and ±`width/2`; physics `width/height` are unchanged. Wolf tail keeps pivot `[-1,12,8]` / sitting `[-1,21,6]` and applies Minecraft-like legacy pitch/Y-wag through `legacyRotationToThree`. Operator `/spawnpet <wolf|cat>` is a player-only QA command (`force: true`, wild). DEV F3 shows `PetUse` from `action_result.entityUse`.

## Pet geometry / cat targeting — 2026-09-22

Wolf standing body stores vanilla `rotation = [π/2, 0, 0]`. The previous follow-up negated that angle so the torso reached the head while the mane/collar stayed at Z=+2 (body centre). Standing mane and collar now use pivot `[-1, 14, -3]`, matching sitting neck Z. The empty body-top UV remap `(30,14)` is unchanged. `legacyRotationToThree` is not modified.

Cat body addBox origin is vanilla `[-2, 3, -8]`. A local Z=+4 raise through `Rx(-π/2)` lifted the sausage ~0.25 block. Walk swing still goes through `legacyRotationToThree`; sitting hind legs stay `+π/2` legacy.

`mobTargetBounds('cat')` covers the standing visual core including muzzle z≈-0.8125 (`minZ = -0.85`), then unions ±`width/2`. Targeting is yaw-aware AABB only; physics `width/height` stay 0.6×0.7. Client RMB `sendOnlineUse` still tries `trySendOnlinePetUse` before food; `resolvePetUseTarget` is a pure helper for that priority (closer block/cart still win). Server `entity_use` / melee use command-boundary **eye** and click-time **aim**, receive-time frozen target pose, reach and LOS.

## Pet models / 3-step taming / mob melee rewind — 2026-09-20

Taming is server-authoritative `entity_use` with `PET_TAME_REQUIRED_FEEDS = 3` and no RNG. Wild pets store `tameProgress` 0..2 plus `tameProgressPlayerId`; a different feeder resets to 1/3. Third accepted feed assigns `ownerId`, sits, and clears progress. `pets.limit.N` and `maxTamedPets` are checked before any feed; failure does not consume. SP uses toasts, Anarchy uses system chat (`tameProgressMessage` / `tameSuccessMessage`). Partial progress is optional on existing `SerializedMob`.

Online melee reuses the RMB rewind window. Client `refreshLocalCrosshair` rays `mobs.raycastRendered` and, when `attack.kind === 'mob'`, sends `targetId` + `targetRenderTick`. `WorldInstance` resolves a live player first, else a live mob `rewindPose`, else stale. `ServerGameplay.attack` takes `SequencedMeleeTarget` `player | mob`. Mob hits test the frozen pose with `raycastMobTarget`, then `meleeMob` damages the current entity. Reach 3, current-world LOS, cooldown/damage stay in `CombatSystem`. Sequenced click rays use captured `action.yaw/pitch`; `MAX_MOB_REWIND_TICKS` is 8.

`mobTargetBounds(kind)` is targeting-only (wolf/cat visual core, other kinds keep definition width/height). Physics collision still uses `MobDefinition.width/height`. Wolf body rest rotation is vanilla `[π/2,0,0]`; standing mane/collar pivot is `[-1,14,-3]`. The shared Y-down adapter is unchanged.

## Pet entity_use rewind / budgets — 2026-09-20

Online pet interaction samples `networkRenderPose` (`raycastRendered`) and sends `targetRenderTick` as a hint. Server `entity_use` freezes the target pose at packet receive, waits for `combatPoseForCommand` (same pending FIFO as melee), then rays with command-boundary **eye** plus click-time `action.yaw/pitch` against that frozen pose (`MOB_POSE_HISTORY_TICKS = 16`, `MAX_MOB_REWIND_TICKS = 8`). Client position is not authority. Wild `maxMobs` counts only untamed mobs; `maxTamedPets` is a restore-safe global ceiling and does not replace `pets.limit.N`.

## Worldgen V4 caves and ore bands — 2026-12-15

`WORLDGEN_VERSION = 4`. Surface climate, hydrology, and the bedrock/stone cap are unchanged. Underground air comes from `CaveField` in `src/world/caves.ts`: a world-space lattice (`48×32×48`) plans tunnels, branches, noodles and ellipsoid chambers. A block is carved when its center lies inside a swept segment radius or a chamber, including features from neighboring cells, so chunk order and negative coordinates do not move the network. `isNaturalCaveAir` uses that predicate plus the existing 3×3 roof guard. Fully enclosed solid remnants of at most four blocks are removed; larger stone, including floor-to-ceiling pillars in large chambers, stays.

Ores live in `src/world/ores.ts`. Each metal has its own salt, a triangular Y weight, and a vein walk that may cross a chunk border. Coal, diamond and titanium skip some attempts that touch cave air. Diamond and titanium also have a per-chunk spawn chance. Saves still store modifications separately from the generator. `WORLD_SCHEMA_VERSION` stays 1.

## Merge origin/main into Worldgen V3 — 2026-09-21

Semantic merge of current `main` (`d2d45e6`, sword blocking PR #99) into this branch. `Game.ts` keeps both families: Worldgen V3 `WorldBorderRenderer` / `gameplayMayMutateBlock` / spawn relocate, and current-main `syncLocalCombatUse` / `combat.swordBlocking` for SP and Anarchy. This is not a gameplay refactor.

## Worldgen V3 hydrology / gourds / playable border — 2026-09-21

`WORLDGEN_VERSION = 3`. `columnAt` still computes the V2 legacy height (`BASE 66 + broad + detail + hills + mountains`, land clamp `LAND_MIN_SURFACE = 58`), then applies a **negative-only** hydrology depression from `src/world/hydrology.ts`. When `waterMask = 0`, `height === legacyHeight`. Climate biomes are unchanged. `ColumnInfo.hydrologyRegion` is the mask label (`none|lake|ocean`) and may be set on a still-dry coast. `ColumnInfo.waterBiome` is derived after height: it is `none` whenever `height >= SEA_LEVEL`, otherwise the wet hydrology region (or `none` for a legacy puddle).

Ocean: domain-warped fBm, scale 620, enter 0.24 / core 0.38. Lake: higher-frequency warped fBm, scale 130, enter 0.38 / core 0.52. Floor clamp `WATER_FLOOR_MIN = 52` is hydrology-only. Water fill is still `y > height && y ≤ SEA_LEVEL` (63); snowy exposed `SEA_LEVEL` is Ice. Submerged column tops use `submergedSurfaceBlock` (desert Sand; plains/forest Dirt/Gravel/Clay/Sand; snowy Dirt/Gravel/Stone) instead of GrassBlock/SnowBlock. Generator is mathematically infinite — it does not clip at ±10000.

Wild gourds (`src/world/gourdDecorations.ts`) are a post-cane decoration phase with salts `81427` / `91541` and 32-block world cells. Pumpkin: plains, rarer forest. Melon: forest, humid plains, plains near deterministic water. `GOURD_PATCH_DENSITY = 0.25` scales the final spawn chance after biome/water weighting (owner QA: original frequency was too high). No stems/farmland. Ore/tree/plant RNG namespaces are unchanged.

Playable gameplay is `-10000 <= x,z < 10000` in `src/world/worldBorder.ts`. `clipAabbAxisToWorldBorder` runs in `PlayerController` and `moveVoxelBody` so prediction and authority match. Mutations (break/place/explosion/fluids/farming/fire/plugins/buckets/flint) use `gameplayMayMutateBlock`. Minecart enter/dismount uses `isPlayerCenterInsidePlayableWorld` so the full player AABB stays inside. `WorldBorderRenderer` is four `MeshBasicMaterial` planes (`#ff2020`, `transparent`, `depthWrite: false`); alpha is `worldBorderOpacity(cameraDistance)` per side (0 at ≥50, max 0.28). Chunk streaming uses ordinary view distance, including scenery beyond the plane.

Migration A: load ignores stored `worldgenVersion` for generator selection. An existing save with missing/`< 3` version is marked dirty on `WorldInstance.initialize`. World-event rebase (placing journal is recovery authority; one-shot `generatorMigrationHandled`) runs during plugin load, then `acknowledgeWorldgenMigration` + `persistWorld` write `worldgenVersion: 3` before overlay recover. Hosts that do not expose `loadedWorldgenVersion` (unit tests) skip rebase.

## Always-run / crouch / KeyC camera — 2026-09-20

Ground locomotion still lives in `PlayerController.updateHorizontalVelocity`. Default WASD uses literal `PLAYER_MOVE_SPEED = 7`. Crouch uses literal `SNEAK_SPEED = 2` when `this.sneaking`. Wish is hypot-normalized before scaling, so W+A cannot exceed the axis speed. Jump does not check sneak. `WALK_SPEED` remains the Java 1.9 walk constant for minecarts (`MINECART_MAX_SPEED = WALK_SPEED × 1.5`).

Desktop input: `DESKTOP_SNEAK_CODES = ShiftLeft/ShiftRight` (also fly descend). `movement.sprint` is touch-only. Camera cycle is `shouldCyclePerspectiveOnKey` on `DESKTOP_CAMERA_TOGGLE_CODE = KeyC` (`event.code`, not `event.key`). F5 is not bound. Minecart dismount rising-edge uses sneak on both client (`Game.updateMinecartRiding`) and server (`WorldInstance` → `updateRiding(player, lastInput.sneak)`).

## Event overlay on reconnect — 2026-09-20

Persistent `world.modifications` still exclude the timed shrine (`applyBlockBatch` `record: false`). New clients receive **effective** terrain deltas: `overlayEventPlacementOnModifications(serializeModifications(), worldEvents.networkPlacement())` via `WorldInstance.networkModifications()` (welcome) and `networkChunkModifications` (`chunk_data`). `VoxelWorld.restore` stores that map; `finishGeneratedChunk` applies it when the column is actually generated, so login does not generate the 3000–5000 ring. Live `serializeBlockStates()` already has event facing/stairs. `ServerPlayer.knownChunks` is connection-scoped (`resetConnectionInput`).

## Timed world events persistence/streaming races — 2026-09-19

Event voxels are a transient overlay: `applyPlacement` / `restoreSnapshot` call `applyBlockBatch` with `record: false`. Persistence stays in `plugin-data/world-events/state.json` and the crash journal. Pre-existing `world.modifications` inside the volume are left untouched. `VoxelWorld.replaceBlockState` accepts `state | undefined` so a snapshot can restore both presence and absence of `BlockRenderState` when the overlay reused the same block ID.

`Chunk.meshContentVersion` increments in `markMeshDirty` (block ID and render-state writes). An in-progress `MeshJob` stores the version at start and is marked stale on mismatch; it still finishes remaining sections (no rewind / AutoMine starvation), then `finalizeMeshJob` keeps `dirty` and skips `acknowledgeMeshed`. The next job covers the union dirty range.

Server event search picks X/Z without `surfaceY`/`getChunk(true)`. Needed footprint chunks are generated with `continueGeneration` (`EVENT_SEARCH_GENERATION_BUDGET_MS = 4`, max 1 chunk commit per tick). `attemptsPerTick` counts finished validations, not monolithic generates. Immediately before `placeAt`, `freshValidationContext()` runs once. If `now >= cleanupAt` and the occurrence was never placed, search/schedule is discarded without a spawn announcement (`lastSpawnDayKey` still only after a successful scheduled place). Placement phase/lock/announce are derived from `now` vs `unlockAt`.

## Timed world events + event chest — 2026-09-19 (hardening)

`eventScheduler` uses IANA `timeZone` (`Europe/Moscow` default). Daily 20:00 Moscow is 17:00 UTC. Catch-up spawns inside the duration window; after the window the day is missed. `lastSpawnDayKey` is set only after a successful scheduled placement (`countsAsDaily`). Manual `/events force spawn` does not consume the daily slot. Failed search retries after `SEARCH_RETRY_MS` without marking the day done.

Spawn validation uses an in-memory `SpawnValidationContext` (claims / AutoMine / RTP volumes / homes / players) built once per search cycle. `validateCandidate` does not `readFileSync`. Structure snapshot stays `structureVolume`; build/claim protection is `protectionVolume` (same X/Z, `MIN_WORLD_Y..MAX_WORLD_Y`). The system claim is virtual (`world-event:<id>`, owner `__world_events__`) and is not stored in `claims.json`. User `/claim create` and claim-anchor volumes that overlap it are hard-denied, including `claim.admin`. Crash recovery keeps a `placing` / `cleaning` journal until `acknowledgeWorldSaved` after the world snapshot write.

Client streaming: `VoxelWorld.continueGeneration` and `WorldRenderer` resumable section mesh jobs. `WORLD_JOB_BUDGET_MS` is checked before the next section/slice. `LongTaskMonitor` captures frame spikes from 33 ms (console from 100 ms) and shows latest vs max longtask/spike; hidden-tab/resume samples are `background`.

## Timed world events + event chest — 2026-09-19

`WorldEventsManager` is the single timed-event owner. The builtin `world-events` plugin loads config, registers `/events`, and cancels break/place/interact inside the active protection volume. State lives in `plugin-data/world-events/state.json` (templates, `lastSpawnDayKey`, active event + world snapshot + generated loot + optional crash journal). Tick is `WorldInstance.simulateGameplayTick` next to AutoMine.

The first `ActiveWorldEvent.type` is `resource_chest`. Placement snapshots the cuboid, writes the rotated template (anchor and any shared chest become `BlockId.EventChest = 166`), fills chest slots once, then unlocks after `unlockDelayMinutes`. Cleanup restores snapshot cells (blocks, render state, chest slots) and closes open chest windows.

Shared `/wand` is a builtin plugin on `PlayerSelectionService.click` (first/second corner, then a new cycle). AutoMine still has a private selection; it ignores wand clicks while `selection.isWandActive`, and `/automine wand` calls `deactivateWand`. Wooden-axe intercepts only in wand/select mode.

Event chest rendering reuses `ChestRenderer` / `chestModel` with `entity/chest/event`. The paint script keeps the 128×128 UV islands and alpha mask of the source sheet.

## Merge latest main into entity-special-visual-fixes — 2026-09-20

Production third-person held items stay on latest main `thirdPersonHeldItem.ts` (sword/tool/axe group poses and `/moveitems`). Feature seated pose, player fire overlay, special-block QA harnesses, minecart occupancy/controls, and visual interpolation remain.

## Minecart visual pose interpolation — 2026-09-19

Cart visual pose is one render-time sample: `interpolateVec3(previousPosition, position, alpha)` plus `lerpAngle` on `previousYaw/Yaw` and `previousPitch/Pitch`. `minecartVisualEuler` maps gameplay look onto ModelMinecart local +X: `rotation.y = yaw − π/2`, `rotation.z = -pitch`, `rotation.x = 0`. Online buffer interpolates snapshot pitch; `applyInterpolatedRenderPose` copies previous=current so `interpolateVisuals(1)` does not double-lerp.

## Minecart rider interpolation / 1.5× speed — 2026-09-19

Cart mesh interpolates `previousPosition → position` in `MinecartManager.interpolateVisuals(alpha)`. Local seated `PlayerVisual` origin is `seatedLocalPlayerVisualOrigin(sampledRidePose)` from `LocalPlayerRenderState` (same leftover/`FIXED_DT` clock). Do not parent the local rider to current `cart.position`. `updateMinecartRiding` already stores cart previous/current + `MINECART_RIDER_GAMEPLAY_Y` on the player. Remote riders keep interpolated `RemotePlayerView.group.position`; `visual.root` is seat offset only. On-rail cap is `MINECART_MAX_SPEED = WALK_SPEED * 1.5`; `ACCEL_TIME` stays 0.5 s. One cart has at most one passenger (`player.ridingCartId`); `cart.rider` is a derived visual flag. `MinecartManager.update` takes a per-cart `controls` map so every cart is stepped once. On-rail W launches from camera only on a new press from a stop, then accelerates `sign(alongSpeed)`; S brakes to 0 (`MINECART_BRAKE_TIME` 0.55 s) and never reverses. Shared `MinecartManager` is used by singleplayer and `server/gameplay.ts`.

## Minecart visual yaw — 2026-09-19

Gameplay `cart.yaw` stays `sampleRail` `atan2(tangentX, tangentZ)` (Three.js local +Z along motion). The ModelMinecart floor is 20px on local **+X** after `rotation.x = π/2`, so `minecartVisualEuler` adds `MINECART_VISUAL_YAW_OFFSET = −π/2` on Y and puts slope pitch on Z (`-pitch`). Serialize, steering and seated pose still use `cart.yaw`.

## Rail corner UV / straight seated pose — 2026-09-18

`rail_corner.png` authors the L on image **bottom+right** (PNG scanline y=0 is file top, which is empty). `ChunkMesher.addQuad` maps identity `v0` to image bottom / world south and `u1` to image right / world east, so identity UV is **south_east**. `south_west` is horizontal flip, `north_east` vertical, `north_west` 180°. Geometry corners and `railPath` topology are unchanged.

Seated pose is hip `π/2` with straight legs along local −Z and `bodyPitch`/`bodyYOffset` = 0. Minecart sit height is presentation-only: `applySeatVisualRoot` on the render-sampled local ride pose (or remote group origin `{0,0,0}`) using `MINECART_SEAT_VISUAL` (hip on `MINECART_FLOOR_TOP`, root toward local +Z by 0.25). Gameplay rider stays `cart.y + 0.2`. Local (`ridingCartId`) and remote (`ridingEntityId`) share the helper.

## Seated pose / door outside facing / rail connectivity — 2026-09-18

Seated pose keeps reusable `PlayerAnimationState.seated`. Limb X rotations are positive so a −Y limb tip moves to local −Z (model front).

Door `BlockRenderState.facing` is the closed slab's outward normal. `doorFacingFromYaw` stays look-direction for chests/furnaces/beds. `doorOutsideFacingFromYaw` is look-opposite and is what `placeDoor` stores. `doorHingeEdge(facing, hinge)` is the physical hinge edge; open occupancy, `doorLocalBox`, and `ChunkMesher.addDoor` all use `occupiedDoorFacing` → that edge.

Rail connectivity is `railEndDirections(shape)` in Node-safe `blockGeometry`. `resolveRailShape` uses occupied neighbors plus reciprocal endpoints and existing shape as a 3-neighbor tie-breaker. `railPath.nextRail` / `entryProgress` share that table; a non-reciprocal neighbor is not a path. Corner `railLength` is radius 0.5 × π/2 = π/4. Corner render UV identity is `south_east` (asset bottom+right).

## Rail corners / sign / door hinge / minecart / seated — 2026-09-18

`railRenderQuads` maps `rail_corner.png` with identity UV = south+east (image bottom+right in mesher v=0-at-bottom space). `resolveRailShape` and `railPath` names remain neighbor-correct. `occupiedDoorFacing` left hinge is outside-left: south closed → west open. Signs: 16×8×2 board, wall on attached face at ±0.5∓1/16. Minecart visual is ModelMinecart floor (0,10) + four walls (0,0) from `entity/minecart`. `PlayerAnimationState.seated` is a reusable sit pose; minecart passengers set it from `ridingCartId` / snapshot `ridingEntityId`.

## Merge current main into entity-special-visual-fixes — 2026-09-18

`origin/main` architecture (Utility Items, OakSign=165, unknown-block placeholders, menu/social, current arrow `visualDirection`/`impactVx`) stays canonical. Entity/special visual fixes overlay that architecture: authored torch/lantern/rail render geometry, exact skeleton projectile `targetPlayerId`, third-person grip table, bow pitch sign, and flying-arrow orientation from this tick's movement segment. Chicken keeps the current main `[29, 0]` yellow-island UV rather than the older feature per-face remap.

## Special block / mob presentation and exact skeleton hits — 2026-09-10

`specialBlockGeometry.ts` явно разделяет render и simulation geometry. Torch cuboid сохраняет один `torchLocalMatrix` для floor/four-wall attachment, но передаёт `ChunkMesher` отдельные authored side/top/bottom UV. Lantern cuboids/planes описывают body, cap, hanger и hanging chain в atlas-space. Rails больше не строят world/held mesh из ступенчатых collision `railLocalBoxes`: `railRenderQuads(shape)` возвращает одну thin double-sided surface для каждой из десяти форм, включая геометрически наклонённые ascending endpoints и отдельный curved atlas tile. Collision/selection и minecart path остаются Node-safe в `world/blockGeometry.ts`; `railPath` каждый раз разрешает shape из текущих соседей.

`ThreeEntityHost` создаёт skeleton bow один раз через shared `ItemVisualFactory`, крепит к right-arm anchor и обновляет bounded ranged arm pose; gameplay simulation по-прежнему не импортирует Three.js.

`MobManager` рассматривает player focus как `{ id, position, eyePosition, alive, targetable }`. Skeleton muzzle вычисляется чистой body/yaw функцией в simulation-space. Projectile tick делает continuous segment против всех живых targetable canonical player AABB и voxel collision, выбирает ближайшее событие (block выигрывает tie), удаляет стрелу на первом hit и выпускает `MobPlayerDamageEvent.targetPlayerId`. `ServerGameplay` применяет урон только игроку с этим id после актуальной survival/alive проверки; пространственного nearest fallback больше нет. Legacy singleplayer context адаптируется в стабильный `local-player` id.

Third-person held transforms живут в отдельной таблице `THIRD_PERSON_ITEM_POSES` и не меняют first-person profiles. `PlayerVisual` применяет sword/tool/bow/generic/block grip к hand child. Bow arms вычисляют world elevation как `π/2 + viewPitch`; при sneak parent body pitch вычитается один раз, поэтому parent transform не удваивает наклон. Flying arrow `visualDirection` copies this tick's movement before gravity; embedded/network snapshots keep main `impactVx/Y/Z`.

## Repair potion — 2026-09-18

`potion_repair` — обычный `kind: 'food'` item с `alwaysEdible`, `returnsItem: glass_bottle` и `food.repairLostDurabilityFraction = 0.5` (**доля максимума**, не потерянной прочности). Нет нового status effect и нет второго use-path: Singleplayer чинит inventory внутри `SurvivalSystem.consumeFood`, Anarchy — после authoritative consume в `ServerGameplay` на captured hotbar slot, затем `inventoryDirty` → существующий `inventory` snapshot. Формула remaining durability (`stack.durability ?? max`): `min(max, current + round(max * 0.5))`; at-max опускает поле `durability`. Слоты берутся из `Inventory.slotRefs()` (36 + armor + offhand). Полоса прочности — `slotDurabilityBarHtml` в `GameUI.slotHtml` (hotbar, inventory, armor-head/chest/legs/feet, offhand). Equipped armor wear: `Inventory.damageEquippedArmor` из `SurvivalSystem.damage`, если источник не bypass; Anarchy помечает `inventoryDirty` при `armorWorn`. Пример цены зелья починки остаётся скупщицким (`BUYER_EXAMPLE_REPAIR_POTION_ITEM/PRICE` в `shared/buyers.ts`). Тот же NPC может быть продавцом (`role: seller`).

## Merge Utility Items V1 — 2026-09-18

`BlockId.OakSign = 165` is now a registered block. `normalizeStorableBlockId` / runtime placeholders remain for any other unregistered Uint16. World restore still normalizes JSON string IDs, adopts unknown lighting only for unregistered IDs, and restores Utility `signs`. Protocol and WorldInstance keep main menu/friends/trade together with bed occupancy, Totem presentation, book and sign updates.

## Totem particle spread / quieter sound — 2026-09-18

`createTotemBurst` по-прежнему рождает частицы у тела (`0.16` / `0.26`). Разлёт задаёт скорость `2.3` / `3.1` (~×2 к c319752). Pitch min `0.18 → 0.26`, extra Y `0.45–1.00 → 0.72–1.42`. Count 48, cap 4 burst / 192 points, `PointsMaterial.size = 0.05`. Catalog `totem.activate` volume `0.225`, offset `0.7`. Протокол, HUD и FireworkVisuals без изменений.

## Bed occupancy / Totem particles / utility icons — 2026-09-18

Occupancy кровати не хранится отдельным `Map`. `resolveBedRest` по-прежнему сводит HEAD+FOOT к одной `BedRestState`. Перед записью `player.restingBed` сервер смотрит `listPlayers()` и `findBedOccupant` (другой connected/alive player с тем же HEAD xyz). Intents обрабатываются последовательно, поэтому второй use в том же tick видит occupancy первого. Reject идёт через существующий `useHeld` → `action_result` `occupied`; клиент не включает resting prediction. Ghost occupancy нет: disconnect сразу чистит `restingBed`, death/respawn/broken bed/teleport уже чистили.

`totem_activate` — presentation event с `playerId,x,y,z`. После consume offhand Totem `WorldInstance` шлёт его nearby клиентам в `TOTEM_PRESENTATION_DISTANCE` (32), отдельно от `world_sound`. Owner играет HUD, все получатели вызывают `TotemParticles.burst` из позиции события. Симуляция частиц Node-safe в `src/gameplay/totemBurst.ts`; рендер — один `Points` + vertexColors, cap 4 burst. Не зависит от AudioManager и FireworkVisuals.

Иконки остаются per-item descriptor: bed/farmland → `special_preview` через `createItemModel`; door/sugar_cane → item sprite `item/oak_door` и `item/sugar_cane`. Глобальный UV hack не добавлялся.

## Utility Items final polish — 2026-09-15

`effectiveCameraPerspective(preferred, resting)` в `ThirdPersonCamera` вычисляет только текущий render mode. `Game.updateFirstPerson` до `render()` и `Game.updatePlayerPresentation` внутри `render()` читают тот же `session.restingBed`: при rest hands/viewmodel выключены, local `PlayerVisual` включён, camera travel использует `thirdPersonBack`. `Game.cycleCameraPerspective` игнорирует camera-toggle при rest, поэтому stored `cameraPerspective` остаётся прежним и сразу возвращается после выхода. `formatLocalAimDebug` также показывает эффективный вид. Bed anchor, pose rig, prediction, server state и camera pivot не меняются.

`SoundEventProfile.startOffsetSeconds?` — optional смещение внутри decoded sample. `named()` сохраняет его лишь для заданного события; только `totem.activate` задаёт `0.7` и catalog volume `0.45`. `AudioManager.startBuffer` вызывает `source.start(0, 0.7)` только если offset и duration конечны и sample длиннее offset с запасом, иначе `source.start(0)`. Это не schedule delay: audio play начинается сейчас. Existing voice admission, retries, buses и server sound routing не затронуты. `#offhand-hud` остаётся привязан к half-width centered hotbar, но его gap увеличен с 8 до 20 CSS px; размер ячейки и inventory offhand не меняются.

## Utility Items bed pose / Totem audio admission — 2026-09-15

`src/world/bed.ts` по-прежнему возвращает authoritative rest anchor `rest.y + BED_REST_ANCHOR_HEIGHT` (`0.81`). Канонический `PlayerVisual.restPoseRoot` разворачивает front модели `-Z` в world `+Y` через `rotation.x = +π/2`; `restYaw + π` удерживает локальную ось головы у head/pillow для всех четырёх facing. На том же visual-only root Y = `9/16 + 2*PLAYER_MODEL_PIXEL + 0.01 - 0.81 = -0.125`; матрас имеет верх `9/16`, а половина глубины торса равна `2*PLAYER_MODEL_PIXEL`. После выхода rest-root имеет нулевые rotation и position. Так меняется только рендер, без изменения физики, камеры, prediction или сетевого состояния. Dev `/?qaBed=1&pose=1&facing=...` показывает реальную bed mesh и `PlayerVisual`.

`AudioManager` сохраняет один catalog, in-flight fetch/decode и bounded pending one-shots. После готовности буфера voice admission сравнивает incoming priority с минимальным приоритетом **того же bus** при его насыщении и вытесняет только строго более слабый голос; затем действует глобальный лимит с аналогичным правилом. Для owner-последовательности `player.hurt` (8) + `combat.hit` (7) заполняют combat bus с лимитом Totem 2; `totem.activate` (9) вытесняет hit и стартует один раз. Единственный server `world_sound` остаётся источником звука, `totem_activate` остаётся HUD-only. HTTP 404/410 и явно некорректный audio decode permanent; network/5xx и временные decode errors сохраняются с `failureCount/lastFailureAt/nextRetryAt` и ограниченным backoff до следующего реального play. `AudioDebugSnapshot.recentDrops` (24 записи) включает event/file, reason, context state, bus counts/limits и priority; `recentPlays` записывается только после успешного `source.start()`.

## Utility Items bed rest / Sign post / SFX race / Book — 2026-09-14

`src/world/bed.ts` — общая Node-safe точка для проверки пары White Bed, канонического head/facing, горизонтального anchor, камеры и выхода на свободную соседнюю клетку. `performUseHeld` передаёт координаты clicked half в существующий callback. Singleplayer хранит `GameSession.restingBed`; Anarchy — `ServerPlayer.restingBed`. Сервер включает `bedRest` в существующий `PlayerPresentationState`, без нового пакета. На каждом fixed 20 TPS тикe сервер берёт обычную команду из FIFO и обновляет ACK/look, но не запускает контроллерную физику, пока игрок лежит. Применённый `jump` снимает rest и переносит на проверенное место. Клиент продолжает посылать команды, но `PredictedMove.resting` удерживает текущую позицию и скорость до авторитетного выхода; reconcile/replay остаётся прежним. `PlayerVisual` использует дополнительный transform внутри канонического rig для положения лёжа, отдельно от death tilt; локальная камера берёт точку у подушки. Две половины, drops, spawnPoint и время не меняются.

`signVisualParts('floor')` оставляет прежнюю доску и wall variant, но укорачивает стойку до нижней грани доски, обрезает соответствующие боковые UV и исключает соприкасающиеся cap faces. Это устраняет наложение со сторонами/нижней гранью доски без нового material pass.

`AudioManager` держит по одному in-flight fetch и decode на file, а каждый входящий event — максимум один bounded pending one-shot. Файл/параметры/позиция/listener фиксируются при вызове; `startBuffer` вызывается лишь после fetch/decode/resume и повторной проверки mute/pause/volume/distance/voice admission. Preload использует тот же fetch cache; неудачный файл отмечается и не ретраится бесконечно. `world_sound` и `totem_activate` не менялись.

Book по RMB проходит общий `shouldOpenBookOnUse`: chest/furnace/crafting/bed/sign и другие интерактивные блоки сохраняют свой приоритет, иначе `GameUI.openBook` открывает страницы без серверного `interact`. Done посылает draft, Sign запрашивает title и подтверждение. `ClientBookUpdateMessage.sign` — только флаг; `WorldInstance.updateBook` по выбранному слоту валидирует данные и вызывает прежний `writeBookInSlot`, передавая authenticated player name как signer. Сохранённая `ItemStack.metadata.book` получает `author` и `locked=true`; подписанную книгу сервер не меняет. SP использует ту же функцию с локальным именем. Лимиты и save path прежние.

## Utility Items pillow/sign/Totem/firework follow-up — 2026-09-14

`TextureAtlas.create` регистрирует contiguous entity sheets в одной таблице: White Bed `128×128` и Sign `128×64`, каждый с extrusion gutter. `ChunkMesher.addEntitySheetPart` использует общую сборку face-specific UV для `bedVisualParts` и `signVisualParts`; новые material/render pass не нужны. У Bed изменён только угол head-top UV (с 180° на 0°), чтобы pillow оставалась у внешнего края изголовья после поворота по `facing`. `signVisualParts` задаёт доску 24×12×2 и стойку 2×14×2 в пропорции ModelSign, с разными source texels для front/back/edges/top/bottom; wall sign имеет только доску. `SignRenderer` размещает CanvasTexture текста на front +Z поверхности доски. `/?qaBed=1` и `/?qaSign=1` — dev-only сцены.

Totem presentation и eligibility разделены: `FirstPersonRenderer` и `PlayerVisual` показывают выбранный mainhand Totem, `PlayerVisual` также показывает offhand Totem на левой руке. Общий Node-safe `consumeOffhandTotem` читает только `Inventory.offhand` и используется в `Game` и `WorldInstance` death-protection hooks; сервер остаётся authoritative. HUD `totem_activate` и одиночный серверный `world_sound` не менялись. `AudioManager` строит URL каталога из Vite `BASE_URL`; браузерный `/?qaAudio=1` проверяет fetch/decode и parsed `world_sound` → `AudioManager.playAt` → `AudioBufferSource`. Локальная цепочка работает, а причина прежней жалобы на слышимость в реальной Anarchy-сессии остаётся непроверенной до двухклиентного теста.

`FireworkVisuals` оставляет 88 частиц, общий `PointsMaterial`, caps 32/512 и 20 TPS симуляцию: на каждый burst выбирается один palette accent, индексы 0,5,…,85 получают его (18 шт.), остальные 70 — белые. Rocket sprite загружается через `TextureAtlas.url` с Vite base.

## Utility Items bed/offhand/SFX follow-up — 2026-09-14

`TextureAtlas.create` по-прежнему собирает обычные block tiles по 32px с 4px extrusion. Дополнительный `entity/bed/white` выделен одним непрерывным `128×128` прямоугольником после строк обычных tiles в том же CanvasTexture. Это сохраняет точные UV через границы 32px и не добавляет второй material/render pass. `bedVisualParts` хранит face-level UV и четвертьобороты для двух тел 16×16×6 и четырёх ножек 3×3×3. `ChunkMesher.addBed` использует те же `addQuad`, vertex lighting и `bedPart`/`facing`; на внутреннем шве и скрытом верху ножек faces нет. Цветная/белая ткань, дерево торцов/рамы и ножек берутся из одного entity sheet. Placement/collision/drop и bed item icon не менялись. `/?qaBed=1` — dev-only сцена с настоящими atlas и mesher.

`FireworkVisuals` выбирает один насыщенный акцент при создании burst; из 88 частиц 18 получают его и 70 остаются белыми. Один общий `PointsMaterial` использует normal blending; cap 512 частиц/32 ракеты и 20 TPS `FireworkManager` не меняются.

`PlayerPresentationState.offhandItemId` — минимальное дополнительное authoritative поле существующего snapshot, вычисленное из `Inventory.offhand` в `GameplayPlayer.presentation()`. `RemotePlayerView` задаёт его каноническому `PlayerVisual`, который держит offhand Totem на `leftArm`; empty/new snapshot снимает модель. Classic/Slim repositioning использует текущие pivots. Mainhand отдельно на `rightArm`, включая выбранный Totem; first-person тоже показывает его, тогда как HUD-активация остаётся прежней.

`WorldInstance` после server-side death-protection шлёт владельцу `totem_activate` только для анимации и вызывает существующий `ServerGameplay.emitWorldSound('totem.activate', position)` ровно один раз. `worldSoundMaxDistance` ограничивает доставку 32 блоками; клиентский `world_sound` проходит через `AudioManager.playAt` с позиционным затуханием. Каталог содержит предоставленный `totem-sound.mp3`; Singleplayer использует свой локальный one-shot. Процедурный WAV и его generator entry удалены. FIFO команд, ack/replay, local aim, интерполяция и PvP authority не затронуты.

## Utility Items live QA fixes — 2026-09-14

`FireworkManager` проверяет каждый fixed-tick шаг через collision raycast существующего `VoxelWorld`; контакт переводит ракету в однократный `burst` до удаления на следующем тике. `FireworkVisuals` хранит две локальные позиции для render-alpha, а в Anarchy читает тот же `EntityInterpolationBuffer`, что и другие сущности. Бюджет: 32 ракеты, 512 частиц; burst состоит из 88 разноцветных частиц. Ни gameplay, ни урон не привязаны к FPS.

`RemotePlayerView` строит WH `EdgesGeometry` только по шести `player:*:base` meshes. При изменении Classic/Slim старые линии и геометрия удаляются, новые привязываются к текущему rig с сохранением marked state; неизменные `SKIN_PART_RENDER_RANK`, `SKIN_PART_DEPTH_BIAS` и skin materials по-прежнему отвечают за z-fighting. Для застрявшей стрелы сервер отправляет `impactVx/Y/Z` вместе с `state: embedded`: клиент создаёт точную сетевую скорость без `spawn`/spread и сохраняет `visualDirection` после обнуления скорости.

`bedVisualParts` задаёт геометрию двух соединённых половин, sheet/pillow UV и headboard; `ChunkMesher.addBed` поворачивает её по существующему `bedPart`/`facing`. Правила установки, коллизия 9/16 и single-drop не меняются. Cane выбирает максимум одну стойку в береговой chunk по реальному соседнему Water. Offhand остаётся единственным слотом `Inventory.offhand`, а UI лишь показывает его в HUD и инвентаре. Текущий звук Totem — `totem-sound.mp3`; прежний процедурный WAV удалён.

## Utility Items V1 — 2026-09-13

`ItemStack.metadata` remains the single per-item extension point. Firework flight is `{ firework: { flight: 1|2|3 } }`; a drafted Book is `{ book: { pages: string[], title?, author?, locked? } }`. Stage 3A stores a physical instance as optional `metadata.itemInstanceId` for the 20 collectible paintings and `god_sword` only. The server mints it with `crypto.randomUUID` at issuance. `cloneStack`, inventory save, trade, auction, and drops keep the same value. A placed painting also stores `paintingInstanceId` beside `paintingItemId` in `BlockRenderState`. Stage 3B derives a current location index from those fields at startup, world save, and a recheck before a new high-value transfer. It does not mint ids and does not keep a second ownership database. Stage 3C counts `diamond`, `gold_ingot`, `ruby_ingot`, `titanium_ingot`, `mithrite_ingot`, and `iron_ingot` from those same holders. `ResourceLedger` records sources and transformations in memory and writes `plugin-data/resource-accounting.json` at the same checkpoints. It does not own the stacks and does not assign resource UUIDs. Crafting outputs preserve metadata, inventory merging compares metadata, and ordinary inventory/container/drop/auction saves carry it unchanged. Book text is plain Unicode, bounded to 32 pages × 1024 chars and a 64-char title; the server validates the selected slot and sanitizes on `book_update` before changing inventory. A blank stack splits into one edited Book plus blank remainder. `GameUI` inserts text through element values.

`VoxelWorld.signs` holds four sanitized 32-char lines keyed by block coordinate; optional `signs` is persisted in world records and sent per chunk. `sign_update` revalidates reach, block identity and `playerInteract` (Claims/plugin cancellation) on the server, then sends `sign_data` to viewers with that chunk. `SignRenderer` refreshes CanvasTexture only on sign/version/visibility changes. Sign block mutation removes its text. Bed uses `bedPart` + `facing` state in the existing block-state network/save path. Placement validates both cells, support, player collision and both claim checks before one batch mutation. Breaking either half or losing support removes both; one detached drop event is emitted. `use-bed` теперь включает rest pose без `spawnPoint`, home или time mutation.

Sugar Cane uses a separate deterministic generation RNG namespace after old ore/tree decoration and a bounded growth pulse in `FarmingSystem`. The base requires wet grass/dirt/sand, upper segments require the lower segment, and height is capped at three. This adds no second world or farming scheduler.

`FireworkManager` is a bounded 20 TPS ephemeral entity store. The server validates/consumes one selected Rocket, uses its flight metadata, and snapshots a `firework` entity to nearby clients. A one-tick `burst` state drives `FireworkVisuals`; current rocket and particle caps are 32 and 512. No TNT/arrow explosion, damage or permanent entity save is involved.

`PlayerArrowManager` carries `ArrowKind` (`normal|fire|wh`) through the existing projectile physics, embedded state and pickup. Bow ammo priority is Fire Arrow → WH Arrow → normal Arrow, deterministic in Singleplayer and server release paths. WH uses the same captured release boundary, historical AABB, Claims/playerDamage and HurtResistance flow. Only an accepted player hit creates a 200-tick `WhMarks` entry for `(shooter,target)`. `WorldInstance` unicasts `wh_marks` to each viewer; no global player field or persisted mark exists. The remote renderer adds reusable edge geometry under the animated rig with depth testing disabled, independently of skin visibility, so the shooter sees an invisible marked target through blocks. Death, disconnect, Milk, Totem and expiry clear marks.

`SurvivalSystem.damage` invokes one pre-death hook after damage calculation and before setting `dead` or calling death observers. Only an offhand Totem is eligible; the selected mainhand and other inventory slots are ignored. Non-void lethal damage consumes one, clears old effects, leaves 1 HP, then grants Regeneration II 900 ticks, Fire Resistance I 800 ticks and Absorption II 100 ticks. Milk uses the same `clearEffects` API without clearing physical fire timers and returns an empty Bucket after the existing 32-tick food-use timeline. The server unicasts `totem_activate` to the saved player for HUD and emits one positional `world_sound`; `GameUI` reuses one animated HUD element.
## Pause heading off + Creative graphite tabs — 2026-09-17

`GameUI.showPause` still uses `.screen.pause-overlay` over the live canvas. The pause card no longer has a `.menu-heading`; only `.pause-actions` remain, with equal padding around the three existing graphite `.game-button`s. Settings/Controls from pause keep `overlayWorld`. Creative Catalog/Inventory stay `data-creative-tab` buttons; CSS faces use `--mc-btn-*` instead of light Minecraft gray. `.mc-creative-catalog` keeps `overflow-y: auto` and 9×`--mc-slot` columns, hides the native scrollbar (`scrollbar-width: none` / webkit `display: none`), and does not reserve a right track (`MC_CREATIVE_SCROLL_GUTTER = 0`, `width: 100%`).

## Pause overlay + larger HUD/chat/pause buttons — 2026-09-17

In-game Pause (`GameUI.showPause`) is a `.screen.pause-overlay` over the live WebGL canvas. It no longer uses `menu-screen` / `submenu-screen`, so it does not paint `frontier-menu-background.png`. Settings/Controls opened from pause pass `overlayWorld` and keep the same overlay. Simulation still goes `PAUSED` via `openingPauseMenuPausesSimulation()`; `resumeFromPause` → `enterPlaying`. Chat side/tab faces are height×2 with native `aspect-ratio` + `contain`; HUD corner sprites are 76 logical px squares.

## Menu coin asset + chat PNG sprites — 2026-09-17

Main Menu coin is the attached disc at `public/ui/menu/icon_coin.png`, shown in `.mc-menu-coin-wrap` with `object-fit: contain` (balance copy unchanged). Open-chat tabs and side controls are PNG faces from `public/ui/chat/` via `chatChromeStyle()`; IDs, channels, and `handleChat` are unchanged. Inactive tabs are dimmed; `.active` is full brightness.

## Trade coins / chat chrome / homes 3 — 2026-09-17

`buildTradeMessage` still reads `session.offers[playerId]` and `session.offers[partnerId]` on the server. The snapshot now includes partner `partnerMoney` / `partnerMoneyText` from that offer (never from the client). `set_money` is unchanged: integer, ≥0, ≤ live `EconomyService` balance, and `mutateOffer` still clears Ready. Trade GUI renders a self input plus a read-only partner caption `Монет: N`.

Ordinary home cap is `HOME_MAX_DEFAULT` in `shared/homes.ts` (3). The home plugin `loadConfig`, `maxHomesFor`, `WorldInstance.maxHomesFor`, and the homes GUI fallback all read that constant (VIP/premium stay `HOME_MAX_VIP` / `HOME_MAX_PREMIUM`). Open `#chat-log` stays `background: transparent`; `.chat-line` chips keep their fill. Chat tabs and side controls are PNG faces from `public/ui/chat/` wired by `chatChromeStyle()` (`background-size: contain`, native `aspect-ratio`). Inactive tabs use `filter: brightness(0.72)`; `.active` is unfiltered. Main Menu coin is `public/ui/menu/icon_coin.png` inside `.mc-menu-coin-wrap` with `object-fit: contain`.

## Unified in-game UI chrome — 2026-09-16

All `.mc-stage` overlays share `overlayStageStyle()` (scale + close/back sprite URLs from `public/ui/menu/`). Panel/button/input/list tokens live in `src/uiTokens.css` (`--mc-text`, `--mc-btn-face`, `--mc-online`, …) and `src/style.css`. `closeButtonHtml()` is unchanged; sprites are CSS faces. Friends/Trade HTML is still `gameMenuGui` + `menu_action`. Trade lobby nearby list is a snapshot field `tradeNearby` (3D radius = `NEARBY_CHAT_RADIUS` / 20); `trade_request` by name is unchanged.

## Main Menu visual chrome — 2026-09-16

In-game social menu stays on `ServerMenuMessage` / `menu_action` / `gameMenuGui`. The visual pass adds `balance` + `balanceLabel` to the existing snapshot (`WorldInstance.buildMenuMessage` reads `EconomyService.getBalance`). Client chrome is `.mc-menu-stage` + `.mc-menu-panel` with a content-sized dark panel, 4+4 `.mc-menu-tile` grid (Spawn/Homes/Friends/Clans + Claims/Trade/Auction/Рейтинг), and PNG faces from `public/ui/menu/` including `icon_rating.png`. Nested `rating` screen uses `buildRankingSnapshot` (players/clans × money/kills, top 50, 10/page). Close HTML is still `closeButtonHtml()`; menu-stage CSS swaps the face to the close/back sprites. HUD `#hud-corner` uses the same sheet. Auction House and Clan overlays are unchanged systems.

## Chat limits, PvP timer and teleport safety — 2026-11-01

`PlayerRules` on `WorldInstance` stores per-player server timestamps: `chatUntil`, `teleportUntil`, `pvpDeadline`, `protectionUntil`. Nothing in that object is a zone or world flag.

`handleChat` checks the 3-second window only after the line is a non-empty player message with recipients. A rejection is one `style: 'notice'` line to the sender. The accepted text is passed through `censorChatText` and only that string is delivered. Commands return before this path. Clan announcements censor the player-written body before the existing `[ОБЪЯВЛЕНИЕ…]` wrapper. `handleDirectMessage` uses the same cooldown and `censorChatText` before the line is stored. A rejected direct message returns the Russian cooldown text to the sender and does not start the cooldown.

`TeleportService` asks `TeleportRuleGate` immediately before a governed move (`spawn`, `home`, `rtp`, `portal`, `tpa`, `friends`). The shared 5-second cooldown and the 20-second safety window are committed only after `teleport()` returns true. Spawn commits the cooldown and does not read or write the safety deadline. A second call that re-enters `now()` for the same player is rejected before the first commit. PvP is checked first and returns `Нельзя телепортироваться во время PvP.`

`ServerGameplay.hurtPlayerResult` asks `blocksPlayerStrike(attacker, victim)` before damage. Only a melee or projectile hit that `survival.damage` accepts calls `notePlayerStrike`, which sets both players' deadlines to `now + 10s` and sends `pvp_timer` to each of them. Welcome also carries `pvpUntil` for that player. The client converts it with `serverNow` and only replaces the text of `#pvp-badge`.

## Chat channels — 2026-09-12

Player chat stays on the existing `ClientChatMessage` / `ServerChatMessage` / `ChatLog` / `GameUI` `#chat` path. The client sends only intent `{ type: 'chat', text, channel?: 'global'|'nearby'|'clan' }`. Parse strips forged `from` / `playerId` / recipients / coords / `clanId`. Sender is the authenticated player. `MAX_CHAT_LENGTH` is **128**; over-length is rejected (not sliced).

Routing is `WorldInstance.handleChat`:

- **global** — every connected player.
- **nearby** — inclusive 3D radius `NEARBY_CHAT_RADIUS = 20` from `sender.controller.position` (`dx²+dy²+dz² <= 400`). The sender always receives the line. No error if nobody else is in range.
- **clan** — `this.clan.playerClan(sender.id)` at send time. Same-clan connected members only. No clan → error chat `Вы не состоите в клане.` There is no chat-owned membership map.

Each recipient gets one network event (`messageId`). The General tab shows every received player line plus system/command/error/death. Nearby and Clan tabs filter by `channel`. Markers: none for global, yellow `::before` for nearby, purple for clan. Format is `player: text` (no `<>`). History is client-side from connection, about 40 lines per tab (`CHAT_TAB_HISTORY_LIMIT`), store cap still `MAX_CHAT_MESSAGES = 200`. Display can be toggled without dropping the log or blocking send.

`#chat` is **top-left** (`top: 0` / `left: 0` + `bottom: auto`). Open chat stretches **full HUD width** (`right: 0`, `width: auto`, no `--chat-open-width` cap); closed stays `width: fit-content` so it is not a full-screen empty frame. Open log height is `--chat-open-log-height` (same value for `height`/`min-height`/`max-height`). Message area background is **transparent**; line chips keep their own fill. Native scrollbar is hidden (`scrollbar-width: none`); wheel and `touch-action: pan-y` still scroll. Side column sits on the right edge with authored PNG faces: Enter / close (X+E) / Chat ON|OFF. Channel tabs Общий / Рядом / Клан are the same sprite sheet. Visible labels stay in `.chat-sr` for a11y; hotkeys T / Enter / TAB / X are unchanged.

**T** / **`/`** still open chat and release pointer lock. Enter keeps the overlay open. Tab and the X button call the existing `onChatCancel` close path.

## Player layer depth policy integrated with current main — 2026-09-10

`origin/main@4de89948` was merged into `codex/fix-player-layer-zfighting@f1ed162f` as merge commit `72bf906`. The resulting `PlayerVisual` composes main's death-pose/appearance/nameplate consumers with the feature's material split and deterministic ordering. Runtime ownership stays unchanged: `MinecraftSkinRegistry.acquire()` returns the resolved descriptor metadata, and `PlayerVisual` uses that handle's `outerLayerAlpha` rather than consulting only the built-in map.

The render namespaces remain queue-local: skin base `0..5`, skin outer `10..15`, armor base `20..22`, leather overlay `30..32`. Base and binary outer are opaque cutouts; only descriptor-marked outer layers enter Three.js's transparent queue. Armor depth writes remain authoritative across the opaque/transparent queue boundary. Geometry, UVs, inflate, pivots, animation, first-person and armor production paths were not changed by the integration.

## Deterministic player skin depth policy — 2026-09-09

`PlayerVisual` owns separate skin base and outer materials while all of them reference the single texture handle acquired from `MinecraftSkinRegistry`. Base is always an opaque cutout (`alphaTest=0.01`, `transparent=false`, `depthTest=true`, `depthWrite=true`). `SkinTextureHandle.outerLayerAlpha` comes from the descriptor actually resolved by that registry, so built-in and runtime-registered skins use the same policy without consulting a global built-in map. Blending is enabled only when that acquired descriptor says `translucent`; all other outer layers remain opaque cutouts. Appearance changes update maps/transparency on the existing materials and release the previous handle; model changes rebuild meshes against the same material objects.

Skin render rank is unique: body `0`, head `1`, right leg `2`, left leg `3`, right arm `4`, left arm `5`. Base `renderOrder` is therefore `0..5`, outer is `10..15`; no two outer meshes can fall back to camera-space Z as a sorting tie-breaker. Depth bias is a separate small seam policy: body/head `0`, right arm/leg `1`, left arm/leg `2`; outer materials use no polygon offset at bias 0, then factor/units `-1/-1` and `-2/-2`. Skin base has no polygon offset.

Three.js keeps opaque and transparent render lists separate. Opaque skin, binary outer, armor base `20/21/22` and leather overlay `30/31/32` are drawn in the opaque queue. A translucent outer is drawn later in the transparent queue regardless of its lower numeric `renderOrder`; armor remains authoritative where it covers the shell because armor already wrote depth and translucent outer keeps `depthTest=true`. The numeric ranges are deterministic namespaces, not a global cross-queue draw guarantee. This is a render/depth policy only: 64×64 UV semantics, Classic/Slim dimensions, pivots, positions, scale, hat inflate 0.5 px and other outer inflate 0.25 px are unchanged.

`scripts/validate-player-skin-alpha.mjs` decodes the shipped RGBA/indexed PNG formats and scans exact Classic/Slim base and outer cuboid UV islands. `npm run assets:validate-player-skins` fails if actual outer intermediate alpha disagrees with descriptor metadata. The first-person arm intentionally remains a separate `FirstPersonRenderer` material/geometry path and receives no armor; menu and selector previews inherit the world policy because `PlayerAppearancePreview` constructs the canonical `PlayerVisual`.

## Bow PvP timeline integrated with current main — 2026-09-10

`origin/main@27778cf3` merged into `codex/bow-pvp-timeline-v2@fef66776` without rewriting either history. The integrated networking rule remains **client owns intent, server owns result**: render-frame release captures yaw/pitch and the already-rendered remote timeline, while the server owns draw state, exact command boundary, post-physics eye, projectile simulation and damage.

The merge composes both lines. `RemotePlayerView` retains `lastRenderedPose/lastRenderTick` for PvP timeline selection alongside main's appearance, nameplate, invisibility and dead-edge animation state. `ServerGameplay` retains `combatPoseHistory`, bow release boundaries and historical arrow AABB resolution alongside main's death-loot state and spatial `world_sound`. Successful sequenced bow spawn emits the same authoritative `bow.shoot` world event as main's direct release path.

Sequencing remains split by purpose: `actionSeq` deduplicates actions; `commandSeq` identifies the authoritative input boundary; `online.inputSeq` is not advanced from render frames; `lastSentInputSeq/lastSentUse` describe actual wire state; `appliedCommandSeq` identifies the server boundary already simulated. A release after sent `N/use=true` references `N+1`; after sent `N/use=false` it references `N`. The normal 20 TPS input stream supplies future boundaries.

## Bow release wire boundary correction — 2026-09-09

`online.inputSeq` — sequence последнего сформированного fixed input, а не обещание, что он содержит release edge. Клиент отдельно хранит последний действительно переданный packet: `lastSentInputSeq` и `lastSentUse`. После каждого успешного `AnarchyClient.send(input)` эти поля обновляются и больше нигде не выводятся из render-global `this.input.using`.

На render-frame mouse release чистый `resolveBowReleaseCommandSeq` выбирает точную wire boundary. Если current seq уже реально отправлен с `use=false`, action ссылается на него (`current-use-false`). Если последний packet всё ещё `use=true` или current seq ещё не был отправлен, action сразу уходит с future `commandSeq = currentInputSeq + 1` (`next-after-use-true`). `online.inputSeq` при этом не меняется, synthetic input не создаётся, captured aim/render timeline не откладываются.

Server architecture не менялась: future sequenced action попадает в `pendingBowReleases`; следующий fixed `use=false` input фиксирует pre-release draw state, exact post-physics command pose получает `bowRelease`, и pending action разрешается существующим authoritative spawn path. Limits остаются `MAX_PENDING_BOW_TICKS = 8`, `MAX_PVP_REWIND_TICKS = 5`, `COMBAT_HISTORY_TICKS = 20`.

## Bow PvP release and projectile timeline — 2026-09-09

Bow следует тому же ownership rule: **client owns intent, server owns result**. На render-frame release клиент фиксирует live yaw/pitch и optional presentation timeline из уже отрисованных `RemotePlayerView`: direct crosshair remote имеет приоритет, иначе используется median активных `lastRenderTick`. Повторного `buffer.sample()` и `targetId` нет, поэтому lead shots остаются возможны. Клиент не сообщает AABB, origin, charge, damage или hit.

При получении `bow_release` сервер создаёт bounded `PendingBowRelease` и один раз проверяет explicit timeline относительно `receivedServerTick`: future запрещён, allowed rewind остаётся `MAX_PVP_REWIND_TICKS = 5`. Exact `commandSeq` разрешается из `combatPoseHistory`; command wait ограничен `MAX_PENDING_BOW_TICKS = 8`. Release input сохраняет server-owned pre-release draw state до очистки `use=false`; отпускание между input ticks безопасно использует draw state receipt и только текущую exact applied boundary. Origin — exact post-physics boundary eye + прежний muzzle `0.35`, direction — captured yaw/pitch, slot/Bow/charge/ammo — server authoritative.

У compensated arrow есть optional `playerTimelineTick`. После deferred spawn только эта стрела проходит `pendingTicks` через тот же `PlayerArrowManager` step kernel, который обслуживает normal tick: whole-segment block/mob/minecart/player collision, cobweb, water, gravity, drag, embedding, lifetime и owner exclusion не дублируются. На каждом flight step timeline увеличивается на один; player AABB разрешается callback'ом из authoritative `combatPoseHistory`, включая fractional interpolation. Voxel world остаётся current. После player collision прежний `projectileHit -> playerDamage -> Claims/plugins -> armor/blocking/HurtResistance/knockback/fire/death` pipeline получает исходный `attackerId`.

History storage теперь 20 samples, но это не расширяет client authority: max rewind 5, pending max 8, queue cap 32. Без `renderTick` стрелы продолжают использовать current player AABB. `action_result.bow`/F3 показывают receive/boundary/pending/rewind/catch-up/draw/charge/origin/spawn/reject данные и не участвуют в gameplay.

## Melee PvP receive-time rewind ownership — 2026-09-09

Target timeline validation и attacker command resolution — разные часы. При получении sequenced melee packet `WorldInstance` создаёт server-owned `PendingMeleeAttack`, фиксирует `receivedServerTick` и сразу вызывает `rewindCombatPose` относительно этого tick. Если `targetRenderTick` future, старше `MAX_PVP_REWIND_TICKS = 5`, не имеет authoritative history sample или target уже невалиден, attack отклоняется на receive path. В envelope сохраняется только серверный `RewoundCombatPose` с cloned/interpolated AABB; клиент не передаёт hitbox, distance или damage.

Если exact attacker `commandSeq` ещё находится в FIFO, envelope ждёт boundary. При dequeue сервер берёт exact `CombatPoseSample` атакующего и сохранённую receive-time target pose; target rewind повторно относительно текущего `WorldInstance.tickNumber` не выполняется. Перед raycast сервер всё равно проверяет актуальные attacker validity и target existence/connection/death/survival, затем использует прежние server-authoritative ray/AABB, reach 3, current-world voxel LOS, claims/plugins, hurt resistance, armor, knockback и durability.

Два лимита независимы: очередь по-прежнему ограничена 32 actions, `MAX_PENDING_MELEE_TICKS = 8` ограничивает время ожидания command boundary, а `MAX_PVP_REWIND_TICKS = 5` измеряется только один раз относительно receive tick. Expired envelope возвращает `pending_timeout`; уже validated rewind от ожидания не становится `stale`. `action_result.combat` и F3 включают `receivedServerTick` и фактические `pendingTicks` для разделения receive-time stale от FIFO timeout.

## Sequenced melee PvP timeline authority — 2026-09-08

Онлайн-melee следует правилу **client owns intent, server owns result**. На нажатии LMB клиент снимает live camera yaw/pitch, текущие `commandSeq`/hotbar slot и, только если ближайшим объектом под прицелом был уже отрисованный remote player, его `targetId` и точный `RemotePlayerView.lastRenderTick`. Сообщение всегда идёт через общий sequenced `action(kind=attack)`; клиент не сообщает damage, distance или результат попадания.

Сервер хранит для каждого игрока bounded `combatPoseHistory` из 20 полных simulation-tick состояний. Запись делается после `ServerGameplay.tick` и riding update и помечает точную границу применённой queued-команды. Attack разрешается только по такой exact command-boundary; пришедший раньше команды intent остаётся в bounded очереди (до 32) и исполняется после применения команды. Sticky/current pose не подставляется вместо отсутствующей boundary.

PvP target rewind ограничен `MAX_PVP_REWIND_TICKS = 5` (250 ms при 20 TPS). Для fractional render tick AABB интерполируется между двумя authoritative samples; future, слишком старый или отсутствующий sample даёт безопасный `stale` miss. Attacker eye/look берутся из authoritative command pose с допустимым client live-look intent, target hitbox — только из server history. Сервер заново проверяет ray/AABB, reach 3 блока, текущую voxel line-of-sight, death, blocking, claims/plugins, armor, hurt resistance, critical, knockback и durability. Hitbox inflation и доверия client-reported distance нет.

Если клиент указал player target, промах по его rewound AABB не переходит на другого игрока. Intent без player hint сохраняет прежние server-owned air swing, mob и minecart interactions, но не выбирает игрока по receipt-time pose. Legacy unsequenced `attack` оставлен как совместимый безопасный current-state fallback; production client его больше не отправляет. `action_result.combat` содержит только bounded diagnostics (`hit/miss/immune/blocked/occluded/out_of_reach/stale/pending_timeout`, receive/pending ticks, rewind и server distance) для F3/тестов.

## Hologram background, fixed orientation, timer — 2026-09-09

Same plugin + `HologramNetwork` + `HologramRenderer` path as the in-game editor. Records gained `kind`, `timerDuration`, `timerStartedAt`, `backgroundEnabled`, `backgroundWidth`, `backgroundHeight`, `billboard`, `yaw`. Legacy JSON: `kind=normal`, background on, size equal to the old text sprite, `billboard=true`, `yaw=0`.

`HologramRenderer` draws a `THREE.Group` with a black background **plane** and a text **plane** (canvas without baked fill). Canvas/texture helpers live in `src/rendering/hologramTextCanvas.ts` (`createHologramTextCanvas`, `ensureHologramTextCanvasResolution`, `configureHologramTextTexture`, `loadHologramCanvasFonts`). The text canvas logical size is 512×256; physical pixels are × `clamp(round(devicePixelRatio × 2), 2, 4)` via `setTransform`, so close-up glyphs stay sharp while world-space `text.scale` is unchanged. Texture uses linear magnification and mipmapped minification (not nearest). Billboard copies `camera.quaternion` each frame. Fixed sets quaternion from stored yaw only — not a Sprite, not `lookAt`. Hit AABB uses `hologramWorldSize` (max of text sprite and background when enabled).

Timer remaining is `duration - (floor((now - startedAt)/1000) % (duration+1))` so `00:00` shows for one second, then the cycle restarts. `now` is `Date.now() + offset` from `welcome.serverNow` / `pong.serverNow`. Snapshots carry `timerStartedAt`; the server does not broadcast countdown numbers. `/holograms reset <name>` (also `/hologram reset`) sets `timerStartedAt` to server now, persists, and broadcasts `holograms`. Permission is still `holograms.create` / OP. Client `hologram_update` may send the new editor fields but never `timerStartedAt` or `yaw`.

## Hologram in-game editor — 2026-09-09

Holograms stay on the existing plugin + `HologramNetwork` + `HologramRenderer` path. There is no per-hologram owner field; edit permission is the existing `holograms.create` node (moderator/admin/`holograms.*`) or OP.

Online RMB: `HologramRenderer.raycast` / `pickHologramRayHit` AABB vs the live look ray. If that hit is at least as close as the block under the crosshair, the client sends `{ type: 'hologram_interact', name }` and does **not** send bow/block `interact`. The server re-checks reach (`PLAYER_NET_REACH` to the AABB) and permission, then unicasts `{ type: 'hologram_editor', hologram }`. Buyer-owned names `buyer-<id>` are an exception: RMB opens the buyer GUI instead of the hologram editor. Admins open the **same** editor from the buyer admin button `edit_hologram`. Save is `{ type: 'hologram_update', name, lines, font, size, style }` plus optional `kind` / `timerDuration` / `background*` / `billboard` — position/owner/id/range/`timerStartedAt`/`yaw` are ignored. For buyer records the server requires `buyer.edit` / `buyer.*` / OP and that the hologram belongs to that buyer — `holograms.create` is not enough. Switching billboard → fixed stores yaw from the editor player's look; `/buyer move` updates hologram position only. `HologramNetwork.updateAppearance` mutates the in-memory records, broadcasts `holograms`, and persists through the plugin `saveData` callback to `plugin-data/holograms/holograms.json`.

Appearance defaults for old JSON: `font=sans`, `style=bold`, `size=1` (historical `bold 36px sans-serif`). Canvas fonts: Inter (`ui`, `--font-ui`), Press Start 2P (`display`, `--font-display`), generic `sans-serif` (`sans`). Inter bold is a real 700 face; italic is canvas synthesis because the bundled Inter/Press Start files are `font-style: normal` only.

## Spatial `world_sound` vs local catalog profiles — 2026-09-09

`bow.shoot` and `item.pickup` stay `positional: false` in the catalog because Singleplayer plays them with `playLocal` (first-person one-shots). Online `world_sound` is a different path: the server emits a world position. Playing those packets with the catalog flag skipped distance, and `WorldInstance.broadcast` delivered every shot/pickup to every client. The client now forces `worldSoundPlayOptions({ positional: true })`; the server sends the packet only to listeners inside `worldSoundMaxDistance(event)`. Death loot scatter uses `DEATH_DROP_SCATTER_MULTIPLIER = 3` only inside `scatterDeathDrop`.

## Online death, fire overlay, world sounds, recipe ghosts — 2026-09-08

Anarchy no longer auto-respawns in the death tick. `ServerGameplay.respawnIfDead` drops loot once (`deathLootDropped`), freezes the corpse, and keeps `survival.dead`. The client death screen sends `{ type: 'respawn' }`; `respawnPlayer` is the only revive path and rejects a living player. `PlayerSnapshot.dead` / `RemotePlayerInfo.dead` are therefore visible long enough for the existing humanoid death pose (`HUMANOID_DEATH_ANIMATION_SECONDS = 0.7`, `rotation.z = progress * π/2`, scale `1 - 0.25 * progress`) on canonical `PlayerVisual`. `RemotePlayerView` starts that clock on the dead edge only.

Local fire overlay is still `FirstPersonRenderer` + `SharedFireTexture`. Online does not tick `SurvivalSystem` fire locally; `syncNetworkFire` ORs authoritative `health.fire` / `player_state.onFire` into `isOnFire`.

World SFX share the SP catalog. The server emits `{ type: 'world_sound', sounds: [{ event, x, y, z }] }` (no audio bytes). The client plays through `AudioManager.playAt`. Local Online footsteps and eat/drink cadence stay client-side, matching SP presentation.

Recipe Book Online still sends `inventory_action recipe` so a previous grid returns to inventory, but the client always installs `ghostFromRecipe` so missing ingredients render red. Server `applyRecipe` / result click remain the craft authority.

## Deterministic armor cutout depth policy — 2026-09-08

Armor remains a child presentation of the canonical `PlayerVisual` rig. Its textures are alpha-tested cutouts, not blended transparent objects: base and leather overlay use `transparent=false`, `alphaTest=0.1`, `depthTest=true` and `depthWrite=true`. This keeps the meshes in Three.js's opaque queue and removes camera-distance transparent sorting from the result.

Intentional cuboid overlaps use one material-independent priority table: body/head `0`, right arm/leg `1`, left arm/leg `2`. Base mesh `renderOrder` is `20 + priority`; leather overlay is `30 + priority`, after its corresponding armor base within the opaque queue. These values occupy a numeric namespace above skin values but do not place armor after a translucent outer from the separate transparent queue. Dynamic QA showed that opaque ordering alone still left a coplanar hatch at oblique crouch angles, so entity-owned per-priority material clones also apply a bounded polygon bias: disabled/zero for priority 0, then factor+units `-1/-1` and `-2/-2`. This is a depth tie-breaker only; geometry dimensions, positions, scale, UVs, texture atlases, pivots and inner/outer inflate remain unchanged.

## Ruby / Titanium equipment progression — 2026-09-08

Ruby и Titanium расширяют существующие item/block/crafting/mining systems, а не создают параллельную equipment систему. `ItemTier` и armor material имеют два новых значения; data-driven item registry создаёт обычные tools, weapons и armor с цепочкой `diamond -> ruby -> titanium`. Ruby — crafted resource sink. Titanium — редкий exploration/final tier.

Ruby gear использует существующие shaped material loops. Titanium намеренно не входит в эти loops: девять shapeless upgrade recipes принимают только соответствующий Ruby item и один Titanium Ingot. Furnace использует обычный `SmeltingRecipe` `titanium_ore -> titanium_ingot`, 200 ticks. Creative catalog продолжает строиться из `obtainableItems()`.

`TOOL_TIER_RANK` в `src/blocks/mining.ts` — единственная числовая шкала harvest requirements: hand 0, wood 1, stone 2, iron 3, gold 1, diamond 4, ruby 5, titanium 6. `BlockId.TitaniumOre = 161` требует Ruby pickaxe rank; серверный и локальный drop paths используют тот же `canHarvestBlock`.

Titanium Ore — последний `ORE_RULES` entry (Y 4–12, one attempt, size 3, 0.75 per chunk). `spawnChance` вызывает RNG только когда поле присутствует, поэтому старые rules сохраняют прежнюю RNG sequence и старые ore positions. Генератор не сканирует и не изменяет уже загруженные chunks. Текущая persistence model хранит seed и modification deltas, но не полный manifest неизменённых посещённых chunks; поэтому строгая pre-update visited-chunk идентичность после process restart без изменения save schema технически недоказуема и зафиксирована как известное ограничение, а не скрытая migration.

Armor rendering остаётся в `PlayerVisual -> PlayerArmorVisual`: Ruby/Titanium выбирают свои layer 1/2 через тот же slot resolver, shell geometry, body pivots и shared caches. Сеть передаёт только authoritative item IDs в существующем `snapshot.equipment`; material не принимается от клиента и protocol shape не меняется. Invisibility скрывает skin/body, но оставляет armor/held item; first person не создаёт armor meshes.

Canonical armor totals: Diamond 17, Ruby 18, Titanium 20. `SurvivalSystem` продолжает применять fixed `(25 - armorPoints) / 25`, поэтому reductions равны 68%, 72% и 80%; `MAX_ARMOR_POINTS` остаётся 20, toughness/penetration не вводились.

## Ruby / Titanium generated asset pipeline — 2026-09-08

`scripts/generate-tier-assets.py` is the single reproducible owner of the 25 Ruby/Titanium PNG outputs. It reads existing RGBA templates, selects material pixels, normalizes source luminance across 4–6 fixed palette levels and writes RGBA PNGs without blur, anti-aliasing or item/block resampling. `--check` regenerates expected pixels in memory and fails on a missing/stale output, size or alpha change, color outside the declared palette, changed wooden handle, or changed ore matrix.

Armor follows the renderer's existing path instead of creating a second asset route: `assets/minecraft/textures/models/armor/{ruby,titanium}_layer_{1,2}.png`. Ruby keeps Diamond UV/silhouette/alpha. Titanium keeps Netherite UV/silhouette/alpha; the supplied Netherite images are exact 5× replications and are reduced from 640×320 to the expected 128×64 with nearest-neighbor before remap.

Item sprites are written to `public/textures/item`, and `titanium_ore.png` to `public/textures/block`, matching the current runtime conventions. Iron tools are the source because their wooden pixels exactly share the four opaque RGB values in `stick.png`; only non-handle opaque pixels enter the material remap. Diamond item armor silhouettes supply the eight independent Ruby/Titanium inventory icons; model layer atlases are never reused as item icons. Emerald Ore is the ore template: its grayscale pixels are the stone matrix, while pixels with RGB channel spread ≥12 are the inclusion mask.

## Vanilla-style player armor presentation — 2026-09-07

`PlayerArmorVisual` is a presentation child of the canonical `PlayerVisual`; it is not a second rig. Its head, torso, arm and leg shell meshes attach directly to the existing articulated pivots, so `PlayerVisualAnimator` remains the sole owner of idle/walk/sprint/sneak/jump/attack/mining/bow/eat/block motion. Base model dimensions and legacy 64×32 cuboid UV islands are reused with vanilla armor deformation: outer `layer_1` shells inflate by 1 model pixel, inner leggings `layer_2` by 0.5 pixel. Helmet uses head, chestplate uses torso+arms, leggings use waist+legs, and boots use legs. Slim skins retain their 3 px body arms and shoulder pivot while armor sleeves intentionally keep vanilla 4 px shell width.

`PlayerArmorGeometryCache` shares immutable cuboid geometry by part/layer; `PlayerArmorMaterialCache` shares one loaded texture/template per material/layer/pass and creates only per-player entity-light material clones. Textures are sRGB, nearest-filtered, clamp-to-edge, mipmaps off and alpha-tested with depth write. Slot signatures make unchanged render frames a no-op: equip/unequip swaps visibility/material references on meshes built once per view, never rebuilding geometry per tick or snapshot. Leather is a tinted base pass plus white overlay; chainmail holes use the same alpha-cutout path. Missing assets log a deterministic error and do not silently substitute iron.

Local armor is derived from the canonical `Inventory.armor` exact item IDs every render and applied only to the local third-person `PlayerVisual`. `FirstPersonRenderer` has no equipment input and creates no helmet, chestplate sleeve, torso, leggings or boots around the camera, matching vanilla first-person semantics. `PlayerVisual` invisibility hides skin base and enabled outer layers only; armor shells and the held-item child keep their equipment-driven visibility. Remote players inherit the same rule because `RemotePlayerView` renders through the same `PlayerVisual`.

Online authority remains server-side. The Node-safe optional `PlayerEquipmentState { head, chest, legs, feet }` is included in `RemotePlayerInfo` and `PlayerSnapshot`; `WorldInstance` derives it from each server `Inventory`, never from a client equipment claim. `RemotePlayerView.reset/applySnapshot` updates the already existing `PlayerVisual`, and dead/reset views force empty equipment. Optional fields preserve empty fallback compatibility for older fixtures without a protocol version bump or second packet stream. This changes presentation only: armor points, damage reduction, durability, inventory sync and fixed 20 TPS gameplay paths are untouched.

The current gameplay registry contains leather/gold/iron/diamond/ruby/titanium armor. Chainmail texture routing is accepted for exact conventional item IDs by the isolated presentation resolver and QA harness so transparent assets are correct when/if supplied; chainmail is not exposed in Creative, recipes, saves or combat.

## PR #64 onto current main — 2026-09-07

Eat/drink animation is PR #65's `FirstPersonRenderer.applyEatPose` plus `localFoodUse` / captured slot / `foodUseProgress`. There is no `heldItemEatPose.ts`.

Crouch is waist-pivot rotation only:

```text
root → bodyYawRoot
  upperBody   ← sneak bodyPitch around y = 12px; position stays (0, pivotY, 0)
    body, head, rightArm, leftArm
      rightArm → heldItem
  rightLeg, leftLeg
```

`bodyYOffset` / `bodyZOffset` are 0 while sneaking. Player model hurt flash uses `applyMobHurtTint` with `playerHurtFlashIntensity` (peak 1.0, 220 ms). HUD `#hurt-flash` stays `hurtFlashAlpha` peak 0.28. Air swing: discrete `{ type: 'attack' }` → server `presentSwing()` including misses. Claim wires: 1.5 CSS px through `Line2`/`LineMaterial`, `depthTest`/`depthWrite`. The legacy inflated armor overlay from PR #64 remains dropped: `presentation.armor` ids stay on the wire for compatibility but are neither authoritative nor rendered. The separate production `PlayerArmorVisual` described above renders only server-owned `equipment` state.

## Gameplay / Online regression invariants — 2026-09-07

### Use movement

`src/gameplay/useMovement.ts` is the single Node-safe transform for active bow/sword movement: horizontal intent is multiplied by `0.2`; sprint and fly-sprint are disabled. SP, local Online prediction and `WorldInstance.tickConnectedPlayers` call the same function. The Online packet deliberately carries the raw pre-transform movement intent; prediction and server each apply the transform once. This preserves FIFO/ACK/replay semantics and prevents a `0.2 × 0.2` double slowdown.

### Captured Online consumable use

`interact` / `player_action(block_use)` already carry `commandSeq` and `selectedSlot`. For a render-edge action, `commandSeq=N` is an **action boundary**: it is the last input already sent and can still contain the pre-use `use=false` / old slot state. A food/potion session therefore ignores state at `<= N`; the first strictly newer command must contain `use=true` and the captured slot or the session is cancelled. If the boundary command itself already contains matching `use=true + slot` (the alternate frame ordering), it is explicitly marked as confirmed and may advance at N.

`WorldInstance.resolveActionSlot` still requires a real command/history boundary. A captured slot differing from command N is accepted only when N is the newest received `lastInputSeq`, which is the legitimate between-ticks slot switch. Older mismatches and indices outside `0..HOTBAR_SIZE-1` are rejected. `ServerGameplay.useHeld` always reads the stack from the server `Inventory`; no client item id is accepted. Block target pose/ID/face/reach validation is unchanged.

`ServerGameplay.useHeld` records `useStartCommandSeq`, `useSelectedSlot`, `useItemId` and whether the boundary command itself confirmed food use. A current release, selected-slot change, item replacement, death or reconnect clears it. Completion consumes exactly one item from the captured slot, applies `SurvivalSystem` effects, marks inventory dirty, and inserts a returned bottle through the authoritative inventory (or spawns the overflow as a world drop).

The client keeps only an immediate `localFoodUse` presentation token for the first-person/remote-visible eating progress. It never consumes or applies effects. Snapshot N describes the pre-use boundary and cannot clear that token; only an authoritative zero-progress snapshot with `inputSeq > N` can. Rejects, release, slot/item mismatch, inventory sync and respawn still clear it.

### Claims damage routing

Claims first applies `player-damage` at the victim. If `attackerId` resolves to a live server player, `pvp` must allow combat at both victim and attacker positions; no claim means no added restriction. Melee, Arrow and FireArrow share that path. Missing or unknown attacker ids are not trusted as PvP: melee/arrow/projectile causes continue through victim-side `mob-damage`; environmental causes remain unaffected.

### Player physics and Online TNT presentation

Cobweb contact suppresses ordinary grounded jump and damps vertical velocity before physics. Fall completion is based on final authoritative ground support, not only a downward collision edge, so head bumps followed by supported ticks cannot leave stale `fallDistance`; actual accumulated falls still damage on landing.

Online primed TNT is created/updated/removed only by server entity snapshots. Render interpolation invokes the existing `EntityHost.pulsePrimedTnt` from the authoritative fuse and applies interpolated position/light. This is presentation only: no client fuse decrement, detonation, block mutation or second TNT simulation exists.

## Online player-arrow damage attribution and pickup identity — 2026-09-07

Player arrows stay inside the existing fixed-20-TPS authoritative path. `releaseBowWithAim` captures aim, consumes ammo and spawns one `PlayerArrow` with `ownerId=shooter.id`; `PlayerArrowManager.tick` performs swept AABB/block ordering and excludes that owner. On a player hit, the existing callback now also carries `ownerId` into `ServerGameplay.hurtPlayer(..., { attackerId })`. Both cancellable `playerDamage` and observation-only `playerDamaged` therefore expose the same shooter id. Claims continues its existing classification: present player `attackerId` → `pvp`; absent attacker on mob melee/arrow/projectile → `mob-damage`. No client hit report, direct health decrement, second damage system, or protocol field was added.

```text
bow intent → server PlayerArrow(ownerId)
  → swept authoritative player hit
  → hurtPlayer(attackerId=ownerId)
  → playerDamage (Claims may cancel)
  → SurvivalSystem.damage
  → playerDamaged (same attackerId)
  → health sync
```

Embedded player-arrow identity remains the existing `flaming` bit. Survival pickup maps `false → ItemId.Arrow` and `true → ItemId.FireArrow`, calls the existing `Inventory.addItem`, and removes the projectile only when leftover is zero. Creative removes without adding. `inventoryDirty` and the normal inventory packet update the client/UI; there is no FireArrow counter packet or HUD-side increment.

## Integrate remote actions + plugin/mining line — 2026-09-06

Одна линия: plugin platform / claims / mining lifecycle (наша ветка) ∪ Networking V2 ∪ remote action presentation (PR #54). `PROTOCOL_VERSION` остаётся 3; `presentation?` additive. `ServerGameplay` принимает и `worldSpawn`, и `onBlockReplaced`. Mining lock (`miningStartCommandSeq`, `shouldKeepMiningLock`, `clearMiningLock`, `in_progress` finish) не заменяется presentation-wipe. `BlockBreakingOverlay` общий для local и remote; local progress mapping не меняется. Claim wires остаются 3px + `depthTest`/`depthWrite`.

## Anarchy first FINISH vs server progress 0 — 2026-09-06

Client overlay and server `advanceMining` are independent 20 TPS counters. `beginMining` sets `progress = 0` and does not add a tick. `tickOnline` can run up to `MAX_CATCH_UP_TICKS` (4) per frame, so dirt (15 ticks) can reach overlay 1.0 before the next physics tick. FINISH then saw `progress === 0` with a **live** `miningTarget` and returned `reason: mining`. The client treated that as a missing lock (PR #59 resend START + overlay 0), which is the dry first cycle. Neighbors work because catch-up has drained and the queue is already `mining: true`.

`survivalFinishLockReject`: no matching target → `mining` (resend START). Matching target and `progress <= 0` → `in_progress` (keep finish wait, do not reset overlay; server auto-break). Matching target and `progress > 0` still accepts finish (1-tick client lead). After `in_progress`, `awaitingAutoBreak` skips `MAX_FINISH_WAIT_TICKS` so catch-up cannot abort into a second overlay; mouse-up still aborts.

Every `noteBreakStartSent` sets `miningStartUnacked`. `applyBreakActionResult` treats only `kind === 'block_break_finish'` as finish (not `undefined`). Leftover-idle lock from PR #60 (`shouldKeepMiningLock`) is unchanged.

## Anarchy first mining cycle vs command queue — 2026-09-06

`tickOnline` sends `input` (seq N) then `block_break_start` (`commandSeq: N`). START is applied **immediately**. The command queue still applies **one packet per physics tick**. Idle packets sent *before* the click (no `mining`) can therefore run *after* `beginMining` and used to wipe `miningTarget`. Client overlay still runs 0→100%; FINISH sees `progress <= 0` / no lock → `reason: mining`. The client resends START; by then the queue is `mining: true`, so cycle #2 and later neighbors succeed on the first overlay.

`shouldKeepMiningLock`: `mining === true` **or** `appliedCommandSeq < miningStartCommandSeq`. Stale pre-START idles keep and **advance** the lock (those physics ticks happen after the click). A later omitted/`mining:false` with `seq >= start` is still mouse-up. `miningStartCommandSeq` is set on accepted START and cleared with the lock (break / abort / air / respawn / disconnect).

This is not oak-planks/hardness/claims/LOS/`miningFinishKey`. PR #59 only tagged *new* packets with `mining: true`; it cannot rewrite commands already queued.

## Anarchy mining input hold — 2026-09-06

Protocol omits `input.mining` unless it is strictly `true`. Server `tickPlayers` wipes `miningTarget` when the field is missing. That wipe during a long hold (`oak_log` / `oak_planks` 60 ticks, stone 150) is a **client lifecycle error**, not a valid idle: mouse-up, pause, inventory, and target-abandon must clear the hold flags first.

`shouldHoldServerMining` is `buttonDown || finishKey || miningLocked`. The 20 TPS `input` packet and `sendOnlineIdle` (hidden tab / blur) both send `mining: true` while those flags are set. Pause aborts and resets the gate, then idle without mining.

After `block_break_finish` `reason: mining`, the client resets overlay progress, sets `miningStartUnacked`, and resends `block_break_start`. `breakFinishHoldReason` is `awaiting-start` until that start is acked — finish must not go out at server `miningProgress = 0`.

## Anarchy oak planks mining lock — 2026-09-06

Oak planks use the same `wood()` mining numbers as oak log (`hardness` 2, 60 ticks by hand). Overlay and `advanceMining` both call `miningProgressPerTick`. Finish must keep the start **voxel** (`composeOnlineBreakFinish`) but use the finish-time `commandSeq`. Spreading the start pose onto finish makes `resolveActionEye` return `stale` once that seq leaves `ACTION_POSE_HISTORY_MAX` (64). Survival finish with no `miningTarget` is `reason: mining`; the client must send `block_break_start` again, not another finish. A closer remote player must not skip `applyOnlineMiningTick` while `miningFinishKey` is set (`shouldSkipMiningTickForRemote`). `block_update` / `block_batch` call `applyAuthoritativeVoxelToMiningGate` only for matching coords — that is why Player B breaking the stuck planks unlocked Player A. Per-player `ServerPlayer.miningTarget`; no world-level mining map.

## Anarchy mining lifecycle — 2026-09-06

Client overlay at 1.0 sends `block_break_finish` and sets `miningFinishKey` (keeps server `input.mining` true) plus `clientWaitFinish`. Wait is only while **still holding** on that cell or air. Mouse-up clears `clientWaitFinish` so the next pointerdown is `start` / `abandon-start`, not a swallowed wait. Any finish `action_result` clears finish/lock/wait. Inventory/pause resets the whole gate. Trace: `[MINING] …` (`?miningTrace=1` or DEV info; rejects always warn).

## Anarchy block-break: intent LOS — 2026-09-06

`validateBlockTargetIntent` skips LOS/face when the eye is inside the target voxel. Mining also accepts the same voxel when DDA reports a different face (`requireMatchingFace: false`); place/use still require the captured face because it chooses the neighbor cell. Voxel DDA from inside reports the *entry* face, which does not match the clicked face; that is clipping, not a neighbor retarget. Creative `tryBreak` ignores Survival `miningTarget` lock on a different cell. Claims still cancel only when `claimsAt` is non-empty and the player is untrusted; a new event object is created per attempt (`cancelled` does not leak). A later plugin listener can still cancel after Claims allows. Rejects log player, coords, blockId, stage, miningTarget (`FC_DEBUG_BREAK=1` also logs successes).

## Anarchy block-break finish vs abort — 2026-09-05

Survival mining is server-authoritative (`advanceMining` + `block_break_finish`). The client overlay can reach 1.0 one tick before the server (dirt/hand is 15 ticks; `14/15 < 0.95`). After sending finish the client must keep `input.mining` and must not send `block_break_abort` for that target until the block is gone or a hard reject. With the `progress > 0` finish rule, `reason: mining` means the server lock is missing (never started or wiped); resend `block_break_start`, do not loop finish.

Sequenced `block_break_finish` is acked only by `action_result`. `pendingBlockAction` must clear on that ack: a failed finish has no `block_update`/`block_result`, and leaving the coordinate in pending made that cell unbreakable until reconnect (Survival and Creative share the client gate). Finish of a matching `miningTarget` does not re-run LOS against a later `commandSeq`; start already locked the cell. Claims are unchanged: no overlapping claim ⇒ no cancel.

## Claim boundary feedback — 2026-09-05

Denied `block-break` / `block-place` still cancel + chat. WorldInstance `ClaimBoundaryNetwork` then `sendTo` **one** player one `{ type: 'claim_boundary', ... }` per related claim. Plugins still cannot send raw packets. The same unicast is used when a block-claim is created (`show` the new claim) and when a block-claim place is denied for volume overlap (`showAll` the existing overlapping block-claims, never the rejected volume).

`protectionSources()` returns every overlapping untrusted claim that participates in the deny: all explicit `flag=false` regions, or every untrusted overlapping region when nobody set the flag. `protectionSource()` is the first of that list (the winning setter). Client `ClaimBoundaryRenderer` draws 12 unlit `#ff0000` `LineSegments2` edges (`fog`/`toneMapped` off, 3px, `depthTest`/`depthWrite` on) over inclusive volume `[min, max+1]` and disposes after each claim's own 10s expiry. The wire is ordinary world geometry: blocks in front hide it.

## Claims overlap, chat scroll, 3D holograms — 2026-09-05

Respawn uses `WorldInstance.spawn` (`/setspawn`). `SurvivalSystem.spawnPoint` is not the Anarchy respawn target.

Claims store **partial** flags (`flags?: { pvp?: boolean }`). Overlapping claims are allowed. For each flag independently: among claims that **explicitly** set that flag, the highest `priority` wins; otherwise the global default. Trust for break/place/drop/pickup is the claim that set that flag, not “any overlapping member”.

`mob-spawn` is enforced on the spawn path only: `MobManager.allowSpawn` → cancellable `mobSpawn`. `force` restore/debug bypasses. Existing mobs are not removed when the flag changes.

Chat scroll lives in `GameUI` `#chat-log` (client-only). Combined store cap `MAX_CHAT_MESSAGES = 200`; each tab shows about the last 40. Channels Global / Nearby / Clan are filtered in that same log, not a second ChatLog.

Holograms: `HologramNetwork` on the server broadcasts protocol `holograms`. Plugins still cannot send raw packets. The client `HologramRenderer` draws a Group of planes (optional background + text). Billboard copies the camera quaternion; fixed uses stored yaw. RMB on a free hologram opens the existing GameUI editor (`hologram_interact` / `hologram_editor` / `hologram_update`). Buyer holograms `buyer-<id>` use that same editor, opened from the buyer admin GUI (`edit_hologram`); RMB on them opens the buyer GUI. Appearance fields live on the same persisted hologram.

## Nickname and server console — 2026-09-05

Display nickname is **not** an account id. The client stores it in `localStorage` (`fc.player.nickname`) and sends it on Anarchy `join.name`. `WorldInstance.join` uses that name when it is valid; otherwise it keeps `Player-XXXX`. `playerId` remains a UUID. The shared contract is `MIN_PLAYER_NAME_LENGTH = 2`, `MAX_PLAYER_NAME_LENGTH = 13`, and `PLAYER_NICKNAME_PATTERN = /^[A-Za-z0-9]+$/`. `sanitizePlayerName` returns the raw string or `undefined`; it does not trim. The editor lives on the online-server screen. Connect still reads the last successfully saved nickname.

Server stdin is `ConsoleCommandSender` in `server/index.ts` → `WorldInstance.dispatchConsole` → the existing `CommandRegistry`. It is not a fake player and does not use `FC_OPERATORS`.

## Anarchy plugin platform — 2026-09-05

Builtin Anarchy plugins run **only** on the server. They extend Phase 8 `PluginManager` / `ServerAPI` / `EventBus`; they do not import Three, DOM, `Game`, or the client renderer.

```text
WorldInstance
  PermissionService / TeleportService / EconomyService / AuctionService / ClanService / BuyerService / RtpSessionManager / PluginConfigService
  JsonFileStore  →  <worldDir>/plugin-data/
        │
        ▼
PluginManager.scopedApi (permissions, teleport, config, data, help)
        │
        ▼
builtin-plugins (permissions, tpa, spawn, home, friends, trade, menu, back, rtp, rtpportal, claims, holograms, wand, world-events, automine, economy, daily-rewards, auction, clan, buyer, duels, kit)
disk plugins from server/plugins/
```

- Permissions: default/moderator/admin/vip/premium role catalog. VIP/Premium are **not** assigned as donate roles. OP (`/op`, `FC_OPERATORS`) short-circuits every node. Wildcards: `server.*`, `claim.*`. The admin role also includes `dailyreward.manage`.
- Daily login rewards are builtin `daily-rewards`. The series is plugin config for the current mode. The payout is one `DAILY_REWARD` source in the existing Megacoin ledger, not a second wallet. See `docs/POSTGRESQL.md`.
- Teleport: one `TeleportService` (warmup/cooldown/cancel on move/damage) and `TeleportHistoryService` (`/back`/death/`automine`). RTP search is bounded per tick (`attemptsPerTick` evaluated columns, `maxChunkGenerates` *per step* — generate skips do not consume `maxAttempts`) and shared by `/rtp` and portals. AutoMine reset evacuates through this same service (`reason: 'automine'`), then fills the cuboid **top-down** with `applyBlockBatch` (≤64 voxels/tick, `updateLighting: false`, `deferLighting: true`). After the last write, one cuboid `queueLight` is drained with budgeted `processLighting` (`AUTOMINE_LIGHT_BUDGET_MS`) across following ticks. Client `ChunkMesher`/`WorldRenderer` rebuild dirty Y sections (`MESH_SECTION_HEIGHT`) so AutoMine batches do not remesh the whole 16×256×16 column every tick. Gameplay light is a bounded spatial queue (`EDIT_LIGHT_QUEUE_LIMIT`). Overlapping regions merge; a flood already running is not restarted. Edits that arrive mid-flood are pinned as sparse block overrides and become the next job, which commits only after the current job finishes. Add-only torch, lantern, and redstone-torch placements share the same 2 ms budget: after one region job commits, a waiting emitter batch runs before the next region job, and an emitter batch that commits yields back to a waiting region. The active add-emitter batch is immutable. Block edits during that flood are pinned the same way, and sources placed while it runs wait for the next batch, so the commit matches one block view. `WORLD_LIGHT_BUDGET_MS` stays 2. There is no quiet-period hold.
- AutoMine is a cuboid generator/reset plugin, not a Claim. AutoMine wand selection stays private on the manager. Shared `/wand` uses `PlayerSelectionService` and is skipped by AutoMine unless wand mode is on. Spawn/claim protection is unchanged; broken AutoMine blocks are not immediately restored. A reset's lighting phase finishes when its own `queueLight` token commits. Other region-light jobs, including deferred fluid edits, do not hold the mine in `RESETTING`. If that token is still open after 400 ticks, the schedule is released and the stall is logged.
- World events are `WorldEventsManager` + builtin `world-events`. One active `resource_chest` at a time. Persistence is `plugin-data/world-events/state.json`. Event-area voxels are explosion-protected through `ServerGameplay.isExplosionProtected` (same `canDestroy` path as regular claims). Network bootstrap overlays active placement on persistent modifications without writing the overlay to disk.
- Economy is `EconomyService` + builtin `economy` plugin. All Мегакоин mutations go through the service (`plugin-data/economy/`). AutoMine fill notifies `onBlocksWritten` so regenerated voxels are not treated as player-placed. Auction House is `AuctionService` + builtin `auction`; purchases call `CurrencyPort.settleWithFee` with `AUCTION_PURCHASE` / `AUCTION_SALE` and `pairId = listingId`. The buyer pays `listing.price`; the seller receives that price minus a destroyed 2% fee. Listings persist in `plugin-data/auction/listings.json`. GUI uses the inventory/chest chrome over `auction` / `auction_action` protocol messages (including `refresh`). Browse search patches the listing grid in place so the search field is not re-mounted. Clans are `ClanService` + builtin `clan`; create fee is `EconomyService.withdraw(..., 'CLAN_CREATE')`. Roles (`leader`/`veteran`/`member`) persist on `ClanRecord.roles`; `ownerId` remains the leader. Ranking sums live member balances and current-member PvP kills at snapshot time (`EconomyService.getKills`). Persistence is `plugin-data/clans/clans.json`. GUI reuses the same inventory chrome over `clan` / `clan_action` (member cards, nickname invite, money/kills sort, invitations list, leader announcement). A successful invite notifies the target once via existing system chat (`Примите приглашение в меню`); clan-card `joinState: invited` uses the same accept flow. Menu Кланы has **Приглашения** (`clans_invitations` → accept screen even if already in a clan). Leader-only `send_announcement` delivers `[ОБЪЯВЛЕНИЕ ОТ ГЛАВЫ КЛАНА] - …` to current online members (`channel: clan`, `style: announcement`) with a persisted 3h per-clan `announcementCooldownUntil`. A clan may have one diamond base claim (`ClanRecord.base` + `baseCooldownUntil`, `Claim.clanId`); geometry and protection reuse the existing diamond block-claim (radius 30). Access is live clan membership, not a stored UUID allowlist. Leader `set_base` uses the server player position; `teleport_to_base` goes through `TeleportService` (`reason: 'clan'`). Ranking money labels use `icon_coin.png`, not a Unicode coin glyph. PvP kill counts are stored on `EconomyBalanceRecord.kills` in `balances.json` via `recordPvpKill` (independent of the 5-minute `PLAYER_KILL` cooldown). The in-game Menu Рейтинг tab reads `EconomyService.rankPlayers` and `ClanService.ranked` through `buildRankingSnapshot`. Unread menu badges are `NotificationService` (`plugin-data/notifications/unread.json`); auction deal history is `AuctionService` (`plugin-data/auction/history.json`), shown from the Auction hub as nested `auction-history`. Buyers are `BuyerService` + builtin `buyer`. `role: buyer` (the default, including old `buyers.json`) pays Megacoins for one Item ID via `EconomyService.deposit(..., 'TRADER_SELL')`. `role: seller` takes Megacoins via `EconomyService.withdraw(..., 'TRADER_PURCHASE', buyerId, purchaseId)` and gives that many items. Seller supply does not run out; a stored `stock` number is not spent or required. A purchase writes `purchases`, withdraws, then moves the owed stack into `returns` before it enters the live inventory. Load delivers a paid reservation once. Persistence is `plugin-data/buyers/buyers.json`. Bound holograms use existing `HologramNetwork` names `buyer-<id>` (no HP). Appearance is the shared hologram editor, not a second system: admin `edit_hologram` unicasts `hologram_editor`, save is `hologram_update` gated by `buyer.edit`. Client `BuyerNpcView` reuses `PlayerVisual` + skin `buyer_merchant`. Protocol: `buyer_interact` / `buyer_action` / `buyers` / `buyer`. The in-game Menu (HUD M / `/menu`) is client chrome over `menu` / `menu_action`; homes go through `HomeService` (`plugin-data/home/homes.json`, default max 3). Friends are `FriendsService` + builtin `friends` (`plugin-data/friends/friends.json`, max 50, teleport flag default off). Player-to-player trade is `TradeService` + `trade` / `trade_action` (six slots, items leave inventory until cancel/complete, `EconomyService.transfer(..., 'TRADE')`, ready resets on offer change, two-stage accept, locks). Clan/Auction opened from the menu set `source: 'menu'` so ← returns to that hub page instead of closing.
- Claims listen to cancellable `blockBreak`, `blockPlace`, `playerInteract`, `playerDamage`, `explosion`, `itemDrop`, `itemPickup`, `mobSpawn` plus observation `blockPlaced` / `blockBroken`. Interactive access is checked at the target cell and every related door/bed cell. World-container open packets from clients are rejected; an accepted block-use creates the session, and every later inventory mutation rechecks the same claim policy. Bucket source pickup, bucket placement, direct fire placement and TNT priming route through break/place guards. `attemptId` is stable for one held input and deduplicates denial chat independently from enforcement.
- `ServerGameplay.processExplosions` emits `blockBroken` (no `playerId`) with its authoritative dimension for each voxel `ExplosionQueue` actually destroyed, so a TNT-destroyed anchor deletes only the same-dimension claim via the same `Claim.anchor` lookup as player mining. Nearby blast that misses the stored cell does not emit and does not delete. Ordinary TNT never destroys iron/gold/diamond anchor voxels, so it cannot delete those claims; powerful and destructive TNT can. Regular `/claim` volumes are skipped per-voxel via `ExplosionJob.canDestroy` (loaded from ClaimStore, no PluginManager in shared sim) for every TNT profile.
- Claim records are keyed by stored `worldId`; missing legacy `worldId` migrates to the base overworld id. Container state/revisions, furnace sync, shared viewers, sign text, selection state and rendered boundaries are invalidated or selected by the player's actual dimension. Flags are partial; overlapping claims resolve **per flag** by priority. Two block-claims may not overlap each other (priority is ignored for that pair). Block-claim `Claim.volume` is a cube of the same inclusive radius on X, Y and Z (iron ±10, gold ±20, diamond ±30), clamped to world Y. Load migrates stored full-height block-claim volumes back from `Claim.anchor`. A denied build or interaction sends one-player `claim_boundary` packets for the protecting claims. Clan bases reuse the diamond block-claim (`Claim.clanId`); access is current clan membership.

- Holograms persist server-side. `HologramNetwork` broadcasts a `holograms` protocol snapshot; the client `HologramRenderer` draws planes (billboard or fixed yaw). Each player receives `listForWorld` for `dimensionWorldId(serverWorldId, player.dimension)`. A record with no `worldId` is stored as the overworld id. Plugins do not send packets. In-game edits use `hologram_interact` / `hologram_update` on the same records.
- AutoMine uses the same stored world id. `AutoMineHost.worldFor` selects the overworld or Nether `VoxelWorld` for the snapshot, fill, restore and lighting. A player is evacuated only when their dimension matches the mine. Teleport passes `dimensionFromStoredWorldId`.

## Farming V1 + Networking V2 — 2026-09-04


Current `main` integration keeps sparse Farming simulation in `GameplayKernel` (`world → farming → falling → players → …`) and replaces the old latest-input / chase-snap Anarchy movement with Networking V2.

- Farming: `src/farming/`, block IDs 150–157, `hydrated` / `age` on canonical `BlockRenderState` and `block_update` / `block_batch`. Online clients do not tick farming; the Anarchy server does.
- Movement: FIFO `PlayerCommandQueue`, `ackCommandSeq`, client prediction, accepted ACK does not mutate live pose. `PROTOCOL_VERSION = 3`.
- Remote players: `RemoteInterpolationBuffer` keyed by **serverTick**, never packet arrival as the timeline.
- Targeted online actions: explicit intent (`targetBlockId` / face / captured bow aim). Server validates A or rejects; never silent B.

## Farming V1 — shared sparse simulation

`src/farming/` is the single farming simulation module. `FarmingSystem` subscribes to `VoxelWorld.observeCommittedBlocks`, keeps a sparse map of Farmland/crop/stem positions by chunk, and lazily builds water indices only for nearby loaded chunks. Chunk unload discards runtime indices; restored modifications rebuild them on load. Canonical world modifications and `blockStates` remain the only persistence source—there is no farming save file or per-crop timestamp.

The fixed kernel order is `world → farming → falling → players → …`. Hydration runs every 100 ticks and growth every 1200 ticks. A hydration phase precedes growth when both pulses coincide, so crops observe current water state independent of restored insertion order. Only loaded chunks within the SP mesh radius or the server's connected-player active centers are visited; an explicit empty server center list visits nothing. No unloaded/offline/disconnected catch-up occurs.

Farmland stores `hydrated?: boolean`; crops/stems store `age?: number` clamped to 0…7. These fields extend existing `BlockRenderState`, `WorldSnapshot`, and normal `block_update`/`block_batch` state. The Anarchy `ServerGameplay` owns the same shared `FarmingSystem` and shared `performUseHeld` path as SP, but supplies server RNG, active player centers, plugin permission callbacks, authoritative inventory mutation, canonical dropped entities, and coalesced block deltas.

Farmland extends canonical `blockGeometry`/collision/selection at 15/16 height. `ChunkMesher` writes dry/wet farmland into the opaque batch and every crop/stem quad into the existing per-chunk vegetation `BufferGeometry`; it creates no mesh/material per plant. Carrot/Potato map ages `0–1/2–3/4–6/7` to their four textures. Attached mature stems resolve their N/E/S/W direction from adjacent matching fruit at render time, avoiding redundant network state.

## Remote action presentation v2 — 2026-09-05

`shared/playerPresentation.ts` — Node-safe additive contract. `ServerPlayer.presentation()` читает authoritative inventory/selectedSlot, mining accumulator, combat и use timers. `RemotePlayerInfo.presentation` покрывает welcome/player_joined; `PlayerSnapshot.presentation` piggybacks на существующий 20 TPS `player_state`. Optional поле позволяет neutral fallback для старых fixtures/servers без второго протокола.

```text
ServerGameplay accepted outcome / continuous state
  → ServerPlayer.presentation()
  → welcome.players / player_joined / player_state.players[].presentation
  → RemotePlayerView latest presentation (separate tick guard, no spatial lerp)
      → PlayerVisual.setHeldItem / swing / triggerHurtFlash / update → existing animator
      → WorldRenderer.remoteBreaking: breakerId → target → max progress → BlockBreakingOverlay
```

`miningProgress` уже normalized: `miningProgressPerTick(hardness, tool)` прибавляется сервером; `>= 1` вызывает authoritative break. Payload содержит captured block ID и XYZ; viewer никогда не считает время разрушения. Null mining означает inactive. Remote progress 0 рисует canonical stage 0 через минимальное положительное значение; существующий local `(0,1)` mapping не меняется.

`swingSeq` принадлежит серверу и не связан с ingress `lastActionSeq`: последнее увеличивается до gameplay validation. Counter изменяется через successful `UseHostEffects` (placement/interaction), successful break / arrow spawn, или принятую атаку (включая промах и damage immunity). Online client now sends `{ type: 'attack' }` for every discrete attack click, including air and block mining starts, so observers see the miss swing. Hold-mining does not emit a new click per frame. No-op use, rejected placement, invalid/stale/duplicate intent и rejected bow release counter не меняют. Sequence сохраняется при live resume; новый view/reset запоминает baseline и не воспроизводит историю. Каждый новый observed counter запускает один swing; несколько действий между snapshots визуально coalesce в один swing, history/animation frames не пересылаются.

`hurtSeq` — тот же event-counter паттерн для red flash: только `DamageResult.fullHurt`, не i-frame chip и не клиентский “меня ударили”. `armor` в presentation — item ids слотов, не stacks/durability; stale 1500 ms timeout не снимает броню.

`RemoteBreakingOverlays` расширяет существующий overlay. Breakers coalesce один раз за render frame, targets имеют max progress, local tie/greater stage suppresses remote mesh; greater remote stage временно скрывает local group, сохраняя local state. Targets проходят loaded-voxel + renderer-chunk visibility checks. Stage textures разделяются; mesh/material/geometry освобождаются при удалении target. Geometry creation не использует chunk remesh.

Committed voxel replacements сбрасывают совпадающий mining target на сервере. `block_update`/`block_batch` инвалидируют observer overlay сразу, включая same-ID replacement. Latest snapshot управляет abort/finish/death/respawn; view removal/reset и renderer disposal покрывают disconnect/reconnect/session replacement. Loaded-world validation и timeout 1500 ms очищают stale data без prediction. Existing local overlay и `remotePlayerInterpolation.ts` остаются каноническими владельцами своих данных.

## Online networking v2 — 2026-09-04

**Current contract.** Supersedes Prediction checkpoint (Model B), latest-input `lastInput`, and silent server re-raycast for Online actions. WebSocket + 20 TPS + shared `PlayerController` remain. `PROTOCOL_VERSION = 4`. Older joins, including v3, are rejected. Targeted actions require `targetBlockId` and validate from the authoritative pose of `commandSeq`.

**CLIENT OWNS INTENT. SERVER OWNS RESULT.**

```text
MOVEMENT:
  InputManager → PlayerCommand(commandSeq, clientTick, WASD/look/slot)
  → predictLocalMove (history[commandSeq] = pre+post)
  → WS input
  → PlayerCommandQueue.enqueue (soft budget 4; full queue rejects the new command; suffix lock after 8 skip spans)
  → serverTick N: takeForTick() one command or sticky last
  → AppliedMovementStep { serverTick, commandSeq, pose }
  → player_state.ackCommandSeq + appliedSteps[]
  → inspect history[ackCommandSeq] vs snapshot
  → accept: bookkeeping only (diffMotionFull === [])
  → mismatch: restore snapshot, replay unacked commands

BLOCK / BOW:
  RAF live aim (PR #39 localInteractionAim)
  → capture actionSeq + commandSeq + target/face/hit or yaw/pitch
  → server validates that intent
  → execute A or reject
  → never silent B from delayed current ray
```

FIFO answers:

| Question | Answer |
|---|---|
| What does this ACK confirm? | `ackCommandSeq` after `serverTick` |
| Which command did serverTick N use? | `appliedSteps[].commandSeq` for that tick; sticky last if the queue was empty |
| Which history entry matches? | `history[ackCommandSeq]` post-state |
| Which target did this place/break use? | `action` / `interact` fields, not server look |
| Which aim spawned this arrow? | `bow_release.yaw/pitch` captured at release |

Equivalence epsilon is `1e-4` xz/y and `1e-3` speed. Speed / onGround / flying disagreement is a real correction. `predNo*` flags remain DEV-only.

Hotbar selection is not a movement command. A same-frame attack or use carries `action.selectedSlot`; the server reads that slot from its own inventory. Steady WASD/look compacts only as a contiguous head prefix down to `COMMAND_QUEUE_LATENCY_BUDGET` (4). `COMMAND_QUEUE_MAX` (32) is an admission cap: an accepted edge or a pinned action seq is not shifted off the head. A newer command that does not fit is `overload`. It is not simulated. `lastEnqueuedSeq` still advances, so that seq is not admitted again and the next higher seq can be. `queueSkippedRanges` lists each contiguous skipped span (at most 8, adjacent spans merged). A ninth disjoint skip starts `queueSkippedOverflow`, one contiguous suffix. Until that snapshot is flushed, every newer movement command extends the suffix and is refused, even if a tick freed a queue slot. The client discards the ranges and the suffix separately. `queueCompacted` is set only when there is a single span and no suffix. A pending bow whose command was refused is `command_overload` in the same turn, not `pending_timeout`. Action classification of those refused seqs survives the flush and is cleared on teleport or reconnect.

A server-owned hard teleport or respawn increments `movementEpoch` on the player, the snapshot, and later inputs. Pre-epoch queued movement is discarded, combat and mob pose history do not interpolate across the epoch, and prediction is snapped without replaying old unacked moves. `commandSeq` / `lastInputSeq` stay monotonic. An input whose `movementEpoch` disagrees is not simulated. Walking, knockback, minecart motion, and a cancelled move are not an epoch.

Client-only settings persist in `localStorage` under `megacraft.settings.v1` (`src/ui/clientSettings.ts`). Gamemode, inventory, position, and health are not stored there.

Modules: `shared/playerCommand.ts`, `shared/playerActions.ts`, `server/playerCommandQueue.ts`, `src/gameplay/actionValidation.ts`, `src/net/actionIntent.ts`, `src/net/onlineActionMessages.ts`. `Game.ts` orchestrates; it does not own the algorithms.

Look-based raycast remains **only** when an action has no intent (SP tests, untargeted bow charge / eat). Network targeted actions always carry intent.

Remote interpolation stays on the PR #38 `serverTick` clock (never packet arrival). Production buffer is 12 samples. Delay starts at 100 ms (BASE LAN smoothness) and grows toward `clamp(100 + jitterP95, 80, 180)` only after underflow — jitter alone must not freeze `renderTick`. After capped/extrap, a new sample re-anchors the clock and blends ≤100 ms. Teleport (≥6 blocks) and respawn (dead→alive) hard-snap. Flying stays on samples. F3 reports delay, bufferDepthMs, underflow, recovery, maxVisualStep.

Historical Model B / latest-input sections below describe the **previous** Online pipeline. Do not re-implement them.

## Local interaction aim (live look) — 2026-09-04

Local block pick and first-person camera must share one look source. `applyImmediateRenderLook` already applies `InputManager.yaw/pitch` every RAF. `PlayerController.yaw/pitch` still update only inside the 20 TPS tick (physics / serialized view / walk facing).

Do **not** raycast with `session.player.viewDirection()` for local interaction. Use `localInteractionAim(player, input)` in `src/player/localAim.ts`:

- origin = `player.eyePosition()` (canonical eye, not third-person camera)
- direction = `viewDirectionFromLook(input.yaw, input.pitch)` (same YXZ basis as the first-person camera)

`Game.refreshLocalCrosshair` runs on the render path so the selection outline tracks the crosshair between ticks. `updateTargetAndActions` (20 TPS) reuses that helper, then consumes clicks / mining. Online use/bow/break capture that same live aim into sequenced actions. SP `useInteraction` / Q-drop use the same look.

Third-person: targeting stays eye + player facing. Front camera look is inverted for presentation only.

## Remote player interpolation (server-tick timeline) — 2026-09-03

Remote players are a **presentation** pipeline. They do not use local prediction, `LocalPlayerRenderState`, or packet-arrival timestamps as simulation time. Other network entities still use `EntityInterpolationBuffer` (arrival-time delay ~80 ms). Do not mix the three modes.

Параметры `src/net/remotePlayerInterpolation.ts` обновлены 2026-12-13.

- Снимки упорядочены строго по serverTick. Буфер хранит 12 поз, статистика джиттера охватывает 32 интервала. Дубликаты и устаревшие сообщения отбрасываются.
- Стартовая задержка 100 мс. После 10 интервалов цель равна 60 мс плюс p95 модуля ошибки интервалов с максимумом 180 мс. Время приёма управляет скоростью воспроизведения. Координаты привязаны к серверным тикам.
- При hold используется единственный реальный образец. При интерполяции по соседним снимкам линейно изменяются координаты и высота AABB. В разрыве дополнительная проверка использует ближайший существующий конец отрезка.
- Прогноз ограничен двумя тиками. При capped останавливается также тик проекции. Боевой источник при прогнозе остаётся на последнем снимке. При восстановлении за 100 мс нужен дополнительный тест несмешанной позы. При смене эпохи, респавне и телепорте старая траектория сбрасывается.
- Подробный журнал доступен в DEV с `?remoteDiag=1`. При отключённом журнале RemotePlayerView пропускает сбор данных для этого вызова.

## Checkpoint extra vs tickGap — 2026-09-03

Live `extra=3` with `tickGap=1 physicsTicks=1` is **not** a seqGap heuristic. `inspectPredictedPlayer` sets `extraTicks = simTicks = serverTick - lastAckedServerTick`. That count is what `predictedStateFromCheckpoint` actually runs.

`tickGap` uses `lastStateTick` from **receive**. `lastAckedServerTick` updates only on reconcile commit. `pendingLocalSnapshot` keeps the latest packet only, so skipped snapshots still advance `lastStateTick` and leave the checkpoint N ticks behind.

`lastAccepted + latestInput × simTicks` is valid only when every skipped server tick used that same input. Server samples `lastInput` per physics tick. DEV `PlayerSnapshot.appliedTicks` is the per-tick applied seq/y/vy trace (last 8). The next production compare should replay that span, not one latest seq × N.

## Prediction checkpoint (Model B) — 2026-09-03 (historical)

**Superseded by Online networking v2 FIFO.** Kept as the record of why latest-input + `history[latest]` false-corrected. Production compare is `history[ackCommandSeq]` with no extraTicks replay.

Owner dump `seq=545 lastAck=543 gap=2 physicsTicks=1 firstDiff=x` proved `inputSeq` is not a physics tick. The client predicted seq 544 and 545; the **old** server simulated **one** latest-input tick of 545. `history[545]` is one walk step ahead of that authoritative pose. FIFO applies 544 then 545 on consecutive ticks instead.

Three clocks:

| Name | Meaning |
|---|---|
| `inputSeq` | Packet/order id. Latest movement **state** (`lastInputSeq`). Intermediate seqs are not simulated. |
| `clientPredTick` | Local prediction physics step (every client 20 TPS tick). |
| `serverTick` / `tickNumber` | Authoritative simulation checkpoint on `player_state`. |

`player_state` fields are separate: `tick = serverTick`, `physicsTicks = N` for this outer update, `inputSeq = latest state actually used`.

Reconcile (Model B): comparable pose = **last accepted movement state** + `simTicks` of the snapshot's latest input. `simTicks = serverTick - lastAckedServerTick` when the tick is known, else packet `physicsTicks`. Accept is a live-pose no-op; mismatch restores the snapshot and replays remaining pred ticks. Duplicate detection uses `serverTick` when known, else `inputSeq` (preserves `predNoSend` / hidden-tab tests that omit tick).

Evaluated models:

- **A** — drive client ticks only when the server ticks. Rejected: the client cannot see the server slot; local look/move would wait.
- **B** — predict every local tick; snapshot carries enough tick/time to identify the equivalent simulation point. **Chosen.** Smallest change that matches latest-input server semantics without FIFO.
- **C** — FIFO one server tick per client seq. Rejected by design (reverts Anarchy movement).

Do not compare `history[inputSeq]` and do not invent seqGap heuristics (`gap > physicsTicks`, subtract one tick, larger tolerance, smoothing).

Timeline harness: `src/net/predictionTimeline.ts`. Owner gap=2 → history would correct (~walkStep), checkpoint dist=0.

## One-correction diagnostic — 2026-09-03

Owner 20/20 localhost still positional-corrects (`corr/s` 5–11). This pass does **not** change prediction, tolerances, interpolation, TPS, or PlayerController.

`inspectPredictedPlayer` compares snapshot `inputSeq=N` to `history[N]`, then applies `extra = max(0, physicsTicks - seqGap)` ticks of that **same** latest input. `physicsTicks=1` → exactly `history[N]`. `lastInputSeq` is the latest movement **state**, not a unique physics tick. `tickNumber` is the server checkpoint.

`[corrDiag]` prints SEQ / TIMING / PHYSICS / INPUT / CLIENT POSE (`history[N]`, comparable, live) / SERVER POSE / DIFF / STATE / WORLD (`getBlock(false)`, AABB, `chunkLoaded`, `mutationMarks`, visibility) / CATEGORY A–G.

WorldInstance 1:1 (`applyInput` + `tick` vs `predictLocalMove`) matches on Anarchy for walk and the other modes. Deterministic PlayerController + wrapper is not the remaining 20/20 bug. Latest-input coalesce (client 2 seqs, server 1 tick) still produces a walk-step `firstDiff=z` dump — that path is proven, not assumed to be the live 20/20 case.

## Hidden-tab Page Visibility — 2026-09-03

Single game tab. `GameLifecycleManager` sets `BACKGROUND` on hide; `worldSimulationActive` is false, so `Game.frame` zeroes the accumulator and skips `tickOnline`. The client sends no movement and predicts no ticks. The server keeps `lastInput` at 20 TPS. Incoming `player_state` still lands on the same WebSocket; the client stores **one** latest pending snapshot. Those packets reuse `inputSeq`, so reconcile **ignores** them as `duplicate-seq`. Local pose freezes while the server walks ~`WALK_SPEED × hiddenSeconds`.

A frozen `requestAnimationFrame` on resume can still feed up to 0.25 s (`MAX_FRAME_DELTA`) → 4 catch-up ticks from the stale pose. That is not a 2 s replay, but it is enough to start a correction storm against a pose metres away.

Policy (lifecycle only): hide sends the same idle packet as the pause menu; resume resets `previousTime`/`accumulator`, snaps the local player to the latest snapshot, and clears prediction history. Look is preserved. This is not a FIFO, not a larger accept window, and not a TPS change.

DEV: F3 `visibility=visible/hidden focus=1/0 hiddenDurationMs resumeTicks resumeSnapshots`; `tickClock.inputGapMs` / `inputPackets` as `inGap` / `inBurst`. Logs `[vis]`, `[vis-resume]`, `[vis-resync]`.

## Session resume isolation + event-loop load — 2026-09-03

`sessionStorage` key `fc.anarchy.sessionToken` is per-tab, but **duplicating a tab copies it**. `WorldInstance.join` resumes the same `ServerPlayer`, replaces `sink`, and used to leave the old WebSocket in `AnarchyServer.sockets`. Both sockets could `applyInput()`. Closing the old tab called `disconnect()` on the live player.

Invariant: one player, one `connectionId`, one movement source. Resume mints a new id, sends `error code=session_taken` to the old socket, and ignores input whose `connectionId` does not match. Stale `close` does not disconnect the new connection.

Flight `snapSent≈15` is an **outer-loop stall**, not prediction. `syncChunksFor` used `serializeModifications()` (entire world) for every newly streamed column; flying crosses columns fast. Now one chunk's delta is serialized, and at most 2 **new** generates run per sync (already-generated columns still stream). Drain continues each outer loop.

Reconnect ~1697 ms: `welcome` JSON parse + `world.restore` + `LOADING_WORLD` gen/mesh. DEV logs `[reconnectLoad]`, `[frameSpike]`, `[longtask]`. Server tickClock adds lateness/callback/ELD. `?quietWorld=1` caps streaming to 1 chunk.

## Server 20 TPS clock vs catch-up snapshots — 2026-09-03

Owner F3: `pred/s=20` `state/s=17` `corr/s=3` `netPos/s=3` `soft *=0`. Remaining jitter is **positional correction**, not speed/flying flags.

`setTimeout(tickMs - work)` accumulated Node slack (~4–10 ms), so the **outer** loop ran ~17 Hz. `gameplayTicksDue` still produced ~20 physics ticks via catch-up, then **one** `player_state` with `inputSeq = lastInputSeq`. Client `history[N]` is the pose after **one** predicted tick of N. A 2-tick catch-up pose is ~one walk step ahead → `corr/s≈3`.

Fix: schedule the next outer loop on an **absolute 50 ms slot** (`scheduleNextTickSlot`) so lateness shortens the next wait. Snapshots carry `physicsTicks` (not a fake seq). Reconcile compares `history[N]` plus `max(0, physicsTicks - seqGap)` extra ticks of that same latest input. Real xz/y mismatches still correct. No lerp, no larger tolerance.

F3: `srv phys/s snapGen/s snapSent/s lastPhysΔ`. Every correction logs `[corrDiag]` with `firstDiff`.

## Online incoming `player_state` side effects — 2026-09-03

Owner A/B: Normal Online jitters; `?predNoState=1` (send+predict, skip applying local `player_state`) is completely smooth. Local prediction, PlayerController, fixed-step render, and outbound input are OK. The remaining bug was **incoming local `player_state`**.

Matching pose at `history[seq]` now **accepts on xz/y only**. Velocity, onGround, and flying disagreements are `softReject` (logged, no restore/replay). That is the fly+SHIFT case: `CREATIVE_VERTICAL_SPEED = 7.5` vs `PREDICTION_ACCEPT_SPEED = 0.2` (~3%) used to rewind every snapshot and rewrite `velocity.y`.

Local snapshots are queued on receive and applied at the start of the next 20 TPS tick (`tickOnline` / idle send), not inside the WebSocket callback. Survival restore runs only when health/hunger/dead actually change (`hurtResistance.reset()` is no longer called 20 times a second).

DEV: `?predStateObserve=1` parse+inspect with zero mutation; category skips `predSkipReconcile|Survival|Riding|Gamemode|Respawn|Look|Render`. Keep `predNoState` / `[firstBadEvent]`.

## Online network-path isolation — 2026-09-03

Manual A/B: Normal Online still jitters; `?predNoNet=1` (same prediction/render, no movement send, no local `player_state`) is smooth. Remaining jitter is in the **network path**.

DEV-only query flags (ignored in production):

```text
?predNoNet=1            = predNoSend + predNoState
?predNoState=1          send + predict; do not apply/reconcile local player_state; remotes stay on
?predNoSend=1           do not send movement input; still receive/apply snapshots
?predStateObserve=1     receive + parse + inspect; mutate nothing
?predSkipReconcile=1    skip rewind/ack only
?predSkipSurvival=1     skip health/hunger restore
?predSkipRiding=1 ?predSkipGamemode=1 ?predSkipRespawn=1 ?predSkipLook=1 ?predSkipRender=1
```

F3: `Motion online/normal|noState|noSend|noNet|observe send=on|OFF state=on|OFF` plus `soft speed/onGround/flying`.

Local `player_state` apply is deferred to the next tick. **Accepted or ignored acks write no PlayerController fields**. Pose mismatch (`xz`/`y`) still restores+replays. Health/hunger restore only on actual change. Every other network callback that can mutate the local player is traced. First frame with `rΔ < 0` or `|rΔ| > 0.12` dumps `[firstBadEvent]`.

DEV input packets may carry `clientSentAt`; snapshots echo `netTiming` (client send / server recv / sim / server send).

Urgent remesh, gravity, speeds, 20 TPS, and render interpolation are unchanged.

## Online Anarchy correction diagnosis — 2026-09-02

`prd/s=20` vs `state/s=18` was Node `setInterval(50)` drift (no catch-up), not PlayerController divergence. Lockstep same class / same world / same dt is identical. A 2-vs-1 latest-input walk is ~0.22 blocks — the observed 0.3–0.6 rewind.

Server loop uses `gameplayTicksDue` (same bounds as client `advanceFixedStep`). Multiple owed ticks: `tickCatchUp` then **one** `player_state`. Latest-input unchanged (no FIFO).

DEV: `?corrDiag=1` dumps one correction; F3 `snap recv/drop/gap`; `FC_DEBUG_SNAP=1`; `/predsim`.

## Online Anarchy input: latest movement state — 2026-09-02

Continuous WASD/sprint/sneak/flight is **state**, not a FIFO of packets. `applyInput` replaces `lastInput`. Each 20 TPS tick simulates that state once. `snapshot.inputSeq` is `lastInputSeq`. Skipped seqs are not simulated.

One-shot / hold edges:

- `attack` / `break_block` / `place_block` / `interact` — immediate messages
- `input.use` / `input.mining` — latest hold; `pendingUseRelease` so a coalesced bow release is not lost
- `pendingJump` so a jump pulse is not overwritten by a later packet in the same window

Client prediction still ticks every local seq. Reconciliation compares the snapshot to **last accepted pose + simTicks of the latest input state**, not to `history[N]`. Replay is remaining pred ticks after consuming `simTicks` oldest entries.

DEV: `FC_DEBUG_BOW=1` (server), `?bowDiag=1` (client).

## Online Anarchy local motion pipeline — 2026-09-02

SP and Online local presentation share one render model:

```text
Game.frame
  advanceFixedStep → leftover < FIXED_DT, ticks = 0..4
  0..4 × Game.tick
    after each tick: LocalPlayerRenderState.pushAfterTick(live pose)
  render
    sample last adjacent pair (S_{n-1}, S_n)
    alpha = leftover / FIXED_DT
    cameraPivot = sampled feet + eyeHeight
```

`PlayerController.previousPosition` is **not** the render origin (fall distance only). Interpolating `(S1, S3)` after two ticks in one rAF can move the camera **backward** relative to a high-alpha `S1→S2` frame. The last adjacent pair after two ticks is `(S2, S3)`.

Online `tick()` is `tickOnline` only (no client world sim). Each fixed step: sync `creativeFlightAllowed` from gamemode, send `input.seq` (unless DEV `predNoSend` / `predNoNet`), `predictLocalMove` = `PlayerController.tick` + `history[seq]`. The render buffer is the same object as singleplayer.

Server: `applyInput` replaces `lastInput`. Each 20 TPS tick simulates that latest state once. `PlayerSnapshot.inputSeq` is `lastInputSeq`. Client compares snapshot to last-accepted pose + `simTicks` of that latest input (`serverTick` is the checkpoint). Match → no pose write. Mismatch → restore + replay remaining pred ticks. Snap ≥ 6 copies `previousPosition = position`. Smaller corrections leave `previousPosition` for lerp.

DEV: F3 `motionProbe` (local player). `?motionDiag=1` dumps a 2 s SP/Online trace.

## Online Anarchy local prediction + urgent remesh — 2026-09-02

Local Anarchy motion is **predicted** on the existing `PlayerController`, not chased.

```text
tickOnline (20 TPS)
  syncCreativeFlightAllowed(player, summary.mode)
  send input.seq
  predictLocalMove  → PlayerController.tick + history[predTick, seq] = state AFTER tick
player_state (tick = X, physicsTicks = N, inputSeq = latest state)
  syncCreativeFlightAllowed from snapshot.gamemode BEFORE inspect
  if serverTick already acked or missing seq → ignore movement
  comparable = lastAckedState + simTicks of that latest input (scratch copies creativeFlightAllowed)
  if within tolerance → commit checkpoint, do not touch the live player
  else restore snapshot pose + replay remaining pred ticks
render
  lerp LocalPlayerRenderState previous → current (same as SP; snapshots do not drive this)
  look: applyImmediateRenderLook every frame
```

`inputSeq` is the **latest** movement seq used for this server tick (`lastInputSeq`). Packets between ticks replace `lastInput`; skipped seqs are never simulated. A second snapshot with the same seq means no newer packet arrived and lastInput was held — the client ignores that duplicate ack.

Server still owns gameplay: `WorldInstance.tickConnectedPlayers` runs the real physics; health/world/combat stay authoritative. Large corrections (≥ 6 blocks) snap `previousPosition`. Smaller corrections leave `previousPosition` for render lerp. `stepTowardTarget` remains for tests / legacy helpers only.

Reconnect: `resetPredictionBuffer` on welcome; server `inputSeqAfterReconnect()` still `-1` so a new client starting at seq 0 is accepted.

Live `block_update` / `block_batch` still apply in the WebSocket handler via `applyNetworkBlockChanges` (collision/state immediately). Visible mesh is **not** rebuilt there. `Game.queueUrgentMutationMesh` records chunk keys (edited chunk + `neighborFluidMeshOffsets`). `processWorldJobs` drains a dedicated slice (`URGENT_MUTATION_MESH_LIMIT = 3`, `URGENT_MUTATION_MESH_BUDGET_MS = 2`) with `allowPendingLighting: true` / `requireNeighborLight: false`. Ordinary streaming budgets stay `WORLD_JOB_BUDGET_MS = 4` and `WORLD_LIGHT_BUDGET_MS = 2`. The urgent mesh writes the new voxel geometry immediately. While a flood is uncommitted it samples last committed light (`World.readMeshSkyLight` / `readMeshBlockLight`, `ChunkMesher` via `bindMeshLight`), including the eight neighbor chunks. `lightVersion` bumps only when the finished job differs from those pages; that bump schedules the normal light remesh. Initial unlit chunks stay behind `lightingReady` / `lightContextReady` and are not treated as a committed view. Deferred gameplay light is a spatial queue, not one ever-growing box and not an 80 ms quiet hold. Intersecting regions merge. A running region flood keeps a sparse pin of block ids changed after it started, finishes, commits, then the next job reads the live world. Pending add-emitter work is not starved by a non-empty edit queue: the scheduler alternates at job boundaries. An in-progress add-emitter flood pins later block edits, ignores sources that arrive mid-flood, and commits that one view before the follow-up region or the next emitter batch reads the live world. Streaming may take two slices before a queued edit starts, and an edit older than 150 ms is not left behind an unlit queue. An in-progress flood is not aborted to start streaming.

DEV server hitch log: `FC_DEBUG_TICK_MS=1` warns when wall time ≥ 16 ms (`tick-ms n=… wall=… gameplay=…`). Not a production profiler.

## UI on authoritative server/player main — 2026-09-02

`GameUI` remains the only DOM/menu/HUD/container owner after the PR #22 merge. Main's `OnlineServerLiveStatus`, `InventoryContext.submitAction` and `applyAuthoritativeCursor` contracts are retained; authored UI markup and CSS wrap those contracts instead of replacing them. Online inventory clicks/recipes still become protocol actions, container snapshots still patch the open UI, and death/respawn/chat callbacks remain owned by `Game` and lifecycle.

`Game` and the shared/server layers were not redesigned by this integration. `tickOnline` remains input/presentation only, server packets remain world/inventory authority, and the PR #28 overlay plus PR #31 player/camera code stay render consumers. UI QA, player QA and breaking QA are sibling DEV-only dynamic routes in `main.ts`; no harness enters the production graph.

World deletion continues through `WorldListActions.delete`; the dialog never accesses IndexedDB directly. Its modal focus contract is now deterministic: Cancel receives initial focus, Tab/Shift+Tab are contained within both actions, Escape/Cancel/backdrop restore the previous screen handler and return focus to the Delete trigger.

## UI visual system — 2026-08-30

`src/uiTokens.css` is the single production typography/token entry point imported before `style.css`. It declares local Cyrillic/Latin WOFF2 faces for Press Start 2P and Inter plus display/UI/debug font roles, color, spacing and target-size tokens. Font binaries are static assets under `public/fonts`; their OFL records and upstream mapping are documented in `docs/FONT_ASSETS.md`. Runtime does not fetch fonts.

`GameUI` remains the only DOM UI owner. Loading creates stable label/bar/percent/detail nodes; `updateWorldLoading` patches them and ARIA progress attributes instead of replacing the screen. HUD remains a fixed-tick state projection: `hungerHudIcons` is a pure 0..20 → ten-icon mapper parallel to the existing heart/armor helpers. CSS owns responsive size only; it does not introduce a render-loop or simulation dependency.

Creative continues through `renderCreativeInventory`, `.mc-stage`, `patchCreativeDynamic`, `bindContainerChrome` and the caller's `InventoryContext.onClose`. `containerUiScaleWithClose` fits the logical panel and a minimum 44 px close target as one stage. The catalog is the only scrolling region; the reduced 166 logical-pixel Creative body is content-derived and the player hotbar follows it directly. No second inventory implementation or pointer-lock path exists.

World Select keeps the existing `WorldListActions` contract. Rows own selection state and double-click calls `load`; footer buttons call the same `back`, `create`, `load` and `delete` callbacks. The delete confirmation is an in-screen `role=dialog`; it traps focus between its actions and restores the prior Escape handler plus trigger focus when dismissed. It does not touch save storage directly.

`src/dev/UiQaHarness.ts` is an opt-in DEV adapter selected by `?qaUi=` in `main.ts`. It instantiates the real `GameUI` with deterministic inventory/world summaries and callbacks, while deliberately skipping `Game`, WebGL, simulation and persistence. This is a layout/interaction fixture, not a parallel UI or gameplay system, and is excluded from production by the `import.meta.env.DEV` branch plus dynamic import.
## Player appearance / character visual / camera — post-server integration 2026-09-02

`PlayerController` остаётся единственным simulation-authority: position — feet-center, yaw/pitch/velocity/physics обновляются fixed 20 TPS. Presentation вынесен в `src/rendering/player/`: `PlayerVisual` получает interpolated feet и render-frame live look, `PlayerVisualAnimator` хранит только visual phase/body yaw/swing, `ThirdPersonCamera` вычисляет presentation camera. Ни один из этих классов не меняет controller, movement semantics, raycast origin или save schema.

`PlayerAppearance` — data-only контракт `{ skinId, model: 'classic'|'slim', layers }` под `src/player/appearance/`; он остаётся Node-safe. Data-only skin descriptor дополнительно хранит optional `outerLayerAlpha`, но это не wire/save appearance field. Three-dependent `MinecraftSkinRegistry` живёт в `src/rendering/player/MinecraftSkin.ts`, знает built-in descriptors и кэширует `THREE.Texture` по `skinId` с ref-count; filter — nearest, mipmaps off, sRGB, clamp. Skin PNG URLs идут через существующий `TextureAtlas.url`: для `player/skins/*` virtual module `virtual:player-skin-content-hashes` (считается из `public/textures/player/skins/*.png` в Vite plugin) добавляет `?v=<sha256-16>`. Vite `define` для этой map в DEV не подставлялся, поэтому query должен идти через import, не через global. Block/item/entity URL без query. Если content-hash URL сменился, registry перезагружает image в тот же `THREE.Texture`. Будущий импорт обязан пройти `validateMinecraftSkinDimensions(64,64)` / `registerValidated`; legacy 64×32 намеренно отклоняется. `PlayerSkinGeometryCache` кэширует base/outer geometry по presentation/model/part/layer. World model использует scale `1.8 / 32`; hat inflate 0.5 model pixel, jacket/sleeves/pants 0.25 model pixel. Classic arm 4×12×4; Slim 3×12×4 плюс pivot Y 21.5 вместо 22 model pixels. Left limbs используют modern independent UV islands, не mirrored right limbs. `TexturedCuboidDefinition.faceUvFlipU` — дополнительный горизонтальный flip отдельных граней, XOR с прежним целым `mirror`. Скины ставят его только на геометрические `left` (−X) и `right` (+X), чтобы передний край бокового острова Java лежал на model front (−Z). Броня, мобы и вагонетка это поле не задают и сохраняют старый порядок UV. Front, back, top и bottom скина не переворачиваются.

`Game` владеет одним registry/cache на приложение. `GameSession.playerVisual` владеет instance material/transforms и освобождается вместе с миром; `FirstPersonRenderer` держит отдельный skin handle, поэтому texture реально общая, а смена appearance безопасна до release предыдущего handle. `ItemVisualFactory` остаётся единственным источником held geometry/material/texture для first- и third-person. Player skin material использует entity-light uniform; held item наследует тот же root light. Hurt flash меняет per-player light multiply; invisibility выключает только skin meshes, сохраняя held item и armor. `InvisibilityWorldParticles` is a pooled child of `PlayerVisual.root`, not of a skin or armor mesh. It reads the same `invisible` flag the remote pose already carries and does not add a packet. `Game` still hides that root in first person, so the world sprites do not sit on the camera. Each spawned sprite stores a world origin. After `applySeatVisualRoot`, `updateWorldParticles` converts that point back through one inverse of the current parent matrix, so translation, rotation, and scale of the moving player do not carry the old sprite along. A jump of 6 blocks or more clears the cloud and reseeds it. Eight shared swirl frame maps come from `particle/particles.png` row 8 and live for the page; each player disposes its sprites and materials, not those maps.

Camera mode — `firstPerson | thirdPersonBack | thirdPersonFront`; physical `KeyC` меняет только presentation state, F5 камеру не трогает. `THIRD_PERSON_CAMERA_DISTANCE = 4`. `availableThirdPersonDistance` делает 8 offset segment probes радиусом 0.1 через реальный `blockCollisionBoxes`, поэтому full cubes, stairs, slabs, fences, doors/chests/lantern/chain учитываются, non-solid decoration — нет. Retraction immediate, restore exponential; camera position и live look применяются каждый RAF. Front mode ставит camera перед view vector и разворачивает yaw `+π`, pitch меняет знак; input/player facing не инвертируются.

Future UI: панель «Персонаж / Скин» в главном меню использует только `Game.setPlayerAppearance()`, показывает preview тем же `PlayerVisual`, выбирает built-in skin/model. Кастомный PNG из IndexedDB по-прежнему deferred.

## Player skin catalog — 2026-10-19

Игровые скины больше не перечисляются руками в `builtinSkins.ts`. Источник файлов — `public/textures/player/skins/*.png`. `scripts/generate-player-skins.mjs` на сборке читает эти PNG, проверяет контейнер (сигнатура, CRC, 64×64, 8 бит, RGBA или indexed, без interlacing) и пишет data-only `src/player/appearance/generatedPlayerSkins.ts`. Этот модуль импортируют и клиент, и Node-сервер. Собранный сервер не открывает `public/` и не зависит от Vite. Браузер каталог по сети не запрашивает.

`builtinSkins.ts` сохраняет прежний контракт: `BUILTIN_MINECRAFT_SKINS`, `PRODUCTION_PLAYER_SKINS`, `isRegisteredSkinId`, `isProductionSkinId`, `skinDescriptor`. В конец полного списка по-прежнему добавляется DEV-скин `player_uv_test` с путём `entity/player_uv_test`. `buyer_merchant` остаётся зарегистрированным NPC и не входит в меню. `DEFAULT_PLAYER_APPEARANCE` и резервная текстура используют первый бесплатный скин `astra_06` через `DEFAULT_STORE_SKIN_ID`. Генератор допускает пустой список только для легендарной категории.

Как добавить скин:

1. Положить Minecraft Java PNG 64×64 в `public/textures/player/skins/`. Имя файла без `.png` — это `skinId`: 1–64 символа из `A–Z a–z 0–9 _ -`. Расширение только строчными `.png`.
2. Назначить этому `skinId` редкость в `src/player/appearance/skinStoreCatalog.ts`. Пока записи нет, `npm run skins:check` и production build падают с `Skin <id> has no rarity metadata.` Новый скин не становится бесплатным обычным сам.
3. Закоммитить PNG вместе с обновлённым `generatedPlayerSkins.ts` и строкой редкости.
4. Запушить изменения.
5. Пересобрать и развернуть **и клиент, и сервер**. `git push` сам по себе не обновляет уже запущенную production-игру. Пока серверная сборка старая, новый id будет отвергнут whitelist.

Редкость, целевые цены и будущие SKU живут отдельно от PNG-каталога. Порядок меню — `orderedPlayerSkins()`, не алфавит файлов. `resolveSkinActionState` решает только подпись кнопки. Серверная проверка `evaluateServerSkinEquip` описана, но `WorldInstance.setAppearance` её пока не вызывает: прямой пакет appearance по-прежнему проходит по whitelist зарегистрированных id. Покупки этим UI не защищены. См. `docs/SKIN_STORE.md`.

`npm run dev`, `npm run build`, `npm run build:server`, typecheck и test сами запускают генератор. `npm run skins:generate` перезаписывает каталог. `npm run skins:check` падает, если закоммиченный каталог не совпадает с папкой PNG; `npm run check` вызывает его до того, как остальные шаги перезапишут файл. В `npm run dev` новый или изменённый PNG обновляет каталог и content-hash URL, затем страница перезагружается. Если вотчер не сработал, перезапустите `npm run dev`.

Classic/Slim. Уже выпущенные модели зафиксированы в `src/player/appearance/playerSkinModelOverrides.json`. Для нового PNG генератор смотрит оба базовых рукава: classic занимает 16px остров, slim — левые 14px и оставляет два правых столбца пустыми. Если оба рукава согласны, модель берётся из картинки. Если острова пустые или противоречат друг другу, в каталог всё равно попадает скин с `classic`, а в лог пишется предупреждение. Тогда в `models` можно точечно указать `"skin_id": "slim"` или `"classic"`. Переключателя модели в меню нет: выбор скина ставит `defaultModel`.

Прозрачность. Тот же UV-сканер, что у `npm run assets:validate-player-skins`, ставит `outerLayerAlpha: 'translucent'` только когда промежуточная альфа лежит на внешнем слое. Пиксели вне UV остаются binary. Новая текстура `buyer_merchant` использует binary без переопределения.

Content-hash `virtual:player-skin-content-hashes` не удалён. Он по-прежнему считается из байтов PNG в Vite и добавляет `?v=` в `TextureAtlas.url` для `player/skins/*`.

Online remote players используют тот же `PlayerVisual`, что local third-person. `RemotePlayerView` is a thin Three wrapper around `RemoteInterpolationBuffer` (server-tick timeline, 100 ms delay, bounded 100 ms extrapolation then hold). Interpolated feet/yaw/pitch/velocity plus midpoint discrete sneak/sprint/onGround/invisibility feed the render-frame animator. Temporary player-placeholder `BoxGeometry` удалён. Remote lighting использует тот же `applySampledEntityLight`; server/HeadlessEntityHost не импортируют Three. Held item, legacy armor ids, `swingSeq` and `hurtSeq` arrive through additive `presentation`; legacy `presentation.armor` is ignored for armor rendering. Protocol separately carries authoritative exact armor equipment as additive `equipment?`; `RemotePlayerView` applies that server-owned snapshot state to `PlayerArmorVisual`. Appearance metadata `{ skinId, model, layers }` travels on join/welcome/`player_joined` and the rare `appearance` / `player_appearance` messages — never PNG/base64 and never on `player_state` ticks. Server validates against the data-only production whitelist in `src/player/appearance/builtinSkins.ts`. That whitelist is the generated PNG catalog, not a hand-written array, and the server persists the last allowed appearance on the existing `players.json` row.

`PlayerNameplate` is a small billboard sprite owned by `RemotePlayerView` (not hologram entities / `HologramRenderer`). It still shows display nickname + `❤ HP` from authoritative snapshot health, follows interpolated feet, hides with invisibility, fades by camera distance, and is not attached to the local first- or third-person player. Visuals reuse hologram canvas helpers: no baked background panel, `font: display` (`Press Start 2P`), world height 2× the original 0.42 plate, supersampled canvas (logical height 205 × the same 2–4 dpr scale; logical width is `max(512, measureText + stroke + 32px pad)` so a Press Start 2P nick in the 2–13 contract is not clipped), linear mag + mipmaps, nick `#fff7c2`, HP `#ff1f1f`. Head offset is `2.05`.

`PlayerChatBubble` is a second sprite on that same group. Its panel bottom sits `0.02` above the painted nickname, and extra lines grow upward. The canvas fills the same black `0.35` plate as spawn holograms (`HOLOGRAM_BACKGROUND_OPACITY`) behind the light text; the nickname and HP stay unpainted. World width and height share one logical-pixel scale so the glyphs stay square and about the same size as the nick. It is not stored in `HologramNetwork` and is not restored on reconnect. `Game` calls `showChatBubble` only from an already delivered player `chat` message, so Nearby and Clan recipients stay the server's. Text wraps at 32 columns, lives 5000 ms, and a newer line from the same player replaces it. If that line changes the canvas size, the sprite keeps its material but receives a new `CanvasTexture`; the previous GPU texture is disposed. Invisibility and `nameplateOpacity` hide it together with the nameplate. `reset` clears the text.

A real offline → online join (`connected` was false, including a new player and a stored restore) sends online mutual friends one system chat, `<ник> зашел в игру.`, with one shared `messageId` and no announcement style. A join that finds the player already `connected` does not send it. A real `disconnect` of the current connectionId sends `<ник> вышел из игры.` after `player_left`. A stale connectionId returns before that. `NotificationService` is not involved.

## Block breaking overlay — integrated 2026-09-02

`BlockBreakingOverlay` is a local visual consumer of `GameSession.miningProgress`. `WorldRenderer.setBreakingProgress(hit, progress)` is the only gameplay hook. In Online Anarchy the client continues to send mining intent through `input.mining`; `ServerGameplay.advanceMining` / `breakBlock` remain the only block-destruction authority, and the client world changes only after authoritative `block_update` / `block_batch`. The overlay never predicts or mutates a block.

Overlay geometry is independent of `ChunkMesher`. It resolves selection boxes and shape keys from the canonical Node-safe `world/blockGeometry.ts`; `rendering/specialBlockGeometry.ts` only supplies the oriented Three.js geometry wrapper. Stage changes swap a cached nearest-filter texture, while identical render-frame samples return without re-resolving block state or allocating geometry. Selection outline stays `renderOrder=10`. Production crack masks live at `public/textures/gui/destroy/` and are original Frontier art, not committed Mojang `destroy_stage_*` sheets. The current overlay is local-player only and uses the same authoritative eye/look target in all three camera perspectives.

## Glowstone / lantern / chain — 2026-08-28

Glowstone is a registry cube (`BlockId.Glowstone = 146`, `emission: 15`, glass SFX). Lantern and chain are new `renderShape` values, not a second block system. Selection/collision AABBs live in `world/blockGeometry.ts`; mesh UVs and hanger/chain planes stay in `specialBlockGeometry` and re-export the same sim boxes. `ChunkMesher.addLantern` / `addChain` write cutout geometry. Held `special_model` uses the same atlas UV rects as the world mesh. Inventory/hotbar for lantern and chain use authored `item/lantern` and `item/chain` sprites; glowstone stays a 3D cube preview.

Placement lives in `src/gameplay/useInteraction.ts` (`placeFromHit` / `placeBlockAt`) plus `world/placement.ts` support tests. Singleplayer `Game.useTargetOrItem` and Anarchy `ServerGameplay.useHeld` / `placeBlock` call that one simulation. Vertical hit only. `attachment: floor | ceiling` is stored in existing `blockStates`. `canSupportHanger` accepts a sturdy cube/slab/stair face **or** another chain/lantern so a hanging lantern continues a chain. Support integrity is the existing neighbor queue; hanging chains are not supported by the chain below, so breaking the ceiling cascades.

Light uses `BlockDefinition.emission` and the current add-emitter / region relight path. Torch stays 14. No extra per-frame scans and no lighting budget change.

Recipes live in `CRAFTING_RECIPES`. Import mapping: `blocks/glowstone.png` (1.12) with `block/glowstone.png` fallback; lantern/chain block+item sprites from 1.14+/1.16+ names. Runtime ships Faithful 32x tiles (same pack as `stone.png` / `gold_ore.png`). Generate-missing no longer paints these three.

## Creeper / fence / plants / tooltip / RU — 2026-08-28

`MobManager.syncVisual` applies generic death rotation/shrink whenever `state === 'die'`, including creepers. Fuse pulse is kind-specific idle only. `beginDeath` zeros `fuseSeconds` so a primed creeper killed by the player cannot finish fuse. `explodeCreeper` still `removeMob(..., 'explosion')` with no corpse and no death loot.

`collisionCandidateCellRange` in `world/collision.ts` is the shared player/mob broadphase helper. `MAX_BLOCK_COLLISION_Y_OVERHANG = 0.5` expands candidate minY by at most one cell so fence geometry that occupies voxel Y=n but collides to Y=n+1.5 is still queried when feet are above the cell. Fence visual boxes stay height 1; `blockCollisionBoxes` still uses `fenceLocalBoxes(..., 1.5)`. Jump velocity and `STEP_HEIGHT = 0.6` are unchanged.

Vegetation support is an explicit ID group in `placement.ts` (`isVegetationBlock`), not `renderShape: 'cross'` (cobweb stays out). Support cell is the block below. Grass/fern/flowers require GrassBlock or Dirt; DeadBush requires Sand. Integrity still uses the existing Map-deduped neighbor queue and `processSupportIntegrity` budget. Detached plants with `drop:false` do not spawn items. Water may still enter replaceable plant cells.

`SurvivalSystem.applyEffect('absorption')` sets absorption HP to `4 × (amplifier + 1)` and refreshes duration; ordinary Golden Apples therefore replenish to 4 and never stack to 8. `Game.refreshHud` reads `session.survival.absorption` regardless of game mode. `heartHud` remains presentation-only.

Item labels come from `src/i18n/ru.ts` via `requiredDisplayName`. Internal item/block IDs, recipes, saves and `/give` parsers stay English. One `.mc-item-tooltip` node plus delegated pointer events on the inventory modal replace native `title` on item slots; `patchKeyedHost` copies `data-item-tooltip` / `data-item-id` / `aria-label` without remounting the Creative catalog.

## Gameplay / UI / entity polish — 2026-08-28

`CombatSystem.FRONTIER_MELEE_VERTICAL_SCALE` (0.67) is the only vertical melee adapter. `applyKnockback` / `applyExtraKnockback` still own horizontal 1.8 constants; Y is scaled so flat apex is ~½ the previous measured height. Player and mob share these helpers. `completeMeleeAttack` slows attacker XZ ×0.6 and does not clear sprint. `PlayerController` derives `sprinting` from current input each tick; `sprintNeedsRelease` is gone.

`itemIcons.usesBlockModelIcon` routes cube + special_model block items through `special_preview`. `ItemIconRenderer` bakes a 64×64 orthographic nearest-filter preview once via `ItemVisualFactory.createItemModel` + `prepareSpecialIconPreview`, caches the data URL, and disposes temp geometry/materials. Generated items stay atlas sprites. Inventory close is a `.mc-stage` sibling to the right of `.mc-panel`; `containerUiScaleWithClose` reserves `MC_CLOSE_GUTTER`. Existing `onClose` / pointer-lock path is unchanged.

`World.raycast` accepts `geometry: 'selection' | 'collision'` (default selection). Collision uses `blockCollisionBoxes` so non-solid vegetation/fire do not stop projectiles. Player and skeleton arrows pass `{ geometry: 'collision' }`. Crosshair/mining still use selection.

`PlayerArrowManager.tryCollect` grants `ItemId.Arrow` via `Inventory.addItem` for resting player arrows (AABB overlap + pickup delay). Creative removes the entity without stacking. Full inventory leaves the projectile. Skeleton projectiles have no pickup path (Java 1.8 `canBePickedUp=0`). In-ground lifetime 60s; flying timeout remains 8s. `ArrowVisualFactory` is untouched.

`resolveStairShape` treats a perpendicular neighbor on the high/`facing` side as **outer** and the back side as **inner**, matching 3-quadrant vs 1-quadrant occupancy. `stairLocalBoxes` / ChunkMesher / collision / selection share that shape. No second stair table.

Chicken leg UV is `[29,0]` on this pack's sheet; cuboid/pivots stay ModelChicken 1.8. `heartHud.absorptionHudIcons` emits only filled/half yellow icons to the right of the 10 red hearts. Absorption effect expiry zeros leftover HP. Save stores player `absorption` + `absorptionTicks`.

## Interaction / support / input / mob polish — 2026-08-27

`world/blockGeometry.controlLocalBoxes` — AABB envelopes кнопки/рычага (те же размеры, что у mesh cuboids; без Three.js). `specialBlockGeometry.buttonSelectionBox/leverSelectionBoxes` — oriented cuboids (matrices) для ChunkMesher и outline. Existing DDA читает sim envelopes. У наклонной ручки lever небольшой неизбежный AABB envelope, не full voxel и не отдельный raycaster. `RedstoneSystem.publishSourceState` синхронизирует только изменившийся geometry state в World; source map/timers остаются authority для power. Никакого второго redstone simulation.

`placement.ts` содержит shape-keyed SUPPORT_RULES **и explicit vegetation IDs**, `supportCellForBlock`, `isBlockStillSupported`. Общие attachmentNormal и sturdy-face collision rectangles определяют поддержку decorations. Plants use the block below plus substrate sets (GrassBlock/Dirt vs Sand). `World.writeBlockRaw` и non-fluid `setBlockState` ставят dependent changed cell + шесть соседей в Map-dedupe. `processSupportIntegrity(256)` выполняется после fluid queue в world tick и после gameplay/explosions в Game; overflow/unloaded-support tickets остаются. Никакого chunk scan/generation. Material replacement удаляет старый block state. Detach применяет batch Air через прежний mesh/light path, `consumeDetachedBlocks` отдаёт события ровно один раз; Game уведомляет redstone и создаёт canonical dropped stack (включая Creative environmental drops). Plants with `drop:false` produce no item. World не зависит от renderer/drop manager. Door two-cell lifecycle не добавлялся в этот decoration contract.

`BlockDefinition.fluidDisplaceable` разрешает fluid entry в Torch/RedstoneTorch/Button/Lever/Wire/Rail независимо от ordinary placement replaceable. Water replacement атомарно занимает cell и оставляет drop event; Lava replacement оставляет cleanup event без loot. Ранее replaceable plants сохраняют fluid-entry semantics. Pressure plates/Ladder/door/solid furniture остаются barriers. Fluid scheduler/routing/delays/bucket helper не менялись.

`ArrowPhysics.EmbeddedArrowState` хранит voxel ID/coordinates, impact point чуть внутри hit и pre-impact velocity. Оба owner managers проверяют support по collision boxes после projectile raycast. Потеря support → clear inGround → residual velocity component ×random×0.2 → прежняя gravity/drag/collision. Player-fired resting arrows теперь pickable (`PlayerArrowManager.tryCollect`); skeleton arrows не добавляются в inventory. Caps player48/skeleton40 сохранены. `ArrowVisualFactory` geometry не менялась.

`PointerLockAttempt` — helper одного запроса existing InputManager: raw options first, plain один раз только NotSupportedError/legacy TypeError, generation/finished guards против stale rejection. `PointerMotionFilter` хранит16 magnitudes с running sum, отвергает non-finite и удерживает один sample только при >800 и >12×recent average после4samples; следующий comparable sample возвращает точную сумму, isolated sample отбрасывается. Ordinary movement не задерживается/не сглаживается. Acquire/release/blur/visibility сбрасывают историю. DEV input HUD обновляется4Hz, без console spam. Unknown unlock не объявляется Escape без key evidence.

Mob AI задаёт `facingYaw` и `locomotionSpeed`; recoil velocity принадлежит physics. `meleeKnockback` подавляет AI до посадки; legs/walkPhase не используют внешний импульс, skeleton retreat сохраняет взгляд на target. Interpolation сохранена. Flat vertical audit не выявил ошибки integration/step: combat Y/XZ constants не менялись.

DEV `GameplayPolishQa` импортируется только при `?polishQa=1` и seed `interaction-support-polish`. UI создаёт bounded fixture по явному клику и вызывает реальные Game/World/managers. Нет window game-state API или второй симуляции; disposal снимает timer/panel. В production import удаляется сборщиком.

## Item / arrow / placement cleanup — 2026-08-27

Authored-item ownership: `scripts/authored-item-assets.mjs` содержит source→runtime mappings и `POTION_COLORS`. `prepareAuthoredItems()` читает все обязательные источники и составляет potion PNG до любых записей. `png-rgba.mjs` — build-time RGBA8 decoder/encoder для двух фактически найденных 32×32 layers (PNG filters 0–4; unsupported format — error). Tint применяется только к overlay RGB; bottle/cork накладываются source-over, alpha сохраняется. `import-assets.mjs` больше не удаляет public/textures рекурсивно; scoped `--items-cleanup` не меняет unrelated curated textures. `generate-missing-textures.mjs` не владеет этими восемью destinations ни в normal, ни в force mode. Source assets не меняются. GeneratedItemGeometry/ItemVisualFactory и ручной first-person pose не изменены.

Arrow geometry живёт только в `ArrowVisualFactory`: пять shaft quads, четыре tip triangles, два tail feather quads, всего 18 triangles и один draw call/arrow. 64×64 entity sheet: первый 32×10 профиль смотрит в +U; wood x8..25 / y4..5, head x26..31, feathers x0..8 / y0..9. UV U идёт вдоль local +Z. Tip +0.065 компенсирует существующий collision backoff 0.035 обоих менеджеров; simulation position/velocity не меняются. `ARROW_FORWARD` общий для player/skeleton/DEV harness. Normal/fire materials используют одинаковую voxel-light обвязку, одну texture и geometry. Minecart exterior — panel UV через существующий TexturedCuboid adapter (logical 64×32); внутренний пол/стенки сохранены; geometry cache keyed by dimensions/material role.

`src/world/placement.ts`: `canUseAsPlacementAnchor(block)` разрешает solid non-replaceable hit; replaceable hit обрабатывается отдельно как same-cell replacement. `canAttachToFace(world, x,y,z, normal)` проверяет полное покрытие boundary face actual collision rectangles, не union AABB. Cube/slab/stair — разрешённые support shapes; thin decorations, inset chest, door, fence не sturdy. Game применяет проверку до записи/расхода stack: torch/button/lever/ladder — actual supporting face; wire/rail/plate/door — floor. Заменяемая vegetation не опора; attachment проверяет реальный блок под destination. Последующий polish добавил локальную support integrity для decorations (см. выше), не переписывая fluid scheduler.

Shield отсутствует в item union/registry/render categories, FirstPersonFrameState, CombatSystem и damage dispatch. Classic sword blocking — отдельное transient use-state существующего CombatSystem, не возвращение shield. Bow/block movement ×0.2; idle/axe movement ×1. `inventory/legacyItems.ts` распознаёт старый `shield` ID и превращает только этот stack в null до validation. Используется в Inventory.deserialize, World.restore chest/furnace slots, DroppedItemManager.restore. Combat.restore whitelist-ит существующие item IDs и игнорирует лишние поля старого state. Generic offhand API/storage остаётся; offhand viewmodel отсутствует.

Последующий classic combat pass заменяет melee contracts на 1.8.9: см. `MINECRAFT_1_8_COMBAT_REFERENCE.md`. Bow flight/geometry и перечисленные cleanup systems не меняются.

## Цели

Архитектура Frontier Cubes рассчитана на большую, но ограниченную browser alpha:

- детерминированная fixed-step simulation с частотой `20 TPS`;
- data-first registries вместо разбросанных switch-таблиц;
- процедурный мир, который сохраняет только изменения;
- bounded runtime systems для chunks, dropped items, mobs и projectiles;
- независимая local playability при отсутствии platform SDK;
- минимальное число production dependencies: Three.js для WebGL, Vite/TypeScript для toolchain.

Это браузерная voxel alpha с **двумя режимами мира**:

- **Singleplayer** — client-authoritative, `WorldSnapshot` via `IdbWorldStore` (IndexedDB `frontier-cubes-saves` / `worlds`).
- **Online Anarchy** — отдельный Node process. Dev: `npm run dev:server` (`vite-node server/index.ts`). Production-shaped: `npm run build:server` пишет `dist/server/index.mjs`, `npm run start:server` запускает его обычным `node`. WebSocket JSON protocol, server-authoritative world/player/blocks. Один процесс по-прежнему владеет одним миром. `server/index.ts` держит один shutdown: сигнал завершается exit 0 после save и снятия `.instance.lock`; ошибка `listen`, `uncaughtException` и `unhandledRejection` вызывают тот же `stop()` и exit 1. Второй вход в shutdown игнорируется. На одной машине три таких процесса поднимает systemd (`deploy/systemd/`, `docs/SYSTEMD.md`): пользователь `frontier-cubes`, миры в `/var/lib/frontier-cubes/worlds/<world>`, код в `/opt/frontier-cubes/current`. Смена кода — `scripts/deploy-release.sh` (`docs/DEPLOYMENT.md`): новый каталог в `releases/<id>`, атомарная ссылка `current`, SIGTERM трёх unit-ов. Каталоги миров выкладка не заменяет. `.instance.lock` с мёртвым pid следующий процесс заменяет; живой pid остаётся владельцем. HTTP `/status` открывается только после `READY` и `listen`. Nginx, TLS и несколько VPS — отдельный шаг.

Colyseus отсутствует; транспорт — `ws` + browser `WebSocket`. ECS framework по-прежнему не используется. Подробности: `docs/LOCAL_SERVER.md`.

Online Anarchy simulation host is `server/gameplay.ts` (`ServerGameplay`) plus `WorldInstance`. Both singleplayer `Game` and the server tick **`src/gameplay/GameplayKernel.ts`** for the shared system order. RMB use/placement is **`src/gameplay/useInteraction.ts`**: SP and the server share `performUseHeld` / `placeBlockAt`; hosts keep UI vs plugin/window effects. `ServerGameplay` uses `HeadlessEntityHost` and the **same** managers as singleplayer (drops, falling, mobs, minecarts, arrows, redstone, explosions) with **no Three.js**. Poses use `src/math/vec3.ts` (`Vec3` / `Vec3Like`), not `THREE.Vector3`. `VoxelWorld.deferredLighting = false` on the server; the client stays deferred. `world.onCommittedBlocks` plus `onCommittedBlockState` batch voxel **id and `BlockRenderState`** into `block_update` / `block_batch` (facing, door open, button powered, `fluidLevel` / `fluidFalling`). Initial `welcome.blockStates` already had full state; live packets used to send only `blockId`, so flowing water remeshed as source cubes. Client `applyNetworkBlockChanges` writes id then state and reuses `fluidCornerHeight` (no second fluid renderer, no client fluid tick online). Entity interest snapshots (radius 48, cap 96, **arrows/TNT first**) reuse existing visual managers via `src/net/applyEntitySnapshots.ts`. Client render uses `EntityInterpolationBuffer` (`src/net/entitySnapshotInterpolation.ts`): server tick → snapshot history → sample at `now - 80ms` between two poses. That path is **not** `interpolateVisuals(clientAlpha)` and is **not** local-player chase. `entity_event` carries hurt/death/projectile spawn-hit for the same `entityId`. Inventory clicks share `src/inventory/inventoryUiAction.ts` with the UI. Online `Game.tick()` returns after `tickOnline` and does not run local world/mob/fluid/combat/drop simulation. Online death skips the SP death screen. Every server death path (`/kill`, fall, fire, lava, TNT, mob, PvP) goes through `ServerGameplay.respawnIfDead`, which flushes `health` dead then alive. The client restores PLAYING input (`src/core/onlineRespawn.ts`) without `canvas.focus` / pointer-lock request when already locked, so a respawn blur cannot leave `tickOnline` stuck in BACKGROUND. Use is `interact` only; the server runs the shared `performUseHeld` from authoritative look + raycast. `place_block` still exists for look-validated creative/explicit coords and uses the same `placeBlockAt`.

Protocol (`shared/protocol.ts`, still version 1): client `inventory_action` / `craft` / `interact` / `attack` / `pickup` / `vehicle_input` plus `input.mining` / `use` / `vehicleForward`; server `block_batch` / `block_update` (optional `state`) / `health` / `effects` / `entity_snapshot` / `entity_event` / `command_result` / `time`. Unknown server types still reject.

Online chest/furnace/portal-chest clicks are not optimistic. The client sends `inventory_action`; the server mutates via `applyInventoryUiAction` and replies with the existing `inventory` message (`inventory` + `cursor` + `window.slots`). `applyAuthoritativeContainerSlots` writes chest/furnace slots onto the local `getChest`/`getFurnace` object **even when the GUI is already open**, and writes `portal-chest` slots onto the local player's `portalChest` — never a world chest at those coords. `applyAuthoritativeCursor` then re-paints. Opening the GUI is only for the first snapshot (`shouldOpenOnlineContainer`). Other players with the same **shared** chest/furnace window receive the same `inventory` packet (their own inventory + updated `window.slots`). Portal-chest is not a shared window: two players can open the same block and receive only their own 27 slots. No new protocol type. Player records gain optional `portalChest`; missing means empty.

Online Anarchy still applies `block_update` / `block_batch` in the WebSocket handler (`applyNetworkBlockChanges`) regardless of pause. `processWorldJobs` (deferred light + remesh) also runs while online `PAUSED` / `BACKGROUND` so dirty chunks do not wait for Continue. Kernel / `tickOnline` stay PLAYING-only. Hidden-tab RAF throttle is the browser's; we do not force 60 FPS. On hide the client sends one idle so the server does not keep walking; on resume it discards wall-clock catch-up and resyncs to the latest snapshot. Inventory overlays stay PLAYING. Entity interpolation remains in `render()`.

Singleplayer IndexedDB path is unchanged. Online never writes Anarchy to IndexedDB.

## Карта подсистем

```mermaid
flowchart TD
  Entry["main.ts"] --> Game["Game: orchestration + fixed loop"]
  Game --> Life["LifecycleManager"]
  Game --> Input["InputManager"]
  Game --> UI["GameUI"]
  Game --> Kernel["GameplayKernel.tick"]
  Kernel --> World["VoxelWorld + TerrainGenerator"]
  Game --> Render["WorldRenderer + ChunkMesher + TextureAtlas"]
  Game --> Audio["AudioManager + SFX catalog"]
  Game --> Items3D["ItemVisualFactory + FirstPersonRenderer"]
  Game --> Player["PlayerController"]
  Game --> Survival["SurvivalSystem"]
  Game --> Combat["CombatSystem + PlayerArrowManager"]
  Game --> Entities["MobManager + DroppedItemManager + MinecartManager"]
  Game --> Redstone["RedstoneSystem"]
  Game --> Save["IdbWorldStore / IndexedDB"]
  Game --> Net["AnarchyClient WebSocket"]
  Net --> Server["Frontier Cubes Server (Node)"]
  Server --> WorldInst["WorldInstance + ServerGameplay"]
  WorldInst --> Kernel
  Server --> Persist["FsWorldStore / server/data/worlds/anarchy"]
  Game --> Platform["YandexGamesService"]
  World --> Blocks["Block registry"]
  UI --> Inventory["Inventory + crafting"]
  Player --> World
  Entities --> World
  Redstone --> World
  Combat --> Entities
  Save --> Serialized["WorldSnapshot schema v1"]
```

Главный принцип: `Game` соединяет системы, но правила blocks/items/crafting, player physics, survival formulas и entity simulation остаются в отдельных модулях, которые можно тестировать без WebGL UI.

## Boot и владение ресурсами

`src/main.ts` находит canvas/UI roots, создаёт один `Game` и запускает `initialize()`.

Во время initialization параллельно:

1. открывается IndexedDB;
2. инициализируется Yandex SDK либо local no-op path;
3. строится runtime texture atlas из whitelist-файлов `public/textures`.

После этого показывается интерактивное главное меню и вызывается platform loading-ready marker. `Game` владеет renderer, scene, camera, lifecycle, audio, input, save и platform adapters. Объекты конкретного мира собраны в `GameSession` и освобождаются при выходе/смене мира.

## Fixed loop и порядок tick

Render loop использует `requestAnimationFrame`. `advanceFixedStep()` ограничивает raw delta `MAX_FRAME_DELTA = 0.25 s` и не выполняет больше `MAX_CATCH_UP_TICKS = 4` simulation ticks за кадр: избыток времени отбрасывается, чтобы stall 300 ms не разгонял spiral of death. Пока accumulator ≥ `FIXED_DT = 0.05 s`, выполняется simulation tick. Локальный игрок интерполируется через `LocalPlayerRenderState` (соседняя пара завершённых pose, `alpha = leftover / FIXED_DT`). Камера, мобы, drops, arrows и TNT интерполируются между previous/current simulation snapshots.

Simulation продвигается только в lifecycle state `PLAYING`. `LOADING_WORLD` готовит initial radius без player physics, mining и pointer lock. Container GUI (Survival/Creative inventory, chest, furnace, crafting table, Recipe Book) **не** является pause: мир остаётся в `PLAYING`, tick продолжается, а player gameplay input блокируется отдельно (`gameplayModal.ts`). Настоящая остановка simulation — Pause menu (`Esc` → `PAUSED`) и platform/background/ad/death. Furnace burn/cook всегда идёт через `VoxelWorld.tickFurnaces()` в общем world tick, без UI-таймера. Онлайн-клиент мир не тикает: сервер после physics tick шлёт зрителям открытой печи `furnace_sync` (слоты, `burnTime`, `burnTotal`, `cookTime`). Мировой огонь — отдельный канал без слотов: `furnace_lit` на переходе `burnTime` через ноль, `welcome.furnacesLit` при входе и `chunk_data.furnacesLit` при загрузке столбца. Клиент пишет прокси `burnTime > 0` и вызывает тот же `syncFurnaceEmission`. `ChunkMesher` не менялся. Клики по-прежнему идут через `inventory`. Стрелка прогресса читает `cookingTimeTicks` текущего `SmeltingRecipe`, пламя — `burnTime / burnTotal`. Топливо зажигается только если выход может принять результат; `LavaBucket` оставляет `Bucket` в слоте топлива.

### GameplayKernel

`src/gameplay/GameplayKernel.ts` is the shared simulation **order**. It does not reimplement physics, fluids, mobs, or combat. Hosts (`Game` for singleplayer, `ServerGameplay` + `WorldInstance` for Anarchy) pass existing manager methods.

**In the kernel:** `world.tick` (time, scheduled, fluids, support, furnaces — once), falling, player physics, player actions (SP targeting; server mining/use is inside the players hook), projectiles, vehicles, mobs, mob events, optional SP post-explosion support, drops, redstone, explosions.

**Not in the kernel:** DOM, Three.js meshes, WebSocket, IndexedDB, filesystem, audio, HUD, interpolation, protocol. Online `Game.tickOnline` still skips the kernel (server is authoritative).

**Daylight:** `src/gameplay/daylight.ts` `daylightFactor(timeOfDay)` is the only curve for sky, mob spawn/sunlight, and server mob updates.

**Debug:** `?debugTick=1` appends the last kernel order to F3. Server `FC_DEBUG_TICK=1` appends the same order to the existing 200-tick log line (no per-tick spam).

Текущий tick логически выполняет:

```text
world.tick
↓ falling
↓ players (physics + survival)
↓ playerActions (SP use/mine overlay)
↓ projectiles
↓ vehicles
↓ mobs
↓ mobEvents (drops/damage/enqueue explosions; SP may drain queue)
↓ preDropSupport (SP only)
↓ drops
↓ redstone
↓ explosions (drain queue)
```

Host extras after a completed kernel tick: SP autosave/HUD; server riding snapshot flush, `block_batch`, `player_state`, `entity_snapshot`.

Такой порядок даёт простой детерминированный каркас, но не заявляет bit-exact vanilla ordering.

### Shared interaction (Phase 2)


`src/gameplay/useInteraction.ts` is the shared **use and placement simulation**. It does not own UI, audio, plugins, or networking.

```text
              performUseHeld / placeBlockAt
                         │
              ┌──────────┴──────────┐
              │                     │
         Game (SP)            ServerGameplay
              │                     │
     toasts / SFX / UI      events / window / dirty
```

**In the module:** empty-bucket pickup, use-target blocks (when closer than a cart), food/bow start, flint, TNT-cart, minecart-on-rail, nearby cart mount, filled bucket, placement (anchors, lantern/chain support, slab merge, facing/attachment).

**Hosts:** SP `Game.useTargetOrItem` (online: send `interact` only). Server `useHeld` (no hit: raycast from look) and `placeBlock` (look-validated cell → `placeBlockAt`). `world/placement.ts` remains the support/anchor tests.

**Not here:** combat/mining, GameplayKernel order, protocol. EntityHost is Phase 4 (below).

### Shared block geometry (Phase 3)

`src/world/blockGeometry.ts` is the simulation source for local AABBs, neighbor stair/rail/fence resolution, attachment normals, slab/stair/lantern/chain/door/ladder/torch/button/lever boxes. No Three.js, meshes, materials, or textures.

```text
                SIMULATION GEOMETRY
                       │
             ┌─────────┴─────────┐
             │                   │
           SERVER              CLIENT
             │                   │
        collision/AI       mesh generation
        raycast            visual geometry
        placement
```

`src/rendering/specialBlockGeometry.ts` imports those definitions for torch matrices, selection outline, and lantern/chain mesh UVs, and re-exports the sim functions so ChunkMesher / ItemVisualFactory stay on one table. Collision, selection, placement, `useInteraction`, ladders, rails, `Game`, and `ServerGameplay` import `world/blockGeometry` directly.

Rendering still wraps `facingVector` / `attachmentNormal` as `THREE.Vector3` for outline tests; simulation uses plain `{x,y,z}`.

**Not here:** moving renderer folders, protocol, GameplayKernel order. EntityHost is Phase 4 (below).

### Shared entity host (Phase 4)

`src/entities/EntityHost.ts` is the rendering seam for entity managers. Simulation (spawn, physics, AI, damage, serialize) talks to the host instead of constructing Mesh / Geometry / Material.

```text
                ENTITY SIMULATION
                       │
             ┌─────────┴─────────┐
             │                   │
          SERVER               CLIENT
             │                   │
        no rendering        EntityHost
                            Three.js
```

- **Server:** `HeadlessEntityHost` — all `create*` return `undefined`. `ServerGameplay` does not construct `ItemVisualFactory` or a dummy entity scene. `RedstoneSystem` takes `{ host }` (`HeadlessEntityHost` on the server); primed TNT has no mesh. Fuse pulse lives on `ThreeEntityHost.pulsePrimedTnt`.
- **Client:** one `ThreeEntityHost` on `Game.scene`, sharing first-person `ItemVisualFactory` / `ArrowVisualFactory` (`owns*Visuals: false`). Lazy voxel / minecart / item / arrow factories so wrapping a Scene for one manager does not eagerly build unused meshes.
- **Managers:** accept `EntityHost`. Production Game and the server pass a host. Tests that still pass `new THREE.Scene()` go through `resolveEntityHost` plus Vitest `tests/setupClientEntityHost.ts` (`registerLegacyEntityRootWrapper`). `src/entities/index.ts` does **not** re-export `ThreeEntityHost` / `mobModels` so `server/gameplay.ts` cannot load renderer code through the barrel.
- **Stay in sim:** `Vec3` pose/velocity, kernel order, Phase 2 useInteraction, Phase 3 blockGeometry, serialize/restore.
- **Stay in ThreeEntityHost:** `ItemVisualFactory`, `ArrowVisualFactory`, `MinecartVisualFactory`, `VoxelVisualFactory` / `createMobModel`, fire overlay, sampled entity light, primed-TNT mesh.

**Not here:** second MobManager, moving `src/rendering/` folders, EntityHost as a gameplay loop, protocol, persistence/RNG/plugins.

Death pose is **not** a 20 TPS network animation. Server/sim `MobEntity.deathSeconds` still advances on the fixed tick for `finishDeath` / `shouldKeepRemoteDeath`. Client-only `deathVisualElapsed` advances from `Game.frame` via `MobManager.advanceDeathVisuals(rawElapsed)` (one pass over living mobs, same loop as shared fire animation). `ThreeEntityHost.syncMob` still uses the existing curve (`deathSeconds / 0.7` → `rotation.z = progress * π/2`, `scale = 1 - progress * 0.25`); the field is fed render elapsed when the visual clock is active. `applyAuthoritativeDeath` / `beginDeath` arm that clock once. Entity interpolator samples base x/y/z/yaw; death visual transform is applied after that pose.

### Shared persistence port (Phase 5)

Simulation talks to `WorldSnapshot` + `WorldStore`. Adapters own IndexedDB vs filesystem. GameplayKernel / useInteraction / blockGeometry / EntityHost / protocol are unchanged.

```text
             WorldSnapshot (schema v1)
                       │
             ┌─────────┴──────────┐
             │                    │
        IdbWorldStore        FsWorldStore
             │                    │
     frontier-cubes-saves   server/data/worlds/<id>/
```

- **Snapshot:** `src/save/types.ts` `WorldSnapshot` (alias `SerializedWorldState`). `WORLD_SCHEMA_VERSION = 1`, independent of protocol version and schematic `importVersion`.
- **Player:** SP `player: SerializedPlayerState`. Server roster `players?: Record<id, SerializedPersistedPlayer>` (filesystem `players.json`).
- **Entities:** existing manager `serialize()` blobs (drops, mobs, minecarts, falling, redstone). No meshes, interpolators, `deathVisualElapsed`, hurt flash.
- **Store:** `load` / `save` / `exists` / optional `delete` / `list`.
- **IDB:** database name and store key unchanged. `SaveService` remains the IDB engine; `IdbWorldStore` parses/validates.
- **FS:** still `meta.json` + `world.json` + `players.json`. Mapper `snapshotToFsRecords` / `fsRecordsToSnapshot`. Writes are queued; files use temp+rename; `world.json`/`players.json` then `meta.json`.
- **Empty vs corrupt:** missing `meta.json` → `null` (create). Existing corrupt/incomplete files throw `PersistenceError` — no silent procedural overwrite.
- **Import:** `npm run server:import` is dump JSON **or** `.schem` (existing `importAnarchySpawn`) → `FsWorldStore.save`. Not startup. `--force` + backup if the world already exists.

### Shared RNG + lighting adapters (Phase 6)

Simulation must not call `Math.random()` directly. Visuals may.

```text
RandomSource.next()  →  SYSTEM_RANDOM (Math.random under the adapter)
                     →  seededRandomSource(seed)  (tests)
```

- **Interface:** `src/gameplay/random.ts` `RandomSource` / `RandomFn`. Helpers: `rollDropCount` / `rollBlockDropCount`, `dropScatterVelocity`, `nextIntInclusive`.
- **Live hosts:** `Game.simRandom` and `ServerGameplay.random` are `systemRandomFn`. Injected into `MobManager`, `PlayerArrowManager`, explosion queue, block-drop counts, drop scatter. Default manager fallback is also `systemRandomFn`, not a second `Math.random` site.
- **Not here:** reseeding live Anarchy/SP from the world seed (would change spawn/loot). Terrain stays on `mulberry32` / `hashCoords` in `Generator` / `noise.ts` — coordinate-hashed, not the tick stream.
- **Visual/identity:** `potionParticles.ts`, `AudioManager` pitch/variant, `SaveService` world id / default seed still use `Math.random` / `crypto.randomUUID`.

Lighting **mode** is a host concern. Flood implementation stays in `LightEngine`.

```text
deferred (Game)     → queue dirty regions → processDeferredLighting(budget)
immediate (server)  → setBlock relights before return; processDeferredLighting = 0
```

- `LightingAdapter.lightingModeOf(world)` reads `VoxelWorld.deferredLighting`.
- Client `Game.runLightingJobs` calls `processDeferredLighting` with existing `WORLD_LIGHT_BUDGET_MS = 2` (loading 8). Do not raise the playing budget.
- Server never runs the client scheduler. `deferredLighting = false` as before.
- Simulation queries (`combinedLight`, `getDirectSkyLight`, `sampleVoxelLightLevels`) are re-exported from `world/lightingState.ts`. Shader compose stays in `rendering/worldLighting.ts`.
- Lateral sky (`LATERAL_SKY_RADIUS = 14`), typed ring queue, and flood caps are unchanged.

Online entity **visual** light is a client host concern. `MobManager.update` still samples light every sim tick in Singleplayer. The Anarchy client does **not** run that tick, so `syncVisual` / interpolate must apply `EntityHost.applyLight` every visual refresh — not only when `hurtFlashSeconds > 0`. Spawn may sample an unloaded or unlit deferred chunk; later interpolate re-samples once LightEngine has filled the arrays. Hurt flash tints that already-correct sample; it is not the initializer. Drops, falling blocks, arrows, minecarts, and primed TNT follow the same visual-sync contract. Server `HeadlessEntityHost.applyLight` stays empty.

### Tooling split (Phase 7)

Formal compile/import boundaries. Gameplay systems were not rewritten.

```text
SHARED SIMULATION (Node-safe)
  GameplayKernel, useInteraction, blockGeometry,
  VoxelWorld, EntityHost (headless), WorldSnapshot,
  RandomSource, LightingAdapter, Vec3
        │
        ├── CLIENT  (DOM, Three, Vite, IndexedDB, UI, input)
        └── SERVER  (Node, fs, WebSocket, HeadlessEntityHost)
```

**Forbidden:** shared → Three / DOM / IndexedDB / `window` / WebSocket / `fs`. Server → `src/rendering/**`, `src/ui/GameUI`, `src/core/Game`, `three`. Client may import all of the above.

**TypeScript configs**

| Config | Role |
| --- | --- |
| `tsconfig.json` | Compatibility umbrella (`npm run typecheck` / `tsc --noEmit`). Still includes DOM. |
| `tsconfig.sim.json` | Shared simulation. `lib: ES2022`, no DOM. `types: node` plus `types/sim-globals.d.ts` for `performance` / `structuredClone` / fetch / Web Streams. Excludes `ThreeEntityHost`, `mobModels`, `voxelVisuals`, `LegacyModel`. |
| `tsconfig.client.json` | Browser client: `src/**` + protocol. DOM + Vite. |
| `tsconfig.server.json` | `server/**` + protocol. Node types. No DOM lib. Follows imports into shared sim only. |

**Commands:** `npm run typecheck:sim` / `typecheck:client` / `typecheck:server`. `npm run check:boundaries` is a grep/import scan (`scripts/check-import-boundaries.mjs`). `npm run smoke:sim` loads kernel/interaction/geometry/snapshot/RNG/host under a Node loader that **throws on `three`**. `npm run smoke:server` starts Anarchy, ticks, mutates, persists, stops.

**Input:** `MoveInput` (`src/input/MoveInput.ts`) is the shared sample. `KeyboardEvent` / `MouseEvent` stay in `InputManager`. `LifecycleState` lives in `src/core/lifecycleTypes.ts` so the server can import `onlineSession` sequence helpers without `document` / `window`.

**Intentional leftovers:** `src/ui/recipeBook.ts` and `src/ui/containerInteractions.ts` are Node-safe inventory logic that lives under `ui/` because `inventoryUiAction` already used them. They are in the sim config. They are not `GameUI`. `src/net/` and `shared/protocol.ts` are the protocol adapter, not simulation.

### Plugin platform (Phase 8)

Plugins are **server-only**. Shared simulation stays free of `PluginManager`.

```text
SHARED GAME CORE
  GameplayKernel (tick order)
  useInteraction (allowPlace / allowInteract / onPlaced)
  VoxelWorld / combat / inventory
        │
        │  semantic results (not renderer events)
        ▼
ServerGameplay / WorldInstance   ← plugin event adapter
        │
        ▼
EventBus  ──►  Plugins (ServerAPI)
        └──►  Network (ordinary protocol; no plugin packets)
```

`src/gameplay/simulationEvents.ts` is the shared catalog + `SimulationEventSink`. Singleplayer uses `IGNORE_SIMULATION_EVENTS`. `server/pluginEventAdapter.ts` maps names onto `server/events.ts`. `ServerGameplay` emits pre-events before mutation and post-events after. Shared code does not import `PluginManager`.

Plugins load from `server/plugins/` after the world is READY. A missing directory is fine. Failed plugins are isolated. The canonical `/hello` example lives in `server/plugin-examples/` and is not auto-loaded; copy it into `server/plugins/` or set `FC_EXAMPLE_PLUGIN=1`. Core Anarchy plugins (permissions, TPA, spawn, home, friends, trade, menu, back, RTP, claims, holograms, wand, world-events, AutoMine, Economy, Auction House, Clans, Buyers, Duels, Kits) are registered from `server/builtin-plugins/` unless `FC_NO_BUILTIN_PLUGINS=1`. Lifecycle, API, cancellation, and the trusted-code model: `docs/PLUGINS.md`.

**Not here:** bidding auctions. Homes, TPA, claims, holograms, wand, world-events, AutoMine, Economy, Auction House, Clans, Buyers, Friends, Trade, and Kits **are** the current Anarchy plugin pack.

**Tests:** default Vitest environment remains Node (unchanged). Client visual tests import Three and use `setupClientEntityHost.ts`. Shared packs: `npm run test:sim`. Server: `npm run test:server`.

## Lifecycle

`GameLifecycleManager` использует состояния:

```text
LOADING → MENU → LOADING_WORLD → PLAYING ↔ PAUSED
                         ↓
                        DEAD
PLAYING → AD / BACKGROUND → controlled resume
```

`LOADING_WORLD` держится, пока `initialAreaReady` не подтвердит generate+light+mesh в квадрате render distance вокруг spawn (новые миры и load save). Progress bar — weighted milestones (`worldLoading.ts`), не fake timer. Pointer lock `canCapture` только в `PLAYING`. На входе в `PLAYING` audio возобновляется и Yandex `GameplayAPI.start()` вызывается idempotently. В остальных states simulation/audio останавливаются и вызывается `GameplayAPI.stop()`. Background также инициирует save. Platform `loadingReady()` остаётся boot-time и не подменяется world overlay. Открытый container не переводит lifecycle из `PLAYING`, поэтому audio/GameplayAPI не стопаются вместе с GUI.

Текущая state machine хранит только одно предыдущее состояние. Для production желательно перейти к набору независимых pause reasons, чтобы user pause, platform modal и visibility не могли ошибочно отменить друг друга.

## Audio

`AudioManager` (`src/core/AudioManager.ts`) is the only runtime audio authority. It lazy-creates `AudioContext` on user gesture, fetches `public/audio/sfx/*.mp3` once, decodes to cached `AudioBuffer`s, and plays one-shots through `play` / `playAt` / `playBlock`. Gameplay uses `SoundEventId` (`src/audio/soundEvents.ts`); it never names files. The production files are the curated mono MP3 pack from `scripts/import-sound-pack.mjs`, not the procedural generator.

Block hit/break/place/step share six `soundGroup` families (stone/wood/dirt/sand/wool/glass) with pitch/volume profiles. World events use a cheap PannerNode (`equalpower`, linear distance) and skip past `maxDistance`. Player-local: eat, drink, pickup, hurt, bow shoot, and the player's own footsteps via `playBlock(..., { positional: false })`. Catalog `block.step.*` stays positional so future mob steps can pan. Voices are one-shot: create → play → disconnect. Buses cap overlapping hits/steps; explosion has higher priority. `playTone` remains DEV fallback only.

Pause/mute/masterVolume and Yandex lifecycle still suspend the context outside `PLAYING`. Missing files warn once in DEV and stay silent in production. Minecraft Java sounds stay in `.local/minecraft-reference-audio/` (gitignored) and are not part of the build. See `docs/AUDIO_ASSETS.md`.

DEV `?audioDebug=1` mounts a bottom-left overlay of decoded buffer count, context state, and recent `SoundEventId` plays. F3 includes an `SFX` line. Production builds omit the overlay.

## Data registries

### Blocks

`src/blocks/types.ts` определяет stable numeric `BlockId` и data contract: hardness, collision/light `opaque`, independent `occludesFaces`, `renderLayer`, `renderShape`, tool, tier, drops, textures, emission, flammability, gravity, liquid, replaceability, redstone power, contact damage и `soundGroup` (material SFX family).

`src/blocks/registry.ts` является canonical block catalog. Он строит индексы по numeric ID и string key, валидирует uniqueness и автоматически создаёт block items для definitions, которые не отключили `hasItem`.

Numeric IDs лежат в chunk arrays и saves. Их нельзя переиспользовать для другого блока без migration.

### Items и inventory

`src/items/registry.ts` содержит discriminated unions для block/resource/food/tool/weapon/armor. Max stack, durability, tool stats, food values и equipment constraints приходят из definition, а не из UI.

`Inventory` владеет 36 ordinary slots, armor record и off-hand. Все getters возвращают clones, поэтому внешняя система не может тихо изменить внутренний stack. Serialization валидируется при restore.

### Crafting и smelting

Recipes в `src/crafting/recipes.ts` поддерживают exact item, `anyOf` и tags. Matcher нормализует occupied bounds, умеет shifted/mirrored shaped recipes и shapeless backtracking, возвращая consumption plan.

`craftOnceByRecipeId(inventory, recipeId)` — атомарный one-craft без grid: lookup рецепта, проверка ингредиентов (slots + offhand, не armor), trial consume + remainders + output, иначе `unknown` / `missing` / `full` без мутации. Клиентское меню крафта и Anarchy `inventory_action.craft_recipe` используют этот путь. Верстак по-прежнему кладёт рецепт в 3×3 через `action: 'recipe'` и забирает результат click `result`.

`VoxelWorld.tickFurnaces()` использует те же `findSmeltingRecipe()` и `getFuelBurnTicks()`, что data layer и tests. Iron/gold, glass, charcoal и raw foods проходят через один canonical registry; output count, cooking time и max stack берутся из definitions.

## World model

### Chunks

`Chunk` хранит blocks в плотном `Uint16Array` длиной `16 × WORLD_HEIGHT × 16` (`WORLD_HEIGHT = 256`, `Y 0..255`). Индекс:

```text
index = y × 16 × 16 + z × 16 + x
```

`WORLD_HEIGHT` в индекс не входит: старые save deltas по linear index остаются валидными после увеличения высоты. Lighting arrays (`skyLight` / `blockLight`) того же размера. Generator заполняет только `0..max(surface, sea)`; `Chunk.occupancyTop` ограничивает sky fill, emitter scan, fluid activation и mesher, чтобы пустой столб Y=85..255 не стоил как полный мир. `WORLD_LIGHT_BUDGET_MS = 2` не поднимается из‑за высоты.

Schematic import живёт в `src/world/import/` как DEV/offline library (NBT + Sponge `.schem` + Minecraft→Frontier mapper). `jungle_log` / `jungle_wood` → `oak_log`; `cocoa` → Air; прочие unknown → `diamond_block`. **Production `Играть онлайн → Анархия PvP` не читает IndexedDB и не вызывает importer на старте.** Клиент коннектится к `ws://127.0.0.1:2567`. Сервер владеет world id `anarchy`, seed `anarchy-spawn-v1`, filesystem persist. Если server data пустой — procedural create + `estimateWorldSpawn`, без `.schem`. Явный перенос карты: `npm run server:import -- frontier_spawn2.schem` (или `--schem`) через тот же `importAnarchySpawn`; JSON dump тоже принимается. `openAnarchyWorld()` сохранён для тестов/legacy IndexedDB path и **не** вызывается из UI connect.

`VoxelWorld` переводит world coordinates в chunk/local coordinates через floor division и positive modulo, что корректно работает с отрицательными X/Z.

Online local motion: the Anarchy client **does** run `PlayerController.tick` for the local player as prediction (same 20 TPS, no kernel / world / falling / damage). It does **not** hard-assign `player.position` from every `player_state` and does **not** exponentially chase X/Y/Z. Server simulates at 20 TPS from `lastInput`; snapshots carry `inputSeq` so the client can compare the predicted **pose** at that seq (`src/net/localPlayerPrediction.ts`). Matching xz/y acks leave the live player untouched (velocity/onGround/flying disagreements are logged, not rewound). Pose mismatches restore that pose and replay only later seqs. Snapshots are applied at the start of the next client tick, not in the WebSocket callback. Mouse look is applied from `InputManager` every frame (`applyImmediateRenderLook`). Local block pick / bow use `localInteractionAim` (player eye + that same live look) so the outline matches the crosshair between 20 TPS ticks. `PlayerController.yaw/pitch` still update on the fixed tick for physics. Remote interpolation (`RemotePlayerView` / `RemoteInterpolationBuffer`) samples a server-tick timeline 100 ms behind the estimated latest tick and is never applied to the local id. Other network entities keep the arrival-time delay model (`EntityInterpolationBuffer`, ~80 ms) onto existing meshes; `MobEntity.networkRenderPose` is visual-only so hitboxes keep the latest snapshot. A resumed Anarchy session (same `sessionToken` after quit / Singleplayer / re-join) resets server `lastInputSeq` and the client prediction buffer so a new client starting at seq 0 is not treated as stale. `AnarchyClient` generation + current-client identity drop leftover websocket callbacks.

`GameLifecycleManager` enters `BACKGROUND` on real tab hide. `window.blur` does **not** pause while the tab is visible and the pointer is locked, a lock request is pending, or an online respawn restore guard is active — even if `document.hasFocus()` is briefly false. That was the post-death WASD stall: look still rendered, `tickOnline` did not run. Pointer-lock acquire resumes PLAYING before deciding whether the lock is legal. Online hide also sends one idle input and, on return to PLAYING, resyncs local movement to the latest authoritative snapshot so a frozen tab cannot phase-shift prediction.

### Generation

`TerrainGenerator` хеширует строковый seed и использует собственные value-noise/fBm helpers (`smoothstep` для mountain mask). Worldgen V2 выбирает biome из прежних dryness/climate полей в строгом порядке: `dryness > 0.24 → desert`, иначе `climate < -0.36 → snowy_plains`, иначе `climate < -0.14 → forest`, иначе plains. Канонические коды `Chunk.biomeCodes`: plains 0, forest 1, desert 2, snowy_plains 3; `biomeCode()`/`BIOME_CODES` — единая exhaustive mapping для generator, mesher и tests. Column height:

```text
legacyHeight = clamp(BASE(66) + broad×4 + detail×1.5×biomeDetail + hills(0–8) + mountainMask×amp(10–20), LAND_MIN_SURFACE=58, MAX_GENERATED_SURFACE=84)
height = applyHydrologyHeight(legacyHeight, hydrologyAt(seed, x, z))  // identity when waterMask=0
```

Mountain mask — low-frequency fBm (`x/260`) с `smoothstep(0.16, 0.46)`, поэтому возвышенности широкие и пересекают несколько chunks. Biome влияет на surface/material/vegetation и только на detail amplitude, не на macro height, чтобы не было cliff на границах. Snowy deliberately наследует прежний cold-forest `biomeDetail = 1.05`: новый biome не меняет base/hills/mountains/cave noise этих координат. Above-sea snowy column имеет `SnowBlock + Dirt×3 + Stone`; flooded column получает `Ice` только на `SEA_LEVEL`, а нижние water layers остаются `Water`.

Chunk pipeline: terrain+caves → lava ponds → ores → cave deposits → surface decoration → sugar cane → wild gourds. Первый pass заполняет bedrock (`Y 0–2`), world-wide Stone cap (`Y=3`, `BEDROCK_COVER_DEPTH = 1`), stone/top layers/water и вырезает ridged 3D caves (world-coordinate noise, не per-chunk RNG; `minCaveY = 4`). Lava ponds остаются маленькими irregular basins depth 1–3 со shrink/reject open waterline and cave-edge drops via deterministic `terrainSolid`; “missing chunk = wall” не используется. Ores и namespace `numericSeed + 991` не менялись: coal/iron/gold/redstone attempts ×2, diamond `veins: 1` + `extraVeinChance: 1/3`, Titanium rule/Y/size прежние.

`generateCaveDeposits` идёт после ores и использует отдельную 3D world-space lattice `12×10×12` с hash namespaces `12101..12110`. Candidate ellipsoid сначала фильтруется как natural Stone с 6-neighbor natural cave Air, затем берётся largest connected component и deterministic connected cap: Gravel 6–18, Clay 4–10. Фактическая запись заменяет только всё ещё существующий `BlockId.Stone`, поэтому ore/lava/water/dirt/sand/snow/cap/bedrock не могут быть затёрты. Диапазон Y 14–54 отделён от lava surface ≤12; fluid adjacency дополнительно отклоняется. Gravel candidate обязан иметь natural Stone снизу, а при записи — solid non-fluid support, поэтому generation не запускает falling cascade. Neighbor lattice cells проверяются до границ эллипсоида, поэтому patch может продолжаться через chunk seam и не зависит от порядка materialization. Plan/column caches bounded до 512/8192 entries; non-intersecting jitter plans отсекаются до cave sampling.

Обычный carve только при `y ≤ min(surface в 3×3) - CAVE_ROOF_DEPTH` (`4`): noise не доходит до surface и не вытекает 1×1 на склоне. Итоговые height/biome каждого столбца сохраняются в `Chunk.surfaceHeights`/`biomeCodes`, чтобы mesher не повторял noise sampling для каждого видимого face. Высоты соседей для крыши берутся из предвычисленной карты chunk+halo. Decoration имеет фиксированные 10 tree/cactus candidates на chunk, но chance и surface validation определяются biome каждой candidate column: forest 0.55 с deterministic equal-thirds Oak/Birch/Spruce, plains 0.10 Oak, desert 0.05 cactus, snowy 0.02 Spruce. Snowy plant pass пуст. `placeTree` сначала валидирует весь видовой shape (Oak 4–5 wide, Birch 5–7 slim, Spruce 6–8 tiered) и не перетирает non-replaceable blocks.

Новый spawn (`collectSpawnColumns`) ранжирует plains → forest → snowy → desert явными penalties `0/18/42/80` вместе с mountain/distance, без generation hitch на create. DEV `?worldgenDebug=1` показывает `surfaceY` / `mtn` / `hills` / `cave` / `cap` / `blk`; `?qaBiome=snowy_plains`, `?qaFrozenWater=1` и `?qaWorldgenDeposit=gravel|clay` дают render-level Worldgen V2 QA.

Генератор не читает browser state или wall clock, поэтому базовый terrain воспроизводим по seed. Tick simulation (loot, explosions, mob spawn/AI, arrow spread) идёт через `RandomSource`; live hosts use `SYSTEM_RANDOM`, so they are not replay-deterministic unless a test injects `seededRandomFn`. Visual particles/audio keep `Math.random()`.

### Modifications и block entities

При `setBlock(..., record = true)` изменение сохраняется в:

```text
Map<chunkKey, Map<linearBlockIndex, BlockId>>
```

При повторной генерации chunk delta накладывается поверх base terrain. Chest/furnace states хранятся отдельно по world block key `x,y,z`. Redstone сохраняет только source/primed-entity state, а derived wire power пересчитывает после restore.

- Scheduled block queue ограничена, за tick обрабатывается bounded число updates. Gravity-блоки ставят falling-block spawn вместо телепорта.
- Fluids (`src/world/fluids.ts` + `src/world/fluidSurface.ts`): source (`fluidLevel` 8) и flowing (1–7, optional `fluidFalling`). Water delay 5 ticks / horizontal decay 1 (до 7 клеток); lava delay 30 / decay 2 (до 3). Сначала вниз, потом в стороны. Horizontal slope routing строит один маленький reverse-distance field в reusable typed arrays: Manhattan-local radius после initial cell = 4 для water / 2 для lava, source-cell закрыта, solid/unloaded cells непроходимы, путь может поворачивать. Из четырёх initial directions выбираются только minimum-cost, ties сохраняются; если drop не найден, spread обычный четырёхсторонний. Это не общий pathfinder и не volume cap. Уже заполненная falling-cell снизу всё равно удерживает down-priority, поэтому водопад не создаёт mid-air umbrella; на support нижний range снова получает source-strength semantics. Очередь cap 2048, до 48 updates и `FLUID_JOB_BUDGET_MS = 1.5` за tick, с dedupe (`fluidKeys`) и no-op writes. Simulation level и render corner height разделены: `fluidCornerHeight(world, cornerX, y, cornerZ, type)` детерминирован в world-space; source/falling удерживают поверхность сверху. Same-fluid internal vertical faces не рисуются. Writes через `applyBlockBatch` с `deferLighting` и без neighbor schedule. Air↔water and lava material changes enqueue bounded lateral-sky recompute. Fluid-level-only — remesh, не relight. `processLighting` resumes active work; queued edits acquire a free lane before further initial chunks. Distant fluids (chebyshev > min(meshRadius, 2)) остаются в очереди, но не исполняются. Смешение: lava source ↔ water → obsidian на клетке лавы; flowing lava ↔ water → cobblestone. Старые saves без state = source. Worldgen не сыпет одиночную пещерную лаву и не заливает cave air до Y 12: lattice pond attempts (`LAVA_POND_CELL = 16`) с ellipse+noise footprint, basin в cave floor, surface ниже Stone shore, depth 1–3, interior sources без enqueue. Flowing lava не создаёт новые source blocks.

Каждый chunk хранит два `Uint8Array` света, `skyFilterHeights` (256 column frontiers), `skyReady` / `skyLateralReady` / `blockLightReady`, transient `lightPending`, and `lightVersion` / `meshedLightVersion`. Sky is a vertical direct baseline plus a resumable lateral frontier, not the removed six-pass full-chunk relaxation. `LATERAL_SKY_RADIUS = 14`: 15 -> 14 -> ... -> 1 -> 0, within the existing one-chunk halo. Opaque blocks stop sky; leaves/cutout cubes and liquids attenuate vertical sky by 1 and cost 2 per indirect step; glass/ice and small geometry pass. The vertical cell stores incoming sky before its own filter. Shader ambient/gamma/face shade and uniform-only daylight are unchanged.

`getChunk` generates terrain without light. Initial work: resumable vertical fill -> sky frontier seeding/flood -> block clear/seed/flood. `processLighting` checks a deadline every 4 scanned columns / 32 nodes and has finite hard caps (256 columns per engine continuation, 4096 queue nodes; an initial call may also fill up to 256 vertical columns). PLAYING budget stays 2 ms, loading 8 ms; JavaScript scheduling/allocation and commit bookkeeping can overshoot, so this is not a hard real-time guarantee. The reusable packed Uint32 ring deduplicates with per-active-chunk bitsets (8 KiB at height256), grows only to active loaded voxel capacity and never silently drops entries at the former 8192 limit. `WeakMap<VoxelWorld, LightState>` owns one sky/block queue per world, not a second lighting system.

Height256 contract: `occupancyTop` remains a conservative, non-shrinking highest authored/generated/imported block. Vertical fill and direct-sun queries start at `scanMaxY()`, not a hard-coded terrain ceiling. `skyFilterHeights` limits frontier scans. `skyStoredHeights` stores each column's materialized extent (512 bytes/chunk); `Chunk.skyLightAtIndex` returns implicit 15 above that extent, including when a transparent Lantern/Glass raises occupancy without sky invalidation. Flood and packed mesher reads use this accessor, never raw zero-filled upper sky. Opaque high-Y edits/imports invalidate and materialize the required columns before mesh readiness. `blockLightTop` separately bounds old light spill, which may extend above a neighbor's occupancy; block clear/seed must include it and incoming neighbor spill.

Light snapshots are lazy 4096-byte pages per changed channel, copied before the first logical write. Sky snapshots capture effective implicit values. Final page comparison preserves no-op/coalesced versions and cardinal/diagonal reader masks. Completion releases snapshot pages and chunk-entry references, retains at most 16 flag buffers and shrinks an enlarged ring to 128 KiB. The commit comparison is not independently time-sliced. `lightingMemoryUsage(world)` is on-demand CPU/DEV accounting, not a per-frame heap scan; it excludes JS object overhead and GPU resources.

Mesh and other visuals do not read a second dense buffer. `readMeshSkyLight` / `readMeshBlockLight` / `bindMeshLightSample` return the snapshot page when one exists for that index, otherwise the live array (that page has not been written). `ChunkMesher` uses that binding only when self or an 8-neighbor already has snapshot pages; idle and streaming builds stay on the direct `skyLightAtIndex` / `blockLight` read. `sampleVoxelLightLevels` and the breaking overlay use the same committed view. Simulation `getSkyLight` / `getBlockLight` still see the working arrays. `snapshot.initial` stores no pages, so an unlit first flood is not published as committed light. A restarted region flood keeps the original pages (`resetRegionLightFlood` does not replace them).

`disposeWorldLighting` is called by Game session teardown and the DEV viewer. It deletes the weak-map state and the matching legacy `lastState` diagnostics reference, so returning to the menu does not retain the previous world's dense arrays through the engine.

All four runtime Game paths (singleplayer new/load and Anarchy new/persisted) set `deferredLighting` before restore/setup. Import retains `skipSupport`, `deferChunkLighting` and 8192-write batches. Import invalidation restarts the current continuation without losing queued emitters, invalidates all eight sampled neighbors, resets all three readiness flags, and skips stale unready external arrays during initial block seeding. Production Anarchy remains a canonical persisted save with no runtime schematic import or metadata-triggered rebuild.

PLAYING job fairness (`src/world/streamingScheduler.ts`): budgets **не** поднимались (`WORLD_JOB_BUDGET_MS = 4`, light slice 2 ms). Если в кадре была generation, mesh больше не пропускается целиком. Nearby ready mesh (chebyshev ≤ 2 или wait ≥ 150 ms) может взять **один** mesh slot; иначе generation может вытеснить mesh не чаще одного кадра подряд. Priority: ring (player / neighbors / ring-2 / rest) + age boost + лёгкий movement-ahead tie-break + distanceSq; score пересчитывается каждый mesh pass от текущего player chunk. `discardObsoletePendingMesh` снимает `pendingMesh` вне wanted mesh radius (generated data и `dirty` сохраняются). `pruneChunks` удаляет pending key вместе с chunk. Mesh lane по-прежнему `continue` мимо blocked head.

Lighting lane: sky/block computations do not wait for neighbor completion. Only `lightContextReady` waits for all eight chunks sampled by the mesher, including diagonals; generation unlock/dependency inspection uses the same offsets. Skip-blocked scheduling, nearby priorities, obsolete-owner abandonment and distant preemption remain. Active region/add-emitter work keeps the single queue; queued edits take a free lane before starting another initial chunk, avoiding indefinitely delayed edits during flight. Unlit jobs remain sorted by near unlock priority and do not start outside the generation radius. Existing LIGHT origin/queue diagnostics and 2 ms budget are retained. Streaming rebuilds still skip chunks with pending light. Urgent mutation meshes do not: they publish new geometry against the committed snapshot view. Unfinished jobs do not bump `lightVersion`.

Мутации: `Game` enables `world.deferredLighting` for both new and loaded worlds, so placement, sources, furnace and light getters cannot drain a synchronous flood in normal gameplay. Synchronous utilities remain for tests/explicit DEV setup. Unchanged material/filter/emission skips relight; fluid level-only changes still only remesh. Filter/occlusion changes merge a bounded region: affected XZ columns reset to vertical baseline for full height, then lateral light refills within those bounds. Block light resets bounded XYZ and seeds local sources plus incoming light on all six region faces. This supports removal, not just addition; edits inside unchanged bounds restart an in-progress job. Torch/furnace emission-only transitions do not recompute sky. Final arrays are compared with lazy snapshots, then one coalesced version bump refreshes changed chunks and only border/diagonal readers; no per-node remesh or false dirty for unchanged reset/refill.

`ChunkMesher` uses `sampleSurfaceVertexLight` for cube corners and actual special vertices (slab/stairs/fence/door/ladder/rail/lever/button/lantern/chain/fluid). Bilinear exposed-cell samples exclude full occluders from intensity; a diagonal behind two opaque side cells cannot leak through a sealed corner. AO is a separate bounded 0.8..1 factor. Fire retains its explicit emissive override. `hasDirectSkyLight` uses stored sky as an early-out and a bounded single-column direct sample for gameplay: lateral level 14 is not direct sun.

DEV: `?perf=1` overlay (LIGHT jobs/owner/nodes/cols/slice/maxSlice/dirtyL/meshPend плюс GEN/LIGHT/MESH ready/blocked, LIGHT `criticalBlocked`/`oldestCritical`/`skipsBlockedHead`/`floodOwner`, LIGHT origin stream/fluid/edit/other, `FLUID` queue/writes/noop/dedupe/pausedDistant, `meshReady`/`meshUrgent`/`meshOldestDirtyAge` (scheduler dirty/prefetch, не player-visible wait)/`meshStarvationAvoided`, SIM player/mobs/world/combat/entities/other, PLAYER-VISIBLE `WANTED→VISIBLE` / `READY-WANTED→MESH` histograms, prefetch history separately, READY MESH STARVATION > 500 ms from readyWanted timestamp, LAST SLOW VISIBLE CHUNK when wanted→visible > 2 s, LAST SPIKE age). The same overlay adds an `EMIT` line from `EmitterCensusScanner`. A pass still walks two loaded chunks at a time, only through `scanMaxY`, but steps are 400 ms apart and a finished pass is held for another 400 ms. Animation frames in between do not read voxel arrays. A new `VoxelWorld` resets the scanner immediately. `ChunkMesher` binds snapshot readers only for the duration of `build` and drops them in `finally` before return. It is not a production HUD. F8 или `?perf=1&chunks=1` — цветная сетка 16×16 по streaming state. F7 — sky/block/final false-color. F9 — freeze inspected front chunk (CURRENT STATE vs LAST WANTED PERIOD). FRONT CHUNK может показать DEPENDENCY CHAIN. HUD: chunk X/Z, gen/lit/mesh, versions, sky/block. `queuedObsolete` считает pending jobs вне wanted set (mesh = `pendingMesh`, не dirty halo).

## Fluid scheduling and bucket interaction contract (2026-08-27)

- `World.scheduleFluid` — единый material-aware вход для нового work: только существующая Water/Lava, delay не меньше 5/30 ticks. Generic `applyBlockBatch` notifications и generated boundaries используют его через `scheduleFluidAround`; Air не получает tickets. Dedupe хранит coordinate→ticket Map и не переносит существующий material deadline на `+1`.
- Ticket хранит material до writes и сохраняет identity до consume. Block replacement/removal инвалидирует pending/extracted ticket; новое содержимое не наследует его due time. `restartFluidSchedule` нужен только при bucket-повышении same-material flow до нового source. `takeDueFluids` выбирает до 48 jobs; `consumeDueFluid` проверяет живой ticket, `retryDueFluid` разрешает `+1` только уже due работе, отложенной CPU budget. `processFluidQueue` вызывается ровно раз из `World.tick` на 20 TPS. Новые клетки не попадают в текущий due snapshot.
- `computeFluidUpdate`, flow-cost field, decay, down-first, hill routing и fluid surfaces не изменены follow-up. Follow-up notifications выбирают rate каждого actual receiver; Air/Stone origin больше не даёт ошибочный Water fallback для Lava.
- `World.raycast(..., { stopOnLiquids: true })` расширяет **существующий DDA**, используя voxel AABB для первого liquid. Default path и глобальный `blockSelectionBoxes` по-прежнему пропускают жидкости. Только empty bucket включает опцию; после попадания `isFluidSource` решает pickup.
- `src/items/bucketInteraction.ts` — небольшой shared interaction helper для Game и integration tests, не новая fluid/inventory system. Source remove/place через `applyBlockBatch` с deferred lighting, same-fluid promotion через `setBlockState` и fresh material deadline. Survival/Creative используют существующие Inventory APIs и Game drop callback. Registry: empty=16, filled=1. Узкий player-save adapter разбивает legacy bucket stacks (старый max64) перед обычной validation и возвращает excess для canonical drops; остальные save contracts прежние.

## Rendering


`TextureAtlas.create()` собирает нужные block textures в power-of-two canvas atlas. Содержимое tile — `32×32`, вокруг него экструдируется gutter `4 px`; UV указывают только на content. Pixel art использует nearest magnification, `NearestMipmapLinearFilter`, mipmaps, ограниченную renderer-capability anisotropy и sRGB. Это снижает shimmer и не даёт mip levels смешивать соседние tiles. Missing texture получает заметный magenta/black fallback. Raw `assets/` остаётся локальным и исключён из публичного Git; воспроизводимая runtime-копия состоит из 162 whitelist-файлов в `public/textures`, включая `oak_door_upper`, entity sheets/layers, Steve arm, arrow projectile, bow stages и шесть vegetation sprites.

`ChunkMesher.build` accepts an optional `{ minY, maxY }` range. `WorldRenderer` stores one Three.js group per `MESH_SECTION_HEIGHT` (16) Y-band and rebuilds only dirty sections after live voxel writes; a light rebake still covers occupied sections. `ChunkMesher` проходит плотный block array, читает соседние chunk arrays один раз на build и добавляет только faces, у которых сосед не `occludesFaces`. Cube hot path развёрнут по шести направлениям и не вызывает `world.getBlock()`/`columnAt()` на каждый face. Geometry содержит positions, normals, UV, tint colors и lighting attributes. Grass/leaves получают biome RGB tint из chunk column cache. `opaque` больше не выбирает render material. `cross`-растения с `lightingMode: vegetation` пишут две диагональные плоскости × две намотки в отдельный vegetation buffer чанка: sample normal `(0,1,0)`, чтобы sky/block sample совпадал с grass top. Отдельных `Object3D` на растение нет. Leaves/torch/door остаются в общем DoubleSide cutout. Torch — cuboid `TORCH_WIDTH×TORCH_HEIGHT` с UV crop opaque региона; wall torch использует общий `torchLocalMatrix` (основание на стене, `TORCH_WALL_TILT = -0.40`).

`WorldRenderer` создаёт независимые material paths через `createWorldChunkMaterial`:

- opaque `MeshBasicMaterial` без blending;
- cutout material с `alphaTest=0.42`, `transparent=false`, depth test/write и `DoubleSide` для leaves и alpha sprites;
- vegetation cutout material с тем же atlas/`alphaTest`, но `FrontSide`, потому что растения уже имеют двустороннюю геометрию;
- fire cutout material: dedicated strip texture, glow, UV frame animation, 4 edge planes + 2 inner X (`renderShape: fire`);
- translucent glass material с opacity `0.52`;
- отдельный translucent water material с opacity `0.70` и более поздним render order.

Все шесть шейдеров делят `worldDaylightUniform` (fire glow material его не умножает на baked light), который `Game` обновляет каждый render frame. Dirty chunks перестраиваются с лимитом jobs и бюджетом миллисекунд; на PLAYING generation-кадре допускается один urgent/fair mesh slot, repeated dirty changes coalesce. Дальние chunk visuals освобождают geometry.

Selection outline — тот же `LineSegments` в `WorldRenderer`. `selectionBoxesForBlock()` строит oriented boxes из фактической special geometry (cube / torch / button / lever / plate / wire / door / ladder / cross / fire / stairs / slab / chest / fence / rail); геометрии кэшируются по shape key. `World.raycast` сохраняет voxel DDA. Default `geometry: 'selection'` пересекает `blockSelectionBoxes`. Projectiles pass `geometry: 'collision'` and use `blockCollisionBoxes`, so non-solid vegetation is skipped while player targeting is unchanged. Outline, mining и use читают selection `VoxelHit`.

Block breaking overlay — `BlockBreakingOverlay`, владение у `WorldRenderer`. Это отдельный transparent mesh (`depthTest=true`, `depthWrite=false`, `polygonOffset`, `renderOrder=5`, ниже жёлтого outline `10`). Он читает уже готовый `miningProgress` и не является break authority: не вызывает `setBlock` и не dirty/remesh chunk. В Online Anarchy `Game.tickOnline` отправляет mining intent, серверные `ServerGameplay.advanceMining` / `breakBlock` принимают решение, а мир клиента меняется только из authoritative block messages. `setBreakingProgress(hit, progress)` прячет overlay при `progress <= 0`, `progress >= 1`, смене/пропаже target и Air. Stage = `min(9, floor(progress * 10))` для открытого интервала `(0, 1)`. Каждая face overlay использует UV 0..1 отдельной nearest-filter текстуры `public/textures/gui/destroy/destroy_stage_N.png` (оригинальные Frontier masks, не Mojang destroy sheets). Геометрия строится из canonical selection boxes в `world/blockGeometry.ts`, включая fence connections; Three.js wrapper остаётся в `specialBlockGeometry.ts`, cache key = `selectionShapeKey` + fence flags. Повторный render-frame sample той же цели/блока/progress возвращается до повторного shape resolve. Сейчас один local-player overlay; instant-break (hardness ≤ 0, Creative) по-прежнему завершается в том же tick, поэтому staged cracks обычно не видны. HUD mining bar пока сохранён: его снимет отдельная UI branch.

Chest не идёт в chunk cube mesh. `ChunkMesher` собирает `meshed.chests`; `ChestRenderer` держит shared body/lid/latch geometry и **per-texture** entity materials (`entity/chest/normal` for wooden chests, `entity/chest/portal` for `portal_chest`). `WorldRenderer.updateChests` передаёт мир в `ChestRenderer.sync`, и тот пишет на корень каждого сундука `entityLight` через `applySampledEntityLight` (feet/torso/head внутри высоты `14/16`, тот же daylight, что у мобов). `onBeforeRender` копирует этот вектор в uniform; без записи на корне uniform остаётся `(1,1,1)`. Обычный, портальный и ивентовый ключ текстуры используют этот один путь. Portal sheet is 128×128 with the same UV islands as `normal`; gold/lime latch stays in the 12×10 corner, body/lid use dark teal + purple accents. Lid hinge сзади, `targetOpen` только у открытого сундука, `openProgress` интерполируется по render dt. Facing пишется в `blockStates` при placement (`chestFacingFromYaw`); legacy без facing → north. Wooden chest storage is still 27 slots keyed by `x,y,z`. Portal chest uses the same model/UI but binds `player.portalChest` (27 slots, player UUID), never `VoxelWorld.chests`.

`itemRenderProfiles` — data-only слой классификации pose `block/generated/handheld/bow` и отдельного held mesh `block_cube` / `generated` / `special_model`. `item/handheld` — semantic parent `item/generated`: та же sprite geometry, без отдельной 3D-геометрии инструментов. First-person generated/handheld/bow делят один объект `FIRST_PERSON_GENERATED`: shared pose `[0.67, -0.29, -0.70]`, Euler `[1, -90, 34]°`, `scale 0.60` (final Three.js uniform, не `0.68 * multiplier`). Значения выбраны вручную через live QA; yaw −90° не заменять vanilla matrix или candidate 8/18/32°. Block cubes сохраняют отдельный pose; shield pose удалён. JSON `rotation [0,-90,25]` — реальный display rotate (front +Z → camera −X), а не «basis conversion», и в production не применяется. Канонический adapter — `heldItemVanillaTransform.ts` (`T_hand * T_disp/16 * Rx * Ry * Rz * S`); 1.9 и 1.21.8 idle RH совпадают; research, не production contract. Dev `held*` остаётся QA override этого production pose. Именованные candidates `qaPose=subtle|balanced|stronger` живут только в `heldItemQa.ts` и не пишут production defaults; явный `held*` перекрывает candidate. В `qaView=held` / `qaPoseCompare=1` DEV harness показывает live calibrator (`HeldItemPosePanel`): sliders + numeric inputs, keyboard nudge, reset к production/subtle/balanced/stronger, COPY POSE/QUERY/TS. Смена representative items не сбрасывает live pose. Optional `sessionStorage` ключ `held-item-qa-pose` (URL побеждает). Панель не входит в production gameplay. `?qaItem=` по умолчанию изолирует предмет (`qaView=front|back|left|right`); `qaView=held` — first-person; `qaPoseCompare=1` принудительно held и циклит representative items (`1–8`, `[` `]`) без правки query. `qaView=held&pose=idle` печатает FOV/aspect, matrices, axis stages, silhouette landmarks и F2 2048×1152 comparison (камера сравнения — F2 16:9 FOV70; overlay не цель выбора pose). `qaSideDebug=1` красит стороны. `ItemVisualFactory` — общий adapter: cube block item из atlas, sprite items через `GeneratedItemGeometry`, special inventory cuboids (button/plate/stairs/slab) и closed chest entity model тем же factory. `itemIcons.ts` задаёт общий isometric угол; `orthographicFitExtent(width, height)` вписывает XY AABB в square (`SPECIAL_ICON_FILL = 0.86`) без per-item padding. `ItemIconRenderer.bake()` клонирует special mesh в preview-only material (`itemIconPreview.ts`: без `uEntityLight`/`vEntityWrap`, `NoToneMapping`, RT `SRGBColorSpace`, лёгкий vertex face shade) и кэширует data-URL. Held/world entity materials не мутируются. Ordinary cubes остаются `TextureAtlas.url`. Vanilla 1.21.8 item JSON: lever/ladder = `item/generated` + `block/*` texture; oak_door = generated, но `item/oak_door.png` в pack нет — runtime stack `oak_door_upper`+`oak_door`. Held torch не переиспользует placed cuboid; projectile `ArrowVisualFactory` не используется для held arrow. Shield удалён из registry, renderer и combat; только save migration распознаёт старый ID.

`GeneratedItemGeometry` следует ItemModelGenerator 1.9: один SOUTH front quad и один NORTH back quad на весь sprite (back U mirrored), толщина Z 7.5–8.5 в 0–16 model units (`1/16`), силуэт даёт alpha texture. Side faces только на opaque→transparent границах (`alpha == 0`, out-of-bounds = transparent) с merge соседних spans одного facing; winding — внешняя оболочка (CCW с outward normal). Texel coords масштабируются в те же 16×16 model units, поэтому 32×32 pack не меняет размер/толщину, только детализацию границы. Along-span UV покрывает полные texel (`u = texel/size`); collapsed UV берёт центр opaque texel, чтобы nearest не сэмплировал transparent neighbor. `qaSideDebug` пишет vertex colors по facing и не попадает в production cache. PNG scan и geometry создаются один раз и кэшируются по texture path; во frame loop меняются только transform или ссылка на уже готовый bow variant mesh. Generated item `createEntityMaterial({ wrap: false })` сохраняет voxel light для drops, но не mob wrap-shade на тонких сторонах.

`FirstPersonRenderer` владеет отдельными scene и perspective camera (`fov=70`, `near=0.01`, `far=12`, aspect из canvas). Это отдельный hand pass: world camera / settings FOV (`60–100`, default `75`) на viewmodel не влияют. После world render `Game` очищает только depth buffer и рисует руку/предмет поверх мира; renderer info сбрасывается один раз перед обоими проходами, поэтому F3 учитывает полную сцену. Textured Steve arm — UV-cuboid и показывается только при пустом main slot **и** без invisibility; при любом held item или активной невидимости рука скрыта (held item может остаться). Frame state содержит движение, землю, sprint, mining, swing, food/bow progress, fire overlay и potion overlay flags. Bow остаётся generated mesh с texture swap `bow` / `bow_pulling_0/1/2` по vanilla pull `0+ / 0.65 / 0.9`, замедляет игрока и плавно сужает **world** FOV; mesh не изгибается. Каждая поза вычисляется от неизменяемого preset, а не от предыдущего кадра, что исключает накопление transform drift. Модель меняется только при смене item id или дискретной bow stage. `qaView=held&pose=idle` замораживает residual idle bob, чтобы matrices были сравнимы.

Remote/third-person held items **не** читают `FIRST_PERSON_SPRITE_POSE`. `RemotePlayerView` вызывает `PlayerVisual.setHeldItem` → `ItemVisualFactory.createItemModel` → `classifyThirdPersonHeldItem` в `src/rendering/player/thirdPersonHeldItem.ts`. First-person/mesh category остаётся `handheld` для мечей и инструментов. Third-person pose: `sword` для всех `kind: 'weapon' && weapon === 'sword'`; `axe` для всех `kind: 'tool' && tool === 'axe'` (tool position/scale + local 180° roll around sprite handle `(1,1,0)`); `tool` для остальных `kind: 'tool'`; `block` / `generated` / `handheld` / `bow` — прежние числа. DEV-маршрут `/moveitems` (`src/dev/MoveItemsHarness.ts`) открывает маленький `VoxelWorld` + `WorldRenderer` и тот же `PlayerVisual`; live pos/rot/scale идут через `PlayerVisual.applyHeldItemCalibration`. RESET читает текущие production defaults. First-person calibrator `?qaItem=` / `HeldItemPosePanel` остаётся отдельным.

Render camera не ждёт следующего fixed tick: `applyImmediateRenderLook()` каждый `requestAnimationFrame` применяет текущие `InputManager.yaw/pitch` и optional render-only roll. `HurtFeedback` (`src/rendering/hurtFeedback.ts`) слушает canonical `SurvivalSystem.onDamage` (`dealt > 0`, не ignored): red `#hurt-flash` overlay ~220 ms peak alpha 0.28 и camera `rotation.z` kick ~2.1° / 180 ms (DOT слабее). Decay по времени, не по кадрам; yaw/pitch игрока не мутируются. Mob hurt flash — `MobManager.damage` (не LMB, не fire DOT) → `hurtFlashSeconds` 220 ms → per-entity `entityLight` red multiply. Shared geometry/textures stay; `VoxelVisualFactory` clones entity materials once per mob so `uEntityLight` is not a species-wide uniform. First-person burning overlay — `SharedFireTexture.createFirstPersonOverlay()`: два lower-corner PlaneGeometry, shared UV animation, opacity 0.76, `depthTest: false`. World fire и mob overlay остаются 6-plane `createScaledOverlay`. Potion status overlay — `SharedPotionParticles` (`potionParticles.ts`): до 7 small additive swirl quads from `particle/particles.png` row 8, rising from the lower view, max opacity 0.32, tops ≤ −0.10 so the crosshair stays clear; slightly cooler tint for invisibility and warmer for regeneration. That overlay stays screen-space. World invisibility particles are a separate `THREE.Sprite` pool with `depthTest: true` and tint `#F6F6F6`. `PlayerController` по-прежнему потребляет тот же input на границе simulation tick для физики и сериализации. Такое разделение убирает ступенчатое вращение при сохранении детерминированного `20 TPS` gameplay loop.

`BlockDefinition.renderShape` маршрутизирует non-cube blocks в расширяемые builders. Lever — stone base и pivoted handle; torch — cuboid stick с wall/floor `torchLocalMatrix` и authored per-face UV; vegetation — batched crossed quads с `lightingMode`/`biomeTint` на definition; fire — 6 planes (4 edges + inner X) в отдельный layer с animated strip; wire — ground quad; button — малый cuboid на floor/wall/ceiling; pressure plate — тонкая plate (oak и stone, texture с definition); oak door — вертикальный cuboid толщиной `3/16` на occupied face с UV half/hinge; ladder — тонкая plane на support face (`LADDER_PLANE` / `LADDER_DEPTH`); stairs/slabs — axis-aligned cuboids в `ChunkMesher` из `stairLocalBoxes`/`slabLocalBoxes` (UV по региону грани, не stretch на всю composite); fence — post + autoconnect arms, collision height 1.5; rail — отдельная render-only thin double-sided surface из `railRenderQuads`, тогда как selection/collision остаются в `railLocalBoxes`; chest — entity model вне chunk mesh. `BLOCK_FAMILIES` задаёт source texture/hardness/tool и slab/stair/fence IDs, поэтому новый wood species — строка семьи, не новый renderer. Ladder climbing — `ladderMotion.ts` + `PlayerController`: thin climb volume, wish INTO support, не `W = вверх`. Stairs не являются climb block. Creative flying перекрывает ladder, пока `isFlying`.

`BlockRenderState.slabType` и `stairHalf` независимы от door `half`. Stair `shape` вычисляется из соседей (vanilla inner/outer) и не пишется в save. Старые saves: slab без type → bottom; stairs без facing/half → north/bottom. `stone_stairs` hidden, ID сохранён.

## Player, survival и combat

### PlayerController

Позиция игрока привязана к центру ступней. Collision resolver строит AABB, двигает его по Y/X/Z против **каждого** solid box клетки (`blockCollisionBoxes`), затем пробует generic step-up `0.6` (в том числе пока игрок на ladder, чтобы выйти на верхний край). Stairs/slabs используют реальную форму, поэтому ходьба по ступеням — обычный WASD + step-up, без `onLadder`. Ladder: `findLadderContact` по thin volume, vertical velocity `LADDER_CLIMB_SPEED` / `-LADDER_MAX_DESCENT_SPEED` / 0 при sneak. Cactus — inset box; door — occupied-face slab.

Controller отвечает только за movement/physics state и сообщает fall damage callback. Health ownership остаётся в `SurvivalSystem`. Creative flight живёт в том же controller: `creativeFlightAllowed` с Game tick **и** Online `tickOnline` (из `summary.mode` / snapshot `gamemode` **до** `PlayerController.tick` / reconcile). Double-Space window 7 ticks, `isFlying` runtime-only. Пока летит — нет gravity и нет ladder vertical rewrite; Space/Shift задают vertical wish, Ctrl — `CREATIVE_SPRINT_FLY_SPEED`. Посадка (`landed`) сбрасывает полёт. Survival никогда не получает fly. Prediction scratch (`predictedStateFromCheckpoint`) копирует `creativeFlightAllowed` — это не часть `PlayerMovementState`.

`PlayerTickResult.jumped` true только в tick реального takeoff (`jump && grounded && !liquid && !isFlying`). Поэтому удерживаемая кнопка не повторяет jump exhaustion каждый airborne tick. `inFire` — AABB overlap с `BlockId.Fire`, не только блок под ногами. Пока игрок в minecart, `locomotion: false`: walk/fall выключены, позиция снапается к seat после `MinecartManager.update`, чтобы streaming следовал за тележкой.

### SurvivalSystem

SurvivalSystem хранит health, hunger, saturation, exhaustion, absorption, air/fire timers, difficulty, hurt resistance и spawn point. Он принимает context, а не напрямую управляет UI. Armor stats читаются через узкий `Inventory.getSlot` contract. Canonical total — `getArmorPoints()` / `getArmorStats().points`, clamp `0–20` (`MAX_ARMOR_POINTS`). Damage mitigation и HUD читают одно значение. `fire` и `lava` идут через `reduceDamageByArmor` (не `ARMOR_BYPASS_SOURCES`). Burning reasons разделены: `contactFire` (текущее пересечение с Fire), `arrowFireTicks` (Fire Arrow, ~5 с), `fireTicks` (lava linger). `isOnFire` — любая причина; first-person overlay читает его. Вода обнуляет arrow и lava timers. Status effects (`absorption` / `regeneration` / `invisibility`) — tick map (`hasEffect` / `effectTicks`); drinkable potions last 3600 / 1200 ticks. HUD and first-person potion overlay read these ticks; effects are not serialized.

Damage pipeline:

```text
requested damage
→ hurt-resistance filtering
→ active sword block, only for blockable sources
→ optional armor formula
→ absorption
→ health/death callbacks
```

`Game.onPlayerDamaged` — единственный visual hook: `fullHurt && !ignored` → `hurt.trigger()`. Creative не вызывает `survival.damage`. Full accepted hit может иметь нулевой HP damage из-за absorption, но сохраняет full hurt/base KB. Rejected и differential hits не повторяют этот эффект. Survival sprint input отдельно блокируется при hunger `≤ 6`; Creative этот gate не использует.

### CombatSystem

CombatSystem хранит generic held/offhand IDs и transient swordBlocking, не cooldown. Registry задаёт total damage. Melee result содержит damage/critical/extraKnockbackLevel/attackerYaw; health принадлежит MobManager/SurvivalSystem. InputManager считает все attack edges между fixed ticks, Game обрабатывает каждую попытку, target gate решает accepted/fullHurt. Нет CPS limiter или sweep.

`combat/HurtResistance.ts` — единственная реализация 20-tick immunity для player/mob/projectile hits: при remaining >10 equal/weaker rejected, stronger получает raw difference без reset/fullHurt; при ≤10 — full hit/reset20. Сначала сравнение raw, затем sword `(raw+1)/2`, armor `(25-clamp(A,0,20))/25`, absorption. Toughness data остаётся совместимой, но не участвует. Fire/Lava armor сохраняет прежний Frontier contract; fire DOT не blockable, fire contact blockable.

`applyKnockback` меняет существующий velocity in place: halve XYZ; +8 b/s horizontal по направлению away; Y=min(Y/2+8,8) даже в воздухе. `applyExtraKnockback` отдельно добавляет facing impulse (10 XZ +2 Y для sprint). Game вызывает `completeMeleeAttack` только с actual accepted result: extra hit уменьшает attacker XZ ×0.6 и ставит sprint-release latch. Обычные/rejected hits не замедляют. Латч снимается при release sprint или forward≤0.05; это явная требуемая адаптация, не автоматический W-tap.

MobManager и PlayerController используют существующие collision paths и временный meleeKnockback flag: движение до gravity/drag, `applyMeleeDrag` задаёт XZ ×0.91 в воздухе / ×(0.6×0.91) на обычной земле, gravity32 и Y×0.98. Mob AI не перезаписывает velocity до посадки; player input добавляет acceleration вместо поглощения импульса через обычный velocity blend. Liquid/ladder/flight возвращают обычный controller. Обычная ходьба, projectile impulse и world physics не переписаны. Различия collider step height и контактов terrain остаются alpha approximation.

Sword use вычисляется на fixed tick из selected sword + held use + active gameplay + alive (`isSwordItem`); release/switch/death/overlay/pause сбрасывают. **SP `tickPlayers` и Anarchy `tickOnline` оба вызывают `Game.syncLocalCombatUse`** (`setHeldItem` → `setOffhand` → `combat.updateUse`). Anarchy раньше пропускал `updateUse`: `movementDuringItemUse` уже тормозил из `input.using`, а `combat.swordBlocking` оставался `false`, поэтому first/third-person overlay не запускался. Game масштабирует forward/strafe ×0.2 и отключает sprint. Visual blocking — render-only: `blockingProgress` 0→1 за 0.1 с. First-person: `applyItemViewTransform` (idle/QA), затем `applyFirstPersonSwordBlockingOverlay` на том же `mainModel` (рука в FP скрыта при предмете). Third-person совпадает с ЛКМ swing: меч — child `rightArm` → `heldItem`, local pose = `/moveitems` calibration без extra TRS; поднимается только правая рука (`THIRD_PERSON_SWORD_BLOCKING_ARM`). `THIRD_PERSON_HELD_ITEM_DEFAULTS.sword` не меняется. Remote: `presentation.swordBlocking` → `RemotePlayerView` → тот же `PlayerVisual`. Combat serialization не содержит blocking/timers; world save schema прежняя.

`ArrowPhysics` задаёт общий для player и skeleton контракт в блоках на tick: launch velocity, Gaussian inaccuracy с сохранением длины вектора, `0.99` air drag, `0.6` water drag и `0.05 block/tick²` gravity. `ArrowVisualFactory` кэширует один mesh из тонкого shaft-cuboid, маленького pyramid tip и двух tail-only feather quads; authored entity/arrow 64×64, local +Z forward. `PlayerArrowManager` владеет ограниченным набором player arrows, за tick выполняет continuous segment raycast до ближайшего block/mob/minecart intersection, считает damage из текущей скорости и оставляет block-hit projectile в `inGround` до bounded timeout. Flaming arrows (`fireArrow.ts`) поджигают living entity на 100 ticks и праймят TNT block; TNT minecart cargo is ejected as primed TNT of the stored type (`igniteMinecartTntFromFireArrow` → `launchMinecartTnt`, not immediate `explodeNow`); flint and ordinary arrows do not ignite cart cargo; в обычный мир fire block не ставится. World fire (`renderShape: fire`) — отдельный ChunkMesher layer из 6 плоскостей с animated strip texture (`fireTexture.ts` / `fireGeometry.ts`). `fireSources.ts` — AABB overlap, 1 HP/с interval, daylight/skylight thresholds для hostile sunlight burn.

## Entities

### DroppedItemManager

Dropped items имеют bounded capacity, pickup delay, despawn timer, simple voxel physics, merging, partial pickup и serialization. Маленький feet-anchored AABB (`0.28×0.28`) переиспользует `fireSources.ts` overlap: Lava наносит 4, Fire 1 damage за fixed 20-TPS contact tick, health начинается с 5, уничтожение использует обычный manager removal (`burned`) до merge/pickup. Water damage = 0. Java-1.9-style Lava kick сохранён, modern generic Water buoyancy не применяется. `environmentHealth?` optional в serialized entry: старые saves default к 5 без schema-version bump. `onPickup` возвращает реально принятую inventory count, поэтому полный inventory не удаляет предмет из мира. Visuals идут через `EntityHost` (`createDroppedItem` / bob / count copies). SP `Game` шарит тот же `ItemVisualFactory`, что и first-person renderer. Headless server не создаёт mesh. World-dropped meshes на клиенте получают `sampleEntityLight` на 20 TPS; visual position интерполируется на render frame.

### MobManager

MobManager владеет mob entities и skeleton projectiles. Definitions задают size, health, speed, ranges, damage, cooldown и loot. Runtime state machine включает idle/wander/chase/attack/hurt/die. Automatic spawn: passive kinds are biome-weighted (`pickPassiveSpawnKind`); `wolf`/`cat` compete for leftover wild slots and never use worldgen placement. Hostile **surface night** uses `SURFACE_NIGHT_HOSTILE_SPAWN_FACTOR = 0.5`; dark cave hostiles are a separate candidate (low sky, solid floor, no liquid) with max one new cave hostile per chunk per event and a 12-block density guard. Tamed pets (`ownerId`) are excluded from wild `passiveCap`, distance despawn and capacity eviction. Skeleton projectiles используют те же `ArrowPhysics`, deterministic body/yaw muzzle и exact focus ids. Swept segment сравнивает ближайший living/targetable player AABB с block hit distance; emitted damage несёт выбранный `targetPlayerId`, а сервер не выполняет повторный nearest lookup. Pet interact is sequenced `entity_use` (hint `targetId`, server reach/LOS/ownership). Wolf combat assigns targets only after accepted damage and goes through `MobManager.damage` / player hurt + claims. Visuals (mob models, attached skeleton bow, skeleton arrows, hurt tint, fire overlay, wolf collar overlay, cat variants) принадлежат `EntityHost.syncMob` / `createArrow`, не менеджеру. SP шарит Game-owned `ItemVisualFactory` и `ArrowVisualFactory` через `ThreeEntityHost`. Pet appearance swaps owned material maps only.

Освещение мобов идёт из voxel `skyLight`/`blockLight`: `sampleEntityLight` усредняет feet/torso/head на simulation tick, `createEntityMaterial` (`MeshBasicMaterial` + wrap ≥ 0.76) умножает на этот RGB. Visual root/yaw/walkPhase считаются в `interpolateVisuals(alpha)` через `entityInterpolation.ts` (lerp + shortest-yaw, snap при ≥ 6 блоков). Online interpolator задаёт `networkRenderPose` (x/y/z/yaw); death `rotation.z` / scale считаются из client `deathVisualElapsed` (render dt), не из 20 TPS `deathSeconds`. Gameplay/AI/hitboxes остаются на simulation transform. Death visual fields не сериализуются.

Вместо тяжёлого pathfinding используется direct steering, voxel collision/line of sight и optional `stepHeight` в `moveVoxelBody` (мобы карабкаются на один блок). Hostile melee сравнивает 3D distance между eye positions и требует voxel LOS. `playerTargetable: false` сохраняет player-centred spawning/despawn для Creative, но убирает игрока из hostile target selection. Events `playerDamage`, `explosion` и `drop` накапливаются и потребляются `Game`, что сохраняет границу между entity simulation и player inventory/health/world destruction.

Caps зависят от coarse pointer profile. Restore может принудительно создать сохранённых мобов в пределах общего hard cap.

### FallingBlockManager

Когда gravity-блок теряет опору, `VoxelWorld` кладёт spawn в bounded queue. Host создаёт falling entity; на сервере visual отсутствует. Gravity `-32` и voxel AABB; при земле блок возвращается в grid. Save schema 1 опционально сериализует in-flight entities.

### MinecartManager

`MinecartManager` — bounded rail vehicle (cap 16). Visual — open-top 3D group (`minecartGeometry.ts`, `entity/minecart` exterior, opaque DoubleSide floor/walls, optional TNT cube seated on the inner floor). Floor top is `0.16` so the 2/16 rail strip cannot show through. Movement: **ON_RAIL** samples `railPath.ts` (current cell + immediate neighbor). End of a loaded track calls `leaveRail` (`alongSpeed × end tangent` → world velocity, 4-tick recapture grace). **OFF_RAIL** uses `moveVoxelBody` + gravity + ground friction; rider W/S/A/D are ignored until a real rail cell is crossed. Occupancy is `player.ridingCartId` (max one live passenger per cart); `cart.rider` is derived. `update({ controls })` applies per-cart throttle/yaw in one physics pass. Rider W on-rail: new press from a stop dots look `(-sin yaw, -cos yaw)` onto the horizontal tangent to pick launch sign; while moving, W accelerates `sign(alongSpeed)` and ignores camera. S is brake-only (`MINECART_BRAKE_TIME` 0.55 s from max, never through 0). Cap `MINECART_MAX_SPEED` (`WALK_SPEED * 1.5`). A/D no-op. Dismount is the rising edge of Shift/sprint (`minecartDismountFromSprint`), not sneak/C. LMB uses `resolvePlayerAttackTarget`: nearer cart AABB vs block selection vs mob (reach 3). Survival `breakCart` drops Minecart (plus TNT if unprimed TNT variant) via `DroppedItemManager`; Creative removes without a drop; ridden cart and primed TNT cart are ignored. Player push — AABB overlap. On-rail: компонента на tangent × `MINECART_PUSH_GAIN` (0.28). Off-rail: world `vx/vz` += player horizontal velocity × `PUSH_GAIN * 0.5`, cap `MINECART_MAX_SPEED`; cart остаётся rail vehicle, не free physics object. TNT Use (`tnt` / `tnt_powerful` / `tnt_destructive`) stores `tntBlockId` + variant `tnt` (не rideable); cargo mesh reuses `block/tnt*`. Flint `handleFlintUse` returns `'none'` for carts (TNT blocks still prime). Fire Arrow only: `igniteMinecartTntFromFireArrow` ejects cargo as primed TNT of that type (`launchMinecartTnt`, hop `vy=4`, gravity 32, inherit cart `vx/vz`, 4s fuse). Minecart TNT does **not** get placed-TNT `launchOriginY` / `maxFallBlocks` and is not forced into a 20/30-block downward flight. Hit AABB height `1.15`, cart preferred over a slightly closer rail voxel. Claims plugin does not gate minecart hits, so fire-arrow ignition works inside foreign block-claims; place/break protection is unchanged. Snapshot `blockId` carries cargo type to all clients and joiners (`applyNetworkSnapshot` → `syncCargoVisual`). Сериализация — optional `minecarts` (position, velocity, yaw, variant, `tntBlockId`, fuse, `onRail`). Isolated rail orientation = player look axis; EW family использует `railTextureYaw = π/2`. Это practical approximation, не vanilla minecart physics.

`VoxelVisualFactory` обслуживает textured entity cuboids; item visuals вынесены в `ItemVisualFactory`. Оба используют `createEntityMaterial` из `worldLighting.ts`. `createTexturedCuboidGeometry` вычисляет legacy cross-layout UV для всех шести faces из logical offset/width/height/depth; normalized UV одинаковы для 1× и 2× physical sheets. Необязательный `faceUvFlipU` XOR-ится с `mirror` и не меняет вызовы, которые его не передают. Необязательный `faceUvFlipV` переворачивает только V выбранной грани и тоже не меняет вызовы, которые его не передают. `LegacyModelBox` прокидывает оба поля в `VoxelVisualFactory`; ключ кеша геометрии — `JSON.stringify` всего definition. Entity materials используют nearest, sRGB, no mipmaps и alpha test.

`LegacyModel` является единым adapter для code-defined rigs: `16 model units = 1 block`, legacy Y направлен вниз, default ground plane равен `Y=24`. `rotationPoint` создаёт `Group pivot`, а `addBox origin` остаётся локальным центром cuboid; Euler X/Z меняют знак после отражения Y. Opt-in `physicalSize` и `faceUvRects` исправляют конкретный authored sheet без изменения logical UV layout остальных моделей. Несколько definitions могут добавлять boxes в parts с одинаковыми именами — так base sheep и wool остаются разными слоями на общих pivots.

Cow, pig, chicken, sheep, zombie, skeleton, creeper и spider имеют отдельные legacy definitions. Chicken сохраняет ровно две независимые grounded leg parts с opposite gait; их per-face UV remap выбирает непрозрачные authored shin/foot pixels. Sheep добавляет inflated fur layer поверх более длинных base legs, чтобы шерсть не заменяла видимые ноги. Только skeleton torso материал получает `DoubleSide`, сохраняя читаемость тонкой грудной клетки; zombie outer headwear использует локальный `alphaTest=0.45`, а остальные mob materials остаются на базовом threshold/front side. Skeleton bow — один item visual на lifetime модели, дочерний hand anchor. Spider имеет eyes overlay. Animation всегда вычисляет `baseRotation + bounded offset`, поэтому pose не накапливает ошибку. Soft horizontal mob separation использует не более `1024` unordered pair checks за update. Physics AABB остаётся в `MobDefinition` и не зависит от visual mesh. Числовой reference и честные пометки exact/approx находятся в `MOB_MODEL_REFERENCE.md`.

## Basic redstone

`RedstoneSystem` — отдельная bounded simulation над `VoxelWorld`. `Game` вызывает `notifyBlockChanged()` после placement, mining и explosion destruction, затем обновляет систему один раз за fixed tick.

Состояние разделено на:

- source map для torch, lever, button и pressure plate;
- derived `wirePower` map со значениями `0–15`;
- dirty queue/set для ленивого распространения;
- bounded collection primed TNT;
- очередь explosion events, которую `Game` сливает в `ExplosionQueue`;

Dust распространяет сигнал по шести voxel-соседям, уменьшая уровень на единицу. Torch постоянна, lever переключается use action, button хранит оставшееся pulse time, pressure plate получает occupancy из positions игрока, мобов и dropped items.

Powered **placed** TNT is removed from the world and becomes a primed entity with fuse `4 s` (safety), gravity 32, voxel AABB, and **placed-only** fall fields (`launchOriginY` = primed block Y, `maxFallBlocks` 20 ordinary / 30 powerful / 30 destructive). `shouldDetonatePlacedFall` air-detonates at the cap or on a downward landing before the cap. Distance is `launchOriginY - currentY`, not a fixed world Y. Fire-arrow TNT from a minecart uses the same primed path (`launchMinecartTnt`) with hop `vy=4`, inherit cart `vx/vz`, and the stored `blockId`, but **does not** set `launchOriginY` / `maxFallBlocks` and therefore never uses the 20/30 fall cap — it hops, collides normally, and detonates on the 4s fuse. На клиенте mesh uses `block/tnt`, `block/tnt_powerful` or `block/tnt_destructive` via `tntTextureKey` / `createPrimedTnt(id, textureKey)`; Anarchy server omits visuals. Fuse flash tints `material.color` white ↔ warm, never replacing the map with a solid red cube. Visual интерполируется между ticks. После fuse RedstoneSystem выдаёт typed explosion event (`radius`/`power`/`blockId` from `getTntProfile`). `Game` / `ServerGameplay` кладёт event в `ExplosionQueue`: resolve (скан без мутаций, scalar distance, optional obsidian DDA shield, profile flags, optional `canDestroy`) → `applyBlockBatch` → один `relightRegion` на union bounds → `notifyBlocksChanged` с Set-dedupe → chain TNT через `primeTnt(..., { blockAlreadyRemoved: true, blockId })`. За tick обрабатывается ограниченный budget (jobs + voxels + ~2–3.5 ms). Одиночный TNT обычно укладывается в один tick; mass chain растягивается, не блокируя render. Explosion не вызывает immediate mesh rebuild. Ordinary TNT radius stays 4; powerful is 6; destructive matches ordinary. Obsidian is a local occluder for ordinary/powerful and is breakable for destructive.

Serialization version 2 хранит active sources, lever/button attachment/facing, остаток timed button и primed TNT с fuse и velocity. Restore принимает version 1. Wire power намеренно не сохраняется. Optional `blockStates` и `fallingBlocks` лежат в том же schema 1 snapshot.

Default safety bounds: до `2,048` sources, `64` primed TNT, `512` propagation steps за update и `8,192` queued updates. Это basic redstone approximation без directional dust shapes, quasi-connectivity и advanced components.

## UI и input

`GameUI` строит screens/modals как DOM, а не рисует интерфейс в WebGL. Это упрощает responsive layout и debugging. Inventory UI оперирует теми же `ItemStack`/matcher APIs, что и tests.

Main-menu family расширяет тот же `GameUI`, без параллельного router/UI-layer. `Game` передаёт callbacks для singleplayer / online / settings; `setScreen(..., onEscape)` хранит один back action для текущего DOM-screen и сбрасывает его при переходе. `src/ui/menuModel.ts` содержит presentation data трёх серверных карточек и read-only список фактических desktop bindings. Сохранения и server authority туда не вынесены. Generated background лежит в `public/ui/frontier-menu-background.png`.

Онлайн-список: `Game` владеет запросом. `ServerStatusSession` в `AnarchyClient` держит один probe и поколение; отмена или более новый запрос делают старый ответ неприменимым. `fetchStatusAt` отличает available, unavailable (timeout / network / http / invalid response) и aborted. Карточка без публичного URL — `not_configured`, fetch не вызывается. `GameUI` обновляет строки статуса, общее сообщение и кнопку «Повторить», не пересоздавая экран и не сбрасывая ник. Сетевой слой не трогает DOM.

World list хранит выбранный `world.id` только в текущем screen: single click выбирает, double click или footer action вызывает прежний load callback, delete остаётся за существующим confirmation/save-service flow. Settings по-прежнему применяются callback-ом в `Game`; controls screen ничего не мутирует.

Block containers (chest / portal chest / furnace / crafting table) и Survival player inventory используют общий pixel layout (`containerTheme.ts`: logical ~176×166, slot pitch 18, UI scale с потолком 4). Примитивы: `.mc-panel`, recessed slots фиксированного `--mc-slot` (не `1fr`), player 3×9 + hotbar, labels, result slot, flame/arrow. Survival inventory: броня слева, кнопка CRAFT справа (иконка `crafting_table`), без 2×2 и без книги. Отдельное меню крафта (`containerStageSize('craft')` 256×166) — тот же chrome: поиск, сетка всех `obtainableItems()`, деталь/ингредиенты `have/need`, кнопка CRAFT шлёт только `recipeId`. Recipe Book — только crafting table: отдельная левая панель; кнопка книги живёт **в craft row** слева от 3×3, не внутри панели рецептов и не поверх border. Категории — вертикальные icon tabs (`Все` текстом). `recipeBook.ts` читает canonical `CRAFTING_RECIPES`; `SMELTING_RECIPES` остаются simulation-only. Placement на верстаке транзакционный: вернуть real grid, затем real ingredients или ghost (`GhostCraftState`, никогда не `InventoryStack`). Кнопка закрытия inventory-style UI (inventory / craft / auction / buyer / clan): квадратная, крупный красный × и небольшая белая E в правом нижнем углу внутри кнопки; clan ← без E. Portal chest reuses the wooden-chest 27-slot grid and label «Портальный сундук».

Creative E — `.mc-stage` с вкладками Каталог / Инвентарь, ширина каталога 195 logical под scrollbar gutter. Catalog: `data-creative-catalog` (scroll identity) + 9 hotbar. Inventory tab: armor слева сверху (силуэты helmet/chest/legs/boots, без offhand) + 3×9 на полную ширину, каталог скрыт, не unmount. Live furnace ticks патчат `[data-slot]` и `[data-recipe-id]` in-place по `data-sig`. Hover — `::after` inset white overlay (не box-shadow вперемешку с bevel), без layout shift.

Chest world: `ChunkMesher` не эмитит cube faces (`renderShape: 'chest'`). `ChestRenderer` — единственный visual path. Facing = opposite of look. Lid hinge rear, positive `xRot`; lid underside — реальная `down` face (не omitted), отделена `CHEST_LID_SEAM`. Furnace cube remaps front по `blockStates.facing`; GUI icon cube-блоков с `textures.front` берёт front (`blockItemIconTexture`), не side. `burnTime > 0` → `textures.litFront` и `blockEmissionAt` = `torchBlockEmission()`. `LightEngine.seed/propagate` читает `world.blockEmissionAt`, не только definition.emission.

HUD получает фактический attack strength. Shield state/pose удалены из `FirstPersonRenderer`; DOM остаётся для интерфейса, не для руки или held item. `#status-bars` is two columns on one bottom baseline: `.status-left` is armor over hearts, `.status-right` is air over hunger. Armor bar — `.armor`: 10 pixel-art chestplate icons (`gui/armor_{empty,half,full}.png`), full=2 points, half=1; скрыт при `getArmorPoints() === 0`. Health — 10 pixel-art hearts (`gui/heart_{empty,half,full}.png`) with the same `--hud-status-icon-size` and gap as armor so the rows match in width. Air — `.air` (`airHud.ts`): the same icon size, a fixed 10-slot width, `justify-content: flex-end`. Icons are `air_full.svg` and `air_bursting.svg`. `fullCount = ceil((air - 2) * 10 / 300)`, `visibleCount = ceil(air * 10 / 300)`, both clamped 0–10. The row is shown only when survival mode has `headSubmerged && inWater && !inLava`. Surfacing hides it immediately. `MAX_AIR_TICKS`, the one-tick drain, the +4 refill and drowning damage stay in `SurvivalSystem`. Активные invisibility/regeneration — `#effect-hud` справа снизу: иконка зелья, имя («Невидимость» / «Регенерация»), countdown `M:SS` из оставшихся ticks (`effectHud.ts`). Чип только пока ticks > 0; два эффекта стакаются вертикально.

`InputManager` владеет Pointer Lock: request/release, `pointerlockchange`/`pointerlockerror`, last unlock reason (`escape` / `programmatic` / `focus-lost` / `unknown`). `tryRequestPointerLock()` сообщает success через lock-change и failure через Promise rejection / `pointerlockerror` (без `void`-глотания). Esc пока locked игнорируется (браузер сам unlock); `pointerlockchange` с reason `escape` открывает pause **без** повторного `exitPointerLock`, если нет inventory/chat overlay. Continue / закрытие inventory / закрытие чата — один request. Overlay «Нажмите, чтобы продолжить» рисует только `GameUI` и только после фактического failure. Auto-retry нет. **T** / **`/`** открывают локальный чат (`GameUI` top-left, вкладка «Общий»). Enter отправляет и оставляет чат открытым; Tab и X закрывают и возвращают pointer lock. Чат — blocking overlay как inventory: world tick идёт, WASD/LMB нет. Команды — `src/chat` registry (`dispatchChatLine`). Онлайн-каналы (global / nearby 20 / clan через `ClanService`) режет сервер.

Открытие container modal снимает pointer lock и подавляет WASD / look / attack / use / flight, но **не** вызывает `setState('PAUSED')`. Recipe Book — панель внутри уже открытого экрана и не меняет lifecycle. Pause menu по-прежнему единственный gameplay путь в `PAUSED`.

CSS применяет safe-area insets, compact landscape layouts и portrait rotation overlay. UI не должен менять simulation напрямую: callbacks возвращаются в `Game`.

`GameUI` также переключает `#app.controls-suppressed`, поэтому touch look/joystick/actions скрыты на menus и modals и не перехватывают pointer input поверх UI.

HUD обновляется с частотой `10 Hz` и меняет DOM только при изменившемся значении. F3 собирает rolling frame/tick average, p95/spike, chunk generation/mesh jobs и timings, dirty/rendered/loaded chunks, faces/triangles/draw calls и entity counts; текст пересобирается примерно `2.9 Hz`, а не каждый render frame.

## Persistence

```mermaid
flowchart LR
  Generator["Seeded base terrain"] --> World["VoxelWorld"]
  Delta["Chunk modifications"] --> World
  World --> Snapshot["WorldSnapshot schema v1"]
  Player["Player + inventory"] --> Snapshot
  Containers["Chests + furnaces"] --> Snapshot
  Entities["Drops + mobs + carts"] --> Snapshot
  RedstoneSave["Sources + primed TNT"] --> Snapshot
  Snapshot --> Store["WorldStore"]
  Store --> IDB["IdbWorldStore"]
  Store --> FS["FsWorldStore"]
  IDB --> Restore["Generate + apply deltas + restore session"]
  FS --> ServerRestore["WorldInstance restore"]
```

`WorldSnapshot` is the canonical gameplay record (`SerializedWorldState` is the same type). `WORLD_SCHEMA_VERSION` is 1. Future schema versions fail parse instead of wiping the world. Additive `worldgenVersion?: number` records `WORLDGEN_VERSION = 4` for newly saved SP/server/import worlds; missing or older metadata remains valid to parse. The field does not select a legacy generator: loading a V2 or V3 save rematerializes natural terrain with the current generator and overlays stored modifications. Visual clocks and Three.js objects are not stored.

`IdbWorldStore` wraps `SaveService`: IndexedDB database `frontier-cubes-saves`, store `worlds`, key `summary.id`. Structured clone on the storage boundary; summaries sorted by `updatedAt`; autosaves still chained in `Game`. Missing IndexedDB falls back to an in-memory Map (not durable).

`FsWorldStore` maps the snapshot onto `server/data/worlds/<worldId>/` (`meta.json`, `world.json`, `players.json`). Layout is not a single JSON file. Concurrent `save` calls are serialized. Corrupt existing files throw `PersistenceError`. PostgreSQL is not this store. Chunks, players, chests, furnaces, mobs, and plugin JSON stay on disk. See the PostgreSQL section above and `docs/POSTGRESQL.md`.

**Online Anarchy** does not write IndexedDB. Server persist interval and shutdown save are unchanged. Snapshot creation runs only on save/export, not per tick.

Natural terrain is reconstructed from `summary.seed` whenever a chunk is materialized, then `modifications[chunkKey][linearIndex]` is overlaid. Therefore an existing online save upgraded to Worldgen V2 keeps players, containers, entities, block states and every recorded modification, but unmodified natural cells in newly/re-materialized chunks follow V2 (snow biome, mixed trees, deposits). There is intentionally no automatic save deletion or frozen copy of V1 natural chunks. Unregistered voxel IDs in those modifications stay as stored numbers (JSON string `"165"` is coerced at lookup/restore, never rewritten to Stone); `getBlockDefinition` uses a runtime-only placeholder instead of throwing, and does not rewrite the save.

`npm run server:import` is a one-shot CLI, not startup. JSON dump → `parseWorldSnapshot` → `FsWorldStore.save`. `.schem` / `--schem` → existing `importAnarchySpawn` (Y shift −28) → snapshot → `FsWorldStore.save`. Existing worlds require `--force`; the CLI copies `dataDir/<worldId>` to `<worldId>.backup-<timestamp>` first. Production `WorldInstance.initialize` only restores the snapshot.

## Yandex adapter

`YandexGamesService` изолирует optional SDK:

- `initialize()` ловит отсутствие или ошибку SDK;
- `loadingReady()` отправляется не более одного раза;
- `gameplayStart/Stop()` idempotent;
- platform pause/resume events переводятся в lifecycle callbacks;
- local development не блокируется `/sdk.js`.

`YandexGamesService.requestSignedProof` calls `getPlayer({ signed: true })` only after a button press and does not store the signature. `clientAuthorized` is display-only.

`verifyYandexPlayerProof` checks HMAC-SHA256 over the decoded profile bytes, then requires `algorithm`, integer `issuedAt`, and `data.uniqueID === data.id`. A purchase payload is rejected. The signed subject is branded in this process. `bindVerifiedProviderIdentity` accepts only that object.

LINK reads the player from the live socket. RESUME looks up `player_identity_links`, reserves the proof, prepares the existing player, and publishes only after that reservation is consumed. A consume result of false, or a database error, does not send welcome or the guest session token. If the database outcome is unknown, the reservation is left in place. Migration `0009` stored SHA-256 of the proof text. New rows use the canonical byte fingerprint. A legacy row blocks only that old hash. Guest join remains the default.

`prepareJoin` takes a player lease before publish. A later attempt replaces the lease, so an older publish does not change `connectionId` or `sink`. Cleanup disconnects only the connection id captured at publish. One socket still ignores a second `join` while the first is in flight. A player who is already online does not take a second `maxPlayers` slot. An offline player still does.

## Performance boundaries

В коде уже есть несколько hard/bounded limits:

- frame delta cap `0.25 s` и `MAX_CATCH_UP_TICKS = 4`;
- adaptive world-job budget (`WORLD_JOB_BUDGET_MS = 4`, loading `10`) от remaining frame headroom;
- один новый chunk за normal gameplay frame (loading — до 8, пока есть budget);
- dirty mesh Set-dedupe; 1–2 rebuild за frame плюс time budget, unlit chunks не мешатся;
- spatial priority (ближе к игроку раньше);
- periodic chunk pruning;
- scheduled block queue max `4096`, processing max `64/tick`;
- dropped item cap default `128`;
- desktop/mobile mob and projectile caps, separation до `1024` pairs/update;
- player arrow cap `48`, lifetime `8 s`.
- redstone source/TNT/queue/steps caps.

DEV profiler (`?perf=1`) — rolling FPS/p95/p99/spike attribution **with LAST SPIKE age**, SIM subsection timers и mesh wait histograms, без per-frame console. Chunk streaming inspector (GEN/LIGHT/MESH ready vs blocked, FRONT CHUNK, F9 freeze, PLAYER-VISIBLE `WANTED→VISIBLE` / `READY-WANTED WAIT`, READY MESH STARVATION > 500 ms) только при включённом profiler, HUD 4–8 Hz. Scenarios: `?perfScenario=CREATIVE_BREAK_STRESS` / `MOB_SMOOTHNESS`. Production HUD не считает p99 и не сканирует job queues, пока profiler выключен.

Эти ограничения защищают main thread от неограниченного роста, но не заменяют device GPU QA. `npm run benchmark:performance` измеряет 81 chunk generation/meshing и 600 updates для 24 mobs; `scripts/benchmark-perf-pass.ts` — mutation/job CPU; `npm run benchmark:streaming` — CPU streaming scheduler (walk/fly/reverse/zigzag). Worker meshing по-прежнему не оправдан как следующий обязательный шаг: сначала закрыты repeated remesh, full-chunk sky на каждый break и mesh starvation from generation-frame skip.

## Правила расширения

- Новый block: выделить новый stable `BlockId`, добавить registry definition, runtime texture whitelist и tests; при special shape добавить model/collision/state явно.
- Новый item: definition + texture + recipe/drop path + stack/equipment tests.
- Новая save field: обновить `WorldSnapshot` / `SerializedWorldState`, `parseWorldSnapshot`, round-trip test и schema version policy.
- Новая simulation system: fixed tick ownership у `Game`, bounded collections, explicit dispose и serializable state при необходимости.
- Redstone extension: сохранять derived/sourced state boundary, bounded propagation и общий explosion event contract; advanced component не должен обходить эти ограничения.
- Platform feature: держать за adapter boundary; local mode должен оставаться playable.
- Asset: сначала provenance/license, затем whitelist import; наличие файла в raw `assets/` не означает разрешение на runtime use.
