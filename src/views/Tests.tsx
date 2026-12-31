import { DownloadSimple } from '@phosphor-icons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Field, TestForm } from '../components/TestForm';
import { toCsv } from '../domain/csv';
import { easternInstant, formatDate, formatDuration, isoDay, parseIsoDay } from '../domain/format';
import { PEOPLE, personName } from '../domain/org';
import {
  calendarWeeks,
  dueList,
  RESULT_NAMES,
  suggestTestDate,
  TEST_TYPE_NAMES,
  validateSchedule,
  type DueItem,
} from '../domain/testing';
import type { RestoreTest, ScheduledTest, TestResult, TestType } from '../domain/types';
import { download, stamp } from '../lib/download';
import { useTitle } from '../lib/useTitle';
import { useStore } from '../state/store';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
function dueText(d: DueItem, now: number): string {
  if (d.state === 'never' || !d.dueAt) return 'Never proven';
  if (d.dueAt < now) return `Proof ran out ${formatDate(d.dueAt)}`;
  return `Proof runs out ${formatDate(d.dueAt)}`;
}

export function Tests() {
  const { systems, tests, schedule, now, systemById } = useStore();
  const [sp, setSp] = useSearchParams();
  const [booking, setBooking] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [recordingFor, setRecordingFor] = useState<ScheduledTest | null>(null);
  const [message, setMessage] = useState('');
  const [showAll, setShowAll] = useState(false);
  const messageRef = useRef<HTMLParagraphElement>(null);
  useTitle('Restore tests');

  // A saved result closes the form below the fold, so bring the confirmation into view.
  useEffect(() => {
    if (message) messageRef.current?.scrollIntoView({ block: 'center' });
  }, [message]);

  const due = useMemo(() => dueList(systems, tests, schedule, now), [systems, tests, schedule, now]);
  const needAction = due.filter((d) => d.state !== 'in-date' && (!d.booked || d.bookedLate));

  const sys = sp.get('system') ?? '';
  const result = sp.get('result') ?? '';
  const type = sp.get('type') ?? '';
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v);
    else next.delete(k);
    setSp(next, { replace: true });
  };
  const log = useMemo(
    () =>
      [...tests]
        .filter(
          (t) =>
            (!sys || t.systemId === sys) && (!result || t.result === result) && (!type || t.type === type),
        )
        .sort((a, b) => b.performedAt - a.performedAt),
    [tests, sys, result, type],
  );
  const shown = showAll ? log : log.slice(0, 25);

  const sel = schedule.find((s) => s.id === selected) ?? null;
  const cancelBooking = useStore().cancelBooking;

  const exportLog = () =>
    download(
      `cedarline-restore-tests-${stamp(now)}.csv`,
      toCsv(
        [
          'Id',
          'Date',
          'System',
          'Type',
          'Result',
          'Restore (min)',
          'Data age (min)',
          'Checked',
          'Tester',
          'Witness',
          'Evidence',
          'Notes',
        ],
        log.map((t) => [
          t.id,
          isoDay(t.performedAt),
          systemById.get(t.systemId)?.name,
          TEST_TYPE_NAMES[t.type],
          RESULT_NAMES[t.result],
          t.restoreMinutes,
          t.recoveryPointMinutes,
          t.integrityChecked ? 'yes' : 'no',
          personName(t.testerId),
          t.witnessId ? personName(t.witnessId) : '',
          t.evidence.join('; '),
          t.notes,
        ]),
      ),
    );

  return (
    <div className="page tests-page">
      <header className="page-head">
        <h1>Restore tests</h1>
        <p className="page-lede">
          A backup is only a hope until someone restores it and times it. This is the testing and revision
          record for 164.308(a)(7)(ii)(D).
        </p>
      </header>
      <p className="saved" role="status" ref={messageRef}>
        {message}
      </p>

      <section className="due" aria-labelledby="due-h">
        <h2 id="due-h">Needs a test booked</h2>
        {needAction.length === 0 ? (
          <p className="empty">Every system has a test booked before its proof runs out.</p>
        ) : (
          <ul className="due-list">
            {needAction.map((d) => (
              <li key={d.system.id} className={`due-item due-${d.state}`}>
                <div className="due-what">
                  <Link to={`/systems/${d.system.id}`} className="due-name">
                    {d.system.name}
                  </Link>
                  <span className="due-state">
                    {dueText(d, now)}
                    {d.bookedLate && d.booked ? `. Booked for ${formatDate(d.booked.dueAt)}, too late` : ''}
                  </span>
                </div>
                {booking === d.system.id ? (
                  <BookForm
                    item={d}
                    onDone={(msg) => {
                      setBooking(null);
                      if (msg) setMessage(msg);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="btn btn-quiet btn-small"
                    onClick={() => setBooking(d.system.id)}
                    aria-label={`Book a test of ${d.system.name}`}
                  >
                    Book a test
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="calendar" aria-labelledby="cal-h">
        <h2 id="cal-h">Calendar</h2>
        <QuarterCalendar
          now={now}
          items={schedule}
          done={tests}
          names={(id) => systemById.get(id)?.short ?? id}
          selected={selected}
          onSelect={(id) => {
            setSelected(id === selected ? null : id);
            setRecordingFor(null);
          }}
        />
        {sel ? (
          <div className="booking-detail" aria-live="polite">
            <h3>
              {systemById.get(sel.systemId)?.name}: {TEST_TYPE_NAMES[sel.type].toLowerCase()} on{' '}
              {formatDate(sel.dueAt)}
            </h3>
            <p className="muted">
              Owner {personName(sel.ownerId)}. {sel.note}
            </p>
            {recordingFor ? (
              <TestForm
                system={systemById.get(sel.systemId)!}
                booking={sel}
                onDone={(id) => {
                  setRecordingFor(null);
                  if (id) {
                    setSelected(null);
                    setMessage(`Saved ${id}. The booking is closed and the survey is updated.`);
                  }
                }}
              />
            ) : (
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() => setRecordingFor(sel)}
                >
                  Record the result
                </button>
                <button
                  type="button"
                  className="btn btn-quiet btn-small"
                  onClick={() => {
                    cancelBooking(sel.id);
                    setSelected(null);
                    setMessage('Booking cancelled.');
                  }}
                >
                  Cancel booking
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="muted cal-hint">Select a booked test to record its result or cancel it.</p>
        )}
      </section>

      <section className="log" aria-labelledby="log-h">
        <h2 id="log-h">Test log</h2>
        <div className="toolbar">
          <label className="field">
            <span>System</span>
            <select value={sys} onChange={(e) => setParam('system', e.target.value)}>
              <option value="">All systems</option>
              {systems.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Result</span>
            <select value={result} onChange={(e) => setParam('result', e.target.value)}>
              <option value="">Any result</option>
              {(Object.keys(RESULT_NAMES) as TestResult[]).map((r) => (
                <option key={r} value={r}>
                  {RESULT_NAMES[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kind</span>
            <select value={type} onChange={(e) => setParam('type', e.target.value)}>
              <option value="">Any kind</option>
              {(Object.keys(TEST_TYPE_NAMES) as TestType[]).map((t) => (
                <option key={t} value={t}>
                  {TEST_TYPE_NAMES[t]}
                </option>
              ))}
            </select>
          </label>
          <p className="toolbar-count" role="status">
            {log.length} of {tests.length} tests
          </p>
          <button type="button" className="btn btn-quiet btn-small" onClick={exportLog}>
            <DownloadSimple size={15} aria-hidden="true" /> Export CSV
          </button>
        </div>
        {log.length === 0 ? (
          <p className="empty">No test matches these filters.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">System</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Result</th>
                  <th scope="col" className="r">
                    Took
                  </th>
                  <th scope="col">People</th>
                  <th scope="col">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.id}>
                    <td className="nowrap">{formatDate(t.performedAt)}</td>
                    <th scope="row">
                      <Link to={`/systems/${t.systemId}`}>{systemById.get(t.systemId)?.name}</Link>
                    </th>
                    <td>{TEST_TYPE_NAMES[t.type]}</td>
                    <td className={`r-${t.result}`}>{RESULT_NAMES[t.result]}</td>
                    <td className="r">{t.restoreMinutes !== null ? formatDuration(t.restoreMinutes) : ''}</td>
                    <td>
                      {personName(t.testerId)}
                      {t.witnessId ? (
                        <span className="cell-note">witness {personName(t.witnessId)}</span>
                      ) : null}
                    </td>
                    <td className="evidence-cell">{t.evidence.join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {log.length > 25 ? (
          <button
            type="button"
            className="btn btn-quiet btn-small show-all"
            onClick={() => setShowAll((x) => !x)}
          >
            {showAll ? 'Show the latest 25' : `Show all ${log.length}`}
          </button>
        ) : null}
      </section>
    </div>
  );
}

function BookForm({ item, onDone }: { item: DueItem; onDone: (msg: string | null) => void }) {
  const { now, bookTest } = useStore();
  const [date, setDate] = useState(isoDay(suggestTestDate(now, item.dueAt)));
  const [type, setType] = useState<TestType>(
    item.system.backupKind === 'stateless' ? 'rebuild' : item.system.standby ? 'failover' : 'full-restore',
  );
  const [owner, setOwner] = useState(item.system.ownerId);
  const [error, setError] = useState<string | undefined>();
  const fid = `book-${item.system.id}`;
  return (
    <form
      className="book-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = parseIsoDay(date);
        const at = parsed === null ? null : easternInstant(...ymd(date), 18, 0);
        const errs = validateSchedule(
          { systemId: item.system.id, dueAt: at, type, ownerId: owner, note: '' },
          now,
        );
        if (errs.dueAt || errs.ownerId) {
          setError(errs.dueAt ?? errs.ownerId);
          return;
        }
        bookTest({
          systemId: item.system.id,
          dueAt: at,
          type,
          ownerId: owner,
          note: 'Booked from the survey.',
        });
        onDone(
          `Booked ${TEST_TYPE_NAMES[type].toLowerCase()} of ${item.system.name} for ${formatDate(at as number)}.`,
        );
      }}
    >
      <Field label="Date" id={`${fid}-date`} error={error}>
        <input
          id={`${fid}-date`}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-invalid={!!error}
        />
      </Field>
      <Field label="Kind" id={`${fid}-type`}>
        <select id={`${fid}-type`} value={type} onChange={(e) => setType(e.target.value as TestType)}>
          {(['full-restore', 'failover', 'rebuild', 'vendor-report'] as TestType[]).map((t) => (
            <option key={t} value={t}>
              {TEST_TYPE_NAMES[t]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Owner" id={`${fid}-owner`}>
        <select id={`${fid}-owner`} value={owner} onChange={(e) => setOwner(e.target.value)}>
          {PEOPLE.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary btn-small">
          Book
        </button>
        <button type="button" className="btn btn-quiet btn-small" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ymd(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y ?? 0, m ?? 1, d ?? 1];
}

interface CalendarProps {
  now: number;
  items: readonly ScheduledTest[];
  done: readonly RestoreTest[];
  names: (id: string) => string;
  selected: string | null;
  onSelect: (id: string) => void;
}

/** A quarter as continuous week rows, like a field book, so a month boundary never splits a week. */
function QuarterCalendar({ now, items, done, names, selected, onSelect }: CalendarProps) {
  const weeks = useMemo(() => calendarWeeks(now, 3), [now]);
  const today = isoDay(now);
  const first = weeks[0]?.[0]?.iso ?? '';
  const last = weeks.at(-1)?.[6]?.iso ?? '';
  const byDay = new Map<string, ScheduledTest[]>();
  for (const it of items) {
    const k = isoDay(it.dueAt);
    byDay.set(k, [...(byDay.get(k) ?? []), it]);
  }
  const doneByDay = new Map<string, RestoreTest[]>();
  for (const t of done) {
    const k = isoDay(t.performedAt);
    if (k >= first && k <= last) doneByDay.set(k, [...(doneByDay.get(k) ?? []), t]);
  }
  const agenda = [...byDay.entries()]
    .filter(([k]) => k >= today && k <= last)
    .sort(([a], [b]) => a.localeCompare(b));

  const chip = (b: ScheduledTest) => (
    <button
      key={b.id}
      type="button"
      className={`day-item ${selected === b.id ? 'is-selected' : ''}`}
      aria-pressed={selected === b.id}
      onClick={() => onSelect(b.id)}
      aria-label={`${names(b.systemId)}, ${TEST_TYPE_NAMES[b.type].toLowerCase()} on ${formatDate(b.dueAt)}`}
    >
      {names(b.systemId)}
    </button>
  );

  return (
    <>
      <div className="weeks" role="table" aria-label="Booked tests by week">
        <div className="weeks-head" role="row">
          <span role="columnheader" className="wk-gutter">
            <span className="sr-only">Month</span>
          </span>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <span key={d} role="columnheader" className="dow">
              {d}
            </span>
          ))}
        </div>
        {weeks.map((w, i) => {
          const starts = w.find((d) => d.monthStart) ?? (i === 0 ? w[0] : undefined);
          return (
            <div
              key={w[0]?.iso}
              role="row"
              className={`week ${w.some((d) => d.monthStart) ? 'has-month-start' : ''}`}
            >
              <span role="rowheader" className="wk-gutter">
                {starts ? (
                  <>
                    {MONTHS[starts.month - 1]} <span className="muted">{starts.year}</span>
                  </>
                ) : null}
              </span>
              {w.map((d) => {
                const booked = byDay.get(d.iso) ?? [];
                const past = doneByDay.get(d.iso) ?? [];
                return (
                  <div
                    key={d.iso}
                    role="cell"
                    className={`day ${d.iso === today ? 'is-today' : ''} ${d.iso < today ? 'is-past' : ''} ${
                      d.monthStart ? 'is-month-start' : ''
                    }`}
                  >
                    <span className="day-num">
                      {d.monthStart ? `${MONTHS[d.month - 1]?.slice(0, 3)} ` : ''}
                      {d.day}
                    </span>
                    {past.map((t) => (
                      <span
                        key={t.id}
                        className={`day-done r-${t.result}`}
                        title={`${names(t.systemId)}: ${RESULT_NAMES[t.result].toLowerCase()}`}
                      >
                        {names(t.systemId)}
                      </span>
                    ))}
                    {booked.map(chip)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <ol className="agenda">
        {agenda.length === 0 ? <li className="muted">Nothing booked.</li> : null}
        {agenda.map(([k, list]) => (
          <li key={k}>
            <span className="agenda-date">{formatDate(parseIsoDay(k) ?? now)}</span>
            <span className="agenda-items">{list.map(chip)}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
