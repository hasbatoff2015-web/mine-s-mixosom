# Замена звукового пакета

14 декабря 2026, день по Екатеринбургу (UTC+5). Ветка `cursor/sound-pack-replacement`. Слияние и деплой не выполнялись.

## Goal

Убрать прежние семплы из распространяемой сборки и поставить вместо них утверждённый архив: Realistic Combat для PvP, Click для клика, Big Pack для остальных событий и отдельный файл взрыва для TNT. Игровые механики и аудиодвижок не менять. Сохранить вариативность, позиционирование, громкость каталога и условия воспроизведения.

## Result

В `public/audio/sfx/` 31 MP3. Тридцать заменены. `combat_hit.mp3` удалён. `totem-sound.mp3` оставлен байт в байт: в архиве нет звука тотема. Production-сборка `dist/audio/sfx/` содержит те же 31 файл, без Vorbis и без старого `combat_hit.mp3`. Каталожные громкость, высота, шины, дистанции и флаги `positional` не менялись. `AudioManager` не менялся.

## Implemented

Импорт `scripts/import-sound-pack.mjs` (`npm run audio:import-pack`) читает `assets/audio/selected-pack/`, режет цифровую тишину только по краям, сводит в один канал, поднимает или опускает пик примерно к −3 dBFS и пишет MPEG-1 Layer III, 44.1 кГц, 96 кбит/с. Vorbis в сборку не попадает: `decodeAudioData` в WebKit, включая iOS Safari и iOS-браузер Яндекса, его не декодирует.

У взрыва Freesound 40472 в источнике 109 мс тишины в начале и длинный хвост. После обрезки Chromium начинает атаку в первые 30 мс (пик 0.74) и держит буфер 1.444 с. Отдельный `startOffsetSeconds` для взрыва не нужен: смещение внутри `AudioBufferSourceNode.start` оставлено только у тотема (`0.7`), потому что у сохранённого файла тишина в начале около 0.70 с.

`combat.hit` выбирает один из пяти ударов `combat_hit_1.mp3` … `combat_hit_5.mp3`. В Chromium их длина 0.294–0.402 с, атака в первых 30 мс. Процедурный `npm run audio:generate-sfx` больше не пишет в `public/audio/sfx/`.

## Замены

| Событие | Было | Стало | Источник |
| --- | --- | --- | --- |
| `block.*.stone` | `stone_1/2.mp3` | те же имена | `dig/stone1.ogg`, `stone4.ogg` |
| `block.*.wood` | `wood_1/2.mp3` | те же имена | `dig/wood3.ogg`, `wood4.ogg` |
| `block.*.dirt` | `dirt_1/2.mp3` | те же имена | `rooted_dirt/break1.ogg`, `break3.ogg` |
| `block.*.sand` | `sand_1/2.mp3` | те же имена | `dig/sand1.ogg`, `sand3.ogg` |
| `block.*.wool` | `wool_1/2.mp3` | те же имена | `dig/cloth2.ogg`, `cloth4.ogg` |
| `block.*.glass`, `glass.break` | `glass_1.mp3` | тот же файл | `random/glass2.ogg` |
| `explosion` | `explosion.mp3` | тот же файл | `freesound_community-medium-explosion-40472.mp3` |
| `bow.shoot` | `bow_shoot.mp3` | тот же файл | `random/bow.ogg` |
| `arrow.hit` | `arrow_hit.mp3` | тот же файл | Realistic Combat `bowhit3.ogg` |
| `combat.hit` | `combat_hit.mp3` | пять `combat_hit_*.mp3` | Realistic Combat `hit1`…`hit5` |
| `player.hurt` | `player_hurt.mp3` | тот же файл | `damage/hit1.ogg` |
| `item.pickup` | `item_pickup.mp3` | тот же файл | `random/pop2.ogg` |
| `food.eat` | `food_eat.mp3` | тот же файл | `random/eat1.ogg` |
| `potion.drink` | `potion_drink.mp3` | тот же файл | `random/drink.ogg` |
| `door.open` / `door.close` | `door_open/close.mp3` | те же имена | `wooden_door/open4.ogg`, `close2.ogg` |
| `chest.open` / `chest.close` | `chest_open/close.mp3` | те же имена | `chest/open.ogg`, `close2.ogg` |
| `redstone.click` | `click.mp3` | тот же файл | `click/click.ogg` |
| `fire.ignite` | `fire_ignite.mp3` | тот же файл | `fire/ignite.ogg` |
| `water.splash` | `water_splash.mp3` | тот же файл | `liquid/splash2.ogg` |

Удар, слом, установка и шаг одного материала по-прежнему делят одну пару файлов и различаются громкостью и высотой. Игрок по-прежнему слышит свои шаги без панорамы.

## Не вошло в сборку

- `last hit before kill.ogg`. Отдельного события добивания нет. В случайные `combat.hit` файл не подмешан: финальный удар звучал бы на обычных попаданиях.
- `random/explode1.ogg`. Для взрыва указан другой файл. Событие `explosion` одно на TNT, крипера и остальные взрывы, поэтому все они играют семпл Freesound.
- `random/levelup.ogg`. События уровня или опыта в игре нет.
- `click/click_stereo.ogg`. После декодирования PCM совпадает с `click/click.ogg`. В каталоге один клик.

## Оставшиеся вопросы

- `totem.activate` без замены. `levelup.ogg` — не тотем. Файл `totem-sound.mp3` прежний, joint stereo, `startOffsetSeconds` `0.7`, громкость `0.225`. Перекодирование сдвинуло бы эту точку: тишина кончается около 0.70 с.
- Взрыв и всплеск длиннее старого синтезатора: в Chromium 1.444 с и 1.395 с. Это тело семпла, не хвостовая тишина. Громкость каталога `1.0` и `0.5`.
- Клик выходит на пик примерно к 40 мс. Это атака самого семпла, смещение в каталоге не ставилось.
- Песок раньше имел пик около −22 dB и теперь на общем уровне −3 dBFS. Сундук и питьё чуть разреженнее старых синтезированных семплов при том же пике.
- iOS-устройство здесь не запускалось. Совместимость опирается на моно MPEG-1 Layer III, который декодирует WebKit. Headless Chromium декодировал все 31 файл: у 30 новых ровно один канал и 44.1 кГц, ошибок не было.

## Changed files

- `public/audio/sfx/*.mp3` — новый пакет, старый `combat_hit.mp3` удалён.
- `assets/audio/selected-pack/` — исходники, в клиентский `dist` не копируются.
- `src/audio/soundCatalog.ts` — пять файлов `combat.hit`, бюджет 31.
- `scripts/import-sound-pack.mjs`, `scripts/generate-core-sfx.mjs`.
- `tests/audio-sfx.test.ts`, `tests/import-sound-pack.test.mjs`, `tests/minecraft-reference-extractor.test.mjs`.
- `docs/AUDIO_ASSETS.md`, `docs/ARCHITECTURE.md`, `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`.

## Architecture decisions

Движок, шины, дедупликация взрыва и боевых звуков, каденция копания и шагов не менялись. Обрезка тишины сделана в файле, а не новым смещением: так голос не занимает шину после конца звука и не ждёт 109 мс перед взрывом. Стерео взрыва сведено в моно до панорамы.

## Tests

Профильный прогон: `tests/audio-sfx.test.ts`, `tests/import-sound-pack.test.mjs`, `tests/minecraft-reference-extractor.test.mjs`, `tests/online-gameplay-polish.test.ts`. **4 файла, 45 тестов, все прошли.** `tsc --noEmit` прошёл внутри `npm run build`.

Headless Chromium, `AudioContext.decodeAudioData`: 31/31, состояние контекста `running`. Новые файлы — `ch=1`, `sr=44100`. У взрыва `lead30ms=0.7381`. У тотема `ch=2`, `lead30ms=0.0000`.

## Visual QA

Игровой прослушки не было. В этой среде нет вывода на динамики, и перед слиянием звук нужно оценить в игре.

## Performance

Каталог вырос с 27 до 31 файла. Папка `public/audio/sfx/` — 376 КиБ (прежде около 240 КиБ). `dist/audio/sfx/` — те же 376 КиБ, 31 файл. Production build: **27.02 МиБ, 515 файлов**. `check:size` и `check:archive` прошли. Лимит Яндекс Игр 100 МиБ не задет. Основной объём сборки по-прежнему у PNG меню, не у звука.

## Known issues

См. раздел «Оставшиеся вопросы». Полный `npm test` не гонялся: в нём остаются прежние посторонние падения, к этому пакету не относящиеся.

## Deferred

Прослушка на desktop и телефоне. Отдельный звук добивания, отдельный взрыв крипера и звук тотема — только если появится свой семпл и отдельное решение, не в этом изменении.

## Next work

Послушать TNT, удар, урон, лук, шаг, сундук, дверь и клик редстоуна. После этого решать, нужна ли другая громкость всплеска и взрыва.

## Привязка существующих звуков · 2026-12-16

- Лава ведром, набор и выливание, играет `water.splash` только после реального изменения клетки. Вода не менялась.
- Стекло, лёд и светокамень: шаг — `block.step.stone`, удар, установка и слом — соответствующие события камня. Отдельный `glass_1.mp3` из сборки убран.
- `ui.click` добавлен на кнопки окон инвентаря, аукциона, обмена, друзей, магазина, настроек и других `.modal-backdrop`. Кнопки с `data-slot` не звучат. Слушатель по-прежнему один.

Архив `sounds mine.zip` в этой среде не оказался, поэтому `activate tnt`, `death`, `firework`, `swiming` и новый `totem` в этот коммит не входили.

## Follow-up

Три правки на той же ветке, без смены остальных семплов и механик.

- Переключение рычага приходило как `block_update` с тем же id. Клиент играл установку блока вместе с `redstone.click`. Теперь такой пакет молчит. Установка рычага с воздуха и его слом звучат по-прежнему. Кнопка и другие блоки не менялись.
- `ui.click` — `ui_click.mp3`, локальный, громкость `0.5`. Один слушатель в фазе capture на корне интерфейса: активные кнопки внутри `.menu-screen` и `.pause-overlay`. Выключенные, HUD и внутриигровые окна вроде аукциона молчат. Пока мир на паузе, этот вызов проходит с `audibleWhilePaused`; остальные события по-прежнему отбрасываются.
- Громкость группы `sand` умножена на `0.8` для удара, слома, установки и шага. Гравий использует ту же группу. Дерево, камень, земля, шерсть и стекло прежние.

## Git

Ветка от `main` `321d1e3a`. Первый пакет: `6c4ffd2e875fb5b41708d89265902b0258398270`. Слияние не делалось.
