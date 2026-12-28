# Рассадники мобов · 2026-12-28

## Goal

Сделать полный цикл рассадника обычного моба: редкий дроп, предмет, установка, открытая клетка с миниатюрой, серверное появление, сохранение и разрушение. Естественное появление, баланс мобов, крафт и генерация мира не менялись.

## Result

Одиннадцать природных видов получили свой блок и предмет. Смерть такого моба один раз бросает шанс 0.001 и при успехе роняет один соответствующий рассадник на землю. Поставленный блок рисуется открытой клеткой с вращающейся моделью из `mobModels.ts`. Моба создаёт только авторитетная симуляция через обычный `MobManager.spawn()`.

## Git

- Актуальный `origin/main`: `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`.
- Feature branch: `cursor/mob-spawners-dc20`, создана от этого `main`.
- Feature commit: `90935850afaf962a12ee713e7a80961e5b7267ba`. Текущий HEAD ветки — tip `cursor/mob-spawners-dc20`.
- Открытые PR, которые могут пересечься при будущем merge: #175 (`feature/autoclicker-auto-enforcement`), #171 (клиентский рендер) и #168 (специальные модели). Их незамерженные изменения в эту ветку не переносились.
- Merge в `main` и deploy не выполнялись. PROD и DEV не менялись.

## Architecture

- Блоки: `BlockId.ZombieSpawner` = 190 … `BlockId.CatSpawner` = 200 в `src/blocks/types.ts`. Определения собирает `spawnerBlocks()` в `src/blocks/registry.ts`. `RenderShape` = `mob_spawner`.
- Предметы появляются автоматически из `BLOCKS`. `placesBlockId` совпадает с блоком. Рецепта нет. В генерации мира рассадников нет.
- Сопоставление: `src/spawners/spawnerRegistry.ts` задаёт `MobKind` → `BlockId` → item id одним списком.
- Дроп: `withSpawnerLoot()` добавляет `{ min: 1, max: 1, chance: 0.001 }` в существующую таблицу. `emitDrops()` бросает `random() > chance`. Повторной выдачи нет: `finishDeath()` ставит `deathDropsEmitted`. `remove()` без смерти дроп не создаёт. Цепочка остаётся `MobManager` → `MobDrop` → `DroppedItemManager`.
- Симуляция: `MobSpawnerSystem` на сервере в `server/gameplay.ts` и в локальной сессии `Game.ts`. Индекс пополняется сканом только что загруженного чанка и событиями блока. За тик обрабатывается не больше 24 клеток, очередь круговая.
- Активация: живой не-spectator игрок в евклидовом радиусе 16 от центра блока. Несколько игроков не умножают работу. Пока игрока нет, таймер не тратится.
- Появление: до 4 попыток в области ±4 по X/Z и Y−1…Y+1. Проверка места — `MobManager.canSpawnAt()`, лимиты — `hasSpawnRoom()` и `spawn()` без `force`. Локальный лимит: 6 живых мобов того же `MobKind` в AABB ±4.
- Если появился хотя бы один моб, цикл заканчивается и ставится новая задержка 200–799 тиков. Неудачный цикл оставляет задержку на нуле и повторяется на следующем визите бюджета.
- Клиент в сети тикает рассадники с `{ spawn: false }` и не создаёт сущности.
- Рендер: `ChunkMesher` пропускает клетку и пишет её в `meshed.spawners`. `WorldRenderer.updateChests()` синхронизирует `MobSpawnerRenderer`. Геометрия клетки общая. Миниатюра — `createMobModel()`, без AI, здоровья и сетевой сущности. Вращение идёт от `dt` и ускоряется к концу задержки. Свет берётся из `applySampledEntityLight`. Частицы локальные, лимит 96.
- Предмет: инвентарная иконка — PNG 32×32. В руке и среди выброшенных предметов — та же 3D-клетка.
- Сохранение: тип хранится в `BlockId`. Отдельного `BlockRenderState` нет. Таймер не пишется на диск; после загрузки выбирается новая задержка 200–799.
- Разрушение: деревянная кирка, дроп одного предмета того же типа. Снятие блока убирает запись индекса и визуальный экземпляр.
- Коллизия и выбор — полный куб 1×1×1.

Поддержанные виды: `zombie`, `skeleton`, `nether_skeleton`, `creeper`, `spider`, `cow`, `pig`, `chicken`, `sheep`, `wolf`, `cat`. Волк и кошка входят в естественные веса `pickPassiveSpawnKind`. Страж Пекла появляется отдельным природным циклом. Исключены `mega_zombie`, `pet_bee`, `pet_creeper`.

## Implemented

- Реестр из 11 рассадников со стабильными `BlockId` 190–200.
- Дроп 1/1000 через существующие loot tables.
- Серверная симуляция с индексом, бюджетом тика и общими лимитами `MobManager`.
- Открытая 3D-клетка, вращающаяся миниатюра, локальные частицы.
- Иконки инвентаря, модель в руке и выброшенный 3D-предмет.
- Сохранение через обычный `BlockId`, разрушение киркой с возвратом предмета.
- Русские и английские названия и описания.

## Architecture decisions

- Отдельный `BlockId` на тип, без `spawnerMobKind` в состоянии блока.
- Один общий рендерер и одна геометрия клетки.
- Клиент в сети не создаёт мобов.
- Таймер не сохраняется каждую секунду; после загрузки берётся новое допустимое значение.
- Creative показывает предметы, потому что `hiddenFromGameplay` для добываемых блоков не выставлен.

## Visual assets

Общие текстуры клетки, 32×32, nearest:

- `public/textures/block/mob_spawner_base.png`
- `public/textures/block/mob_spawner_metal.png`
- `public/textures/block/mob_spawner_top.png`

Иконки предметов, 32×32:

- `public/textures/item/zombie_spawner.png`
- `public/textures/item/skeleton_spawner.png`
- `public/textures/item/nether_skeleton_spawner.png`
- `public/textures/item/creeper_spawner.png`
- `public/textures/item/spider_spawner.png`
- `public/textures/item/cow_spawner.png`
- `public/textures/item/pig_spawner.png`
- `public/textures/item/chicken_spawner.png`
- `public/textures/item/sheep_spawner.png`
- `public/textures/item/wolf_spawner.png`
- `public/textures/item/cat_spawner.png`

Исходник отрисовки: `scripts/paint-mob-spawners.mjs`. Текстуры мобов и их UV не менялись. Внутри клетки рисуется существующая модель `createMobModel()`.

## Visual QA

Локальный creative-мир. В каталоге и хотбаре видны различимые иконки всех 11 типов. Поставленные клетки зомби, скелета, крипера, паука и коровы открытые, миниатюра внутри, вращение видно на соседних кадрах. Предмет в руке и на земле — 3D-клетка. Рядом со скелетом клетка сравнивалась с каменными кирпичами, булыжником и горящими блоками. На крупных планах видны оранжевые частицы внутри клетки. Строгий вид сверху снят только с высоты одного блока: клетки читаются в ряду, но полный обход сзади отдельно не фиксировался.

## Balance

- Шанс дропа 0.001, количество 1, один бросок на смерть.
- Активация 16 блоков.
- 4 попытки за цикл.
- Задержка 200–799 тиков.
- Локальный лимит 6 мобов того же вида.
- Глобальный, hostile и passive лимиты `MobManager` сохраняются.
- Обычная добыча мобов не менялась. Мегакоины за рассадник не начисляются.

## Tests

Команды, выполненные на этой ветке 2026-12-28:

```bash
npx vitest run tests/mob-spawners-registry.test.ts tests/mob-spawners-drops.test.ts tests/mob-spawners-sim.test.ts tests/mob-spawners-render.test.ts tests/special-preview-contract.test.ts
npx vitest run tests/server/mob-spawners-authority.test.ts tests/server/mob-spawners-two-client.test.ts
npm run typecheck:client
npm run typecheck:server
npm run typecheck:sim
npm run check:boundaries
npm run build
```

Результаты:

- Unit: registry 4, drops 5, render 3, special-preview 4. Все прошли.
- Simulation: `tests/mob-spawners-sim.test.ts` — 10 тестов, все прошли. Покрыты радиус 16, spectator/creative, несколько игроков, блок клетки, локальный и глобальный лимит, соседние рассадники, четыре попытки, область 9×3×9, граница мира, повтор после неудачи, выгрузка чанка, восстановление из modifications, куб коллизии, visual-only tick, бюджет 24 и отсутствие повторного скана.
- Multiplayer: authority 2 и two-client 1, все прошли. Проверены установка, block change, серверный спавн, дроп киркой, второй клиент и переподключение.
- Typecheck client/server/sim прошёл. Import boundaries OK.
- `npm run build` прошёл. Production JS 2,205.03 kB, gzip 632.64 kB.
- Полный `npm test` не запускался.
- Visual QA выполнен в локальном creative-мире.

## Changed files

- `src/spawners/*` — реестр и симуляция.
- `src/blocks/types.ts`, `src/blocks/registry.ts`, `src/blocks/placement.ts` — id, определения, иконка.
- `src/entities/mobDefinitions.ts`, `src/entities/MobManager.ts` — дроп и общие проверки появления.
- `src/rendering/MobSpawnerRenderer.ts`, `src/rendering/mobSpawnerGeometry.ts`, `ChunkMesher.ts`, `WorldRenderer.ts`, `ItemVisualFactory.ts`, `specialBlockGeometry.ts` — клетка, миниатюра, предмет.
- `src/core/Game.ts`, `server/gameplay.ts` — тик локальной игры и сервера.
- `src/i18n/ru.ts`, `src/i18n/en.ts` — названия и описания.
- `public/textures/block/mob_spawner_*.png`, `public/textures/item/*_spawner.png` — текстуры.
- `tests/mob-spawners-*.ts`, `tests/server/mob-spawners-*.ts` — проверки.
- `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` — состояние для следующего агента.

## Performance

Индекс не сканирует уже загруженные чанки повторно. За тик посещается не больше 24 рассадников. Тест с 30 клетками подтвердил бюджет и нулевой повторный скан. Геометрия клетки общая, экземпляры снимаются при удалении блока и `dispose()`.

## Known issues

- Таймер рассадника не сохраняется. После загрузки чанка или мира задержка выбирается заново и моб не появляется мгновенно.
- Сетевой клиент не получает серверный остаток таймера. Ускорение вращения и вспышка на клиенте локальные; появление моба остаётся серверным.
- При большом числе клеток бюджет 24 откладывает визит отдельного рассадника на следующие тики.
- Пассивный рассадник использует те же правила земли, что и обычное появление: корове, кабану, курице, овце и кошке нужна трава под точкой, собаке — трава или снег. Свет для враждебного рассадника отдельно не проверяется.
- Широкая модель, например паук, стоящий вплотную к клетке, может визуально заходить на прутья. Коллизия клетки при этом остаётся полным кубом, внутрь блока моб не ставится: `canSpawnAt` требует свободного объёма.
- Вид строго сверху снят только с высоты одного блока. Полный обход клетки сзади отдельно не фиксировался.
- Ручной прогон двух живых браузерных клиентов на DEV не выполнялся. Сетевой контракт закрыт серверными тестами.

## Deferred

- Подземелья, крафт, яйца призыва, GUI смены моба и команды выдачи не входят в задачу.
- Выкладка на DEV и ручной QA после разрешения на выкладку.

## Next work

- После merge проверить на DEV установку, появление, разрушение и переподключение двух клиентов.
- При необходимости сохранить остаток таймера существующим механизмом состояния блока, не отдельной записью каждую секунду.
