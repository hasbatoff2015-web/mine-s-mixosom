import { it, expect } from 'vitest';
import { entityInterest } from '../../server/entityInterest';
import { sceneEncoder, decodeScene } from '../../shared/sceneFrame';
import type { EntitySnapshot } from '../../shared/protocol';

it('keeps global boss priority, original order, cap and exact 3D boundary after indexing', () => {
  const rows: EntitySnapshot[] = Array.from({ length: 550 }, (_, i) => ({
    id: String(i),
    kind: 'item',
    x: (i % 130) - 65,
    y: (i % 19) - 9,
    z: (i % 127) - 63,
  }));
  rows.push({ id: 'boss', kind: 'mob', mobKind: 'mega_zombie', x: 450, y: 71, z: -900 });
  const boss = rows.at(-1)!;
  rows.unshift({ id: 'arrow', kind: 'arrow', x: -48, y: 0, z: 0 });
  for (const cap of [96, 900]) {
    const select = entityInterest(rows, 48, cap);
    for (let x = -110; x <= 110; x += 5) {
      const expected = rows
        .filter((e) => e === boss || (e.x - x) ** 2 + e.y ** 2 + e.z ** 2 <= 48 ** 2)
        .slice(0, cap);
      if (!expected.includes(boss)) {
        expected.pop();
        expected.unshift(boss);
      }
      expect(select({ x, y: 0, z: 0 })).toEqual(expected);
    }
  }
});
it('serializes a public row once without sharing private marks or losing zeroes and optional fields', () => {
  const rows: EntitySnapshot[] = [
    {
      id: 'p',
      kind: 'mob',
      x: 0.12345678912345678,
      y: -0.5,
      z: 1,
      ownerId: 'owner',
      health: 0,
      angry: false,
      state: 'idle',
      anchorZ: -1,
      variant: 'кот',
    },
    { id: 'a', kind: 'arrow', x: 0, y: 1, z: 0, impactVy: 0, impactVz: -0.25 },
  ];
  const encode = sceneEncoder(49);
  for (const targetIds of [['q'], [], ['r']]) {
    const raw = JSON.parse(encode(targetIds, rows));
    expect(decodeScene(raw)).toEqual({
      marks: { type: 'wh_marks', targetIds },
      snapshot: { type: 'entity_snapshot', tick: 49, entities: rows },
    });
    raw[3][0].pop();
    expect(decodeScene(raw)).toBeUndefined();
  }
});
