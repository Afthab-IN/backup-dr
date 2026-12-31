import { describe, expect, it } from 'vitest';
import { easternParts, isoDay } from './format';
import { DAY, DEMO_NOW } from './org';
import { seedSchedule, seedSystems, seedTests } from './seed';
import {
  calendarWeeks,
  draftToTest,
  dueList,
  emptyDraft,
  nextId,
  suggestTestDate,
  validateDraft,
  validateSchedule,
  validateTargets,
} from './testing';
import { sys } from './testkit';

const now = DEMO_NOW;
const s = sys('ehr');

describe('recording a test result', () => {
  const good = { ...emptyDraft(s, now), restoreMinutes: 120, evidence: 'Ticket IT-9' };

  it('accepts a complete pass', () => {
    expect(validateDraft(good, s, now)).toEqual({});
  });

  it('a pass needs evidence and a time; a failure needs a note', () => {
    expect(validateDraft({ ...good, evidence: ' ' }, s, now).evidence).toBeDefined();
    expect(validateDraft({ ...good, restoreMinutes: null }, s, now).restoreMinutes).toBeDefined();
    expect(validateDraft({ ...good, result: 'fail', notes: '' }, s, now).notes).toBeDefined();
    expect(
      validateDraft({ ...good, result: 'fail', restoreMinutes: null, notes: 'Queue was empty.' }, s, now),
    ).toEqual({});
  });

  it('refuses future dates, odd numbers, foreign copies and self-witnessing', () => {
    expect(validateDraft({ ...good, performedAt: now + DAY }, s, now).performedAt).toBeDefined();
    expect(validateDraft({ ...good, restoreMinutes: 1.5 }, s, now).restoreMinutes).toBeDefined();
    expect(validateDraft({ ...good, restoreMinutes: -3 }, s, now).restoreMinutes).toBeDefined();
    expect(validateDraft({ ...good, copyId: 'not-ours' }, s, now).copyId).toBeDefined();
    expect(validateDraft({ ...good, witnessId: good.testerId }, s, now).witnessId).toBeDefined();
  });

  it('turns evidence lines into a list', () => {
    const t = draftToTest({ ...good, evidence: 'Ticket 1\n\n  Hash check  \n' }, 'RT-500');
    expect(t.evidence).toEqual(['Ticket 1', 'Hash check']);
    expect(t.id).toBe('RT-500');
  });

  it('numbers new records after the highest existing one', () => {
    expect(nextId('RT', ['RT-001', 'RT-099', 'RT-010'])).toBe('RT-100');
    expect(nextId('ST', [], 2)).toBe('ST-01');
  });
});

describe('booking and targets', () => {
  it('bookings must be from today and within a year', () => {
    const base = { systemId: 'ehr', type: 'full-restore' as const, ownerId: 'tbrennan', note: '' };
    expect(validateSchedule({ ...base, dueAt: now + 10 * DAY }, now)).toEqual({});
    expect(validateSchedule({ ...base, dueAt: now - DAY }, now).dueAt).toBeDefined();
    expect(validateSchedule({ ...base, dueAt: now + 400 * DAY }, now).dueAt).toBeDefined();
    expect(validateSchedule({ ...base, dueAt: null }, now).dueAt).toBeDefined();
  });

  it('suggests a weekday evening after hours, before the proof runs out', () => {
    const at = suggestTestDate(now, now + 30 * DAY);
    expect(at).toBeGreaterThan(now);
    expect(at).toBeLessThan(now + 30 * DAY);
    expect(easternParts(at).hour).toBe(18);
  });

  it('targets have sane bounds', () => {
    expect(validateTargets({ tier: 1, rtoMinutes: 240, rpoMinutes: 60, ownerId: 'tbrennan' })).toEqual({});
    expect(
      validateTargets({ tier: 1, rtoMinutes: 5, rpoMinutes: 60, ownerId: 'tbrennan' }).rtoMinutes,
    ).toBeDefined();
    expect(validateTargets({ tier: 1, rtoMinutes: NaN, rpoMinutes: 60, ownerId: 'x' })).toMatchObject({
      rtoMinutes: expect.any(String),
      ownerId: expect.any(String),
    });
  });
});

describe('what needs a test', () => {
  const due = dueList(seedSystems(), seedTests(), seedSchedule(), now);

  it('lists never-proven systems and flags bookings that come too late', () => {
    expect(due.find((d) => d.system.id === 'backup-nas')?.state).toBe('never');
    for (const d of due) {
      const late = d.booked !== null && d.dueAt !== null && d.booked.dueAt > d.dueAt;
      // Overdue proof is already late, so a booking cannot make it later.
      expect(d.bookedLate).toBe(late && d.state !== 'overdue');
    }
  });
});

describe('the quarter calendar', () => {
  const weeks = calendarWeeks(now, 3);

  it('starts on the Monday of this week and runs whole weeks to the end of March', () => {
    expect(weeks[0]?.[0]?.iso).toBe('2026-12-28');
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    const days = weeks.flat().map((d) => d.iso);
    expect(days).toContain(isoDay(now));
    expect(days).toContain('2027-03-31');
    expect(days).toContain('2027-03-14');
    expect(new Set(days).size).toBe(days.length);
  });

  it('marks the first of each month', () => {
    const starts = weeks
      .flat()
      .filter((d) => d.monthStart)
      .map((d) => d.iso);
    expect(starts).toEqual(expect.arrayContaining(['2027-01-01', '2027-02-01', '2027-03-01']));
  });
});
