import { AUTOCLICKER_CONFIG, type AutoclickerConfig } from './config';
import { clientTelemetryOf } from './detector';
import { usableInterval } from './intervalStats';
import type { AutoclickerClickEvent } from './types';

export const AUTOCLICKER_TRACE_LIMIT = 256;
export const AUTOCLICKER_TRACE_TTL_MS = 15 * 60 * 1000;
export const AUTOCLICKER_TRACE_MAX_SESSIONS = 8;
export const AUTOCLICKER_TRACE_FORMAT = 'autoclicker-interval-trace-v1';
export const AUTOCLICKER_TRACE_MARKS = ['manual_start', 'automation_start', 'automation_end'] as const;
export type AutoclickerTraceMark = typeof AUTOCLICKER_TRACE_MARKS[number];

export type ClientIntervalReason =
  | 'segment_start'
  | 'previous_missing'
  | 'previous_invalid'
  | 'current_missing'
  | 'current_invalid'
  | 'batch'
  | 'telemetry_jump_invalid'
  | 'below_min_interval'
  | 'above_max_interval'
  | 'accepted';

export type ServerIntervalReason =
  | 'segment_start'
  | 'batch'
  | 'ingress_burst'
  | 'above_max_interval'
  | 'accepted';

export interface IntervalTraceClick {
  readonly clientClickAtMs?: number;
  readonly clientTelemetry?: 'ok' | 'missing' | 'invalid';
  readonly receivedAtMonotonicMs: number;
  readonly batch: boolean;
}

export interface IntervalTraceRow {
  readonly seq: number;
  readonly elapsedMs: number;
  readonly clientIntervalMs: number | null;
  readonly serverIntervalMs: number | null;
  /** True only when the current event timestamp passed telemetry checks. */
  readonly clientTelemetryValid: boolean;
  /** True only when the pairwise client interval is usable by the detector. */
  readonly clientAccepted: boolean;
  readonly serverAccepted: boolean;
  readonly clientReason: ClientIntervalReason | string;
  readonly serverReason: ServerIntervalReason | string;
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

export type IntervalTraceMarkResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'disabled' | 'duplicate_marker' | 'marker_order' | 'experiment_complete' };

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

export function autoclickerTraceSessionKey(playerId: string, connectionId: string): string {
  return `${playerId}\0${connectionId}`;
}

function telemetryState(event: IntervalTraceClick): 'ok' | 'missing' | 'invalid' {
  return clientTelemetryOf(event as AutoclickerClickEvent);
}

/**
 * Pairwise client-interval classification. Telemetry validity and detector
 * usability stay separate: a jump-valid timestamp can still produce an
 * interval the detector later drops via usableInterval().
 */
export function classifyClientTraceInterval(
  previous: IntervalTraceClick | undefined,
  current: IntervalTraceClick,
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): {
  readonly clientIntervalMs: number | null;
  readonly clientTelemetryValid: boolean;
  readonly clientAccepted: boolean;
  readonly clientReason: ClientIntervalReason;
} {
  const currentTelemetryValid = telemetryState(current) === 'ok';
  if (!previous) {
    return {
      clientIntervalMs: null,
      clientTelemetryValid: currentTelemetryValid,
      clientAccepted: false,
      clientReason: 'segment_start',
    };
  }

  const previousState = telemetryState(previous);
  const currentState = telemetryState(current);
  if (previousState === 'missing') {
    return {
      clientIntervalMs: null,
      clientTelemetryValid: currentTelemetryValid,
      clientAccepted: false,
      clientReason: 'previous_missing',
    };
  }
  if (previousState === 'invalid') {
    return {
      clientIntervalMs: null,
      clientTelemetryValid: currentTelemetryValid,
      clientAccepted: false,
      clientReason: 'previous_invalid',
    };
  }
  if (currentState === 'missing') {
    return {
      clientIntervalMs: null,
      clientTelemetryValid: false,
      clientAccepted: false,
      clientReason: 'current_missing',
    };
  }
  if (currentState === 'invalid') {
    return {
      clientIntervalMs: null,
      clientTelemetryValid: false,
      clientAccepted: false,
      clientReason: 'current_invalid',
    };
  }
  if (previous.batch || current.batch) {
    const raw = previous.clientClickAtMs != null && current.clientClickAtMs != null
      ? current.clientClickAtMs - previous.clientClickAtMs
      : null;
    return {
      clientIntervalMs: raw,
      clientTelemetryValid: true,
      clientAccepted: false,
      clientReason: 'batch',
    };
  }

  const previousAt = previous.clientClickAtMs;
  const currentAt = current.clientClickAtMs;
  if (previousAt == null || currentAt == null) {
    return {
      clientIntervalMs: null,
      clientTelemetryValid: currentTelemetryValid,
      clientAccepted: false,
      clientReason: previousAt == null ? 'previous_missing' : 'current_missing',
    };
  }

  const clientIntervalMs = currentAt - previousAt;
  if (clientIntervalMs < 0 || clientIntervalMs > config.maxClientJumpMs) {
    return {
      clientIntervalMs,
      clientTelemetryValid: true,
      clientAccepted: false,
      clientReason: 'telemetry_jump_invalid',
    };
  }
  if (clientIntervalMs < config.minIntervalMs) {
    return {
      clientIntervalMs,
      clientTelemetryValid: true,
      clientAccepted: false,
      clientReason: 'below_min_interval',
    };
  }
  if (!usableInterval(clientIntervalMs, config)) {
    return {
      clientIntervalMs,
      clientTelemetryValid: true,
      clientAccepted: false,
      clientReason: 'above_max_interval',
    };
  }
  return {
    clientIntervalMs,
    clientTelemetryValid: true,
    clientAccepted: true,
    clientReason: 'accepted',
  };
}

export function classifyServerTraceInterval(
  previous: IntervalTraceClick | undefined,
  current: IntervalTraceClick,
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): {
  readonly serverIntervalMs: number | null;
  readonly serverAccepted: boolean;
  readonly serverReason: ServerIntervalReason;
} {
  if (!previous) {
    return { serverIntervalMs: null, serverAccepted: false, serverReason: 'segment_start' };
  }
  const serverIntervalMs = current.receivedAtMonotonicMs - previous.receivedAtMonotonicMs;
  if (previous.batch || current.batch) {
    return { serverIntervalMs, serverAccepted: false, serverReason: 'batch' };
  }
  if (serverIntervalMs < config.minIntervalMs) {
    return { serverIntervalMs, serverAccepted: false, serverReason: 'ingress_burst' };
  }
  if (!usableInterval(serverIntervalMs, config)) {
    return { serverIntervalMs, serverAccepted: false, serverReason: 'above_max_interval' };
  }
  return { serverIntervalMs, serverAccepted: true, serverReason: 'accepted' };
}

export function buildIntervalTraceRow(
  previous: IntervalTraceClick | undefined,
  current: IntervalTraceClick,
  extras: { readonly seq: number; readonly evaluation: boolean },
  config: AutoclickerConfig = AUTOCLICKER_CONFIG,
): Omit<IntervalTraceRow, 'elapsedMs'> {
  const client = classifyClientTraceInterval(previous, current, config);
  const server = classifyServerTraceInterval(previous, current, config);
  return {
    seq: extras.seq,
    clientIntervalMs: client.clientIntervalMs,
    serverIntervalMs: server.serverIntervalMs,
    clientTelemetryValid: client.clientTelemetryValid,
    clientAccepted: client.clientAccepted,
    serverAccepted: server.serverAccepted,
    clientReason: client.clientReason,
    serverReason: server.serverReason,
    batch: current.batch,
    segmentStart: !previous,
    evaluation: extras.evaluation,
  };
}

function markerOrderError(
  existing: readonly IntervalTraceMarker[],
  label: AutoclickerTraceMark,
): IntervalTraceMarkResult | undefined {
  if (existing.some((marker) => marker.label === label)) {
    return { ok: false, reason: 'duplicate_marker' };
  }
  if (existing.some((marker) => marker.label === 'automation_end')) {
    return { ok: false, reason: 'experiment_complete' };
  }
  if (label === 'manual_start' && existing.some((marker) => marker.label === 'automation_start')) {
    return { ok: false, reason: 'marker_order' };
  }
  if (label === 'automation_end' && !existing.some((marker) => marker.label === 'automation_start')) {
    return { ok: false, reason: 'marker_order' };
  }
  return undefined;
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

  mark(sessionKey: string, label: AutoclickerTraceMark, seq: number, nowMonotonicMs: number): IntervalTraceMarkResult {
    if (!this.enabled) return { ok: false, reason: 'disabled' };
    this.expire(nowMonotonicMs);
    const session = this.sessionFor(sessionKey, nowMonotonicMs);
    const orderError = markerOrderError(session.markers, label);
    if (orderError) return orderError;
    session.updatedAtMonotonicMs = nowMonotonicMs;
    session.markers.push({
      label,
      seq,
      elapsedMs: Math.max(0, nowMonotonicMs - session.startedAtMonotonicMs),
    });
    return { ok: true };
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

  hasSession(sessionKey: string, nowMonotonicMs: number): boolean {
    this.expire(nowMonotonicMs);
    return this.sessions.has(sessionKey);
  }

  /**
   * Latest remaining session for a player. Used only after disconnect so a
   * live reconnect cannot accidentally export the previous connection.
   */
  latestSessionKeyForPlayer(playerId: string, nowMonotonicMs: number): string | undefined {
    this.expire(nowMonotonicMs);
    const prefix = `${playerId}\0`;
    let bestKey: string | undefined;
    let bestUpdated = Number.NEGATIVE_INFINITY;
    for (const [key, session] of this.sessions) {
      if (!key.startsWith(prefix)) continue;
      if (session.updatedAtMonotonicMs >= bestUpdated) {
        bestUpdated = session.updatedAtMonotonicMs;
        bestKey = key;
      }
    }
    return bestKey;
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
    while (this.sessions.size > AUTOCLICKER_TRACE_MAX_SESSIONS) {
      const first = this.sessions.keys().next().value;
      if (!first) break;
      this.sessions.delete(first);
    }
  }
}

export function replayTraceIntervals(rows: readonly IntervalTraceRow[]): {
  readonly clientIntervals: number[];
  readonly serverIntervals: number[];
} {
  return {
    clientIntervals: rows
      .filter((row) => (
        row.clientAccepted
        && row.clientIntervalMs != null
        && usableInterval(row.clientIntervalMs)
      ))
      .map((row) => row.clientIntervalMs!),
    serverIntervals: rows
      .filter((row) => (
        row.serverAccepted
        && row.serverIntervalMs != null
        && usableInterval(row.serverIntervalMs)
      ))
      .map((row) => row.serverIntervalMs!),
  };
}
