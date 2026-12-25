import { useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { SectionFooter } from '../../ui/Screen';
import { IconCheck, IconChevronDown, IconPlus } from '../../app/icons';
import { useActiveVehicle, useVehicles } from '../../data/hooks';
import { setActiveVehicleId } from '../../data/repositories/settings';
import { vehicleName } from '../../domain/vehicles';
import { hrefFor } from '../../app/router';
import { VehicleAvatar } from './VehicleAvatar';
import { VehicleSheet } from './VehicleSheet';

/**
 * The vehicle picker shown under each screen's title, like switching accounts in a social app.
 * Fuel, Statistics and costs follow the chosen vehicle; reminders always show every vehicle.
 */
export function VehicleSwitcher() {
  const vehicles = useVehicles();
  const active = useActiveVehicle();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!active) return null;

  const choose = async (id: string) => {
    await setActiveVehicleId(id);
    setOpen(false);
  };

  return (
    <>
      <button type="button" class="vehicle-switch" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Vehicle: ${vehicleName(active)}. Change vehicle`}>
        <VehicleAvatar vehicle={active} size={24} />
        <span class="vehicle-switch-name">{vehicleName(active)}</span>
        <IconChevronDown class="vehicle-switch-chevron" />
      </button>

      <Sheet title="Vehicles" open={open} onClose={() => setOpen(false)} actionLabel="Done" onAction={() => setOpen(false)}>
        <div class="list">
          {vehicles.map((v) => (
            <button key={v.id} type="button" class="row tappable switch-row" onClick={() => choose(v.id)}>
              <VehicleAvatar vehicle={v} size={40} />
              <span class="row-main">
                <span class="row-title">{vehicleName(v)}</span>
                <span class="row-sub">{[v.year, v.registration, v.fuelType].filter(Boolean).join(' · ')}</span>
              </span>
              {v.id === active.id && <IconCheck class="switch-check" />}
            </button>
          ))}
          <button
            type="button"
            class="row tappable switch-row"
            onClick={() => {
              setOpen(false);
              setAdding(true);
            }}
          >
            <span class="vehicle-avatar add" style={{ width: '40px', height: '40px' }}>
              <IconPlus />
            </span>
            <span class="row-main">
              <span class="row-title" style={{ color: 'var(--accent)' }}>Add vehicle</span>
            </span>
          </button>
        </div>
        <SectionFooter>
          Fuel, statistics and costs show the chosen vehicle. Reminders always list every vehicle.{' '}
          <a
            href={hrefFor('vehicle')}
            onClick={() => setOpen(false)}
          >
            Manage vehicles
          </a>
        </SectionFooter>
      </Sheet>
      <VehicleSheet open={adding} onClose={() => setAdding(false)} makeActive />
    </>
  );
}
