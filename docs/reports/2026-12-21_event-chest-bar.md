# Бар сундука события

## Goal

Показать игроку рядом с заданной админом точкой такой же верхний бар, как у босса: оранжевый отсчёт до появления сундука и зелёный отсчёт до открытия.

## Result

`/events bar here` или `/events bar <x> <y> <z>` задаёт точку. В радиусе 100 блоков виден бар. Предупреждение красит его в оранжевый, спавн — в зелёный, открытие убирает бар. Бар босса важнее, если игрок его видит.

## Implemented

- Снимок бара уходит сообщением `event_chest_bar` при входе и при смене фазы.
- До спавна подпись «Сундук события», после спавна «Сундук события - x y z».
- `/events bar` показывает точку, `/events bar clear` выключает бар.
- Без заданной точки бар не показывается.

## Changed files

- `shared/eventChestBar.ts`, `shared/protocol.ts`
- `server/services/worldEvents.ts`, `server/builtin-plugins/worldEvents.ts`, `server/WorldInstance.ts`, `server/AnarchyServer.ts`
- `src/core/Game.ts`, `src/ui/GameUI.ts`, `src/style.css`, `src/dev/UiQaHarness.ts`, `src/main.ts`
- tests and docs listed below

## Architecture decisions

Клиент считает процент сам, сервер не шлёт бар каждый тик. Приоритет босса считается на клиенте той же проверкой дистанции, что и бар босса. Точка бара хранится в состоянии ивентов, а не в конфиге, чтобы `/events reload` её не стирал.

## Tests

- `npx vitest run tests/event-chest-bar.test.ts tests/server/world-events.test.ts tests/server/world-events-plugin.test.ts` — 42 passed
- `npm run typecheck`, `npm run check:boundaries` — PASS

## Visual QA

- `?qaUi=event-chest-warning`: оранжевый бар «Сундук события», 62%.
- `?qaUi=event-chest-locked`: зелёный бар «Сундук события - 40 68 -12», 70%.
- `?qaUi=event-chest-boss`: при видимом боссе остаётся красный бар «ТИТАНОВЫЙ МУТАНТ».

## Performance

Одно сравнение снимка за тик. Повторная рассылка только когда фаза, точка или координаты сундука изменились.

## Known issues

- Пока сундук ещё не выбран, в подписи нет координат: место спавна заранее неизвестно.
- Радиус считается в 3D от точки админа, не от самого сундука.

## Deferred

Отдельный бар, если оба события нужны на экране сразу.

## Next work

Проверить бар на живой Анархии после выкладки.

## Git

База: `origin/main`.
Ветка: `cursor/event-chest-bar-cda3`.
