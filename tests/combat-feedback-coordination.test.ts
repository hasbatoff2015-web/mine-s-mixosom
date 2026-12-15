import * as THREE from 'three';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDLE_PLAYER_PRESENTATION } from '../shared/playerPresentation';
import type { ClientInputMessage, RemotePlayerInfo, WorldSoundEvent } from '../shared/protocol';
import { BlockId } from '../src/blocks';
import { ItemId } from '../src/items';
import { Vec3 } from '../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../src/world/import/anarchy';
import { RemotePlayerView, type RemoteHurtFlashEvent } from '../src/net/RemotePlayerView';
import {
  CRIT_HIT_MAX_BURSTS,
  CRIT_HIT_PARTICLE_COUNT,
  CombatHitParticles,
} from '../src/rendering/CombatHitParticles';
import type { PlayerVisual } from '../src/rendering/player/PlayerVisual';
import type { VoxelWorld } from '../src/world/World';
import { loadServerConfig } from '../server/config';
import { WorldInstance } from '../server/WorldInstance';

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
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

function worldSoundsFrom(sink: MemorySink): Array<WorldSoundEvent & Record<string, unknown>> {
  return sink.payloads.flatMap((payload) => {
    if (!payload || typeof payload !== 'object') return [];
    const message = payload as { type?: string; sounds?: Array<WorldSoundEvent & Record<string, unknown>> };
    if (message.type !== 'world_sound' || !Array.isArray(message.sounds)) return [];
    return message.sounds;
  });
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

describe('Combat visual & audio feedback coordination (Stage 4)', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  describe('RemotePlayerView timeline alignment for hurt flash, swing, and death', () => {
    const baseInfo: RemotePlayerInfo = {
      id: 'target',
      name: 'Target',
      x: 0,
      y: 70,
      z: 0,
      yaw: 0,
      pitch: 0,
    };

    it('aligns remote hurt flash with the displayed knockback tick instead of flashing early on arrival', () => {
      const events: RemoteHurtFlashEvent[] = [];
      const { view, visual } = remoteViewHarness(baseInfo, (_id, event) => events.push(event));

      // Stream ticks 1..5 at 50 ms intervals and render so lastRenderedPose trails by ~2 ticks (~100 ms).
      for (let tick = 1; tick <= 5; tick += 1) {
        const t = tick * 50;
        view.applySnapshot({ ...baseInfo, x: 0, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 0 } }, t, tick);
        view.interpolate(t, 0.05);
      }
      expect(view.lastRenderTick).toBeLessThan(4.5);

      // Tick 6 arrives with hurtSeq=1 and knockback velocity beginning on tick 6 -> 7.
      view.applySnapshot(
        { ...baseInfo, x: 0, vx: 8, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 1 } },
        300,
        6,
      );
      // Must NOT flash early while model is still rendering tick ~4.
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();

      // Advance render frames (16 ms steps) as ticks 7..9 arrive with knockback displacement.
      let flashFrameTick: number | undefined;
      for (let now = 316; now <= 480; now += 16) {
        const serverTick = Math.floor(now / 50);
        if (serverTick >= 7 && serverTick <= 9 && now % 50 < 16) {
          view.applySnapshot(
            { ...baseInfo, x: (serverTick - 6) * 0.4, vx: 8, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 1 } },
            serverTick * 50,
            serverTick,
          );
        }
        const pose = view.interpolate(now, 0.016);
        if (visual.triggerHurtFlash.mock.calls.length > 0 && flashFrameTick === undefined) {
          flashFrameTick = pose?.renderTick;
        }
      }

      expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(1);
      expect(flashFrameTick).toBeGreaterThanOrEqual(6);
      expect(events).toHaveLength(1);
      // Aligned within ~1 render frame of knockback onset (not -100 ms early!).
      expect(Math.abs(events[0]!.alignmentMs)).toBeLessThanOrEqual(25);
      view.dispose();
    });

    it('handles consecutive hits, skipped snapshots, death onset alignment, respawn, and reconnect baseline', () => {
      const { view, visual } = remoteViewHarness({
        ...baseInfo,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 3, swingSeq: 5 },
      });

      // Establish timeline at ticks 1..3 with baseline hurtSeq=3, swingSeq=5 -> zero historical replay.
      for (let tick = 1; tick <= 3; tick += 1) {
        view.applySnapshot({
          ...baseInfo,
          presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 3, swingSeq: 5 },
        }, tick * 50, tick);
        view.interpolate(tick * 50, 0.05);
      }
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
      expect(visual.swing).not.toHaveBeenCalled();

      // Skipped snapshots: jump from tick 3 to tick 6 with coalesced hurtSeq 3 -> 5 and swingSeq 5 -> 6.
      view.applySnapshot({
        ...baseInfo,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 5, swingSeq: 6 },
      }, 300, 6);
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
      expect(visual.swing).not.toHaveBeenCalled();

      // Advance clock to renderTick >= 6: fires exactly ONCE for coalesced hurtSeq=5 and ONCE for swingSeq=6.
      for (let now = 316; now <= 460; now += 16) {
        view.interpolate(now, 0.016);
      }
      expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(1);
      expect(visual.swing).toHaveBeenCalledTimes(1);

      // Consecutive lethal hit at tick 9: defers death pose until renderTick >= 9.
      view.applySnapshot({
        ...baseInfo,
        dead: true,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 6, swingSeq: 6 },
      } as never, 450, 9);
      const callsBeforeDeathTick = visual.update.mock.calls.length;
      view.interpolate(466, 0.016);
      const earlyState = visual.update.mock.calls[callsBeforeDeathTick]?.[1];
      expect(earlyState?.deathProgress ?? 0).toBe(0);

      for (let now = 482; now <= 620; now += 16) {
        view.interpolate(now, 0.016);
      }
      expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(2);
      const lateState = visual.update.mock.calls[visual.update.mock.calls.length - 1]?.[1];
      expect(lateState?.deathProgress ?? 0).toBeGreaterThan(0);

      // Reconnect reset baselines hurtSeq=10 and clears queues -> no historical flash or swing.
      view.reset({
        ...baseInfo,
        dead: false,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 10, swingSeq: 12 },
      }, 700);
      view.interpolate(716, 0.016);
      expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(2);
      expect(visual.swing).toHaveBeenCalledTimes(1);
      view.dispose();
    });

    it('drops deferred swings and hurt flashes after a teleport, epoch change, or respawn', () => {
      const { view, visual } = remoteViewHarness(baseInfo);
      for (let tick = 1; tick <= 4; tick += 1) {
        view.applySnapshot({
          ...baseInfo,
          movementEpoch: 1,
          presentation: IDLE_PLAYER_PRESENTATION,
        }, tick * 50, tick);
        view.interpolate(tick * 50, 0.05);
      }
      view.applySnapshot({
        ...baseInfo,
        movementEpoch: 1,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 1, swingSeq: 1 },
      }, 250, 5);
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
      expect(visual.swing).not.toHaveBeenCalled();
      view.applySnapshot({
        ...baseInfo,
        x: 40,
        movementEpoch: 2,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 1, swingSeq: 1 },
      }, 300, 6);
      for (let now = 316; now <= 700; now += 16) view.interpolate(now, 0.016);
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
      expect(visual.swing).not.toHaveBeenCalled();
      view.applySnapshot({
        ...baseInfo,
        x: 40,
        movementEpoch: 2,
        dead: true,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 2, swingSeq: 1 },
      } as never, 360, 7);
      view.applySnapshot({
        ...baseInfo,
        x: 40,
        movementEpoch: 3,
        dead: false,
        presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 2, swingSeq: 2 },
      } as never, 410, 8);
      for (let now = 426; now <= 900; now += 16) view.interpolate(now, 0.016);
      expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
      expect(visual.swing).not.toHaveBeenCalled();
      view.dispose();
    });
  });

  describe('CombatHitParticles bounded crit burst lifecycle', () => {
    it('caps active bursts and expires cleanly without leaks', () => {
      const particles = new CombatHitParticles();
      for (let i = 0; i < CRIT_HIT_MAX_BURSTS + 4; i += 1) {
        particles.burst(i, 70, 0, () => 0.5);
      }
      expect(particles.activeBurstCount).toBe(CRIT_HIT_MAX_BURSTS);
      expect(particles.particleCount).toBe(CRIT_HIT_MAX_BURSTS * CRIT_HIT_PARTICLE_COUNT);

      for (let step = 0; step < 30; step += 1) particles.update(0.02);
      expect(particles.activeBurstCount).toBe(0);
      expect(particles.particleCount).toBe(0);
      particles.dispose();
    });
  });

  describe('Server world sound deduplication for attacker, victim, and observers', () => {
    it('excludes attacker and victim from melee combat.hit world_sound while notifying nearby observers only', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'fc-sound-dedup-'));
      dirs.push(dir);
      const world = new WorldInstance(testConfig(dir));
      worlds.push(world);
      await world.initialize();

      const attackerSink = new MemorySink();
      const victimSink = new MemorySink();
      const observerSink = new MemorySink();
      const farSink = new MemorySink();

      const aJoin = world.join({ name: 'Attacker', sink: attackerSink });
      const vJoin = world.join({ name: 'Victim', sink: victimSink });
      const oJoin = world.join({ name: 'Observer', sink: observerSink });
      const fJoin = world.join({ name: 'FarObserver', sink: farSink });
      if ('error' in aJoin || 'error' in vJoin || 'error' in oJoin || 'error' in fJoin) {
        throw new Error('join failed');
      }

      const attacker = aJoin.player;
      const victim = vJoin.player;
      const observer = oJoin.player;
      const far = fJoin.player;

      const base = attacker.controller.position.clone();
      for (const p of [attacker, victim, observer, far]) {
        world.setGameMode(p, 'survival');
      }
      attacker.controller.teleport([base.x, base.y, base.z]);
      victim.controller.teleport([base.x, base.y, base.z - 2.0]);
      observer.controller.teleport([base.x + 6, base.y, base.z - 2.0]);
      far.controller.teleport([base.x + 60, base.y, base.z - 2.0]);
      attacker.inventory.clear();
      attacker.inventory.setSlot(0, { itemId: ItemId.IronSword, count: 1 });
      attacker.selectedSlot = 0;

      for (let seq = 1; seq <= 3; seq += 1) {
        world.applyInput(attacker, idleInput(seq, { yaw: 0, pitch: 0 }));
        world.applyInput(victim, idleInput(seq));
        world.applyInput(observer, idleInput(seq));
        world.applyInput(far, idleInput(seq));
        world.tick();
      }
      attackerSink.payloads.length = 0;
      victimSink.payloads.length = 0;
      observerSink.payloads.length = 0;
      farSink.payloads.length = 0;

      world.applyInput(attacker, idleInput(4, { yaw: 0, pitch: 0 }));
      world.handleSequencedAttack(attacker, {
        kind: 'attack',
        actionSeq: 101,
        commandSeq: 4,
        selectedSlot: 0,
        yaw: 0,
        pitch: 0,
        targetId: victim.id,
        targetRenderTick: world.tickNumber,
      });
      world.tick();

      // Attacker gets authoritative action_result hit with zero duplicate world_sound.
      const attackerResult = attackerSink.payloads.find(
        (p) => (p as { type?: string; actionSeq?: number }).type === 'action_result'
          && (p as { actionSeq?: number }).actionSeq === 101,
      ) as { combat?: { result?: string; damageDealt?: number } } | undefined;
      expect(attackerResult?.combat?.result).toBe('hit');
      expect(attackerResult?.combat?.damageDealt).toBeGreaterThan(0);
      expect(worldSoundsFrom(attackerSink).filter((s) => s.event === 'combat.hit')).toHaveLength(0);

      // Victim hears local player.hurt via health packet, not duplicate distance-0 combat.hit.
      const victimHealth = victimSink.payloads.find(
        (p) => (p as { type?: string }).type === 'health',
      ) as { health?: number } | undefined;
      expect(victimHealth?.health).toBeLessThan(20);
      expect(worldSoundsFrom(victimSink).filter((s) => s.event === 'combat.hit')).toHaveLength(0);

      // Nearby observer hears spatial combat.hit once, with no leaked server-only fields.
      const obsHits = worldSoundsFrom(observerSink).filter((s) => s.event === 'combat.hit');
      expect(obsHits).toHaveLength(1);
      expect('excludePlayerIds' in obsHits[0]!).toBe(false);

      // Far observer beyond 20 blocks hears nothing.
      expect(worldSoundsFrom(farSink).filter((s) => s.event === 'combat.hit')).toHaveLength(0);

      // Mob hit: attacker also avoids duplicate world_sound while nearby observer hears spatial combat.hit.
      const mob = world.gameplay.mobs.spawn('zombie', new Vec3(base.x, base.y, base.z + 2.0));
      if (!mob) throw new Error('failed to spawn mob');
      attackerSink.payloads.length = 0;
      observerSink.payloads.length = 0;
      world.applyInput(attacker, idleInput(5, { yaw: Math.PI, pitch: 0 }));
      world.tick();
      world.applyInput(attacker, idleInput(6, { yaw: Math.PI, pitch: 0 }));
      world.handleSequencedAttack(attacker, {
        kind: 'attack',
        actionSeq: 102,
        commandSeq: 6,
        selectedSlot: 0,
        yaw: Math.PI,
        pitch: 0,
        targetId: mob.id,
        targetRenderTick: world.tickNumber,
      });
      world.tick();
      const mobResult = attackerSink.payloads.find(
        (p) => (p as { type?: string; actionSeq?: number }).type === 'action_result'
          && (p as { actionSeq?: number }).actionSeq === 102,
      ) as { combat?: { result?: string; targetKind?: string; damageDealt?: number } } | undefined;
      expect(mobResult?.combat?.result).toBe('hit');
      expect(mobResult?.combat?.targetKind).toBe('mob');
      expect(mobResult?.combat?.damageDealt).toBeGreaterThan(0);
      expect(worldSoundsFrom(attackerSink).filter((s) => s.event === 'combat.hit')).toHaveLength(0);
      expect(worldSoundsFrom(observerSink).filter((s) => s.event === 'combat.hit')).toHaveLength(1);
    });
  });
});
