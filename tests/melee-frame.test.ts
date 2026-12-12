import { expect, it } from 'vitest';
import { runSyntheticRenderLoop } from '../src/core/localPlayerRenderState';
import { raycastRemotePlayers } from '../src/player/playerHitbox';
import { viewDirectionFromLook } from '../src/player/localAim';

it('reproduces the 60 FPS crosshair miss at 7 blocks/s with a real render accumulator', () => {
  const { samples } = runSyntheticRenderLoop({ seconds: 1, frameDt: 1 / 60, speed: 7 });
  const frame = samples.find(s => s.simTick === 5 && s.alpha > 0.6)!;
  const displayed = { x: 0, y: 1.62, z: frame.z };
  const next = { ...displayed, z: (frame.simTick + 1) * 7 / 20 };
  const targets = new Map([['A', { lastRenderTick: 2.5, group: { position: { x: -2, y: 0, z: frame.z } } }]]);
  const direction = viewDirectionFromLook(Math.PI / 2, 0);
  expect(next.z - displayed.z).toBeCloseTo(0.466667);
  expect(raycastRemotePlayers(targets, displayed, direction, 3)?.id).toBe('A');
  expect(raycastRemotePlayers(targets, next, direction, 3)).toBeUndefined();
});
