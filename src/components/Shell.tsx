import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { formatDate } from '../domain/format';
import { useStore } from '../state/store';

const NAV = [
  { to: '/', label: 'Survey', end: true },
  { to: '/scenarios', label: 'Scenarios', end: false },
  { to: '/systems', label: 'Systems', end: false },
  { to: '/tests', label: 'Restore tests', end: false },
  { to: '/plan', label: 'Plan', end: false },
];

/** The product mark: three nested contours and a benchmark at the summit. */
function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" className="brand-mark">
      <path d="M16 3c7 0 13 5 13 12.5S23.5 29 15.5 29 3 23.5 3 16 9 3 16 3Z" />
      <path d="M16 8c4.6 0 8.5 3.2 8.5 7.8S21 24 15.7 24 7.6 20.6 7.6 16 11.4 8 16 8Z" />
      <path d="M16 12.8 19.4 19h-6.8Z" className="brand-peak" />
    </svg>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { resetDemo, now } = useStore();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // Move focus to the page on navigation so keyboard and screen reader users land on the new view.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!location.hash) {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(''), 4000);
    return () => window.clearTimeout(t);
  }, [message]);

  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="collar">
        <NavLink to="/" className="brand" aria-label="Backup and DR Readiness, survey home">
          <Mark />
          <span className="brand-name">
            Backup + DR Readiness
            <span className="brand-org">Cedarline Health</span>
          </span>
        </NavLink>
        <nav aria-label="Sections" className="sheets">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="sheet-link">
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="collar-end">
          <span className="survey-date">Surveyed {formatDate(now)}</span>
          {confirming ? (
            <span className="confirm" role="group" aria-label="Confirm reset">
              <button
                type="button"
                className="btn btn-small btn-danger"
                onClick={async () => {
                  await resetDemo();
                  setConfirming(false);
                  setMessage('Demo data reset to the seeded survey.');
                }}
              >
                Reset everything
              </button>
              <button type="button" className="btn btn-small btn-quiet" onClick={() => setConfirming(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button type="button" className="btn btn-small btn-quiet" onClick={() => setConfirming(true)}>
              Reset demo data
            </button>
          )}
        </div>
      </header>
      <p className="toast" role="status" aria-live="polite">
        {message}
      </p>
      <main id="main" ref={main} tabIndex={-1}>
        {children}
      </main>
      <footer className="foot">
        <p>
          A portfolio project by <a href="https://afthab-in.github.io/">Syed Afthab</a>. Cedarline Health is
          fictional; every system, person and test is made up, and the data never leaves this browser.
        </p>
        <p>
          Maps to HIPAA 45 CFR 164.308(a)(7).{' '}
          <a href="https://github.com/Afthab-IN/backup-dr">Source on GitHub</a>
        </p>
      </footer>
    </div>
  );
}
