# Редизайн окна клана

## Goal

Сделать окно клана участника отдельным игровым экраном по концепту с крупной эмблемой, четырьмя вкладками и подсказками.

## Result

Карточка участника стала шире. Название, уровень и опыт собраны в шапке. Обзор, задания, казна и внешний вид показывают основные значения сразу, а пояснения открываются подсказкой. Серверная логика не менялась.

## Changed files

- `src/ui/GameUI.ts`
- `src/ui/clanGui.ts`
- `src/style.css`
- `src/dev/UiQaHarness.ts`
- `tests/clan-gui.test.ts`

## Tests

- `npx vitest run tests/clan-gui.test.ts` — 10 passed, exit 0
- `npm run typecheck`, `typecheck:client` — exit 0
- `npm run check:boundaries` — exit 0
- Браузерная проверка QA-сцены `clan-progress` на 1280×720 и 390×740

## Git

Ветка `cursor/clan-progression-treasury-quests-banners-852e`. PR остаётся Draft.
