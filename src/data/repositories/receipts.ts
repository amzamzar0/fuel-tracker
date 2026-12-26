/* Receipt photos and business trips. */
import type { Income, Trip } from '../../domain/types';
import { db, newRecordBase, nowIso } from '../db';

export async function getPhoto(recordId: string): Promise<string | undefined> {
  const rows = await db.receiptPhotos.where('recordId').equals(recordId).toArray();
  return rows.find((p) => !p.deletedAt && p.dataUrl)?.dataUrl;
}

/** Saves (or replaces) the photo for a cost record. Pass '' to remove it. */
export async function setPhoto(recordId: string, dataUrl: string): Promise<void> {
  await db.transaction('rw', db.receiptPhotos, async () => {
    const now = nowIso();
    const existing = (await db.receiptPhotos.where('recordId').equals(recordId).toArray()).find((p) => !p.deletedAt);
    if (existing && !dataUrl) await db.receiptPhotos.update(existing.id, { deletedAt: now, updatedAt: now, dataUrl: '' });
    else if (existing) await db.receiptPhotos.update(existing.id, { dataUrl, updatedAt: now });
    else if (dataUrl) await db.receiptPhotos.add({ ...newRecordBase(), recordId, dataUrl });
  });
}

/** Ids of records that have a photo, without loading the images themselves. */
export async function recordIdsWithPhotos(): Promise<Set<string>> {
  const ids = new Set<string>();
  await db.receiptPhotos.each((p) => {
    if (!p.deletedAt && p.dataUrl) ids.add(p.recordId);
  });
  return ids;
}

export type TripInput = Omit<Trip, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export async function listTrips(): Promise<Trip[]> {
  return (await db.trips.toArray()).filter((t) => !t.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export async function saveTrip(input: TripInput, id?: string): Promise<void> {
  if (id) {
    const existing = await db.trips.get(id);
    if (!existing) throw new Error('That trip no longer exists.');
    await db.trips.put({ ...existing, ...input, id, updatedAt: nowIso() });
  } else {
    await db.trips.add({ ...input, ...newRecordBase() });
  }
}

export async function deleteTrip(id: string): Promise<void> {
  const now = nowIso();
  await db.trips.update(id, { deletedAt: now, updatedAt: now });
}

export type IncomeInput = Omit<Income, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export async function listIncomes(): Promise<Income[]> {
  return (await db.incomes.toArray()).filter((i) => !i.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export async function saveIncome(input: IncomeInput, id?: string): Promise<void> {
  if (id) {
    const existing = await db.incomes.get(id);
    if (!existing) throw new Error('That income no longer exists.');
    await db.incomes.put({ ...existing, ...input, id, updatedAt: nowIso() });
  } else {
    await db.incomes.add({ ...input, ...newRecordBase() });
  }
}

export async function deleteIncome(id: string): Promise<void> {
  const now = nowIso();
  await db.incomes.update(id, { deletedAt: now, updatedAt: now });
}
