import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SegmentedField, SelectField, TextAreaField, TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { ConfirmButton } from '../../ui/ConfirmButton';
import type { DistanceMode, Vehicle } from '../../domain/types';
import { parseNumber } from '../../domain/units';
import { createVehicle, deleteVehicle, updateVehicle, type VehicleInput } from '../../data/repositories/vehicles';
import { setActiveVehicleId } from '../../data/repositories/settings';
import { FUEL_TYPES } from '../fuel/fuelTypes';
import { nextFreeColour, vehicleColour, VEHICLE_COLOURS } from '../../domain/vehicles';
import { useProfiles, useVehicles } from '../../data/hooks';
import { IconCheck } from '../../app/icons';

/** Add or edit a vehicle. Pass `vehicle` to edit, leave it out to add. */
export function VehicleSheet(props: { open: boolean; onClose: () => void; vehicle?: Vehicle; isActive?: boolean; makeActive?: boolean }) {
  const v = props.vehicle;
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [registration, setRegistration] = useState('');
  const [engine, setEngine] = useState('');
  const [fuelType, setFuelType] = useState('E10');
  const [capacity, setCapacity] = useState('');
  const [mode, setMode] = useState<DistanceMode>('odometer');
  const [mileage, setMileage] = useState('');
  const [notes, setNotes] = useState('');
  const [colour, setColour] = useState('');
  const [owner, setOwner] = useState('me');
  const [business, setBusiness] = useState('');
  const people = useProfiles();
  const vehicles = useVehicles();
  const [saving, setSaving] = useState(false);

  // Fill the form each time the sheet opens.
  useEffect(() => {
    if (!props.open) return;
    setMake(v?.make ?? '');
    setModel(v?.model ?? '');
    setYear(v?.year?.toString() ?? '');
    setRegistration(v?.registration ?? '');
    setEngine(v?.engineSizeCc?.toString() ?? '');
    setFuelType(v?.fuelType ?? 'E10');
    setCapacity(v?.tankCapacityLitres?.toString() ?? '');
    setMode(v?.distanceMode ?? 'odometer');
    setMileage(v?.currentMileage?.toString() ?? '');
    setNotes(v?.notes ?? '');
    setColour(v ? vehicleColour(v) : nextFreeColour(vehicles));
    setOwner(v?.profileId ?? 'me');
    setBusiness(v?.businessPercent?.toString() ?? '');
  }, [props.open, v?.id]);

  const businessN = parseNumber(business);
  const businessOk = business.trim() === '' || (businessN !== null && businessN >= 0 && businessN <= 100);
  const valid = make.trim() !== '' && model.trim() !== '' && businessOk;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    const mileageNumber = parseNumber(mileage) ?? undefined;
    const input: VehicleInput = {
      make: make.trim(),
      model: model.trim(),
      year: parseNumber(year) ?? undefined,
      registration: registration.trim().toUpperCase() || undefined,
      engineSizeCc: parseNumber(engine) ?? undefined,
      fuelType,
      tankCapacityLitres: parseNumber(capacity) ?? undefined,
      distanceMode: mode,
      currentMileage: mileageNumber,
      currentMileageDate: mileageNumber !== v?.currentMileage ? new Date().toISOString().slice(0, 10) : v?.currentMileageDate,
      notes: notes.trim() || undefined,
      archived: v?.archived,
      colour: colour || undefined,
      profileId: owner,
      businessPercent: business.trim() === '' ? undefined : businessN ?? undefined,
    };
    try {
      if (v) await updateVehicle(v.id, input);
      else await createVehicle(input, props.makeActive);
      props.onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={v ? 'Edit Vehicle' : 'Add Vehicle'}
      open={props.open}
      onClose={props.onClose}
      actionLabel="Save"
      onAction={save}
      actionDisabled={!valid || saving}
    >
      <SectionLabel>Vehicle</SectionLabel>
      <List>
        <TextField label="Make" value={make} onChange={setMake} placeholder="e.g. Ford" />
        <TextField label="Model" value={model} onChange={setModel} placeholder="e.g. Fiesta" />
        <TextField label="Year" inputMode="numeric" value={year} onChange={setYear} placeholder="Optional" />
        <TextField label="Registration" value={registration} onChange={setRegistration} placeholder="Optional" />
        <TextField label="Engine" inputMode="numeric" value={engine} onChange={setEngine} placeholder="Optional" suffix="cc" />
        <SelectField label="Fuel" value={fuelType} onChange={setFuelType} options={FUEL_TYPES} />
        <TextField label="Tank size" inputMode="decimal" value={capacity} onChange={setCapacity} placeholder="Optional" suffix="L" />
      </List>
      <SectionFooter>Tank size lets the app spot a "full" fill that's bigger than your tank.</SectionFooter>

      {(people.length > 1 || owner !== 'me' || business !== '') && (
        <>
          <SectionLabel>Owner and business use</SectionLabel>
          <List>
            {people.length > 1 && (
              <SelectField label="Belongs to" value={owner} onChange={setOwner} options={people.map((p) => ({ value: p.id, label: p.name }))} />
            )}
            <TextField label="Business use" inputMode="decimal" value={business} onChange={setBusiness} placeholder="100" suffix="%" />
          </List>
          <SectionFooter>
            {businessOk
              ? 'For self-employed tax: the share of miles that are for work. Its fuel and running costs count at this percentage on the Receipts screen.'
              : 'Business use must be between 0 and 100%.'}
          </SectionFooter>
        </>
      )}

      <SectionLabel>Colour</SectionLabel>
      <div class="list colour-picker" role="radiogroup" aria-label="Colour">
        {VEHICLE_COLOURS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={colour === c}
            aria-label={c}
            class={colour === c ? 'swatch selected' : 'swatch'}
            style={{ background: c }}
            onClick={() => setColour(c)}
          >
            {colour === c && <IconCheck />}
          </button>
        ))}
      </div>
      <SectionFooter>Shown on the vehicle switcher and in comparisons.</SectionFooter>

      <SectionLabel>Mileage</SectionLabel>
      <List>
        <SegmentedField
          label="Record"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'odometer', label: 'Odometer' },
            { value: 'trip', label: 'Trip' },
          ]}
        />
        <TextField label="Odometer now" inputMode="numeric" value={mileage} onChange={setMileage} placeholder="Optional" suffix="mi" />
      </List>
      <SectionFooter>
        Odometer (the car's total mileage) is recommended. Choose Trip if you reset the trip counter at every fill-up. You can switch for any
        single fill-up.
      </SectionFooter>

      <SectionLabel>Notes</SectionLabel>
      <List>
        <TextAreaField label="Notes" value={notes} onChange={setNotes} placeholder="Optional" />
      </List>

      {v && (
        <div class="sheet-actions">
          {!props.isActive && (
            <Button
              variant="secondary"
              block
              onClick={async () => {
                await setActiveVehicleId(v.id);
                props.onClose();
              }}
            >
              Make this the current vehicle
            </Button>
          )}
          <ConfirmButton
            label="Delete vehicle"
            confirmLabel="Tap again to delete it and its fill-ups"
            onConfirm={async () => {
              await deleteVehicle(v.id);
              props.onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
