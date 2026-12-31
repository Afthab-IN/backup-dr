import type { Outcome } from '../domain/scenario';
import type { SystemRecord } from '../domain/types';

/** One line saying what recovery does for a system in a scenario. */
export function actionText(o: Outcome, sys: SystemRecord): string {
  switch (o.action) {
    case 'restore':
      return `Restore from ${o.copy?.label.charAt(0).toLowerCase()}${o.copy?.label.slice(1)}`;
    case 'rebuild':
      return sys.backupKind === 'none'
        ? 'Rebuild from nothing: it has no backup'
        : 'Rebuild from nothing: no copy survives';
    case 'reimage':
      return o.sites > 1
        ? `Reimage from the standard build at ${o.sites} clinics`
        : 'Reimage from the standard build';
    case 'failover':
      return 'Switch to the standby';
    case 'vendor':
      return `Wait for ${sys.vendor?.name ?? 'the vendor'}`;
    case 'resume':
      return o.impact === 'down' && o.releaseAt > 0
        ? 'Restart and check when power returns'
        : 'Restart and check once what it needs is back';
    default:
      return '';
  }
}
