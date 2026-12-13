# Отчёт: MegaCraft Online — модернизация PvP, Этап 1

Дата: 2026-12-13 (Asia/Yekaterinburg, UTC+5)  
Ветка: `cursor/pvp-movement-overhaul`  
Базовый коммит (`main`): `7e8498888a32594474d6e465eb5dfde28d7a6181`

## Goal

Практически реализовать 1-й этап модернизации PvP на основе аудита `7e8498888a32594474d6e465eb5dfde28d7a6181` без изменения игрового баланса, физики, дальности атаки, окна lag compensation, параметров интерполяции и защищённых инфраструктурных файлов:
1. Исправить рассогласование предсказания движения после `receiveMeleeKnockback`.
2. Согласовать клиентский боевой хитбокс приседающего удалённого игрока с серверным (`1.5` vs `1.8` и переходы между позами).
3. Воспроизвести и закрыть дефекты жизненного цикла отложенных атак (`PendingMeleeAttack`).
4. Расширить клиентско-серверную диагностику PvP для объективных замеров на DEV.
5. Исправить фикстуры `InputManager` в `tests/classic-combat-integration.test.ts` и зафиксировать состояние предсуществующих тестов.

## Result

Все пять задач этапа выполнены, воспроизведены регрессионными тестами до исправления и подтверждены после исправления.

## Implemented

1. **Фикстуры и PvP-диагностика (`121ccbf6`)**:
   - `tests/classic-combat-integration.test.ts`: инициализация `sneak: MOBILE_SNEAK_IDLE`, `jumpLock: JUMP_LOCK_IDLE` и полей `InputManager` в хелпере `input()` (18/18 тестов зелёные).
   - `shared/playerActions.ts`, `shared/protocol.ts`: добавлен тип `CombatStaleReason` и опциональное поле `CombatActionDiagnostics.staleReason`.
   - `server/combatPoseHistory.ts`: добавлена функция `classifyRewindFailure()` (`target_pose_future`, `target_pose_too_old`, `target_epoch_changed`, `target_pose_unavailable`).
   - `server/WorldInstance.ts`: все `stale`-исходы в `combatStatus()` теперь заполняют конкретный `staleReason`.
   - `src/net/pvpDiagnostics.ts`: новый Node-safe коллектор `PvpDiagnosticsCollector` с ограниченными кольцевыми буферами (`128` атак, `64` коррекций, `64` in-flight), метриками RTT (`pong`), задержки ответа атаки, `rewindTicks`/`pendingTicks`, пост-KB коррекций, расхождения физических глаз и камеры, задержки интерполяции удалённых игроков, глубины серверных очередей, сбросом и экспортом в JSON/буфер обмена (`Shift+F7/F8/F9/F10`, `?pvpDiag=1`, `window.__fcPvpDiag`). По умолчанию выключен.
   - `src/core/Game.ts`: интеграция `PvpDiagnosticsCollector` в `pong`, `applyOnlinePlayerState`, `updateTargetAndActions`, `handleOnlineActionResult`, `refreshHud`, `formatRemoteInterpDebug` и `keydown`.

2. **Knockback prediction (`d0618e68`)**:
   - `src/player/PlayerController.ts`: добавлены `get inMeleeKnockback()` и `clearMeleeKnockback()`.
   - `shared/protocol.ts`, `shared/playerCommand.ts`: добавлено опциональное поле `meleeKnockback?: boolean` в `PlayerSnapshot` и `AppliedMovementStep`.
   - `server/WorldInstance.ts`, `server/gameplay.ts`: сериализация `meleeKnockback` в `ServerPlayer.snapshot()` и `appliedStepsThisLoop`; очистка `meleeKnockback` при смерти, сне в кровати, респавне и дуэльной заморозке/сбросе.
   - `src/net/localPlayerPrediction.ts`: `movementStateFromSnapshot` (экспортирован) и `rebasePredictedPlayerAfterMovementEpoch` восстанавливают `meleeKnockback` с безопасным fallback `false` при отсутствии поля; `ackRejectReason` и `firstDivergedMovementField` проверяют расхождение `meleeKnockback`; добавлена причина `'meleeKnockback'` в `AckRejectReason`.
   - `src/net/correctionDiagnostics.ts`, `src/core/Game.ts`: добавлено отображение `kb` в дампах коррекций и передача `snapshotMeleeKnockback` в `PvpDiagnosticsCollector`.

3. **Согласование хитбокса приседающего игрока (`f3ce5cf0`)**:
   - `src/player/playerHitbox.ts`: единый Node-safe источник размеров и raycast (`playerHitboxHeight`, `playerHitboxAabbAt`, `raycastRemotePlayers`).
   - `src/player/PlayerController.ts`: `height` и `aabbAt` переведены на `playerHitbox.ts`.
   - `src/net/remotePlayerInterpolation.ts`: добавлено поле `RemoteSampledPose.hitboxHeight` с линейной интерполяцией между `1.8` и `1.5` в `lerpPose` и `storePose`, полностью совпадающей с серверным `lerpAabb` в `rewindCombatPose`.
   - `src/net/RemotePlayerView.ts`: геттер `renderedHitboxHeight` из последнего отображённого сэмпла.
   - `src/core/Game.ts`, `src/net/localPlayerNetTrace.ts`: удаление дублированного `raycastRemotePlayers` с захардкоженным `PLAYER_HEIGHT`; учёт `sneaking` в `blockOverlapsPlayerVolume`.

4. **Жизненный цикл `PendingMeleeAttack` (`984de265`)**:
   - `server/WorldInstance.ts`: добавлены `ServerPlayer.lifeEpoch` и метки жизненного цикла атакующего и цели (`dimension`, `movementEpoch`, `connectionId`, `lifeEpoch`, `gamemode`) в `PendingMeleeAttack`.
   - Проверки на этапе `capturePendingMeleeAttack` (включая запрет кросс-измерительной атаки), `processPendingAttacks` и `resolveSequencedAttack` (телепорт, смена измерения, смерть/респавн, отключение/переподключение, изменение `movementEpoch`, смена игрового режима, дуэльная блокировка).

## Experiments (Before vs After)

Симуляционный harness с фиксированной задержкой 2 тика RTT (1 тик uplink + 1 тик downlink):

| Сценарий | До: всего коррекций | До: пост-KB XZ | До: max XZ (бл.) | После: всего коррекций | После: пост-KB XZ | После: max XZ (бл.) |
|---|---:|---:|---:|---:|---:|---:|
| 1-й тик после удара (ΔZ) | server `0.400`, client `0.054134` | — | `0.3459` | server `0.400`, client `0.400000` | — | `0.0000` |
| `track` (бег + спринт) | 0 | 0 | 0.0000 | 0 | 0 | 0.0000 |
| `kb` (стоя) | 9 | 8 | 0.3459 | 1 | 0 | 0.0000 |
| `kb` (в движении) | 9 | 8 | 0.2836 | 1 | 0 | 0.0000 |
| `jump` (прыжок после удара) | 9 | 8 | 0.2836 (`maxY 0.152`) | 1 | 0 | 0.0000 (`maxY 0`) |
| `trade` (диагональный KB + стрейф) | 9 | 8 | 0.3184 | 1 | 0 | 0.0000 |
| `combo` (3 удара подряд) | 27 | 24 | 0.2567 | 3 | 0 | 0.0000 |

## Tests & Checks

- Профильный прогон (59 тестовых файлов): **552 passed**, 2 failed:
  - `tests/remote-player-view.test.ts:130` — известный предсуществующий дефект видимости шлема при невидимости (не затрагивался).
  - `tests/server/tick-load-flight.test.ts:87` — предсуществующий wall-clock бенчмарк `setView` (`59ms` vs `<50ms` на CPU VM, не связан с PvP).
- Новые и исправленные тесты:
  - `tests/classic-combat-integration.test.ts` — 18/18 pass.
  - `tests/pvp-diagnostics.test.ts` — 5/5 pass (включая стресс-тест 5000 кликов < 250 мс).
  - `tests/knockback-prediction.test.ts` — 6/6 pass.
  - `tests/server/knockback-snapshot-sync.test.ts` — 1/1 pass (реальный `WorldInstance`).
  - `tests/crouch-hitbox-alignment.test.ts` — 4/4 pass (включая реальный `WorldInstance`).
  - `tests/server/pending-melee-lifecycle.test.ts` — 8/8 pass (реальный `WorldInstance`).
- `npm run typecheck` — PASS.
- `npm run typecheck:server` — PASS.
- `npm run check:boundaries` — PASS.
- `npm run build` — PASS.
- `npm run build:server` — PASS.
- `git diff --check main` — PASS.
- `package.json`, `package-lock.json`, `vite.config.ts` — без изменений.

## Known Issues / Deferred

- Захват отдельных кликов между тиками и расхождение камеры/луча атаки на данном этапе только диагностируются (`PvpDiagnosticsCollector`), не изменяются (следующие этапы).
- Предсуществующие несвязанные падения (`remote-player-view.test.ts` шлем при невидимости, `typecheck:sim` из-за DOM-импортов в `TextureAtlas`/`voxelVisuals`, `soft-natural-textures.test.mjs` без `magick` в контейнере) оставлены без изменений согласно ограничениям этапа.
