import { describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/blocks';
import { CombatSystem } from '../../src/combat';
import { Inventory, createItemStack, createPortalChestInventory } from '../../src/inventory';
import { ItemId } from '../../src/items';
import { Vec3 } from '../../src/math/vec3';
import { PlayerController } from '../../src/player';
import { SurvivalSystem } from '../../src/survival';
import { Chunk } from '../../src/world/Chunk';
import { VoxelWorld } from '../../src/world/World';
import { EventBus } from '../../server/events';
import { ServerGameplay, type GameplayPlayer } from '../../server/gameplay';
import { SPAWNER_MAX_DELAY_TICKS } from '../../src/spawners';

function playerNear(x: number, y: number, z: number, gamemode: GameplayPlayer['gamemode'] = 'survival'): GameplayPlayer {
  return {
    id: 'spawner-user', connected: true,
    controller: new PlayerController({ position: [x + 0.5, y, z + 1.5], yaw: 0, pitch: 0 }),
    inventory: new Inventory(), portalChest: createPortalChestInventory(), survival: new SurvivalSystem(), combat: new CombatSystem(),
    gamemode, selectedSlot: 0, cursor: null,
    craftSlots: [null, null, null, null], window: { kind: 'inventory' },
    miningTarget: { x, y, z }, miningProgress: 1,
    bowUseTicks: 0, foodUseTicks: 0, lastUse: false, lastSprint: false,
    vehicleForward: 0, inventoryDirty: false,
  };
}

function platformWorld(): VoxelWorld {
  const world = new VoxelWorld('server-spawner');
  world.chunks.set('0,0', new Chunk(0, 0));
  for (let x = 0; x < 16; x += 1) {
    for (let z = 0; z < 16; z += 1) world.setBlock(x, 40, z, BlockId.Stone);
  }
  return world;
}

describe('Anarchy mob spawner authority', () => {
  it('places a spawner, replicates the block change, and indexes it on the server', () => {
    const world = platformWorld();
    const gameplay = new ServerGameplay(world, new EventBus());
    const player = playerNear(8, 41, 8, 'creative');
    player.inventory.setSlot(0, createItemStack('zombie_spawner', 1));
    vi.spyOn(world, 'raycast').mockReturnValue({
      x: 8, y: 40, z: 8, block: BlockId.Stone, normal: new Vec3(0, 1, 0),
      point: new Vec3(8.5, 41, 8.5), distance: 2,
    });
    expect(gameplay.placeBlock(player, 8, 41, 8)).toEqual({ ok: true });
    expect(world.getBlock(8, 41, 8, false)).toBe(BlockId.ZombieSpawner);
    expect(gameplay.consumeBlockChanges()).toEqual([
      expect.objectContaining({ x: 8, y: 41, z: 8, blockId: BlockId.ZombieSpawner }),
    ]);
    gameplay.spawners.tick([{
      x: player.controller.position.x,
      y: player.controller.position.y,
      z: player.controller.position.z,
    }]);
    expect(gameplay.spawners.size).toBe(1);
  });

  it('lets the server spawn from a placed cage and drops the same item when broken with a pickaxe', () => {
    const world = platformWorld();
    const gameplay = new ServerGameplay(world, new EventBus());
    world.setBlock(8, 41, 8, BlockId.ZombieSpawner);
    const player = playerNear(8, 41, 8);
    player.inventory.setSlot(0, createItemStack(ItemId.WoodenPickaxe));
    for (let i = 0; i < SPAWNER_MAX_DELAY_TICKS + 8; i += 1) {
      gameplay.tick([player], 0.05, { tickPlayers: () => undefined });
    }
    expect(gameplay.mobs.countByKind('zombie')).toBeGreaterThan(0);

    const breaker = playerNear(8, 41, 8);
    breaker.inventory.setSlot(0, createItemStack(ItemId.WoodenPickaxe));
    breaker.miningTarget = { x: 8, y: 41, z: 8 };
    breaker.miningProgress = 1;
    expect(gameplay.breakBlock(breaker, 8, 41, 8)).toEqual({ ok: true });
    expect(world.getBlock(8, 41, 8, false)).toBe(BlockId.Air);
    expect(gameplay.drops.entities.some((drop) => drop.stack.itemId === 'zombie_spawner' && drop.stack.count === 1)).toBe(true);
    gameplay.spawners.tick([{
      x: breaker.controller.position.x,
      y: breaker.controller.position.y,
      z: breaker.controller.position.z,
    }]);
    expect(gameplay.spawners.size).toBe(0);
    const before = gameplay.mobs.countByKind('zombie');
    for (let i = 0; i < 20; i += 1) {
      gameplay.tick([breaker], 0.05, { tickPlayers: () => undefined });
    }
    expect(gameplay.mobs.countByKind('zombie')).toBe(before);
  });
});
