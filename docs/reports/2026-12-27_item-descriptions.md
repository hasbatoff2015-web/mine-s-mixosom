# Описания неочевидных предметов · 2026-12-27

## Goal

Показать короткие пояснения неочевидных предметов в существующей подсказке. Обычное описание и жёлтая особая отметка должны читаться как разные типы информации. Серверные механики, протокол и рецепты не менять.

## Result

Десять предметов получили нейтральные описания в tooltip под названием. Меч последнего удара, служебная доска объявлений, коллекционная картина, название зачарования и служебные подписи аукциона остались жёлтыми. `main` не изменялся, merge и deploy не выполнялись.

## Implemented

- `RU_ITEM_DESCRIPTIONS` хранит функциональные описания, `RU_ITEM_SPECIAL_HINTS` — жёлтые отметки.
- Реестр переносит `description` и `specialHint` в блоки, ресурсы, еду и остальные типы предметов.
- Tooltip показывает название, затем описание, затем особую отметку.
- Аукцион больше не прячет описание за «Ваш лот» или «Заберите этот предмет».
- Название зачарования больше не затирает описание предмета.

## Changed files

- `src/i18n/ru.ts`
- `src/i18n/displayNames.ts`
- `src/i18n/index.ts`
- `src/items/types.ts`
- `src/items/registry.ts`
- `src/ui/itemTooltip.ts`
- `src/ui/GameUI.ts`
- `src/ui/auctionGui.ts`
- `src/style.css`
- `tests/item-descriptions.test.ts`
- `tests/creeper-fence-plants-tooltip-ru.test.ts`
- `tests/item-tooltip-touch.test.ts`
- `tests/auction-gui.test.ts`
- `tests/utility-items.test.ts`
- `tests/portal-chest.test.ts`
- `tests/repair-potion.test.ts`
- `tests/collectible-paintings.test.ts`
- `tests/god-sword.test.ts`
- `docs/PROJECT_STATE.md`
- `docs/ROADMAP.md`
- `docs/ARCHITECTURE.md`

## Architecture decisions

Описания остаются клиентским представлением и ключуются стабильными ID. Общий `slotHtml` раздаёт их во все окна. `itemSourceHint` не менялся.

## Tests

- `npm run typecheck` — exit 0
- `npx vitest run tests/creeper-fence-plants-tooltip-ru.test.ts tests/item-tooltip-touch.test.ts tests/auction-gui.test.ts tests/utility-items.test.ts tests/portal-chest.test.ts tests/item-descriptions.test.ts tests/repair-potion.test.ts tests/collectible-paintings.test.ts tests/god-sword.test.ts tests/enchanting-ui.test.ts tests/announcement-board.test.ts` — 11 files, 152 tests, exit 0

## Visual QA

Проверено в Chrome на `?qaUi=creative` и `?qaUi=auction`.

- Desktop hover: зелье починки и динамит показывают серое описание; меч последнего удара остаётся жёлтым; камень показывает только имя.
- Mobile tap 844×390: те же описания остаются на экране над пальцем и не перекрываются удерживаемым стаком. Сенсорный `pointerup` ищет слот по координатам из-за pointer capture и не прячет подсказку следующим touch `pointermove`.
- Аукцион сохраняет цену, продавца и жёлтую отметку «Ваш лот».

Оставшиеся старые особенности: в QA-тексте лота «Ваш лот» уже есть в meta-строке, поэтому жёлтая отметка повторяет её; нижняя карточка аукциона на узком экране может обрезаться.

## Performance

Новые строки читаются из уже загруженных определений предметов. Отдельных окон и постоянных подписей на слотах нет.

## Known issues

Тексты сверены с текущими обработчиками. Расхождения, которые не менялись:

- Тотем Пекла после спасения оставляет 1 HP и дополнительно даёт регенерацию, огнестойкость и поглощение. В описании указаны только 1 HP, вторая рука и расход.
- Ведро молока снимает статусные эффекты и поглощение, но не гасит физическое горение (`fireTicks`).

## Deferred

Английские описания не добавлялись: текущий клиент показывает русские названия.

## Next work

При необходимости расширить описания на другие неочевидные предметы тем же словарём.

## Git

Ветка `cursor/item-descriptions-tooltip-b59e` начата от `main` `a7cee1a7175d88613574887ec508e8eb853a789d`. Пока шла работа, в `main` вошёл PR #172 (`84ac70e41e0370eba33a2eacca3f026843e1ff50`); PR #171 остаётся открытым. В feature-ветку подтянут актуальный `main`. Сам `main` этой задачей не изменялся, merge PR и deploy не выполнялись.
