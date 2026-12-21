# Повтор одинаковых отрезков дистанции

## Goal

Перестать отбрасывать новый проход по тому же маршруту, сохранив защиту от повторной обработки одного события.

## Result

Ключ из координат заменён монотонным серверным номером дня игрока. A → B, B → A, A → B дают три отдельных начисления.

## Implemented

- `WorldInstance` больше не передаёт `segmentKey` из координат.
- `ClanProgressionEngine.noteExplore()` выдаёт `seq:N` из сохранённого `distanceSeq`.
- Повтор с уже выданным `seq:N` не увеличивает дистанцию.
- Телепорты и скачки `>= 12` по-прежнему не считаются и номер не получают.

## Tests

- `npx vitest run tests/server/clan-progression.test.ts` — 25 passed, exit 0
- `npm run test:server` — 1474 passed, 81 skipped, 0 failed, exit 0
- `npm run typecheck`, `typecheck:server` — exit 0
- `npm run check:boundaries` — exit 0

## Git

Ветка `cursor/clan-progression-treasury-quests-banners-852e`. База PR не обновлялась.
