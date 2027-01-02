import { RedstoneSystem } from '../src/redstone';
import { ServerGameplay } from '../server/gameplay';
import { EventBus } from '../server/events';
import { it, expect } from 'vitest';
import { BlockId, getBlockByKey, getBlockDefinition } from '../src/blocks';
import { decor, colors, isTrophy } from '../src/blocks/decor';
import { decorBoxes, decorTarget } from '../src/blocks/decorGeometry';
import { VoxelWorld, type VoxelHit } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';
import { Inventory, createItemStack } from '../src/inventory';
import { Vec3 } from '../src/math/vec3';
import { creativeCatalogItems, itemIconDescriptor } from '../src/items';
import { craftOnceByRecipeId, findCraftingRecipeById } from '../src/crafting/craftOnce';
import { craftingNeedCounts, ingredientItemIds } from '../src/crafting/needs';
import { matchCraftingRecipe } from '../src/crafting/matcher';
import {
  placeBlockAt,
  performUseHeld,
  type UseSimulationContext,
  clearTallDecor,
} from '../src/gameplay/useInteraction';
import { parseNetworkBlockState } from '../shared/protocol';
import { resolveBedRest, clearBedBlocks, bedExitPosition } from '../src/world/bed';
import { blockCollisionBoxes } from '../src/world/collision';

const id = (key: string) => getBlockByKey(key)!.id;
function fixture() {
  const world = new VoxelWorld('furniture');
  const chunk = new Chunk(0, 0);
  world.chunks.set('0,0', chunk);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) chunk.set(x, 99, z, BlockId.GrassBlock);
  const inventory = new Inventory();
  const hit: VoxelHit = {
    x: 7,
    y: 99,
    z: 7,
    point: new Vec3(7.5, 100, 7.5),
    block: BlockId.GrassBlock,
    distance: 2,
    normal: new Vec3(0, 1, 0),
  };
  const ctx: UseSimulationContext = {
    world,
    inventory,
    selectedSlot: 0,
    gamemode: 'survival',
    reach: 5,
    hit,
    eyePosition: () => new Vec3(7, 101, 9),
    viewDirection: () => new Vec3(0, 0, -1),
    position: new Vec3(7, 100, 9),
    yaw: 0,
    intersectsBlock: () => false,
    intersectsCollisionBoxes: () => false,
    foodUseTicks: 0,
    bowUseTicks: 0,
    minecarts: { raycast: () => undefined } as unknown as UseSimulationContext['minecarts'],
    redstone: { notifyBlockChanged: () => {} } as unknown as UseSimulationContext['redstone'],
  };
  function use() {
    hit.block = world.getBlock(7, 100, 7);
    hit.y = 100;
    performUseHeld(ctx);
  }
  return { world, inventory, ctx, hit, use };
}

it('crafts every non-award and keeps the creative catalog and icons consistent', () => {
  const catalog = creativeCatalogItems().map((i) => i.id);
  expect(new Set(decor.map((e) => e.id)).size).toBe(decor.length);
  for (const e of decor) {
    if (e.drop) continue;
    const recipe = findCraftingRecipeById(e.key);
    expect(itemIconDescriptor(e.key).kind, e.key).toBe('special_preview');
    expect(catalog.includes(e.key), e.key).toBe(!isTrophy(e.id));
    if (isTrophy(e.id)) {
      expect(recipe).toBeUndefined();
      continue;
    }
    expect(recipe, e.key).toBeDefined();
    const inv = new Inventory();
    for (const [item, count] of craftingNeedCounts(recipe!, new Map())) inv.addItem(item, count);
    expect(craftOnceByRecipeId(inv, e.key).ok, e.key).toBe(true);
    expect(inv.count(e.key)).toBe(recipe!.output.count);
    if (recipe?.type === 'shaped') {
      const grid = recipe.pattern.flatMap((row) =>
        [...row].map((c) => (c === ' ' ? null : ingredientItemIds(recipe.key[c]!)[0]!)),
      );
      const exact = matchCraftingRecipe(grid, recipe.pattern[0]!.length, recipe.pattern.length);
      expect(exact?.output.itemId, e.key).toBe(e.key);
    }
  }
});

it('places all variants, survives support checks, and retains exact orientation/shape', () => {
  const { world, inventory, ctx, hit } = fixture();
  for (const e of decor) {
    if (e.drop) continue;
    const rack = e.id === BlockId.ToolRack;
    if (rack) world.setBlock(7, 100, 6, BlockId.Stone);
    inventory.setSlot(0, createItemStack(e.key));
    const target = rack
      ? { ...hit, x: 7, y: 100, z: 6, block: BlockId.Stone, normal: new Vec3(0, 0, 1) }
      : hit;
    expect(placeBlockAt(ctx, 7, 100, 7, e.id, target), e.key).toEqual({ ok: true });
    expect(inventory.getSlot(0)).toBeNull();
    world.processSupportIntegrity();
    expect(world.getBlock(7, 100, 7), e.key).toBe(e.id);
    if (e.kind === 'bed') {
      expect(resolveBedRest(world, 7, 100, 7)?.z).toBe(6);
      expect(clearBedBlocks(world, 7, 100, 7)).toBe(2);
    } else {
      if (e.seat) expect(resolveBedRest(world, 7, 100, 7)?.seat).toBe(e.id);
      for (const facing of ['east', 'west', 'south', 'north'] as const) {
        const boxes = decorBoxes(e.id, { facing }, world, 7, 100, 7);
        expect(boxes.length, e.key).toBeGreaterThan(0);
        for (const b of boxes)
          if (!(b.minX >= 0 && b.minY >= 0 && b.minZ >= 0 && b.maxX <= 1 && b.maxY <= 1 && b.maxZ <= 1))
            throw Error(e.key);
      }
      if (e.tall) clearTallDecor(world, 7, 100, 7);
      else world.setBlock(7, 100, 7, BlockId.Air);
    }
  }
  expect(id('white_bed')).toBe(69);
  expect(colors).toHaveLength(16);
});

it('joins seats/tables, glass and bars on both axes and merges slabs', () => {
  const { world, inventory, ctx } = fixture();
  for (const key of ['oak_table', 'red_sofa', 'oak_bench', 'glass_pane', 'iron_bars']) {
    const block = id(key);
    world.setBlock(7, 100, 7, block);
    const local = () => decorBoxes(block, undefined, world, 7, 100, 7);
    const isolated = local().length;
    world.setBlock(8, 100, 7, block);
    world.setBlock(6, 100, 7, block);
    if (key.endsWith('pane') || key.endsWith('bars')) {
      world.setBlock(7, 100, 6, block);
      world.setBlock(7, 100, 8, block);
      expect(local().length).toBeGreaterThan(isolated);
      expect(local().some((b) => b.minZ === 0)).toBe(true);
    } else expect(local().length).toBeLessThan(isolated);
    for (const [x, z] of [
      [8, 7],
      [6, 7],
      [7, 6],
      [7, 8],
    ] as const)
      world.setBlock(x, 100, z, BlockId.Air);
  }
  world.setBlock(7, 100, 7, id('brick_vertical_slab'));
  inventory.setSlot(0, createItemStack('brick_vertical_slab'));
  expect(placeBlockAt(ctx, 7, 100, 7, id('brick_vertical_slab')).ok).toBe(true);
  expect(world.getBlock(7, 100, 7)).toBe(BlockId.Bricks);
  world.setBlock(7, 100, 7, id('white_carpet'));
  expect(blockCollisionBoxes(world, 7, 100, 7)[0]?.maxY).toBe(100 + 1 / 16);
});

it('switches real block light and retains attachment and off state across reload', () => {
  for (const key of ['lantern', 'fireplace', 'candle', 'campfire', 'crystal_lamp']) {
    const { world, use } = fixture();
    world.setBlock(7, 100, 7, id(key));
    world.setBlockState(7, 100, 7, { facing: 'east', attachment: 'floor' });
    expect(world.blockLightAt(8, 100, 7), key).toBeGreaterThan(0);
    use();
    expect(world.blockLightAt(8, 100, 7)).toBe(0);
    expect(getBlockDefinition(world.getBlock(7, 100, 7)).drop?.item).toBe(key);
    const copy = reload(world);
    expect(copy.getBlock(7, 100, 7)).toBe(id(key + '_off'));
    expect(copy.getBlockState(7, 100, 7)?.facing).toBe('east');
    use();
    expect(world.getBlock(7, 100, 7)).toBe(id(key));
  }
});
function reload(world: VoxelWorld) {
  const copy = new VoxelWorld('furniture');
  copy.restore(
    JSON.parse(
      JSON.stringify({
        modifications: world.serializeModifications(),
        blockStates: world.serializeBlockStates(),
        timeOfDay: 0,
        chests: Object.fromEntries(world.chests),
        furnaces: {},
      }),
    ),
  );
  return copy;
}

it('persists real stack metadata and releases it once on batch destruction', () => {
  for (const [key, itemId] of [
    ['flower_pot', 'lavender'],
    ['tool_rack', 'iron_sword'],
    ['armor_stand', 'iron_helmet'],
    ['barrel', 'diamond'],
  ] as const) {
    const { world, inventory, use } = fixture();
    world.setBlock(7, 100, 7, id(key));
    const stack = createItemStack(
      itemId,
      1,
      itemId === 'iron_sword' ? { durability: 47, metadata: { enchantment: 'sharpness' } } : {},
    );
    if (key === 'barrel') world.getChest(7, 100, 7).slots[0] = stack;
    else {
      inventory.setSlot(0, stack);
      use();
      expect(inventory.getSlot(0)).toBeNull();
      expect(parseNetworkBlockState(world.getBlockState(7, 100, 7))?.display?.[0]).toContain(itemId);
    }
    expect(world.pruneChunks(512, 512, 1)).toContain('0,0');
    expect(world.getBlock(7, 100, 7)).toBe(id(key));
    expect(world.getChest(7, 100, 7).slots[0]).toEqual(stack);
    const copy = reload(world),
      drops: unknown[] = [];
    copy.onDecorDrop = (s) => drops.push(s);
    expect(copy.getChest(7, 100, 7).slots[0]).toEqual(stack);
    copy.applyBlockBatch([{ x: 7, y: 100, z: 7, block: BlockId.Air }]);
    copy.setBlock(7, 100, 7, BlockId.Air);
    expect(drops).toEqual([stack]);
  }
});

it('stacks three candles, retains the count across switches, and denies forged trophies', () => {
  const { world, inventory, ctx, use } = fixture();
  expect(placeBlockAt({ ...ctx, gamemode: 'creative' }, 7, 100, 7, id('gold_trophy')).ok).toBe(false);
  inventory.addItem('candle', 3);
  placeBlockAt(ctx, 7, 100, 7, id('candle'));
  use();
  use();
  expect(inventory.count('candle')).toBe(0);
  use();
  expect(getBlockDefinition(world.getBlock(7, 100, 7)).drop).toMatchObject({ item: 'candle', count: 3 });
});

it('releases the original contents exactly once across overlapping ServerGameplay explosions', () => {
  for (const block of [BlockId.Barrel, BlockId.ToolRack, BlockId.ArmorStand, id('flower_pot')]) {
    const { world } = fixture();
    world.setBlock(7, 100, 6, BlockId.Stone);
    world.setBlock(7, 100, 7, block);
    world.setBlockState(7, 100, 7, { facing: 'south', half: 'lower' });
    if (block === BlockId.ArmorStand) {
      world.setBlock(7, 101, 7, block);
      world.setBlockState(7, 101, 7, { facing: 'south', half: 'upper' });
    }
    const original = createItemStack(
      block === BlockId.ArmorStand ? 'iron_helmet' : block === id('flower_pot') ? 'poppy' : 'iron_sword',
    );
    world.getChest(7, 100, 7).slots[0] = original;
    const gameplay = new ServerGameplay(world, new EventBus());
    for (let i = 0; i < 2; i++)
      gameplay.explosions.enqueue({ x: 7.5, y: 100.5, z: 7.5, radius: 3, power: 8 });
    for (let i = 0; i < 3; i++) gameplay.tick([], 0.05, { tickPlayers: () => undefined });
    expect(world.getBlock(7, 100, 7)).toBe(BlockId.Air);
    expect(
      gameplay.drops.entities.filter((e) => e.stack.itemId === original.itemId).map((e) => e.stack.count),
    ).toEqual([1]);
    expect(world.chests.has('7,100,7')).toBe(false);
  }
});

it('steps onto carpets, refuses planting on rock, and targets the floating crystal', () => {
  const { world, ctx, inventory } = fixture();
  world.setBlock(7, 100, 7, id('oak_chair'));
  world.setBlock(7, 100, 8, id('red_carpet'));
  const rest = resolveBedRest(world, 7, 100, 7)!;
  expect(bedExitPosition(world, rest)).toEqual([7.5, 100 + 1 / 16 + 0.01, 8.5]);
  world.setBlock(7, 99, 6, BlockId.Stone);
  inventory.addItem('poppy', 1);
  expect(placeBlockAt(ctx, 7, 100, 6, BlockId.Poppy)).toMatchObject({ ok: false, reason: 'no-anchor' });
  expect(decorTarget(id('crystal_lamp'), undefined, world).boxes.some((b) => b.maxY >= 14 / 16)).toBe(true);
});

it('opens and closes a top trapdoor on lever edges while retaining the hinge', () => {
  const { world } = fixture();
  world.setBlock(7, 100, 7, id('oak_trapdoor'));
  world.setBlockState(7, 100, 7, { facing: 'east', slabType: 'top' });
  world.setBlock(6, 100, 7, BlockId.Lever);
  const redstone = new RedstoneSystem(world);
  redstone.notifyBlockChanged(6, 100, 7);
  for (const open of [true, false]) {
    expect(redstone.toggleLever(6, 100, 7)).toBe(open);
    redstone.flushPropagation();
    expect(world.getBlockState(7, 100, 7)).toMatchObject({ facing: 'east', slabType: 'top', open });
  }
  redstone.dispose();
});

it('rejects seating without an exit and finds the top of a low slab under a ceiling', () => {
  const { world } = fixture();
  world.setBlock(7, 100, 7, id('oak_chair'));
  world.setBlock(7, 102, 7, BlockId.Stone);
  for (const [x, z] of [
    [6, 7],
    [8, 7],
    [7, 6],
    [7, 8],
  ] as const) {
    world.setBlock(x, 100, z, BlockId.Stone);
    world.setBlock(x, 101, z, BlockId.Stone);
  }
  expect(resolveBedRest(world, 7, 100, 7)).toBeUndefined();
  world.setBlock(7, 100, 8, BlockId.Air);
  world.setBlock(7, 101, 8, BlockId.Air);
  world.setBlock(7, 99, 8, BlockId.OakSlab);
  world.setBlockState(7, 99, 8, { slabType: 'bottom' });
  expect(bedExitPosition(world, resolveBedRest(world, 7, 100, 7)!)).toEqual([7.5, 99.51, 8.5]);
});
