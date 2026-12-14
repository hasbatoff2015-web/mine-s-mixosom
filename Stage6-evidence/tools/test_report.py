from tests51 import *
import csv
matrix=collections.defaultdict(dict)
summary=[]; original=[]
def save(filename,rows):
 with open(checks/filename,'w') as f:
  w=csv.DictWriter(f,fieldnames=list(dict.fromkeys(k for r in rows for k in r)))
  w.writeheader();w.writerows(rows)
for tag in ['tests','profile','adjacent','main','mainWeb0','mainWeb1','mainWeb2','mobileMainReady','latest','latestWeb0','latestWeb1','latestWeb2','releaseold','releasenew','checksold','checksnew','strict','solo','streamnew','streamold','strictRetry','strictOld']:
 if not (D/(tag+'.json')).exists():continue
 stat=collections.Counter()
 for f in load(tag):
  for a in f['assertionResults']:
   k=(name(f),a['fullName'].strip())
   s=a['status'];stat[s]+=1
   if s not in ['failed','passed']:continue
   notes=''
   if s=='failed':
    reason=a['failureMessages'][0]
    notes=reason.splitlines()[0][:130].replace('Error: STACK_TRACE_ERROR','see run log / timeout')
    pos=re.search(re.escape(name(f))+r':(\d+:\d+)',reason)
    if pos:notes+=' @'+pos[1]
    if tag=='tests':original.append(k)
   matrix[k][tag]=(s,notes)
 summary.append(dict(run=tag,files=len(load(tag)),**stat))
save('vitest.csv',summary)
save('assertions.csv',[dict(file=k[0],test=k[1],**{t:pair[0] for t,pair in v.items()}) for k,v in matrix.items()])
def cat(k,v):
 fn,title=k
 def key(s):return v.get(s,('-',None))[0]
 def statuses(seq):return [key(t) for t in seq if key(t)!='-']
 m=statuses(['main','mainWeb0','mainWeb1','mainWeb2','mobileMainReady','checksold','releaseold','streamold','strictOld'])
 new=statuses(['profile','latest','latestWeb0','latestWeb1','latestWeb2','checksnew','releasenew','strict','solo','streamnew','strictRetry'])
 if 'creeper-fence-plants' in fn:return 'Предсуществующее при скорости 7, перепроверено на 5.1'
 if 'player-main-integration' in fn:return 'Новая регрессия тестового контракта, вынесен pickAim'
 if 'release-deploy' in fn or 'root menu as wide' in title:return 'Ограничение среды, повтор с Git и собранным dist'
 if 'knockback-snapshot-sync' in fn:return 'Ограничение среды на новом тесте, 5 с, V18'
 if 'mob-hurt-flash' in fn:return 'Ограничение среды, повтор проходит без параллельного Chromium'
 if 'pending-melee-lifecycle' in fn:return 'Ограничение среды, лимит времени сценария 30 с'
 if 'online-menu-layout' in fn or 'mobile-layout-rects' in fn:return 'Ограничение среды Chromium, нет доказанной связи с PvP'
 if 'passed' in new or ('passed' in m and 'failed' in m):return 'Нестабильный тест или зависимость от нагрузки'
 if 'failed' in m:
  if any(s in fn for s in ['pets-performance','worldgen-terrain','tick-load-flight','lighting-scheduler','lava-bedrock','fluid-streaming','automine-reset']):return 'Предсуществующее превышение бюджета в этой среде'
  return 'Предсуществующее на main'
 return 'Непроверенная гипотеза, изолировать повторно'
badset=original+[k for k,v in matrix.items() if k not in original and any(s[0]=='failed' for s in v.values())]
rows=[]
for k in badset:
 v=matrix[k]
 rows.append(dict(file=k[0],test=k[1],classification=cat(k,v),**{t:a[0] for t,a in v.items()},details=' / '.join(dict.fromkeys(pair[1] for pair in v.values() if pair[1]))))
save('failures.csv',rows)
print(collections.Counter(r['classification'] for r in rows))
print([(r['file'],r['test'][:48]) for r in rows if r['classification'].startswith('Непровер')][:6])
