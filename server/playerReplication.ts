import { InterestGrid } from './playerInterest';
import { toNetworkAppearance } from '../src/player/appearance/PlayerAppearance';
const interest = new WeakMap<object, Set<string>>();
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

export function replicatePlayers(group: ServerPlayer[], header: Header): void {
  const prefix = JSON.stringify(header).slice(0, -1) + ',"players":[';
  const rows = group.map(player => {
    const own = player.snapshot();
    const pose = publicPose(own);
    const entry = { ...pose, appearance: toNetworkAppearance(player.appearance) };
    return { player, own, pose, entry, full: JSON.stringify(entry), encoded: JSON.stringify(pose) };
  });
  const grid = new InterestGrid(rows);
  for (const self of rows) {
    const sink = self.player.sink;
    if (!sink) continue;
    const previous = interest.get(sink) ?? new Set<string>();
    const nearby = grid.around(self.player, previous);
    interest.set(sink, new Set(nearby.map(row => row.own.id)));
    if (sink.sendEncoded) {
      const parts = nearby.map(row => row === self ? JSON.stringify(self.own) : previous.has(row.own.id) ? row.encoded : row.full);
      sink.sendEncoded(prefix + parts.join(',') + ']}');
    } else {
      sink.send({ ...header, players: nearby.map(row => row === self ? self.own : previous.has(row.own.id) ? row.pose : row.entry) });
    }
    self.player.commandQueue.clearNotifiedSkips();
  }
}
