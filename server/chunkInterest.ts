/** Radius is bounded to 1..8 by the protocol and server configuration. */
type Offset = { readonly dx: number; readonly dz: number };
const layouts = new Map<number, readonly Offset[]>();

export function nearColumns(radius: number): readonly Offset[] {
  const cached = layouts.get(radius);
  if (cached) return cached;
  const offsets: Offset[] = [];
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) offsets.push({ dx, dz });
  }
  offsets.sort((a, b) => a.dx ** 2 + a.dz ** 2 - b.dx ** 2 - b.dz ** 2);
  layouts.set(radius, offsets);
  return offsets;
}

/** Limit synchronous generation during streaming, never the number of subscribed players. */
export class ColumnBudget {
  private cursor = 0;

  drain<T>(
    players: readonly T[],
    sync: (player: T, maxNew: number) => number,
    clock = () => performance.now(),
  ): void {
    if (!players.length) return;
    let remaining = 8;
    const start = this.cursor % players.length;
    const until = clock() + 6;
    for (let i = 0; i < players.length; i++) {
      const index = (start + i) % players.length;
      const allowance = remaining && (i === 0 || clock() < until) ? Math.min(2, remaining) : 0;
      const generated = sync(players[index]!, allowance);
      if (generated) {
        remaining -= generated;
        this.cursor = index + 1;
      }
    }
  }
}
