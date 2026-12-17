import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { terrain, measure } from './routes.mjs';

const [dir, count] = process.argv.slice(2);
for (let i = 0; i < Number(count); i++) {
  const grid = gunzipSync(readFileSync(dir + '/' + i + '.gz'));
  const blocks = new Uint16Array(grid.buffer, grid.byteOffset, grid.byteLength / 2);
  console.log(JSON.stringify({ i, ...measure(blocks, terrain(blocks)) }));
}
