export const AUTOCLICKER_TRACE_LIMIT = 256;
export const AUTOCLICKER_TRACE_TTL_MS = 15 * 60 * 1000;
export const AUTOCLICKER_TRACE_MAX_SESSIONS = 8;
export const AUTOCLICKER_TRACE_FORMAT = 'autoclicker-interval-trace-v1';
export const AUTOCLICKER_TRACE_MARKS = ['manual_start', 'automation_start', 'automation_end'] as const;
export type AutoclickerTraceMark = typeof AUTOCLICKER_TRACE_MARKS[number];

export interface IntervalTraceRow {
  readonly seq: number;
  readonly elapsedMs: number;
  readonly clientIntervalMs: number | null;
  readonly serverIntervalMs: number | null;
  readonly clientAccepted: boolean;
  readonly serverAccepted: boolean;
  readonly clientReason: string;
  readonly serverReason: string;
  readonly batch: boolean;
  readonly segmentStart: boolean;
  readonly evaluation: boolean;
}

export interface IntervalTraceMarker {
  readonly label: AutoclickerTraceMark;
  readonly seq: number;
  readonly elapsedMs: number;
}

export interface IntervalTraceExport {
  readonly format: typeof AUTOCLICKER_TRACE_FORMAT;
  readonly deployment: 'dev';
  readonly mode: string;
  readonly world: string;
  readonly capturedAt: 'relative-session-metadata';
  readonly sampleCount: number;
  readonly markers: readonly IntervalTraceMarker[];
  readonly rows: readonly IntervalTraceRow[];
}

interface TraceSession {
  updatedAtMonotonicMs: number;
  startedAtMonotonicMs: number;
  rows: IntervalTraceRow[];
  markers: IntervalTraceMarker[];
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

export function isAutoclickerTraceMark(value: unknown): value is AutoclickerTraceMark {
  return typeof value === 'string' && (AUTOCLICKER_TRACE_MARKS as readonly string[]).includes(value);
}

export class AutoclickerIntervalTraceStore {
  private readonly sessions = new Map<string, TraceSession>();

  constructor(
    readonly enabled: boolean,
    private readonly limit = AUTOCLICKER_TRACE_LIMIT,
    private readonly ttlMs = AUTOCLICKER_TRACE_TTL_MS,
  ) {}

  record(sessionKey: string, row: Omit<IntervalTraceRow, 'elapsedMs'> & { elapsedMs?: number }, nowMonotonicMs: number): void {
    if (!this.enabled) return;
    this.expire(nowMonotonicMs);
    const session = this.sessionFor(sessionKey, nowMonotonicMs);
    const elapsedMs = Math.max(0, nowMonotonicMs - session.startedAtMonotonicMs);
    session.updatedAtMonotonicMs = nowMonotonicMs;
    session.rows.push({ ...row, elapsedMs });
    if (session.rows.length > this.limit) session.rows.splice(0, session.rows.length - this.limit);
  }

  mark(sessionKey: string, label: AutoclickerTraceMark, seq: number, nowMonotonicMs: number): boolean {
    if (!this.enabled) return false;
    this.expire(nowMonotonicMs);
    const session = this.sessionFor(sessionKey, nowMonotonicMs);
    if (session.markers.some((marker) => marker.label === label)) return false;
    session.updatedAtMonotonicMs = nowMonotonicMs;
    session.markers.push({
      label,
      seq,
      elapsedMs: Math.max(0, nowMonotonicMs - session.startedAtMonotonicMs),
    });
    return true;
  }

  snapshot(sessionKey: string, nowMonotonicMs: number): readonly IntervalTraceRow[] {
    this.expire(nowMonotonicMs);
    return this.sessions.get(sessionKey)?.rows ?? [];
  }

  markers(sessionKey: string, nowMonotonicMs: number): readonly IntervalTraceMarker[] {
    this.expire(nowMonotonicMs);
    return this.sessions.get(sessionKey)?.markers ?? [];
  }

  exportSession(
    sessionKey: string,
    nowMonotonicMs: number,
    meta: { mode: string; world: string },
  ): IntervalTraceExport | undefined {
    this.expire(nowMonotonicMs);
    const session = this.sessions.get(sessionKey);
    if (!session) return undefined;
    return {
      format: AUTOCLICKER_TRACE_FORMAT,
      deployment: 'dev',
      mode: meta.mode,
      world: meta.world,
      capturedAt: 'relative-session-metadata',
      sampleCount: session.rows.length,
      markers: session.markers.map((marker) => ({ ...marker })),
      rows: session.rows.map((row) => ({ ...row })),
    };
  }

  clearSession(sessionKey: string): void {
    this.sessions.delete(sessionKey);
  }

  sessionCount(): number {
    return this.sessions.size;
  }

  private sessionFor(sessionKey: string, nowMonotonicMs: number): TraceSession {
    const existing = this.sessions.get(sessionKey);
    if (existing) return existing;
    const created: TraceSession = {
      updatedAtMonotonicMs: nowMonotonicMs,
      startedAtMonotonicMs: nowMonotonicMs,
      rows: [],
      markers: [],
    };
    this.sessions.set(sessionKey, created);
    this.trim();
    return created;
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
