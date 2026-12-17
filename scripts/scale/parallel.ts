// Bundle as a standalone ESM file. No sockets or world persistence here.
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { setImmediate } from 'node:timers/promises';
import { Chunk } from '../../src/world/Chunk';
import { TerrainGenerator } from '../../src/world/Generator';

const terrain = new TerrainGenerator('one-world-v2');
function generate(id: number) {
  const c = new Chunk((id % 20 - 10) * 3, (Math.floor(id / 20) - 5) * 7);
  terrain.generate(c);
  return { id, blocks: c.blocks, heights: c.surfaceHeights, biomes: c.biomeCodes, top: c.occupancyTop };
}

if (!isMainThread) {
  parentPort!.on('message', (id: number) => {
    const row = generate(id);
    parentPort!.postMessage(row, [row.blocks.buffer, row.heights.buffer, row.biomes.buffer]);
  });
} else {
  const count = Number(process.argv[2] ?? 2);
  if (![0, 1, 2, 4].includes(count)) throw Error('Expected 0, 1, 2 or 4 workers');
  const start = performance.now();
  const pool = Array.from({ length: count }, () => new Worker(new URL(import.meta.url)));
  async function measure(length: number, offset: number) {
    const hashes: string[] = [];
    let cursor = 0;
    const cpu = process.cpuUsage();
    const t = performance.now();
    let last = t;
    let maxGap = 0;
    function pulse() {
      const now = performance.now();
      maxGap = Math.max(maxGap, now - last);
      last = now;
    }
    const timer = setInterval(pulse, 5);
    function consume(row: ReturnType<typeof generate>) {
      hashes[row.id - offset] = createHash('sha256').update(row.blocks).update(row.heights)
        .update(row.biomes).update(String(row.top)).digest('hex');
    }
    if (!count) {
      for (; cursor < length; cursor++) {
        consume(generate(cursor + offset));
        await setImmediate();
      }
    } else {
      // One outstanding chunk per worker. Main owns ordering and validation.
      await Promise.all(pool.map(worker => new Promise<void>((resolve, reject) => {
        worker.once('error', reject);
        function next(row?: ReturnType<typeof generate>) {
          if (row) consume(row);
          if (cursor < length) worker.postMessage(offset + cursor++);
          else {
            worker.off('message', next);
            worker.off('error', reject);
            resolve();
          }
        }
        worker.on('message', next);
        next();
      })));
    }
    clearInterval(timer);
    pulse();
    if (hashes.filter(Boolean).length !== length) throw Error('Lost chunk');
    return { length, ms: performance.now() - t, cpu: process.cpuUsage(cpu), maxGap,
      rss: process.memoryUsage().rss, digest: createHash('sha256').update(hashes.join('')).digest('hex') };
  }
  try {
    const warm = await measure(32, 500);
    const coldMs = performance.now() - start;
    const steady = await measure(240, 0);
    console.log(JSON.stringify({ count, warm, coldMs, steady }));
  } finally {
    await Promise.all(pool.map(worker => worker.terminate()));
  }
}
