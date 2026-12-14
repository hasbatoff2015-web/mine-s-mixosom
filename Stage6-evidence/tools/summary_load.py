import os,csv,json,pathlib,math,statistics as st,collections
P=pathlib.Path(os.environ['E'])/'bench'
def output(name,rows):
 with open(P/(name+'.csv'),'w') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader()
  for row in rows:w.writerow({k:(round(v,5) if type(v)==float else v) for k,v in row.items()})
def series(x):
 return dict(mean=st.mean(x),p50=st.median(x),p95=sorted(x)[math.ceil(len(x)*.95)-1],p99=sorted(x)[math.ceil(len(x)*.99)-1],max=max(x))
rows=[]
for file in list(P.glob('load51*.json'))+list(P.glob('close51*.json'))+list(P.glob('solo51*.json')):
 for d in json.loads(file.read_text()):
  times=[r['total'] for r in d['rows']];n=len(times)
  sts=series([r['tick'] for r in d['rows']]);a=max(1,d['sent'])
  rows.append(dict(n=d['n'],mode='solo' if file.name.startswith('solo') else 'close' if file.name.startswith('close') else d['mode'],ver=d['ver'],ticks=n,**series(times),over50=sum(t>50 for t in times)*100/n,TPS=n*1000/d['ms'],cpuPct=d['cpuMs']*100/d['ms'],cpuMsPerStep=d['cpuMs']/n,RSS=d['peak'],start=d['startRss'],upKiB=d['up']/1024/n,downKiB=d['down']/1024/n,statesKiB=d['byType'].get('player_state',0)/1024/n,encodeMs=d['encodeMs']/n,simulation=sts['mean'],tickP50=sts['p50'],tickP95=sts['p95'],tickP99=sts['p99'],maxQueue=max(r['queue'] for r in d['rows']),maxPending=max(r['pending'] for r in d['rows']),history=d['retained'],sent=d['sent'],answers=sum(d['results'].values()),outstanding=d['afterPending'],dead=d['dead'],ingressUs=1000*sum(r['ingress'] for r in d['rows'])/a if d['sent'] else '',resolveUs=1000*d['resolveMs']/max(1,d['resolved']),resolved=d['resolved'],results=json.dumps(d['results'])))
if rows:output('load',sorted(rows,key=lambda x:(x['n'],x['mode'],-ord(x['ver']))))
cl=[]
for file in P.glob('client51*.json'):
 data=json.loads(file.read_text())
 for n,mode in sorted(set((r['n'],r['mode']) for r in data)):
  g=[r for r in data if r['n']==n and r['mode']==mode]
  cl.append(dict(n=n,mode=mode,**series([v for d in g for v in d['times']]),poseAvg=st.mean(v for d in g for v in d['poses']),maxBuffer=max(d['buffer'] for d in g),maxRSS=max(d['rss'] for d in g)/1048576,cpuMsPer360=st.mean(d['cpuMs'] for d in g)))
output('client',sorted(cl,key=lambda r:(r['n'],r['mode'])))
