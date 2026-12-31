/**
 * The contingency plan document, written from the same records the survey uses. Each section maps
 * to one implementation specification of 45 CFR 164.308(a)(7).
 */
import { activeProcedures, PROCEDURES } from './emergency';
import { formatDate, formatDuration } from './format';
import { recoveryOrder } from './graph';
import { RELATED, SPECS, STANDARD, type SpecId } from './hipaa';
import { DEMO_NOW, PEOPLE, PROOF_INTERVAL_DAYS, personName, SITES, TIER_NAMES } from './org';
import { copyIsCurrent, survey, type Survey } from './readiness';
import { SCENARIOS, simulate } from './scenario';
import { dueList, RESULT_NAMES, TEST_TYPE_NAMES } from './testing';
import type { BackupCopy, RestoreTest, ScheduledTest, SystemRecord } from './types';

export type Block =
  | { kind: 'para'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][]; caption?: string }
  | { kind: 'procedure'; title: string; meta: string; steps: string[]; safeguard: string };

export interface PlanSection {
  id: string;
  number: number;
  title: string;
  citation: string | null;
  /** Required or addressable for an implementation specification; 'Standard' for the standard itself. */
  status: 'Standard' | 'Required' | 'Addressable' | null;
  spec: SpecId | null;
  blocks: Block[];
}

export interface PlanDoc {
  title: string;
  organisation: string;
  version: string;
  generatedAt: number;
  owner: string;
  approver: string;
  sections: PlanSection[];
}

const LOCATION_NAMES: Record<BackupCopy['location'], string> = {
  onsite: 'HQ appliance',
  cloud: 'Cloud vault',
  offline: 'Offline, Charlotte safe',
  vendor: 'Vendor',
};

export function locationName(l: BackupCopy['location']): string {
  return LOCATION_NAMES[l];
}

function spec(id: SpecId) {
  const s = SPECS[id];
  return { citation: s.citation, status: s.status, spec: id, title: s.name };
}

function recoveryMethod(sys: SystemRecord): string {
  if (sys.standby) return `Fail over: ${sys.standby.note}`;
  if (sys.backupKind === 'stateless') return 'Rebuild from the standard image';
  if (sys.backupKind === 'none') return 'Rebuild by hand (no backup)';
  if (sys.vendor && sys.copies.every((c) => c.location === 'vendor')) return `${sys.vendor.name} restores`;
  const best = [...sys.copies].sort((a, b) => a.intervalMinutes - b.intervalMinutes)[0];
  return best ? `Restore from ${best.label.toLowerCase()}` : 'Rebuild';
}

export function buildPlan(
  systems: readonly SystemRecord[],
  tests: readonly RestoreTest[],
  schedule: readonly ScheduledTest[],
  now: number = DEMO_NOW,
  precomputed?: Survey,
): PlanDoc {
  const sv = precomputed ?? survey(systems, tests, now);
  const byId = new Map(systems.map((s) => [s.id, s]));
  const name = (id: string) => byId.get(id)?.name ?? id;
  const ephiCount = systems.filter((s) => s.ephi).length;
  const sections: PlanSection[] = [];
  let n = 0;
  const add = (s: Omit<PlanSection, 'number'>) => sections.push({ ...s, number: ++n });

  add({
    id: 'purpose',
    title: 'Purpose, scope and activation',
    citation: '164.308(a)(7)(i)',
    status: 'Standard',
    spec: null,
    blocks: [
      { kind: 'para', text: STANDARD.asks },
      {
        kind: 'para',
        text: `This plan covers Cedarline Health’s ${SITES.length} clinics, the remote revenue-cycle team and the ${systems.length} systems in the survey, ${ephiCount} of which create, receive, keep or send electronic protected health information.`,
      },
      {
        kind: 'para',
        text: 'The IT manager or the chief operating officer declares a disaster. Declaring starts the emergency mode procedures in section 6 and the recovery order in section 5. The privacy and security officer is told at once and decides whether the event is also a security incident or a breach.',
      },
    ],
  });

  add({
    id: 'roles',
    title: 'Roles',
    citation: null,
    status: null,
    spec: null,
    blocks: [
      {
        kind: 'table',
        head: ['Person', 'Role', 'In an emergency'],
        rows: PEOPLE.map((p) => [
          p.name,
          p.role,
          {
            tbrennan: 'Declares the disaster, runs recovery, owns this plan',
            icastellanos: 'Restores servers, directory and data',
            rvenkataraman: 'Restores clinics, phones and devices; runs downtime drills',
            gachterberg: 'Decides on incident and breach steps; witnesses tests',
            mlindqvist: 'Declares the disaster when the IT manager cannot; approves this plan',
            hyusuf: 'Leads emergency mode in the clinics',
            cbatiste: 'Works with ChartWell and Pinecrest on the EHR and lab link',
            emorales: 'Holds and releases claims',
            pnatarajan: 'Payroll continuity and staff communication',
          }[p.id] ?? '',
        ]),
      },
    ],
  });

  const byTier = [...systems].sort((a, b) => a.tier - b.tier || a.rtoMinutes - b.rtoMinutes);
  add({
    id: 'criticality',
    ...spec('E'),
    blocks: [
      {
        kind: 'para',
        text: 'Each system has a tier, a recovery time objective (RTO: how long the clinics can work without it) and a recovery point objective (RPO: how much recent work can be lost). Tier 1 means patient care or safety stops without it; tier 2 means the business slows down; tier 3 can wait a few days.',
      },
      {
        kind: 'table',
        head: ['System', 'Tier', 'Patient data', 'RTO', 'RPO', 'Owner'],
        rows: byTier.map((s) => [
          s.name,
          `${s.tier} ${TIER_NAMES[s.tier]}`,
          s.ephi ? 'Yes' : 'No',
          formatDuration(s.rtoMinutes),
          s.backupKind === 'stateless' ? 'n/a' : formatDuration(s.rpoMinutes),
          personName(s.ownerId),
        ]),
      },
      ...(sv.gaps.some((g) => g.kind === 'target-conflict')
        ? [
            {
              kind: 'list' as const,
              items: sv.gaps.filter((g) => g.kind === 'target-conflict').map((g) => `Open: ${g.detail}`),
            },
          ]
        : []),
    ],
  });

  add({
    id: 'backup',
    ...spec('A'),
    blocks: [
      {
        kind: 'para',
        text: 'Backups are taken on the schedule below. Copies marked immutable cannot be changed or deleted before their retention ends, even with administrator accounts. Copies are kept in more than one place so a single fire or a single attacker cannot reach all of them.',
      },
      {
        kind: 'table',
        head: ['System', 'Copy', 'Where', 'Immutable', 'Every', 'Kept', 'Last good copy'],
        rows: systems.flatMap((s) =>
          s.copies.length === 0
            ? [
                [
                  s.name,
                  s.backupKind === 'stateless' ? 'Not needed: rebuilt from the standard image' : 'No backup',
                  '',
                  '',
                  '',
                  '',
                  '',
                ],
              ]
            : s.copies.map((c) => [
                s.name,
                c.label,
                LOCATION_NAMES[c.location],
                c.immutable ? 'Yes' : 'No',
                formatDuration(c.intervalMinutes),
                `${c.retentionDays} days`,
                c.lastSuccessAt === null
                  ? 'Never'
                  : `${formatDate(c.lastSuccessAt)}${copyIsCurrent(c, now) ? '' : ' (overdue)'}`,
              ]),
        ),
      },
      ...listOf(sv, 'A', name),
    ],
  });

  const order = recoveryOrder(systems);
  const sims = SCENARIOS.map((d) => simulate(systems, tests, d.id, d.defaults, now));
  add({
    id: 'recovery',
    ...spec('B'),
    blocks: [
      {
        kind: 'para',
        text: 'When everything has to come back, restore in this order. No system starts before the systems it depends on are running. Times are the last proven restore where one exists; otherwise the runbook estimate, marked as unproven.',
      },
      {
        kind: 'table',
        head: ['Step', 'System', 'Needs first', 'Method', 'Proven time', 'RTO'],
        rows: order.map((s, i) => {
          const a = sv.byId.get(s.id);
          return [
            String(i + 1),
            s.name,
            s.dependsOn.map(name).join(', ') || 'Nothing',
            recoveryMethod(s),
            a?.provenRestoreMinutes != null
              ? formatDuration(a.provenRestoreMinutes)
              : `Unproven (estimate ${formatDuration(s.runbookMinutes)})`,
            formatDuration(s.rtoMinutes),
          ];
        }),
      },
      {
        kind: 'table',
        caption: 'Scenario results with the default assumptions and an IT team of three',
        head: ['Scenario', 'Systems hit', 'Critical systems back', 'Everything back', 'Missed RTO'],
        rows: sims.map((sim) => [
          sim.scenario.name,
          String(sim.impacted),
          sim.criticalBackAt ? formatDuration(sim.criticalBackAt) : 'None hit',
          sim.allBackAt ? formatDuration(sim.allBackAt) : 'Nothing hit',
          `${sim.missedRto} of ${sim.impacted}`,
        ]),
      },
      ...listOf(sv, 'B', name),
    ],
  });

  const used = new Set(sims.flatMap((sim) => activeProcedures(sim).map((a) => a.procedure.id)));
  add({
    id: 'emergency',
    ...spec('C'),
    blocks: [
      {
        kind: 'para',
        text: 'These procedures keep patients seen and their information protected while systems are down. Each names what starts it and what its fallback relies on.',
      },
      ...PROCEDURES.map((p): Block => ({
        kind: 'procedure',
        title: p.name,
        meta: `Starts when ${p.triggers.map(name).join(' or ')} is down. ${p.reliesOn.length ? `Relies on ${p.reliesOn.map(name).join(' and ')}.` : 'Relies on nothing in the survey.'} Lead: ${personName(p.ownerId)}.${used.has(p.id) ? '' : ' Not set off by any modelled scenario.'}`,
        steps: [...p.steps],
        safeguard: p.safeguard,
      })),
    ],
  });

  const due = dueList(systems, tests, schedule, now);
  const yearAgo = now - 365 * 86_400_000;
  const recent = tests.filter((t) => t.performedAt >= yearAgo && t.performedAt <= now);
  add({
    id: 'testing',
    ...spec('D'),
    blocks: [
      {
        kind: 'para',
        text: `Every system must prove a full restore (or a vendor must report one) at least every ${PROOF_INTERVAL_DAYS[1]} days for tier 1, ${PROOF_INTERVAL_DAYS[2]} days for tier 2 and ${PROOF_INTERVAL_DAYS[3]} days for tier 3. A test records how long the restore took, how old the restored data was, whether it was checked against the source, who ran it and who witnessed it. A failed or partial test is retested within 30 days. This plan is reviewed after every test that fails, after every real activation, and at least once a year.`,
      },
      {
        kind: 'table',
        caption: `${recent.length} tests in the last 12 months`,
        head: ['System', 'Last proven restore', 'Proof runs out', 'Next booked test'],
        rows: due.map((d) => {
          const a = sv.byId.get(d.system.id);
          return [
            d.system.name,
            a?.lastProof
              ? `${formatDate(a.lastProof.performedAt)}, ${TEST_TYPE_NAMES[a.lastProof.type].toLowerCase()}${a.latestAttempt && a.latestAttempt.result !== 'pass' ? ` (then ${RESULT_NAMES[a.latestAttempt.result].toLowerCase()} on ${formatDate(a.latestAttempt.performedAt)})` : ''}`
              : 'Never',
            d.dueAt ? formatDate(d.dueAt) : 'Now',
            d.booked ? formatDate(d.booked.dueAt) : 'Not booked',
          ];
        }),
      },
      {
        kind: 'table',
        caption: 'Revision history',
        head: ['Version', 'Date', 'Change', 'Approved by'],
        rows: [
          [
            '3.0',
            formatDate(Date.UTC(2025, 11, 9, 15)),
            'Annual review; added downtime viewer PCs',
            'Marcus Lindqvist',
          ],
          [
            '3.1',
            formatDate(Date.UTC(2026, 9, 2, 15)),
            'Interface engine test failure: queue export step added',
            'Marcus Lindqvist',
          ],
          ['3.2', formatDate(now), `Regenerated from the survey (readiness ${sv.readiness})`, 'Pending'],
        ],
      },
      ...listOf(sv, 'D', name),
    ],
  });

  add({
    id: 'related',
    title: 'Related requirements',
    citation: RELATED.map((r) => r.citation).join(', '),
    status: null,
    spec: null,
    blocks: RELATED.map((r): Block => ({
      kind: 'para',
      text: `${r.citation} ${r.name} (${r.status}). ${r.asks} ${
        {
          '164.310(a)(2)(i)':
            'The IT manager and the systems engineer hold server room keys; the Charlotte clinic manager holds the safe combination and opens it for IT at any hour during a declared disaster.',
          '164.312(a)(2)(ii)':
            'Break-glass accounts in the password manager and the downtime viewer PCs give clinicians the records they need when normal sign-in or the EHR is down (section 6).',
          '164.316(b)(2)':
            'Every version of this plan and every restore test record is kept for 6 years in the compliance library.',
        }[r.citation] ?? ''
      }`,
    })),
  });

  return {
    title: 'Contingency Plan',
    organisation: 'Cedarline Health',
    version: '3.2 draft',
    generatedAt: now,
    owner: personName('tbrennan'),
    approver: personName('mlindqvist'),
    sections,
  };
}

function listOf(sv: Survey, id: SpecId, name: (id: string) => string): Block[] {
  const gaps = sv.gaps.filter((g) => g.spec === id);
  if (gaps.length === 0) return [];
  return [
    {
      kind: 'list',
      items: gaps.map((g) => `Open: ${name(g.systemId)}. ${g.title}. ${g.detail}`),
    },
  ];
}
