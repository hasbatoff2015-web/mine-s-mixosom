import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { createItemStack } from '../../src/inventory';
import { ItemId } from '../../src/items';
import { Vec3 } from '../../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { announcementCells } from '../../src/world/announcementGeometry';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink } from '../../server/WorldInstance';
import { handleAnnouncementHttp } from '../../server/announcements/http';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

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
    pluginDir: pathJoin(dataDir, 'no-plugins'),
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

function tinyPng(): Buffer {
  const png = new PNG({ width: 4, height: 3 });
  for (let i = 0; i < 12; i += 1) {
    png.data[i * 4] = 200;
    png.data[i * 4 + 1] = 20;
    png.data[i * 4 + 2] = 20;
    png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe('announcement boards on the server', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(dataDir?: string): Promise<WorldInstance> {
    const dir = dataDir ?? await mkdtemp(pathJoin(tmpdir(), 'fc-announce-server-'));
    if (!dataDir) dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    await world.loadPlugins();
    await world.plugins.enableAll();
    return world;
  }

  function addPlayer(world: WorldInstance, name: string) {
    const sink = new MemorySink();
    const result = world.join({ sink, name });
    if ('error' in result) throw new Error(result.error);
    bindNamedOperatorFixture(world, result.player);
    return { ...result, sink };
  }

  it('gives the item only to an operator, places one board, syncs an image, and reloads it', async () => {
    const dir = await mkdtemp(pathJoin(tmpdir(), 'fc-announce-server-'));
    dirs.push(dir);
    const server = await boot(dir);
    const op = addPlayer(server, 'Op');
    const guest = addPlayer(server, 'Ada');
    expect(server.handleChat(guest.player, '/give announcement_board')).toBeUndefined();
    const denied = guest.sink.payloads.some((payload) => JSON.stringify(payload).includes('Недостаточно прав')
      || JSON.stringify(payload).includes('permission')
      || JSON.stringify(payload).includes('прав'));
    expect(guest.player.inventory.slots.some((stack) => stack?.itemId === ItemId.AnnouncementBoard)).toBe(false);
    expect(denied || guest.player.inventory.slots.every((stack) => stack?.itemId !== ItemId.AnnouncementBoard)).toBe(true);

    op.sink.payloads.length = 0;
    server.handleChat(op.player, '/give announcement_board 1');
    const slot = op.player.inventory.slots.findIndex((stack) => stack?.itemId === ItemId.AnnouncementBoard);
    expect(slot).toBeGreaterThanOrEqual(0);
    op.player.selectedSlot = slot;

    const anchorX = 20;
    const anchorY = 90;
    const anchorZ = 20;
    op.player.controller.teleport(new Vec3(anchorX + 0.5, anchorY, anchorZ + 4.5));
    op.player.controller.yaw = 0;
    op.player.controller.pitch = 0;
    for (let x = anchorX - 1; x <= anchorX + 6; x += 1) {
      for (let y = anchorY - 1; y <= anchorY + 5; y += 1) {
        server.world.setBlock(x, y, anchorZ - 1, BlockId.Stone);
      }
    }
    const placed = server.gameplay.placeBlock(op.player, anchorX, anchorY, anchorZ, BlockId.AnnouncementBoard);
    expect(placed).toEqual({ ok: true });
    const cells = announcementCells(anchorX, anchorY, anchorZ, 'south');
    expect(cells.every((cell) => server.world.getBlock(cell.x, cell.y, cell.z) === BlockId.AnnouncementBoard)).toBe(true);
    const boardId = server.world.getBlockState(anchorX, anchorY, anchorZ)?.announcementBoardId;
    expect(boardId).toBeTruthy();

    guest.player.controller.teleport(new Vec3(anchorX + 0.5, anchorY, anchorZ + 3));
    guest.sink.payloads.length = 0;
    const guestBreak = server.tryBreak(guest.player, anchorX, anchorY + 1, anchorZ);
    expect(guestBreak).toMatchObject({ ok: false, reason: 'cancelled' });
    expect(server.world.getBlock(anchorX, anchorY + 1, anchorZ)).toBe(BlockId.AnnouncementBoard);

    guest.sink.payloads.length = 0;
    op.sink.payloads.length = 0;
    const published = await handleAnnouncementHttp({
      method: 'POST',
      url: `/announcements/${boardId}/image`,
      headers: { authorization: `Bearer ${op.player.sessionToken}` },
      body: tinyPng(),
    }, {
      library: server.announcements,
      actorForToken: (token) => server.announcementActor(token),
      log: () => undefined,
      onPublished: (dimension, board) => server.announceBoardChange(dimension, board),
    });
    expect(published.status).toBe(200);
    const guestUpdate = guest.sink.payloads.find((payload) => (payload as { type?: string }).type === 'announcement_board');
    const opUpdate = op.sink.payloads.find((payload) => (payload as { type?: string }).type === 'announcement_board');
    expect(guestUpdate).toBeTruthy();
    expect(opUpdate).toBeTruthy();

    const stranger = await handleAnnouncementHttp({
      method: 'POST',
      url: `/announcements/${boardId}/image`,
      headers: { authorization: `Bearer ${guest.player.sessionToken}` },
      body: tinyPng(),
    }, {
      library: server.announcements,
      actorForToken: (token) => server.announcementActor(token),
      log: () => undefined,
    });
    expect(stranger.status).toBe(403);
    const publishedHash = server.announcements.get('overworld', boardId!)?.image;
    expect(publishedHash).toBeTruthy();

    await server.stop();
    worlds.splice(worlds.indexOf(server), 1);
    const restored = await boot(dir);
    expect(restored.announcements.get('overworld', boardId!)?.image).toBe(publishedHash);
    const restoredOp = addPlayer(restored, 'Op');
    restoredOp.player.controller.teleport(new Vec3(anchorX + 0.5, anchorY, anchorZ + 3));
    expect(restored.world.getBlock(anchorX, anchorY, anchorZ)).toBe(BlockId.AnnouncementBoard);
    const broken = restored.tryBreak(restoredOp.player, anchorX, anchorY, anchorZ);
    expect(broken.ok).toBe(true);
    expect(cells.every((cell) => restored.world.getBlock(cell.x, cell.y, cell.z) === BlockId.Air)).toBe(true);
  }, 120_000);

  it('opens the editor for an operator and ignores a right-click from anyone else', async () => {
    const dir = await mkdtemp(pathJoin(tmpdir(), 'fc-announce-use-'));
    dirs.push(dir);
    const server = await boot(dir);
    const op = addPlayer(server, 'Op');
    const guest = addPlayer(server, 'Ada');
    const anchorX = 20;
    const anchorY = 90;
    const anchorZ = 20;
    op.player.controller.teleport(new Vec3(anchorX + 1.5, anchorY, anchorZ + 4.5));
    op.player.controller.yaw = 0;
    op.player.controller.pitch = 0;
    server.handleChat(op.player, '/give announcement_board 1');
    const slot = op.player.inventory.slots.findIndex((stack) => stack?.itemId === ItemId.AnnouncementBoard);
    expect(slot).toBeGreaterThanOrEqual(0);
    op.player.selectedSlot = slot;
    for (let x = anchorX - 1; x <= anchorX + 6; x += 1) {
      for (let y = anchorY - 1; y <= anchorY + 5; y += 1) {
        server.world.setBlock(x, y, anchorZ - 1, BlockId.Stone);
      }
    }
    expect(server.gameplay.placeBlock(op.player, anchorX, anchorY, anchorZ, BlockId.AnnouncementBoard)).toEqual({ ok: true });
    const cells = announcementCells(anchorX, anchorY, anchorZ, 'south');
    const boardId = server.world.getBlockState(anchorX, anchorY, anchorZ)?.announcementBoardId;
    expect(boardId).toBeTruthy();

    guest.player.inventory.setSlot(0, createItemStack('stone', 8));
    guest.player.selectedSlot = 0;
    guest.player.controller.teleport(new Vec3(anchorX + 1.5, anchorY, anchorZ + 3));
    guest.player.controller.yaw = 0;
    guest.player.controller.pitch = 0;
    const look = server.world.raycast(
      guest.player.controller.eyePosition(),
      guest.player.controller.viewDirection(),
      6,
    );
    expect(look?.block).toBe(BlockId.AnnouncementBoard);
    guest.sink.payloads.length = 0;
    const guestUse = server.interact(guest.player);
    expect(guestUse).toEqual({ ok: true });
    expect(guest.player.pendingAnnouncement).toBeUndefined();
    expect(guest.sink.payloads.some((payload) => (payload as { type?: string }).type === 'announcement_view')).toBe(false);
    expect(guest.sink.payloads.some((payload) => (payload as { type?: string }).type === 'error')).toBe(false);
    expect(guest.player.inventory.getSlot(0)?.itemId).toBe('stone');
    expect(guest.player.inventory.getSlot(0)?.count).toBe(8);
    expect(cells.every((cell) => server.world.getBlock(cell.x, cell.y, cell.z) === BlockId.AnnouncementBoard)).toBe(true);
    expect(server.world.getBlock(anchorX + 1, anchorY + 1, anchorZ + 1)).toBe(BlockId.Air);
    expect(server.world.getBlock(anchorX + 1, anchorY + 1, anchorZ - 1)).toBe(BlockId.Stone);

    op.player.controller.teleport(new Vec3(anchorX + 1.5, anchorY, anchorZ + 3));
    op.player.controller.yaw = 0;
    op.player.controller.pitch = 0;
    op.sink.payloads.length = 0;
    expect(server.interact(op.player)).toEqual({ ok: true });
    const view = op.sink.payloads.find((payload) => (payload as { type?: string }).type === 'announcement_view') as {
      mode?: string;
      boardId?: string;
    } | undefined;
    expect(view).toMatchObject({ mode: 'edit', boardId: boardId?.toLowerCase() });
  }, 120_000);
});
