import type { FuelEntry } from '../../domain/types';
import { db, newRecordBase, nowIso, requestPersistentStorage } from '../db';

export type FuelEntryInput = Omit<FuelEntry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** A vehicle's fuel entries, oldest first, without deleted ones. */
export async function listFuelEntries(vehicleId: string): Promise<FuelEntry[]> {
  const rows = await db.fuelEntries.where('vehicleId').equals(vehicleId).sortBy('dateTime');
  return rows.filter((e) => !e.deletedAt);
}

export async function createFuelEntry(input: FuelEntryInput): Promise<FuelEntry> {
  const entry: FuelEntry = { ...input, ...newRecordBase() };
  await db.fuelEntries.add(entry);
  void requestPersistentStorage();
  return entry;
}

export async function updateFuelEntry(id: string, input: FuelEntryInput): Promise<void> {
  // put() replaces the whole record, so fields you cleared (e.g. notes) are really removed.
  const existing = await db.fuelEntries.get(id);
  if (!existing) throw new Error('That fill-up no longer exists.');
  await db.fuelEntries.put({ ...input, id, createdAt: existing.createdAt, updatedAt: nowIso() });
}

/** Soft delete: the entry is hidden and MPG recalculates without it. */
export async function deleteFuelEntry(id: string): Promise<void> {
  const now = nowIso();
  await db.fuelEntries.update(id, { deletedAt: now, updatedAt: now });
}
