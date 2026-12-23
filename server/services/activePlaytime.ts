import { AFK_AFTER_MS } from '../../shared/playerLifecycle';

export const ACTIVE_PLAY_AFK_MS = AFK_AFTER_MS;
export const ACTIVE_PLAY_MOVE_WINDOW_MS = 1_000;
export const ACTIVE_PLAY_MOVE_HORIZONTAL = 0.6;
export const ACTIVE_PLAY_TELEPORT_HORIZONTAL = 12;
export const ACTIVE_PLAY_FLUSH_MS = 15_000;

export interface ActivePlaySample {
  readonly now: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly onGround: boolean;
  readonly steered: boolean;
  readonly dead: boolean;
  readonly connected: boolean;
  readonly epoch: number;
  readonly miningProgress: number;
  readonly spectator?: boolean;
  readonly creative?: boolean;
  readonly action?: boolean;
}

/**
 * Independent wall-clock active-play clock.
 * Referral InviteeActivityClock stays unchanged; this copy has no 3h referral cap.
 */
export class ActivePlayClock {
  pendingMs = 0;
  lastAccountedAt: number;
  lastMeaningfulAt: number | null = null;
  private lastX: number | null = null;
  private windowStartedAt: number;
  private windowOriginX = 0;
  private windowOriginY = 0;
  private windowOriginZ = 0;
  private steeredInWindow = false;
  private epoch: number | null = null;
  private miningProgress: number | null = null;
  private windowOpen = false;

  constructor(now: number) {
    this.lastAccountedAt = now;
    this.windowStartedAt = now;
  }

  get pendingSeconds(): number {
    return Math.floor(this.pendingMs / 1000);
  }

  takePendingSeconds(): number {
    const seconds = this.pendingSeconds;
    this.pendingMs -= seconds * 1000;
    return seconds;
  }

  takeRemainderMs(): number {
    const remainder = this.pendingMs;
    this.pendingMs = 0;
    return remainder;
  }

  addPendingMs(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.pendingMs += ms;
  }

  mark(now: number): void {
    if (!Number.isFinite(now)) return;
    this.accrue(now);
    this.lastMeaningfulAt = now;
  }

  observe(sample: ActivePlaySample): void {
    if (!Number.isFinite(sample.now)) return;
    if (!sample.connected || sample.dead || sample.spectator || sample.creative) {
      this.park(sample);
      return;
    }
    const teleported = this.epoch !== null && sample.epoch !== this.epoch;
    this.epoch = sample.epoch;
    if (teleported) this.openWindow(sample);
    const miningAdvanced = this.miningProgress !== null && sample.miningProgress > this.miningProgress + 0.001;
    this.miningProgress = sample.miningProgress;
    const moved = teleported ? false : this.consumeMovement(sample);
    const fresh = sample.action === true || miningAdvanced || moved;
    this.accrue(sample.now);
    if (fresh) this.lastMeaningfulAt = sample.now;
  }

  private park(sample: ActivePlaySample): void {
    this.lastAccountedAt = sample.now;
    this.epoch = sample.epoch;
    this.miningProgress = sample.miningProgress;
    this.openWindow(sample);
  }

  private openWindow(sample: ActivePlaySample): void {
    this.windowOpen = true;
    this.windowStartedAt = sample.now;
    this.windowOriginX = sample.x;
    this.windowOriginY = sample.y;
    this.windowOriginZ = sample.z;
    this.steeredInWindow = false;
    this.lastX = sample.x;
  }

  private consumeMovement(sample: ActivePlaySample): boolean {
    if (!this.windowOpen || this.lastX === null) {
      this.openWindow(sample);
      this.steeredInWindow = sample.steered;
      return false;
    }
    if (sample.steered) this.steeredInWindow = true;
    const elapsed = sample.now - this.windowStartedAt;
    if (elapsed < ACTIVE_PLAY_MOVE_WINDOW_MS) return false;
    const dx = sample.x - this.windowOriginX;
    const dy = sample.y - this.windowOriginY;
    const dz = sample.z - this.windowOriginZ;
    const horizontal = Math.hypot(dx, dz);
    const falling = !sample.onGround && Math.abs(dy) > 0.75 && horizontal < 0.35;
    const teleported = horizontal >= ACTIVE_PLAY_TELEPORT_HORIZONTAL;
    const meaningful = this.steeredInWindow && !falling && !teleported && horizontal >= ACTIVE_PLAY_MOVE_HORIZONTAL;
    this.openWindow(sample);
    return meaningful;
  }

  private accrue(now: number): void {
    if (now < this.lastAccountedAt) {
      this.lastAccountedAt = now;
      return;
    }
    const elapsed = now - this.lastAccountedAt;
    let credit = 0;
    if (this.lastMeaningfulAt !== null) {
      const creditUntil = this.lastMeaningfulAt + ACTIVE_PLAY_AFK_MS;
      if (this.lastAccountedAt < creditUntil) {
        credit = Math.min(elapsed, creditUntil - this.lastAccountedAt);
      }
    }
    if (credit > 0) this.pendingMs += credit;
    this.lastAccountedAt = now;
  }
}

interface SessionClock {
  connectionId: string;
  clock: ActivePlayClock;
}

export class ActivePlaytimeTracker {
  private readonly sessions = new Map<string, SessionClock>();

  own(playerId: string, connectionId: string, now: number): void {
    const current = this.sessions.get(playerId);
    if (current && current.connectionId === connectionId) return;
    this.sessions.set(playerId, { connectionId, clock: new ActivePlayClock(now) });
  }

  release(playerId: string, connectionId?: string): number {
    const current = this.sessions.get(playerId);
    if (!current) return 0;
    if (connectionId && current.connectionId !== connectionId) return 0;
    const seconds = current.clock.takePendingSeconds();
    this.sessions.delete(playerId);
    return seconds;
  }

  mark(playerId: string, connectionId: string, now: number): void {
    const current = this.sessions.get(playerId);
    if (!current || current.connectionId !== connectionId) return;
    current.clock.mark(now);
  }

  observe(playerId: string, connectionId: string, sample: ActivePlaySample): void {
    const current = this.sessions.get(playerId);
    if (!current || current.connectionId !== connectionId) return;
    current.clock.observe(sample);
  }

  flush(playerId: string, connectionId: string): number {
    const current = this.sessions.get(playerId);
    if (!current || current.connectionId !== connectionId) return 0;
    return current.clock.takePendingSeconds();
  }

  takeRemainderMs(playerId: string, connectionId: string): number {
    const current = this.sessions.get(playerId);
    if (!current || current.connectionId !== connectionId) return 0;
    return current.clock.takeRemainderMs();
  }

  pendingMs(playerId: string, connectionId: string): number {
    const current = this.sessions.get(playerId);
    if (!current || current.connectionId !== connectionId) return 0;
    return current.clock.pendingMs;
  }

  addPendingMs(playerId: string, connectionId: string, ms: number): void {
    const current = this.sessions.get(playerId);
    if (!current || current.connectionId !== connectionId) return;
    current.clock.addPendingMs(ms);
  }

  flushAll(): Array<{ playerId: string; seconds: number }> {
    const flushed: Array<{ playerId: string; seconds: number }> = [];
    for (const [playerId, session] of this.sessions) {
      const seconds = session.clock.takePendingSeconds();
      if (seconds > 0) flushed.push({ playerId, seconds });
    }
    return flushed;
  }
}
