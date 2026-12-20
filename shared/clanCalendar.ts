/** Clan day/week keys. Callers pass an explicit IANA zone; host locale is never used. */

export interface ClanClockParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

export function normalizeClanTimeZone(raw: string | undefined, fallback = 'Europe/Moscow'): string {
  const value = (raw ?? fallback).trim();
  if (!value) return fallback;
  if (value === 'utc' || value === 'UTC') return 'UTC';
  try {
    formatterFor(value);
    return value;
  } catch {
    return fallback;
  }
}

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function clanClockParts(atMs: number, timeZone: string): ClanClockParts {
  const zone = normalizeClanTimeZone(timeZone);
  if (zone === 'UTC') {
    const date = new Date(atMs);
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth(),
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
    };
  }
  const named: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const part of formatterFor(zone).formatToParts(new Date(atMs))) {
    named[part.type] = part.value;
  }
  return {
    year: Number(named.year),
    month: Number(named.month) - 1,
    day: Number(named.day),
    hour: Number(named.hour),
    minute: Number(named.minute),
    second: Number(named.second),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function clanDayKey(atMs: number, timeZone: string): string {
  const parts = clanClockParts(atMs, timeZone);
  return `${parts.year}-${pad(parts.month + 1)}-${pad(parts.day)}`;
}

function utcNoonMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month, day, 12, 0, 0, 0);
}

/** Monday date key of the clan week that contains `atMs`. */
export function clanWeekKey(atMs: number, timeZone: string): string {
  const parts = clanClockParts(atMs, timeZone);
  const weekday = new Date(utcNoonMs(parts.year, parts.month, parts.day)).getUTCDay();
  const daysFromMonday = (weekday + 6) % 7;
  const monday = new Date(utcNoonMs(parts.year, parts.month, parts.day - daysFromMonday));
  return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
}

export function previousClanWeekKey(weekKey: string): string {
  const [year = 1970, month = 1, day = 1] = weekKey.split('-').map(Number);
  const previous = new Date(utcNoonMs(year, month - 1, day - 7));
  return `${previous.getUTCFullYear()}-${pad(previous.getUTCMonth() + 1)}-${pad(previous.getUTCDate())}`;
}

export function nextClanWeekKey(weekKey: string): string {
  const [year = 1970, month = 1, day = 1] = weekKey.split('-').map(Number);
  const next = new Date(utcNoonMs(year, month - 1, day + 7));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function clanWeekKeysBetween(fromWeekKey: string, toWeekKey: string): string[] {
  const keys: string[] = [];
  let cursor = fromWeekKey;
  for (let i = 0; i < 520 && cursor !== toWeekKey; i += 1) {
    keys.push(cursor);
    cursor = nextClanWeekKey(cursor);
  }
  return keys;
}
