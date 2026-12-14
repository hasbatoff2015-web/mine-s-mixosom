import os,csv,pathlib,json,sys
D=pathlib.Path(os.environ['D']);E=pathlib.Path(__file__).resolve().parents[1]
runs={};summary={}
for k in ['full','control','verified','single','database','flightMain','flight']:
 path=D/(k+'.json')
 if not path.exists():continue
 data=json.load(open(path));summary[k]={f:v for f,v in data.items() if f.startswith('num') or f=='success'}
 tests={}
 for r in data['testResults']:
  name='tests/'+r['name'].split('/tests/')[-1]
  for t in r['assertionResults']:
   label=t['fullName']
   if k=='verified' and name.endswith('farming-v2-two-client.test.ts') and 'walks A in FIFO' in label:
    label=next(title for n,title in runs['full'] if n==name and 'walks A on FIFO' in title)
   tests[(name,label)]=t['status']
 runs[k]=tests
 print(k,len(tests),summary[k]['numFailedTests'],sum(v=='failed' for v in tests.values()))
with open(E/'tests.csv','w') as f:
 w=csv.writer(f);w.writerow(['file','test',*runs])
 for key in sorted({k for m in runs.values() for k in m}):
  vals=[r.get(key,'') for r in runs.values()]
  w.writerow([*key,*vals])
  if vals[0]=='failed' and len(vals)>1 and vals[1]!='failed':print(key[0],key[1][:78],vals)
json.dump(summary,open(E/'tests.json','w'),indent=2)

with open(E/'tests.csv') as f:raw=list(csv.DictReader(f))
pending=[a for a in raw if a['full']=='failed' and all(a.get(k)!='passed' for k in ('verified','single','database','flight'))]
with open(E/'unresolved.csv','w') as f:
 out=csv.DictWriter(f,fieldnames=raw[0].keys());out.writeheader();out.writerows(pending)
print('remaining',len(pending),len(set(r['file'] for r in pending)))
