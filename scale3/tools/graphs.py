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
colors=['#506581','#00796b','#2062a4','#ac4c17']
chart('cpu','Стоимость активной секунды на сервере','100 клиентов, 12 с с профилем. CPU-мс на подключённого игрока за секунду.',[(name+' · '+label,ws[tag+'-'+mode+'100']['cost'],i)for name,mode in [('Стройка','construction'),('Смесь','daily'),('Исследование','explore'),('Бой','pvp'),('Ферма','farm')] for i,(tag,label) in enumerate([('before','aa5e8b8e'),('after','итог')])],colors)
chart('updates','Смешанная нагрузка · 8 секунд','Частота получения player_state на клиента, Гц. Целевой уровень 20 Гц.',[(str(n)+' · '+label,ws[tag+'-daily'+str(n)]['receiveHz'],i)for n in [25,50,100,150,200,300]for i,(tag,label)in enumerate([('aa','aa5e8b8e'),('final','итог')])],colors,21)
chart('ticks','Время игрового цикла P95','Смешанная нагрузка, мс. В цикл могут входить несколько шагов симуляции.',[(str(n)+' · '+label,ws[tag+'-daily'+str(n)]['p95'],i) for n in [25,50,100]for i,(tag,label)in enumerate([('origin','main'),('final','итог'),('aa','aa5e8b8e')])],colors)
chart('worlds','Три мира · один лимит CPU','TPS за параллельное окно. Число слева — игроки на один мир.',[(str(r['n'])+' · '+name,r[name],i)for r in trio for i,name in enumerate(['anarchy','survival','peaceful'])],colors,21)
