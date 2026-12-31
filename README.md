# Backup + DR Readiness

A survey of whether a small clinic group can actually recover: every system's recovery targets against the restores it has proven, a disaster simulator that routes the recovery through the dependency graph and times it against each RTO, and the HIPAA contingency plan written from the same records.

**Live demo:** https://backup-dr.vercel.app

Cedarline Health is a fictional outpatient group with 9 clinics and 162 staff. Every person, vendor, system and test in the demo is made up, and the data never leaves your browser.

![The survey: a topographic map of Cedarline's systems by dependency depth, marked proven, at risk or unproven, beside the headline "3 of 11 critical systems have a restore Cedarline can prove" and a readiness score of 69](docs/screenshots/survey.png)

## The problem

Almost every small IT team can say it has backups. Far fewer can say how long a restore takes, whether the restored data was checked, or what has to come back first. The gap shows up on the worst day: the EHR interface engine restores but its message queue is empty, the directory comes back after the systems that need it to sign in, and the only copy of the backup appliance's configuration was on the backup appliance.

HIPAA asks for this in 164.308(a)(7): a data backup plan, a disaster recovery plan and an emergency mode operation plan (all required), plus testing and revision procedures and an applications and data criticality analysis (both addressable). Most practices answer with a binder written once and never tested against reality.

This survey treats the **age of the last proven restore** as the key number. A backup counts as recoverable only when someone has restored it, timed it and checked it. Everything else on the page follows from that: the score, the gaps, the scenario estimates and the plan.

## What it does

- **The survey (front door).** A topographic map where each system is a survey mark, placed by dependency depth: the outer contour depends on nothing and comes back first, and every ring inward needs the ring outside it. Marks show whether the system is proven, at risk or unproven. The headline is written from the data ("3 of 11 critical systems have a restore Cedarline can prove"), beside a readiness score weighted by criticality, a stake chart of how old each proof is against its policy, the gaps to fix first, and the tests booked next.
- **Disaster scenarios (the signature view).** Pick ransomware, an EHR vendor outage, a clinic power loss or a server room fire and the map turns into a route:
  - waypoints numbered in recovery order, olive when the system is back inside its RTO and rust when it is not, with arrows from the dependency each system waited for;
  - adjustable assumptions in the URL: which clinic loses power and for how long, how long the vendor is down, when replacement servers arrive, and whether two contract engineers join the team of three;
  - "The climb back": criticality-weighted capability over time on a square-root time scale, with a lane per crew, the waiting time, the moment the attacker is contained or the hardware arrives, and rust for every minute past a system's RTO;
  - the recovery order as an itinerary (what is done, from which copy, how much data is lost, and why it started when it did), exportable as CSV;
  - "While it is down": the emergency mode procedures the scenario sets off, with a warning when a procedure's own fallback is down too (lab results by fax while the fax server is encrypted).
- **Systems register** with tier, RTO, RPO, backup copies, last good backup, last proven restore and score, filtered by status, tier and text, plus every gap grouped by the HIPAA implementation specification it falls under. Both export as CSV.
- **System pages** with the score broken into its four parts, gaps with citations, the full test history with evidence and witnesses, the backup copies and how current each is, where the system sits on the map, what it needs and what needs it, how it fares in each scenario, an editor for its targets, and a form to record a restore test.
- **Restore tests**: what needs a test booked before its proof runs out (one click books the next Tuesday evening after clinic hours), a quarter calendar in week rows where a booked test can be recorded or cancelled, and the full log with filters and CSV export.
- **The contingency plan**, written from the survey as it stands: purpose and activation, roles, the criticality analysis, the data backup plan, the disaster recovery plan with the recovery order and a scenario table, emergency mode procedures, testing and revision with the proof table and revision history, and related requirements. Each section carries its CFR citation in the margin. It prints as a clean document and exports as JSON.

### How the score works

Each system scores up to 100:

| Part            | Points | Full marks when                                                                           |
| --------------- | -----: | ----------------------------------------------------------------------------------------- |
| Proven restore  |     40 | A full restore, failover, rebuild or vendor test report passed inside the tier's interval |
| Restore time    |     25 | That restore finished inside the RTO                                                      |
| Backups and RPO |     20 | Backups run often enough for the RPO and the last one succeeded                           |
| Protected copy  |     15 | A copy ransomware cannot alter (immutable, offline or held by a vendor), away from HQ     |

Proof lasts 90 days for critical systems, 180 for essential and 365 for deferrable. A system is **proven** when its proof is in date, inside the RTO and it scores 75 or more; **unproven** when it has never passed or its latest test failed; otherwise **at risk**. Readiness is the average weighted three to one for critical over deferrable systems.

### How a scenario is timed

1. **Damage.** Ransomware encrypts domain-joined systems and every copy those accounts can reach, so only immutable, offline and vendor copies survive. A fire destroys everything in the Asheville server room, including the backup appliance. A vendor outage takes the EHR away. A power loss runs each clinic's network cabinet on its battery, then takes the clinic dark (Asheville has a generator).
2. **Knock-on.** Anything that needs a damaged system is down until it returns.
3. **Duration.** The last passing restore time is used when there is one. A runbook estimate nobody has proven is multiplied by 1.5, a restore from the cloud vault by 1.5 and one from offline media by 1.25 plus two hours to fetch the media. Standbys fail over unless ransomware has encrypted them too.
4. **Schedule.** Work starts once the disaster is declared (and, for ransomware, after four hours of containment). Systems are taken in dependency order, most critical and tightest RTO first, by as many crews as there are, so a system can wait for a dependency, a free crew, containment, hardware or the vendor. Each wait is shown.

## How it works

```mermaid
flowchart LR
  S[Fixed seed and<br/>demo clock] ==> DB[(IndexedDB<br/>systems, tests,<br/>bookings)]
  DB ==> R[Readiness<br/>score, status, gaps,<br/>proof age]
  DB ==> G[Dependency graph<br/>depth, recovery order,<br/>target conflicts]
  G ==> T[Terrain layout<br/>contours by depth]
  G ==> SIM[Scenario simulator<br/>damage, knock-on,<br/>crew schedule]
  R ==> SIM
  SIM ==> E[Emergency mode<br/>procedures]
  R ==> P[Contingency plan<br/>document]
  SIM ==> P
  T ==> UI[Survey map, route,<br/>climb chart, register,<br/>system pages, tests]
  R ==> UI
  SIM ==> UI
  UI ==> W[Record a test,<br/>book a test,<br/>edit targets]
  W ==> DB
```

Everything that decides something lives in `src/domain/` as plain TypeScript with no React or storage code: the dependency graph, the readiness model, the scenario simulator, the emergency procedures, test validation and booking, the plan builder and the map layout. The React views call those functions and save the result to IndexedDB, so a recorded test immediately moves the score, the map, every scenario estimate and the plan.

All times are stored as UTC instants and shown on the Eastern wall clock with the browser's time zone database, so dates and the 18:00 test slots are right across both daylight saving changes. The demo clock is fixed at 09:00 Eastern on Thursday 31 December 2026.

### Project layout

```
src/domain/      graph, readiness, scenario simulator, emergency procedures, testing and booking,
                 contingency plan, terrain layout, HIPAA citations, org model, dates, CSV, seed
src/state/       Dexie (IndexedDB) storage and the React store
src/views/       survey, scenario, register, system page, restore tests, plan
src/components/  shell, survey map, climb chart, proof age chart, status marks, test form
e2e/             Playwright smoke tests and the screenshot script
```

![The ransomware scenario: the recovery route numbered across the map, with 11 of 16 affected systems missing their RTO and the last critical system back after 16 hours 30 minutes](docs/screenshots/scenario.png)

### Nine months of history

The seed builds 21 systems, 99 restore tests and 10 booked tests. The stories in it are the kind a real survey turns up:

- the EHR's last full restore is from August and took 16 hours against a 4 hour RTO;
- the HL7 interface engine restore in September came back with an empty message queue, so two days of lab results had to be resent;
- the backup appliance has never been restored, and its only off-box copy is its configuration export;
- the VoIP system and fax server have never been tested, and the fax server is the lab fallback;
- the directory and the interface engine both need a VM cluster whose RTO is four hours longer than theirs, which the survey records as target conflicts;
- the routine side is healthy: monthly file restores, downtime PC drills and workstation reimages, though only 22 of the 99 tests had a witness.

![The climb back for a server room fire: capability over time on a square-root scale, three crew lanes, the wait for replacement hardware and the time past each RTO in rust](docs/screenshots/climb.png)

## Framework mapping

| Feature                                                                             | HIPAA (45 CFR)                                                                   | SOC 2 (2017 TSC)                                      | ISO/IEC 27001:2022 Annex A                                         | NIST CSF 2.0                                    |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------- |
| Backup copies per system, how current each is, protected and off-site copies vs RPO | 164.308(a)(7)(ii)(A) Data backup plan (required)                                 | A1.2 Backup and recovery infrastructure               | A.8.13 Information backup                                          | PR.DS-11 Backups are created, protected, tested |
| Recovery order from the dependency graph, scenario timing against RTO               | 164.308(a)(7)(ii)(B) Disaster recovery plan (required)                           | A1.2; A1.3 Recovery plan testing                      | A.5.30 ICT readiness for business continuity                       | RC.RP-01, RC.RP-02, RC.RP-03                    |
| Emergency mode procedures per scenario, with the fallback's own dependencies        | 164.308(a)(7)(ii)(C) Emergency mode operation plan (required); 164.312(a)(2)(ii) | A1.2; CC7.5 Recovery from incidents                   | A.5.29 Information security during disruption                      | RS.MA-01; RC.RP-01                              |
| Restore test log with evidence and witnesses, proof age, booking before expiry      | 164.308(a)(7)(ii)(D) Testing and revision procedures (addressable)               | A1.3 Tests recovery plan procedures                   | A.5.30; A.8.13                                                     | PR.DS-11; ID.IM-02 Improvements from tests      |
| Tiers, RTO and RPO per system, target conflicts between dependencies                | 164.308(a)(7)(ii)(E) Applications and data criticality analysis (addressable)    | A1.1 Capacity and availability; CC3.2 Risk assessment | A.5.30; A.5.9 Inventory of information and other associated assets | ID.AM-05 Assets prioritised; GV.OC-04           |
| Server room fire and clinic power loss scenarios                                    | 164.310(a)(2)(i) Contingency operations (addressable)                            | A1.2 Environmental protections                        | A.7.11 Supporting utilities; A.5.30                                | PR.IR-02 Environmental threats                  |
| Contingency plan document with revision history, CSV and JSON exports               | 164.316(b)(1) Documentation; 164.316(b)(2) Time limit, availability and updates  | CC2.1 Information quality; A1.3                       | A.5.37 Documented operating procedures                             | GV.PO-01; ID.IM-04 Plans are maintained         |

The contingency plan standard itself is 164.308(a)(7)(i). The mapping is a practical reading of which control each feature gives evidence for. It is not legal advice and does not make an organisation compliant on its own.

![The contingency plan as a printable document, with its version, owner and approver, contents, and the CFR citation in the margin beside each section](docs/screenshots/plan.png)

## Run it locally

Requires Node 22 and pnpm.

```sh
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install
pnpm dev          # http://localhost:5402
```

Other scripts:

| Script             | What it does                                                                       |
| ------------------ | ---------------------------------------------------------------------------------- |
| `pnpm build`       | Typecheck and build the static site into `dist/`                                   |
| `pnpm preview`     | Serve the build on port 5402 with the same security headers as production          |
| `pnpm lint`        | ESLint and Prettier check                                                          |
| `pnpm typecheck`   | TypeScript in strict mode, no emit                                                 |
| `pnpm test`        | Unit tests (Vitest)                                                                |
| `pnpm test:e2e`    | Builds, serves and runs the Playwright smoke tests in your installed Google Chrome |
| `pnpm screenshots` | Regenerates the README screenshots                                                 |

No environment variables, keys or accounts are needed. **Reset demo data** in the header puts the seeded survey back.

## Tests

- **86 unit tests** in `src/domain/` cover:
  - the dependency graph: depth, everything upstream and downstream, recovery order that never restores a system before what it needs, priority by tier and RTO, cycles refused, and target conflicts;
  - readiness: full marks for a fresh, witnessed, in-RTO restore, never tested, a failed latest test outranking an older pass, proof going stale by tier, slow restores, RPO by design, protected and off-site copies, and the seeded totals the front door leads with;
  - the simulator, for every scenario: nothing starts before its dependencies, no crew works two systems at once, and capability drops then only climbs back to full; plus ransomware containment and surviving copies, more crews never slower, vendor outage length, power loss staying inside one clinic and the generator at HQ, hardware waits in a fire, proven times against inflated estimates, and total data loss when no copy survives;
  - emergency procedures: real triggers and fallbacks, and a warning when the fallback is down;
  - test recording and booking: evidence, times and notes required by result, future dates, foreign copies and self-witnessing refused, ids, booking limits, the suggested evening slot, target bounds, and the quarter calendar across daylight saving;
  - the plan: a section for each of the five implementation specifications with the right citation and required or addressable status, cross-references that point at the right section, and every system in the criticality analysis;
  - the map layout, dates and durations, CSV quoting and formula injection, and the seed: deterministic, valid references, the reserved example domain and no dashes that break the copy rules.
- **22 Playwright smoke tests** run against the production build served with the production Content Security Policy. They cover the front door and its one-time note, the ransomware route with crews and CSV export, scenario assumptions and the generator clinic, register filters, gaps by specification and both exports, recording a test that lifts a score, editing targets with validation, booking a test then recording and cancelling from the calendar, the plan's sections, JSON export and print view, reset, not-found pages, the skip link and focus ring, no sideways scrolling at 375px on nine pages, the response headers, and a check that the built HTML has no inline scripts or styles. Any console error or CSP violation fails the test.
- CI (`.github/workflows/ci.yml`) runs install, lint, typecheck, unit tests, build and the smoke tests on every push.

## Security notes

- **No server, no data leaves the browser.** The survey is built in the browser from a seed and stored in this browser's IndexedDB. There is no analytics, tracking or third-party request.
- **Strict headers** (see `vercel.json`, also applied by `pnpm preview`):
  - `Content-Security-Policy` with `default-src 'self'`, `script-src 'self'` and `style-src 'self'` (no `unsafe-inline`, no `unsafe-eval`), `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.
  - `Strict-Transport-Security` (two years, preload), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
  - `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` set to `same-origin`.
  - `Permissions-Policy` disabling camera, microphone, geolocation, payment, USB, serial and Bluetooth.
- **No inline scripts or style attributes.** The map, the route, the climb chart and the stake chart are SVG drawn with attributes and class names, so the strict `style-src` holds.
- **Text is always text.** Notes, evidence and names are rendered by React as text, never as HTML.
- **CSV exports guard against formula injection**: cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed so spreadsheet apps treat them as text.
- **Only reserved names.** The company, people and vendors are invented, and the only domain is `cedarlinehealth.example`.
- **Fonts are self-hosted** (Archivo and Source Serif 4 via Fontsource). No font CDN.
- **Honest limits.** This is a single-user demo with no sign-in, so who ran or witnessed a test is picked from a list rather than proven, and anyone with the browser can reset the data. The simulator is a planning model: its estimates are only as good as the restore times it has been given, which is the point of testing. A real survey would pull backup job results from the backup software, keep test evidence somewhere testers cannot edit, and take the system list and dependencies from a CMDB.

## Built by

Built by [Syed Afthab](https://afthab-in.github.io/).

MIT licensed. See [LICENSE](LICENSE).
