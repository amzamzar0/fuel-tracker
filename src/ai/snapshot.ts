/*
  A read-only copy of the data the AI features work from: one vehicle's records plus the
  results the app's own engine works out. Built fresh for each request, never stored.
*/
import { calculateTanks, type Tank } from '../domain/mpg';
import { latestMileage, reminderStatus, todayIso, type ReminderStatus } from '../domain/reminders';
import type { FuelEntry, MaintenanceRecord, Reminder, Station, Vehicle } from '../domain/types';

export interface DataSnapshot {
  today: string; // YYYY-MM-DD
  vehicle: Vehicle | null;
  entries: FuelEntry[];
  tanks: Tank[];
  records: MaintenanceRecord[];
  reminders: { reminder: Reminder; status: ReminderStatus }[];
  stations: Station[];
}

export function makeSnapshot(input: {
  vehicle: Vehicle | null;
  entries: FuelEntry[];
  records: MaintenanceRecord[];
  reminders: Reminder[];
  stations: Station[];
  today?: string;
}): DataSnapshot {
  const today = input.today ?? todayIso();
  const tanks = calculateTanks(input.entries, { tankCapacityLitres: input.vehicle?.tankCapacityLitres });
  const miles = latestMileage(input.vehicle, input.entries, input.records);
  return {
    today,
    vehicle: input.vehicle,
    entries: input.entries,
    tanks,
    records: input.records,
    reminders: input.reminders.map((reminder) => ({ reminder, status: reminderStatus(reminder, miles, today) })),
    stations: input.stations,
  };
}
