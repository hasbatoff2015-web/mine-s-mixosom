import os,pathlib,json
P=pathlib.Path
a=P(os.environ['A']);d=P(os.environ['D']);e=P(os.environ['E'])
for label in ['main','stream']:
 root=e/label
 for sub in ['runs/old91','runs/new91','checks','checks51','scripts']:(root/sub).mkdir(exist_ok=True,parents=True)
 for f in (a/'runs/old91').glob('*.json'):(root/'runs/old91'/f.name).write_text(json.dumps({'draws':json.load(open(f))['draws']}))
 for name in ['new91','geometry','authority51','timeline','queue']:
  s=(a/'tools'/(name+'.ts')).read_text().replace('../7bc361fc/', '/tmp/a6/7bc361fc/')
  if name=='new91':
   s=s.replace('data.players[1-i]','data.players.find(s=>s.id!==c.player.id)').replace('data.players[i]','data.players.find(s=>s.id===c.player.id)')
   if label=='stream':
    s="import {PlayerStreamDecoder} from './shared/playerStream'\n"+s
    s=s.replace('const sink={send(m){',"""const decoder=new PlayerStreamDecoder()
  const sink={stateStream:1,sendEncoded(text){
   let msg=decoder.decode(JSON.parse(text));if(!msg)throw Error('baseline')
   this.send(msg)
  },send(m){""")
  (root/'scripts'/(name+'.ts')).write_text(s)
