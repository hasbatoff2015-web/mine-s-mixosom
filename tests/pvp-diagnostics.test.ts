import { describe, expect, it } from 'vitest';
import {
  PVP_DIAG_ATTACK_RING_CAP,
  PVP_DIAG_PENDING_CAP,
  PVP_DIAG_RECONCILE_RING_CAP,
  PvpDiagnosticsCollector,
} from '../src/net/pvpDiagnostics';
import {
  classifyRewindFailure,
  MAX_PVP_REWIND_TICKS,
  recordCombatPose,
  type CombatPoseSample,
} from '../server/combatPoseHistory';
import { AnarchyClient } from '../src/net/AnarchyClient';

function samplePose(serverTick: number, movementEpoch = 0): CombatPoseSample {
  return {
    serverTick,
    commandSeq: serverTick,
    commandBoundary: true,
    movementEpoch,
    eyeX: 0,
    eyeY: 11.62,
    eyeZ: 0,
    positionX: 0,
    positionY: 10,
    positionZ: 0,
    yaw: 0,
    pitch: 0,
    selectedSlot: 0,
    dead: false,
    fallDistance: 0,
    onGround: true,
    sprinting: false,
    inWater: false,
    onLadder: false,
    riding: false,
    aabb: { minX: -0.3, minY: 10, minZ: -0.3, maxX: 0.3, maxY: 11.8, maxZ: 0.3 },
  };
}

describe('PvP session diagnostics', () => {
  it('stays inert when disabled by default', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: false });
    diag.noteAttackAttempt({ actionSeq: 1, commandSeq: 10, sent: true, targetId: 'victim-1', now: 100 });
    diag.noteAttackResponse({
      actionSeq: 1,
      ok: true,
      combat: { result: 'hit', rewindTicks: 2, pendingTicks: 1 },
      now: 145,
    });
    diag.noteRtt(42);
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'xz',
      error: { xz: 0.3, y: 0, speed: 0.2, distSq: 0.09 },
      snapshotMeleeKnockback: true,
      now: 150,
    });

    const report = diag.snapshot(200);
    expect(report.enabled).toBe(false);
    expect(report.attacks.attempts).toBe(0);
    expect(report.attacks.sent).toBe(0);
    expect(report.attacks.responses).toBe(0);
    expect(report.movement.corrections).toBe(0);
    expect(report.timing.rttMs.count).toBe(0);
    expect(report.recentAttacks).toHaveLength(0);
    expect(report.recentReconciles).toHaveLength(0);
  });

  it('tracks cumulative attack outcomes, staleReason breakdown, and strictly local/server-tick timings', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(1000);

    const outcomes: Array<{
      readonly ok: boolean;
      readonly reason?: string;
      readonly result?:
        | 'hit'
        | 'miss'
        | 'immune'
        | 'blocked'
        | 'occluded'
        | 'out_of_reach'
        | 'stale'
        | 'pending_timeout'
        | 'command_overload';
      readonly staleReason?:
        | 'target_pose_too_old'
        | 'command_boundary_missing'
        | 'target_epoch_changed';
      readonly targetId?: string;
      readonly rewindTicks?: number;
      readonly pendingTicks?: number;
      readonly latencyMs: number;
    }> = [
      { ok: true, result: 'hit', targetId: 'victim-alpha', rewindTicks: 2.0, pendingTicks: 1, latencyMs: 35 },
      { ok: true, result: 'miss', targetId: undefined, latencyMs: 28 },
      { ok: true, result: 'immune', targetId: 'victim-alpha', rewindTicks: 1.5, pendingTicks: 0, latencyMs: 40 },
      { ok: true, result: 'blocked', targetId: 'victim-alpha', rewindTicks: 2.2, pendingTicks: 1, latencyMs: 42 },
      { ok: true, result: 'occluded', targetId: 'victim-alpha', rewindTicks: 2.0, pendingTicks: 0, latencyMs: 38 },
      { ok: true, result: 'out_of_reach', targetId: 'victim-alpha', rewindTicks: 1.8, pendingTicks: 0, latencyMs: 39 },
      { ok: false, reason: 'stale', result: 'stale', staleReason: 'target_pose_too_old', targetId: 'victim-alpha', latencyMs: 60 },
      { ok: false, reason: 'stale', result: 'stale', staleReason: 'command_boundary_missing', targetId: 'victim-alpha', latencyMs: 55 },
      { ok: false, reason: 'stale', result: 'stale', staleReason: 'target_epoch_changed', targetId: 'victim-alpha', latencyMs: 50 },
      { ok: false, reason: 'pending_timeout', result: 'pending_timeout', targetId: 'victim-alpha', pendingTicks: 5, latencyMs: 260 },
      { ok: false, reason: 'command_overload', result: 'command_overload', targetId: 'victim-alpha', latencyMs: 48 },
      { ok: false, reason: 'duplicate', targetId: 'victim-alpha', latencyMs: 12 },
    ];

    let now = 1100;
    outcomes.forEach((entry, idx) => {
      const actionSeq = idx + 1;
      const commandSeq = 100 + idx;
      diag.noteAttackAttempt({
        actionSeq,
        commandSeq,
        sent: true,
        ...(entry.targetId ? { targetId: entry.targetId } : {}),
        requestedRenderTick: 50 + idx,
        now,
      });
      diag.noteAttackResponse({
        actionSeq,
        ok: entry.ok,
        ...(entry.reason ? { reason: entry.reason } : {}),
        ...(entry.result ? {
          combat: {
            result: entry.result,
            ...(entry.staleReason ? { staleReason: entry.staleReason } : {}),
            ...(entry.rewindTicks !== undefined ? { rewindTicks: entry.rewindTicks } : {}),
            ...(entry.pendingTicks !== undefined ? { pendingTicks: entry.pendingTicks } : {}),
            receivedServerTick: 52 + idx,
          },
        } : {}),
        now: now + entry.latencyMs,
      });
      now += 100;
    });

    diag.noteRtt(44);
    diag.noteRtt(52);
    diag.noteCameraEyeSample({
      eye: { x: 1, y: 11.62, z: 2 },
      camera: { x: 1.05, y: 11.64, z: 2.0 },
      lookDivergenceRad: 0.015,
    });
    diag.noteRemoteInterpSample({
      snapshotsPerSecond: 20,
      serverTick: 65,
      bufferDepth: 4,
      bufferDepthMs: 150,
      bufferTargetDepth: 3,
      sampleCount: 4,
      interArrivalMs: 50,
      jitterMs: 4,
      jitterP50Ms: 3,
      jitterP95Ms: 8,
      lateSnapshotsPerSecond: 0,
      maxVisualStep: 0.2,
      velocityContinuity: 1,
      renderDelayMs: 95,
      recovering: false,
      recoveryMs: 0,
      underflowsPerSecond: 0,
      extrapolationMs: 0,
      extrapolationEventsPerSecond: 0,
      staleSnapshotsPerSecond: 0,
      renderTick: 63.1,
      mode: 'interpolate',
      latestReceivedAt: now,
    });
    diag.noteServerSessionDiag({
      commandQueue: 3,
      pendingMelee: 2,
      commandQueueCompacted: 1,
      commandQueueOverload: 0,
    });

    const report = diag.snapshot(now);
    expect(report.attacks.attempts).toBe(outcomes.length);
    expect(report.attacks.sent).toBe(outcomes.length);
    expect(report.attacks.responses).toBe(outcomes.length);
    expect(report.attacks.inFlight).toBe(0);
    expect(report.attacks.noTarget).toBe(1);
    expect(report.attacks.results.hit).toBe(1);
    expect(report.attacks.results.miss).toBe(1);
    expect(report.attacks.results.immune).toBe(1);
    expect(report.attacks.results.blocked).toBe(1);
    expect(report.attacks.results.occluded).toBe(1);
    expect(report.attacks.results.out_of_reach).toBe(1);
    expect(report.attacks.results.stale).toBe(3);
    expect(report.attacks.results.pending_timeout).toBe(1);
    expect(report.attacks.results.command_overload).toBe(1);
    expect(report.attacks.results.duplicate).toBe(1);
    expect(report.attacks.staleReasons).toEqual({
      target_pose_too_old: 1,
      command_boundary_missing: 1,
      target_epoch_changed: 1,
    });

    expect(report.timing.rttMs.count).toBe(2);
    expect(report.timing.rttMs.avg).toBeCloseTo(48, 5);
    expect(report.timing.attackResponseMs.count).toBe(outcomes.length);
    expect(report.timing.rewindTicks.count).toBeGreaterThanOrEqual(5);
    expect(report.timing.pendingTicks.max).toBe(5);
    expect(report.cameraEye.offsetXz.max).toBeCloseTo(0.05, 5);
    expect(report.remoteInterp.renderDelayMs.last).toBe(95);
    expect(report.serverQueue.maxDepth).toBe(3);
    expect(report.serverQueue.maxPendingMelee).toBe(2);

    const hud = diag.formatHud();
    expect(hud).toContain('PvP ON att=12 sent=12 resp=12');
    expect(hud).toContain('hit=1');
    expect(hud).toContain('stale=3');
    expect(hud).toContain('rtt=');

    const json = diag.toJson(0);
    const parsed = JSON.parse(json) as { schemaVersion: number; attacks: { results: { hit: number } } };
    expect(parsed.schemaVersion).toBe(3);
    expect(parsed.attacks.results.hit).toBe(1);
    expect(json).not.toContain('sessionToken');
    expect(json).not.toContain('Authorization');
    expect(json).not.toContain('victim-alpha'); // sanitized to 8 chars max
  });

  it('tracks knockback impulses and post-knockback XZ corrections, and resets cleanly', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(500);

    // Initial KB impulse arrives on tick 10
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'speed',
      error: { xz: 0.0, y: 0.0, speed: 0.56, distSq: 0 },
      serverTick: 10,
      ackSeq: 10,
      predictedMeleeKnockback: false,
      snapshotMeleeKnockback: true,
      now: 550,
    });
    // Subsequent post-KB XZ divergence on tick 11
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'xz',
      error: { xz: 0.346, y: 0.0, speed: 0.25, distSq: 0.346 * 0.346 },
      serverTick: 11,
      ackSeq: 11,
      predictedMeleeKnockback: false,
      snapshotMeleeKnockback: true,
      now: 600,
    });
    // Clean tick 12
    diag.noteReconcile({
      kind: 'accepted',
      rejectReason: 'none',
      error: { xz: 0, y: 0, speed: 0, distSq: 0 },
      serverTick: 12,
      ackSeq: 12,
      predictedMeleeKnockback: true,
      snapshotMeleeKnockback: false,
      now: 650,
    });

    const report = diag.snapshot(700);
    expect(report.movement.knockbackImpulses).toBe(1);
    expect(report.movement.postKnockbackCorrections).toBe(1);
    expect(report.movement.postKnockbackXzCorrections).toBe(1);
    expect(report.movement.maxPostKnockbackErrorXz).toBeCloseTo(0.346, 5);
    expect(report.movement.corrections).toBe(2);
    expect(report.movement.accepts).toBe(1);

    diag.reset(800);
    const afterReset = diag.snapshot(850);
    expect(afterReset.movement.knockbackImpulses).toBe(0);
    expect(afterReset.movement.postKnockbackXzCorrections).toBe(0);
    expect(afterReset.movement.corrections).toBe(0);
    expect(afterReset.recentReconciles).toHaveLength(0);
  });

  it('counts each melee knockback sequence even while the boolean stays true', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(0);
    const base = {
      kind: 'accepted' as const,
      rejectReason: 'none' as const,
      error: { xz: 0, y: 0, speed: 0, distSq: 0 },
      snapshotMeleeKnockback: true,
    };
    diag.noteReconcile({ ...base, snapshotMeleeKnockbackSeq: 1, serverTick: 1 });
    diag.noteReconcile({ ...base, snapshotMeleeKnockbackSeq: 1, serverTick: 2 });
    diag.noteReconcile({ ...base, snapshotMeleeKnockbackSeq: 3, serverTick: 3 });
    const report = diag.snapshot(10);
    expect(report.movement.knockbackImpulses).toBe(2);
    expect(report.movement.knockbackImpulsesBasis).toBe('melee_knockback_seq');
  });

  it('bounds memory and remains fast under high click frequency (5000 rapid clicks)', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(0);

    const start = performance.now();
    for (let i = 1; i <= 5000; i += 1) {
      diag.noteAttackAttempt({
        actionSeq: i,
        commandSeq: Math.floor(i / 4),
        sent: true,
        targetId: 'target-0001',
        requestedRenderTick: i * 0.25,
        now: i * 10,
      });
      if (i % 5 !== 0) {
        diag.noteAttackResponse({
          actionSeq: i,
          ok: true,
          combat: { result: i % 2 === 0 ? 'hit' : 'immune', rewindTicks: 1.5, pendingTicks: 0 },
          now: i * 10 + 35,
        });
      }
      if (i % 20 === 0) {
        diag.noteReconcile({
          kind: 'corrected',
          rejectReason: 'xz',
          error: { xz: 0.02, y: 0, speed: 0.01, distSq: 0.0004 },
          serverTick: i,
          ackSeq: i,
          now: i * 10 + 40,
        });
      }
    }
    const elapsedMs = performance.now() - start;

    const report = diag.snapshot(60_000);
    expect(report.attacks.attempts).toBe(5000);
    expect(report.attacks.responses).toBe(4000);
    expect(report.attacks.inFlight).toBeLessThanOrEqual(PVP_DIAG_PENDING_CAP);
    expect(report.attacks.unansweredEvicted).toBeGreaterThan(900);
    expect(report.recentAttacks.length).toBeLessThanOrEqual(PVP_DIAG_ATTACK_RING_CAP);
    expect(report.recentReconciles.length).toBeLessThanOrEqual(PVP_DIAG_RECONCILE_RING_CAP);
    expect(elapsedMs).toBeLessThan(250);
  });

  it('classifies rewind failure causes accurately', () => {
    const history: CombatPoseSample[] = [];
    expect(classifyRewindFailure(history, 10, 12)).toBe('target_pose_unavailable');

    recordCombatPose(history, samplePose(10, 1));
    recordCombatPose(history, samplePose(11, 1));
    recordCombatPose(history, samplePose(12, 2));

    expect(classifyRewindFailure(history, 15, 12)).toBe('target_pose_future');
    expect(classifyRewindFailure(history, 12 - MAX_PVP_REWIND_TICKS - 1, 12)).toBe('target_pose_too_old');
    expect(classifyRewindFailure(history, 10.5, 12)).toBe('target_epoch_changed');
    expect(classifyRewindFailure(history, 9, 12)).toBe('target_pose_unavailable');
  });

  it('accurately tracks notSent, disconnect flushing, and unmatched responses after reset', () => {
    const client = new AnarchyClient();
    // Socket is not connected: send() returns false without throwing.
    expect(client.send({
      type: 'attack',
      actionSeq: 1,
      commandSeq: 1,
      yaw: 0,
      pitch: 0,
    })).toBe(false);

    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(1000);

    // 1. Closed socket attempt: sent=false must not enter pending/inFlight
    diag.noteAttackAttempt({
      actionSeq: 1,
      commandSeq: 10,
      sent: false,
      targetId: 'victim-1',
      now: 1010,
    });
    let report = diag.snapshot(1020);
    expect(report.attacks.attempts).toBe(1);
    expect(report.attacks.sent).toBe(0);
    expect(report.attacks.notSent).toBe(1);
    expect(report.attacks.inFlight).toBe(0);
    expect(report.recentAttacks.at(-1)?.result).toBe('not_sent');

    // 2. Two attacks sent, then socket disconnects before responses arrive
    diag.noteAttackAttempt({ actionSeq: 2, commandSeq: 11, sent: true, targetId: 'victim-1', now: 1030 });
    diag.noteAttackAttempt({ actionSeq: 3, commandSeq: 12, sent: true, targetId: 'victim-1', now: 1040 });
    expect(diag.snapshot(1050).attacks.inFlight).toBe(2);

    diag.noteDisconnected(1080);
    report = diag.snapshot(1090);
    expect(report.attacks.sent).toBe(2);
    expect(report.attacks.inFlight).toBe(0);
    expect(report.attacks.disconnectedPending).toBe(2);
    expect(report.recentAttacks.slice(-2).map((entry) => entry.result)).toEqual(['disconnected', 'disconnected']);

    // 3. Reconnect / reset, then a stale response arrives for an actionSeq not in pendingBySeq
    diag.reset(2000);
    diag.noteAttackResponse({
      actionSeq: 99,
      ok: true,
      combat: { result: 'hit', rewindTicks: 1, pendingTicks: 0 },
      now: 2050,
    });
    report = diag.snapshot(2060);
    expect(report.attacks.attempts).toBe(0);
    expect(report.attacks.sent).toBe(0);
    expect(report.attacks.responses).toBe(1);
    expect(report.attacks.unmatchedResponses).toBe(1);
    expect(report.attacks.inFlight).toBe(0);
  });

  it('counts repeated mid-air knockback impulses without misclassifying them as post-KB corrections', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(1000);

    // Baseline normal tick with hurtSeq=0
    diag.noteReconcile({
      kind: 'accepted',
      rejectReason: 'none',
      error: { xz: 0, y: 0, speed: 0, distSq: 0 },
      serverTick: 9,
      ackSeq: 9,
      predictedMeleeKnockback: false,
      snapshotMeleeKnockback: false,
      hurtSeq: 0,
      now: 1050,
    });
    // Hit #1: meleeKnockback false->true edge, hurtSeq=1
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'speed',
      error: { xz: 0, y: 0, speed: 8.0, distSq: 0 },
      serverTick: 10,
      ackSeq: 10,
      predictedMeleeKnockback: false,
      snapshotMeleeKnockback: true,
      hurtSeq: 1,
      now: 1100,
    });
    // Non-knockback hurt (e.g. fire tick) while airborne: hurtSeq advances, no correction -> must NOT inflate kbImpulses
    diag.noteReconcile({
      kind: 'accepted',
      rejectReason: 'none',
      error: { xz: 0, y: 0, speed: 0, distSq: 0 },
      serverTick: 11,
      ackSeq: 11,
      predictedMeleeKnockback: true,
      snapshotMeleeKnockback: true,
      hurtSeq: 2,
      now: 1150,
    });
    // Hit #2 while STILL airborne (snapshotMeleeKnockback remains true, hurtSeq=3, velocity impulse correction)
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'speed',
      error: { xz: 0, y: 0, speed: 7.5, distSq: 0 },
      serverTick: 12,
      ackSeq: 12,
      predictedMeleeKnockback: true,
      snapshotMeleeKnockback: true,
      hurtSeq: 3,
      now: 1200,
    });
    // Genuine post-KB XZ divergence while airborne (no new hurtSeq) -> MUST count as postKnockbackCorrection
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'xz',
      error: { xz: 0.25, y: 0, speed: 0.1, distSq: 0.0625 },
      serverTick: 13,
      ackSeq: 13,
      predictedMeleeKnockback: true,
      snapshotMeleeKnockback: true,
      hurtSeq: 3,
      now: 1250,
    });

    const report = diag.snapshot(1300);
    expect(report.movement.knockbackImpulsesBasis).toBe('edge_plus_hurt_seq');
    expect(report.movement.knockbackImpulses).toBe(2);
    expect(report.movement.postKnockbackCorrections).toBe(1);
    expect(report.movement.postKnockbackXzCorrections).toBe(1);
    expect(report.movement.maxPostKnockbackErrorXz).toBeCloseTo(0.25, 5);

    // Pure-velocity fallback when hurtSeq is not provided
    diag.reset(2000);
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'speed',
      error: { xz: 0, y: 0, speed: 8.0, distSq: 0 },
      serverTick: 20,
      ackSeq: 20,
      predictedMeleeKnockback: false,
      snapshotMeleeKnockback: true,
      now: 2050,
    });
    diag.noteReconcile({
      kind: 'corrected',
      rejectReason: 'speed',
      error: { xz: 0, y: 0, speed: 6.5, distSq: 0 },
      serverTick: 21,
      ackSeq: 21,
      predictedMeleeKnockback: true,
      snapshotMeleeKnockback: true,
      now: 2100,
    });
    const fallbackReport = diag.snapshot(2150);
    expect(fallbackReport.movement.knockbackImpulses).toBe(2);
    expect(fallbackReport.movement.postKnockbackCorrections).toBe(0);
  });

  it('has negligible overhead and zero state mutation when disabled across 10k events', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: false });
    const start = performance.now();
    for (let i = 1; i <= 10_000; i += 1) {
      diag.noteAttackAttempt({ actionSeq: i, commandSeq: i, sent: true, targetId: 'victim-1', now: i });
      diag.noteAttackResponse({ actionSeq: i, ok: true, combat: { result: 'hit' }, now: i + 10 });
      diag.noteReconcile({
        kind: 'corrected',
        rejectReason: 'xz',
        error: { xz: 0.1, y: 0, speed: 0.1, distSq: 0.01 },
        snapshotMeleeKnockback: true,
        hurtSeq: i,
        now: i + 20,
      });
      diag.noteRtt(35);
      if (i % 1000 === 0) diag.noteDisconnected(i + 30);
    }
    const elapsedMs = performance.now() - start;
    const report = diag.snapshot(20_000);
    expect(report.attacks.attempts).toBe(0);
    expect(report.attacks.responses).toBe(0);
    expect(report.attacks.unmatchedResponses).toBe(0);
    expect(report.attacks.disconnectedPending).toBe(0);
    expect(report.movement.knockbackImpulses).toBe(0);
    expect(report.movement.corrections).toBe(0);
    expect(elapsedMs).toBeLessThan(100);
  });
});

it('links a physical click to its own ack, counting queue loss separately from network loss', () => {
  const diag = new PvpDiagnosticsCollector({ enabled: true });
  const click = {
    id: 8, source: 'touch', frame: 72, frameCommand: 19, fraction: 0.6,
    waitMs: 21, slot: 2, epoch: 1, shadow: 'new_only',
  } as const;
  diag.noteClick('queued');
  diag.noteClick('overflow');
  diag.noteClick('queued');
  diag.noteClick('expired');
  diag.noteAttackAttempt({ click, actionSeq: 13, commandSeq: 20, sent: true, targetId: 'target' });
  diag.noteAttackResponse({ actionSeq: 13, ok: true, combat: { result: 'immune' } });
  const report = diag.snapshot();
  expect(report.clicks).toMatchObject({ physical: 3, queued: 2, overflow: 1, expired: 1 });
  expect(report.recentAttacks[0]).toMatchObject({ click, actionSeq: 13, commandSeq: 20, result: 'immune' });
  diag.reset();
  expect(diag.snapshot().clicks.physical).toBe(0);
});
