import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { backUpNow, deleteAllData } from '../../data/backupService';

/** Deleting everything needs the word DELETE typed, so it can't happen by accident. */
export function DeleteAllSheet(props: { open: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (props.open) {
      setTyped('');
      setDone(false);
    }
  }, [props.open]);

  return (
    <Sheet title="Delete All Data" open={props.open} onClose={props.onClose} actionLabel={done ? 'Done' : undefined} onAction={props.onClose}>
      {done ? (
        <p class="notice">All data has been deleted from this device.</p>
      ) : (
        <>
          <p class="notice" style={{ textAlign: 'left' }}>
            This removes every vehicle, fill-up, record and reminder from this device. It can't be undone unless you have a backup.
          </p>
          <div class="sheet-actions">
            <Button variant="secondary" block onClick={() => backUpNow()}>
              Back up first
            </Button>
          </div>
          <SectionLabel>To confirm, type DELETE</SectionLabel>
          <List>
            <TextField label="Confirm" value={typed} onChange={setTyped} placeholder="DELETE" />
          </List>
          <SectionFooter>Your theme choice is kept.</SectionFooter>
          <div class="sheet-actions">
            <Button
              variant="danger"
              block
              disabled={typed.trim() !== 'DELETE'}
              onClick={async () => {
                await deleteAllData();
                setDone(true);
              }}
            >
              Delete everything
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
