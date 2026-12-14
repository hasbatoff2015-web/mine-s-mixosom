  const output = [];
  for(const n of [25,50,100]){
    const all = current.slice(0,n);
    const visible = poses.slice(0,n);
    const raw = (i:number) => JSON.stringify(visible.map((row,j)=>i===j?all[i]:row));
    const build = () => {
      const encoded=visible.map(row=>JSON.stringify(row));
      return (i:number) => '['+encoded.map((text,j)=>i===j?JSON.stringify(all[i]):text).join(',')+']';
    };
    const reused=build();
    for(let i=0;i<n;i++)deepStrictEqual(raw(i),reused(i));
    for(let r=0;r<20;r++){
      for (const kind of (r%2?['raw','shared']:['shared','raw'])){
        const cpu=process.cpuUsage(),start=performance.now();
        const render=kind==='raw'?raw:build();
        let size=0;
        for(let i=0;i<n;i++)size+=Buffer.byteLength(render(i));
        const elapsed=performance.now()-start;
        const {user,system}=process.cpuUsage(cpu);
        output.push({n,kind,r,size,elapsed,cpuMs:(user+system)/1000});
      }
    }
  }
  writeFileSync(process.argv[3]!, JSON.stringify(output));
