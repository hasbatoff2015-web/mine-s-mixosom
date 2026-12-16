import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ores } from './routes.mjs';

// Deposits of gravel or clay can reclaim a former ore cell or vice versa.
// No other material, air, surface height or liquid may change.
const allowed = new Set([1, 7, 8, ...ores.map(ore => ore[1])]);
const totals = new Map();
const [dir, count] = process.argv.slice(2);
function grid(tag, i) {
  const b = gunzipSync(readFileSync(dir + '/' + tag + '/' + i + '.gz'));
  if (b.length !== 80 * 80 * 81 * 2) throw Error('Truncated region ' + i);
  return new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2);
}
for (let i = 0; i < Number(count); i++) {
  const a = grid('v4', i), b = grid('v5', i);
  for (let p = 0; p < a.length; p++) {
    if (a[p] === b[p]) continue;
    if (p >= 80 * 80 * 80 || !allowed.has(a[p]) || !allowed.has(b[p])) {
      throw Error('Unexpected change ' + [i, p, a[p], b[p]].join(','));
    }
    const key = [a[p], b[p]].join(',');
    totals.set(key, 1 + (totals.get(key) ?? 0));
  }
}
console.log('old,new,count');
for (const [k, v] of totals) console.log(k + ',' + v);
