import { describe, expect, it } from 'vitest';
import {
  COMBAT_HISTORY_TICKS,
  MAX_PVP_REWIND_TICKS,
  combatPoseAtTick,
  combatPoseForCommand,
  recordCombatPose,
  presentedAttackPose,
  rewindCombatPose,
  type CombatPoseSample,
} from '../server/combatPoseHistory';

function sample(serverTick: number, commandSeq = serverTick, x = serverTick): CombatPoseSample {
  return {
    serverTick,
    commandSeq,
    commandBoundary: true,
    eyeX: x,
    eyeY: 1.62,
    eyeZ: 0,
    positionX: x,
    positionY: 0,
    positionZ: 0,
    yaw: 0,
    pitch: 0,
    selectedSlot: 0,
    aabb: { minX: x - 0.3, minY: 0, minZ: -0.3, maxX: x + 0.3, maxY: 1.8, maxZ: 0.3 },
    dead: false,
    fallDistance: 0,
    onGround: true,
    sprinting: false,
    inWater: false,
    onLadder: false,
    riding: false,
  };
}

describe('authoritative combat pose history', () => {
  it('is bounded independently from the five-tick accepted rewind', () => {
    expect(COMBAT_HISTORY_TICKS).toBeGreaterThanOrEqual(10);
    expect(MAX_PVP_REWIND_TICKS).toBe(5);
    const history: CombatPoseSample[] = [];
    for (let tick = 1; tick <= 20; tick += 1) recordCombatPose(history, sample(tick));
    expect(history).toHaveLength(COMBAT_HISTORY_TICKS);
    expect(history[0]?.serverTick).toBe(20 - COMBAT_HISTORY_TICKS + 1);
  });

  it('resolves only the authoritative dequeue boundary for commandSeq', () => {
    const history = [
      sample(10, 7, 1),
      { ...sample(11, 7, 2), commandBoundary: false },
    ];
    expect(combatPoseForCommand(history, 7)?.eyeX).toBe(1);
    expect(combatPoseForCommand([{ ...history[1]!, commandBoundary: false }], 7)).toBeUndefined();
  });

  it('interpolates a fractional authoritative target AABB', () => {
    const history = [sample(10, 1, 0), sample(11, 2, 2)];
    const rewound = rewindCombatPose(history, 10.5, 12);
    expect(rewound?.aabb.minX).toBeCloseTo(0.7);
    expect(rewound?.resolvedTick).toBe(10.5);
    expect(rewound?.rewindTicks).toBe(1.5);
  });

  it('rejects requests older than five ticks and any future tick', () => {
    const history = Array.from({ length: 8 }, (_, index) => sample(10 + index));
    expect(rewindCombatPose(history, 11.99, 17)).toBeUndefined();
    expect(rewindCombatPose(history, 17.01, 17)).toBeUndefined();
    expect(rewindCombatPose(history, 12, 17)?.rewindTicks).toBe(5);
  });

  it('does not interpolate a pose across a movement epoch', () => {
    const history = [
      { ...sample(10, 1, 10), movementEpoch: 0 },
      { ...sample(11, 2, 100), movementEpoch: 1 },
    ];
    expect(combatPoseAtTick(history, 10.5)).toBeUndefined();
    expect(rewindCombatPose(history, 10.5, 12)).toBeUndefined();
    expect(rewindCombatPose(history, 11, 12)?.aabb.minX).toBeCloseTo(99.7);
  });
});

describe('presented attack eye', () => {
  const identity = { connectionId: 'live', lifeEpoch: 1, dimension: 'overworld', movementEpoch: 2, gamemodeEpoch: 4 };
  const a = { ...sample(25, 6, 1), ...identity };
  const b = { ...sample(26, 7, 1.35), ...identity, positionY: 0.4, eyeY: 1.7 };
  const c = { ...sample(27, 8, 1.7), ...identity, sprinting: true, fallDistance: 1 };

  it('uses the displayed stance and leaves the combat state of C intact', () => {
    const pose = presentedAttackPose([a, b, c], c, 0.5, identity)!;
    expect(pose.eyeX).toBeCloseTo(1.175);
    expect(pose.eyeY).toBeCloseTo(1.5);
    expect(pose).toMatchObject({ commandSeq: 8, positionX: 1.7, sprinting: true, fallDistance: 1 });
    expect(c.eyeX).toBe(1.7);
  });

  it('never brackets across sticky inputs, gaps or any lifecycle transition', () => {
    for (const patch of [
      { connectionId: 'old' }, { dimension: 'nether' }, { lifeEpoch: 0 }, { movementEpoch: 1 },
      { gamemodeEpoch: 3 }, { dead: true }, { commandBoundary: false }, { commandSeq: 12 }, { serverTick: 24 },
    ]) {
      expect(presentedAttackPose([{ ...a, ...patch }, b, c], c, 0.5, identity)).toBeUndefined();
      expect(presentedAttackPose([a, { ...b, ...patch }, c], c, 0.5, identity)).toBeUndefined();
    }
  });
});
