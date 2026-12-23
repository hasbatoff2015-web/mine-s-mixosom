import {
  POSE_CODEC,
  deltaRow,
  entryRow,
  frameTiming,
  frameJson,
  writeFrameLengths,
  EMPTY,
} from '../shared/poseFrame';
import { InterestGrid, interestRadius } from './playerInterest';
import { toNetworkAppearance } from '../src/player/appearance/PlayerAppearance';
import { PLAYER_STREAM, poseDelta } from '../shared/playerStream';
import type { PlayerSnapshot, ServerPlayerStateMessage } from '../shared/protocol';
import type { ServerPlayer } from './WorldInstance';

type Header = Omit<ServerPlayerStateMessage, 'players'>;

// Explicit allowlist. New prediction, account and diagnostics fields stay private by default.
export function publicPose(s: PlayerSnapshot): PlayerSnapshot {
  return {
    id: s.id,
    name: s.name,
    nameStyle: s.nameStyle,
    x: s.x,
    y: s.y,
    z: s.z,
    yaw: s.yaw,
    pitch: s.pitch,
    vx: s.vx,
    vy: s.vy,
    vz: s.vz,
    health: s.health,
    gamemode: s.gamemode,
    sneaking: s.sneaking,
    sprinting: s.sprinting,
    onGround: s.onGround,
    selectedSlot: s.selectedSlot,
    invisible: s.invisible,
    onFire: s.onFire,
    ridingEntityId: s.ridingEntityId,
    dead: s.dead,
    dimension: s.dimension,
    meleeKnockback: s.meleeKnockback,
    movementEpoch: s.movementEpoch,
    presentation: s.presentation,
    equipment: s.equipment,
    ...(s.afk ? { afk: true } : {}),
    ...(s.connectionLost ? { connectionLost: true } : {}),
  };
}

const subscriptions = new WeakMap<
  object,
  {
    tick: number;
    visible: Set<string>;
    age: number;
    held?: boolean;
    slots?: Map<string, number>;
    order?: number[];
  }
>();
const history = new WeakMap<ServerPlayer, { slot: number; tick: number; pose: PlayerSnapshot }>();
let nextSlot = 0;
const refreshedAt = new WeakMap<object, number>();
export function requestPoseRefresh(sink: object, now = performance.now()) {
  if (now - (refreshedAt.get(sink) ?? -Infinity) < 1000) return;
  refreshedAt.set(sink, now);
  subscriptions.delete(sink);
}

export function replicatePlayers(group: ServerPlayer[], header: Header): void {
  const prefix = JSON.stringify(header).slice(0, -1) + ',"players":[';
  const patch = JSON.stringify({ ...header, type: 'player_patch', version: PLAYER_STREAM }).slice(0, -1);
  const binary = group.some((p) => p.sink?.poseCodec === POSE_CODEC && p.sink.sendFrame);
  const timing = binary ? frameTiming(header) : '';
  const json = group.some(
    (p) => p.sink?.stateStream === PLAYER_STREAM && !(p.sink?.poseCodec && p.sink?.sendFrame),
  );
  const rows = group.map((player, index) => {
    const own = player.snapshot();
    const pose = publicPose(own);
    const entry = { ...pose, appearance: toNetworkAppearance(player.appearance) };
    const previous = history.get(player);
    const slot = previous?.slot ?? ++nextSlot;
    const diff = previous ? poseDelta(slot, previous.pose, entry) : undefined;
    // Only the first eight columns (continuous transform and velocity) may be coalesced.
    const motionOnly = diff !== undefined && Number(diff[1]) < 256;
    const delta = diff && json ? JSON.stringify(diff) : '';
    history.set(player, { slot, tick: header.tick, pose: entry });
    return {
      player,
      index,
      own,
      pose,
      entry,
      slot,
      before: previous?.tick,
      change: binary && previous && diff ? deltaRow(diff, previous.pose) : EMPTY,
      joined: undefined as Uint8Array | undefined,
      delta,
      motionOnly,
      full: '',
      encoded: '',
      initial: '',
    };
  });
  // Fast path only when the bounding box proves *everyone* is visible to
  // everyone else. No dependence on client view centres or distance rounding.
  const dense =
    group.length >= 16 &&
    group.every((p) => p.gamemode !== 'spectator' && p.dimension === group[0]!.dimension) &&
    Math.max(...rows.map((r) => r.own.x)) - Math.min(...rows.map((r) => r.own.x)) <= interestRadius(1) &&
    Math.max(...rows.map((r) => r.own.z)) - Math.min(...rows.map((r) => r.own.z)) <= interestRadius(1);
  const grid = dense ? undefined : new InterestGrid(rows);
  const everyone = dense ? new Set(rows.map((r) => r.own.id)) : undefined;
  const before = rows[0]?.before;
  const aligned = dense && before !== undefined && rows.every((r) => r.before === before);
  const shared = json && aligned ? rows.map((row) => row.delta).join(',') : undefined;
  const matching = new Map<Set<string>, boolean>();
  function sameMembers(previous: Set<string>): boolean {
    const cached = matching.get(previous);
    if (cached !== undefined) return cached;
    const match = rows.length === previous.size && rows.every((row) => previous.has(row.own.id));
    matching.set(previous, match);
    return match;
  }

  // The key consists only of distinct row indices from this flush. Identical
  // views may share immutable membership and public bytes, never owner data.
  function makeView(near: typeof rows) {
    const slots = new Map<string, number>();
    const visible = new Set<string>();
    const offsets = new Map<number, number>();
    let size = 0;
    const base = near[0]!.before;
    let aligned = base !== undefined;
    for (const r of near) {
      slots.set(r.own.id, r.slot);
      visible.add(r.own.id);
      aligned &&= r.before === base;
      offsets.set(r.slot, size);
      size += r.change.length;
    }
    const compared = new Map<Map<string, number>, boolean>();
    let body: Buffer | undefined;
    return {
      slots,
      visible,
      offsets,
      changes(old: Map<string, number>, tick: number) {
        if (!aligned || tick !== base || old.size !== slots.size) return;
        let same = compared.get(old);
        if (same === undefined) {
          same = near.every((r) => old.get(r.own.id) === r.slot);
          compared.set(old, same);
        }
        if (same)
          return (body ??= Buffer.concat(
            near.map((r) => r.change),
            size,
          ));
      },
    };
  }
  const views = new Map<string, ReturnType<typeof makeView>>();
  function publicView(near: typeof rows) {
    let key = '';
    if (!dense) for (const row of near) key += String.fromCharCode(row.index);
    let view = views.get(key);
    if (!view) {
      view = makeView(near);
      views.set(key, view);
    }
    return view;
  }
  let offset = 0;
  for (const self of rows) {
    const start = offset;
    const end = start + self.delta.length;
    offset = end + 1;

    const sink = self.player.sink;
    if (!sink) continue;
    const last = subscriptions.get(sink);
    const previous = last?.visible ?? new Set<string>();
    const nearby = grid?.around(self.player, previous) ?? rows;
    if (
      sink.stateStream === PLAYER_STREAM &&
      sink.congested &&
      last &&
      nearby.length === previous.size &&
      nearby.every((row) => row === self || (row.motionOnly && previous.has(row.own.id)))
    ) {
      // Retain zero pending payloads. The next transmitted frame is self-contained.
      sink.send({ ...header, holdRemotes: true, players: [self.own] });
      last.held = true;
      self.player.commandQueue.clearNotifiedSkips();
      continue;
    }
    const hybrid = sink.stateStream === PLAYER_STREAM && sink.poseCodec === POSE_CODEC && sink.sendFrame;
    const period = hybrid ? 400 : 40;
    const reset = !last || last.held || last.age >= period - 1;
    let visible = everyone;
    let slots: Map<string, number> | undefined;
    let order: number[] | undefined;
    if (hybrid && sink.sendFrame) {
      // Membership is persistent. Reconnecting with the same id but a new slot
      // must remove the old row and enter from a full public projection.
      const prior = reset ? undefined : last.slots;
      const remove: number[] = [];
      const body: Uint8Array[] = [];
      let size = 0;
      // Most sparse views keep their ordered roster. A slot identifies a
      // player instance (including reconnects). Never reuse pose bytes.
      if (
        !dense &&
        prior &&
        last?.order?.length === nearby.length &&
        nearby.every((row, i) => row.slot === last.order![i] && row.before === last.tick)
      ) {
        slots = prior;
        visible = last.visible;
        order = last.order;
        for (const row of nearby) {
          if (row === self || !row.change.length) continue;
          body.push(row.change);
          size += row.change.length;
        }
      } else {
        const view = publicView(nearby);
        slots = view.slots;
        visible = view.visible;
        if (!dense) order = nearby.map((row) => row.slot);
        const crowdBody = prior && view.changes(prior, last!.tick);
        if (crowdBody) {
          const byteStart = view.offsets.get(self.slot)!;
          const byteOffset = byteStart + self.change.length;
          size = crowdBody.length - self.change.length;
          if (byteStart) body.push(crowdBody.subarray(0, byteStart));
          if (byteOffset < crowdBody.length) body.push(crowdBody.subarray(byteOffset));
        } else {
          if (prior)
            for (const [id, slot] of prior)
              if (id !== self.own.id && slots.get(id) !== slot) remove.push(slot);
          for (const row of nearby) {
            if (row === self) continue;
            const part =
              prior?.get(row.own.id) === row.slot && row.before === last?.tick
                ? row.change
                : (row.joined ??= entryRow(row.slot, row.entry));
            if (part.length) {
              body.push(part);
              size += part.length;
            }
          }
        }
      }
      const text = frameJson(header.tick, timing, self.own, prior ? last!.tick : null, remove);
      const length = Buffer.byteLength(text);
      const frame = Buffer.allocUnsafe(12 + length + size);
      writeFrameLengths(frame, length, size);
      let cursor = 12 + frame.write(text, 12, length, 'utf8');
      for (const part of body) {
        frame.set(part, cursor);
        cursor += part.length;
      }
      if (cursor !== frame.length) throw Error('Pose frame length mismatch');
      sink.sendFrame(frame);
    } else if (sink.sendEncoded && sink.stateStream === PLAYER_STREAM) {
      let remote: string;
      if (shared && !reset && last.tick === before && sameMembers(previous)) {
        // Remove the owner's public row. Its full checkpoint always travels privately.
        remote = start === 0 ? shared.slice(end + 1) : shared.slice(0, start - 1) + shared.slice(end);
      } else {
        const parts: string[] = [];
        for (const row of nearby) {
          if (row === self) continue;
          if (!reset && row.before === last.tick && previous.has(row.own.id)) parts.push(row.delta);
          else parts.push((row.initial ||= JSON.stringify([row.slot, row.entry])));
        }
        remote = parts.join(',');
      }
      const base = reset ? null : last.tick;
      sink.sendEncoded(
        patch + ',"base":' + base + ',"local":' + JSON.stringify(self.own) + ',"rows":[' + remote + ']}',
      );
    } else if (sink.sendEncoded) {
      const parts = nearby.map((row) => {
        if (row === self) return JSON.stringify(self.own);
        if (previous.has(row.own.id)) return (row.encoded ||= JSON.stringify(row.pose));
        return (row.full ||= JSON.stringify(row.entry));
      });
      sink.sendEncoded(prefix + parts.join(',') + ']}');
    } else {
      sink.send({
        ...header,
        players: nearby.map((row) =>
          row === self ? self.own : previous.has(row.own.id) ? row.pose : row.entry,
        ),
      });
    }
    subscriptions.set(sink, {
      tick: header.tick,
      visible: visible ?? new Set(nearby.map((row) => row.own.id)),
      slots,
      order,
      age: !last ? self.slot % period : reset ? 0 : last.age + 1,
    });
    self.player.commandQueue.clearNotifiedSkips();
  }
}
