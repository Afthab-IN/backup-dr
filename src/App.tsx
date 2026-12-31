import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { useStore } from './state/store';
import { NotFound } from './views/NotFound';
import { Survey } from './views/Survey';

const Scenario = lazy(() => import('./views/Scenario').then((m) => ({ default: m.Scenario })));
const Register = lazy(() => import('./views/Register').then((m) => ({ default: m.Register })));
const SystemPage = lazy(() => import('./views/SystemPage').then((m) => ({ default: m.SystemPage })));
const Tests = lazy(() => import('./views/Tests').then((m) => ({ default: m.Tests })));
const Plan = lazy(() => import('./views/Plan').then((m) => ({ default: m.Plan })));

function Loading() {
  return (
    <div className="loading" role="status">
      <span className="loading-line" />
      <span className="sr-only">Loading the survey</span>
    </div>
  );
}

export function App() {
  const { load } = useStore();
  return (
    <Shell>
      {load.status === 'loading' ? (
        <Loading />
      ) : load.status === 'error' ? (
        <div className="page error-page">
          <h1>The survey could not open</h1>
          <p>
            This browser would not open its local database ({load.message}). Private windows in some browsers
            block IndexedDB; try a normal window.
          </p>
        </div>
      ) : (
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Survey />} />
            <Route path="/scenarios" element={<Navigate to="/scenarios/ransomware" replace />} />
            <Route path="/scenarios/:id" element={<Scenario />} />
            <Route path="/systems" element={<Register />} />
            <Route path="/systems/:id" element={<SystemPage />} />
            <Route path="/tests" element={<Tests />} />
            <Route path="/plan" element={<Plan />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      )}
    </Shell>
  );
}
