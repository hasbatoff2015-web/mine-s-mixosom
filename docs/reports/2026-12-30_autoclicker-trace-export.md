# AutoClicker DEV interval trace export · 2026-12-30

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. Исходный HEAD: `ec954e1dc390d22cd8a515c641d6fe22cac15d77`.

## Goal

Довести DEV interval trace до рабочего административного экспорта, исправить evaluation markers и убрать вводящие в заблуждение диагностические имена. Пороги автобана не менять.

## Trace

Сбор включается только при `FC_DEPLOYMENT_ID=dev` и `FC_AUTOCLICKER_INTERVAL_TRACE=1`. Production игнорирует флаг.

Администратор открывает вкладку «Автокликер», указывает `playerId`, ставит маркеры и скачивает JSON. Маршруты:

- `GET /admin/api/autoclicker/trace?playerId=`
- `POST /admin/api/autoclicker/trace/mark`

Оба требуют существующую admin session. POST требует CSRF. Буфер: 256 строк, 8 сессий, TTL 15 минут. PostgreSQL не используется.

## Markers

Разрешены только `manual_start`, `automation_start`, `automation_end`. Повтор того же маркера не создаёт дубликат. Маркер можно поставить до первой строки. Позиция: `seq` текущего `recordedEventCount` и `elapsedMs` от начала trace-сессии.

## Evaluations

При текущем config окна создаются на событиях 21, 29, 37, 45, … Marker ставится только когда `lastEvaluationRecordedEventCount === recordedEventCount`.

## Diagnostics

`diagnosticWouldConfirm` переименован в `diagnosticMetricsWouldPass`. Это не бан и не три подтверждения. `nearModeShare` переименован в `nearMedianShare`. `trimmedStdevMs` описательный и не входит в diagnostic/ban gates.

## Limits

Реальных размеченных серий всё ещё нет. Этот проход только готовит сбор данных.
