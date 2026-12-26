import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter } from '../../ui/Screen';
import { TextAreaField, TextField } from '../../ui/Field';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { todayIso } from '../../domain/reminders';
import { penceToPoundsInput, poundsToPence } from '../../domain/units';
import type { Income } from '../../domain/types';
import { deleteIncome, saveIncome } from '../../data/repositories/receipts';

/** Log money coming in, e.g. a customer paying for a job. */
export function IncomeSheet(props: { open: boolean; onClose: () => void; profileId: string; income?: Income }) {
  const i = props.income;
  const [date, setDate] = useState(todayIso());
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    setDate(i?.date ?? todayIso());
    setAmount(i ? penceToPoundsInput(i.amountPence) : '');
    setSource(i?.source ?? '');
    setDescription(i?.description ?? '');
    setNotes(i?.notes ?? '');
  }, [props.open, i?.id]);

  const pence = poundsToPence(amount);
  const valid = !!date && pence !== null && pence > 0;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await saveIncome(
        {
          profileId: i?.profileId ?? props.profileId,
          date,
          amountPence: pence!,
          source: source.trim(),
          description: description.trim() || undefined,
          notes: notes.trim() || undefined,
        },
        i?.id,
      );
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title={i ? 'Income' : 'Add Income'} open={props.open} onClose={props.onClose} actionLabel="Save" onAction={save} actionDisabled={!valid || saving}>
      <List>
        <TextField label="Date paid" type="date" value={date} onChange={setDate} />
        <TextField label="Amount (£)" inputMode="decimal" value={amount} onChange={setAmount} placeholder="0.00" />
        <TextField label="From" value={source} onChange={setSource} placeholder="Customer or company" />
        <TextField label="For" value={description} onChange={setDescription} placeholder="e.g. Kitchen fitting, invoice 104" />
      </List>
      <SectionFooter>Record the amount you were actually paid, on the day it arrived.</SectionFooter>
      <List>
        <TextAreaField label="Notes" value={notes} onChange={setNotes} placeholder="Optional" />
      </List>
      {i && (
        <div class="sheet-actions">
          <ConfirmButton
            label="Delete income"
            confirmLabel="Tap again to delete"
            onConfirm={async () => {
              await deleteIncome(i.id);
              props.onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
