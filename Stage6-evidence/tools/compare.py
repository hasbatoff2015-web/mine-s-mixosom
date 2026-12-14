from pathlib import Path
import math,json,csv,collections,statistics,os
root=Path(os.environ['E'])
def read(p):return json.loads(p.read_text())
def csvout(name,rows):
 with open(root/(name+'.csv'),'w',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(dict.fromkeys(k for row in rows for k in row)));w.writeheader();w.writerows(rows)
def q(v,p=.5):
 v=sorted(x for x in v if x is not None)
 return round(v[int((len(v)-1)*p)],5) if v else None
def stats(row,k,v):
 v=list(v);row[k+'50']=q(v);row[k+'95']=q(v,.95)
def aggregate(label,stage,data):
 A=[a for d in data for a in d['A']]; C=[c for d in data for c in d['C']];F=[f for d in data for f in d['F']]
 count=collections.Counter(a.get('reason') or a['status'] for a in A)
 r=dict(name=label,version=stage,cases=len(data),clicks=sum(d['summary']['clicks'] for d in data),sent=len(A),visible=sum(bool(a.get('screen')) for a in A),hints=sum(a['hint'] for a in A),geometry=sum(a['status'] in ['hit','immune'] for a in A),damage=sum(d['summary']['hp'] for d in data),stale=sum(a['status']=='stale' for a in A))
 for key in ['hit','immune','miss','out_of_reach','occluded','target_pose_too_old','target_pose_unavailable','command_boundary_missing','pending_timeout','invalid','command_overload']:r[key]=count[key]
 r['corrected']=sum(c['kind']=='corrected' for c in C);r['snapped']=sum(c['kind']=='snapped' for c in C)
 stats(r,'response',(a['ack']-a['click'] for a in A));stats(r,'clickSend',(a['send']-a['click'] for a in A))
 H=[a for a in A if a['hint']]
 stats(r,'receiveTicks',(a.get('age') for a in H));stats(r,'pendingTicks',(a.get('pending') for a in H))
 stats(r,'pendingMs',(a['done']-a['recv'] for a in H))
 stats(r,'step',(f['step'] for f in F));r['maxStep']=q([f['step'] for f in F],1)
 r['early']=sum(bool(a.get('early')) for a in A)
 r['breakdown']=json.dumps(count,sort_keys=True)
 return r
totals=[];rows=[];validation=[]
for n in [41,91,44]:
 a,b=['old'+str(n),'final'+str(n)] if n!=44 else ['old91','final91']
 folders=[a,b,'new'+str(n)] if n!=44 else [a,'stage2','stage3',b,'new91']
 paths={k:root/'runs'/k for k in folders}
 paths['stage3']=root/'reference'
 names=sorted(x.name for x in (paths['stage2'] if n==44 else paths[a]).glob('*.json'))
 if len(names)!=n or any(not (paths[k]/name).exists() for k in folders for name in names):continue
 ds={k:[read(paths[k]/name) for name in names] for k in folders}
 for k in folders:
  totals.append(aggregate(n,k,ds[k]));rows.extend([dict(matrix=n,**aggregate(d['name'],k,[d])) for d in ds[k]])
 for version in [b,folders[-1]]:
  for i,name in enumerate(names):
   l,r=ds[a][i],ds[version][i]
   def events(d):return [(a['i'],a['click']) for a in d['A']]
   def schedule(d):return sorted((a['i'],a['click'],a['cmd']) for a in d['A'])
   diff={k:len(v)-len(r['draws'].get(k,[])) for k,v in l['draws'].items() if v!=r['draws'].get(k,[])}
   validation.append(dict(version=version,matrix=n,name=name,draws=l['draws']==r['draws'],delta=str(diff),clicks=sorted(events(l))==sorted(events(r)),sameCommand=schedule(l)==schedule(r),matchesStage3=(ds['stage3'][i]['summary']==r['summary']) if n==44 else ''))
csvout('totals',totals);csvout('results',rows);csvout('validation',validation)
