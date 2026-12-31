/** Browser storage: the survey lives in IndexedDB so edits survive a reload. Nothing leaves the browser. */
import Dexie, { type Table } from 'dexie';
import type { RestoreTest, ScheduledTest, SystemRecord } from '../domain/types';

export interface SettingRecord {
  key: string;
  value: string | boolean;
}

class SurveyDb extends Dexie {
  systems!: Table<SystemRecord, string>;
  tests!: Table<RestoreTest, string>;
  schedule!: Table<ScheduledTest, string>;
  settings!: Table<SettingRecord, string>;

  constructor() {
    super('backup-dr');
    this.version(1).stores({
      systems: 'id',
      tests: 'id, systemId',
      schedule: 'id, systemId',
      settings: 'key',
    });
  }
}

export const db = new SurveyDb();
