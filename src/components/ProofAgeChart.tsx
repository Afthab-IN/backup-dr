import { Link } from 'react-router-dom';
import { formatAge } from '../domain/format';
import type { Survey } from '../domain/readiness';
import type { SystemRecord } from '../domain/types';

const ROW = 24;
const LABEL_W = 150;
const PLOT_W = 470;
const MAX_DAYS = 400;
const x = (days: number) => LABEL_W + (Math.min(days, MAX_DAYS) / MAX_DAYS) * PLOT_W;

/**
 * Stakes in the ground: one line per system from its last proven restore to today, with a tick
 * where its policy runs out. Anything past the tick is drawn in rust.
 */
export function ProofAgeChart({ systems, survey }: { systems: readonly SystemRecord[]; survey: Survey }) {
  const rows = systems
    .map((s) => {
      const a = survey.byId.get(s.id);
      const failed = a?.latestAttempt?.result === 'fail';
      const age = a?.proofAgeDays ?? null;
      const ratio = age === null ? 99 : age / (a?.proofIntervalDays ?? 365);
      return { s, a, age, failed, ratio: failed ? 50 + ratio : ratio };
    })
    .sort((p, q) => q.ratio - p.ratio || p.s.name.localeCompare(q.s.name));
  const h = rows.length * ROW + 34;

  return (
    <figure className="proof-chart">
      <svg
        viewBox={`0 0 ${LABEL_W + PLOT_W + 110} ${h}`}
        role="img"
        aria-labelledby="proof-chart-title proof-chart-desc"
      >
        <title id="proof-chart-title">Days since each system last proved a full restore</title>
        <desc id="proof-chart-desc">
          {rows
            .map((r) =>
              r.age === null
                ? `${r.s.name}: never proven`
                : `${r.s.name}: ${r.age} days, policy ${r.a?.proofIntervalDays} days${r.failed ? ', latest test failed' : ''}`,
            )
            .join('. ')}
        </desc>
        {[0, 90, 180, 365].map((d) => (
          <g key={d} className="axis">
            <line x1={x(d)} y1={8} x2={x(d)} y2={h - 22} />
            <text x={x(d)} y={h - 6} textAnchor="middle">
              {d === 0 ? 'today' : `${d} days`}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = 16 + i * ROW;
          const interval = r.a?.proofIntervalDays ?? 365;
          return (
            <g key={r.s.id} className="stake">
              <Link to={`/systems/${r.s.id}`} aria-label={r.s.name}>
                <text x={LABEL_W - 12} y={y + 4} textAnchor="end" className="stake-label">
                  {r.s.short}
                </text>
              </Link>
              <line x1={x(interval)} y1={y - 6} x2={x(interval)} y2={y + 6} className="stake-limit" />
              {r.age === null ? (
                <>
                  <line x1={x(0)} y1={y} x2={x(MAX_DAYS)} y2={y} className="stake-never" />
                  <text x={x(MAX_DAYS) + 8} y={y + 4} className="stake-note is-bad">
                    never proven
                  </text>
                </>
              ) : (
                <>
                  <line x1={x(0)} y1={y} x2={x(Math.min(r.age, interval))} y2={y} className="stake-ok" />
                  {r.age > interval ? (
                    <line x1={x(interval)} y1={y} x2={x(r.age)} y2={y} className="stake-over" />
                  ) : null}
                  <circle
                    cx={x(r.age)}
                    cy={y}
                    r="3.5"
                    className={r.age > interval || r.failed ? 'stake-end is-bad' : 'stake-end'}
                  />
                  <text x={x(r.age) + 9} y={y + 4} className={`stake-note ${r.failed ? 'is-bad' : ''}`}>
                    {r.failed ? `${formatAge(r.age)}, then a failed test` : formatAge(r.age)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
