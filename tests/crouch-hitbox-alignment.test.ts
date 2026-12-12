import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { PLAYER_HEIGHT, PLAYER_SNEAK_HEIGHT, PLAYER_WIDTH } from '../src/core/constants';
import { ItemId } from '../src/items';
import { createItemStack } from '../src/inventory';
import { Vec3 } from '../src/math/vec3';
import { blockOverlapsPlayerVolume } from '../src/net/localPlayerNetTrace';
import {
  REMOTE_INTERP_DELAY_MS,
  REMOTE_TICK_MS,
  RemoteInterpolationBuffer,
  type RemoteInterpSample,
} from '../src/net/remotePlayerInterpolation';
import {
  playerHitboxAabbAt,
  playerHitboxHeight,
  raycastRemotePlayers,
  type RemoteRaycastTarget,
} from '../src/player/playerHitbox';
import { rayAabbDistance } from '../src/world/collision';
import { ANARCHY_WORLD_SEED } from '../src/world/import/anarchy';
import { loadServerConfig } from '../server/config';
import {
  recordCombatPose,
  rewindCombatPose,
  type CombatPoseSample,
} from '../server/combatPoseHistory';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../server/WorldInstance';
import type { ClientInputMessage, ServerActionResultMessage } from '../shared/protocol';

function interpSample(
  serverTick: number,
  x: number,
  y: number,
  z: number,
  sneaking: boolean,
  receivedAt = serverTick * REMOTE_TICK_MS,
): RemoteInterpSample {
  return {
    serverTick,
    x,
    y,
    z,
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    sprinting: false,
    sneaking,
    flying: false,
    invisible: false,
    onFire: false,
    dead: false,
    receivedAt,
    movementEpoch: 0,
  };
}

function serverPose(
  serverTick: number,
  x: number,
  y: number,
  z: number,
  sneaking: boolean,
): CombatPoseSample {
  const height = playerHitboxHeight(sneaking);
  return {
    serverTick,
    commandSeq: serverTick,
    commandBoundary: true,
    eyeX: x,
    eyeY: y + (sneaking ? 1.27 : 1.62),
    eyeZ: z,
    positionX: x,
    positionY: y,
    positionZ: z,
    yaw: 0,
    pitch: 0,
    selectedSlot: 0,
    aabb: playerHitboxAabbAt({ x, y, z }, height),
    dead: false,
    fallDistance: 0,
    onGround: true,
    sprinting: false,
    inWater: false,
    onLadder: false,
    riding: false,
    movementEpoch: 0,
  };
}

function remoteTargetFromPose(pose: { x: number; y: number; z: number; renderTick: number; hitboxHeight: number }): RemoteRaycastTarget {
  return {
    lastRenderTick: pose.renderTick,
    group: { position: { x: pose.x, y: pose.y, z: pose.z } },
    renderedHitboxHeight: pose.hitboxHeight,
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function makeInput(seq: number, yaw = 0, pitch = 0, sneak = false, forward = 0): ClientInputMessage {
  return {
    type: 'input',
    seq,
    clientTick: seq,
    forward,
    right: 0,
    jump: false,
    sneak,
    sprint: false,
    descend: false,
    flySprint: false,
    yaw,
    pitch,
    selectedSlot: 0,
  };
}

function aimAtPoint(attacker: ServerPlayer, target: { x: number; y: number; z: number }) {
  const origin = attacker.controller.eyePosition();
  const dir = new Vec3(target.x, target.y, target.z).sub(origin).normalize();
  return {
    yaw: Math.atan2(-dir.x, -dir.z),
    pitch: Math.asin(dir.y),
  };
}

function actionResult(sink: MemorySink, actionSeq: number): ServerActionResultMessage {
  for (let i = sink.payloads.length - 1; i >= 0; i -= 1) {
    const msg = sink.payloads[i] as Partial<ServerActionResultMessage>;
    if (msg.type === 'action_result' && msg.actionSeq === actionSeq) {
      return msg as ServerActionResultMessage;
    }
  }
  throw new Error(`missing action_result ${actionSeq}`);
}

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop()!, { recursive: true, force: true });
});

describe('Crouching remote player hitbox alignment (Stage 1 Task #2)', () => {
  it('agrees between client raycast and server rewind for standing (1.8) and crouching (1.5) poses', () => {
    const feetY = 10;
    const zTarget = 2.5;
    const standingHeight = playerHitboxHeight(false);
    const crouchHeight = playerHitboxHeight(true);
    expect(standingHeight).toBe(PLAYER_HEIGHT);
    expect(crouchHeight).toBe(PLAYER_SNEAK_HEIGHT);
    expect(PLAYER_WIDTH).toBe(0.6);

    const standingMap = new Map<string, RemoteRaycastTarget>([
      ['victim', remoteTargetFromPose({ x: 0.5, y: feetY, z: zTarget, renderTick: 10, hitboxHeight: standingHeight })],
    ]);
    const crouchMap = new Map<string, RemoteRaycastTarget>([
      ['victim', remoteTargetFromPose({ x: 0.5, y: feetY, z: zTarget, renderTick: 10, hitboxHeight: crouchHeight })],
    ]);

    const standingHistory: CombatPoseSample[] = [serverPose(10, 0.5, feetY, zTarget, false)];
    const crouchHistory: CombatPoseSample[] = [serverPose(10, 0.5, feetY, zTarget, true)];
    const standingSrv = rewindCombatPose(standingHistory, 10, 10)!;
    const crouchSrv = rewindCombatPose(crouchHistory, 10, 10)!;

    const dir = { x: 0, y: 0, z: 1 };
    const testHeights = [0.2, 1.4, 1.49, 1.55, 1.65, 1.78, 1.85];

    for (const h of testHeights) {
      const origin = { x: 0.5, y: feetY + h, z: 0.5 };
      const clientStand = raycastRemotePlayers(standingMap, origin, dir, 3);
      const serverStand = rayAabbDistance(origin, dir, standingSrv.aabb);
      expect(Boolean(clientStand)).toBe(Boolean(serverStand));

      const clientCrouch = raycastRemotePlayers(crouchMap, origin, dir, 3);
      const serverCrouch = rayAabbDistance(origin, dir, crouchSrv.aabb);
      expect(Boolean(clientCrouch)).toBe(Boolean(serverCrouch));
    }

    // Critical regression check: ray at y + 1.65 (above crouching head 1.5, below standing head 1.8)
    const overCrouchHead = { x: 0.5, y: feetY + 1.65, z: 0.5 };
    expect(raycastRemotePlayers(standingMap, overCrouchHead, dir, 3)).toBeDefined();
    expect(raycastRemotePlayers(crouchMap, overCrouchHead, dir, 3)).toBeUndefined();
    expect(rayAabbDistance(overCrouchHead, dir, crouchSrv.aabb)).toBeUndefined();
  });

  it('matches client interpolated hitboxHeight with server rewind lerpAabb across moving stance transitions', () => {
    // Transition 1: standing -> crouching while moving along +X
    const buf = new RemoteInterpolationBuffer();
    const history: CombatPoseSample[] = [];

    const samples: Array<{ tick: number; x: number; sneak: boolean }> = [
      { tick: 10, x: 0.0, sneak: false },
      { tick: 11, x: 0.2, sneak: false },
      { tick: 12, x: 0.4, sneak: true },
      { tick: 13, x: 0.5, sneak: true },
      { tick: 14, x: 0.7, sneak: false },
      { tick: 15, x: 0.9, sneak: false },
    ];
    for (const s of samples) {
      buf.push(interpSample(s.tick, s.x, 10, 2.5, s.sneak, s.tick * REMOTE_TICK_MS));
      recordCombatPose(history, serverPose(s.tick, s.x, 10, 2.5, s.sneak));
    }

    // Sample across the standing->crouching transition (between tick 11 and 12) and crouching->standing (13 to 14)
    const sampleTimes = [
      // At now = tick * 50 + REMOTE_INTERP_DELAY_MS, renderTick ≈ tick
      11.0 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      11.25 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      11.5 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      11.75 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      12.0 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      13.25 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      13.5 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      13.75 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
      14.0 * REMOTE_TICK_MS + REMOTE_INTERP_DELAY_MS,
    ];

    for (const now of sampleTimes) {
      // Push a fresh sample at a matching latest tick so the buffer interpolates cleanly at `now`
      const pose = buf.sample(now)!;
      expect(pose).toBeDefined();
      const serverRewound = rewindCombatPose(history, pose.renderTick, 15)!;
      expect(serverRewound).toBeDefined();

      const clientAabb = playerHitboxAabbAt({ x: pose.x, y: pose.y, z: pose.z }, pose.hitboxHeight);
      expect(clientAabb.minX).toBeCloseTo(serverRewound.aabb.minX, 6);
      expect(clientAabb.maxX).toBeCloseTo(serverRewound.aabb.maxX, 6);
      expect(clientAabb.minY).toBeCloseTo(serverRewound.aabb.minY, 6);
      expect(clientAabb.maxY).toBeCloseTo(serverRewound.aabb.maxY, 6);
      expect(clientAabb.minZ).toBeCloseTo(serverRewound.aabb.minZ, 6);
      expect(clientAabb.maxZ).toBeCloseTo(serverRewound.aabb.maxZ, 6);
    }
  });

  it('respects crouching height in blockOverlapsPlayerVolume', () => {
    // Player standing at y=10 reaches y=11.8 (overlaps block y=11); crouching reaches y=11.5 (still overlaps y=11)
    // Player standing at y=10.3 reaches y=12.1 (overlaps block y=12); crouching reaches y=11.8 (does NOT overlap y=12)
    expect(blockOverlapsPlayerVolume({ position: { x: 0.5, y: 10.3, z: 0.5 }, sneaking: false }, 0, 12, 0)).toBe(true);
    expect(blockOverlapsPlayerVolume({ position: { x: 0.5, y: 10.3, z: 0.5 }, sneaking: true }, 0, 12, 0)).toBe(false);
  });

  it('matches server WorldInstance melee hits and misses on standing, crouching, and mid-transition victims', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-crouch-hitbox-'));
    dirs.push(dir);
    const config = {
      ...loadServerConfig({
        HOST: '127.0.0.1',
        PORT: '0',
        WORLD: 'anarchy',
        WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8',
        CHUNK_VIEW_RADIUS: '1',
        TICK_RATE: '20',
        PERSIST_INTERVAL_MS: '60000',
      }, process.cwd()),
      dataDir: dir,
      port: 0,
      chunkViewRadius: 1,
      persistIntervalMs: 60_000,
      pluginDir: join(dir, 'no-plugins'),
      loadExamplePlugin: false,
      loadBuiltinPlugins: false,
    };
    const instance = new WorldInstance(config);
    await instance.initialize();
    try {
      const attackerSink = new MemorySink();
      const victimSink = new MemorySink();
      const a = instance.join({ sink: attackerSink, name: 'Attacker' });
      const v = instance.join({ sink: victimSink, name: 'Victim' });
      if ('error' in a || 'error' in v) throw new Error('join failed');
      const attacker = a.player;
      const victim = v.player;

      for (let z = 18; z <= 26; z += 1) {
        for (let x = 18; x <= 26; x += 1) {
          instance.world.setBlock(x, 99, z, BlockId.Stone);
          for (let y = 100; y <= 105; y += 1) instance.world.setBlock(x, y, z, BlockId.Air);
        }
      }
      attacker.inventory.clear();
      attacker.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
      attacker.controller.teleport([20.5, 100, 20.5]);
      victim.controller.teleport([20.5, 100, 22.5]);

      // Tick 1-2: victim standing
      let seq = 1;
      instance.applyInput(attacker, makeInput(seq));
      instance.applyInput(victim, makeInput(seq, 0, 0, false));
      instance.tick();
      const standingTick = instance.tickNumber;

      // Tick 3: victim starts crouching
      seq += 1;
      instance.applyInput(attacker, makeInput(seq));
      instance.applyInput(victim, makeInput(seq, 0, 0, true));
      instance.tick();
      const crouchTick = instance.tickNumber;
      expect(victim.controller.sneaking).toBe(true);
      expect(victim.controller.height).toBe(PLAYER_SNEAK_HEIGHT);

      // 1. Ray at y=101.65 against crouching tick -> MISS on server (and client)
      const overCrouchLook = aimAtPoint(attacker, { x: 20.5, y: 101.65, z: 22.5 });
      seq += 1;
      instance.applyInput(attacker, makeInput(seq, overCrouchLook.yaw, overCrouchLook.pitch));
      instance.applyInput(victim, makeInput(seq, 0, 0, true));
      instance.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 1,
        commandSeq: seq,
        selectedSlot: 0,
        yaw: overCrouchLook.yaw,
        pitch: overCrouchLook.pitch,
        targetId: victim.id,
        targetRenderTick: crouchTick,
      });
      instance.tick();
      expect(actionResult(attackerSink, 1).combat?.result).toBe('miss');

      // 2. Ray at y=101.65 against standing tick (still within 5-tick rewind) -> HIT on server
      seq += 1;
      instance.applyInput(attacker, makeInput(seq, overCrouchLook.yaw, overCrouchLook.pitch));
      instance.applyInput(victim, makeInput(seq, 0, 0, true));
      instance.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 2,
        commandSeq: seq,
        selectedSlot: 0,
        yaw: overCrouchLook.yaw,
        pitch: overCrouchLook.pitch,
        targetId: victim.id,
        targetRenderTick: standingTick,
      });
      instance.tick();
      expect(actionResult(attackerSink, 2).combat?.result).toBe('hit');

      // Reset victim position & hurt resistance for transition test
      for (let i = 0; i < 12; i += 1) {
        seq += 1;
        instance.applyInput(attacker, makeInput(seq));
        instance.applyInput(victim, makeInput(seq, 0, 0, false));
        instance.tick();
      }
      victim.controller.teleport([20.5, 100, 22.5]);
      seq += 1;
      instance.applyInput(attacker, makeInput(seq));
      instance.applyInput(victim, makeInput(seq, 0, 0, false));
      instance.tick();
      const standBeforeTrans = instance.tickNumber;
      seq += 1;
      instance.applyInput(attacker, makeInput(seq));
      instance.applyInput(victim, makeInput(seq, 0, 0, true));
      instance.tick();
      const midTransitionTick = standBeforeTrans + 0.5; // interpolated height = 1.65

      // 3a. At mid-transition (height = 1.65): ray at y=101.72 -> MISS
      const aboveMidLook = aimAtPoint(attacker, { x: 20.5, y: 101.72, z: 22.5 });
      seq += 1;
      instance.applyInput(attacker, makeInput(seq, aboveMidLook.yaw, aboveMidLook.pitch));
      instance.applyInput(victim, makeInput(seq, 0, 0, true));
      instance.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 3,
        commandSeq: seq,
        selectedSlot: 0,
        yaw: aboveMidLook.yaw,
        pitch: aboveMidLook.pitch,
        targetId: victim.id,
        targetRenderTick: midTransitionTick,
      });
      instance.tick();
      expect(actionResult(attackerSink, 3).combat?.result).toBe('miss');

      // 3b. At mid-transition (height = 1.65): ray at y=101.58 -> HIT
      const belowMidLook = aimAtPoint(attacker, { x: 20.5, y: 101.58, z: 22.5 });
      seq += 1;
      instance.applyInput(attacker, makeInput(seq, belowMidLook.yaw, belowMidLook.pitch));
      instance.applyInput(victim, makeInput(seq, 0, 0, true));
      instance.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 4,
        commandSeq: seq,
        selectedSlot: 0,
        yaw: belowMidLook.yaw,
        pitch: belowMidLook.pitch,
        targetId: victim.id,
        targetRenderTick: midTransitionTick,
      });
      instance.tick();
      expect(actionResult(attackerSink, 4).combat?.result).toBe('hit');
    } finally {
      await instance.stop();
    }
  });
});
