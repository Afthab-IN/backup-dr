/**
 * Survey symbols. Shape carries the meaning as well as colour, so the map reads in greyscale and
 * for colour-blind readers: a solid benchmark triangle for a proven restore, an open triangle for
 * proof that is out of date or too slow, and a cross where nothing has been proven.
 */
import type { Status } from '../domain/readiness';

export const STATUS_NAMES: Record<Status, string> = {
  proven: 'Proven',
  'at-risk': 'At risk',
  unproven: 'Unproven',
};

export const STATUS_MEANING: Record<Status, string> = {
  proven: 'restore proven inside policy and inside its RTO',
  'at-risk': 'proven once, but out of date or too slow',
  unproven: 'never proven, or the last test failed',
};

/** The symbol drawn at (x, y) inside an existing SVG. */
export function StatusGlyph({
  status,
  x = 0,
  y = 0,
  size = 9,
}: {
  status: Status;
  x?: number;
  y?: number;
  size?: number;
}) {
  const s = size;
  if (status === 'unproven') {
    return (
      <g className="glyph glyph-unproven" transform={`translate(${x} ${y})`}>
        <path
          d={`M${-s * 0.75} ${-s * 0.75}L${s * 0.75} ${s * 0.75}M${s * 0.75} ${-s * 0.75}L${-s * 0.75} ${s * 0.75}`}
        />
      </g>
    );
  }
  const tri = `M0 ${-s}L${s * 0.92} ${s * 0.65}L${-s * 0.92} ${s * 0.65}Z`;
  return (
    <g className={`glyph glyph-${status}`} transform={`translate(${x} ${y})`}>
      <path d={tri} />
      {status === 'proven' ? <circle r={s * 0.16} cy={s * 0.12} className="glyph-pin" /> : null}
    </g>
  );
}

/** A standalone inline symbol for text, tables and legends. */
export function StatusMark({ status, label = true }: { status: Status; label?: boolean }) {
  return (
    <span className={`mark mark-${status}`}>
      <svg viewBox="-12 -12 24 24" width="14" height="14" aria-hidden="true" focusable="false">
        <StatusGlyph status={status} size={9} />
      </svg>
      {label ? <span>{STATUS_NAMES[status]}</span> : <span className="sr-only">{STATUS_NAMES[status]}</span>}
    </span>
  );
}
