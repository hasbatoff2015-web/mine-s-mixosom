# Единый учёт ресурсов и активного времени клана

## Goal

Убрать двойное начисление `resource_items_acquired` и привязать активное время к конкретному членству в клане.

## Result

Ресурс засчитывается один раз и только после фактического приёма в инвентарь. Активное время для содержания и временных заданий считается только пока игрок состоял в этом клане.

## Implemented

- `onAcceptedBlockDrop` больше не пишет клановый прогресс. `ResourceService.noteMine` сохранён.
- `onInventoryItemAccepted` вызывается после успешного `inventory.add` при Magnetism и при подборе.
- `itemPickup` остаётся отменой до добавления в инвентарь и сам прогресс не начисляет.
- Частичный подбор получает отдельный event ID по остатку и принятому количеству.
- Активное время пишется в `playtimeClanDay` / `playtimeClanWeek`.
- `WorldInstance` фиксирует `clanId`, день и неделю интервала и сбрасывает секунды до смены атрибуции.
- Старые `playtimeDay` / `playtimeWeek` загружаются, но не используются для активности клана.

## Changed files

- `server/gameplay.ts`
- `server/WorldInstance.ts`
- `server/services/clan.ts`
- `server/services/clanProgressionEngine.ts`
- `tests/server/clan-progression.test.ts`
- `tests/server/clan-resource-credit.test.ts`
- docs

## Architecture decisions

Клиент не передаёт прогресс, время или `clanId`. Сервер атрибутирует интервал сам. Формула содержания и порог 3 часа не менялись.

## Tests

- Добыча без Magnetism не даёт прогресс до подбора.
- Magnetism засчитывает принятую часть сразу и не повторяет её при следующем тике.
- Полный инвентарь, отменённый подбор и `/give` не увеличивают прогресс.
- Частичный подбор суммирует фактически принятое количество; повтор event ID не дублирует.
- Подбор другим игроком кредитует его дневное задание, а не добытчика.
- Время до вступления, в другом клане и после выхода не переносится.
- Старые глобальные секунды не делают члена активным.
- Граница дня и недели разделяет секунды по зафиксированным ключам.

## Verification

- Focused clan tests including resource credit — 53 passed
- `npm run test:server` — first run failed only `tick-latency` at 58.48 ms. Isolated retry passed at 47.90 ms. Full suite retry — 1464 passed, 81 skipped
- `npm run typecheck`, `typecheck:server`, `typecheck:client`, `typecheck:sim` — PASS
- `npm run check:boundaries` — PASS
- `npm run test:sim` — 74 passed
- `npm run build`, `build:server`, `build:admin` — PASS

## Known issues

- Переплавка в печи по-прежнему не атрибутируется игроку.
- `/give` с полным инвентарём роняет остаток в мир; последующий подбор этого остатка идёт обычным путём подбора.
- `origin/main` ушёл вперёд относительно базы PR; ветка не ребейзилась.

## Git

База PR: `d5f56352f09cafa5c481c67b3846e2cfd2346901`.
Ветка: `cursor/clan-progression-treasury-quests-banners-852e`.
PR: https://github.com/hasbatoff2015-web/mine-s-mixosom/pull/165
