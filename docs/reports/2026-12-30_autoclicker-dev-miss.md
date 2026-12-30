# AutoClicker DEV miss diagnostics · 2026-12-30

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. Контрольный HEAD до правки: `dfca11a04666e9a42c1153b23eb33b2566d9289e`. База `main`: `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`.

## Goal

Разобрать пропуск AutoClicker на DEV Anarchy, не подгоняя алгоритм под медиану 45,3 мс и не ослабляя санкционные пороги. Новый robust-критерий не получает права на бан без размеченных реальных серий.

## Confirmed miss

Контрольный лог: coverage 100%, 150 интервалов, duration 7032 мс, quality good/good, CV и repeated ratio не прошли, `reason=metrics_not_strict`, `strictWindows=0`, `dbWrite=not_attempted`.

По коду отказ кандидата удаляет episode, поэтому `strictWindows=0` — следствие `metrics_not_strict`, а не отдельная причина. `detector=observing` согласуется с окном detector: 40 интервалов × ~45 мс короче `minDurationMs=2000`. Enforcement смотрит rolling-сегмент ~7 с и от detector `suspicious` не зависит.

Без исходных интервалов нельзя установить форму распределения. Низкий MAD при более высоком CV совместим с узким центром и хвостами, но это гипотеза.

## Implemented

- Старые high-confidence пороги не менялись.
- Диагностика печатает pass/fail/not_available по каждой проверке клиента, сервера и сегмента.
- Логи различают `watch`, `confirmed` и `banned`. `banned` ставится только после `ban_committed`.
- Observe-only robust-модель считает IQR, trimmed stdev, near-mode share и `diagnosticWouldConfirm`. Бан она не выдаёт.
- Подтверждение эпизода требует `windowStepIntervals` новых `recordedEventCount`. Повтор той же evaluation счётчик не увеличивает.
- DEV-only interval trace: только `FC_DEPLOYMENT_ID=dev` и `FC_AUTOCLICKER_INTERVAL_TRACE=1`. Production флаг игнорирует. Без миграции PostgreSQL.

## Tests

- `npm run typecheck`, `npm run typecheck:server`, `npm run check:boundaries`, `npm run build:admin`, `npm run build:server`: exit 0.
- AutoClicker unit: detector 23, enforcement 19, audit 15, pipeline 33, ingress 15, DEV miss 10, admin 6, flush 7.
- Fake path 7, temporary-ban 27, tracker 8, PostgreSQL AutoClicker 9.
- Combat 50, classic combat 18.
- Синтетическая miss-форма по-прежнему получает `metrics_not_strict`. Та же форма может получить `diagnosticWouldConfirm=true`; это не бан.

## DEV retest plan

Серия A: ручные клики 20–30 с, обычный и быстрый темп, два тестовых аккаунта.
Серия B: зафиксировать F6, затем только AutoHotkey 20–30 с.
Серия C: отметить начало ручного участка, момент F6 и конец автоматического участка.

Смотреть `failedGates`, `client.cv`, `server.cv`, `repeated`, `serverCoverage`, `sanction`, `diagWouldConfirm`, `dbWrite`. Не смешивать ручной и автоматический участки.

## Limits

Нет размеченных реальных серий. Синтетика не доказывает отсутствие ложных банов. Старый алгоритм по-прежнему пропускает ритм, который не проходит CV/repeated, даже если MAD/mode/stdev строгие.
