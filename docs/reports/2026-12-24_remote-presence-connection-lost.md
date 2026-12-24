# Синхронизация remote presence: Connection Lost и AFK · 2026-12-24

## Goal

Убрать устаревшую надпись «Потеряна связь» у игрока, который уже вернулся в игру, двигается и ломает блоки. Сервер остаётся единственным источником `afk` и `connectionLost`.

## Result

Исправлено на ветке `cursor/player-lifecycle-afk-disconnect-combat-ads-e278`. Presence больше не теряется до создания `RemotePlayerView` и не восстанавливается из differential snapshot.

## Root cause

Надпись могла остаться по трём связанным причинам:

1. `Game.handleOnlineMessage()` применял `player_presence` только если `RemotePlayerView` уже существовал. Событие до spawn терялось.
2. `publicPose()` и `remoteInfo()` передавали `afk` и `connectionLost` только как `true`. Полный snapshot без поля не мог снять статус.
3. JSON `player_patch` и binary pose stream копировали предыдущий pose. `afk` и `connectionLost` не входят в `poseColumns`, поэтому decoder оставлял старый `connectionLost: true`. Следующий movement snapshot снова вызывал `applySnapshot()` и возвращал надпись, хотя игрок уже двигался.

Порядок сообщений на одном WebSocket сохраняется. Устаревание здесь давал не reorder presence-событий, а baseline differential stream после более нового `player_presence(false)`.

## Implemented

- Клиентский `RemotePresenceCache` хранит последний authoritative presence по `playerId`.
- `player_presence` пишется в кэш даже без remote view и применяется при `spawnRemotePlayer()`.
- Удаление view из-за interest не чистит кэш. `player_left` и конец online session чистят.
- Полный `publicPose` и `remoteInfo` передают оба boolean явно, включая `false`.
- Differential JSON и binary decoder снимают скопированные presence-поля.
- `applySnapshot()` и `reset()` меняют presence только если поле реально boolean. Отсутствие поля не считается `false` и не снимает уже показанный статус.
- В `player_presence` добавлен optional `tick`. Более старый tick не заменяет более новое состояние. Старые клиенты поле игнорируют, новые клиенты принимают событие без tick.
- Hybrid stream идёт через binary pose frames: JSON `player_patch` в этом режиме клиент отбрасывает, поэтому исправление binary decoder закрывает и hybrid. Полный reset/resync и reconnect с новым slot входят полной строкой с явными boolean.

Протокол `PLAYER_STREAM` и порядок `poseColumns` не менялись: маска уже занимает 31 бит.

## Changed files

- `src/net/remotePresence.ts`
- `src/net/RemotePlayerView.ts`
- `src/core/Game.ts`
- `src/rendering/player/PlayerNameplate.ts`
- `server/playerReplication.ts`
- `server/WorldInstance.ts`
- `shared/playerStream.ts`
- `shared/poseFrame.ts`
- `shared/protocol.ts`
- `tests/remote-presence.test.ts`
- `tests/remote-player-view.test.ts`
- `tests/server/anarchy-server.test.ts`
- `tests/server/player-replication.test.ts`
- `docs/PROJECT_STATE.md`
- `docs/ARCHITECTURE.md`
- `docs/ROADMAP.md`
- `docs/reports/2026-12-24_remote-presence-connection-lost.md`

## Tests

Локальные команды, не GitHub CI.

- Targeted: `tests/remote-presence.test.ts`, `tests/remote-player-view.test.ts`, `tests/player-nameplate.test.ts`, `tests/server/anarchy-server.test.ts`, `tests/server/player-lifecycle.test.ts`, `tests/server/player-replication.test.ts` — 6 files, 94 tests, passed.
- `npm run typecheck`, `typecheck:client`, `typecheck:server`, `check:boundaries`, `build`, `check:size` — passed. Size 21.49 MiB, 481 files.
- Full `npm test` on the first implementation pass: 7 failed / 4773 passed / 81 skipped. Isolation: `cosmetic-pets` passed; `release-deploy` passed after `build:admin` and `build:server`. Five failures also fail on `main` `ace9eaef`: `arrow-visual-cleanup`, `game-menu-gui` (missing PIL), `player-drop-distance`, `player-main-integration`, `ui-main-integration`.
- Final full `npm test` after reset/lifecycle hardening: 5 failed / 4776 passed / 81 skipped. The five failures are the same files that fail on `main`. `cosmetic-pets` and `release-deploy` passed in this run. Полный прогон не объявляется успешным.

## Known issues

- Ручной двухклиентный QA не запускался.
- Старый клиент без кэша всё ещё зависит от `player_presence` и полного snapshot. Новый сервер теперь шлёт явный `false` в полном pose, поэтому даже старый `applySnapshot()` может снять статус на keyframe.

## Git

База: `main` `ace9eaef`. PR #169 остаётся Draft. Merge и deploy не выполнялись.
