/**
 * Disaster scenario simulator. Given a scenario, it works out which systems are damaged, which are
 * only down because something they need is down, which backup copy survives for each, how long each
 * restore takes (a proven time where a test exists, otherwise the runbook estimate with a 50%
 * penalty), and then schedules the work across the IT team, never starting a system before its
 * dependencies are back. Times are minutes from the moment the incident starts.
 */
import { CLINIC_COUNT, MINUTE, site } from './org';
import { priorityCompare } from './graph';
import { assessSystem, isProtectedCopy, TIER_WEIGHT } from './readiness';
import type { BackupCopy, RestoreTest, SystemRecord, Tier } from './types';

export type ScenarioId = 'ransomware' | 'ehr-outage' | 'power-loss' | 'hq-fire';

export interface ScenarioParams {
  siteId: string;
  outageHours: number;
  hardwareHours: number;
  crews: number;
}

export type ParamKey = 'siteId' | 'outageHours' | 'hardwareHours';

export interface ScenarioDef {
  id: ScenarioId;
  name: string;
  summary: string;
  uses: readonly ParamKey[];
  defaults: ScenarioParams;
  /** Minutes before anyone starts recovery work: noticing, calling it, getting people in place. */
  declareMinutes: number;
}

/** The EHR is the system the vendor-outage scenario takes away. */
export const EHR_ID = 'ehr';
/** Onsite copies live on this appliance; restoring from one needs it running. */
export const BACKUP_APPLIANCE_ID = 'backup-nas';
/** Ransomware response: isolate, find the way in, reset credentials before restoring anything. */
export const CONTAINMENT_MINUTES = 240;
/** Penalty on a runbook estimate that has never been proven by a test. */
export const UNPROVEN_FACTOR = 1.5;
export const CLOUD_RESTORE_FACTOR = 1.5;
export const OFFLINE_RESTORE_FACTOR = 1.25;
/** Driving to the safe in Charlotte and back with the offline media. */
export const OFFLINE_RETRIEVAL_MINUTES = 120;

const BASE: ScenarioParams = { siteId: 'knoxville', outageHours: 36, hardwareHours: 72, crews: 3 };

export const SCENARIOS: readonly ScenarioDef[] = [
  {
    id: 'ransomware',
    name: 'Ransomware',
    summary:
      'An attacker with a domain administrator account encrypts every domain-joined server and workstation, and every backup those accounts can reach.',
    uses: [],
    defaults: BASE,
    declareMinutes: 30,
  },
  {
    id: 'ehr-outage',
    name: 'EHR vendor outage',
    summary:
      'ChartWell’s hosting fails. Nothing at Cedarline is damaged, but the chart is gone until the vendor brings it back.',
    uses: ['outageHours'],
    defaults: { ...BASE, outageHours: 36 },
    declareMinutes: 15,
  },
  {
    id: 'power-loss',
    name: 'Clinic power loss',
    summary:
      'A storm takes out power at one clinic. The network cabinet runs on battery for a while, then the clinic goes dark.',
    uses: ['siteId', 'outageHours'],
    defaults: { ...BASE, outageHours: 6 },
    declareMinutes: 0,
  },
  {
    id: 'hq-fire',
    name: 'Server room fire',
    summary:
      'A fire in the Asheville server room destroys the servers, the backup appliance and every copy kept on it.',
    uses: ['hardwareHours'],
    defaults: { ...BASE, hardwareHours: 72 },
    declareMinutes: 60,
  },
];

export function scenarioDef(id: string): ScenarioDef | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

export type Impact = 'damaged' | 'down' | 'unaffected';
export type Action = 'restore' | 'rebuild' | 'reimage' | 'failover' | 'vendor' | 'power' | 'resume';
export type Hold = 'dependency' | 'crew' | 'declare' | 'containment' | 'hardware' | 'power' | 'vendor' | null;

export interface Outcome {
  systemId: string;
  impact: Impact;
  action: Action | null;
  /** The backup copy the restore uses, when there is one. */
  copy: BackupCopy | null;
  /** Work (or waiting) time once it can start. */
  minutes: number;
  /** The duration comes from a passing restore test rather than an estimate. */
  proven: boolean;
  /** Needs one of the IT crews for its whole duration. */
  needsCrew: boolean;
  /** Earliest minute it can start regardless of dependencies. */
  releaseAt: number;
  start: number;
  /** When the system is usable again. 0 for unaffected systems. */
  finish: number;
  crew: number | null;
  /** What made it start when it did. */
  hold: Hold;
  /** The dependency it waited for, when hold is 'dependency'. */
  heldBy: string | null;
  /** Systems it waited on in this scenario. */
  needs: string[];
  /** Clinics affected, for systems that exist at every clinic. */
  sites: number;
  dataLossMinutes: number | null;
  /** No surviving copy: everything since the system was set up is gone. */
  unboundedLoss: boolean;
  metRto: boolean | null;
  metRpo: boolean | null;
  notes: string[];
}

export interface CurvePoint {
  minute: number;
  /** Share of criticality-weighted capability available, 0 to 1. */
  available: number;
}

export interface Simulation {
  scenario: ScenarioDef;
  params: ScenarioParams;
  outcomes: Outcome[];
  byId: Map<string, Outcome>;
  /** Impacted systems in the order they come back. */
  route: Outcome[];
  impacted: number;
  missedRto: number;
  missedRpo: number;
  /** When the last critical (tier 1) system is back; 0 when none was hit. */
  criticalBackAt: number;
  allBackAt: number;
  crewMinutes: number;
  curve: CurvePoint[];
}

interface Plan {
  impact: Impact;
  action: Action;
  copy: BackupCopy | null;
  minutes: number;
  proven: boolean;
  needsCrew: boolean;
  releaseAt: number;
  releaseHold: Hold;
  sites: number;
  deps: string[];
  dataLossMinutes: number | null;
  unboundedLoss: boolean;
  notes: string[];
}

const LOCATION_SPEED: Record<BackupCopy['location'], number> = { onsite: 0, cloud: 1, offline: 2, vendor: 3 };

function survives(copy: BackupCopy, scenario: ScenarioId): boolean {
  if (copy.lastSuccessAt === null) return false;
  if (scenario === 'ransomware') return isProtectedCopy(copy);
  if (scenario === 'hq-fire') return copy.location !== 'onsite';
  return true;
}

function bestCopy(sys: SystemRecord, scenario: ScenarioId, now: number): BackupCopy | null {
  const alive = sys.copies.filter((c) => survives(c, scenario));
  alive.sort(
    (a, b) =>
      now - (a.lastSuccessAt as number) - (now - (b.lastSuccessAt as number)) ||
      LOCATION_SPEED[a.location] - LOCATION_SPEED[b.location],
  );
  return alive[0] ?? null;
}

function directHit(sys: SystemRecord, def: ScenarioDef, p: ScenarioParams): { sites: number } | null {
  switch (def.id) {
    case 'ransomware':
      return sys.domainJoined ? { sites: sys.hosting === 'clinic' ? CLINIC_COUNT : 1 } : null;
    case 'ehr-outage':
      return sys.id === EHR_ID ? { sites: 1 } : null;
    case 'power-loss': {
      const s = site(p.siteId);
      if (!s || s.generator) return null;
      if (p.outageHours * 60 <= s.upsMinutes) return null;
      if (sys.hosting === 'clinic') return { sites: 1 };
      if (sys.hosting === 'hq' && s.hq) return { sites: 1 };
      return null;
    }
    case 'hq-fire':
      return sys.hosting === 'hq' ? { sites: 1 } : null;
  }
}

function planDamage(
  sys: SystemRecord,
  def: ScenarioDef,
  p: ScenarioParams,
  sites: number,
  tests: readonly RestoreTest[],
  now: number,
): Plan {
  const notes: string[] = [];
  const declare = def.declareMinutes;
  const base: Omit<Plan, 'action' | 'minutes' | 'proven'> = {
    impact: 'damaged',
    copy: null,
    needsCrew: true,
    releaseAt: declare,
    releaseHold: declare > 0 ? 'declare' : null,
    sites,
    deps: [...sys.dependsOn],
    dataLossMinutes: null,
    unboundedLoss: false,
    notes,
  };

  if (def.id === 'ehr-outage') {
    notes.push(`Only ${sys.vendor?.name ?? 'the vendor'} can bring it back. Cedarline waits.`);
    return {
      ...base,
      impact: 'down',
      action: 'vendor',
      minutes: p.outageHours * 60,
      proven: false,
      needsCrew: false,
      releaseAt: 0,
      deps: [],
    };
  }
  if (def.id === 'power-loss') {
    const s = site(p.siteId);
    notes.push(
      `Battery lasts ${s?.upsMinutes ?? 0} minutes; power returns after ${p.outageHours} hours. Then restart and check.`,
    );
    return {
      ...base,
      impact: 'down',
      action: 'resume',
      minutes: sys.resumeMinutes * sites,
      proven: false,
      releaseAt: p.outageHours * 60,
      releaseHold: 'power',
    };
  }

  const released = def.id === 'ransomware' ? declare + CONTAINMENT_MINUTES : declare;
  const releaseHold: Hold = def.id === 'ransomware' ? 'containment' : declare > 0 ? 'declare' : null;
  if (def.id === 'ransomware') notes.push('Nothing is restored until the attacker is contained.');

  // A standby elsewhere: switch to it, unless it copies the damage.
  if (sys.standby && !(def.id === 'ransomware' && sys.standby.replicatesDamage)) {
    notes.push(sys.standby.note);
    return {
      ...base,
      action: 'failover',
      minutes: sys.standby.failoverMinutes,
      proven: false,
      releaseAt: released,
      releaseHold,
      deps: sys.dependsOn.filter((d) => d !== sys.hostId),
    };
  }
  if (sys.standby && def.id === 'ransomware') {
    notes.push('The standby replicates from the primary, so it is encrypted too. A replica is not a backup.');
  }

  const proof = assessSystem(sys, tests, now);
  const provenMinutes = proof.provenRestoreMinutes;
  const restoreBase = provenMinutes ?? Math.round(sys.runbookMinutes * UNPROVEN_FACTOR);
  const proven = provenMinutes !== null;
  if (!proven && sys.backupKind !== 'stateless') {
    notes.push(
      `Never proven: runbook estimate of ${sys.runbookMinutes} minutes plus ${Math.round((UNPROVEN_FACTOR - 1) * 100)}%.`,
    );
  }

  // Physical hardware burned in the fire, unless it can come back in the cloud.
  const needsHardware = def.id === 'hq-fire' && sys.hosting === 'hq' && !sys.cloudRecoverable;
  const hardwareAt = declare + p.hardwareHours * 60;
  const releaseAt = needsHardware ? Math.max(released, hardwareAt) : released;
  const hold: Hold = needsHardware ? 'hardware' : releaseHold;
  if (needsHardware) notes.push(`Waits ${p.hardwareHours} hours for replacement hardware.`);

  if (sys.backupKind === 'stateless') {
    return {
      ...base,
      action: 'reimage',
      minutes: restoreBase * sites,
      proven,
      releaseAt,
      releaseHold: hold,
      notes: sites > 1 ? [...notes, `Reimaged at ${sites} clinics, one after another.`] : notes,
    };
  }

  const copy = bestCopy(sys, def.id, now);
  if (!copy) {
    notes.push(
      sys.backupKind === 'config'
        ? 'No copy survives. Settings are rebuilt by hand from memory and documentation.'
        : 'No copy survives. The system is rebuilt empty and its data is lost.',
    );
    return {
      ...base,
      action: 'rebuild',
      minutes: sys.rebuildMinutes,
      proven: false,
      releaseAt,
      releaseHold: hold,
      unboundedLoss: true,
    };
  }

  let minutes = restoreBase;
  let deps = [...sys.dependsOn];
  if (copy.location === 'cloud') {
    minutes = Math.round(restoreBase * CLOUD_RESTORE_FACTOR);
    if (sys.cloudRecoverable && sys.hostId) {
      deps = deps.filter((d) => d !== sys.hostId);
      notes.push('Restored onto the cloud vault’s recovery hosts, so it does not need the VM cluster.');
    } else {
      notes.push('Restored from the cloud vault, slower than from the appliance.');
    }
  } else if (copy.location === 'offline') {
    minutes = Math.round(restoreBase * OFFLINE_RESTORE_FACTOR) + OFFLINE_RETRIEVAL_MINUTES;
    notes.push('Offline media has to be fetched from the safe in Charlotte first.');
  } else if (copy.location === 'onsite' && sys.id !== BACKUP_APPLIANCE_ID) {
    deps.push(BACKUP_APPLIANCE_ID);
  }
  const fireCloud = def.id === 'hq-fire' && sys.cloudRecoverable;
  return {
    ...base,
    action: 'restore',
    copy,
    minutes,
    proven,
    releaseAt: fireCloud ? released : releaseAt,
    releaseHold: fireCloud ? releaseHold : hold,
    deps,
    dataLossMinutes: Math.round((now - (copy.lastSuccessAt as number)) / MINUTE),
    notes: fireCloud ? notes.filter((n) => !n.startsWith('Waits')) : notes,
  };
}

export function simulate(
  systems: readonly SystemRecord[],
  tests: readonly RestoreTest[],
  scenarioId: ScenarioId,
  params: ScenarioParams,
  now: number,
): Simulation {
  const def = scenarioDef(scenarioId);
  if (!def) throw new Error(`Unknown scenario ${scenarioId}`);
  const crews = Math.max(1, Math.floor(params.crews));
  const byId = new Map(systems.map((s) => [s.id, s]));

  // 1. Direct damage.
  const plans = new Map<string, Plan>();
  for (const s of systems) {
    const hit = directHit(s, def, params);
    if (hit) plans.set(s.id, planDamage(s, def, params, hit.sites, tests, now));
  }

  // 2. Knock-on outages: anything that needs an impacted system is down until it is back.
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of systems) {
      if (plans.has(s.id)) continue;
      const blocking = s.dependsOn.filter((d) => plans.has(d));
      if (blocking.length === 0) continue;
      // Clinic systems only go down where the outage is; a central outage reaches every clinic.
      plans.set(s.id, {
        impact: 'down',
        action: 'resume',
        copy: null,
        minutes: s.resumeMinutes,
        proven: false,
        needsCrew: true,
        releaseAt: 0,
        releaseHold: null,
        sites: s.hosting === 'clinic' && def.id !== 'power-loss' ? CLINIC_COUNT : 1,
        deps: [...s.dependsOn],
        dataLossMinutes: null,
        unboundedLoss: false,
        notes: [
          `Not damaged. Down until ${blocking.map((d) => byId.get(d)?.name ?? d).join(' and ')} ${blocking.length > 1 ? 'are' : 'is'} back.`,
        ],
      });
      grew = true;
    }
  }

  // Only impacted dependencies hold anything up.
  for (const p of plans.values()) p.deps = [...new Set(p.deps.filter((d) => plans.has(d)))];

  // 3. Priority: a task inherits the urgency of the most urgent system waiting on it.
  const urgency = new Map<string, { tier: Tier; rto: number }>();
  const urgencyOf = (id: string, seen = new Set<string>()): { tier: Tier; rto: number } => {
    const cached = urgency.get(id);
    if (cached) return cached;
    const sys = byId.get(id) as SystemRecord;
    let best = { tier: sys.tier, rto: sys.rtoMinutes };
    seen.add(id);
    for (const [otherId, p] of plans) {
      if (p.deps.includes(id) && !seen.has(otherId)) {
        const u = urgencyOf(otherId, seen);
        if (u.tier < best.tier || (u.tier === best.tier && u.rto < best.rto)) best = u;
      }
    }
    urgency.set(id, best);
    return best;
  };
  const order = (a: string, b: string) => {
    const ua = urgencyOf(a);
    const ub = urgencyOf(b);
    return (
      ua.tier - ub.tier ||
      ua.rto - ub.rto ||
      priorityCompare(byId.get(a) as SystemRecord, byId.get(b) as SystemRecord)
    );
  };

  // 4. Schedule. Waits (vendor, power with no crew) start as soon as allowed; crew work takes the
  // most urgent ready task whenever a crew is free.
  const start = new Map<string, number>();
  const finish = new Map<string, number>();
  const crewOf = new Map<string, number>();
  const crewFreeAt = Array.from({ length: crews }, () => 0);
  const pending = new Set(plans.keys());
  const readyAt = (id: string): number | null => {
    const p = plans.get(id) as Plan;
    let at = p.releaseAt;
    for (const d of p.deps) {
      const f = finish.get(d);
      if (f === undefined) return null;
      at = Math.max(at, f);
    }
    return at;
  };
  let t = 0;
  for (let guard = 0; pending.size > 0; guard++) {
    if (guard > 10_000) throw new Error('Scheduler did not converge');
    let moved = true;
    while (moved) {
      moved = false;
      for (const id of [...pending].sort(order)) {
        const p = plans.get(id) as Plan;
        const at = readyAt(id);
        if (at === null || p.needsCrew) continue;
        start.set(id, at);
        finish.set(id, at + p.minutes);
        pending.delete(id);
        moved = true;
      }
    }
    for (const id of [...pending].sort(order)) {
      const p = plans.get(id) as Plan;
      const at = readyAt(id);
      if (at === null || at > t || !p.needsCrew) continue;
      const crew = crewFreeAt.findIndex((f) => f <= t);
      if (crew < 0) break;
      start.set(id, t);
      finish.set(id, t + p.minutes);
      crewOf.set(id, crew);
      crewFreeAt[crew] = t + p.minutes;
      pending.delete(id);
    }
    if (pending.size === 0) break;
    const next = [
      ...crewFreeAt.filter((f) => f > t),
      ...[...pending].map(readyAt).filter((x): x is number => x !== null && x > t),
    ];
    if (next.length === 0) {
      // Every pending task waits on something not yet scheduled; only a cycle can cause this.
      const anyReady = [...pending].some((id) => readyAt(id) !== null);
      if (!anyReady) throw new Error('Dependency cycle among impacted systems');
      continue;
    }
    t = Math.min(...next);
  }

  // 5. Outcomes.
  const outcomes: Outcome[] = systems.map((s) => {
    const p = plans.get(s.id);
    if (!p) {
      return {
        systemId: s.id,
        impact: 'unaffected',
        action: null,
        copy: null,
        minutes: 0,
        proven: false,
        needsCrew: false,
        releaseAt: 0,
        start: 0,
        finish: 0,
        crew: null,
        hold: null,
        heldBy: null,
        needs: [],
        sites: 0,
        dataLossMinutes: null,
        unboundedLoss: false,
        metRto: null,
        metRpo: null,
        notes: [],
      };
    }
    const st = start.get(s.id) as number;
    const fin = finish.get(s.id) as number;
    let latestDep: string | null = null;
    let latestDepAt = -1;
    for (const d of p.deps) {
      const f = finish.get(d) as number;
      if (f > latestDepAt) {
        latestDepAt = f;
        latestDep = d;
      }
    }
    const readyMoment = Math.max(p.releaseAt, latestDepAt);
    let hold: Hold = null;
    if (p.action === 'vendor') hold = 'vendor';
    else if (st > readyMoment) hold = 'crew';
    else if (latestDep && latestDepAt >= p.releaseAt) hold = 'dependency';
    else if (p.releaseAt > 0) hold = p.releaseHold;
    const loss = p.dataLossMinutes;
    return {
      systemId: s.id,
      impact: p.impact,
      action: p.action,
      copy: p.copy,
      minutes: p.minutes,
      proven: p.proven,
      needsCrew: p.needsCrew,
      releaseAt: p.releaseAt,
      start: st,
      finish: fin,
      crew: crewOf.get(s.id) ?? null,
      hold,
      heldBy: hold === 'dependency' ? latestDep : null,
      needs: p.deps,
      sites: p.sites,
      dataLossMinutes: loss,
      unboundedLoss: p.unboundedLoss,
      metRto: fin <= s.rtoMinutes,
      metRpo: p.unboundedLoss ? false : loss === null ? null : loss <= s.rpoMinutes,
      notes: p.notes,
    };
  });
  const outcomeById = new Map(outcomes.map((o) => [o.systemId, o]));
  const impactedOutcomes = outcomes.filter((o) => o.impact !== 'unaffected');
  const route = [...impactedOutcomes].sort(
    (a, b) => a.finish - b.finish || a.start - b.start || a.systemId.localeCompare(b.systemId),
  );

  // 6. Capability curve: each system weighted by tier, clinic systems by the share of clinics hit.
  const weightOf = (s: SystemRecord) => TIER_WEIGHT[s.tier];
  const total = systems.reduce((sum, s) => sum + weightOf(s), 0);
  const lostShare = (s: SystemRecord, o: Outcome) =>
    o.impact === 'unaffected' ? 0 : s.hosting === 'clinic' ? Math.min(1, o.sites / CLINIC_COUNT) : 1;
  let available = total;
  for (const s of systems) available -= weightOf(s) * lostShare(s, outcomeById.get(s.id) as Outcome);
  const curve: CurvePoint[] = [{ minute: 0, available: total ? available / total : 1 }];
  const times = [...new Set(route.map((o) => o.finish))].sort((a, b) => a - b);
  for (const minute of times) {
    for (const o of route) {
      if (o.finish === minute) {
        const s = byId.get(o.systemId) as SystemRecord;
        available += weightOf(s) * lostShare(s, o);
      }
    }
    curve.push({ minute, available: total ? Math.min(1, available / total) : 1 });
  }

  const critical = impactedOutcomes.filter((o) => byId.get(o.systemId)?.tier === 1);
  return {
    scenario: def,
    params: { ...params, crews },
    outcomes,
    byId: outcomeById,
    route,
    impacted: impactedOutcomes.length,
    missedRto: impactedOutcomes.filter((o) => o.metRto === false).length,
    missedRpo: impactedOutcomes.filter((o) => o.metRpo === false).length,
    criticalBackAt: critical.length ? Math.max(...critical.map((o) => o.finish)) : 0,
    allBackAt: impactedOutcomes.length ? Math.max(...impactedOutcomes.map((o) => o.finish)) : 0,
    crewMinutes: impactedOutcomes.filter((o) => o.needsCrew).reduce((sum, o) => sum + o.minutes, 0),
    curve,
  };
}
