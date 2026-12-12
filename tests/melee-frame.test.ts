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

import { CLICK_TTL_MS, MAX_MELEE_CLICKS, MeleeClicks } from '../src/net/meleeClicks';
import { PvpDiagnosticsCollector } from '../src/net/pvpDiagnostics';

const frame = { frame: 17, command: 4, epoch: 2, fraction: 0.6, presentedAt: 0, x: 0, y: 1.62, z: 0, yaw: 0, pitch: 0 };

it('freezes mouse and finger directions and the first visible target before later renders', () => {
  const clicks = new MeleeClicks(new PvpDiagnosticsCollector());
  clicks.view = frame;
  const look = { yaw: 0, pitch: 0 };
  clicks.press('mouse', look, 1, 'sword', 1);
  look.yaw = Math.PI / 2;
  clicks.press('touch', look, 1, 'sword', 2);
  look.yaw = -1;
  clicks.select(c => ({ target: { id: c.yaw === 0 ? 'A' : 'B', renderTick: 1.5 } }));
  clicks.view = { ...frame, frame: 18 };
  clicks.select(() => { throw Error('reselected'); });
  const result: unknown[] = [];
  clicks.drain(45, 5, 2, 1, 'sword', (c, p) => result.push([c.source, c.view.frame, c.yaw, p.target?.id]));
  expect(result).toEqual([['mouse', 17, 0, 'A'], ['touch', 17, Math.PI / 2, 'B']]);
});

it('bounds clicks and drops stale, cleared, wrong boundary, epoch and changed equipment events', () => {
  const diag = new PvpDiagnosticsCollector({ enabled: true });
  const clicks = new MeleeClicks(diag);
  const press = () => clicks.press('mouse', frame, 1, 'sword', 1);
  const unexpected = () => { throw Error('stale attack'); };
  press();
  clicks.view = frame;
  for (let i = 0; i <= MAX_MELEE_CLICKS; i++) press();
  clicks.drain(CLICK_TTL_MS + 2, 5, 2, 1, 'sword', unexpected);
  for (const [command, epoch, slot, item] of [[6, 2, 1, 'sword'], [5, 3, 1, 'sword'], [5, 2, 2, 'sword'], [5, 2, 1, 'axe']] as const) {
    press();
    clicks.select(() => ({}));
    clicks.drain(33, command, epoch, slot, item, unexpected);
  }
  press();
  clicks.clear();
  clicks.drain(34, 5, 2, 1, 'sword', unexpected);
  expect(diag.snapshot().clicks).toMatchObject({
    noFrame: 1, overflow: 1, expired: MAX_MELEE_CLICKS, invalidated: 3, slotChanged: 2,
  });
});
