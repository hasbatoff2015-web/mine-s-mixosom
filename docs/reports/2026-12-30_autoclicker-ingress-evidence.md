# AutoClicker ingress integrity and audit evidence · 2026-12-30

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. База: `main` `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`. HEAD до этой правки: `be8c3b83cdf5793aca5ac61256862105fe80cc16`.

## Goal

Закрыть два узких дефекта high-confidence enforcement: повторяющиеся ingress bursts могли дать бан из оставшихся регулярных интервалов, а audit evidence писало detector score вместо оснований строгой санкции.

## Result

Повторяющийся профиль `1/49 ms` больше не доходит до `high_confidence`. Чистые профили 30/35/40/50/80/100 ms сохраняют прежние строгие пороги. Новое evidence описывает enforcement, а не detector window. Legacy JSON продолжает читаться. Default `enabled: false` не менялся. Реальный AutoHotkey/DEV auto-ban этим отчётом не объявляется доказанным.

## Implemented

- Completeness серверного evidence считается по соседним парам анализируемого сегмента.
- High-confidence требует `validServerIntervalCoverage >= 0.90`. Порог не настраивается через ENV.
- Отказ имеет причину `server_ingress_quality_insufficient`.
- Интервалы короче `minIntervalMs` и длиннее `maxIntervalMs` исключаются из серии и остаются в completeness counts. Потерянные интервалы не восстанавливаются.
- Audit evidence формата `autoclicker-high-confidence-v2` хранит client/server метрики, coverage, результаты ворот и отдельный `detectorObservation`.
- Admin UI различает legacy evidence, v2 enforcement и detector observation.

## Changed files

- `server/anticheat/autoclicker/detector.ts`
- `server/anticheat/autoclicker/enforcement.ts`
- `server/anticheat/autoclicker/enforcementConfig.ts`
- `server/anticheat/autoclicker/diagnostics.ts`
- `server/anticheat/autoclicker/temporaryBan.ts`
- `server/anticheat/autoclicker/index.ts`
- `server/WorldInstance.ts`
- `admin-ui/main.ts`
- tests and docs listed below

## Architecture decisions

Coverage считается на rolling-сегменте enforcement, не на всей сессии. Одиночный редкий burst допустим, если доля пригодных интервалов остаётся не ниже 90% и остальные строгие ворота проходят. `commandSeq` по-прежнему не является transport batch. Detector score не копируется в основание санкции.

## Tests

- `npm run typecheck`, `npm run typecheck:server`, `npm run check:boundaries`, `npm run build:admin`, `npm run build:server`: exit 0.
- AutoClicker unit/pipeline/admin: detector 23/23, enforcement 19/19, audit 15/15, pipeline 33/33, ingress/evidence 15/15, admin 6/6, flush 7/7.
- Fake PvP path 7/7. Temporary-ban unit/world 27/27. Tracker world 8/8.
- Real PostgreSQL integration on local `fc_autoclicker_test`: AutoClicker 9/9, including legacy restore, v2 restore, live 50 ms and 30 ms streams. Stage 5 moderation 10/10.
- Combat 50/50, classic combat 18/18, join/reconnect 3/3, admin panel 3/3, ban cache 3/3, migration manifest 6/6.
- Fake DB is not PostgreSQL integration.

## Visual QA

Админ-вкладка проверяется unit-тестом happy-dom. Живой DEV UI в этой среде не открывался.

## Performance

Completeness — один проход по уже ограниченному сегменту. Новых фоновых задач нет.

## Known issues

Реальный AutoHotkey / Edge / `MeleeClicks.drain` на DEV по-прежнему требует ручной проверки после выкладки. Синтетика не доказывает этот путь.

## Deferred

Калибровка порогов на живых PvP-выборках. Включение enforcement.

## Next work

Независимый аудит этого follow-up. Merge, deploy и ENV не входят в задачу.

## Git

Один follow-up commit в существующей ветке PR `#175`. Merge и force push не выполнялись.
