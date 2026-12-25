import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter } from '../../ui/Screen';
import { TextField } from '../../ui/Field';
import { ConfirmButton } from '../../ui/ConfirmButton';
import type { Profile } from '../../domain/types';
import { DEFAULT_PROFILE_ID } from '../../domain/types';
import { createPerson, deletePerson, renamePerson } from '../../data/repositories/people';

/** Add, rename or remove a person (e.g. "Dad"). */
export function PersonSheet(props: { open: boolean; onClose: (createdId?: string) => void; person?: Profile }) {
  const p = props.person;
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!props.open) return;
    setName(p?.name ?? '');
    setError('');
  }, [props.open, p?.id]);

  const save = async () => {
    if (!name.trim()) return;
    if (p) {
      await renamePerson(p.id, name);
      props.onClose();
    } else {
      const created = await createPerson(name);
      props.onClose(created.id);
    }
  };

  return (
    <Sheet title={p ? 'Edit Person' : 'Add Person'} open={props.open} onClose={() => props.onClose()} actionLabel="Save" onAction={save} actionDisabled={!name.trim()}>
      <List>
        <TextField label="Name" value={name} onChange={setName} placeholder="e.g. Dad" />
      </List>
      <SectionFooter>
        Each person has their own receipts, vehicles, mileage log and tax-year totals, so nothing gets mixed up. Give a vehicle to someone by editing
        it on the Vehicle tab.
      </SectionFooter>
      {error && <p class="ai-status error">{error}</p>}
      {p && p.id !== DEFAULT_PROFILE_ID && (
        <div class="sheet-actions">
          <ConfirmButton
            label="Remove person"
            confirmLabel="Tap again to remove"
            onConfirm={async () => {
              const result = await deletePerson(p.id);
              if (result.ok) props.onClose();
              else setError(result.reason ?? "Couldn't remove them.");
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
