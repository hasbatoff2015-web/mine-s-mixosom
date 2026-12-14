// Replay the same ordered v1 capture, including all owner ACKs and animation transitions.
import { readFileSync, writeFileSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { frameHeader, deltaRow, entryRow, PoseFrameDecoder } from '../../shared/poseFrame';
import { PlayerStreamDecoder, poseColumns, poseDelta } from '../../shared/playerStream';
import type { PlayerSnapshot } from '../../shared/protocol';

const frames: any[] = JSON.parse(readFileSync(process.argv[2]!, 'utf8'));
const v1 = new PlayerStreamDecoder();
const states = frames.map((f) => v1.decode(f)!);
const slots = new Map<string, number>();
for (const f of frames) for (const r of f.rows) if (typeof r[1] === 'object') slots.set(r[1].id, r[0]);
const presentation = poseColumns.indexOf('presentation');
function tuple(f: any, restore = false) {
  const rows = f.rows.map((r: any[]) => {
    if (typeof r[1] !== 'number' || !(r[1] & (1 << presentation))) return r;
    const row = r.slice();
    let i = 2;
    for (let m = r[1] & ((1 << presentation) - 1); m; m &= m - 1) i++;
    const p = row[i];
    if (p) {
      if (restore) {
        const [
          mining,
          heldItemId,
          offhandItemId,
          bowCharge,
          foodUseProgress,
          swordBlocking,
          bedRest,
          swingSeq,
          armor,
          hurtSeq,
          emote,
          emoteSeq,
        ] = p;
        row[i] = {
          mining,
          heldItemId,
          offhandItemId,
          bowCharge,
          foodUseProgress,
          swordBlocking,
          bedRest,
          swingSeq,
          armor,
          hurtSeq,
          emote,
          emoteSeq,
        };
      } else
        row[i] = [
          p.mining,
          p.heldItemId,
          p.offhandItemId,
          p.bowCharge,
          p.foodUseProgress,
          p.swordBlocking,
          p.bedRest,
          p.swingSeq,
          p.armor,
          p.hurtSeq,
          p.emote,
          p.emoteSeq,
        ];
    }
    return row;
  });
  return { ...f, rows };
}
const traces = states.map((s, i) => {
  const previous = new Map(states[i - 1]?.players.map((p) => [p.id, p]));
  const { players, ...h } = s;
  return {
    h,
    own: players[0]!,
    remotes: players.slice(1).map((p) => ({ p, old: previous.get(p.id), slot: slots.get(p.id)! })),
  };
});
const out = [];
for (const mode of ['json', 'tuple', 'binary40', 'binary400'])
  for (const zip of [false, true]) {
    const encode = (i: number) => {
      const t = traces[i]!,
        f = frames[i];
      let b: Buffer;
      if (mode.startsWith('binary')) {
        const reset = mode === 'binary40' ? f.base === null : !i;
        const parts: Uint8Array[] = [];
        for (const { p, old, slot } of t.remotes) {
          if (reset || !old) parts.push(entryRow(slot, p));
          else parts.push(deltaRow(poseDelta(slot, old, p), old));
        }
        parts.unshift(
          frameHeader(
            t.h,
            t.own,
            reset ? null : frames[i - 1].tick,
            [],
            parts.reduce((s, p) => s + p.length, 0),
          ),
        );
        b = Buffer.concat(parts);
      } else b = Buffer.from(JSON.stringify(mode === 'tuple' ? tuple(f) : f));
      return zip ? deflateRawSync(b, { level: 1 }) : b;
    };
    const buffers = frames.map((_, i) => encode(i));
    if (process.argv[4] && mode === 'binary400' && !zip)
      writeFileSync(process.argv[4], JSON.stringify(buffers.map((b) => b.toString('base64'))));
    function read(check: boolean) {
      const stream = new PlayerStreamDecoder(),
        bin = new PoseFrameDecoder();
      for (let i = 0; i < buffers.length; i++) {
        const b = zip ? inflateRawSync(buffers[i]!) : buffers[i]!;
        let x;
        if (mode.startsWith('binary')) x = bin.decode(b);
        else {
          const f = JSON.parse(b.toString());
          x = stream.decode(mode === 'tuple' ? tuple(f, true) : f);
        }
        if (!x) throw Error('invalid frame');
        if (check) deepStrictEqual(JSON.parse(JSON.stringify(x)), JSON.parse(JSON.stringify(states[i])));
      }
    }
    read(true);
    const reps = 4;
    const count = reps * frames.length;
    const measure = (fn: () => void) => {
      const before = process.memoryUsage(),
        cpu = process.cpuUsage(),
        start = performance.now();
      for (let j = 0; j < reps; j++) fn();
      const wallMs = (performance.now() - start) / count,
        u = process.cpuUsage(cpu);
      return {
        wallMs,
        cpuMs: (u.user + u.system) / 1000 / count,
        heapDelta: process.memoryUsage().heapUsed - before.heapUsed,
        rss: process.memoryUsage().rss,
      };
    };
    const encodeCost = measure(() => {
      for (let i = 0; i < frames.length; i++) encode(i);
    });
    const decodeCost = measure(() => read(false));
    out.push({
      mode,
      zip,
      count,
      bytes: buffers.reduce((sum, b) => sum + b.length, 0) / frames.length,
      encodeCost,
      decodeCost,
    });
  }
writeFileSync(process.argv[3]!, JSON.stringify(out, null, 2));
