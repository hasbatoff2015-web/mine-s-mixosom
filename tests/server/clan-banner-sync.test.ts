import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink } from '../../server/WorldInstance';
import { clanWeeklyQuestById } from '../../shared/clanQuests';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fc-clan-banner-'));
}

function testConfig(dataDir: string) {
  return {
    ...loadServerConfig({
      HOST: '127.0.0.1',
      PORT: '0',
      WORLD: 'anarchy',
      WORLD_SEED: ANARCHY_WORLD_SEED,
      MAX_PLAYERS: '8',
      CHUNK_VIEW_RADIUS: '1',
      TICK_RATE: '20',
      PERSIST_INTERVAL_MS: '60000',
    }, process.cwd()),
    dataDir,
    port: 0,
    chunkViewRadius: 1,
    persistIntervalMs: 60_000,
    pluginDir: join(dataDir, 'no-plugins'),
    loadExamplePlugin: false,
    loadBuiltinPlugins: true,
    operators: ['Op'],
  };
}

class MemorySink implements ConnectedSink {
  readonly payloads: unknown[] = [];
  send(payload: unknown): void {
    this.payloads.push(payload);
  }
}

function lastBanners(sink: MemorySink): Array<{ clanId: string; designId: string }> {
  for (let index = sink.payloads.length - 1; index >= 0; index -= 1) {
    const payload = sink.payloads[index] as { type?: string; banners?: Array<{ clanId: string; designId: string }> };
    if (payload.type === 'clan_banners') return payload.banners ?? [];
  }
  return [];
}

describe('clan banner sync', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('broadcasts banner changes to already connected players and skips unrelated clan actions', async () => {
    const dir = await tempDir();
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    await world.loadPlugins();
    await world.plugins.enableAll();

    const join = (name: string) => {
      const sink = new MemorySink();
      const result = world.join({ sink, name });
      if ('error' in result) throw new Error(result.error);
      bindNamedOperatorFixture(world, result.player);
      return { ...result, sink };
    };

    const ada = join('Ada');
    const bob = join('Bob');
    world.economy.deposit(ada.player.id, 20_000, 'ADMIN_GIVE');
    world.handleClanAction(ada.player, { type: 'clan_action', action: 'set_name', name: 'Flags' });
    world.handleClanAction(ada.player, { type: 'clan_action', action: 'select_icon', icon: 'swords' });
    world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_create' });
    const clanId = world.clan.playerClan(ada.player.id)!.clanId;
    world.clan.invitePlayer(ada.player.id, bob.player.id);
    world.clan.acceptInvitation(bob.player.id, world.clan.invitationsFor(bob.player.id)[0]!.invitationId);

    for (const quest of world.clan.progression.weeklyView(clanId, 'swords')) {
      const def = clanWeeklyQuestById(quest.id)!;
      if (def.metric === 'active_play_seconds') world.clan.notePlaySeconds(ada.player.id, quest.target);
      else if (def.metric === 'mob_kills') {
        for (let i = 0; i < quest.target; i += 1) {
          world.clan.noteQuestEvent({ eventId: `banner-mob:${quest.id}:${i}`, playerId: ada.player.id, metric: 'mob_kills', mobKind: 'zombie' });
        }
      } else if (def.metric === 'blocks_placed') {
        for (let i = 0; i < quest.target; i += 1) {
          world.clan.noteQuestEvent({ eventId: `banner-place:${quest.id}:${i}`, playerId: ada.player.id, metric: 'blocks_placed', blockId: BlockId.Dirt });
        }
      } else if (def.metric === 'resource_items_acquired') {
        world.clan.noteQuestEvent({ eventId: `banner-res:${quest.id}`, playerId: ada.player.id, metric: 'resource_items_acquired', itemId: 'oak_log', amount: quest.target });
        world.clan.noteQuestEvent({ eventId: `banner-res2:${quest.id}`, playerId: ada.player.id, metric: 'resource_items_acquired', itemId: 'cobblestone', amount: quest.target });
        world.clan.noteQuestEvent({ eventId: `banner-res3:${quest.id}`, playerId: ada.player.id, metric: 'resource_items_acquired', itemId: 'coal', amount: quest.target });
      } else if (def.metric === 'pvp_kills' || def.metric === 'pvp_distinct_victims') {
        for (let i = 0; i < quest.target; i += 1) {
          world.clan.noteQuestEvent({ eventId: `banner-pvp:${quest.id}:${i}`, playerId: ada.player.id, metric: def.metric, victimId: `v${i}` });
        }
      } else if (def.metric === 'completed_player_trades') {
        for (let i = 0; i < quest.target; i += 1) {
          world.clan.noteQuestEvent({ eventId: `banner-trade:${quest.id}:${i}`, playerId: ada.player.id, metric: 'completed_player_trades', amount: 1 });
        }
      } else if (def.metric === 'completed_auction_transactions' || def.metric === 'successful_auction_sales' || def.metric === 'successful_auction_purchases' || def.metric === 'auction_currency_volume') {
        world.clan.noteQuestEvent({ eventId: `banner-ah:${quest.id}`, playerId: ada.player.id, metric: def.metric, amount: quest.target });
      } else {
        for (let i = 0; i < Math.max(quest.target, 8); i += 1) {
          world.clan.noteExplore(ada.player.id, {
            chunkKey: `overworld:${i}:3`,
            biome: ['plains', 'forest', 'desert', 'snowy_plains'][i % 4]!,
            dimension: 'overworld',
            distance: 8,
            teleported: false,
          });
        }
      }
    }
    expect(world.clan.progression.progressOf(clanId, 'swords').level).toBeGreaterThanOrEqual(2);

    world.world.setBlock(8, 64, 8, BlockId.Dirt);
    ada.player.controller.teleport([8.5, 65, 8.5]);
    world.handleClanAction(ada.player, { type: 'clan_action', action: 'set_base' });
    world.handleClanAction(ada.player, { type: 'clan_action', action: 'confirm_set_base' });

    bob.sink.payloads.length = 0;
    world.handleClanAction(ada.player, { type: 'clan_action', action: 'refresh' });
    expect(bob.sink.payloads.some((payload) => (payload as { type?: string }).type === 'clan_banners')).toBe(false);

    bob.sink.payloads.length = 0;
    world.handleClanAction(ada.player, {
      type: 'clan_action',
      action: 'select_banner',
      bannerDesignId: 'BANNER-01',
      clientRequestId: '11111111-1111-4111-8111-111111111111',
    });
    expect(lastBanners(bob.sink).some((banner) => banner.clanId === clanId && banner.designId === 'BANNER-01')).toBe(true);

    const carl = join('Carl');
    expect(lastBanners(carl.sink).some((banner) => banner.clanId === clanId && banner.designId === 'BANNER-01')).toBe(true);
  });
});
