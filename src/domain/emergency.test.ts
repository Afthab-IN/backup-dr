import { describe, expect, it } from 'vitest';
import { activeProcedures, PROCEDURES } from './emergency';
import { DEMO_NOW } from './org';
import { SCENARIOS, simulate } from './scenario';
import { seedSystems, seedTests } from './seed';

const systems = seedSystems();
const ids = new Set(systems.map((s) => s.id));
const sim = (id: (typeof SCENARIOS)[number]['id']) => {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(id);
  return simulate(systems, seedTests(), id, def.defaults, DEMO_NOW);
};

describe('emergency mode procedures', () => {
  it('every trigger and fallback is a real system', () => {
    for (const p of PROCEDURES) {
      for (const id of [...p.triggers, ...p.reliesOn]) expect(ids.has(id)).toBe(true);
      expect(p.steps.length).toBeGreaterThan(0);
      expect(p.safeguard.length).toBeGreaterThan(10);
    }
  });

  it('an EHR outage starts the EHR downtime procedure and its fallback works', () => {
    const active = activeProcedures(sim('ehr-outage'));
    const ehr = active.find((a) => a.procedure.id === 'ehr-downtime');
    expect(ehr).toBeDefined();
    expect(ehr?.fallbackDown).toEqual([]);
    expect(ehr?.fallbackFrom).toBe(0);
  });

  it('ransomware warns when a fallback is down as well', () => {
    const active = activeProcedures(sim('ransomware'));
    expect(active.some((a) => a.fallbackDown.length > 0)).toBe(true);
    for (const a of active) {
      if (a.fallbackDown.length) expect(a.fallbackFrom).toBeGreaterThan(0);
      expect(a.until).toBeGreaterThan(0);
    }
  });
});
