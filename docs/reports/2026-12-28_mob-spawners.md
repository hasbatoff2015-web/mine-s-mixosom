# Рассадники мобов · 2026-12-28

## Goal

Довести уже существующую систему рассадников: исправить симуляцию, убрать клиентскую имитацию серверного таймера и заменить промышленный каркас на тёмную решётчатую клетку с парящей миниатюрой и огненными искрами. Одиннадцать видов, дроп 1/1000, серверная авторитетность и сохранение через `BlockId` сохранены.

## Result

Клетка больше не выглядит как рама с толстыми стойками и плитой. Это компактный тёмный металлический куб 1×1×1 с тонкими прутьями на всех шести гранях. Миниатюра существующей модели парит в центре, вращается и слегка покачивается. Внутри летают небольшие оранжевые искры. Цикл появления делает до четырёх попыток и не останавливается после первого успеха. Клиент в сети не создаёт мобов и не выбирает новый серверный delay.

## Git

- Актуальный `origin/main`: `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`.
- Feature branch: `cursor/mob-spawners-dc20`.
- Предыдущий опубликованный HEAD до этой правки: `79e565aa94aface61e5e24cfc27a112b721f1d8c`.
- Открытые PR, которые могут пересечься при будущем merge: #175, #171 (`codex/client-fps-six-stages`) и #168 (`cursor/special-models-3155`). Их незамерженные изменения в эту ветку не переносились.
- Merge в `main` и deploy не выполнялись. PROD и DEV не менялись.

## Cause of the old look

Первая клетка собиралась из `POST = 2/16`, `BASE_H = 2/16` и `RAIL = 1.5/16`. Получались толстые угловые колонны, широкие рамы и сплошная нижняя плита. Боковые грани не имели полной сетки прутьев. Текстуры были светло-серым промышленным металлом. `fitSpawnerPreview()` ставил миниатюру на `SPAWNER_PREVIEW_FLOOR_Y`, поэтому моб стоял на платформе.

Промежуточная правка сетки сначала протянула прутья через весь объём куба. Это закрывало миниатюру и не оставляло пустого центра. Финальная геометрия держит прутья только на гранях.

## Architecture

- Блоки: `BlockId.ZombieSpawner` = 190 … `BlockId.CatSpawner` = 200. `RenderShape` = `mob_spawner`.
- Сопоставление: `src/spawners/spawnerRegistry.ts`.
- Дроп: `withSpawnerLoot()` добавляет `{ min: 1, max: 1, chance: 0.001 }`. Повторной выдачи нет: `finishDeath()` ставит `deathDropsEmitted`.
- Симуляция: `MobSpawnerSystem` на сервере и в локальной сессии. Отдельный RNG `seededRandomFn(\`spawner:${world.seed}\`)`. Индекс пополняется сканом нового чанка и событиями блока. За тик не больше 24 клеток.
- Активация: живой не-spectator игрок в радиусе 16. Несколько игроков не умножают работу.
- Появление: до 4 попыток, X/Z = `block + random()*8 - 4`, Y ∈ {y−1, y, y+1}. Перед каждой попыткой проверяются локальный лимит 6 и `hasSpawnRoom()`. `canSpawnAt(..., 'spawner')` требует свободный хитбокс, отсутствие жидкости и твёрдый нежидкий пол. Трава и снег нужны только природному пассивному появлению.
- Если появился хотя бы один моб или сработал локальный/глобальный лимит, после цикла ставится новая задержка 200–799. Если все четыре точки не подошли, delay остаётся 0.
- Сетевой клиент вызывает `tick(..., { spawn: false })`: индексирует клетки, не уменьшает delay, не вызывает `randomDelay()` и не создаёт мобов. Вращение и частицы не зависят от локального countdown.
- `MobManager.spawn()` по-прежнему сам вызывает `allowSpawn`. Рассадник не дублирует этот вызов и не использует `force`.
- Рендер: общая геометрия клетки, общие материалы, nearest 32×32. Миниатюра — `createMobModel()`, без сущности `MobManager`. Частицы локальные, лимит 96, генератор `Math.random`.
- Сохранение: тип в `BlockId`. Таймер на диск не пишется.

Поддержанные виды: `zombie`, `skeleton`, `nether_skeleton`, `creeper`, `spider`, `cow`, `pig`, `chicken`, `sheep`, `wolf`, `cat`.

## Geometry

`src/rendering/mobSpawnerGeometry.ts`:

- Толщина рамки `1/16`, внутренние прутья чуть тоньше.
- На каждой грани сетка 4×4 ячейки: прутья по рёбрам плюс линии 0.25 / 0.5 / 0.75.
- Верх — такая же решётка. Низ — тонкий каркас с поперечинами, без плиты.
- Все cuboid лежат внутри `[0,1]³`. Центр клетки пустой.
- Миниатюра центрируется по Y=0.5, высота до 0.46, ширина до 0.40. Покачивание ±0.028.

## Implemented

- Решётчатая клетка, тёмные собственные текстуры, парящая миниатюра, искры.
- До четырёх попыток за цикл, несколько успехов подряд, сброс delay при лимите 6.
- Равномерные координаты и три целых уровня Y.
- Разделение NATURAL / SPAWNER для пассивного пола.
- Клиентский visual-only tick без записи серверного таймера.
- Отдельный RNG рассадников.
- Регрессии `allowSpawn`, всех 11 видов, геометрии и частиц.

## Architecture decisions

- Отдельный `BlockId` на тип, без состояния таймера в блоке.
- Одна геометрия клетки для мира, руки и выброшенного предмета.
- Клиент в сети не моделирует серверный цикл.
- Природные ограничения пола не переносятся на `SPAWNER`. Свободный объём, граница мира, загруженный чанк и caps `MobManager` сохранены.
- Косметический RNG частиц не входит в игровую последовательность.

## Visual assets

- `public/textures/block/mob_spawner_base.png`
- `public/textures/block/mob_spawner_metal.png`
- `public/textures/block/mob_spawner_top.png`
- `public/textures/item/*_spawner.png`
- Исходник: `scripts/paint-mob-spawners.mjs`. Тёмный графит, пиксельный шум, без светлых листовых панелей.

## Visual QA

Локальный creative-мир на `http://127.0.0.1:4173/`. Проверены каталог/хотбар, рука, выброшенный предмет, ряд клеток, вид спереди, сбоку, под углом и сверху решётки. В клетках видны миниатюры зомби, скелета, крипера, паука, коровы и других выданных типов. Рядом стоят обычные блоки мира. Частицы читаются как мелкие оранжевые точки внутри клетки.

Скриншоты этой правки:

- `/opt/cursor/artifacts/spawner-fix/22-held-zombie.png`
- `/opt/cursor/artifacts/spawner-fix/23-row-front.png`
- `/opt/cursor/artifacts/spawner-fix/24-row-angle.png`
- `/opt/cursor/artifacts/spawner-fix/25-close-particles-a.png`
- `/opt/cursor/artifacts/spawner-fix/26-close-particles-b.png`
- `/opt/cursor/artifacts/spawner-fix/27-side.png`
- `/opt/cursor/artifacts/spawner-fix/12-top-view.png`
- `/opt/cursor/artifacts/spawner-fix/29-dropped.png`
- `/opt/cursor/artifacts/spawner-fix/31-close-multi.png`
- `/opt/cursor/artifacts/spawner-fix/10-zombie-close-later.png`

Старый промышленный вид для сравнения: `/opt/cursor/artifacts/shots5/15-placed-1-zombie.png`.

## Balance

- Шанс дропа 0.001, количество 1, один бросок на смерть.
- Активация 16 блоков.
- 4 попытки за цикл.
- Задержка 200–799 тиков.
- Локальный лимит 6 мобов того же вида.
- Глобальные, hostile и passive лимиты `MobManager` сохраняются.
- Обычная добыча мобов не менялась.

## Tests

```bash
npx vitest run tests/mob-spawners-registry.test.ts tests/mob-spawners-drops.test.ts tests/mob-spawners-sim.test.ts tests/mob-spawners-render.test.ts tests/special-preview-contract.test.ts
npx vitest run tests/server/mob-spawners-authority.test.ts tests/server/mob-spawners-two-client.test.ts
npm run typecheck:client
npm run typecheck:server
npm run typecheck:sim
npm run check:boundaries
npm run build
npm test
```

Результаты этой правки:

- Unit: registry 4, drops 5, render 5, special-preview 4. Все прошли.
- Simulation: 15 тестов. Покрыты радиус 16, spectator/creative, несколько игроков, блок клетки, локальный лимит со сбросом delay, глобальный лимит, несколько появлений за цикл, равномерные координаты, Y−1/Y/Y+1, все 11 видов на камне, корова без травы только для SPAWNER, `allowSpawn` без `force`, visual-only tick без перезаписи delay, бюджет 24.
- Multiplayer: authority 2 и two-client 1, все прошли.
- Typecheck client/server/sim прошёл. Import boundaries OK.
- `npm run build` прошёл. Production JS 2,205.80 kB, gzip 633.04 kB.
- Полный `npm test`: 528 файлов прошли, 14 skipped, 10 файлов упали. Все рассадниковые тесты прошли. Падения, связанные с этой системой и исправленные после прогона: `classic-combat-integration` (фикстура без `session.spawners`), `crafting-balance` (не было источника для 11 предметов), `economy-rebalance` (таблица лута стража Пекла и курицы теперь включает рассадник). Повторно прогнаны и прошли. Остальные падения не относятся к рассадникам: отсутствует PIL, нет `dist/server/index.mjs`, устаревшие контрактные строки `Game.ts`/`GameUI.ts`, которые уже отличаются и на `origin/main`, плюс два нагрузочных/визуальных теста (`tick-load-flight`, `arrow-visual-cleanup`, `player-drop-distance`).

## Changed files

- `src/rendering/mobSpawnerGeometry.ts`, `MobSpawnerRenderer.ts`, `ItemVisualFactory.ts` — решётка, парящая миниатюра, частицы.
- `src/spawners/MobSpawnerSystem.ts`, `src/spawners/index.ts` — попытки, координаты, лимит, visual-only tick.
- `src/entities/MobManager.ts` — `canSpawnAt` для `natural` и `spawner`.
- `src/core/Game.ts`, `server/gameplay.ts` — отдельный RNG рассадников.
- `scripts/paint-mob-spawners.mjs` и текстуры клетки/иконок.
- `tests/mob-spawners-sim.test.ts`, `tests/mob-spawners-render.test.ts`.
- `docs/PROJECT_STATE.md`, `docs/ARCHITECTURE.md`, этот отчёт.

## Performance

Геометрия и материалы клетки общие. Экземпляры снимаются при удалении блока. Bounding box миниатюры считается при создании. Частицы ограничены 96 точками. `WorldRenderer` синхронизирует только клетки загруженных chunk visual. Бюджет симуляции 24 клетки за тик сохранён.

## Known issues

- Таймер рассадника не сохраняется. После загрузки задержка выбирается заново.
- Сетевой клиент не получает серверный остаток таймера. Это сделано специально: клиент не имитирует чужой countdown. Появление моба остаётся серверным.
- При большом числе клеток бюджет 24 откладывает визит отдельного рассадника.
- Строгий вид сверху в одном из прогонов не поймал клетку в кадре; решётка верхней грани видна на соседних ракурсах.
- Ручной прогон двух живых браузерных клиентов на DEV не выполнялся.

## Deferred

- Подземелья, крафт, яйца призыва, GUI смены моба.
- Выкладка на DEV и ручной QA после разрешения на выкладку.

## Next work

- После merge проверить на DEV установку, появление, разрушение и переподключение двух клиентов.
- При необходимости сохранить остаток таймера существующим механизмом состояния блока, без записи каждый тик.
