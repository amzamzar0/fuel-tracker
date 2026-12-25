import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionLabel, SectionFooter } from '../../ui/Screen';
import { SelectField, TextAreaField, TextField } from '../../ui/Field';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { CATEGORIES, CATEGORY_OPTIONS } from '../../domain/categories';
import { todayIso } from '../../domain/reminders';
import { DEFAULT_PROFILE_ID, type CostCategory, type MaintenanceRecord, type Vehicle } from '../../domain/types';
import { parseNumber, penceToPoundsInput, poundsToPence } from '../../domain/units';
import { createMaintenance, deleteMaintenance, updateMaintenance, type MaintenanceInput } from '../../data/repositories/maintenance';

/** Add or edit a maintenance job or other cost. */
export function MaintenanceSheet(props: { open: boolean; onClose: () => void; vehicle: Vehicle; record?: MaintenanceRecord }) {
  const r = props.record;
  const [category, setCategory] = useState<CostCategory>('service');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [odometer, setOdometer] = useState('');
  const [cost, setCost] = useState('');
  const [provider, setProvider] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    setCategory(r?.category ?? 'service');
    setTitle(r?.title ?? '');
    setDate(r?.date ?? todayIso());
    setOdometer(r?.odometerMiles?.toString() ?? '');
    setCost(r?.costPence != null ? penceToPoundsInput(r.costPence) : '');
    setProvider(r?.provider ?? '');
    setNotes(r?.notes ?? '');
  }, [props.open, r?.id]);

  const costPence = poundsToPence(cost);
  const odometerN = parseNumber(odometer);
  const errors = [
    !date && 'Add the date.',
    cost.trim() !== '' && costPence === null && 'The cost must be a number.',
    odometer.trim() !== '' && odometerN === null && 'The mileage must be a number.',
  ].filter(Boolean) as string[];

  const save = async () => {
    if (errors.length || saving) return;
    setSaving(true);
    const input: MaintenanceInput = {
      profileId: r?.profileId ?? props.vehicle.profileId ?? DEFAULT_PROFILE_ID,
      vehicleId: props.vehicle.id,
      category,
      title: title.trim() || CATEGORIES[category].label,
      date,
      odometerMiles: odometerN ?? undefined,
      costPence: costPence ?? undefined,
      provider: provider.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    try {
      if (r) await updateMaintenance(r.id, input);
      else await createMaintenance(input);
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title={r ? 'Edit Record' : 'Add Record'} open={props.open} onClose={props.onClose} actionLabel="Save" onAction={save} actionDisabled={errors.length > 0 || saving}>
      <SectionLabel>What was done</SectionLabel>
      <List>
        <SelectField label="Type" value={category} onChange={setCategory} options={CATEGORY_OPTIONS} />
        <TextField label="Description" value={title} onChange={setTitle} placeholder={CATEGORIES[category].label} />
        <TextField label="Date" type="date" value={date} onChange={setDate} />
        <TextField label="Odometer" inputMode="numeric" value={odometer} onChange={setOdometer} placeholder="Optional" suffix="mi" />
      </List>

      <SectionLabel>Cost</SectionLabel>
      <List>
        <TextField label="Cost" inputMode="decimal" value={cost} onChange={setCost} placeholder="0.00" suffix="£" />
        <TextField label="Paid to" value={provider} onChange={setProvider} placeholder="Garage, insurer..." />
        <TextAreaField label="Notes" value={notes} onChange={setNotes} placeholder="Part numbers, what was found..." />
      </List>
      <SectionFooter>Costs count towards this vehicle's running costs.</SectionFooter>

      {errors.length > 0 && (
        <ul class="form-messages">
          {errors.map((e) => (
            <li key={e} class="error">
              {e}
            </li>
          ))}
        </ul>
      )}

      {r && (
        <div class="sheet-actions">
          <ConfirmButton
            label="Delete record"
            onConfirm={async () => {
              await deleteMaintenance(r.id);
              props.onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
