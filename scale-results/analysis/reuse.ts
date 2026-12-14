// Cost per recipient on real, moving snapshots. Binary and quantized variants
// are offline probes only. Never hand these formats to a live client.
import { serialize, deserialize } from 'node:v8';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { deepStrictEqual } from 'node:assert';
import { WorldInstance } from '../../server/WorldInstance';
import { loadServerConfig } from '../../server/config';
import { publicPose } from '../../server/playerReplication';
import { poseColumns, poseDelta } from '../../shared/playerStream';

const dir = mkdtempSync(join(tmpdir(), 'mc-codec-'));
const w = new WorldInstance({
  ...loadServerConfig({ HOST: '127.0.0.1', CHUNK_VIEW_RADIUS: '1' }, process.cwd()),
  port: 0,
  dataDir: dir,
});
const out: any[] = [];
await w.initialize();
try {
  const people = Array.from({ length: 100 }, (_, i) => {
    const joined = w.join({ name: 'Lab' + i, sink: { send() {} } });
    if ('error' in joined) throw Error(joined.error);
    const player = joined.player;
    player.controller.teleport([10 + (i % 10), 100, 10 + Math.floor(i / 10)]);
    return player;
  });
  const clean = (data: unknown) => JSON.parse(JSON.stringify(data));
  function step(seq: number) {
    for (const [i, p] of people.entries())
      w.applyInput(p, {
        type: 'input',
        clientTick: seq,
        seq,
        selectedSlot: 0,
        forward: 1,
        right: 0,
        yaw: i + seq / 37,
        pitch: 0.01 * seq,
        jump: false,
        sprint: false,
        descend: false,
        sneak: false,
        flySprint: false,
        movementEpoch: p.movementEpoch,
      });
    w.tick();
    return people.map((p) => p.snapshot());
  }
  for (let i = 1; i <= 8; i++) step(i);
  const old = step(9).map(publicPose),
    current = step(10);
  const poses = current.map(publicPose);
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
  const patches = clean(poses.map((p, i) => poseDelta(i, old[i]!, p)));
  const compact = clean(poses.map((p) => poseColumns.map((k) => p[k])));
  let maxCoord = 0,
    maxAngle = 0;
  const quantized = compact.map((row: any[]) =>
    row.map((v, k) => {
      if (k > 4) return v;
      const scale = k < 3 ? 4096 : 8192,
        code = Math.round(v * scale),
        err = Math.abs(v - code / scale);
      if (k < 3) maxCoord = Math.max(maxCoord, err);
      else maxAngle = Math.max(maxAngle, err);
      return code;
    }),
  );
  function measure(name: string, data: any, enc: (d: any) => Buffer, dec: (b: Buffer) => any) {
    const value = clean(data),
      b = enc(value);
    deepStrictEqual(dec(b), value);
    const reps = 150;
    const cpu = process.cpuUsage(),
      mem = process.memoryUsage();
    const t = performance.now();
    for (let i = 0; i < reps; i++) enc(value);
    const middle = performance.now();
    for (let i = 0; i < reps; i++) dec(b);
    const end = performance.now();
    out.push({
      name,
      bytes: b.byteLength,
      reps,
      encodeMs: (middle - t) / reps,
      decodeMs: (end - middle) / reps,
      cpu: process.cpuUsage(cpu),
      heapChange: process.memoryUsage().heapUsed - mem.heapUsed,
      rss: process.memoryUsage().rss,
    });
  }
  const json = (v: any) => Buffer.from(JSON.stringify(v));
  const parse = (v: Buffer) => JSON.parse(v.toString());
  const zip = (v: any) => deflateRawSync(json(v));
  const unzip = (v: Buffer) => parse(inflateRawSync(v));
  for (const [name, rows] of Object.entries({
    original: current,
    public: poses,
    compact,
    quantized,
    delta: patches,
  })) {
    measure(name, rows, json, parse);
    measure(name + '-deflate', rows, zip, unzip);
    measure(name + '-v8', rows, serialize, deserialize);
  }
  writeFileSync(process.argv[2]!, JSON.stringify({ maxCoord, maxAngle, out }, null, 2));
} finally {
  await w.stop();
  rmSync(dir, { recursive: true, force: true });
}
