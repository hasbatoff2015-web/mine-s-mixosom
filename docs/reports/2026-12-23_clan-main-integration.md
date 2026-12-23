# Интеграция клановой системы с main · 2026-12-23

## Goal / Result

`origin/main` влит в `cursor/clan-progression-treasury-quests-banners-852e` обычным merge. Конфликты разрешены с сохранением обеих сторон. PR в `main` не сливался.

На старте: feature `5a465042`, main `e54ee675`, merge-base `d5f56352`. Пока шла проверка, `main` продвинулся до `87810d2c` (PR #167). Второй merge включил и этот коммит.

## Conflicts

Первый merge с `e54ee675` дал конфликты в `docs/ARCHITECTURE.md`, `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`, `shared/protocol.ts`, `src/main.ts`. Автослияние прошло для `server/WorldInstance.ts`, `server/gameplay.ts`, `src/core/Game.ts`, `src/ui/GameUI.ts`, `src/style.css`, `src/dev/UiQaHarness.ts`.

Второй merge с `87810d2c` конфликтовал только в трёх документах. `WorldInstance`, `Game.ts`, `style.css` и `DroppedItemManager` слились автоматически: `/spawnpet crystal` и `PlayerSkinRegistry` из main стоят рядом с клановыми знамёнами и `questCredit`.

## Decisions

- В протоколе оставлены оба сообщения: `clan_banners` и `event_chest_bar`, вместе с разбором и списком типов.
- QA-сцены включают и `clan-progress`, и `event-chest-*`.
- Документы сохраняют разделы клана и разделы main.
- Сервер по-прежнему шлёт бар сундука при входе и при смене фазы, знамёна — при входе, смене измерения и изменении снимка. Тик вызывает и `syncEventChestBar()`, и `sampleClanPlaytime()`.

## Tests

- `npm run typecheck`, `npm run typecheck:client`, `npm run check:boundaries`, `npm run build` — успешно после второго merge.
- Клановые тесты, бар сундука, мировые события, броня, модели и Crystal Detonator — успешно.
- Полный `npm test`: 4713 passed, 81 skipped, 6 failed. Четыре падения (`arrow-visual-cleanup`, `player-drop-distance`, `player-main-integration`, `ui-main-integration`) воспроизводятся на самом `main`. `urgent-block-mesh` прошёл при повторном одиночном запуске. `release-deploy` прошёл после `npm run build:admin`.
- Отдельная проверка: при `pvpAllowed: false` выдаются 3 дневных и 3 недельных задания без `requiresPvp`. Миграция старого клана покрыта существующим тестом.

## Known issues

Четыре устаревших или нестабильных проверки остаются и на `main`. Ручная проверка клана на живом клиенте не входила в эту интеграцию.

## Git

Merge-коммиты: `9f57016c` влил `e54ee675`, `1e647463` влил `87810d2c`. Без rebase, force push, merge PR и deploy.
