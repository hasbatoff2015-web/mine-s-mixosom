from playwright.sync_api import sync_playwright
import os,json,pathlib,subprocess,threading,functools,http.server,tempfile
e=pathlib.Path(os.environ['E']);d=pathlib.Path(tempfile.mkdtemp())
(d/'textures').symlink_to(pathlib.Path(os.environ['F'])/'public/textures',target_is_directory=True)
for label in ['M','F']:
 wd=pathlib.Path(os.environ[label])
 (wd/'visual.ts').write_text((e/'tools/visual51.ts').read_text())
 js="""import {build} from 'vite';await build({build:{lib:{entry:'visual.ts',name:'playerSample',formats:['iife'],fileName:()=>process.argv[2]+'.js'},emptyOutDir:false,copyPublicDir:false,minify:false,outDir:process.argv[1]}})"""
 subprocess.run(['node','--input-type=module','-e',js,str(d),label],cwd=wd,check=True)
 (d/(label+'.html')).write_text('<body style="margin:0"><script src="'+label+'.js"></script>')
(d/'index.html').write_text('<meta charset=utf-8><style>body{color:#152f4b;background:#fff;margin:18px;font:18px Arial}main{display:flex;gap:12px}iframe{display:block;border:0;width:520px;height:398px}h3{margin:8px 0;font-size:16px}div{font-weight:bold;font-size:21px;padding-bottom:8px}</style><div id="title"></div><main><section><h3>Этап 5 · 7bc361fc</h3><iframe src=M.html></iframe></section><section><h3>Этап 5.1 · 7a688a87</h3><iframe src=F.html></iframe></section></main>')
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=d));threading.Thread(target=sv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'])
 page=br.new_page(viewport={'width':1088,'height':504});page.on('pageerror',lambda er:print(str(er)[:200],flush=True))
 page.goto('http://127.0.0.1:'+str(sv.server_port),timeout=120000)
 for f in page.frames[1:]:
  f.wait_for_function('window.ready && window.ready()',timeout=30000)
  (e/'bench'/('motion51-'+f.url.split('/')[-1][0]+'.json')).write_text(json.dumps(f.evaluate('window.numbers'),indent=1))
 for n in [19,35,51,78,95,115,120,128,149,175,185,191,197,205,216,231,247,258,270,285]:
  name=['Вперёд','Стрейф','Назад','20 CPS','Импульс и остановка'][n//60]
  page.locator('#title').evaluate('(el,t)=>el.textContent=t',name+'  ·  кадр '+str(n)+'  /  60 Гц')
  for f in page.frames[1:]:f.evaluate('n=>window.draw(n)',n)
  page.screenshot(path=str(e/'visual51'/('%03d.png'%n)))
 for f in page.frames[1:]:
  vals=f.evaluate("""async()=>{let t=[];for(let i=286;i<350;i++){let x=await new Promise(requestAnimationFrame);draw(i);t.push(x)}return t}""")
  (e/'bench'/('raf51-'+f.url.split('/')[-1][0]+'.json')).write_text(json.dumps(vals))
 br.close()
sv.shutdown()
