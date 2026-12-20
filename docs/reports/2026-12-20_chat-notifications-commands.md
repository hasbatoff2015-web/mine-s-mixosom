# Чат, уведомления и команды

## Goal

Добавить недостающие личные уведомления в чат, раскрасить системные строки, убрать шум и лишние команды обычного игрока, исправить залипание заявок в меню друзей и проверить тот же баг у кланов.

## Result

Игрок видит в чате ЛС, клановые заявки и приглашения, решения по заявкам, кик, роли, отказ от обмена и оффлайн-продажу лота. Строки окрашены по типу. `/help` фильтруется. `/pay` и `/balance` обычному игроку недоступны. Заявка исчезает после «Добавить» / «Отклонить».

## Implemented

- Патч меню больше не удерживает строку из-за фокуса на кнопке. Поле ввода по-прежнему сохраняется.
- Новые стили чата и закреплённые уведомления на 16 секунд, в том числе при `CHAT OFF`.
- Уведомления: ЛС, принятие дружбы с обеих сторон, заявка главе, принятие заявки, кик, удаление клана, ветеран, передача главы, отказ/отмена обмена, вход с непрочитанным, оффлайн-продажа аукциона.
- Босс зелёный. Ивент оранжевый. Появление сундука зелёное.
- Команда больше не дублируется в чат. Успешный `/spawn`, `/home`, `/rtp`, `/back` молчит. Скупщик и стартовый набор не пишут успех в чат.
- `/help` и справка плагинов скрывают недоступные команды. `/clear`, `/kill`, `/seed` только OP. `/tpaccept` и `/tpdeny` сняты. `/events status`, `/holograms list|info`, `/dailyreward status|series` закрыты. `/permissions info <ник>` только админу.

## Changed files

- `shared/chat.ts`, `shared/friends.ts`, `shared/clans.ts`
- `server/WorldInstance.ts`, `server/commands.ts`, `server/services/{friends,clan,trade,duels,permissions,pluginHelp,teleport}.ts`
- `server/builtin-plugins/*`
- `src/chat/ChatLog.ts`, `src/core/Game.ts`, `src/ui/{GameUI.ts,preserveFocusedField.ts}`, `src/style.css`
- tests and docs listed below

## Architecture decisions

Цвет задаёт сервер через `style`. Клиент только рисует класс. Старый клиент без нового стиля покажет серую строку. ЛС по-прежнему не копирует текст в общий чат.

## Tests

- `npx vitest run tests/chat-styles.test.ts tests/live-form-patch.test.ts tests/chat-commands.test.ts tests/server/chat-notifications.test.ts tests/server/friend-join-chat.test.ts tests/server/direct-messages.test.ts`
- `npx vitest run tests/server/chat-notifications.test.ts tests/server/mega-zombie-world.test.ts tests/server/anarchy-plugins.test.ts tests/server/world-events-plugin.test.ts`
- `npm run test:server`: 1442 passed, 81 skipped
- `npm run typecheck`, `npm run check:boundaries`, `npm run build`, `npm run build:server` — PASS

## Visual QA

Живая Анархия, два игрока: заявка в друзья, принятие, ЛС, `/help`, отказ `/pay`, заявка в клан, обмен, босс, сундук события и `CHAT OFF`. Заявки в меню исчезают. Найденный баг: строки `/help` красились по словам «клан», «обмен», «дуэль» и оставались на экране при `CHAT OFF`. Исправлено: ответы команд серые. Служебные команды убраны из `/help` обычного игрока. `/boss spawn` больше не дублирует объявление: игрокам уходит зелёная строка, оператору — серое «Титановый мутант вызван.»

## Performance

Новых тиковых путей нет. Очередь оффлайн-продаж пишется только при сделке и входе продавца.

## Known issues

- `/baltop` и `/transactions` оставлены обычному игроку.
- Смерть игрока всё ещё пишет английское `Player died`.
- Длинный `/help` перекрывает координаты внизу слева.
- Часть описаний в `/help` всё ещё на английском.

## Deferred

Смерти других игроков и напоминание при входе о текущем боссе или сундуке не добавлялись.

## Next work

Ручная проверка на DEV. Не выкладывать без разрешения.

## Git

База: `origin/main`.
Ветка: `cursor/chat-notifications-audit-cda3`.
