import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { ores } from './routes.mjs';

// Input files are produced by generate.ts and measure.mjs, one pair per version.
const [dir, dest] = process.argv.slice(2);
const versions = process.argv[4] === '--v6' ? ['v5', 'v6'] : ['v3', 'v4', 'v5'];
const load = path => readFileSync(path, 'utf8').trim().split('\n');
const data = versions.map(tag => load(dir + '/' + tag + '.jsonl').map(line => JSON.parse(line)));
const seeds = versions.map(tag => load(dir + '/' + tag + '.csv').map(row => row.split(',').slice(0, 3)));
const fields = ['total', 'open', 'exposed', 'faces', 'veins', 'multi', 'encounters', 'distance', 'gapSum', 'gaps', 'reachable'];
const bins = Array.from({length: 8}, (_, i) => 'y' + i * 10 + '_' + (i * 10 + 9));
const header = ['version', 'ore', 'paths', 'surface', ...fields, ...bins];
const detail = [['index', 'seed', ...header]];
const results = [[...header, 'facesPer1000', 'per100', 'percent' + versions[0].toUpperCase(), 'distancePerFind', 'meanGap']];
const rates = [];
const round = value => Number(value.toFixed(5));
const roundRow = row => row.map(v => typeof v === 'number' ? round(v) : v);
for (const [j, tag] of versions.entries()) {
  const regions = data[j];
  assert.deepEqual(seeds[j], seeds[0]);
  assert.equal(regions.length, seeds[j].length);
  for (const [k, [name]] of ores.entries()) {
    const totals = Array(fields.length + bins.length + 2).fill(0);
    for (const [i, region] of regions.entries()) {
      assert.equal(region.i, i);
      const stat = region.stats[k];
      if (tag === 'v5' && versions[j - 1] === 'v4') {
        assert.equal(region.surface, data[1][i].surface);
        assert.equal(region.paths, data[1][i].paths);
        assert.equal(stat.distance, data[1][i].stats[k].distance);
      }
      const values = [region.paths, region.surface, ...fields.map(key => stat[key]), ...stat.heights];
      detail.push(roundRow([i, seeds[j][i][1], tag, name, ...values]));
      values.forEach((v, index) => { totals[index] += v; });
    }
    const [, surface, , , , faces, , , encounters, distance, gapSum, gaps] = totals;
    const rate = 100 * encounters / distance;
    if (j === 0) rates[k] = rate;
    results.push(roundRow([tag, name, ...totals, faces * 1000 / surface, rate,
      rate * 100 / rates[k], encounters ? distance / encounters : '', gaps ? gapSum / gaps : '']));
  }
}
for (const [name, rows] of [['by-seed', detail], ['summary', results]]) {
  writeFileSync(dest + '/' + name + '.csv', rows.map(row => row.join(',')).join('\n') + '\n');
}
