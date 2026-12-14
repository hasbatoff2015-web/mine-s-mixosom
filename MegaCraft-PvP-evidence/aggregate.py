from pathlib import Path
import csv,json
out=Path(__file__).resolve().parent
def quant(x,p):
 x=sorted(v for v in x if v!=None)
 return round(x[int((len(x)-1)*p)],4)if x else ''
runs=[]
for file in sorted((out/'runs').glob('*.json')):
  name=file.stem
  d=json.loads(file.read_text())
  a=d['A'];frames=d['F'];cs=d['C'];s=d['sv']
  stat=d['summary'];assert stat['clicks']==stat['sent']==stat['recv']==len([x for x in a if x.get('status')])
  statuses=stat.pop('results');modes=stat.pop('frame')
  stat.update({k:statuses.get(k,0) for k in 'hit miss immune blocked occluded out_of_reach stale pending_timeout command_overload'.split()})
  stat.update({k:modes.get(k,0) for k in 'hold interpolate extrapolate capped'.split()})
  assert sum(statuses.values())==len(a)
  stat['geometry']=stat['hit']+stat['immune']+stat['blocked']
  stat['ack95']=quant([x['ack']-x['click'] for x in a],.95)
  stat['hitAck50']=quant([x['ack']-x['click'] for x in a if x['status']=='hit'],.5)
  stat['hitAck95']=quant([x['ack']-x['click'] for x in a if x['status']=='hit'],.95)
  stat['ackMax']=quant([x['ack']-x['click'] for x in a],1)
  stat['pendingMax']=quant([x.get('pending')for x in a],1)
  stat['commands']=len(set((x['i'],x['cmd'])for x in a))
  stat['queueMax']=max(x['queue']for x in s)
  stat['bothPicks']=sum(x['screen']and x['hint']for x in a)
  stat['origin50']=quant([x['originGap'] for x in a],.5)
  stat['stepMax']=quant([x['step']for x in frames],1)
  stat['stepGT025']=sum(x['step']>.25 for x in frames)
  stat['held']=sum(x['step']<1e-8 for x in frames)
  stat['delayMax']=max(x['delay']for x in frames)
  stat['diff95']=quant([x['diff']for x in frames],.95)
  stat['diffMissing']=sum(x['diff']==None for x in frames)
  stat['frames']=len(frames)
  for i in [0,1]:
   cc=[x for x in cs if x['i']==i and x['t']>=1000]
   stat[f'compared{i}']=len(cc)
   stat[f'corrected{i}']=sum(x['kind']=='corrected'for x in cc)
   stat[f'nonzero{i}']=sum(x['shift']>1e-5 for x in cc)
   stat[f'noHistory{i}']=sum(x['why']=='no-history'for x in cc)
   stat[f'snapped{i}']=sum(x['kind']=='snapped'for x in cc)
   stat[f'errMax{i}']=quant([x['err']for x in cc],1)
  runs.append(stat)
with open(out/'summary.csv','w') as f:
 w=csv.DictWriter(f,fieldnames=runs[0].keys());w.writeheader();w.writerows(runs)
print(len(runs),{k:sum(x[k] for x in runs)for k in 'clicks hit hp miss immune stale geometry hints snapped0 snapped1'.split()})
