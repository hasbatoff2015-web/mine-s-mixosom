import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/blocks';
import { PLAYER_NET_REACH } from '../../src/core/constants';
import { Vec3 } from '../../src/math/vec3';
import { blockTargetFromHit } from '../../src/net/actionIntent';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink } from '../../server/WorldInstance';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-anarchy-plugins-'));
}

function testConfig(dataDir: string, extra: { operators?: string[] } = {}) {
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
    loadBuiltinPlugins: true,
    operators: extra.operators ?? ['Op'],
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

function resultLines(sink: MemorySink): string[] {
  const lines: string[] = [];
  for (const payload of sink.payloads) {
    const record = payload as { type?: string; lines?: string[]; text?: string };
    if (record.type === 'command_result' && record.lines) lines.push(...record.lines);
    if (record.type === 'chat' && record.text) lines.push(record.text);
  }
  return lines;
}

describe('Anarchy builtin plugins', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(): Promise<WorldInstance> {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    await world.loadPlugins();
    await world.plugins.enableAll();
    return world;
  }

  function join(world: WorldInstance, name: string) {
    const sink = new MemorySink();
    const result = world.join({ sink, name });
    if ('error' in result) throw new Error(result.error);
    bindNamedOperatorFixture(world, result.player);
    return { ...result, sink };
  }

  function chat(world: WorldInstance, player: ReturnType<typeof join>, text: string): string[] {
    player.sink.payloads.length = 0;
    world.handleChat(player.player, text);
    return resultLines(player.sink);
  }

  function spawnPlayerArrow(
    world: WorldInstance,
    shooter: ReturnType<typeof join>['player'],
    victim: ReturnType<typeof join>['player'],
    flaming = false,
  ): void {
    const target = new Vec3(
      victim.controller.position.x,
      victim.controller.position.y + 0.9,
      victim.controller.position.z,
    );
    const origin = shooter.controller.eyePosition();
    const direction = target.sub(origin).normalize();
    origin.addScaledVector(direction, 0.35);
    world.gameplay.arrows.spawn(origin, direction, 3, 2, false, flaming, undefined, shooter.id, 0);
  }

  function installProjectileClaim(
    world: WorldInstance,
    victim: ReturnType<typeof join>['player'],
    flags: { pvp: boolean; 'mob-damage': boolean },
  ): void {
    const x = Math.floor(victim.controller.position.x);
    const y = Math.floor(victim.controller.position.y);
    const z = Math.floor(victim.controller.position.z);
    world.pluginStore.save('claims/claims', {
      claims: [{
        id: 'projectile-zone',
        name: 'projectile-zone',
        owner: 'zone-owner',
        worldId: world.worldId,
        volume: { minX: x - 1, minY: y - 1, minZ: z - 1, maxX: x + 1, maxY: y + 2, maxZ: z + 1 },
        members: [],
        priority: 0,
        flags: { ...flags, 'player-damage': true },
      }],
    });
  }

  function installPvpZone(
    world: WorldInstance,
    player: ReturnType<typeof join>['player'],
    id: string,
    pvp: boolean,
  ): void {
    const x = Math.floor(player.controller.position.x);
    const y = Math.floor(player.controller.position.y);
    const z = Math.floor(player.controller.position.z);
    const current = world.pluginStore.load<{ claims?: unknown[] }>('claims/claims', { claims: [] });
    world.pluginStore.save('claims/claims', {
      claims: [...(current.claims ?? []), {
        id,
        name: id,
        owner: 'zone-owner',
        worldId: world.worldId,
        volume: { minX: x, minY: y - 1, minZ: z, maxX: x, maxY: y + 2, maxZ: z },
        members: [],
        priority: 0,
        flags: { pvp, 'player-damage': true },
      }],
    });
  }

  it('keeps /tp coordinates and adds /tpa without replacing it', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const lines = chat(world, ada, '/tp 8 70 8');
    expect(lines.some((line) => line.includes('прав'))).toBe(true);
    const op = join(world, 'Op');
    expect(chat(world, op, '/tp 8 70 8').some((line) => line.includes('Teleported to 8.0, 70.0, 8.0'))).toBe(true);
    expect(world.commands.find('tp')?.usage).toBe('/tp <x> <y> <z>');
    expect(world.commands.find('tpa')).toBeDefined();
    expect(chat(world, op, '/tpa help').some((line) => line.includes('TPA'))).toBe(true);
  });

  it('supports TPA request, deny, accept, and logout cleanup', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    expect(chat(world, ada, '/tpa').some((line) => line.includes('прав'))).toBe(true);
    expect(chat(world, ada, '/tpa Bob').some((line) => line.includes('прав'))).toBe(true);
    expect(chat(world, bob, '/tpaccept').some((line) => line.includes('больше не используется'))).toBe(true);
    const op = join(world, 'Op');
    const before = bob.player.controller.position.x;
    bob.sink.payloads.length = 0;
    expect(chat(world, op, '/tpa Bob').some((line) => line.includes('телепортированы'))).toBe(true);
    expect(op.player.controller.position.x).toBeCloseTo(bob.player.controller.position.x, 1);
    expect(bob.sink.payloads.some((payload) => {
      const text = (payload as { text?: string }).text ?? '';
      return text.includes('телепорт') || text.includes('asked');
    })).toBe(false);
    expect(bob.player.controller.position.x).toBeCloseTo(before, 1);
  });

  it('persists spawn, homes, back, and home limits', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    const ada = join(world, 'Ada');
    chat(world, op, '/home config set cooldownSeconds 0');
    chat(world, op, '/spawn config set cooldownSeconds 0');
    op.player.controller.teleport([20.5, 70, 21.5]);
    expect(chat(world, op, '/setspawn').some((line) => line.includes('Spawn set'))).toBe(true);
    ada.player.controller.teleport([8, 70, 8]);
    let clock = Date.now();
    const clockSpy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
    expect(chat(world, ada, '/spawn').some((line) => line.includes('Teleporting to spawn'))).toBe(true);
    expect(ada.player.controller.position.x).toBeCloseTo(20.5, 1);
    chat(world, ada, '/sethome');
    expect(chat(world, ada, '/homes')[0]).toContain('home');
    ada.player.controller.teleport([40, 70, 40]);
    clock += 6_000;
    chat(world, ada, '/home');
    expect(ada.player.controller.position.x).toBeCloseTo(20.5, 1);
    expect(chat(world, ada, '/home unknown').some((line) => line.includes("Home 'unknown' not found."))).toBe(true);
    chat(world, ada, '/sethome base');
    chat(world, ada, '/sethome mine');
    expect(chat(world, ada, '/sethome extra').some((line) => line.includes('You can only set 3 home'))).toBe(true);
    expect(chat(world, ada, '/sethome overflow').some((line) => line.includes('You can only set 3 home'))).toBe(true);
    ada.player.controller.teleport([50, 70, 50]);
    clock += 6_000;
    chat(world, ada, '/home');
    clock += 6_000;
    expect(chat(world, ada, '/back').some((line) => line.includes('BOSS'))).toBe(true);
    world.donation.grant(ada.player.id, 'boss');
    expect(chat(world, ada, '/back').some((line) => line.includes('previous'))).toBe(true);
    expect(ada.player.controller.position.x).toBeCloseTo(50, 1);
    clockSpy.mockRestore();

    await world.save();
    const dir = world.config.dataDir;
    await world.stop();
    worlds.splice(worlds.indexOf(world), 1);
    const again = new WorldInstance(testConfig(dir));
    worlds.push(again);
    await again.initialize();
    await again.loadPlugins();
    await again.plugins.enableAll();
    expect(again.spawn[0]).toBeCloseTo(20.5, 1);
    const adaAgain = join(again, 'Ada');
    expect(chat(again, adaAgain, '/homes')[0]).toContain('home');
  });

  it('runs OP/DEOP and plugin admin commands', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const op = join(world, 'Op');
    expect(chat(world, ada, '/op Bob').some((line) => line.includes('прав'))).toBe(true);
    expect(chat(world, op, '/op Ada').some((line) => line.includes('operator'))).toBe(true);
    expect(world.permissions.isOperator(ada.player.id)).toBe(true);
    expect(chat(world, ada, '/plugins list').some((line) => line.includes('permissions'))).toBe(true);
    expect(chat(world, op, '/deop Ada').some((line) => line.includes('Removed operator'))).toBe(true);
    expect(world.permissions.isOperator(ada.player.id)).toBe(false);
    expect(chat(world, ada, '/plugins help').some((line) => line.includes('Plugins'))).toBe(true);
  });

  it('searches RTP inside configured bounds and stays safe', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    const origin = world.spawn;
    const x = Math.floor(origin[0]);
    const z = Math.floor(origin[2]);
    const y = world.world.surfaceY(x, z);
    world.world.setBlock(x, y, z, BlockId.Stone);
    world.world.setBlock(x, y + 1, z, BlockId.Air);
    world.world.setBlock(x, y + 2, z, BlockId.Air);
    chat(world, op, `/rtp config set minX ${x}`);
    chat(world, op, `/rtp config set maxX ${x}`);
    chat(world, op, `/rtp config set minZ ${z}`);
    chat(world, op, `/rtp config set maxZ ${z}`);
    chat(world, op, '/rtp config set maxAttempts 8');
    chat(world, op, '/rtp config set attemptsPerTick 4');
    const ada = join(world, 'Ada');
    expect(chat(world, ada, '/rtp').some((line) => line.includes('Searching'))).toBe(true);
    for (let i = 0; i < 12; i += 1) world.tick();
    const pos = ada.player.controller.position;
    expect(pos.x).toBeGreaterThanOrEqual(-10_000);
    expect(pos.x).toBeLessThanOrEqual(10_000);
    expect(pos.z).toBeGreaterThanOrEqual(-10_000);
    expect(pos.z).toBeLessThanOrEqual(10_000);
    expect(world.world.getBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z))).not.toBe(BlockId.Lava);
  });

  it('triggers an RTP portal inside water and ignores the outside', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    const x = Math.floor(op.player.controller.position.x);
    const y = Math.floor(op.player.controller.position.y);
    const z = Math.floor(op.player.controller.position.z) + 4;
    world.world.setBlock(x, y, z, BlockId.Water);
    op.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, op, '/rtpportal pos1');
    op.player.controller.teleport([x + 0.5, y + 2, z + 0.5]);
    chat(world, op, '/rtpportal pos2');
    expect(chat(world, op, '/rtpportal create spawnwell').some((line) => line.includes("Created RTP portal"))).toBe(true);
    expect(chat(world, op, '/rtpportal list')[0]).toContain('spawnwell');
    const ada = join(world, 'Ada');
    ada.player.controller.teleport([x + 20, y, z + 20]);
    world.events.emit('playerMove', world.events.createPlayerMove(ada.player.id, x + 20, y, z + 20));
    expect(world.rtpSessions.has(ada.player.id)).toBe(false);
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    world.events.emit('playerMove', world.events.createPlayerMove(ada.player.id, x + 0.5, y, z + 0.5));
    expect(world.rtpSessions.has(ada.player.id)).toBe(true);
  });

  it('enforces claim flags through cancellable events', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 2.5, y + 3, z + 2.5]);
    chat(world, ada, '/claim pos2');
    expect(chat(world, ada, '/claim create garden').some((line) => line.includes("Claim 'garden' created"))).toBe(true);
    world.world.setBlock(x, y + 1, z, BlockId.Dirt);
    world.setGameMode(bob.player, 'creative');
    bob.player.controller.teleport([x + 0.5, y, z + 0.5]);
    expect(world.tryBreak(bob.player, x, y + 1, z)).toEqual({ ok: false, reason: 'cancelled' });
    chat(world, ada, '/claim addmember Bob');
    expect(world.tryBreak(bob.player, x, y + 1, z)).toEqual({ ok: true });
    chat(world, ada, '/claim flag pvp false');
    const event = world.events.createPlayerDamage(ada.player.id, 4, 'melee', bob.player.id);
    world.events.emit('playerDamage', event);
    expect(event.cancelled).toBe(true);
    const defaultExplosion = world.events.createExplosion(x, y, z, 3, 4);
    world.events.emit('explosion', defaultExplosion);
    expect(defaultExplosion.cancelled).toBe(false);
    chat(world, ada, '/claim flag explosions false');
    const explosion = world.events.createExplosion(x, y, z, 3, 4);
    world.events.emit('explosion', explosion);
    expect(explosion.cancelled).toBe(true);
  });

  it.each([
    { pvp: true, mobDamage: false, allowed: true },
    { pvp: false, mobDamage: true, allowed: false },
  ])('routes player arrows by pvp=$pvp instead of mob-damage=$mobDamage', async ({ pvp, mobDamage, allowed }) => {
    const world = await boot();
    const a = join(world, `ProjectileA-${pvp}`);
    const b = join(world, `ProjectileB-${pvp}`);
    a.player.controller.teleport([80.5, 100, 78.5]);
    b.player.controller.teleport([80.5, 100, 80.5]);
    installProjectileClaim(world, b.player, { pvp, 'mob-damage': mobDamage });
    const before = b.player.survival.health;
    const pre: Array<{ attackerId?: string; cause: string; cancelled: boolean }> = [];
    const post: Array<{ attackerId?: string; cause: string }> = [];
    world.events.on('playerDamage', (event) => pre.push(event));
    world.events.on('playerDamaged', (event) => post.push(event));

    spawnPlayerArrow(world, a.player, b.player);
    world.tick();

    expect(b.player.survival.health < before).toBe(allowed);
    expect(pre).toHaveLength(1);
    expect(pre[0]).toMatchObject({ attackerId: a.player.id, cause: 'projectile', cancelled: !allowed });
    if (allowed) {
      expect(post).toEqual([expect.objectContaining({ attackerId: a.player.id, cause: 'projectile' })]);
    } else {
      expect(post).toEqual([]);
    }

    const mobProjectile = world.events.createPlayerDamage(b.player.id, 1, 'projectile');
    world.events.emit('playerDamage', mobProjectile);
    expect(mobProjectile.cancelled).toBe(!mobDamage);
  });

  it.each([
    { attackerZone: 'wild', victimZone: 'wild', cancelled: false },
    { attackerZone: 'true', victimZone: 'true', cancelled: false },
    { attackerZone: 'false', victimZone: 'true', cancelled: true },
    { attackerZone: 'true', victimZone: 'false', cancelled: true },
    { attackerZone: 'false', victimZone: 'false', cancelled: true },
    { attackerZone: 'wild', victimZone: 'false', cancelled: true },
    { attackerZone: 'false', victimZone: 'wild', cancelled: true },
    { attackerZone: 'wild', victimZone: 'true', cancelled: false },
    { attackerZone: 'true', victimZone: 'wild', cancelled: false },
  ] as const)('requires PvP at both player endpoints: attacker=$attackerZone victim=$victimZone', async ({
    attackerZone, victimZone, cancelled,
  }) => {
    const world = await boot();
    const attacker = join(world, `MatrixA-${attackerZone}-${victimZone}`);
    const victim = join(world, `MatrixB-${attackerZone}-${victimZone}`);
    attacker.player.controller.teleport([110.5, 100, 110.5]);
    victim.player.controller.teleport([110.5, 100, 114.5]);
    if (attackerZone !== 'wild') {
      installPvpZone(world, attacker.player, 'attacker-zone', attackerZone === 'true');
    }
    if (victimZone !== 'wild') {
      installPvpZone(world, victim.player, 'victim-zone', victimZone === 'true');
    }

    const event = world.events.createPlayerDamage(victim.player.id, 2, 'melee', attacker.player.id);
    world.events.emit('playerDamage', event);

    expect(event.cancelled).toBe(cancelled);
  });

  it('blocks real melee damage initiated inside a no-PvP claim against a wilderness victim', async () => {
    const world = await boot();
    const attacker = join(world, 'SafeMeleeAttacker');
    const victim = join(world, 'WildMeleeVictim');
    attacker.player.controller.teleport([120.5, 100, 120.5]);
    victim.player.controller.teleport([120.5, 100, 122.5]);
    const direction = victim.player.controller.position.clone().sub(attacker.player.controller.position);
    attacker.player.controller.yaw = Math.atan2(-direction.x, -direction.z);
    attacker.player.controller.pitch = 0;
    installPvpZone(world, attacker.player, 'melee-safe', false);
    const before = victim.player.survival.health;

    world.attack(attacker.player);

    expect(victim.player.survival.health).toBe(before);
  });

  it.each([
    { flaming: false, label: 'Arrow' },
    { flaming: true, label: 'FireArrow' },
  ])('blocks real $label damage fired inside a no-PvP claim at a wilderness victim', async ({ flaming }) => {
    const world = await boot();
    const attacker = join(world, `SafeArrowAttacker-${flaming}`);
    const victim = join(world, `WildArrowVictim-${flaming}`);
    attacker.player.controller.teleport([130.5, 100, 130.5]);
    victim.player.controller.teleport([130.5, 100, 132.5]);
    installPvpZone(world, attacker.player, `arrow-safe-${flaming}`, false);
    const before = victim.player.survival.health;

    spawnPlayerArrow(world, attacker.player, victim.player, flaming);
    world.tick();

    expect(victim.player.survival.health).toBe(before);
  });

  it('creates, edits, and persists holograms with multiple lines', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    expect(chat(world, op, '/holograms create spawn').some((line) => line.includes("Created hologram"))).toBe(true);
    expect(op.sink.payloads.some((payload) => {
      const record = payload as { type?: string; holograms?: Array<{ name: string; lines: string[] }> };
      return record.type === 'holograms' && record.holograms?.some((entry) => entry.name === 'spawn');
    })).toBe(true);
    chat(world, op, '/holograms line add spawn Welcome');
    chat(world, op, '/holograms line set spawn 1 Spawn');
    expect(chat(world, op, '/holograms info spawn').some((line) => line.includes('Welcome'))).toBe(true);
    chat(world, op, '/holograms range spawn 24');
    const pos = op.player.controller.position;
    op.sink.payloads.length = 0;
    world.events.emit('playerMove', world.events.createPlayerMove(op.player.id, pos.x, pos.y, pos.z));
    expect(resultLines(op.sink).some((line) => line.includes('Spawn') || line.includes('Welcome'))).toBe(false);
    await world.save();
    const dir = world.config.dataDir;
    await world.stop();
    worlds.splice(worlds.indexOf(world), 1);
    const again = new WorldInstance(testConfig(dir));
    worlds.push(again);
    await again.initialize();
    await again.loadPlugins();
    await again.plugins.enableAll();
    const op2 = join(again, 'Op');
    const info = chat(again, op2, '/holograms info spawn');
    expect(info.some((line) => line.includes('Range: 24'))).toBe(true);
    expect(chat(again, op2, '/holograms delete spawn').some((line) => line.includes('Deleted'))).toBe(true);
    expect(again.holograms.list()).toEqual([]);
  });

  it('blocks new mob spawns when mob-spawn is false without deleting existing mobs', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 4.5, y + 4, z + 4.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create den');
    const existing = world.gameplay.mobs.spawn('zombie', new Vec3(x + 1.5, y + 1, z + 1.5), { force: true });
    expect(existing).toBeDefined();
    chat(world, ada, '/claim flag mob-spawn false');
    expect(world.gameplay.mobs.spawn('zombie', new Vec3(x + 2.5, y + 1, z + 2.5))).toBeUndefined();
    expect(world.gameplay.mobs.get(existing!.id)?.alive).toBe(true);
    chat(world, ada, '/claim flag mob-spawn true');
    expect(world.gameplay.mobs.spawn('zombie', new Vec3(x + 2.5, y + 1, z + 2.5))).toBeDefined();
  });

  it('combines overlapping spawn and arena claims per flag', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 8.5, y + 4, z + 8.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create spawn');
    chat(world, ada, '/claim flag pvp false');
    chat(world, ada, '/claim flag block-break false');
    chat(world, ada, '/claim flag block-place false');
    ada.player.controller.teleport([x + 3.5, y, z + 3.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 5.5, y + 3, z + 5.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create arena');
    expect(chat(world, ada, '/claim priority arena 10').some((line) => line.includes("priority of 'arena' to 10"))).toBe(true);
    chat(world, ada, '/claim flag pvp true');
    world.world.setBlock(x + 4, y + 1, z + 4, BlockId.Dirt);
    world.setGameMode(bob.player, 'creative');

    ada.player.controller.teleport([x + 4.5, y, z + 4.5]);
    bob.player.controller.teleport([x + 4.5, y, z + 4.5]);
    const arenaHit = world.events.createPlayerDamage(ada.player.id, 4, 'melee', bob.player.id);
    world.events.emit('playerDamage', arenaHit);
    expect(arenaHit.cancelled).toBe(false);
    expect(world.tryBreak(bob.player, x + 4, y + 1, z + 4)).toEqual({ ok: false, reason: 'cancelled' });

    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    const spawnHit = world.events.createPlayerDamage(ada.player.id, 4, 'melee', bob.player.id);
    world.events.emit('playerDamage', spawnHit);
    expect(spawnHit.cancelled).toBe(true);

    const info = chat(world, ada, '/claim info spawn');
    expect(info.some((line) => line.includes('Priority: 0'))).toBe(true);
    expect(info.some((line) => line.includes('pvp: false'))).toBe(true);
    expect(info.some((line) => line.includes('Effective flags:'))).toBe(true);
  });

  it('shows the denying claim boundary only to the blocked player', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 8.5, y + 4, z + 8.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create spawn');
    chat(world, ada, '/claim flag block-break false');
    chat(world, ada, '/claim flag block-place false');
    ada.player.controller.teleport([x + 3.5, y, z + 3.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 5.5, y + 3, z + 5.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create arena');
    chat(world, ada, '/claim priority arena 10');
    chat(world, ada, '/claim flag pvp true');
    world.world.setBlock(x + 4, y + 1, z + 4, BlockId.Dirt);
    world.world.setBlock(x + 4, y + 2, z + 4, BlockId.Air);
    world.setGameMode(bob.player, 'creative');
    bob.player.controller.teleport([x + 4.5, y, z + 4.5]);

    const isBoundary = (payload: unknown): payload is {
      type: 'claim_boundary';
      claimId: string;
      name: string;
      worldId: string;
      minX: number;
      minY: number;
      minZ: number;
      maxX: number;
      maxY: number;
      maxZ: number;
      durationMs: number;
    } => (payload as { type?: string }).type === 'claim_boundary';

    bob.sink.payloads.length = 0;
    ada.sink.payloads.length = 0;
    expect(world.tryBreak(bob.player, x + 4, y + 1, z + 4)).toEqual({ ok: false, reason: 'cancelled' });
    const breakShown = bob.sink.payloads.filter(isBoundary);
    expect(breakShown).toHaveLength(1);
    expect(breakShown[0]).toMatchObject({
      type: 'claim_boundary',
      name: 'spawn',
      worldId: world.worldId,
      minX: x,
      minY: y,
      minZ: z,
      maxX: x + 8,
      maxY: y + 4,
      maxZ: z + 8,
      durationMs: 10_000,
    });
    expect(breakShown[0]!.claimId.length).toBeGreaterThan(0);
    expect(ada.sink.payloads.filter(isBoundary)).toHaveLength(0);
    expect(bob.sink.payloads.some((payload) => {
      const record = payload as { type?: string; text?: string; kind?: string };
      return record.type === 'chat'
        && record.text === 'Здесь нельзя ломать блоки: территория запривачена другим игроком.'
        && record.kind === 'error';
    })).toBe(true);

    bob.sink.payloads.length = 0;
    expect(world.tryPlace(bob.player, x + 4, y + 2, z + 4, BlockId.Dirt)).toEqual({ ok: false, reason: 'cancelled' });
    const placeShown = bob.sink.payloads.filter(isBoundary);
    expect(placeShown).toHaveLength(1);
    expect(placeShown[0]).toMatchObject({
      name: 'spawn',
      minX: x,
      maxX: x + 8,
      durationMs: 10_000,
    });
    expect(placeShown[0]!.claimId).toBe(breakShown[0]!.claimId);

    ada.sink.payloads.length = 0;
    world.setGameMode(ada.player, 'creative');
    world.world.setBlock(x + 4, y + 1, z + 4, BlockId.Dirt);
    expect(world.tryBreak(ada.player, x + 4, y + 1, z + 4)).toEqual({ ok: true });
    expect(ada.sink.payloads.filter(isBoundary)).toHaveLength(0);
  });

  it('shows every overlapping claim that also denies the same build flag', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 8.5, y + 4, z + 8.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create spawn');
    chat(world, ada, '/claim flag spawn block-break false');
    ada.player.controller.teleport([x + 3.5, y, z + 3.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 5.5, y + 3, z + 5.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create arena');
    chat(world, ada, '/claim priority arena 10');
    chat(world, ada, '/claim flag arena pvp true');
    chat(world, ada, '/claim flag arena block-break false');
    world.world.setBlock(x + 4, y + 1, z + 4, BlockId.Dirt);
    world.setGameMode(bob.player, 'creative');
    bob.player.controller.teleport([x + 4.5, y, z + 4.5]);

    const isBoundary = (payload: unknown): payload is {
      type: 'claim_boundary';
      claimId: string;
      name: string;
      minX: number;
      maxX: number;
    } => (payload as { type?: string }).type === 'claim_boundary';

    bob.sink.payloads.length = 0;
    ada.sink.payloads.length = 0;
    expect(world.tryBreak(bob.player, x + 4, y + 1, z + 4)).toEqual({ ok: false, reason: 'cancelled' });
    const shown = bob.sink.payloads.filter(isBoundary);
    expect(shown.map((entry) => entry.name).sort()).toEqual(['arena', 'spawn']);
    expect(new Set(shown.map((entry) => entry.claimId)).size).toBe(2);
    expect(shown.find((entry) => entry.name === 'spawn')).toMatchObject({ minX: x, maxX: x + 8 });
    expect(shown.find((entry) => entry.name === 'arena')).toMatchObject({ minX: x + 3, maxX: x + 5 });
    expect(ada.sink.payloads.filter(isBoundary)).toHaveLength(0);

    bob.sink.payloads.length = 0;
    expect(world.tryBreak(bob.player, x + 4, y + 1, z + 4)).toEqual({ ok: false, reason: 'cancelled' });
    expect(bob.sink.payloads.filter(isBoundary).map((entry) => entry.name).sort()).toEqual(['arena', 'spawn']);
  });

  it('restricts /claim priority to the owner, claim.admin, or OP', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const op = join(world, 'Op');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 2.5, y + 2, z + 2.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create garden');
    expect(chat(world, bob, '/claim priority garden 8').some((line) => line.includes('прав'))).toBe(true);
    expect(chat(world, ada, '/claim priority garden -3').some((line) => line.includes("priority of 'garden' to -3"))).toBe(true);
    expect(chat(world, op, '/claim priority garden 12').some((line) => line.includes("priority of 'garden' to 12"))).toBe(true);
    expect(chat(world, ada, '/claim info garden').some((line) => line.includes('Priority: 12'))).toBe(true);
  });

  it('lets the owner change a named claim without standing in it', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 3.5, y + 3, z + 3.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create spawn');
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    expect(chat(world, ada, '/claim flag mob-spawn false').some((line) => line.includes("Set mob-spawn=false on claim 'spawn'"))).toBe(true);
    ada.player.controller.teleport([x + 40.5, y, z + 40.5]);
    expect(chat(world, ada, '/claim flag spawn pvp true').some((line) => line.includes("Set pvp=true on claim 'spawn'"))).toBe(true);
    expect(chat(world, bob, '/claim flag spawn block-break true').some((line) => line.includes('прав'))).toBe(true);
    expect(chat(world, ada, '/claim addmember spawn bob').some((line) => line.includes(`Added Bob to claim 'spawn'`))).toBe(true);
    expect(chat(world, ada, '/claim members spawn').some((line) => line.includes(bob.player.id))).toBe(true);
    expect(chat(world, ada, '/claim removemember spawn bob').some((line) => line.includes(`Removed Bob from claim 'spawn'`))).toBe(true);
    expect(chat(world, ada, '/claim info spawn').some((line) => line.includes('pvp: true'))).toBe(true);
    expect(chat(world, ada, '/claim info spawn').some((line) => line.includes('mob-spawn: false'))).toBe(true);
    expect(chat(world, ada, '/claim delete spawn').some((line) => line.includes("Deleted claim 'spawn'"))).toBe(true);
    expect(chat(world, ada, '/claim info spawn').some((line) => line.includes("Claim 'spawn' not found"))).toBe(true);
  });

  it('loads old claim JSON with previous explicit flags', async () => {
    const world = await boot();
    const origin = world.spawn;
    world.pluginStore.save('claims/claims', {
      claims: [{
        id: 'legacy',
        name: 'legacy',
        owner: 'Ada',
        worldId: world.worldId,
        volume: {
          minX: Math.floor(origin[0]) - 2,
          minY: Math.floor(origin[1]) - 2,
          minZ: Math.floor(origin[2]) - 2,
          maxX: Math.floor(origin[0]) + 2,
          maxY: Math.floor(origin[1]) + 4,
          maxZ: Math.floor(origin[2]) + 2,
        },
        members: [],
        flags: {
          pvp: true,
          'mob-spawn': false,
          'mob-damage': false,
          'block-break': false,
          'block-place': false,
          explosions: false,
          'fire-spread': false,
          'player-damage': true,
          'item-drop': false,
          'item-pickup': false,
        },
      }],
    });
    const ada = join(world, 'Ada');
    ada.player.controller.teleport([origin[0], origin[1], origin[2]]);
    const info = chat(world, ada, '/claim info');
    expect(info.some((line) => line.includes('Claim: legacy'))).toBe(true);
    expect(info.some((line) => line.includes('pvp: true'))).toBe(true);
    expect(info.every((line) => !line.includes('fire-spread'))).toBe(true);
    const explosion = world.events.createExplosion(origin[0], origin[1], origin[2], 3, 4);
    world.events.emit('explosion', explosion);
    expect(explosion.cancelled).toBe(true);
  });

  it('does not register claims blockBreak twice after reload or a second enableAll', async () => {
    const world = await boot();
    const before = world.events.listenerCount('blockBreak');
    // claims + autoMine + wand + world-events + announcement board guard
    expect(before).toBe(5);
    const reloaded = await world.plugins.reload('claims');
    expect(reloaded.ok).toBe(true);
    expect(world.events.listenerCount('blockBreak')).toBe(before);
    expect(world.events.listenerCount('blockPlace')).toBe(3);
    // Claims and economy plus referrals. Removal also notifies the announcement board host.
    expect(world.events.listenerCount('blockPlaced')).toBe(3);
    expect(world.events.listenerCount('blockBroken')).toBe(4);
    await world.plugins.enableAll();
    expect(world.events.listenerCount('blockBreak')).toBe(before);
    expect(world.events.listenerCount('blockPlace')).toBe(3);
    expect(world.events.listenerCount('blockPlaced')).toBe(3);
    expect(world.events.listenerCount('blockBroken')).toBe(4);
  });

  it('does not leak cancel from one blockBreak event onto the next', async () => {
    const world = await boot();
    const first = world.events.createBlockBreak('missing-a', 1, 2, 3, BlockId.Dirt);
    first.cancel();
    expect(first.cancelled).toBe(true);
    const second = world.events.createBlockBreak('missing-b', 1, 2, 3, BlockId.Dirt);
    expect(second.cancelled).toBe(false);
    world.events.emit('blockBreak', second);
    expect(second.cancelled).toBe(false);
  });

  it('allows two players to break separate no-claim blocks independently', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    world.setGameMode(ada.player, 'creative');
    world.setGameMode(bob.player, 'creative');
    const ax = Math.floor(ada.player.controller.position.x) + 2;
    const ay = Math.floor(ada.player.controller.position.y);
    const az = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([ax + 0.5, ay, az + 0.5]);
    bob.player.controller.teleport([ax + 1.5, ay, az + 0.5]);
    world.world.setBlock(ax, ay, az, BlockId.Dirt);
    world.world.setBlock(ax + 1, ay, az, BlockId.Dirt);
    expect(world.tryBreak(ada.player, ax, ay, az)).toEqual({ ok: true });
    expect(world.tryBreak(bob.player, ax + 1, ay, az)).toEqual({ ok: true });
    expect(world.world.getBlock(ax, ay, az)).toBe(BlockId.Air);
    expect(world.world.getBlock(ax + 1, ay, az)).toBe(BlockId.Air);
  });

  it('keeps a cancelled claim break from blocking a later trusted break of the same cell', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    chat(world, ada, '/claim pos1');
    ada.player.controller.teleport([x + 2.5, y + 3, z + 2.5]);
    chat(world, ada, '/claim pos2');
    chat(world, ada, '/claim create garden');
    world.world.setBlock(x, y + 1, z, BlockId.Dirt);
    world.setGameMode(ada.player, 'creative');
    world.setGameMode(bob.player, 'creative');
    bob.player.controller.teleport([x + 0.5, y, z + 0.5]);
    expect(world.tryBreak(bob.player, x, y + 1, z)).toEqual({ ok: false, reason: 'cancelled' });
    expect(world.world.getBlock(x, y + 1, z)).toBe(BlockId.Dirt);
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    expect(world.tryBreak(ada.player, x, y + 1, z)).toEqual({ ok: true });
    expect(world.world.getBlock(x, y + 1, z)).toBe(BlockId.Air);
  });

  it('lets a later plugin cancel blockBreak after claims allowed it', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    world.setGameMode(ada.player, 'creative');
    const x = Math.floor(ada.player.controller.position.x) + 2;
    const y = Math.floor(ada.player.controller.position.y);
    const z = Math.floor(ada.player.controller.position.z) + 2;
    ada.player.controller.teleport([x + 0.5, y, z + 0.5]);
    world.world.setBlock(x, y, z, BlockId.Dirt);
    world.plugins.register({
      name: 'deny-after-claims',
      onEnable(api) {
        api.registerEvent('blockBreak', (event) => event.cancel());
      },
    });
    await world.plugins.enableAll();
    expect(world.events.listenerCount('blockBreak')).toBe(6);
    expect(world.tryBreak(ada.player, x, y, z)).toEqual({ ok: false, reason: 'cancelled' });
    expect(world.world.getBlock(x, y, z)).toBe(BlockId.Dirt);
  });

  it('allows wilderness place-break cycles and an intersecting player with claims loaded', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    world.setGameMode(ada.player, 'creative');
    world.setGameMode(bob.player, 'creative');
    ada.player.controller.teleport([12.5, 70.2, 12.5]);
    bob.player.controller.teleport([12.5, 70.2, 9.5]);
    world.applyInput(ada.player, {
      type: 'input', seq: 1, forward: 0, right: 0, jump: false, sneak: false, sprint: false,
      descend: false, flySprint: false, yaw: 0, pitch: 0, selectedSlot: 0,
    });
    world.applyInput(bob.player, {
      type: 'input', seq: 1, forward: 0, right: 0, jump: false, sneak: false, sprint: false,
      descend: false, flySprint: false, yaw: 0, pitch: 0, selectedSlot: 0,
    });
    world.tick();
    const eye = ada.player.controller.eyePosition();
    const x = Math.floor(eye.x);
    const y = Math.floor(eye.y);
    const z = Math.floor(eye.z);
    for (let ix = x - 1; ix <= x + 1; ix += 1) {
      for (let iy = y - 1; iy <= y + 1; iy += 1) {
        for (let iz = z - 4; iz <= z + 1; iz += 1) world.world.setBlock(ix, iy, iz, BlockId.Air);
      }
    }
    world.world.setBlock(x, y, z, BlockId.Dirt);
    const event = world.events.createBlockBreak(ada.player.id, x, y, z, BlockId.Dirt);
    world.events.emit('blockBreak', event);
    expect(event.cancelled).toBe(false);
    for (let cycle = 0; cycle < 3; cycle += 1) {
      world.world.setBlock(x, y, z - 2, BlockId.Dirt);
      expect(world.tryBreak(bob.player, x, y, z - 2)).toEqual({ ok: true });
      expect(world.world.getBlock(x, y, z - 2)).toBe(BlockId.Air);
    }
    world.world.setBlock(x, y, z, BlockId.Dirt);
    const adaIntent = blockTargetFromHit({
      x, y, z, block: BlockId.Dirt,
      normal: new Vec3(0, 0, 1),
      point: new Vec3(x + 0.5, y + 0.5, z + 1),
      distance: 0.2,
    });
    expect(world.beginMining(ada.player, adaIntent, 1, 1)).toEqual({ ok: true });
    expect(world.tryBreak(ada.player, x, y, z, adaIntent, 1)).toEqual({ ok: true });
    world.world.setBlock(x, y, z, BlockId.Dirt);
    const bobEye = bob.player.controller.eyePosition();
    const bobHit = world.world.raycast(
      bobEye,
      new Vec3(x + 0.5 - bobEye.x, y + 0.5 - bobEye.y, z + 0.5 - bobEye.z).normalize(),
      PLAYER_NET_REACH,
    );
    if (!bobHit) throw new Error('bob could not see wilderness dirt');
    const bobIntent = blockTargetFromHit(bobHit);
    expect(world.tryBreak(bob.player, x, y, z, bobIntent, 1)).toEqual({ ok: true });
  });

  it('respawns dead players at the /setspawn world spawn', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    op.player.controller.teleport([32.5, 72, 44.5]);
    expect(chat(world, op, '/setspawn').some((line) => line.includes('Spawn set'))).toBe(true);
    const survivalSpawn = [...op.player.survival.spawnPoint];
    op.player.controller.teleport([8.5, 70, 8.5]);
    chat(world, op, '/kill');
    expect(op.player.survival.dead).toBe(true);
    expect(world.respawn(op.player)).toBe(true);
    expect(op.player.survival.dead).toBe(false);
    expect(op.player.survival.health).toBe(20);
    expect(op.player.controller.position.x).toBeCloseTo(32.5, 5);
    expect(op.player.controller.position.y).toBeCloseTo(72, 5);
    expect(op.player.controller.position.z).toBeCloseTo(44.5, 5);
    expect(survivalSpawn).toEqual([0.5, 64, 0.5]);
  });
});
