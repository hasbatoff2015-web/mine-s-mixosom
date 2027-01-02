# AutoClicker automatic temporary bans · 2026-12-27

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. База `main` `2d1f99441209d2e5517cf265e7ec1196cf77136f`.

## Цель

Исправить надёжность автоматического временного бана, сохранить архитектуру Enforcement Policy и подготовить ручную проверку. Детектор остаётся observe-only. Кодовый default `FC_AUTOCLICKER_ENFORCEMENT` остаётся выключенным.

## Результат

Транзакция бана возвращает подтверждённую строку. Ошибка последующего чтения больше не считается откатом. Неизвестный COMMIT оставляет `banUnsynced` и повторяет тот же idempotency `requestId`. Срок временного бана считается от времени PostgreSQL и монотонных часов процесса. Доказательства активного автобана восстанавливаются из `admin_audit_log`. ENV не может ослабить high-confidence пороги ниже согласованных default.

Runtime activation на удалённом предрелизном сервере не выполнена: в этой среде нет доступа к unit env DEV.

## Исправленные дефекты

- Post-commit `readBan()` больше не решает судьбу уже записанного бана. `TemporaryBanService.apply()` возвращает строку из той же транзакции, что бан, idempotency и аудит.
- `WorldInstance` различает `committed`, `not_committed` и `outcome_unknown`. При неизвестном результате игрок остаётся закрыт, disconnect не выполняется, повтор идёт тем же `requestId`.
- Если PostgreSQL после восстановления подтверждает отсутствие бана, `banUnsynced` снимается.
- Подтверждённый автобан пишется по `playerId`, даже если захваченный `connectionId` уже сменился или игрок отключился. Отключается только исходный `connectionId`.
- `listActiveBans()` читает `clock_timestamp()` вместе со строками. Кэш хранит `deadlineMonotonicMs`. Сдвиг системных часов процесса не снимает и не продлевает бан.
- После рестарта evidence и `appliedAt` берутся из успешной записи `autoclicker_temp_ban`, связанной с текущим `expiresAt`.
- Автобан определяется по actor `system:autoclicker`, не по префиксу `reason`.
- Валидатор ENV больше не принимает более мягкие CV/MAD/repeated/mode/stdev/median/interval/window/evaluation floors.

## Изменённые файлы

- `server/anticheat/autoclicker/temporaryBan.ts`
- `server/anticheat/autoclicker/enforcementConfig.ts`
- `server/admin/banAuthority.ts`
- `server/admin/bans.ts`
- `server/db/audit.ts`
- `server/WorldInstance.ts`
- `admin-ui/main.ts`
- `tests/server/autoclicker-temporary-ban.test.ts`
- `tests/server/autoclicker-temporary-ban.integration.test.ts`
- `tests/server/database-lifecycle.test.ts`
- `docs/PROJECT_STATE.md`
- `docs/ARCHITECTURE.md`
- `docs/ADMIN.md`
- `docs/ROADMAP.md`
- `docs/reports/2026-12-27_autoclicker-auto-enforcement.md`

## Архитектура

```text
WorldInstance.attackSequenced()
  -> AutoclickerTracker
  -> Detector / WindowEvaluation
  -> AutoclickerEnforcementPolicy
  -> TemporaryBanService
  -> PostgreSQL
  -> ban cache
  -> disconnect captured connection
```

Детектор не пишет баны. Policy не читает сырые пакеты. `MeleeClicks`, `commandSeq`, `actionSeq`, hit/miss и серверная цель не менялись.

## High-confidence

Бан не ставится по CPS или одному score. Одновременно нужны непрерывный эпизод ≥ 7000 мс, ≥ 48 интервалов, CV ≤ 0.035, MAD/median ≤ 0.04, stdev ≤ 3.5 мс, repeated ≥ 0.90, mode ≥ 0.88, согласованные медианы ≤ 12%, 3 подряд suspicious окна, качество клиента и сервера `good`, живая PvP-цель.

## Кэш, истечение, evidence

После подтверждённого commit кэш обновляется из строки транзакции. Disconnect закрывает только захваченный `connectionId`. Истёкший бан снимается без рестарта по монотонному deadline. Ручной постоянный бан остаётся `expires_at = NULL` и автоматикой не перезаписывается.

Постоянные ручные баны проверены unit-тестами и PostgreSQL integration: временный бан не перезаписывает постоянный, бессрочный бан остаётся активным после загрузки.

Истечение без рестарта проверено: бан не снимается раньше PostgreSQL deadline при часах приложения ±15 минут и перестаёт действовать после монотонного deadline.

Evidence после рестарта восстанавливается из аудита; `appliedAt` берётся из `created_at`, а не из времени старта процесса.

## Конфиг

`enabled` по умолчанию `false`. Для проверки нужен явный `FC_AUTOCLICKER_ENFORCEMENT=1` и PostgreSQL. Без PostgreSQL автоматическая санкция не применяется.

## Предрелизный сервер

Документированный DEV-контур: `FC_DEPLOYMENT_ID=dev`, страница `dev.megacraft.agariobrainrot.ru`. Production: `FC_DEPLOYMENT_ID=prod`, `megacraft.agariobrainrot.ru`.

Проверено 2026-12-27: `https://dev.megacraft.agariobrainrot.ru/status` отвечает только с `curl -k` (сертификат не совпадает с именем хоста) и отдаёт тот же JSON, что production (`maxPlayers: 100`). В среде нет `/etc/frontier-cubes`, SSH-ключей и права менять unit env. Production не изменялся. Административный API DEV с этой машины недоступен: слушатель только loopback. `enabled=true` и `postgres=true` с работающего DEV API не подтверждены.

Чтобы включить enforcement на DEV Anarchy:

```bash
# /etc/frontier-cubes/anarchy.env на DEV, не на prod
FC_AUTOCLICKER_ENFORCEMENT=1
# затем безопасный рестарт только DEV unit, не prod
```

После рестарта проверить административный API: `enforcement.enabled === true`, `postgres === true`, `banDurationMs === 1800000`, строгие пороги, `banCacheSynced === true`.

## Проверки

- `npm run typecheck`, `npm run typecheck:server`, `npm run check:boundaries`, `npm run build:admin`, `npm run build:server` прошли.
- AutoClicker temporary-ban unit: 22 теста. Вместе с enforcement/admin/ban-cache: 47, затем повторный набор с admin audit/action и database lifecycle: 64.
- Detector/flush/tracker, combat, reconnect и lifecycle после исправления clock fallback: 144.
- PostgreSQL integration на локальной базе `fc_autoclicker_test`: AutoClicker 3/3, stage 5 moderation 10/10 isolated. Fake DB не назывался PostgreSQL integration.
- `tests/server` batches: batch 2 и 4 прошли. Batch 1/3/5/6 дали timeout/`ENOTEMPTY`/`tick-load-flight`/`tick-latency`. Isolated `stage3b`+`stage3c` прошли. `fs-world-store`, `import-schematic`, `tick-load-flight` падают так же на `main` `2d1f9944`. `tick-latency` isolated тоже падает на `main` в этой среде.

## Git

Исправления этой итерации: `f2296bc91ca6d80d58c4116100a5abb47c41b003`. `main` не изменялся. Merge, production deploy и закрытие PR не выполнялись.

## Проход готовности к DEV · 2026-12-27

Предыдущие исправления commit/readback, PG clock, evidence restore и ENV floors уже были на `9025b1e8`. Этот проход закрыл оставшиеся разрывы полного пути.

### Что ещё было не так

- `isUnknownCommit()` опирался на текст ошибки. `PostgresDatabase.transaction()` не поднимал типизированный неизвестный COMMIT.
- Обрыв сокета во время `COMMIT` мог дать необработанное событие `error` у checked-out клиента `pg`.
- Evidence текущего автобана восстанавливалось из общей выборки последних 400 audit-строк.
- `banCacheSynced` не учитывал `banInflight` и `banUnsynced`.
- Админ-вкладка не показывала длительность и полный набор метрик решения.
- Полный путь `attackSequenced → tracker → enforcement → ban` не был покрыт интеграционным тестом.

### Что изменено

- `COMMIT`/`ROLLBACK` failure поднимает `UnknownCommitError`. Классификация смотрит тип, SQLSTATE `08xxx`/`57P0x` и errno, текст оставлен запасным для Fake DB.
- Checked-out клиент держит listener на `error`; после неизвестного COMMIT клиент уничтожается через `release(true)`.
- Evidence читается адресно: игрок + `metadata.expiresAt`.
- Receive time атаки берётся из `nowMonotonicMs()`, чтобы серверные интервалы и enforcement жили на одних часах.
- Админ видит автоматический бан, причину, `appliedAt`, `expiresAt`, длительность, CV/MAD/stdev/repeated/mode, интервалы, качество telemetry, score и признаки.

### Проверки этого прохода

- `npm run typecheck` exit 0, `npm run typecheck:server` exit 0, `npm run check:boundaries` exit 0, `npm run build:admin` exit 0, `npm run build:server` exit 0.
- AutoClicker detector/enforcement/admin/flush/tracker/temporary-ban/path: 88/88, exit 0.
- PostgreSQL `fc_autoclicker_test`: AutoClicker 6/6, включая обрыв соединения во время COMMIT и истечение короткого бана без рестарта. Stage 5 moderation 10/10 после повторного полного прогона; первый прогон дал timeout одного kick-теста, isolated повтор прошёл.
- Ban/reconnect/admin/combat regressions: 118/118. Player/admin lifecycle: 26/26 после повторного прогона; один 5s timeout на первом прогоне воспроизвёлся и на `main` как пограничный по времени тест.
- DEV deploy, `FC_AUTOCLICKER_ENFORCEMENT=1` на живом сервере и ручной AutoClicker в клиенте в этом проходе не выполнялись.

Исправления этого прохода: `bff78cb6daa2264d3331abac607b30238ad118d0`. `main` не изменялся. Merge, production deploy и закрытие PR не выполнялись.
