import { PoseFrameDecoder } from '../../shared/poseFrame';
import { PlayerStreamDecoder } from '../../shared/playerStream';

// Run in a browser after frames.ts exports uncompressed buffers. Keep base64
// transport out of the timings; WebSocket delivers an ArrayBuffer directly.
export function compare(json: string[], b64: string[]) {
  const bytes = b64.map((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  function run(binary: boolean) {
    const decoder = new PoseFrameDecoder(),
      patch = new PlayerStreamDecoder();
    let checksum = 0,
      count = 0;
    const samples: number[] = [];
    for (let i = 0; i < json.length; i++) {
      const start = performance.now();
      const decoded = binary ? decoder.decode(bytes[i]!) : patch.decode(JSON.parse(json[i]!));
      samples.push(performance.now() - start);
      if (!decoded) throw Error('missing baseline');
      for (const p of decoded.players) {
        count++;
        checksum += p.x + p.y + p.z + p.yaw + p.pitch + p.health;
      }
    }
    return { checksum, count, samples };
  }
  const a = run(false),
    b = run(true);
  if (a.checksum !== b.checksum || a.count !== b.count) throw Error('decode mismatch');
  const compact: number[] = [],
    legacy: number[] = [];
  for (let i = 0; i < 8; i++) {
    for (const binary of [!!(i % 2), !(i % 2)]) {
      (binary ? compact : legacy).push(...run(binary).samples);
    }
  }
  return { legacy, compact, poses: a.count, checksum: a.checksum };
}
