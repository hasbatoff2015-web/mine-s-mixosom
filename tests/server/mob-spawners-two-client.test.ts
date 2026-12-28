import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance } from '../../server/WorldInstance';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-spawner-'));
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
  };
}

class MemorySink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

describe('two Anarchy clients: mob spawners', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('replicates a placed spawner to the second client and keeps it after reconnect', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();

    const join = (name: string) => {
      const sink = new MemorySink();
      const result = world.join({ sink, name });
      if ('error' in result) throw new Error(result.error);
      return { ...result, sink };
    };

    const a = join('Placer');
    const b = join('Watcher');
    world.setGameMode(a.player, 'creative');
    const x = Math.floor(a.player.controller.position.x);
    const y = Math.floor(a.player.controller.position.y);
    const z = Math.floor(a.player.controller.position.z) + 2;
    world.world.setBlock(x, y, z, BlockId.Stone);
    world.world.setBlock(x, y + 1, z, BlockId.Air);
    expect(world.world.setBlock(x, y + 1, z, BlockId.ZombieSpawner)).toBe(true);
    world.tick();

    const seenBy = (sink: MemorySink) => sink.payloads.some((payload) => {
      if (!payload || typeof payload !== 'object') return false;
      const message = payload as {
        type?: string;
        x?: number;
        y?: number;
        z?: number;
        blockId?: number;
        changes?: Array<{ x: number; y: number; z: number; blockId: number }>;
      };
      if (message.type === 'block_update') {
        return message.x === x && message.y === y + 1 && message.z === z && message.blockId === BlockId.ZombieSpawner;
      }
      return message.type === 'block_batch' && message.changes?.some((change) => (
        change.x === x && change.y === y + 1 && change.z === z && change.blockId === BlockId.ZombieSpawner
      )) === true;
    });
    expect(seenBy(b.sink)).toBe(true);

    world.disconnect(a.player.id);
    const again = join('Placer');
    world.tick();
    expect(world.world.getBlock(x, y + 1, z, false)).toBe(BlockId.ZombieSpawner);
    expect(again.player.id).toBeTruthy();
    expect(world.gameplay.spawners.size).toBeGreaterThan(0);
  });
});
