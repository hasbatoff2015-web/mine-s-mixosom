import json,csv,pathlib
root=pathlib.Path(__file__).parent.parent
def read(k):return {p.stem:json.loads(p.read_bytes()) for p in (root/k/'runs/new91').glob('*.json')}
a,b,c=map(read,['main','aa','stream'])
assert a.keys()==b.keys()==c.keys() and len(c)==91
rows=[]
for k,final in c.items():
 for label,old in [('main',a[k]),('aa',b[k])]:
  def fields(obj):
   return dict(random=obj['draws'],clicks=obj['clicks'],outcomes=obj['summary']['results'],commands=[r['cmd'] for r in obj['A']],corrections=len(obj['C']),trajectory=obj['sv'],hits=[r.get('status') for r in obj['A']])
  f,g=fields(final),fields(old)
  rows.append(dict(case=k,reference=label,attacks=len(final['A']),**{key:f[key]==g[key]for key in f}))
with open(root/'pvp-all.csv','w') as stream:
 w=csv.DictWriter(stream,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
print('cases',len(c),'attacks',sum(len(v['A'])for v in c.values()))
print('mismatches',[(a['case'],a['reference'],k)for a in rows for k,v in a.items()if v is False][:8])
