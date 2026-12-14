from pathlib import Path
src=Path('/workspace/Stage3-evidence')
root=Path(__file__).parent
txt=lambda n:(src/(n+'.ts')).read_text()
m,b,f=map(txt,['main','baseline','final'])
g=Path('/workspace/PvP-evidence/probe.ts').read_text()
cases=f[f.index('const cases='):];old='const groups='+g.split('const groups=')[1].split('if(process.env.ONLY)')[0]+'const cases=groups.flat()\n'+cases.splitlines()[-1]
m=m[:m.index('const cases=')].replace('const events=[]','const draws={};const events=[]').replace('const send=(d,fn)=>','const send=(d,fn,tag="input")=>').replace('   let lag=(i?', '   const key=i+tag;const draw=rand();(draws[key]??=[]).push(draw);let lag=(i?').replace('(rand()-.5)','(draw-.5)').replace('     })\n    }\n  }}','     },data.type)\n    }\n  }}').replace('     })\n    }\n   }\n   c.render', "     },'attack')\n    }\n   }\n   c.render").replace('JSON.stringify({name,summary','JSON.stringify({draws,name,summary')
m=m.replace("    if(i&&['strafe'",f[f.index("    if(i&&kind==='movingCrouch'"):f.index("    if(i&&['strafe'")]+"    if(i&&['strafe'").replace(" if(kind==='pin')for", " if(kind==='corner'){env.setBlock(21,101,19,BlockId.Stone);env.setBlock(21,100,19,BlockId.Stone)}\n if(kind==='pin')for")
for id,s in [('old41',m),('old91',m),('stage2',b),('final41',f),('final91',f)]:
 s=s.split('const cases=')[0]+(old if '41' in id else cases)
 s=s.replace("writeFileSync('../Stage3-evidence/"+('main' if id.startswith('old') else 'baseline' if id=='stage2' else 'final')+"/'", "writeFileSync(process.env.E+'/runs/"+id+"/'")
 if id.startswith('final'):
  s=s.replace("'../Stage3-evidence/baseline/'","process.env.E+'/runs/old"+id[-2:]+"/'").replace('  const step=advance','  c.queue.consumeVisualSwings()\n  const step=advance').replace('   c.render.pushAfterTick','   c.queue.consumePendingFixedSwings()\n   c.render.pushAfterTick')
 if '41' in id:
  s=s.replace("if(kind==='approach'&&!i){m.forward=age%1200<600?1:-1;m.sprint=true}","if(kind==='approach'){m.forward=age<600?1:0;aim.yaw=i?Math.PI:0}")
  s=s.replace("   c.queue.press('mouse'", "   if(kind==='flick')aim.yaw+=.45\n   c.queue.press('mouse'")
 if id=='stage2':s=s.replace('of cases) if','of cases.slice(0,44)) if')
 (root/(id+'.ts')).write_text(s)
