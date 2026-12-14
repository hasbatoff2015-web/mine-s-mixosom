import os,re,json,csv,subprocess,shutil,hashlib,zipfile,base64
from pathlib import Path
w=Path.cwd();a=Path(os.environ['B']);e=Path(os.environ['E']);r=Path(os.environ['H']);o=a.parent
name='MegaCraft-Architecture'
head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
pr='https://github.com/hasbatoff2015-web/mine-s-mixosom/pull/158'
doc=w/'docs/reports/2026-12-14_multiplayer-architecture.md'
baseurl='https://github.com/hasbatoff2015-web/mine-s-mixosom/blob/'+head+'/docs/'
raw=doc.read_text().replace('../MULTIPLAYER_SCALING.md',baseurl+'MULTIPLAYER_SCALING.md').replace('](2026-12-14_multiplayer-scalability-300.md)',']('+baseurl+'reports/2026-12-14_multiplayer-scalability-300.md)').replace('](architecture-300/','](scale3/figures/').replace('](2026-12-14_multiplayer-scalability-300.md)','](MegaCraft-Scalability-300.md)')+'\n\n## Итоговая ревизия\n\n`'+head+'` · [PR #158]('+pr+')\n'
(o/(name+'.md')).write_text(raw)
pg=subprocess.run(['pandoc','-f','gfm','-t','html5','--wrap=none'],input=raw,text=True,capture_output=True,check=True).stdout
pg=pg.replace('href="MegaCraft-Scalability-300.md"','href="https://github.com/hasbatoff2015-web/mine-s-mixosom/blob/'+head+'/docs/reports/2026-12-14_multiplayer-scalability-300.md"')
pg=re.sub('src="scale3/figures/([a-z]+.svg)"',lambda m:'src="data:image/svg+xml;base64,'+base64.b64encode((a/'figures'/m[1]).read_bytes()).decode()+'"',pg)
assert pg.count('data:image/svg+xml')>=3 and head in pg and pr in pg
pg='''<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MegaCraft Online · стоимость мультиплеера</title><style>
body{margin:auto;max-width:1120px;padding:2rem;color:#193044;background:#fff;font:17px/1.6 system-ui,sans-serif}
h1,h2,h3{line-height:1.2;color:#123657}h1{font-size:clamp(2rem,4vw,3rem)}h2{border-top:2px solid #e3ecf2;padding-top:1.3rem;margin-top:3rem}a{color:#006b69}
img{max-width:100%;height:auto}figure{margin:1rem 0}figcaption{display:none}code{overflow-wrap:anywhere;background:#eef3f8;padding:.1rem .25rem}
table{display:block;overflow:auto;max-width:100%;border-collapse:collapse;font:14px/1.5 system-ui;font-variant-numeric:tabular-nums;margin:1.25rem 0}
th,td{padding:8px;white-space:nowrap;border-bottom:1px solid #e2e8ef}th{background:#193952;color:white}
tbody tr:nth-child(even){background:#f2f6fa}li{margin:.5rem 0}pre{overflow:auto}body>p:first-of-type{color:#5d7180}
@media print{body{padding:0;font-size:10pt}table{font-size:7pt}td,th{padding:2px}figure,tr{break-inside:avoid}h2,h3{break-after:avoid}}
</style><body>'''+pg+'</body></html>'
(o/(name+'.html')).write_text(pg)
(a/'revision.txt').write_text('branch astra/multiplayer-scalability-300\nHEAD '+head+'\nmain 321d1e3abd4f86559354922208630c5ee8d31d0a\nprev aa5e8b8e717fd284cdbd3ebae58ff5d5717bc1a8\n'+pr+'\n')
(a/'commits.txt').write_bytes(subprocess.check_output(['git','log','--format=%H %s','aa5e8b8e..HEAD']))
shutil.copytree(w/'scripts/scale',a/'scripts/scale',dirs_exist_ok=True)
for f in ['direct','paired','high','worlds','run','levels','regress','bench','fourth','ledgerbench','repeat-combat','pgcheck','validate','extended','package.py']:
 shutil.copy2(r/f,a/'tools'/f)
for f in ['trace.json','economy.csv','market.csv']:
 shutil.copy2(Path(os.environ['A'])/f,a/f)
shutil.copytree(Path(os.environ['A'])/'stream/runs/new91',a/'aa/runs/new91',dirs_exist_ok=True)
shutil.copytree(e/'main/runs/new91',a/'main/runs/new91',dirs_exist_ok=True)
shutil.copy2(o/(name+'.html'),a)
for f in ['runs','build-status']:shutil.copy2(r/f,a/(f+'.txt'))
staging=r/'bundle'
staging.mkdir(exist_ok=True)
names=[]
target=o/(name+'-evidence.zip')
with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
 for f in sorted(a.rglob('*')):
  if f.name == 'new-1-ledger.json' or not f.is_file() or '__pycache__' in f.parts or (f.parent.name=='ws' and f.suffix=='.cpuprofile'):continue
  content=f.read_bytes()
  if f.name=='trace.json':
   # Synthetic diagnostics only. Replace fingerprints and connection ids with pseudonyms of the same width.
   content=re.sub(rb'("(?:tokenFp|connectionId|lastInputConn)":")([^"]+)(")',lambda m:m[1]+hashlib.sha256(m[2]).hexdigest().encode()[:len(m[2])]+m[3],content)
  if f.suffix=='.log':
   content=re.sub(rb'(fp=|conn=|prev=)[0-9a-f]{8}',rb'\1[lab]',content)
  if re.search(rb'(?:gh[pousr]_[0-9a-zA-Z]{14,}|-----BEGIN [A-Z ]*PRIVATE KEY|"(?:sessionToken|password|yandexProof)":\s*"[^"]{5,}|postgresql://\w+:[^@]*@|Bearer [a-zA-Z0-9_-]{12,})',content):raise ValueError(f)
  if f.suffix in ('.json','.cpuprofile'):json.loads(content)
  path=str(f.relative_to(a));z.writestr('scale3/'+path,content);names.append(hashlib.sha256(content).hexdigest()+'  '+path+'\n')
 z.writestr('scale3/SHA256SUMS',''.join(names))
with zipfile.ZipFile(target) as z:
 assert not z.testzip()
 for line in z.read('scale3/SHA256SUMS').decode().splitlines():
  digest,key=line.split('  ',1);assert hashlib.sha256(z.read('scale3/'+key)).hexdigest()==digest
 print('verified',len(z.namelist()),'files',target.stat().st_size,hashlib.sha256(target.read_bytes()).hexdigest())
