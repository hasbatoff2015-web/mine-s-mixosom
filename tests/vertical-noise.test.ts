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
