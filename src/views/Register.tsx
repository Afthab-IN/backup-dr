import { DownloadSimple } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusMark } from '../components/Marks';
import { toCsv } from '../domain/csv';
import { daysBetween, formatAge, formatDate, formatDuration } from '../domain/format';
import { SPEC_ORDER, SPECS } from '../domain/hipaa';
import { personName, TIER_NAMES } from '../domain/org';
import { copyIsCurrent, isOffsiteCopy, isProtectedCopy, type Status } from '../domain/readiness';
import type { SystemRecord } from '../domain/types';
import { download, stamp } from '../lib/download';
import { useTitle } from '../lib/useTitle';
import { useStore } from '../state/store';

export function backupSummary(s: SystemRecord): string {
  if (s.backupKind === 'stateless') return 'Rebuilt from image';
  if (s.copies.length === 0) return 'No backup';
  const parts = [`${s.copies.length} cop${s.copies.length > 1 ? 'ies' : 'y'}`];
  if (s.copies.some(isProtectedCopy)) parts.push('one protected');
  if (!s.copies.some(isOffsiteCopy)) parts.push('all in server room');
  return parts.join(', ');
}

function lastGoodBackup(s: SystemRecord): number | null {
  const times = s.copies.map((c) => c.lastSuccessAt).filter((t): t is number => t !== null);
  return times.length ? Math.max(...times) : null;
}

export function Register() {
  const { systems, survey, now, systemById } = useStore();
  const [sp, setSp] = useSearchParams();
  const view = sp.get('show') === 'gaps' ? 'gaps' : 'systems';
  const q = sp.get('q') ?? '';
  const tier = sp.get('tier') ?? '';
  const status = sp.get('status') ?? '';
  useTitle(view === 'gaps' ? 'Gaps' : 'Systems');

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v);
    else next.delete(k);
    setSp(next, { replace: true });
  };

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return systems.filter((s) => {
      const a = survey.byId.get(s.id);
      if (tier && String(s.tier) !== tier) return false;
      if (status && a?.status !== status) return false;
      if (
        needle &&
        !`${s.name} ${s.short} ${s.description} ${personName(s.ownerId)}`.toLowerCase().includes(needle)
      )
        return false;
      return true;
    });
  }, [systems, survey, q, tier, status]);

  const exportSystems = () => {
    download(
      `cedarline-systems-${stamp(now)}.csv`,
      toCsv(
        [
          'System',
          'Tier',
          'Patient data',
          'Owner',
          'RTO (min)',
          'RPO (min)',
          'Backups',
          'Last good backup',
          'Last proven restore',
          'Proven restore (min)',
          'Status',
          'Score',
          'Gaps',
        ],
        systems.map((s) => {
          const a = survey.byId.get(s.id);
          const lb = lastGoodBackup(s);
          return [
            s.name,
            s.tier,
            s.ephi ? 'yes' : 'no',
            personName(s.ownerId),
            s.rtoMinutes,
            s.backupKind === 'stateless' ? '' : s.rpoMinutes,
            backupSummary(s),
            lb ? new Date(lb).toISOString() : '',
            a?.lastProof ? new Date(a.lastProof.performedAt).toISOString() : 'never',
            a?.provenRestoreMinutes ?? '',
            a?.status,
            a?.score,
            a?.gaps.map((g) => g.title).join('; '),
          ];
        }),
      ),
    );
  };

  const exportGaps = () => {
    download(
      `cedarline-gaps-${stamp(now)}.csv`,
      toCsv(
        ['System', 'Tier', 'Severity', 'Gap', 'Detail', 'HIPAA citation', 'Specification'],
        survey.gaps.map((g) => {
          const s = systemById.get(g.systemId);
          return [
            s?.name,
            s?.tier,
            g.severity,
            g.title,
            g.detail,
            SPECS[g.spec].citation,
            SPECS[g.spec].name,
          ];
        }),
      ),
    );
  };

  return (
    <div className="page register">
      <header className="page-head">
        <h1>Systems register</h1>
        <p className="page-lede">
          Every system Cedarline must be able to restore, its targets, its backups and its last proven
          restore.
        </p>
      </header>

      <div className="tabs" role="group" aria-label="Register views">
        <button
          type="button"
          aria-pressed={view === 'systems'}
          className="tab"
          onClick={() => setParam('show', '')}
        >
          Systems <span className="tab-count">{systems.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={view === 'gaps'}
          className="tab"
          onClick={() => setParam('show', 'gaps')}
        >
          Gaps by HIPAA specification <span className="tab-count">{survey.gaps.length}</span>
        </button>
      </div>

      {view === 'systems' ? (
        <>
          <div className="toolbar">
            <label className="field">
              <span>Find</span>
              <input
                type="search"
                value={q}
                onChange={(e) => setParam('q', e.target.value)}
                placeholder="Name or owner"
              />
            </label>
            <label className="field">
              <span>Tier</span>
              <select value={tier} onChange={(e) => setParam('tier', e.target.value)}>
                <option value="">All tiers</option>
                {[1, 2, 3].map((t) => (
                  <option key={t} value={t}>
                    {t} {TIER_NAMES[t as 1 | 2 | 3]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Status</span>
              <select value={status} onChange={(e) => setParam('status', e.target.value)}>
                <option value="">All</option>
                <option value="proven">Proven</option>
                <option value="at-risk">At risk</option>
                <option value="unproven">Unproven</option>
              </select>
            </label>
            <p className="toolbar-count" role="status">
              Showing {rows.length} of {systems.length}
            </p>
            <button type="button" className="btn btn-quiet btn-small" onClick={exportSystems}>
              <DownloadSimple size={15} aria-hidden="true" /> Export CSV
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="empty">No system matches. Clear a filter to see more.</p>
          ) : (
            <div className="table-wrap">
              <table className="table register-table">
                <thead>
                  <tr>
                    <th scope="col">System</th>
                    <th scope="col">Tier</th>
                    <th scope="col" className="r">
                      RTO
                    </th>
                    <th scope="col" className="r">
                      RPO
                    </th>
                    <th scope="col">Backups</th>
                    <th scope="col">Last good backup</th>
                    <th scope="col">Last proven restore</th>
                    <th scope="col" className="r">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const a = survey.byId.get(s.id);
                    const lb = lastGoodBackup(s);
                    const staleBackup = s.copies.length > 0 && !s.copies.some((c) => copyIsCurrent(c, now));
                    const failingCopy = s.copies.some((c) => !copyIsCurrent(c, now));
                    return (
                      <tr key={s.id}>
                        <th scope="row">
                          <span className="sys-cell">
                            <StatusMark status={(a?.status ?? 'unproven') as Status} label={false} />
                            <span>
                              <Link to={`/systems/${s.id}`} className="sys-link">
                                {s.name}
                              </Link>
                              <span className="sys-owner">{personName(s.ownerId)}</span>
                            </span>
                          </span>
                        </th>
                        <td>
                          {s.tier} <span className="muted">{TIER_NAMES[s.tier]}</span>
                        </td>
                        <td className="r">{formatDuration(s.rtoMinutes)}</td>
                        <td className="r">
                          {s.backupKind === 'stateless' ? 'n/a' : formatDuration(s.rpoMinutes)}
                        </td>
                        <td className={s.copies.length === 0 && s.backupKind !== 'stateless' ? 'bad' : ''}>
                          {backupSummary(s)}
                        </td>
                        <td className={staleBackup ? 'bad' : failingCopy ? 'warn' : ''}>
                          {lb
                            ? `${formatAge(daysBetween(lb, now))}${daysBetween(lb, now) ? ' ago' : ''}`
                            : s.backupKind === 'stateless'
                              ? 'n/a'
                              : 'never'}
                          {failingCopy && !staleBackup ? (
                            <span className="cell-note">one copy failing</span>
                          ) : null}
                        </td>
                        <td
                          className={
                            !a?.lastProof || a.latestAttempt?.result === 'fail'
                              ? 'bad'
                              : (a.proofAgeDays ?? 0) > a.proofIntervalDays
                                ? 'warn'
                                : ''
                          }
                        >
                          {a?.lastProof ? (
                            <>
                              {formatDate(a.lastProof.performedAt)}
                              <span className="cell-note">
                                {a.latestAttempt?.result === 'fail'
                                  ? 'then a failed test'
                                  : a.provenRestoreMinutes !== null
                                    ? `took ${formatDuration(a.provenRestoreMinutes)}`
                                    : ''}
                              </span>
                            </>
                          ) : (
                            'never'
                          )}
                        </td>
                        <td className="r score-cell">{a?.score}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="toolbar">
            <p className="toolbar-count">
              {survey.gaps.length} gaps across {new Set(survey.gaps.map((g) => g.systemId)).size} systems,
              most serious first within each specification.
            </p>
            <button type="button" className="btn btn-quiet btn-small" onClick={exportGaps}>
              <DownloadSimple size={15} aria-hidden="true" /> Export CSV
            </button>
          </div>
          <div className="spec-groups">
            {SPEC_ORDER.map((id) => {
              const gaps = survey.gaps.filter((g) => g.spec === id);
              const spec = SPECS[id];
              return (
                <section key={id} className="spec-group" aria-labelledby={`spec-${id}`}>
                  <header>
                    <p className="cite">
                      {spec.citation}, {spec.status.toLowerCase()}
                    </p>
                    <h2 id={`spec-${id}`}>
                      {spec.name} <span className="tab-count">{gaps.length}</span>
                    </h2>
                    <p className="spec-asks">{spec.asks}</p>
                  </header>
                  {gaps.length === 0 ? (
                    <p className="empty">No open gaps.</p>
                  ) : (
                    <ul className="gap-list">
                      {gaps.map((g) => (
                        <li key={g.id} className={`gap sev-${g.severity}`}>
                          <Link to={`/systems/${g.systemId}`} className="gap-system">
                            {systemById.get(g.systemId)?.name}
                          </Link>
                          <p className="gap-title">{g.title}</p>
                          <p className="gap-detail">{g.detail}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
