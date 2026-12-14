# MegaCraft Online · исходные измерения за 14 декабря 2026

Распакуйте архив. Суммы проверяются из каталога scale2 командой `sha256sum -c SHA256SUMS`. Код проекта берётся из PR #158 по revision.txt. Все игровые нагрузки ограничены loopback и временными мирами. Перед повтором сохраните исходный каталог отдельно. В переменной SOURCE ниже укажите абсолютный путь к распакованному каталогу scale2. Команды запускаются в корне проекта после установки зависимостей по lock-файлу. Для замеров использован Node 24.22.3 и ws 8.23.2.

## Состав

* В ws лежат полные JSON запусков и покадровые rows. Поля каждой записи по порядку — отметка монотонного времени, мс вызова, шаги симуляции, сгенерированные и отправленные столбцы, число сущностей. Название hot соответствует последнему варианту до ускорения освещения. Phase и relight с профилировщиком измерены отдельно до и после. Коды завершения сохранены в runs.txt, код 2 обозначает нарушение критерия активности или соединений. Смотрите также recentAck, входы, давление команд и реальную частоту выдачи.
* В bench находятся прямые серии с фиксированным числом шагов. Метрика frameMs вложена в шаг. Версия main воспроизводится со скриптом direct.ts и без производственных модулей ветки. Для WS-контролей в исходные деревья main и prev копировался только код стенда с зависимостями его декодеров. Новые поля join игнорируются при отсутствии серверной поддержки. Серверный путь не подменялся.
* В stream/runs/old91 — входные числа генератора. main/runs/new91 и stream/runs/new91 — контроль и новый поток. Поле wire в повторах относится к материализованному сообщению, для измерения сети используйте bench и ws.
* В trace.json сохранены 108 синтетических кадров. Отпечатки сессии и идентификаторы соединения заменены псевдонимами той же длины. Это может немного изменить результат deflate. frames.json относится к первому варианту, compact.json к версии после упаковки данных владельца. browser/codec.json содержит все времена исполнения. render.csv, economy.csv и market.csv перенесены из предыдущего этапа с тем же игровым поведением.
* Журналы **validation.log** и **scale-types.log** относятся к промежуточным проверкам. Отдельный повтор с теми же порогами находится в isolated.log, geometry.log и scale-check.log. Журналы освещения и перепроверки сохранены отдельно. Профили .cpuprofile открываются в Chrome DevTools. Все времена CPU и размеры приведены без транспортных заголовков. Столбцы stages.csv могут перекрываться.

## Повтор

```bash
export A="$(mktemp -d)"
export R="$(mktemp -d)"
export W="$PWD"
mkdir -p .local "$A/bench" "$A/ws" "$A/stream/runs/new91"
node scripts/scale/run.mjs daily 25 14 "$A/ws/sample-daily25.json"
node --max-old-space-size=2280 .local/scale.mjs daily 300 90 "$A/ws/sample-daily300.json"
node_modules/.bin/esbuild scripts/scale/frames.ts --bundle --platform=node --format=esm --outfile=.local/frames.mjs
node .local/frames.mjs "$SOURCE/trace.json" "$A/compact.json" "$R/b64"
cp "$SOURCE/trace.json" "$A/"
E="$A" python3 "$SOURCE/tools/browser.py"
for name in hybrid terrain light
do
  node_modules/.bin/esbuild --sourcefile=profile.ts --loader=ts --platform=node --format=esm --packages=external --bundle --target=node20 --outfile=".local/$name.mjs" < "$SOURCE/tools/$name.ts"
done
VER=F TAG=replay SAMPLES=100 PACE=1 E="$A" node .local/hybrid.mjs 300
node .local/terrain.mjs >"$A/terrain.json"
node .local/light.mjs >"$A/light.json"
cp -r "$SOURCE/stream/runs/old91" "$A/stream/runs/"
cp "$SOURCE/tools/pose91.ts" .local/pose91.ts
E="$A/stream" node_modules/.bin/vite-node .local/pose91.ts
E="$A" BASELINE="$SOURCE" python3 "$SOURCE/tools/pvp.py"
```

Для браузерного шага требуются Python Playwright и системный Chromium. В исходных прямых сериях процесс был закреплён на разрешённом ядре 2. Для длительного daily300 задавался WARM=5000. Остальные сценарии, команды одновременного запуска и параметры см. docs/MULTIPLAYER_SCALING.md. Инструменты в tools включают также рабочие сценарии исходного стенда с переменными его окружения. Для пересчёта итоговых таблиц по распакованным данным запустите `python3 tools/tables.py` из каталога scale2, затем `python3 tools/graphs.py`. Версии всех источников и окно измерений имеют значение. После пересчёта проверяйте хеши на исходной копии.
