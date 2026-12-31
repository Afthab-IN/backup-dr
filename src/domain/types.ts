/** Core records. Every time is a UTC instant in epoch milliseconds; every duration is in minutes. */

export type Tier = 1 | 2 | 3;

/** Where the running system lives. `clinic` systems exist once per clinic. */
export type Hosting = 'hq' | 'saas' | 'clinic';

/**
 * Where a backup copy is kept.
 * - onsite: on the backup appliance in the Asheville server room
 * - cloud: an off-site cloud backup vault
 * - offline: removable media in the safe at the Charlotte clinic, not connected to anything
 * - vendor: held by the SaaS vendor under contract
 */
export type CopyLocation = 'onsite' | 'cloud' | 'offline' | 'vendor';

/**
 * What a backup has to protect.
 * - data: records that cannot be recreated
 * - config: settings that can be re-applied to new hardware or a new tenant
 * - stateless: nothing unique; rebuilt from a standard image
 * - none: there is something to protect and nothing protects it
 */
export type BackupKind = 'data' | 'config' | 'stateless' | 'none';

export interface BackupCopy {
  id: string;
  label: string;
  location: CopyLocation;
  /** Cannot be changed or deleted before its retention ends, even by an administrator. */
  immutable: boolean;
  intervalMinutes: number;
  /** Last job that finished cleanly. Null when the job has never succeeded. */
  lastSuccessAt: number | null;
  retentionDays: number;
}

export interface Vendor {
  name: string;
  /** Restore time the contract commits the vendor to. */
  contractRtoMinutes: number;
}

export interface Standby {
  /** Minutes to switch over to the standby. */
  failoverMinutes: number;
  /** What the standby is, in one sentence. */
  note: string;
  /** A replica copies whatever happens to the primary, including encryption by ransomware. */
  replicatesDamage: boolean;
}

export interface SystemRecord {
  id: string;
  name: string;
  /** Label on the survey map. */
  short: string;
  description: string;
  tier: Tier;
  /** Holds or processes electronic protected health information. */
  ephi: boolean;
  hosting: Hosting;
  /** Joined to the Windows domain, so domain administrator credentials reach it. */
  domainJoined: boolean;
  ownerId: string;
  rpoMinutes: number;
  rtoMinutes: number;
  backupKind: BackupKind;
  copies: BackupCopy[];
  /** Systems that must be running before this one can be restored or used. */
  dependsOn: string[];
  /** The virtualization host it runs on, if any (also listed in dependsOn). */
  hostId?: string;
  /** Can be restored into the cloud vault's recovery hosts instead of HQ hardware. */
  cloudRecoverable: boolean;
  /** Runbook estimate for a restore from backup, used until a test proves a real time. */
  runbookMinutes: number;
  /** Time to rebuild from nothing when no usable copy survives. */
  rebuildMinutes: number;
  /** Time to restart, check and resync once its dependencies are back. */
  resumeMinutes: number;
  vendor?: Vendor;
  standby?: Standby;
}

export type TestType =
  'full-restore' | 'failover' | 'rebuild' | 'vendor-report' | 'file-restore' | 'tabletop';
export type TestResult = 'pass' | 'partial' | 'fail';

export interface RestoreTest {
  id: string;
  systemId: string;
  performedAt: number;
  type: TestType;
  result: TestResult;
  /** Wall-clock minutes from starting the restore to the system being usable. */
  restoreMinutes: number | null;
  /** Age of the restored data at the moment it was restored. */
  recoveryPointMinutes: number | null;
  copyId: string | null;
  /** Restored data was checked against the source (record counts, checksums, a test login). */
  integrityChecked: boolean;
  testerId: string;
  witnessId: string | null;
  evidence: string[];
  notes: string;
}

export interface ScheduledTest {
  id: string;
  systemId: string;
  dueAt: number;
  type: TestType;
  ownerId: string;
  note: string;
}
