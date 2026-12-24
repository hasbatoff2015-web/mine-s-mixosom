// Optional binary framing for the ordered v5 stream. The local checkpoint is
// independent of every remote baseline. A frame is applied atomically.
import type { PlayerSnapshot, ServerPlayerStateMessage } from './protocol';
import { poseColumns, withoutReplicatedPresence } from './playerStream';

export const POSE_CODEC = 1;
const MAGIC = 0x4d435001; // MCP, revision 1
const FULL = 1 << 8,
  SWING = 1 << 9,
  HURT = 1 << 10,
  EXTRA = 1 << 11;
const MAX_ROWS = 1000;
const utf8 = new TextEncoder();
const strings = new TextDecoder('utf-8', { fatal: true });
const inputKeys = [
  'tick',
  'seq',
  'forward',
  'right',
  'jump',
  'sneak',
  'descend',
  'flySprint',
  'y',
  'vy',
  'flying',
  'onGround',
];
const stepKeys = [
  'serverTick',
  'commandSeq',
  'x',
  'y',
  'z',
  'vx',
  'vy',
  'vz',
  'onGround',
  'flying',
  'sneaking',
  'sprinting',
  'meleeKnockback',
];

// These tuples only replace an exact shape. Optional extensions keep their
// names, so omitted, null and false values remain distinguishable.
const ownerKeys =
  'id name x y z yaw pitch vx vy vz health gamemode sneaking sprinting onGround selectedSlot presentation equipment invisible onFire hunger armor dead dimension inputSeq ackCommandSeq flying meleeKnockback meleeKnockbackSeq movementEpoch appliedTicks appliedSteps session netTiming'.split(
    ' ',
  );
const sessionKeys =
  'tokenFp connectionId joinCount resumeCount activeSockets lastInputConn inputGapMs inputPackets commandQueue pendingMelee commandQueueOverload commandQueueCompacted lastInputSeq appliedCommandSeq'.split(
    ' ',
  );
const clockKeys =
  'physicsTps snapGen snapSent droppedTicks elapsedMs accumulatorMs physicsTicksThisLoop latenessMs callbackMs eldMean eldP95 eldP99 eldMax tickWallMs entities blockChanges chunkSends chunkGens inputGapMs inputPackets'.split(
    ' ',
  );
const visualKeys =
  'mining heldItemId offhandItemId bowCharge foodUseProgress swordBlocking bedRest swingSeq armor hurtSeq emote emoteSeq'.split(
    ' ',
  );

function packObject(row: object | undefined, keys: string[]) {
  if (!row) return row;
  const record = row as Record<string, unknown>;
  const values: unknown[] = [];
  for (const key of keys) {
    const value = record[key];
    if (value === undefined) return row;
    values.push(value);
  }
  let fields = 0;
  for (const k in record) if (record[k] !== undefined) fields++;
  return fields === keys.length ? values : row;
}
function unpackObject(row: any, keys: string[]) {
  if (!Array.isArray(row)) return row;
  if (row.length !== keys.length) throw Error('tuple width');
  const expanded: Record<string, unknown> = {};
  for (let i = 0; i < keys.length; i++) expanded[keys[i]!] = row[i];
  return expanded;
}
function packInputs(rows: PlayerSnapshot['appliedTicks']) {
  return rows?.map((r) => {
    if (Object.keys(r).length !== inputKeys.length || !inputKeys.every((k) => Object.hasOwn(r, k))) return r;
    const flags =
      +r.jump + 2 * +r.sneak + 4 * +r.descend + 8 * +r.flySprint + 16 * +r.flying + 32 * +r.onGround;
    return [r.tick, r.seq, r.forward, r.right, r.y, r.vy, flags];
  });
}
function unpackInputs(rows: any[]) {
  return rows.map((r) => {
    if (!Array.isArray(r)) return r;
    const [tick, seq, forward, right, y, vy, f] = r;
    if (r.length !== 7 || !Number.isInteger(f) || f < 0 || f > 63) throw Error('input flags');
    return {
      tick,
      seq,
      forward,
      right,
      y,
      vy,
      jump: !!(f & 1),
      sneak: !!(f & 2),
      descend: !!(f & 4),
      flySprint: !!(f & 8),
      flying: !!(f & 16),
      onGround: !!(f & 32),
    };
  });
}
type Header = Omit<ServerPlayerStateMessage, 'players'>;

// Only timing is identical for every recipient. Keep the owner checkpoint
// and the list of removed slots strictly per connection.
export function frameTiming(header: Header): string {
  return JSON.stringify([header.physicsTicks, packObject(header.tickClock, clockKeys)]).slice(1, -1);
}

export function frameJson(tick: number, timing: string, own: PlayerSnapshot, base: number | null, remove: number[]) {
  const local = {
    ...own,
    session: packObject(own.session, sessionKeys),
    presentation: packObject(own.presentation, visualKeys),
    appliedTicks: packInputs(own.appliedTicks),
    appliedSteps: own.appliedSteps?.map((r) => packObject(r, stepKeys)),
  };
  return '[' + tick + ',' + base + ',' + timing + ',' + JSON.stringify(packObject(local, ownerKeys))
    + ',' + JSON.stringify(remove) + ']';
}

export function writeFrameLengths(bytes: Uint8Array, length: number, bodyBytes: number) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, 12);
  v.setUint32(0, MAGIC);
  v.setUint32(4, length, true);
  v.setUint32(8, bodyBytes, true);
}

export function frameHeader(
  header: Omit<ServerPlayerStateMessage, 'players'>,
  own: PlayerSnapshot,
  base: number | null,
  remove: number[],
  bodyBytes: number,
) {
  const json = utf8.encode(frameJson(header.tick, frameTiming(header), own, base, remove));
  const bytes = new Uint8Array(12 + json.length);
  writeFrameLengths(bytes, json.length, bodyBytes);
  bytes.set(json, 12);
  return bytes;
}

function writeIndex(out: Uint8Array, i: number, n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw RangeError('pose index');
  while (n >= 128) {
    out[i++] = (n & 127) | 128;
    n >>>= 7;
  }
  out[i++] = n;
  return i;
}
export function entryRow(slot: number, entry: PlayerSnapshot) {
  const json = utf8.encode(JSON.stringify(entry)),
    buf = new Uint8Array(12 + json.length);
  let i = writeIndex(buf, 0, slot);
  i = writeIndex(buf, i, FULL);
  i = writeIndex(buf, i, json.length);
  buf.set(json, i);
  return buf.subarray(0, i + json.length);
}

type Presentation = NonNullable<PlayerSnapshot['presentation']>;
function sameRest(a: Presentation, b: Presentation) {
  const x = a as unknown as Record<string, unknown>,
    y = b as unknown as Record<string, unknown>;
  for (const k in x)
    if (k !== 'swingSeq' && k !== 'hurtSeq' && x[k] !== y[k] && JSON.stringify(x[k]) !== JSON.stringify(y[k]))
      return false;
  for (const k in y) if (!(k in x)) return false;
  return true;
}
// Use absolute IEEE doubles for every changing transform component. Incremental
// counters are absolute too. No quantization or accumulation of rounding error.
export function deltaRow(diff: unknown[], previous: PlayerSnapshot): Uint8Array {
  const fields = Number(diff[1]);
  if (!fields) return EMPTY;
  let flags = fields & 255,
    swing = 0,
    hurt = 0,
    pos = 2;
  let extra: unknown[] | undefined;
  const values: number[] = [];
  for (let mask = fields; mask; mask &= mask - 1) {
    const k = 31 - Math.clz32(mask & -mask);
    const value = diff[pos++];
    if (k < 8) {
      values.push(value as number);
      continue;
    }
    if (poseColumns[k] === 'presentation' && previous.presentation && value) {
      const p = value as Presentation,
        old = previous.presentation;
      if (
        sameRest(old, p) &&
        [p.swingSeq, p.hurtSeq].every((v) => Number.isInteger(v) && v! >= 0 && v! <= 0xffffffff)
      ) {
        if (old.swingSeq !== p.swingSeq) {
          flags |= SWING;
          swing = p.swingSeq!;
        }
        if (old.hurtSeq !== p.hurtSeq) {
          flags |= HURT;
          hurt = p.hurtSeq!;
        }
        continue;
      }
    }
    (extra ??= []).push(k, value);
  }
  if (extra) flags |= EXTRA;
  if (flags === 0) return EMPTY;
  const tail = extra ? utf8.encode(JSON.stringify(extra)) : EMPTY;
  const buf = new Uint8Array(22 + values.length * 8 + tail.length);
  let i = writeIndex(buf, 0, Number(diff[0]));
  i = writeIndex(buf, i, flags);
  const dv = new DataView(buf.buffer);
  for (const v of values) {
    dv.setFloat64(i, v, true);
    i += 8;
  }
  if (flags & SWING) i = writeIndex(buf, i, swing);
  if (flags & HURT) i = writeIndex(buf, i, hurt);
  if (extra) {
    i = writeIndex(buf, i, tail.length);
    buf.set(tail, i);
    i += tail.length;
  }
  return buf.subarray(0, i);
}
export const EMPTY = new Uint8Array(0);

function valid(p: PlayerSnapshot) {
  return (
    typeof p?.id === 'string' &&
    p.id !== '' &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    Number.isFinite(p.z) &&
    Number.isFinite(p.yaw) &&
    Number.isFinite(p.pitch) &&
    Number.isFinite(p.vx) &&
    Number.isFinite(p.vy) &&
    Number.isFinite(p.vz)
  );
}

export class PoseFrameDecoder {
  private tick = -1;
  private remotes = new Map<number, PlayerSnapshot>();
  private owner?: string;
  decode(bytes: Uint8Array): ServerPlayerStateMessage | undefined {
    try {
      return this.read(bytes);
    } catch {
      return;
    }
  }
  private read(bytes: Uint8Array): ServerPlayerStateMessage | undefined {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0) !== MAGIC) return;
    if (dv.getUint32(8, true) + dv.getUint32(4, true) + 12 !== bytes.length) return;
    let at = 12;
    function index() {
      let n = 0;
      for (let i = 0; i <= 28; i += 7) {
        const b = dv.getUint8(at++);
        if (i === 28 && b > 15) throw Error('index overflow');
        n += (b & 127) * 2 ** i;
        if (b < 128) return n;
      }
      throw Error('index');
    }
    function json(len: number) {
      const end = at + len;
      if (end > bytes.length) throw Error('short payload');
      const data = JSON.parse(strings.decode(bytes.subarray(at, end)));
      at = end;
      return data;
    }
    const [tick, base, physicsTicks, clock, packed, removed] = json(dv.getUint32(4, true));
    const own = unpackObject(packed, ownerKeys);
    const tickClock = unpackObject(clock, clockKeys);
    if (
      !Number.isSafeInteger(tick) ||
      tick <= this.tick ||
      !valid(own) ||
      (this.owner !== undefined && own.id !== this.owner) ||
      (base !== null && (this.tick < 0 || base !== this.tick)) ||
      !Array.isArray(removed) ||
      removed.length > MAX_ROWS ||
      (base === null && removed.length)
    )
      return;
    if (own.presentation) own.presentation = unpackObject(own.presentation, visualKeys);
    if (own.session) own.session = unpackObject(own.session, sessionKeys);
    if (own.appliedTicks) own.appliedTicks = unpackInputs(own.appliedTicks);
    if (own.appliedSteps) own.appliedSteps = own.appliedSteps.map((r: unknown) => unpackObject(r, stepKeys));
    // Stage edits until the complete packet has passed validation. A delta
    // cannot change identity, so steady membership needs no map clone or
    // repeated scan for duplicate IDs.
    const edits = new Map<number, PlayerSnapshot>();
    const removedSlots = new Set<number>();
    let membershipChanged = base === null || removed.length > 0;
    for (const slot of removed) {
      if (!this.remotes.has(slot) || removedSlots.has(slot)) return;
      removedSlots.add(slot);
    }
    while (at < bytes.length) {
      const slot = index(),
        flags = index();
      if (!slot || !flags || flags >= 4096 || edits.has(slot) || removedSlots.has(slot)
        || edits.size + removedSlots.size >= 2 * MAX_ROWS) return;
      const before = base === null ? undefined : this.remotes.get(slot);
      if (flags === FULL) {
        const p = json(index());
        if (!valid(p) || p.id === own.id || (before && before.id !== p.id)) return;
        membershipChanged = true;
        edits.set(slot, p);
      } else {
        if (!before || flags & FULL) return;
        const pose = withoutReplicatedPresence({ ...before }) as any;
        for (let bits = flags & 255; bits; bits &= bits - 1) {
          const key = poseColumns[31 - Math.clz32(bits & -bits)]!;
          pose[key] = dv.getFloat64(at, true);
          at += 8;
        }
        if (flags & (SWING | HURT)) {
          if (!before.presentation) return;
          pose.presentation = { ...before.presentation };
          if (flags & SWING) pose.presentation.swingSeq = index();
          if (flags & HURT) pose.presentation.hurtSeq = index();
        }
        if (flags & EXTRA) {
          const changes = json(index());
          if (!Array.isArray(changes) || changes.length % 2) return;
          let prev = 7;
          for (let i = 0; i < changes.length; i += 2) {
            const k = changes[i],
              val = changes[i + 1];
            if (!Number.isInteger(k) || k <= prev || k >= poseColumns.length) return;
            const key = poseColumns[k]!;
            if (key === 'presentation' && flags & (SWING | HURT)) return;
            if (val === null) delete pose[key];
            else pose[key] = val;
            prev = k;
          }
        }
        if (!valid(pose)) return;
        edits.set(slot, pose);
      }
    }
    const players = [own];
    if (membershipChanged) {
      const next = base === null ? new Map<number, PlayerSnapshot>() : new Map(this.remotes);
      for (const slot of removedSlots) next.delete(slot);
      for (const [slot, p] of edits) next.set(slot, p);
      if (next.size > MAX_ROWS) return;
      const ids = new Set<string>([own.id]);
      for (const p of next.values()) {
        if (ids.has(p.id)) return;
        ids.add(p.id);
        players.push(p);
      }
      this.remotes = next;
    } else {
      for (const [slot, p] of edits) this.remotes.set(slot, p);
      for (const p of this.remotes.values()) players.push(p);
    }
    this.tick = tick;
    this.owner = own.id;
    return {
      type: 'player_state',
      tick,
      players,
      ...(physicsTicks != null ? { physicsTicks } : {}),
      ...(tickClock ? { tickClock } : {}),
    };
  }
}
