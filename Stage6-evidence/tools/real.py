import os,glob,hashlib,zipfile,json,collections as c,statistics as st,csv,math,sys,pathlib
out=pathlib.Path(os.environ['E'])/'live'
z=zipfile.ZipFile(sys.argv[1])
def avg(x):return round(st.mean(x),4) if x else None
def p(x,q=.95):return round(sorted(x)[math.ceil(len(x)*q)-1],4) if x else None
def save(k,l):
 with open(out/(k+'.csv'),'w') as f:
  w=csv.DictWriter(f,fieldnames=list(dict.fromkeys(i for r in l for i in r)));w.writeheader();w.writerows(l)
def cnt(x):return dict(c.Counter(x))
def flatten(x,pre=''):
 d={}
 for k,v in x.items():
  if type(v)==dict:d.update(flatten(v,pre+k+'.'))
  else:d[pre+k]=v
 return d
summary=[]; groups=[]; tail=[]; bytime=[]; byattack=[]; bymove=[]
dv=(7-5.612)*(1-math.exp(-22*.05));dx=dv*.05
for j,n in enumerate(sorted(z.namelist())):
 r=json.loads(z.read(n));id=str(j//2+1)+'AB'[j%2]
 a=r.pop('recentAttacks');b=r.pop('recentReconciles')
 s=r['attacks'];m=r['movement'];t=r['timing'];f=r['feel']
 pct=100*m['corrections']/(m['accepts']+m['corrections']+m['snaps'])
 assert sum(s['results'].values())==s['responses']==s['sent'] and r['clicks']['physical']==s['sent']
 summary.append(dict(id=id,file=n,sha256=hashlib.sha256(z.read(n)).hexdigest(),targeted=s['sent']-s['noTarget'],correctionPct=pct,**flatten(r)))
 def wait(x):return x.get('click',{}).get('waitMs',0)
 def cf(x):return wait(x)+x['responseLatencyMs']
 def pend(x):return x.get('pendingTicks',-1)
 def miss(x):return x['hasTarget'] and x['result']=='miss'
 def hit(x):return x['result'] in ('immune','hit')
 def early(x):return x['click'].get('shadow')=='before_input'
 def exact(x):return abs(x['xz']-dx)<1e-8 and abs(x['speed']-dv)<1e-8
 for x in a:
  y={k:v for k,v in x.items() if k not in ('targetIdShort','aimYaw','aimPitch')}
  byattack.append(dict(id=id,**flatten(y),confirmMs=cf(x)))
 for x in b:bymove.append(dict(id=id,**x))
 for depth in sorted(set(map(pend,a))):
  q=[x for x in a if pend(x)==depth]
  groups.append(dict(id=id,depth=depth,n=len(q),target=sum(x['hasTarget'] for x in q),missTarget=sum(map(miss,q)),geom=sum(map(hit,q)),early=sum(map(early,q)),send=avg([wait(x) for x in q]),ack=avg([x['responseLatencyMs'] for x in q]),cf=avg(list(map(cf,q))),p95=p(list(map(cf,q))),minimum=min(map(cf,q)),maximum=max(map(cf,q))))
 for i in range(0,len(a),32):
  u=a[i:i+32];bytime.append(dict(id=id,q=i//32+1,start=u[0]['sentAtMs'],end=u[-1]['sentAtMs'],pending=avg([pend(x) for x in u if pend(x)>=0]),avg=avg(list(map(cf,u))),early=sum(map(early,u)),miss=sum(map(miss,u))))
 tail.append(dict(id=id,total=len(a),target=sum(x['hasTarget'] for x in a),missing=sum(map(miss,a)),missByDepth=cnt(pend(x) for x in a if miss(x)),pending=cnt(map(pend,a)),shadows=cnt(x['click'].get('shadow') for x in a),p95=p(list(map(cf,a))),p95delta=round(p(list(map(cf,a)))-f['clickToConfirmMs']['p95'],5),frameAge=avg([x['click']['frameAgeMs'] for x in a]),recs=len(b),exact=sum(map(exact,b)),reason=cnt(x['rejectReason'] for x in b),rewindMax=max([x.get('rewindTicks',0) for x in a]),wrongTicks=sum(x['resolvedServerTick']-x['receivedServerTick']!=pend(x) for x in a if pend(x)>=0 and 'resolvedServerTick' in x),boundary=cnt(x['commandSeq']-x['click']['frameCommand'] for x in a)))
 print(id,round(pct,2),s['results']['miss'],s['sent']-s['noTarget'],round(t['pendingTicks']['avg'],2),round(f['clickToSendMs']['avg'],1),round(t['attackResponseMs']['avg'],1),round(f['clickToConfirmMs']['avg'],1),f['confirmToFeedbackMs']['count'],f['confirmations'])
save('sessions',summary);save('pending',groups);save('windows',tail);save('quarters',bytime);save('attacks',byattack);save('reconciles',bymove)
split=[]
for label,subset in [(i,[x for x in byattack if x['id']==i]) for i in ['1A','1B','2A','2B','3A','3B']]+[('except2B',[x for x in byattack if x['id']!='2B'])]:
 for part in ('all','early','normal'):
  for lo,hi in [(0,2),(3,4),(0,10)]:
   rows=[x for x in subset if x['hasTarget'] and (part=='all' or (x['click.shadow']=='before_input')==(part=='early')) and lo<=x.get('pendingTicks',-1)<=hi]
   split.append(dict(id=label,part=part,minimum=lo,maximum=hi,n=len(rows),miss=sum(x['result']=='miss' for x in rows),hit=sum(x['result']=='hit' for x in rows),hitMs=avg([x['confirmMs'] for x in rows if x['result']=='hit'])))
save('split',split)
