import { describe, expect, it } from 'vitest';
import { DAY, DEMO_NOW } from './org';
import { assessSystem, copyIsCurrent, isProtectedCopy, survey, WEIGHTS } from './readiness';
import { seedSystems, seedTests } from './seed';
import { copy, sys, test } from './testkit';

const now = DEMO_NOW;

describe('assessing one system', () => {
  it('a recent, witnessed, in-RTO restore with a protected copy is proven and full marks', () => {
    const s = sys('ehr', { rtoMinutes: 240 });
    const a = assessSystem(s, [test('ehr', 20, { restoreMinutes: 120 })], now);
    expect(a.status).toBe('proven');
    expect(a.score).toBe(100);
    expect(a.gaps).toEqual([]);
    expect(a.proofAgeDays).toBe(20);
    expect(a.provenRestoreMinutes).toBe(120);
  });

  it('never tested means unproven, whatever the backups look like', () => {
    const a = assessSystem(sys('x'), [], now);
    expect(a.status).toBe('unproven');
    expect(a.parts.proof.points).toBe(0);
    expect(a.gaps.map((g) => g.kind)).toContain('never-tested');
    expect(a.gaps.find((g) => g.kind === 'never-tested')?.spec).toBe('D');
  });

  it('a failed latest test outranks an older pass', () => {
    const a = assessSystem(
      sys('x'),
      [test('x', 100), test('x', 10, { result: 'fail', notes: 'Queue empty' })],
      now,
    );
    expect(a.status).toBe('unproven');
    expect(a.lastProof?.performedAt).toBe(now - 100 * DAY);
    expect(a.gaps.map((g) => g.kind)).toContain('last-failed');
  });

  it('proof goes stale after the tier interval: 90 days for tier 1', () => {
    const fresh = assessSystem(sys('x'), [test('x', 80)], now);
    const stale = assessSystem(sys('x'), [test('x', 120)], now);
    expect(fresh.expiring).toBe(true);
    expect(stale.gaps.map((g) => g.kind)).toContain('proof-stale');
    expect(stale.status).not.toBe('proven');
    const tier3 = assessSystem(sys('y', { tier: 3 }), [test('y', 120)], now);
    expect(tier3.gaps.map((g) => g.kind)).not.toContain('proof-stale');
  });

  it('a restore slower than the RTO is a gap against the disaster recovery plan', () => {
    const a = assessSystem(sys('x', { rtoMinutes: 60 }), [test('x', 10, { restoreMinutes: 200 })], now);
    const g = a.gaps.find((x) => x.kind === 'rto-missed');
    expect(g?.spec).toBe('B');
    expect(a.parts.rto.points).toBeLessThan(WEIGHTS.rto);
  });

  it('backups too far apart for the RPO are a data backup plan gap', () => {
    const a = assessSystem(sys('x', { rpoMinutes: 60 }), [test('x', 5)], now);
    expect(a.gaps.find((g) => g.kind === 'rpo-design')?.spec).toBe('A');
  });

  it('only copies the attacker cannot reach count as protected', () => {
    expect(isProtectedCopy(copy('a', { location: 'onsite' }))).toBe(false);
    expect(isProtectedCopy(copy('b', { location: 'cloud', immutable: true }))).toBe(true);
    expect(isProtectedCopy(copy('c', { location: 'offline' }))).toBe(true);
    const a = assessSystem(sys('x', { copies: [copy('a')] }), [test('x', 5)], now);
    expect(a.gaps.map((g) => g.kind)).toEqual(expect.arrayContaining(['no-protected-copy', 'single-site']));
  });

  it('a copy is current within one and a half intervals', () => {
    expect(copyIsCurrent(copy('a', { lastSuccessAt: now - 30 * 60 * 60_000 }), now)).toBe(true);
    expect(copyIsCurrent(copy('a', { lastSuccessAt: now - 40 * 60 * 60_000 }), now)).toBe(false);
    expect(copyIsCurrent(copy('a', { lastSuccessAt: null }), now)).toBe(false);
  });

  it('no backup at all is the most serious gap', () => {
    const a = assessSystem(sys('x', { backupKind: 'none', copies: [] }), [], now);
    const g = a.gaps.find((x) => x.kind === 'no-backup');
    expect(g?.severity).toBe(3);
  });
});

describe('the seeded survey', () => {
  const sv = survey(seedSystems(), seedTests(), now);

  it('tells the story the front door leads with', () => {
    expect(sv.readiness).toBe(69);
    expect(sv.tier1).toEqual({ total: 11, proven: 3 });
    expect(sv.counts).toEqual({ proven: 11, 'at-risk': 6, unproven: 4 });
  });

  it('scores stay within 0 to 100 and gaps are sorted most serious first', () => {
    for (const a of sv.byId.values()) {
      expect(a.score).toBeGreaterThanOrEqual(0);
      expect(a.score).toBeLessThanOrEqual(100);
    }
    const sev = sv.gaps.map((g) => g.severity);
    expect(sev[0]).toBe(3);
    expect(sev.at(-1)).toBeLessThanOrEqual(sev[0] as number);
  });

  it('the backup appliance has never been restored and says so', () => {
    expect(sv.byId.get('backup-nas')?.status).toBe('unproven');
  });

  it('records a conflict when a dependency is slower than what needs it', () => {
    expect(sv.gaps.some((g) => g.kind === 'target-conflict')).toBe(true);
  });
});
