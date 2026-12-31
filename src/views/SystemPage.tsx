import { Plus } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { StatusMark } from '../components/Marks';
import { TerrainMap } from '../components/TerrainMap';
import { Field, TestForm } from '../components/TestForm';
import { daysBetween, formatAge, formatDate, formatDuration } from '../domain/format';
import { SPECS } from '../domain/hipaa';
import { PEOPLE, personName, TIER_MEANING, TIER_NAMES } from '../domain/org';
import { locationName } from '../domain/plan';
import { copyIsCurrent, testsFor } from '../domain/readiness';
import { SCENARIOS, simulate } from '../domain/scenario';
import { RESULT_NAMES, TEST_TYPE_NAMES, validateTargets, type TargetDraft } from '../domain/testing';
import type { SystemRecord } from '../domain/types';
import { useTitle } from '../lib/useTitle';
import { useStore } from '../state/store';
import { NotFound } from './NotFound';
import { actionText } from '../lib/labels';

const HOSTING: Record<SystemRecord['hosting'], string> = {
  hq: 'Runs in the Asheville server room',
  saas: 'Hosted by a vendor',
  clinic: 'Runs at every clinic',
};

export function SystemPage() {
  const { id = '' } = useParams();
  const store = useStore();
  const { systemById, survey, tests, systems, now, schedule } = store;
  const sys = systemById.get(id);
  useTitle(sys ? sys.name : 'System');
  const [recording, setRecording] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [targetsSaved, setTargetsSaved] = useState<string | null>(null);

  const exposure = useMemo(
    () =>
      sys
        ? SCENARIOS.map((d) => ({ d, o: simulate(systems, tests, d.id, d.defaults, now).byId.get(sys.id) }))
        : [],
    [sys, systems, tests, now],
  );

  if (!sys) return <NotFound what="system" />;
  const a = survey.byId.get(sys.id);
  if (!a) return <NotFound what="system" />;
  const history = testsFor(tests, sys.id);
  const neededBy = systems.filter((s) => s.dependsOn.includes(sys.id));
  const booked = schedule.filter((s) => s.systemId === sys.id && s.dueAt >= now);

  return (
    <div className="page system-page">
      <p className="crumbs">
        <Link to="/systems">Systems register</Link>
      </p>
      <header className="sys-head">
        <div>
          <h1>{sys.name}</h1>
          <p className="page-lede">{sys.description}</p>
          <ul className="facts">
            <li>
              Tier {sys.tier}, {TIER_NAMES[sys.tier].toLowerCase()}: {TIER_MEANING[sys.tier].toLowerCase()}
            </li>
            <li>{sys.ephi ? 'Holds patient data' : 'No patient data'}</li>
            <li>
              {HOSTING[sys.hosting]}
              {sys.vendor ? ` (${sys.vendor.name})` : ''}
            </li>
            <li>Owner: {personName(sys.ownerId)}</li>
          </ul>
        </div>
        <div className="sys-score">
          <p className="sys-score-num">
            <span className="num">{a.score}</span>
          </p>
          <StatusMark status={a.status} />
        </div>
      </header>

      <div className="sys-grid">
        <div className="sys-main">
          <section aria-labelledby="notes-h">
            <h2 id="notes-h">Survey notes</h2>
            <dl className="parts">
              {(
                [
                  ['proof', 'Proven restore'],
                  ['rto', 'Restore time'],
                  ['rpo', 'Backups and RPO'],
                  ['protection', 'Protected copy'],
                ] as const
              ).map(([k, label]) => {
                const part = a.parts[k];
                return (
                  <div key={k} className="part">
                    <dt>{label}</dt>
                    <dd className="part-points tnum">
                      <span className={part.points === part.max ? '' : part.points === 0 ? 'bad' : 'warn'}>
                        {part.points}
                      </span>
                      <span className="muted"> of {part.max}</span>
                    </dd>
                    <dd className="part-note">{part.note}</dd>
                  </div>
                );
              })}
            </dl>
          </section>

          <section aria-labelledby="gaps-h">
            <h2 id="gaps-h">Gaps</h2>
            {a.gaps.length === 0 ? (
              <p className="empty">None. This system meets every check the survey makes.</p>
            ) : (
              <ul className="gap-list">
                {a.gaps.map((g) => (
                  <li key={g.id} className={`gap sev-${g.severity}`}>
                    <p className="gap-title">{g.title}</p>
                    <p className="gap-detail">{g.detail}</p>
                    <p className="cite">
                      {SPECS[g.spec].citation} {SPECS[g.spec].name}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="tests-h">
            <div className="section-head">
              <h2 id="tests-h">Restore tests</h2>
              {!recording ? (
                <button type="button" className="btn btn-quiet btn-small" onClick={() => setRecording(true)}>
                  <Plus size={14} aria-hidden="true" /> Record a test result
                </button>
              ) : null}
            </div>
            <p className="saved" role="status">
              {saved ? `Saved ${saved}. The score and the scenarios now use it.` : ''}
            </p>
            {recording ? (
              <TestForm
                system={sys}
                onDone={(newId) => {
                  setRecording(false);
                  setSaved(newId);
                }}
              />
            ) : null}
            {booked.length ? (
              <p className="booked-line">
                Booked:{' '}
                {booked.map((b, i) => (
                  <span key={b.id}>
                    {i ? '; ' : ''}
                    {TEST_TYPE_NAMES[b.type].toLowerCase()} on {formatDate(b.dueAt)} ({personName(b.ownerId)})
                  </span>
                ))}
                . <Link to="/tests">Calendar</Link>
              </p>
            ) : null}
            {history.length === 0 ? (
              <p className="empty">No tests on record. Nobody has ever restored this system from a backup.</p>
            ) : (
              <ol className="history">
                {history.slice(0, 12).map((t) => (
                  <li key={t.id} className={`hist hist-${t.result}`}>
                    <p className="hist-head">
                      <span className="hist-date">{formatDate(t.performedAt)}</span>
                      <span className="hist-type">{TEST_TYPE_NAMES[t.type]}</span>
                      <span className={`hist-result r-${t.result}`}>{RESULT_NAMES[t.result]}</span>
                      <span className="hist-id muted">{t.id}</span>
                    </p>
                    <p className="hist-facts">
                      {t.restoreMinutes !== null ? (
                        <span>Took {formatDuration(t.restoreMinutes)}</span>
                      ) : null}
                      {t.recoveryPointMinutes !== null ? (
                        <span>Data {formatDuration(t.recoveryPointMinutes)} old</span>
                      ) : null}
                      <span>
                        {t.integrityChecked ? 'Checked against source' : 'Not checked against source'}
                      </span>
                      <span>
                        {personName(t.testerId)}
                        {t.witnessId ? `, witnessed by ${personName(t.witnessId)}` : ', no witness'}
                      </span>
                    </p>
                    {t.notes ? <p className="hist-notes">{t.notes}</p> : null}
                    {t.evidence.length ? (
                      <p className="hist-evidence">Evidence: {t.evidence.join('; ')}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
            {history.length > 12 ? (
              <p className="muted">
                {history.length - 12} older tests in the <Link to={`/tests?system=${sys.id}`}>test log</Link>.
              </p>
            ) : null}
          </section>
        </div>

        <aside className="sys-aside">
          <section aria-labelledby="deps-h">
            <h2 id="deps-h">Where it sits</h2>
            <div className="mini-map">
              <TerrainMap
                systems={systems}
                survey={survey}
                focusId={sys.id}
                hovered={null}
                onHover={() => undefined}
                idPrefix="mini"
                label={`${sys.name} on the survey map, with the systems it needs and the systems that need it`}
              />
            </div>
            <div className="dep-cols">
              <div>
                <h3>Needs</h3>
                {sys.dependsOn.length ? (
                  <ul className="plain">
                    {sys.dependsOn.map((d) => (
                      <li key={d}>
                        <Link to={`/systems/${d}`}>{systemById.get(d)?.name ?? d}</Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">Nothing. It comes back first.</p>
                )}
              </div>
              <div>
                <h3>Needed by</h3>
                {neededBy.length ? (
                  <ul className="plain">
                    {neededBy.map((d) => (
                      <li key={d.id}>
                        <Link to={`/systems/${d.id}`}>{d.name}</Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">Nothing else waits for it.</p>
                )}
              </div>
            </div>
          </section>

          <section aria-labelledby="copies-h">
            <h2 id="copies-h">Backup copies</h2>
            {sys.copies.length === 0 ? (
              <p className={sys.backupKind === 'stateless' ? 'muted' : 'bad'}>
                {sys.backupKind === 'stateless'
                  ? 'Nothing unique to back up: it is rebuilt from the standard image.'
                  : 'No backup of any kind.'}
              </p>
            ) : (
              <ul className="copies">
                {sys.copies.map((c) => {
                  const current = copyIsCurrent(c, now);
                  return (
                    <li key={c.id}>
                      <p className="copy-label">{c.label}</p>
                      <p className="copy-facts">
                        {locationName(c.location)}, every {formatDuration(c.intervalMinutes)}, kept{' '}
                        {c.retentionDays} days
                        {c.immutable ? ', immutable' : ''}
                      </p>
                      <p className={current ? 'copy-ok' : 'copy-bad'}>
                        {c.lastSuccessAt === null
                          ? 'Has never completed'
                          : `Last good copy ${formatDate(c.lastSuccessAt)}${current ? '' : `, ${formatAge(daysBetween(c.lastSuccessAt, now))} ago: overdue`}`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <TargetsForm
            sys={sys}
            key={`${sys.id}-${sys.rtoMinutes}-${sys.rpoMinutes}-${sys.tier}-${sys.ownerId}`}
            saved={targetsSaved === sys.id}
            onSaved={() => setTargetsSaved(sys.id)}
          />

          <section aria-labelledby="exp-h">
            <h2 id="exp-h">In each scenario</h2>
            <ul className="exposure">
              {exposure.map(({ d, o }) => (
                <li key={d.id}>
                  <Link to={`/scenarios/${d.id}`} className="exp-name">
                    {d.name}
                  </Link>
                  {!o || o.impact === 'unaffected' ? (
                    <span className="muted">Not affected</span>
                  ) : (
                    <span className={o.metRto ? 'ok' : 'bad'}>
                      {actionText(o, sys)}; back after {formatDuration(o.finish)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function TargetsForm({ sys, saved, onSaved }: { sys: SystemRecord; saved: boolean; onSaved: () => void }) {
  const { updateTargets } = useStore();
  const [tier, setTier] = useState<1 | 2 | 3>(sys.tier);
  const [rto, setRto] = useState(String(sys.rtoMinutes / 60));
  const [rpo, setRpo] = useState(String(sys.rpoMinutes / 60));
  const [owner, setOwner] = useState(sys.ownerId);
  const [errors, setErrors] = useState<Partial<Record<keyof TargetDraft, string>>>({});

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const draft: TargetDraft = {
      tier,
      rtoMinutes: Math.round(Number(rto) * 60),
      rpoMinutes: Math.round(Number(rpo) * 60),
      ownerId: owner,
    };
    if (rto.trim() === '' || !Number.isFinite(Number(rto))) draft.rtoMinutes = NaN;
    if (rpo.trim() === '' || !Number.isFinite(Number(rpo))) draft.rpoMinutes = NaN;
    const errs = validateTargets(draft);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    updateTargets(sys.id, draft);
    onSaved();
  };

  return (
    <section aria-labelledby="targets-h">
      <h2 id="targets-h">Targets</h2>
      <form className="targets" onSubmit={save} noValidate>
        <Field label="Tier" id="t-tier">
          <select id="t-tier" value={tier} onChange={(e) => setTier(Number(e.target.value) as 1 | 2 | 3)}>
            {[1, 2, 3].map((t) => (
              <option key={t} value={t}>
                {t} {TIER_NAMES[t as 1 | 2 | 3]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="RTO (hours)" id="t-rto" error={errors.rtoMinutes}>
          <input
            id="t-rto"
            type="number"
            min={0.25}
            step={0.25}
            value={rto}
            onChange={(e) => setRto(e.target.value)}
            aria-invalid={!!errors.rtoMinutes}
          />
        </Field>
        <Field label="RPO (hours)" id="t-rpo" error={errors.rpoMinutes}>
          <input
            id="t-rpo"
            type="number"
            min={0}
            step={0.25}
            value={rpo}
            onChange={(e) => setRpo(e.target.value)}
            aria-invalid={!!errors.rpoMinutes}
          />
        </Field>
        <Field label="Owner" id="t-owner" error={errors.ownerId}>
          <select id="t-owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
            {PEOPLE.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-actions">
          <button type="submit" className="btn btn-quiet btn-small">
            Save targets
          </button>
          <span role="status" className="muted">
            {saved ? 'Saved. Score and gaps updated.' : ''}
          </span>
        </div>
      </form>
    </section>
  );
}
