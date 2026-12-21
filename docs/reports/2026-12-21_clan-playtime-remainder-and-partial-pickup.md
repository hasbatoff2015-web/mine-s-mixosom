# Остаток активного времени и частичный подбор

## Goal

Проверить, не смешивается ли дробный остаток активного времени при смене клана, дня или недели, и усилить тест реального частичного подбора.

## Result

Дефект остатка подтвердился: 900 мс в клане A и 200 мс в клане B давали клану B 1 секунду. Остаток теперь хранится по ключу игрока, клана, дня и недели. Тест частичного подбора проверяет фактические 3+3 предмета, разные event ID и повтор реального ID.

## Implemented

- `ActivePlayClock.takeRemainderMs()` / `addPendingMs()` и те же методы у трекера.
- При смене атрибуции целые секунды уходят в старый ключ, остаток миллисекунд сохраняется отдельно и не переносится в новый ключ.
- При возврате в прежний клан или период сохранённый остаток восстанавливается.
- Тест частичного подбора читает реальные вызовы `onInventoryItemAccepted`.

## Tests

- `npx vitest run tests/server/clan-progression.test.ts tests/server/clan-resource-credit.test.ts` — 25 passed
- `npm run test:server` — first run exited 0, summary truncated; repeat — 1466 passed, 81 skipped, 0 failed
- `npm run typecheck`, `typecheck:server` — PASS
- `npm run check:boundaries` — PASS
- GitHub Actions for previous HEAD `b44684d1`: no workflow runs and no commit statuses

## Git

База PR: `d5f56352f09cafa5c481c67b3846e2cfd2346901`.
Ветка: `cursor/clan-progression-treasury-quests-banners-852e`.
PR: https://github.com/hasbatoff2015-web/mine-s-mixosom/pull/165
