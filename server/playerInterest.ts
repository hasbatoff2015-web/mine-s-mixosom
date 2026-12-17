import type { ServerPlayer } from './WorldInstance';

const CELL = 64;
const MARGIN = 16;

export function interestRadius(viewRadius: number): number {
  // 48 block bow aim + one column of prefetch even on minimum render distance.
  return Math.max(64, (Math.min(8, viewRadius) + 1) * 16);
}

export function canObserve(viewer: ServerPlayer, subject: ServerPlayer, retained = false): boolean {
  if (viewer === subject) return true;
  if (viewer.dimension !== subject.dimension || subject.gamemode === 'spectator') return false;
  const a = viewer.controller.position;
  const b = subject.controller.position;
  const limit = interestRadius(viewer.viewRadius) + (retained ? MARGIN : 0);
  // Invisible players still drive nearby particles and shooter-specific WH marks.
  return Math.abs(a.x - b.x) <= limit && Math.abs(a.z - b.z) <= limit;
}

// One index per dimension per flush. Always derived from authoritative positions,
// never screen coordinates or the client-supplied chunk centre.
export class InterestGrid<T extends { player: ServerPlayer }> {
  private cells = new Map<string, T[]>();

  constructor(rows: T[]) {
    for (const row of rows) {
      const p = row.player.controller.position;
      const key = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL);
      const bucket = this.cells.get(key);
      if (bucket) bucket.push(row);
      else this.cells.set(key, [row]);
    }
  }

  around(viewer: ServerPlayer, previous: ReadonlySet<string>): T[] {
    const p = viewer.controller.position;
    const r = interestRadius(viewer.viewRadius) + MARGIN;
    const result: T[] = [];
    for (let z = Math.floor((p.z - r) / CELL); z <= Math.floor((p.z + r) / CELL); z++) {
      for (let x = Math.floor((p.x - r) / CELL); x <= Math.floor((p.x + r) / CELL); x++) {
        const bucket = this.cells.get(x + ',' + z);
        if (!bucket) continue;
        for (const row of bucket) {
          // Only the hysteresis band needs a lookup in the previous view.
          if (
            canObserve(viewer, row.player) ||
            (canObserve(viewer, row.player, true) && previous.has(row.player.id))
          )
            result.push(row);
        }
      }
    }
    return result;
  }
}
