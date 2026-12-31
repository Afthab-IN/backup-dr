/** The dependency graph: what has to be running before each system can come back. */
import type { SystemRecord } from './types';

export class DependencyCycleError extends Error {
  constructor(public readonly path: string[]) {
    super(`Dependency cycle: ${path.join(' -> ')}`);
  }
}

function index(systems: readonly SystemRecord[]): Map<string, SystemRecord> {
  return new Map(systems.map((s) => [s.id, s]));
}

/**
 * Elevation on the survey map: 0 for systems that depend on nothing, otherwise one more than the
 * highest system they depend on. Unknown dependency ids are ignored. Throws on a cycle.
 */
export function depths(systems: readonly SystemRecord[]): Map<string, number> {
  const byId = index(systems);
  const out = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string, trail: string[]): number => {
    const known = out.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) throw new DependencyCycleError([...trail.slice(trail.indexOf(id)), id]);
    visiting.add(id);
    const sys = byId.get(id);
    let d = 0;
    for (const dep of sys?.dependsOn ?? []) {
      if (!byId.has(dep)) continue;
      d = Math.max(d, visit(dep, [...trail, id]) + 1);
    }
    visiting.delete(id);
    out.set(id, d);
    return d;
  };
  for (const s of systems) visit(s.id, []);
  return out;
}

/** Everything that depends on `id`, directly or through other systems. */
export function dependents(systems: readonly SystemRecord[], id: string): Set<string> {
  const out = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const s of systems) {
      if (s.dependsOn.includes(cur) && !out.has(s.id)) {
        out.add(s.id);
        queue.push(s.id);
      }
    }
  }
  return out;
}

/** Everything `id` needs, directly or through other systems. */
export function prerequisites(systems: readonly SystemRecord[], id: string): Set<string> {
  const byId = index(systems);
  const out = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const dep of byId.get(cur)?.dependsOn ?? []) {
      if (byId.has(dep) && !out.has(dep)) {
        out.add(dep);
        queue.push(dep);
      }
    }
  }
  return out;
}

/** Order used when nothing else decides: critical first, then the tightest RTO, then name. */
export function priorityCompare(a: SystemRecord, b: SystemRecord): number {
  return a.tier - b.tier || a.rtoMinutes - b.rtoMinutes || a.name.localeCompare(b.name);
}

/**
 * A recovery order that never brings a system back before what it depends on. Among the systems
 * that are ready at each step, the most critical goes first.
 */
export function recoveryOrder(systems: readonly SystemRecord[]): SystemRecord[] {
  depths(systems); // throws on a cycle
  const byId = index(systems);
  const done = new Set<string>();
  const out: SystemRecord[] = [];
  while (out.length < systems.length) {
    const ready = systems
      .filter((s) => !done.has(s.id) && s.dependsOn.every((d) => done.has(d) || !byId.has(d)))
      .sort(priorityCompare);
    const next = ready[0];
    if (!next) break;
    done.add(next.id);
    out.push(next);
  }
  return out;
}

export interface TargetConflict {
  systemId: string;
  dependencyId: string;
  /** How much longer the dependency is allowed to take than the system that needs it. */
  excessMinutes: number;
}

/**
 * A system cannot be back within its RTO if something it depends on is allowed to take longer.
 * Reports each such pair (direct dependencies only; indirect ones follow from these).
 */
export function targetConflicts(systems: readonly SystemRecord[]): TargetConflict[] {
  const byId = index(systems);
  const out: TargetConflict[] = [];
  for (const s of systems) {
    for (const depId of s.dependsOn) {
      const dep = byId.get(depId);
      if (dep && dep.rtoMinutes > s.rtoMinutes) {
        out.push({ systemId: s.id, dependencyId: dep.id, excessMinutes: dep.rtoMinutes - s.rtoMinutes });
      }
    }
  }
  return out;
}
