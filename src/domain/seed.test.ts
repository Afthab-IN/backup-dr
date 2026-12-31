import { describe, expect, it } from 'vitest';
import { RELATED, SPECS, STANDARD } from './hipaa';
import { DEMO_NOW, PEOPLE, SITES } from './org';
import { PROCEDURES } from './emergency';
import { seedSchedule, seedSystems, seedTests } from './seed';

const systems = seedSystems();
const tests = seedTests();
const schedule = seedSchedule();

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
  return out;
}

describe('seed data', () => {
  it('is the same every time', () => {
    expect(seedSystems()).toEqual(systems);
    expect(seedTests()).toEqual(tests);
    expect(seedSchedule()).toEqual(schedule);
  });

  it('describes Cedarline Health: nine sites, 21 systems, 99 tests, 10 bookings', () => {
    expect(SITES).toHaveLength(9);
    expect(systems).toHaveLength(21);
    expect(tests).toHaveLength(99);
    expect(schedule).toHaveLength(10);
  });

  it('keeps ids unique and references valid', () => {
    const sysIds = new Set(systems.map((s) => s.id));
    const people = new Set(PEOPLE.map((p) => p.id));
    expect(sysIds.size).toBe(systems.length);
    expect(new Set(tests.map((t) => t.id)).size).toBe(tests.length);
    for (const s of systems) {
      expect(people.has(s.ownerId)).toBe(true);
      expect(new Set(s.copies.map((c) => c.id)).size).toBe(s.copies.length);
    }
    for (const t of tests) {
      expect(sysIds.has(t.systemId)).toBe(true);
      expect(people.has(t.testerId)).toBe(true);
      if (t.witnessId) expect(t.witnessId).not.toBe(t.testerId);
      if (t.copyId)
        expect(systems.find((s) => s.id === t.systemId)?.copies.some((c) => c.id === t.copyId)).toBe(true);
      expect(t.performedAt).toBeLessThanOrEqual(DEMO_NOW);
    }
    for (const b of schedule) {
      expect(sysIds.has(b.systemId)).toBe(true);
      expect(b.dueAt).toBeGreaterThan(DEMO_NOW);
    }
  });

  it('uses plain punctuation: no em dashes or double hyphens', () => {
    const all = strings([systems, tests, schedule, PEOPLE, SITES, PROCEDURES, SPECS, RELATED, STANDARD]);
    for (const s of all) expect(s, s).not.toMatch(/\u2014|--/);
  });

  it('uses the reserved example domain for any address', () => {
    const all = strings([systems, tests, PEOPLE]).join(' ');
    for (const m of all.matchAll(/[\w.-]+@([\w.-]+)/g)) expect(m[1]).toBe('cedarlinehealth.example');
  });
});
