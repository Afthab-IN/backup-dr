/** Plain-English formatting for durations, ages and Eastern dates. */
import { DAY } from './org';

const TZ = 'America/New_York';

/** 45 -> "45m", 240 -> "4h", 580 -> "9h 40m", 3000 -> "2d 2h". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes)) return 'never';
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  if (m < 48 * 60) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? `${h}h ${rest}m` : `${h}h`;
  }
  const d = Math.floor(m / (24 * 60));
  const h = Math.round((m - d * 24 * 60) / 60);
  if (h === 24) return `${d + 1}d`;
  return h ? `${d}d ${h}h` : `${d}d`;
}

/** Whole days between two instants, never negative. */
export function daysBetween(from: number, to: number): number {
  return Math.max(0, Math.floor((to - from) / DAY));
}

/** "today", "1 day", "38 days", "14 months". */
export function formatAge(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return '1 day';
  if (days < 548) return `${days} days`;
  return `${Math.round(days / 30.44)} months`;
}

const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const shortFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "12 Nov 2026" in Eastern time. */
export function formatDate(at: number): string {
  return dateFmt.format(at);
}

/** "12 Nov" in Eastern time. */
export function formatShortDate(at: number): string {
  return shortFmt.format(at);
}

/** "09:00" in Eastern time. */
export function formatTime(at: number): string {
  return timeFmt.format(at);
}

export interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** The Eastern wall-clock reading of an instant. */
export function easternParts(at: number): WallClock {
  const get = (type: string) => Number(partsFmt.formatToParts(at).find((p) => p.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

/** "2026-12-31" for the Eastern calendar day of an instant. */
export function isoDay(at: number): string {
  const p = easternParts(at);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * The instant for an Eastern wall-clock time. Works across both daylight saving changes by
 * correcting the guess with the offset the time zone database reports for it.
 */
export function easternInstant(year: number, month: number, day: number, hour = 9, minute = 0): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let at = guess + 5 * 3_600_000;
  for (let i = 0; i < 2; i++) {
    const p = easternParts(at);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    at += guess - shown;
  }
  return at;
}

/** Parse "2027-01-12" as 09:00 Eastern on that day. Returns null for anything else. */
export function parseIsoDay(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const at = easternInstant(y, mo, d, 9, 0);
  return isoDay(at) === value.trim() ? at : null;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
