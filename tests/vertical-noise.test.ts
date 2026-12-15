import { it, expect } from 'vitest';
import { VerticalNoise, valueNoise3D } from '../src/world/noise';
it('is bit-identical during sweeps, random access and negative boundary crossings', () => {
  for (const seed of [0, 1081, 0xffffffff]) {
    const n = new VerticalNoise(seed);
    for (const x of [-1.125, -1, 0, 1e-8, 20.23])
      for (const z of [-2, 0, 2.1])
        for (let i = -45; i < 96; i++) {
          const y = i / 22;
          expect(n.at(x, y, z)).toBe(valueNoise3D(seed, x, y, z));
        }
  }
});

it('matches individual samples for full and partial cave columns across reused buffers', () => {
  const noise = new VerticalNoise(1081);
  const out = new Float64Array(256);
  for (const scale of [22, 26, 22]) {
    for (const x of [-3.125, 0, 7.9]) {
      out.fill(NaN);
      const z = -x * 0.75;
      const low = x === 0 ? 0 : 7;
      const high = x === 0 ? 255 : 96;
      noise.fillColumn(x, z, scale, low, high, out);
      for (let y = 0; y < out.length; y++) {
        expect(out[y]).toBe(y < low || y > high ? NaN : valueNoise3D(1081, x, y / scale, z));
      }
      expect(noise.at(x, high / scale, z)).toBe(out[high]);
    }
  }
});
