import os,json,statistics,collections
r=json.load(open(os.environ['E']+'/checks51/queue.json'))
for mode,d in r.items():
 if type(d)!=dict:continue
 for i in [0,1]:
  a=[x for x in d['samples'] if x['i']==i]
  if a:print(mode,i,collections.Counter(x['why'] for x in a),collections.Counter((round(x['xz'],12),round(x['speed'],12)) for x in a).most_common(3))
  else:
   s=[x for x in d['acks'] if x['i']==i]
   print(mode,i,d['depth'][-2+i]['queue'],d['depth'][-2+i]['compacted'],collections.Counter((x['early'],x.get('pending'),x['elapsed']) for x in s),collections.Counter(x['status'] for x in s))
