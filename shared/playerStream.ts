import type { PlayerSnapshot, ServerPlayerStateMessage } from './protocol';

// Opt-in subformat of the ordered v5 stream. Never change column order in place.
export const PLAYER_STREAM = 1;
export const poseColumns = [
  'x',
  'y',
  'z',
  'yaw',
  'pitch',
  'vx',
  'vy',
  'vz',
  'health',
  'gamemode',
  'sneaking',
  'sprinting',
  'onGround',
  'selectedSlot',
  'invisible',
  'onFire',
  'ridingEntityId',
  'dead',
  'dimension',
  'meleeKnockback',
  'movementEpoch',
  'presentation',
  'equipment',
  'nameStyle',
  'name',
  'appearance',
] as const;

/** Differential rows do not carry AFK / Connection Lost. Copied baselines must not replay them. */
export function withoutReplicatedPresence(pose: PlayerSnapshot): PlayerSnapshot {
  if (!('afk' in pose) && !('connectionLost' in pose)) return pose;
  const next = { ...pose };
  delete (next as { afk?: boolean }).afk;
  delete (next as { connectionLost?: boolean }).connectionLost;
  return next;
}

export function poseDelta(slot: number, prev: PlayerSnapshot, pose: PlayerSnapshot): unknown[] {
  const values: unknown[] = [slot, 0];
  let mask = 0;
  for (let i = 0; i < poseColumns.length; i++) {
    const field = poseColumns[i]!;
    const a = prev[field],
      b = pose[field];
    if (a === b || (typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))) continue;
    mask |= 1 << i;
    values.push(b ?? null);
  }
  values[1] = mask;
  return values;
}

// Each frame lists the entire current membership. Only values are differential.
// One decoder per socket. Do not mutate objects still owned by interpolation.
export class PlayerStreamDecoder {
  private tick = -1;
  private baseline = new Map<number, PlayerSnapshot>();

  decode(raw: any): ServerPlayerStateMessage | undefined {
    if (
      raw?.type !== 'player_patch' ||
      raw.version !== PLAYER_STREAM ||
      !Number.isSafeInteger(raw.tick) ||
      raw.tick <= this.tick ||
      !Array.isArray(raw.rows) ||
      raw.rows.length > 1000 ||
      typeof raw.local?.id !== 'string' ||
      (raw.base !== null && raw.base !== this.tick)
    )
      return;
    const next = new Map<number, PlayerSnapshot>();
    const players: PlayerSnapshot[] = [raw.local];
    for (const row of raw.rows) {
      if (!Array.isArray(row) || !Number.isSafeInteger(row[0]) || next.has(row[0])) return;
      const [slot, change] = row;
      let pose: PlayerSnapshot;
      if (typeof change === 'object') {
        if (typeof change?.id !== 'string' || row.length !== 2) return;
        pose = change;
      } else {
        const previous = this.baseline.get(slot);
        if (
          !previous ||
          raw.base === null ||
          !Number.isInteger(change) ||
          change < 0 ||
          change >= 2 ** poseColumns.length
        )
          return;
        pose = change ? withoutReplicatedPresence({ ...previous }) : withoutReplicatedPresence(previous);
        let index = 2;
        for (let mask = change; mask; mask &= mask - 1) {
          const key = poseColumns[31 - Math.clz32(mask & -mask)]!;
          const value = row[index++];
          if (value === null) delete (pose as any)[key];
          else (pose as any)[key] = value;
        }
        if (index !== row.length) return;
      }
      if (pose.id === raw.local.id || !Number.isFinite(pose.x + pose.y + pose.z)) return;
      next.set(slot, pose);
      players.push(pose);
    }
    this.baseline = next;
    this.tick = raw.tick;
    return {
      type: 'player_state',
      players,
      tick: raw.tick,
      physicsTicks: raw.physicsTicks,
      tickClock: raw.tickClock,
    };
  }
}
