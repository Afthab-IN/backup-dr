import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  easternInstant,
  easternParts,
  formatAge,
  formatDate,
  formatDuration,
  isoDay,
  parseIsoDay,
  plural,
} from './format';
import { DAY, DEMO_NOW } from './org';

describe('formatDuration', () => {
  it('uses the largest sensible units', () => {
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(240)).toBe('4h');
    expect(formatDuration(580)).toBe('9h 40m');
    expect(formatDuration(50 * 60)).toBe('2d 2h');
  });
  it('shows zero as zero', () => {
    expect(formatDuration(0)).toMatch(/^0/);
  });
});

describe('dates on the Eastern wall clock', () => {
  it('the demo clock is 09:00 on 31 December 2026 in Asheville', () => {
    expect(easternParts(DEMO_NOW)).toMatchObject({ year: 2026, month: 12, day: 31, hour: 9, minute: 0 });
    expect(isoDay(DEMO_NOW)).toBe('2026-12-31');
    expect(formatDate(DEMO_NOW)).toBe('31 Dec 2026');
  });

  it('builds instants across both daylight saving changes', () => {
    for (const [y, m, d] of [
      [2027, 3, 14],
      [2027, 3, 15],
      [2027, 11, 7],
      [2027, 7, 1],
    ] as const) {
      const at = easternInstant(y, m, d, 18, 0);
      expect(easternParts(at)).toMatchObject({ year: y, month: m, day: d, hour: 18, minute: 0 });
    }
  });

  it('parses ISO days and rejects impossible ones', () => {
    const at = parseIsoDay('2027-01-12');
    expect(at).not.toBeNull();
    expect(isoDay(at as number)).toBe('2027-01-12');
    expect(parseIsoDay('2027-02-30')).toBeNull();
    expect(parseIsoDay('12/01/2027')).toBeNull();
    expect(parseIsoDay('')).toBeNull();
  });

  it('counts whole days and words ages plainly', () => {
    expect(daysBetween(DEMO_NOW - 3 * DAY, DEMO_NOW)).toBe(3);
    expect(formatAge(0)).toBe('today');
    expect(formatAge(1)).toBe('1 day');
    expect(formatAge(400)).toBe('400 days');
    expect(plural(1, 'test')).toBe('1 test');
    expect(plural(2, 'copy', 'copies')).toBe('2 copies');
  });
});
