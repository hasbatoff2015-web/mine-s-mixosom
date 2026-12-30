# AutoClicker click measurement · 2026-12-30

Ветка `feature/autoclicker-auto-enforcement`. PR `#175`. База: `main` `ffbf0c9bf8906b11c8b79ca87b012d54f484db14`. HEAD до этой правки: `55b20d904efb175e5276dc92bf950eb8a489ffe1`.

## Цель

Исправить измерение кликов и решение о временном бане после ручной DEV-проверки, где автоматический бан не сработал. Пороги high-confidence не снижать. Реальный AutoHotkey-сценарий этим отчётом не объявляется исправленным.

## Первоначальная ошибка

На DEV использовался AutoHotkey v2 с отдельными физическими кликами. Бан не выдавался. Разбор кода показал, что несколько отдельных атак могут иметь один `commandSeq`, потому что относятся к одному input command 20 TPS.

## Root cause

1. `AutoclickerTracker.record()` считал повтор того же `commandSeq` batch. `batchFlagsOf()` повторно группировал события по `commandSeq`. Из-за этого отдельные корректные клики теряли интервалы, `trailingCleanEvents()` обрывал сегмент, candidate получал `ambiguous_batch` или пустые серии.
2. `trailingSegmentWindows()` считал detector `status === 'suspicious'`, а не строгие high-confidence evaluation. Повтор одного evaluation тоже мог выглядеть как несколько окон, если решение вызывалось на каждом клике после уже набранных suspicious окон.
3. `postgresAvailable` брался из `database.enabled` и означал только конфигурацию.
4. Без админ-панели на DEV не было серверного следа причины отказа.

Воспроизведение до правки: 161 отдельный клик 50 мс с `commandSeq = floor(i/2)+1` дали 160 batch-событий, 0 интервалов и чистый сегмент длины 1.

## Модель событий

Сохранены три разных понятия:

- физический клик: отдельный `actionSeq` и свои timestamps;
- логическая привязка: `commandSeq`;
- транспортный batch: только доказанная общая payload-группа.

Текущий протокол передаёт ровно один `AttackAction` в одном WebSocket `type=action`. `Game.sendMeleeClicks()` вызывает `online.client.send()` на каждый клик. Поэтому production ingress не ставит `transportBatch`. Поле оставлено для будущей настоящей группы в одном payload.

`actionSeq` dedup и серверная проверка PvP-цели не менялись.

## Batch / ingress

- Одинаковый `commandSeq` не ставит `batch`.
- `receivedServerTick` не используется как идентификатор batch.
- Клиентские интервалы: разница соседних валидных `clientClickAtMs`.
- Серверные интервалы: разница соседних `receivedAtMonotonicMs`.
- Server interval короче `minIntervalMs` — ingress burst: интервал исключается, timestamp не переписывается, клиентский сегмент из-за одного burst не обрывается.
- Если после исключения burst не хватает серверных интервалов, санкции нет (`ingress_burst` / `insufficient_server_intervals`).
- Клиентский timestamp не заменяет серверные доказательства.

## Строгие последовательные evaluation

Счётчик растёт только когда текущий rolling-сегмент сам проходит строгий candidate и пришёл новый evaluation (`atMonotonicMs` + индекс окна). Повтор того же evaluation счётчик не увеличивает. Провал candidate, missing/invalid, настоящий batch, gap, смена `connectionId` и drift ритма сбрасывают последовательность. Начало episode — старт кандидатного чистого сегмента на первом успешном строгом evaluation, не более ранние ручные клики. Обрезка ring buffer сама по себе episode не рвёт, если поток непрерывен.

Detector `suspicious` больше не является отдельным sanction gate: его окно 40 интервалов при 30 мс короче observe `minDurationMs=2000`, хотя enforcement уже видит ≥48 строгих интервалов. Строгие пороги enforcement не менялись.

## DEV-диагностика

При старте пишутся `enabled`, `databaseConfigured`, `banCacheReady` и фактические пороги. Дальше сервер пишет ограниченные срезы решения: сокращённые `playerId`/`connectionId`, режим, мир, счётчики интервалов, batch/burst, CV/MAD/median/stdev/repeated/mode, strict windows, причину отказа и результат записи. Cooldown 2 с на игрока, смена причины и финальный `ban_committed` / `database_write_failed` пишутся обязательно. Секреты, IP и клики в PostgreSQL не пишутся.

## Пороги

Не менялись: 7000 мс, 48 интервалов, CV 0.035, MAD/median 0.04, repeated 0.90, mode 0.88, stdev 3.5, rhythm 0.12, 3 окна, `maxEvaluationAgeMs`, `maxSequenceGapMs`, `enabled: false`.

## Что подтверждают синтетические тесты

Чистые профили 30/35/40/50/80/100 мс с повторяющимся `commandSeq` проходят строгие метрики, если client и server ingress ровные. Это синтетические интервалы, не измерение реального AutoHotkey.

| Профиль | shared commandSeq | action | client/server CV | valid intervals | consecutive |
| --- | --- | --- | --- | --- | --- |
| 30 мс | да | high_confidence | 0 / 0 | 234 / 234 | 26 |
| 35 мс | да | high_confidence | 0 / 0 | 200 / 200 | 23 |
| 40 мс | да | high_confidence | 0 / 0 | 175 / 175 | 20 |
| 50 мс | да | high_confidence | 0 / 0 | 140 / 140 | 15 |
| 80 мс | да | high_confidence | 0 / 0 | 88 / 88 | 8 |
| 100 мс | да | high_confidence | 0 / 0 | 70 / 70 | 5 |

Burst/jitter/spoof/human не дают high-confidence. Fake PvP path записал бан на 30 мс кликах с общим `commandSeq`. Отдельный PostgreSQL path на локальной `fc_autoclicker_test` тоже записал бан и закрыл reconnect.

## Tests

- detector 23/23, enforcement 19/19, audit 15/15, pipeline 33/33, admin 5/5, flush 7/7
- tracker world 8/8, fake PvP path 7/7, temporary-ban unit/world 26/26
- real PostgreSQL AutoClicker integration 8/8, Stage 5 moderation 10/10
- combat 50/50, classic combat 18/18, join/reconnect 3/3, admin panel 3/3, ban cache 3/3, migration manifest 6/6
- `typecheck`, `typecheck:server`, `check:boundaries`, `build:server`, `build:admin` — exit 0

Fake DB и PostgreSQL integration считались отдельно.

## Что ещё требует ручной DEV-проверки

Реальный AutoHotkey, планировщик Windows, браузер Edge, фактический `MeleeClicks.drain()`, сетевой jitter DEV и серверный журнал после выкладки. Этот проход код на DEV не выкладывал и enforcement не включал.

## Known issues

Умеренный server jitter ±2 мс по-прежнему даёт `metrics_not_strict`. Пороги из-за этого не ослаблялись.

## Git

Работа только в существующей feature-ветке. Merge, deploy и runtime ENV не менялись.
