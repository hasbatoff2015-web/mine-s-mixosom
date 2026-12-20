# Клановая прогрессия, задания, казна и знамёна

## Goal

Добавить долгосрочное развитие клана: 10 уровней, ежедневные и еженедельные задания, казну без снятия, содержание, оформление герба и 30 знамён. Клановые войны и персональные бонусы не входят в задачу.

## Audit

Проверен `origin/main` `d5f56352f09cafa5c481c67b3846e2cfd2346901`. Открытых PR по клановой прогрессии не было. Экономический PR #163 уже в `main`.

- Клан хранится в `ClanService` / `plugin-data/clans/clans.json`. `parseClan()` раньше собирал только старые поля, поэтому новые значения нельзя было просто дописать в interface.
- Создание клана списывает Мегакоины через `CurrencyPort.withdraw(..., 'CLAN_CREATE')`. Отдельного кланового кошелька не было.
- `WorldInstance` создаёт свой `ClanService` и экономику на мир. Режимы не смешиваются, если у них разные `worldId`/`dataDir`.
- Подтверждённые события: `onAcceptedBlockDrop`, `itemPickup`, `blockPlaced`, `entityDeath`, `playerMove`, успешная покупка аукциона, завершённый обмен.
- UI клана открывается через `GameUI.renderClan()` / `clan_action`. Overlay close/back не менялся.
- Peaceful запрещает PvP. Враждебные мобы, аукцион, обмен, оба измерения и биомы доступны во всех трёх режимах.
- Меди в реестре нет. `D-RES-05` считает золотую руду и слитки.
- В мире 6 биомов, поэтому недельная цель биомов ограничена этим числом.

## Result

Система работает на Anarchy, Survival и Peaceful с одной библиотекой из 70 ежедневных и 30 еженедельных заданий. На Peaceful PvP-цели при выдаче заменяются выполнимыми заданиями той же сложности, сами ID библиотеки сохранены.

## Implemented

- Уровни по суммарному XP: 0 / 1 000 / 3 000 / 6 000 / 10 000 / 16 000 / 25 000 / 38 000 / 56 000 / 80 000.
- Недельные пулы: 1 000 XP с daily, 1 000 XP с weekly, 2 000 XP всего.
- Каждому члену клана 3 daily: easy/medium/hard. Клану 3 weekly со слотами 300/300/400.
- Казна: добровольный взнос, журнал, содержание `5 * level * activeMembers`, штрафы 1–5+ недель, восстановление только главой.
- Нулевая активность: плата 0, неделя считается простойной; минимальная плата восстановления `ceil(0.5 * 5 * level)`.
- Лимит участников 20/22/22/24/24/26/26/28/28/30. При потере уровня людей не кикают.
- Герб: фон, рамка, стиль эмблемы. Знамя: 30 дизайнов, первая установка бесплатна, смена 500 из казны.
- 3D-модель знамени: стойка, перекладина, двустороннее полотнище.

## Changed files

- `shared/clanProgression.ts`, `shared/clanQuests.ts`, `shared/clanCalendar.ts`, `shared/protocol.ts`
- `server/services/clan.ts`, `server/services/clanProgressionEngine.ts`, `server/services/clanQuestTargets.ts`, `server/services/activePlaytime.ts`
- `server/WorldInstance.ts`, `server/gameplay.ts`
- `src/ui/GameUI.ts`, `src/ui/clanGui.ts`, `src/style.css`
- `src/rendering/ClanBannerRenderer.ts`, `src/rendering/clanBannerDesigns.ts`, `src/rendering/WorldRenderer.ts`, `src/core/Game.ts`, `src/world/World.ts`
- `docs/gameplay/clan_quests_library.txt`
- tests and docs listed below

## Architecture decisions

Клиент владеет intent, сервер владеет результатом. `ClanService` не дублируется. Реферальный `InviteeActivityClock` не используется как клановый трекер.

Часовой пояс: `FC_CLAN_TIME_ZONE`, иначе `Europe/Moscow`, как у daily rewards. Host timezone не используется.

Казна хранится в progress-файле мира. Взнос: prepare → withdraw игрока → commit казны. Повтор того же request id не списывает второй раз. Действия `withdraw` нет.

Старые кланы без progress-полей получают уровень 1, 0 XP, пустую казну и стартовое оформление. База, роли и состав сохраняются.

## Quest library

Daily IDs: `D-RES-01`…`D-RES-10`, `D-MOB-01`…`D-MOB-10`, `D-PVP-01`…`D-PVP-10`, `D-TIME-01`…`D-TIME-10`, `D-EXP-01`…`D-EXP-10`, `D-BUILD-01`…`D-BUILD-10`, `D-TRADE-01`…`D-TRADE-10`.

Weekly IDs: `W-RES-01`…`W-RES-05`, `W-MOB-01`…`W-MOB-04`, `W-PVP-01`…`W-PVP-04`, `W-TIME-01`…`W-TIME-04`, `W-EXP-01`…`W-EXP-04`, `W-BUILD-01`…`W-BUILD-04`, `W-TRADE-01`…`W-TRADE-05`.

Награды: easy 10, medium 15, hard 25. Weekly slots 300/300/400.

## Levels and banners

| Level | XP | Members | Unlock |
| --- | --- | --- | --- |
| 1 | 0 | 20 | базовый герб |
| 2 | 1 000 | 22 | BANNER-01…06 |
| 3 | 3 000 | 22 | оформление |
| 4 | 6 000 | 24 | BANNER-07…12 |
| 5 | 10 000 | 24 | оформление |
| 6 | 16 000 | 26 | BANNER-13…18 |
| 7 | 25 000 | 26 | оформление |
| 8 | 38 000 | 28 | BANNER-19…24 |
| 9 | 56 000 | 28 | оформление |
| 10 | 80 000 | 30 | BANNER-25…30 |

Баннеры рисуются runtime canvas в `src/rendering/clanBannerDesigns.ts` и `ClanBannerRenderer`. Отдельных PNG в репозитории нет.

## Tests

- `npx vitest run tests/server/clan-progression.test.ts tests/server/clan.test.ts tests/clan-gui.test.ts` — 39 passed
- `npx vitest run tests/server/anarchy-plugins.test.ts tests/server/plugin-platform.test.ts tests/server/tick-latency.test.ts tests/server/clan.test.ts tests/server/clan-progression.test.ts` — 86 passed
- `npm run test:server` — 1449 passed, 81 skipped; один прогон `tick-latency` дал 65.25 мс при пороге 50 мс, повтор того же файла прошёл с maxGameplay 26.08 мс
- `npm run typecheck`, `typecheck:server`, `typecheck:client`, `typecheck:sim` — PASS
- `npm run check:boundaries` — PASS
- `npm run test:sim` — 74 passed
- `npm run build`, `build:server`, `build:admin` — PASS
- `npx vitest run tests/server/release-deploy.test.ts` после сборки — 12 passed

## Visual QA

QA-сцена `?qaUi=clan-progress` проверена на 1280×720 и 844×390. Вкладки переключаются, казна не содержит снятия, оформление показывает русские названия и замки. Тело панели прокручивается, вкладки закреплены сверху. Знамя в мире на живом сервере вручную не осматривалось.

## Performance

Активное время сэмплируется на тике, flush и persist прогресса — раз в 15 секунд и при выходе игрока. Прогресс заданий больше не пишет JSON на каждое событие.

## Known issues

- Переплавка в печи не атрибутируется конкретному игроку: слитки засчитываются при добыче руды и при подборе, без отдельного furnace hook.
- Нет браузерных скриншотов в этом прогоне.
- PostgreSQL deposit path использует тот же journal, живая PG-интеграция в среде не гонялась.

## Deferred

Клановые войны, персональные бонусы, снятие из казны, расширение радиуса базы.

## Next work

Ручная проверка на DEV после разрешения владельца. Не сливать в `main` и не деплоить из этой ветки.

## Git

База: `origin/main` `d5f56352f09cafa5c481c67b3846e2cfd2346901`.
Ветка: `cursor/clan-progression-treasury-quests-banners-852e`.
