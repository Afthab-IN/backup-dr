/** Small builders for tests. Excluded from coverage. */
import { DAY, DEMO_NOW } from './org';
import type { BackupCopy, RestoreTest, SystemRecord } from './types';

export function sys(id: string, over: Partial<SystemRecord> = {}): SystemRecord {
  return {
    id,
    name: id,
    short: id,
    description: '',
    tier: 1,
    ephi: false,
    hosting: 'hq',
    domainJoined: true,
    ownerId: 'tbrennan',
    rpoMinutes: 24 * 60,
    rtoMinutes: 8 * 60,
    backupKind: 'data',
    copies: [copy(`${id}-cloud`, { location: 'cloud', immutable: true })],
    dependsOn: [],
    cloudRecoverable: false,
    runbookMinutes: 120,
    rebuildMinutes: 600,
    resumeMinutes: 15,
    ...over,
  };
}

export function copy(id: string, over: Partial<BackupCopy> = {}): BackupCopy {
  return {
    id,
    label: id,
    location: 'onsite',
    immutable: false,
    intervalMinutes: 24 * 60,
    lastSuccessAt: DEMO_NOW - 6 * 60 * 60_000,
    retentionDays: 30,
    ...over,
  };
}

let n = 0;
export function test(systemId: string, daysAgo: number, over: Partial<RestoreTest> = {}): RestoreTest {
  n += 1;
  return {
    id: `T-${n}`,
    systemId,
    performedAt: DEMO_NOW - daysAgo * DAY,
    type: 'full-restore',
    result: 'pass',
    restoreMinutes: 90,
    recoveryPointMinutes: 60,
    copyId: null,
    integrityChecked: true,
    testerId: 'icastellanos',
    witnessId: 'gachterberg',
    evidence: ['Ticket IT-1'],
    notes: '',
    ...over,
  };
}
