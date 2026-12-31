/** Restore test planning and recording: what is due, what is booked, and validating new entries. */
import { easternParts, easternInstant } from './format';
import { DAY, PEOPLE } from './org';
import { assessSystem, PROOF_TYPES } from './readiness';
import type { RestoreTest, ScheduledTest, SystemRecord, TestResult, TestType } from './types';

export const TEST_TYPE_NAMES: Record<TestType, string> = {
  'full-restore': 'Full restore',
  failover: 'Failover drill',
  rebuild: 'Rebuild from image',
  'vendor-report': 'Vendor test report',
  'file-restore': 'File restore',
  tabletop: 'Tabletop exercise',
};

export const RESULT_NAMES: Record<TestResult, string> = {
  pass: 'Passed',
  partial: 'Partly worked',
  fail: 'Failed',
};

export type DueState = 'overdue' | 'due-soon' | 'never' | 'in-date';

export interface DueItem {
  system: SystemRecord;
  state: DueState;
  /** When the current proof runs out; null when there is no proof. */
  dueAt: number | null;
  /** The next booked test that would prove a restore, if any. */
  booked: ScheduledTest | null;
  /** The booked test lands after the proof has already run out. */
  bookedLate: boolean;
}

const DUE_SOON_DAYS = 45;

/** Every system with its proof deadline and whether a proving test is booked before it. */
export function dueList(
  systems: readonly SystemRecord[],
  tests: readonly RestoreTest[],
  schedule: readonly ScheduledTest[],
  now: number,
): DueItem[] {
  const out = systems.map((system) => {
    const a = assessSystem(system, tests, now);
    const booked =
      schedule
        .filter((s) => s.systemId === system.id && PROOF_TYPES.includes(s.type) && s.dueAt >= now - DAY)
        .sort((x, y) => x.dueAt - y.dueAt)[0] ?? null;
    const failed = a.latestAttempt?.result === 'fail';
    let state: DueState;
    if (!a.lastProof || failed) state = 'never';
    else if ((a.proofDueAt as number) < now) state = 'overdue';
    else if ((a.proofDueAt as number) - now <= DUE_SOON_DAYS * DAY) state = 'due-soon';
    else state = 'in-date';
    const dueAt = failed ? null : a.proofDueAt;
    return {
      system,
      state,
      dueAt,
      booked,
      bookedLate: booked !== null && dueAt !== null && booked.dueAt > dueAt && state !== 'overdue',
    };
  });
  const rank: Record<DueState, number> = { never: 0, overdue: 1, 'due-soon': 2, 'in-date': 3 };
  return out.sort(
    (a, b) =>
      rank[a.state] - rank[b.state] ||
      a.system.tier - b.system.tier ||
      (a.dueAt ?? 0) - (b.dueAt ?? 0) ||
      a.system.name.localeCompare(b.system.name),
  );
}

/**
 * A sensible slot for a new test: the first Tuesday at least a week out, 18:00 Eastern (after
 * clinic hours), or the day before the proof runs out if that is sooner and still a week out.
 */
export function suggestTestDate(now: number, proofDueAt: number | null): number {
  let at = now + 7 * DAY;
  for (let i = 0; i < 7; i++) {
    const p = easternParts(at);
    const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
    if (weekday === 2) break;
    at += DAY;
  }
  if (proofDueAt !== null && proofDueAt - DAY >= now + 7 * DAY && proofDueAt - DAY < at)
    at = proofDueAt - DAY;
  const p = easternParts(at);
  return easternInstant(p.year, p.month, p.day, 18, 0);
}

export interface TestDraft {
  systemId: string;
  performedAt: number | null;
  type: TestType;
  result: TestResult;
  restoreMinutes: number | null;
  recoveryPointMinutes: number | null;
  copyId: string | null;
  integrityChecked: boolean;
  testerId: string;
  witnessId: string | null;
  evidence: string;
  notes: string;
}

export type DraftErrors = Partial<Record<keyof TestDraft, string>>;

const MAX_MINUTES = 30 * 24 * 60;

export function emptyDraft(system: SystemRecord, now: number): TestDraft {
  return {
    systemId: system.id,
    performedAt: now,
    type: system.vendor && system.hosting === 'saas' ? 'vendor-report' : 'full-restore',
    result: 'pass',
    restoreMinutes: null,
    recoveryPointMinutes: null,
    copyId: system.copies[0]?.id ?? null,
    integrityChecked: true,
    testerId: system.ownerId,
    witnessId: null,
    evidence: '',
    notes: '',
  };
}

export function validateDraft(d: TestDraft, system: SystemRecord | undefined, now: number): DraftErrors {
  const e: DraftErrors = {};
  if (!system) e.systemId = 'Choose a system.';
  if (d.performedAt === null) e.performedAt = 'Enter the date of the test.';
  else if (d.performedAt > now) e.performedAt = 'A result can only be recorded for a test that has happened.';
  const timed = PROOF_TYPES.includes(d.type) && d.type !== 'vendor-report';
  if (timed && d.result !== 'fail') {
    if (d.restoreMinutes === null) e.restoreMinutes = 'Enter how long the restore took.';
  }
  if (d.restoreMinutes !== null && (!Number.isInteger(d.restoreMinutes) || d.restoreMinutes <= 0))
    e.restoreMinutes = 'Use a whole number of minutes above zero.';
  else if (d.restoreMinutes !== null && d.restoreMinutes > MAX_MINUTES)
    e.restoreMinutes = 'That is more than 30 days. Check the number.';
  if (
    d.recoveryPointMinutes !== null &&
    (!Number.isInteger(d.recoveryPointMinutes) || d.recoveryPointMinutes < 0)
  )
    e.recoveryPointMinutes = 'Use a whole number of minutes.';
  if (system && d.copyId !== null && !system.copies.some((c) => c.id === d.copyId))
    e.copyId = 'Choose one of this system’s backup copies.';
  if (!PEOPLE.some((p) => p.id === d.testerId)) e.testerId = 'Choose who ran the test.';
  if (d.witnessId !== null && d.witnessId === d.testerId)
    e.witnessId = 'The witness has to be someone other than the tester.';
  if (d.result === 'pass' && d.evidence.trim() === '')
    e.evidence = 'A pass needs evidence: a ticket, a report or a check result.';
  if (d.result !== 'pass' && d.notes.trim().length < 10)
    e.notes = 'Say what went wrong, so the next test can fix it.';
  return e;
}

export function nextId(prefix: string, ids: readonly string[], width = 3): string {
  const max = ids.reduce((m, id) => {
    const n = Number(id.replace(/\D/g, ''));
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(width, '0')}`;
}

export function draftToTest(d: TestDraft, id: string): RestoreTest {
  return {
    id,
    systemId: d.systemId,
    performedAt: d.performedAt as number,
    type: d.type,
    result: d.result,
    restoreMinutes: d.restoreMinutes,
    recoveryPointMinutes: d.recoveryPointMinutes,
    copyId: d.copyId,
    integrityChecked: d.integrityChecked,
    testerId: d.testerId,
    witnessId: d.witnessId,
    evidence: d.evidence
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean),
    notes: d.notes.trim(),
  };
}

export interface ScheduleDraft {
  systemId: string;
  dueAt: number | null;
  type: TestType;
  ownerId: string;
  note: string;
}

export function validateSchedule(
  d: ScheduleDraft,
  now: number,
): Partial<Record<keyof ScheduleDraft, string>> {
  const e: Partial<Record<keyof ScheduleDraft, string>> = {};
  if (d.dueAt === null) e.dueAt = 'Pick a date.';
  else if (d.dueAt < now) e.dueAt = 'Pick a date from today on.';
  else if (d.dueAt > now + 366 * DAY) e.dueAt = 'Book tests no more than a year ahead.';
  if (!PEOPLE.some((p) => p.id === d.ownerId)) e.ownerId = 'Choose an owner.';
  return e;
}

export interface TargetDraft {
  tier: 1 | 2 | 3;
  rtoMinutes: number;
  rpoMinutes: number;
  ownerId: string;
}

export function validateTargets(d: TargetDraft): Partial<Record<keyof TargetDraft, string>> {
  const e: Partial<Record<keyof TargetDraft, string>> = {};
  if (!Number.isInteger(d.rtoMinutes) || d.rtoMinutes < 15) e.rtoMinutes = 'RTO must be at least 15 minutes.';
  else if (d.rtoMinutes > 30 * 24 * 60) e.rtoMinutes = 'RTO must be 30 days or less.';
  if (!Number.isInteger(d.rpoMinutes) || d.rpoMinutes < 0) e.rpoMinutes = 'RPO must be zero or more minutes.';
  else if (d.rpoMinutes > 90 * 24 * 60) e.rpoMinutes = 'RPO must be 90 days or less.';
  if (!PEOPLE.some((p) => p.id === d.ownerId)) e.ownerId = 'Choose an owner.';
  return e;
}

export interface CalendarDay {
  iso: string;
  year: number;
  month: number;
  day: number;
  /** First day of a month: the calendar draws a heavier rule and names the month here. */
  monthStart: boolean;
}

/**
 * Whole weeks, Monday first, from the week holding `now` to the end of the month
 * `monthsAhead` months later. Built on wall-clock days, so daylight saving cannot skip or
 * repeat a date.
 */
export function calendarWeeks(now: number, monthsAhead = 3): CalendarDay[][] {
  const p = easternParts(now);
  const today = Date.UTC(p.year, p.month - 1, p.day);
  const dow = (new Date(today).getUTCDay() + 6) % 7;
  const start = today - dow * 86_400_000;
  const end = Date.UTC(p.year, p.month - 1 + monthsAhead + 1, 0);
  const weeks: CalendarDay[][] = [];
  for (let t = start; t <= end; t += 7 * 86_400_000) {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(t + i * 86_400_000);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1;
      const day = d.getUTCDate();
      week.push({
        iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        year,
        month,
        day,
        monthStart: day === 1,
      });
    }
    weeks.push(week);
  }
  return weeks;
}
