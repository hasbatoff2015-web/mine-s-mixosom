import { describe, expect, it } from 'vitest';
import { SIMULATION_REVISION } from '../../shared/compatibility';
import { parseClientMessage } from '../../shared/protocol';
import { PlayerStreamDecoder } from '../../shared/playerStream';
import { replicatePlayers } from '../../server/playerReplication';
import { DEFAULT_PLAYER_APPEARANCE } from '../../src/player/appearance/PlayerAppearance';

function actor(id: string, x: number, stream = true) {
  const packets: any[] = [];
  const position = { x, y: 80, z: 0 };
  const fields: any = {
    id,
    name: id,
    health: 20,
    movementEpoch: 0,
    gamemode: 'survival',
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    sneaking: false,
    sprinting: false,
    selectedSlot: 0,
    ackCommandSeq: 13,
    session: { tokenFp: id },
    hunger: 16,
    netTiming: {},
    appliedTicks: [{}],
    queueSkippedRanges: [{ fromCommandSeq: 1, toCommandSeq: 2 }],
    queueSkippedOverflow: { fromCommandSeq: 7, toCommandSeq: 9 },
  };
  return {
    id,
    packets,
    fields,
    controller: { position },
    dimension: 'overworld',
    viewRadius: 1,
    appearance: DEFAULT_PLAYER_APPEARANCE,
    gamemode: 'survival',
    snapshot: () => ({ ...fields, ...position }),
    commandQueue: { clearNotifiedSkips() {} },
    sink: {
      stateStream: stream ? 1 : undefined,
      sendEncoded(s: string) {
        packets.push(JSON.parse(s));
      },
    },
  };
}
function flush(tick: number, ...players: any[]) {
  replicatePlayers(players, { type: 'player_state', tick, physicsTicks: 1 });
}

describe('protocol 5, simulation 2 player replication', () => {
  it('only negotiates after the existing compatibility check', () => {
    const join = { type: 'join', protocol: 5, simulationRevision: SIMULATION_REVISION, buildId: 'test', stateStream: 1 };
    expect(parseClientMessage(join)).toMatchObject(join);
    for (const bad of [{ protocol: 4 }, { simulationRevision: 1 }, { simulationRevision: undefined }]) {
      expect(parseClientMessage({ ...join, ...bad })).toEqual({ error: 'incompatible_build' });
    }
    expect(parseClientMessage({ ...join, stateStream: 2 })).not.toHaveProperty('stateStream');
  });

  it('keeps skip history, diagnostics and timing private on both paths', () => {
    const a = actor('a', 0),
      b = actor('b', 1, false);
    flush(1, a, b);
    for (const [id, frame] of [
      ['a', new PlayerStreamDecoder().decode(a.packets[0])],
      ['b', b.packets[0]],
    ] as const) {
      expect(frame.players.find((p: any) => p.id === id)).toMatchObject({
        session: { tokenFp: id },
        ackCommandSeq: 13,
        queueSkippedOverflow: { toCommandSeq: 9 },
      });
      const other = frame.players.find((p: any) => p.id !== id);
      for (const field of [
        'session',
        'hunger',
        'netTiming',
        'ackCommandSeq',
        'appliedTicks',
        'queueSkippedRanges',
        'queueSkippedOverflow',
      ]) {
        expect(other).not.toHaveProperty(field);
      }
    }
  });

  it('handles boundary hysteresis, re-entry, spectators and dimension changes', () => {
    const a = actor('a', -1),
      b = actor('b', 63),
      d = new PlayerStreamDecoder();
    const seen = (tick: number) => {
      flush(tick, a, b);
      return d.decode(a.packets.pop())!.players[1];
    };
    expect(seen(1)?.id).toBe('b');
    b.controller.position.x = 75;
    expect(seen(2)?.id).toBe('b');
    b.controller.position.x = 80;
    expect(seen(3)).toBeUndefined();
    b.controller.position.x = 70;
    expect(seen(4)).toBeUndefined();
    b.controller.position.x = 1;
    expect(seen(5)?.appearance).toBeDefined();
    b.gamemode = 'spectator';
    expect(seen(6)).toBeUndefined();
    b.gamemode = 'survival';
    b.dimension = 'nether';
    expect(seen(7)).toBeUndefined();
    b.dimension = 'overworld';
    b.fields.invisible = true;
    expect(seen(8)?.invisible).toBe(true);
  });

  it('does not accumulate error, mutate old frames, or accept a stale baseline', () => {
    const a = actor('a', 0),
      b = actor('b', 1),
      d = new PlayerStreamDecoder();
    b.fields.ridingEntityId = 'cart';
    flush(1, a, b);
    const first = d.decode(a.packets.pop())!;
    delete b.fields.ridingEntityId;
    Object.assign(b.fields, {
      presentation: { hurtSeq: 2, swingSeq: 3 },
      movementEpoch: 7,
      meleeKnockback: true,
      dead: true,
    });
    b.controller.position.x = Math.PI;
    flush(2, a, b);
    const second = a.packets.pop();
    const pose = d.decode(second)!.players[1]!;
    expect(pose).toMatchObject({
      x: Math.PI,
      dead: true,
      meleeKnockback: true,
      movementEpoch: 7,
      presentation: { hurtSeq: 2, swingSeq: 3 },
    });
    expect(pose).not.toHaveProperty('ridingEntityId');
    expect(first.players[1]?.ridingEntityId).toBe('cart');
    expect(d.decode(second)).toBeUndefined();
    flush(3, a, b);
    flush(4, a, b);
    expect(d.decode(a.packets.pop())).toBeUndefined();
    const fresh = new PlayerStreamDecoder();
    for (let i = 5; i <= 45; i++) flush(i, a, b);
    const frame = a.packets.find((p) => p.tick >= 5 && p.base === null);
    const keyframePose = { ...pose, afk: false, connectionLost: false };
    expect(fresh.decode(frame)?.players[1]).toEqual(keyframePose);
    expect(d.decode(frame)?.players[1]).toEqual(keyframePose);
  });
});

it('coalesces only continuous motion under pressure and resumes with a keyframe', () => {
  const a = actor('a', 0),
    b = actor('b', 1);
  Object.assign(a.sink, { send: (m: unknown) => a.packets.push(m), congested: true });
  flush(1, a, b);
  b.controller.position.x = 2;
  flush(2, a, b);
  expect(a.packets[1]).toMatchObject({ holdRemotes: true, players: [{ id: 'a', ackCommandSeq: 13 }] });
  b.fields.presentation = { swingSeq: 2, hurtSeq: 1 };
  flush(3, a, b);
  expect(a.packets[2].base).toBeNull();
  expect(a.packets[2].rows[0][1].presentation.swingSeq).toBe(2);
  flush(4, a, b);
  Object.assign(a.sink, { congested: false });
  flush(5, a, b);
  expect(a.packets[4].base).toBeNull();
});

it('preserves reliable ordering below the hard limit and closes stalled transports', async () => {
  const { sendText, SOCKET_CEILING, POSE_WATERMARK } = await import('../../server/socketPressure');
  const sent: string[] = [];
  const socket: any = {
    readyState: 1,
    bufferedAmount: POSE_WATERMARK,
    terminate() {
      this.readyState = 3;
    },
    send(text: string) {
      sent.push(text);
    },
  };
  sendText(socket, 'inventory');
  sendText(socket, 'action_result');
  expect(sent).toEqual(['inventory', 'action_result']);
  socket.bufferedAmount = SOCKET_CEILING;
  sendText(socket, 'unwritable');
  expect(socket.readyState).toBe(3);
  expect(sent.length).toBe(2);
});

it('omits the owner at every offset in a shared crowd frame, including after a replacement', () => {
  const crowd = Array.from({ length: 30 }, (_, i) => actor('crowd' + i, i));
  const decoders = new Map(crowd.map((a) => [a, new PlayerStreamDecoder()]));
  for (let tick = 1; tick <= 5; tick++) {
    if (tick === 4) {
      const guest = actor('new', 4);
      crowd[4] = guest;
      decoders.set(guest, new PlayerStreamDecoder());
    }
    for (const a of crowd) a.controller.position.z = tick;
    if (tick === 5) crowd[3]!.gamemode = 'spectator';
    flush(tick, ...crowd);
    for (const owner of crowd) {
      const message = decoders.get(owner)!.decode(owner.packets.pop())!;
      expect(message.players.map((p) => p.id).sort()).toEqual(
        crowd
          .filter((p) => p === owner || p.gamemode !== 'spectator')
          .map((p) => p.id)
          .sort(),
      );
      expect(message.players.every((p) => p.z === tick)).toBe(true);
      expect(message.players.filter((p) => p.session).map((p) => p.id)).toEqual([owner.id]);
    }
  }
});

import { PoseFrameDecoder } from '../../shared/poseFrame';
import { requestPoseRefresh } from '../../server/playerReplication';

function binaryActor(id: string, x: number) {
  const a = actor(id, x);
  const decoder = new PoseFrameDecoder(),
    frames: Uint8Array[] = [];
  Object.assign(a.sink, {
    poseCodec: 1,
    sendFrame: (b: Uint8Array) => frames.push(b),
    send: (m: unknown) => a.packets.push(m),
  });
  return Object.assign(a, { decoder, frames, read: () => decoder.decode(frames.at(-1)!) });
}

it('only enables the binary extension together with a supported stream and valid simulation', () => {
  const join = { type: 'join', protocol: 5, simulationRevision: SIMULATION_REVISION, poseCodec: 1 };
  expect(parseClientMessage(join)).not.toHaveProperty('poseCodec');
  expect(parseClientMessage({ ...join, stateStream: 1 })).toMatchObject({ poseCodec: 1 });
  expect(parseClientMessage({ ...join, stateStream: 1, poseCodec: 2 })).not.toHaveProperty('poseCodec');
  expect(parseClientMessage({ ...join, stateStream: 1, simulationRevision: 1 })).toEqual({
    error: 'incompatible_build',
  });
});
it('adds and clears enchantment flags in binary deltas without changing item IDs', () => {
  const viewer = binaryActor('Viewer', 0);
  const player = binaryActor('Enchanter', 1);
  const plain = { heldItemId: 'iron_sword', swingSeq: 0, hurtSeq: 0 };
  const armor = { head: 'iron_helmet', chest: null, legs: null, feet: null };
  for (const tick of [1, 2, 3]) {
    const enchanted = tick === 2;
    player.fields.presentation = enchanted ? { ...plain, heldEnchanted: true } : plain;
    player.fields.equipment = enchanted
      ? { ...armor, enchanted: { head: true, chest: false, legs: false, feet: false } }
      : armor;
    flush(tick, viewer, player);
    const remote = viewer.read()!.players[1]!;
    expect(remote.presentation).toEqual(player.fields.presentation);
    expect(remote.equipment).toEqual(player.fields.equipment);
  }
});

it('keeps state across idle frames, replaces slots, preserves counters and drops damaged frames atomically', () => {
  const a = binaryActor('Alice', 0),
    b = binaryActor('Bob', 1),
    c = actor('Cass', 4);
  b.fields.presentation = { swingSeq: 1, hurtSeq: 0, emote: null };
  flush(1, a, b, c);
  const original = a.read()!;
  expect(original.players[0]).toMatchObject(a.snapshot());
  expect(original.players[1]).not.toHaveProperty('session');
  expect(original.players[1]).not.toHaveProperty('appliedTicks');
  expect(original.players[1]).not.toHaveProperty('ackCommandSeq');
  expect(new PlayerStreamDecoder().decode(c.packets[0])?.players).toHaveLength(3);
  flush(2, a, b, c);
  const idle = a.read()!;
  expect(idle.players[1]).toBe(original.players[1]);
  expect(a.frames[1]!.length).toBeLessThan(a.frames[0]!.length);
  b.fields.presentation = { ...b.fields.presentation, swingSeq: 1234567, hurtSeq: 222 };
  b.controller.position.x = Math.PI;
  b.fields.yaw = Math.E;
  b.fields.meleeKnockback = true;
  flush(3, a, b, c);
  const packet = a.frames[2]!;
  for (const bad of [
    packet.slice(0, -1),
    packet.slice(0, 7),
    new Uint8Array(packet.length),
    new Uint8Array([...packet, 0]),
  ])
    expect(a.decoder.decode(bad)).toBeUndefined();
  expect(a.read()?.players[1]).toMatchObject({
    x: Math.PI,
    yaw: Math.E,
    meleeKnockback: true,
    presentation: b.fields.presentation,
  });
  expect(original.players[1]!.presentation!.swingSeq).toBe(1);
  expect(a.read()).toBeUndefined();
  const fresh = binaryActor('Bob', 1);
  flush(4, a, fresh, c);
  expect(a.read()?.players.find((p) => p.id === 'Bob')?.x).toBe(1);
  fresh.controller.position.x = 150;
  flush(5, a, fresh, c);
  expect(a.read()?.players.map((p) => p.id)).toEqual(['Alice', 'Cass']);
  flush(6, a, fresh, c);
  flush(7, a, fresh, c);
  expect(a.read()).toBeUndefined();
  requestPoseRefresh(a.sink);
  flush(8, a, fresh, c);
  expect(a.read()?.tick).toBe(8);
  const next = new PoseFrameDecoder();
  expect(next.decode(a.frames.at(-1)!)?.tick).toBe(8);
});
it('omits self on dense and sparse paths and preserves held owner frames', () => {
  const crowd = Array.from({ length: 25 }, (_, i) => binaryActor('P' + i, i));
  for (let t = 1; t <= 5; t++) {
    for (const [i, p] of crowd.entries()) p.controller.position.z = t * 0.003 + i;
    if (t === 3) crowd[24]!.controller.position.x = 110;
    if (t === 4) crowd[24]!.gamemode = 'spectator';
    flush(t, ...crowd);
    for (const p of crowd) {
      const peers = p.read()!.players;
      expect(peers[0]!.id).toBe(p.id);
      expect(new Set(peers.map((v) => v.id)).size).toBe(peers.length);
      for (const v of peers.slice(1))
        expect(v.z).toBe(crowd.find((x) => x.id === v.id)!.controller.position.z);
      if (p !== crowd[24]) expect(peers).toHaveLength(t < 3 ? 25 : 24);
    }
  }
  Object.assign(crowd[0]!.sink, { congested: true });
  flush(6, ...crowd);
  expect(crowd[0]!.packets.at(-1)).toMatchObject({
    holdRemotes: true,
    players: [{ id: 'P0', ackCommandSeq: 13 }],
  });
  crowd[1]!.fields.dead = true;
  flush(7, ...crowd);
  expect(crowd[0]!.read()?.players.find((p) => p.id === 'P1')?.dead).toBe(true);
});

it('validates sparse roster order, identity and tick before reusing membership', () => {
  const a = binaryActor('A', 0);
  const b = binaryActor('B', 1);
  let c = binaryActor('C', 2);
  for (const tick of [1, 2, 4, 5, 6, 8]) {
    if (tick === 5) c = binaryActor('C', 3);
    b.controller.position.z = tick;
    flush(tick, a, ...(tick < 4 ? [b, c] : [c, b]));
    const players = a.read()!.players;
    expect(players.map((p) => p.id).sort()).toEqual(['A', 'B', 'C']);
    expect(players.find((p) => p.id === 'B')!.z).toBe(tick);
    expect(players.find((p) => p.id === 'C')!.x).toBe(tick < 5 ? 2 : 3);
    expect(players.find((p) => p.id === 'B')).not.toHaveProperty('session');
  }
});
