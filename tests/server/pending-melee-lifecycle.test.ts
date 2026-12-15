import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { createItemStack } from '../../src/inventory';
import { Vec3 } from '../../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import type { ClientInputMessage, ServerActionResultMessage } from '../../shared/protocol';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-pending-melee-'));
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

function latestActionResult(sink: MemorySink, actionSeq: number): ServerActionResultMessage {
  for (let i = sink.payloads.length - 1; i >= 0; i -= 1) {
    const msg = sink.payloads[i] as Partial<ServerActionResultMessage>;
    if (msg.type === 'action_result' && msg.actionSeq === actionSeq) {
      return msg as ServerActionResultMessage;
    }
  }
  throw new Error(`missing action_result ${actionSeq}`);
}

describe('Pending melee attack lifecycle validation (Stage 1 Task #3)', { timeout: 30_000 }, () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function setupPendingAttack(options?: { readonly attackerGamemode?: 'survival' | 'creative' | 'spectator' }) {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();

    const attackerSink = new MemorySink();
    const victimSink = new MemorySink();
    const a = world.join({ sink: attackerSink, name: 'Attacker' });
    const v = world.join({ sink: victimSink, name: 'Victim' });
    if ('error' in a || 'error' in v) throw new Error('join failed');
    const attacker = a.player;
    const victim = v.player;

    if (options?.attackerGamemode && options.attackerGamemode !== attacker.gamemode) {
      world.setGameMode(attacker, options.attackerGamemode);
    }

    for (let z = 18; z <= 25; z += 1) {
      for (let x = 18; x <= 25; x += 1) {
        world.world.setBlock(x, 99, z, BlockId.Stone);
        for (let y = 100; y <= 105; y += 1) world.world.setBlock(x, y, z, BlockId.Air);
      }
    }

    attacker.inventory.clear();
    attacker.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    attacker.controller.teleport([20.5, 100, 20.5]);
    victim.controller.teleport([20.5, 100, 22.5]);

    const look = lookAt(attacker, victim);
    world.applyInput(attacker, makeInput(1, look.yaw, look.pitch));
    world.applyInput(victim, makeInput(1));
    world.tick();
    const targetTick = world.tickNumber;

    // Queue command 2 and 3; attach attack to command 3 so it sits in pendingAttacks across tick 2.
    world.applyInput(attacker, makeInput(2, look.yaw, look.pitch));
    world.applyInput(attacker, makeInput(3, look.yaw, look.pitch));
    world.applyInput(victim, makeInput(2));
    world.applyInput(victim, makeInput(3));

    const outcome = world.attackSequenced(attacker, {
      kind: 'attack',
      actionSeq: 1,
      commandSeq: 3,
      eyeAlpha: 0.5,
      movementEpoch: attacker.movementEpoch,
      selectedSlot: 0,
      yaw: look.yaw,
      pitch: look.pitch,
      targetId: victim.id,
      targetRenderTick: targetTick,
    });
    expect(outcome.status).toBe('pending');
    expect(attacker.pendingAttacks).toHaveLength(1);

    // Tick once to process command 2; attack for command 3 remains pending.
    world.tick();
    expect(attacker.pendingAttacks).toHaveLength(1);

    return { world, attacker, victim, attackerSink, victimSink, look, targetTick };
  }

  it('control: resolves pending attack as a hit when neither player changes lifecycle state', async () => {
    const { world, victim, attackerSink } = await setupPendingAttack();
    const healthBefore = victim.survival.health;
    world.tick(); // executes command 3 and resolves pending attack
    const res = latestActionResult(attackerSink, 1);
    expect(res.combat?.result).toBe('hit');
    expect(victim.survival.health).toBeLessThan(healthBefore);
  });

  it('rejects pending attack when victim teleports before execution', async () => {
    const { world, victim, attackerSink } = await setupPendingAttack();
    const healthBefore = victim.survival.health;

    // Victim teleports 60 blocks away while attack is pending!
    world.hardRelocatePlayer(victim, 80.5, 100, 80.5);
    world.tick(); // executes attacker command 3

    const res = latestActionResult(attackerSink, 1);
    expect(res.combat?.result).toBe('stale');
    expect(res.combat?.staleReason).toBe('target_epoch_changed');
    expect(victim.survival.health).toBe(healthBefore);
  });

  it('rejects pending attack when victim changes dimension before execution', async () => {
    const { world, victim, attackerSink } = await setupPendingAttack();
    const healthBefore = victim.survival.health;

    // Victim enters nether while attack is pending!
    world.enterDimension(victim, 'nether', 20.5, 64, 22.5);
    world.tick();

    const res = latestActionResult(attackerSink, 1);
    expect(res.combat?.result).toBe('stale');
    expect(res.combat?.staleReason).toBe('target_dimension_changed');
    expect(victim.survival.health).toBe(healthBefore);
  });

  it('rejects pending attack when victim dies and respawns before execution', async () => {
    const { world, victim, attackerSink } = await setupPendingAttack();

    // Victim dies and respawns before command 3 executes.
    victim.survival.damage(100, 'fall', { forceLethal: true });
    expect(victim.survival.dead).toBe(true);
    expect(world.respawn(victim)).toBe(true);
    expect(victim.survival.dead).toBe(false);
    const healthAfterRespawn = victim.survival.health;

    world.tick();

    const res = latestActionResult(attackerSink, 1);
    expect(res.combat?.result).toBe('stale');
    expect(victim.survival.health).toBe(healthAfterRespawn);
  });

  it('rejects pending attack when victim disconnects and reconnects before execution', async () => {
    const { world, victim, attackerSink } = await setupPendingAttack();
    const healthBefore = victim.survival.health;
    const token = victim.sessionToken;

    // Victim disconnects and immediately resumes on a new connection while attack is pending!
    world.disconnect(victim.id);
    const reconnectSink = new MemorySink();
    const resumed = world.join({ sink: reconnectSink, name: 'Victim', sessionToken: token });
    if ('error' in resumed) throw new Error('reconnect failed');
    expect(resumed.player.id).toBe(victim.id);
    expect(resumed.player.connected).toBe(true);

    world.tick();

    const res = latestActionResult(attackerSink, 1);
    expect(res.combat?.result).toBe('stale');
    expect(res.combat?.staleReason).toBe('target_session_changed');
    expect(victim.survival.health).toBe(healthBefore);
  });

  it('rejects pending attack when victim movementEpoch changes directly before execution', async () => {
    const { world, victim, attackerSink } = await setupPendingAttack();
    const healthBefore = victim.survival.health;

    victim.movementEpoch += 1;
    world.tick();

    const res = latestActionResult(attackerSink, 1);
    expect(res.combat?.result).toBe('stale');
    expect(res.combat?.staleReason).toBe('target_epoch_changed');
    expect(victim.survival.health).toBe(healthBefore);
  });

  it('rejects pending attack when attacker teleports or switches to spectator before execution', async () => {
    // 1. Attacker teleports
    {
      const { world, attacker, victim, attackerSink } = await setupPendingAttack();
      const healthBefore = victim.survival.health;
      world.hardRelocatePlayer(attacker, 60.5, 100, 60.5);
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.combat?.result).toBe('stale');
      expect(victim.survival.health).toBe(healthBefore);
    }

    // 2. Attacker switches to spectator while attack is pending
    {
      const { world, attacker, victim, attackerSink } = await setupPendingAttack();
      const healthBefore = victim.survival.health;
      attacker.gamemode = 'spectator';
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.combat?.result).not.toBe('hit');
      expect(victim.survival.health).toBe(healthBefore);
    }

    // 3. Victim switches to creative while attack is pending
    {
      const { world, victim, attackerSink } = await setupPendingAttack();
      const healthBefore = victim.survival.health;
      victim.gamemode = 'creative';
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.combat?.result).toBe('stale');
      expect(res.combat?.staleReason).toBe('target_gamemode_changed');
      expect(victim.survival.health).toBe(healthBefore);
    }

    // 4. Attacker disconnects and reconnects while attack is pending
    {
      const { world, attacker, victim } = await setupPendingAttack();
      const healthBefore = victim.survival.health;
      const token = attacker.sessionToken;
      world.disconnect(attacker.id);
      const reconnectSink = new MemorySink();
      const resumed = world.join({ sink: reconnectSink, name: 'Attacker', sessionToken: token });
      if ('error' in resumed) throw new Error('attacker reconnect failed');
      expect(attacker.pendingAttacks).toHaveLength(0);
      world.tick();
      expect(victim.survival.health).toBe(healthBefore);
    }
  });

  it('rejects all attacker gamemode transitions and round-trips while melee is pending', async () => {
    const transitions: Array<{
      readonly from: 'survival' | 'creative' | 'spectator';
      readonly steps: ReadonlyArray<'survival' | 'creative' | 'spectator'>;
    }> = [
      { from: 'survival', steps: ['creative'] },
      { from: 'survival', steps: ['spectator'] },
      { from: 'creative', steps: ['survival'] },
      { from: 'creative', steps: ['spectator'] },
      { from: 'spectator', steps: ['survival'] },
      { from: 'spectator', steps: ['creative'] },
      { from: 'survival', steps: ['creative', 'survival'] },
      { from: 'survival', steps: ['spectator', 'survival'] },
      { from: 'creative', steps: ['survival', 'creative'] },
    ];

    for (const { from, steps } of transitions) {
      const { world, attacker, victim, attackerSink } = await setupPendingAttack({ attackerGamemode: from });
      const healthBefore = victim.survival.health;
      for (const nextMode of steps) {
        world.setGameMode(attacker, nextMode);
      }
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.ok).toBe(false);
      expect(res.combat?.result).toBe('stale');
      expect(res.combat?.staleReason).toBe('attacker_gamemode_changed');
      expect(victim.survival.health).toBe(healthBefore);
      expect(attacker.pendingAttacks).toHaveLength(0);
    }

    // Control: creative attacker staying creative resolves normally as hit
    {
      const { world, victim, attackerSink } = await setupPendingAttack({ attackerGamemode: 'creative' });
      const healthBefore = victim.survival.health;
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.ok).toBe(true);
      expect(res.combat?.result).toBe('hit');
      expect(victim.survival.health).toBeLessThan(healthBefore);
    }

    // Control: spectator attacker staying spectator deals no damage
    {
      const { world, victim, attackerSink } = await setupPendingAttack({ attackerGamemode: 'spectator' });
      const healthBefore = victim.survival.health;
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.combat?.result).toBe('immune');
      expect(victim.survival.health).toBe(healthBefore);
    }
  });

  it('rejects all victim gamemode transitions and round-trips while melee is pending', async () => {
    const transitions: ReadonlyArray<ReadonlyArray<'survival' | 'creative' | 'spectator'>> = [
      ['creative'],
      ['spectator'],
      ['creative', 'survival'],
      ['spectator', 'survival'],
    ];

    for (const steps of transitions) {
      const { world, victim, attackerSink } = await setupPendingAttack();
      const healthBefore = victim.survival.health;
      for (const nextMode of steps) {
        world.setGameMode(victim, nextMode);
      }
      world.tick();
      const res = latestActionResult(attackerSink, 1);
      expect(res.ok).toBe(false);
      expect(res.combat?.result).toBe('stale');
      expect(res.combat?.staleReason).toBe('target_gamemode_changed');
      expect(victim.survival.health).toBe(healthBefore);
    }
  });

  it('rejects attack at capture time if target is already in another dimension', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();

    const attackerSink = new MemorySink();
    const victimSink = new MemorySink();
    const a = world.join({ sink: attackerSink, name: 'Attacker' });
    const v = world.join({ sink: victimSink, name: 'Victim' });
    if ('error' in a || 'error' in v) throw new Error('join failed');
    const attacker = a.player;
    const victim = v.player;

    attacker.controller.teleport([20.5, 100, 20.5]);
    world.enterDimension(victim, 'nether', 20.5, 100, 22.5);
    const look = lookAt(attacker, victim);
    world.applyInput(attacker, makeInput(1, look.yaw, look.pitch));
    world.applyInput(victim, makeInput(1));
    world.tick();

    const outcome = world.attackSequenced(attacker, {
      kind: 'attack',
      actionSeq: 1,
      commandSeq: 1,
      selectedSlot: 0,
      yaw: look.yaw,
      pitch: look.pitch,
      targetId: victim.id,
      targetRenderTick: world.tickNumber,
    });
    expect(outcome.status).toBe('resolved');
    if (outcome.status === 'resolved') {
      expect(outcome.result.ok).toBe(false);
      expect(outcome.result.combat?.result).toBe('stale');
      expect(outcome.result.combat?.staleReason).toBe('target_dimension_changed');
    }
  });
});
