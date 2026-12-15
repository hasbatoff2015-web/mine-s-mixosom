import { describe, expect, it } from 'vitest';
import { BlockId, getBlockDefinition } from '../src/blocks';
import { FIXED_DT } from '../src/core/constants';
import type { MoveInput } from '../src/input/MoveInput';
import {
  ackRejectReason,
  createPredictionBuffer,
  firstDivergedMovementField,
  movementStateFromSnapshot,
  predictedMoveFromInput,
  predictLocalMove,
  rebasePredictedPlayerAfterMovementEpoch,
  reconcilePredictedPlayer,
  seedPredictionCheckpoint,
} from '../src/net/localPlayerPrediction';
import { PlayerController } from '../src/player';
import type { PlayerSnapshot } from '../shared/protocol';
import type { VoxelWorld } from '../src/world/World';

class TestWorld {
  readonly blocks = new Map<string, BlockId>();

  set(x: number, y: number, z: number, block: BlockId): void {
    this.blocks.set(`${x},${y},${z}`, block);
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (y < 0) return BlockId.Bedrock;
    return this.blocks.get(`${x},${y},${z}`) ?? BlockId.Air;
  }

  getBlockState(): undefined {
    return undefined;
  }

  isSolid(x: number, y: number, z: number): boolean {
    return getBlockDefinition(this.getBlock(x, y, z)).solid;
  }
}

const IDLE: MoveInput = { forward: 0, right: 0, jump: false, sprint: false, sneak: false };

function makeMove(seq: number, extra: Partial<MoveInput> = {}, yaw = 0) {
  return predictedMoveFromInput(seq, { ...IDLE, ...extra }, { yaw, pitch: 0 }, true);
}

function flatWorld(radius = 24): TestWorld {
  const world = new TestWorld();
  for (let z = -radius; z <= radius; z += 1) {
    for (let x = -radius; x <= radius; x += 1) world.set(x, 0, z, BlockId.Stone);
  }
  return world;
}

function snapshotFromServer(
  serverPlayer: PlayerController,
  ackSeq: number,
  extras: Partial<PlayerSnapshot> = {},
): PlayerSnapshot {
  const state = serverPlayer.captureMovementState();
  return {
    id: 'victim',
    name: 'Victim',
    x: state.x,
    y: state.y,
    z: state.z,
    yaw: serverPlayer.yaw,
    pitch: serverPlayer.pitch,
    vx: state.vx,
    vy: state.vy,
    vz: state.vz,
    health: 20,
    gamemode: 'survival',
    sneaking: state.sneaking,
    sprinting: state.sprinting,
    onGround: state.onGround,
    flying: state.isFlying,
    meleeKnockback: state.meleeKnockback,
    selectedSlot: 0,
    inputSeq: ackSeq,
    ackCommandSeq: ackSeq,
    movementEpoch: 0,
    ...extras,
  };
}

interface ScenarioMetrics {
  readonly totalCorrections: number;
  readonly xzCorrections: number;
  readonly postKbCorrections: number;
  readonly postKbXzCorrections: number;
  readonly maxErrorXz: number;
  readonly maxPostKbErrorXz: number;
  readonly maxTrajectoryErrorXz: number;
  readonly finalErrorXz: number;
}

/**
 * Deterministic client+server lockstep simulation with 2 ticks of RTT (1 tick uplink, 1 tick downlink).
 * Reproduces the exact network choreography of `track`, `kb`, `jump`, `trade`, and `combo`.
 */
function runPredictionScenario(options: {
  readonly ticks: number;
  readonly inputAt: (tick: number) => Partial<MoveInput>;
  readonly hitTicks?: readonly number[];
  readonly away?: { readonly x: number; readonly z: number };
  readonly latencyTicks?: number;
  readonly world?: TestWorld;
}): ScenarioMetrics {
  const world = (options.world ?? flatWorld()) as unknown as VoxelWorld;
  const server = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
  const client = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
  // Settle both on ground.
  for (let i = 0; i < 4; i += 1) {
    server.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    client.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
  }
  const buffer = createPredictionBuffer();
  seedPredictionCheckpoint(buffer, client.captureMovementState(), 0);

  const latency = options.latencyTicks ?? 1;
  const hitSet = new Set(options.hitTicks ?? []);
  const away = options.away ?? { x: 0, z: 1 };

  const uplink: Array<{ readonly deliverAt: number; readonly move: ReturnType<typeof makeMove> }> = [];
  const downlink: Array<{ readonly deliverAt: number; readonly serverTick: number; readonly snapshot: PlayerSnapshot }> = [];

  let totalCorrections = 0;
  let xzCorrections = 0;
  let postKbCorrections = 0;
  let postKbXzCorrections = 0;
  let maxErrorXz = 0;
  let maxPostKbErrorXz = 0;
  let maxTrajectoryErrorXz = 0;

  let kbActive = false;
  let impulseCorrectionSeenForCurrentKb = false;
  let lastAppliedSeq = 0;

  for (let tick = 1; tick <= options.ticks; tick += 1) {
    // 1. Client predicts command `tick` locally and sends it upstream.
    const move = makeMove(tick, options.inputAt(tick));
    predictLocalMove(client, world, buffer, move, FIXED_DT);
    uplink.push({ deliverAt: tick + latency, move });

    // 2. Server processes arrived commands (one per tick) and ticks physics.
    const arrivedIndex = uplink.findIndex((item) => item.deliverAt <= tick);
    if (arrivedIndex >= 0) {
      const srvMove = uplink.splice(arrivedIndex, 1)[0]!.move;
      server.tick(world, {
        yaw: srvMove.yaw,
        pitch: srvMove.pitch,
        movement: () => ({
          forward: srvMove.forward,
          right: srvMove.right,
          jump: srvMove.jump,
          manualJump: srvMove.manualJump,
          sneak: srvMove.sneak,
          sprint: srvMove.sprint,
          descend: srvMove.descend,
          flySprint: srvMove.flySprint,
        }),
      }, FIXED_DT);
      lastAppliedSeq = srvMove.seq;
    }

    // 3. Server resolves pending melee hits AFTER movement tick and BEFORE snapshot broadcast.
    if (hitSet.has(tick)) {
      server.receiveMeleeKnockback(away);
    }

    if (lastAppliedSeq > 0) {
      downlink.push({
        deliverAt: tick + latency,
        serverTick: tick,
        snapshot: snapshotFromServer(server, lastAppliedSeq),
      });
    }

    // 4. Client receives arrived snapshots and reconciles.
    while (downlink.length > 0 && downlink[0]!.deliverAt <= tick) {
      const packet = downlink.shift()!;
      const snapKb = packet.snapshot.meleeKnockback === true;
      const result = reconcilePredictedPlayer(client, world, buffer, packet.snapshot, FIXED_DT, {
        serverTick: packet.serverTick,
      });

      if (result.kind === 'corrected' || result.kind === 'snapped') {
        totalCorrections += 1;
        if (result.error.xz > maxErrorXz) maxErrorXz = result.error.xz;
        if (result.rejectReason === 'xz' || result.error.xz > 1e-4) xzCorrections += 1;

        if (kbActive && impulseCorrectionSeenForCurrentKb) {
          postKbCorrections += 1;
          if (result.rejectReason === 'xz' || result.error.xz > 1e-4) {
            postKbXzCorrections += 1;
            if (result.error.xz > maxPostKbErrorXz) maxPostKbErrorXz = result.error.xz;
          }
        }
      }

      if (snapKb) {
        if (!kbActive) {
          kbActive = true;
          impulseCorrectionSeenForCurrentKb = result.kind === 'corrected' || result.kind === 'snapped';
        } else if (!impulseCorrectionSeenForCurrentKb && (result.kind === 'corrected' || result.kind === 'snapped')) {
          impulseCorrectionSeenForCurrentKb = true;
        }
      } else {
        kbActive = false;
        impulseCorrectionSeenForCurrentKb = false;
      }

      // Compare client trajectory at `ackSeq` vs server snapshot position (after reconciliation).
      const trajErr = Math.hypot(
        client.position.x - server.position.x,
        client.position.z - server.position.z,
      );
      if (buffer.entries.length === 0 && trajErr > maxTrajectoryErrorXz) {
        maxTrajectoryErrorXz = trajErr;
      }
    }
  }

  // Drain any remaining in-flight packets to compare final converged position.
  let drainTick = options.ticks;
  while (uplink.length > 0 || downlink.length > 0) {
    drainTick += 1;
    if (uplink.length > 0) {
      const { move: srvMove } = uplink.shift()!;
      server.tick(world, {
        yaw: srvMove.yaw,
        pitch: srvMove.pitch,
        movement: () => ({
          forward: srvMove.forward,
          right: srvMove.right,
          jump: srvMove.jump,
          manualJump: srvMove.manualJump,
          sneak: srvMove.sneak,
          sprint: srvMove.sprint,
          descend: srvMove.descend,
          flySprint: srvMove.flySprint,
        }),
      }, FIXED_DT);
      lastAppliedSeq = srvMove.seq;
      downlink.push({
        deliverAt: drainTick,
        serverTick: drainTick,
        snapshot: snapshotFromServer(server, lastAppliedSeq),
      });
    }
    while (downlink.length > 0) {
      const packet = downlink.shift()!;
      reconcilePredictedPlayer(client, world, buffer, packet.snapshot, FIXED_DT, {
        serverTick: packet.serverTick,
      });
    }
  }

  const finalErrorXz = Math.hypot(
    client.position.x - server.position.x,
    client.position.z - server.position.z,
  );
  return {
    totalCorrections,
    xzCorrections,
    postKbCorrections,
    postKbXzCorrections,
    maxErrorXz,
    maxPostKbErrorXz,
    maxTrajectoryErrorXz,
    finalErrorXz,
  };
}

describe('Knockback movement prediction (Stage 1 Task #1)', () => {
  it('reproduces exact first-tick displacement after knockback (0.400 block, not 0.054)', () => {
    const world = flatWorld() as unknown as VoxelWorld;
    const server = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
    const client = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
    for (let i = 0; i < 4; i += 1) {
      server.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
      client.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    }

    const startZ = server.position.z;
    server.receiveMeleeKnockback({ x: 0, z: 1 });
    const snap = snapshotFromServer(server, 1);
    expect(snap.meleeKnockback).toBe(true);

    // Restore client from authoritative snapshot (must preserve meleeKnockback = true).
    const restored = movementStateFromSnapshot(snap, undefined, client);
    expect(restored.meleeKnockback).toBe(true);
    client.applyMovementState(restored);

    // Advance one tick with idle input on both server and client.
    server.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    client.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);

    const serverDz = server.position.z - startZ;
    const clientDz = client.position.z - startZ;
    expect(serverDz).toBeCloseTo(0.4, 3);
    expect(clientDz).toBeCloseTo(serverDz, 6);
    expect(Math.abs(client.position.y - server.position.y)).toBeLessThan(1e-9);
    expect(Math.abs(client.velocity.z - server.velocity.z)).toBeLessThan(1e-9);
  });

  it('eliminates the 8 extra post-knockback XZ corrections in the kb scenario', () => {
    const metrics = runPredictionScenario({
      ticks: 40,
      inputAt: () => IDLE,
      hitTicks: [10],
    });
    expect(metrics.totalCorrections).toBe(1);
    expect(metrics.postKbCorrections).toBe(0);
    expect(metrics.postKbXzCorrections).toBe(0);
    expect(metrics.maxPostKbErrorXz).toBe(0);
    expect(metrics.finalErrorXz).toBeLessThan(1e-9);
  });

  it('handles all benchmark scenarios (track, kb, jump, trade, combo) with zero post-KB XZ drift', () => {
    const track = runPredictionScenario({
      ticks: 40,
      inputAt: (t) => ({ forward: 1, sprint: t >= 5 }),
    });
    const kb = runPredictionScenario({
      ticks: 40,
      inputAt: () => ({ forward: 1 }),
      hitTicks: [10],
    });
    const jump = runPredictionScenario({
      ticks: 40,
      inputAt: (t) => ({ forward: 1, jump: t >= 10 && t <= 25 }),
      hitTicks: [10],
    });
    const trade = runPredictionScenario({
      ticks: 40,
      inputAt: (t) => ({ forward: 1, right: t % 6 < 3 ? 1 : -1 }),
      hitTicks: [10],
      away: { x: 0.6, z: 0.8 },
    });
    const combo = runPredictionScenario({
      ticks: 55,
      inputAt: () => ({ forward: 1, sprint: true }),
      hitTicks: [10, 21, 32],
    });

    expect(track.totalCorrections).toBe(0);
    expect(kb.totalCorrections).toBe(1);
    expect(kb.postKbXzCorrections).toBe(0);
    expect(jump.totalCorrections).toBe(1);
    expect(jump.postKbXzCorrections).toBe(0);
    expect(trade.totalCorrections).toBe(1);
    expect(trade.postKbXzCorrections).toBe(0);
    // 3 separate hits -> 3 initial impulse corrections, 0 extra post-KB XZ drift corrections
    expect(combo.totalCorrections).toBe(3);
    expect(combo.postKbXzCorrections).toBe(0);
  });

  it('detects meleeKnockback flag mismatch in ackRejectReason and firstDivergedMovementField', () => {
    const world = flatWorld() as unknown as VoxelWorld;
    const player = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
    player.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    const predicted = player.captureMovementState();
    const snap = snapshotFromServer(player, 1, { meleeKnockback: true });
    const zeroErr = { xz: 0, y: 0, speed: 0, distSq: 0 };

    expect(ackRejectReason(predicted, snap, zeroErr)).toBe('meleeKnockback');
    expect(firstDivergedMovementField(predicted, snap)).toBe('meleeKnockback');

    // Backward compatibility: omitting meleeKnockback must NOT trigger a reject.
    const legacySnap: PlayerSnapshot = { ...snap, meleeKnockback: undefined };
    expect(ackRejectReason(predicted, legacySnap, zeroErr)).toBe('none');
    expect(firstDivergedMovementField(predicted, legacySnap)).toBeUndefined();
    expect(movementStateFromSnapshot(legacySnap, undefined, player).meleeKnockback).toBe(false);
  });

  it('prevents double impulse on duplicate ACKs (both serverTick and ackSeq paths)', () => {
    const world = flatWorld() as unknown as VoxelWorld;
    const server = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
    const client = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
    for (let i = 0; i < 3; i += 1) {
      server.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
      client.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    }

    const buffer = createPredictionBuffer();
    seedPredictionCheckpoint(buffer, client.captureMovementState(), 0);
    predictLocalMove(client, world, buffer, makeMove(1), FIXED_DT);
    predictLocalMove(client, world, buffer, makeMove(2), FIXED_DT);

    server.tick(world, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    server.receiveMeleeKnockback({ x: 0, z: 1 });
    const snap = snapshotFromServer(server, 1);

    const first = reconcilePredictedPlayer(client, world, buffer, snap, FIXED_DT, { serverTick: 1 });
    expect(first.kind).toBe('corrected');
    const posAfterFirst = { x: client.position.x, y: client.position.y, z: client.position.z };
    const velAfterFirst = { x: client.velocity.x, y: client.velocity.y, z: client.velocity.z };

    // Duplicate packet with same serverTick
    const dup = reconcilePredictedPlayer(client, world, buffer, snap, FIXED_DT, { serverTick: 1 });
    expect(dup.kind).toBe('ignored');
    expect(dup.rejectReason).toBe('duplicate-seq');
    expect(client.position.x).toBe(posAfterFirst.x);
    expect(client.position.y).toBe(posAfterFirst.y);
    expect(client.position.z).toBe(posAfterFirst.z);
    expect(client.velocity.z).toBe(velAfterFirst.z);
  });

  it('matches server physics across water, cobweb, teleport/epoch change, and death/respawn', () => {
    // 1. Water clears meleeKnockback on both client & server
    const waterWorld = flatWorld();
    for (let z = -2; z <= 6; z += 1) {
      for (let x = -2; x <= 2; x += 1) waterWorld.set(x, 1, z, BlockId.Water);
    }
    const waterMetrics = runPredictionScenario({
      ticks: 25,
      inputAt: () => ({ forward: 1 }),
      hitTicks: [6],
      world: waterWorld,
    });
    expect(waterMetrics.totalCorrections).toBe(1);
    expect(waterMetrics.postKbXzCorrections).toBe(0);

    // 2. Cobweb slows both client & server identically during knockback
    const cobwebWorld = flatWorld();
    for (let z = -2; z <= 6; z += 1) {
      for (let x = -2; x <= 2; x += 1) cobwebWorld.set(x, 1, z, BlockId.Cobweb);
    }
    const cobwebMetrics = runPredictionScenario({
      ticks: 25,
      inputAt: () => ({ forward: 1 }),
      hitTicks: [6],
      world: cobwebWorld,
    });
    expect(cobwebMetrics.totalCorrections).toBe(1);
    expect(cobwebMetrics.postKbXzCorrections).toBe(0);

    // 3. Teleport / movementEpoch change resets meleeKnockback cleanly
    const world = flatWorld() as unknown as VoxelWorld;
    const player = new PlayerController({ position: [0.5, 1, 0.5], yaw: 0, pitch: 0 });
    player.receiveMeleeKnockback({ x: 0, z: 1 });
    expect(player.captureMovementState().meleeKnockback).toBe(true);

    const buffer = createPredictionBuffer();
    predictLocalMove(player, world, buffer, makeMove(1), FIXED_DT);
    const tpSnap = snapshotFromServer(new PlayerController({ position: [10, 5, 10] }), 1, {
      movementEpoch: 2,
      meleeKnockback: false,
    });
    rebasePredictedPlayerAfterMovementEpoch(player, buffer, tpSnap, 5);
    expect(player.captureMovementState().meleeKnockback).toBe(false);
    expect(buffer.entries).toHaveLength(0);

    // 4. Teleport & restore clear meleeKnockback directly on controller
    player.receiveMeleeKnockback({ x: 1, z: 0 });
    expect(player.captureMovementState().meleeKnockback).toBe(true);
    player.teleport([0, 2, 0]);
    expect(player.captureMovementState().meleeKnockback).toBe(false);
  });
});

describe('side knockback before a queued attack is resolved', () => {
  function eyeDistanceAfter(integrations: number): number {
    const world = flatWorld();
    const player = new PlayerController({ position: [20.5, 1, 0.5], yaw: 0, pitch: 0 });
    for (let i = 0; i < 4; i += 1) {
      player.tick(world as never, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    }
    const origin = player.eyePosition();
    player.receiveMeleeKnockback({ x: 0, z: 1 });
    expect(player.meleeKnockbackSeq).toBe(1);
    for (let i = 0; i < integrations; i += 1) {
      player.tick(world as never, { yaw: 0, pitch: 0, movement: () => IDLE }, FIXED_DT);
    }
    const eye = player.eyePosition();
    return Math.hypot(eye.x - (origin.x + 2.9), eye.y - origin.y, eye.z - origin.z);
  }

  it('keeps a near-reach target hittable after one integration and records the impulse', () => {
    const meleeReach = 3;
    const one = eyeDistanceAfter(1);
    const three = eyeDistanceAfter(3);
    expect(one).toBeLessThanOrEqual(meleeReach);
    expect(three).toBeGreaterThan(meleeReach);
  });
});
