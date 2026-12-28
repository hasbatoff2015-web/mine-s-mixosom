import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scene, Vector3 } from 'three';
import { randomUuid } from '../src/core/randomUuid';
import { MobManager } from '../src/entities/MobManager';
import { SurvivalSystem } from '../src/survival/SurvivalSystem';
import { VoxelWorld } from '../src/world/World';

describe('UUIDs on a local HTTP origin', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the native method and its receiver when available', () => {
    const native = { randomUUID() { expect(this).toBe(native); return 'native'; } };
    vi.stubGlobal('crypto', native);
    expect(randomUuid()).toBe('native');
  });

  it('sets the UUID v4 version and variant without losing other bits', () => {
    vi.stubGlobal('crypto', { getRandomValues: (buffer: Uint8Array) => buffer.fill(0xff) });
    expect(randomUuid()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('can spawn mobs, reuse a saved ID and record death with getRandomValues alone', () => {
    const manager = new MobManager(new Scene(), new VoxelWorld('http'), { automaticSpawning: false });
    const getRandomValues = vi.fn(globalThis.crypto.getRandomValues.bind(globalThis.crypto));
    vi.stubGlobal('crypto', { getRandomValues });
    const pos = new Vector3(1, 45, 1);
    const id = manager.spawn('cow', pos, { force: true })!.economyInstanceId;
    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(manager.spawn('cow', pos, { force: true, economyInstanceId: id })!.economyInstanceId).toBe(id);
    const survival = new SurvivalSystem();
    survival.damage(99, 'void', { ignoreInvulnerability: true, bypassArmor: true });
    expect(survival.deathEventId).toBeDefined();
    expect(survival.deathEventId).not.toBe(id);
    expect(getRandomValues).toHaveBeenCalledTimes(2);
    manager.dispose();
  });
});
