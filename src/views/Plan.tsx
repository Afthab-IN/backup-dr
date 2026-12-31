import { DownloadSimple, Printer } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { formatDate } from '../domain/format';
import { buildPlan, type Block } from '../domain/plan';
import { download, stamp } from '../lib/download';
import { useTitle } from '../lib/useTitle';
import { useStore } from '../state/store';

function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case 'para':
      return <p className="doc-p">{b.text}</p>;
    case 'list':
      return (
        <ul className="doc-list">
          {b.items.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <div className="table-wrap doc-table-wrap">
          <table className="table doc-table">
            {b.caption ? <caption>{b.caption}</caption> : null}
            <thead>
              <tr>
                {b.head.map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'procedure':
      return (
        <div className="doc-proc">
          <h3>{b.title}</h3>
          <p className="doc-meta">{b.meta}</p>
          <ol>
            {b.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="doc-safe">Safeguard: {b.safeguard}</p>
        </div>
      );
  }
}

export function Plan() {
  const { systems, tests, schedule, now, survey } = useStore();
  const plan = useMemo(
    () => buildPlan(systems, tests, schedule, now, survey),
    [systems, tests, schedule, now, survey],
  );
  useTitle('Contingency plan');

  return (
    <div className="page plan-page">
      <div className="plan-actions no-print">
        <p className="muted">
          Written from the survey as it stands. Change a target or record a test and this document changes
          with it.
        </p>
        <div className="form-actions">
          <button type="button" className="btn btn-primary btn-small" onClick={() => window.print()}>
            <Printer size={15} aria-hidden="true" /> Print or save as PDF
          </button>
          <button
            type="button"
            className="btn btn-quiet btn-small"
            onClick={() =>
              download(
                `cedarline-contingency-plan-${stamp(now)}.json`,
                JSON.stringify(plan, null, 2),
                'application/json',
              )
            }
          >
            <DownloadSimple size={15} aria-hidden="true" /> JSON
          </button>
        </div>
      </div>

      <article className="doc" aria-labelledby="doc-title">
        <header className="doc-head">
          <p className="doc-org">{plan.organisation}</p>
          <h1 id="doc-title">{plan.title}</h1>
          <p className="doc-sub">HIPAA Security Rule, 45 CFR 164.308(a)(7)</p>
          <dl className="doc-meta-grid">
            <div>
              <dt>Version</dt>
              <dd>{plan.version}</dd>
            </div>
            <div>
              <dt>Written</dt>
              <dd>{formatDate(plan.generatedAt)}</dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{plan.owner}</dd>
            </div>
            <div>
              <dt>Approver</dt>
              <dd>{plan.approver}</dd>
            </div>
          </dl>
          <nav className="doc-toc no-print" aria-label="Plan contents">
            <ol>
              {plan.sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>{s.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        </header>

        {plan.sections.map((s) => (
          <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
            <aside className="doc-margin" aria-label="Citation">
              {s.citation ? <p className="doc-cite">{s.citation}</p> : null}
              {s.status ? <p className="doc-status">{s.status}</p> : null}
            </aside>
            <div className="doc-body">
              <h2 id={`${s.id}-h`}>
                <span className="doc-num">{s.number}</span> {s.title}
              </h2>
              {s.blocks.map((b, i) => (
                <BlockView key={i} b={b} />
              ))}
            </div>
          </section>
        ))}
      </article>
    </div>
  );
}
