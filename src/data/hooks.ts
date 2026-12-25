/*
  Ready-made live data for the screens. Each hook re-renders its screen when the data changes.
*/
import { useMemo } from 'preact/hooks';
import { latestMileage, reminderStatus, sortReminders, todayIso, type ReminderStatus } from '../domain/reminders';
import { calculateTanks, type Tank } from '../domain/mpg';
import { summarise, type FuelSummary } from '../domain/summary';
import type { FuelEntry, MaintenanceRecord, Profile, Reminder, Station, Vehicle } from '../domain/types';
import { db } from './db';
import { DEFAULT_BACKUP_INTERVAL_DAYS, getBackupIntervalDays, getLastBackupAt } from './backupService';
import { listMaintenance } from './repositories/maintenance';
import { listAllOpenReminders, listOpenReminders } from './repositories/reminders';
import { listFuelEntries } from './repositories/fuel';
import { listStations } from './repositories/stations';
import { getActiveVehicle, listVehicles } from './repositories/vehicles';
import { useLive } from './useLive';

/** undefined while loading, null when there is no vehicle yet. */
export function useActiveVehicle(): Vehicle | null | undefined {
  return useLive(async () => (await getActiveVehicle()) ?? null, [], undefined as Vehicle | null | undefined);
}

export function useVehicles(): Vehicle[] {
  return useLive(listVehicles, [], []);
}

export function useStations(): Station[] {
  return useLive(listStations, [], []);
}

export interface FuelData {
  loading: boolean;
  entries: FuelEntry[];
  tanks: Tank[];
  summary: FuelSummary;
}

/** Fuel entries for a vehicle, plus the tanks and dashboard summary worked out from them. */
export function useFuelData(vehicle: Vehicle | null | undefined): FuelData {
  const vehicleId = vehicle?.id;
  const entries = useLive(async () => (vehicleId ? listFuelEntries(vehicleId) : []), [vehicleId], null as FuelEntry[] | null);
  return useMemo(() => {
    const list = entries ?? [];
    const tanks = calculateTanks(list, { tankCapacityLitres: vehicle?.tankCapacityLitres });
    return { loading: entries === null, entries: list, tanks, summary: summarise(list, tanks) };
  }, [entries, vehicle?.tankCapacityLitres]);
}

/** Maintenance and cost records for a vehicle, newest first. */
export function useMaintenance(vehicleId: string | undefined): MaintenanceRecord[] {
  return useLive(async () => (vehicleId ? listMaintenance(vehicleId) : []), [vehicleId], []);
}

/** Open reminders for a vehicle. */
export function useReminders(vehicleId: string | undefined): Reminder[] {
  return useLive(async () => (vehicleId ? listOpenReminders(vehicleId) : []), [vehicleId], []);
}

export function useProfiles(): Profile[] {
  return useLive(async () => (await db.profiles.toArray()).filter((p) => !p.deletedAt), [], []);
}

/** When the last backup was made on this device, and how often you want reminding. */
export function useBackupStatus(): { lastBackupAt?: string; intervalDays: number } {
  return useLive(
    async () => ({ lastBackupAt: await getLastBackupAt(), intervalDays: await getBackupIntervalDays() }),
    [],
    { lastBackupAt: undefined as string | undefined, intervalDays: DEFAULT_BACKUP_INTERVAL_DAYS },
  );
}

/** Everything for every vehicle (used by universal reminders and the comparison). */
export interface AllVehicleData {
  vehicles: Vehicle[];
  entries: FuelEntry[];
  records: MaintenanceRecord[];
  reminders: Reminder[];
}

export function useAllVehicleData(): AllVehicleData {
  return useLive(
    async () => ({
      vehicles: await listVehicles(),
      entries: (await db.fuelEntries.toArray()).filter((e) => !e.deletedAt),
      records: (await db.maintenanceRecords.toArray()).filter((r) => !r.deletedAt),
      reminders: await listAllOpenReminders(),
    }),
    [],
    { vehicles: [], entries: [], records: [], reminders: [] } as AllVehicleData,
  );
}

export interface ReminderItem {
  reminder: Reminder;
  status: ReminderStatus;
  vehicle: Vehicle;
  /** That vehicle's best known mileage, for "due in X miles" and marking it done. */
  currentMiles: number | null;
}

/** Reminders for ALL vehicles, most urgent first. Mileage reminders use their own car's mileage. */
export function useAllReminders(): { items: ReminderItem[]; vehicleCount: number } {
  const data = useAllVehicleData();
  return useMemo(() => {
    const today = todayIso();
    const miles = new Map(
      data.vehicles.map((v) => [
        v.id,
        latestMileage(
          v,
          data.entries.filter((e) => e.vehicleId === v.id),
          data.records.filter((r) => r.vehicleId === v.id),
        ),
      ]),
    );
    const byId = new Map(data.vehicles.map((v) => [v.id, v]));
    const items = data.reminders
      .filter((r) => byId.has(r.vehicleId))
      .map((r) => {
        const currentMiles = miles.get(r.vehicleId) ?? null;
        return { reminder: r, status: reminderStatus(r, currentMiles, today), vehicle: byId.get(r.vehicleId)!, currentMiles };
      });
    return { items: sortReminders(items), vehicleCount: data.vehicles.length };
  }, [data]);
}
