import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../shared/config';
import { parseClientMessage } from '../shared/protocol';
import { captureAttack } from '../src/net/actionIntent';
import { clickLookFromAction } from '../shared/playerActions';
import { attackMessageFromAttack } from '../src/net/onlineActionMessages';
import gameSource from '../src/core/Game.ts?raw';

describe('online melee action intent', () => {
  it('captures sequenced look plus the exact rendered target timeline', () => {
    const source = { actionSeq: 8, inputSeq: 21, selectedSlot: 3 };
    const captured = captureAttack(
      source,
      { yaw: 1.2, pitch: -0.25 },
      { id: 'remote-player', renderTick: 103.5 },
    );
    expect(captured).toEqual({
      kind: 'attack', actionSeq: 9, commandSeq: 21, selectedSlot: 3,
      yaw: 1.2, pitch: -0.25, targetId: 'remote-player', targetRenderTick: 103.5,
    });
    expect(attackMessageFromAttack(captured)).toEqual({
      type: 'action', kind: 'attack', actionSeq: 9, commandSeq: 21, selectedSlot: 3,
      yaw: 1.2, pitch: -0.25, targetId: 'remote-player', targetRenderTick: 103.5,
    });
  });

  it('keeps air attacks hint-free and protocol-compatible', () => {
    const action = captureAttack(
      { actionSeq: 0, inputSeq: 4, selectedSlot: 0 },
      { yaw: 0, pitch: 0 },
    );
    expect(action).not.toHaveProperty('targetId');
    expect(parseClientMessage(attackMessageFromAttack(action))).toEqual({
      type: 'action', kind: 'attack', actionSeq: 1, commandSeq: 4,
      selectedSlot: 0, yaw: 0, pitch: 0,
    });
    expect(PROTOCOL_VERSION).toBe(5);
  });

  it('forwards optional untrusted client click timestamps without affecting combat fields', () => {
    const action = captureAttack(
      { actionSeq: 0, inputSeq: 4, selectedSlot: 0 },
      { yaw: 0, pitch: 0 },
      { id: 'remote-player', renderTick: 8 },
      { clientClickAtMs: 1234.5 },
    );
    expect(action.clientClickAtMs).toBe(1234.5);
    const message = attackMessageFromAttack(action);
    expect(message.clientClickAtMs).toBe(1234.5);
    expect(parseClientMessage(message)).toMatchObject({
      type: 'action', kind: 'attack', clientClickAtMs: 1234.5, targetId: 'remote-player',
    });
    expect(parseClientMessage({ ...message, clientClickAtMs: Number.NaN })).toEqual({
      type: 'action', kind: 'attack', actionSeq: 1, commandSeq: 4, selectedSlot: 0,
      yaw: 0, pitch: 0, targetId: 'remote-player', targetRenderTick: 8,
    });
    expect(parseClientMessage({
      type: 'action', kind: 'attack', actionSeq: 1, commandSeq: 4, selectedSlot: 0,
    })).not.toHaveProperty('clientClickAtMs');
  });

  it('parses fractional render ticks and rejects malformed target hints', () => {
    const base = { type: 'action', kind: 'attack', actionSeq: 1, commandSeq: 2, selectedSlot: 0 };
    expect(parseClientMessage({ ...base, targetId: 'victim', targetRenderTick: 42.25 })).toMatchObject({
      targetId: 'victim', targetRenderTick: 42.25,
    });
    expect(parseClientMessage({ ...base, targetId: 9, targetRenderTick: 42 })).toHaveProperty('error');
    expect(parseClientMessage({ ...base, targetId: 'victim', targetRenderTick: Number.NaN })).toHaveProperty('error');
  });

  it('wires production melee through captureAttack and the sequenced message builder', () => {
    expect(gameSource).toContain('captureAttack(');
    expect(gameSource).toContain('attackMessageFromAttack(action)');
    expect(gameSource).toContain('raycastRendered');
    expect(gameSource).toContain('mobTarget.mob.id');
    expect(gameSource).not.toContain("client.send({ type: 'attack' })");
  });

  it('sends entity_use for a visible pet before ordinary food use', () => {
    const sendOnlineUse = gameSource.slice(
      gameSource.indexOf('private sendOnlineUse'),
      gameSource.indexOf('private petUseTarget'),
    );
    expect(sendOnlineUse).toContain('trySendOnlinePetUse');
    expect(sendOnlineUse.indexOf('trySendOnlinePetUse')).toBeLessThan(sendOnlineUse.indexOf('localFoodUse'));
    expect(gameSource).toContain('resolvePetUseTarget');
    expect(gameSource).toContain('entityUseMessage(action)');
  });

  it('uses captured action look rather than command-boundary look for click rays', () => {
    expect(clickLookFromAction({ yaw: 1.2, pitch: -0.25 }, { yaw: 0, pitch: 0.1 })).toEqual({
      yaw: 1.2, pitch: -0.25,
    });
    expect(clickLookFromAction({}, { yaw: 0.4, pitch: -0.1 })).toEqual({ yaw: 0.4, pitch: -0.1 });
    expect(gameSource).toContain('lastEntityUseDiag');
  });
});

describe('presented eye on the wire', () => {
  const valid = attackMessageFromAttack(captureAttack(
    { actionSeq: 9, inputSeq: 12, selectedSlot: 2 }, { yaw: 0.4, pitch: -0.5 },
    { id: 'B', renderTick: 64.5 }, { eyeAlpha: 0.25, movementEpoch: 5 },
  ));

  it('round-trips the frame binding but strips client positions and hit claims', () => {
    const parsed = parseClientMessage({ ...valid, eyeX: 9, eyeY: 9, eyeZ: 9, origin: { x: 9 }, hit: true });
    expect(parsed).toEqual(valid);
    const early = { ...valid, beforeInput: true };
    expect(parseClientMessage(early)).toEqual(early);
  });

  it('rejects malformed or partial frame packets before simulation', () => {
    for (const patch of [
      { beforeInput: 1 }, { beforeInput: false }, { beforeInput: true, targetId: undefined, targetRenderTick: undefined },
      { eyeAlpha: -0.001 }, { eyeAlpha: 1.001 }, { eyeAlpha: null }, { eyeAlpha: undefined },
      { movementEpoch: undefined }, { movementEpoch: -1 }, { movementEpoch: 3.5 },
      { pitch: Math.PI }, { yaw: undefined }, { selectedSlot: 9 }, { selectedSlot: 1.5 },
      { cartId: 'cart' }, { targetRenderTick: undefined }, { targetId: 'a'.repeat(65) },
      ...['actionSeq', 'commandSeq', 'eyeAlpha', 'movementEpoch', 'yaw', 'pitch', 'targetRenderTick'].flatMap(
        key => [NaN, Infinity, -Infinity].map(value => ({ [key]: value })),
      ),
    ]) expect(parseClientMessage({ ...valid, ...patch })).toHaveProperty('error');
  });
});
