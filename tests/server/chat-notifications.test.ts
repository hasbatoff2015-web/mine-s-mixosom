import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink } from '../../server/WorldInstance';
import type { ServerChatMessage } from '../../shared/protocol';
import { bindNamedOperatorFixture } from './helpers/operatorFixture';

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

function chatLines(sink: MemorySink): ServerChatMessage[] {
  return sink.payloads.filter((payload): payload is ServerChatMessage => (
    typeof payload === 'object' && payload !== null && (payload as { type?: string }).type === 'chat'
  ));
}

describe('chat notifications and player command limits', () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(): Promise<WorldInstance> {
    const dir = await mkdtemp(join(tmpdir(), 'fc-chat-notes-'));
    dirs.push(dir);
    const world = new WorldInstance(testConfig(dir));
    worlds.push(world);
    await world.initialize();
    await world.loadPlugins();
    await world.plugins.enableAll();
    return world;
  }

  function joinPlayer(world: WorldInstance, name: string) {
    const sink = new MemorySink();
    const result = world.join({ sink, name });
    if ('error' in result) throw new Error(result.error);
    bindNamedOperatorFixture(world, result.player);
    return { ...result, sink };
  }

  it('hides admin commands from /help and blocks /pay and /balance for a default player', async () => {
    const world = await boot();
    const ada = joinPlayer(world, 'Ada');
    world.handleChat(ada.player, '/help');
    const help = chatLines(ada.sink).map((line) => line.text).join('\n');
    expect(help).toContain('/spawn');
    expect(help).not.toContain('/gamemode');
    expect(help).not.toContain('/pay');
    expect(help).not.toContain('/balance');
    expect(help).not.toContain('/boss');
    expect(help).not.toContain('/events');
    expect(help).not.toContain('/holograms');
    expect(help).not.toContain('/plugins');
    expect(help).not.toContain('/rtpportal');
    expect(help).not.toContain('/tp ');
    const helpLines = chatLines(ada.sink).filter((line) => line.text.startsWith('/'));
    expect(helpLines.length).toBeGreaterThan(0);
    expect(helpLines.every((line) => line.style === undefined && line.kind === 'command')).toBe(true);
    ada.sink.payloads.length = 0;
    world.handleChat(ada.player, '/pay Bob 1');
    expect(chatLines(ada.sink).some((line) => line.text.includes('Недостаточно прав'))).toBe(true);
    ada.sink.payloads.length = 0;
    world.handleChat(ada.player, '/balance');
    expect(chatLines(ada.sink).some((line) => line.text.includes('Недостаточно прав'))).toBe(true);
  });

  it('does not echo the typed command and pings a friend about a private message', async () => {
    const world = await boot();
    const ada = joinPlayer(world, 'Ada');
    const bob = joinPlayer(world, 'Bob');
    world.handleMenuAction(ada.player, { type: 'menu_action', action: 'friends_request', name: 'Bob' });
    const requestId = world.friends.incomingRequests(bob.player.id)[0]?.requestId;
    world.handleMenuAction(bob.player, { type: 'menu_action', action: 'friends_accept', requestId });
    ada.sink.payloads.length = 0;
    bob.sink.payloads.length = 0;
    world.handleChat(ada.player, '/spawn');
    expect(chatLines(ada.sink).some((line) => line.text === '/spawn')).toBe(false);
    world.handleDirectMessage(ada.player, {
      type: 'direct_message_action',
      action: 'send',
      friendId: bob.player.id,
      text: 'привет',
    });
    expect(chatLines(bob.sink).some((line) => line.text === 'Ada написал вам сообщение в ЛС.' && line.style === 'social')).toBe(true);
    expect(chatLines(bob.sink).some((line) => line.text.includes('привет'))).toBe(false);
  });
});
