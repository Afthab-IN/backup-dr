import { DownloadSimple, Warning } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom';
import { ClimbChart } from '../components/ClimbChart';
import { MapScroll } from '../components/MapScroll';
import { TerrainMap } from '../components/TerrainMap';
import { toCsv } from '../domain/csv';
import { activeProcedures } from '../domain/emergency';
import { formatDuration, plural } from '../domain/format';
import { personName, SITES, site } from '../domain/org';
import { SCENARIOS, scenarioDef, simulate, type Outcome, type ScenarioParams } from '../domain/scenario';
import type { SystemRecord } from '../domain/types';
import { actionText } from '../lib/labels';
import { download, stamp } from '../lib/download';
import { useTitle } from '../lib/useTitle';
import { useStore } from '../state/store';
import { NotFound } from './NotFound';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function readParams(sp: URLSearchParams, defaults: ScenarioParams): ScenarioParams {
  const num = (key: string, fallback: number, lo: number, hi: number) => {
    const v = Number(sp.get(key));
    return sp.has(key) && Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : fallback;
  };
  const siteId = sp.get('site');
  return {
    siteId: siteId && site(siteId) ? siteId : defaults.siteId,
    outageHours: num('hours', defaults.outageHours, 1, 96),
    hardwareHours: num('hardware', defaults.hardwareHours, 12, 168),
    crews: num('crews', defaults.crews, 1, 5) >= 5 ? 5 : 3,
  };
}

function holdText(o: Outcome, name: (id: string) => string): string | null {
  switch (o.hold) {
    case 'dependency':
      return o.heldBy ? `Waited for ${name(o.heldBy)}` : null;
    case 'crew':
      return 'Waited for a free crew';
    case 'containment':
      return 'Waited for containment';
    case 'hardware':
      return 'Waited for hardware';
    case 'declare':
      return 'Started once the disaster was declared';
    default:
      return null;
  }
}

export function Scenario() {
  const { id = '' } = useParams();
  const def = scenarioDef(id);
  const [sp, setSp] = useSearchParams();
  const { systems, tests, systemById, survey, now } = useStore();
  const [hovered, setHovered] = useState<string | null>(null);
  useTitle(def ? `${def.name} scenario` : 'Scenario');

  const params = def ? readParams(sp, def.defaults) : null;
  const sim = useMemo(
    () => (def && params ? simulate(systems, tests, def.id, params, now) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [def?.id, params?.siteId, params?.outageHours, params?.hardwareHours, params?.crews, systems, tests, now],
  );
  const procedures = useMemo(() => (sim ? activeProcedures(sim) : []), [sim]);

  if (!def || !params || !sim) return <NotFound what="scenario" />;

  const name = (sid: string) => systemById.get(sid)?.name ?? sid;
  const set = (key: string, value: string | number) => {
    const next = new URLSearchParams(sp);
    next.set(key, String(value));
    setSp(next, { replace: true });
  };
  const keep = sp.get('crews') ? `?crews=${sp.get('crews')}` : '';
  const critical = sim.route.filter((o) => systemById.get(o.systemId)?.tier === 1);

  const exportCsv = () => {
    const rows = sim.route.map((o, i) => {
      const s = systemById.get(o.systemId) as SystemRecord;
      return [
        i + 1,
        s.name,
        s.tier,
        o.impact,
        actionText(o, s),
        o.proven ? 'proven' : 'estimate',
        o.crew === null ? '' : o.crew + 1,
        o.start,
        o.finish,
        s.rtoMinutes,
        o.metRto ? 'yes' : 'no',
        o.unboundedLoss ? 'all' : (o.dataLossMinutes ?? ''),
        s.backupKind === 'stateless' ? '' : s.rpoMinutes,
      ];
    });
    download(
      `cedarline-${def.id}-route-${stamp(now)}.csv`,
      toCsv(
        [
          'Step',
          'System',
          'Tier',
          'Impact',
          'Action',
          'Duration basis',
          'Crew',
          'Start (min)',
          'Back (min)',
          'RTO (min)',
          'Met RTO',
          'Data lost (min)',
          'RPO (min)',
        ],
        rows,
      ),
    );
  };

  return (
    <div className="scenario">
      <nav className="sc-picker" aria-label="Scenarios">
        {SCENARIOS.map((s) => (
          <NavLink key={s.id} to={`/scenarios/${s.id}${keep}`} className="sc-pick">
            {s.name}
          </NavLink>
        ))}
      </nav>

      <section className="sc-main">
        <div className="sc-rail">
          <h1 className="sc-title">{def.name}</h1>
          <p className="sc-summary">{def.summary}</p>

          <form className="sc-params" onSubmit={(e) => e.preventDefault()} aria-label="Scenario assumptions">
            {def.uses.includes('siteId') ? (
              <label className="field">
                <span>Clinic</span>
                <select value={params.siteId} onChange={(e) => set('site', e.target.value)}>
                  {SITES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}, {s.state}
                      {s.generator ? ' (generator)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {def.uses.includes('outageHours') ? (
              <label className="field">
                <span>
                  {def.id === 'power-loss' ? 'Power off for' : 'Vendor down for'}{' '}
                  <output className="field-value">{params.outageHours} hours</output>
                </span>
                <input
                  type="range"
                  min={1}
                  max={def.id === 'power-loss' ? 48 : 96}
                  value={params.outageHours}
                  onChange={(e) => set('hours', e.target.value)}
                />
              </label>
            ) : null}
            {def.uses.includes('hardwareHours') ? (
              <label className="field">
                <span>
                  Replacement servers arrive after{' '}
                  <output className="field-value">{params.hardwareHours} hours</output>
                </span>
                <input
                  type="range"
                  min={12}
                  max={168}
                  step={6}
                  value={params.hardwareHours}
                  onChange={(e) => set('hardware', e.target.value)}
                />
              </label>
            ) : null}
            <fieldset className="field crews">
              <legend>Hands on keyboards</legend>
              {[3, 5].map((n) => (
                <label key={n} className="radio">
                  <input
                    type="radio"
                    name="crews"
                    value={n}
                    checked={params.crews === n}
                    onChange={() => set('crews', n)}
                  />
                  <span>{n === 3 ? 'The IT team of three' : 'Plus two contract engineers'}</span>
                </label>
              ))}
            </fieldset>
          </form>

          {sim.impacted === 0 ? (
            <div className="verdict">
              <p className="verdict-line">Nothing goes down.</p>
              <p className="verdict-sub">
                {def.id === 'power-loss' && site(params.siteId)?.generator
                  ? `${site(params.siteId)?.name} runs on its generator.`
                  : 'The batteries outlast the outage.'}
              </p>
            </div>
          ) : (
            <div className="verdict">
              <p className="verdict-figure">
                <span className="num">{formatDuration(sim.criticalBackAt || sim.allBackAt)}</span>
              </p>
              <p className="verdict-sub">
                {critical.length
                  ? `until the last critical system is back (${plural(critical.length, 'critical system')} hit).`
                  : 'until everything affected is back.'}{' '}
                Everything is back after {formatDuration(sim.allBackAt)}.
              </p>
              <dl className="verdict-facts">
                <div>
                  <dt>Miss their RTO</dt>
                  <dd className={sim.missedRto ? 'is-bad' : ''}>
                    {sim.missedRto} of {sim.impacted}
                  </dd>
                </div>
                <div>
                  <dt>Lose more data than allowed</dt>
                  <dd className={sim.missedRpo ? 'is-bad' : ''}>{sim.missedRpo}</dd>
                </div>
                <div>
                  <dt>Crew hours</dt>
                  <dd>{Math.round(sim.crewMinutes / 60)}</dd>
                </div>
              </dl>
            </div>
          )}
          <button
            type="button"
            className="btn btn-quiet btn-small"
            onClick={exportCsv}
            disabled={sim.impacted === 0}
          >
            <DownloadSimple size={15} aria-hidden="true" /> Recovery order as CSV
          </button>
        </div>

        <div className="sc-map">
          <MapScroll>
            <TerrainMap
              systems={systems}
              survey={survey}
              sim={sim}
              hovered={hovered}
              onHover={setHovered}
              idPrefix="route"
              label={`Recovery route for the ${def.name} scenario: affected systems numbered in the order they come back`}
            />
          </MapScroll>
          <p className="map-key" aria-hidden="true">
            <span className="key-item">
              <svg viewBox="-12 -12 24 24" width="16" height="16">
                <circle r="10" className="key-met" />
              </svg>
              Back inside its RTO
            </span>
            <span className="key-item">
              <svg viewBox="-12 -12 24 24" width="16" height="16">
                <circle r="10" className="key-missed" />
              </svg>
              Misses its RTO
            </span>
            <span className="key-item">
              <svg viewBox="0 0 24 14" width="24" height="14">
                <line x1="1" y1="7" x2="23" y2="7" className="key-trail" />
              </svg>
              Recovery route
            </span>
            <span className="key-item">
              <svg viewBox="-12 -12 24 24" width="16" height="16">
                <circle r="10" className="key-damage" />
              </svg>
              Damaged, not just down
            </span>
          </p>
        </div>
      </section>

      {sim.impacted > 0 ? (
        <>
          <section className="sc-profile" aria-labelledby="climb-h">
            <h2 id="climb-h">The climb back</h2>
            <p className="section-lede">
              Services running over time, and who is doing what. Rust is time past a system’s RTO.
            </p>
            <ClimbChart sim={sim} systems={systemById} hovered={hovered} onHover={setHovered} />
          </section>

          <section className="sc-bottom">
            <div>
              <h2>Recovery order</h2>
              <ol className="route">
                {sim.route.map((o, i) => {
                  const s = systemById.get(o.systemId) as SystemRecord;
                  const late = o.finish - s.rtoMinutes;
                  const hold = holdText(o, name);
                  return (
                    <li
                      key={o.systemId}
                      className={`leg ${o.metRto ? 'is-met' : 'is-missed'} ${hovered === o.systemId ? 'is-active' : ''}`}
                      onMouseEnter={() => setHovered(o.systemId)}
                      onMouseLeave={() => setHovered(null)}
                    >
                      <span className="leg-step" aria-hidden="true">
                        {i + 1}
                      </span>
                      <div className="leg-body">
                        <p className="leg-head">
                          <Link to={`/systems/${s.id}`} className="leg-name">
                            {s.name}
                          </Link>
                          <span className="leg-when tnum">
                            {formatDuration(o.start)} to {formatDuration(o.finish)}
                          </span>
                        </p>
                        <p className="leg-action">{actionText(o, s)}.</p>
                        <p className="leg-facts">
                          <span className={o.metRto ? 'ok' : 'bad'}>
                            RTO {formatDuration(s.rtoMinutes)}:{' '}
                            {o.metRto ? `${formatDuration(-late)} to spare` : `${formatDuration(late)} late`}
                          </span>
                          {o.unboundedLoss ? (
                            <span className="bad">All data lost</span>
                          ) : o.dataLossMinutes !== null ? (
                            <span className={o.metRpo ? '' : 'bad'}>
                              Loses {formatDuration(o.dataLossMinutes)} of data (RPO{' '}
                              {formatDuration(s.rpoMinutes)})
                            </span>
                          ) : null}
                          {hold ? <span>{hold}</span> : null}
                          {o.crew !== null ? <span>Crew {o.crew + 1}</span> : null}
                        </p>
                        {o.notes.length ? <p className="leg-notes">{o.notes.join(' ')}</p> : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <aside className="emergency" aria-labelledby="em-h">
              <h2 id="em-h">While it is down</h2>
              <p className="section-lede">Emergency mode procedures this scenario sets off.</p>
              {procedures.length === 0 ? (
                <p className="empty">None. Nothing that clinics depend on day to day goes down.</p>
              ) : (
                <ul className="procs">
                  {procedures.map((p) => (
                    <li key={p.procedure.id} className="proc">
                      <h3 className="proc-name">{p.procedure.name}</h3>
                      <p className="proc-when tnum">
                        From the start until {formatDuration(p.until)}. Lead:{' '}
                        {personName(p.procedure.ownerId)}.
                      </p>
                      {p.fallbackDown.length ? (
                        <p className="proc-warn">
                          <Warning size={15} weight="bold" aria-hidden="true" /> Its fallback needs{' '}
                          {p.fallbackDown.map(name).join(' and ')}, which{' '}
                          {p.fallbackDown.length > 1 ? 'are' : 'is'} down too until{' '}
                          {formatDuration(p.fallbackFrom)}.
                        </p>
                      ) : null}
                      <details>
                        <summary>Steps</summary>
                        <ol>
                          {p.procedure.steps.map((st) => (
                            <li key={st}>{st}</li>
                          ))}
                        </ol>
                        <p className="proc-safe">{p.procedure.safeguard}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </section>
        </>
      ) : null}
    </div>
  );
}
