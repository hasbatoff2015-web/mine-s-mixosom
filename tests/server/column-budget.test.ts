import { expect, it } from 'vitest';
import { ColumnBudget, nearColumns } from '../../server/chunkInterest';

it('prefetches closest columns first without duplicates or gaps', () => {
  for (const radius of [1, 4, 8]) {
    const layout = nearColumns(radius);
    expect(new Set(layout.map((p) => p.dx + ',' + p.dz)).size).toBe((2 * radius + 1) ** 2);
    const distances = layout.map(({ dx, dz }) => dx * dx + dz * dz);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(distances[0]).toBe(0);
  }
});

it('rotates generation slots while still serving cached columns to all viewers', () => {
  const budget = new ColumnBudget();
  const players = Array.from({ length: 12 }, (_, i) => i);
  const served: number[] = [];
  for (let turn = 0; turn < 3; turn++) {
    let calls = 0;
    budget.drain(
      players,
      (id, n) => {
        calls++;
        if (n) served.push(id);
        return n;
      },
      () => 0,
    );
    expect(calls).toBe(12);
    expect(served).toHaveLength(4 * (turn + 1));
  }
  expect(served).toEqual(players);
  let t = 0;
  budget.drain(
    players,
    (id, n) => {
      if (n) served.push(id);
      t += 10;
      return n;
    },
    () => t,
  );
  expect(served).toHaveLength(13);
});
