from pathlib import Path
import math,json,csv,collections,bisect,statistics
root=Path(__file__).parent
def read(p):return json.loads(p.read_text())
def csvout(name,rows):
 with open(root/(name+'.csv'),'w',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(dict.fromkeys(k for row in rows for k in row)));w.writeheader();w.writerows(rows)
def q(v,p=.5):
 v=sorted(x for x in v if x is not None)
 return round(v[int((len(v)-1)*p)],5) if v else None
def stats(row,k,v):
 v=list(v);row[k+'50']=q(v);row[k+'95']=q(v,.95)
def episodes(F,pred,dt):
 out=[];run=0
 for f in F+[None]:
  if f and pred(f):run+=dt
  elif run:out.append(run);run=0
 return out
def aggregate(label,stage,data):
 A=[a for d in data for a in d['A']]; C=[c for d in data for c in d['C']];F=[f for d in data for f in d['F']]
 count=collections.Counter(a.get('reason') or a['status'] for a in A)
 r=dict(name=label,version=stage,cases=len(data),clicks=sum(d['summary']['clicks'] for d in data),sent=len(A),visible=sum(bool(a.get('screen')) for a in A),hints=sum(a['hint'] for a in A),geometry=count['hit']+count['immune'],damage=sum(d['summary']['hp'] for d in data),stale=sum(a['status']=='stale' for a in A))
 for key in ['hit','immune','miss','out_of_reach','occluded','target_pose_too_old','target_pose_unavailable','command_boundary_missing','pending_timeout','invalid','command_overload']:r[key]=count[key]
 r['corrected']=sum(c['kind']=='corrected' for c in C);r['snapped']=sum(c['kind']=='snapped' for c in C)
 stats(r,'response',(a['ack']-a['click'] for a in A));stats(r,'clickSend',(a['send']-a['click'] for a in A))
 H=[a for a in A if a['hint']]
 stats(r,'receiveTicks',(a['age'] for a in H));stats(r,'pendingTicks',(a.get('pending') for a in H))
 stats(r,'pendingMs',(a['done']-a['recv'] for a in H))
 stats(r,'step',(f['step'] for f in F));r['maxStep']=q([f['step'] for f in F],1)
 if stage in ['main','stage1']:
  for k in ['target_pose_too_old','target_pose_unavailable','command_boundary_missing','pending_timeout']:r[k]=None
  return r
 r['early']=sum(a['early'] for a in A) if stage=='final' else 0
 r['wire']=sum(d['wire'] for d in data);r['frames']=len(F)
 r['tickWallMs']=round(sum(d['simMs'] for d in data)/sum(len(d['sv']) for d in data),5)
 r['pairFrameWallMs']=round(sum(d['framesMs'] for d in data)/sum(math.floor((d['params']['span']+2400)*d['params']['fps']/1000) for d in data),5)
 vals=collections.defaultdict(list);freeze=[];extra=[];large=0
 for d in data:
  sv={s['tick']:s for s in d['sv']};fps=d['params']['fps'];dt=1000/fps
  def hist(tick):
   a=sv.get(math.floor(tick));b=sv.get(math.ceil(tick))
   if not a or not b:return None
   return {k:a[k]+(b[k]-a[k])*(tick%1) for k in ['t','x','y','z']}
  for a in d['A']:
   if not a['hint']:continue
   h=hist(a['rt']);recv=hist(a['serverTick'])
   if not h or not recv:continue
   l=a['delivery'];raf=math.ceil(a['click']/dt-1e-8)*dt
   parts=dict(snapshot=l['at']-l['born'],buffer=a['frameAt']-l['at']+l['born']-h['t'],frameAge=a['click']-a['frameAt'],toRAF=raf-a['click'],fixedWait=a['send']-raf,up=a['recv']-a['send'],phase=recv['t']-a['recv'])
   assert abs(sum(parts.values())-(recv['t']-h['t']))<1e-5
   for k,v in parts.items():vals[k].append(v)
   vals['receiveMs'].append(recv['t']-h['t']);vals['wallAge'].append(a['recv']-h['t'])
   vals['clickAge'].append(a['click']-h['t'])
  for f in d['F']:
   for k,tick in [('visual',f['rt']),('combat',f.get('source',f['rt']))]:
    h=hist(tick)
    if not h:continue
    vals[k+'Age'].append(f['t']-h['t']);vals[k+'Err'].append(math.dist([f[c] for c in 'xyz'],[h[c] for c in 'xyz']))
   large+=f['step']>12/fps
  freeze+=episodes(d['F'],lambda f:f['step']<1e-6,dt)
  extra+=episodes(d['F'],lambda f:f['mode']=='extrapolate',dt)
 r.update(large=large,hold=sum(f['mode']=='hold' for f in F),interp=sum(f['mode']=='interpolate' for f in F),extrap=sum(f['mode']=='extrapolate' for f in F),capped=sum(f['mode']=='capped' for f in F),recovery=sum(bool(f.get('recovery')) for f in F) if stage=='final' else None,flatEpisodes=len(freeze),flatMs=round(sum(freeze),2),extrapEpisodes=len(extra),extraMs=round(sum(extra),2),extra95=q(extra,.95),measuredFrames=len(vals['visualAge']),measuredBudget=len(vals['receiveMs']))
 for k,v in vals.items():stats(r,k,v)
 return r
cases={s:{p.stem:read(p) for p in sorted((root/s).glob('*.json'))} for s in ['main','stage1','baseline','final']}
orig=list(cases['stage1']);full=list(cases['baseline'])
assert len(orig)==44 and len(full)==91 and set(cases['main'])==set(orig)
for k in full:
 a,b=cases['baseline'][k],cases['final'][k]
 assert a['params']==b['params'] and a['draws']==b['draws'] and len(a['A'])==len(b['A']),k
 assert [(r['i'],r['click'],r['cmd']) for r in a['A']]==[(r['i'],r['click'],r['cmd']) for r in b['A']],k
rows=[aggregate(k,s,[d]) for s,S in cases.items() for k,d in S.items()]
groups={'original':orig,'full':full,'originalNoPin':[k for k in orig if cases['baseline'][k]['params']['kind']!='pin']}
for ms in [0,30,60,100,120,150,200,300]:groups['rtt'+str(ms)]=[p+'rtt'+str(ms) for p in ['','phase3','phase16','phase32','phase46']]
groups['noisy']=['jitter','burst','jitterOrbit','pauseOrbit','noisyBoth']
sums=[aggregate(k,s,[S[n] for n in names]) for k,names in groups.items() for s,S in cases.items() if all(n in S for n in names)]
csvout('scenarios',rows);csvout('totals',sums);csvout('motion',read(root/'traces.json'))
for r in sums: print(*[r[k] for k in ['name','version','sent','hints','hit','immune','miss','stale','damage','response50','response95','corrected']])
