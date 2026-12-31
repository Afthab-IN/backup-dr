/**
 * Geometry for the survey map. Systems sit on contour rings by dependency depth: what depends on
 * nothing is on the outer ring and comes back first, and each step inward needs the ring outside
 * it. Angles follow dependencies so a system sits near the systems it needs. All deterministic.
 */
import { depths } from './graph';
import type { SystemRecord } from './types';

export interface TerrainOptions {
  width: number;
  height: number;
  /** Seed for the shape of the hill. */
  seed?: number;
}

export interface Placed {
  id: string;
  depth: number;
  angle: number;
  x: number;
  y: number;
}

export interface Contour {
  /** Height step, 0 at the outer edge. Index contours fall on whole depths. */
  level: number;
  index: boolean;
  depth: number | null;
  d: string;
  /** Where along the path to letter an index contour, as a fraction of its length (top half only). */
  labelAt: number | null;
}

export interface Terrain {
  width: number;
  height: number;
  cx: number;
  cy: number;
  maxDepth: number;
  nodes: Map<string, Placed>;
  contours: Contour[];
  /** Point on the contour of a depth at an angle. */
  at: (depth: number, angle: number) => { x: number; y: number };
}

const TAU = Math.PI * 2;
const STEPS_BETWEEN = 3;

function wrap(a: number): number {
  return ((a % TAU) + TAU) % TAU;
}

function circularMean(angles: number[]): number {
  let sx = 0;
  let sy = 0;
  for (const a of angles) {
    sx += Math.cos(a);
    sy += Math.sin(a);
  }
  return wrap(Math.atan2(sy, sx));
}

/** Shape of the hill: a few low-frequency waves so the contours look surveyed rather than drawn. */
function shape(seed: number) {
  const ph = [1, 2, 3, 5, 7].map((k, i) => (((seed * (i + 3) * 2654435761) % 1000) / 1000) * TAU + k);
  return (theta: number, t: number) =>
    1 +
    0.07 * Math.sin(theta + ph[0]!) +
    0.045 * Math.sin(2 * theta + ph[1]!) +
    0.022 * Math.sin(3 * theta + ph[2]!) +
    t * (0.03 * Math.sin(5 * theta + ph[3]!) + 0.012 * Math.sin(7 * theta + ph[4]!));
}

/** Push angles apart until every neighbour pair is at least `gap` radians away, keeping order. */
export function spread(desired: number[], gap: number): number[] {
  const n = desired.length;
  if (n <= 1) return desired.map(wrap);
  const g = Math.min(gap, TAU / n);
  const order = desired.map((a, i) => ({ a: wrap(a), i })).sort((x, y) => x.a - y.a);
  const out = order.map((o) => o.a);
  for (let pass = 0; pass < 200; pass++) {
    let moved = false;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      const a = out[k] as number;
      let b = out[j] as number;
      if (j === 0) b += TAU;
      const d = b - a;
      if (d < g - 1e-9) {
        const push = (g - d) / 2;
        out[k] = wrap(a - push);
        out[j] = wrap((j === 0 ? b - TAU : b) + push);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const result = new Array<number>(n);
  order.forEach((o, k) => (result[o.i] = out[k] as number));
  return result;
}

function circularDistance(a: number, b: number): number {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, TAU - d);
}

/**
 * Evenly spaced slots around the ring, handed out in the order of the desired angles and rotated
 * to sit as close to them as possible. Keeps neighbours together and uses the whole ring.
 */
export function evenSlots(desired: number[]): number[] {
  const n = desired.length;
  if (n === 0) return [];
  const order = desired.map((a, i) => ({ a: wrap(a), i })).sort((x, y) => x.a - y.a);
  const step = TAU / n;
  let best = 0;
  let bestCost = Infinity;
  for (let k = 0; k < 96; k++) {
    const off = (k / 96) * step;
    let cost = 0;
    order.forEach((o, j) => {
      const dd = circularDistance(o.a, off + j * step);
      cost += dd * dd;
    });
    if (cost < bestCost) {
      bestCost = cost;
      best = off;
    }
  }
  // The rotation above only shifts within one slot; also try starting the order at each slot.
  let bestShift = 0;
  for (let shift = 0; shift < n; shift++) {
    let cost = 0;
    order.forEach((o, j) => {
      const dd = circularDistance(o.a, best + ((j + shift) % n) * step);
      cost += dd * dd;
    });
    if (cost < bestCost - 1e-12) {
      bestCost = cost;
      bestShift = shift;
    }
  }
  const out = new Array<number>(n);
  order.forEach((o, j) => (out[o.i] = wrap(best + ((j + bestShift) % n) * step)));
  return out;
}

export function layoutTerrain(systems: readonly SystemRecord[], opts: TerrainOptions): Terrain {
  const { width, height } = opts;
  const seed = opts.seed ?? 7;
  const depth = depths(systems);
  const maxDepth = Math.max(0, ...depth.values());
  const cx = width * 0.5;
  const cy = height * 0.5;
  const rx = width * 0.41;
  const ry = height * 0.405;
  const f = shape(seed);
  // Normalised radius for a height level: 1 at the outer ring, shrinking towards the summit.
  const levels = (maxDepth + 1) * STEPS_BETWEEN;
  const tOf = (level: number) => 1 - (level / levels) * 0.9;
  const point = (level: number, theta: number) => {
    const t = tOf(level);
    const r = t * f(theta, t);
    return { x: cx + Math.cos(theta) * rx * r, y: cy + Math.sin(theta) * ry * r };
  };
  // Systems sit one step inside each index contour.
  const at = (d: number, theta: number) => point(d * STEPS_BETWEEN + 1, theta);

  const angle = new Map<string, number>();
  for (let d = 0; d <= maxDepth; d++) {
    const ring = systems.filter((s) => depth.get(s.id) === d);
    const desired = ring.map((s, i) => {
      const parents = s.dependsOn.filter((p) => angle.has(p)).map((p) => angle.get(p) as number);
      // Outer ring: spread evenly, starting at the top-left so the summit label has room.
      if (parents.length === 0) return -Math.PI * 0.75 + (i / Math.max(1, ring.length)) * TAU;
      return circularMean(parents);
    });
    let placed: number[];
    if (ring.length >= 3) placed = evenSlots(desired);
    else {
      const t = tOf(d * STEPS_BETWEEN + 1);
      const circumference = Math.PI * (rx + ry) * t;
      placed = spread(desired, (170 / circumference) * TAU);
    }
    ring.forEach((s, i) => angle.set(s.id, placed[i] as number));
  }

  const nodes = new Map<string, Placed>();
  for (const s of systems) {
    const d = depth.get(s.id) ?? 0;
    const a = angle.get(s.id) ?? 0;
    const p = at(d, a);
    nodes.set(s.id, { id: s.id, depth: d, angle: a, x: p.x, y: p.y });
  }

  const contours: Contour[] = [];
  const samples = 144;
  for (let level = 0; level < levels; level++) {
    let d = '';
    for (let i = 0; i <= samples; i++) {
      const theta = (i / samples) * TAU;
      const p = point(level, theta);
      d += `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    }
    const index = level % STEPS_BETWEEN === 0;
    const dep = index ? level / STEPS_BETWEEN : null;
    let labelAt: number | null = null;
    if (dep !== null) {
      // Letter the contour along its top half, as far as possible from the systems beside it.
      const near = [...nodes.values()]
        .filter((n) => n.depth === dep || n.depth === dep - 1)
        .map((n) => n.angle);
      let bestTheta = Math.PI * 1.5;
      let bestGap = -1;
      for (let k = 0; k <= 40; k++) {
        const theta = Math.PI * (1.08 + (k / 40) * 0.7);
        const gapTo = near.length ? Math.min(...near.map((a) => circularDistance(a, theta + 0.12))) : Math.PI;
        if (gapTo > bestGap + 1e-9) {
          bestGap = gapTo;
          bestTheta = theta;
        }
      }
      labelAt = bestTheta / TAU;
    }
    contours.push({ level, index, depth: dep, d: `${d}Z`, labelAt });
  }

  return { width, height, cx, cy, maxDepth, nodes, contours, at };
}
