from pathlib import Path
import collections,json,os,csv
root=Path(os.getenv('E'))
stats={}
for label in ['main','stream']:
 runs={p.stem:json.load(open(p)) for p in ((Path(os.environ['BASELINE']) if label=='main' else root)/label/'runs/new91').glob('*.json')}
 hist=collections.Counter()
 for d in runs.values(): hist.update(d['summary']['results'])
 print(label,len(runs),dict(hist),sum(len(d['C']) for d in runs.values()),list(next(iter(runs.values()))['C'][0])[:16])
 stats[label]=runs
a,b=stats.values()
tests={}
for k in sorted(a.keys()&b.keys()):
 d,v=a[k],b[k]
 tests[k]={'name':k,'draws':d['draws']==v['draws'],'clicks':d['clicks']==v['clicks'],'results':d['summary']['results']==v['summary']['results'],'commands':[r['cmd'] for r in d['A']]==[r['cmd'] for r in v['A']],'corrections':len(d['C'])==len(v['C']),'trajectory':d['sv']==v['sv'],'byAttack':[r.get('status') for r in d['A']]==[r.get('status') for r in v['A']],'main':str(d['summary']['results']),'stream':str(v['summary']['results'])}
print([(k,len([v for v in tests.values() if v[k] is False])) for k in next(iter(tests.values()))])
with open(root/'pvp91.csv','w') as f:
 out=csv.DictWriter(f,fieldnames=next(iter(tests.values())).keys());out.writeheader();out.writerows(tests.values())
for k,v in tests.items():
 if not v['byAttack']:print(k,v['main'],v['stream'])
