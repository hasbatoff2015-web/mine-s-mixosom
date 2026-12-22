import type { EntitySnapshot } from './protocol';

// Self-contained JSON envelope. The viewer-specific marks are never cached.
const optional = [
  'yaw',
  'pitch',
  'vx',
  'vy',
  'vz',
  'impactVx',
  'impactVy',
  'impactVz',
  'itemId',
  'count',
  'mobKind',
  'health',
  'maxHealth',
  'onFire',
  'hurt',
  'invisible',
  'variant',
  'primed',
  'fuse',
  'passengerId',
  'state',
  'blockId',
  'ownerId',
  'sitting',
  'angry',
  'anchorX',
  'anchorY',
  'anchorZ',
  'bossStrike',
  'bossStrikeAge',
] as const;
const known = new Set(['id', 'kind', 'x', 'y', 'z', ...optional]);
export function sceneEncoder(tick: number) {
  const cache = new Map<EntitySnapshot, string>();
  function row(e: EntitySnapshot) {
    const existing = cache.get(e);
    if (existing) return existing;
    const tuple: unknown[] = [e.id, e.kind, e.x, e.y, e.z, 0];
    let mask = 0;
    for (let i = 0; i < optional.length; i++) {
      const v = e[optional[i]!];
      if (v === undefined) continue;
      mask |= 1 << i;
      tuple.push(v);
    }
    tuple[5] = mask;
    const value = JSON.stringify(Object.keys(e).every((k) => known.has(k)) ? tuple : e);
    cache.set(e, value);
    return value;
  }
  return (marks: readonly string[], entities: readonly EntitySnapshot[]) =>
    '["scene1",' + tick + ',' + JSON.stringify(marks) + ',[' + entities.map(row).join(',') + ']]';
}
export function decodeScene(data: unknown) {
  if (
    !Array.isArray(data) ||
    data.length !== 4 ||
    data[0] !== 'scene1' ||
    !Array.isArray(data[3]) ||
    data[3].length > 96
  )
    return;
  const entities: EntitySnapshot[] = [];
  for (const raw of data[3]) {
    let e = raw;
    if (Array.isArray(raw)) {
      let bits = raw[5],
        at = 6;
      if (!Number.isInteger(bits) || bits < 0 || bits >= 2 ** optional.length) return;
      e = { id: raw[0], kind: raw[1], x: raw[2], y: raw[3], z: raw[4] };
      for (; bits; bits &= bits - 1) e[optional[31 - Math.clz32(bits & -bits)]!] = raw[at++];
      if (at !== raw.length) return;
    }
    if (typeof e?.id !== 'string' || typeof e.kind !== 'string' || ![e.x, e.y, e.z].every(Number.isFinite))
      return;
    entities.push(e);
  }
  return {
    marks: { type: 'wh_marks', targetIds: data[2] },
    snapshot: { type: 'entity_snapshot', tick: data[1], entities },
  };
}
