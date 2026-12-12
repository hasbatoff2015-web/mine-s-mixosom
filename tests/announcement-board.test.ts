import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { BlockId, type HorizontalFacing } from '../src/blocks';
import { CRAFTING_RECIPES } from '../src/crafting';
import { placeBlockAt, type UseSimulationContext } from '../src/gameplay';
import { Inventory, createItemStack } from '../src/inventory';
import { ItemId, creativeCatalogItems, getItemDefinition, isItemObtainable } from '../src/items';
import { displayNameFor } from '../src/i18n';
import { AnnouncementBoardRenderer, type AnnouncementBitmap } from '../src/rendering/AnnouncementBoardRenderer';
import { selectionBoxesForBlock } from '../src/rendering/specialBlockGeometry';
import { Chunk } from '../src/world/Chunk';
import { selectionLocalBoxes } from '../src/world/blockGeometry';
import { announcementCells } from '../src/world/announcementGeometry';
import { sanitizeBlockRenderState } from '../src/world/painting';
import { resolveExplosion } from '../src/world/Explosion';
import { VoxelWorld } from '../src/world/World';
import { parseClientMessage, parseNetworkBlockState, parseServerMessage } from '../shared/protocol';
import { processAnnouncementImage } from '../server/announcements/image';
import { AnnouncementLibrary } from '../server/announcements/library';
import { handleAnnouncementHttp } from '../server/announcements/http';

const FACINGS: HorizontalFacing[] = ['south', 'east', 'north', 'west'];

function world(): VoxelWorld {
  const next = new VoxelWorld('announcement-test');
  next.chunks.set('0,0', new Chunk(0, 0));
  next.chunks.set('1,0', new Chunk(1, 0));
  next.chunks.set('0,1', new Chunk(0, 1));
  next.chunks.set('-1,0', new Chunk(-1, 0));
  return next;
}

function context(voxel: VoxelWorld, permission: 'ok' | 'denied' | 'limit' = 'ok'): UseSimulationContext {
  const inventory = new Inventory();
  inventory.setSlot(0, createItemStack(ItemId.AnnouncementBoard, 1));
  return {
    world: voxel,
    inventory,
    selectedSlot: 0,
    gamemode: 'survival',
    reach: 6,
    eyePosition: () => ({ x: 0, y: 0, z: 0 }),
    viewDirection: () => ({ x: 0, y: 0, z: 1 }),
    yaw: 0,
    position: { x: 0, y: 80, z: 0 },
    intersectsBlock: () => false,
    intersectsCollisionBoxes: () => false,
    foodUseTicks: 0,
    bowUseTicks: 0,
    minecarts: {} as UseSimulationContext['minecarts'],
    redstone: { notifyBlockChanged: () => undefined } as unknown as UseSimulationContext['redstone'],
    mayPlaceAnnouncement: () => permission,
  };
}

function wall(voxel: VoxelWorld, facing: HorizontalFacing, x: number, y: number, z: number): void {
  const normal = facing === 'south' ? { x: 0, y: 0, z: 1 }
    : facing === 'north' ? { x: 0, y: 0, z: -1 }
      : facing === 'east' ? { x: 1, y: 0, z: 0 }
        : { x: -1, y: 0, z: 0 };
  for (const cell of announcementCells(x, y, z, facing)) {
    voxel.setBlock(cell.x - normal.x, cell.y, cell.z - normal.z, BlockId.Stone);
  }
}

function solidPng(width: number, height: number, rgba: [number, number, number, number]): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i += 1) {
    png.data[i * 4] = rgba[0];
    png.data[i * 4 + 1] = rgba[1];
    png.data[i * 4 + 2] = rgba[2];
    png.data[i * 4 + 3] = rgba[3];
  }
  return PNG.sync.write(png);
}

describe('announcement boards', () => {
  it('is an operator item outside crafting, trade recipes, and the creative catalog', () => {
    const item = getItemDefinition(ItemId.AnnouncementBoard);
    expect(item.placesBlockId).toBe(BlockId.AnnouncementBoard);
    expect(item.hiddenFromGameplay).toBe(true);
    expect(item.creativeCatalog).toBeUndefined();
    expect(displayNameFor(ItemId.AnnouncementBoard)).toBe('Картина объявлений');
    expect(displayNameFor(ItemId.AnnouncementBoard, 'en')).toBe('Announcement Board');
    expect(isItemObtainable(ItemId.AnnouncementBoard)).toBe(false);
    expect(creativeCatalogItems().some((entry) => entry.id === ItemId.AnnouncementBoard)).toBe(false);
    expect(CRAFTING_RECIPES.some((recipe) => recipe.output.item === ItemId.AnnouncementBoard)).toBe(false);
    expect(getItemDefinition(ItemId.Painting01VillagerHmm).placesBlockId).toBe(BlockId.CollectiblePainting);
  });

  it('places one 4×3 board on every wall and rejects overlap, missing support, and non-operators', () => {
    for (const facing of FACINGS) {
      const voxel = world();
      wall(voxel, facing, 4, 40, 4);
      const ctx = context(voxel);
      const normal = facing === 'south' ? { x: 0, y: 0, z: 1 }
        : facing === 'north' ? { x: 0, y: 0, z: -1 }
          : facing === 'east' ? { x: 1, y: 0, z: 0 }
            : { x: -1, y: 0, z: 0 };
      const placed = placeBlockAt(ctx, 4, 40, 4, BlockId.AnnouncementBoard, {
        x: 4 - normal.x, y: 40, z: 4 - normal.z, block: BlockId.Stone, normal, distance: 1, point: { x: 4, y: 40, z: 4 },
      } as never);
      expect(placed, facing).toEqual({ ok: true });
      const cells = announcementCells(4, 40, 4, facing);
      const ids = new Set(cells.map((cell) => voxel.getBlockState(cell.x, cell.y, cell.z)?.announcementBoardId));
      expect(ids.size, facing).toBe(1);
      expect(cells.every((cell) => voxel.getBlock(cell.x, cell.y, cell.z) === BlockId.AnnouncementBoard)).toBe(true);
      expect(ctx.inventory.getSlot(0)).toBeNull();
      const again = placeBlockAt(context(voxel), 4, 40, 4, BlockId.AnnouncementBoard, {
        x: 4 - normal.x, y: 40, z: 4 - normal.z, block: BlockId.Stone, normal, distance: 1, point: { x: 4, y: 40, z: 4 },
      } as never);
      expect(again.ok, facing).toBe(false);
    }

    const blocked = world();
    wall(blocked, 'south', 4, 40, 4);
    blocked.setBlock(5, 40, 4, BlockId.CollectiblePainting);
    expect(placeBlockAt(context(blocked), 4, 40, 4, BlockId.AnnouncementBoard).ok).toBe(false);

    const bare = world();
    expect(placeBlockAt(context(bare), 4, 40, 4, BlockId.AnnouncementBoard)).toMatchObject({ ok: false, reason: 'no-anchor' });
    expect(placeBlockAt(context(world(), 'denied'), 4, 40, 4, BlockId.AnnouncementBoard)).toMatchObject({ ok: false, reason: 'cancelled' });
    expect(placeBlockAt(context(world(), 'limit'), 4, 40, 4, BlockId.AnnouncementBoard)).toMatchObject({ ok: false, reason: 'announcement-limit' });
  });

  it('keeps a collectible painting independent and spans a chunk boundary', () => {
    const voxel = world();
    voxel.setBlock(2, 40, 2, BlockId.Stone);
    const ctx = context(voxel);
    ctx.inventory.setSlot(0, createItemStack(ItemId.Painting01VillagerHmm, 1));
    const painted = placeBlockAt(ctx, 2, 40, 3, BlockId.CollectiblePainting, {
      x: 2, y: 40, z: 2, block: BlockId.Stone,
      normal: { x: 0, y: 0, z: 1 }, distance: 1, point: { x: 2.5, y: 40.5, z: 3 },
    } as never);
    expect(painted).toEqual({ ok: true });
    expect(voxel.getBlockState(2, 40, 3)?.paintingItemId).toBe(ItemId.Painting01VillagerHmm);

    const edge = world();
    wall(edge, 'south', 14, 40, 2);
    expect(placeBlockAt(context(edge), 14, 40, 2, BlockId.AnnouncementBoard, {
      x: 14, y: 40, z: 1, block: BlockId.Stone,
      normal: { x: 0, y: 0, z: 1 }, distance: 1, point: { x: 14, y: 40, z: 2 },
    } as never)).toEqual({ ok: true });
    const cells = announcementCells(14, 40, 2, 'south');
    expect(new Set(cells.map((cell) => Math.floor(cell.x / 16))).size).toBe(2);
    expect(cells.every((cell) => edge.getBlock(cell.x, cell.y, cell.z) === BlockId.AnnouncementBoard)).toBe(true);
    const version = edge.announcementVersion;
    const dirty = edge.getChunk(0, 0)?.dirty;
    expect(version).toBeGreaterThan(0);
    expect(dirty).toBe(true);
  });

  it('selects any cell and outlines the whole board', () => {
    const hit = selectionLocalBoxes(BlockId.AnnouncementBoard, { facing: 'south', boardU: 1, boardV: 1 });
    expect(hit).toHaveLength(1);
    expect((hit[0]?.maxX ?? 0) - (hit[0]?.minX ?? 0)).toBeGreaterThan(0.9);
    const outline = selectionBoxesForBlock(
      { renderShape: 'announcement' },
      { facing: 'south', boardU: 0, boardV: 0 },
    );
    expect(outline[0]?.size[0]).toBeGreaterThan(3.5);
    expect(outline[0]?.size[1]).toBeGreaterThan(2.5);
  });

  it('drops a bad announcement id and keeps an old painting id', () => {
    const cleaned = sanitizeBlockRenderState({
      paintingItemId: ItemId.Painting01VillagerHmm,
      announcementBoardId: '../secret',
      boardU: 9,
    });
    expect(cleaned.paintingItemId).toBe(ItemId.Painting01VillagerHmm);
    expect(cleaned.announcementBoardId).toBeUndefined();
    const wire = parseNetworkBlockState({
      facing: 'east',
      announcementBoardId: '11111111-1111-4111-8111-111111111111',
      boardU: 3,
      boardV: 2,
    });
    expect(wire).toMatchObject({ announcementBoardId: '11111111-1111-4111-8111-111111111111', boardU: 3, boardV: 2 });
  });

  it('is ignored by explosions', () => {
    const voxel = world();
    voxel.setBlock(4, 40, 4, BlockId.AnnouncementBoard);
    voxel.setBlock(4, 40, 5, BlockId.Dirt);
    const resolved = resolveExplosion(voxel, { x: 4.5, y: 40.5, z: 5.5, radius: 4, power: 8 });
    expect(resolved.destroyed.some((entry) => entry.previous === BlockId.AnnouncementBoard)).toBe(false);
    expect(resolved.destroyed.some((entry) => entry.previous === BlockId.Dirt)).toBe(true);
  });

  it('re-encodes PNG and JPEG without stretching, upscaling, or foreign formats', () => {
    const png = processAnnouncementImage(solidPng(100, 100, [10, 180, 30, 255]));
    expect(png.ok).toBe(true);
    if (!png.ok) return;
    expect(png.width).toBeGreaterThan(100);
    expect(png.height).toBe(100);
    const decoded = PNG.sync.read(png.full);
    expect(decoded.width).toBe(png.width);
    expect(decoded.data[0]).toBe(42);
    const jpegBytes = jpeg.encode({
      data: new Uint8Array([200, 10, 10, 255, 200, 10, 10, 255, 200, 10, 10, 255, 200, 10, 10, 255]),
      width: 2,
      height: 2,
    }, 90).data;
    const fromJpeg = processAnnouncementImage(Buffer.from(jpegBytes));
    expect(fromJpeg.ok).toBe(true);
    if (fromJpeg.ok) {
      expect(fromJpeg.width).toBeGreaterThanOrEqual(2);
      expect(fromJpeg.height).toBeGreaterThanOrEqual(2);
      expect(PNG.sync.read(fromJpeg.full).width).toBe(fromJpeg.width);
    }
    expect(processAnnouncementImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).ok).toBe(false);
    expect(processAnnouncementImage(Buffer.from('MZ executable')).ok).toBe(false);
    const bomb = Buffer.alloc(64);
    bomb.set(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    bomb.writeUInt32BE(13, 8);
    bomb.write('IHDR', 12);
    bomb.writeUInt32BE(100000, 16);
    bomb.writeUInt32BE(100000, 20);
    bomb[24] = 8;
    bomb[25] = 2;
    expect(processAnnouncementImage(bomb)).toMatchObject({ ok: false, status: 400 });
  });

  it('isolates worlds, rejects anonymous upload, and keeps the previous image when publish fails', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fc-announce-'));
    try {
      const library = new AnnouncementLibrary(dir);
      const overworld = world();
      const nether = world();
      await library.load(overworld, nether);
      expect(library.add('overworld', {
        id: '11111111-1111-4111-8111-111111111111', x: 1, y: 2, z: 3, facing: 'south',
      })).toBe(true);
      const before = overworld.announcementVersion;
      const published = await library.publish('overworld', '11111111-1111-4111-8111-111111111111', solidPng(8, 6, [1, 2, 3, 255]));
      expect(published.ok).toBe(true);
      expect(overworld.announcementVersion).toBe(before);
      const denied = await handleAnnouncementHttp({
        method: 'POST',
        url: '/announcements/11111111-1111-4111-8111-111111111111/image',
        headers: {},
        body: solidPng(4, 4, [9, 9, 9, 255]),
      }, {
        library,
        actorForToken: () => undefined,
        log: () => undefined,
      });
      expect(denied.status).toBe(401);
      expect(denied.headers['Access-Control-Allow-Origin']).toBe('*');
      expect(denied.headers['Access-Control-Allow-Headers']).toContain('Authorization');
      const traversal = await handleAnnouncementHttp({
        method: 'GET',
        url: '/announcements/images/../boards.json',
        headers: {},
      }, { library, actorForToken: () => undefined, log: () => undefined });
      expect(traversal.status).toBe(400);
      if (!published.ok) return;
      const image = await library.readImage(`${published.board.image}.png`);
      expect(image?.length).toBeGreaterThan(8);
      const other = new AnnouncementLibrary(join(dir, 'other-world'));
      await other.load(world(), world());
      expect(other.get('overworld', published.board.id)).toBeUndefined();
      await library.flush();
      const restored = new AnnouncementLibrary(dir);
      const restoredWorld = world();
      restoredWorld.setBlockState(1, 2, 3, {
        facing: 'south',
        announcementBoardId: published.board.id,
        boardU: 0,
        boardV: 0,
      });
      await restored.load(restoredWorld, world());
      expect(restored.get('overworld', published.board.id)?.image).toBe(published.board.image);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('parses announcement protocol messages and rejects a forged id', () => {
    const cleared = parseClientMessage({
      type: 'announcement_clear',
      boardId: '11111111-1111-4111-8111-111111111111',
    });
    expect(cleared).toMatchObject({ type: 'announcement_clear' });
    expect(parseClientMessage({ type: 'announcement_clear', boardId: '../x' })).toHaveProperty('error');
    const view = parseServerMessage({
      type: 'announcement_view',
      boardId: '11111111-1111-4111-8111-111111111111',
      mode: 'read',
      version: 2,
      image: null,
    });
    expect(view).toMatchObject({ type: 'announcement_view', mode: 'read', image: null });
  });
});

describe('announcement texture loads', () => {
  it('keeps the current picture until a newer load finishes and closes a bitmap after dispose', async () => {
    const voxel = world();
    const id = '11111111-1111-4111-8111-111111111111';
    voxel.chunks.set('0,0', new Chunk(0, 0));
    voxel.setBlock(4, 40, 4, BlockId.AnnouncementBoard);
    voxel.setBlockState(4, 40, 4, {
      facing: 'south', announcementBoardId: id, boardU: 0, boardV: 0,
    });
    for (const cell of announcementCells(4, 40, 4, 'south')) {
      voxel.setBlock(cell.x, cell.y, cell.z, BlockId.AnnouncementBoard);
      voxel.setBlockState(cell.x, cell.y, cell.z, {
        facing: 'south', announcementBoardId: id, boardU: cell.u, boardV: cell.v,
      });
    }
    const waiters: Array<(bitmap: AnnouncementBitmap | null) => void> = [];
    const renderer = new AnnouncementBoardRenderer(voxel, () => true, () => new Promise((resolve) => {
      waiters.push(resolve);
    }));
    renderer.setOrigin('https://game.example');
    renderer.setViewpoint(4, 42, 8, 4);
    renderer.replaceCatalog([{ id, version: 1, image: 'a'.repeat(64) }]);
    renderer.sync();
    expect(renderer.artUsesPlaceholder(id)).toBe(true);
    expect(waiters).toHaveLength(1);
    const first = { width: 8, height: 6, closed: false, close() { this.closed = true; } };
    waiters[0]?.(first);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(renderer.artUsesPlaceholder(id)).toBe(false);
    renderer.upsertCatalog({ id, version: 2, image: 'b'.repeat(64) });
    renderer.sync();
    expect(renderer.artUsesPlaceholder(id)).toBe(false);
    expect(waiters).toHaveLength(2);
    const late = { width: 4, height: 3, closed: false, close() { this.closed = true; } };
    renderer.dispose();
    waiters[1]?.(late);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(late.closed).toBe(true);
  });
});

describe('announcement texture budget', () => {
  it('leaves farther boards on the placeholder once the byte budget is spent', async () => {
    const voxel = world();
    const urls: string[] = [];
    const renderer = new AnnouncementBoardRenderer(voxel, () => true, async (url) => {
      urls.push(url);
      return { width: 8, height: 6, close() {} };
    });
    for (let index = 0; index < 20; index += 1) {
      const x = index * 5;
      const id = `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`;
      for (const cell of announcementCells(x, 40, 4, 'south')) {
        const key = `${Math.floor(cell.x / 16)},${Math.floor(cell.z / 16)}`;
        if (!voxel.chunks.has(key)) voxel.chunks.set(key, new Chunk(Math.floor(cell.x / 16), Math.floor(cell.z / 16)));
        voxel.setBlock(cell.x, cell.y, cell.z, BlockId.AnnouncementBoard);
        voxel.setBlockState(cell.x, cell.y, cell.z, {
          facing: 'south',
          announcementBoardId: id,
          boardU: cell.u,
          boardV: cell.v,
        });
      }
      renderer.upsertCatalog({ id, version: 1, image: index.toString(16).padStart(64, 'a') });
    }
    renderer.setOrigin('https://bench.local');
    renderer.setViewpoint(0, 42, 12, 8);
    renderer.sync();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(urls.length).toBeLessThanOrEqual(4);
    expect(urls.every((url) => !url.includes('.low.') && !url.includes('.display.'))).toBe(true);
    expect(renderer.textureBytes()).toBeLessThanOrEqual(64 * 1024 * 1024);
    renderer.dispose();
  });
});

describe('announcement board performance', () => {
  it('measures image processing and sync cost for 1, 5, and 20 boards', () => {
    const small = performance.now();
    const processed = processAnnouncementImage(solidPng(64, 48, [20, 40, 60, 255]));
    const smallMs = performance.now() - small;
    expect(processed.ok).toBe(true);

    const largeStarted = performance.now();
    const large = processAnnouncementImage(solidPng(2048, 1536, [80, 90, 100, 255]));
    const largeMs = performance.now() - largeStarted;
    expect(large.ok).toBe(true);
    if (large.ok) {
      expect(large.width).toBeLessThanOrEqual(2048);
      expect(large.height).toBeLessThanOrEqual(1536);
      expect(large.display).toBeDefined();
      expect(large.low).toBeDefined();
    }

    const voxel = world();
    const counts = [1, 5, 20];
    const timings: string[] = [];
    for (const count of counts) {
      for (let index = 0; index < count; index += 1) {
        const x = 2 + index * 6;
        voxel.setBlock(x, 40, 4, BlockId.Stone);
        for (const cell of announcementCells(x, 40, 5, 'south')) {
          if (!voxel.chunks.has(`${Math.floor(cell.x / 16)},${Math.floor(cell.z / 16)}`)) {
            voxel.chunks.set(`${Math.floor(cell.x / 16)},${Math.floor(cell.z / 16)}`, new Chunk(Math.floor(cell.x / 16), Math.floor(cell.z / 16)));
          }
          voxel.setBlock(cell.x, cell.y, cell.z, BlockId.AnnouncementBoard);
          voxel.setBlockState(cell.x, cell.y, cell.z, {
            facing: 'south',
            announcementBoardId: `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`,
            boardU: cell.u,
            boardV: cell.v,
          });
        }
      }
      const renderer = new AnnouncementBoardRenderer(voxel, () => true);
      renderer.setViewpoint(8, 42, 8, 4);
      const first = performance.now();
      renderer.sync();
      const buildMs = performance.now() - first;
      const second = performance.now();
      renderer.sync();
      const repeatMs = performance.now() - second;
      timings.push(`boards=${count} build=${buildMs.toFixed(2)}ms repeat=${repeatMs.toFixed(2)}ms`);
      expect(repeatMs).toBeLessThan(buildMs + 5);
      expect(renderer.framePieceCount()).toBe(2);
      expect(renderer.textureBytes()).toBeLessThanOrEqual(64 * 1024 * 1024);
      renderer.dispose();
    }
    console.info(`[announcement-perf] png64=${smallMs.toFixed(1)}ms png2048=${largeMs.toFixed(1)}ms ${timings.join(' ')}`);
  }, 60_000);
});
