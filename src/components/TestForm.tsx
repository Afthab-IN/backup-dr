import { useId, useRef, useState, type ReactNode } from 'react';
import { isoDay, parseIsoDay } from '../domain/format';
import { PEOPLE } from '../domain/org';
import { locationName } from '../domain/plan';
import {
  emptyDraft,
  RESULT_NAMES,
  TEST_TYPE_NAMES,
  validateDraft,
  type DraftErrors,
  type TestDraft,
} from '../domain/testing';
import type { ScheduledTest, SystemRecord, TestResult, TestType } from '../domain/types';
import { useStore } from '../state/store';

export function Field({
  label,
  error,
  help,
  children,
  id,
}: {
  label: string;
  error?: string;
  help?: string;
  children: ReactNode;
  id: string;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {help ? (
        <span className="field-help" id={`${id}-help`}>
          {help}
        </span>
      ) : null}
      {error ? (
        <span className="field-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string, help?: string) =>
  [help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

const toNumber = (v: string): number | null => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

interface Props {
  system: SystemRecord;
  booking?: ScheduledTest;
  onDone: (id: string | null) => void;
}

/** Record the result of a restore test. Every rule lives in the domain validator. */
export function TestForm({ system, booking, onDone }: Props) {
  const { now, recordTest } = useStore();
  const uid = useId();
  const id = (k: string) => `${uid}-${k}`;
  const [d, setD] = useState<TestDraft>(() => ({
    ...emptyDraft(system, now),
    ...(booking ? { type: booking.type, testerId: booking.ownerId } : {}),
  }));
  const [dateText, setDateText] = useState(isoDay(now));
  const [errors, setErrors] = useState<DraftErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const set = <K extends keyof TestDraft>(k: K, v: TestDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const draft = { ...d, performedAt: parseIsoDay(dateText) };
    const errs = validateDraft(draft, system, now);
    if (dateText.trim() && draft.performedAt === null) errs.performedAt = 'Use a real date.';
    setErrors(errs);
    if (Object.keys(errs).length) {
      window.setTimeout(
        () => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        0,
      );
      return;
    }
    onDone(recordTest(draft, booking?.id));
  };

  return (
    <form
      className="test-form"
      onSubmit={submit}
      ref={formRef}
      noValidate
      aria-label={`Record a test of ${system.name}`}
    >
      <div className="form-grid">
        <Field label="Date" id={id('date')} error={errors.performedAt}>
          <input
            id={id('date')}
            type="date"
            value={dateText}
            max={isoDay(now)}
            onChange={(e) => setDateText(e.target.value)}
            aria-invalid={!!errors.performedAt}
            aria-describedby={describedBy(id('date'), errors.performedAt)}
          />
        </Field>
        <Field label="Kind of test" id={id('type')}>
          <select id={id('type')} value={d.type} onChange={(e) => set('type', e.target.value as TestType)}>
            {(Object.keys(TEST_TYPE_NAMES) as TestType[]).map((t) => (
              <option key={t} value={t}>
                {TEST_TYPE_NAMES[t]}
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="field result-field">
          <legend>Result</legend>
          <div className="radios">
            {(Object.keys(RESULT_NAMES) as TestResult[]).map((r) => (
              <label key={r} className="radio">
                <input
                  type="radio"
                  name={id('result')}
                  value={r}
                  checked={d.result === r}
                  onChange={() => set('result', r)}
                />
                <span>{RESULT_NAMES[r]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label="Restore took (minutes)"
          id={id('minutes')}
          error={errors.restoreMinutes}
          help="From starting the restore to the system being usable."
        >
          <input
            id={id('minutes')}
            type="number"
            inputMode="numeric"
            min={1}
            value={d.restoreMinutes ?? ''}
            onChange={(e) => set('restoreMinutes', toNumber(e.target.value))}
            aria-invalid={!!errors.restoreMinutes}
            aria-describedby={describedBy(id('minutes'), errors.restoreMinutes, 'x')}
          />
        </Field>
        <Field
          label="Age of the restored data (minutes)"
          id={id('rp')}
          error={errors.recoveryPointMinutes}
          help="How old the newest restored record was."
        >
          <input
            id={id('rp')}
            type="number"
            inputMode="numeric"
            min={0}
            value={d.recoveryPointMinutes ?? ''}
            onChange={(e) => set('recoveryPointMinutes', toNumber(e.target.value))}
            aria-invalid={!!errors.recoveryPointMinutes}
            aria-describedby={describedBy(id('rp'), errors.recoveryPointMinutes, 'x')}
          />
        </Field>
        <Field label="Restored from" id={id('copy')} error={errors.copyId}>
          <select
            id={id('copy')}
            value={d.copyId ?? ''}
            onChange={(e) => set('copyId', e.target.value || null)}
            aria-invalid={!!errors.copyId}
          >
            <option value="">
              {system.copies.length ? 'Not from a backup copy' : 'No backup copy (rebuild)'}
            </option>
            {system.copies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({locationName(c.location)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Run by" id={id('tester')} error={errors.testerId}>
          <select
            id={id('tester')}
            value={d.testerId}
            onChange={(e) => set('testerId', e.target.value)}
            aria-invalid={!!errors.testerId}
          >
            {PEOPLE.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Witnessed by" id={id('witness')} error={errors.witnessId}>
          <select
            id={id('witness')}
            value={d.witnessId ?? ''}
            onChange={(e) => set('witnessId', e.target.value || null)}
            aria-invalid={!!errors.witnessId}
            aria-describedby={describedBy(id('witness'), errors.witnessId)}
          >
            <option value="">No witness</option>
            {PEOPLE.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <label className="check wide">
          <input
            type="checkbox"
            checked={d.integrityChecked}
            onChange={(e) => set('integrityChecked', e.target.checked)}
          />
          <span>Restored data was checked against the source (counts, hashes or a test sign-in)</span>
        </label>
        <Field
          label="Evidence"
          id={id('evidence')}
          error={errors.evidence}
          help="One item per line: a ticket, a report, a check result."
        >
          <textarea
            id={id('evidence')}
            value={d.evidence}
            onChange={(e) => set('evidence', e.target.value)}
            aria-invalid={!!errors.evidence}
            aria-describedby={describedBy(id('evidence'), errors.evidence, 'x')}
          />
        </Field>
        <Field label="Notes" id={id('notes')} error={errors.notes}>
          <textarea
            id={id('notes')}
            value={d.notes}
            onChange={(e) => set('notes', e.target.value)}
            aria-invalid={!!errors.notes}
            aria-describedby={describedBy(id('notes'), errors.notes)}
          />
        </Field>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary">
          Save result
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
