import { describe, expect, it } from 'vitest';
import { DEMO_NOW } from './org';
import {
  CONTAINMENT_MINUTES,
  SCENARIOS,
  scenarioDef,
  simulate,
  UNPROVEN_FACTOR,
  type ScenarioParams,
} from './scenario';
import { seedSystems, seedTests } from './seed';
import { copy, sys, test } from './testkit';

const systems = seedSystems();
const tests = seedTests();
const now = DEMO_NOW;
const run = (id: (typeof SCENARIOS)[number]['id'], over: Partial<ScenarioParams> = {}) => {
  const def = scenarioDef(id);
  if (!def) throw new Error(id);
  return simulate(systems, tests, id, { ...def.defaults, ...over }, now);
};

describe('every scenario', () => {
  for (const def of SCENARIOS) {
    it(`${def.name}: nothing starts before what it needs is back`, () => {
      const sim = run(def.id);
      for (const o of sim.route) {
        for (const n of o.needs) {
          const dep = sim.byId.get(n);
          expect(dep?.finish ?? 0).toBeLessThanOrEqual(o.start);
        }
      }
    });

    it(`${def.name}: no crew works two systems at once`, () => {
      const sim = run(def.id);
      const lanes = new Map<number, { start: number; finish: number }[]>();
      for (const o of sim.outcomes) {
        if (o.crew === null || !o.needsCrew) continue;
        lanes.set(o.crew, [...(lanes.get(o.crew) ?? []), { start: o.start, finish: o.finish }]);
      }
      for (const jobs of lanes.values()) {
        jobs.sort((a, b) => a.start - b.start);
        for (let i = 1; i < jobs.length; i++) {
          expect(jobs[i]?.start).toBeGreaterThanOrEqual(jobs[i - 1]?.finish ?? 0);
        }
      }
    });

    it(`${def.name}: capability drops at the incident, only climbs, and recovers fully`, () => {
      const sim = run(def.id);
      if (sim.impacted === 0) return;
      expect(sim.curve[0]?.minute).toBe(0);
      expect(sim.curve[0]?.available).toBeLessThan(1);
      for (let i = 1; i < sim.curve.length; i++) {
        expect(sim.curve[i]?.available).toBeGreaterThanOrEqual((sim.curve[i - 1]?.available ?? 0) - 1e-9);
      }
      expect(sim.curve.at(-1)?.available).toBeCloseTo(1, 5);
    });
  }
});

describe('ransomware', () => {
  const sim = run('ransomware');

  it('holds every restore until the attacker is contained', () => {
    for (const o of sim.route) {
      if (o.needsCrew) expect(o.start).toBeGreaterThanOrEqual(CONTAINMENT_MINUTES);
    }
  });

  it('only restores from copies the attacker could not reach', () => {
    for (const o of sim.route) {
      if (o.copy) expect(o.copy.immutable || o.copy.location !== 'onsite').toBe(true);
    }
  });

  it('is the scenario Cedarline is least ready for', () => {
    expect(sim.impacted).toBe(16);
    expect(sim.missedRto).toBe(11);
  });

  it('more crews never make recovery slower', () => {
    const five = run('ransomware', { crews: 5 });
    expect(five.allBackAt).toBeLessThanOrEqual(sim.allBackAt);
  });
});

describe('the other scenarios', () => {
  it('EHR vendor outage: the chart is back when the vendor says, and longer outages hurt more', () => {
    const short = run('ehr-outage', { outageHours: 8 });
    const long = run('ehr-outage', { outageHours: 48 });
    expect(short.byId.get('ehr')?.finish).toBeGreaterThanOrEqual(8 * 60);
    expect(long.byId.get('ehr')?.finish).toBeGreaterThan(short.byId.get('ehr')?.finish ?? 0);
    expect(long.missedRto).toBeGreaterThanOrEqual(short.missedRto);
  });

  it('clinic power loss touches only that clinic', () => {
    const sim = run('power-loss', { siteId: 'knoxville', outageHours: 6 });
    expect(sim.impacted).toBeGreaterThan(0);
    for (const o of sim.route) expect(o.sites).toBeLessThanOrEqual(1);
  });

  it('the generator at HQ means Asheville losing power takes nothing down', () => {
    const sim = run('power-loss', { siteId: 'asheville', outageHours: 6 });
    expect(sim.impacted).toBe(0);
  });

  it('server room fire: later hardware means later recovery for systems that wait for it', () => {
    const fast = run('hq-fire', { hardwareHours: 24 });
    const slow = run('hq-fire', { hardwareHours: 120 });
    expect(slow.allBackAt).toBeGreaterThan(fast.allBackAt);
    expect(slow.route.some((o) => o.hold === 'hardware')).toBe(true);
  });
});

describe('estimates', () => {
  it('uses the last proven restore time, and inflates a runbook nobody has proven', () => {
    const proven = sys('a', {
      runbookMinutes: 100,
      copies: [copy('a1', { location: 'cloud', immutable: true })],
    });
    const unproven = sys('b', {
      runbookMinutes: 100,
      copies: [copy('b1', { location: 'cloud', immutable: true })],
    });
    const sim = simulate(
      [proven, unproven],
      [test('a', 10, { restoreMinutes: 70 })],
      'ransomware',
      { siteId: 'knoxville', outageHours: 6, hardwareHours: 72, crews: 3 },
      now,
    );
    const a = sim.byId.get('a');
    const b = sim.byId.get('b');
    expect(a?.proven).toBe(true);
    expect(b?.proven).toBe(false);
    expect((b?.minutes ?? 0) / (a?.minutes ?? 1)).toBeGreaterThanOrEqual(UNPROVEN_FACTOR * (100 / 70) * 0.5);
  });

  it('a system with no surviving copy loses everything', () => {
    const onlyOnsite = sys('x', { copies: [copy('x1', { location: 'onsite' })] });
    const sim = simulate(
      [onlyOnsite],
      [],
      'ransomware',
      { siteId: 'knoxville', outageHours: 6, hardwareHours: 72, crews: 3 },
      now,
    );
    expect(sim.byId.get('x')?.unboundedLoss).toBe(true);
    expect(sim.byId.get('x')?.metRpo).toBe(false);
  });

  it('rejects an unknown scenario', () => {
    expect(() =>
      simulate(
        systems,
        tests,
        'meteor' as never,
        { siteId: 'x', outageHours: 1, hardwareHours: 1, crews: 1 },
        now,
      ),
    ).toThrow();
  });
});
