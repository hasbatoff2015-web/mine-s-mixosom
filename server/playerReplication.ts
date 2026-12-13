import { InterestGrid } from './playerInterest';
import { toNetworkAppearance } from '../src/player/appearance/PlayerAppearance';
import { PLAYER_STREAM, poseDelta } from '../shared/playerStream';
import type { PlayerSnapshot, ServerPlayerStateMessage } from '../shared/protocol';
import type { ServerPlayer } from './WorldInstance';

type Header = Omit<ServerPlayerStateMessage, 'players'>;

// Explicit allowlist. New prediction, account and diagnostics fields stay private by default.
export function publicPose(s: PlayerSnapshot): PlayerSnapshot {
  return {
    id: s.id, name: s.name, nameStyle: s.nameStyle,
    x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, vx: s.vx, vy: s.vy, vz: s.vz,
    health: s.health, gamemode: s.gamemode, sneaking: s.sneaking, sprinting: s.sprinting,
    onGround: s.onGround, selectedSlot: s.selectedSlot, invisible: s.invisible, onFire: s.onFire,
    ridingEntityId: s.ridingEntityId, dead: s.dead, dimension: s.dimension,
    meleeKnockback: s.meleeKnockback, movementEpoch: s.movementEpoch,
    presentation: s.presentation, equipment: s.equipment,
  };
}

const subscriptions = new WeakMap<object, { tick: number; visible: Set<string>; age: number; held?: boolean }>();
const history = new WeakMap<ServerPlayer, { slot: number; tick: number; pose: PlayerSnapshot }>();
let nextSlot = 0;

export function replicatePlayers(group: ServerPlayer[], header: Header): void {
  const prefix = JSON.stringify(header).slice(0, -1) + ',"players":[';
  const patch = JSON.stringify({ ...header, type: 'player_patch', version: PLAYER_STREAM }).slice(0, -1);
  const rows = group.map(player => {
    const own = player.snapshot();
    const pose = publicPose(own);
    const entry = { ...pose, appearance: toNetworkAppearance(player.appearance) };
    const previous = history.get(player);
    const slot = previous?.slot ?? ++nextSlot;
    const diff = previous ? poseDelta(slot, previous.pose, entry) : undefined;
    // Only the first eight columns (continuous transform and velocity) may be coalesced.
    const motionOnly = diff !== undefined && Number(diff[1]) < 256;
    const delta = diff ? JSON.stringify(diff) : '';
    history.set(player, { slot, tick: header.tick, pose: entry });
    return { player, own, pose, entry, slot, before: previous?.tick, delta, motionOnly,
      full: '', encoded: '', initial: '' };
  });
  const grid = new InterestGrid(rows);
  for (const self of rows) {
    const sink = self.player.sink;
    if (!sink) continue;
    const last = subscriptions.get(sink);
    const previous = last?.visible ?? new Set<string>();
    const nearby = grid.around(self.player, previous);
    if (sink.stateStream === PLAYER_STREAM && sink.congested && last && nearby.length === previous.size &&
        nearby.every(row => row === self || (row.motionOnly && previous.has(row.own.id)))) {
      // Retain zero pending payloads. The next transmitted frame is self-contained.
      sink.send({ ...header, holdRemotes: true, players: [self.own] });
      last.held = true;
      self.player.commandQueue.clearNotifiedSkips();
      continue;
    }
    const reset = !last || last.held || last.age >= 39;
    if (sink.sendEncoded && sink.stateStream === PLAYER_STREAM) {
      const parts: string[] = [];
      for (const row of nearby) {
        if (row === self) continue;
        if (!reset && row.before === last.tick && previous.has(row.own.id)) parts.push(row.delta);
        else parts.push(row.initial ||= JSON.stringify([row.slot, row.entry]));
      }
      const base = reset ? null : last.tick;
      sink.sendEncoded(patch + ',"base":' + base + ',"local":' + JSON.stringify(self.own)
        + ',"rows":[' + parts.join(',') + ']}');
    } else if (sink.sendEncoded) {
      const parts = nearby.map(row => {
        if (row === self) return JSON.stringify(self.own);
        if (previous.has(row.own.id)) return row.encoded ||= JSON.stringify(row.pose);
        return row.full ||= JSON.stringify(row.entry);
      });
      sink.sendEncoded(prefix + parts.join(',') + ']}');
    } else {
      sink.send({ ...header, players: nearby.map(row => row === self ? self.own : previous.has(row.own.id) ? row.pose : row.entry) });
    }
    subscriptions.set(sink, { tick: header.tick, visible: new Set(nearby.map(row => row.own.id)),
      age: !last ? self.slot % 40 : reset ? 0 : last.age + 1 });
    self.player.commandQueue.clearNotifiedSkips();
  }
}
