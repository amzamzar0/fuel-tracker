import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter } from '../../ui/Screen';
import { SelectField, TextField } from '../../ui/Field';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { todayIso } from '../../domain/reminders';
import { vehicleName } from '../../domain/vehicles';
import { parseNumber } from '../../domain/units';
import type { Trip, Vehicle } from '../../domain/types';
import { deleteTrip, saveTrip } from '../../data/repositories/receipts';

/** Log a business journey. */
export function TripSheet(props: { open: boolean; onClose: () => void; profileId: string; vehicles: Vehicle[]; trip?: Trip }) {
  const t = props.trip;
  const theirs = props.vehicles.filter((v) => (v.profileId ?? 'me') === props.profileId);
  const [date, setDate] = useState(todayIso());
  const [miles, setMiles] = useState('');
  const [purpose, setPurpose] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    setDate(t?.date ?? todayIso());
    setMiles(t?.miles?.toString() ?? '');
    setPurpose(t?.purpose ?? '');
    setFrom(t?.from ?? '');
    setTo(t?.to ?? '');
    setVehicleId(t?.vehicleId ?? theirs[0]?.id ?? '');
  }, [props.open, t?.id]);

  const milesN = parseNumber(miles);
  const valid = !!date && milesN !== null && milesN > 0 && purpose.trim() !== '';

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await saveTrip(
        { profileId: t?.profileId ?? props.profileId, vehicleId: vehicleId || undefined, date, miles: milesN!, purpose: purpose.trim(), from: from.trim() || undefined, to: to.trim() || undefined },
        t?.id,
      );
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title={t ? 'Business Trip' : 'Add Business Trip'} open={props.open} onClose={props.onClose} actionLabel="Save" onAction={save} actionDisabled={!valid || saving}>
      <List>
        <TextField label="Date" type="date" value={date} onChange={setDate} />
        <TextField label="Purpose" value={purpose} onChange={setPurpose} placeholder="e.g. Job at 12 High St" />
        <TextField label="Miles" inputMode="decimal" value={miles} onChange={setMiles} placeholder="Round trip" suffix="mi" />
        <TextField label="From" value={from} onChange={setFrom} placeholder="Optional" />
        <TextField label="To" value={to} onChange={setTo} placeholder="Optional" />
        {theirs.length > 0 && (
          <SelectField label="Vehicle" value={vehicleId} onChange={setVehicleId} options={[{ value: '', label: 'None' }, ...theirs.map((v) => ({ value: v.id, label: vehicleName(v) }))]} />
        )}
      </List>
      <SectionFooter>
        Business trips back up the business-use percentage. Travel between home and a permanent workplace usually counts as commuting, not business.
      </SectionFooter>
      {t && (
        <div class="sheet-actions">
          <ConfirmButton
            label="Delete trip"
            confirmLabel="Tap again to delete"
            onConfirm={async () => {
              await deleteTrip(t.id);
              props.onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
