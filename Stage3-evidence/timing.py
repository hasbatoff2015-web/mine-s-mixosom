import csv,json,sys,tempfile,subprocess
from pathlib import Path
root=Path(__file__).resolve().parent
dirs=dict(baseline=Path(sys.argv[1]).resolve(),final=Path(sys.argv[2]).resolve())
samples=[]
for i,stage in enumerate(['baseline','final','final','baseline']):
 wd=dirs[stage]
 code=(root/(stage+'.ts')).read_text().replace('../Stage3-evidence/',str(root)+'/')
 a=code.index(' writeFileSync(');b=code.index(' await w.stop()',a)
 times=root/('times'+str(i)+'.jsonl')
 code=code[:a]+""" writeFileSync('"""+str(times)+"""',JSON.stringify({name,simMs,framesMs,wire,ticks:sv.length,frames:Math.floor(end*fps/1000),summary})+'\\n',{flag:'a'})
"""+code[b:]
 code=code[:code.index('for(const [name,opts] of cases)')]+"""
for (const name of ['orbit','cps20','rtt150','jitter','burst','tps','both','pauseOrbit','fps144','combo','jitterOrbit','orbit'])await run(...cases.find(c=>c[0]===name))
"""
 with tempfile.NamedTemporaryFile(mode='w',suffix='.ts',dir=wd) as src:
  src.write(code);src.flush()
  with tempfile.TemporaryFile() as logs:
   subprocess.run(['node_modules/.bin/vite-node',src.name],cwd=wd,stdout=logs,stderr=logs,check=True)
 data=[json.loads(line) for line in times.read_text().splitlines()][-12:]
 for d in data:
  assert d.pop('summary')==json.loads((root/stage/(d['name']+'.json')).read_text())['summary']
  samples.append(dict(i=i,version=stage,**d))
with open(root/'timings.csv','w') as f:
 w=csv.DictWriter(f,fieldnames=samples[0].keys());w.writeheader();w.writerows(samples)
for s in dirs:
 ds=[r for r in samples if r['version']==s]
 print(s,[(round(sum(r['simMs'] for r in a)/sum(r['ticks'] for r in a),4),round(sum(r['framesMs'] for r in a)/sum(r['frames'] for r in a),4)) for a in [ds, [r for r in ds if r['name']!='orbit']]])
