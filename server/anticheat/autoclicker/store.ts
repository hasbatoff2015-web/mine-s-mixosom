import { randomUUID } from 'node:crypto';
import type { Database } from '../../db/types';
import { AUTOCLICKER_CONFIG } from './config';
import type { AutoclickerCase, AutoclickerEvidence, AutoclickerStatus } from './types';

const UPSERT_SQL = `INSERT INTO autoclicker_cases (
  case_id, deployment_id, server_mode, world_id, player_id, player_name,
  status, score, first_seen_at, last_seen_at, sample_count, evidence, created_at, updated_at
) VALUES (
  $1, $2, $3, $4, $5, $6,
  $7, $8, $9::timestamptz, $10::timestamptz, $11, $12::jsonb, NOW(), NOW()
)
ON CONFLICT (deployment_id, server_mode, world_id, player_id)
DO UPDATE SET
  player_name = EXCLUDED.player_name,
  status = EXCLUDED.status,
  score = EXCLUDED.score,
  last_seen_at = EXCLUDED.last_seen_at,
  sample_count = EXCLUDED.sample_count,
  evidence = EXCLUDED.evidence,
  updated_at = NOW()`;

const MAX_FLUSH_PASSES = 8;

const LIST_SQL = `SELECT
  case_id, deployment_id, server_mode, world_id, player_id, player_name,
  status, score, first_seen_at, last_seen_at, sample_count, evidence
FROM autoclicker_cases
WHERE deployment_id = $1 AND server_mode = $2 AND world_id = $3
ORDER BY last_seen_at DESC, case_id DESC
LIMIT $4`;

interface CaseRow {
  case_id: string;
  deployment_id: string;
  server_mode: string;
  world_id: string;
  player_id: string;
  player_name: string;
  status: string;
  score: number;
  first_seen_at: Date | string;
  last_seen_at: Date | string;
  sample_count: number;
  evidence: AutoclickerEvidence | string;
}

export class AutoclickerStore {
  private readonly cases = new Map<string, AutoclickerCase>();
  private readonly persistAt = new Map<string, number>();
  private readonly dirty = new Set<string>();
  private persistQueue: Promise<void> = Promise.resolve();
  private flushWait: Promise<void> | undefined;

  constructor(
    private readonly database: Database | undefined,
    readonly deploymentId: string,
    readonly serverMode: string,
    readonly worldId: string,
  ) {}

  get persistent(): boolean {
    return this.database?.enabled === true;
  }

  get storage(): 'postgres' | 'memory' {
    return this.persistent ? 'postgres' : 'memory';
  }

  list(): AutoclickerCase[] {
    return [...this.cases.values()].sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  }

  get(caseId: string): AutoclickerCase | undefined {
    for (const row of this.cases.values()) {
      if (row.caseId === caseId) return row;
    }
    return undefined;
  }

  getByPlayer(playerId: string): AutoclickerCase | undefined {
    return this.cases.get(this.scopeKey(playerId));
  }

  pendingPersistCount(): number {
    return this.dirty.size;
  }

  upsert(input: {
    playerId: string;
    playerName: string;
    status: AutoclickerStatus;
    score: number;
    sampleCount: number;
    evidence: AutoclickerEvidence;
    nowIso: string;
  }): AutoclickerCase {
    const key = this.scopeKey(input.playerId);
    const previous = this.cases.get(key);
    const next: AutoclickerCase = {
      caseId: previous?.caseId ?? randomUUID(),
      deploymentId: this.deploymentId,
      serverMode: this.serverMode,
      worldId: this.worldId,
      playerId: input.playerId,
      playerName: input.playerName,
      status: input.status,
      score: input.score,
      firstSeenAt: previous?.firstSeenAt ?? input.nowIso,
      lastSeenAt: input.nowIso,
      sampleCount: input.sampleCount,
      evidence: input.evidence,
    };
    this.cases.set(key, next);
    this.trim();
    this.dirty.add(next.caseId);
    this.schedulePersist(next);
    return next;
  }

  async load(): Promise<void> {
    if (!this.database?.enabled) return;
    const result = await this.database.query<CaseRow>(LIST_SQL, [
      this.deploymentId,
      this.serverMode,
      this.worldId,
      AUTOCLICKER_CONFIG.maxCases,
    ]);
    for (const row of result.rows) {
      const parsed = rowFromDb(row);
      if (!parsed) continue;
      this.cases.set(this.scopeKey(parsed.playerId), parsed);
    }
    this.trim();
  }

  async flush(): Promise<void> {
    if (this.flushWait) return this.flushWait;
    this.flushWait = this.runFlush().finally(() => {
      this.flushWait = undefined;
    });
    return this.flushWait;
  }

  private scopeKey(playerId: string): string {
    return `${this.deploymentId}\0${this.serverMode}\0${this.worldId}\0${playerId}`;
  }

  private trim(): void {
    if (this.cases.size <= AUTOCLICKER_CONFIG.maxCases) return;
    const ordered = this.list();
    for (const extra of ordered.slice(AUTOCLICKER_CONFIG.maxCases)) {
      this.cases.delete(this.scopeKey(extra.playerId));
      this.dirty.delete(extra.caseId);
      this.persistAt.delete(extra.caseId);
    }
  }

  private schedulePersist(row: AutoclickerCase): void {
    if (!this.database?.enabled) return;
    const now = Date.now();
    const last = this.persistAt.get(row.caseId) ?? 0;
    if (now - last < AUTOCLICKER_CONFIG.persistMinIntervalMs) return;
    this.persistAt.set(row.caseId, now);
    void this.enqueuePersist(() => this.write(row)).catch(() => undefined);
  }

  private async runFlush(): Promise<void> {
    await this.persistQueue;
    if (!this.database?.enabled) return;
    try {
      await this.enqueuePersist(async () => {
        for (let pass = 0; pass < MAX_FLUSH_PASSES; pass += 1) {
          if (this.dirty.size === 0) return;
          const pending = [...this.cases.values()].filter((row) => this.dirty.has(row.caseId));
          if (pending.length === 0) {
            this.dirty.clear();
            return;
          }
          for (const row of pending) {
            this.persistAt.set(row.caseId, Date.now());
            await this.write(row);
          }
        }
        if (this.dirty.size > 0) throw new Error('autoclicker flush incomplete');
      });
    } catch {
      throw new Error('autoclicker flush failed');
    }
  }

  private enqueuePersist(task: () => Promise<void>): Promise<void> {
    const run = this.persistQueue.then(task, task);
    this.persistQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  private async write(row: AutoclickerCase): Promise<void> {
    if (!this.database?.enabled) return;
    const latest = this.cases.get(this.scopeKey(row.playerId)) ?? row;
    await this.database.query(UPSERT_SQL, [
      latest.caseId,
      latest.deploymentId,
      latest.serverMode,
      latest.worldId,
      latest.playerId,
      latest.playerName,
      latest.status,
      latest.score,
      latest.firstSeenAt,
      latest.lastSeenAt,
      latest.sampleCount,
      JSON.stringify(latest.evidence),
    ]);
    if (this.cases.get(this.scopeKey(latest.playerId)) === latest) this.dirty.delete(latest.caseId);
  }
}

function rowFromDb(row: CaseRow): AutoclickerCase | undefined {
  const status = row.status;
  if (status !== 'observing' && status !== 'watch' && status !== 'suspicious' && status !== 'reviewed') {
    return undefined;
  }
  const evidence = typeof row.evidence === 'string'
    ? JSON.parse(row.evidence) as AutoclickerEvidence
    : row.evidence;
  return {
    caseId: row.case_id,
    deploymentId: row.deployment_id,
    serverMode: row.server_mode,
    worldId: row.world_id,
    playerId: row.player_id,
    playerName: row.player_name,
    status,
    score: Number(row.score),
    firstSeenAt: iso(row.first_seen_at),
    lastSeenAt: iso(row.last_seen_at),
    sampleCount: Number(row.sample_count),
    evidence,
  };
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
