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
import { resizePhoto, shrinkForAI } from '../../ui/photo';
import { parseReceiptText, type ReceiptGuess } from '../../domain/receiptText';
import { useAISettings } from '../ai/useAI';
import { readReceiptWithAI } from '../../ai/service';
import { AIError } from '../../ai/types';

type Guessable = 'date' | 'amount' | 'category' | 'provider' | 'title';
const PROVIDER_NAMES = { anthropic: 'Claude', openai: 'OpenAI' } as const;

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
  // Reading the photo: 'ask' shows the phone-or-AI choice (only when AI is set up).
  const ai = useAISettings();
  const [reader, setReader] = useState<'idle' | 'ask' | 'reading'>('idle');
  const [readStatus, setReadStatus] = useState('');
  const [readProgress, setReadProgress] = useState<number | undefined>();
  const [readError, setReadError] = useState('');
  const [guessed, setGuessed] = useState<Set<Guessable>>(new Set());
  const touched = useRef<Set<Guessable>>(new Set());
  const readId = useRef(0);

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
    setReader('idle');
    setReadError('');
    setReadStatus('');
    setGuessed(new Set());
    // When editing a saved receipt, reading its photo only fills fields that are still empty.
    touched.current = new Set<Guessable>(
      r ? (['date', 'category', 'title', r.costPence != null && 'amount', r.provider && 'provider'].filter(Boolean) as Guessable[]) : [],
    );
    readId.current++;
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
      const url = await resizePhoto(file);
      setPhotoUrl(url);
      setPhotoChanged(true);
      startReading(url);
    } catch {
      setPhotoError("That photo couldn't be read. Try taking it again.");
    }
  };

  /** A person's own typing always wins: a field you've changed is never overwritten by a guess. */
  const edit = <T,>(field: Guessable, set: (v: T) => void) => (v: T) => {
    touched.current.add(field);
    setGuessed((g) => {
      const n = new Set(g);
      n.delete(field);
      return n;
    });
    set(v);
  };

  const applyGuess = (g: ReceiptGuess) => {
    const filled = new Set<Guessable>();
    const fill = (field: Guessable, value: string | undefined, set: (v: string) => void) => {
      if (!value || touched.current.has(field)) return;
      set(value);
      filled.add(field);
    };
    fill('date', g.date, setDate);
    fill('amount', g.totalPence != null ? penceToPoundsInput(g.totalPence) : undefined, setAmount);
    fill('category', g.category, (v) => setCategory(v as CostCategory));
    fill('provider', g.merchant, setProvider);
    fill('title', g.description, setTitle);
    setGuessed(filled);
    return filled.size;
  };

  const startReading = (url: string) => {
    setReadError('');
    if (ai.enabled) setReader('ask');
    else void readOnPhone(url);
  };

  const readOnPhone = async (url = photo) => {
    const id = ++readId.current;
    setReader('reading');
    setReadStatus('Getting the receipt reader ready…');
    setReadProgress(undefined);
    try {
      const { readTextOnPhone } = await import('../../scan/ocr');
      const text = await readTextOnPhone(url, (status, fraction) => {
        if (id !== readId.current) return;
        setReadStatus(status);
        setReadProgress(fraction);
      });
      if (id !== readId.current) return;
      finish(parseReceiptText(text, todayIso()));
    } catch {
      if (id !== readId.current) return;
      setReader('idle');
      setReadError(
        navigator.onLine === false
          ? 'The receipt reader downloads once (about 7 MB) the first time. Connect to the internet and try again.'
          : "The receipt couldn't be read. You can type the details instead.",
      );
    }
  };

  const readWithAI = async () => {
    const id = ++readId.current;
    setReader('reading');
    setReadStatus(`Sending the photo to ${PROVIDER_NAMES[ai.provider]}…`);
    setReadProgress(undefined);
    try {
      const guess = await readReceiptWithAI(await shrinkForAI(photo));
      if (id !== readId.current) return;
      finish(guess);
    } catch (err) {
      if (id !== readId.current) return;
      setReader('idle');
      setReadError(err instanceof AIError ? err.message : "The AI couldn't read that photo. Try reading it on the phone.");
    }
  };

  const finish = (guess: ReceiptGuess) => {
    const n = applyGuess(guess);
    setReader('idle');
    setReadStatus(n ? 'Filled in from the photo. Check the highlighted details before saving.' : "Couldn't find any details on this photo. You can type them instead.");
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
            {reader === 'idle' && (
              <Button variant="plain" onClick={() => startReading(photo)}>
                Read details
              </Button>
            )}
            <Button
              variant="danger"
              onClick={() => {
                setPhotoUrl('');
                setPhotoChanged(true);
                readId.current++;
                setReader('idle');
              }}
            >
              Remove
            </Button>
          </div>
        )}
      </div>
      <input ref={fileInput} type="file" accept="image/*" style={{ display: 'none' }} onChange={choosePhoto} />
      {reader === 'ask' && (
        <div class="read-panel" role="group" aria-label="Read the receipt">
          <span class="read-title">Fill in the details from this photo?</span>
          <Button onClick={() => void readOnPhone()}>Read on this phone</Button>
          <p>Free and private. The photo stays on your phone.</p>
          <Button variant="secondary" onClick={() => void readWithAI()}>
            Read with AI ({PROVIDER_NAMES[ai.provider]})
          </Button>
          <p>Usually more accurate. Sends this photo, and nothing else, to {PROVIDER_NAMES[ai.provider]}.</p>
          <Button variant="plain" onClick={() => setReader('idle')}>
            Not now
          </Button>
        </div>
      )}
      {reader === 'reading' && (
        <div class="read-panel" aria-live="polite">
          <p>{readStatus}</p>
          <div class="read-progress">
            <span style={{ width: `${Math.round((readProgress ?? 0.05) * 100)}%` }} />
          </div>
        </div>
      )}
      {photoError || readError ? (
        <p class="ai-status error">{photoError || readError}</p>
      ) : reader === 'idle' && readStatus ? (
        <p class={guessed.size ? 'ai-status good' : 'ai-status'}>{readStatus}</p>
      ) : (
        reader === 'idle' && <SectionFooter>Take a photo or choose one. The app can fill in the details from it. Photos are kept on this device and included in backups.</SectionFooter>
      )}

      <SectionLabel>Receipt</SectionLabel>
      <List>
        {props.people.length > 1 && (
          <SelectField label="Person" value={profileId} onChange={setProfileId} options={props.people.map((p) => ({ value: p.id, label: p.name }))} />
        )}
        <TextField label="Date" type="date" value={date} onChange={edit('date', setDate)} guessed={guessed.has('date')} />
        <TextField label="Amount (£)" inputMode="decimal" value={amount} onChange={edit('amount', setAmount)} placeholder="0.00" guessed={guessed.has('amount')} />
        <SelectField label="Category" value={category} onChange={edit('category', setCategory)} options={OPTIONS} guessed={guessed.has('category')} />
        <TextField label="Paid to" value={provider} onChange={edit('provider', setProvider)} placeholder="Shop, garage, car park" guessed={guessed.has('provider')} />
        <TextField label="Description" value={title} onChange={edit('title', setTitle)} placeholder={CATEGORIES[category].label} guessed={guessed.has('title')} />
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
