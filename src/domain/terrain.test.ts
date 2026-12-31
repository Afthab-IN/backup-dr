import { describe, expect, it } from 'vitest';
import { depths } from './graph';
import { seedSystems } from './seed';
import { evenSlots, layoutTerrain, spread } from './terrain';

const systems = seedSystems();
const t = layoutTerrain(systems, { width: 1000, height: 640, seed: 7 });

describe('survey map layout', () => {
  it('places every system inside the frame', () => {
    expect(t.nodes.size).toBe(systems.length);
    for (const n of t.nodes.values()) {
      expect(n.x).toBeGreaterThan(0);
      expect(n.x).toBeLessThan(1000);
      expect(n.y).toBeGreaterThan(0);
      expect(n.y).toBeLessThan(640);
    }
  });

  it('deeper dependencies sit closer to the summit', () => {
    const d = depths(systems);
    const dist = (id: string) => {
      const n = t.nodes.get(id);
      return n ? Math.hypot((n.x - t.cx) / 1000, (n.y - t.cy) / 640) : 0;
    };
    const outer = systems.filter((s) => d.get(s.id) === 0).map((s) => dist(s.id));
    const inner = systems.filter((s) => d.get(s.id) === t.maxDepth).map((s) => dist(s.id));
    expect(Math.min(...outer)).toBeGreaterThan(Math.max(...inner));
  });

  it('no two marks overlap', () => {
    const nodes = [...t.nodes.values()];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        if (!a || !b) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(14);
      }
    }
  });

  it('is the same every time for the same seed', () => {
    const again = layoutTerrain(systems, { width: 1000, height: 640, seed: 7 });
    expect([...again.nodes.values()]).toEqual([...t.nodes.values()]);
    expect(again.contours.map((c) => c.d)).toEqual(t.contours.map((c) => c.d));
  });

  it('draws closed contour paths', () => {
    expect(t.contours.length).toBeGreaterThan(t.maxDepth);
    for (const c of t.contours) expect(c.d.trim().endsWith('Z')).toBe(true);
  });
});

describe('angle helpers', () => {
  it('spread keeps neighbours at least the gap apart', () => {
    const out = spread([0.1, 0.11, 0.12], 0.3);
    const sorted = [...out].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++)
      expect((sorted[i] ?? 0) - (sorted[i - 1] ?? 0)).toBeGreaterThanOrEqual(0.299);
  });

  it('evenSlots spaces a ring evenly and keeps one angle per node', () => {
    const out = evenSlots([0, 0.1, 0.2, 0.3]);
    expect(out).toHaveLength(4);
    const sorted = [...out].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((v, i) => v - (sorted[i] ?? 0));
    for (const g of gaps) expect(g).toBeCloseTo(Math.PI / 2, 5);
  });
});
