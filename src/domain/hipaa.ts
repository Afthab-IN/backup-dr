/**
 * 45 CFR 164.308(a)(7) Contingency plan, with its implementation specifications, plus the two
 * related specifications elsewhere in the Security Rule that a contingency plan leans on.
 * Wording is paraphrased from the regulation; "Required" and "Addressable" are as published.
 */

export type SpecId = 'A' | 'B' | 'C' | 'D' | 'E';

export interface Spec {
  id: SpecId;
  citation: string;
  name: string;
  status: 'Required' | 'Addressable';
  /** What the regulation asks for, in plain words. */
  asks: string;
}

export const STANDARD = {
  citation: '45 CFR 164.308(a)(7)(i)',
  name: 'Contingency plan',
  asks: 'Establish, and implement as needed, policies and procedures for responding to an emergency or other occurrence (for example fire, vandalism, system failure and natural disaster) that damages systems containing electronic protected health information.',
} as const;

export const SPECS: Record<SpecId, Spec> = {
  A: {
    id: 'A',
    citation: '164.308(a)(7)(ii)(A)',
    name: 'Data backup plan',
    status: 'Required',
    asks: 'Procedures to create and maintain retrievable exact copies of electronic protected health information.',
  },
  B: {
    id: 'B',
    citation: '164.308(a)(7)(ii)(B)',
    name: 'Disaster recovery plan',
    status: 'Required',
    asks: 'Procedures to restore any loss of data.',
  },
  C: {
    id: 'C',
    citation: '164.308(a)(7)(ii)(C)',
    name: 'Emergency mode operation plan',
    status: 'Required',
    asks: 'Procedures that keep critical business processes running, and protect the security of electronic protected health information, while operating in emergency mode.',
  },
  D: {
    id: 'D',
    citation: '164.308(a)(7)(ii)(D)',
    name: 'Testing and revision procedures',
    status: 'Addressable',
    asks: 'Procedures for periodic testing and revision of contingency plans.',
  },
  E: {
    id: 'E',
    citation: '164.308(a)(7)(ii)(E)',
    name: 'Applications and data criticality analysis',
    status: 'Addressable',
    asks: 'Assess the relative criticality of specific applications and data in support of the other contingency plan components.',
  },
};

export const SPEC_ORDER: readonly SpecId[] = ['A', 'B', 'C', 'D', 'E'];

/** Related specifications outside 164.308(a)(7) that the plan document cites. */
export const RELATED = [
  {
    citation: '164.310(a)(2)(i)',
    name: 'Contingency operations',
    status: 'Addressable',
    asks: 'Procedures that allow facility access in support of restoring lost data under the disaster recovery plan and emergency mode operation plan.',
  },
  {
    citation: '164.312(a)(2)(ii)',
    name: 'Emergency access procedure',
    status: 'Required',
    asks: 'Procedures for obtaining necessary electronic protected health information during an emergency.',
  },
  {
    citation: '164.316(b)(2)',
    name: 'Documentation: time limit, availability, updates',
    status: 'Required',
    asks: 'Keep the documentation for 6 years from creation or last effective date, make it available to the people responsible, and review it periodically.',
  },
] as const;
