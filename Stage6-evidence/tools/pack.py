import os,pathlib,zipfile,hashlib,json,re,csv
P=pathlib.Path
e=P(os.environ['E']); base=e.parent/'MegaCraft-PvP-Stage6'
for f in (e/'review').rglob('*'):
 if f.is_file(): assert (P(os.environ['F'])/f.relative_to(e/'review')).read_bytes()==f.read_bytes()
for suffix in ['.md','.html','-checklist.md','-checklist.html']:
 s=P(str(base)+suffix).read_text()
 assert '{{' not in s and 'Сводка проверяется' not in s
 if suffix=='.html':assert len(re.findall('<img ',s))==5 and len(re.findall('<table>',s))>=9 and "NO-GO" in s and 'src="http' not in s
assert len(list(csv.DictReader(open(e/'live/attacks.csv'))))==768
assert len(list(csv.DictReader(open(e/'live/reconciles.csv'))))==384
assert all(all(x[k]=='True' for k in ['draws','clicks','sameCommand']) for x in csv.DictReader(open(e/'validation.csv')))
assert len(list(csv.DictReader(open(e/'bench/load.csv'))))==54
files=[f for f in sorted(e.rglob('*')) if f.is_file() and '__pycache__' not in f.parts and f.name!='SHA256SUMS']
for f in files:
 if f.suffix=='.json':json.loads(f.read_text())
 if f.suffix=='.jsonl':
  for row in f.read_text().splitlines():json.loads(row)
 if f.suffix in ['.log','.csv','.json','.jsonl']:assert not re.search(rb'"sessionToken"\s*:\s*"|Authorization: Bearer\s+|postgresql://[^ ]+:[^ ]+@',f.read_bytes()),str(f)
(e/'SHA256SUMS').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+str(f.relative_to(e))+'\n' for f in files))
archive=P(str(base)+'-evidence.zip')
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for f in files+[e/'SHA256SUMS']:z.write(f,str(f.relative_to(e.parent)))
with zipfile.ZipFile(archive) as z:assert z.testzip() is None
print(len(files)+1,archive.stat().st_size,hashlib.sha256(archive.read_bytes()).hexdigest())
