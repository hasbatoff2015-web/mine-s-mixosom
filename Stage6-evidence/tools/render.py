import os,subprocess,re,pathlib,base64,html
from pathlib import Path
e=Path(os.environ['E']); base=e.parent/'MegaCraft-PvP-Stage6'
styles="""*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:22px}body{margin:0;color:#122842;background:#f2f5fa;font:17px/1.62 system-ui,Arial,sans-serif}main{max-width:1260px;background:white;padding:36px 5%;margin:auto}header{background:#102844;color:white;padding:40px max(5%,(100vw - 1140px)/2)}header b{font:600 14px monospace;letter-spacing:1.6px;color:#72e4ce}header h1{font-size:clamp(28px,4vw,47px);line-height:1.17;margin:12px 0}header span{display:inline-block;padding:6px 12px;border-radius:6px;font-size:15px;margin:12px 6px 0 0;background:#ffe6ab;color:#623705;font-weight:bold}header span+span{background:#fed6d2;color:#8a2016}h2{font-size:28px;line-height:1.24;letter-spacing:-.4px;border-top:3px solid #166858;margin-top:2em;padding-top:20px;clear:both}h3{font-size:21px;color:#174e59}a{color:#075b88;text-decoration-thickness:1px}p,li{max-width:98ch;overflow-wrap:anywhere}li{margin:.48em 0}strong{color:#0e4159}p.issue{padding:15px 20px;background:#eff6fa;border-left:4px solid #396f98}p.urgent{border-left-color:#c25e28;background:#fff5e3}code{background:#edf1f8;padding:.06em .23em;color:#3b4e6b;font-size:.92em;white-space:normal}nav{background:#eff6fa;border-radius:10px;padding:14px 26px;margin:18px 0;font-size:15px}nav ul{margin:6px 0;list-style:none;padding-left:0;columns:2;column-gap:28px}nav li{break-inside:avoid}nav ul ul{display:none}.grid{overflow:auto;max-height:80vh;border:1px solid #d4dfeb;margin:18px 0;border-radius:8px}table{width:100%;border-collapse:separate;border-spacing:0;font-size:14px;line-height:1.45;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:9px 11px;vertical-align:top}th{position:sticky;top:0;background:#143650;color:white}td{border-bottom:1px solid #e0e7f2}tr:nth-child(even){background:#f2f6fa}tr:hover{background:#e2f5ee}td:first-child{font-weight:600}td[style*="right"]{white-space:nowrap}figure{margin:auto}img{max-width:100%;height:auto}figcaption{color:#485e73;font-size:14px}details{margin:1em 0;padding:16px;background:#f3f6fb;border:1px solid #d1e1ea;border-radius:7px}summary{font-weight:650;cursor:pointer}.bars{margin:24px 0;background:#f6f9fc;padding:20px;border-radius:8px}.bars div{display:flex;gap:12px;align-items:center;font-size:14px;margin:7px 0}.bars label{width:42px;font-weight:bold}.bars section{flex:1;background:#d6e0e9;border-radius:4px;overflow:hidden}.bars i{display:block;background:#177d73;height:16px}.bars small{font-size:14px;color:#536579}@media(max-width:700px){body{font-size:16px}nav ul{columns:1}main{padding:20px 4%}}@media print{body{background:white;font-size:10pt}main{padding:0}header{padding:12pt;background:white;color:black}.grid{overflow:visible;max-height:none}th{position:static;color:black;background:#eee}td,th{padding:3px;font-size:7pt}tr,figure,h2{break-inside:avoid}h2{break-after:avoid}nav,details{display:none}}"""
def png(path):return 'data:image/png;base64,'+base64.b64encode((e/path).read_bytes()).decode()
def convert(s):
 body=subprocess.run(['pandoc','-f','gfm','-t','html5','--wrap=none'],input=s,text=True,capture_output=True,check=True).stdout
 return body.replace('<table>','<div class="grid"><table>').replace('</table>','</table></div>')
def page(s,report):
 title,s=s.split('\n',1);title=html.escape(title[2:])
 body=convert(s)
 toc='<nav><strong>Содержание</strong><ul>'+''.join('<li><a href="#'+a+'">'+b+'</a></li>' for a,b in re.findall(r'<h2 id="([^"]+)">(.*?)</h2>',body))+'</ul></nav>'
 badges='<span>Merge · CONDITIONAL GO</span><span>Публичный релиз · NO-GO</span>' if report else ''
 if report:
  body=body.replace('src="visual51/078.png"','src="'+png('visual51/078.png')+'"')
  body=re.sub(r'<p><strong>(V\d+ · P(\d))',lambda m:'<p class="issue'+(' urgent' if m[2]=='1' else '')+'"><strong>'+m[1],body)
  bars='<div class="bars"><strong>Сколько из последних 128 атак ждали 3–4 тика</strong>'
  for title2,n in zip(['1A','1B','2A','2B','3A','3B'],[0,110,0,72,37,126]):
   bars+='<div><label>'+title2+'</label><section><i style="width:'+str(n/128*100)+'%"></i></section>'+str(n)+' / 128</div>'
  bars+='<small>Включены и атаки без цели. В 1B два ответа и в 2B один ответ без pendingTicks. Тики не равны мс по настенным часам.</small></div>'
  body=body.replace('<p><strong>Окна показывают',bars+'<p><strong>Окна показывают')
  body=body.replace('href="checklist.md"','href="#pair"').replace('<p>Отдельный практический план', '<details id="pair"><summary>Показать план парной дуэли</summary>'+convert((e/'checklist.md').read_text().split('\n',1)[1])+'</details><p>Отдельный практический план')
  frames='<details><summary>Ещё четыре кадра в одинаковые моменты</summary>'+''.join('<img src="'+png('visual51/'+k+'.png')+'" alt="Кадр '+k+'">' for k in ['035','149','191','247'])+'</details>'
  body=body.replace('<p class="issue"><strong>V10',frames+'<p class="issue"><strong>V10')
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><style>'+styles+'</style><header><b>MEGACRAFT ONLINE  /  PVP  /  7a688a87</b><h1>'+title+'</h1>'+badges+'</header><main>'+toc+body+'</main></html>'
result=(e/'report.md').read_text().replace('{{LOAD}}',(e/'load.md').read_text()).replace('{{TESTS}}',(e/'test.md').read_text())
(e/'audit.md').write_text(result)
for name,source in [('',result),('-checklist',(e/'checklist.md').read_text())]:
 p=Path(str(base)+name)
 p.with_suffix('.md').write_text(source.replace('](visual51/','](Stage6-evidence/visual51/').replace('](checklist.md)','](MegaCraft-PvP-Stage6-checklist.md)'))
 doc=page(source,name=='');p.with_suffix('.html').write_text(doc)
 print(name,len(doc),doc.count('<h2'),doc.count('<li><a'),doc.count('data:image/'),doc.count('class="bars"'))
