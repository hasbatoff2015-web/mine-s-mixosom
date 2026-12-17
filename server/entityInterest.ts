import type { EntitySnapshot } from '../shared/protocol';

// Single-flush index. Use source ordinals so neither the cap nor priority
// depends on hash bucket order. The boss is visible across the dimension.
export function entityInterest(all: EntitySnapshot[], radius: number, cap: number) {
  const cells = new Map<string, number[]>(),
    global: number[] = [];
  const sq = radius * radius;
  if (all.length > cap)
    for (const [i, e] of all.entries()) {
      if (e.mobKind === 'mega_zombie') {
        global.push(i);
        continue;
      }
      const key = Math.floor(e.x / radius) + ',' + Math.floor(e.z / radius);
      const bucket = cells.get(key);
      if (bucket) bucket.push(i);
      else cells.set(key, [i]);
    }
  const boss = all.find((e) => e.mobKind === 'mega_zombie');
  return (origin: { x: number; y: number; z: number }) => {
    const out: EntitySnapshot[] = [];
    const append = (e: EntitySnapshot) => {
      const x = e.x - origin.x,
        y = e.y - origin.y,
        z = e.z - origin.z;
      if (e.mobKind === 'mega_zombie' || x * x + y * y + z * z <= sq) out.push(e);
    };
    if (all.length <= cap) {
      for (const e of all) append(e);
      return out;
    }
    const candidates = global.slice();
    const cx = Math.floor(origin.x / radius),
      cz = Math.floor(origin.z / radius);
    for (let z = cz - 1; z <= cz + 1; z++)
      for (let x = cx - 1; x <= cx + 1; x++) {
        const bucket = cells.get(x + ',' + z);
        if (bucket) for (const i of bucket) candidates.push(i);
      }
    candidates.sort((a, b) => a - b);
    for (const i of candidates) {
      append(all[i]!);
      if (out.length === cap) break;
    }
    if (boss && !out.includes(boss)) {
      out.pop();
      out.unshift(boss);
    }
    return out;
  };
}
