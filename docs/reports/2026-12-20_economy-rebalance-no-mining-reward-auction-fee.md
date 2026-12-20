# Ребаланс экономики: добыча без выплаты и комиссия аукциона

## Goal

Первый этап ребаланса MegaCraft Online: убрать создание Мегакоинов за добычу блоков, зафиксировать выплаты за мобов и ввести уничтожаемую комиссию 2% с успешной продажи на аукционе. Экономики Anarchy, Survival и Peaceful остаются раздельными. Клановая система не менялась.

## Result

Добыча любых блоков, включая AutoMine, больше не создаёт `BLOCK_BREAK`. Адский скелет платит 20 МК, Мега-зомби — 0. Успешная продажа списывает у покупателя полную цену и зачисляет продавцу цену минус `floor(price * 200 / 10000)`. Комиссия уничтожается в той же операции. Неуспешная сделка комиссию не оставляет.

## Implemented

- `blockReward()` всегда возвращает 0. `BLOCK_REWARDS` пуст, новые блоки тоже не получают выплату.
- `rewardBlockBreak` в Legacy JSON и PostgreSQL не начисляет деньги и не пишет источник `BLOCK_BREAK`.
- Плагин экономики больше не ставит отложенную выплату через `scheduleRewardedBreak`.
- В `MOB_REWARDS` добавлен `nether_skeleton: 20`. `mega_zombie`, волк, кошка и питомцы по-прежнему платят 0.
- Формула комиссии живёт в `shared/auctionFee.ts`.
- `CurrencyPort.settleWithFee` / `refundWithFee` проводят продажу и возврат атомарно.
- Обычный `settle()` не менялся.
- Экран подтверждения продажи показывает цену, комиссию 2% и ожидаемую сумму продавца.
- История продажи показывает исходную цену, удержанную комиссию и полученную сумму.

## Changed files

- `shared/auctionFee.ts`, `shared/auctionHistory.ts`, `shared/protocol.ts`
- `server/services/economy.ts`, `server/economy/currencyPort.ts`, `server/economy/postgresAuthority.ts`
- `server/economy/service.ts`, `server/economy/repository.ts`, `server/economy/postgresRepository.ts`, `server/economy/types.ts`
- `server/services/auction.ts`, `server/builtin-plugins/economy.ts`
- `src/ui/auctionGui.ts`, `src/ui/GameUI.ts`, `src/style.css`
- Тесты экономики, аукциона, GUI и durable settlement
- `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`

## Architecture decisions

Клиент только показывает расчёт. Сервер заново считает комиссию из `listing.price`.

Legacy JSON: `settleWithFee` проверяет балансы, пишет обе проводки и сохраняет один раз. Повтор того же `pairId` не двигает деньги. Перед записью пары сервис сохраняет `economy/pair-journal`. Если запись балансов или истории не удалась, оба файла возвращаются к предыдущему состоянию. Если процесс упал после журнала, следующий `load()` дописывает ту же пару.

PostgreSQL: одна операция `TRANSFER` с источником `AUCTION_PURCHASE`. Нога покупателя `-price`, нога продавца `+(price - fee)`. Комиссия хранится в metadata (`price`, `fee`, `sellerPayout`, `destroyed`). Отдельного кошелька аукциона нет. Повтор источника сравнивает исходные ноги и не пересчитывает комиссию.

Возврат: `refundWithFee` сначала находит исходную продажу и сверяет pair/source, продавца, покупателя, цену и комиссию. Без этой продажи деньги не создаются. Совпадающий повтор возвращает replay, другой запрос отклоняется. Затем продавец отдаёт выплату, покупатель получает полную цену, уничтоженная комиссия восстанавливается. Источник `AUCTION_REFUND` идемпотентен.

Durable payload сохраняет `fee`, `sellerPayout` и `feeBps`. Восстановление использует сохранённую комиссию этой сделки.

Учёт поставленных блоков оставлен: AutoMine по-прежнему очищает метки, отдельный рефакторинг не нужен.

## Tests

- Целевые тесты экономики, аукциона, JSON rollback и repository refund: 124 passed
- `npm run test:server`: 1439 passed, 81 skipped; один прогон `tick-latency` дал 73.57 мс при пороге 50 мс, повтор того же файла прошёл с maxGameplay 20.34 мс
- `npm run typecheck:server`, `typecheck:client`, `npm run check:boundaries`, `npm run build`, `npm run build:server`, `npm run build:admin` — PASS
- Сценарий падения второй записи JSON проверен: после ошибки `economy/transactions` оба файла и пересозданный `EconomyService` совпадают с исходным состоянием
- PostgreSQL refund проверен unit-тестом repository на контролируемом Queryable. Живая интеграция skipped: нет `FC_TEST_DATABASE_URL`

## Visual QA

QA-сцена `?qaUi=auction-sell-confirm`: цена 100 → комиссия 2, продавец 98; 50 → 1/49; 10 → 0/10; 1000 → 20/980. Каталог по-прежнему показывает полную цену лота. После первой проверки цвет превью приведён к `--mc-text-secondary`, чтобы строка читалась на тёмной панели.

## Performance

Новых тиковых путей нет. Выплата за добычу больше не ставит save-barrier.

## Known issues

- PostgreSQL fee/refund не прогнан на живой базе в этой среде. Unit-тест repository не заменяет интеграцию.
- Исторические проводки `BLOCK_BREAK` сохранены.
- `/pay`, NPC, ежедневные награды, PvP и кланы не менялись.

## Deferred

Клановая экономика, разные таблицы наград по режимам, аналитическая панель.

## Next work

Ручная проверка аукциона на DEV после разрешения на выкладку. Не сливать в `main` и не деплоить из этой ветки.

## Git

База: `origin/main` `a0cdee90260f9772026548f9e119f133c9c2af9e`.
Ветка: `cursor/economy-rebalance-no-mining-reward-auction-fee`.
Коммит реализации: `6cd8468baa8e5670c3747c5c974d0b2d3404990a`.
Слияние в `main` и деплой не выполнялись.
