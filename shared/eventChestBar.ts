/** Players see the event chest bar inside this 3D radius of the admin point. */
export const EVENT_CHEST_BAR_RADIUS = 100;

export type EventChestBarPhase = 'warning' | 'locked';

export interface EventChestBarPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface EventChestBarSnapshot {
  readonly phase: EventChestBarPhase;
  readonly origin: EventChestBarPoint;
  readonly startsAt: number;
  readonly endsAt: number;
  readonly serverNow: number;
  readonly chest?: EventChestBarPoint;
}

export function eventChestBarLabel(chest: EventChestBarPoint | undefined): string {
  if (!chest) return 'Сундук события';
  return `Сундук события - ${Math.floor(chest.x)} ${Math.floor(chest.y)} ${Math.floor(chest.z)}`;
}

/** Remaining fraction of the current phase. 1 at the start, 0 at the end. */
export function eventChestBarProgress(startsAt: number, endsAt: number, now: number): number {
  const span = endsAt - startsAt;
  if (!(span > 0) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.min(1, (endsAt - now) / span));
}

export function eventChestBarVisible(
  player: EventChestBarPoint,
  origin: EventChestBarPoint,
  radius = EVENT_CHEST_BAR_RADIUS,
): boolean {
  if (!Number.isFinite(radius) || radius < 0) return false;
  const dx = player.x - origin.x;
  const dy = player.y - origin.y;
  const dz = player.z - origin.z;
  return dx * dx + dy * dy + dz * dz <= radius * radius;
}

export function parseEventChestBarPoint(value: unknown): EventChestBarPoint | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const point = value as Record<string, unknown>;
  if (![point.x, point.y, point.z].every((axis) => typeof axis === 'number' && Number.isFinite(axis))) {
    return undefined;
  }
  return { x: point.x as number, y: point.y as number, z: point.z as number };
}
