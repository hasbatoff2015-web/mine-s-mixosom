from tables import *
import cpu
files=sorted(E.glob('*-code.json'))
codec=[]
for f in files:
 a=load(f)[0]; codec.append(dict(run=f.stem,frames=a['count'],bytes=a['bytes'],encodeCpu=a['encodeCost']['cpuMs'],decodeCpu=a['decodeCost']['cpuMs']))
write('codec',codec)
history=[];checks={}
for f in sorted(E.glob('*-ledger.json')):
 if f.stem=='new-1-ledger':continue
 for a in load(f):
  n=a['length']
  assert checks.setdefault(n,a['digests'])==a['digests']
  history.append(dict(run=f.stem,n=n,p50=q(a['q'],.5),p95=q(a['q'],.95),mean=avg(a['q']),bytes=a['bytes']/len(a['q'])))
write('ledger',history)
parallel=[]
for line in (E/'parallel.jsonl').read_text().splitlines():
 a=json.loads(line);b=a['steady']
 parallel.append(dict(workers=a['count'],start=a['coldMs'],wall=b['ms'],cpu=ms(b['cpu']),rss=b['rss']/1048576,pause=b['maxGap'],rate=b['length']*1000/b['ms'],sha=b['digest']))
assert len({r['sha']for r in parallel})==1
write('workers',parallel)
light=[]
for key in ['0','1','v2-0','v2-1']:
 for x,y in zip(load(E/'lights-0.json'),load(E/('lights-'+key+'.json'))):
  assert x['digests']==y['digests']
  light.append(dict(run=key,seed=x['seed'],edits=len(x['digests']),wall=sum(y['times']),p95=q(y['times'],.95)))
write('light',light)
