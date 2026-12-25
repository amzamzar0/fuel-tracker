import { useMemo, useState } from 'preact/hooks';
import { Screen, SectionLabel } from '../../ui/Screen';
import { Card, Stat } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../../ui/Button';
import { IconBell, IconCar, IconFuel, IconReceipt } from '../../app/icons';
import { hrefFor } from '../../app/router';
import { useActiveVehicle, useAllReminders, useBackupStatus, useFuelData, useMaintenance, useReminders, useStations } from '../../data/hooks';
import { VehicleSwitcher } from '../vehicles/VehicleSwitcher';
import { daysSinceBackup } from '../../domain/backup';
import { backUpNow } from '../../data/backupService';
import { lastBackupText } from '../settings/SettingsScreen';
import { List, Row } from '../../ui/List';
import { ReminderRow } from '../vehicles/ReminderRow';
import { formatDate, formatMpg, formatNumber, formatPounds } from '../../domain/units';
import { TankBadge } from '../fuel/TankBadge';
import { VehicleSheet } from '../vehicles/VehicleSheet';
import { InsightsCard } from '../ai/InsightsCard';

export function DashboardScreen() {
  const vehicle = useActiveVehicle();
  const { entries, summary: s } = useFuelData(vehicle);
  const stations = useStations();
  const [addingVehicle, setAddingVehicle] = useState(false);
  const records = useMaintenance(vehicle?.id ?? undefined);
  const backup = useBackupStatus();
  const reminders = useReminders(vehicle?.id ?? undefined);
  // Every vehicle's reminders that are overdue or within their notice period, most urgent first.
  const allReminders = useAllReminders();
  const upcoming = useMemo(
    () => allReminders.items.filter((x) => x.status.state === 'overdue' || x.status.state === 'due-soon'),
    [allReminders],
  );

  if (vehicle === undefined) return <Screen title="Dashboard">{null}</Screen>;

  if (vehicle === null) {
    return (
      <Screen title="Dashboard">
        <Card>
          <EmptyState
            icon={<IconCar />}
            title="Welcome"
            message="Add your vehicle to start tracking fill-ups, MPG and running costs. Everything stays on this device."
            action={<Button onClick={() => setAddingVehicle(true)}>Add vehicle</Button>}
          />
        </Card>
        <VehicleSheet open={addingVehicle} onClose={() => setAddingVehicle(false)} />
      </Screen>
    );
  }

  const latest = s.latestEntry;
  const latestStation = latest?.stationId ? stations.find((x) => x.id === latest.stationId)?.name : undefined;
  const latestTank = s.latestTank;

  return (
    <Screen title="Dashboard" below={<VehicleSwitcher />}>
      {entries.length === 0 && (
        <Card>
          <EmptyState
            icon={<IconFuel />}
            title="Log your first fill-up"
            message="Start with a full tank. MPG appears once you have filled up to full twice."
            action={<Button onClick={() => (location.hash = hrefFor('fuel'))}>Go to Fuel</Button>}
          />
        </Card>
      )}

      {entries.length > 0 && backup.intervalDays > 0 && (daysSinceBackup(backup.lastBackupAt) ?? Infinity) >= backup.intervalDays && (
        <Card title="Back up your data" class="nudge">
          <p class="stat-note" style={{ marginTop: 0 }}>
            {lastBackupText(backup.lastBackupAt)}. Your records only live on this phone, so save a copy to Files or iCloud Drive.
          </p>
          <div style={{ marginTop: '12px' }}>
            <Button variant="secondary" block onClick={() => backUpNow()}>
              Back up now
            </Button>
          </div>
        </Card>
      )}

      <SectionLabel>Fuel economy</SectionLabel>
      <div class="stat-grid">
        <Stat
          featured
          label="Average MPG"
          value={s.averageMpg != null ? formatMpg(s.averageMpg) : null}
          unit="mpg"
          note={
            s.confirmedTankCount > 0
              ? `UK gallons, from ${s.confirmedTankCount} full-to-full tank${s.confirmedTankCount === 1 ? '' : 's'}`
              : 'Appears after your second full fill'
          }
        />
        <Card title="Latest tank" class="stat">
          <div>
            <span class="stat-value">{latestTank?.mpg != null ? formatMpg(latestTank.mpg) : '–'}</span>
            {latestTank?.mpg != null && <span class="stat-unit">mpg</span>}
          </div>
          {latestTank && latestTank.status !== 'confirmed' && (
            <div style={{ marginTop: '4px' }}>
              <TankBadge tank={latestTank} />
            </div>
          )}
          {latestTank?.closing && (
            <p class="stat-note">
              {latestTank.miles != null ? `${formatNumber(latestTank.miles)} mi · ` : ''}
              {formatNumber(latestTank.litres, 2)} L
            </p>
          )}
        </Card>
        <Stat
          label="Cost per mile"
          value={s.costPerMilePence != null ? formatNumber(s.costPerMilePence, 1) : null}
          unit="p"
          note={s.costPerMilePence != null ? 'Fuel only' : undefined}
        />
      </div>

      <SectionLabel>Totals</SectionLabel>
      <div class="stat-grid">
        <Stat label="Miles tracked" value={s.totalMiles != null ? formatNumber(s.totalMiles) : null} unit="mi" />
        <Stat label="Fuel spend" value={entries.length ? formatPounds(s.totalSpendPence) : null} />
        <Stat
          wide
          label="Latest price"
          value={latest ? formatNumber(latest.pricePerLitrePence, 1) : null}
          unit="p/L"
          note={latest ? [latest.fuelType, latestStation, formatDate(latest.dateTime)].filter(Boolean).join(' · ') : undefined}
        />
      </div>

      {entries.length > 0 && (
        <>
          <SectionLabel>For you</SectionLabel>
          <InsightsCard vehicle={vehicle} entries={entries} records={records} reminders={reminders} stations={stations} />
        </>
      )}

      <SectionLabel>Upcoming</SectionLabel>
      {upcoming.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconBell />}
            title={allReminders.items.length ? 'Nothing due soon' : 'No reminders'}
            message={
              allReminders.items.length
                ? `${allReminders.items.length} reminder${allReminders.items.length === 1 ? '' : 's'} set. They appear here as they get close.`
                : 'Add MOT, insurance, tax and service dates on the Vehicle tab.'
            }
          />
        </Card>
      ) : (
        <List>
          {upcoming.slice(0, 5).map(({ reminder, status, vehicle: v }) => (
            <ReminderRow
              key={reminder.id}
              reminder={reminder}
              status={status}
              vehicle={allReminders.vehicleCount > 1 ? v : undefined}
              onClick={() => (location.hash = hrefFor('vehicle'))}
            />
          ))}
        </List>
      )}

      <SectionLabel>Tax</SectionLabel>
      <List>
        <Row
          title="Receipts and tax"
          subtitle="Receipts with photos, business mileage and tax-year totals"
          icon={<IconReceipt />}
          iconColor="#af52de"
          onClick={() => (location.hash = hrefFor('receipts'))}
        />
      </List>
    </Screen>
  );
}
