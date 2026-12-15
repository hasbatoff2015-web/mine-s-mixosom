import { describe, expect, it } from 'vitest';
import { BlockId, canHarvestBlock, getBlockDefinition } from '../src/blocks';
import { CRAFTING_RECIPES, SMELTING_RECIPES, findSmeltingRecipe } from '../src/crafting';
import type { Ingredient } from '../src/crafting/types';
import { CHUNK_SIZE, WORLD_HEIGHT, WORLDGEN_VERSION } from '../src/core/constants';
import { WORLD_SCHEMA_VERSION } from '../src/save/types';
import { ItemId, getItemDefinition } from '../src/items';
import { parseWorldSnapshot } from '../src/save/snapshot';
import { Chunk } from '../src/world/Chunk';
import { ORE_RULES, TerrainGenerator, planOreBlocks, stoneCapY } from '../src/world/Generator';
import { VoxelWorld } from '../src/world/World';
import {
  generateChunkGrid,
  measureCaveStructure,
  measureLavaPonds,
  measureOreSpread,
  measureSurfaceIntegrity,
} from '../src/world/worldgenMetrics';

const STRUCTURE_SEEDS = ['alpha', 'bravo', 'cave-network', 'delta'] as const;

function ingredientParts(ingredient: Ingredient): { item: string; count: number } | undefined {
  if (typeof ingredient === 'string') return { item: ingredient, count: 1 };
  if ('item' in ingredient) return { item: ingredient.item, count: ingredient.count ?? 1 };
  return undefined;
}

function recipeItems(id: string): Map<string, number> {
  const recipe = CRAFTING_RECIPES.find((entry) => entry.id === id);
  expect(recipe, id).toBeDefined();
  const cost = new Map<string, number>();
  const add = (item: string, count: number) => cost.set(item, (cost.get(item) ?? 0) + count);
  if (recipe!.type === 'shapeless') {
    for (const ingredient of recipe!.ingredients) {
      const part = ingredientParts(ingredient);
      if (part) add(part.item, part.count);
    }
  } else {
    for (const row of recipe!.pattern) {
      for (const symbol of row) {
        if (symbol === ' ') continue;
        const part = ingredientParts(recipe!.key[symbol]!);
        if (part) add(part.item, part.count);
      }
    }
  }
  return cost;
}

describe('worldgen v4 cave carvers', () => {
  it('is deterministic and independent of neighbor generation order, including negative chunks', () => {
    const coordinates = [[0, 0], [1, 0], [0, 1], [-1, -1], [-2, 0]] as const;
    const forward = new TerrainGenerator('v4-order');
    const reverse = new TerrainGenerator('v4-order');
    const again = new TerrainGenerator('v4-order');
    const first = new Map<string, Uint16Array>();
    const second = new Map<string, Uint16Array>();
    const third = new Map<string, Uint16Array>();
    for (const [x, z] of coordinates) first.set(`${x},${z}`, generate(forward, x, z));
    for (const [x, z] of [...coordinates].reverse()) second.set(`${x},${z}`, generate(reverse, x, z));
    for (const [x, z] of coordinates) third.set(`${x},${z}`, generate(again, x, z));
    for (const [key, blocks] of first) {
      expect([...blocks]).toEqual([...second.get(key)!]);
      expect([...blocks]).toEqual([...third.get(key)!]);
    }
  });

  it('continues carved tunnels across a chunk border', () => {
    const generator = new TerrainGenerator('cave-network');
    const west = generateChunk(generator, -1, 0);
    const east = generateChunk(generator, 0, 0);
    let crossings = 0;
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let y = 4; y < 70; y += 1) {
        const left = west.get(15, y, z);
        const right = east.get(0, y, z);
        if (left !== BlockId.Air || right !== BlockId.Air) continue;
        const worldZ = z;
        if (!generator.isNaturalCaveAir(-1, y, worldZ) || !generator.isNaturalCaveAir(0, y, worldZ)) continue;
        crossings += 1;
      }
    }
    expect(crossings).toBeGreaterThan(4);
  });

  it('matches isNaturalCaveAir to the carved chunk, aside from lava-pond floors', () => {
    const generator = new TerrainGenerator('alpha');
    const chunk = generateChunkObject(generator, -3, 2);
    let checked = 0;
    let mismatches = 0;
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const wx = chunk.x * CHUNK_SIZE + x;
        const wz = chunk.z * CHUNK_SIZE + z;
        const height = chunk.surfaceHeights[z * CHUNK_SIZE + x]!;
        for (let y = 4; y < height; y += 1) {
          checked += 1;
          const natural = generator.isNaturalCaveAir(wx, y, wz);
          const block = chunk.get(x, y, z);
          const pondFloor = chunk.get(x, y - 1, z) === BlockId.Lava;
          if (natural && block !== BlockId.Air) mismatches += 1;
          if (!natural && block === BlockId.Air && !pondFloor) mismatches += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(mismatches).toBe(0);
  });

  it('keeps tunnel networks bounded, with rare wide samples and no floating stone', () => {
    let air = 0;
    let ratio = 0;
    let largest = 0;
    let width = 0;
    let floating = 0;
    let pillars = 0;
    let tunnels = 0;
    let small = 0;
    let medium = 0;
    let large = 0;
    let chamberShare = 0;
    let border = 0;
    for (const seed of STRUCTURE_SEEDS) {
      const generator = new TerrainGenerator(seed);
      const chunks = generateChunkGrid(generator, 2);
      const stats = measureCaveStructure(chunks, generator);
      const integrity = measureSurfaceIntegrity(chunks, generator);
      expect(integrity.surfaceHoles, seed).toBe(0);
      expect(integrity.thinRoofCells, seed).toBe(0);
      expect(stats.floatingComponents, seed).toBe(0);
      expect(stats.meanWidth, seed).toBeGreaterThan(1.6);
      expect(stats.meanWidth, seed).toBeLessThan(6.5);
      expect(stats.undergroundCaveRatio, seed).toBeGreaterThan(0.015);
      expect(stats.undergroundCaveRatio, seed).toBeLessThan(0.12);
      expect(stats.largest, seed).toBeLessThan(25_000);
      air += stats.caveAir;
      ratio += stats.undergroundCaveRatio;
      largest = Math.max(largest, stats.largest);
      width += stats.meanWidth;
      floating += stats.floatingComponents;
      pillars += stats.intentionalPillars;
      tunnels += stats.plannedTunnels;
      small += stats.plannedSmallChambers;
      medium += stats.plannedMediumChambers;
      large += stats.plannedLargeChambers;
      chamberShare += stats.chamberSampleShare;
      border += stats.borderComponents;
    }
    expect(air).toBeGreaterThan(4_000);
    expect(ratio / STRUCTURE_SEEDS.length).toBeGreaterThan(0.02);
    expect(ratio / STRUCTURE_SEEDS.length).toBeLessThan(0.08);
    expect(largest).toBeGreaterThan(800);
    expect(width / STRUCTURE_SEEDS.length).toBeLessThan(5);
    expect(floating).toBe(0);
    expect(tunnels).toBeGreaterThan(small + medium + large);
    expect(small).toBeGreaterThan(medium);
    expect(large).toBeLessThan(medium + 2);
    expect(chamberShare / STRUCTURE_SEEDS.length).toBeLessThan(0.35);
    expect(border).toBeGreaterThan(0);
    expect(pillars).toBeGreaterThanOrEqual(large);
    const wide = new TerrainGenerator('chamber-census');
    const census = wide.caves.census(-480, 8, -480, 480, 64, 480);
    expect(census.tunnels).toBeGreaterThan(census.small);
    expect(census.small).toBeGreaterThan(census.medium);
    expect(census.medium).toBeGreaterThan(census.large);
    expect(census.large).toBeGreaterThan(0);
    expect(census.pillars).toBeGreaterThanOrEqual(census.large);
    expect(census.pillars).toBeLessThanOrEqual(census.large * 2);
    expect(census.noodles).toBeGreaterThan(0);
    expect(census.branches).toBeGreaterThan(0);
  }, 40_000);

  it('keeps bedrock, the stone cap, and at least one enclosed lava pond', () => {
    let ponds = 0;
    for (const seed of STRUCTURE_SEEDS) {
      const generator = new TerrainGenerator(seed);
      const chunks = generateChunkGrid(generator, 1);
      ponds += measureLavaPonds(chunks).count;
      for (const chunk of chunks.values()) {
        for (let z = 0; z < CHUNK_SIZE; z += 1) {
          for (let x = 0; x < CHUNK_SIZE; x += 1) {
            const wx = chunk.x * CHUNK_SIZE + x;
            const wz = chunk.z * CHUNK_SIZE + z;
            const floor = generator.bedrockHeight(wx, wz);
            const cap = stoneCapY(floor);
            for (let y = 0; y <= floor; y += 1) expect(chunk.get(x, y, z)).toBe(BlockId.Bedrock);
            expect(chunk.get(x, cap, z)).not.toBe(BlockId.Air);
            expect(chunk.get(x, cap, z)).not.toBe(BlockId.Lava);
          }
        }
      }
    }
    expect(ponds).toBeGreaterThan(0);
  });
});

describe('worldgen v4 ore placement', () => {
  it('uses an independent stream per ore and only the configured Y band', () => {
    const generator = new TerrainGenerator('ore-streams');
    const iron = ORE_RULES.find((rule) => rule.block === BlockId.IronOre)!;
    const coal = ORE_RULES.find((rule) => rule.block === BlockId.CoalOre)!;
    const ironPlan = planOreBlocks(generator, iron, 4, -3);
    const coalFew = planOreBlocks(generator, { ...coal, veins: 2 }, 4, -3);
    const coalMany = planOreBlocks(generator, { ...coal, veins: 30 }, 4, -3);
    expect(planOreBlocks(generator, iron, 4, -3)).toEqual(ironPlan);
    expect(coalMany.length).toBeGreaterThan(coalFew.length);
    for (const rule of ORE_RULES) {
      const planned = planOreBlocks(generator, rule, -2, 5);
      for (const block of planned) {
        expect(block.y).toBeGreaterThanOrEqual(rule.minY);
        expect(block.y).toBeLessThanOrEqual(rule.maxY);
      }
    }
    const chunks = generateChunkGrid(generator, 2);
    const seen = new Set<string>();
    for (const chunk of chunks.values()) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          for (let y = 0; y < WORLD_HEIGHT; y += 1) {
            const block = chunk.get(x, y, z);
            const rule = ORE_RULES.find((entry) => entry.block === block);
            if (!rule) continue;
            expect(y).toBeGreaterThanOrEqual(rule.minY);
            expect(y).toBeLessThanOrEqual(rule.maxY);
            const key = `${chunk.x},${x},${y},${chunk.z},${z}`;
            expect(seen.has(key)).toBe(false);
            seen.add(key);
          }
        }
      }
    }
    const spread = measureOreSpread(chunks);
    expect(spread.meanY.coal).toBeGreaterThan(spread.meanY.iron);
    expect(spread.meanY.iron).toBeGreaterThan(spread.meanY.gold);
    expect(spread.meanY.gold).toBeGreaterThan(spread.meanY.diamond);
    expect(spread.meanY.diamond).toBeLessThan(11);
    if (spread.totals.titanium > 0) expect(spread.meanY.titanium).toBeLessThan(10);
    expect(spread.largestVein.coal).toBeLessThan(36);
    expect(spread.largestVein.diamond).toBeLessThan(12);
    expect(spread.largestVein.titanium).toBeLessThan(10);
  });

  it('places fewer diamond and titanium blocks than the V3 sample rate', () => {
    let diamond = 0;
    let titanium = 0;
    let diamondChunks = 0;
    let titaniumChunks = 0;
    let chunks = 0;
    let coalOpen = 0;
    let coalTotal = 0;
    let diamondOpen = 0;
    let diamondTotal = 0;
    let titaniumOpen = 0;
    let titaniumTotal = 0;
    for (const seed of STRUCTURE_SEEDS) {
      const spread = measureOreSpread(generateChunkGrid(new TerrainGenerator(seed), 2));
      diamond += spread.totals.diamond;
      titanium += spread.totals.titanium;
      diamondChunks += spread.chunksWithDiamond;
      titaniumChunks += spread.chunksWithTitanium;
      chunks += spread.chunks;
      coalOpen += spread.exposed.coal.open;
      coalTotal += spread.exposed.coal.total;
      diamondOpen += spread.exposed.diamond.open;
      diamondTotal += spread.exposed.diamond.total;
      titaniumOpen += spread.exposed.titanium.open;
      titaniumTotal += spread.exposed.titanium.total;
      expect(spread.totals.coal).toBeGreaterThan(spread.totals.iron * 0.4);
      expect(spread.totals.iron).toBeGreaterThan(spread.totals.diamond);
    }
    // V3 on 500 chunks: diamond 1634 (3.27/chunk), titanium 788 (1.58/chunk),
    // diamond chunks 413/500, titanium chunks 304/500.
    expect(diamond / chunks).toBeLessThan(1.4);
    expect(titanium / chunks).toBeLessThan(0.7);
    expect(diamond).toBeGreaterThan(titanium);
    expect(diamondChunks / chunks).toBeLessThan(0.55);
    expect(titaniumChunks / chunks).toBeLessThan(0.28);
    expect(diamondChunks).toBeGreaterThan(0);
    expect(titaniumChunks).toBeGreaterThan(0);
    expect(diamondTotal).toBeGreaterThan(0);
    expect(diamondOpen / diamondTotal).toBeLessThan(0.45);
    expect(titaniumOpen / Math.max(1, titaniumTotal)).toBeLessThan(0.35);
    expect(coalTotal).toBeGreaterThan(0);
    expect(coalOpen / coalTotal).toBeGreaterThan(0);
    expect(coalOpen / coalTotal).toBeLessThan(0.55);
  }, 40_000);
});

describe('ruby and titanium crafting chain', () => {
  it('counts every ingot from the live recipes', () => {
    const ruby = recipeItems('ruby_ingot');
    expect(ruby.get(ItemId.Diamond)).toBe(1);
    expect(ruby.get(ItemId.GoldIngot)).toBe(3);
    expect(ruby.get(ItemId.IronIngot)).toBe(3);
    const expand = (id: string) => {
      const direct = recipeItems(id);
      return {
        diamond: (direct.get(ItemId.RubyIngot) ?? 0) * 1,
        gold: (direct.get(ItemId.RubyIngot) ?? 0) * 3,
        iron: (direct.get(ItemId.RubyIngot) ?? 0) * 3,
        ruby: direct.get(ItemId.RubyIngot) ?? 0,
        sticks: direct.get(ItemId.Stick) ?? 0,
      };
    };
    expect(expand('ruby_pickaxe')).toEqual({ diamond: 3, gold: 9, iron: 9, ruby: 3, sticks: 2 });
    const armor = ['ruby_helmet', 'ruby_chestplate', 'ruby_leggings', 'ruby_boots']
      .map(expand)
      .reduce((sum, piece) => ({
        diamond: sum.diamond + piece.diamond,
        gold: sum.gold + piece.gold,
        iron: sum.iron + piece.iron,
        ruby: sum.ruby + piece.ruby,
      }), { diamond: 0, gold: 0, iron: 0, ruby: 0 });
    expect(armor).toEqual({ diamond: 24, gold: 72, iron: 72, ruby: 24 });
    const tools = ['ruby_pickaxe', 'ruby_axe', 'ruby_shovel', 'ruby_sword', 'ruby_hoe']
      .map(expand)
      .reduce((sum, piece) => sum + piece.ruby, 0);
    expect(tools).toBe(11);
    const equipment = armor.ruby + tools;
    expect(equipment).toBe(35);
    expect(equipment * 1).toBe(35);
    expect(equipment * 3).toBe(105);

    expect(findSmeltingRecipe('titanium_ore')).toMatchObject({
      output: { item: ItemId.TitaniumIngot, count: 1 },
      cookingTimeTicks: 200,
    });
    expect(SMELTING_RECIPES.filter((recipe) => recipe.output.item === ItemId.TitaniumIngot)).toHaveLength(1);
    const upgrades = CRAFTING_RECIPES.filter((recipe) => recipe.id.startsWith('titanium_'));
    expect(upgrades).toHaveLength(9);
    for (const recipe of upgrades) {
      expect(recipe.type).toBe('shapeless');
      if (recipe.type !== 'shapeless') continue;
      const items = recipe.ingredients.map(ingredientParts);
      expect(items).toContainEqual({ item: ItemId.TitaniumIngot, count: 1 });
      expect(items.some((part) => part?.item.startsWith('ruby_'))).toBe(true);
    }
    const ore = getBlockDefinition(BlockId.TitaniumOre);
    expect(canHarvestBlock(ore, getItemDefinition(ItemId.DiamondPickaxe))).toBe(false);
    expect(canHarvestBlock(ore, getItemDefinition(ItemId.RubyPickaxe))).toBe(true);
    expect(canHarvestBlock(ore, getItemDefinition(ItemId.TitaniumPickaxe))).toBe(true);
  });
});

describe('worldgen v3 save migration onto v4 terrain', () => {
  it('keeps player state, containers, signs, block state, nether edits, and build modifications', () => {
    expect(WORLD_SCHEMA_VERSION).toBe(1);
    expect(WORLDGEN_VERSION).toBe(4);
    const seed = 'migrate-v3-to-v4';
    const generator = new TerrainGenerator(seed);
    const column = generator.columnAt(8, 8);
    const placedIndex = Chunk.index(4, column.height, 7);
    const inventory = {
      hotbar: [{ itemId: ItemId.Diamond, count: 3 }],
      main: [],
      armor: {},
    };
    const parsed = parseWorldSnapshot({
      schemaVersion: WORLD_SCHEMA_VERSION,
      worldgenVersion: 3,
      summary: {
        id: 'migrate-v4',
        name: 'migrate-v4',
        seed,
        mode: 'survival',
        createdAt: 1,
        updatedAt: 2,
        playTimeSeconds: 40,
      },
      timeOfDay: 1400,
      weather: 'clear',
      player: {
        position: [8.5, column.height + 1, 8.5],
        velocity: [0, 0, 0],
        yaw: 15,
        pitch: -8,
        health: 17,
        hunger: 16,
        saturation: 4,
        selectedSlot: 2,
        inventory,
        dimension: 'overworld',
      },
      modifications: { '0,0': { [String(placedIndex)]: BlockId.GoldBlock } },
      chests: { '6,40,6': { slots: [null, { itemId: ItemId.IronIngot, count: 2 }] } },
      furnaces: {
        '7,40,6': { slots: [null, null, null], burnTime: 0, burnTotal: 0, cookTime: 0 },
      },
      signs: { '5,40,6': ['V3', 'keep', '', ''] },
      blockStates: { '7,40,6': { facing: 'north' } },
      droppedItems: [],
      nether: {
        modifications: { '1,1': { '12': BlockId.Netherrack } },
        chests: {},
        furnaces: {},
        droppedItems: [],
        timeOfDay: 18000,
      },
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.worldgenVersion).toBe(3);
    expect(parsed.player.position).toEqual([8.5, column.height + 1, 8.5]);
    expect(parsed.player.health).toBe(17);
    expect(parsed.player.inventory).toEqual(inventory);
    expect(parsed.modifications['0,0']?.[String(placedIndex)]).toBe(BlockId.GoldBlock);
    expect(parsed.chests['6,40,6']).toBeDefined();
    expect(parsed.furnaces['7,40,6']).toBeDefined();
    expect(parsed.signs?.['5,40,6']).toEqual(['V3', 'keep', '', '']);
    expect(parsed.blockStates?.['7,40,6']).toMatchObject({ facing: 'north' });
    expect(parsed.nether?.modifications['1,1']?.['12']).toBe(BlockId.Netherrack);
    expect(parsed.nether?.timeOfDay).toBe(18000);

    const current = parseWorldSnapshot({ ...parsed, worldgenVersion: WORLDGEN_VERSION });
    expect(current.worldgenVersion).toBe(4);
    expect(current.modifications).toEqual(parsed.modifications);
    expect(current.player).toEqual(parsed.player);
    expect(current.nether).toEqual(parsed.nether);

    const world = new VoxelWorld(seed);
    world.restore(current);
    expect(world.getBlock(4, column.height, 7)).toBe(BlockId.GoldBlock);
    expect(world.signText(5, 40, 6)).toEqual(['V3', 'keep', '', '']);
    expect(world.chests.get('6,40,6')?.slots[1]).toMatchObject({ itemId: ItemId.IronIngot, count: 2 });
    expect(world.furnaces.has('7,40,6')).toBe(true);
    expect(world.blockStates.get('7,40,6')).toMatchObject({ facing: 'north' });
    const natural = world.getBlock(8, column.height, 8);
    expect(natural).not.toBe(BlockId.GoldBlock);
    expect(world.generator.isCave(8, column.height, 8, column.height)).toBe(false);
    expect(world.generator.caves).toBeDefined();
  });
});

function generate(generator: TerrainGenerator, x: number, z: number): Uint16Array {
  return generateChunkObject(generator, x, z).blocks.slice();
}

function generateChunk(generator: TerrainGenerator, x: number, z: number): Chunk {
  return generateChunkObject(generator, x, z);
}

function generateChunkObject(generator: TerrainGenerator, x: number, z: number): Chunk {
  const chunk = new Chunk(x, z);
  generator.generate(chunk);
  return chunk;
}
