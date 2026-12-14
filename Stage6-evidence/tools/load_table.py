import os,csv,pathlib
e=pathlib.Path(os.environ['E'])
rows=list(csv.DictReader(open(e/'bench/load.csv')))
def fmt(v):return ('%.2f'%float(v)).replace('.',',')
with open(e/'load.md','w') as f:
 print('| Участники | Профиль | Среднее, мс | p95, мс | p99, мс | >50 мс, % | TPS | CPU, мс/шаг | RSS, МиБ | Выход, КиБ/шаг |',file=f)
 print('|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|',file=f)
 for n in [2,10,20,25,50,100]:
  for mode,label in {'run':'Бег','fight':'Атаки','burst':'Пачки','close':'Ближний бой','solo':'Повтор без тестов'}.items():
   pair=[r for r in rows if r['mode']==mode and int(r['n'])==n]
   if len(pair)!=2:continue
   def col(k):return ' / '.join(fmt(r[k]) for r in pair)
   print('| '+' | '.join([str(n),label]+list(map(col,['mean','p95','p99','over50','TPS','cpuMsPerStep','RSS','downKiB'])))+' |',file=f)
