export interface RemotePresenceState {
  readonly afk: boolean;
  readonly connectionLost: boolean;
  readonly tick?: number;
}

export interface RemotePresenceFields {
  readonly afk?: boolean;
  readonly connectionLost?: boolean;
}

/**
 * Last authoritative AFK / Connection Lost per remote player.
 * Presence events can arrive before RemotePlayerView exists, and movement
 * snapshots are not allowed to invent a false value from a missing field.
 */
export class RemotePresenceCache {
  private readonly states = new Map<string, RemotePresenceState>();

  remember(
    playerId: string,
    afk: boolean,
    connectionLost: boolean,
    tick?: number,
  ): RemotePresenceState | undefined {
    const previous = this.states.get(playerId);
    if (isStale(previous, tick)) return undefined;
    const next: RemotePresenceState = {
      afk,
      connectionLost,
      ...(tick !== undefined ? { tick } : previous?.tick !== undefined ? { tick: previous.tick } : {}),
    };
    this.states.set(playerId, next);
    return next;
  }

  rememberSnapshot(
    playerId: string,
    snapshot: RemotePresenceFields,
    tick?: number,
  ): RemotePresenceState | undefined {
    const hasAfk = typeof snapshot.afk === 'boolean';
    const hasLost = typeof snapshot.connectionLost === 'boolean';
    const previous = this.states.get(playerId);
    if (!hasAfk && !hasLost) return previous;
    if (isStale(previous, tick)) return previous;
    return this.remember(
      playerId,
      hasAfk ? snapshot.afk === true : previous?.afk === true,
      hasLost ? snapshot.connectionLost === true : previous?.connectionLost === true,
      tick,
    );
  }

  get(playerId: string): RemotePresenceState | undefined {
    return this.states.get(playerId);
  }

  delete(playerId: string): void {
    this.states.delete(playerId);
  }

  clear(): void {
    this.states.clear();
  }
}

export function snapshotHasPresence(snapshot: RemotePresenceFields): boolean {
  return typeof snapshot.afk === 'boolean' || typeof snapshot.connectionLost === 'boolean';
}

/** Keep an earlier presence event; seed from spawn info only when the cache is empty. */
export function seedRemotePresence(
  cache: RemotePresenceCache,
  playerId: string,
  info?: RemotePresenceFields,
): RemotePresenceState | undefined {
  if (info && !cache.get(playerId)) cache.rememberSnapshot(playerId, info);
  return cache.get(playerId);
}

function isStale(previous: RemotePresenceState | undefined, tick?: number): boolean {
  return previous?.tick !== undefined && tick !== undefined && tick < previous.tick;
}
