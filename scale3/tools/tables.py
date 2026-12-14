from pathlib import Path
import math,csv,json,statistics,collections
E=Path(__file__).resolve().parents[1]
def write(name,rows):
 if not rows:return
 with open(E/(name+'.csv'),'w') as f:
  w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader()
  for row in rows:w.writerow({k:round(v,5) if isinstance(v,float) else v for k,v in row.items()})
def load(f): return json.loads(f.read_text())
def q(a,p):return sorted(a)[max(0,math.ceil(p*len(a))-1)] if a else 0
def ratio(a,b):return a/b if b else 0
def ms(cpu):return sum(cpu.values())/1000
avg=statistics.mean
direct={}
for f in sorted(E.glob('bench/*.json')):
 a=load(f)[0];r=[x['total'] for x in a['rows']];N=len(r)
 direct[f.stem]=dict(run=f.stem,n=a['n'],steps=N,tps=N*1000/a['ms'],mean=avg(r),p95=q(r,.95),p99=q(r,.99),cpu=a['cpuMs']/N,network=a.get('frameMs',0)/N,KiB=a['down']/1024/N,Mbps20=a['down']*20*8/N/1e6,Mbps=a['down']*.008/a['ms'],hit=a['results'].get('hit'),immune=a['results'].get('immune'),attack=a['sent'],dead=a['dead'],rss=a['peak'],pending=a['afterPending'])
write('combat',list(direct.values()))
net=[];cost=[];ws={};data={}
for f in sorted(E.glob('ws/*.json')):
 a=data[f.stem]=load(f);c=a['client'];n=a['n'];t=a['ms'];u=c['clientMs'];s=a['calls'];frames=len(a['rows']);pack=c['packets'];m=a['metrics']
 usage=ms(a['cpu']);cpu=usage/t;client=ms(c['cpu'])/u;tr=a['trend'];rss=max(x['rss'] for x in tr)/1048576
 for typ,size in sorted(c['types'].items(),key=lambda x:-x[1]):
  net.append(dict(run=f.stem,kind=typ,recvBytes=size,recvPackets=pack[typ],meanBytes=size/pack[typ],recvMbps=size*.008/u))
 for k,v in sorted(m.items(),key=lambda x:-x[1]):
  cost.append(dict(run=f.stem,method=k,count=a['costs'][k],totalWallMs=v,meanMs=v/a['costs'][k],msPerSimStep=v/a['ticks']))
 ws[f.stem]=dict(run=f.stem,n=n,t=t/1000,u=u/1000,tps=a['tps'],fps=frames*1000/t,mean=a['step']['mean'],p95=a['step']['p95'],p99=a['step']['p99'],eld=a['eld'][1],drops=a['dropped'],ack=c['ack']['p95'],ack99=c['ack']['p99'],action=c['action']['p95'],join=a['joins']['joinMs']['p95'],online=tr[-1]['online'],active=c['active'],recent=c['recentAck'],inputs=c['inputs']*1000/u/n,acks=c['ack']['count']*1000/u/n,invalid=c['invalid'],closed=c['closed'],rejoins=c['rejoins'],held=c['held'],negotiated=c['negotiated'],queue=max(x['q'] for x in tr),backlog=max(x['high'] for x in tr),pending=max(x['pending'] for x in tr),compacted=tr[-1]['compacted'],cpu=cpu,bot=client,cost=cpu*1000/n,perActive=ratio(cpu*1000,c['active']),cpuStep=usage/a['ticks']/n,cpuPacketUs=1000*usage/(s['packets']+c['upPackets']),flushUs=1000*m.get('flushTickNetwork',0)/s['packets'],rss=rss,player=rss/n,botRss=c['rss']/1048576,heap=max(x['heapUsed'] for x in tr)/1048576,gc=a['gc']['p95'],gcTime=a['gc']['count']*a['gc']['mean']*100/t,down=s['bytes']*.008/t,up=c['up']*.008/u,downK=s['bytes']*1000/1024/t/n,upK=c['up']*1000/1024/u/n,pkD=c['peakDown']/1024,pkU=c['peakUp']/1024,serverPackets=s['packets']*1000/t,botPackets=c['upPackets']*1000/u,avgSize=s['bytes']/s['packets'],receiveHz=c['states']*1000/u/n,decode=c['decode']['p95'],pose=ratio(c['types'].get('player_state',0),c['poses']),entity=ratio(c['types'].get('entity_snapshot',0),c['entities']),entities=c['entities'],g=sum(x[3] for x in a['rows']),col=tr[-1]['columns'],shots=c['sent'],hits=c['outcomes'].get('hit',0),build=c['blocks'],**a['activity'],respawn=tr[-1]['respawns'],save=max(a['saveMs'],default=0),blocks=c.get('blockRows',0))
write('worlds',list(ws.values()));write('network',net);write('stages',cost)
trio=[]
for n in [10,25,50,100,150,200,300]:
 keys=['trio'+mode+'-daily'+str(n) for mode in ['anarchy','survival','peaceful']]
 if not all(k in ws for k in keys):continue
 overlap=min(data[k]['startUtc']+data[k]['ms'] for k in keys)-max(data[k]['startUtc'] for k in keys)
 r=[ws[k] for k in keys]
 agg=lambda name:sum(a[name] for a in r)
 trio.append(dict(n=n,overlap=overlap/1000,anarchy=r[0]['tps'],survival=r[1]['tps'],peaceful=r[2]['tps'],ack=max(a['ack'] for a in r),active=agg('active'),recent=agg('recent'),input=min(a['inputs'] for a in r),cpu=agg('cpu'),bot=agg('bot'),spare=2-agg('cpu')-agg('bot'),rss=agg('rss'),down=agg('down'),up=agg('up'),errors=agg('invalid')))
write('trio',trio)
