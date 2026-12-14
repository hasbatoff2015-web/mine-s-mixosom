from pathlib import Path
import math,csv,os,statistics as st,subprocess,re,html,json
E=Path(__file__).resolve().parents[1]
OUT=E.parent
W=Path(os.environ['W'])
def data(name):return list(csv.DictReader(open(E/(name+'.csv'))))
def load(name):return json.load(open(E/(name+'.json')))
def index(name):return {r['run']:r for r in data(name)}
net=index('network');d=index('direct');att=index('attacks');stages=data('stages');frames=data('soak')
def num(v):
 if v=='' or v is None:return '—'
 try:
  f=float(v)
  return str(int(f)) if f==int(f) else ('%.2f'%f if abs(f)>=.01 else '%.4f'%f)
 except:return str(v)
def table(labels,rows):
 return '\n'.join(['| '+' | '.join(labels.split())+' |','|:--'+'|--:'*(len(labels.split())-1)+'|']+['| '+' | '.join(map(num,row))+' |' for row in rows])
def cols(labels,keys,rows):return table(labels,[[r[k] for k in keys.split()] for r in rows])
def nsort(r):return(r['profile'],int(r['radius']),int(r['players']),r['variant'])
primary=sorted((r for r in net.values() if r['variant'] in ['ref','head','legacy','survival','anarchy','peaceful','endurance','soak','preDense']),key=nsort)
def select(keys,m=net):return [m[k] for k in keys.split() if k in m]
def textfile(name):return (E/'analysis'/(name+'.md')).read_text().strip() if (E/'analysis'/(name+'.md')).exists() else 'В процессе.'
def perf(rows):return cols('Серия с TPS Выдач/с Ввод/с Сред. P50 P95 P99 Макс. >50% Сброшено','run seconds tps flushHz inputFramesHz tickMean p50 p95 p99 maxMs overPct dropped',rows)
def statrows(rows):return cols('Серия CPU% Боты% RSS Heap Ext GC№ GCмс GC99 ELD95 ELD99','run serverCorePct clientsCorePct rssMiB heapMiB externalMiB gcCount gcMs gcP99 eldP95 eldP99',rows)
def traffic(rows):return cols('Серия ↑Мбит/с ↓Мбит/с Получено КиБ/с·чел. WS/с Состояния Декод.P95 ACK50 ACK95 ACK99','run upMbps sentMbps downMbps perClientKiBs packetsHz stateKiBperFrame decodeP95 ackP50 ackP95 ackP99',rows)
def db(name):return cols('Этап N Сред. P50 P95 P99 Макс. Весь·этап','stage count mean p50 p95 p99 maxMs outerMs',data(name))
def section(s):return sorted([r for r in primary if r['variant']==s],key=nsort)
def pairs():return [r for r in primary if r['variant'] in ['ref','head'] and 'ref-'+r['run'].split('-',1)[1] in net]
graphs={}
def graph(profile,keys):
 title={'spread':'Распределённое движение','spawn':'Спавн и чат','mixed':'Смешанный бой и строительство','pvp':'Бой на соседних дорожках','soak':'Длительная нагрузка'}[profile]
 groups=[('main', [r for r in section('ref') if r['profile']==profile]),('ветка', [r for r in section('head') if r['profile']==profile and r['radius']=='1']),('радиус 4',[r for r in section('head') if r['profile']==profile and r['radius']=='4'])]
 if profile=='soak':groups=[('с конкуренцией',[r for r in frames if r['run'].startswith('soak')]),('с возрождениями',[r for r in frames if r['run'].startswith('endurance')])]
 x='minute' if profile=='soak' else 'players'
 groups=[(label,rows) for label,rows in groups if rows]
 if not groups:return ''
 serial=','.join(str(r[x]) for _,rows in groups for r in rows)
 span=max(int(k) for k in serial.split(','))
 colors=['#a44b17','#03685e','#325fb7'] if len(groups)>1 else ['#03685e']
 h=65+202*((len(keys)+1)//2)
 svg=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 {h}" role="img"><title>{title}</title><g font-family="system-ui,sans-serif" fill="#183444" font-size="13"><text x="12" y="23" font-size="18" font-weight="700">{title}</text>']
 for i,(label,rows) in enumerate(groups):
  svg.append(f'<text x="{482+145*i}" y="22" fill="{colors[i]}" font-weight="600">● {label}</text>')
 for j,(k,cap,limit) in enumerate(keys):
  xx=62+455*(j%2);yy=77+202*(j//2)
  mx=max([limit or 1]+[float(r[k]) for _,rows in groups for r in rows])*1.06
  svg.append(f'<text x="{xx}" y="{yy-17}" font-weight="600">{cap}</text>')
  for t in (0,.5,1):
   y=yy+132*(1-t)
   svg.append(f'<path d="M{xx} {y}h370" stroke="#d7e1e6"/><text x="{xx-6}" y="{y+4}" text-anchor="end">{mx*t:.3g}</text>')
  if limit:svg.append(f'<path d="M{xx} {yy+132*(1-limit/mx)}h370" stroke="#ca4462" stroke-dasharray="4 4"/>')
  for a in range(0,span+1,5 if x=='minute' else 50):svg.append(f'<text x="{xx+a*370/span}" y="{yy+151}" text-anchor="middle">{a}</text>')
  for i,(lab,rows) in enumerate(groups):
   pts=[(xx+int(r[x])*370/span,yy+132*(1-float(r[k])/mx)) for r in rows]
   coords=' '.join(f'{a:.2f},{b:.2f}' for a,b in pts)
   svg.append(f'<polyline points="{coords}" fill="none" stroke="{colors[i]}" stroke-width="2.4"/>')
   for r,(a,b) in zip(rows,pts):svg.append(f'<circle cx="{a}" cy="{b}" r="3.8" fill="{colors[i]}"><title>{lab} · {r[x]} · {num(r[k])}</title></circle>')
 svg.append('</g></svg>')
 graphs[profile]=''.join(svg)
 return f'![{title}](scalability-300/{profile}.svg)'
def series(k):
 return graph(k,[('tps','TPS',20),('p95','P95 вызова, мс',40),('sentMbps','Отправлено, Мбит/с',None),('ackP95','ACK P95, мс',None),('serverCorePct','Процесс мира, % одного ядра',100),('rssMiB','RSS мира, МиБ',None)])
def direct():
 rows=select('mainF2 finalF2 mainF25 finalF25 mainF50 finalF50 mainF100 finalF100 finalF200 finalF300',d)
 return cols('Серия TPS Сред. P50 P95 P99 >50 КиБ/шаг JSON¹ Flush CPUмс RSS','run TPS meanMs p50 p95 p99 above50 KiB otherEncodeMs fullFlushMs cpuMs peakMiB',rows)
def hot():
 keys='ref-spawn100 head-spawn100 head-pvp100 head-mixed300 head-spawn300 head-farm100 head-explore100'
 rows=[]
 for run in keys.split():
  keep=[r for r in stages if r['run']==run]
  for r in sorted(keep,key=lambda r:-float(r['totalMs'])):
   if float(r['perFrameMs'])>.02 or r['method'] in ['ensureChunk','takeDueFluids','ensureChunkLighting','processLighting','updateRedstone','resolveSequencedAttack']:
    rows.append(r)
 return cols('Серия Обработчик Вызовов мкс/вызов мс/цикл %·50мс','run method calls perCallUs perFrameMs budget50Pct',rows)
def reuse():
 if not (E/'reuse.json').exists():return ''
 a=load('reuse')
 def rr(n,k):return [r for r in a if r['kind']==k and r['n']==n]
 return table('N Байт/цикл CPU·заново CPU·общий Время·заново Время·общее',[[n,rr(n,'raw')[0]['size']]+[st.median(r[m] for r in rr(n,k)) for m in ['cpuMs','elapsed'] for k in ['raw','shared']] for n in [25,50,100]])
def codec():
 return cols('Вид Байт Код.мс Чтение.мс Δheap·байт RSS·байт','name bytes encodeMs decodeMs heapChange rss',load('codec-isolated' if (E/'codec-isolated.json').exists() else 'codec')['out'])
def stagesummary():
 return cols('Серия Сим./шаг Сеть/цикл Колонки Выдано ensure·мс Очередь Pending Буфер Удержано Вход99 Вход·все','run simPerPhysicsMs netPerFlushMs generated chunkSends ensureMs queueMax pendingMax bufferedMax holdFrames joinP99 joinWallMs',primary)
def head_attacks():
 return cols('Серия Отпр. Ответ. Хвост Hit Immune Miss Далеко Нет·C Старая P50 P95 P99','run requests received openAtEnd hit immune miss far missing old p50 p95 p99',[att[r['run']] for r in primary if r['run'] in att])
def reach():
 return cols('Серия Активны ACK≤2с Живы Возр. Блоки Мобы Сущ. Ошибки Выходы Серия>50 Восст.мс До·конца','run active lastAck2s finalLiving respawns blocks acceptedMobs entitiesMax invalid closed streak maxRecoveryMs endedOverBudget',primary)
def profile():
 return cols('Профиль Функция Отсчёты Доля%','run function hits share',[r for k in ['before','v5net','final'] for r in [x for x in data('profiles') if x['run']==k][:9]])
def report():
 return f"""# MegaCraft Online · вместимость общего мира

14 декабря 2026 · Масштабирование мультиплеера · Технический отчёт

## Цель и выводы

Проверить одного авторитетного владельца мира с 300 активными игроками и возможность одновременной работы Anarchy, Survival и Peaceful. Для решения о выпуске нужны стабильные 20 TPS, среднее до 25–30 мс, P95 до 40 мс, P99 до 50 мс, запас CPU, предсказуемые очереди и сохранение регистрации ударов.

{textfile('decision')}

## Основание сравнения

Код игры на базе `321d1e3abd4f86559354922208630c5ee8d31d0a` после PR #156. Новый формат согласуется только внутри протокола 5 и ревизии симуляции 2. Основная серия использует игровой код `f578baf45f7d58728fa904fab7bc8ca0a9b48a9b`. Ветка создана от 5.1, первые четыре коммита сохранены. При присоединении main в `621f5af4` единственный конфликт был в shared/protocol.ts. Обязательные поля совместимости взяты из main, возможность согласовать компактные кадры оставлена опциональной.

**Окружение.** Linux x86-64, Intel Xeon Platinum 8573C, Node 24.22.3, лимит cgroup 2 CPU и 8 ГиБ. Ядро игрового цикла делит квоту с отдельным процессом ботов и V8. Контрольный синхронный прогон закреплён за CPU 2. Файлы временные на локальном overlay. Внешний канал, TLS, прокси и реальные пользовательские БД исключены. Ни сетевое оборудование VPS, ни производительность диска на нём здесь не измерялись.

**Обозначения.** ref — код сервера main. head — результат оптимизации. Оба используют один сценарий, одинаковый клиент и ws 8.23.2. Сервер main игнорирует флаг расширения. legacy — новая реализация с отключёнными дельтами. preDense — та же реализация до ускорения плотной группы. Для каждого имени серии есть файл ws/имя.json. В первых пробах до обновления библиотеки использовался ws 8.21.3. Файлы base, shared, aoi, delta, main, v5, active, mixed и calibration в архиве — промежуточные диагностические прогоны с отличавшимися ботами или конкуренцией за CPU. В основные пары они не входят.

**Сценарии.** Временная Anarchy с seed anarchy-spawn-v1, встроенными плагинами и обычной симуляцией. Для других режимов точные mode и seed записаны в JSON. Вход по десять каждые 80 мс, join — все сразу. После входа всех клиентов прогрев 1,5 с. Время серий указано без входа. Радиус 1, суффикс r4 означает 4. Сетка из десяти пар в строке, в spread и mixed шаг 24 блока, в pvp и stress шаг 4 × 6. Пары на площадках с ограничителями. Каждая десятая пара в spread и mixed строит и разрушает блоки в creative. В mixed остальные целятся в последнюю видимую позицию, прыгают, стрейфятся и атакуют раз в пять команд. В stress атака на каждой команде. Движение учитывает штатное торможение очереди. После смерти клиент запрашивает обычное возрождение, организатор возвращает его на дорожку новой схватки. Профиль тяжелее мирного онлайна. Нет клиентского рендера в боте, ручной добычи инструментом или полного UI. Для farm отдельно создаются грядки, вода, редстоун, предметы и попытки спавна трёх мобов на пару. В explore игроки идут в разных направлениях. Это выборочные сценарии без проверки крупнейших пользовательских ферм, массовых взрывов или длительного исследования нетронутой местности.

**Чтение метрик.** TPS — физические шаги за секунду, выдачи — вызовы tick или tickCatchUp с одним сетевым кадром. Догоняющий вызов может содержать несколько физических шагов. Время цикла дано до возврата из него с рассылкой, без внешнего ожидания и асинхронных обработчиков. Среднее и квантили относятся к вызовам, отдельно приведена стоимость физического шага. Ввод — общие итерации ботов в секунду, отдельные команды могут удерживаться. Частота 20 Гц задана таймером. При отставании клиента падает и нагрузка, что видно по этой колонке. Короткие окна могут дать намного меньше выдач, чем шагов, или чуть больше 20 TPS. Сброшено — число интервалов, которые не наверстал планировщик. Значения задержек и времени в мс. Процентили по малым сериям нестабильны, это диагностика для отбора следующего теста.

## Исходное ограничение

В 5.1 на предыдущей машине при 100 бойцах на один шаг уходило 154,72 мс, из них 129,96 мс на JSON при 27 034 КиБ. При повторении здесь на 5.1 получили 192,49 мс и 27 034 КиБ. Новый main измерен отдельно. WorldInstance рассылал массив полных снимков всем участникам измерения, AnarchyServer повторял кодирование, включая чужую историю ввода. При росте онлайна вдвое размер и объём обхода стремились к четырёхкратному росту.

### Контролируемый бой без сокетов

В каждой серии 8 шагов прогрева, 100 шагов измерения, период 50 мс с догонянием, одна команда и одна атака на участника каждой полной пары за шаг. Включены парсер, сервер и подготовка выходных данных. Расход времени на чтение сокетов и обработку клиента измеряется дальше.

{direct()}

¹ В старом пути JSON включает состояния, в новом это только сообщения вне предварительно собранных строк. Для новой ветки Flush охватывает всю подготовку и выдачу кадра. Пустая ячейка означает отсутствие замера. RSS в МиБ. Сырые ответы и хвост отложенных атак в bench. Времена синхронной модели не гарантируют такую же работу по WebSocket.

{textfile('direct')}

### CPU

{profile()}

Выборочные self samples процесса вместе со стартом, генерацией и завершением. Пустое имя — анонимная функция. before относится к 5.1, v5net к первой интеграции формата на ревизии 2, final к оптимизированному варианту. Доли зависят и от знаменателя. Затраты с вложенными вызовами приведены в приложении.

## Изменения и границы применимости

### Публичная проекция и повторное использование

`1897dd78` · server/WorldInstance.ts, server/AnarchyServer.ts и server/playerReplication.ts. Общие поля сериализуются один раз за цикл для каждого субъекта. Владелец получает полный локальный checkpoint. Никому другому не передаются его ACK, следы, пропуски команд, session, очередь, голод и netTiming. Открытая часть содержит используемое табличкой здоровье, видимое снаряжение и анимацию. Для N игроков и K суммарных пар видимости полный обход объектов сокращён с O(N²) до O(N) плюс сборка и копирование O(K) строк. На спавне из 50 игроков в ранней серии CPU процесса изменился с 96,5 до 77,4 % одного ядра, а передача состояний с 7 645 до 1 901 КиБ за выдачу. Это совместный эффект двух изменений.

Чтобы выделить экономию CPU, использованы одни и те же реальные снимки. Для каждого владельца проверено побайтное равенство строк с его личным состоянием и публичными данными остальных. Двадцать чередующихся повторов, медиана в мс на полный набор адресатов. Включены сборка и подсчёт байтов, отправка исключена.

{reuse()}

### Область видимости и плотная группа

`dd5f283d`, `8a826932`, `1ef2e6f2` · server/playerInterest.ts, playerReplication.ts, AnarchyServer.ts, WorldInstance.ts, src/core/Game.ts и src/net/RemotePlayerView.ts. Индекс по измерению и клеткам 64 × 64 от серверной позиции. Полусторона квадрата max(64, 16 × (радиус + 1)), удержание ещё 16 блоков. Ранний spread25 дал 506 → 302 КиБ за выдачу. В обычной сетке работа O(N + число кандидатов), в толпе до O(N²). Когда проверка габаритов и состава доказывает одинаковую видимость и одну базу, сервер использует общий список и строку без собственной записи каждого адресата. Это убирает повторный обход, объём копирования и сети всё ещё квадратичный. При расхождении используется индивидуальный путь.

{cols('Серия TPS Цикл Сеть/выдачу %CPU КиБ/выдачу','run tps tickMean netPerFlushMs serverCorePct stateKiBperFrame',select('preDense-spawn100 head-spawn100 preDense-spawn200 head-spawn200'))}

Подписки на позы не влияют на симуляцию и право действовать. Welcome, присоединение и смена измерения используют ту же проверку видимости. При входе приходит внешность, при выходе удаляется модель. Чат и численность мира независимы от списка моделей. Spectator исключён для других. Невидимость скрывает модель и подпись с первого сообщения. У существующих эффектов частиц и персональных меток остаётся зависимость от позы невидимого игрока рядом. Клиент с изменённым кодом всё ещё может прочитать эту позу. Это ограничение конфиденциальности. Следующий шаг — выделить разрешённые эффекты и метки до отказа от передачи таких поз. Отдельные системы мобов, питомцев, стрел и транспорта сохраняют свой жизненный цикл.

### Дельты, восстановление и давление на сокет

`7654f956`, `42ad1316`, `f578baf4` · shared/protocol.ts, shared/playerStream.ts, src/net/AnarchyClient.ts, server/socketPressure.ts и package-lock.json. После обычной проверки v5/r2 клиент может согласовать stateStream 1. Без флага остаётся отфильтрованный player_state. Каждая выдача перечисляет весь состав. Номер строки slot и битовая маска задают изменённые абсолютные значения, при входе передаётся полная строка. Декодер на соединение принимает только возрастающий тик и корректную базу. Новая база после переподключения, удержания или максимум через 40 выдач ограничивает зависимость от истории. Потеря базы временно останавливает применение всего патча до восстановления. История последнего кадра ограничена составом видимости. Сервер хранит общую версию одинаковых строк, сборка и чтение по-прежнему зависят от K.

{cols('Серия TPS Цикл Сеть/выдачу КиБ/выдачу Чтение95','run tps tickMean netPerFlushMs stateKiBperFrame decodeP95',select('legacy-spawn50 head-spawn50 legacy-spawn100 head-spawn100'))}

Без общего урезания частоты. После 512 КиБ допускается объединение только непрерывной кинематики при неизменном составе. ACK владельца, swing, hurt, смерть, смена эпохи, предметов и ответы на действия сохраняют порядок. Уже переданные TCP байты не отзываются. При 4 МиБ до следующей отправки транспорт закрывается. Порог допускает превышение на размер текущего сообщения. Подтверждение последней операции перед обрывом не гарантировано. Восстановление требует сверки с авторитетным сервером. Узкое место может перейти к очереди ОС, поэтому замеры bufferedAmount после тика дают нижнюю оценку пиков.

### Выбор формата

{codec()}

По 150 повторов на 100 реальных движущихся снимках без обрамления сокета. CPU с кодированием и чтением есть в JSON в мкс. Разности heap зависят от GC. Сравнение не измеряет удержанные байты. V8 сериализация служит ориентиром для двоичного представления, у браузера нет штатного декодера V8. Статический deflate добавляет работу с обеих сторон и отличается от согласованного permessage-deflate. В изолированной пробе полный массив занимал 300 457 байт, публичный 76 448, дельты 14 348 и после deflate 4 486 байт. Квантование внесло до 0,000121 блока и 0,0000245 рад ошибки. Приняты дельты JSON без округления, без зависимости от V8 и без включения компрессии WebSocket.

### Симуляция и чанки

`4d7a63de` · server/WorldInstance.ts, services/jsonStore.ts и builtin-plugins/rtpPortal.ts. Синхронные чтения двух файлов сведены к одному на путь за шаг с инвалидированием при записи. Разбор даёт независимую копию. Поиск по id через Map, стабильный PlayerView с геттерами, списки пассажиров один раз на измерение. Повторный обход для каждого игрока сокращён с O(N²) до O(N) для этих списков. Риск устаревания ограничен одним синхронным шагом. Тест simulation-store проверяет промах, запись и очистку. Среднее в паре preCPUF100 и cpuF100 изменилось с 49,81 до 32,47 мс, P95 с 113,42 до 75,35, исходы остались 2 000 hit и 8 000 immune.

`09c5dfb4` · server/chunkInterest.ts и WorldInstance.ts. У полной неизменной подписки проверяется сигнатура за O(1) вместо обхода квадрата. При изменении обход ближайших колонок O(r²) с кэшированным порядком. Курсор вращается между игроками. До двух генераций на человека, до восьми на проход, новые пары не начинаются после 6 мс. Один вызов может выйти за бюджет. Начальная подготовка, симуляция, уже созданные колонки и освещение вне этого лимита. Тест column-budget покрывает ограничение и справедливость. Сравнение explore25 включает и другие изменения. Изолированная оценка этого коммита в мс отсутствует.

{cols('Серия TPS P95 Колонки Выдано ensure·мс CPU%','run tps p95 generated chunkSends ensureMs serverCorePct',select('ref-explore25 head-explore25 head-explore100 head-farm25 head-farm100'))}

Изменять частоту AI, физику воды, освещение, редстоун, радиус атак или симуляцию дальних объектов по этим пробам оснований нет. Суммарная стоимость ensureChunk включает и повторный доступ. Поля generated и chunkSends относятся к замерам выдачи, в том числе возможен пропуск проходов между тиками.

## Сеть и игровые сценарии

{perf(pairs())}

На графиках по горизонтали число игроков, на графике длительного теста — минуты. Точки соответствуют выполненным тестам, линии соединяют их для чтения. Пунктир показывает ориентир. Основные таблицы всех уровней, задержки и стоимость подсистем находятся ниже.

{series('spread')}

{series('spawn')}

{series('mixed')}

{series('pvp')}

{textfile('network')}

## Сохранение PvP

Изменений скорости 5,612 блока/с, частоты 2,4 рад/блок, урона, hitbox, reach, knockback, критических ударов, HurtResistance, rewind, правил пропусков и серверной проверки нет. Воспроизведены записи предыдущего аудита через одинаковые draws. Сравнение с main по каждому действию, выбор участников по id, в компактном пути использован настоящий декодер. Суммарно 91 сценарий, 3 919 атак в каждой версии. Совпадают команды, клики, исходы и серверные траектории. В обеих сериях 544 hit, 2 601 immune, 491 miss, 2 out_of_reach, 281 stale. Из 20 695 наблюдений reconciliation в каждой 19 948 accepted, 550 corrected, 197 ignored.

Дополнительные проверки geometry, timeline и queue совпали полностью. В authority различаются замеры времени обратной связи. Тест queue сохраняет старый искусственный профиль отправки с фиксированной частотой. Проверку актуального торможения дополняют player-command-queue и WS. Покрытие включает стрейф, flick, исторические позы и граничные случаи, препятствия, смену слота, повтор, отложенные действия и показ реакции. Проверка повтором не заменяет живую игру.

{head_attacks()}

Нет·C — command_boundary_missing, Старая — target_pose_too_old. Остальные причины хранятся в attacks.csv. Хвост включает отправленные или запланированные запросы без сопоставленного ответа при закрытии окна. На длинной серии ключи старше 256 команд удаляются. Последние квантили ACK и атак посчитаны по ограниченному окну до 100 000 наблюдений. Ни miss, ни immune не считаются автоматически ошибкой сервера. Нехватка исторической границы команды, её уплотнение и отсутствие корректной пары поз для eyeAlpha могут дать один и тот же stale. По сводному коду точную долю каждой причины определить нельзя. Правила допуска не ослаблялись.

{textfile('attacks')}

## Длительная нагрузка

{graph('soak',[('TPS','TPS',20),('step95','P95 вызова, мс',40),('rssMiB','RSS мира, МиБ',None),('queue','Максимум очереди команд',None)])}

{textfile('soak')}

## База, файлы и целостность

Отдельный PostgreSQL 17.12 на Unix-сокете, собственная схема, fsync, full_page_writes и synchronous_commit включены. Вся область dev в фикстурах указывает на одноразовую локальную БД. По 300 общих идентификаторов в каждом из трёх режимов. Один пул на четыре соединения, по десять параллельных запросов уровня сервиса на режим. Три контура закончили с 30 000 каждый и 100 на каждом счёте. Сверка журнала прошла для всех 900 записей. По планам используются economy_accounts_pkey и economy_ledger_player_created_idx. Суммы времени включают очередь пула, транзакции и конкуренцию за CPU с другими испытаниями.

{db('economy')}

Отдельный временный файловый сервер Anarchy без БД. Пакеты по десять, длительность до завершения каждого участника с начала пакета. Покупка включает попытку повтора. Три одновременных запроса сохранения. После штатной остановки и повторного открытия совпали 300 идентификаторов, балансы продавцов и покупателей, инвентари. Повторные 150 покупок отклонены, активных лотов нет. players.json занял 699 362 байта.

{db('market')}

Параллельная постановка операций в Promise не делает синхронный файловый путь параллельным. Время пакетов указывает на риск длинных пауз. Сохранены барьеры долговечности, квитанции, авторитетность инвентаря и откат. Эти измерения не покрывают единый прогон аукциона с PostgreSQL, 900 WS, внешней авторизацией, сетевым диском и аварийным рестартом. Для него нужны отдельные метрики WAL, ожидания блокировок, задержка в пуле, fsync, частота запросов на реальной игровой сессии и проверка восстановления резервной копии.

## Клиент и визуальная проверка

`d293dd4c` · src/net/RemotePlayerView.ts. Шесть контуров на каждую модель создавались даже без активной метки. Теперь ресурсы контуров создаются по необходимости с учётом смены модели. Число ресурсов при создании сокращено на 1 800 у 300 обычных моделей. Количество геометрии при обычной отрисовке почти не изменилось. Стоимость анимации по-прежнему линейна по числу моделей. Проверены подписи, смена модели и невидимость при первом появлении.

{cols('Серия FPS Создание Узлы Контуры Draw Треуг. Кадр95 Ввод Обновл. Отпр.','run FPS createMs nodes outlines draws triangles frameP95 apply update submit',data('browser'))}

Chromium {load('browser/after-1280-300')['chromium']}, программный WebGL SwiftShader, 1280 × 720 и 844 × 390. В каждом случае 30 кадров после прогрева. Тестовая сцена реальных моделей, интерполяции и анимации. Конкуренция за CPU и программный рендер не позволяют приписать изменение FPS оптимизации. Малое окно не является тестом телефона. Для полной игры нужны GPU-профили desktop и mobile с чанками, частицами, предметами, UI и GC. Проверять frustum culling и группировку одинаковых материалов дальних моделей. Не сокращать ближние анимации, эффекты и хитбоксы. Цели 60 и 30 FPS не подтверждены.

## Размещение и следующие действия

{textfile('hardware')}

## Проверки и безопасность

{textfile('tests')}

## Приложение · все основные прогоны

{perf(primary)}

### Процесс, память и паузы

100 % CPU соответствует одному ядру. RSS, heapUsed и external даны в МиБ как максимумы по точкам наблюдения. GC№ — число событий, GCмс — суммарное время. ELD — задержка цикла событий с разрешением 10 мс. Время GC пересекается с исполнением, прибавлять его к длительности тика нельзя.

{statrows(primary)}

### Трафик и команды

Прикладные байты, без заголовков транспорта. Вверх — передача ботами. Вниз — постановка сервером в ws. Получено — фактически прочитано ботами, Мбит/с. На человека — приём в КиБ/с. WS/с — сообщения сервера. Состояния — принятые КиБ за выдачу на всех. Граница окна у процессов различается. Объёмы по типам в payloads.csv.

{traffic(primary)}

### Стоимость шага, очереди и массовый вход

Симуляция на физический шаг и сеть на выдачу. Буфер в байтах опрашивается после цикла. Удержано — число кадров holdRemotes. Вход99 — длительность от начала отдельного подключения до welcome. Вход всех включает запуск партиями.

{stagesummary()}

### Активность и восстановление

Активность требует и входа, и отправки, и подтверждения. ACK за последние две секунды и число живых в конце дополняют это условие. Блоки — успешные ответы. Сущности — максимум по счётчику мира. Серия — максимальное число вызовов дольше 50 мс подряд. Восстановление — максимум до завершения первого следующего вызова в бюджете. Для незакрытой серии указан признак в последнем столбце, её длительность не учтена.

{reach()}

### Дорогие операции

Включённое время. Вложенные методы перекрываются. Для update измерен MobManager, для tick в этой таблице — обработка фермы. Доли больше 100 % возможны при перегрузке или нескольких шагах. Нет отдельного достоверного таймера всех коллизий, JS-аллокаций, памяти одного чанка и отдельной жидкости. takeDueFluids учитывает только выборку. Полный набор в stages.csv.

{hot()}

## Воспроизведение и Git

Инструкции и параметры в [MULTIPLAYER_SCALING.md](../MULTIPLAYER_SCALING.md). Прилагаемый архив содержит сырые JSON, профили V8, скрипты, входы PvP, таблицы и контрольные суммы. Сценарии запускались только в выделенных временных каталогах. Измерять реальную пропускную способность только на разрешённом изолированном стенде.

Рабочая ветка `astra/multiplayer-scalability-300`. Сборка `f578baf45f7d`. Проверки можно повторить через `npm test`, `npm run typecheck`, `npm run typecheck:server`, `node_modules/.bin/tsc -p scripts/scale` и команды журнала build-status. Слияние в main и обновления DEV и PROD не выполнялись.
"""
def publish():
 raw=report()
 target=W/'docs/reports/2026-12-14_multiplayer-scalability-300.md'
 target.parent.mkdir(exist_ok=True)
 folder=target.parent/'scalability-300';folder.mkdir(exist_ok=True)
 for name,svg in graphs.items():(folder/(name+'.svg')).write_text(svg+'\n')
 target.write_text(raw)
 (OUT/'MegaCraft-Scalability-300.md').write_text(raw.replace('](scalability-300/','](worktrees/multiplayer-scalability-300/docs/reports/scalability-300/').replace('](../MULTIPLAYER_SCALING.md)','](worktrees/multiplayer-scalability-300/docs/MULTIPLAYER_SCALING.md)'))
 doc=subprocess.run(['pandoc','-f','gfm','-t','html5','--wrap','none','--toc','--toc-depth=2','-s','-M','pagetitle=MegaCraft Online • 300 игроков','-V','lang=ru'],input=raw,text=True,capture_output=True,check=True).stdout
 doc=re.sub('<style>.*?</style>','',doc,flags=re.S)
 for name,svg in graphs.items():
  doc=re.sub('<img [^>]*src="scalability-300/'+name+'.svg"[^>]*>',lambda m:svg,doc)
 doc=doc.replace('<table','<div class="scroll"><table').replace('</table>','</table></div>').replace('<body>','<body><header>MEGACRAFT ONLINE &nbsp; / &nbsp; ENGINEERING &nbsp; · &nbsp; 14.12.2026</header><main>').replace('</body>','</main></body>')
 doc=doc.replace('href="../MULTIPLAYER_SCALING.md"','href="#how"')
 doc=doc.replace('</main>', '<details id="how"><summary>Инструкции стенда</summary>'+subprocess.check_output(['pandoc','-f','gfm','-t','html5',str(W/'docs/MULTIPLAYER_SCALING.md')],text=True).replace('href="reports/2026-12-14_multiplayer-scalability-300.md"','href="#"')+'</details></main>')
 css="""*{box-sizing:border-box}body{margin:0 auto;background:#f1f5f7;color:#152f41;font:16px/1.6 system-ui,Arial,sans-serif}main,header{max-width:1260px;margin:auto;padding:2rem clamp(1rem,4vw,4rem)}header{color:#5ce4c2;background:#143141;letter-spacing:.15em;font-size:.81rem}main{background:white}h1{font-size:clamp(2rem,4vw,3.8rem);line-height:1.04;letter-spacing:-.04em;margin-top:1rem}h2{font-size:1.7rem;margin:2.5rem 0 1rem;line-height:1.2;border-top:2px solid #193748;padding-top:1rem}h3{margin-top:2rem;color:#006359}p,li{max-width:86ch}a{color:#045c66}nav>ul{list-style:none;padding:0;columns:2;column-gap:2rem}nav{background:#edf5f5;font-size:.9rem;padding:1px 18px;border-radius:8px}nav li{break-inside:avoid}code{background:#eef1f4;border-radius:3px;padding:.1em .2em;overflow-wrap:anywhere}pre,.scroll{overflow:auto;max-height:70vh;margin:1.6rem 0;border:1px solid #d6e0e5;border-radius:7px}pre{padding:1rem}table{width:100%;border-spacing:0;font:13px/1.38 system-ui;font-variant-numeric:tabular-nums}thead{position:sticky;top:0;z-index:2;background:#143141;color:white}td,th{padding:.52rem .66rem;vertical-align:top;white-space:nowrap}table tr td:first-child,table tr th:first-child{position:sticky;left:0;background:inherit;font-weight:600;text-align:left}tbody tr{background:white}thead tr{background:#143141}tbody tr:nth-child(even){background:#eff6f6}tbody tr:hover{background:#d9f5ea}tbody td[style*="right"]{text-align:right}svg{display:block;width:100%;max-width:1080px;padding:1rem;margin:2rem auto;border:1px solid #dae7e7;border-radius:8px}summary{cursor:pointer;color:#006359;font-weight:700}@media(max-width:700px){nav>ul{columns:1}body{font-size:15px}svg{padding:0}}@media print{.scroll{max-height:none;overflow:visible}table{font-size:7pt}td,th{padding:2px}svg,tr{break-inside:avoid}main{padding:0}}"""
 doc=doc.replace('</head>','<style>'+css+'</style></head>')
 (OUT/'MegaCraft-Scalability-300.html').write_text(doc)
if __name__=='__main__':publish()
