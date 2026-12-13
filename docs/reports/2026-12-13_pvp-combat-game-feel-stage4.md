# MegaCraft Online. Этап 4. Combat Game Feel & Feedback

13 декабря 2026 года · PR #156 · ветка `cursor/pvp-movement-overhaul`

## Цель и результат

Повысить субъективное качество PvP в духе Minecraft Java Edition 1.8.9: сделать реакцию на клик мгновенной на ближайшем отображаемом кадре, устранить замирание руки при высоком CPS, перевести подтверждение попадания на строго авторитетный серверный результат `action_result`, согласовать визуальную реакцию удалённой модели (`hurt flash`, удалённый взмах, начало анимации смерти) с интерполируемой временной шкалой и устранить дублирование боевых звуков — не изменяя урон, `HurtResistance`, критические удары, дальность, хитбоксы, физику, отбрасывание, интерполяцию этапа 3, лимиты rewind/pending и серверную авторитетность.

Все критерии приёмки этапа 4 выполнены:

- Задержка от физического клика до начала локального взмаха сокращена с ожидания следующего 20 TPS шага (в среднем ~25 мс, до 50 мс) до ближайшего кадра `requestAnimationFrame` (0…1 кадр; ~8 мс медиана при 60 FPS, 0 мс ожидания при клике в начале кадра).
- При 1, 2, 5, 10, 15 и 20 CPS рука и оружие больше не замирают в начале цикла и достигают полного визуального пика взмаха (`arc >= 0.98`) в первом и третьем лице без ограничения фактического CPS.
- Подтверждение попадания у атакующего опирается строго на авторитетный `action_result` с корреляцией по `actionSeq`; `ok: true` для `miss`, `immune`, `blocked`, `occluded`, `out_of_reach` и сетевых отказов не даёт ложного подтверждения урона.
- Звуки удара дедуплицированы: атакующий слышит один авторитетный `combat.hit` сразу при получении `action_result` (с нюансами crit / sword-blocked / partial damage), жертва слышит один локальный `player.hurt` при снижении `health + absorption` (исправлены удары по золотому яблоку / absorption), сторонние наблюдатели в радиусе 20 блоков слышат один пространственный `world_sound` `combat.hit`.
- Удалённый `hurt flash`, удалённый взмах и старт анимации смерти в `RemotePlayerView` синхронизированы с `pose.renderTick`: рассогласование `hurt flash` относительно начала визуального knockback снижено с ~−100 мс (преждевременная вспышка при приёме пакета) до 0…+25 мс (в пределах 1–1.5 кадра при RTT 0, 60, 100, 150 и 200 мс).

## Обнаруженные проблемы прежнего game feel

1. **Задержка локального взмаха до фиксированного шага (20 TPS):** `firstPerson.swing()` вызывался только внутри `updateTargetAndActions()`, что добавляло до 50 мс задержки между кликом и первым движением оружия даже при ранней отправке `beforeInput`.
2. **Замирание анимации при высоком CPS:** `FirstPersonRenderer.swing()` и `PlayerVisualAnimator.triggerSwing()` безусловно сбрасывали `swingProgress = 0` на каждом клике. При 10–20 CPS (интервал 50–100 мс на взмах 300–320 мс) оружие застревало в первых 15–30% хода и выглядело «дёргающимся на месте».
3. **Отсутствие авторитетной обработки `action_result`:** `handleOnlineActionResult()` обновлял преимущественно диагностику; атакующий получал звук `combat.hit` только через общий широковещательный `world_sound` в конце серверного тика без различения `fullHurt`, частичного урона во время `HurtResistance`, блокирования мечом и критического удара.
4. **Дублирование звуков и пропуск absorption-удара у жертвы:** `ServerGameplay.meleePlayer` рассылал `world_sound` `'combat.hit'` всем слушателям в радиусе 20 блоков, включая саму жертву (у которой `combat.hit` на дистанции 0 накладывался на локальный `player.hurt`) и атакующего. При этом `Game.ts` проверял только `message.health < previous.health - 0.01`, из-за чего урон, полностью поглощённый absorption, не вызывал у жертвы ни `hurt flash`, ни `player.hurt`.
5. **Рассогласование `hurt flash` и визуального knockback у удалённого игрока:** `RemotePlayerView.applySnapshot()` немедленно запускал `visual.triggerHurtFlash()` при получении снимка тика `T`, хотя отображаемая модель шла на интерполированном тике `T − 2` (~100 мс раньше). В результате противник краснел примерно за 100 мс до начала визуального отлёта и начала падения при смерти.

## Реализованные изменения и архитектура

### 1. Диагностика game feel (`src/net/pvpDiagnostics.ts`)

- В `PvpDiagnosticsReport` добавлен ограниченный блок `feel`:
  - `clickToSwingMs`, `clickToSendMs`, `clickToConfirmMs`, `confirmToFeedbackMs`, `hurtFlashVsKnockbackMs`, `hurtFlashAbsOffsetMs`;
  - счётчики `duplicateEffects: { sound, hurtFlash, swing }`, `falseConfirms`, `lostConfirms`;
  - разбивка подтверждений `confirmations: { fullDamage, partialDamage, swordBlocked, critical, kills, noDamage }`.
- В `PvpAttackEventRecord` добавлены поля корреляции (`resolvedServerTick`, `targetHurtSeq`, `damageDealt`, `fullHurt`, `critical`, `swordBlocked`, `killed`, `feedbackKind`, `feedbackLatencyMs`).
- Диагностика по умолчанию выключена (zero overhead в обычной игре), сохранены все горячие клавиши (`F3`, `Shift+F7/F8/F9/F10`), буферы ограничены, конфиденциальные данные в экспорт не попадают.

### 2. Мгновенный локальный взмах и плавная анимация при высоком CPS

- Создан общий Node-safe автомат `src/rendering/swingAnimation.ts` (`SwingAnimationState`, `FIRST_PERSON_SWING_DURATION = 0.30`, `THIRD_PERSON_SWING_DURATION = 0.32`, `SWING_RETRIGGER_PROGRESS = 0.5`, `SWING_CONTINUITY_BLEND_SECONDS = 0.045`), используемый каноническими `FirstPersonRenderer` и `PlayerVisualAnimator`:
  - В состоянии покоя `trigger()` начинает взмах мгновенно (`started`).
  - При повторном клике после половины хода (`progress >= 0.5`, референс MC 1.8.9 `armSwingAnimationEnd = 6` тиков) новый взмах плавно сшивается с предыдущим за 45 мс (`chained`) без скачка руки в 0.
  - При клике во время активного замаха (`progress < 0.5`) ставится 1-уровневый флаг `queued`, не обнуляя текущий удар; следующий взмах стартует сразу по достижении `0.5`, благодаря чему рука проходит полный пик дуги на каждом ударе при 1–20 CPS, а частота отправки и регистрации атак остаётся полностью неограниченной.
  - Непрерывная анимация добычи (`mining === true`) сохранена без изменений.
- В `MeleeClicks` (`src/net/meleeClicks.ts`) добавлена пометка `visualSwung` на каждую запись очереди (`consumeVisualSwings()`, `consumePendingFixedSwings()`), а в `InputManager` — безопасный геттер `pendingAttackPresses`.
- В `Game.frame()` локальный взмах запускается на ближайшем RAF сразу после `meleeClicks.select()` (для онлайна — по валидным очередным кликам, для одиночной игры — по `pendingAttackPresses`) до `updateFirstPerson()`. Фиксированный шаг `updateTargetAndActions()` больше не дублирует уже запущенный взмах. Блокирующие UI, смерть, spectator, потеря фокуса, скрытая вкладка, emote-блокировка, смена слота и удержание ЛКМ для добычи корректно защищены; мышь, мобильные касания и переключение 1-го ↔ 3-го лица работают согласованно.

### 3. Авторитетное подтверждение попадания (`shared/playerActions.ts`, `src/entities/MobManager.ts`, `server/gameplay.ts`, `server/WorldInstance.ts`, `src/net/combatFeedback.ts`)

- `CombatActionDiagnostics` минимально и обратно-совместимо расширен опциональными серверными полями: `targetKind`, `resolvedServerTick`, `damageDealt`, `fullHurt`, `critical`, `swordBlocked`, `killed`, `targetHurtSeq`.
- В `MobManager` добавлен `damageWithResult()` (возвращает `{ accepted, fullHurt, dealt, killed }`), существующий `damage()` делегирует ему без изменения механики.
- В `ServerGameplay` (`meleePlayerDetailed`, `meleeMobDetailed`, `hurtPlayerDetailed`) и `WorldInstance` (`currentHurtSeq()`, `combatTiming()`) заполняются точные серверные поля результата без изменения формул урона, `HurtResistance`, критических ударов или правил зон/дуэлей.
- Создан чистый Node-safe модуль `src/net/combatFeedback.ts`:
  - `classifyCombatActionResult()` строго различает `full_hit`, `crit_hit`, `sword_blocked_hit`, `partial_hit` (дифференциальный урон во время hurt resistance при `fullHurt === false`), `minecart_break`, `immune`, `protected`, `miss`, `occluded`, `out_of_reach`, `network_denied`. `ok: true` сам по себе никогда не считается подтверждением урона.
  - `AttackFeedbackTracker` коррелирует отправленные и полученные ответы по `actionSeq` и `clickId`, корректно обрабатывает ответы не по порядку, отсекает дубликаты (`duplicate_response`), изолирует смену сессии через `reset()` (`unmatched_session`) и использует ограниченные структуры (64 pending / 128 resolved).

### 4. Согласование визуальных и звуковых реакций (`server/gameplay.ts`, `server/WorldInstance.ts`, `src/net/RemotePlayerView.ts`, `src/rendering/CombatHitParticles.ts`, `src/core/Game.ts`)

- **Жизненный цикл эффектов по ролям:**
  - **Атакующий:** немедленный локальный взмах на ближайшем RAF (только попытка атаки) → авторитетный `action_result` → при подтверждённом уроне один пространственный звук `combat.hit` в позиции цели (сдержанная модуляция pitch/volume: обычный удар `1.0 / 1.0`, крит `1.12 / 1.05` + сдержанные золотистые искры `CombatHitParticles`, блок мечом `0.86 / 0.85`, частичный урон `0.95 / 0.78`, `minecart_break` — только серверный звук поломки без `combat.hit`). `miss`, `immune`, `blocked`, `occluded`, `out_of_reach` и сетевые отказы не дают звука попадания и искр.
  - **Жертва:** при снижении `health + absorption` в пакете `health` — один локальный `player.hurt` и локальный hurt flash/виньетка; дублирующий `world_sound` `'combat.hit'` для `victim.id` исключён на сервере.
  - **Сторонний наблюдатель:** один пространственный `world_sound` `'combat.hit'` в радиусе 20 блоков (внутреннее поле `excludePlayerIds` никогда не сериализуется в сетевой пакет) + синхронизированный с интерполяцией `hurt flash`, удалённый взмах и анимация смерти в `RemotePlayerView`.
- **Синхронизация `RemotePlayerView` с отображаемой временной шкалой:**
  - При `lastRenderedPose !== undefined && tick > lastRenderedPose.renderTick` события `hurtSeq`, `swingSeq` и переход `dead` ставятся в ограниченные очереди (`MAX_PENDING_REMOTE_EVENTS = 16`) и срабатывают в `interpolate()` ровно на кадре, когда `pose.renderTick >= tick` — синхронно с началом визуального отбрасывания (`pos(T) → pos(T+1)`) и падения при смерти.
  - Дедупликация по `triggeredHurtSeq` / `triggeredSwingSeq` исключает повторную вспышку при коалесценции снимков (`0 → 2`) и не допускает повторного вызова `triggerHurtFlash()` из `action_result`.
  - При первичном подключении и переподключении `reset()` устанавливает базовые значения `hurtSeq`/`swingSeq` и очищает очереди — исторические вспышки, взмахи и звуки никогда не воспроизводятся.
- **Сдержанные частицы крита (`src/rendering/CombatHitParticles.ts`):** компактный пул `THREE.Points` (максимум 8 вспышек × 10 искр = 80 частиц, фиксированные `Float32Array`, 0 аллокаций в кадре), срабатывают исключительно по авторитетному `critical === true && fullHurt !== false` (и в одиночной игре при критическом ударе по мобу).

## Измерения до и после

| Метрика | До этапа 4 | После этапа 4 |
|---|---:|---:|
| Клик → начало локального взмаха (60 FPS) | ~25 мс средн. (до 50 мс, 20 TPS tick) | ≤ 1 кадра (~8 мс средн., 0 мс на кадре клика) |
| Клик → начало локального взмаха (144 FPS) | ~25 мс средн. (до 50 мс) | ≤ 6.94 мс (1 кадр) |
| Пик дуги взмаха при 10–20 CPS (`arc`) | Замирание у 0 (сброс на каждом клике) | ≥ 0.98 на каждом цикле (1-е и 3-е лицо) |
| `confirm → feedback` у атакующего | Ожидание `world_sound` / нет привязки к `actionSeq` | < 1 мс (немедленно при приёме `action_result`) |
| `hurt flash` vs начало knockback (RTT 0–200 мс) | ~−100 мс (вспышка при приёме до knockback) | 0…+25 мс (в пределах ~1 кадра от `renderTick >= T`) |
| Дублирующиеся `combat.hit` у атакующего / жертвы | Да (broadcast всем в радиусе 20 бл.) | 0 (атакующий 1× из `action_result`, жертва 1× `player.hurt`, наблюдатель 1× `world_sound`) |
| Ложные подтверждения при `miss`/`immune`/отказах | Возможны при трактовке `ok: true` | 0 (строгая классификация по авторитетным полям) |

## Проверки и тесты

- **Новые тесты этапа 4:**
  - `tests/pvp-game-feel-diagnostics.test.ts` (2 теста) — метрики `feel`, сброс, HUD, zero-overhead при отключённой диагностике.
  - `tests/swing-animation.test.ts` (6 тестов) — 1/2/5/10/15/20 CPS, плавная сшивка, mining, `FirstPersonRenderer` + `PlayerVisualAnimator`, 1st ↔ 3rd person, `MeleeClicks` без двойного взмаха.
  - `tests/combat-feedback-authority.test.ts` (3 теста) — чистый классификатор всех исходов, `AttackFeedbackTracker` (out-of-order, дубликаты, сброс сессии), реальный `WorldInstance` (fullHurt, immune, частичный дифференциальный урон, swordBlocked + crit, peaceful blocked, targetHurtSeq).
  - `tests/combat-feedback-coordination.test.ts` (3 теста) — синхронизация `RemotePlayerView` с `renderTick` (knockback, последовательные удары, пропуски снимков, смерть/респавн, переподключение), `CombatHitParticles`, дедупликация `world_sound` на реальном `WorldInstance` (игрок и моб, атакующий/жертва/наблюдатель/дальний наблюдатель).
  - `tests/server/pvp-game-feel-integration.test.ts` (3 теста) — матрица FPS (12/30/60/144), быстрые серии (1–20 CPS), мышь + touch, матрица RTT (0/60/100/150/200 мс), одновременный размен (simultaneous trade), out-of-order и дубликаты, сброс сессии.
- **Профильная регрессия этапов 1–4:** 27 тестовых файлов, **306 / 306 тестов пройдены**, включая `melee-frame`, `melee-action-intent`, `pvp-diagnostics`, `knockback-prediction`, `crouch-hitbox-alignment`, `pending-melee-lifecycle`, `melee-lag-compensation`, `remote-action-presentation`, `remote-player-interpolation`, `player-visual-animation`, `sword-blocking-visual`, `classic-combat-integration`, `audio-sfx`, `world-sound-events`, `prediction-invariant`, `prediction-timeline`, `local-player-prediction`, `movement-epoch`, `server-modes`.
- **Сборка и проверки целостности:**
  - `npm run typecheck` — OK
  - `npm run typecheck:server` — OK
  - `npm run check:boundaries` — OK
  - `npm run build` — OK
  - `npm run build:admin` — OK
  - `npm run build:server` — OK
  - `npm run pack:release` — OK
  - `npm run smoke:server:prod` — OK (`anarchy, survival, peaceful`, graceful SIGTERM exit 0)
  - `git diff --check` — OK

## Влияние на производительность

- `SwingAnimationState` — 8 скалярных полей без аллокаций на кадр.
- `AttackFeedbackTracker` — ограниченные `Map`/`Set` (≤ 64 pending, ≤ 128 resolved).
- `RemotePlayerView` — очереди отложенных событий ограничены 16 элементами, в нормальном кадре пусты или содержат 0–1 запись.
- `CombatHitParticles` — фиксированные буферы на 80 частиц (один `THREE.Points`, при отсутствии активных вспышек `update()` выходит на первой строке).
- `PvpDiagnosticsCollector` — при выключенной диагностике (по умолчанию) все вызовы `note*` завершаются немедленным `if (!this._enabled) return`.
- Дополнительных сетевых пакетов не добавлено; в `action_result.combat` добавлены только компактные опциональные поля для `hit`.

## Оставшиеся ограничения и дальнейшая работа

- Живые браузерные дуэли и ручная оценка субъективного ощущения запланированы после завершения всех технических этапов.
- Улучшение локомоторных анимаций (ходьба, стрейфы, ноги, голова и корпус) сознательно вынесено в отдельный этап №5 и в этом этапе не затрагивалось.
- При экстремальном джиттере или потерях пакетов, когда `RemoteInterpolationBuffer` переходит в `extrapolate`/`capped`, `hurt flash` воспроизводится при достижении последнего реально полученного тика, а не прогнозируемого кадра.

## Изменённые файлы

- `shared/playerActions.ts`
- `src/entities/MobManager.ts`
- `server/gameplay.ts`
- `server/WorldInstance.ts`
- `src/input/InputManager.ts`
- `src/net/meleeClicks.ts`
- `src/net/combatFeedback.ts` (новый)
- `src/net/pvpDiagnostics.ts`
- `src/net/RemotePlayerView.ts`
- `src/rendering/swingAnimation.ts` (новый)
- `src/rendering/FirstPersonRenderer.ts`
- `src/rendering/player/PlayerVisualAnimator.ts`
- `src/rendering/CombatHitParticles.ts` (новый)
- `src/core/Game.ts`
- `tests/pvp-game-feel-diagnostics.test.ts` (новый)
- `tests/swing-animation.test.ts` (новый)
- `tests/combat-feedback-authority.test.ts` (новый)
- `tests/combat-feedback-coordination.test.ts` (новый)
- `tests/server/pvp-game-feel-integration.test.ts` (новый)
- `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/reports/2026-12-13_pvp-combat-game-feel-stage4.md`
