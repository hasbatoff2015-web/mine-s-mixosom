# AutoClicker DEV interval trace audit fix · 2027-01-02

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. Исходный HEAD: `72a0407fe8ce95e515e342fbf517faa32ba3cdac`. Функциональный commit: `d88cae396c7ffad643dd5b6100017a546f8fc908`. База `main`: `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`.

## Goal

Исправить DEV Interval Trace после независимого аудита: согласовать client interval с детектором, объяснить pairwise-пропуски, ограничить память session lookup, проверять порядок маркеров и не отзывать Blob URL сразу после скачивания. Пороги автобана не менять.

## Confirmed defects

Все пять пунктов аудита сохранились на HEAD `72a0407f`. Рабочее дерево было чистым.

1. `clientAccepted` сравнивал интервал с `maxClientJumpMs` (5000 мс), а детектор через `usableInterval()` отбрасывает всё выше `maxIntervalMs` (1500 мс). Replay мог считать пригодным интервал, который статистика детектора не использует.
2. `clientReason` при отсутствии интервала смотрел только текущее событие. Первая строка и пара с пропавшим предыдущим timestamp могли получить `ok`.
3. `WorldInstance.autoclickerTraceConnection` рос без TTL и без лимита сессий.
4. Store отклонял повтор маркера, но принимал `automation_end` до `automation_start`.
5. Admin UI вызывал `URL.revokeObjectURL()` сразу после `link.click()`.

## Implemented

- `clientTelemetryValid` описывает timestamp текущего события. `clientAccepted` означает только интервал, прошедший `usableInterval()`.
- Сырой `clientIntervalMs` сохраняется, в том числе для 1501 мс и 5000 мс. Replay повторно применяет `usableInterval()`.
- `clientReason` классифицирует пару: `segment_start`, `previous_missing`, `previous_invalid`, `current_missing`, `current_invalid`, `batch`, `telemetry_jump_invalid`, `below_min_interval`, `above_max_interval`, `accepted`.
- Формат JSON остаётся `autoclicker-interval-trace-v1`. Добавлено поле `clientTelemetryValid`; смысл `clientAccepted` сужен до detector usability.
- Бессрочная Map удалена. Источник истины — bounded `AutoclickerIntervalTraceStore` (8 сессий, TTL 15 минут). После disconnect экспорт берёт последнюю живую сессию игрока. Пока игрок снова online, экспорт смотрит только новый `connectionId`.
- Маркеры принимаются как `manual_start` (необязательный) → `automation_start` → `automation_end`. Повтор, обратный порядок и маркер после завершения отклоняются.
- Blob URL создаётся, ссылка кликается и удаляется из DOM, `revokeObjectURL` вызывается через 1 с.

Пороги high-confidence, enforcement, PostgreSQL, combat и протокол не менялись. `diagnosticMetricsWouldPass` остаётся диагностикой.

## Tests

- `npm run typecheck`, `npm run typecheck:server`, `npm run check:boundaries`, `npm run build:admin`, `npm run build:server`, `git diff --check`: exit 0.
- AutoClicker: interval trace 13, DEV miss 10, admin 7, trace admin 8, detector 23, enforcement 19, pipeline 33, ingress 15, flush 7, tracker 8, audit 15, fake PvP path 7.
- Temporary-ban fake 27. Real PostgreSQL AutoClicker integration 9/9 на `fc_autoclicker_test`.
- Browser QA: headless Chrome через Playwright. Логин, вкладка «Автокликер», три маркера и скачивание `autoclicker-interval-trace.json` прошли. JSON: format v1, 8 строк, первая причина `segment_start`, поля `clientTelemetryValid`/`clientAccepted`, маркеры в правильном порядке, без playerId/connectionId/ника.

## Known issues

Реальный AutoHotkey-сценарий на DEV по-прежнему требует отдельной ручной проверки после деплоя. Этот проход чинит запись и воспроизведение trace, не санкцию.
