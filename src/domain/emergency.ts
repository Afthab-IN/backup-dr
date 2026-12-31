/**
 * Emergency mode operations (164.308(a)(7)(ii)(C)): how clinics keep seeing patients, and keep
 * patient information protected, while systems are down. Each procedure names the systems whose
 * loss sets it off and the systems its fallback relies on, so a scenario can show when the
 * fallback is down too.
 */
import type { Simulation } from './scenario';

export interface Procedure {
  id: string;
  name: string;
  /** Any of these down starts the procedure. */
  triggers: readonly string[];
  /** The fallback only works while all of these are running. */
  reliesOn: readonly string[];
  ownerId: string;
  steps: readonly string[];
  /** How the procedure keeps patient information protected while it runs. */
  safeguard: string;
}

export const PROCEDURES: readonly Procedure[] = [
  {
    id: 'ehr-downtime',
    name: 'EHR downtime procedure',
    triggers: ['ehr'],
    reliesOn: ['downtime-pcs'],
    ownerId: 'hyusuf',
    steps: [
      'Print the day’s schedule, problem lists, allergies and medication lists from the downtime viewer PC.',
      'Chart on paper encounter forms; prescriptions on numbered paper pads, controlled substances deferred.',
      'Back-enter every paper encounter within 72 hours of the EHR returning, second person checks.',
    ],
    safeguard: 'Printed records stay at the front desk in a locked tray and are shredded after back-entry.',
  },
  {
    id: 'lab-fallback',
    name: 'Lab orders and results by fax',
    triggers: ['lab-link', 'interface-engine'],
    reliesOn: ['fax'],
    ownerId: 'hyusuf',
    steps: [
      'Fax paper requisitions to Pinecrest Labs; their courier keeps the normal pickup times.',
      'Critical results are phoned to the ordering clinician; the rest arrive by fax.',
      'Results received on paper are scanned into the chart once the interface is back.',
    ],
    safeguard: 'Fax numbers come from the verified list in the downtime binder, never from a search.',
  },
  {
    id: 'phones',
    name: 'Phone failover',
    triggers: ['voip'],
    reliesOn: [],
    ownerId: 'tbrennan',
    steps: [
      'Ask the carrier to forward every clinic main number to the answering service.',
      'Answering service takes messages and sends them to the on-call clinician by text.',
    ],
    safeguard: 'The answering service is under a business associate agreement.',
  },
  {
    id: 'sign-in',
    name: 'Break-glass sign-in',
    triggers: ['identity'],
    reliesOn: ['password-manager'],
    ownerId: 'tbrennan',
    steps: [
      'Two of the three IT staff open the break-glass vault entry together.',
      'Use the cloud-only emergency administrator accounts to reach Microsoft 365 and the EHR admin console.',
      'Rotate the break-glass passwords as soon as normal sign-in works again.',
    ],
    safeguard: 'Every break-glass sign-in alerts the privacy and security officer.',
  },
  {
    id: 'clinic-dark',
    name: 'Clinic without network or power',
    triggers: ['clinic-network', 'workstations'],
    reliesOn: [],
    ownerId: 'hyusuf',
    steps: [
      'Front desk calls the day’s patients; urgent visits move to the nearest open clinic.',
      'Vaccine fridges stay shut; log temperatures by hand every hour and move stock if a fridge passes 8 °C.',
      'Clinicians at an open clinic use a downtime kit laptop on its cellular hotspot.',
    ],
    safeguard: 'Downtime laptops have full-disk encryption and no saved passwords.',
  },
  {
    id: 'billing-hold',
    name: 'Claims hold',
    triggers: ['clearinghouse', 'ehr'],
    reliesOn: [],
    ownerId: 'emorales',
    steps: [
      'Stop claim submission and keep charge slips in date order.',
      'Release the backlog in daily batches once the clearinghouse link is tested.',
    ],
    safeguard: 'Charge slips are stored in the locked billing office.',
  },
];

export interface ActiveProcedure {
  procedure: Procedure;
  /** The trigger systems that are down in this scenario. */
  triggeredBy: string[];
  /** Fallback systems that are also down, so the fallback does not work at first. */
  fallbackDown: string[];
  /** Minute the fallback becomes usable: 0 when nothing it relies on is down. */
  fallbackFrom: number;
  /** Minute the procedure can stop: every trigger system is back. */
  until: number;
}

/** Procedures a scenario sets off, with a warning when the fallback is down as well. */
export function activeProcedures(sim: Simulation, procedures = PROCEDURES): ActiveProcedure[] {
  const out: ActiveProcedure[] = [];
  for (const procedure of procedures) {
    const triggeredBy = procedure.triggers.filter((id) => {
      const o = sim.byId.get(id);
      return o !== undefined && o.impact !== 'unaffected';
    });
    if (triggeredBy.length === 0) continue;
    const fallbackDown = procedure.reliesOn.filter((id) => {
      const o = sim.byId.get(id);
      return o !== undefined && o.impact !== 'unaffected';
    });
    out.push({
      procedure,
      triggeredBy,
      fallbackDown,
      fallbackFrom: Math.max(0, ...fallbackDown.map((id) => sim.byId.get(id)?.finish ?? 0)),
      until: Math.max(...triggeredBy.map((id) => sim.byId.get(id)?.finish ?? 0)),
    });
  }
  return out;
}
