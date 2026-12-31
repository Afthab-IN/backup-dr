import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { DEMO_NOW } from '../domain/org';
import { survey, type Survey } from '../domain/readiness';
import { seedSchedule, seedSystems, seedTests } from '../domain/seed';
import { draftToTest, nextId, type ScheduleDraft, type TargetDraft, type TestDraft } from '../domain/testing';
import type { RestoreTest, ScheduledTest, SystemRecord } from '../domain/types';
import { db } from './db';

export type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' };

/** Bump when the seed changes so returning visitors get the new data. */
const SEED_VERSION = 'v1';

interface Data {
  systems: SystemRecord[];
  tests: RestoreTest[];
  schedule: ScheduledTest[];
}

interface StoreValue extends Data {
  load: LoadState;
  now: number;
  survey: Survey;
  systemById: Map<string, SystemRecord>;
  introHidden: boolean;
  hideIntro: (hidden: boolean) => void;
  updateTargets: (id: string, d: TargetDraft) => void;
  /** Saves a test result and returns its id. Clears the booking it came from, if any. */
  recordTest: (d: TestDraft, fromBooking?: string) => string;
  bookTest: (d: ScheduleDraft) => string;
  cancelBooking: (id: string) => void;
  resetDemo: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

const seed = (): Data => ({ systems: seedSystems(), tests: seedTests(), schedule: seedSchedule() });
const byDate = <T extends { dueAt: number }>(a: T, b: T) => a.dueAt - b.dueAt;

async function writeSeed(data: Data, clearSettings: boolean) {
  await db.transaction('rw', [db.systems, db.tests, db.schedule, db.settings], async () => {
    await Promise.all([db.systems.clear(), db.tests.clear(), db.schedule.clear()]);
    if (clearSettings) await db.settings.clear();
    await db.systems.bulkPut(data.systems);
    await db.tests.bulkPut(data.tests);
    await db.schedule.bulkPut(data.schedule);
    await db.settings.put({ key: 'seedVersion', value: SEED_VERSION });
  });
}

async function loadOrSeed(): Promise<Data & { introHidden: boolean }> {
  const version = await db.settings.get('seedVersion');
  const intro = await db.settings.get('introHidden');
  if (version?.value !== SEED_VERSION || (await db.systems.count()) === 0) {
    const data = seed();
    await writeSeed(data, false);
    return { ...data, introHidden: intro?.value === true };
  }
  const order = new Map(seedSystems().map((s, i) => [s.id, i]));
  const [systems, tests, schedule] = await Promise.all([
    db.systems.toArray(),
    db.tests.toArray(),
    db.schedule.toArray(),
  ]);
  systems.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  return { systems, tests, schedule: schedule.sort(byDate), introHidden: intro?.value === true };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [data, setData] = useState<Data>({ systems: [], tests: [], schedule: [] });
  const [introHidden, setIntroHidden] = useState(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    let cancelled = false;
    loadOrSeed()
      .then((d) => {
        if (cancelled) return;
        setData({ systems: d.systems, tests: d.tests, schedule: d.schedule });
        setIntroHidden(d.introHidden);
        setLoad({ status: 'ready' });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setLoad({
          status: 'error',
          message: e instanceof Error ? e.message : 'The browser would not open its local database.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sv = useMemo(() => survey(data.systems, data.tests, DEMO_NOW), [data.systems, data.tests]);
  const systemById = useMemo(() => new Map(data.systems.map((s) => [s.id, s])), [data.systems]);

  const commit = useCallback((next: Data) => {
    dataRef.current = next;
    setData(next);
  }, []);

  const hideIntro = useCallback((hidden: boolean) => {
    setIntroHidden(hidden);
    void db.settings.put({ key: 'introHidden', value: hidden });
  }, []);

  const updateTargets = useCallback(
    (id: string, d: TargetDraft) => {
      const cur = dataRef.current;
      const sys = cur.systems.find((s) => s.id === id);
      if (!sys) return;
      const updated: SystemRecord = { ...sys, ...d };
      commit({ ...cur, systems: cur.systems.map((s) => (s.id === id ? updated : s)) });
      void db.systems.put(updated);
    },
    [commit],
  );

  const recordTest = useCallback(
    (d: TestDraft, fromBooking?: string) => {
      const cur = dataRef.current;
      const id = nextId(
        'RT',
        cur.tests.map((t) => t.id),
      );
      const test = draftToTest(d, id);
      commit({
        ...cur,
        tests: [...cur.tests, test],
        schedule: fromBooking ? cur.schedule.filter((s) => s.id !== fromBooking) : cur.schedule,
      });
      void db.tests.put(test);
      if (fromBooking) void db.schedule.delete(fromBooking);
      return id;
    },
    [commit],
  );

  const bookTest = useCallback(
    (d: ScheduleDraft) => {
      const cur = dataRef.current;
      const id = nextId(
        'ST',
        cur.schedule.map((s) => s.id),
        2,
      );
      const item: ScheduledTest = {
        id,
        systemId: d.systemId,
        dueAt: d.dueAt as number,
        type: d.type,
        ownerId: d.ownerId,
        note: d.note.trim(),
      };
      commit({ ...cur, schedule: [...cur.schedule, item].sort(byDate) });
      void db.schedule.put(item);
      return id;
    },
    [commit],
  );

  const cancelBooking = useCallback(
    (id: string) => {
      const cur = dataRef.current;
      commit({ ...cur, schedule: cur.schedule.filter((s) => s.id !== id) });
      void db.schedule.delete(id);
    },
    [commit],
  );

  const resetDemo = useCallback(async () => {
    const fresh = seed();
    await writeSeed(fresh, true);
    commit(fresh);
    setIntroHidden(false);
  }, [commit]);

  const value = useMemo<StoreValue>(
    () => ({
      ...data,
      load,
      now: DEMO_NOW,
      survey: sv,
      systemById,
      introHidden,
      hideIntro,
      updateTargets,
      recordTest,
      bookTest,
      cancelBooking,
      resetDemo,
    }),
    [
      data,
      load,
      sv,
      systemById,
      introHidden,
      hideIntro,
      updateTargets,
      recordTest,
      bookTest,
      cancelBooking,
      resetDemo,
    ],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
