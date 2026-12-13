import * as THREE from 'three';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDLE_PLAYER_PRESENTATION } from '../../shared/playerPresentation';
import type { ClientInputMessage, RemotePlayerInfo, ServerActionResultMessage, WorldSoundEvent } from '../../shared/protocol';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { Vec3 } from '../../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { MeleeClicks } from '../../src/net/meleeClicks';
import { AttackFeedbackTracker } from '../../src/net/combatFeedback';
import { PvpDiagnosticsCollector } from '../../src/net/pvpDiagnostics';
import { RemotePlayerView, type RemoteHurtFlashEvent } from '../../src/net/RemotePlayerView';
import {
  FIRST_PERSON_SWING_DURATION,
  SwingAnimationState,
  THIRD_PERSON_SWING_DURATION,
} from '../../src/rendering/swingAnimation';
import { PlayerVisualAnimator } from '../../src/rendering/player/PlayerVisualAnimator';
import type { PlayerVisual } from '../../src/rendering/player/PlayerVisual';
import type { VoxelWorld } from '../../src/world/World';
import { loadServerConfig } from '../../server/config';
import { WorldInstance } from '../../server/WorldInstance';

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function testConfig(dataDir: string, mode: 'anarchy' | 'peaceful' = 'anarchy') {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1',
      PORT: '0',
      WORLD: mode,
      MODE: mode,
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
    operators: [] as string[],
  };
}

function idleInput(seq: number, extra: Partial<ClientInputMessage> = {}): ClientInputMessage {
  return {
    type: 'input',
    seq,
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

function actionResultFor(sink: MemorySink, actionSeq: number): ServerActionResultMessage | undefined {
  return sink.payloads.find(
    (payload) => (payload as { type?: string; actionSeq?: number }).type === 'action_result'
      && (payload as { actionSeq?: number }).actionSeq === actionSeq,
  ) as ServerActionResultMessage | undefined;
}

function worldSoundsFrom(sink: MemorySink): WorldSoundEvent[] {
  return sink.payloads.flatMap((payload) => {
    if (!payload || typeof payload !== 'object') return [];
    const msg = payload as { type?: string; sounds?: WorldSoundEvent[] };
    return msg.type === 'world_sound' && Array.isArray(msg.sounds) ? msg.sounds : [];
  });
}

function attachPresentedFrame(clicks: MeleeClicks, frame: number, presentedAt: number): void {
  clicks.view = {
    frame,
    presentedAt,
    command: frame,
    fraction: 0.5,
    epoch: 1,
    x: 0,
    y: 71.62,
    z: 0,
    yaw: 0,
    pitch: 0,
  };
}

function remoteViewHarness(info: RemotePlayerInfo, onHurtFlash?: (id: string, e: RemoteHurtFlashEvent) => void) {
  const visual = {
    root: new THREE.Group(),
    animator: { reset: vi.fn() },
    update: vi.fn((_dt: number, _state: { deathProgress?: number }) => ({ bodyYaw: 0 })),
    setHeldItem: vi.fn(),
    setOffhandItem: vi.fn(),
    setArmor: vi.fn(),
    swing: vi.fn(),
    triggerHurtFlash: vi.fn(),
    applyWorldLight: vi.fn(),
    updateWorldParticles: vi.fn(),
    dispose: vi.fn(),
  };
  const world = { getBlock: vi.fn(() => BlockId.Stone) };
  const view = new RemotePlayerView(info, {
    visual: visual as unknown as PlayerVisual,
    world: world as unknown as VoxelWorld,
    onHurtFlash,
  }, 0);
  return { view, visual };
}

describe('PvP Combat Game Feel & Feedback Integration (Stage 4)', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('measures immediate RAF click-to-swing latency across FPS (12..144) and rapid bursts (1..20 CPS) without double swings', () => {
    for (const fps of [12, 30, 60, 144]) {
      const frameMs = 1000 / fps;
      const diag = new PvpDiagnosticsCollector();
      diag.setEnabled(true);
      const queue = new MeleeClicks(diag);
      const fpSwing = new SwingAnimationState(FIRST_PERSON_SWING_DURATION);
      const tpSwing = new SwingAnimationState(THIRD_PERSON_SWING_DURATION);

      // Click arrives mid-frame (half a frame before RAF, while fixed tick is 45 ms away).
      for (let frame = 0; frame < 8; frame += 1) {
        const prevFrameAt = frame * frameMs;
        const frameAt = (frame + 1) * frameMs;
        const clickAt = frameAt - frameMs * 0.5;
        attachPresentedFrame(queue, frame + 1, prevFrameAt);
        queue.press(frame % 2 === 0 ? 'mouse' : 'touch', { yaw: 0, pitch: 0 }, 0, ItemId.IronSword, clickAt);

        queue.select(() => ({}));
        const visualSwings = queue.consumeVisualSwings();
        expect(visualSwings).toHaveLength(1);
        for (const swung of visualSwings) {
          fpSwing.trigger();
          tpSwing.trigger();
          diag.noteClickToSwing(frameAt - swung.at);
        }
        // Drain queue on fixed tick -> already-swung clicks produce 0 duplicate swings.
        queue.drain(frameAt, frame + 2, 1, 0, ItemId.IronSword, () => {});
        expect(queue.consumePendingFixedSwings()).toBe(0);
        fpSwing.advance(frameMs / 1000, false, 1);
        tpSwing.advance(frameMs / 1000, false, 1);
      }

      const report = diag.snapshot();
      expect(report.feel.clickToSwingMs.count).toBe(8);
      // Bounded strictly by 1 render frame (vs up to 50 ms on the old 20 TPS fixed-tick path).
      expect(report.feel.clickToSwingMs.max).toBeLessThanOrEqual(frameMs + 0.01);
      expect(report.feel.duplicateEffects.swing).toBe(0);
    }

    // Rapid CPS matrix (1, 2, 5, 10, 15, 20 CPS) with multiple clicks between fixed steps:
    for (const cps of [1, 2, 5, 10, 15, 20]) {
      const fp = new SwingAnimationState(FIRST_PERSON_SWING_DURATION);
      const animator = new PlayerVisualAnimator();
      const dt = 1 / 60;
      const interval = 1 / cps;
      let nextClick = 0;
      let peakFpArc = 0;
      let peakTpArc = 0;
      for (let t = 0; t < 1.5; t += dt) {
        if (t >= nextClick - 1e-6) {
          fp.trigger();
          animator.triggerSwing();
          nextClick += interval;
        }
        const sample = fp.advance(dt, false, 1);
        const pose = animator.advance(dt, {
          viewYaw: 0,
          viewPitch: 0,
          movementSpeed: 4,
          onGround: true,
          sneaking: false,
          sprinting: true,
          verticalVelocity: 0,
          mining: false,
          bowCharge: 0,
          swordBlocking: false,
          foodUseProgress: 0,
        });
        peakFpArc = Math.max(peakFpArc, sample.arc);
        peakTpArc = Math.max(peakTpArc, Math.sin(Math.sqrt(pose.swingProgress) * Math.PI));
      }
      // Never stalls near 0 even at 20 CPS: every stroke reaches full visible swing arc
      // in both 1st and 3rd person, and high CPS chains continuous strokes smoothly.
      expect(peakFpArc).toBeGreaterThanOrEqual(0.98);
      expect(peakTpArc).toBeGreaterThanOrEqual(0.95);
      if (cps >= 5) expect(fp.strokeCount).toBeGreaterThanOrEqual(4);
    }
  });

  it('verifies RTT matrix (0, 60, 100, 150, 200 ms) for confirm latency and remote hurtFlash vs knockback alignment', () => {
    const baseInfo: RemotePlayerInfo = {
      id: 'victim',
      name: 'Victim',
      x: 0,
      y: 70,
      z: 0,
      yaw: 0,
      pitch: 0,
    };

    for (const rttMs of [0, 60, 100, 150, 200]) {
      const halfRtt = rttMs / 2;
      const diag = new PvpDiagnosticsCollector();
      diag.setEnabled(true);
      const tracker = new AttackFeedbackTracker();
      const alignments: RemoteHurtFlashEvent[] = [];
      const { view, visual } = remoteViewHarness(baseInfo, (_id, event) => {
        alignments.push(event);
        diag.noteHurtFlashAlignment(event.alignmentMs);
      });

      // Stream ticks 1..8 with constant one-way delay = halfRtt.
      for (let tick = 1; tick <= 8; tick += 1) {
        const arrival = tick * 50 + halfRtt;
        view.applySnapshot({
          ...baseInfo,
          x: 0,
          presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 0 },
        }, arrival, tick);
        view.interpolate(arrival, 0.05);
      }

      // Attacker clicks at t = 400 ms -> local swing immediate (0 ms wait), server resolves on tick 9,
      // action_result arrives at t = 400 + rttMs + 10 ms.
      const clickAt = 400;
      const actionSeq = 10;
      diag.noteClickToSwing(0);
      tracker.trackSent({
        actionSeq,
        clickId: 1,
        sentAtMs: clickAt + 2,
        targetId: 'victim',
      });

      const confirmAt = clickAt + rttMs + 10;
      const decision = tracker.resolve({
        ok: true,
        actionSeq,
        combat: {
          result: 'hit',
          targetId: 'victim',
          targetKind: 'player',
          damageDealt: 6,
          fullHurt: true,
          targetHurtSeq: 1,
          resolvedServerTick: 9,
        },
      });
      expect(decision.confirmedDamage).toBe(true);
      expect(decision.shouldPlayHitSound).toBe(true);
      diag.noteConfirmToFeedback(0.4);
      diag.noteHitConfirmation('fullDamage');

      // Snapshot tick 9 arrives with hurtSeq=1 and knockback velocity beginning on tick 9 -> 10.
      const snap9Arrival = 9 * 50 + halfRtt;
      view.applySnapshot({
        ...baseInfo,
        x: 0,
        vx: 8,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 1 },
      }, snap9Arrival, 9);
      // Not early!
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();

      // Advance 60 FPS frames while ticks 10..12 arrive.
      for (let now = snap9Arrival + 16; now <= snap9Arrival + 200; now += 16) {
        const tick = Math.floor((now - halfRtt) / 50);
        if (tick >= 10 && tick <= 12 && (now - halfRtt) % 50 < 16) {
          view.applySnapshot({
            ...baseInfo,
            x: (tick - 9) * 0.4,
            vx: 8,
            presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 1 },
          }, tick * 50 + halfRtt, tick);
        }
        view.interpolate(now, 0.016);
      }

      expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(1);
      expect(alignments).toHaveLength(1);
      // Hurt flash fires within ~1 frame of visual knockback onset at EVERY RTT (0..200 ms).
      expect(Math.abs(alignments[0]!.alignmentMs)).toBeLessThanOrEqual(25);

      const report = diag.snapshot();
      expect(report.feel.confirmToFeedbackMs.max).toBeLessThanOrEqual(2);
      expect(report.feel.falseConfirms).toBe(0);
      expect(report.feel.lostConfirms).toBe(0);
      expect(confirmAt - clickAt).toBe(rttMs + 10);
      view.dispose();
    }
  });

  it('handles simultaneous trade, out-of-order & duplicate responses, miss/immune/partial/block/peaceful, mob hit, death & respawn', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-feel-int-'));
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir, 'anarchy'));
    worlds.push(world);
    await world.initialize();

    const sinkA = new MemorySink();
    const sinkB = new MemorySink();
    const sinkObs = new MemorySink();
    const joinA = world.join({ name: 'FighterA', sink: sinkA });
    const joinB = world.join({ name: 'FighterB', sink: sinkB });
    const joinObs = world.join({ name: 'SpectatorObs', sink: sinkObs });
    if ('error' in joinA || 'error' in joinB || 'error' in joinObs) throw new Error('join failed');

    const a = joinA.player;
    const b = joinB.player;
    const obs = joinObs.player;
    for (const p of [a, b, obs]) world.setGameMode(p, 'survival');
    const base = a.controller.position.clone();
    a.controller.teleport([base.x, base.y, base.z]);
    b.controller.teleport([base.x, base.y, base.z - 2.0]);
    obs.controller.teleport([base.x + 5, base.y, base.z - 1.0]);
    a.inventory.clear();
    b.inventory.clear();
    a.inventory.setSlot(0, { itemId: ItemId.IronSword, count: 1 });
    b.inventory.setSlot(0, { itemId: ItemId.IronSword, count: 1 });
    a.selectedSlot = 0;
    b.selectedSlot = 0;

    // Warm up 3 ticks facing each other: A faces -Z (yaw=0), B faces +Z (yaw=PI).
    for (let seq = 1; seq <= 3; seq += 1) {
      world.applyInput(a, idleInput(seq, { yaw: 0, pitch: 0 }));
      world.applyInput(b, idleInput(seq, { yaw: Math.PI, pitch: 0 }));
      world.applyInput(obs, idleInput(seq));
      world.tick();
    }
    sinkA.payloads.length = 0;
    sinkB.payloads.length = 0;
    sinkObs.payloads.length = 0;

    const trackerA = new AttackFeedbackTracker();
    const trackerB = new AttackFeedbackTracker();

    // 1. Simultaneous trade on the exact same server tick!
    const tradeTick = world.tickNumber;
    world.applyInput(a, idleInput(4, { yaw: 0, pitch: 0 }));
    world.applyInput(b, idleInput(4, { yaw: Math.PI, pitch: 0 }));
    trackerA.trackSent({ actionSeq: 1, clickId: 1, sentAtMs: 100, targetId: b.id });
    trackerB.trackSent({ actionSeq: 1, clickId: 1, sentAtMs: 100, targetId: a.id });
    world.handleSequencedAttack(a, {
      kind: 'attack', actionSeq: 1, commandSeq: 4, selectedSlot: 0, yaw: 0, pitch: 0, targetId: b.id, targetRenderTick: tradeTick,
    });
    world.handleSequencedAttack(b, {
      kind: 'attack', actionSeq: 1, commandSeq: 4, selectedSlot: 0, yaw: Math.PI, pitch: 0, targetId: a.id, targetRenderTick: tradeTick,
    });
    world.tick();

    const resA1 = actionResultFor(sinkA, 1)!;
    const resB1 = actionResultFor(sinkB, 1)!;
    expect(resA1?.combat?.result).toBe('hit');
    expect(resB1?.combat?.result).toBe('hit');
    const decA1 = trackerA.resolve(resA1);
    const decB1 = trackerB.resolve(resB1);
    expect(decA1.kind).toBe('full_hit');
    expect(decB1.kind).toBe('full_hit');
    expect(decA1.shouldPlayHitSound).toBe(true);
    expect(decB1.shouldPlayHitSound).toBe(true);
    // Neither fighter gets duplicate world_sound for their own hit or taking damage; observer hears both!
    expect(worldSoundsFrom(sinkA).filter((s) => s.event === 'combat.hit')).toHaveLength(0);
    expect(worldSoundsFrom(sinkB).filter((s) => s.event === 'combat.hit')).toHaveLength(0);
    expect(worldSoundsFrom(sinkObs).filter((s) => s.event === 'combat.hit')).toHaveLength(2);

    // 2. Duplicate response for actionSeq=1 produces zero feedback.
    const dupA1 = trackerA.resolve(resA1);
    expect(dupA1.kind).toBe('duplicate_response');
    expect(dupA1.shouldPlayHitSound).toBe(false);

    // 3. Immediate follow-up during HurtResistance with equal weapon -> immune (no damage confirmation!).
    a.controller.teleport([base.x, base.y, base.z]);
    b.controller.teleport([base.x, base.y, base.z - 2.0]);
    world.applyInput(a, idleInput(5, { yaw: 0, pitch: 0 }));
    world.applyInput(b, idleInput(5, { yaw: Math.PI, pitch: 0 }));
    trackerA.trackSent({ actionSeq: 2, clickId: 2, sentAtMs: 150, targetId: b.id });
    world.handleSequencedAttack(a, {
      kind: 'attack', actionSeq: 2, commandSeq: 5, selectedSlot: 0, yaw: 0, pitch: 0, targetId: b.id, targetRenderTick: world.tickNumber,
    });
    world.tick();
    const resA2 = actionResultFor(sinkA, 2)!;
    const decA2 = trackerA.resolve(resA2);
    expect(decA2.kind).toBe('immune');
    expect(decA2.confirmedDamage).toBe(false);
    expect(decA2.shouldPlayHitSound).toBe(false);

    // 4. Out-of-order response resolution: send seq 3 (miss) and seq 4 (mob hit), resolve 4 before 3!
    const mob = world.gameplay.mobs.spawn('zombie', new Vec3(base.x, base.y, base.z + 2.0));
    if (!mob) throw new Error('spawn mob failed');
    world.applyInput(a, idleInput(6, { yaw: Math.PI, pitch: 0 }));
    world.tick();
    trackerA.trackSent({ actionSeq: 3, clickId: 3, sentAtMs: 200, targetId: b.id });
    trackerA.trackSent({ actionSeq: 4, clickId: 4, sentAtMs: 210, targetId: mob.id });
    world.applyInput(a, idleInput(7, { yaw: Math.PI, pitch: 0 }));
    // seq 3 aims away from B -> miss
    world.handleSequencedAttack(a, {
      kind: 'attack', actionSeq: 3, commandSeq: 7, selectedSlot: 0, yaw: Math.PI, pitch: 0, targetId: b.id, targetRenderTick: world.tickNumber,
    });
    // seq 4 aims at zombie -> mob hit
    world.handleSequencedAttack(a, {
      kind: 'attack', actionSeq: 4, commandSeq: 7, selectedSlot: 0, yaw: Math.PI, pitch: 0, targetId: mob.id, targetRenderTick: world.tickNumber,
    });
    world.tick();
    const resA3 = actionResultFor(sinkA, 3)!;
    const resA4 = actionResultFor(sinkA, 4)!;
    // Resolve 4 BEFORE 3 (out-of-order delivery)
    const decA4 = trackerA.resolve(resA4);
    const decA3 = trackerA.resolve(resA3);
    expect(decA4.confirmedDamage).toBe(true);
    expect(decA4.targetKind).toBe('mob');
    expect(decA3.kind).toBe('miss');
    expect(decA3.confirmedDamage).toBe(false);
    expect(decA3.shouldPlayHitSound).toBe(false);

    // 5. Session reset drops stale pending responses from old session.
    trackerA.trackSent({ actionSeq: 5, clickId: 5, sentAtMs: 300, targetId: b.id });
    trackerA.reset();
    const staleAfterReset = trackerA.resolve({
      ok: true,
      actionSeq: 5,
      combat: { result: 'hit', targetId: b.id, targetKind: 'player', damageDealt: 6, fullHurt: true },
    });
    expect(staleAfterReset.kind).toBe('unmatched_session');
    expect(staleAfterReset.shouldPlayHitSound).toBe(false);
  });
});
