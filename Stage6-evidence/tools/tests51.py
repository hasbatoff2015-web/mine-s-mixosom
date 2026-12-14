import os,json,re,subprocess,pathlib,collections
P=pathlib.Path
E=P(os.environ['E']);D=P(os.environ['D']);F=P(os.environ['F']);M=P(os.environ['M'])
checks=E/'checks51'
def load(n):return json.loads((D/(n+'.json')).read_text())['testResults']
def name(f):return 'tests/'+f['name'].split('/tests/')[-1]
def failed(n):
 return {name(f):[a['fullName'].strip() for a in f['assertionResults'] if a['status']=='failed'] for f in load(n) if f['status']=='failed'}
def run(root,tag,files,ts=None):
 args=['node_modules/.bin/vitest','run','--maxWorkers=1','--minWorkers=1','--testTimeout=60000','--hookTimeout=60000','--reporter=default','--reporter=json','--outputFile.json='+str(D/(tag+'.json')),*files]
 if ts:args+=['-t','|'.join(re.escape(t) for t in ts)]
 if not (D/(tag+'.json')).exists():
  print('start',tag,flush=True)
  with open(D/(tag+'.log'),'w') as f:r=subprocess.run(args,cwd=root,stdout=f,stderr=f)
 if (D/(tag+'.json')).exists():
  print(tag,len(load(tag)),sum(len(v) for v in failed(tag).values()),flush=True)
 else: print(tag,'ERROR',flush=True)
profile=(checks/'scope.txt').read_text().splitlines()+['tests/'+k+'.test.ts' for k in ['server/bow-pvp-timeline','server/pvp-chat-teleport','remote-player-view','player-main-integration','player-nickname','player-armor-visual','server/release-deploy']]
bad=failed('tests')
if __name__=='__main__':
 run(F,'profile',profile)
 for root,label in [(M,'main'),(F,'latest')]:
  pairs={k:v for k,v in bad.items() if (root/k).exists() and (label=='main' or k not in profile)}
  browser=['tests/mobile-layout-rects.test.ts','tests/online-menu-layout.test.ts']
  ordinary=[k for k in pairs if k not in browser]
  run(root,label,ordinary,[t for k in ordinary for t in pairs[k]])
  for i,t in enumerate([(k,v) for k in browser for v in pairs[k]]):
   run(root,label+'Web'+str(i),[t[0]],[t[1]])
