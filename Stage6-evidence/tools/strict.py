from tests51 import *
targets=(checks/'scope.txt').read_text().splitlines()+['tests/mob-hurt-flash.test.ts','tests/player-main-integration.test.ts']
for wd,tag,files in [(F,'strict',targets)]:
 args=['npm','test','--','--minWorkers=1','--maxWorkers=1','--reporter=default','--reporter=json','--outputFile.json='+str(D/(tag+'.json')),*files]
 with open(D/(tag+'.log'),'w') as f:subprocess.run(args,cwd=wd,stdout=f,stderr=f)
