import { describe, expect, it } from 'vitest';
import {
  EVENT_CHEST_BAR_RADIUS,
  eventChestBarLabel,
  eventChestBarProgress,
  eventChestBarVisible,
} from '../shared/eventChestBar';
import { parseServerMessage } from '../shared/protocol';

describe('event chest bar', () => {
  it('drains from the warning or unlock window and formats chest coordinates', () => {
    expect(eventChestBarProgress(0, 1000, 0)).toBe(1);
    expect(eventChestBarProgress(0, 1000, 500)).toBe(0.5);
    expect(eventChestBarProgress(0, 1000, 1000)).toBe(0);
    expect(eventChestBarProgress(0, 1000, 1500)).toBe(0);
    expect(eventChestBarLabel(undefined)).toBe('Сундук события');
    expect(eventChestBarLabel({ x: 40.8, y: 68.2, z: -12.1 })).toBe('Сундук события - 40 68 -13');
  });

  it('shows the bar only inside 100 blocks of the admin point', () => {
    const origin = { x: 0, y: 70, z: 0 };
    expect(EVENT_CHEST_BAR_RADIUS).toBe(100);
    expect(eventChestBarVisible({ x: 60, y: 70, z: 80 }, origin)).toBe(true);
    expect(eventChestBarVisible({ x: 100, y: 70, z: 0 }, origin)).toBe(true);
    expect(eventChestBarVisible({ x: 101, y: 70, z: 0 }, origin)).toBe(false);
  });

  it('parses the server bar payload and rejects a broken one', () => {
    expect(parseServerMessage({ type: 'event_chest_bar', bar: null })).toEqual({
      type: 'event_chest_bar',
      bar: null,
    });
    expect(parseServerMessage({
      type: 'event_chest_bar',
      bar: {
        phase: 'locked',
        origin: { x: 1, y: 2, z: 3 },
        chest: { x: 4, y: 5, z: 6 },
        startsAt: 10,
        endsAt: 20,
        serverNow: 12,
      },
    })).toMatchObject({ type: 'event_chest_bar', bar: { phase: 'locked', chest: { x: 4, y: 5, z: 6 } } });
    expect(parseServerMessage({ type: 'event_chest_bar', bar: { phase: 'warning' } })).toEqual({
      error: 'event_chest_bar invalid',
    });
  });
});
