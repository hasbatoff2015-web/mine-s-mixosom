from playwright.sync_api import sync_playwright
import os,json,pathlib,subprocess,threading,functools,http.server,tempfile,sys
e=pathlib.Path(os.environ['E'])/'browser';e.mkdir(exist_ok=True)
d=pathlib.Path(tempfile.mkdtemp())
(d/'textures').symlink_to(pathlib.Path.cwd()/'public/textures',target_is_directory=True)
(d/'index.html').write_text('<body style="margin:0"><script src="bench.js"></script>')
js="""import {build} from 'vite';await build({build:{lib:{entry:'scripts/scale/scene.ts',name:'lab',formats:['iife'],fileName:()=>'bench.js'},emptyOutDir:false,copyPublicDir:false,minify:false,outDir:process.argv[1]}})"""
subprocess.run(['node','--input-type=module','-e',js,str(d)],check=True)
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=d));threading.Thread(target=sv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'])
 for n in [10,100,300]:
  for w,h in [(1280,720),(844,390)]:
   page=br.new_page(viewport={'width':w,'height':h});page.on('pageerror',lambda er:print(str(er)[:200],flush=True))
   page.goto(f'http://127.0.0.1:{sv.server_port}')
   a=page.evaluate(f'lab.scene({n},{w},{h},30)')
   a['chromium']=br.version
   (e/f'{sys.argv[1]}-{w}-{n}.json').write_text(json.dumps(a))
   print(n,w,a['fps'],a['createMs'],a['lines'],flush=True)
   page.close()
 br.close()
sv.shutdown()
