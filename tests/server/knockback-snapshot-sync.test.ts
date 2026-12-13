import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { FIXED_DT } from '../../src/core/constants';
import { Vec3 } from '../../src/math/vec3';
import {
  createPredictionBuffer,
  predictedMoveFromInput,
  predictLocalMove,
  reconcilePredictedPlayer,
  seedPredictionCheckpoint,
} from '../../src/net/localPlayerPrediction';
import { PlayerController } from '../../src/player';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import type { ClientInputMessage, PlayerSnapshot, ServerPlayerStateMessage } from '../../shared/protocol';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-kb-sync-'));
}

function testConfig(dataDir: string) {
  return {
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
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: false,
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function makeInput(seq: number, yaw = 0, pitch = 0, forward = 0): ClientInputMessage {
  return {
    type: 'input',
    seq,
    clientTick: seq,
    forward,
    right: 0,
    jump: false,
    sneak: false,
    sprint: false,
    descend: false,
    flySprint: false,
    yaw,
    pitch,
    selectedSlot: 0,
  };
}

function lookAt(attacker: ServerPlayer, target: ServerPlayer) {
  const origin = attacker.controller.eyePosition();
  const point = new Vec3(
    target.controller.position.x,
    target.controller.position.y + 0.9,
    target.controller.position.z,
  );
  const direction = point.sub(origin).normalize();
  return {
    yaw: Math.atan2(-direction.x, -direction.z),
    pitch: Math.asin(direction.y),
  };
}

function latestPlayerState(sink: MemorySink, playerId: string): { tick: number; snapshot: PlayerSnapshot } | undefined {
  for (let i = sink.payloads.length - 1; i >= 0; i -= 1) {
    const payload = sink.payloads[i] as Partial<ServerPlayerStateMessage>;
    if (payload.type === 'player_state' && Array.isArray(payload.players)) {
      const snap = payload.players.find((p) => p.id === playerId);
      if (snap && typeof payload.tick === 'number') {
        return { tick: payload.tick, snapshot: snap };
      }
    }
  }
  return undefined;
}

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop()!, { recursive: true, force: true });
});

describe('Server WorldInstance knockback snapshot synchronization', () => {
  it('emits meleeKnockback on hit tick and victim prediction reconciles with zero post-KB XZ corrections', async () => {
    const dir = await tempDir();
    dirs.push(dir);
      const instance = new WorldInstance(testConfig(dir));
    await instance.initialize();
    instance.world.deferredLighting = true;
    try {
      const attackerSink = new MemorySink();
      const victimSink = new MemorySink();
      const joinedA = instance.join({ sink: attackerSink, name: 'Attacker' });
      const joinedV = instance.join({ sink: victimSink, name: 'Victim' });
      if ('error' in joinedA || 'error' in joinedV) throw new Error('join failed');
      const attacker = joinedA.player;
      const victim = joinedV.player;

      // Build a clean flat stone arena around (20, 100, 20).
      for (let z = 14; z <= 36; z += 1) {
        for (let x = 14; x <= 26; x += 1) {
          instance.world.setBlock(x, 99, z, BlockId.Stone);
          for (let y = 100; y <= 106; y += 1) {
            instance.world.setBlock(x, y, z, BlockId.Air);
          }
        }
      }

      attacker.controller.teleport([20.5, 100, 20.5]);
      victim.controller.teleport([20.5, 100, 22.5]);

      // Settle both players on ground for 4 ticks.
      for (let seq = 1; seq <= 4; seq += 1) {
        instance.applyInput(attacker, makeInput(seq, 0, 0));
        instance.applyInput(victim, makeInput(seq, 0, 0));
        instance.tick();
      }

      // Mirror victim's local client prediction controller + buffer starting from authoritative ground pose.
      const clientVictim = new PlayerController({
        position: [victim.controller.position.x, victim.controller.position.y, victim.controller.position.z],
        yaw: victim.controller.yaw,
        pitch: victim.controller.pitch,
      });
      clientVictim.applyMovementState(victim.controller.captureMovementState());
      const buffer = createPredictionBuffer();
      const initialState = latestPlayerState(victimSink, victim.id)!;
      seedPredictionCheckpoint(buffer, clientVictim.captureMovementState(), initialState.tick);
      buffer.lastAckedSeq = initialState.snapshot.ackCommandSeq ?? 4;

      // Attacker sends a sequenced melee hit targeting victim on seq 5.
      const look = lookAt(attacker, victim);
      const targetTick = instance.tickNumber;
      instance.applyInput(attacker, makeInput(5, look.yaw, look.pitch));
      instance.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 1,
        commandSeq: 5,
        selectedSlot: 0,
        yaw: look.yaw,
        pitch: look.pitch,
        targetId: victim.id,
        targetRenderTick: targetTick,
      });

      let sawKbTrue = false;
      let sawKbCleared = false;
      let totalCorrections = 0;
      let postKbXzCorrections = 0;
      let kbStarted = false;

      // Simulate 20 ticks of victim movement against real WorldInstance snapshots.
      for (let step = 5; step <= 24; step += 1) {
        const forward = step >= 6 ? 1 : 0;
        const move = predictedMoveFromInput(
          step,
          { forward, right: 0, jump: false, sprint: false, sneak: false },
          { yaw: 0, pitch: 0 },
          true,
        );
        predictLocalMove(clientVictim, instance.world, buffer, move, FIXED_DT);
        instance.applyInput(victim, makeInput(step, 0, 0, forward));
        if (step > 5) instance.applyInput(attacker, makeInput(step, look.yaw, look.pitch));
        instance.tick();

        const pkt = latestPlayerState(victimSink, victim.id)!;
        if (pkt.snapshot.meleeKnockback === true) sawKbTrue = true;
        if (sawKbTrue && pkt.snapshot.meleeKnockback === false) sawKbCleared = true;

        const rec = reconcilePredictedPlayer(clientVictim, instance.world, buffer, pkt.snapshot, FIXED_DT, {
          serverTick: pkt.tick,
        });
        if (rec.kind === 'corrected' || rec.kind === 'snapped') {
          totalCorrections += 1;
          if (kbStarted && (rec.rejectReason === 'xz' || rec.error.xz > 1e-4)) {
            postKbXzCorrections += 1;
          }
        }
        if (pkt.snapshot.meleeKnockback === true) kbStarted = true;
      }

      expect(sawKbTrue).toBe(true);
      expect(sawKbCleared).toBe(true);
      expect(totalCorrections).toBe(1);
      expect(postKbXzCorrections).toBe(0);
      expect(Math.hypot(
        clientVictim.position.x - victim.controller.position.x,
        clientVictim.position.z - victim.controller.position.z,
      )).toBeLessThan(1e-6);
    } finally {
      await instance.stop();
    }
  });
});
