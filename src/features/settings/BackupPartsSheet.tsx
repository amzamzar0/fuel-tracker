import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SwitchField } from '../../ui/Field';
import { BACKUP_PARTS, type BackupPart } from '../../domain/backup';
import { getBackupParts, setBackupParts } from '../../data/backupService';

/** Settings > Backup > What to include. Applies to backup files and cloud backups. */
export function BackupPartsSheet(props: { open: boolean; onClose: () => void }) {
  const [parts, setParts] = useState<BackupPart[]>([]);
  useEffect(() => {
    if (props.open) void getBackupParts().then(setParts);
  }, [props.open]);

  const toggle = (id: BackupPart, on: boolean) => {
    const next = on ? [...parts, id] : parts.filter((p) => p !== id);
    setParts(next);
    void setBackupParts(next);
  };
  const partial = parts.length < BACKUP_PARTS.length;

  return (
    <Sheet title="What to Back Up" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={props.onClose}>
      <SectionLabel>Include</SectionLabel>
      <List>
        <SwitchField label="Vehicles, people and settings" checked disabled onChange={() => {}} />
        {BACKUP_PARTS.map((p) => (
          <SwitchField key={p.id} label={p.label} checked={parts.includes(p.id)} onChange={(on) => toggle(p.id, on)} />
        ))}
      </List>
      <SectionFooter>
        {partial
          ? 'Backups will be partial, and marked as partial in the file name and when restoring. Restoring a partial backup never removes data it leaves out.'
          : 'Everything is included. Leaving out receipt photos makes backups much smaller, but the photos then exist only on this phone.'}
        {' '}Used for backup files and cloud backups.
      </SectionFooter>
    </Sheet>
  );
}
