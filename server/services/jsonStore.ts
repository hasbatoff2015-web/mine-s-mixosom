import { TransactionHistory } from './transactionHistory';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Small JSON files next to the world save. Same atomic temp+rename pattern as
 * WorldPersistence, but synchronous so command handlers can persist immediately.
 */
export class JsonFileStore {
  /** Incremented on every load(), including missing-file fallbacks. Tests use this. */
  readCount = 0;

  constructor(readonly directory: string) {}

  private tickReads?: Map<string, string | null>;

  /** No async boundary. Writes invalidate immediately and each reader owns its parsed copy. */
  duringSimulation(run: () => void): void {
    if (this.tickReads) return run();
    this.tickReads = new Map();
    try { run(); } finally { this.tickReads = undefined; }
  }

  pathFor(name: string): string {
    const safe = name.replace(/[^a-zA-Z0-9._/-]/g, '_').replace(/^\//, '');
    return join(this.directory, safe.endsWith('.json') ? safe : `${safe}.json`);
  }

  load<T>(name: string, fallback: T): T {
    this.readCount += 1;
    const path = this.pathFor(name);
    const cache = name === 'claims/claims' || name === 'rtpportal/portals' ? this.tickReads : undefined;
    const cached = cache?.get(path);
    if (cached === null) return fallback;
    try {
      const raw = cached ?? readFileSync(path, 'utf8');
      if (cached === undefined) cache?.set(path, raw);
      return JSON.parse(raw) as T;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        cache?.set(path, null);
        return fallback;
      }
      throw error;
    }
  }

  save(name: string, value: unknown): void {
    const path = this.pathFor(name);
    mkdirSync(dirname(path), { recursive: true });
    const temp = `${path}.tmp`;
    const json = value instanceof TransactionHistory ? value.encode() : JSON.stringify(value, null, 2);
    writeFileSync(temp, `${json}\n`, 'utf8');
    renameSync(temp, path);
    this.tickReads?.delete(path);
  }
}
