import { test } from 'vitest';
import { strict as assert } from 'node:assert';
import { measure, terrain } from '../scripts/ore-audit/routes.mjs';

const at = (x, y, z) => 6400 * y + 80 * z + x;
function tunnel() {
  const b = new Uint16Array(6400 * 81).fill(1);
  b.fill(64, 6400 * 80);
  for (let x = 0; x < 80; x++) {
    for (let y = 7; y <= 8; y++) b[at(x, y, 15)] = 0;
  }
  return b;
}

test('one continuous walk across chunk seams counts each vein once and ignores hidden stone', () => {
  const b = tunnel();
  for (const x of [15, 16, 56]) b[at(x, 8, 16)] = 35;
  b[at(25, 8, 19)] = 35;
  const { paths, stats } = measure(b, terrain(b));
  const diamond = stats[4];
  assert.equal(paths, 1);
  assert.equal(diamond.distance, 79);
  assert.equal(diamond.exposed, 3);
  assert.equal(diamond.faces, 3);
  assert.equal(diamond.veins, 2);
  assert.equal(diamond.reachable, 2);
  assert.equal(diamond.encounters, 2);
  assert.equal(diamond.gaps, 1);
  assert.ok(diamond.gapSum >= 40 && diamond.gapSum <= 41);
});

test('rejects enclosed cavities, low ceilings, liquid floors and surface air', () => {
  for (const mode of ['sealed', 'ceiling', 'water', 'sky']) {
    const b = tunnel();
    if (mode === 'sky') b.fill(6, 6400 * 80);
    for (let x = 0; x < 80; x++) {
      if (mode === 'sealed' && (x === 0 || x === 79)) b[at(x, 7, 15)] = 1;
      if (mode === 'ceiling') b[at(x, 8, 15)] = 1;
      if (mode === 'water') b[at(x, 6, 15)] = 11;
    }
    assert.equal(terrain(b).routeCells.length, 0, mode);
  }
});

test('an ore behind a bend is connected to the tunnel but not visible from it', () => {
  const b = tunnel();
  for (let z = 16; z <= 20; z++) b[at(40, 8, z)] = 0;
  b[at(41, 8, 20)] = 0;
  b[at(42, 8, 20)] = 161;
  const { stats } = measure(b, terrain(b));
  assert.equal(stats[5].veins, 1);
  assert.equal(stats[5].encounters, 0);
  assert.equal(stats[5].reachable, 0);
});
