from pathlib import Path
import collections,math,csv,statistics as st,json
E=Path(__file__).resolve().parents[1]
def write(name,rows):
 if not rows:return
 with open(E/(name+'.csv'),'w') as f:
  w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader()
  for row in rows:w.writerow({k:round(v,5) if isinstance(v,float) else v for k,v in row.items()})
def load(f): return json.loads(f.read_text())
def q(a,p):
 if not a:return 0
 return sorted(a)[max(0,math.ceil(p*len(a))-1)]
def mean(a):return sum(a)/max(1,len(a))
def streak(rows):
 peaks=[];t=None;k=0;worst=0
 for r in rows:
  if r[1]>50:
   k+=1;worst=max(worst,k)
   if t is None:t=r[0]
  elif t is not None:
   peaks.append(r[0]+r[1]-t);t=None;k=0
 return worst,max(peaks,default=0),t is not None
ws=[];methods=[];action=[];slices=[]
for path in sorted(E.glob('ws/*.json')):
 a=load(path)
 c=a['client'];r=a['rows'];w=a['trend'];v=path.stem.split('-')[0]
 over=sum(i[1]>50 for i in r);n=a['n'];sec=a['ms']/1000;cnt=len(r);ticks=a['ticks']
 d=sum(c['types'].values());b=a.get('calls',{}).get('bytes');h=a['step'];s=streak(r)
 if not cnt:continue
 ws.append(dict(run=path.stem,variant=v,profile=a['profile'],mode=a['mode'],players=n,radius=a['radius'],seconds=sec,active=c['active'],lastAck2s=c.get('recentAck'),finalLiving=w[-1].get('living'),respawns=w[-1].get('respawns'),finalColumns=w[-1].get('columns'),compacted=w[-1].get('compacted'),history=w[-1].get('poses'),invalid=c['invalid'],closed=c['closed'],tps=a['tps'],flushHz=cnt/sec,inputFramesHz=c['steps']/sec,dropped=a['dropped'],tickMean=h['mean'],p50=h['p50'],p95=h['p95'],p99=h['p99'],maxMs=h['max'],over50=over,overPct=100*over/cnt,streak=s[0],maxRecoveryMs=s[1],endedOverBudget=s[2],simPerPhysicsMs=a['metrics'].get('simulateGameplayTick',0)/max(ticks,1),netPerFlushMs=a['metrics'].get('flushTickNetwork',0)/cnt,serverCorePct=sum(a['cpu'].values())/sec/10000,clientsCorePct=sum(c['cpu'].values())/sec/10000,rssMiB=max(x['rss'] for x in w)/2**20,clientRssMiB=c['rss']/2**20,heapMiB=max(x['heapUsed'] for x in w)/2**20,gcCount=a['gc']['count'],gcMs=a['gc']['count']*a['gc']['mean'],gcP99=a['gc']['p99'],eldP95=a['eld'][1],eldP99=a['eld'][2],eldMax=a['eld'][3],externalMiB=max(x['external'] for x in w)/2**20,packetsHz=a['calls']['packets']/sec if 'calls' in a else None,maxMessage=a.get('calls',{}).get('maxMessage'),upMbps=c['up']*8/sec/1e6,downMbps=d*8/sec/1e6,sentMbps=b*8/sec/1e6 if b is not None else None,perClientKiBs=d/1024/n/sec,stateKiBperFrame=c['types'].get('player_state',0)/1024/cnt,entityKiBs=c['types'].get('entity_snapshot',0)/1024/sec,chunkKiBs=c['types'].get('chunk_data',0)/1024/sec,queueMax=max(x['q'] for x in w),pendingMax=max(x['pending'] for x in w),bufferedMax=max(x['high'] for x in w),holdFrames=c.get('held'),ackP50=c['ack']['p50'],ackP95=c['ack']['p95'],ackP99=c['ack']['p99'],attackP99=c['action']['p99'] if c['action']['count'] else None,decodeP95=c['decode']['p95'],joinP99=a['joins']['joinMs']['p99'],joinWallMs=a['joins']['elapsed'],blocks=c['blocks'],acceptedMobs=a.get('animals'),generated=sum(i[3] for i in r),chunkSends=sum(i[4] for i in r),entitiesMax=max(i[5] for i in r),ensureMs=a['metrics'].get('ensureChunk',0),rtt=a['rtt'],jitter=a['jitter'],period=a['period']))
 for key,t in a['metrics'].items():
  calls=a.get('costs',{}).get(key)
  methods.append(dict(run=path.stem,method=key,totalMs=t,calls=calls,perCallUs=1000*t/calls if calls else None,perFrameMs=t/cnt,budget50Pct=2*t/cnt))
 if c['sent']:
  z=c['outcomes'];total=sum(z.values());stale=z.get('stale',0)+z.get('command_boundary_missing',0)+z.get('target_pose_too_old',0)
  action.append(dict(run=path.stem,requests=c['sent'],received=total,openAtEnd=c['sent']-total,hit=z.get('hit',0),immune=z.get('immune',0),miss=z.get('miss',0),far=z.get('out_of_reach',0),missing=z.get('command_boundary_missing',0),old=z.get('target_pose_too_old',0),boundaryOrPosePct=stale*100/max(1,total),p50=c['action']['p50'],p95=c['action']['p95'],p99=c['action']['p99'],detail=json.dumps(z)))
 if v in ('endurance','soak'):
  for t in range(0,math.floor(sec/60)*60,60):
   subset=[a for a in w if t*1000<a['ms']<=(t+60)*1000]
   sel=[x for x in r if t*1000<=x[0]-r[0][0]<(t+60)*1000]
   if sel and subset:slices.append(dict(run=path.stem,minute=t//60+1,TPS=sum(i[2] for i in sel)/60,flushHz=len(sel)/60,step95=q([i[1] for i in sel],.95),rssMiB=max(i['rss'] for i in subset)/2**20,heapLow=min(i['heapUsed'] for i in subset)/2**20,queue=max(i['q'] for i in subset),pending=max(i['pending'] for i in subset),buffer=max(i['high'] for i in subset),gcTotal=subset[-1]['gc'],minOnline=min(i['online'] for i in subset),minAdvanced=min((i['advanced'] for i in subset if 'advanced' in i and i['ms']<a['ms']-1),default=None),minLiving=min((i['living'] for i in subset if 'living' in i),default=None),respawns=subset[-1].get('respawns'),compacted=subset[-1].get('compacted')))
write('network',ws);write('stages',methods);write('attacks',action);write('soak',slices)
rows=[]
for f in sorted(E.glob('bench/*.json')):
 a=load(f)[0];t=[r['total'] for r in a['rows']];c=len(t)
 rows.append(dict(run=f.stem,n=a['n'],steps=c,TPS=c*1000/a['ms'],meanMs=mean(t),p50=q(t,.5),p95=q(t,.95),p99=q(t,.99),above50=sum(x>50 for x in t),KiB=a['down']/1024/c,stateKiB=a['byType'].get('player_state',0)/1024/c,otherEncodeMs=a['encodeMs']/c,fullFlushMs=a['frameMs']/c if 'frameMs' in a else None,cpuMs=a['cpuMs']/c,peakMiB=a['peak'],resolveUs=a['resolveMs']*1000/max(1,a['resolved']),sent=a['sent'],results=json.dumps(a['results'])))
write('direct',rows)
rows=[]
for f in sorted(E.glob('browser/*.json')):
 a=load(f);r=a['rows']
 rows.append(dict(run=f.stem,players=a['n'],width=a['width'],height=a['height'],FPS=a['fps'],createMs=a['createMs'],nodes=a['nodes'],outlines=a['lines'],draws=mean([x[5] for x in r]),triangles=mean([x[6] for x in r]),frameP95=q([x[1] for x in r],.95),apply=mean([x[2] for x in r]),update=mean([x[3] for x in r]),submit=mean([x[4] for x in r]),gpu=a['gpu']))
write('browser',rows)
rows=[]
for f in sorted(E.glob('*.cpuprofile')):
 nodes=load(f)['nodes'];counter=collections.Counter()
 for node in nodes: counter[node['callFrame']['functionName']]+=node.get('hitCount',0)
 for k,c in counter.most_common(60): rows.append(dict(run=f.stem,function=k,hits=c,share=100*c/sum(counter.values())))
write('profiles',rows)
write('codecs',load(E/'codec-isolated.json')['out'])
write('economy',[dict(stage=k,count=len(t),mean=mean(t),p50=q(t,.5),p95=q(t,.95),p99=q(t,.99),maxMs=max(t),outerMs=load(E/'economy.json')['elapsed'][k]) for k,t in load(E/'economy.json')['times'].items()])

write('market',[dict(stage=k,count=len(t),mean=mean(t),p50=q(t,.5),p95=q(t,.95),p99=q(t,.99),maxMs=max(t),outerMs=load(E/'market.json')['elapsed'][k]) for k,t in load(E/'market.json')['times'].items()])
payloads=[]
for path in sorted(E.glob('ws/*.json')):
 a=load(path)
 for key,n in a['client']['types'].items():
  payloads.append(dict(run=path.stem,type=key,bytes=n,KiBps=n*1000/a['ms']/1024,perPlayerKiBps=n*1000/a['ms']/1024/a['n']))
write('payloads',payloads)
