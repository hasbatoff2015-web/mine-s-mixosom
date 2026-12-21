import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { createItemStack } from '../../src/inventory';
import { ItemId } from '../../src/items';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import { clanDailyQuestById, clanWeeklyQuestById } from '../../shared/clanQuests';
import { clanQuestItemMatches } from '../../server/services/clanQuestTargets';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-clan-resource-'));
}

function testConfig(dataDir: string) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: true,
    operators: ['Ada'],
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void { this.payloads.push(payload); }
}

describe('clan resource credit', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot() {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    await world.loadPlugins();
    await world.plugins.enableAll();
    return world;
  }

  function join(world: WorldInstance, name: string) {
    const result = world.join({ sink: new MemorySink(), name });
    if ('error' in result) throw new Error(result.error);
    bindNamedOperatorFixture(world, result.player);
    result.player.gamemode = 'survival';
    result.player.inventory.clear();
    result.player.controller.teleport([20.5, 80, 20.5]);
    return result.player;
  }

  function createClan(world: WorldInstance, player: ServerPlayer, name: string): string {
    world.economy.deposit(player.id, 20_000, 'ADMIN_GIVE');
    world.handleClanAction(player, { type: 'clan_action', action: 'set_name', name });
    world.handleClanAction(player, { type: 'clan_action', action: 'select_icon', icon: 'swords' });
    world.handleClanAction(player, { type: 'clan_action', action: 'confirm_create' });
    return world.clan.playerClan(player.id)!.clanId;
  }

  function matchingQuests(world: WorldInstance, playerId: string, clanId: string, itemId: string) {
    const daily = world.clan.progression.dailyView(playerId, clanId, 'swords')
      .filter((quest) => {
        const def = clanDailyQuestById(quest.id);
        return def?.metric === 'resource_items_acquired' && clanQuestItemMatches(def.targetKey, itemId);
      });
    const weekly = world.clan.progression.weeklyView(clanId, 'swords')
      .filter((quest) => {
        const def = clanWeeklyQuestById(quest.id);
        return def?.metric === 'resource_items_acquired' && clanQuestItemMatches(def.targetKey, itemId);
      });
    return [...daily, ...weekly];
  }

  function resourceProgress(world: WorldInstance, playerId: string, clanId: string, itemId: string): number {
    return matchingQuests(world, playerId, clanId, itemId).reduce((sum, quest) => sum + quest.progress, 0);
  }

  function breakStone(world: WorldInstance, player: ServerPlayer, magnetism = false): { x: number; y: number; z: number } {
    player.inventory.setSlot(0, createItemStack(ItemId.StonePickaxe, 1, magnetism ? { metadata: { enchantment: 'magnetism' } } : {}));
    player.selectedSlot = 0;
    const eye = player.controller.eyePosition();
    const x = Math.floor(eye.x);
    const y = Math.floor(eye.y);
    const z = Math.floor(eye.z) - 1;
    world.world.setBlock(x, y, z, BlockId.IronOre);
    player.miningTarget = { x, y, z, blockId: BlockId.IronOre };
    player.miningProgress = 1;
    expect(world.tryBreak(player, x, y, z).ok).toBe(true);
    return { x, y, z };
  }

  function standOnDrop(world: WorldInstance, player: ServerPlayer): void {
    const drop = world.gameplay.drops.entities[0];
    if (!drop) return;
    player.controller.teleport([drop.position.x, drop.position.y, drop.position.z]);
  }

  function tickPickup(world: WorldInstance, player: ServerPlayer): void {
    for (const drop of world.gameplay.drops.entities) drop.pickupDelaySeconds = 0;
    standOnDrop(world, player);
    world.gameplay.collectFor(player);
  }

  function fillInventory(player: ServerPlayer, leave = 0): void {
    player.inventory.setSlot(0, createItemStack(ItemId.StonePickaxe, 1));
    for (let slot = 1; slot < 36; slot += 1) {
      player.inventory.setSlot(slot, createItemStack('oak_planks', 64));
    }
    if (leave > 0) player.inventory.setSlot(35, createItemStack('iron_ore', 64 - leave));
  }

  it('credits mined stone only after a successful pickup', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const clanId = createClan(world, ada, 'Камень');
    breakStone(world, ada, false);
    expect(ada.inventory.count('iron_ore')).toBe(0);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(0);
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(1);
    expect(matchingQuests(world, ada.id, clanId, 'iron_ore').length).toBeGreaterThan(0);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBeGreaterThan(0);
  });

  it('credits magnetism inserts once and leftover only after pickup', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const clanId = createClan(world, ada, 'Магнит');
    breakStone(world, ada, true);
    expect(ada.inventory.count('iron_ore')).toBe(1);
    const afterMagnet = resourceProgress(world, ada.id, clanId, 'iron_ore');
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(1);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(afterMagnet);

    fillInventory(ada, 0);
    breakStone(world, ada, true);
    expect(ada.inventory.count('iron_ore')).toBe(0);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(afterMagnet);
    ada.inventory.setSlot(35, null);
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(1);
    expect(matchingQuests(world, ada.id, clanId, 'iron_ore').length).toBeGreaterThan(0);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(afterMagnet + matchingQuests(world, ada.id, clanId, 'iron_ore').length);
  });

  it('does not credit a full inventory, a cancelled pickup, or an admin give', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const clanId = createClan(world, ada, 'Отказ');
    fillInventory(ada);
    world.gameplay.drops.spawn(createItemStack('iron_ore', 4), ada.controller.position, { pickupDelaySeconds: 0 });
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(0);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(0);

    ada.inventory.clear();
    const stopCancel = world.events.on('itemPickup', (event) => event.cancel());
    world.gameplay.drops.spawn(createItemStack('iron_ore', 2), ada.controller.position, { pickupDelaySeconds: 0 });
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(0);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(0);
    stopCancel();

    world.handleChat(ada, '/give cobblestone 3');
    expect(ada.inventory.count('cobblestone')).toBe(3);
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(0);
  });

  it('credits partial pickups, ignores a repeated event id, and awards the actual picker', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const bob = join(world, 'Bob');
    const clanId = createClan(world, ada, 'Подбор');
    world.clan.invitePlayer(ada.id, bob.id);
    world.clan.acceptInvitation(bob.id, world.clan.invitationsFor(bob.id)[0]!.invitationId);

    fillInventory(ada, 3);
    world.gameplay.drops.spawn(createItemStack('iron_ore', 10), ada.controller.position, { pickupDelaySeconds: 0 });
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(64);
    const afterFirst = resourceProgress(world, ada.id, clanId, 'iron_ore');
    ada.inventory.setSlot(35, createItemStack('iron_ore', 61));
    tickPickup(world, ada);
    expect(ada.inventory.count('iron_ore')).toBe(64);
    const afterSecond = resourceProgress(world, ada.id, clanId, 'iron_ore');
    expect(afterSecond).toBeGreaterThanOrEqual(afterFirst);

    world.clan.noteQuestEvent({
      eventId: 'pickup:repeat:ada:0:3',
      playerId: ada.id,
      metric: 'resource_items_acquired',
      itemId: 'iron_ore',
      amount: 3,
    });
    const afterManual = resourceProgress(world, ada.id, clanId, 'iron_ore');
    world.clan.noteQuestEvent({
      eventId: 'pickup:repeat:ada:0:3',
      playerId: ada.id,
      metric: 'resource_items_acquired',
      itemId: 'iron_ore',
      amount: 3,
    });
    expect(resourceProgress(world, ada.id, clanId, 'iron_ore')).toBe(afterManual);

    ada.controller.teleport([40.5, 80, 40.5]);
    bob.controller.teleport([80.5, 80, 80.5]);
    bob.inventory.clear();
    world.gameplay.drops.clear();
    world.gameplay.drops.spawn(createItemStack('iron_ore', 2), bob.controller.position, { pickupDelaySeconds: 0 });
    const adaDailyBefore = world.clan.progression.dailyView(ada.id, clanId, 'swords')
      .filter((quest) => {
        const def = clanDailyQuestById(quest.id);
        return def?.metric === 'resource_items_acquired' && clanQuestItemMatches(def.targetKey, 'iron_ore');
      })
      .reduce((sum, quest) => sum + quest.progress, 0);
    tickPickup(world, bob);
    expect(bob.inventory.count('iron_ore')).toBe(2);
    expect(matchingQuests(world, bob.id, clanId, 'iron_ore').length).toBeGreaterThan(0);
    expect(resourceProgress(world, bob.id, clanId, 'iron_ore')).toBeGreaterThan(0);
    const adaDailyAfter = world.clan.progression.dailyView(ada.id, clanId, 'swords')
      .filter((quest) => {
        const def = clanDailyQuestById(quest.id);
        return def?.metric === 'resource_items_acquired' && clanQuestItemMatches(def.targetKey, 'iron_ore');
      })
      .reduce((sum, quest) => sum + quest.progress, 0);
    expect(adaDailyAfter).toBe(adaDailyBefore);
  });

  it('does not move pre-join or post-leave active time onto a clan', async () => {
    const world = await boot();
    const ada = join(world, 'Ada');
    const started = Date.now();
    world.clanPlaytime.observe(ada.id, ada.connectionId, {
      now: started, x: 0, y: 80, z: 0, onGround: true, steered: true, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    world.clanPlaytime.observe(ada.id, ada.connectionId, {
      now: started + 2_000, x: 2, y: 80, z: 0, onGround: true, steered: true, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    world.tick();
    const clanId = createClan(world, ada, 'Время');
    world.tick();
    expect(world.clan.progression.playSecondsWeek(ada.id, world.clan.progression.currentWeekKey(), clanId)).toBe(0);

    world.handleClanAction(ada, { type: 'clan_action', action: 'confirm_delete' });
    world.tick();
    expect(world.clan.playerClan(ada.id)).toBeUndefined();
    const afterLeave = world.clan.progression.playSecondsWeek(ada.id, world.clan.progression.currentWeekKey(), clanId);
    world.clanPlaytime.observe(ada.id, ada.connectionId, {
      now: started + 8_000, x: 6, y: 80, z: 0, onGround: true, steered: true, dead: false, connected: true, epoch: 1, miningProgress: 0,
    });
    world.tick();
    expect(world.clan.progression.playSecondsWeek(ada.id, world.clan.progression.currentWeekKey(), clanId)).toBe(afterLeave);
  });
});
