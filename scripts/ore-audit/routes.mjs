// Fixed 5×5 region around (0,0), y-major, heights follow layer 79.
// Compare the same player foot heights in every revision (V3 ore bands).
export const ores = [
  ['coal', 32, 28, 61], ['iron', 33, 8, 52], ['gold', 34, 4, 32],
  ['redstone', 38, 4, 18], ['diamond', 35, 4, 16], ['titanium', 161, 4, 12],
];
const W = 80, S = W * W, N = 80 * S;
const x = p => p % W, y = p => Math.floor(p / S), z = p => Math.floor(p / W) % W;
const sides = [-1, 1, -W, W], faces = [...sides, -S, S];
const edge = i => x(i) === 0 || x(i) === W - 1 || z(i) === 0 || z(i) === W - 1;
const inside = (a, b) => b >= 0 && b < N && Math.abs(x(a) - x(b)) <= 1 && Math.abs(z(a) - z(b)) <= 1;
const solid = b => b !== 0 && b !== 11 && b !== 12;
const offsets = [];
for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
  if (i || j || k) offsets.push(i + j * W + k * S);
}

// A shortest path between distant floor cells in each traversable network.
// Only networks continuing to a region boundary count. Reject pockets, jumps
// through low ceilings, liquid floors and routes shorter than 24 steps.
function paths(air, blocks) {
  const feet = new Uint8Array(N), done = new Uint8Array(N), parent = new Int32Array(N);
  const queue = new Int32Array(N), mark = new Int32Array(N);
  let stamp = 0;
  const result = [];
  for (let i = S; i < N - S; i++) feet[i] = air[i] && air[i + S] && solid(blocks[i - S]);
  function far(start) {
    stamp++;
    queue[0] = start;
    mark[start] = stamp;
    parent[start] = -1;
    let n = 1;
    for (let h = 0; h < n; h++) {
      const p = queue[h];
      done[p] = 1;
      for (const dir of sides) {
        const a = p + dir;
        if (!inside(p, a)) continue;
        const q = feet[a] ? a : feet[a + S] && air[p + 2 * S] ? a + S : a - S;
        if (!feet[q] || mark[q] === stamp || (q < a && !air[a + S])) continue;
        parent[q] = p;
        mark[q] = stamp;
        queue[n++] = q;
      }
    }
    return queue[n - 1];
  }
  for (let i = 0; i < N; i++) {
    if (!feet[i] || done[i] || !edge(i)) continue;
    const route = [];
    for (let at = far(far(i)); at !== -1; at = parent[at]) route.push(at);
    if (route.length >= 25) result.push(route);
  }
  return result;
}

// Ray from eye (1.62 m) to block centre. Stop at the first non-air cell.
function visible(air, p, target) {
  const dx = x(target) - x(p), dy = y(target) - y(p) - 1.12, dz = z(target) - z(p);
  if (dx * dx + dy * dy + dz * dz > 100) return false;
  const ax = Math.abs(1 / dx), ay = Math.abs(1 / dy), az = Math.abs(1 / dz);
  let tx = ax / 2, ty = ay * (dy > 0 ? 0.38 : 0.62), tz = az / 2;
  let i = p + S;
  while (air[i]) {
    const t = Math.min(tx, ty, tz);
    if (tx === t) { i += Math.sign(dx); tx += ax; }
    if (ty === t) { i += S * Math.sign(dy); ty += ay; }
    if (tz === t) { i += W * Math.sign(dz); tz += az; }
  }
  return i === target;
}

export function terrain(blocks) {
  const air = new Uint8Array(N), wall = new Uint8Array(N), access = new Uint8Array(N);
  for (let i = S; i < N; i++) air[i] = blocks[i] === 0 && y(i) < blocks[N + i % S] - 3;
  const routes = paths(air, blocks);
  // Air connected to a walkable route. Only a clear sight line from a route
  // actually counts as an encounter.
  const queue = new Int32Array(N);
  let n = 0, surface = 0;
  for (const route of routes) { queue[n++] = route[0]; access[route[0]] = 1; }
  for (let h = 0; h < n; h++) {
    const p = queue[h];
    for (const d of faces) {
      const q = p + d;
      if (!inside(p, q)) continue;
      if (air[q] && !access[q]) { access[q] = 1; queue[n++] = q; }
      if (solid(blocks[q])) { wall[q]++; surface++; }
    }
  }
  const routeCells = routes.map(route => {
    let length = 0;
    return route.map((p, i) => {
      const step = i === 0 ? 0 : y(p) === y(route[i - 1]) ? 1 : Math.SQRT2;
      length += step;
      return { p, step, length };
    });
  });
  return { air, wall, surface, routeCells };
}

const kind = new Map(ores.map(([_, id], i) => [id, i]));
export function measure(blocks, geo) {
  const { air, wall, surface, routeCells } = geo;
  const stats = ores.map(() => ({
    total: 0, open: 0, exposed: 0, faces: 0, veins: 0, multi: 0, reachable: 0, encounters: 0,
    distance: 0, gapSum: 0, gaps: 0, heights: Array(8).fill(0),
  }));
  const visited = new Uint8Array(N), buckets = Array.from({length: 64}, () => []);
  const stack = [];
  for (let i = 0; i < N; i++) {
    const id = blocks[i], k = kind.get(id);
    if (k === undefined || visited[i]) continue;
    // The generator walks diagonally. Include buried links in each component.
    const stat = stats[k], points = [];
    visited[i] = 1;
    stack.push(i);
    let size = 0;
    while (stack.length) {
      const p = stack.pop();
      size++;
      if (wall[p]) points.push(p);
      for (const d of faces) {
        if (air[p + d] && inside(p, p + d)) { stat.open++; break; }
      }
      for (const d of offsets) {
        const q = p + d;
        if (blocks[q] === id && !visited[q] && inside(p, q)) { visited[q] = 1; stack.push(q); }
      }
    }
    stat.total += size;
    if (!points.length) continue;
    stat.veins++;
    if (size > 1) stat.multi++;
    for (const p of points) {
      stat.exposed++;
      stat.faces += wall[p];
      stat.heights[Math.floor(y(p) / 10)]++;
      buckets[Math.floor(x(p) / 10) + 8 * Math.floor(z(p) / 10)].push({ p, k, vein: i });
    }
  }
  // Count each directly mineable vein once across the whole region. A centre
  // within the player's 5-block reach is a conservative test of face reach.
  const reachable = new Set();
  for (const path of routeCells) {
    const seen = new Set(), last = [];
    for (const { p, step, length } of path) {
      const level = y(p);
      for (let k = 0; k < ores.length; k++) {
        if (level >= ores[k][2] && level <= ores[k][3]) stats[k].distance += step;
      }
      const bx = Math.floor(x(p) / 10), bz = Math.floor(z(p) / 10);
      for (let a = Math.max(0, bx - 1); a <= Math.min(7, bx + 1); a++) {
        for (let b = Math.max(0, bz - 1); b <= Math.min(7, bz + 1); b++) {
          for (const item of buckets[a + b * 8]) {
            const { k, vein } = item;
            const inBand = level >= ores[k][2] && level <= ores[k][3];
            const fresh = inBand && !seen.has(vein);
            const close = !reachable.has(vein)
              && (x(item.p) - x(p)) ** 2 + (y(item.p) - level - 1.12) ** 2 + (z(item.p) - z(p)) ** 2 <= 25;
            if (!(fresh || close) || !visible(air, p, item.p)) continue;
            if (close) { reachable.add(vein); stats[k].reachable++; }
            if (!fresh) continue;
            const stat = stats[k];
            seen.add(vein);
            stat.encounters++;
            if (last[k] !== undefined) { stat.gapSum += length - last[k]; stat.gaps++; }
            last[k] = length;
          }
        }
      }
    }
  }
  return { surface, paths: routeCells.length, stats };
}
