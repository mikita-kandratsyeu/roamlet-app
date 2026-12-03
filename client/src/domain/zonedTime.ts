const ZONE_NAME = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/;

function validLocal(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}:00.000Z`);
  if (!Number.isFinite(time) || Number(value.slice(0, 4)) < 1) return false;
  return new Date(time).toISOString().slice(0, 16) === value;
}

export interface ZonedClock {
  local: string;
  offsetMinutes: number;
}

export function validTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || timeZone.length > 100 || !ZONE_NAME.test(timeZone))
    return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function deviceTimeZone(): string | undefined {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return validTimeZone(timeZone) ? timeZone : undefined;
  } catch {
    return undefined;
  }
}

export function formatUtcOffset(offsetMinutes: number): string {
  const minutes = Math.trunc(offsetMinutes);
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
}

function formatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    era: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function wallUtc(instant: number, format: Intl.DateTimeFormat): number | null {
  const parts = format.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find((item) => item.type === type)?.value;
    return value === undefined ? Number.NaN : Number(value);
  };
  const year = part('year');
  const month = part('month');
  const day = part('day');
  const hour = part('hour');
  const minute = part('minute');
  const second = part('second');
  if (![year, month, day, hour, minute, second].every(Number.isFinite)) return null;
  const era = parts.find((item) => item.type === 'era')?.value;
  const date = new Date(0);
  date.setUTCFullYear(era === 'BC' ? 1 - year : year, month - 1, day);
  date.setUTCHours(hour, minute, second);
  return Number.isFinite(date.getTime()) ? date.getTime() : null;
}

/** The single instant for a wall clock in an IANA timezone.
 * A skipped spring-forward time is `missing`. A repeated fall-back time is `ambiguous`.
 */
function resolveInstant(local: string, timeZone: string): number | 'missing' | 'ambiguous' | null {
  if (!validLocal(local) || !validTimeZone(timeZone)) return null;
  const wall = Date.parse(`${local}:00Z`);
  const format = formatter(timeZone);
  const offsets = new Set<number>();
  for (let hour = -48; hour <= 48; hour++) {
    const instant = wall + hour * 3_600_000;
    const shown = wallUtc(instant, format);
    if (shown !== null) offsets.add(shown - instant);
  }
  const candidates = [...offsets]
    .map((offset) => wall - offset)
    .filter((instant) => wallUtc(instant, format) === wall);
  if (candidates.length === 0) return 'missing';
  if (candidates.length !== 1) return 'ambiguous';
  return candidates[0];
}

function clockAt(instant: number, timeZone: string): ZonedClock | null {
  if (!validTimeZone(timeZone) || !Number.isFinite(new Date(instant).getTime())) return null;
  const localWall = wallUtc(instant, formatter(timeZone));
  if (localWall === null) return null;
  const local = new Date(localWall).toISOString().slice(0, 16);
  if (!validLocal(local)) return null;
  return { local, offsetMinutes: Math.round((localWall - instant) / 60_000) };
}

/** Add elapsed seconds and return the wall clock after a daylight-saving transition. */
export function addZonedSeconds(
  departure: string,
  seconds: number,
  timeZone: string,
): ZonedClock | 'missing' | 'ambiguous' | null {
  return shiftZonedSeconds(departure, seconds, timeZone, 1);
}

/** Subtract elapsed seconds; display the minute at or before the resulting instant. */
export function subtractZonedSeconds(deadline: string, seconds: number, timeZone: string) {
  return shiftZonedSeconds(deadline, seconds, timeZone, -1);
}

function shiftZonedSeconds(local: string, seconds: number, timeZone: string, direction: 1 | -1) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const instant = resolveInstant(local, timeZone);
  if (typeof instant !== 'number') return instant;
  return clockAt(instant + direction * Math.round(seconds * 1000), timeZone);
}

/** Hour key `YYYY-MM-DDTHH:00` for a wall clock after it is read in `fromTimeZone`. */
export function zonedHour(local: string, fromTimeZone: string, toTimeZone: string): string | null {
  const instant = resolveInstant(local, fromTimeZone);
  if (typeof instant !== 'number') return null;
  const clock = clockAt(instant, toTimeZone);
  return clock ? `${clock.local.slice(0, 13)}:00` : null;
}
