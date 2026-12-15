import * as THREE from 'three';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { createItemStack } from '../../src/inventory';
import { Vec3 } from '../../src/math/vec3';
import { viewDirectionFromLook } from '../../src/player/localAim';
import { rayAabbDistance } from '../../src/world/collision';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import {
  MAX_PENDING_MELEE_TICKS,
  MAX_PENDING_MELEE_ACTIONS,
  MAX_PVP_REWIND_TICKS,
  combatPoseForCommand,
} from '../../server/combatPoseHistory';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import type { AttackAction } from '../../shared/playerActions';
import type { ClientInputMessage, ServerActionResultMessage } from '../../shared/protocol';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-melee-rewind-'));
}

function testConfig(dataDir: string, plugins = false) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: plugins,
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

function input(seq: number, yaw = 0, pitch = 0): ClientInputMessage {
  return {
    type: 'input', seq, clientTick: seq, forward: 0, right: 0, jump: false,
    sneak: false, sprint: false, descend: false, flySprint: false,
    yaw, pitch, selectedSlot: 0,
  };
}

function lookAt(attacker: ServerPlayer, target: ServerPlayer | { x: number; y: number; z: number }) {
  const origin = attacker.controller.eyePosition();
  const point = 'controller' in target
    ? new Vec3(target.controller.position.x, target.controller.position.y + 0.9, target.controller.position.z)
    : new Vec3(target.x, target.y, target.z);
  const direction = point.sub(origin).normalize();
  return {
    yaw: Math.atan2(-direction.x, -direction.z),
    pitch: Math.asin(direction.y),
  };
}

function action(
  actionSeq: number,
  commandSeq: number,
  look: { yaw: number; pitch: number },
  target?: ServerPlayer,
  targetRenderTick?: number,
): AttackAction {
  return {
    kind: 'attack', actionSeq, commandSeq, selectedSlot: 0,
    yaw: look.yaw, pitch: look.pitch,
    ...(target ? { targetId: target.id, targetRenderTick } : {}),
  };
}

function result(sink: MemorySink, actionSeq: number): ServerActionResultMessage {
  let found: unknown;
  for (let index = sink.payloads.length - 1; index >= 0; index -= 1) {
    const candidate = sink.payloads[index] as Partial<ServerActionResultMessage>;
    if (candidate.type === 'action_result' && candidate.actionSeq === actionSeq) {
      found = candidate;
      break;
    }
  }
  if (!found) throw new Error(`missing action_result ${actionSeq}`);
  return found as ServerActionResultMessage;
}

describe('sequenced melee PvP lag compensation', { timeout: 30_000 }, () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(withPlugins = false) {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir, withPlugins));
    worlds.push(world);
    await world.initialize();
    if (withPlugins) {
      await world.loadPlugins();
      await world.plugins.enableAll();
    }
    const attackerSink = new MemorySink();
    const victimSink = new MemorySink();
    const a = world.join({ sink: attackerSink, name: 'Attacker' });
    const b = world.join({ sink: victimSink, name: 'Victim' });
    if ('error' in a || 'error' in b) throw new Error('join failed');
    a.player.controller.teleport([20.5, 100, 20.5]);
    b.player.controller.teleport([20.5, 100, 22.5]);
    world.world.setBlock(20, 99, 20, BlockId.Stone);
    world.world.setBlock(20, 99, 22, BlockId.Stone);
    a.player.inventory.clear();
    a.player.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    return { world, attacker: a.player, victim: b.player, attackerSink, victimSink };
  }

  function recordInitial(world: WorldInstance, attacker: ServerPlayer, victim: ServerPlayer, seq = 1) {
    const look = lookAt(attacker, victim);
    world.applyInput(attacker, input(seq, look.yaw, look.pitch));
    world.applyInput(victim, input(seq));
    world.tick();
    return look;
  }

  function recordStationaryTimeline(
    world: WorldInstance,
    attacker: ServerPlayer,
    victim: ServerPlayer,
    throughSeq: number,
  ) {
    let look = lookAt(attacker, victim);
    for (let seq = 1; seq <= throughSeq; seq += 1) {
      look = lookAt(attacker, victim);
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
    }
    return look;
  }

  function enqueueAttackerBacklog(
    world: WorldInstance,
    attacker: ServerPlayer,
    fromSeq: number,
    throughSeq: number,
    look: { yaw: number; pitch: number },
  ): void {
    for (let seq = fromSeq; seq <= throughSeq; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
    }
  }

  it('FAST FLICK waits for command N and uses its authoritative look, never the old pose', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    world.applyInput(attacker, input(1, 0, 0));
    world.applyInput(victim, input(1));
    world.tick();
    const look = lookAt(attacker, victim);
    world.applyInput(attacker, input(2, look.yaw, look.pitch));
    attackerSink.payloads.length = 0;
    const before = victim.survival.health;
    world.handleSequencedAttack(attacker, action(1, 2, look, victim, 1));
    expect(attacker.pendingAttacks).toHaveLength(1);
    expect(victim.survival.health).toBe(before);
    expect(attackerSink.payloads.some((entry) => (entry as { type?: string }).type === 'action_result')).toBe(false);
    world.tick();
    expect(attacker.pendingAttacks).toHaveLength(0);
    expect(victim.survival.health).toBeLessThan(before);
    expect(result(attackerSink, 1).combat?.result).toBe('hit');
    expect(combatPoseForCommand(attacker.combatPoseHistory, 2)?.yaw).toBeCloseTo(look.yaw);
  });

  it('MOVING TARGET hits the rendered historical AABB when the current ray would miss', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordInitial(world, attacker, victim);
    victim.controller.teleport([22.5, 100, 22.5]);
    world.applyInput(victim, input(2));
    world.tick();
    const attackerPose = combatPoseForCommand(attacker.combatPoseHistory, 1)!;
    const currentMiss = rayAabbDistance(
      { x: attackerPose.eyeX, y: attackerPose.eyeY, z: attackerPose.eyeZ },
      viewDirectionFromLook(attackerPose.yaw, attackerPose.pitch),
      victim.controller.aabb,
    );
    expect(currentMiss).toBeUndefined();
    const before = victim.survival.health;
    attackerSink.payloads.length = 0;
    world.handleSequencedAttack(attacker, action(1, 1, look, victim, 1));
    expect(victim.survival.health).toBeLessThan(before);
    expect(result(attackerSink, 1).combat).toMatchObject({
      result: 'hit', requestedRenderTick: 1, resolvedRenderTick: 1, rewindTicks: 1,
    });
  });

  it('STATIONARY TARGET + QUEUE BACKLOG keeps receive-time-valid rewind after four pending ticks', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordStationaryTimeline(world, attacker, victim, 4);
    const receivedServerTick = world.tickNumber;
    const targetRenderTick = receivedServerTick - 2.5;
    enqueueAttackerBacklog(world, attacker, 5, 8, look);
    attackerSink.payloads.length = 0;
    const before = victim.survival.health;
    const start = victim.controller.position.clone();

    world.handleSequencedAttack(attacker, action(1, 8, look, victim, targetRenderTick));
    expect(attacker.pendingAttacks).toHaveLength(1);
    for (let tick = 0; tick < 4; tick += 1) world.tick();

    expect(victim.controller.position.distanceTo(start)).toBeLessThan(1e-6);
    expect(victim.survival.health).toBeLessThan(before);
    expect(result(attackerSink, 1).combat).toMatchObject({
      result: 'hit', requestedRenderTick: targetRenderTick, resolvedRenderTick: targetRenderTick,
      receivedServerTick, pendingTicks: 4, rewindTicks: 2.5,
    });
  });

  it('MOVING TARGET + QUEUE BACKLOG executes against the AABB validated at receive time', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const historicalLook = recordInitial(world, attacker, victim);
    const targetRenderTick = world.tickNumber;
    victim.controller.teleport([22.5, 100, 22.5]);
    world.world.setBlock(22, 99, 22, BlockId.Stone);
    for (let seq = 2; seq <= 4; seq += 1) {
      world.applyInput(attacker, input(seq, historicalLook.yaw, historicalLook.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
    }
    const receivedServerTick = world.tickNumber;
    enqueueAttackerBacklog(world, attacker, 5, 8, historicalLook);
    const attackerPose = combatPoseForCommand(attacker.combatPoseHistory, 4)!;
    expect(rayAabbDistance(
      { x: attackerPose.eyeX, y: attackerPose.eyeY, z: attackerPose.eyeZ },
      viewDirectionFromLook(attackerPose.yaw, attackerPose.pitch),
      victim.controller.aabb,
    )).toBeUndefined();
    attackerSink.payloads.length = 0;
    const before = victim.survival.health;

    world.handleSequencedAttack(attacker, action(1, 8, historicalLook, victim, targetRenderTick));
    for (let tick = 0; tick < 4; tick += 1) world.tick();

    expect(world.tickNumber).toBe(receivedServerTick + 4);
    expect(victim.survival.health).toBeLessThan(before);
    expect(result(attackerSink, 1).combat).toMatchObject({
      result: 'hit', requestedRenderTick: targetRenderTick, resolvedRenderTick: targetRenderTick,
      receivedServerTick, pendingTicks: 4, rewindTicks: 3,
    });
  });

  it('rejects rewind older than five ticks and any future target tick', async () => {
    const old = await boot();
    const look = recordInitial(old.world, old.attacker, old.victim);
    old.victim.controller.teleport([24.5, 100, 22.5]);
    for (let seq = 2; seq <= MAX_PVP_REWIND_TICKS + 2; seq += 1) {
      old.world.applyInput(old.victim, input(seq));
      old.world.tick();
    }
    const before = old.victim.survival.health;
    old.attackerSink.payloads.length = 0;
    old.world.handleSequencedAttack(old.attacker, action(1, 1, look, old.victim, 1));
    expect(old.victim.survival.health).toBe(before);
    expect(result(old.attackerSink, 1).combat).toMatchObject({
      result: 'stale', receivedServerTick: old.world.tickNumber, pendingTicks: 0,
    });

    const future = await boot();
    const futureLook = recordInitial(future.world, future.attacker, future.victim);
    future.attackerSink.payloads.length = 0;
    future.world.handleSequencedAttack(
      future.attacker,
      action(1, 1, futureLook, future.victim, future.world.tickNumber + 1),
    );
    expect(future.victim.survival.health).toBe(20);
    expect(result(future.attackerSink, 1).combat).toMatchObject({
      result: 'stale', receivedServerTick: future.world.tickNumber, pendingTicks: 0,
    });
  });

  it('expires a validated pending attack without expanding the receive-time rewind window', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordInitial(world, attacker, victim);
    const receivedServerTick = world.tickNumber;
    const commandSeq = MAX_PENDING_MELEE_TICKS + 2;
    for (let seq = 2; seq <= commandSeq; seq += 1) {
      world.applyInput(attacker, { ...input(seq, look.yaw, look.pitch), jump: seq % 2 === 0 });
    }
    expect(attacker.commandQueue.length).toBeGreaterThan(MAX_PENDING_MELEE_TICKS);
    attackerSink.payloads.length = 0;
    const before = victim.survival.health;

    world.handleSequencedAttack(attacker, action(1, commandSeq, look, victim, receivedServerTick));
    expect(attacker.pendingAttacks).toHaveLength(1);
    for (let tick = 0; tick <= MAX_PENDING_MELEE_TICKS; tick += 1) world.tick();

    expect(attacker.pendingAttacks).toHaveLength(0);
    expect(victim.survival.health).toBe(before);
    expect(result(attackerSink, 1)).toMatchObject({
      ok: false,
      reason: 'stale',
      combat: {
        result: 'pending_timeout',
        receivedServerTick,
        pendingTicks: MAX_PENDING_MELEE_TICKS + 1,
        requestedRenderTick: receivedServerTick,
        resolvedRenderTick: receivedServerTick,
        rewindTicks: 0,
      },
    });
  });

  it('a continuous input burst stays inside the latency budget and the newest attack still hits', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordInitial(world, attacker, victim);
    const through = 16;
    enqueueAttackerBacklog(world, attacker, 2, through, look);
    expect(attacker.commandQueue.length).toBeLessThanOrEqual(4);
    expect(attacker.commandQueue.find(through)?.commandSeq).toBe(through);
    attackerSink.payloads.length = 0;
    const before = victim.survival.health;
    world.handleSequencedAttack(attacker, action(1, through, look, victim, world.tickNumber));
    for (let tick = 0; tick < 6; tick += 1) world.tick();
    expect(victim.survival.health).toBeLessThan(before);
    expect(result(attackerSink, 1).combat?.result).toBe('hit');
  });

  it('does not compact away a melee command the server is already waiting on', async () => {
    const { world, attacker, victim } = await boot();
    const look = recordInitial(world, attacker, victim);
    world.applyInput(attacker, input(2, look.yaw, look.pitch));
    for (let seq = 3; seq <= 6; seq += 1) world.applyInput(attacker, input(seq, look.yaw, look.pitch));
    const boundary = attacker.commandQueue.peek()?.commandSeq;
    expect(boundary).toBeDefined();
    world.handleSequencedAttack(attacker, action(1, boundary!, look, victim, world.tickNumber));
    expect(attacker.pendingAttacks).toHaveLength(1);
    for (let seq = 7; seq <= 24; seq += 1) world.applyInput(attacker, input(seq, look.yaw, look.pitch));
    expect(attacker.commandQueue.find(boundary!)?.commandSeq).toBe(boundary);
    for (const range of attacker.commandQueue.skippedRanges) {
      expect(boundary! < range.fromCommandSeq || boundary! > range.toCommandSeq).toBe(true);
    }
  });

  it('classifies current-world wall occlusion and reach beyond three blocks', async () => {
    const wall = await boot();
    wall.victim.controller.teleport([20.5, 100, 23.5]);
    const wallLook = recordInitial(wall.world, wall.attacker, wall.victim);
    wall.world.world.setBlock(20, 101, 22, BlockId.Stone);
    wall.attackerSink.payloads.length = 0;
    wall.world.handleSequencedAttack(wall.attacker, action(1, 1, wallLook, wall.victim, 1));
    expect(wall.victim.survival.health).toBe(20);
    expect(result(wall.attackerSink, 1).combat?.result).toBe('occluded');

    const reach = await boot();
    reach.victim.controller.teleport([20.5, 100, 24.5]);
    const reachLook = recordInitial(reach.world, reach.attacker, reach.victim);
    reach.attackerSink.payloads.length = 0;
    reach.world.handleSequencedAttack(reach.attacker, action(1, 1, reachLook, reach.victim, 1));
    expect(reach.victim.survival.health).toBe(20);
    expect(result(reach.attackerSink, 1).combat?.result).toBe('out_of_reach');
  });

  it('deduplicates actionSeq and reports hurt-resistance immunity as a ray hit, not a miss', async () => {
    const duplicate = await boot();
    const look = recordInitial(duplicate.world, duplicate.attacker, duplicate.victim);
    duplicate.attackerSink.payloads.length = 0;
    duplicate.world.handleSequencedAttack(duplicate.attacker, action(1, 1, look, duplicate.victim, 1));
    const once = duplicate.victim.survival.health;
    duplicate.world.handleSequencedAttack(duplicate.attacker, action(1, 1, look, duplicate.victim, 1));
    expect(duplicate.victim.survival.health).toBe(once);
    expect(result(duplicate.attackerSink, 1)).toMatchObject({ ok: false, reason: 'duplicate' });

    const immune = await boot();
    const immuneLook = recordInitial(immune.world, immune.attacker, immune.victim);
    immune.world.handleSequencedAttack(immune.attacker, action(1, 1, immuneLook, immune.victim, 1));
    const afterFirst = immune.victim.survival.health;
    immune.attackerSink.payloads.length = 0;
    immune.world.handleSequencedAttack(immune.attacker, action(2, 1, immuneLook, immune.victim, 1));
    expect(immune.victim.survival.health).toBe(afterFirst);
    expect(result(immune.attackerSink, 2)).toMatchObject({ ok: true, combat: { result: 'immune' } });
  });

  it.each(['attacker', 'victim'] as const)('preserves %s-side Claims PvP denial on the sequenced path', async (side) => {
    const { world, attacker, victim, attackerSink } = await boot(true);
    const look = recordInitial(world, attacker, victim);
    const pos = side === 'attacker' ? attacker.controller.position : victim.controller.position;
    world.pluginStore.save('claims/claims', {
      claims: [{
        id: 'safe-attacker', name: 'safe-attacker', owner: 'owner', worldId: world.worldId,
        volume: {
          minX: Math.floor(pos.x), minY: Math.floor(pos.y) - 1, minZ: Math.floor(pos.z),
          maxX: Math.floor(pos.x), maxY: Math.floor(pos.y) + 2, maxZ: Math.floor(pos.z),
        },
        members: [], priority: 0, flags: { pvp: false, 'player-damage': true },
      }],
    });
    attackerSink.payloads.length = 0;
    world.handleSequencedAttack(attacker, action(1, 1, look, victim, 1));
    expect(victim.survival.health).toBe(20);
    expect(result(attackerSink, 1).combat?.result).toBe('blocked');
    for (const seq of [2, 3]) recordInitial(world, attacker, victim, seq);
    world.handleSequencedAttack(attacker, {
      ...action(2, 3, look, victim, 3), movementEpoch: attacker.movementEpoch, eyeAlpha: 0.5,
    });
    expect(result(attackerSink, 2).combat?.result).toBe('blocked');
    expect(victim.survival.health).toBe(20);
  });

  it('keeps sequenced mob/minecart melee and swing-on-air-miss working without a player hint', async () => {
    const mobCase = await boot();
    mobCase.victim.controller.teleport([30.5, 100, 30.5]);
    const mobPos = new THREE.Vector3(20.5, 100, 18.5);
    const mob = mobCase.world.gameplay.mobs.spawn('zombie', mobPos, { force: true });
    if (!mob) throw new Error('mob spawn failed');
    const mobLook = lookAt(mobCase.attacker, { x: mobPos.x, y: mobPos.y + 1, z: mobPos.z });
    mobCase.world.applyInput(mobCase.attacker, input(1, mobLook.yaw, mobLook.pitch));
    mobCase.world.applyInput(mobCase.victim, input(1));
    mobCase.world.tick();
    const health = mob.health;
    mobCase.attackerSink.payloads.length = 0;
    mobCase.world.handleSequencedAttack(mobCase.attacker, action(1, 1, mobLook));
    expect(mob.health).toBeLessThan(health);
    expect(result(mobCase.attackerSink, 1).combat?.result).toBe('hit');

    const cartCase = await boot();
    cartCase.victim.controller.teleport([30.5, 100, 30.5]);
    cartCase.world.world.setBlock(20, 99, 18, BlockId.Stone);
    cartCase.world.world.setBlock(20, 100, 18, BlockId.Rail);
    const cart = cartCase.world.gameplay.minecarts.spawn(20, 100, 18);
    if (!cart) throw new Error('minecart spawn failed');
    const cartLook = lookAt(cartCase.attacker, {
      x: cart.position.x, y: cart.position.y + 0.55, z: cart.position.z,
    });
    cartCase.world.applyInput(cartCase.attacker, input(1, cartLook.yaw, cartLook.pitch));
    cartCase.world.applyInput(cartCase.victim, input(1));
    cartCase.world.tick();
    cartCase.attackerSink.payloads.length = 0;
    cartCase.world.handleSequencedAttack(cartCase.attacker, action(1, 1, cartLook));
    expect(cartCase.world.gameplay.minecarts.count).toBe(0);
    expect(result(cartCase.attackerSink, 1).combat?.result).toBe('hit');

    const air = await boot();
    air.victim.controller.teleport([30.5, 100, 30.5]);
    const airLook = { yaw: 0, pitch: 0 };
    air.world.applyInput(air.attacker, input(1, airLook.yaw, airLook.pitch));
    air.world.applyInput(air.victim, input(1));
    air.world.tick();
    const swing = air.attacker.presentation().swingSeq;
    air.attackerSink.payloads.length = 0;
    air.world.handleSequencedAttack(air.attacker, action(1, 1, airLook));
    expect(air.attacker.presentation().swingSeq).toBe(swing + 1);
    expect(result(air.attackerSink, 1).combat?.result).toBe('miss');
  });

  it('releases pending frames as soon as the eye bracket is compacted, before C executes', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordStationaryTimeline(world, attacker, victim, 4);
    for (const seq of [5, 6, 7]) world.applyInput(attacker, input(seq));
    world.handleSequencedAttack(attacker, {
      ...action(1, 7, look, victim, 4), eyeAlpha: 0.5, movementEpoch: attacker.movementEpoch,
    });
    expect(attacker.pendingAttacks).toHaveLength(1);
    world.applyInput(attacker, input(8));
    expect(attacker.pendingAttacks).toHaveLength(1);
    world.applyInput(attacker, input(9));
    expect(attacker.pendingAttacks).toHaveLength(0);
    expect(attacker.commandQueue.isQueued(7)).toBe(true);
    expect(result(attackerSink, 1).combat).toMatchObject({ staleReason: 'command_boundary_missing', pendingTicks: 0 });
  });

  it('does not replace missing target history with current geometry, even for an early click', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordStationaryTimeline(world, attacker, victim, 4);
    victim.combatPoseHistory.length = 0;
    world.handleSequencedAttack(attacker, {
      ...action(1, 5, look, victim, 4), eyeAlpha: 0.5, movementEpoch: attacker.movementEpoch, beforeInput: true,
    });
    expect(result(attackerSink, 1).combat?.staleReason).toBe('target_pose_unavailable');
    expect(attacker.pendingAttacks).toHaveLength(0);
  });

  it('freezes early target age at receipt but requires the exact next command before damage', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordStationaryTimeline(world, attacker, victim, 7);
    const early = {
      ...action(1, 8, look, victim, 2), eyeAlpha: 0.5, movementEpoch: attacker.movementEpoch, beforeInput: true,
    } as const;
    const hp = victim.survival.health;
    let sequence = 0;
    for (const patch of [
      { commandSeq: 9 }, { commandSeq: 7 }, { selectedSlot: 1 }, { eyeAlpha: 1.01 },
      { movementEpoch: attacker.movementEpoch + 1 }, { targetId: 'unknown' },
    ]) {
      const actionSeq = ++sequence;
      world.handleSequencedAttack(attacker, { ...early, ...patch, actionSeq });
      expect(result(attackerSink, actionSeq).reason).toBe('invalid');
    }
    world.handleSequencedAttack(attacker, { ...early, actionSeq: 20, targetRenderTick: 1.99 });
    expect(result(attackerSink, 20).combat?.staleReason).toBe('target_pose_too_old');
    world.handleSequencedAttack(attacker, { ...early, actionSeq: 21 });
    world.handleSequencedAttack(attacker, { ...early, actionSeq: 21 });
    expect(result(attackerSink, 21).reason).toBe('duplicate');
    expect(attacker.pendingAttacks).toHaveLength(1);
    expect(victim.survival.health).toBe(hp);
    world.applyInput(attacker, input(8));
    world.tick();
    expect(result(attackerSink, 21).combat).toMatchObject({ result: 'hit', pendingTicks: 1 });
    expect(victim.survival.health).toBeLessThan(hp);
  });

  it.each(['missing', 'changed', 'skipped'])('never substitutes sticky input or a different C (%s)', async mode => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordStationaryTimeline(world, attacker, victim, 6);
    world.applyInput(attacker, input(7));
    const hp = victim.survival.health;
    world.handleSequencedAttack(attacker, {
      ...action(1, 8, look, victim, 6), eyeAlpha: 0.5, movementEpoch: attacker.movementEpoch, beforeInput: true,
    });
    world.tick();
    expect(attacker.pendingAttacks).toHaveLength(1);
    if (mode === 'changed') world.applyInput(attacker, { ...input(8), selectedSlot: 1 });
    if (mode === 'skipped') world.applyInput(attacker, input(9));
    world.tick();
    expect(attacker.pendingAttacks).toHaveLength(0);
    expect(result(attackerSink, 1).combat?.staleReason)
      .toBe(mode === 'changed' ? 'slot_stale' : 'command_boundary_missing');
    expect(victim.survival.health).toBe(hp);
  });

  it('binds a framed attack to the latest command, current inventory and the frozen target only', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    const look = recordStationaryTimeline(world, attacker, victim, 7);
    world.applyInput(attacker, input(8));
    let seq = 0;
    function send(patch: Partial<AttackAction> = {}) {
      world.handleSequencedAttack(attacker, {
        ...action(++seq, 8, look, victim, 7), movementEpoch: attacker.movementEpoch, eyeAlpha: 0.5, ...patch,
      });
    }
    for (const patch of [
      { commandSeq: 5 }, { commandSeq: 7 }, { commandSeq: 9 }, { selectedSlot: 1 },
      { movementEpoch: attacker.movementEpoch + 1 }, { eyeAlpha: -0.01 }, { eyeAlpha: 1.01 },
      { eyeAlpha: NaN }, { eyeAlpha: Infinity }, { yaw: NaN }, { pitch: Infinity },
    ]) {
      send(patch);
      expect(result(attackerSink, seq)).toMatchObject({ ok: false, reason: 'invalid' });
    }
    send({ targetRenderTick: 7.01 });
    expect(result(attackerSink, seq).combat?.staleReason).toBe('target_pose_future');
    send({ targetRenderTick: 1.99 });
    expect(result(attackerSink, seq).combat?.staleReason).toBe('target_pose_too_old');
    send({ eyeAlpha: 0.3 });
    expect(result(attackerSink, seq).reason).toBe('invalid');
    send();
    expect(attacker.pendingAttacks).toHaveLength(1);
    world.handleSequencedAttack(attacker, { ...action(seq, 8, look, victim, 7), eyeAlpha: 0.5, movementEpoch: 0 });
    expect(result(attackerSink, seq).reason).toBe('duplicate');
    attacker.inventory.setSlot(0, createItemStack(ItemId.WoodenSword));
    world.tick();
    expect(result(attackerSink, seq).combat?.staleReason).toBe('slot_stale');
    send({ yaw: 0 });
    expect(result(attackerSink, seq).combat?.result).toBe('miss');
    world.world.setBlock(20, 101, 21, BlockId.Stone);
    send();
    expect(result(attackerSink, seq).combat?.result).toBe('occluded');
    expect(victim.survival.health).toBe(20);
    world.world.setBlock(20, 101, 21, BlockId.Air);
    world.applyInput(attacker, input(9));
    for (let n = 0; n < MAX_PENDING_MELEE_ACTIONS + 1; n++) send({ commandSeq: 9, yaw: 0 });
    expect(attacker.pendingAttacks).toHaveLength(MAX_PENDING_MELEE_ACTIONS);
    expect(result(attackerSink, seq).combat?.staleReason).toBe('pending_queue_full');
    world.tick();
    expect(attacker.pendingAttacks).toHaveLength(0);
    expect(victim.survival.health).toBe(20);
    world.tick(); // sticky command 9 is no longer an admissible boundary
    send({ commandSeq: 9 });
    expect(result(attackerSink, seq).ok).toBe(false);
  });

  it('reconstructs the eye from consecutive commands and preserves reach and exact target identity', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    victim.controller.teleport([20.5, 100, 23.81]);
    world.world.setBlock(20, 99, 23, BlockId.Stone);
    recordStationaryTimeline(world, attacker, victim, 3);
    const packet: AttackAction = {
      ...action(1, 3, { yaw: Math.PI, pitch: 0 }, victim, 3),
      eyeAlpha: 0.5, movementEpoch: attacker.movementEpoch,
    };
    world.handleSequencedAttack(attacker, Object.assign({}, packet, { eyeZ: 22.5 }));
    expect(result(attackerSink, 1).combat?.result).toBe('out_of_reach');
    expect(victim.survival.health).toBe(20);
    const mob = world.gameplay.mobs.spawn('zombie', new THREE.Vector3(20.5, 100, 18.5), { force: true })!;
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    world.applyInput(attacker, input(4));
    world.tick();
    const hp = mob.health;
    const opposite = { ...packet, commandSeq: 4, targetRenderTick: 4, yaw: 0 };
    world.handleSequencedAttack(attacker, { ...opposite, actionSeq: 2 });
    expect(result(attackerSink, 2).combat?.result).toBe('miss');
    world.handleSequencedAttack(attacker, { ...opposite, actionSeq: 3, targetId: undefined, targetRenderTick: undefined });
    expect(result(attackerSink, 3).combat?.result).toBe('miss');
    expect(mob.health).toBe(hp);
    world.handleSequencedAttack(attacker, { ...opposite, actionSeq: 4, targetId: mob.id, pitch: -0.2 });
    expect(result(attackerSink, 4).combat?.result).toBe('hit');
    expect(mob.health).toBeLessThan(hp);
  });

  it('requires current LOS even if the displayed ray still sees past a corner', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    for (const x of [20.8, 21.15, 21.5]) {
      attacker.controller.teleport([x, 100, 20.5]);
      world.world.setBlock(Math.floor(x), 99, 20, BlockId.Stone);
      victim.controller.teleport([20.8, 100, 22.5]);
      recordInitial(world, attacker, victim, world.tickNumber + 1);
    }
    world.world.setBlock(21, 101, 21, BlockId.Stone);
    world.handleSequencedAttack(attacker, {
      ...action(1, 3, { yaw: Math.PI, pitch: 0 }, victim, 3),
      eyeAlpha: 0, movementEpoch: attacker.movementEpoch,
    });
    expect(result(attackerSink, 1).combat?.result).toBe('occluded');
    expect(victim.survival.health).toBe(20);
  });

  it('does not retarget an air or wrong-cart click to a newly visible minecart', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    world.world.setBlock(20, 100, 18, BlockId.Rail);
    const cart = world.gameplay.minecarts.spawn(20, 100, 18)!;
    recordStationaryTimeline(world, attacker, victim, 3);
    const look = lookAt(attacker, { x: cart.position.x, y: cart.position.y + 0.55, z: cart.position.z });
    for (const [seq, cartId] of [[1, undefined], [2, 'missing'], [3, cart.id]] as const) {
      world.handleSequencedAttack(attacker, {
        ...action(seq, 3, look), cartId, movementEpoch: attacker.movementEpoch, eyeAlpha: 0.5,
      });
      expect(result(attackerSink, seq).combat?.result).toBe(seq === 3 ? 'hit' : 'miss');
      expect(world.gameplay.minecarts.count).toBe(seq === 3 ? 0 : 1);
    }
  });

  it('proves a lateral orbit hit that the post-physics origin misses and charges durability once', async () => {
    const { world, attacker, victim, attackerSink } = await boot();
    for (let x = 20; x <= 22; x++) world.world.setBlock(x, 99, 20, BlockId.Stone);
    const look = { yaw: Math.PI, pitch: 0 };
    for (const seq of [1, 2, 3]) {
      attacker.controller.teleport([20.5 + (seq - 1) * 0.35, 100, 20.5]);
      world.applyInput(attacker, input(seq));
      world.applyInput(victim, input(seq));
      world.tick();
    }
    const before = 100;
    attacker.inventory.setSlot(0, { ...createItemStack(ItemId.DiamondSword), durability: before });
    world.handleSequencedAttack(attacker, action(1, 3, look, victim, 3));
    expect(result(attackerSink, 1).combat?.result).toBe('miss');
    for (const actionSeq of [2, 3]) {
      world.handleSequencedAttack(attacker, {
        ...action(actionSeq, 3, look, victim, 3), eyeAlpha: 2 / 3, movementEpoch: attacker.movementEpoch,
      });
    }
    expect(result(attackerSink, 2).combat?.result).toBe('hit');
    expect(result(attackerSink, 3).combat?.result).toBe('immune');
    expect(attacker.inventory.getSlot(0)?.durability).toBe(before - 1);
  });
});
