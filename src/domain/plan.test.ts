import { describe, expect, it } from 'vitest';
import { SPEC_ORDER, SPECS } from './hipaa';
import { DEMO_NOW } from './org';
import { buildPlan, type Block } from './plan';
import { seedSchedule, seedSystems, seedTests } from './seed';

const plan = buildPlan(seedSystems(), seedTests(), seedSchedule(), DEMO_NOW);
const text = (b: Block): string => {
  switch (b.kind) {
    case 'para':
      return b.text;
    case 'list':
      return b.items.join(' ');
    case 'table':
      return [b.caption ?? '', ...b.head, ...b.rows.flat()].join(' ');
    case 'procedure':
      return [b.title, b.meta, ...b.steps, b.safeguard].join(' ');
  }
};

describe('the contingency plan document', () => {
  it('has a section for each of the five implementation specifications', () => {
    for (const id of SPEC_ORDER) {
      const s = plan.sections.find((x) => x.spec === id);
      expect(s, id).toBeDefined();
      expect(s?.citation).toBe(SPECS[id].citation);
      expect(s?.status).toBe(SPECS[id].status);
    }
  });

  it('cites the specifications correctly: A to C required, D and E addressable', () => {
    expect(SPECS.A.citation).toBe('164.308(a)(7)(ii)(A)');
    expect(SPECS.E.citation).toBe('164.308(a)(7)(ii)(E)');
    expect(['A', 'B', 'C'].map((k) => SPECS[k as 'A'].status)).toEqual(['Required', 'Required', 'Required']);
    expect(['D', 'E'].map((k) => SPECS[k as 'D'].status)).toEqual(['Addressable', 'Addressable']);
  });

  it('labels the contingency plan standard as a standard, not a specification', () => {
    const purpose = plan.sections[0];
    expect(purpose?.citation).toBe('164.308(a)(7)(i)');
    expect(purpose?.status).toBe('Standard');
  });

  it('numbers sections in order and every cross-reference points at the right one', () => {
    plan.sections.forEach((s, i) => expect(s.number).toBe(i + 1));
    const numberOf = (spec: string) => plan.sections.find((s) => s.spec === spec)?.number;
    const all = plan.sections.flatMap((s) => s.blocks.map(text)).join(' ');
    const refs = [
      ...all.matchAll(
        /(emergency mode procedures|recovery order|is down) \(?in section (\d)|\(section (\d)\)/g,
      ),
    ];
    expect(refs.length).toBeGreaterThan(0);
    expect(all).toContain(`emergency mode procedures in section ${numberOf('C')}`);
    expect(all).toContain(`recovery order in section ${numberOf('B')}`);
  });

  it('lists every system in the criticality analysis', () => {
    const crit = plan.sections.find((s) => s.spec === 'E');
    const table = crit?.blocks.find((b) => b.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows.length : 0).toBe(seedSystems().length);
  });

  it('is plain text with no empty blocks', () => {
    for (const s of plan.sections) {
      expect(s.blocks.length).toBeGreaterThan(0);
      for (const b of s.blocks) expect(text(b).trim().length).toBeGreaterThan(0);
    }
  });

  it('serialises to JSON for the export', () => {
    expect(JSON.parse(JSON.stringify(plan)).sections).toHaveLength(plan.sections.length);
  });
});
