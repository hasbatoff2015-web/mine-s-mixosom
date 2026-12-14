from pathlib import Path
import os,json,csv,re
b=Path(os.environ['B']);h=Path(os.environ['H'])
rows=[]
for line in (h/'runs').read_text().splitlines():
 if not re.match(r'^(?:aa|light|before|origin|new|final|long|after|trio\w+|radius4|retry)-[^ ]+ [0-9]+$',line):continue
 key,code=line.split()
 if not (h/key).is_file():continue
 s=(h/key).read_text(errors='replace')
 exists=(b/'ws'/f'{key}.json').is_file()
 rows.append(dict(run=key,code=code,welcome_log=s.count('player joined:'),closed_log=s.count('client disconnected'),file=exists,timeout=code=='124'))
with (b/'completion.csv').open('w')as f:
 w=csv.DictWriter(f,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
