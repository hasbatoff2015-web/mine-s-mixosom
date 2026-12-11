import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementLibrary } from '../../server/announcements/library';
import { processAnnouncementImage } from '../../server/announcements/image';
import { logAnnouncementWorkerFailure, processAnnouncementImageOffThread } from '../../server/announcements/imagePool';
import { AnnouncementUploadGate, handleAnnouncementHttp, preauthorizeAnnouncementPost } from '../../server/announcements/http';
import { VoxelWorld } from '../../src/world/World';

const BOARD = '11111111-1111-4111-8111-111111111111';

function solidPng(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i += 1) {
    png.data[i * 4] = 12;
    png.data[i * 4 + 1] = 80;
    png.data[i * 4 + 2] = 40;
    png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe('announcement publish races', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true, maxRetries: 5 })));
  });

  async function dir(): Promise<string> {
    const next = await mkdtemp(join(tmpdir(), 'fc-announce-race-'));
    dirs.push(next);
    return next;
  }

  it('does not restore a board deleted while its image is still decoding', async () => {
    const root = await dir();
    let release: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      release = resolve;
    });
    let decodeStarted: () => void = () => undefined;
    const decoding = new Promise<void>((resolve) => {
      decodeStarted = resolve;
    });
    const library = new AnnouncementLibrary(root, () => undefined, async (bytes) => {
      decodeStarted();
      await started;
      return processAnnouncementImage(bytes);
    });
    const world = new VoxelWorld('race');
    await library.load(world, world);
    expect(library.add('overworld', { id: BOARD, x: 4, y: 40, z: 4, facing: 'south' })).toBe(true);
    const pending = library.publish('overworld', BOARD, solidPng(8, 6));
    await decoding;
    expect(library.onWorldRemoval('overworld', world, 4, 40, 4)).toEqual([{ id: BOARD, kind: 'break' }]);
    release?.();
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(library.get('overworld', BOARD)).toBeUndefined();
    await library.flush();
  });

  it('keeps the previous image when the board file cannot be saved', async () => {
    const root = await dir();
    const library = new AnnouncementLibrary(root, () => undefined, async (bytes) => processAnnouncementImage(bytes));
    const world = new VoxelWorld('save-fail');
    await library.load(world, world);
    expect(library.add('overworld', { id: BOARD, x: 1, y: 2, z: 3, facing: 'north' })).toBe(true);
    await library.flush();
    const file = join(root, 'announcements', 'boards.json');
    await rm(file);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(file);
    const result = await library.publish('overworld', BOARD, solidPng(8, 6));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(500);
    expect(library.get('overworld', BOARD)?.image ?? null).toBeNull();
    await library.flush();
  });

  it('refuses a second image when the reserved bytes would pass the storage cap', async () => {
    const probeRoot = await dir();
    const probe = new AnnouncementLibrary(probeRoot, () => undefined, async (bytes) => processAnnouncementImage(bytes));
    const world = new VoxelWorld('quota');
    await probe.load(world, world);
    expect(probe.add('overworld', { id: BOARD, x: 1, y: 2, z: 3, facing: 'south' })).toBe(true);
    const first = await probe.publish('overworld', BOARD, solidPng(32, 24));
    expect(first.ok).toBe(true);
    if (!first.ok || !first.board.image) return;
    const stored = await stat(join(probeRoot, 'announcements', 'images', `${first.board.image}.png`));
    const root = await dir();
    const library = new AnnouncementLibrary(root, () => undefined, async (bytes) => processAnnouncementImage(bytes), stored.size);
    await library.load(world, world);
    const other = '22222222-2222-4222-8222-222222222222';
    expect(library.add('overworld', { id: BOARD, x: 1, y: 2, z: 3, facing: 'south' })).toBe(true);
    expect(library.add('overworld', { id: other, x: 8, y: 2, z: 3, facing: 'south' })).toBe(true);
    const accepted = await library.publish('overworld', BOARD, solidPng(32, 24));
    expect(accepted.ok).toBe(true);
    const rejected = await library.publish('overworld', other, solidPng(16, 12));
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.status).toBe(507);
  });

  it('rejects an upload before the body is required when the token is missing', () => {
    const library = new AnnouncementLibrary(tmpdir(), () => undefined, async (bytes) => processAnnouncementImage(bytes));
    const denied = preauthorizeAnnouncementPost(
      `/announcements/${BOARD}/image`,
      {},
      { library, actorForToken: () => undefined, log: () => undefined },
    );
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.result.status).toBe(401);
  });

  it('stops a third upload before the body and turns a publish exception into HTTP 500', async () => {
    const gate = new AnnouncementUploadGate();
    const library = {
      get: () => ({ id: BOARD, version: 1, image: null, x: 2, y: 40, z: 4, facing: 'south' as const }),
      async publish() {
        throw new Error('disk full');
      },
    } as unknown as AnnouncementLibrary;
    const deps = {
      library,
      actorForToken: (token: string) => ({
        id: token,
        name: token,
        dimension: 'overworld' as const,
        operator: true,
        x: 2,
        y: 40,
        z: 4,
      }),
      log: () => undefined,
      gate,
    };
    const first = preauthorizeAnnouncementPost(`/announcements/${BOARD}/image`, { authorization: 'Bearer aaaaaaaa' }, deps);
    const second = preauthorizeAnnouncementPost(`/announcements/${BOARD}/image`, { authorization: 'Bearer bbbbbbbb' }, deps);
    const third = preauthorizeAnnouncementPost(`/announcements/${BOARD}/image`, { authorization: 'Bearer cccccccc' }, deps);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.result.status).toBe(429);
    gate.leave('aaaaaaaa');
    gate.leave('bbbbbbbb');
    const failed = await handleAnnouncementHttp({
      method: 'POST',
      url: `/announcements/${BOARD}/image`,
      headers: { authorization: 'Bearer aaaaaaaa' },
      body: Buffer.from([1, 2, 3, 4]),
    }, deps);
    expect(failed.status).toBe(500);
    expect(failed.headers['Access-Control-Allow-Origin']).toBe('*');
  });
});

describe('announcement worker log', () => {
  it('writes the startup failure on one journal line', () => {
    const lines: string[] = [];
    const error = Object.assign(new Error("Cannot find package 'pngjs' imported from /opt/frontier-cubes/current/dist/server/announcement-image-worker.mjs\n    at hidden"), {
      code: 'ERR_MODULE_NOT_FOUND',
    });
    const spy = vi.spyOn(console, 'error').mockImplementation((line?: unknown) => {
      lines.push(String(line));
    });
    logAnnouncementWorkerFailure('start', error);
    spy.mockRestore();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('announcement worker start');
    expect(lines[0]).toContain('ERR_MODULE_NOT_FOUND');
    expect(lines[0]).toContain('pngjs');
    expect(lines[0]).not.toContain('\n');
  });
});

describe('announcement image worker', () => {
  it('decodes a max-size image off the event loop', async () => {
    const bytes = solidPng(2048, 1536);
    await processAnnouncementImageOffThread(solidPng(8, 6));
    const blocked = await sampleEventLoop(() => {
      const result = processAnnouncementImage(bytes);
      expect(result.ok).toBe(true);
      return Promise.resolve();
    });
    const offThread = await sampleEventLoop(async () => {
      const result = await processAnnouncementImageOffThread(bytes);
      expect(result.ok).toBe(true);
    });
    console.info(
      `[announcement-loop] sync elapsed=${blocked.elapsed.toFixed(0)}ms ticks=${blocked.ticks} `
      + `gap=${blocked.maxGap.toFixed(0)}ms eldMax=${blocked.eldMax.toFixed(1)}ms `
      + `worker elapsed=${offThread.elapsed.toFixed(0)}ms ticks=${offThread.ticks} `
      + `gap=${offThread.maxGap.toFixed(0)}ms eldMax=${offThread.eldMax.toFixed(1)}ms`,
    );
    expect(blocked.ticks).toBeLessThanOrEqual(4);
    expect(blocked.maxGap).toBeGreaterThan(200);
    expect(offThread.ticks).toBeGreaterThan(blocked.ticks + 8);
    expect(offThread.maxGap).toBeLessThan(80);
  }, 60_000);
});

async function sampleEventLoop(run: () => Promise<void>): Promise<{ elapsed: number; ticks: number; maxGap: number; eldMax: number }> {
  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  let ticks = 0;
  let maxGap = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - last - 20);
    last = now;
    ticks += 1;
  }, 20);
  const started = performance.now();
  await run();
  await new Promise((resolve) => setTimeout(resolve, 40));
  const elapsed = performance.now() - started;
  clearInterval(timer);
  histogram.disable();
  return { elapsed, ticks, maxGap, eldMax: histogram.max / 1e6 };
}
