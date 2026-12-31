/**
 * Readiness: targets against proven capability. The key fact for each system is its last proven
 * restore, how old it is and how long it took. Everything else (backup schedule, copy protection)
 * is what makes the next restore likely to work.
 */
import { daysBetween, formatAge, formatDuration } from './format';
import { targetConflicts } from './graph';
import type { SpecId } from './hipaa';
import { DAY, MINUTE, PROOF_INTERVAL_DAYS } from './org';
import type { BackupCopy, RestoreTest, SystemRecord, TestType, Tier } from './types';

/** Test types that prove the whole system can be brought back, not just a file. */
export const PROOF_TYPES: readonly TestType[] = ['full-restore', 'failover', 'rebuild', 'vendor-report'];

export const WEIGHTS = { proof: 40, rto: 25, rpo: 20, protection: 15 } as const;
export const TIER_WEIGHT: Record<Tier, number> = { 1: 3, 2: 2, 3: 1 };
/** Proof counts as "expiring" this many days before it goes stale. */
export const EXPIRING_DAYS = 30;

export type Status = 'proven' | 'at-risk' | 'unproven';

export type GapKind =
  | 'no-backup'
  | 'backup-failing'
  | 'rpo-design'
  | 'no-protected-copy'
  | 'single-site'
  | 'never-tested'
  | 'last-failed'
  | 'last-partial'
  | 'proof-stale'
  | 'rto-missed'
  | 'vendor-rto'
  | 'target-conflict'
  | 'no-integrity-check';

export interface Gap {
  id: string;
  systemId: string;
  kind: GapKind;
  /** 3 is the most serious. */
  severity: 1 | 2 | 3;
  title: string;
  detail: string;
  spec: SpecId;
}

export interface Part {
  points: number;
  max: number;
  note: string;
}

export interface Assessment {
  systemId: string;
  score: number;
  parts: { proof: Part; rto: Part; rpo: Part; protection: Part };
  status: Status;
  /** Latest passing test of a proving type. */
  lastProof: RestoreTest | null;
  /** Latest test of a proving type, whatever its result. */
  latestAttempt: RestoreTest | null;
  proofAgeDays: number | null;
  proofDueAt: number | null;
  proofIntervalDays: number;
  /** Proof is still in date but expires within EXPIRING_DAYS. */
  expiring: boolean;
  /** Minutes the last proven restore took. */
  provenRestoreMinutes: number | null;
  gaps: Gap[];
}

const SEVERITY: Record<GapKind, 1 | 2 | 3> = {
  'no-backup': 3,
  'backup-failing': 3,
  'never-tested': 3,
  'last-failed': 3,
  'rto-missed': 2,
  'proof-stale': 2,
  'last-partial': 2,
  'no-protected-copy': 2,
  'single-site': 2,
  'rpo-design': 2,
  'vendor-rto': 2,
  'target-conflict': 1,
  'no-integrity-check': 1,
};

export const SPEC_FOR: Record<GapKind, SpecId> = {
  'no-backup': 'A',
  'backup-failing': 'A',
  'rpo-design': 'A',
  'no-protected-copy': 'A',
  'single-site': 'A',
  'never-tested': 'D',
  'last-failed': 'D',
  'last-partial': 'D',
  'proof-stale': 'D',
  'no-integrity-check': 'D',
  'rto-missed': 'B',
  'vendor-rto': 'B',
  'target-conflict': 'E',
};

const byTimeDesc = (a: RestoreTest, b: RestoreTest) => b.performedAt - a.performedAt;

export function testsFor(tests: readonly RestoreTest[], systemId: string): RestoreTest[] {
  return tests.filter((t) => t.systemId === systemId).sort(byTimeDesc);
}

/** A copy is current when its last good run is no older than one and a half intervals. */
export function copyIsCurrent(copy: BackupCopy, now: number): boolean {
  if (copy.lastSuccessAt === null) return false;
  return now - copy.lastSuccessAt <= copy.intervalMinutes * 1.5 * MINUTE;
}

/** Copies an attacker holding our administrator accounts cannot change. */
export function isProtectedCopy(copy: BackupCopy): boolean {
  return copy.immutable || copy.location === 'offline' || copy.location === 'vendor';
}

export function isOffsiteCopy(copy: BackupCopy): boolean {
  return copy.location !== 'onsite';
}

function proofPart(
  last: RestoreTest | null,
  latest: RestoreTest | null,
  interval: number,
  now: number,
): Part {
  const max = WEIGHTS.proof;
  if (latest && latest.result === 'fail') return { points: 0, max, note: 'The latest restore test failed.' };
  if (!last) return { points: 0, max, note: 'No full restore has ever been proven.' };
  const age = daysBetween(last.performedAt, now);
  if (age <= interval)
    return { points: max, max, note: `Proven ${formatAge(age)} ago, inside the ${interval}-day policy.` };
  const points = Math.max(0, Math.round(max * (1 - (age - interval) / interval)));
  return { points, max, note: `Proven ${formatAge(age)} ago; policy is every ${interval} days.` };
}

function rtoPart(sys: SystemRecord, last: RestoreTest | null): Part {
  const max = WEIGHTS.rto;
  const took = last?.restoreMinutes ?? null;
  if (!last || took === null) return { points: 0, max, note: 'No measured restore time.' };
  const target = formatDuration(sys.rtoMinutes);
  if (took <= sys.rtoMinutes)
    return { points: max, max, note: `Restored in ${formatDuration(took)} against ${target}.` };
  if (took <= sys.rtoMinutes * 1.5)
    return { points: 10, max, note: `Restored in ${formatDuration(took)}, over the ${target} target.` };
  return { points: 0, max, note: `Restored in ${formatDuration(took)}, far over the ${target} target.` };
}

function rpoPart(sys: SystemRecord, now: number): Part {
  const max = WEIGHTS.rpo;
  if (sys.backupKind === 'stateless') return { points: max, max, note: 'Nothing unique to lose.' };
  if (sys.copies.length === 0) return { points: 0, max, note: 'No backup.' };
  const fastest = Math.min(...sys.copies.map((c) => c.intervalMinutes));
  const design = fastest <= sys.rpoMinutes ? 12 : 0;
  const fresh = sys.copies.some((c) => copyIsCurrent(c, now)) ? 8 : 0;
  const parts = [
    design ? `Backs up every ${formatDuration(fastest)}` : `Backs up every ${formatDuration(fastest)} only`,
    `against a ${formatDuration(sys.rpoMinutes)} RPO`,
  ];
  return {
    points: design + fresh,
    max,
    note: `${parts.join(' ')}${fresh ? '.' : ', and no copy is current.'}`,
  };
}

function protectionPart(sys: SystemRecord): Part {
  const max = WEIGHTS.protection;
  if (sys.backupKind === 'stateless') return { points: max, max, note: 'Rebuilt from a standard image.' };
  const prot = sys.copies.some(isProtectedCopy);
  const off = sys.copies.some(isOffsiteCopy);
  const notes = [
    prot ? 'a copy ransomware cannot alter' : 'no immutable or offline copy',
    off ? 'a copy away from the server room' : 'every copy in the server room',
  ];
  return { points: (prot ? 8 : 0) + (off ? 7 : 0), max, note: `Has ${notes.join(' and ')}.` };
}

function gap(sys: SystemRecord, kind: GapKind, title: string, detail: string, suffix = ''): Gap {
  return {
    id: `${sys.id}:${kind}${suffix}`,
    systemId: sys.id,
    kind,
    severity: SEVERITY[kind],
    title,
    detail,
    spec: SPEC_FOR[kind],
  };
}

function systemGaps(
  sys: SystemRecord,
  last: RestoreTest | null,
  latest: RestoreTest | null,
  interval: number,
  now: number,
): Gap[] {
  const out: Gap[] = [];
  const needsCopies = sys.backupKind === 'data' || sys.backupKind === 'config' || sys.backupKind === 'none';

  if (needsCopies && sys.copies.length === 0) {
    out.push(
      gap(
        sys,
        'no-backup',
        'No backup',
        `${sys.name} has nothing backing it up. A failed disk or a deleted file is permanent.`,
      ),
    );
  }
  for (const c of sys.copies) {
    if (!copyIsCurrent(c, now)) {
      const age =
        c.lastSuccessAt === null
          ? 'has never completed'
          : `last succeeded ${formatAge(daysBetween(c.lastSuccessAt, now))} ago`;
      out.push(
        gap(
          sys,
          'backup-failing',
          'Backup job failing',
          `"${c.label}" ${age}; it should run every ${formatDuration(c.intervalMinutes)}.`,
          `:${c.id}`,
        ),
      );
    }
  }
  if (needsCopies && sys.copies.length > 0) {
    const fastest = Math.min(...sys.copies.map((c) => c.intervalMinutes));
    if (fastest > sys.rpoMinutes) {
      out.push(
        gap(
          sys,
          'rpo-design',
          'Backups too far apart for the RPO',
          `The most frequent copy runs every ${formatDuration(fastest)}, so up to ${formatDuration(fastest)} of work could be lost against a ${formatDuration(sys.rpoMinutes)} RPO.`,
        ),
      );
    }
    if (!sys.copies.some(isProtectedCopy)) {
      out.push(
        gap(
          sys,
          'no-protected-copy',
          'No immutable or offline copy',
          'Every copy can be deleted or encrypted with the same administrator accounts an attacker would use.',
        ),
      );
    }
    if (!sys.copies.some(isOffsiteCopy)) {
      out.push(
        gap(
          sys,
          'single-site',
          'Every copy is in the server room',
          'A fire, flood or theft in the Asheville server room would take the system and all of its backups.',
        ),
      );
    }
  }

  if (latest && latest.result === 'fail') {
    out.push(
      gap(
        sys,
        'last-failed',
        'Latest restore test failed',
        latest.notes || 'The most recent restore test did not bring the system back.',
      ),
    );
  } else if (latest && latest.result === 'partial') {
    out.push(
      gap(
        sys,
        'last-partial',
        'Latest restore test only partly worked',
        latest.notes || 'The most recent restore test left part of the system unrecovered.',
      ),
    );
  }
  if (!last) {
    if (!latest || latest.result !== 'fail') {
      out.push(
        gap(
          sys,
          'never-tested',
          'Restore never proven',
          `Nobody has restored ${sys.name} from backup and timed it. The ${formatDuration(sys.rtoMinutes)} target is a hope.`,
        ),
      );
    }
  } else {
    const age = daysBetween(last.performedAt, now);
    if (age > interval) {
      out.push(
        gap(
          sys,
          'proof-stale',
          'Restore proof out of date',
          `Last proven ${formatAge(age)} ago. Tier ${sys.tier} systems need a proven restore every ${interval} days.`,
        ),
      );
    }
    if (last.restoreMinutes !== null && last.restoreMinutes > sys.rtoMinutes) {
      out.push(
        gap(
          sys,
          'rto-missed',
          'Proven restore is slower than the RTO',
          `The last restore took ${formatDuration(last.restoreMinutes)} against a ${formatDuration(sys.rtoMinutes)} target.`,
        ),
      );
    }
    if (!last.integrityChecked && last.type !== 'vendor-report') {
      out.push(
        gap(
          sys,
          'no-integrity-check',
          'Restored data was not checked',
          'The last restore was not compared with the source, so a silently corrupt backup would pass.',
        ),
      );
    }
  }
  if (sys.vendor && sys.vendor.contractRtoMinutes > sys.rtoMinutes) {
    out.push(
      gap(
        sys,
        'vendor-rto',
        'Vendor contract allows longer than the RTO',
        `${sys.vendor.name} commits to ${formatDuration(sys.vendor.contractRtoMinutes)}; Cedarline's target is ${formatDuration(sys.rtoMinutes)}. Close the gap in the contract or in the emergency mode plan.`,
      ),
    );
  }
  return out;
}

export function assessSystem(sys: SystemRecord, tests: readonly RestoreTest[], now: number): Assessment {
  const mine = testsFor(tests, sys.id).filter((t) => t.performedAt <= now && PROOF_TYPES.includes(t.type));
  const latestAttempt = mine[0] ?? null;
  const lastProof = mine.find((t) => t.result === 'pass') ?? null;
  const interval = PROOF_INTERVAL_DAYS[sys.tier];
  const parts = {
    proof: proofPart(lastProof, latestAttempt, interval, now),
    rto: rtoPart(sys, lastProof),
    rpo: rpoPart(sys, now),
    protection: protectionPart(sys),
  };
  const score = parts.proof.points + parts.rto.points + parts.rpo.points + parts.protection.points;
  const proofAgeDays = lastProof ? daysBetween(lastProof.performedAt, now) : null;
  const proofDueAt = lastProof ? lastProof.performedAt + interval * DAY : null;
  const fresh = proofAgeDays !== null && proofAgeDays <= interval;
  const rtoMet = (lastProof?.restoreMinutes ?? Infinity) <= sys.rtoMinutes;
  const failedLast = latestAttempt?.result === 'fail';
  const status: Status =
    !lastProof || failedLast ? 'unproven' : fresh && rtoMet && score >= 75 ? 'proven' : 'at-risk';
  return {
    systemId: sys.id,
    score,
    parts,
    status,
    lastProof,
    latestAttempt,
    proofAgeDays,
    proofDueAt,
    proofIntervalDays: interval,
    expiring: fresh && proofDueAt !== null && proofDueAt - now <= EXPIRING_DAYS * DAY,
    provenRestoreMinutes: lastProof?.restoreMinutes ?? null,
    gaps: systemGaps(sys, lastProof, latestAttempt, interval, now),
  };
}

export interface Survey {
  /** Criticality-weighted average of system scores, 0 to 100. */
  readiness: number;
  byId: Map<string, Assessment>;
  counts: Record<Status, number>;
  tier1: { total: number; proven: number };
  /** Every gap, most serious first. */
  gaps: Gap[];
}

export function gapRank(g: Gap, tier: Tier): number {
  return g.severity * 10 + (4 - tier) * 3;
}

export function survey(systems: readonly SystemRecord[], tests: readonly RestoreTest[], now: number): Survey {
  const byId = new Map<string, Assessment>();
  for (const s of systems) byId.set(s.id, assessSystem(s, tests, now));

  const sysById = new Map(systems.map((s) => [s.id, s]));
  for (const c of targetConflicts(systems)) {
    const sys = sysById.get(c.systemId);
    const dep = sysById.get(c.dependencyId);
    const a = byId.get(c.systemId);
    if (!sys || !dep || !a) continue;
    a.gaps.push(
      gap(
        sys,
        'target-conflict',
        'RTO tighter than a dependency',
        `${sys.name} has a ${formatDuration(sys.rtoMinutes)} RTO but needs ${dep.name}, which is allowed ${formatDuration(dep.rtoMinutes)}.`,
        `:${dep.id}`,
      ),
    );
  }

  let weighted = 0;
  let weights = 0;
  const counts: Record<Status, number> = { proven: 0, 'at-risk': 0, unproven: 0 };
  const tier1 = { total: 0, proven: 0 };
  for (const s of systems) {
    const a = byId.get(s.id) as Assessment;
    weighted += a.score * TIER_WEIGHT[s.tier];
    weights += TIER_WEIGHT[s.tier];
    counts[a.status] += 1;
    if (s.tier === 1) {
      tier1.total += 1;
      if (a.status === 'proven') tier1.proven += 1;
    }
  }
  const gaps = [...byId.values()]
    .flatMap((a) => a.gaps)
    .sort((x, y) => {
      const tx = sysById.get(x.systemId)?.tier ?? 3;
      const ty = sysById.get(y.systemId)?.tier ?? 3;
      return gapRank(y, ty) - gapRank(x, tx) || x.id.localeCompare(y.id);
    });
  return {
    readiness: weights ? Math.round(weighted / weights) : 0,
    byId,
    counts,
    tier1,
    gaps,
  };
}
