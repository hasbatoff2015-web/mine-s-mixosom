import { describe, expect, it } from 'vitest';
import { PlayerCommandQueue } from '../server/playerCommandQueue';
import { COMMAND_QUEUE_LATENCY_BUDGET, COMMAND_QUEUE_MAX, shouldHoldMovementCommand, type PlayerCommand } from '../shared/playerCommand';
import { commandEdgeSensitive, compactContinuousCommands, mergeDroppedRange } from '../shared/commandCompaction';
import { MAX_SKIPPED_RANGES_PER_SNAPSHOT, recordDroppedRange } from '../shared/commandCompaction';
import type { PlayerSnapshot } from '../shared/protocol';
import {
  createPredictionBuffer,
  coalesceLocalSnapshot,
  discardCompactedPrediction,
  discardSkippedPredictions,
  inspectPredictedPlayer,
} from '../src/net/localPlayerPrediction';

function cmd(seq: number, extra: Partial<PlayerCommand> = {}): PlayerCommand {
  return {
    commandSeq: seq,
    clientTick: seq,
    forward: 0,
    right: 0,
    jump: false,
    sneak: false,
    sprint: false,
    descend: false,
    flySprint: false,
    yaw: 0,
    pitch: 0,
    selectedSlot: 0,
    ...extra,
  };
}

describe('PlayerCommandQueue FIFO', () => {
  it('applies one command per take and sticks the last when empty', () => {
    const queue = new PlayerCommandQueue();
    expect(queue.enqueue(cmd(1, { forward: 1 }))).toBe('ok');
    expect(queue.enqueue(cmd(2, { forward: 0 }))).toBe('ok');
    expect(queue.takeForTick()?.commandSeq).toBe(1);
    expect(queue.takeForTick()?.commandSeq).toBe(2);
    expect(queue.takeForTick()?.commandSeq).toBe(2);
    expect(queue.takeForTick()?.forward).toBe(0);
  });

  it('rejects stale and duplicate seq', () => {
    const queue = new PlayerCommandQueue();
    expect(queue.enqueue(cmd(3))).toBe('ok');
    expect(queue.enqueue(cmd(3))).toBe('duplicate');
    expect(queue.enqueue(cmd(2))).toBe('stale');
  });

  it('a paced sender clears a burst debt while an unpaced sender keeps it', () => {
    function run(paced: boolean): number[] {
      const queue = new PlayerCommandQueue();
      let seq = 1;
      for (; seq <= 6; seq += 1) queue.enqueue(cmd(seq, { forward: 1 }));
      let reported = queue.length;
      const samples: number[] = [];
      for (let tick = 0; tick < 12; tick += 1) {
        queue.takeForTick();
        const hold = paced && shouldHoldMovementCommand({
          serverQueueDepth: reported, jumpEdge: false, useEdge: false, slotChanged: false,
        });
        if (!hold) queue.enqueue(cmd(seq, { forward: 1 }));
        if (!hold) seq += 1;
        reported = queue.length;
        samples.push(queue.length);
      }
      return samples;
    }
    const paced = run(true);
    const unpaced = run(false);
    expect(paced[paced.length - 1]).toBeLessThanOrEqual(1);
    expect(Math.max(...paced.slice(6))).toBeLessThanOrEqual(2);
    expect(unpaced[unpaced.length - 1]).toBeGreaterThan(1);
  });

  it('a two-tick-late depth report still drains and then stays unpaused', () => {
    const queue = new PlayerCommandQueue();
    let seq = 1;
    for (; seq <= 6; seq += 1) queue.enqueue(cmd(seq, { forward: 1 }));
    const depths = [queue.length];
    const holds: boolean[] = [];
    for (let tick = 0; tick < 20; tick += 1) {
      queue.takeForTick();
      const reported = depths[Math.max(0, depths.length - 3)] ?? 0;
      const hold = shouldHoldMovementCommand({
        serverQueueDepth: reported, jumpEdge: false, useEdge: false, slotChanged: false,
      });
      holds.push(hold);
      if (!hold) queue.enqueue(cmd(seq++, { forward: 1 }));
      depths.push(queue.length);
    }
    expect(depths[depths.length - 1]).toBeLessThanOrEqual(1);
    expect(holds.slice(-6).some(Boolean)).toBe(false);
  });

  it('stops ordinary movement while a server queue debt remains, and still sends edges', () => {
    expect(shouldHoldMovementCommand({ serverQueueDepth: 3, jumpEdge: false, useEdge: false, slotChanged: false })).toBe(true);
    expect(shouldHoldMovementCommand({ serverQueueDepth: 1, jumpEdge: false, useEdge: false, slotChanged: false })).toBe(false);
    expect(shouldHoldMovementCommand({ serverQueueDepth: 3, jumpEdge: true, useEdge: false, slotChanged: false })).toBe(false);
    expect(shouldHoldMovementCommand({ serverQueueDepth: 3, jumpEdge: false, useEdge: true, slotChanged: false })).toBe(false);
    expect(shouldHoldMovementCommand({ serverQueueDepth: 3, jumpEdge: false, useEdge: false, slotChanged: true })).toBe(false);
  });

  it('compacts a continuous burst down to the latency budget, not the hard cap', () => {
    const queue = new PlayerCommandQueue();
    for (let seq = 1; seq <= 15; seq += 1) {
      expect(queue.enqueue(cmd(seq, { forward: 1, yaw: seq * 0.01 }))).toBe('ok');
    }
    expect(queue.length).toBeLessThanOrEqual(COMMAND_QUEUE_LATENCY_BUDGET);
    expect(queue.length).toBeLessThanOrEqual(COMMAND_QUEUE_MAX);
    expect(queue.lastCompacted).toEqual({ fromCommandSeq: 1, toCommandSeq: 15 - COMMAND_QUEUE_LATENCY_BUDGET });
    expect(queue.takeForTick()?.forward).toBe(1);
    expect(queue.peek()?.commandSeq).toBe(15 - COMMAND_QUEUE_LATENCY_BUDGET + 2);
  });

  it('keeps a jump edge at the head of a burst inside the hard cap', () => {
    const queue = new PlayerCommandQueue();
    expect(queue.enqueue(cmd(1, { jump: true }))).toBe('ok');
    for (let seq = 2; seq <= 15; seq += 1) {
      expect(queue.enqueue(cmd(seq, { forward: 1 }))).toBe('ok');
    }
    expect(queue.lastCompacted).toBeUndefined();
    expect(queue.takeForTick()?.jump).toBe(true);
    expect(queue.find(1)?.jump).toBe(true);
  });

  it('does not delete accepted jump edges when a later packet would pass the hard cap', () => {
    const queue = new PlayerCommandQueue();
    for (let seq = 1; seq <= COMMAND_QUEUE_MAX; seq += 1) {
      expect(queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }))).toBe('ok');
    }
    expect(queue.enqueue(cmd(COMMAND_QUEUE_MAX + 1, { jump: false }))).toBe('overload');
    expect(queue.enqueue(cmd(COMMAND_QUEUE_MAX + 2, { jump: true }))).toBe('overload');
    expect(queue.length).toBe(COMMAND_QUEUE_MAX);
    expect(queue.find(1)?.jump).toBe(false);
    expect(queue.find(2)?.jump).toBe(true);
    expect(queue.peek()?.commandSeq).toBe(1);
    expect(queue.wasOverloadSkipped(1)).toBe(false);
    expect(queue.wasOverloadSkipped(COMMAND_QUEUE_MAX + 1)).toBe(true);
    expect(queue.skippedRanges).toEqual([{
      fromCommandSeq: COMMAND_QUEUE_MAX + 1,
      toCommandSeq: COMMAND_QUEUE_MAX + 2,
    }]);
    expect(queue.enqueue(cmd(COMMAND_QUEUE_MAX + 2, { jump: true }))).toBe('duplicate');
    expect(queue.enqueue(cmd(COMMAND_QUEUE_MAX + 3, { jump: false }))).toBe('overload');
    expect(queue.lastEnqueuedSeq).toBe(COMMAND_QUEUE_MAX + 3);
  });
});

describe('continuous command compaction', () => {
  it('treats jump/use/mining/slot/flight as edges', () => {
    expect(commandEdgeSensitive(cmd(1), cmd(2, { jump: true }))).toBe(true);
    expect(commandEdgeSensitive(cmd(1), cmd(2, { use: true }))).toBe(true);
    expect(commandEdgeSensitive(cmd(1), cmd(2, { mining: true }))).toBe(true);
    expect(commandEdgeSensitive(cmd(1), cmd(2, { selectedSlot: 3 }))).toBe(true);
    expect(commandEdgeSensitive(cmd(1), cmd(2, { flySprint: true }))).toBe(true);
    expect(commandEdgeSensitive(
      cmd(1, { jump: true, manualJump: false }),
      cmd(2, { jump: true, manualJump: true }),
    )).toBe(true);
    expect(commandEdgeSensitive(cmd(1, { forward: 1 }), cmd(2, { forward: 0, yaw: 1 }))).toBe(false);
    expect(commandEdgeSensitive(cmd(1, { descend: false }), cmd(2, { descend: true }))).toBe(true);
    expect(commandEdgeSensitive(cmd(1, { descend: true }), cmd(2, { descend: false }))).toBe(true);
  });

  it('keeps a descend press and its release when look and walk do not change', () => {
    const items = [
      cmd(1, { descend: false, forward: 1, yaw: 0.2 }),
      cmd(2, { descend: true, forward: 1, yaw: 0.2 }),
      cmd(3, { descend: false, forward: 1, yaw: 0.2 }),
    ];
    expect(compactContinuousCommands(items)).toBeUndefined();
    expect(items.map((item) => item.descend)).toEqual([false, true, false]);
    expect(items.map((item) => item.commandSeq)).toEqual([1, 2, 3]);
  });

  it('keeps a manual-jump edge while locomotion jump stays true', () => {
    const items = [
      cmd(1, { jump: true, manualJump: false }),
      cmd(2, { jump: true, manualJump: true }),
      cmd(3, { jump: true, manualJump: false }),
    ];
    expect(compactContinuousCommands(items)).toBeUndefined();
    expect(items.map((item) => item.commandSeq)).toEqual([1, 2, 3]);
  });

  it('collapses a run of WASD/look into the newest sample', () => {
    const items = [
      cmd(1, { forward: 1, yaw: 0.1 }),
      cmd(2, { forward: 1, yaw: 0.2 }),
      cmd(3, { forward: 1, yaw: 0.3 }),
      cmd(4, { jump: true, forward: 1 }),
    ];
    const dropped = compactContinuousCommands(items, 2);
    expect(dropped).toEqual({ fromCommandSeq: 1, toCommandSeq: 2 });
    expect(items.map((item) => item.commandSeq)).toEqual([3, 4]);
    expect(items[0]?.yaw).toBe(0.3);
  });

  it('does not report a dropped range that swallows a retained edge', () => {
    const items = [
      cmd(1, { forward: 1 }),
      cmd(2, { forward: 1 }),
      cmd(3, { forward: 1 }),
      cmd(4, { jump: true, forward: 1 }),
      cmd(5, { forward: 1 }),
      cmd(6, { forward: 1 }),
      cmd(7, { forward: 1 }),
      cmd(8, { forward: 1 }),
    ];
    const dropped = compactContinuousCommands(items, COMMAND_QUEUE_LATENCY_BUDGET);
    expect(dropped).toEqual({ fromCommandSeq: 1, toCommandSeq: 2 });
    expect(items.map((item) => item.commandSeq)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(items.find((item) => item.commandSeq === 4)?.jump).toBe(true);
    expect(dropped!.toCommandSeq).toBeLessThan(4);
    const buffer = createPredictionBuffer();
    buffer.entries = [cmd(1), cmd(2), ...items].map((command) => ({
      seq: command.commandSeq,
      predTick: command.commandSeq,
      input: {
        seq: command.commandSeq,
        forward: command.forward,
        right: 0,
        jump: command.jump,
        manualJump: false,
        sneak: false,
        sprint: false,
        descend: false,
        flySprint: false,
        yaw: 0,
        pitch: 0,
        locomotion: true,
      },
      state: {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        onGround: true, sneaking: false, sprinting: false, jumpHeld: false,
        isFlying: false, flyWindowTicks: 0, flyIgnoreGroundTicks: 0,
        onLadder: false, fallDistance: 0, meleeKnockback: false,
      },
    }));
    // Discarding the reported range must leave the jump at seq 4 and the kept command 3.
    const removed = discardCompactedPrediction(buffer, dropped!.fromCommandSeq, dropped!.toCommandSeq);
    expect(removed).toBe(2);
    expect(buffer.entries.map((entry) => entry.seq)).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it('refuses to merge dropped ranges across a gap', () => {
    expect(mergeDroppedRange({ fromCommandSeq: 1, toCommandSeq: 2 }, { fromCommandSeq: 4, toCommandSeq: 6 }))
      .toBeUndefined();
    expect(mergeDroppedRange({ fromCommandSeq: 1, toCommandSeq: 2 }, { fromCommandSeq: 3, toCommandSeq: 4 }))
      .toEqual({ fromCommandSeq: 1, toCommandSeq: 4 });
  });

  it('keeps sneak, descend, manualJump, use, mining, slot, and flight edges', () => {
    const edges: Partial<PlayerCommand>[] = [
      { sneak: true },
      { descend: true },
      { jump: true, manualJump: true },
      { use: true },
      { mining: true },
      { selectedSlot: 4 },
      { vehicleForward: 1 },
      { flySprint: true },
      { sprint: true },
    ];
    for (const edge of edges) {
      const queue = new PlayerCommandQueue();
      expect(queue.enqueue(cmd(1, edge))).toBe('ok');
      for (let seq = 2; seq <= 15; seq += 1) {
        expect(queue.enqueue(cmd(seq, { forward: 1 }))).toBe('ok');
      }
      expect(queue.lastCompacted, JSON.stringify(edge)).toBeUndefined();
      expect(queue.takeForTick()).toMatchObject(edge);
    }
  });

  it('does not compact a protected pending command boundary', () => {
    const queue = new PlayerCommandQueue();
    for (let seq = 1; seq <= 6; seq += 1) queue.enqueue(cmd(seq, { forward: 1 }));
    const head = queue.peek()!.commandSeq;
    queue.protectedCommandSeqs = new Set([head]);
    for (let seq = 7; seq <= 20; seq += 1) queue.enqueue(cmd(seq, { forward: 1 }));
    expect(queue.find(head)?.commandSeq).toBe(head);
    for (const range of queue.skippedRanges) {
      expect(head < range.fromCommandSeq || head > range.toCommandSeq).toBe(true);
    }
  });
});

describe('command queue hard overload', () => {
  it('keeps a protected head and stays at the hard cap', () => {
    const queue = new PlayerCommandQueue();
    for (let seq = 1; seq <= COMMAND_QUEUE_MAX; seq += 1) {
      expect(queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }))).toBe('ok');
    }
    queue.protectedCommandSeqs = new Set([1]);
    for (let seq = COMMAND_QUEUE_MAX + 1; seq <= COMMAND_QUEUE_MAX + 40; seq += 1) {
      expect(queue.enqueue(cmd(seq, { sneak: seq % 2 === 0 }))).toBe('overload');
    }
    expect(queue.length).toBe(COMMAND_QUEUE_MAX);
    expect(queue.peek()?.commandSeq).toBe(1);
    expect(queue.find(1)?.commandSeq).toBe(1);
    expect(queue.overloadRejects).toBe(40);
    expect(queue.skippedRanges).toEqual([{
      fromCommandSeq: COMMAND_QUEUE_MAX + 1,
      toCommandSeq: COMMAND_QUEUE_MAX + 40,
    }]);
  });

  it('bounds 100 and 1000 alternating edge packets', () => {
    for (const count of [100, 1000]) {
      const queue = new PlayerCommandQueue();
      for (let seq = 1; seq <= count; seq += 1) {
        queue.enqueue(cmd(seq, { jump: seq % 2 === 0, sneak: seq % 3 === 0, use: seq % 5 === 0 }));
      }
      expect(queue.length).toBeLessThanOrEqual(COMMAND_QUEUE_MAX);
      expect(queue.length).toBe(COMMAND_QUEUE_MAX);
      expect(queue.overloadRejects).toBe(count - COMMAND_QUEUE_MAX);
      expect(queue.skippedRanges.length).toBeLessThanOrEqual(2);
      expect(queue.skippedRanges.length).toBe(1);
      expect(queue.find(1)?.commandSeq).toBe(1);
      expect(queue.find(2)?.jump).toBe(true);
      expect(queue.wasOverloadSkipped(1)).toBe(false);
    }
  });

  it('does not merge a soft prefix with a later overload skip', () => {
    const queue = new PlayerCommandQueue();
    for (let seq = 1; seq <= 6; seq += 1) queue.enqueue(cmd(seq, { forward: 1 }));
    for (let seq = 7; seq <= COMMAND_QUEUE_MAX + 20; seq += 1) {
      queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }));
    }
    expect(queue.length).toBe(COMMAND_QUEUE_MAX);
    expect(queue.skippedRanges).toHaveLength(2);
    const prefix = queue.skippedRanges[0]!;
    const overload = queue.skippedRanges[1]!;
    expect(prefix.toCommandSeq + 1).toBeLessThan(overload.fromCommandSeq);
    expect(queue.find(prefix.toCommandSeq + 1)?.commandSeq).toBe(prefix.toCommandSeq + 1);
    expect(queue.find(overload.fromCommandSeq - 1)?.commandSeq).toBe(overload.fromCommandSeq - 1);
    let keptJump = false;
    for (let seq = prefix.toCommandSeq + 1; seq < overload.fromCommandSeq; seq += 1) {
      if (queue.find(seq)?.jump === true) keptJump = true;
    }
    expect(keptJump).toBe(true);
    expect(queue.wasOverloadSkipped(prefix.toCommandSeq + 1)).toBe(false);
  });

  it('refuses an unbounded skipped-range list', () => {
    const ranges: { fromCommandSeq: number; toCommandSeq: number }[] = [];
    for (let index = 0; index < MAX_SKIPPED_RANGES_PER_SNAPSHOT; index += 1) {
      expect(recordDroppedRange(ranges, { fromCommandSeq: index * 3 + 1, toCommandSeq: index * 3 + 1 })).toBe(true);
    }
    expect(recordDroppedRange(ranges, { fromCommandSeq: 100, toCommandSeq: 100 })).toBe(false);
    expect(ranges).toHaveLength(MAX_SKIPPED_RANGES_PER_SNAPSHOT);
    expect(recordDroppedRange(ranges, { fromCommandSeq: 2, toCommandSeq: 2 })).toBe(true);
    expect(ranges).toHaveLength(MAX_SKIPPED_RANGES_PER_SNAPSHOT);
  });
});

function predictionEntries(from: number, to: number, jumpAt?: number) {
  const buffer = createPredictionBuffer();
  const entries = [];
  for (let seq = from; seq <= to; seq += 1) {
    entries.push({
      seq,
      predTick: seq,
      input: {
        seq,
        forward: 1,
        right: 0,
        jump: seq === jumpAt,
        manualJump: false,
        sneak: false,
        sprint: false,
        descend: false,
        flySprint: false,
        yaw: 0,
        pitch: 0,
        locomotion: true,
      },
      state: {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        onGround: true, sneaking: false, sprinting: false, jumpHeld: false,
        isFlying: false, flyWindowTicks: 0, flyIgnoreGroundTicks: 0,
        onLadder: false, fallDistance: 0, meleeKnockback: false,
      },
    });
  }
  buffer.entries = entries;
  return buffer;
}

describe('lossless skipped prediction ranges', () => {
  it('discards only the listed spans and keeps the commands between them', () => {
    const buffer = predictionEntries(1, 23, 10);
    const removed = discardSkippedPredictions(buffer, [
      { fromCommandSeq: 1, toCommandSeq: 3 },
      { fromCommandSeq: 21, toCommandSeq: 23 },
    ]);
    expect(removed).toBe(6);
    expect(buffer.entries.map((entry) => entry.seq)).toEqual(
      [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    );
    expect(buffer.entries.find((entry) => entry.seq === 10)?.input.jump).toBe(true);
  });

  it('keeps a jump the server retained when a fake min..max is also present', () => {
    const buffer = predictionEntries(1, 23, 10);
    inspectPredictedPlayer(buffer, {
      queueCompacted: { fromCommandSeq: 1, toCommandSeq: 23 },
      queueSkippedRanges: [
        { fromCommandSeq: 1, toCommandSeq: 3 },
        { fromCommandSeq: 21, toCommandSeq: 23 },
      ],
    } as unknown as PlayerSnapshot);
    expect(buffer.entries.map((entry) => entry.seq)).toEqual(
      [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    );
    expect(buffer.entries.find((entry) => entry.seq === 10)?.input.jump).toBe(true);
  });

  it('discards exact ranges and the overflow suffix without a false min..max', () => {
    const buffer = predictionEntries(1, 40, 18);
    inspectPredictedPlayer(buffer, {
      queueCompacted: { fromCommandSeq: 1, toCommandSeq: 35 },
      queueSkippedRanges: [
        { fromCommandSeq: 1, toCommandSeq: 3 },
        { fromCommandSeq: 10, toCommandSeq: 12 },
        { fromCommandSeq: 17, toCommandSeq: 17 },
        { fromCommandSeq: 19, toCommandSeq: 19 },
        { fromCommandSeq: 21, toCommandSeq: 21 },
        { fromCommandSeq: 23, toCommandSeq: 23 },
        { fromCommandSeq: 25, toCommandSeq: 25 },
        { fromCommandSeq: 27, toCommandSeq: 27 },
      ],
      queueSkippedOverflow: { fromCommandSeq: 30, toCommandSeq: 35 },
    } as unknown as PlayerSnapshot);
    expect(buffer.entries.map((entry) => entry.seq)).toEqual([
      4, 5, 6, 7, 8, 9,
      13, 14, 15, 16,
      18, 20, 22, 24, 26, 28, 29,
      36, 37, 38, 39, 40,
    ]);
    expect(buffer.entries.find((entry) => entry.seq === 18)?.input.jump).toBe(true);
  });
});

/** Fill 32 edges, then alternate reject/accept until the exact notify list is full. */
function openRejectSuffix(queue: PlayerCommandQueue): number {
  for (let seq = 1; seq <= COMMAND_QUEUE_MAX; seq += 1) {
    expect(queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }))).toBe('ok');
  }
  let seq = COMMAND_QUEUE_MAX + 1;
  while (queue.skippedRanges.length < MAX_SKIPPED_RANGES_PER_SNAPSHOT) {
    expect(queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }))).toBe('overload');
    seq += 1;
    queue.takeForTick();
    expect(queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }))).toBe('ok');
    seq += 1;
  }
  return seq;
}

describe('skipped-range overflow suffix', () => {
  it('keeps the 9th disjoint skip in one suffix instead of dropping it', () => {
    const queue = new PlayerCommandQueue();
    const ninth = openRejectSuffix(queue);
    expect(queue.skippedRanges).toHaveLength(MAX_SKIPPED_RANGES_PER_SNAPSHOT);
    expect(queue.enqueue(cmd(ninth, { jump: ninth % 2 === 0 }))).toBe('overload');
    expect(queue.skippedRanges).toHaveLength(MAX_SKIPPED_RANGES_PER_SNAPSHOT);
    expect(queue.skippedOverflow).toEqual({ fromCommandSeq: ninth, toCommandSeq: ninth });
    expect(queue.isQueued(ninth)).toBe(false);
    expect(queue.wasOverloadSkipped(ninth)).toBe(true);
    expect(queue.enqueue(cmd(ninth, { jump: true }))).toBe('duplicate');
  });

  it('refuses later commands into the same suffix even after a slot frees', () => {
    const queue = new PlayerCommandQueue();
    const ninth = openRejectSuffix(queue);
    expect(queue.enqueue(cmd(ninth, { jump: false }))).toBe('overload');
    queue.takeForTick();
    expect(queue.length).toBeLessThan(COMMAND_QUEUE_MAX);
    expect(queue.enqueue(cmd(ninth + 1, { jump: true }))).toBe('overload');
    expect(queue.enqueue(cmd(ninth + 2, { jump: false }))).toBe('overload');
    expect(queue.enqueue(cmd(ninth + 3, { jump: true }))).toBe('overload');
    expect(queue.skippedOverflow).toEqual({ fromCommandSeq: ninth, toCommandSeq: ninth + 3 });
    expect(queue.isQueued(ninth)).toBe(false);
    expect(queue.isQueued(ninth + 1)).toBe(false);
    expect(queue.isQueued(ninth + 3)).toBe(false);
    expect(queue.length).toBeLessThanOrEqual(COMMAND_QUEUE_MAX);
  });

  it('admits again after the notification flush and still classifies the suffix', () => {
    const queue = new PlayerCommandQueue();
    const ninth = openRejectSuffix(queue);
    expect(queue.enqueue(cmd(ninth, { jump: false }))).toBe('overload');
    queue.takeForTick();
    queue.clearNotifiedSkips();
    expect(queue.skippedOverflow).toBeUndefined();
    expect(queue.skippedRanges).toHaveLength(0);
    expect(queue.enqueue(cmd(ninth + 1, { jump: true }))).toBe('ok');
    expect(queue.isQueued(ninth + 1)).toBe(true);
    expect(queue.wasOverloadSkipped(ninth)).toBe(true);
    expect(queue.wasOverloadSkipped(ninth + 1)).toBe(false);
  });

  it('clears the suffix on teleport without rewinding the seq high-water', () => {
    const queue = new PlayerCommandQueue();
    const ninth = openRejectSuffix(queue);
    expect(queue.enqueue(cmd(ninth, { jump: false }))).toBe('overload');
    const highWater = queue.lastEnqueuedSeq;
    queue.discardQueuedMovement();
    expect(queue.length).toBe(0);
    expect(queue.skippedOverflow).toBeUndefined();
    expect(queue.skippedRanges).toHaveLength(0);
    expect(queue.wasOverloadSkipped(ninth)).toBe(false);
    expect(queue.lastEnqueuedSeq).toBe(highWater);
    expect(queue.enqueue(cmd(highWater, { jump: false }))).toBe('duplicate');
    expect(queue.enqueue(cmd(highWater + 1, { forward: 1 }))).toBe('ok');
  });

  it('keeps a 1000-command accept/reject pattern bounded and lossless', () => {
    const queue = new PlayerCommandQueue();
    const rejected: number[] = [];
    const started = performance.now();
    for (let seq = 1; seq <= 32; seq += 1) queue.enqueue(cmd(seq, { jump: seq % 2 === 0 }));
    for (let seq = 33; seq <= 1032; seq += 1) {
      const status = queue.enqueue(cmd(seq, { jump: seq % 2 === 0, sneak: seq % 3 === 0 }));
      if (status === 'overload') rejected.push(seq);
      if (seq % 2 === 0) queue.takeForTick();
    }
    expect(performance.now() - started).toBeLessThan(250);
    expect(queue.length).toBeLessThanOrEqual(COMMAND_QUEUE_MAX);
    expect(queue.skippedRanges.length).toBeLessThanOrEqual(MAX_SKIPPED_RANGES_PER_SNAPSHOT);
    expect(rejected.length).toBeGreaterThan(8);
    const overflow = queue.skippedOverflow;
    expect(overflow).toBeDefined();
    for (const seq of rejected) {
      const inRange = queue.skippedRanges.some(
        (range) => seq >= range.fromCommandSeq && seq <= range.toCommandSeq,
      );
      const inSuffix = seq >= overflow!.fromCommandSeq && seq <= overflow!.toCommandSeq;
      expect(inRange || inSuffix).toBe(true);
      expect(queue.isQueued(seq)).toBe(false);
      expect(queue.wasOverloadSkipped(seq)).toBe(true);
    }
    for (let seq = overflow!.fromCommandSeq; seq <= overflow!.toCommandSeq; seq += 1) {
      expect(queue.isQueued(seq)).toBe(false);
    }
  });
});

describe('multiple local states between two fixed steps', () => {
  it('coalesces exact one-shot skips including overflow while keeping the jump and latest KB state', () => {
    const buffer = predictionEntries(1, 40, 18);
    let local: PlayerSnapshot | undefined;
    for (let seq = 1; seq <= 23; seq += 2) {
      local = coalesceLocalSnapshot(buffer, local, {
        movementEpoch: 4, queueSkippedRanges: [{ fromCommandSeq: seq, toCommandSeq: seq }],
        queueSkippedOverflow: { fromCommandSeq: 30, toCommandSeq: 35 },
      } as unknown as PlayerSnapshot);
    }
    const newest = { movementEpoch: 4, meleeKnockback: true } as PlayerSnapshot;
    local = coalesceLocalSnapshot(buffer, local, newest);
    inspectPredictedPlayer(buffer, local);
    expect(buffer.entries.map(e => e.seq)).toEqual([
      2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 25, 26, 27, 28, 29, 36, 37, 38, 39, 40,
    ]);
    expect(buffer.entries.find(e => e.seq === 18)?.input.jump).toBe(true);
    expect(local.meleeKnockback).toBe(true);
    expect(newest.queueSkippedRanges).toBeUndefined();
  });

  it('drops earlier skips on epoch change and never carries an old ACK or impulse', () => {
    const buffer = predictionEntries(1, 10, 4);
    const old = { movementEpoch: 1, ackCommandSeq: 1, meleeKnockback: true,
      queueCompacted: { fromCommandSeq: 2, toCommandSeq: 3 } } as PlayerSnapshot;
    const latest = { movementEpoch: 2, ackCommandSeq: 7, meleeKnockback: false } as PlayerSnapshot;
    expect(coalesceLocalSnapshot(buffer, old, latest)).toBe(latest);
  });
});
