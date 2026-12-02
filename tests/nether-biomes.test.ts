import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/blocks';
import { isLiveFire } from '../src/blocks/fireBlocks';
import { findNetherPortalFrame } from '../src/world/netherPortal';
import { NetherGenerator } from '../src/world/NetherGenerator';
import { VoxelWorld } from '../src/world/World';
import { hashCoords } from '../src/world/noise';
import { enchantmentFlowerMature } from '../src/world/enchantmentFlower';
import { stepAshSpeck } from '../src/rendering/NetherAshParticles';
import { netherSkySample, skyLuminance } from '../src/rendering/skyPalette';
import { NETHER_SMOKE_LAYERS, netherSmokeOffset } from '../src/rendering/NetherSmokeLayer';
import { collectPortalAnchors, stepPortalSpeck } from '../src/rendering/NetherPortalParticles';
import { getMobDefinition } from '../src/entities/mobDefinitions';
import { readFileSync } from 'node:fs';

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
          const base = biome === 'hell' ? BlockId.Netherrack : BlockId.CorruptedStone;
          const surfaceChoices = biome === 'hell'
            ? [BlockId.Netherrack, BlockId.EmberNetherrack]
            : [BlockId.CorruptedStone, BlockId.VeinedCorruptedStone];
          const forbidden = biome === 'hell'
            ? [BlockId.CorruptedStone, BlockId.VeinedCorruptedStone, BlockId.NetherBrick]
            : [BlockId.Netherrack, BlockId.EmberNetherrack, BlockId.NetherBrick];
          for (let y = 1; y < height; y += 1) {
            const block = world.getBlock(x, y, z);
            if (block === BlockId.MythrilOre || block === BlockId.Lava || block === BlockId.Glowstone) continue;
            expect(forbidden).not.toContain(block);
            expect(block).toBe(base);
          }
          const surface = world.getBlock(x, height, z);
          if (surface !== BlockId.MythrilOre && surface !== BlockId.Lava && surface !== BlockId.Glowstone) {
            expect(surfaceChoices).toContain(surface);
            expect(forbidden).not.toContain(surface);
          }
          found[biome] = true;
        }
      }
      expect(found.hell).toBe(true);
      expect(found.corrupted).toBe(true);
    }
  });

  it('splits biome surfaces evenly and places one third as much fire', () => {
    const summary: string[] = [];
    for (const seed of ['surface-a', 'surface-b', 'surface-c']) {
      const world = new VoxelWorld(seed, 'nether');
      const generator = world.generator as unknown as NetherGenerator;
      const other = new VoxelWorld(seed, 'nether');
      const anchors = { hell: undefined as { x: number; z: number } | undefined, corrupted: undefined as { x: number; z: number } | undefined };
      for (let x = -400; x <= 400 && (!anchors.hell || !anchors.corrupted); x += 16) {
        for (let z = -400; z <= 400 && (!anchors.hell || !anchors.corrupted); z += 16) {
          const biome = generator.biomeAt(x, z);
          if (generator.obsidianZoneAt(x, z) || generator.goldZoneAt(x, z)) continue;
          anchors[biome] ??= { x, z };
        }
      }
      expect(anchors.hell).toBeDefined();
      expect(anchors.corrupted).toBeDefined();
      let plainHell = 0;
      let ember = 0;
      let plainCorrupted = 0;
      let veined = 0;
      let hellFire = 0;
      let corruptedFire = 0;
      let oldGate = 0;
      let newGate = 0;
      for (const origin of [anchors.hell!, anchors.corrupted!]) {
        for (let x = origin.x; x < origin.x + 48; x += 1) {
          for (let z = origin.z; z < origin.z + 48; z += 1) {
          if (generator.obsidianZoneAt(x, z) || generator.goldZoneAt(x, z)) continue;
          world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
          const height = generator.columnAt(x, z).height;
          const block = world.getBlock(x, height, z);
          const biome = generator.biomeAt(x, z);
          if (block === BlockId.Netherrack) plainHell += 1;
          if (block === BlockId.EmberNetherrack) ember += 1;
          if (block === BlockId.CorruptedStone) plainCorrupted += 1;
          if (block === BlockId.VeinedCorruptedStone) veined += 1;
          if (biome === 'hell' && (block === BlockId.CorruptedStone || block === BlockId.VeinedCorruptedStone)) {
            throw new Error(`corrupted stone in hell at ${x},${z}`);
          }
          if (biome === 'corrupted' && (block === BlockId.Netherrack || block === BlockId.EmberNetherrack)) {
            throw new Error(`netherrack in corrupted biome at ${x},${z}`);
          }
          const gate = hashCoords(generator.numericSeed + 1601, x, 6, z);
          if (gate % 19 === 0) oldGate += 1;
          if (gate % 57 === 0) newGate += 1;
          const above = world.getBlock(x, height + 1, z);
          if (above === BlockId.Fire) {
            hellFire += 1;
            expect(biome).toBe('hell');
            expect(gate % 57).toBe(0);
          }
          if (above === BlockId.CorruptedFire) {
            corruptedFire += 1;
            expect(biome).toBe('corrupted');
            expect(gate % 57).toBe(0);
          }
        }
        }
      }
      expect(plainHell).toBeGreaterThan(40);
      expect(ember).toBeGreaterThan(40);
      expect(plainCorrupted).toBeGreaterThan(40);
      expect(veined).toBeGreaterThan(40);
      expect(plainHell / (plainHell + ember)).toBeGreaterThan(0.35);
      expect(plainHell / (plainHell + ember)).toBeLessThan(0.65);
      expect(plainCorrupted / (plainCorrupted + veined)).toBeGreaterThan(0.35);
      expect(plainCorrupted / (plainCorrupted + veined)).toBeLessThan(0.65);
      expect(newGate / oldGate).toBeGreaterThan(0.28);
      expect(newGate / oldGate).toBeLessThan(0.4);
      expect(hellFire + corruptedFire).toBeGreaterThan(0);
      expect(hellFire + corruptedFire).toBeLessThanOrEqual(newGate);
      const sampleX = 4;
      const sampleZ = 4;
      const sampleY = generator.columnAt(sampleX, sampleZ).height;
      other.getChunk(0, 0);
      expect(other.getBlock(sampleX, sampleY, sampleZ)).toBe(world.getBlock(sampleX, sampleY, sampleZ));
      summary.push(`${seed} hell ${plainHell}/${ember} corrupted ${plainCorrupted}/${veined} fire ${hellFire}+${corruptedFire} gates ${newGate}/${oldGate}`);
    }
    console.info(summary.join('\n'));
    const sky = netherSkySample();
    expect(sky.starOpacity).toBe(0);
    expect(sky.sunHeight).toBeLessThan(0);
    expect(skyLuminance(sky.zenith)).toBeLessThan(skyLuminance(sky.horizon));
    expect(sky.horizon.r).toBeGreaterThan(sky.horizon.g * 4);
    expect(sky.band.g).toBeGreaterThan(sky.horizon.g);
    const span = 256 * 6;
    const layer = NETHER_SMOKE_LAYERS[0]!;
    const parked = netherSmokeOffset(0, 0, 4, layer.driftX, layer.driftZ, span);
    const walked = netherSmokeOffset(30, -12, 4, layer.driftX, layer.driftZ, span);
    expect(walked.x - parked.x).toBeCloseTo(30 / span, 5);
    expect(walked.y - parked.y).toBeCloseTo(12 / span, 5);
    expect(NETHER_SMOKE_LAYERS.map((sheet) => sheet.height)).toEqual([112, 146, 178]);
    const mote = {
      x: 0.2, y: 0, z: 0, vx: 0, vy: 0.2, vz: 0, spin: 0, life: 1, maxLife: 4,
    };
    stepPortalSpeck(mote, 0.05);
    expect(mote.life).toBeCloseTo(0.95);
    expect(mote.y).toBeCloseTo(0.01);
    const empty = new VoxelWorld('portal-motes', 'nether');
    expect(collectPortalAnchors(empty, { x: 0, y: 64, z: 0 })).toEqual([]);
    const skeleton = readFileSync('public/textures/entity/skeleton.png');
    const wither = readFileSync('public/textures/entity/nether_skeleton.png');
    expect(Buffer.compare(skeleton, wither)).not.toBe(0);
    expect(wither.readUInt32BE(16)).toBe(64);
    expect(wither.readUInt32BE(20)).toBe(32);
    const netherMob = getMobDefinition('nether_skeleton');
    expect(netherMob.maxHealth).toBe(20);
    expect(netherMob.attackDamage).toBe(3);
    expect(netherMob.speed).toBe(2.35);
    expect(getMobDefinition('skeleton').attackRange).toBe(14);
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
        let y = generator.columnAt(spot.x, spot.z).height;
        while (y > 1 && world.getBlock(spot.x, y, spot.z) === BlockId.Air) y -= 1;
        if (world.getBlock(spot.x, y, spot.z) === BlockId.GoldBlock) goldBlocks += 1;
        expect(world.getBlock(spot.x, y + 1, spot.z)).not.toBe(BlockId.RedstoneTorch);
      }
      const border = generator.goldBlocks(zone)[0]!;
      const borderChunkX = Math.floor(border.x / 16);
      const borderChunkZ = Math.floor(border.z / 16);
      const westFirst = new VoxelWorld(seed, 'nether');
      westFirst.getChunk(borderChunkX - 1, borderChunkZ);
      westFirst.getChunk(borderChunkX, borderChunkZ);
      const eastFirst = new VoxelWorld(seed, 'nether');
      eastFirst.getChunk(borderChunkX + 1, borderChunkZ);
      eastFirst.getChunk(borderChunkX, borderChunkZ);
      let borderY = generator.columnAt(border.x, border.z).height;
      while (borderY > 1 && world.getBlock(border.x, borderY, border.z) === BlockId.Air) borderY -= 1;
      expect(westFirst.getBlock(border.x, borderY, border.z)).toBe(BlockId.GoldBlock);
      expect(eastFirst.getBlock(border.x, borderY, border.z)).toBe(BlockId.GoldBlock);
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
      let brick = 0;
      let gilded = 0;
      let bareStone = 0;
      let torches = 0;
      for (let dz = 0; dz < 16; dz += 1) {
        for (let dx = 0; dx < 16; dx += 1) {
          const x = zoneChunkX * 16 + dx;
          const z = zoneChunkZ * 16 + dz;
          if (!generator.goldZoneAt(x, z)) continue;
          const height = generator.columnAt(x, z).height;
          const block = world.getBlock(x, height, z);
          if (block === BlockId.NetherBrick) brick += 1;
          if (block === BlockId.GildedNetherBrick) gilded += 1;
          if (block === BlockId.Netherrack || block === BlockId.CorruptedStone) bareStone += 1;
          if (world.getBlock(x, height + 1, z) === BlockId.RedstoneTorch) torches += 1;
          if (block !== BlockId.Air && block !== BlockId.Lava && height > 1) {
            const below = world.getBlock(x, height - 1, z);
            expect(below).not.toBe(BlockId.NetherBrick);
            expect(below).not.toBe(BlockId.GildedNetherBrick);
          }
        }
      }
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
      let zoneSoul = 0;
      let zoneFlowers = 0;
      const chunkNotes: string[] = [];
      for (const found of [obsidianZones.hell, obsidianZones.corrupted]) {
        expect(found).toBeDefined();
        let chunkX = Math.floor(found!.x / 16);
        let chunkZ = Math.floor(found!.z / 16);
        let openColumns = 0;
        for (let ring = 0; ring <= 6 && openColumns < 64; ring += 1) {
          for (let oz = -ring; oz <= ring && openColumns < 64; oz += 1) {
            for (let ox = -ring; ox <= ring && openColumns < 64; ox += 1) {
              if (Math.max(Math.abs(ox), Math.abs(oz)) !== ring) continue;
              const candidateX = Math.floor(found!.x / 16) + ox;
              const candidateZ = Math.floor(found!.z / 16) + oz;
              let open = 0;
              for (let dz = 0; dz < 16; dz += 4) {
                for (let dx = 0; dx < 16; dx += 4) {
                  const x = candidateX * 16 + dx;
                  const z = candidateZ * 16 + dz;
                  if (generator.obsidianZoneAt(x, z) && !generator.goldZoneAt(x, z)) open += 1;
                }
              }
              if (open > openColumns) {
                openColumns = open;
                chunkX = candidateX;
                chunkZ = candidateZ;
              }
            }
          }
        }
        expect(openColumns).toBeGreaterThan(4);
        world.getChunk(chunkX, chunkZ);
        let ordinary = 0;
        let corrupted = 0;
        let sand = 0;
        let flowersHere = 0;
        for (let dz = 0; dz < 16; dz += 1) {
          for (let dx = 0; dx < 16; dx += 1) {
            const x = chunkX * 16 + dx;
            const z = chunkZ * 16 + dz;
            const height = generator.columnAt(x, z).height;
            const block = world.getBlock(x, height, z);
            if (block === BlockId.Obsidian) ordinary += 1;
            if (!generator.obsidianZoneAt(x, z) || generator.goldZoneAt(x, z)) continue;
            if (block === BlockId.CorruptedObsidian) corrupted += 1;
            if (block === BlockId.SoulSand) {
              sand += 1;
              const above = world.getBlock(x, height + 1, z);
              if (above === BlockId.EnchantmentFlower) flowersHere += 1;
              expect(above).not.toBe(BlockId.EnchantmentFlower);
              expect(world.getBlockState(x, height + 1, z)?.plantedAtMs).toBeUndefined();
            }
          }
        }
        expect(ordinary).toBeLessThanOrEqual(1);
        expect(corrupted).toBeGreaterThan(8);
        expect(sand).toBeGreaterThan(8);
        const mix = corrupted + sand;
        expect(corrupted / mix).toBeGreaterThan(0.35);
        expect(corrupted / mix).toBeLessThan(0.65);
        obsidianBlocks += ordinary;
        corruptedObsidianBlocks += corrupted;
        zoneSoul += sand;
        zoneFlowers += flowersHere;
        chunkNotes.push(`chunk ${chunkX},${chunkZ} obsidian=${ordinary} corrupted=${corrupted} soul=${sand}`);
      }
      const other = new VoxelWorld(seed, 'nether');
      const sample = obsidianZones.hell!;
      other.getChunk(Math.floor(sample.x / 16), Math.floor(sample.z / 16));
      const sampleHeight = generator.columnAt(sample.x, sample.z).height;
      expect(other.getBlock(sample.x, sampleHeight, sample.z)).toBe(world.getBlock(sample.x, sampleHeight, sample.z));
      const goldBiomes = { hell: false, corrupted: false };
      for (let x = -960; x <= 960 && (!goldBiomes.hell || !goldBiomes.corrupted); x += 16) {
        for (let z = -960; z <= 960 && (!goldBiomes.hell || !goldBiomes.corrupted); z += 16) {
          const found = generator.goldZoneAt(x, z);
          if (!found) continue;
          const biome = generator.biomeAt(found.x, found.z);
          if (goldBiomes[biome]) continue;
          const gx = Math.floor(found.x / 16);
          const gz = Math.floor(found.z / 16);
          world.getChunk(gx, gz);
          let biomeBrick = 0;
          for (let dz = 0; dz < 16; dz += 1) {
            for (let dx = 0; dx < 16; dx += 1) {
              const columnX = gx * 16 + dx;
              const columnZ = gz * 16 + dz;
              if (!generator.goldZoneAt(columnX, columnZ)) continue;
              const surface = world.getBlock(columnX, generator.columnAt(columnX, columnZ).height, columnZ);
              if (surface === BlockId.NetherBrick || surface === BlockId.GildedNetherBrick) biomeBrick += 1;
            }
          }
          expect(biomeBrick).toBeGreaterThan(10);
          goldBiomes[biome] = true;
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
      expect(goldBlocks).toBeGreaterThanOrEqual(1);
      expect(goldBlocks).toBeLessThanOrEqual(3);
      expect(torches).toBe(0);
      const brickMix = brick + gilded;
      expect(brickMix).toBeGreaterThan(20);
      expect(brick / brickMix).toBeGreaterThan(0.35);
      expect(brick / brickMix).toBeLessThan(0.65);
      expect(bareStone).toBe(0);
      expect(lava).toBeGreaterThan(8);
      expect(Math.max(...componentSizes(placedLava))).toBeLessThanOrEqual(2);
      expect(obsidianBlocks).toBeLessThanOrEqual(2);
      expect(corruptedObsidianBlocks).toBeGreaterThan(16);
      expect(zoneSoul).toBeGreaterThan(16);
      expect(zoneFlowers).toBe(0);
      expect(goldBiomes.hell).toBe(true);
      expect(goldBiomes.corrupted).toBe(true);
      expect(soulPatches).toBeGreaterThan(0);
      expect(flowers).toBe(soul);
      summary.push(`${seed} placedGold=${goldBlocks} netherBrick=${brick} gilded=${gilded} torches=${torches} lava=${lava}/${lavaSpots.length} ${chunkNotes.join(' | ')}`);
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

  it('builds obsidian patches in both biomes and keeps gold lava in short pools', () => {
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
    expect(blocks.length).toBeGreaterThanOrEqual(1);
    expect(blocks.length).toBeLessThanOrEqual(3);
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

  it('keeps special zone surfaces solid where a lava lake would have cut them', () => {
    for (const seed of ['lake-a', 'lake-b', 'lake-neg']) {
      const world = new VoxelWorld(seed, 'nether');
      const again = new VoxelWorld(seed, 'nether');
      const generator = world.generator as unknown as NetherGenerator;
      const zones: Array<{ kind: 'gold' | 'obsidian'; x: number; z: number }> = [];
      const min = seed === 'lake-neg' ? -900 : 0;
      const max = seed === 'lake-neg' ? -200 : 700;
      for (let x = min; x <= max && zones.length < 2; x += 16) {
        for (let z = min; z <= max && zones.length < 2; z += 16) {
          const gold = generator.goldZoneAt(x, z);
          const obsidian = generator.obsidianZoneAt(x, z);
          if (gold && !zones.some((zone) => zone.kind === 'gold')) zones.push({ kind: 'gold', x: gold.x, z: gold.z });
          if (obsidian && !zones.some((zone) => zone.kind === 'obsidian')) zones.push({ kind: 'obsidian', x: obsidian.x, z: obsidian.z });
        }
      }
      expect(zones).toHaveLength(2);
      for (const zone of zones) {
        const chunkX = Math.floor(zone.x / 16);
        const chunkZ = Math.floor(zone.z / 16);
        again.getChunk(chunkX + 1, chunkZ);
        again.getChunk(chunkX, chunkZ);
        world.getChunk(chunkX, chunkZ);
        world.getChunk(chunkX + 1, chunkZ);
        let air = 0;
        let checked = 0;
        for (let dz = 0; dz < 16; dz += 1) {
          for (let dx = 0; dx < 16; dx += 1) {
            const x = chunkX * 16 + dx;
            const z = chunkZ * 16 + dz;
            const inside = zone.kind === 'gold' ? generator.goldZoneAt(x, z) : generator.obsidianZoneAt(x, z);
            if (!inside) continue;
            const y = generator.columnAt(x, z).height;
            const block = world.getBlock(x, y, z);
            checked += 1;
            if (block === BlockId.Air) air += 1;
            expect(again.getBlock(x, y, z)).toBe(block);
            if (y > 2 && block !== BlockId.Air && block !== BlockId.Lava) {
              const below = world.getBlock(x, y - 1, z);
              expect(below).not.toBe(BlockId.Air);
            }
          }
        }
        expect(checked).toBeGreaterThan(20);
        expect(air).toBe(0);
      }
    }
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
