import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { SIMULATION_REVISION } from '../../shared/compatibility';
import { PROTOCOL_VERSION } from '../../shared/config';
import type { ServerMessage, ServerTradeMessage } from '../../shared/protocol';
import { AnarchyServer } from '../../server/AnarchyServer';
import { loadServerConfig } from '../../server/config';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { createItemStack } from '../../src/inventory';

it('trades partial stacks over two sockets, restores cancellation and disconnect, settles once', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'trade-clients-'));
  const server = new AnarchyServer({
    ...loadServerConfig({ HOST: '127.0.0.1', WORLD: 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED }, process.cwd()),
    port: 0, dataDir, chunkViewRadius: 1, loadExamplePlugin: false, loadBuiltinPlugins: true,
  });
  const sockets: WebSocket[] = [];
  async function connect(name: string) {
    const socket = new WebSocket(server.wsUrl());
    sockets.push(socket);
    const messages: ServerMessage[] = [];
    const send = (payload: unknown) => socket.send(JSON.stringify(payload));
    socket.on('message', data => {
      const message = JSON.parse(String(data));
      if (['trade', 'menu', 'welcome'].includes(message.type)) messages.push(message);
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    const wait = async (match: (message: ServerMessage) => boolean) => {
      await vi.waitFor(() => expect(messages.some(match)).toBe(true), { interval: 15, timeout: 5000 });
      return messages.splice(0, messages.findIndex(match) + 1).pop()!;
    };
    send({ type: 'join', protocol: PROTOCOL_VERSION, simulationRevision: SIMULATION_REVISION, name });
    await wait(m => m.type === 'welcome');
    const player = [...server.world.players.values()].find(p => p.name === name)!;
    const trade = (match: (state: ServerTradeMessage) => boolean) =>
      wait(m => m.type === 'trade' && match(m)) as Promise<ServerTradeMessage>;
    return { player, socket, send, wait, trade };
  }
  try {
    await server.start();
    const a = await connect('Ada');
    const b = await connect('Bob');
    const inv = a.player.inventory;
    const other = b.player.inventory;
    inv.clear();
    other.clear();
    inv.setSlot(0, createItemStack('bread', 11));
    other.setSlot(9, createItemStack('iron_ingot', 4));
    let tradeId: string;
    const begin = async () => {
      a.send({ type: 'menu_action', action: 'open', screen: 'trade' });
      a.send({ type: 'menu_action', action: 'trade_request', name: 'Bob' });
      b.send({ type: 'menu_action', action: 'open', screen: 'trade' });
      const menu = await b.wait(m => m.type === 'menu' && !!m.tradeIncoming?.length);
      if (menu.type !== 'menu') throw new Error('Missing request');
      b.send({ type: 'menu_action', action: 'trade_accept', requestId: menu.tradeIncoming![0]!.requestId });
      const view = await a.trade(m => m.screen === 'session' && m.tradeId !== tradeId);
      tradeId = view.tradeId!;
      await b.trade(m => m.tradeId === tradeId);
      return view.balance!;
    };
    const action = (client: typeof a, action: string, args = {}) =>
      client.send({ type: 'trade_action', tradeId, action, ...args });
    const click = (client: typeof a, cell: { slot: number } | { tradeSlot: number }, button = 'left') =>
      action(client, 'click_slot', { ...cell, button });
    const closed = () => Promise.all([a.trade(m => m.screen === 'closed'), b.trade(m => m.screen === 'closed')]);
    const balance = await begin();
    click(a, { slot: 0 }, 'right');
    click(a, { tradeSlot: 2 }, 'right');
    const partial = await a.trade(m => !!m.selfSlots?.[2]);
    expect(partial.heldStack).toMatchObject({ count: 5 });
    expect(partial.selfSlots![2]).toMatchObject({ count: 1 });
    expect((await b.trade(m => !!m.partnerSlots?.[2])).heldStack).toBeNull();
    action(a, 'ready');
    await a.trade(m => !!m.message && !m.selfReady);
    action(b, 'cancel');
    await closed();
    expect(inv.getSlot(0)?.count).toBe(11);

    expect(await begin()).toBe(balance);
    click(a, { slot: 0 });
    click(a, { tradeSlot: 1 }, 'right');
    click(a, { tradeSlot: 1 }, 'right');
    click(a, { slot: 0 });
    click(b, { slot: 9 }, 'right');
    click(b, { tradeSlot: 0 });
    action(a, 'set_money', { money: '15' });
    action(b, 'set_money', { money: '4' });
    await a.trade(m => m.money === 15 && m.partnerMoney === 4 && !!m.partnerSlots?.[0]);
    const ready = async () => {
      action(a, 'ready');
      action(b, 'ready');
      await a.trade(m => !!m.bothReady);
      action(a, 'accept');
      await a.trade(m => !!m.selfAccepted);
    };
    await ready();
    click(a, { tradeSlot: 1 }, 'right');
    await a.trade(m => !!m.heldStack && !m.selfReady && !m.partnerReady && !m.selfAccepted);
    click(a, { slot: 0 });
    await a.trade(m => !m.heldStack && !m.bothReady);
    await ready();
    action(b, 'accept');
    await closed();
    action(b, 'accept');
    expect(inv.getSlot(0)?.count).toBe(10);
    expect(other.getSlot(9)?.count).toBe(2);
    expect(inv.slots.filter(Boolean)).toHaveLength(2);
    expect(other.slots.filter(Boolean)).toHaveLength(2);
    expect(inv.slots).toContainEqual(createItemStack('iron_ingot', 2));
    expect(other.slots).toContainEqual(createItemStack('bread', 1));
    expect(await begin()).toBe(balance - 11);
    click(a, { slot: 0 });
    click(a, { tradeSlot: 0 }, 'right');
    await b.trade(m => !!m.partnerSlots?.[0]);
    a.socket.close();
    await b.trade(m => m.screen === 'closed');
    expect(inv.slots.filter(Boolean)).toHaveLength(2);
    expect(inv.slots).toContainEqual(createItemStack('bread', 10));
  } finally {
    for (const socket of sockets) socket.terminate();
    await server.stop();
    await rm(dataDir, { recursive: true, force: true });
  }
}, 45000);
