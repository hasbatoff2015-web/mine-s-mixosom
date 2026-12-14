from pathlib import Path
p=Path('scripts/scale/lab.ts')
s="import {Session} from 'node:inspector/promises';\n"+p.read_text()
s=s.replace("    const startUtc = Date.now();","""    const sampler=new Session();sampler.connect();await sampler.post('Profiler.enable');await sampler.post('Profiler.setSamplingInterval',{interval:1500});await sampler.post('Profiler.start');
    const startUtc = Date.now();""").replace("    const ticks = rows.reduce", """    const trace=await sampler.post('Profiler.stop');sampler.disconnect();
    writeFileSync(file+'.cpuprofile',JSON.stringify(trace.profile));
    const ticks = rows.reduce""")
s=s.replace("from '../../","from '../")
Path('.local/cpu-lab.ts').write_text(s)
