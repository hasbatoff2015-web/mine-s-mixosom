import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockId } from '../../src/blocks';
import { ItemId } from '../../src/items';
import { createItemStack } from '../../src/inventory';
import { Vec3 } from '../../src/math/vec3';
import { ANARCHY_WORLD_SEED } from '../../src/world/import/anarchy';
import { loadServerConfig } from '../../server/config';
import { WorldInstance, type ConnectedSink, type ServerPlayer } from '../../server/WorldInstance';
import type { AttackAction } from '../../shared/playerActions';
import type { ClientInputMessage } from '../../shared/protocol';
import type { Database, DbQueryResult, Queryable } from '../../server/db/types';
import {
  SELECT_ACTIVE_BANS_SQL,
  SELECT_BAN_SQL,
  UPSERT_BAN_SQL,
  UPSERT_TEMPORARY_BAN_SQL,
} from '../../server/admin/banAuthority';
import { SELECT_AUTOCLICKER_BAN_AUDIT_SQL, SELECT_AUTOCLICKER_BAN_EVIDENCE_SQL } from '../../server/db/audit';

class MemorySink implements ConnectedSink {
  send(): void {}
}

class PathBanDatabase implements Database {
  enabled = true;
  deploymentId = 'dep';
  appliedMigrations: readonly string[] = [];
  now = Date.parse('2026-12-27T10:00:00.000Z');
  readonly bans = new Map<string, { banned: boolean; reason: string; adminId: string; expiresAt: number | null }>();
  readonly idempotency = new Map<string, { state: string; response: unknown; operation: string; actor: string; hash: string }>();
  readonly audits: Array<{
    event_id: unknown;
    deployment_id: unknown;
    request_id: unknown;
    admin_id: unknown;
    action: unknown;
    target_type: unknown;
    target_id: unknown;
    reason: unknown;
    server_mode: unknown;
    world_id: unknown;
    success: unknown;
    metadata: Record<string, unknown>;
    created_at: Date;
  }> = [];

  async start(): Promise<void> {}
  async close(): Promise<void> {}

  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<DbQueryResult<T>> {
    if (sql.includes('INSERT INTO idempotency_requests')) {
      const key = String(params?.[2]);
      if (this.idempotency.has(key)) return { rows: [], rowCount: 0 };
      this.idempotency.set(key, {
        state: 'in_progress',
        response: null,
        operation: String(params?.[3]),
        actor: String(params?.[4]),
        hash: String(params?.[5]),
      });
      return { rows: [{ state: 'in_progress' }] as T[], rowCount: 1 };
    }
    if (sql.includes('FROM idempotency_requests')) {
      const row = this.idempotency.get(String(params?.[2]));
      if (!row) return { rows: [], rowCount: 0 };
      return {
        rows: [{
          operation: row.operation,
          actor_id: row.actor,
          payload_hash: row.hash,
          state: row.state,
          response: row.response,
        }] as T[],
        rowCount: 1,
      };
    }
    if (sql.includes('UPDATE idempotency_requests')) {
      const row = this.idempotency.get(String(params?.[2]));
      if (!row) return { rows: [], rowCount: 0 };
      row.state = 'committed';
      row.response = JSON.parse(String(params?.[3]));
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO admin_audit_log')) {
      const row = {
        event_id: params?.[0],
        deployment_id: params?.[1],
        request_id: params?.[2],
        admin_id: params?.[3],
        action: params?.[4],
        target_type: params?.[5],
        target_id: params?.[6],
        reason: params?.[7],
        server_mode: params?.[8],
        world_id: params?.[9],
        success: params?.[10],
        metadata: JSON.parse(String(params?.[11])) as Record<string, unknown>,
        created_at: new Date(this.now),
      };
      this.audits.push(row);
      return { rows: [row] as T[], rowCount: 1 };
    }
    if (sql === SELECT_AUTOCLICKER_BAN_EVIDENCE_SQL || sql.includes("metadata->>'expiresAt'")) {
      const worldId = String(params?.[1]);
      const playerId = String(params?.[2]);
      const expiresAt = String(params?.[3]);
      const rows = this.audits
        .filter((row) => row.world_id === worldId
          && row.action === 'autoclicker_temp_ban'
          && row.admin_id === 'system:autoclicker'
          && row.success === true
          && String(row.target_id) === playerId
          && String(row.metadata.expiresAt ?? '') === expiresAt)
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
        .slice(0, 1);
      return { rows: rows as T[], rowCount: rows.length };
    }
    if (sql === SELECT_AUTOCLICKER_BAN_AUDIT_SQL || sql.includes("action = 'autoclicker_temp_ban'")) {
      return { rows: this.audits as T[], rowCount: this.audits.length };
    }
    if (sql === SELECT_ACTIVE_BANS_SQL || sql.includes('FROM admin_player_bans') && sql.includes('expires_at > clock.observed_at') && sql.includes('player_id, reason')) {
      const rows = [...this.bans.entries()]
        .filter(([, ban]) => ban.banned && (ban.expiresAt == null || ban.expiresAt > this.now))
        .map(([playerId, ban]) => ({
          player_id: playerId,
          reason: ban.reason,
          admin_id: ban.adminId,
          expires_at: ban.expiresAt == null ? null : new Date(ban.expiresAt),
          observed_at: new Date(this.now),
        }));
      return { rows: rows as T[], rowCount: rows.length };
    }
    if (sql.includes('clock_timestamp() AS observed_at') && !sql.includes('admin_player_bans')) {
      return { rows: [{ observed_at: new Date(this.now) }] as T[], rowCount: 1 };
    }
    if (sql === SELECT_BAN_SQL || sql.includes('clock_timestamp() AS observed_at') && sql.includes('LEFT JOIN admin_player_bans')) {
      const playerId = String(params?.[2]);
      const ban = this.bans.get(playerId);
      const active = !!ban?.banned && (ban.expiresAt == null || ban.expiresAt > this.now);
      return {
        rows: [{
          banned: ban ? active : null,
          reason: ban?.reason ?? null,
          admin_id: ban?.adminId ?? null,
          expires_at: ban?.expiresAt == null ? null : new Date(ban.expiresAt),
          observed_at: new Date(this.now),
        }] as T[],
        rowCount: 1,
      };
    }
    if (sql === UPSERT_BAN_SQL || (sql.includes('INSERT INTO admin_player_bans') && sql.includes('expires_at = NULL'))) {
      this.bans.set(String(params?.[2]), {
        banned: true,
        reason: String(params?.[3]),
        adminId: String(params?.[4]),
        expiresAt: null,
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql === UPSERT_TEMPORARY_BAN_SQL || sql.includes('$6::bigint')) {
      const playerId = String(params?.[2]);
      const current = this.bans.get(playerId);
      const activePermanent = current?.banned && current.expiresAt == null;
      const activeTemp = current?.banned && current.expiresAt != null && current.expiresAt > this.now;
      if (activePermanent || activeTemp) return { rows: [], rowCount: 0 };
      this.bans.set(playerId, {
        banned: true,
        reason: String(params?.[3]),
        adminId: String(params?.[4]),
        expiresAt: this.now + Number(params?.[5]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('admin_player_bans') || sql.includes('autoclicker_cases')) return { rows: [], rowCount: 0 };
    throw new Error(`unexpected sql: ${sql.slice(0, 80)}`);
  }
}

function input(seq: number, yaw = 0, pitch = 0): ClientInputMessage {
  return {
    type: 'input', seq, clientTick: seq, forward: 0, right: 0, jump: false,
    sneak: false, sprint: false, descend: false, flySprint: false,
    yaw, pitch, selectedSlot: 0,
  };
}

function lookAt(attacker: ServerPlayer, target: ServerPlayer) {
  const origin = attacker.controller.eyePosition();
  const point = new Vec3(
    target.controller.position.x,
    target.controller.position.y + 0.9,
    target.controller.position.z,
  );
  const direction = point.sub(origin).normalize();
  return {
    yaw: Math.atan2(-direction.x, -direction.z),
    pitch: Math.asin(direction.y),
  };
}

function attack(
  actionSeq: number,
  commandSeq: number,
  target: ServerPlayer,
  look: { yaw: number; pitch: number },
  extra: Partial<AttackAction> = {},
): AttackAction {
  return {
    kind: 'attack',
    actionSeq,
    commandSeq,
    selectedSlot: 0,
    yaw: look.yaw,
    pitch: look.pitch,
    targetId: target.id,
    targetRenderTick: commandSeq - 0.5,
    eyeAlpha: 0.4,
    movementEpoch: extra.movementEpoch ?? 0,
    ...extra,
  };
}

async function waitFor(predicate: () => boolean, ms = 2_000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > ms) throw new Error('timed out waiting for enforcement');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('autoclicker enforcement path', { timeout: 30_000 }, () => {
  const dirs: string[] = [];
  const worlds: WorldInstance[] = [];

  afterEach(async () => {
    for (const world of worlds.splice(0)) await world.stop();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot(
    db: PathBanDatabase,
    nowMonotonicMs: () => number,
    options: { enforcement?: boolean; serverMode?: string; postgres?: boolean } = {},
  ) {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ac-path-'));
    dirs.push(dir);
    db.enabled = options.postgres ?? true;
    const world = new WorldInstance({
      ...loadServerConfig({
        HOST: '127.0.0.1', PORT: '0', WORLD: 'anarchy', SERVER_MODE: options.serverMode ?? 'anarchy', WORLD_SEED: ANARCHY_WORLD_SEED,
        MAX_PLAYERS: '8', CHUNK_VIEW_RADIUS: '1', TICK_RATE: '20', PERSIST_INTERVAL_MS: '60000',
        FC_AUTOCLICKER_ENFORCEMENT: options.enforcement === false ? '0' : '1',
      }, process.cwd()),
      dataDir: dir,
      port: 0,
      pluginDir: join(dir, 'no-plugins'),
      loadExamplePlugin: false,
      loadBuiltinPlugins: false,
    }, {
      database: db,
      nowMonotonicMs,
    });
    worlds.push(world);
    await world.initialize();
    const attackerJoin = world.join({ sink: new MemorySink(), name: 'Attacker' });
    const victimJoin = world.join({ sink: new MemorySink(), name: 'Victim' });
    if ('error' in attackerJoin || 'error' in victimJoin) throw new Error('join failed');
    const attacker = attackerJoin.player;
    const victim = victimJoin.player;
    attacker.controller.teleport([20.5, 100, 20.5]);
    victim.controller.teleport([20.5, 100, 18.5]);
    world.world.setBlock(20, 99, 20, BlockId.Stone);
    world.world.setBlock(20, 99, 18, BlockId.Stone);
    attacker.inventory.clear();
    attacker.inventory.setSlot(0, createItemStack(ItemId.DiamondSword));
    const look = lookAt(attacker, victim);
    for (let seq = 1; seq <= 3; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
    }
    return { world, attacker, victim, look };
  }

  it('turns a stable PvP click stream into a temporary ban and blocks reconnect', async () => {
    const db = new PathBanDatabase();
    let mono = 10_000;
    const { world, attacker, victim, look } = await boot(db, () => mono);

    for (let seq = 4; seq <= 180; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
      world.attackSequenced(attacker, attack(seq, seq, victim, look, {
        movementEpoch: attacker.movementEpoch,
        clientClickAtMs: 1_000 + (seq - 4) * 50,
      }));
      mono += 50;
      if (db.bans.get(attacker.id)?.banned) break;
    }

    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBeGreaterThanOrEqual(49);
    await waitFor(() => db.bans.get(attacker.id)?.banned === true);
    expect(world.storedBan(attacker.id)).toBe(true);
    expect(attacker.connected).toBe(false);
    const again = world.join({
      sink: new MemorySink(),
      name: 'Attacker',
      sessionToken: attacker.sessionToken,
    });
    expect('error' in again && again.error === 'banned').toBe(true);
    const view = world.adminAutoclickerEnforcementView();
    expect(view.enabled).toBe(true);
    expect(view.activeTemporaryBans[0]?.automatic).toBe(true);
    expect(view.activeTemporaryBans[0]?.appliedAt).toBeTruthy();
    expect(view.activeTemporaryBans[0]?.durationMs).toBe(1_800_000);
    const evidence = view.activeTemporaryBans[0]?.evidence as Record<string, unknown> | undefined;
    expect(evidence?.evidenceFormat).toBe('autoclicker-high-confidence-v2');
    expect(evidence?.score).toBeUndefined();
    expect(evidence?.detectorObservation).toMatchObject({ note: expect.stringContaining('не основание') });
    expect(evidence?.validServerIntervalCoverage).toBeGreaterThanOrEqual(0.9);
  });

  it('records separate same-commandSeq PvP clicks without treating them as a batch', async () => {
    const db = new PathBanDatabase();
    let mono = 10_000;
    const { world, attacker, victim, look } = await boot(db, () => mono);
    let actionSeq = 4;
    let commandSeq = 3;
    let sinceTick = 50;
    for (let step = 0; step < 280; step += 1) {
      if (sinceTick >= 50) {
        commandSeq += 1;
        world.applyInput(attacker, input(commandSeq, look.yaw, look.pitch));
        world.applyInput(victim, input(commandSeq));
        world.tick();
        sinceTick = 0;
      }
      world.attackSequenced(attacker, attack(actionSeq, commandSeq, victim, look, {
        movementEpoch: attacker.movementEpoch,
        clientClickAtMs: 1_000 + step * 30,
      }));
      actionSeq += 1;
      mono += 30;
      sinceTick += 30;
      if (db.bans.get(attacker.id)?.banned) break;
    }
    const events = world.autoclicker.sessionEvents(attacker.id, attacker.connectionId);
    expect(events.length).toBeGreaterThanOrEqual(49);
    expect(events.some((event, index) => index > 0 && event.commandSeq === events[index - 1]!.commandSeq)).toBe(true);
    expect(events.every((event) => event.batch === false)).toBe(true);
    await waitFor(() => db.bans.get(attacker.id)?.banned === true);
    expect(world.adminAutoclickerEnforcementView().lastDecisions[0]?.reason).toBe('ban_committed');
  });

  it('does not ban irregular PvP clicks from the same combat path', async () => {
    const db = new PathBanDatabase();
    let mono = 10_000;
    const { world, attacker, victim, look } = await boot(db, () => mono);
    const gaps = [40, 90, 55, 120, 35, 80, 150, 45];
    let client = 1_000;
    for (let seq = 4; seq <= 90; seq += 1) {
      world.applyInput(attacker, input(seq, look.yaw, look.pitch));
      world.applyInput(victim, input(seq));
      world.tick();
      world.attackSequenced(attacker, attack(seq, seq, victim, look, {
        movementEpoch: attacker.movementEpoch,
        clientClickAtMs: client,
      }));
      const gap = gaps[(seq - 4) % gaps.length]!;
      client += gap;
      mono += gap;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBeGreaterThan(40);
    expect(db.bans.size).toBe(0);
    expect(attacker.connected).toBe(true);
  });

  it('records a miss against a server-confirmed PvP target', async () => {
    const db = new PathBanDatabase();
    let mono = 10_000;
    const { world, attacker, victim } = await boot(db, () => mono);
    world.applyInput(attacker, input(4, 0, 0));
    world.applyInput(victim, input(4));
    world.tick();
    world.attackSequenced(attacker, attack(4, 4, victim, { yaw: 0, pitch: 0 }, {
      movementEpoch: attacker.movementEpoch,
      clientClickAtMs: 1_000,
    }));
    expect(world.autoclicker.sessionEventCount(attacker.id, attacker.connectionId)).toBe(1);
  });

  it('does not sanction a dead attacker or a disconnected target', async () => {
    const db = new PathBanDatabase();
    let mono = 10_000;
    const live = await boot(db, () => mono);
    live.attacker.survival.dead = true;
    live.world.applyInput(live.attacker, input(4, live.look.yaw, live.look.pitch));
    live.world.applyInput(live.victim, input(4));
    live.world.tick();
    live.world.attackSequenced(live.attacker, attack(4, 4, live.victim, live.look, {
      movementEpoch: live.attacker.movementEpoch,
      clientClickAtMs: 1_000,
    }));
    expect(live.world.autoclicker.sessionEventCount(live.attacker.id, live.attacker.connectionId)).toBe(0);
    expect(db.bans.size).toBe(0);

    const goneDb = new PathBanDatabase();
    mono = 10_000;
    const gone = await boot(goneDb, () => mono);
    gone.world.disconnect(gone.victim.id);
    gone.world.applyInput(gone.attacker, input(4, gone.look.yaw, gone.look.pitch));
    gone.world.tick();
    gone.world.attackSequenced(gone.attacker, attack(4, 4, gone.victim, gone.look, {
      movementEpoch: gone.attacker.movementEpoch,
      clientClickAtMs: 1_000,
    }));
    expect(gone.world.autoclicker.sessionEventCount(gone.attacker.id, gone.attacker.connectionId)).toBe(0);
    expect(goneDb.bans.size).toBe(0);
  });

  it('does not record air, spoofed, spectator, or peaceful attacks as PvP evidence', async () => {
    const db = new PathBanDatabase();
    let mono = 10_000;
    const live = await boot(db, () => mono);
    live.world.applyInput(live.attacker, input(4, live.look.yaw, live.look.pitch));
    live.world.tick();
    live.world.attackSequenced(live.attacker, {
      ...attack(4, 4, live.victim, live.look, { movementEpoch: live.attacker.movementEpoch, clientClickAtMs: 1_000 }),
      targetId: undefined,
      targetRenderTick: undefined,
    });
    live.world.attackSequenced(live.attacker, attack(5, 4, live.victim, live.look, {
      movementEpoch: live.attacker.movementEpoch,
      clientClickAtMs: 1_050,
      targetId: 'not-a-player',
    }));
    expect(live.world.autoclicker.sessionEventCount(live.attacker.id, live.attacker.connectionId)).toBe(0);

    live.attacker.gamemode = 'spectator';
    live.world.applyInput(live.attacker, input(6, live.look.yaw, live.look.pitch));
    live.world.tick();
    live.world.attackSequenced(live.attacker, attack(6, 6, live.victim, live.look, {
      movementEpoch: live.attacker.movementEpoch,
      clientClickAtMs: 1_100,
    }));
    expect(live.world.autoclicker.sessionEventCount(live.attacker.id, live.attacker.connectionId)).toBe(0);

    const peacefulDb = new PathBanDatabase();
    const peaceful = await boot(peacefulDb, () => mono, { serverMode: 'peaceful' });
    peaceful.world.applyInput(peaceful.attacker, input(4, peaceful.look.yaw, peaceful.look.pitch));
    peaceful.world.applyInput(peaceful.victim, input(4));
    peaceful.world.tick();
    peaceful.world.attackSequenced(peaceful.attacker, attack(4, 4, peaceful.victim, peaceful.look, {
      movementEpoch: peaceful.attacker.movementEpoch,
      clientClickAtMs: 1_000,
    }));
    expect(peaceful.world.autoclicker.sessionEventCount(peaceful.attacker.id, peaceful.attacker.connectionId)).toBe(0);
  });

  it('shows enforcement_disabled and postgres_unavailable without writing a ban', async () => {
    const disabledDb = new PathBanDatabase();
    let mono = 10_000;
    const disabled = await boot(disabledDb, () => mono, { enforcement: false });
    for (let seq = 4; seq <= 20; seq += 1) {
      disabled.world.applyInput(disabled.attacker, input(seq, disabled.look.yaw, disabled.look.pitch));
      disabled.world.applyInput(disabled.victim, input(seq));
      disabled.world.tick();
      disabled.world.attackSequenced(disabled.attacker, attack(seq, seq, disabled.victim, disabled.look, {
        movementEpoch: disabled.attacker.movementEpoch,
        clientClickAtMs: 1_000 + (seq - 4) * 50,
      }));
      mono += 50;
    }
    const disabledView = disabled.world.adminAutoclickerEnforcementView();
    expect(disabledView.enabled).toBe(false);
    expect(disabledView.lastDecisions[0]?.reason).toBe('enforcement_disabled');
    expect(disabledDb.bans.size).toBe(0);

    const offlineDb = new PathBanDatabase();
    mono = 10_000;
    const offline = await boot(offlineDb, () => mono, { postgres: false });
    for (let seq = 4; seq <= 180; seq += 1) {
      offline.world.applyInput(offline.attacker, input(seq, offline.look.yaw, offline.look.pitch));
      offline.world.applyInput(offline.victim, input(seq));
      offline.world.tick();
      offline.world.attackSequenced(offline.attacker, attack(seq, seq, offline.victim, offline.look, {
        movementEpoch: offline.attacker.movementEpoch,
        clientClickAtMs: 1_000 + (seq - 4) * 50,
      }));
      mono += 50;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    const offlineView = offline.world.adminAutoclickerEnforcementView();
    expect(offlineDb.bans.size).toBe(0);
    expect(offlineView.lastDecisions[0]?.reason).toBe('postgres_unavailable');
    expect(offline.attacker.connected).toBe(true);
  });
});
