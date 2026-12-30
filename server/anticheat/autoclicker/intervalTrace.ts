export const AUTOCLICKER_TRACE_LIMIT = 256;
export const AUTOCLICKER_TRACE_TTL_MS = 15 * 60 * 1000;
export const AUTOCLICKER_TRACE_MAX_SESSIONS = 8;

export interface IntervalTraceRow {
  readonly seq: number;
  readonly clientIntervalMs: number | null;
  readonly serverIntervalMs: number | null;
  readonly clientAccepted: boolean;
  readonly serverAccepted: boolean;
  readonly clientReason: string;
  readonly serverReason: string;
  readonly batch: boolean;
  readonly segmentStart: boolean;
  readonly evaluation: boolean;
  readonly mark: string;
}

interface TraceSession {
  updatedAtMonotonicMs: number;
  rows: IntervalTraceRow[];
}

/**
 * DEV-only relative interval capture. Disabled unless deployment id is exactly
 * `dev` and the explicit trace flag is on. Production cannot enable it.
 */
export function autoclickerIntervalTraceEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const deploymentId = (env.FC_DEPLOYMENT_ID ?? '').trim();
  if (deploymentId !== 'dev') return false;
  const flag = (env.FC_AUTOCLICKER_INTERVAL_TRACE ?? '').trim();
  return flag === '1' || flag === 'true';
}

export class AutoclickerIntervalTraceStore {
  private readonly sessions = new Map<string, TraceSession>();

  constructor(
    readonly enabled: boolean,
    private readonly limit = AUTOCLICKER_TRACE_LIMIT,
    private readonly ttlMs = AUTOCLICKER_TRACE_TTL_MS,
  ) {}

  record(sessionKey: string, row: IntervalTraceRow, nowMonotonicMs: number): void {
    if (!this.enabled) return;
    this.expire(nowMonotonicMs);
    const existing = this.sessions.get(sessionKey);
    if (!existing) {
      this.sessions.set(sessionKey, { updatedAtMonotonicMs: nowMonotonicMs, rows: [row] });
      this.trim();
      return;
    }
    existing.updatedAtMonotonicMs = nowMonotonicMs;
    existing.rows.push(row);
    if (existing.rows.length > this.limit) existing.rows.splice(0, existing.rows.length - this.limit);
  }

  mark(sessionKey: string, mark: string, nowMonotonicMs: number): void {
    if (!this.enabled) return;
    const existing = this.sessions.get(sessionKey);
    const last = existing?.rows[existing.rows.length - 1];
    if (!existing || !last) return;
    existing.updatedAtMonotonicMs = nowMonotonicMs;
    existing.rows[existing.rows.length - 1] = { ...last, mark };
  }

  snapshot(sessionKey: string, nowMonotonicMs: number): readonly IntervalTraceRow[] {
    this.expire(nowMonotonicMs);
    return this.sessions.get(sessionKey)?.rows ?? [];
  }

  clearSession(sessionKey: string): void {
    this.sessions.delete(sessionKey);
  }

  private expire(nowMonotonicMs: number): void {
    for (const [key, session] of this.sessions) {
      if (nowMonotonicMs - session.updatedAtMonotonicMs > this.ttlMs) this.sessions.delete(key);
    }
  }

  private trim(): void {
    if (this.sessions.size <= AUTOCLICKER_TRACE_MAX_SESSIONS) return;
    const first = this.sessions.keys().next().value;
    if (first) this.sessions.delete(first);
  }
}

export function replayTraceIntervals(rows: readonly IntervalTraceRow[]): {
  readonly clientIntervals: number[];
  readonly serverIntervals: number[];
} {
  return {
    clientIntervals: rows.filter((row) => row.clientAccepted && row.clientIntervalMs != null).map((row) => row.clientIntervalMs!),
    serverIntervals: rows.filter((row) => row.serverAccepted && row.serverIntervalMs != null).map((row) => row.serverIntervalMs!),
  };
}
