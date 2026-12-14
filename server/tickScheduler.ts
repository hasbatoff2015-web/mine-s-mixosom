import { MAX_CATCH_UP_TICKS, MAX_FRAME_DELTA } from '../src/core/constants';
import { advanceFixedStep } from '../src/core/fixedStep';

export interface GameplayTickDue {
  readonly ticks: number;
  readonly nextAccumulator: number;
  readonly elapsed: number;
  readonly droppedSeconds: number;
  readonly droppedTicks: number;
}

/**
 * Same catch-up rule as the client `advanceFixedStep`: convert wall time into
 * a bounded number of 20 TPS steps. Does not change FIXED_DT or tick rate.
 */
export function gameplayTicksDue(
  accumulatorSeconds: number,
  rawElapsedSeconds: number,
  dt: number,
  maxFrameDelta = MAX_FRAME_DELTA,
  maxTicks = MAX_CATCH_UP_TICKS,
): GameplayTickDue {
  const step = advanceFixedStep(accumulatorSeconds, rawElapsedSeconds, dt, maxFrameDelta, maxTicks);
  const droppedTicks = dt > 0 ? Math.round(step.droppedSeconds / dt) : 0;
  return {
    ticks: step.ticks,
    nextAccumulator: step.nextAccumulator,
    elapsed: step.elapsed,
    droppedSeconds: step.droppedSeconds,
    droppedTicks,
  };
}

export interface TickSlotSchedule {
  readonly nextSlotAt: number;
  readonly waitMs: number;
}

/**
 * Anchor to the next unconsumed fixed step. Node truncates fractional waits.
 * An early callback must retry the same deadline. If work runs past it,
 * yield to I/O and let gameplayTicksDue bound catch-up on the next turn.
 */
export function scheduleNextTickSlot(
  started: number,
  now: number,
  tickMs: number,
  accumulatorSeconds: number,
): TickSlotSchedule {
  const nextSlotAt = started + tickMs - accumulatorSeconds * 1000;
  return { nextSlotAt, waitMs: Math.max(1, Math.ceil(nextSlotAt - now)) };
}

export interface SimulatedServerLoop {
  readonly outerLoops: number;
  readonly physicsTicks: number;
  readonly snapshots: number;
  readonly catchUpLoops: number;
  readonly droppedTicks: number;
}

/**
 * Deterministic outer-loop accounting. `drift` is the old `setTimeout(tickMs - work)`
 * schedule; `absolute` is `scheduleNextTickSlot`.
 */
export function simulateServerOuterLoop(options: {
  readonly seconds: number;
  readonly tickMs?: number;
  readonly dt?: number;
  readonly workMs?: number;
  readonly timeoutSlackMs?: number;
  readonly mode: 'drift' | 'absolute';
}): SimulatedServerLoop {
  const tickMs = options.tickMs ?? 50;
  const dt = options.dt ?? tickMs / 1000;
  const workMs = options.workMs ?? 5;
  const slack = options.timeoutSlackMs ?? 4;
  const end = options.seconds * 1000;
  let now = 0;
  let lastWall = 0;
  let acc = 0;
  let outerLoops = 0;
  let physicsTicks = 0;
  let snapshots = 0;
  let catchUpLoops = 0;
  let droppedTicks = 0;
  now = tickMs + slack;
  while (now <= end + 1e-9) {
    const due = gameplayTicksDue(acc, (now - lastWall) / 1000, dt);
    lastWall = now;
    acc = due.nextAccumulator;
    droppedTicks += due.droppedTicks;
    if (due.ticks > 0) {
      physicsTicks += due.ticks;
      snapshots += 1;
      if (due.ticks > 1) catchUpLoops += 1;
    }
    outerLoops += 1;
    const afterWork = now + workMs;
    if (options.mode === 'drift') {
      const wait = Math.max(0, tickMs - workMs);
      now = afterWork + wait + slack;
    } else {
      const planned = scheduleNextTickSlot(now, afterWork, tickMs, acc);
      now = afterWork + planned.waitMs + slack;
    }
  }
  return { outerLoops, physicsTicks, snapshots, catchUpLoops, droppedTicks };
}
