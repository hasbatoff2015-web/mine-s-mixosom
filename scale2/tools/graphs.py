from tables import *
from html import escape
charts=E/'figures';charts.mkdir(exist_ok=True)
def chart(path,title,subtitle,rows,colors,scale=None):
 top=92;h=top+len(rows)*42+25;w=960
 out=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img"><title>{escape(title)}</title><rect width="100%" height="100%" rx="14" fill="#f3f6fa"/><g font-family="DejaVu Sans, sans-serif" fill="#102741"><text x="25" y="36" font-weight="bold" font-size="21">{escape(title)}</text><text x="25" y="64" font-size="15">{escape(subtitle)}</text>']
 hi=scale or max(x[1] for x in rows)
 for i,(name,v,idx) in enumerate(rows):
  y=top+i*42
  out.append(f'<text x="25" y="{y+17}" font-size="15">{escape(name)}</text><rect x="260" y="{y}" width="555" height="22" rx="4" fill="#e1e8f1"/><rect x="260" y="{y}" width="{555*v/hi:.1f}" height="22" rx="4" fill="{colors[idx]}"/><text x="840" y="{y+17}" font-size="16" font-weight="bold">{v:.2f}</text>')
 (charts/(path+'.svg')).write_text(''.join(out)+'</g></svg>')
colors=['#546785','#00796b','#2062a4','#ac4c17']
chart('battle','Объём данных на шаг боя, КиБ','100 бойцов, 100 шагов после разминки. Включены все исходящие сообщения.',[(k,direct[v+'F100']['KiB'],i)for k,v,i in [('main','base2',0),('Ветка до изменений','prev2',2),('Первый гибрид','iter1',2),('Общие кадры','iter2',2),('Компактный кадр','final',1)]],colors)
chart('tps','Повседневный сценарий, TPS','Одно окно на точку, 14 с. Оранжевый цвет отмечает незавершённые повторные входы.',[(str(n)+' игроков',ws['final-daily'+str(n)]['tps'],3 if n>=250 else 1)for n in [25,50,100,150,200,250,300]],colors,20.1)
chart('ack','Задержка подтверждения, P95 в мс','Обратная связь по WebSocket. Включены задержки процесса ботов и локального TCP.',[(str(n)+' игроков',ws['final-daily'+str(n)]['ack'],3 if n>=250 else 2)for n in [25,50,100,150,200,250,300]],colors)
chart('worlds','Три мира, потребление CPU в ядрах','Серверы и боты делят квоту в 2 ядра. Сумма средних по почти совпадающим окнам.',[(str(r['n'])+' × 3, '+k,r[v],i)for r in trio for k,v,i in [('миры','cpu',2),('боты','bot',0),('остаток','spare',1)]],colors,2)
