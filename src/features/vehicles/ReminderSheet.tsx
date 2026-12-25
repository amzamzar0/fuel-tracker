import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SelectField, SwitchField, TextAreaField, TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { CATEGORIES, CATEGORY_OPTIONS } from '../../domain/categories';
import { nextDue, todayIso } from '../../domain/reminders';
import { buildIcs } from '../../domain/ics';
import { DEFAULT_PROFILE_ID, type CostCategory, type Reminder, type Vehicle } from '../../domain/types';
import { formatDate, formatNumber, parseNumber, poundsToPence } from '../../domain/units';
import { completeReminder, createReminder, deleteReminder, updateReminder, type ReminderInput } from '../../data/repositories/reminders';
import { shareOrDownload } from '../../ui/shareFile';
import { vehicleName } from '../../domain/vehicles';

export function addToCalendar(reminder: Pick<Reminder, 'id' | 'title' | 'dueDate' | 'leadDays' | 'notes'>, vehicle: Vehicle) {
  if (!reminder.dueDate) return;
  const ics = buildIcs({
    uid: reminder.id,
    title: `${reminder.title}: ${vehicle.make} ${vehicle.model}`,
    date: reminder.dueDate,
    description: reminder.notes,
    alertDaysBefore: Math.min(reminder.leadDays, 14) || 7,
  });
  void shareOrDownload(`${reminder.title.replace(/[^\w ]+/g, '').trim() || 'reminder'}.ics`, ics, 'text/calendar');
}

/** Add, edit or complete a reminder. */
/**
 * Add, edit or complete a reminder.
 * Reminders belong to one vehicle but are listed together; when adding with more than one vehicle you pick which.
 */
export function ReminderSheet(props: {
  open: boolean;
  onClose: () => void;
  vehicles: Vehicle[];
  /** The reminder's vehicle when editing, or the suggested one when adding. */
  vehicleId: string;
  reminder?: Reminder;
  milesByVehicle: Map<string, number | null>;
}) {
  const r = props.reminder;
  const [vehicleId, setVehicleId] = useState(props.vehicleId);
  const vehicle = props.vehicles.find((v) => v.id === vehicleId) ?? props.vehicles[0];
  const currentMiles = props.milesByVehicle.get(vehicle?.id) ?? null;
  const [category, setCategory] = useState<CostCategory>('mot');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueMiles, setDueMiles] = useState('');
  const [repeatMonths, setRepeatMonths] = useState('');
  const [repeatMiles, setRepeatMiles] = useState('');
  const [leadDays, setLeadDays] = useState('30');
  const [notes, setNotes] = useState('');
  // "Mark as done" section
  const [completing, setCompleting] = useState(false);
  const [doneDate, setDoneDate] = useState(todayIso());
  const [doneMiles, setDoneMiles] = useState('');
  const [doneCost, setDoneCost] = useState('');
  const [doneProvider, setDoneProvider] = useState('');
  const [logRecord, setLogRecord] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    setVehicleId(r?.vehicleId ?? props.vehicleId);
    const cat = r?.category ?? 'mot';
    setCategory(cat);
    setTitle(r?.title ?? '');
    setDueDate(r?.dueDate ?? '');
    setDueMiles(r?.dueOdometerMiles?.toString() ?? '');
    setRepeatMonths((r ? r.repeatMonths : CATEGORIES[cat].repeatMonths)?.toString() ?? '');
    setRepeatMiles((r ? r.repeatMiles : CATEGORIES[cat].repeatMiles)?.toString() ?? '');
    setLeadDays(String(r?.leadDays ?? 30));
    setNotes(r?.notes ?? '');
    setCompleting(false);
    setDoneDate(todayIso());
    setDoneMiles((props.milesByVehicle.get(r?.vehicleId ?? props.vehicleId) ?? '').toString());
    setDoneCost('');
    setDoneProvider('');
    setLogRecord(true);
  }, [props.open, r?.id]);

  // Picking a type fills in its usual repeat interval (only for new reminders).
  const changeCategory = (c: CostCategory) => {
    setCategory(c);
    if (!r) {
      setRepeatMonths(CATEGORIES[c].repeatMonths?.toString() ?? '');
      setRepeatMiles(CATEGORIES[c].repeatMiles?.toString() ?? '');
    }
  };

  const dueMilesN = parseNumber(dueMiles);
  const errors = [
    !dueDate && dueMilesN === null && 'Add a due date, a due mileage, or both.',
    dueMiles.trim() !== '' && dueMilesN === null && 'The due mileage must be a number.',
  ].filter(Boolean) as string[];

  const input = (): ReminderInput => ({
    profileId: r?.profileId ?? vehicle.profileId ?? DEFAULT_PROFILE_ID,
    vehicleId: vehicle.id,
    category,
    title: title.trim() || CATEGORIES[category].reminderTitle,
    dueDate: dueDate || undefined,
    dueOdometerMiles: dueMilesN ?? undefined,
    repeatMonths: parseNumber(repeatMonths) || undefined,
    repeatMiles: parseNumber(repeatMiles) || undefined,
    leadDays: parseNumber(leadDays) ?? 30,
    leadMiles: 500,
    notes: notes.trim() || undefined,
  });

  const save = async () => {
    if (errors.length || saving) return;
    setSaving(true);
    try {
      if (r) await updateReminder(r.id, input());
      else await createReminder(input());
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  const markDone = async () => {
    if (!r || saving) return;
    setSaving(true);
    try {
      // Save any edits first, then complete it.
      await updateReminder(r.id, input());
      const latest = { ...r, ...input() };
      const miles = parseNumber(doneMiles) ?? undefined;
      await completeReminder(
        latest,
        { date: doneDate, odometerMiles: miles },
        logRecord
          ? { title: latest.title.replace(/ due$/i, ''), costPence: poundsToPence(doneCost) ?? undefined, provider: doneProvider.trim() || undefined }
          : undefined,
      );
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  const preview = r ? nextDue({ ...r, ...input() }, doneDate, parseNumber(doneMiles)) : null;

  return (
    <Sheet title={r ? 'Reminder' : 'Add Reminder'} open={props.open} onClose={props.onClose} actionLabel="Save" onAction={save} actionDisabled={errors.length > 0 || saving}>
      <SectionLabel>Due</SectionLabel>
      <List>
        {props.vehicles.length > 1 && (
          <SelectField label="Vehicle" value={vehicle.id} onChange={setVehicleId} options={props.vehicles.map((v) => ({ value: v.id, label: vehicleName(v) }))} />
        )}
        <SelectField label="Type" value={category} onChange={changeCategory} options={CATEGORY_OPTIONS} />
        <TextField label="Title" value={title} onChange={setTitle} placeholder={CATEGORIES[category].reminderTitle} />
        <TextField label="Due date" type="date" value={dueDate} onChange={setDueDate} />
        <TextField label="Due mileage" inputMode="numeric" value={dueMiles} onChange={setDueMiles} placeholder="Optional" suffix="mi" />
      </List>
      <SectionFooter>
        {currentMiles != null ? `Current mileage: about ${formatNumber(currentMiles)} mi. ` : ''}With both a date and a mileage, whichever comes first counts.
      </SectionFooter>

      <SectionLabel>Repeat and notice</SectionLabel>
      <List>
        <TextField label="Every" inputMode="numeric" value={repeatMonths} onChange={setRepeatMonths} placeholder="No repeat" suffix="months" />
        <TextField label="Or every" inputMode="numeric" value={repeatMiles} onChange={setRepeatMiles} placeholder="No repeat" suffix="miles" />
        <TextField label="Show it" inputMode="numeric" value={leadDays} onChange={setLeadDays} suffix="days before" />
        <TextAreaField label="Notes" value={notes} onChange={setNotes} placeholder="Optional" />
      </List>

      {errors.length > 0 && (
        <ul class="form-messages">
          {errors.map((e) => (
            <li key={e} class="muted">
              {e}
            </li>
          ))}
        </ul>
      )}

      {r && !completing && (
        <div class="sheet-actions">
          <Button block onClick={() => setCompleting(true)}>
            Mark as done
          </Button>
          {r.dueDate && (
            <Button variant="secondary" block onClick={() => addToCalendar({ ...r, ...input(), id: r.id }, vehicle)}>
              Add to Calendar
            </Button>
          )}
          <ConfirmButton
            label="Delete reminder"
            onConfirm={async () => {
              await deleteReminder(r.id);
              props.onClose();
            }}
          />
        </div>
      )}

      {r && completing && (
        <>
          <SectionLabel>Mark as done</SectionLabel>
          <List>
            <TextField label="Done on" type="date" value={doneDate} onChange={setDoneDate} />
            <TextField label="Odometer" inputMode="numeric" value={doneMiles} onChange={setDoneMiles} placeholder="Optional" suffix="mi" />
            <SwitchField label="Add to history" hint="Saves a maintenance record with the cost" checked={logRecord} onChange={setLogRecord} />
            {logRecord && <TextField label="Cost" inputMode="decimal" value={doneCost} onChange={setDoneCost} placeholder="Optional" suffix="£" />}
            {logRecord && <TextField label="Paid to" value={doneProvider} onChange={setDoneProvider} placeholder="Optional" />}
          </List>
          <SectionFooter>
            {preview
              ? `The next one will be due ${[preview.dueDate && formatDate(preview.dueDate), preview.dueOdometerMiles != null && `at ${formatNumber(preview.dueOdometerMiles)} mi`].filter(Boolean).join(' or ')}.`
              : "This reminder doesn't repeat, so it will simply be closed."}
          </SectionFooter>
          <div class="sheet-actions">
            <Button block onClick={markDone} disabled={saving}>
              Confirm done
            </Button>
            <Button variant="plain" block onClick={() => setCompleting(false)}>
              Back
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
