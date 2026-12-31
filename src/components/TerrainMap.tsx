import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatDuration } from '../domain/format';
import type { Survey } from '../domain/readiness';
import type { Simulation } from '../domain/scenario';
import { layoutTerrain, type Placed } from '../domain/terrain';
import type { SystemRecord } from '../domain/types';
import { StatusGlyph, STATUS_NAMES } from './Marks';

export const MAP_W = 1000;
export const MAP_H = 640;

interface Props {
  systems: readonly SystemRecord[];
  survey: Survey;
  /** Route mode: impacted systems become numbered waypoints joined by the recovery trail. */
  sim?: Simulation;
  /** Focus mode: one system with what it needs and what needs it. */
  focusId?: string;
  hovered: string | null;
  onHover: (id: string | null) => void;
  idPrefix: string;
  label: string;
  className?: string;
}

const ringName = (d: number, max: number) =>
  d === 0 ? 'depends on nothing' : d === max ? 'returns last' : `${d} step${d > 1 ? 's' : ''} up`;

interface LabelSpot {
  anchor: 'start' | 'middle' | 'end';
  x: number;
  y: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Greedy label placement, as on a printed map: try right, left, below and above each mark (the side
 * facing away from the summit first) and keep the first spot that clears every mark and label
 * already placed, or the least crowded one.
 */
function placeLabels(
  nodes: { id: string; n: Placed; chars: number; lines: number }[],
  cx: number,
): Map<string, LabelSpot> {
  const out = new Map<string, LabelSpot>();
  const taken: Box[] = nodes.map(({ n }) => ({ x: n.x - 11, y: n.y - 11, w: 22, h: 22 }));
  for (const { id, n, chars, lines } of nodes) {
    const w = chars * 7.3 + 4;
    const h = lines * 15 + 2;
    const outward = n.x >= cx ? 'right' : 'left';
    const sides = [outward, outward === 'right' ? 'left' : 'right', 'below', 'above'] as const;
    let best: { spot: LabelSpot; box: Box; cost: number } | null = null;
    for (const side of sides) {
      let spot: LabelSpot;
      let box: Box;
      if (side === 'right') {
        spot = { anchor: 'start', x: n.x + 14, y: n.y + 5 };
        box = { x: n.x + 13, y: n.y - 9, w, h };
      } else if (side === 'left') {
        spot = { anchor: 'end', x: n.x - 14, y: n.y + 5 };
        box = { x: n.x - 13 - w, y: n.y - 9, w, h };
      } else if (side === 'below') {
        spot = { anchor: 'middle', x: n.x, y: n.y + 27 };
        box = { x: n.x - w / 2, y: n.y + 14, w, h };
      } else {
        spot = { anchor: 'middle', x: n.x, y: n.y - 17 - (lines - 1) * 15 };
        box = { x: n.x - w / 2, y: n.y - 15 - h, w, h };
      }
      let cost = taken.reduce((sum, t) => sum + overlap(box, t), 0);
      if (box.x < 14 || box.x + box.w > MAP_W - 14 || box.y < 14 || box.y + box.h > MAP_H - 30) cost += 5000;
      if (!best || cost < best.cost - 0.5) best = { spot, box, cost };
      if (cost === 0) break;
    }
    if (best) {
      out.set(id, best.spot);
      taken.push(best.box);
    }
  }
  return out;
}

/** A gentle arc from one mark to another, bowed to the left of travel. */
function arc(a: { x: number; y: number }, b: { x: number; y: number }, trim = 13): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const s = { x: a.x + ux * trim, y: a.y + uy * trim };
  const e = { x: b.x - ux * (trim + 2), y: b.y - uy * (trim + 2) };
  const bow = Math.min(40, len * 0.16);
  const c = { x: (s.x + e.x) / 2 - uy * bow, y: (s.y + e.y) / 2 + ux * bow };
  return `M${s.x.toFixed(1)} ${s.y.toFixed(1)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
}

export function TerrainMap({
  systems,
  survey,
  sim,
  focusId,
  hovered,
  onHover,
  idPrefix,
  label,
  className,
}: Props) {
  // Layout depends only on the dependency graph, not on scores.
  const graphKey = systems.map((s) => `${s.id}:${s.dependsOn.join('+')}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const terrain = useMemo(() => layoutTerrain(systems, { width: MAP_W, height: MAP_H }), [graphKey]);
  const byId = useMemo(() => new Map(systems.map((s) => [s.id, s])), [systems]);

  const routeIndex = useMemo(() => {
    const m = new Map<string, number>();
    sim?.route.forEach((o, i) => m.set(o.systemId, i + 1));
    return m;
  }, [sim]);

  const active = hovered ?? focusId ?? null;
  const activeSys = active ? byId.get(active) : undefined;
  const needs = new Set(
    activeSys ? (sim ? (sim.byId.get(activeSys.id)?.needs ?? []) : activeSys.dependsOn) : [],
  );
  const neededBy = new Set(
    active ? systems.filter((s) => s.dependsOn.includes(active)).map((s) => s.id) : [],
  );

  // The leg that set each system's start time: the dependency it waited for.
  const legs = sim
    ? sim.route
        .filter((o) => o.hold === 'dependency' && o.heldBy)
        .map((o) => ({ from: o.heldBy as string, to: o.systemId }))
    : [];

  const spots = useMemo(() => {
    const items = systems
      .map((s) => {
        const n = terrain.nodes.get(s.id) as Placed;
        const o = sim?.byId.get(s.id);
        const hit = !!o && o.impact !== 'unaffected';
        return { id: s.id, n, chars: s.short.length, lines: hit ? 2 : 1, hit };
      })
      .sort((a, b) => Number(b.hit) - Number(a.hit) || a.n.depth - b.n.depth);
    return placeLabels(items, terrain.cx);
  }, [systems, terrain, sim]);
  const p = idPrefix;

  return (
    <svg
      className={`terrain ${sim ? 'terrain-route' : ''} ${focusId ? 'terrain-focus' : ''} ${className ?? ''}`}
      viewBox={`0 0 ${MAP_W} ${MAP_H}`}
      role="group"
      aria-label={label}
      onMouseLeave={() => onHover(null)}
    >
      <defs>
        <marker
          id={`${p}-arrow`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 1L9 5L0 9Z" className="arrow-head" />
        </marker>
        <pattern
          id={`${p}-hatch`}
          patternUnits="userSpaceOnUse"
          width="5"
          height="5"
          patternTransform="rotate(40)"
        >
          <line x1="0" y1="0" x2="0" y2="5" className="hatch-line" />
        </pattern>
        {terrain.contours
          .filter((c) => c.index)
          .map((c) => (
            <path key={c.level} id={`${p}-c${c.level}`} d={c.d} />
          ))}
      </defs>

      <g className="neatline" aria-hidden="true">
        <rect x="1" y="1" width={MAP_W - 2} height={MAP_H - 2} className="neat-outer" />
        <rect x="7" y="7" width={MAP_W - 14} height={MAP_H - 14} className="neat-inner" />
        {Array.from({ length: 19 }, (_, i) => (i + 1) * 50).map((x) => (
          <g key={`t${x}`}>
            <line x1={x} y1="1" x2={x} y2={x % 250 === 0 ? 12 : 7} />
            <line x1={x} y1={MAP_H - 1} x2={x} y2={MAP_H - (x % 250 === 0 ? 12 : 7)} />
          </g>
        ))}
        {Array.from({ length: 12 }, (_, i) => (i + 1) * 50).map((y) => (
          <g key={`s${y}`}>
            <line x1="1" y1={y} x2={y % 250 === 0 ? 12 : 7} y2={y} />
            <line x1={MAP_W - 1} y1={y} x2={MAP_W - (y % 250 === 0 ? 12 : 7)} y2={y} />
          </g>
        ))}
      </g>

      <g className="bands" aria-hidden="true">
        {terrain.contours
          .filter((c) => c.index)
          .map((c) => (
            <path key={c.level} d={c.d} className={`band band-${Math.min(5, c.depth ?? 0)}`} />
          ))}
      </g>

      <g className="contours" aria-hidden="true">
        {terrain.contours.map((c) => (
          <path key={c.level} d={c.d} className={c.index ? 'contour contour-index' : 'contour'} />
        ))}
        {terrain.contours
          .filter((c) => c.index && c.depth !== null)
          .map((c) => (
            <text key={`l${c.level}`} className="contour-label" dy="-3">
              <textPath href={`#${p}-c${c.level}`} startOffset={`${((c.labelAt ?? 0.75) * 100).toFixed(1)}%`}>
                {ringName(c.depth ?? 0, terrain.maxDepth)}
              </textPath>
            </text>
          ))}
        <g transform={`translate(${terrain.cx} ${terrain.cy})`} className="summit">
          <path d="M-5 0H5M0 -5V5" />
        </g>
      </g>

      <text x="22" y={MAP_H - 20} className="map-note" aria-hidden="true">
        Contour interval: one dependency
      </text>

      {sim ? (
        <g className="legs" aria-hidden="true">
          {legs.map((l) => {
            const a = terrain.nodes.get(l.from);
            const b = terrain.nodes.get(l.to);
            if (!a || !b) return null;
            const on = active !== null && (active === l.to || active === l.from);
            return (
              <path
                key={`${l.from}-${l.to}`}
                d={arc(a, b)}
                className={`route-trail ${on ? 'is-on' : ''}`}
                markerEnd={`url(#${p}-arrow)`}
              />
            );
          })}
        </g>
      ) : null}

      {active && activeSys ? (
        <g className="ties" aria-hidden="true">
          {[...needs].map((d) => {
            const a = terrain.nodes.get(active);
            const b = terrain.nodes.get(d);
            return a && b ? (
              <line key={`n${d}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="tie tie-needs" />
            ) : null;
          })}
          {[...neededBy].map((d) => {
            const a = terrain.nodes.get(active);
            const b = terrain.nodes.get(d);
            return a && b ? (
              <line key={`b${d}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="tie tie-by" />
            ) : null;
          })}
        </g>
      ) : null}

      <g className="nodes">
        {systems.map((s) => {
          const n = terrain.nodes.get(s.id);
          if (!n) return null;
          const a = survey.byId.get(s.id);
          const status = a?.status ?? 'unproven';
          const o = sim?.byId.get(s.id);
          const step = routeIndex.get(s.id);
          const pl = spots.get(s.id) ?? { anchor: 'start' as const, x: n.x + 14, y: n.y + 5 };
          const dim =
            (sim && o?.impact === 'unaffected') ||
            (active !== null && active !== s.id && !needs.has(s.id) && !neededBy.has(s.id));
          const cls = [
            'node',
            dim ? 'is-dim' : '',
            active === s.id ? 'is-active' : '',
            o && o.impact !== 'unaffected' ? (o.metRto ? 'is-met' : 'is-missed') : '',
          ].join(' ');
          const what = o
            ? o.impact === 'unaffected'
              ? 'not affected'
              : `step ${step}, back at ${formatDuration(o.finish)}, ${o.metRto ? 'inside' : 'outside'} its ${formatDuration(s.rtoMinutes)} RTO`
            : `${STATUS_NAMES[status]}, readiness ${a?.score ?? 0}`;
          return (
            <Link
              key={s.id}
              to={`/systems/${s.id}`}
              className={cls}
              aria-label={`${s.name}: ${what}`}
              onMouseEnter={() => onHover(s.id)}
              onFocus={() => onHover(s.id)}
              onBlur={() => onHover(null)}
            >
              {o && o.impact === 'damaged' ? (
                <circle cx={n.x} cy={n.y} r="21" fill={`url(#${p}-hatch)`} className="damage" />
              ) : null}
              <circle cx={n.x} cy={n.y} r="22" className="hit" />
              {sim ? (
                o && o.impact !== 'unaffected' ? (
                  <g className="waypoint">
                    <circle cx={n.x} cy={n.y} r="11" />
                    <text x={n.x} y={n.y + 4} textAnchor="middle">
                      {step}
                    </text>
                  </g>
                ) : (
                  <circle cx={n.x} cy={n.y} r="3.5" className="spot" />
                )
              ) : (
                <StatusGlyph status={status} x={n.x} y={n.y} size={8.5} />
              )}
              <text x={pl.x} y={pl.y} textAnchor={pl.anchor} className="node-label">
                {s.short}
                {o && o.impact !== 'unaffected' ? (
                  <tspan x={pl.x} dy="15" className="node-time">
                    {formatDuration(o.finish)}
                  </tspan>
                ) : null}
              </text>
            </Link>
          );
        })}
      </g>
    </svg>
  );
}
