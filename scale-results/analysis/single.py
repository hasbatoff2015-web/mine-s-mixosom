import os,csv,pathlib,json,re,subprocess
d=pathlib.Path(os.environ['D']);e=pathlib.Path(os.environ['E'])
rows=[t for t in csv.DictReader(open(e/'tests.csv')) if t['full']=='failed' and t['control']!='failed' and not any(k in t['file'] for k in ('player-nickname','farming-v2-two-client','server/player-appearance'))]
pat='|'.join(re.escape(r['test']).replace(r'\ ',' ') for r in rows)
args=['node_modules/.bin/vitest','run','--maxWorkers=1','--minWorkers=1','--reporter=default','--reporter=json','--outputFile.json='+str(d/'single.json'),'-t',pat]+sorted(set(r['file'] for r in rows))
res=subprocess.run(args,stdout=open(d/'single.log','w'),stderr=subprocess.STDOUT)
print(res.returncode)
