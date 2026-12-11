import { existsSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { pathToFileURL, fileURLToPath } from 'node:url';
import type { ImageProcessFailure, ImageProcessSuccess } from './image';

const MAX_QUEUED = 2;
const JOB_TIMEOUT_MS = 30_000;

type ImageResult = ImageProcessSuccess | ImageProcessFailure;

interface WorkerSuccess {
  readonly id: number;
  readonly ok: true;
  readonly hash: string;
  readonly width: number;
  readonly height: number;
  readonly full: Uint8Array;
  readonly display?: Uint8Array;
  readonly low?: Uint8Array;
}

interface WorkerFailure {
  readonly id: number;
  readonly ok: false;
  readonly status: number;
  readonly message: string;
}

/**
 * One worker, one decode at a time, at most one job waiting.
 * The simulation thread only posts a buffer and continues.
 */
class AnnouncementImagePool {
  private worker: Worker | undefined;
  private workerReady: Promise<Worker> | undefined;
  private readonly jobs = new Map<number, {
    resolve: (result: ImageResult) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private nextId = 1;
  private queued = 0;

  get waiting(): number {
    return this.queued;
  }

  async process(bytes: Buffer): Promise<ImageResult> {
    if (this.queued >= MAX_QUEUED) {
      return { ok: false, status: 429, message: 'Слишком много загрузок. Подождите.' };
    }
    this.queued += 1;
    const id = this.nextId;
    this.nextId += 1;
    try {
      const worker = await this.ensureWorker();
      return await new Promise<ImageResult>((resolve) => {
        const timer = setTimeout(() => {
          this.jobs.delete(id);
          resolve({ ok: false, status: 504, message: 'Обработка изображения заняла слишком много времени.' });
        }, JOB_TIMEOUT_MS);
        this.jobs.set(id, { resolve, timer });
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        worker.postMessage({ id, bytes: copy }, [copy.buffer]);
      });
    } catch {
      return { ok: false, status: 500, message: 'Не удалось обработать изображение.' };
    } finally {
      this.queued -= 1;
    }
  }

  private ensureWorker(): Promise<Worker> {
    if (this.worker) return Promise.resolve(this.worker);
    if (!this.workerReady) {
      this.workerReady = this.spawn().then((worker) => {
        this.worker = worker;
        return worker;
      }, (error: unknown) => {
        this.workerReady = undefined;
        throw error;
      });
    }
    return this.workerReady;
  }

  private async spawn(): Promise<Worker> {
    const href = await workerModuleUrl();
    const worker = new Worker(href);
    worker.unref();
    worker.on('message', (message: WorkerSuccess | WorkerFailure) => {
      const pending = this.jobs.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.jobs.delete(message.id);
      if (!message.ok) {
        pending.resolve({ ok: false, status: message.status, message: message.message });
        return;
      }
      pending.resolve({
        ok: true,
        hash: message.hash,
        width: message.width,
        height: message.height,
        full: Buffer.from(message.full),
        ...(message.display ? { display: Buffer.from(message.display) } : {}),
        ...(message.low ? { low: Buffer.from(message.low) } : {}),
      });
    });
    worker.on('error', () => {
      this.failAll(500, 'Не удалось обработать изображение.');
      this.worker = undefined;
      this.workerReady = undefined;
    });
    worker.on('exit', (code) => {
      if (code !== 0) this.failAll(500, 'Не удалось обработать изображение.');
      this.worker = undefined;
      this.workerReady = undefined;
    });
    return worker;
  }

  private failAll(status: number, message: string): void {
    for (const [id, pending] of this.jobs) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, status, message });
      this.jobs.delete(id);
    }
  }
}

export const announcementImagePool = new AnnouncementImagePool();

export function processAnnouncementImageOffThread(bytes: Buffer): Promise<ImageResult> {
  return announcementImagePool.process(bytes);
}

async function workerModuleUrl(): Promise<URL> {
  const current = new URL(import.meta.url);
  if (current.pathname.endsWith('/index.mjs')) {
    return new URL('./announcement-image-worker.mjs', current);
  }
  const source = new URL('./imageWorker.ts', current);
  if (source.pathname.endsWith('.mjs') || source.pathname.endsWith('.js')) return source;
  const compiled = fileURLToPath(new URL('../../node_modules/.cache/fc-announcement-image-worker.mjs', current));
  const sourcePath = fileURLToPath(source);
  const sourceTime = statSync(sourcePath).mtimeMs;
  const compiledTime = existsSync(compiled) ? statSync(compiled).mtimeMs : 0;
  if (compiledTime < sourceTime) {
    const esbuild = await import('esbuild') as typeof import('esbuild');
    await mkdir(join(compiled, '..'), { recursive: true });
    await esbuild.build({
      entryPoints: [sourcePath],
      outfile: compiled,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      logLevel: 'silent',
    });
  }
  return pathToFileURL(compiled);
}
