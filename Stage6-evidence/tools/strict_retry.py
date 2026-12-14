from tests51 import *
targets=failed('strict')
files=list(targets)
for f in list(files):
 if f.endswith('pending-melee-lifecycle.test.ts'):files.remove(f)
args=['node_modules/.bin/vitest','run','--minWorkers=1','--maxWorkers=1','--reporter=default','--reporter=json','--outputFile.json='+str(D/'strictRetry.json'),*files,'-t','|'.join(re.escape(t) for k in files for t in targets[k])]
with open(D/'strictRetry.log','w') as f:subprocess.run(args,cwd=F,stdout=f,stderr=f)
common=[k for k in files if (M/k).exists()]
args2=['node_modules/.bin/vitest','run','--minWorkers=1','--maxWorkers=1','--reporter=default','--reporter=json','--outputFile.json='+str(D/'strictOld.json'),*common,'-t','|'.join(re.escape(t) for k in common for t in targets[k])]
with open(D/'strictOld.log','w') as f:subprocess.run(args2,cwd=M,stdout=f,stderr=f)
