import { Card } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { useBackupStatus } from '../../data/hooks';
import { daysSinceBackup } from '../../domain/backup';
import { backUpNow } from '../../data/backupService';
import { lastBackupText } from './SettingsScreen';

/** "Back up your data" card, shown when the last backup is older than the chosen interval. */
export function BackupNudge(props: { hasData: boolean }) {
  const backup = useBackupStatus();
  if (!props.hasData || backup.intervalDays <= 0 || (daysSinceBackup(backup.lastBackupAt) ?? Infinity) < backup.intervalDays) return null;
  return (
    <Card title="Back up your data" class="nudge">
      <p class="stat-note" style={{ marginTop: 0 }}>
        {lastBackupText(backup.lastBackupAt)}. Your records only live on this phone, so save a copy to Files or iCloud Drive.
      </p>
      <div style={{ marginTop: '12px' }}>
        <Button variant="secondary" block onClick={() => backUpNow()}>
          Back up now
        </Button>
      </div>
    </Card>
  );
}
