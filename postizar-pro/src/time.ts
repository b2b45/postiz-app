import { DeskError } from './errors.ts';

function part(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes
): string {
  return parts.find((p) => p.type === type)?.value || '';
}

/** Minutes to add to UTC to get the wall clock in `timeZone` at that instant. */
function offsetAt(timeZone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  let hour = Number(part(parts, 'hour'));
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(
    Number(part(parts, 'year')),
    Number(part(parts, 'month')) - 1,
    Number(part(parts, 'day')),
    hour,
    Number(part(parts, 'minute')),
    Number(part(parts, 'second'))
  );
  return asUtc - utcMs;
}

/** Wall clock `YYYY-MM-DDTHH:mm:ss` in `timeZone`, as a UTC ISO string. */
export function zonedTimeToUtc(wall: string, timeZone: string): string {
  const match = wall.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (!match) throw new DeskError('Use a date like 2026-12-10 09:00.');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || '0');
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  let utc = guess - offsetAt(timeZone, guess);
  utc = guess - offsetAt(timeZone, utc);
  const date = new Date(utc);
  if (Number.isNaN(date.getTime())) {
    throw new DeskError('That date is not valid.');
  }
  return date.toISOString();
}

/**
 * Accept an ISO instant (with Z or an offset) or a wall time in `timeZone`.
 * Returns a UTC ISO string.
 */
export function parseWhen(input: string, timeZone: string): string {
  const raw = input.trim();
  if (!raw) throw new DeskError('A date and time is required.');
  if (/[zZ]$/.test(raw) || /[+-]\d{2}:\d{2}$/.test(raw)) {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      throw new DeskError('That date is not valid.');
    }
    return date.toISOString();
  }
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (!match) throw new DeskError('Use a date like 2026-12-10 09:00.');
  return zonedTimeToUtc(`${match[1]}T${match[2]}:00`, timeZone);
}

export function formatWhen(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-AU', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatDay(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-AU', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** `YYYY-MM-DDTHH:mm` in the zone, for the change form. */
export function wallInZone(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  let hour = part(parts, 'hour');
  if (hour === '24') hour = '00';
  return `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')}T${hour}:${part(parts, 'minute')}`;
}

export function weekRange(now: Date): { start: string; end: string } {
  const end = now;
  const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  return { start: start.toISOString(), end: end.toISOString() };
}
