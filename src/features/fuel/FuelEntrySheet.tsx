/*
  Add or edit one fuel purchase.

  Auto-total: type litres and price per litre and the total fills itself in.
  If you type the total yourself (e.g. from the receipt), your figure is kept.
  If you only know litres and total, the price per litre is worked out when you save.
*/
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SegmentedField, SelectField, SwitchField, TextAreaField, TextField } from '../../ui/Field';
import { ConfirmButton } from '../../ui/ConfirmButton';
import type { DistanceMode, DrivingCondition, FuelEntry, Station, Vehicle } from '../../domain/types';
import { looksLikeFullFill, sortEntries } from '../../domain/mpg';
import { formatNumber, parseNumber, penceToPoundsInput, poundsToPence, pricePerLitreFrom, totalPenceFrom } from '../../domain/units';
import { createFuelEntry, deleteFuelEntry, updateFuelEntry, type FuelEntryInput } from '../../data/repositories/fuel';
import { findOrCreateStation } from '../../data/repositories/stations';
import { FUEL_TYPES } from './fuelTypes';

type FillKind = 'full' | 'partial';

function nowForInput(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function FuelEntrySheet(props: {
  open: boolean;
  onClose: () => void;
  vehicle: Vehicle;
  /** All of this vehicle's entries, used to check the odometer against neighbouring fill-ups. */
  entries: FuelEntry[];
  stations: Station[];
  /** Pass an entry to edit it; leave out to add a new one. */
  entry?: FuelEntry;
}) {
  const { vehicle, entry } = props;
  const [dateTime, setDateTime] = useState(nowForInput);
  const [station, setStation] = useState('');
  const [fuelType, setFuelType] = useState(vehicle.fuelType);
  const [litres, setLitres] = useState('');
  const [price, setPrice] = useState('');
  const [total, setTotal] = useState('');
  const [totalTyped, setTotalTyped] = useState(false);
  const [mode, setMode] = useState<DistanceMode>(vehicle.distanceMode);
  const [distance, setDistance] = useState('');
  // No default on purpose: logging a partial fill as full is the main cause of wrong MPG.
  const [fill, setFill] = useState<FillKind | null>(null);
  const [reserve, setReserve] = useState(false);
  const [missed, setMissed] = useState(false);
  const [condition, setCondition] = useState<DrivingCondition | ''>('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Load the form each time the sheet opens.
  useEffect(() => {
    if (!props.open) return;
    const stationName = entry?.stationId ? props.stations.find((s) => s.id === entry.stationId)?.name ?? '' : '';
    setDateTime(entry?.dateTime ?? nowForInput());
    setStation(stationName);
    setFuelType(entry?.fuelType ?? vehicle.fuelType);
    setLitres(entry ? String(entry.litres) : '');
    setPrice(entry ? String(entry.pricePerLitrePence) : '');
    setTotal(entry ? penceToPoundsInput(entry.totalPence) : '');
    setTotalTyped(!!entry);
    const entryMode: DistanceMode | undefined = entry ? (entry.odometerMiles != null ? 'odometer' : entry.tripMiles != null ? 'trip' : undefined) : undefined;
    const m = entryMode ?? vehicle.distanceMode;
    setMode(m);
    setDistance(entry ? String((m === 'odometer' ? entry.odometerMiles : entry.tripMiles) ?? '') : '');
    setFill(entry ? (entry.isFull ? 'full' : 'partial') : null);
    setReserve(entry?.onReserve ?? false);
    setMissed(entry?.missedPrevious ?? false);
    setCondition(entry?.drivingCondition ?? '');
    setNotes(entry?.notes ?? '');
    setSaveError('');
  }, [props.open, entry?.id]);

  // Auto-total: recalculate unless the person typed their own total.
  const updateAutoTotal = (l: string, p: string) => {
    if (totalTyped) return;
    const ln = parseNumber(l);
    const pn = parseNumber(p);
    setTotal(ln && pn ? penceToPoundsInput(totalPenceFrom(ln, pn)) : '');
  };

  const litresN = parseNumber(litres);
  const priceN = parseNumber(price);
  const totalP = poundsToPence(total);
  const distanceN = parseNumber(distance);

  const { errors, warnings } = useMemo(() => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!dateTime) errors.push('Add the date and time.');
    if (!litresN || litresN <= 0) errors.push('Enter the litres.');
    if (!priceN && !totalP) errors.push('Enter the price per litre or the total.');
    if (!fill) errors.push('Choose Full or Partial.');
    if (distance.trim() === '') {
      errors.push(mode === 'odometer' ? 'Enter the odometer reading.' : 'Enter the trip reading.');
    } else if (distanceN === null) {
      errors.push('The mileage must be a number.');
    }

    if (litresN && priceN && totalP && Math.abs(totalPenceFrom(litresN, priceN) - totalP) > 5) {
      warnings.push(`Litres × price comes to £${penceToPoundsInput(totalPenceFrom(litresN, priceN))}, which doesn't match the total.`);
    }
    if (fill === 'partial' && litresN && looksLikeFullFill(litresN, vehicle.tankCapacityLitres)) {
      warnings.push('That is close to a full tank. Did you fill to the top? If so, choose Full.');
    }
    if (fill === 'full' && litresN && vehicle.tankCapacityLitres && litresN > vehicle.tankCapacityLitres * 1.05) {
      warnings.push(`That is more than your ${vehicle.tankCapacityLitres} L tank holds. Check the litres.`);
    }
    if (mode === 'odometer' && distanceN != null && dateTime) {
      // Compare with the fill-ups just before and after this one.
      const others = sortEntries(props.entries.filter((e) => e.id !== entry?.id && e.odometerMiles != null));
      const before = others.filter((e) => e.dateTime <= dateTime).at(-1);
      const after = others.find((e) => e.dateTime > dateTime);
      if (before && distanceN <= before.odometerMiles!) {
        warnings.push(`Your previous fill-up was at ${formatNumber(before.odometerMiles!)} mi. This reading should be higher.`);
      }
      if (after && distanceN >= after.odometerMiles!) {
        warnings.push(`A later fill-up was at ${formatNumber(after.odometerMiles!)} mi. This reading should be lower.`);
      }
    }
    return { errors, warnings };
  }, [dateTime, litresN, priceN, totalP, fill, mode, distance, distanceN, props.entries, entry?.id, vehicle.tankCapacityLitres]);

  const save = async () => {
    if (errors.length || saving || !litresN) return;
    setSaving(true);
    setSaveError('');
    try {
      const stationRecord = await findOrCreateStation(station);
      const totalPence = totalP ?? totalPenceFrom(litresN, priceN!);
      const input: FuelEntryInput = {
        vehicleId: vehicle.id,
        dateTime,
        stationId: stationRecord?.id,
        fuelType,
        litres: litresN,
        pricePerLitrePence: priceN ?? pricePerLitreFrom(totalPence, litresN),
        totalPence,
        odometerMiles: mode === 'odometer' ? distanceN! : undefined,
        tripMiles: mode === 'trip' ? distanceN! : undefined,
        isFull: fill === 'full',
        onReserve: reserve,
        missedPrevious: missed,
        drivingCondition: condition || undefined,
        notes: notes.trim() || undefined,
      };
      if (entry) await updateFuelEntry(entry.id, input);
      else await createFuelEntry(input);
      props.onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={entry ? 'Edit Fill-up' : 'Add Fill-up'}
      open={props.open}
      onClose={props.onClose}
      actionLabel="Save"
      onAction={save}
      actionDisabled={errors.length > 0 || saving}
    >
      <datalist id="station-names">
        {props.stations.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>

      <SectionLabel>Purchase</SectionLabel>
      <List>
        <TextField label="Date" type="datetime-local" value={dateTime} onChange={setDateTime} />
        <TextField label="Station" value={station} onChange={setStation} placeholder="e.g. Texaco" list="station-names" />
        <SelectField label="Fuel" value={fuelType} onChange={setFuelType} options={FUEL_TYPES} />
        <TextField
          label="Litres"
          inputMode="decimal"
          value={litres}
          onChange={(x) => {
            setLitres(x);
            updateAutoTotal(x, price);
          }}
          placeholder="0.00"
          suffix="L"
        />
        <TextField
          label="Price"
          inputMode="decimal"
          value={price}
          onChange={(x) => {
            setPrice(x);
            updateAutoTotal(litres, x);
          }}
          placeholder="0.0"
          suffix="p/L"
        />
        <TextField
          label="Total"
          inputMode="decimal"
          value={total}
          onChange={(x) => {
            setTotal(x);
            setTotalTyped(x.trim() !== '');
          }}
          placeholder="0.00"
          suffix="£"
        />
      </List>
      <SectionFooter>{totalTyped ? 'Using the total you entered.' : 'The total is worked out from litres × price.'}</SectionFooter>

      <SectionLabel>Tank</SectionLabel>
      <List>
        <SegmentedField
          label="Filled to"
          value={fill}
          onChange={setFill}
          options={[
            { value: 'full', label: 'Full' },
            { value: 'partial', label: 'Partial' },
          ]}
        />
        <TextField
          label={mode === 'odometer' ? 'Odometer' : 'Trip'}
          inputMode="decimal"
          value={distance}
          onChange={setDistance}
          placeholder={mode === 'odometer' ? 'Total miles' : 'Miles since last fill'}
          suffix="mi"
        />
        <SwitchField label="Fuel light was on" checked={reserve} onChange={setReserve} />
        <SwitchField
          label="Missed a fill-up"
          hint="I forgot to log a fill-up before this one"
          checked={missed}
          onChange={setMissed}
        />
      </List>
      <button type="button" class="link-btn" onClick={() => setMode(mode === 'odometer' ? 'trip' : 'odometer')}>
        {mode === 'odometer' ? 'Use the trip counter instead' : 'Use the odometer instead'}
      </button>
      <SectionFooter>Choose Full only if you filled until the pump clicked off. MPG is measured between full fills.</SectionFooter>

      <SectionLabel>Optional</SectionLabel>
      <List>
        <SelectField
          label="Driving"
          value={condition}
          onChange={setCondition}
          options={[
            { value: '', label: 'Not set' },
            { value: 'motorway', label: 'Motorway' },
            { value: 'a-road', label: 'A-road' },
            { value: 'town', label: 'Town / city' },
            { value: 'mixed', label: 'Mixed' },
          ]}
        />
        <TextAreaField label="Notes" value={notes} onChange={setNotes} placeholder="Anything worth remembering" />
      </List>
      <SectionFooter>Driving describes the miles since your previous fill-up.</SectionFooter>

      {(errors.length > 0 || warnings.length > 0 || saveError) && (
        <ul class="form-messages" aria-live="polite">
          {saveError && <li class="error">{saveError}</li>}
          {warnings.map((w) => (
            <li key={w} class="warn">
              {w}
            </li>
          ))}
          {errors.map((e) => (
            <li key={e} class="muted">
              {e}
            </li>
          ))}
        </ul>
      )}

      {entry && (
        <div class="sheet-actions">
          <ConfirmButton
            label="Delete fill-up"
            confirmLabel="Tap again to delete. MPG will recalculate"
            onConfirm={async () => {
              await deleteFuelEntry(entry.id);
              props.onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
