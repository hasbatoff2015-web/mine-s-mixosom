import { it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonFileStore } from '../../server/services/jsonStore';

it('shares only raw bytes for a single simulation step, including missing files and in-step writes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-store-'));
  const store = new JsonFileStore(dir),
    key = 'claims/claims';
  try {
    expect(() =>
      store.duringSimulation(() => {
        expect(store.load(key, [])).toEqual([]);
        store.save(key, [1]);
        store.load<number[]>(key, []).push(2);
        expect(store.load(key, [])).toEqual([1]);
        store.save(key, [3]);
        expect(store.load(key, [])).toEqual([3]);
        throw Error('abort step');
      }),
    ).toThrow('abort step');
    writeFileSync(store.pathFor(key), '[4]');
    expect(store.load(key, [])).toEqual([4]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
