# AutoClicker automatic temporary bans · 2026-12-27

Ветка `feature/autoclicker-auto-enforcement` от `main` `84ac70e41e0370eba33a2eacca3f026843e1ff50`.

## Цель

Добавить отдельную Enforcement Policy и временный бан на 30 минут при высокой уверенности в автоматизированном PvP-ритме. Детектор остаётся модулем наблюдения. Автоматическое применение по умолчанию выключено.

## Результат

Сервер может подтвердить устойчивый PvP-ритм и, только при `FC_AUTOCLICKER_ENFORCEMENT=1` и доступной PostgreSQL, записать временный бан, обновить кэш и закрыть захваченный `connectionId`. Ручные ban/unban, урон, `MeleeClicks`, `commandSeq` и hit/miss не менялись.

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

- `server/anticheat/autoclicker/enforcement.ts` — непрерывный эпизод, high-confidence gates, одна санкция на эпизод.
- `server/anticheat/autoclicker/temporaryBan.ts` — идемпотентная запись, аудит `system:autoclicker`.
- Детектор не пишет баны. Policy не читает сырые пакеты.

## High-confidence

Бан не ставится по `score >= 70`. Нужны одновременно:

1. Непрерывный эпизод ≥ 7000 мс по `receivedAtMonotonicMs`.
2. Не меньше 48 валидных клиентских и серверных интервалов на непрерывном хвосте.
3. CV ≤ 0.035, MAD/median ≤ 0.04, stdev ≤ 3.5 мс на обеих сериях.
4. repeatedIntervalRatio ≥ 0.90 и modeNeighborhoodRatio ≥ 0.88.
5. Не меньше 3 подряд окон `suspicious`.
6. Качество клиента и сервера `good`.
7. Согласованные медианы в пределах 12%.
8. Нет пропусков/ошибок `clientClickAtMs`, нет batch-групп.
9. Живой подключённый не-spectator атакующий и реальная PvP-цель.

Пороги строже observe-only `suspiciousCv=0.08`. Плоский 50 мс ритм даёт CV 0. Джиттер ±1.5 мс около 0.03. Человеческие и высокий CPS без периода выше этих ворот. CPS сам по себе не доказательство.

Разрозненные короткие эпизоды не складываются: разрыв > 1500 мс начинает новый хвост. 6.9 с недостаточно.

## SQL

Миграция `0014` `admin_player_ban_expiry` добавляет nullable `expires_at`. `NULL` — постоянный бан. Активность считается через `clock_timestamp()`. Ручной `UPSERT_BAN_SQL` всегда пишет `expires_at = NULL`. Временный upsert не перезаписывает активный постоянный бан.

## Кэш и disconnect

После commit: `readBan` → `syncBanCache` → закрытие только захваченного `connectionId`. Истёкший бан снимается в `isPlayerBanned()`, `banView()` и при чтении кэша без рестарта. Если запись не удалась, disconnect не выполняется. Без PostgreSQL автоматический бан не считается применённым.

## Конфиг

По умолчанию `enabled=false`. Валидация при `loadServerConfig` / старте `WorldInstance`. Детектор при выключенном enforcement работает как раньше.

## Админка

Вкладка «Автокликер» показывает статус enforcement, активные временные баны и разделяет наблюдение, подозрение и наказание. Снятие — существующий unban во вкладке «Игроки». Текст не утверждает 100% доказательство.

## Проверки

До слияния с новым `main`:

- AutoClicker: `autoclicker-admin`, `autoclicker-enforcement` (18), `autoclicker-temporary-ban` (9), `autoclicker-tracker` (8), `autoclicker-detector` (22), `autoclicker-flush` (7) — 68 тестов, успех.
- Регрессия: combat, admin-action, admin-audit, admin panel, ban cache, migration-manifest, PvP game feel, database lifecycle — 84 теста, успех.
- `join-capacity-reconnect` в изоляции — 3 теста, успех. В полном прогоне один тест упал по таймауту 5 с под нагрузкой.
- `npm run test`: 30 файлов / 50 тестов не прошли, 498 файлов прошли, 13 пропущены. На актуальном `main` те же контрактные падения `ui-main-integration`, `player-main-integration`, `arrow-visual-cleanup`, `urgent-block-mesh`. Остальные падения полного прогона — таймауты, бюджеты производительности и отсутствие PIL в этой среде.

После слияния с `main` `2d1f9944`:

- `npm run typecheck`, `npm run typecheck:server`, `npm run check:boundaries`, `npm run build:admin`, `npm run build:server` — успех.
- Целевые AutoClicker + `item-descriptions`: 5 файлов, 50 тестов, успех.
- Регрессия combat / admin-action / admin-audit / ban-cache / migration-manifest / PvP game feel / join-capacity-reconnect / database-lifecycle: 8 файлов, 82 теста, успех.
- `autoclicker-detector` (22) и `autoclicker-flush` (7) — успех.
- Admin panel: `admin-panel-behavior`, `admin-panel-ui`, `admin-ui-visual` — 6 тестов, успех.
- `npm run test:server` одним процессом не запускался: полный набор не укладывается в лимит 180 с. 185 файлов прогнаны десятью отдельными пакетами. Итог: 5 файлов с ошибкой в пакетном прогоне.
  - `import-schematic`, `fs-world-store` (2 теста), `tick-load-flight` — те же падения на `main` `2d1f9944`.
  - `dimension-plugins` и `tick-latency` упали в пакете под нагрузкой и прошли в изоляции на этой ветке.
- Повторный полный `npm run test` после слияния не запускался: один прогон занимает около 30 минут и превышает лимит 180 с.
- `FC_TEST_DATABASE_URL` не задан, PostgreSQL integration пропущен.

## Ограничения

- Enforcement выключен до калибровки.
- Нет клиентских меток, batch или шумный серверный ритм — бан запрещён.
- Сомнение пропускается.
- In-memory кейсы детектора по-прежнему не переживают рестарт; сам бан живёт в PostgreSQL.

## Git

`main` не изменялся. Merge и deploy не выполнялись.
