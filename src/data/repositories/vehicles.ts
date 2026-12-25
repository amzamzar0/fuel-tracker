import { DEFAULT_PROFILE_ID, type Vehicle } from '../../domain/types';
import { nextFreeColour, withColours } from '../../domain/vehicles';
import { db, newRecordBase, nowIso, requestPersistentStorage } from '../db';
import { getActiveVehicleId, setActiveVehicleId } from './settings';

export type VehicleInput = Omit<Vehicle, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** All vehicles that haven't been deleted, in the order they were added. */
export async function listVehicles(): Promise<Vehicle[]> {
  const all = await db.vehicles.toArray();
  return withColours(all.filter((v) => !v.deletedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
}

/** The vehicle the app is showing. Falls back to the first one if the saved choice is gone. */
export async function getActiveVehicle(): Promise<Vehicle | undefined> {
  const vehicles = await listVehicles();
  const id = await getActiveVehicleId();
  return vehicles.find((v) => v.id === id) ?? vehicles[0];
}

/** Adds a vehicle. The first one, or any added with makeActive, becomes the one the app shows. */
export async function createVehicle(input: VehicleInput, makeActive = false): Promise<Vehicle> {
  const vehicle: Vehicle = { profileId: DEFAULT_PROFILE_ID, colour: nextFreeColour(await listVehicles()), ...input, ...newRecordBase() };
  await db.vehicles.add(vehicle);
  if (makeActive || !(await getActiveVehicleId())) await setActiveVehicleId(vehicle.id);
  void requestPersistentStorage();
  return vehicle;
}

export async function updateVehicle(id: string, input: VehicleInput): Promise<void> {
  await db.vehicles.update(id, { ...input, updatedAt: nowIso() });
}

/**
 * Hides the vehicle, its fuel entries and its reminders. They stay recoverable from a backup.
 * Maintenance records (receipts) are kept, because they may still matter for tax.
 */
export async function deleteVehicle(id: string): Promise<void> {
  const now = nowIso();
  await db.transaction('rw', [db.vehicles, db.fuelEntries, db.reminders, db.settings], async () => {
    await db.vehicles.update(id, { deletedAt: now, updatedAt: now });
    await db.fuelEntries.where('vehicleId').equals(id).modify({ deletedAt: now, updatedAt: now });
    await db.reminders.where('vehicleId').equals(id).modify({ deletedAt: now, updatedAt: now });
    if ((await getActiveVehicleId()) === id) {
      const next = (await listVehicles())[0];
      await setActiveVehicleId(next?.id);
    }
  });
}
