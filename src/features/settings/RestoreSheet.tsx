import { useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { Card } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import type { BackupFile, BackupSummary } from '../../domain/backup';
import { formatDateTime } from '../../domain/units';
import { restoreMerge, restoreReplace } from '../../data/backupService';

/** Shows what a backup contains, then restores it by merging or replacing. */
export function RestoreSheet(props: { open: boolean; onClose: () => void; backup?: BackupFile; summary?: BackupSummary }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const s = props.summary;

  const run = async (mode: 'merge' | 'replace') => {
    if (!props.backup || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = mode === 'merge' ? await restoreMerge(props.backup) : await restoreReplace(props.backup);
      setResult(
        mode === 'merge'
          ? `Merged: ${r.added} record${r.added === 1 ? '' : 's'} added, ${r.updated} updated with newer copies.`
          : `Restored: this device now matches the backup (${r.added} records).`,
      );
    } catch (err) {
      setError(`Nothing was changed. ${err instanceof Error ? err.message : ''}`);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setResult('');
    setError('');
    props.onClose();
  };

  return (
    <Sheet title="Restore" open={props.open} onClose={close} actionLabel={result ? 'Done' : undefined} onAction={close}>
      {s && (
        <>
          <SectionLabel>This backup</SectionLabel>
          <Card>
            <ul class="cost-lines">
              <li>
                Made <strong>{s.exportedAt ? formatDateTime(s.exportedAt) : 'Unknown'}</strong>
              </li>
              <li>
                Vehicles <strong>{s.vehicles}</strong>
              </li>
              <li>
                Fill-ups <strong>{s.fuelEntries}</strong>
              </li>
              <li>
                Maintenance and cost records <strong>{s.maintenanceRecords}</strong>
              </li>
              <li>
                Open reminders <strong>{s.reminders}</strong>
              </li>
              {s.receiptPhotos > 0 && (
                <li>
                  Receipt photos <strong>{s.receiptPhotos}</strong>
                </li>
              )}
              {s.trips > 0 && (
                <li>
                  Business trips <strong>{s.trips}</strong>
                </li>
              )}
              {s.incomes > 0 && (
                <li>
                  Income payments <strong>{s.incomes}</strong>
                </li>
              )}
            </ul>
          </Card>
          {s.leftOut.length > 0 && (
            <p class="notice">
              <strong>Partial backup.</strong> It doesn't include: {s.leftOut.join(', ').toLowerCase()}. Restoring it, either way, leaves that data on this device as
              it is.
            </p>
          )}
        </>
      )}

      {result ? (
        <p class="notice" style={{ color: 'var(--good)' }}>
          {result}
        </p>
      ) : (
        <>
          <div class="sheet-actions">
            <Button block onClick={() => run('merge')} disabled={busy}>
              Merge into this device
            </Button>
          </div>
          <SectionFooter>
            Recommended. Keeps everything already here and adds what the backup has. Where both have the same record, the most recently changed copy wins.
          </SectionFooter>
          <div class="sheet-actions">
            <ConfirmButton
              label={s?.leftOut.length ? "Replace what's in this backup" : 'Replace everything on this device'}
              confirmLabel="Tap again to wipe and restore"
              onConfirm={() => run('replace')}
            />
          </div>
          <SectionFooter>
            {s?.leftOut.length
              ? 'Deletes the kinds of data this backup holds from this device first, then loads them exactly as they were in the backup.'
              : 'Deletes all data on this device first, then loads the backup exactly as it was.'}
          </SectionFooter>
        </>
      )}
      {error && <p class="notice" style={{ color: 'var(--danger)' }}>{error}</p>}
    </Sheet>
  );
}
