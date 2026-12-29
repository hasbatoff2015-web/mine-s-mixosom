import { describe, expect, it } from 'vitest';
import { PlayerStreamDecoder } from '../shared/playerStream';
import { PoseFrameDecoder, POSE_CODEC } from '../shared/poseFrame';
import { replicatePlayers } from '../server/playerReplication';
import { DEFAULT_PLAYER_APPEARANCE } from '../src/player/appearance/PlayerAppearance';
import { RemotePresenceCache, seedRemotePresence } from '../src/net/remotePresence';
import { parseServerMessage, type RemotePlayerInfo } from '../shared/protocol';
import { AFK_LABEL, CONNECTION_LOST_LABEL } from '../shared/playerLifecycle';
import { RemotePlayerView } from '../src/net/RemotePlayerView';
import { PlayerSkinRegistry } from '../src/rendering/player/PlayerSkin';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import { PlayerSkinGeometryCache } from '../src/rendering/player/PlayerSkinGeometry';
import { PlayerVisual } from '../src/rendering/player/PlayerVisual';
import { VoxelWorld } from '../src/world/World';

function actor(id: string, x: number, stream = true, binary = false) {
  const packets: any[] = [];
  const frames: Uint8Array[] = [];
  const position = { x, y: 80, z: 0 };
  const fields: Record<string, unknown> = {
    id,
    name: id,
    health: 20,
    movementEpoch: 0,
    gamemode: 'survival',
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    sneaking: false,
    sprinting: false,
    selectedSlot: 0,
  };
  return {
    id,
    packets,
    frames,
    fields,
    controller: { position },
    dimension: 'overworld',
    viewRadius: 1,
    appearance: DEFAULT_PLAYER_APPEARANCE,
    gamemode: 'survival',
    snapshot: () => ({ ...fields, ...position }),
    commandQueue: { clearNotifiedSkips() {} },
    sink: {
      stateStream: stream ? 1 : undefined,
      poseCodec: binary ? POSE_CODEC : undefined,
      sendEncoded(s: string) {
        packets.push(JSON.parse(s));
      },
      sendFrame(frame: Uint8Array) {
        frames.push(frame);
      },
      send(message: unknown) {
        packets.push(message);
      },
    },
  };
}

describe('remote presence cache and streams', () => {
  it('keeps presence that arrives before the remote view and ignores a stale tick', () => {
    const cache = new RemotePresenceCache();
    expect(cache.remember('ada', false, true, 4)).toEqual({ afk: false, connectionLost: true, tick: 4 });
    expect(cache.get('ada')).toEqual({ afk: false, connectionLost: true, tick: 4 });
    expect(cache.remember('ada', false, false, 3)).toBeUndefined();
    expect(cache.get('ada')?.connectionLost).toBe(true);
    expect(cache.remember('ada', false, false, 5)).toEqual({ afk: false, connectionLost: false, tick: 5 });
    expect(cache.remember('ada', false, true, 4)).toBeUndefined();
    expect(cache.get('ada')).toEqual({ afk: false, connectionLost: false, tick: 5 });
    cache.delete('ada');
    expect(cache.get('ada')).toBeUndefined();
    cache.remember('ada', true, false, 6);
    cache.clear();
    expect(cache.get('ada')).toBeUndefined();
  });

  it('does not treat a movement snapshot without presence fields as a clear', () => {
    const cache = new RemotePresenceCache();
    cache.remember('ada', false, true, 2);
    expect(cache.rememberSnapshot('ada', { x: 1 } as { afk?: boolean }, 3)?.connectionLost).toBe(true);
    expect(cache.rememberSnapshot('ada', { afk: false, connectionLost: false }, 4)).toEqual({
      afk: false,
      connectionLost: false,
      tick: 4,
    });
  });

  it('strips copied presence from JSON differential patches and keeps full-row booleans', () => {
    const observer = actor('obs', 0, true);
    const remote = actor('ada', 1, true);
    remote.fields.connectionLost = true;
    replicatePlayers([observer, remote] as never, { type: 'player_state', tick: 1, physicsTicks: 1 });
    const decoder = new PlayerStreamDecoder();
    const first = decoder.decode(observer.packets[0]);
    expect(first?.players.find((player) => player.id === 'ada')).toMatchObject({
      connectionLost: true,
      afk: false,
    });

    remote.fields.connectionLost = false;
    remote.controller.position.x = 2;
    replicatePlayers([observer, remote] as never, { type: 'player_state', tick: 2, physicsTicks: 1 });
    const second = decoder.decode(observer.packets[1]);
    const moved = second?.players.find((player) => player.id === 'ada');
    expect(moved?.x).toBe(2);
    expect(moved).not.toHaveProperty('connectionLost');
    expect(moved).not.toHaveProperty('afk');
  });

  it('strips copied presence from binary differential frames', () => {
    const observer = actor('obs', 0, true, true);
    const remote = actor('ada', 1, true, true);
    remote.fields.connectionLost = true;
    replicatePlayers([observer, remote] as never, { type: 'player_state', tick: 1, physicsTicks: 1 });
    const decoder = new PoseFrameDecoder();
    const first = decoder.decode(observer.frames[0]!);
    expect(first?.players.find((player) => player.id === 'ada')?.connectionLost).toBe(true);

    remote.fields.connectionLost = false;
    remote.controller.position.x = 3;
    replicatePlayers([observer, remote] as never, { type: 'player_state', tick: 2, physicsTicks: 1 });
    const second = decoder.decode(observer.frames[1]!);
    const moved = second?.players.find((player) => player.id === 'ada');
    expect(moved?.x).toBe(3);
    expect(moved).not.toHaveProperty('connectionLost');
  });

  it('keeps explicit false presence on a JSON full player_state', () => {
    const observer = actor('obs', 0, false);
    const remote = actor('ada', 1, false);
    replicatePlayers([observer, remote] as never, { type: 'player_state', tick: 1, physicsTicks: 1 });
    const pose = observer.packets[0].players.find((player: { id: string }) => player.id === 'ada');
    expect(pose).toMatchObject({ afk: false, connectionLost: false });
  });

  it('parses an optional presence tick and rejects an older replacement in cache', () => {
    const parsed = parseServerMessage({
      type: 'player_presence',
      playerId: 'ada',
      afk: false,
      connectionLost: false,
      tick: 9,
    });
    expect(parsed).toMatchObject({ type: 'player_presence', tick: 9, connectionLost: false });
  });

  it('applies cached presence after spawn, recreate, and reconnect of the same playerId', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const world = new VoxelWorld('remote-presence-lifecycle');
    const cache = new RemotePresenceCache();
    const info: RemotePlayerInfo = {
      id: 'ada', name: 'Ada', x: 0, y: 70, z: 0, yaw: 0, pitch: 0,
    };

    cache.remember('ada', false, true, 4);
    const first = new RemotePlayerView(info, {
      visual: new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE),
      world,
    });
    const spawned = seedRemotePresence(cache, 'ada', info);
    first.applyPresence(spawned!.afk, spawned!.connectionLost);
    expect(first.nameplate.status).toBe(CONNECTION_LOST_LABEL);

    expect(cache.remember('ada', false, false, 5)).toEqual({
      afk: false,
      connectionLost: false,
      tick: 5,
    });
    first.applyPresence(false, false);
    expect(first.nameplate.status).toBe('');

    first.dispose();
    expect(cache.get('ada')).toEqual({ afk: false, connectionLost: false, tick: 5 });

    const second = new RemotePlayerView(
      { ...info, connectionLost: true },
      {
        visual: new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE),
        world,
      },
    );
    expect(second.nameplate.status).toBe(CONNECTION_LOST_LABEL);
    const restored = seedRemotePresence(cache, 'ada', { ...info, connectionLost: true });
    second.applyPresence(restored!.afk, restored!.connectionLost);
    expect(second.nameplate.status).toBe('');

    expect(cache.remember('ada', false, true, 4)).toBeUndefined();
    expect(cache.get('ada')?.connectionLost).toBe(false);
    second.applyPresence(cache.get('ada')!.afk, cache.get('ada')!.connectionLost);
    expect(second.nameplate.status).toBe('');

    cache.remember('ada', true, false, 6);
    second.applyPresence(true, false);
    expect(second.nameplate.status).toBe(AFK_LABEL);

    cache.delete('ada');
    expect(cache.get('ada')).toBeUndefined();
    second.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });
});
