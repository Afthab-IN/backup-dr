import { describe, expect, it } from 'vitest';
import {
  DependencyCycleError,
  dependents,
  depths,
  prerequisites,
  recoveryOrder,
  targetConflicts,
} from './graph';
import { seedSystems } from './seed';
import { sys } from './testkit';

describe('dependency graph', () => {
  const chain = [
    sys('net'),
    sys('dir', { dependsOn: ['net'] }),
    sys('ehr', { dependsOn: ['dir', 'net'] }),
    sys('lab', { dependsOn: ['ehr'], tier: 2 }),
  ];

  it('depth is the longest path to something that depends on nothing', () => {
    expect(Object.fromEntries(depths(chain))).toEqual({ net: 0, dir: 1, ehr: 2, lab: 3 });
  });

  it('finds everything upstream and downstream', () => {
    expect([...prerequisites(chain, 'lab')].sort()).toEqual(['dir', 'ehr', 'net']);
    expect([...dependents(chain, 'net')].sort()).toEqual(['dir', 'ehr', 'lab']);
  });

  it('never restores a system before what it needs', () => {
    const order = recoveryOrder(seedSystems()).map((s) => s.id);
    for (const s of seedSystems()) {
      for (const d of s.dependsOn) expect(order.indexOf(d)).toBeLessThan(order.indexOf(s.id));
    }
  });

  it('among ready systems, the more critical and tighter RTO goes first', () => {
    const order = recoveryOrder([
      sys('b', { tier: 2, rtoMinutes: 60 }),
      sys('a', { tier: 1, rtoMinutes: 480 }),
      sys('c', { tier: 1, rtoMinutes: 120 }),
    ]).map((s) => s.id);
    expect(order).toEqual(['c', 'a', 'b']);
  });

  it('refuses a cycle instead of looping', () => {
    const cyc = [sys('a', { dependsOn: ['b'] }), sys('b', { dependsOn: ['a'] })];
    expect(() => recoveryOrder(cyc)).toThrow(DependencyCycleError);
    expect(() => depths(cyc)).toThrow(DependencyCycleError);
  });

  it('flags a dependency whose RTO is longer than the system that needs it', () => {
    const conflicts = targetConflicts([
      sys('dir', { rtoMinutes: 480 }),
      sys('ehr', { rtoMinutes: 240, dependsOn: ['dir'] }),
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ systemId: 'ehr', dependencyId: 'dir' });
  });

  it('the seeded estate has no cycles and every dependency exists', () => {
    const systems = seedSystems();
    const ids = new Set(systems.map((s) => s.id));
    for (const s of systems) for (const d of s.dependsOn) expect(ids.has(d)).toBe(true);
    expect(() => depths(systems)).not.toThrow();
  });
});
