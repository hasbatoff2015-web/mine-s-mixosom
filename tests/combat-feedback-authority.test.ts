import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { createItemStack } from '../src/inventory';
import { ItemId } from '../src/items';
import { Vec3 } from '../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../src/world/import/anarchy';
import { loadServerConfig } from '../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../server/WorldInstance';
import type { ClientInputMessage, ServerActionResultMessage } from '../shared/protocol';
import {
  AttackFeedbackTracker,
  classifyCombatActionResult,
  shouldPlayAuthoritativeHurt,
  spatialPlayerFeedbackAllowed,
} from '../src/net/combatFeedback';
import { SurvivalSystem } from '../src/survival/SurvivalSystem';

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function makeInput(seq: number, yaw = 0, pitch = 0): ClientInputMessage {
  return {
    type: 'input',
    seq,
    clientTick: seq,
    forward: 0,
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

function lookAt(attacker: ServerPlayer, targetPos: { x: number; y: number; z: number }) {
  const origin = attacker.controller.eyePosition();
  const dir = new Vec3(targetPos.x - origin.x, targetPos.y - origin.y, targetPos.z - origin.z).normalize();
  return { yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(dir.y) };
}

function testConfig(dataDir: string, mode: 'anarchy' | 'survival' | 'peaceful' = 'anarchy') {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1',
      PORT: '0',
      WORLD: mode,
      SERVER_MODE: mode,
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

describe('late and duplicate attack feedback', () => {
  it('keeps the pending attack when a provisional duplicate arrives first', () => {
    const tracker = new AttackFeedbackTracker();
    tracker.trackSent({ actionSeq: 4, clickId: 9, sentAtMs: 10, targetId: 'v', targetEpoch: 2 });
    const early = tracker.resolve({ ok: false, actionSeq: 4, reason: 'duplicate' });
    expect(early.provisional).toBe(true);
    expect(early.shouldPlayHitSound).toBe(false);
    expect(tracker.pendingCount).toBe(1);
    const hit = tracker.resolve({
      ok: true,
      actionSeq: 4,
      combat: { result: 'hit', targetKind: 'player', targetId: 'v', damageDealt: 4, fullHurt: true },
    });
    expect(hit.confirmedDamage).toBe(true);
    expect(hit.targetEpoch).toBe(2);
    expect(hit.shouldPlayHitSound).toBe(true);
    const again = tracker.resolve({
      ok: true,
      actionSeq: 4,
      combat: { result: 'hit', targetKind: 'player', targetId: 'v', damageDealt: 4, fullHurt: true },
    });
    expect(again.duplicate).toBe(true);
    expect(again.shouldPlayHitSound).toBe(false);
  });

  it('refuses spatial feedback when the target epoch changed', () => {
    const visible = { showsSpatialCombatFeedback: true, movementEpoch: 4 };
    expect(spatialPlayerFeedbackAllowed({ targetEpoch: 4 }, visible)).toBe(true);
    expect(spatialPlayerFeedbackAllowed({ targetEpoch: 2 }, visible)).toBe(false);
    expect(spatialPlayerFeedbackAllowed({ targetEpoch: 4 }, undefined)).toBe(false);
    expect(spatialPlayerFeedbackAllowed({ targetEpoch: 4 }, {
      showsSpatialCombatFeedback: false,
      movementEpoch: 4,
    })).toBe(false);
  });
});

describe('Authoritative hurt counter ignores non-damage absorption changes', () => {
  it('advances only on accepted damage, including absorption, and not on expiry, replacement, or respawn', () => {
    const survival = new SurvivalSystem();
    expect(shouldPlayAuthoritativeHurt(undefined, 0)).toBe(false);
    expect(shouldPlayAuthoritativeHurt(0, 0)).toBe(false);
    survival.applyEffect({ id: 'absorption', amplifier: 1, durationTicks: 40 });
    expect(survival.absorption).toBe(8);
    expect(survival.hurtSeq).toBe(0);
    const hit = survival.damage(4, 'melee');
    expect(hit.accepted).toBe(true);
    expect(hit.absorbed).toBeGreaterThan(0);
    expect(survival.health).toBe(20);
    expect(survival.hurtSeq).toBe(1);
    expect(shouldPlayAuthoritativeHurt(0, survival.hurtSeq)).toBe(true);
    survival.applyEffect({ id: 'absorption', amplifier: 0, durationTicks: 1 });
    expect(survival.absorption).toBe(4);
    expect(survival.hurtSeq).toBe(1);
    survival.tick(0.05);
    survival.tick(0.05);
    expect(survival.absorption).toBe(0);
    expect(survival.hurtSeq).toBe(1);
    expect(shouldPlayAuthoritativeHurt(1, survival.hurtSeq)).toBe(false);
    survival.respawn();
    expect(survival.health).toBe(20);
    expect(survival.hurtSeq).toBe(1);
    expect(shouldPlayAuthoritativeHurt(1, survival.hurtSeq)).toBe(false);
  });
});

describe('Authoritative combat damage confirmation (Stage 4)', () => {
  it('distinguishes all combat result semantics without treating ok:true as unconditional damage', () => {
    const base = { actionSeq: 1, ok: true };
    const pending = { actionSeq: 1, clickId: 7, sentAtMs: 100, targetId: 'victim' };

    const fullHit = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', damageDealt: 7, fullHurt: true, targetHurtSeq: 3 },
    }, pending);
    expect(fullHit.confirmedDamage).toBe(true);
    expect(fullHit.kind).toBe('full_hit');
    expect(fullHit.shouldPlayHitSound).toBe(true);
    expect(fullHit.shouldSpawnCritParticles).toBe(false);
    expect(fullHit.targetHurtSeq).toBe(3);

    const critHit = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', damageDealt: 10.5, fullHurt: true, critical: true, targetHurtSeq: 4 },
    }, pending);
    expect(critHit.confirmedDamage).toBe(true);
    expect(critHit.kind).toBe('crit_hit');
    expect(critHit.shouldPlayHitSound).toBe(true);
    expect(critHit.shouldSpawnCritParticles).toBe(true);

    const swordBlocked = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', damageDealt: 4, fullHurt: true, swordBlocked: true, targetHurtSeq: 5 },
    }, pending);
    expect(swordBlocked.confirmedDamage).toBe(true);
    expect(swordBlocked.kind).toBe('sword_blocked_hit');
    expect(swordBlocked.shouldPlayHitSound).toBe(true);
    expect(swordBlocked.soundPitch).toBe(0.86);
    expect(swordBlocked.soundVolume).toBe(0.85);
    expect(fullHit.soundPitch).toBe(1);
    expect(fullHit.soundVolume).toBe(1);
    expect(critHit.soundPitch).toBe(1.12);
    expect(critHit.soundVolume).toBe(1.05);

    const partial = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', damageDealt: 3, fullHurt: false },
    }, pending);
    expect(partial.confirmedDamage).toBe(true);
    expect(partial.kind).toBe('partial_hit');
    expect(partial.shouldPlayHitSound).toBe(true);
    expect(partial.soundPitch).toBe(0.95);
    expect(partial.soundVolume).toBe(0.78);
    expect(partial.shouldSpawnCritParticles).toBe(false);

    const partialCrit = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', damageDealt: 1.5, fullHurt: false, critical: true },
    }, pending);
    expect(partialCrit.kind).toBe('partial_hit');
    expect(partialCrit.confirmedDamage).toBe(true);
    expect(partialCrit.shouldSpawnCritParticles).toBe(false);

    for (const damageDealt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY] as const) {
      const rejected = classifyCombatActionResult({
        ...base,
        combat: { result: 'hit', targetKind: 'player', damageDealt, fullHurt: true, critical: true, killed: true },
      }, pending);
      expect(rejected.confirmedDamage).toBe(false);
      expect(rejected.shouldPlayHitSound).toBe(false);
      expect(rejected.shouldSpawnCritParticles).toBe(false);
    }
    const missing = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', fullHurt: true, critical: true, killed: true },
    }, pending);
    expect(missing.confirmedDamage).toBe(false);
    expect(missing.shouldSpawnCritParticles).toBe(false);
    const absorbed = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'player', damageDealt: 4, fullHurt: true },
    }, pending);
    expect(absorbed.confirmedDamage).toBe(true);

    const minecart = classifyCombatActionResult({
      ...base,
      combat: { result: 'hit', targetKind: 'minecart' },
    }, pending);
    expect(minecart.confirmedDamage).toBe(false);
    expect(minecart.kind).toBe('minecart_break');
    expect(minecart.shouldPlayHitSound).toBe(false);

    for (const [result, expectedKind] of [
      ['immune', 'immune'],
      ['blocked', 'protected'],
      ['miss', 'miss'],
      ['occluded', 'occluded'],
      ['out_of_reach', 'out_of_reach'],
    ] as const) {
      const outcome = classifyCombatActionResult({
        ...base,
        combat: { result, targetId: 'victim' },
      }, pending);
      expect(outcome.confirmedDamage).toBe(false);
      expect(outcome.shouldPlayHitSound).toBe(false);
      expect(outcome.shouldSpawnCritParticles).toBe(false);
      expect(outcome.kind).toBe(expectedKind);
    }

    const denied = classifyCombatActionResult({
      actionSeq: 1,
      ok: false,
      reason: 'stale',
      combat: { result: 'stale', staleReason: 'target_pose_too_old' },
    }, pending);
    expect(denied.confirmedDamage).toBe(false);
    expect(denied.shouldPlayHitSound).toBe(false);
    expect(denied.kind).toBe('network_denied');
  });

  it('handles out-of-order responses, deduplicates duplicate actionSeq, and isolates sessions on reset', () => {
    const tracker = new AttackFeedbackTracker();
    tracker.trackSent({ actionSeq: 10, clickId: 1, sentAtMs: 100, targetId: 'A' });
    tracker.trackSent({ actionSeq: 11, clickId: 2, sentAtMs: 110, targetId: 'B' });

    // Out-of-order: 11 arrives before 10
    const r11 = tracker.resolve({
      actionSeq: 11,
      ok: true,
      combat: { result: 'hit', targetKind: 'player', targetId: 'B', damageDealt: 7, fullHurt: true },
    });
    expect(r11.confirmedDamage).toBe(true);
    expect(r11.clickId).toBe(2);
    expect(r11.targetId).toBe('B');

    // Duplicate 11 must NEVER confirm damage or play sound twice
    const r11Dup = tracker.resolve({
      actionSeq: 11,
      ok: true,
      combat: { result: 'hit', targetKind: 'player', targetId: 'B', damageDealt: 7, fullHurt: true },
    });
    expect(r11Dup.duplicate).toBe(true);
    expect(r11Dup.kind).toBe('duplicate_response');
    expect(r11Dup.confirmedDamage).toBe(false);
    expect(r11Dup.shouldPlayHitSound).toBe(false);

    // Delayed 10 resolves normally
    const r10 = tracker.resolve({
      actionSeq: 10,
      ok: true,
      combat: { result: 'immune', targetKind: 'player', targetId: 'A' },
    });
    expect(r10.confirmedDamage).toBe(false);
    expect(r10.kind).toBe('immune');
    expect(r10.clickId).toBe(1);

    // Session switch / reconnect clears pending; stale response from previous session is rejected
    tracker.trackSent({ actionSeq: 12, clickId: 3, sentAtMs: 120, targetId: 'A' });
    tracker.reset();
    const staleSession = tracker.resolve({
      actionSeq: 12,
      ok: true,
      combat: { result: 'hit', targetKind: 'player', targetId: 'A', damageDealt: 7, fullHurt: true },
    });
    expect(staleSession.unmatched).toBe(true);
    expect(staleSession.kind).toBe('unmatched_session');
    expect(staleSession.confirmedDamage).toBe(false);
    expect(staleSession.shouldPlayHitSound).toBe(false);
  });

  describe('server authoritative combat fields across real WorldInstance strikes', { timeout: 30_000 }, () => {
    const dirs: string[] = [];
    const worlds: WorldInstance[] = [];

    afterEach(async () => {
      for (const world of worlds.splice(0)) await world.stop();
      await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
    });

    it('emits fullHurt, partial differential damage, swordBlocked, critical, peaceful blocked, and targetHurtSeq', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'fc-combat-auth-'));
      dirs.push(dir);
      const world = new WorldInstance(testConfig(dir, 'anarchy'));
      worlds.push(world);
      await world.initialize();

      const aSink = new MemorySink();
      const vSink = new MemorySink();
      const aJoin = world.join({ sink: aSink, name: 'Attacker' });
      const vJoin = world.join({ sink: vSink, name: 'Victim' });
      if ('error' in aJoin || 'error' in vJoin) throw new Error('join failed');
      const attacker = aJoin.player;
      const victim = vJoin.player;

      for (let z = 18; z <= 25; z += 1) {
        for (let x = 18; x <= 25; x += 1) {
          world.world.setBlock(x, 99, z, BlockId.Stone);
          for (let y = 100; y <= 106; y += 1) world.world.setBlock(x, y, z, BlockId.Air);
        }
      }

      attacker.inventory.clear();
      attacker.inventory.setSlot(0, createItemStack(ItemId.WoodenSword)); // 5 dmg
      attacker.inventory.setSlot(1, createItemStack(ItemId.DiamondSword)); // 8 dmg
      attacker.selectedSlot = 0;
      victim.inventory.clear();
      victim.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
      victim.selectedSlot = 0;

      attacker.controller.teleport([20.5, 100, 20.5]);
      victim.controller.teleport([20.5, 100, 22.5]);
      const look = lookAt(attacker, { x: 20.5, y: 100.9, z: 22.5 });
      world.applyInput(attacker, makeInput(1, look.yaw, look.pitch));
      world.applyInput(victim, makeInput(1));
      world.tick();

      // 1. Standard full hit with Wooden Sword (5 dmg)
      const hit1 = world.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 1,
        commandSeq: 1,
        selectedSlot: 0,
        yaw: look.yaw,
        pitch: look.pitch,
        targetId: victim.id,
        targetRenderTick: world.tickNumber,
      });
      expect(hit1.status).toBe('resolved');
      if (hit1.status !== 'resolved') throw new Error('expected resolved');
      expect(hit1.result.ok).toBe(true);
      expect(hit1.result.combat).toMatchObject({
        result: 'hit',
        targetKind: 'player',
        fullHurt: true,
        targetHurtSeq: 1,
        resolvedServerTick: world.tickNumber,
      });
      expect(hit1.result.combat?.damageDealt).toBeGreaterThan(0);

      // 2. Immediate follow-up with same Wooden Sword -> immune (no damage!)
      const immune = world.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 2,
        commandSeq: 1,
        selectedSlot: 0,
        yaw: look.yaw,
        pitch: look.pitch,
        targetId: victim.id,
        targetRenderTick: world.tickNumber,
      });
      expect(immune.status).toBe('resolved');
      if (immune.status !== 'resolved') throw new Error('expected resolved');
      expect(immune.result.ok).toBe(true);
      expect(immune.result.combat?.result).toBe('immune');
      expect(immune.result.combat?.damageDealt).toBeUndefined();
      expect(immune.result.combat?.fullHurt).toBeUndefined();

      // 3. Immediate follow-up with stronger Diamond Sword during hurt resistance -> partial damage (fullHurt === false!)
      attacker.selectedSlot = 1;
      world.applyInput(attacker, { ...makeInput(2, look.yaw, look.pitch), selectedSlot: 1 });
      world.applyInput(victim, makeInput(2));
      victim.controller.teleport([20.5, 100, 22.5]);
      world.tick();
      const partial = world.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 3,
        commandSeq: 2,
        selectedSlot: 1,
        yaw: look.yaw,
        pitch: look.pitch,
        targetId: victim.id,
        targetRenderTick: world.tickNumber,
      });
      expect(partial.status).toBe('resolved');
      if (partial.status !== 'resolved') throw new Error('expected resolved');
      expect(partial.result.combat).toMatchObject({
        result: 'hit',
        targetKind: 'player',
        fullHurt: false,
      });
      expect(partial.result.combat?.damageDealt).toBeGreaterThan(0);
      expect(partial.result.combat?.targetHurtSeq).toBeUndefined();

      // 4. Advance past 10-tick hurt resistance, have victim sword-block, and attacker land a critical hit
      for (let seq = 3; seq <= 14; seq += 1) {
        victim.controller.teleport([20.5, 100, 22.5]);
        victim.survival.restore({ health: 20 });
        world.applyInput(attacker, { ...makeInput(seq, look.yaw, look.pitch), selectedSlot: 1 });
        world.applyInput(victim, makeInput(seq));
        world.tick();
      }
      victim.combat.setHeldItem(ItemId.DiamondSword);
      victim.combat.swordBlocking = true;
      // Set attacker falling state on next tick pose for authoritative crit
      attacker.controller.onGround = false;
      attacker.controller.fallDistance = 1.2;
      attacker.controller.sprinting = false;
      attacker.controller.velocity.y = -3;
      const latestPose = attacker.combatPoseHistory.at(-1)!;
      Object.assign(latestPose, { onGround: false, fallDistance: 1.2, sprinting: false });

      const critBlocked = world.attackSequenced(attacker, {
        kind: 'attack',
        actionSeq: 4,
        commandSeq: 14,
        selectedSlot: 1,
        yaw: look.yaw,
        pitch: look.pitch,
        targetId: victim.id,
        targetRenderTick: world.tickNumber,
      });
      expect(critBlocked.status).toBe('resolved');
      if (critBlocked.status !== 'resolved') throw new Error('expected resolved');
      expect(critBlocked.result.combat).toMatchObject({
        result: 'hit',
        targetKind: 'player',
        fullHurt: true,
        critical: true,
        swordBlocked: true,
        targetHurtSeq: 2,
      });
      expect(critBlocked.result.combat?.damageDealt).toBeGreaterThan(0);

      // Verify peaceful server denies PvP with result === 'blocked' and zero damage
      const peacefulDir = await mkdtemp(join(tmpdir(), 'fc-combat-peaceful-'));
      dirs.push(peacefulDir);
      const peaceful = new WorldInstance(testConfig(peacefulDir, 'peaceful'));
      worlds.push(peaceful);
      await peaceful.initialize();
      const pa = peaceful.join({ sink: new MemorySink(), name: 'PAttacker' });
      const pv = peaceful.join({ sink: new MemorySink(), name: 'PVictim' });
      if ('error' in pa || 'error' in pv) throw new Error('peaceful join failed');
      pa.player.controller.teleport([20.5, 100, 20.5]);
      pv.player.controller.teleport([20.5, 100, 22.5]);
      const pLook = lookAt(pa.player, { x: 20.5, y: 100.9, z: 22.5 });
      peaceful.applyInput(pa.player, makeInput(1, pLook.yaw, pLook.pitch));
      peaceful.applyInput(pv.player, makeInput(1));
      peaceful.tick();
      const blocked = peaceful.attackSequenced(pa.player, {
        kind: 'attack',
        actionSeq: 1,
        commandSeq: 1,
        selectedSlot: 0,
        yaw: pLook.yaw,
        pitch: pLook.pitch,
        targetId: pv.player.id,
        targetRenderTick: peaceful.tickNumber,
      });
      expect(blocked.status).toBe('resolved');
      if (blocked.status !== 'resolved') throw new Error('expected resolved');
      const decision = classifyCombatActionResult(blocked.result as ServerActionResultMessage);
      expect(decision.kind).toBe('protected');
      expect(decision.confirmedDamage).toBe(false);
      expect(decision.shouldPlayHitSound).toBe(false);
    });
  });
});
