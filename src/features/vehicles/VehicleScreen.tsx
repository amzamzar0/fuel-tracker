import { useMemo, useState } from 'preact/hooks';
import { Screen, SectionLabel, SectionFooter } from '../../ui/Screen';
import { Card, Stat } from '../../ui/Card';
import { List, Row } from '../../ui/List';
import { EmptyState } from '../../ui/EmptyState';
import { Button, IconButton } from '../../ui/Button';
import { IconBell, IconCar, IconPlus, IconWrench } from '../../app/icons';
import { useActiveVehicle, useAllReminders, useFuelData, useMaintenance, useVehicles } from '../../data/hooks';
import { CATEGORIES } from '../../domain/categories';
import { latestMileage } from '../../domain/reminders';
import type { MaintenanceRecord, Reminder, Vehicle } from '../../domain/types';
import { formatDate, formatNumber, formatPounds } from '../../domain/units';
import { VehicleSheet } from './VehicleSheet';
import { ReminderSheet } from './ReminderSheet';
import { MaintenanceSheet } from './MaintenanceSheet';
import { ReminderRow } from './ReminderRow';
import { VehicleAvatar } from './VehicleAvatar';
import { VehicleSwitcher } from './VehicleSwitcher';
import { vehicleName } from '../../domain/vehicles';

export { vehicleName };

export function VehicleScreen() {
  const vehicles = useVehicles();
  const active = useActiveVehicle();
  const { entries, summary } = useFuelData(active);
  const records = useMaintenance(active?.id);
  // Reminders are universal: every vehicle's, whichever vehicle is selected.
  const { items: sorted } = useAllReminders();
  // For each sheet: undefined = closed, null = adding, a record = editing it.
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null | undefined>(undefined);
  const [editingReminder, setEditingReminder] = useState<Reminder | null | undefined>(undefined);
  const [editingRecord, setEditingRecord] = useState<MaintenanceRecord | null | undefined>(undefined);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const currentMiles = latestMileage(active, entries, records);
  const milesByVehicle = useMemo(
    () => new Map<string, number | null>(sorted.map((i) => [i.vehicle.id, i.currentMiles])).set(active?.id ?? '', currentMiles),
    [sorted, active?.id, currentMiles],
  );

  const maintenancePence = records.reduce((a, r) => a + (r.costPence ?? 0), 0);
  const runningPence = summary.totalSpendPence + maintenancePence;
  const perMile = summary.totalMiles ? runningPence / summary.totalMiles : null;
  const history = showAllHistory ? records : records.slice(0, 10);

  return (
    <Screen
      title="Vehicle"
      below={<VehicleSwitcher />}
      action={
        vehicles.length > 0 && (
          <IconButton label="Add vehicle" onClick={() => setEditingVehicle(null)}>
            <IconPlus />
          </IconButton>
        )
      }
    >
      {vehicles.length === 0 || !active ? (
        <Card>
          <EmptyState
            icon={<IconCar />}
            title="No vehicle yet"
            message="Add make, model and fuel type to start logging fill-ups. You can track more than one car."
            action={<Button onClick={() => setEditingVehicle(null)}>Add vehicle</Button>}
          />
        </Card>
      ) : (
        <>
          <SectionLabel>Your vehicles</SectionLabel>
          <List>
            {vehicles.map((v) => (
              <Row
                key={v.id}
                icon={<VehicleAvatar vehicle={v} size={30} />}
                iconColor="transparent"
                title={
                  <>
                    {vehicleName(v)} {v.id === active.id && vehicles.length > 1 && <span class="badge">Current</span>}
                  </>
                }
                subtitle={[v.year, v.registration, v.engineSizeCc && `${v.engineSizeCc}cc`, v.fuelType].filter(Boolean).join(' · ')}
                detail={v.id === active.id && currentMiles != null ? `${formatNumber(currentMiles)} mi` : undefined}
                onClick={() => setEditingVehicle(v)}
              />
            ))}
          </List>
          <SectionFooter>
            {vehicles.length > 1 ? 'Tap a vehicle to edit it. Switch vehicles with the button under the title.' : 'Add another vehicle with the + button.'}
          </SectionFooter>

          <div class="section-head">
            <SectionLabel>Reminders</SectionLabel>
            <Button variant="plain" onClick={() => setEditingReminder(null)}>
              Add
            </Button>
          </div>
          {sorted.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconBell />}
                title="No reminders"
                message="Add your MOT, insurance, road tax and service dates. They appear on the Dashboard as they get close. Reminders for all your vehicles show here together."
                action={<Button onClick={() => setEditingReminder(null)}>Add reminder</Button>}
              />
            </Card>
          ) : (
            <List>
              {sorted.map(({ reminder, status, vehicle }) => (
                <ReminderRow
                  key={reminder.id}
                  reminder={reminder}
                  status={status}
                  vehicle={vehicles.length > 1 ? vehicle : undefined}
                  onClick={() => setEditingReminder(reminder)}
                />
              ))}
            </List>
          )}

          <SectionLabel>Running costs</SectionLabel>
          <div class="stat-grid">
            <Stat label="Total spent" value={runningPence ? formatPounds(runningPence) : null} note="Fuel and maintenance" />
            <Stat
              label="Cost per mile"
              value={perMile != null ? formatNumber(perMile, 1) : null}
              unit="p"
              note={perMile != null ? 'Including maintenance' : 'Needs two odometer readings'}
            />
          </div>
          <Card>
            <ul class="cost-lines">
              <li>
                Fuel <strong>{formatPounds(summary.totalSpendPence)}</strong>
              </li>
              <li>
                Maintenance and other costs <strong>{formatPounds(maintenancePence)}</strong>
              </li>
              <li>
                Miles tracked <strong>{summary.totalMiles != null ? `${formatNumber(summary.totalMiles)} mi` : '–'}</strong>
              </li>
            </ul>
          </Card>

          <div class="section-head">
            <SectionLabel>History</SectionLabel>
            <Button variant="plain" onClick={() => setEditingRecord(null)}>
              Add
            </Button>
          </div>
          {records.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconWrench />}
                title="No records yet"
                message="Log services, repairs, tyres, parts, parking and other costs to keep a full history."
                action={<Button onClick={() => setEditingRecord(null)}>Add record</Button>}
              />
            </Card>
          ) : (
            <>
              <List>
                {history.map((r) => (
                  <Row
                    key={r.id}
                    icon={<IconWrench />}
                    iconColor={CATEGORIES[r.category].colour}
                    title={r.title}
                    subtitle={[formatDate(r.date), CATEGORIES[r.category].label, r.odometerMiles != null && `${formatNumber(r.odometerMiles)} mi`, r.provider]
                      .filter(Boolean)
                      .join(' · ')}
                    detail={r.costPence != null ? <span class="amount">{formatPounds(r.costPence)}</span> : undefined}
                    onClick={() => setEditingRecord(r)}
                  />
                ))}
              </List>
              {records.length > 10 && (
                <button type="button" class="link-btn" onClick={() => setShowAllHistory(!showAllHistory)}>
                  {showAllHistory ? 'Show fewer' : `Show all ${records.length} records`}
                </button>
              )}
            </>
          )}

          <ReminderSheet
            open={editingReminder !== undefined}
            reminder={editingReminder ?? undefined}
            vehicles={vehicles}
            vehicleId={editingReminder?.vehicleId ?? active.id}
            milesByVehicle={milesByVehicle}
            onClose={() => setEditingReminder(undefined)}
          />
          <MaintenanceSheet open={editingRecord !== undefined} record={editingRecord ?? undefined} vehicle={active} onClose={() => setEditingRecord(undefined)} />
        </>
      )}

      <VehicleSheet
        open={editingVehicle !== undefined}
        vehicle={editingVehicle ?? undefined}
        isActive={editingVehicle?.id === active?.id}
        onClose={() => setEditingVehicle(undefined)}
      />
    </Screen>
  );
}
