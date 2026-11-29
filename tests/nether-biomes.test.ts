import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { isLiveFire } from '../src/blocks/fireBlocks';
import { findNetherPortalFrame } from '../src/world/netherPortal';
import { NetherGenerator } from '../src/world/NetherGenerator';
import { VoxelWorld } from '../src/world/World';
import { stepAshSpeck } from '../src/rendering/NetherAshParticles';

function componentSizes(cells: ReadonlyArray<{ x: number; z: number }>): number[] {
  const pending = new Set(cells.map((cell) => `${cell.x},${cell.z}`));
  const sizes: number[] = [];
  for (const start of [...pending]) {
    if (!pending.has(start)) continue;
    const [sx, sz] = start.split(',').map(Number) as [number, number];
    const queue: Array<[number, number]> = [[sx, sz]];
    pending.delete(start);
    let size = 0;
    while (queue.length > 0) {
      const next = queue.pop();
      if (!next) break;
      const [x, z] = next;
      size += 1;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const key = `${x + dx},${z + dz}`;
        if (!pending.has(key)) continue;
        pending.delete(key);
        queue.push([x + dx, z + dz]);
      }
    }
    sizes.push(size);
  }
  return sizes;
}

describe('nether biomes', () => {
  it('splits hell and corrupted terrain about evenly without single-block noise', () => {
    const generator = new NetherGenerator('biome-balance');
    let corrupted = 0;
    let samples = 0;
    let flips = 0;
    for (let x = -640; x < 640; x += 16) {
      let previous = generator.biomeAt(x, 0);
      for (let z = -640; z < 640; z += 16) {
        const biome = generator.biomeAt(x, z);
        samples += 1;
        if (biome === 'corrupted') corrupted += 1;
        if (z !== -640 && biome !== previous) flips += 1;
        previous = biome;
      }
    }
    const share = corrupted / samples;
    expect(share).toBeGreaterThan(0.42);
    expect(share).toBeLessThan(0.58);
    expect(flips / samples).toBeLessThan(0.08);
    expect(new NetherGenerator('biome-balance').biomeAt(120, -40)).toBe(generator.biomeAt(120, -40));
  });

  it('keeps mushrooms and fire inside their biome and rejects corrupted obsidian as a portal', () => {
    const world = new VoxelWorld('biome-features', 'nether');
    world.getChunk(0, 0);
    world.getChunk(1, 0);
    const generator = world.generator as unknown as NetherGenerator;
    let wrongMushroom = 0;
    let wrongFire = 0;
    let features = 0;
    for (let x = 0; x < 32; x += 1) {
      for (let z = 0; z < 16; z += 1) {
        const biome = generator.biomeAt(x, z);
        for (let y = 40; y < 120; y += 1) {
          const block = world.getBlock(x, y, z);
          if (block === BlockId.NetherMushroomCap || block === BlockId.NetherMushroomStem) {
            features += 1;
            if (biome !== 'hell') wrongMushroom += 1;
          }
          if (block === BlockId.CorruptedMushroomCap || block === BlockId.CorruptedMushroomStem) {
            features += 1;
            if (biome !== 'corrupted') wrongMushroom += 1;
          }
          if (block === BlockId.Fire) {
            features += 1;
            if (biome !== 'hell') wrongFire += 1;
          }
          if (block === BlockId.CorruptedFire) {
            features += 1;
            if (biome !== 'corrupted') wrongFire += 1;
          }
        }
      }
    }
    expect(wrongMushroom).toBe(0);
    expect(wrongFire).toBe(0);
    expect(features).toBeGreaterThan(0);
    expect(isLiveFire(BlockId.CorruptedFire)).toBe(true);

    const portal = new VoxelWorld('portal-obsidian', 'overworld');
    const base = 220;
    for (let y = base + 1; y <= base + 3; y += 1) {
      portal.setBlock(0, y, 0, BlockId.CorruptedObsidian);
      portal.setBlock(3, y, 0, BlockId.CorruptedObsidian);
    }
    portal.setBlock(1, base, 0, BlockId.CorruptedObsidian);
    portal.setBlock(2, base, 0, BlockId.CorruptedObsidian);
    portal.setBlock(1, base + 4, 0, BlockId.CorruptedObsidian);
    portal.setBlock(2, base + 4, 0, BlockId.CorruptedObsidian);
    expect(findNetherPortalFrame(portal, 1, base + 2, 0)).toBeUndefined();
  });

  it('builds obsidian patches in both biomes and gold yards of brick, sparks, and torches', () => {
    const generator = new NetherGenerator('zone-sample');
    let hellObsidian = false;
    let corruptedObsidian = false;
    let gold: ReturnType<NetherGenerator['goldZoneAt']>;
    for (let x = -2400; x <= 2400 && (!hellObsidian || !corruptedObsidian || !gold); x += 48) {
      for (let z = -2400; z <= 2400 && (!hellObsidian || !corruptedObsidian || !gold); z += 48) {
        if (generator.obsidianZoneAt(x, z)) {
          if (generator.biomeAt(x, z) === 'hell') hellObsidian = true;
          if (generator.biomeAt(x, z) === 'corrupted') corruptedObsidian = true;
        }
        gold ??= generator.goldZoneAt(x, z);
      }
    }
    expect(hellObsidian).toBe(true);
    expect(corruptedObsidian).toBe(true);
    expect(gold).toBeDefined();
    const zone = gold!;
    expect(zone.radius).toBeGreaterThanOrEqual(26);
    expect(zone.radius).toBeLessThanOrEqual(34);
    const blocks = generator.goldBlocks(zone);
    const torches = generator.goldTorches(zone);
    expect(blocks.length).toBeGreaterThanOrEqual(1);
    expect(blocks.length).toBeLessThanOrEqual(3);
    expect(torches.length).toBeGreaterThanOrEqual(5);
    expect(torches.length).toBeLessThanOrEqual(8);
    const lava: { x: number; z: number }[] = [];
    for (let dz = -zone.radius; dz <= zone.radius; dz += 1) {
      for (let dx = -zone.radius; dx <= zone.radius; dx += 1) {
        const x = zone.x + dx;
        const z = zone.z + dz;
        if (generator.goldLava(zone, x, z)) lava.push({ x, z });
      }
    }
    expect(lava.length).toBeGreaterThan(8);
    expect(Math.max(...componentSizes(lava))).toBeLessThanOrEqual(2);
  });

  it('recycles ash without keeping dead specks alive', () => {
    const speck = {
      x: 0, y: 1, z: 0, vx: 0, vy: -1, vz: 0, life: 0.2, maxLife: 1, ember: false,
    };
    stepAshSpeck(speck, 0.05);
    expect(speck.life).toBeCloseTo(0.15);
    expect(speck.y).toBeCloseTo(0.95);
  });
});
