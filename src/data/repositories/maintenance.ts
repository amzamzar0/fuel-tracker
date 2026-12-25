import type { MaintenanceRecord } from '../../domain/types';
import { db, newRecordBase, nowIso } from '../db';

export type MaintenanceInput = Omit<MaintenanceRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** A vehicle's maintenance and cost records, newest first. */
export async function listMaintenance(vehicleId: string): Promise<MaintenanceRecord[]> {
  const rows = await db.maintenanceRecords.where('vehicleId').equals(vehicleId).toArray();
  return rows.filter((r) => !r.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export async function createMaintenance(input: MaintenanceInput): Promise<MaintenanceRecord> {
  const record: MaintenanceRecord = { ...input, ...newRecordBase() };
  await db.maintenanceRecords.add(record);
  return record;
}

export async function updateMaintenance(id: string, input: MaintenanceInput): Promise<void> {
  const existing = await db.maintenanceRecords.get(id);
  if (!existing) throw new Error('That record no longer exists.');
  // Fields this form doesn't show (e.g. business % from the Receipts screen) are kept.
  await db.maintenanceRecords.put({ ...existing, ...input, id, createdAt: existing.createdAt, updatedAt: nowIso() });
}

/** Deletes a cost record and its receipt photo (both stay recoverable from a backup). */
export async function deleteMaintenance(id: string): Promise<void> {
  const now = nowIso();
  await db.transaction('rw', db.maintenanceRecords, db.receiptPhotos, async () => {
    await db.maintenanceRecords.update(id, { deletedAt: now, updatedAt: now });
    await db.receiptPhotos.where('recordId').equals(id).modify({ deletedAt: now, updatedAt: now, dataUrl: '' });
  });
}
