import { ArrowRight } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ProofAgeChart } from '../components/ProofAgeChart';
import { StatusMark, STATUS_MEANING } from '../components/Marks';
import { MapScroll } from '../components/MapScroll';
import { TerrainMap } from '../components/TerrainMap';
import { formatDate, formatShortDate } from '../domain/format';
import { SPECS } from '../domain/hipaa';
import { personName } from '../domain/org';
import { WEIGHTS, type Status } from '../domain/readiness';
import { TEST_TYPE_NAMES } from '../domain/testing';
import { useStore } from '../state/store';
import { useTitle } from '../lib/useTitle';

const ORDER: Status[] = ['proven', 'at-risk', 'unproven'];

export function Survey() {
  const { systems, survey, schedule, systemById, introHidden, hideIntro, now } = useStore();
  const [hovered, setHovered] = useState<string | null>(null);
  useTitle('Survey');
  const { tier1 } = survey;
  const top = survey.gaps.slice(0, 6);
  const next = schedule.filter((s) => s.dueAt >= now).slice(0, 4);

  return (
    <div className="survey">
      <section className="front" aria-labelledby="front-title">
        <div className="front-copy">
          {!introHidden ? (
            <p className="intro" role="note">
              A working model of how a small clinic group proves it can recover from ransomware, a fire or a
              vendor outage. Cedarline Health is fictional and nothing leaves your browser.{' '}
              <button type="button" className="link-button" onClick={() => hideIntro(true)}>
                Got it
              </button>
            </p>
          ) : null}
          <h1 id="front-title" className="front-title">
            {tier1.proven} of {tier1.total} critical systems have a restore Cedarline can prove.
          </h1>
          <p className="front-lede">
            Each mark is a system, placed by what it needs. The outer ring depends on nothing and comes back
            first; every ring inward needs the one outside it.
          </p>

          <div className="readiness">
            <p className="readiness-figure">
              <span className="num">{survey.readiness}</span>
              <span className="of">/100</span>
            </p>
            <div className="readiness-text">
              <p>Readiness, weighted by criticality.</p>
              <details className="how">
                <summary>How the score works</summary>
                <p>
                  Each system scores {WEIGHTS.proof} for a full restore proven inside its policy,{' '}
                  {WEIGHTS.rto} for that restore finishing inside its RTO, {WEIGHTS.rpo} for backups that meet
                  its RPO and are running, and {WEIGHTS.protection} for a copy that ransomware cannot alter,
                  kept away from the server room. Critical systems count three times, essential twice.
                </p>
              </details>
            </div>
          </div>

          <p className="legend-lead" id="legend-lead">
            All {systems.length} systems, not just the critical ones
          </p>
          <ul className="legend" aria-labelledby="legend-lead">
            {ORDER.map((st) => (
              <li key={st}>
                <StatusMark status={st} label={false} />
                <span className="legend-count">{survey.counts[st]}</span>
                <span>
                  <strong>{st === 'proven' ? 'Proven' : st === 'at-risk' ? 'At risk' : 'Unproven'}</strong>{' '}
                  {STATUS_MEANING[st]}
                </span>
              </li>
            ))}
          </ul>

          <div className="front-actions">
            <Link to="/scenarios/ransomware" className="btn btn-primary">
              Run a disaster <ArrowRight size={16} weight="bold" aria-hidden="true" />
            </Link>
            <Link to="/systems" className="btn btn-quiet">
              Open the register
            </Link>
          </div>
        </div>

        <div className="front-map">
          <MapScroll>
            <TerrainMap
              systems={systems}
              survey={survey}
              hovered={hovered}
              onHover={setHovered}
              idPrefix="front"
              label="Survey map of Cedarline Health's systems by dependency depth and restore status"
            />
          </MapScroll>
          <HoverCard id={hovered} />
        </div>
      </section>

      <section className="below" aria-label="Survey detail">
        <div className="proof-block">
          <h2>How old is the proof?</h2>
          <p className="section-lede">
            Days since each system last proved a full restore. The tick is its policy: 90 days for critical,
            180 for essential, 365 for the rest.
          </p>
          <ProofAgeChart systems={systems} survey={survey} />
        </div>

        <div className="side-block">
          <h2>Fix these first</h2>
          <ol className="gap-list">
            {top.map((g) => {
              const s = systemById.get(g.systemId);
              return (
                <li key={g.id} className={`gap sev-${g.severity}`}>
                  <Link to={`/systems/${g.systemId}`} className="gap-system">
                    {s?.name}
                  </Link>
                  <p className="gap-title">{g.title}</p>
                  <p className="gap-detail">{g.detail}</p>
                  <p className="cite">
                    {SPECS[g.spec].citation} {SPECS[g.spec].name}
                  </p>
                </li>
              );
            })}
          </ol>
          <Link to="/systems?show=gaps" className="more">
            All {survey.gaps.length} gaps <ArrowRight size={14} aria-hidden="true" />
          </Link>

          <h2 className="booked-title">Booked next</h2>
          <ul className="booked">
            {next.map((b) => (
              <li key={b.id}>
                <span className="booked-date">{formatShortDate(b.dueAt)}</span>
                <span>
                  <Link to={`/systems/${b.systemId}`}>{systemById.get(b.systemId)?.name}</Link>
                  <span className="booked-meta">
                    {TEST_TYPE_NAMES[b.type]}, {personName(b.ownerId)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <Link to="/tests" className="more">
            Test calendar <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}

function HoverCard({ id }: { id: string | null }) {
  const { systemById, survey } = useStore();
  const s = id ? systemById.get(id) : undefined;
  const a = id ? survey.byId.get(id) : undefined;
  if (!s || !a) {
    return (
      <p className="map-hint" aria-hidden="true">
        Point at a mark to see what it needs. Select it to open the system.
      </p>
    );
  }
  return (
    <div className="hovercard" aria-hidden="true">
      <p className="hc-name">{s.name}</p>
      <p className="hc-line">
        <StatusMark status={a.status} /> <span className="hc-score">{a.score}</span>
      </p>
      <p className="hc-line">
        {a.lastProof ? `Last proven ${formatDate(a.lastProof.performedAt)}` : 'Never proven'}
        {a.gaps.length ? `, ${a.gaps.length} gap${a.gaps.length > 1 ? 's' : ''}` : ''}
      </p>
    </div>
  );
}
