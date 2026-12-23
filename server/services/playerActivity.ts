import type { ClientInputMessage, ClientMessage } from '../../shared/protocol';

const LOOK_EPSILON = 0.002;
const MOVE_EPSILON = 0.01;

export interface ActivityLook {
  readonly yaw: number;
  readonly pitch: number;
}

/**
 * Repeated idle packets, unchanged look and heartbeats are not activity.
 * Real camera motion, movement keys, mining/use holds and slot changes are.
 */
export function inputShowsActivity(
  previous: Pick<ClientInputMessage, 'forward' | 'right' | 'jump' | 'sneak' | 'sprint' | 'descend' | 'flySprint' | 'mining' | 'use' | 'selectedSlot' | 'vehicleForward' | 'yaw' | 'pitch'> | undefined,
  next: Pick<ClientInputMessage, 'forward' | 'right' | 'jump' | 'sneak' | 'sprint' | 'descend' | 'flySprint' | 'mining' | 'use' | 'selectedSlot' | 'vehicleForward' | 'yaw' | 'pitch'>,
): boolean {
  if (Math.abs(next.forward) > MOVE_EPSILON || Math.abs(next.right) > MOVE_EPSILON) return true;
  if (next.jump || next.sneak || next.sprint || next.descend || next.flySprint) return true;
  if (next.mining === true || next.use === true) return true;
  if (Math.abs(next.vehicleForward ?? 0) > MOVE_EPSILON) return true;
  if (!previous) {
    return Math.abs(next.yaw) > LOOK_EPSILON || Math.abs(next.pitch) > LOOK_EPSILON;
  }
  if (next.selectedSlot !== previous.selectedSlot) return true;
  if (Math.abs(next.yaw - previous.yaw) > LOOK_EPSILON) return true;
  if (Math.abs(next.pitch - previous.pitch) > LOOK_EPSILON) return true;
  return false;
}

const TECHNICAL_CLIENT_MESSAGES = new Set<ClientMessage['type']>([
  'join',
  'auth_link',
  'ping',
  'view',
  'pose_resync',
  'input',
  'rewarded_tool',
]);

/**
 * Technical packets never count as AFK activity by themselves.
 * `input` is decided later by `inputShowsActivity()`.
 */
export function isTechnicalClientMessage(type: ClientMessage['type']): boolean {
  return TECHNICAL_CLIENT_MESSAGES.has(type);
}
