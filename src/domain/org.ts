/** Cedarline Health: a fictional outpatient group. People, sites and the demo clock. */

/** Thursday 31 December 2026, 09:00 Eastern (EST, UTC-5). Every age and due date is measured from here. */
export const DEMO_NOW = Date.UTC(2026, 11, 31, 14, 0);

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface Person {
  id: string;
  name: string;
  role: string;
}

export const PEOPLE: readonly Person[] = [
  { id: 'tbrennan', name: 'Tomasz Brennan', role: 'IT manager' },
  { id: 'icastellanos', name: 'Imani Castellanos', role: 'Systems engineer' },
  { id: 'rvenkataraman', name: 'Rahul Venkataraman', role: 'Support engineer' },
  { id: 'gachterberg', name: 'Grace Achterberg', role: 'Privacy and security officer' },
  { id: 'mlindqvist', name: 'Marcus Lindqvist', role: 'Chief operating officer' },
  { id: 'hyusuf', name: 'Dr. Halima Yusuf', role: 'Director of clinical operations' },
  { id: 'cbatiste', name: 'Corinne Batiste', role: 'EHR application analyst' },
  { id: 'emorales', name: 'Esteban Morales', role: 'Revenue cycle manager' },
  { id: 'pnatarajan', name: 'Priya Natarajan', role: 'HR director' },
];

const peopleById = new Map(PEOPLE.map((p) => [p.id, p]));

export function person(id: string | null | undefined): Person | undefined {
  return id ? peopleById.get(id) : undefined;
}

export function personName(id: string | null | undefined): string {
  return person(id)?.name ?? 'Unassigned';
}

export interface Site {
  id: string;
  name: string;
  state: string;
  /** Minutes the network cabinet's UPS keeps switches, Wi-Fi and phones up. */
  upsMinutes: number;
  /** A standby generator carries the whole building. */
  generator: boolean;
  hq?: boolean;
}

export const SITES: readonly Site[] = [
  { id: 'asheville', name: 'Asheville', state: 'NC', upsMinutes: 60, generator: true, hq: true },
  { id: 'charlotte', name: 'Charlotte', state: 'NC', upsMinutes: 45, generator: false },
  { id: 'durham', name: 'Durham', state: 'NC', upsMinutes: 30, generator: false },
  { id: 'greenville', name: 'Greenville', state: 'SC', upsMinutes: 30, generator: false },
  { id: 'knoxville', name: 'Knoxville', state: 'TN', upsMinutes: 30, generator: false },
  { id: 'roanoke', name: 'Roanoke', state: 'VA', upsMinutes: 30, generator: false },
  { id: 'chattanooga', name: 'Chattanooga', state: 'TN', upsMinutes: 20, generator: false },
  { id: 'spartanburg', name: 'Spartanburg', state: 'SC', upsMinutes: 30, generator: false },
  { id: 'boone', name: 'Boone', state: 'NC', upsMinutes: 45, generator: false },
];

export const CLINIC_COUNT = SITES.length;

export function site(id: string): Site | undefined {
  return SITES.find((s) => s.id === id);
}

/** Policy: how often each tier must prove a full restore. */
export const PROOF_INTERVAL_DAYS: Record<1 | 2 | 3, number> = { 1: 90, 2: 180, 3: 365 };

export const TIER_NAMES: Record<1 | 2 | 3, string> = {
  1: 'Critical',
  2: 'Essential',
  3: 'Deferrable',
};

export const TIER_MEANING: Record<1 | 2 | 3, string> = {
  1: 'Patient care or safety stops without it',
  2: 'The business slows down without it',
  3: 'Can wait a few days',
};
