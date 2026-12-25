import { useEffect, useRef, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SelectField, TextAreaField, TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { IconCamera } from '../../app/icons';
import { CATEGORIES } from '../../domain/categories';
import { todayIso } from '../../domain/reminders';
import { vehiclePercent } from '../../domain/business';
import { vehicleName } from '../../domain/vehicles';
import type { CostCategory, MaintenanceRecord, Profile, Vehicle } from '../../domain/types';
import { parseNumber, penceToPoundsInput, poundsToPence } from '../../domain/units';
import { createMaintenance, deleteMaintenance, updateMaintenance, type MaintenanceInput } from '../../data/repositories/maintenance';
import { getPhoto, setPhoto } from '../../data/repositories/receipts';
import { resizePhoto } from '../../ui/photo';

// Receipt categories, most common for a self-employed driver first.
const ORDER: CostCategory[] = ['fuel', 'parking', 'tolls', 'parts', 'repair', 'service', 'tyres', 'oil', 'brakes', 'mot', 'insurance', 'tax', 'other'];
const OPTIONS = ORDER.map((value) => ({ value, label: CATEGORIES[value].label }));

/** Add or edit a receipt: photo, date, amount, category, who was paid and the business share. */
export function ReceiptSheet(props: {
  open: boolean;
  onClose: () => void;
  people: Profile[];
  vehicles: Vehicle[];
  profileId: string;
  record?: MaintenanceRecord;
}) {
  const r = props.record;
  const [profileId, setProfileId] = useState(props.profileId);
  const [photo, setPhotoUrl] = useState('');
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [date, setDate] = useState(todayIso());
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<CostCategory>('fuel');
  const [provider, setProvider] = useState('');
  const [title, setTitle] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [percent, setPercent] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const theirVehicles = props.vehicles.filter((v) => (v.profileId ?? 'me') === profileId);

  useEffect(() => {
    if (!props.open) return;
    const pid = r?.profileId ?? props.profileId;
    setProfileId(pid);
    setPhotoUrl('');
    setPhotoChanged(false);
    setPhotoError('');
    setDate(r?.date ?? todayIso());
    setAmount(r?.costPence != null ? penceToPoundsInput(r.costPence) : '');
    setCategory(r?.category ?? 'fuel');
    setProvider(r?.provider ?? '');
    setTitle(r?.title ?? '');
    // A new receipt defaults to the person's only vehicle, if they have exactly one.
    const own = props.vehicles.filter((v) => (v.profileId ?? 'me') === pid);
    setVehicleId(r ? r.vehicleId ?? '' : own.length === 1 ? own[0].id : '');
    setPercent(r?.businessPercent?.toString() ?? '');
    setNotes(r?.notes ?? '');
    if (r) void getPhoto(r.id).then((url) => setPhotoUrl(url ?? ''));
  }, [props.open, r?.id]);

  const vehicle = props.vehicles.find((v) => v.id === vehicleId);
  const defaultPercent = vehicle ? vehiclePercent(vehicle) : 100;
  const pence = poundsToPence(amount);
  const percentN = parseNumber(percent);
  const errors = [
    !date && 'Add the date on the receipt.',
    pence === null && 'Add the amount paid.',
    percent.trim() !== '' && (percentN === null || percentN < 0 || percentN > 100) && 'Business use must be between 0 and 100%.',
  ].filter(Boolean) as string[];

  const choosePhoto = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      setPhotoUrl(await resizePhoto(file));
      setPhotoChanged(true);
    } catch {
      setPhotoError("That photo couldn't be read. Try taking it again.");
    }
  };

  const save = async () => {
    if (errors.length || saving) return;
    setSaving(true);
    const input: MaintenanceInput = {
      profileId,
      vehicleId: vehicleId || undefined,
      category,
      title: title.trim() || provider.trim() || CATEGORIES[category].label,
      date,
      costPence: pence ?? undefined,
      provider: provider.trim() || undefined,
      notes: notes.trim() || undefined,
      businessPercent: percent.trim() === '' ? undefined : percentN ?? undefined,
      odometerMiles: r?.odometerMiles,
    };
    try {
      const id = r ? (await updateMaintenance(r.id, input), r.id) : (await createMaintenance(input)).id;
      if (photoChanged) await setPhoto(id, photo);
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title={r ? 'Receipt' : 'Add Receipt'} open={props.open} onClose={props.onClose} actionLabel="Save" onAction={save} actionDisabled={errors.length > 0 || saving}>
      <SectionLabel>Photo</SectionLabel>
      <div class="list receipt-photo">
        {photo ? (
          <button type="button" class="receipt-thumb" onClick={() => setViewing(true)} aria-label="View photo">
            <img src={photo} alt="Receipt" />
          </button>
        ) : (
          <button type="button" class="receipt-add" onClick={() => fileInput.current?.click()}>
            <IconCamera />
            <span>Add a photo of the receipt</span>
          </button>
        )}
        {photo && (
          <div class="receipt-photo-actions">
            <Button variant="plain" onClick={() => fileInput.current?.click()}>
              Replace
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setPhotoUrl('');
                setPhotoChanged(true);
              }}
            >
              Remove
            </Button>
          </div>
        )}
      </div>
      <input ref={fileInput} type="file" accept="image/*" style={{ display: 'none' }} onChange={choosePhoto} />
      {photoError ? <p class="ai-status error">{photoError}</p> : <SectionFooter>Take a photo or choose one. It's shrunk and kept on this device, and included in backups.</SectionFooter>}

      <SectionLabel>Receipt</SectionLabel>
      <List>
        {props.people.length > 1 && (
          <SelectField label="Person" value={profileId} onChange={setProfileId} options={props.people.map((p) => ({ value: p.id, label: p.name }))} />
        )}
        <TextField label="Date" type="date" value={date} onChange={setDate} />
        <TextField label="Amount (£)" inputMode="decimal" value={amount} onChange={setAmount} placeholder="0.00" />
        <SelectField label="Category" value={category} onChange={setCategory} options={OPTIONS} />
        <TextField label="Paid to" value={provider} onChange={setProvider} placeholder="Shop, garage, car park" />
        <TextField label="Description" value={title} onChange={setTitle} placeholder={CATEGORIES[category].label} />
      </List>

      <SectionLabel>Business use</SectionLabel>
      <List>
        <SelectField
          label="Vehicle"
          value={vehicleId}
          onChange={setVehicleId}
          options={[{ value: '', label: 'None' }, ...theirVehicles.map((v) => ({ value: v.id, label: vehicleName(v) }))]}
        />
        <TextField label="Business" inputMode="decimal" value={percent} onChange={setPercent} placeholder={String(defaultPercent)} suffix="%" />
      </List>
      <SectionFooter>
        Leave blank to use {vehicle ? `${vehicleName(vehicle)}'s business use (${defaultPercent}%)` : '100% (all business)'}. Only the business share counts in
        the tax totals.
      </SectionFooter>

      <SectionLabel>Notes</SectionLabel>
      <List>
        <TextAreaField label="Notes" value={notes} onChange={setNotes} placeholder="Optional" />
      </List>

      {errors.length > 0 && (amount !== '' || r) && (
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
            label="Delete receipt"
            confirmLabel="Tap again to delete"
            onConfirm={async () => {
              await deleteMaintenance(r.id);
              props.onClose();
            }}
          />
        </div>
      )}

      {viewing && photo && (
        <div class="photo-viewer" role="dialog" aria-label="Receipt photo" onClick={() => setViewing(false)}>
          <img src={photo} alt="Receipt" />
          <span class="photo-viewer-hint">Tap to close</span>
        </div>
      )}
    </Sheet>
  );
}
