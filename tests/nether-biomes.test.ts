import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { isLiveFire } from '../src/blocks/fireBlocks';
import { findNetherPortalFrame } from '../src/world/netherPortal';
import { NetherGenerator } from '../src/world/NetherGenerator';
import { VoxelWorld } from '../src/world/World';
import { hashCoords } from '../src/world/noise';
import { enchantmentFlowerMature } from '../src/world/enchantmentFlower';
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

  it('fills each biome column down to bedrock and keeps the other stone out', () => {
    for (const seed of ['column-a', 'column-b', 'column-c']) {
      const world = new VoxelWorld(seed, 'nether');
      const generator = world.generator as unknown as NetherGenerator;
      const found = { hell: false, corrupted: false };
      for (let x = 0; x < 64 && (!found.hell || !found.corrupted); x += 8) {
        for (let z = 0; z < 64 && (!found.hell || !found.corrupted); z += 8) {
          const biome = generator.biomeAt(x, z);
          if (found[biome]) continue;
          if (generator.obsidianZoneAt(x, z) || generator.goldZoneAt(x, z)) continue;
          world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
          const height = generator.columnAt(x, z).height;
          expect(world.getBlock(x, 0, z)).toBe(BlockId.Bedrock);
          const expected = biome === 'hell' ? BlockId.Netherrack : BlockId.CorruptedStone;
          const forbidden = biome === 'hell'
            ? [BlockId.CorruptedStone, BlockId.NetherBrick]
            : [BlockId.Netherrack, BlockId.NetherBrick];
          for (let y = 1; y <= height; y += 1) {
            const block = world.getBlock(x, y, z);
            if (block === BlockId.MythrilOre || block === BlockId.Lava || block === BlockId.Glowstone) continue;
            expect(forbidden).not.toContain(block);
            expect(block).toBe(expected);
          }
          found[biome] = true;
        }
      }
      expect(found.hell).toBe(true);
      expect(found.corrupted).toBe(true);
    }
  });

  it('places obsidian, gold yards, and soul-sand flowers on several seeds', () => {
    const summary: string[] = [];
    for (const seed of ['zone-sample', 'zone-other', 'zone-third']) {
      const generator = new NetherGenerator(seed);
      const obsidianZonesSeen = new Set<string>();
      const goldZonesSeen = new Set<string>();
      let hellObsidian = false;
      let corruptedObsidian = false;
      for (let x = -1200; x <= 1200; x += 16) {
        for (let z = -1200; z <= 1200; z += 16) {
          const obsidian = generator.obsidianZoneAt(x, z);
          if (obsidian) {
            obsidianZonesSeen.add(`${obsidian.cellX},${obsidian.cellZ}`);
            if (generator.biomeAt(x, z) === 'hell') hellObsidian = true;
            if (generator.biomeAt(x, z) === 'corrupted') corruptedObsidian = true;
          }
          const goldZone = generator.goldZoneAt(x, z);
          if (goldZone) goldZonesSeen.add(`${goldZone.cellX},${goldZone.cellZ}`);
        }
      }
      expect(obsidianZonesSeen.size).toBeGreaterThan(4);
      expect(goldZonesSeen.size).toBeGreaterThan(4);
      expect(hellObsidian).toBe(true);
      expect(corruptedObsidian).toBe(true);

      let gold: ReturnType<NetherGenerator['goldZoneAt']>;
      for (let x = -400; x <= 400 && !gold; x += 16) {
        for (let z = -400; z <= 400 && !gold; z += 16) gold = generator.goldZoneAt(x, z);
      }
      expect(gold).toBeDefined();
      const zone = gold!;
      expect(zone.radius).toBeGreaterThanOrEqual(26);
      expect(zone.radius).toBeLessThanOrEqual(34);
      expect(generator.goldBlocks(zone).length).toBeGreaterThanOrEqual(1);
      expect(generator.goldBlocks(zone).length).toBeLessThanOrEqual(3);
      expect(generator.goldTorches(zone).length).toBeGreaterThanOrEqual(5);
      expect(generator.goldTorches(zone).length).toBeLessThanOrEqual(8);

      const world = new VoxelWorld(seed, 'nether');
      const ensure = (x: number, z: number) => world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
      let goldBlocks = 0;
      for (const spot of generator.goldBlocks(zone)) {
        ensure(spot.x, spot.z);
        const height = generator.columnAt(spot.x, spot.z).height;
        if (world.getBlock(spot.x, height, spot.z) === BlockId.GoldBlock) goldBlocks += 1;
      }
      let torches = 0;
      for (const spot of generator.goldTorches(zone)) {
        ensure(spot.x, spot.z);
        const height = generator.columnAt(spot.x, spot.z).height;
        if (world.getBlock(spot.x, height + 1, spot.z) === BlockId.RedstoneTorch) torches += 1;
      }
      const lavaSpots: { x: number; z: number }[] = [];
      for (let dz = -zone.radius; dz <= zone.radius; dz += 1) {
        for (let dx = -zone.radius; dx <= zone.radius; dx += 1) {
          const x = zone.x + dx;
          const z = zone.z + dz;
          if (generator.goldLava(zone, x, z)) lavaSpots.push({ x, z });
        }
      }
      const zoneChunkX = Math.floor(zone.x / 16);
      const zoneChunkZ = Math.floor(zone.z / 16);
      for (let dz = -4; dz <= 4; dz += 1) {
        for (let dx = -4; dx <= 4; dx += 1) world.getChunk(zoneChunkX + dx, zoneChunkZ + dz);
      }
      const placedLava: { x: number; z: number }[] = [];
      for (const spot of lavaSpots) {
        const height = generator.columnAt(spot.x, spot.z).height;
        if (world.getBlock(spot.x, height, spot.z) === BlockId.Lava) placedLava.push(spot);
      }
      const lava = placedLava.length;
      const obsidianZones = { hell: undefined as ReturnType<NetherGenerator['obsidianZoneAt']>, corrupted: undefined as ReturnType<NetherGenerator['obsidianZoneAt']> };
      for (let x = -960; x <= 960 && (!obsidianZones.hell || !obsidianZones.corrupted); x += 16) {
        for (let z = -960; z <= 960 && (!obsidianZones.hell || !obsidianZones.corrupted); z += 16) {
          const found = generator.obsidianZoneAt(x, z);
          if (!found) continue;
          const biome = generator.biomeAt(found.x, found.z);
          obsidianZones[biome] ??= found;
        }
      }
      let obsidianBlocks = 0;
      let corruptedObsidianBlocks = 0;
      for (const found of [obsidianZones.hell, obsidianZones.corrupted]) {
        expect(found).toBeDefined();
        ensure(found!.x, found!.z);
        const height = generator.columnAt(found!.x, found!.z).height;
        for (let dz = 0; dz < 16; dz += 1) {
          for (let dx = 0; dx < 16; dx += 1) {
            const x = Math.floor(found!.x / 16) * 16 + dx;
            const z = Math.floor(found!.z / 16) * 16 + dz;
            if (!generator.obsidianZoneAt(x, z)) continue;
            const block = world.getBlock(x, generator.columnAt(x, z).height, z);
            if (block === BlockId.Obsidian) obsidianBlocks += 1;
            if (block === BlockId.CorruptedObsidian) corruptedObsidianBlocks += 1;
          }
        }
      }
      let soul = 0;
      let flowers = 0;
      let patchSize = 0;
      let soulPatches = 0;
      for (let cellZ = -8; cellZ <= 8; cellZ += 1) {
        for (let cellX = -8; cellX <= 8; cellX += 1) {
          if (hashCoords(generator.numericSeed + 1201, cellX, 4, cellZ) % 4 !== 0) continue;
          const size = hashCoords(generator.numericSeed + 1202, cellX, 5, cellZ) % 2 === 0 ? 3 : 4;
          const startX = cellX * 96 + 40;
          const startZ = cellZ * 96 + 40;
          if (generator.obsidianZoneAt(startX, startZ) || generator.goldZoneAt(startX, startZ)) continue;
          for (let dz = 0; dz < size; dz += 1) {
            for (let dx = 0; dx < size; dx += 1) ensure(startX + dx, startZ + dz);
          }
          let placed = 0;
          let mature = 0;
          for (let dz = 0; dz < size; dz += 1) {
            for (let dx = 0; dx < size; dx += 1) {
              const x = startX + dx;
              const z = startZ + dz;
              const height = generator.columnAt(x, z).height;
              if (world.getBlock(x, height, z) !== BlockId.SoulSand) continue;
              placed += 1;
              if (world.getBlock(x, height + 1, z) === BlockId.EnchantmentFlower
                && enchantmentFlowerMature(world.getBlockState(x, height + 1, z))) mature += 1;
            }
          }
          if (placed === size * size && mature === placed) {
            soulPatches += 1;
            soul += placed;
            flowers += mature;
            patchSize = size;
          }
        }
      }
      expect(goldBlocks).toBe(generator.goldBlocks(zone).length);
      expect(torches).toBeGreaterThanOrEqual(5);
      expect(lava).toBeGreaterThan(8);
      expect(Math.max(...componentSizes(placedLava))).toBeLessThanOrEqual(2);
      expect(obsidianBlocks).toBeGreaterThan(0);
      expect(corruptedObsidianBlocks).toBeGreaterThan(0);
      expect(soulPatches).toBeGreaterThan(0);
      expect(flowers).toBe(soul);
      summary.push(`${seed} area=2400x2400 obsidianZones=${obsidianZonesSeen.size} goldZones=${goldZonesSeen.size} placedGold=${goldBlocks} torches=${torches} lava=${lava}/${lavaSpots.length} obsidianBlocks=${obsidianBlocks} corruptedObsidian=${corruptedObsidianBlocks} soulPatches=${soulPatches} soul=${soul} lastPatch=${patchSize} flowers=${flowers}`);
    }
    console.info(summary.join('\n'));
  });

  it('matches a second world and keeps a saved edit on top of regenerated terrain', () => {
    const first = new VoxelWorld('reload-nether', 'nether');
    const generator = first.generator as unknown as NetherGenerator;
    let zone: ReturnType<NetherGenerator['goldZoneAt']>;
    for (let x = -400; x <= 400 && !zone; x += 16) {
      for (let z = -400; z <= 400 && !zone; z += 16) zone = generator.goldZoneAt(x, z);
    }
    const spot = generator.goldBlocks(zone!)[0]!;
    const height = generator.columnAt(spot.x, spot.z).height;
    first.getChunk(Math.floor(spot.x / 16), Math.floor(spot.z / 16));
    expect(first.getBlock(spot.x, height, spot.z)).toBe(BlockId.GoldBlock);
    const edgeX = spot.x + 1;
    first.getChunk(Math.floor(edgeX / 16), Math.floor(spot.z / 16));
    const edge = first.getBlock(edgeX, generator.columnAt(edgeX, spot.z).height, spot.z);

    const second = new VoxelWorld('reload-nether', 'nether');
    second.restore({
      timeOfDay: first.timeOfDay,
      modifications: first.serializeModifications(),
      chests: {},
      furnaces: {},
    });
    expect(second.getBlock(spot.x, height, spot.z)).toBe(BlockId.GoldBlock);
    expect(second.getBlock(edgeX, generator.columnAt(edgeX, spot.z).height, spot.z)).toBe(edge);

    first.setBlock(spot.x, height + 2, spot.z, BlockId.Cobblestone);
    const edited = new VoxelWorld('reload-nether', 'nether');
    edited.restore({
      timeOfDay: first.timeOfDay,
      modifications: first.serializeModifications(),
      chests: {},
      furnaces: {},
    });
    expect(edited.getBlock(spot.x, height + 2, spot.z)).toBe(BlockId.Cobblestone);
    expect(edited.getBlock(spot.x, height, spot.z)).toBe(BlockId.GoldBlock);
  });

  it('builds obsidian patches in both biomes and gold yards of sparks and torches', () => {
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
