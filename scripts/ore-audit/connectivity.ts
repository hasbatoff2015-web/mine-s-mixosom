// Bundle against each reference as in scripts/ore-audit/README.md.
// Only enter the exterior for the last step. Walking on the surface must
// never join two otherwise disconnected underground components.
import { TerrainGenerator } from '../../src/world/Generator';
import { Chunk } from '../../src/world/Chunk';
import { BlockId } from '../../src/blocks';
import { WORLDGEN_PINHOLE_SEEDS } from '../../src/world/worldgenMetrics';

const radius = Number(process.argv[2] ?? 8);
const width = 16 * (radius * 2 + 1), area = width ** 2, size = 90 * area;
function sample(seed: string) {
  const gen = new TerrainGenerator(seed);
  const air = new Uint8Array(size);
  const ground = new Uint8Array(size);
  const surface = new Uint8Array(area);
  const start = performance.now();
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) {
    const c = new Chunk(cx, cz);
    gen.generate(c);
    for (let col = 0; col < 256; col++) {
      const i = ((cz + radius) * 16 + (col >> 4)) * width + (cx + radius) * 16 + (col & 15);
      surface[i] = c.surfaceHeights[col]!;
      for (let y = 0; y < 90; y++) {
        const id = c.blocks[y * 256 + col];
        if (id === BlockId.Air) air[i + y * area] = 1;
        else if (id !== BlockId.Lava && id !== BlockId.Water && id !== BlockId.Ice) ground[i + y * area] = 1;
      }
    }
  }
  const ms = (performance.now() - start) / (area / 256);
  const feet = new Uint8Array(size);
  const visited = new Uint8Array(size);
  const distance = new Int32Array(size);
  const queue = new Int32Array(size);
  let count = 0, outside = 0, largest = 0, deep = 0, networks = 0, long = 0, airCount = 0;
  let mouths = 0, longest = 0;
  const opening = new Int32Array(area);
  const exitsToDepth = new Set<number>();
  let apertures = 0, tiny = 0;
  const directions = [1, -1, width, -width];
  for (let i = 0; i < area; i++) {
    const top = surface[i]!;
    if (air[i + top * area]) mouths++;
    for (let y = 4; y <= top + 1; y++) {
      const p = i + y * area;
      if (y <= top - 4) airCount += air[p]!;
      if (air[p] && air[p + area] && ground[p - area]) feet[p] = y > top ? 2 : 1;
    }
  }
  // Group adjacent holes, ignoring the clipped size at sample borders.
  for (let i = 0; i < area; i++) {
    if (opening[i] || !air[i + surface[i]! * area]) continue;
    opening[i] = ++apertures;
    queue[0] = i;
    let n = 1, border = false;
    for (let j = 0; j < n; j++) {
      const col = queue[j]!;
      for (const dir of directions) {
        const a = col + dir;
        if (a < 0 || a >= area || Math.abs(a % width - col % width) > 1) { border = true; continue; }
        if (opening[a] || !air[a + surface[a]! * area]) continue;
        opening[a] = apertures;
        queue[n++] = a;
      }
    }
    if (n <= 2 && !border) tiny++;
  }
  for (let i = 0; i < size; i++) {
    if (feet[i] !== 1 || visited[i]) continue;
    let exit = false;
    const doors = new Set<number>();
    networks++;
    let last = i, low = 90, high = 0;
    for (let sweep = 1; sweep <= 2; sweep++) {
      queue[0] = last;
      visited[last] = sweep;
      distance[last] = 0;
      let n = 1;
      for (let j = 0; j < n; j++) {
        const p = queue[j]!;
        const y = Math.floor(p / area);
        low = Math.min(low, y);
        high = Math.max(high, y);
        for (const dir of directions) {
          const a = p + dir;
          if (Math.floor(a / area) !== y || Math.abs(a % width - p % width) > 1) continue;
          // 1×2 clearance, dry support, reversible one-block jumps only.
          const q = feet[a] ? a : feet[a + area] && air[p + 2 * area] ? a + area : a - area;
          if (!feet[q] || (q < a && !air[a + area])) continue;
          if (feet[q] === 2) {
            exit = true;
            const door = opening[p % area]!;
            if (door) doors.add(door);
            continue;
          }
          if (visited[q] === sweep) continue;
          visited[q] = sweep;
          distance[q] = distance[p]! + 1;
          queue[n++] = q;
        }
      }
      last = queue[n - 1]!;
      if (sweep === 2) {
        count += n;
        largest = Math.max(largest, n);
        longest = Math.max(longest, distance[last]!);
        if (exit) outside += n;
        if (low <= 14) for (const door of doors) exitsToDepth.add(door);
        if (low <= 14 && high >= 40) deep += n;
        if (distance[last]! >= 100) long += n;
      }
    }
  }
  console.log([seed,width,ms.toFixed(3),airCount,mouths,count,networks,largest,outside,deep,long,longest,apertures,tiny,exitsToDepth.size].join(','));
}
console.log('seed,width,ms,air,mouthColumns,feet,components,largest,fromSurface,deepToUpper,path100,longest,apertures,tiny,deepMouths');
for (const seed of WORLDGEN_PINHOLE_SEEDS.slice(0, Number(process.argv[3] ?? 8))) sample(seed);
