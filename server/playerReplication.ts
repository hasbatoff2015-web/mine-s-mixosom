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
    return { player, own, pose, encoded: JSON.stringify(pose) };
  });
  for (const self of rows) {
    const sink = self.player.sink;
    if (!sink) continue;
    if (sink.sendEncoded) {
      const parts = rows.map(row => row === self ? JSON.stringify(self.own) : row.encoded);
      sink.sendEncoded(prefix + parts.join(',') + ']}');
    } else {
      sink.send({ ...header, players: rows.map(row => row === self ? self.own : row.pose) });
    }
    self.player.commandQueue.clearNotifiedSkips();
  }
}
