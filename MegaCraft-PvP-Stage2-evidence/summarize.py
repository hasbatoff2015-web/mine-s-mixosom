"""Run after copying /tmp/{before2,after2} next to this file."""
from pathlib import Path
import collections, csv, json, statistics
base = Path(__file__).parent
rows = []
for group in ['before2','after2']:
    for path in sorted((base / group).glob('*.json')):
        d = json.loads(path.read_text())
        a = d['A']
        outcomes = collections.Counter(r['status'] for r in a)
        reasons = collections.Counter(r.get('reason') for r in a)
        rows.append(dict(
            run=group,case=path.stem,physical=d['summary']['clicks'],
            queued=sum(c['queued'] for c in d['clicks']) if 'clicks' in d else '',
            sent=len(a),received=sum('recv' in r for r in a),ack=sum('ack' in r for r in a),
            control=d['summary']['visible'],hint=d['summary']['hints'],
            ok=sum(r['ok'] for r in a) if group=='after2' else '',
            in_range_los=outcomes['hit']+outcomes['immune'],hit=outcomes['hit'],damage=d['summary']['hp'],
            immune=outcomes['immune'],miss=outcomes['miss'],out_of_reach=outcomes['out_of_reach'],
            stale=outcomes['stale'],rewind=reasons['target_pose_too_old'] if group=='after2' else '',
            boundary=reasons['command_boundary_missing'] if group=='after2' else '',
            shadow_old_only=sum(r['old'] and not r['hint'] for r in a) if group=='after2' else '',
            shadow_new_only=sum(not r['old'] and r['hint'] for r in a) if group=='after2' else '',
            gap_max=round(max(r['originGap'] for r in a),5),age_ticks=d['summary']['age'],
            wait_ms=round(statistics.median(r['send']-r['click'] for r in a),3),
            response_ms=d['summary']['ack'],mean_bytes=round(statistics.mean(r['bytes'] for r in a),1) if group=='after2' else '',
        ))
with (base/'results.csv').open('w') as f:
    writer=csv.DictWriter(f, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
for group in ['before2','after2']:
    rs=[r for r in rows if r['run']==group]
    print(group,len(rs),{k:sum(r[k] for r in rs) for k in rows[0] if all(isinstance(r[k],int) for r in rs)})
