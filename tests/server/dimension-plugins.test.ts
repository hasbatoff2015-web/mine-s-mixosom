import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { dimensionWorldId } from '../../src/world/dimension';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { AUTOMINE_ALLOWED_BLOCKS, AUTOMINE_WAND_ITEM, parseAutoMineStore } from '../../server/services/autoMine';
import { normalizeHologramRecord } from '../../server/services/holograms';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-dimension-plugins-'));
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
    loadBuiltinPlugins: true,
    operators: ['Op'],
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

function hologramNames(sink: MemorySink): string[] | undefined {
  for (let index = sink.payloads.length - 1; index >= 0; index -= 1) {
    const payload = sink.payloads[index] as { type?: string; holograms?: { name: string }[] };
    if (payload?.type !== 'holograms') continue;
    return (payload.holograms ?? []).map((entry) => entry.name);
  }
  return undefined;
}

describe('dimension-aware AutoMine and holograms', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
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

  function holdWand(player: ServerPlayer): void {
    for (let slot = 0; slot < 36; slot += 1) {
      if (player.inventory.getSlot(slot)?.itemId === AUTOMINE_WAND_ITEM) {
        player.selectedSlot = slot;
        return;
      }
    }
    throw new Error('wand not in inventory');
  }

  function drain(world: WorldInstance, name: string, ticks = 200): void {
    for (let i = 0; i < ticks; i += 1) {
      if (!world.autoMine.isResetting(name)) return;
      world.tick();
    }
    throw new Error(`mine '${name}' still resetting`);
  }

  function click(world: WorldInstance, playerId: string, x: number, y: number, z: number): void {
    world.events.emit('playerInteract', world.events.createPlayerInteract(playerId, x, y, z, BlockId.Stone));
  }

  it('keeps a missing AutoMine world id in the overworld', () => {
    const store = parseAutoMineStore({
      mines: [{
        name: 'oldpit',
        minX: 0, minY: 4, minZ: 0, maxX: 1, maxY: 5, maxZ: 1,
      }],
    }, undefined, 'anarchy');
    expect(store.mines[0]?.worldId).toBe('anarchy');
    expect(parseAutoMineStore({
      mines: [{ name: 'oldpit', minX: 0, minY: 4, minZ: 0, maxX: 1, maxY: 5, maxZ: 1 }],
    }).mines).toEqual([]);
  });

  it('keeps a hologram without a world id in the overworld', () => {
    const record = normalizeHologramRecord({
      name: 'legacy',
      x: 1,
      y: 2,
      z: 3,
      lines: ['legacy'],
    }, 'anarchy');
    expect(record?.worldId).toBe('anarchy');
  });

  it('fills, resets and restores one dimension without touching the other', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    const stay = join(world, 'Stay');
    const x = 8;
    const y = 40;
    const z = 8;
    world.world.setBlock(x, y, z, BlockId.Glass);
    world.netherWorld.setBlock(x, y, z, BlockId.Netherrack);

    chat(world, op, '/automine wand');
    holdWand(op.player);
    click(world, op.player.id, x, y, z);
    click(world, op.player.id, x, y, z);
    expect(chat(world, op, '/automine create overpit').some((line) => line.includes('создана'))).toBe(true);
    expect(world.autoMine.get('overpit')?.worldId).toBe(world.worldId);
    drain(world, 'overpit');
    expect(AUTOMINE_ALLOWED_BLOCKS.has(world.world.getBlock(x, y, z))).toBe(true);
    expect(world.netherWorld.getBlock(x, y, z)).toBe(BlockId.Netherrack);

    expect(chat(world, op, '/automine delete overpit').some((line) => line.includes('удал'))).toBe(true);
    drain(world, 'overpit');
    expect(world.world.getBlock(x, y, z)).toBe(BlockId.Glass);
    expect(world.netherWorld.getBlock(x, y, z)).toBe(BlockId.Netherrack);

    click(world, op.player.id, x, y, z);
    world.enterDimension(op.player, 'nether', 20.5, 80, 20.5);
    op.sink.payloads.length = 0;
    click(world, op.player.id, x, y, z);
    expect(resultLines(op.sink).some((line) => line.includes('Измерение изменилось'))).toBe(true);
    click(world, op.player.id, x, y, z);
    expect(chat(world, op, '/automine create netherpit').some((line) => line.includes('создана'))).toBe(true);
    expect(world.autoMine.get('netherpit')?.worldId).toBe(dimensionWorldId(world.worldId, 'nether'));
    drain(world, 'netherpit');
    expect(world.world.getBlock(x, y, z)).toBe(BlockId.Glass);
    expect(world.netherWorld.getBlock(x, y, z)).not.toBe(BlockId.Netherrack);
    expect(AUTOMINE_ALLOWED_BLOCKS.has(world.netherWorld.getBlock(x, y, z))).toBe(true);

    op.player.controller.teleport([20.5, 80, 20.5]);
    expect(chat(world, op, '/automine setteleport netherpit').some((line) => line.includes('телепорта'))).toBe(true);
    expect(world.autoMine.get('netherpit')?.teleport?.worldId).toBe(dimensionWorldId(world.worldId, 'nether'));

    const inside = join(world, 'Inside');
    world.enterDimension(inside.player, 'nether', x + 0.2, y + 0.1, z + 0.2);
    stay.player.controller.teleport([x + 0.2, y + 0.1, z + 0.2]);
    expect(chat(world, op, '/automine reset netherpit').some((line) => line.includes('запущен'))).toBe(true);
    expect(inside.player.dimension).toBe('nether');
    expect(inside.player.controller.position.x).toBeCloseTo(20.5, 5);
    expect(inside.player.controller.position.z).toBeCloseTo(20.5, 5);
    expect(stay.player.dimension).toBe('overworld');
    expect(stay.player.controller.position.x).toBeCloseTo(x + 0.2, 5);
    expect(stay.player.controller.position.z).toBeCloseTo(z + 0.2, 5);
    expect(world.world.getBlock(x, y, z)).toBe(BlockId.Glass);
    drain(world, 'netherpit');

    expect(chat(world, op, '/automine delete netherpit').some((line) => line.includes('удал'))).toBe(true);
    drain(world, 'netherpit');
    expect(world.netherWorld.getBlock(x, y, z)).toBe(BlockId.Netherrack);
    expect(world.world.getBlock(x, y, z)).toBe(BlockId.Glass);
  });

  it('shows, saves and deletes holograms only in their dimension', async () => {
    const world = await boot();
    const op = join(world, 'Op');
    const ada = join(world, 'Ada');
    op.player.controller.teleport([4.5, 70, 4.5]);
    expect(chat(world, op, '/holograms create oversign').some((line) => line.includes('Created'))).toBe(true);
    const over = world.holograms.listRecords().find((entry) => entry.name === 'oversign');
    expect(over?.worldId).toBe(world.worldId);
    expect(hologramNames(op.sink)).toEqual(['oversign']);
    expect(hologramNames(ada.sink)).toEqual(['oversign']);

    world.enterDimension(op.player, 'nether', 4.5, 70, 4.5);
    expect(hologramNames(op.sink)).toEqual([]);
    expect(hologramNames(ada.sink)).toEqual(['oversign']);

    expect(chat(world, op, '/holograms create nethersign').some((line) => line.includes('Created'))).toBe(true);
    const nether = world.holograms.listRecords().find((entry) => entry.name === 'nethersign');
    expect(nether?.worldId).toBe(dimensionWorldId(world.worldId, 'nether'));
    expect(nether?.x).toBeCloseTo(over!.x, 5);
    expect(nether?.z).toBeCloseTo(over!.z, 5);
    expect(hologramNames(op.sink)).toEqual(['nethersign']);
    expect(hologramNames(ada.sink)).toEqual(['oversign']);

    expect(chat(world, op, '/holograms delete oversign').some((line) => line.includes('another dimension'))).toBe(true);
    expect(world.holograms.listRecords().some((entry) => entry.name === 'oversign')).toBe(true);

    expect(chat(world, op, '/holograms delete nethersign').some((line) => line.includes('Deleted'))).toBe(true);
    expect(world.holograms.listRecords().some((entry) => entry.name === 'nethersign')).toBe(false);
    expect(world.holograms.listRecords().some((entry) => entry.name === 'oversign')).toBe(true);
    expect(hologramNames(op.sink)).toEqual([]);
    expect(hologramNames(ada.sink)).toEqual(['oversign']);

    expect(chat(world, op, '/holograms move oversign').some((line) => line.includes('another dimension'))).toBe(true);
    expect(world.holograms.listRecords().find((entry) => entry.name === 'oversign')?.worldId).toBe(world.worldId);
    expect(hologramNames(ada.sink)).toEqual(['oversign']);
  });
});
