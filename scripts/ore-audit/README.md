# Проверка доступности руд

Из корня репозитория после установки зависимостей. Нужны Node 24, Bash, git и обе опорные ревизии в локальной истории. Команды используют временные файлы в .local. Сервер, подключение к игре и данные сохранений не нужны.

```bash
set -eu
mkdir -p .local
out=$(mktemp -d "$PWD/.local/ore-audit-XXXXXXXX")
for tag in v3 v4 v5; do
  case "$tag" in
    v3) rev=321d1e3abd4f86559354922208630c5ee8d31d0a ;;
    v4) rev=0afdbf185c40f637dc5a7d1a4af73d25fd39d398 ;;
    v5) rev=HEAD ;;
  esac
  tree="$out/tree-$tag"
  mkdir -p "$tree/scripts/ore-audit"
  git archive "$rev" src shared | tar -xf - -C "$tree"
  for script in generate benchmark; do
    cp "scripts/ore-audit/$script.ts" "$tree/scripts/ore-audit/"
    node_modules/.bin/esbuild "$tree/scripts/ore-audit/$script.ts" \
      --platform=node --bundle --outfile="$out/$script-$tag.cjs"
  done
  node "$out/generate-$tag.cjs" "$out/$tag" 800 > "$out/$tag.csv"
  node scripts/ore-audit/measure.mjs "$out/$tag" 800 > "$out/$tag.jsonl"
done
node scripts/ore-audit/compare.mjs "$out" 800 > "$out/material-changes.csv"
node scripts/ore-audit/summary.mjs "$out" "$out"
echo 'run,seed,cpuMsPerChunk,wallMsPerChunk' > "$out/benchmark.csv"
for run in v4-1 v5-1 v5-2 v4-2; do
  node "$out/benchmark-${run%-*}.cjs" "$run" >> "$out/benchmark.csv"
done
echo "$out"
```

generate сохраняет слои Y 0–79 и высоты поверхности в Uint16, отдельно от счётчиков времени. В CSV генерации идут индекс, seed, числовой seed, CPU и прошедшее время на чанк. Для сравнения стоимости используйте benchmark без выгрузки слоёв. В каждом процессе сначала прогреваются четыре региона.

measure строит маршруты без учёта позиций руды. compare сверяет все клетки V4 и V5. summary проверяет совпадение seed, маршрутов по числу и суммарной длине в каждом диапазоне высоты, а также площади стен. Сводка и данные по seed воспроизводимы независимо от времени работы. Для новой ревизии обновите привязку v5 и проверьте ID блоков в routes.mjs.

[Определения метрик и результат](../../docs/reports/2026-12-16_ore-v5.md)

## Проходимость пещер

Из корня нужной ревизии запустите следующие команды. В V5 скопируйте connectivity.ts из ревизии с аудитом.

```bash
mkdir -p .local
node_modules/.bin/esbuild scripts/ore-audit/connectivity.ts --platform=node --bundle --outfile=.local/connectivity.cjs
node .local/connectivity.cjs 8 8
```

Аргументы — радиус в чанках и число seed. Проверяются позиции ног на сухом полу с двумя свободными клетками, перепад не более одного блока и свободное место над игроком на ступени. Внешняя поверхность служит только концом пути. Столбцы feet, largest, fromSurface, deepToUpper, path100 считают позиции, а не воздух. Для deepToUpper сеть должна достигать Y ≤ 14 и Y ≥ 40. Два обхода в ширину дают нижнюю оценку диаметра сети в шагах. Ледяной пол и несвободные клетки исключены. Это геометрическая проверка маршрутов без разрушения блоков и плавания.
