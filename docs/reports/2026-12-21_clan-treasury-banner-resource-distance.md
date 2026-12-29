# Казна, знамёна, административная выдача и дистанция

## Goal

Исправить идемпотентность пополнения казны и платной смены знамени, исключить остатки `/give` из ресурсных заданий и перестать терять дистанцию меньше метра.

## Result

Все четыре дефекта подтвердились на `76d2a11a`. JSON-списание казны теперь пишется с `pairId`, равным `requestId`. Повтор запроса сверяет игрока, клан и сумму. Платная смена знамени хранит `designId`. Остаток `/give` получает серверный признак `questCredit: false`. Дистанция получает отдельный идентификатор каждого отрезка.

## Implemented

- Legacy JSON `withdraw()` получает строковый `pairId`. Повтор того же `pairId` не списывает монеты второй раз.
- PostgreSQL по-прежнему получает `EconomyCommandRequest`. Повтор с другим payload отклоняется.
- `prepareDeposit()` принимает существующую запись только при совпадении `playerId`, `clanId` и `amount`.
- Recovery засчитывает JSON debit только если игрок, сумма и причина `CLAN_TREASURY` совпадают с pending-записью.
- Платная смена знамени пишет `metadata.designId`. Повтор с другим дизайном отклоняется. Старые ledger-записи без поля загружаются.
- После списания казны `selectBanner()` заново читает прогресс, потому что `progressOf()` заменяет объект записи.
- Дробный недельный прогресс больше не обрезается при каждом `progressOf()`.
- Выпавший остаток `/give` не объединяется с обычным дропом и не вызывает `onInventoryItemAccepted`.
- `noteExplore()` нумерует отрезки и принимает серверный `segmentKey`. Телепорты и скачки `>= 12` по-прежнему не считаются.

## Changed files

- `server/services/clan.ts`
- `server/services/clanProgressionEngine.ts`
- `server/services/economy.ts`
- `server/services/activePlaytime.ts`
- `server/WorldInstance.ts`
- `server/gameplay.ts`
- `src/entities/DroppedItemManager.ts`
- `tests/server/clan-progression.test.ts`
- `tests/server/clan-resource-credit.test.ts`

## Architecture decisions

Клиент по-прежнему передаёт только intent. Происхождение дропа, дистанция и итог списания считает сервер. PostgreSQL-схема не менялась.

## Tests

- `npx vitest run tests/server/clan-progression.test.ts tests/server/clan-resource-credit.test.ts` — 32 passed, 0 failed, exit 0
- `npm run test:server` — первый повторный прогон: 1 failed (`tick-latency`, 74.54 ms), 1472 passed, 81 skipped, exit 1. Повтор: 1473 passed, 81 skipped, 0 failed, exit 0
- `npm run typecheck`, `typecheck:server`, `typecheck:client` — exit 0
- `npm run check:boundaries` — exit 0
- Реальный PostgreSQL не запускался: нет `FC_DATABASE_URL`

Локальные тесты не заменяют GitHub CI.

## Known issues

- Реальный PostgreSQL в этой среде не запускался: нет `FC_DATABASE_URL`. Проверка payload сделана сервисным двойником postgres-порта.
- Ручная проверка вкладок клана не выполнялась.

## Git

Ветка `cursor/clan-progression-treasury-quests-banners-852e`. База PR не обновлялась.
