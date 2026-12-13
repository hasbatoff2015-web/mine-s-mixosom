import { PerspectiveCamera, Vector3 } from 'three';
import { Game } from '../src/core/Game';
import { InputManager } from '../src/input/InputManager';
import { Vec3 } from '../src/math/vec3';
import type { AimLook } from '../src/player/localAim';
import type { ClientActionMessage } from '../shared/protocol';
import { describe, expect, it } from 'vitest';
import { runSyntheticRenderLoop } from '../src/core/localPlayerRenderState';
import { raycastRemotePlayers } from '../src/player/playerHitbox';
import { viewDirectionFromLook } from '../src/player/localAim';
import { CLICK_TTL_MS, MAX_MELEE_CLICKS, MeleeClicks } from '../src/net/meleeClicks';
import { PvpDiagnosticsCollector } from '../src/net/pvpDiagnostics';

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

describe('Game presented-eye click integration', () => {
  function fixture() {
    const sent: ClientActionMessage[] = [];
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    const clicks = new MeleeClicks(diag);
    const game = Object.create(Game.prototype);
    const a = { group: { position: new Vec3(0, 0, -2) }, lastRenderTick: 1.5, diagnostics: () => undefined };
    const b = { group: { position: new Vec3(-2, 0, 0) }, lastRenderTick: 1.75, diagnostics: () => undefined };
    const session = {
      online: {
        client: { send: (msg: ClientActionMessage) => { sent.push(msg); return true; } },
        remotes: new Map([['A', a], ['B', b]]), inputSeq: 5, movementEpoch: 2, actionSeq: 8,
      },
      world: { raycast: () => undefined }, minecarts: { raycast: () => undefined },
      mobs: { raycastRendered: () => undefined }, inventory: { getSlot: () => null }, selectedSlot: 1,
    };
    Object.assign(game, { session, meleeClicks: clicks, pvpDiag: diag, camera: { position: new Vec3(10, 4, 6) } });
    const now = performance.now();
    clicks.view = { ...frame, presentedAt: now };
    const select = () => clicks.select(c => game.pickMeleeClick(session, c));
    const flush = () => game.sendMeleeClicks(session, { yaw: -1, pitch: 0, origin: new Vec3(0.467, 1.62, 0) });
    return { game, a, b, clicks, diag, now, sent, select, flush };
  }

  it('sends a PvP pick before C only with a known predecessor and preserves the fixed-step swing', () => {
    const { game, clicks, now, sent, select, flush } = fixture();
    const online = game.session.online;
    Object.assign(online, { inputSeq: 4, lastSentInputSeq: 4, lastSentMeleeSlot: 0 });
    clicks.press('mouse', { yaw: 0, pitch: 0 }, 1, undefined, now);
    select();
    game.sendEarlyMelee(game.session);
    expect(sent).toHaveLength(0);
    online.lastSentMeleeSlot = 1;
    game.sendEarlyMelee(game.session);
    expect(online.inputSeq).toBe(4);
    expect(sent[0]).toMatchObject({ commandSeq: 5, beforeInput: true, targetId: 'A', eyeAlpha: 0.6 });
    online.inputSeq++;
    flush();
    expect(sent).toHaveLength(1);
    expect(clicks.consumeDispatchedSwings()).toBe(1);
    expect(clicks.consumeDispatchedSwings()).toBe(0);
  });

  it('requires both the visible and historical hitbox, and only sends the confirmed tick', () => {
    const { clicks, a, now, sent, select, flush } = fixture();
    const anchor = { tick: 1, x: 0, y: 0, z: -2, hitboxHeight: 1.8 };
    Object.assign(a, { combatAnchor: anchor });
    for (const [x, height] of [[1, 1.8], [0, 1.5], [0, 1.8]]) {
      Object.assign(anchor, { x, hitboxHeight: height });
      clicks.press('mouse', { yaw: 0, pitch: 0 }, 1, undefined, now);
      select();
    }
    flush();
    expect(sent.map(m => [m.targetId, m.targetRenderTick])).toEqual([
      [undefined, undefined], [undefined, undefined], ['A', 1],
    ]);
  });

  it.each(['mouse', 'touch'] as const)('sends A then B after a 90 degree flick with a second %s event', source => {
    const { clicks, diag, a, b, now, sent, select, flush } = fixture();
    clicks.press('mouse', { yaw: 0, pitch: 0 }, 1, undefined, now);
    const input = Object.create(InputManager.prototype);
    input.callbacks = { onAttackPress(source: 'touch', look: AimLook) { clicks.press(source, look, 1, undefined, now); } };
    if (source === 'touch') input.applyWorldDecision({ intent: 'attack', yaw: Math.PI / 2, pitch: 0 }, 'tap');
    else clicks.press('mouse', { yaw: Math.PI / 2, pitch: 0 }, 1, undefined, now);
    select();
    a.group.position.x = 100;
    b.lastRenderTick = 10;
    input.dismissTapAim();
    select();
    flush();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ actionSeq: 9, commandSeq: 5, yaw: 0, targetId: 'A', targetRenderTick: 1.5 });
    expect(sent[1]).toMatchObject({ actionSeq: 10, commandSeq: 5, yaw: Math.PI / 2, targetId: 'B', targetRenderTick: 1.75 });
    for (const msg of sent) expect(msg).toMatchObject({ eyeAlpha: 0.6, movementEpoch: 2, selectedSlot: 1 });
    for (const actionSeq of [10, 9]) diag.noteAttackResponse({ actionSeq, ok: true, combat: { result: 'hit' } });
    expect(diag.snapshot().recentAttacks.map(r => [r.click?.id, r.click?.source])).toEqual([[2, source], [1, 'mouse']]);
  });

  it('projects an off-centre touch through the shown eye even when physics has already moved', () => {
    const { game, a, clicks, now, select, flush, sent } = fixture();
    const camera = new PerspectiveCamera(90, 1, 0.1, 100);
    camera.position.set(0, 1.62, 0);
    a.group.position.x = 1;
    game.session.player = { eyePosition: () => new Vec3(0.7, 1.62, 0) };
    Object.assign(game, {
      camera, canvas: { getBoundingClientRect: () => ({ width: 100, height: 100, left: 0, top: 0 }) },
      touchNdc: new Vector3(), touchUnprojected: new Vector3(),
      touchVisualOrigin: new Vec3(), touchVisualDirection: new Vec3(),
    });
    const look = game.lookFromClientPoint(game.session, 75, 50, true);
    expect(look.yaw).toBeCloseTo(-Math.atan(0.5));
    clicks.press('touch', look, 1, undefined, now);
    select();
    flush();
    expect(sent[0]).toMatchObject({ targetId: 'A', yaw: look.yaw });
  });

  it('keeps the click after turning away before the tick and never starts at a detached camera', () => {
    const { clicks, now, sent, select, flush, game } = fixture();
    const look = { yaw: 0, pitch: 0 };
    clicks.press('mouse', look, 1, undefined, now);
    look.yaw = Math.PI;
    game.camera.position.set(0, 1.62, -5);
    select();
    flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ targetId: 'A', yaw: 0 });
  });
});

it('discards a click on releaseActions even if gameplay resumes within the TTL', () => {
  const diag = new PvpDiagnosticsCollector({ enabled: true });
  const clicks = new MeleeClicks(diag);
  const input = Object.create(InputManager.prototype);
  input.callbacks = { onReleaseActions: () => clicks.clear() };
  input.sneak = { locked: false, pressed: false };
  clicks.view = frame;
  clicks.press('mouse', frame, 1, undefined, 1);
  input.releaseActions();
  expect(clicks.pending).toBe(false);
  expect(clicks.view).toBeUndefined();
  expect(diag.snapshot().clicks.invalidated).toBe(1);
});
