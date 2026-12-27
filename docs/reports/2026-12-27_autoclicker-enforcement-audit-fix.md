# AutoClicker enforcement audit fix · 2026-12-27

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. База после синхронизации: `main` `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`. Исходный HEAD PR: `36d4e2f2da75cb8c04b3465f16debdbfde013031`.

## Цель

Убрать ложные отказы автоматического временного бана, не снижая строгие high-confidence пороги. Сохранить серверное подтверждение PvP-цели и выключенный default enforcement.

## Результат

После одной пропущенной или неверной клиентской метки, одной batch-группы или ручных кликов перед устойчивым автокликером система снова может принять решение по новому чистому сегменту. Lifetime-счётчики остаются для статистики. Админ видит причину отказа. Пороги CV/MAD/stdev/repeated/mode, 48 интервалов, 7 с и 3 окна не ослаблялись. Default `enabled: false` не менялся. DEV/production ENV не менялись.

## Подтверждённые причины отказа до исправления

Воспроизведение на HEAD после merge `main`:

- идеальный 50 мс поток: `high_confidence`;
- одна пропущенная метка, затем чистый поток: `missing_client_telemetry`;
- одна неверная метка, затем чистый поток: `missing_client_telemetry`;
- одна batch-группа, затем чистый поток: `ambiguous_batch`;
- ручные клики, затем автокликер: `metrics_loose`;
- плохие события, затем устойчивый автокликер: `missing_client_telemetry`;
- выключенный enforcement после пропуска метки: причина скрывалась как `missing_client_telemetry`.

## Implemented

- Чистый trailing-сегмент рвётся на gap, missing/invalid stamp и batch.
- Enforcement считает метрики по rolling-сегменту длиной не меньше 7 с и 48 интервалов.
- Клиентские и серверные интервалы на границах batch исключаются.
- Три последовательных suspicious-окна считаются только внутри текущего чистого сегмента.
- Admin API/UI показывают последнее решение и причину отказа.

## Changed files

- `server/anticheat/autoclicker/detector.ts`
- `server/anticheat/autoclicker/tracker.ts`
- `server/anticheat/autoclicker/enforcement.ts`
- `server/anticheat/autoclicker/diagnostics.ts`
- `server/anticheat/autoclicker/types.ts`
- `server/WorldInstance.ts`
- `admin-ui/main.ts`
- tests and docs listed in the PR

## Architecture decisions

Lifetime counters stay cumulative. Sanction quality uses the analyzed segment only. Same `commandSeq` is a measurement defect, not proof of an autoclicker. Diagnostic memory is bounded: 8 records per player, 30 min TTL.

## Tests

See the PR summary for exact counts. Fake PvP path, PostgreSQL service integration, and unit tests are reported separately. The PostgreSQL full path is a real `fc_autoclicker_test` write plus reconnect check.

## Visual QA

Admin UI renders last decision reason as text. No combat or gameplay visuals changed.

## Performance

No per-click PostgreSQL rows. Diagnostics stay in process memory.

## Known issues

Moderate server jitter of ±2 ms already exceeds the strict stdev/CV gates (`metrics_not_strict`). Thresholds were not loosened.

## Deferred

Manual calibration on a real AutoClicker trace. Runtime enablement on DEV.

## Next work

Calibrate on real PvP traces without lowering floors automatically.

## Git

Merge `origin/main` into the existing feature branch. Ban expiry moved to migration `0015` because `0014` on main is `one_time_reward_waits`. No merge, deploy, or runtime config change.
