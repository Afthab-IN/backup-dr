import { formatDuration } from '../domain/format';
import type { Outcome, Simulation } from '../domain/scenario';
import type { SystemRecord } from '../domain/types';

const L = 120;
const R = 28;
const W = 1240;
const TOP = 26;
const CURVE_H = 128;
const LANE_H = 30;
const LANE_GAP = 6;

const TICKS = [0, 60, 240, 720, 1440, 2880, 4320, 7200, 10080];

interface Props {
  sim: Simulation;
  systems: ReadonlyMap<string, SystemRecord>;
  hovered: string | null;
  onHover: (id: string | null) => void;
}

/**
 * The climb back: an elevation profile of the recovery. The top band is the share of services
 * running (criticality-weighted) over time, from the cliff at the incident back to full; below it,
 * each crew's work as a lane, and a lane for waits nobody at Cedarline can shorten. Time runs on a
 * square-root scale so the first hours and the last days both fit.
 */
export function ClimbChart({ sim, systems, hovered, onHover }: Props) {
  const end = Math.max(sim.allBackAt, 60) * 1.04;
  const plotW = W - L - R;
  const x = (t: number) => L + Math.sqrt(Math.max(0, t) / end) * plotW;
  const yCurve = (share: number) => TOP + (1 - share) * CURVE_H;

  const crews = sim.params.crews;
  const waits = sim.route.filter((o) => !o.needsCrew);
  const lanes: { label: string; items: Outcome[] }[] = Array.from({ length: crews }, (_, i) => ({
    label: `Crew ${i + 1}`,
    items: sim.route.filter((o) => o.crew === i),
  }));
  if (waits.length) lanes.push({ label: 'Waiting', items: waits });
  const lanesTop = TOP + CURVE_H + 44;
  const H = lanesTop + lanes.length * (LANE_H + LANE_GAP) + 34;

  // Stepped curve: flat at 100% before the incident, the cliff, then a step up at each return.
  const pts = sim.curve;
  let d = `M${L - 70} ${yCurve(1)}H${x(0)}V${yCurve(pts[0]?.available ?? 1)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i] as (typeof pts)[number];
    d += `H${x(p.minute).toFixed(1)}V${yCurve(p.available).toFixed(1)}`;
  }
  d += `H${x(end)}`;
  const area = `${d}V${yCurve(0)}H${L - 70}Z`;

  // Moments that hold work back: declaring, containment, hardware, power, the vendor.
  const marks = new Map<number, string>();
  for (const o of sim.route) {
    if (o.hold === 'containment') marks.set(o.releaseAt, 'Attacker contained');
    if (o.hold === 'hardware') marks.set(o.releaseAt, 'Replacement hardware arrives');
    if (o.hold === 'power') marks.set(o.releaseAt, 'Power back');
    if (o.action === 'vendor') marks.set(o.finish, 'Vendor back');
  }
  const ticks = TICKS.filter((t) => t <= end);

  return (
    <figure className="climb">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="climb-title climb-desc">
        <title id="climb-title">Recovery profile for {sim.scenario.name}</title>
        <desc id="climb-desc">
          {`Services drop to ${Math.round((pts[0]?.available ?? 1) * 100)}% at the incident and are fully back after ${formatDuration(sim.allBackAt)}. `}
          {sim.route
            .map(
              (o) =>
                `${systems.get(o.systemId)?.name}: ${formatDuration(o.start)} to ${formatDuration(o.finish)}${o.crew !== null ? `, crew ${o.crew + 1}` : ''}`,
            )
            .join('. ')}
        </desc>
        <defs>
          <pattern
            id="climb-hatch"
            patternUnits="userSpaceOnUse"
            width="6"
            height="6"
            patternTransform="rotate(40)"
          >
            <line x1="0" y1="0" x2="0" y2="6" className="climb-hatch-line" />
          </pattern>
        </defs>

        {[0, 0.5, 1].map((s) => (
          <g key={s} className="climb-grid">
            <line x1={L - 70} x2={W - R} y1={yCurve(s)} y2={yCurve(s)} />
            <text x={L - 78} y={yCurve(s) + 4} textAnchor="end">
              {Math.round(s * 100)}%
            </text>
          </g>
        ))}
        <text x={L - 70} y={TOP - 10} className="climb-axis-title">
          Services running, weighted by criticality
        </text>
        <text x={W - R} y={TOP - 10} textAnchor="end" className="climb-scale-note">
          Time since the incident, square-root scale
        </text>

        {ticks.map((t) => (
          <g key={t} className="climb-tick">
            <line x1={x(t)} x2={x(t)} y1={TOP} y2={H - 26} />
            <text x={x(t)} y={H - 8} textAnchor="middle">
              {t === 0 ? 'Incident' : formatDuration(t)}
            </text>
          </g>
        ))}

        {[...marks].map(([t, label]) => (
          <g key={`${t}${label}`} className="climb-mark">
            <line x1={x(t)} x2={x(t)} y1={TOP} y2={lanesTop - 8} />
            <text x={x(t) + 5} y={TOP + CURVE_H + 22}>
              {label}
            </text>
          </g>
        ))}

        <path d={area} className="climb-area" />
        <path d={d} className="climb-line" />

        {lanes.map((lane, i) => {
          const y = lanesTop + i * (LANE_H + LANE_GAP);
          return (
            <g key={lane.label} className="lane">
              <text x={L - 12} y={y + LANE_H / 2 + 4} textAnchor="end" className="lane-label">
                {lane.label}
              </text>
              <line x1={L} x2={W - R} y1={y + LANE_H} y2={y + LANE_H} className="lane-rule" />
              {lane.items.map((o) => {
                const s = systems.get(o.systemId);
                const x0 = x(o.start);
                const x1 = Math.max(x(o.finish), x0 + 3);
                const rto = s ? x(s.rtoMinutes) : x1;
                const late = o.metRto === false && rto < x1;
                const w = x1 - x0;
                const label = s?.short ?? o.systemId;
                const fits = w > label.length * 6.6 + 10;
                return (
                  <g
                    key={o.systemId}
                    className={`bar ${o.needsCrew ? '' : 'bar-wait'} ${hovered === o.systemId ? 'is-active' : ''} ${hovered && hovered !== o.systemId ? 'is-dim' : ''}`}
                    onMouseEnter={() => onHover(o.systemId)}
                    onMouseLeave={() => onHover(null)}
                  >
                    <rect x={x0} y={y + 3} width={w} height={LANE_H - 6} className="bar-on-time" />
                    {late ? (
                      <rect
                        x={Math.max(x0, rto)}
                        y={y + 3}
                        width={x1 - Math.max(x0, rto)}
                        height={LANE_H - 6}
                        className="bar-late"
                      />
                    ) : null}
                    {!o.needsCrew ? (
                      <rect x={x0} y={y + 3} width={w} height={LANE_H - 6} fill="url(#climb-hatch)" />
                    ) : null}
                    {fits ? (
                      <text x={x0 + 6} y={y + LANE_H / 2 + 4} className="bar-label">
                        {label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
