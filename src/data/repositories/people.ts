import type { Profile } from '../../domain/types';
import { DEFAULT_PROFILE_ID } from '../../domain/types';
import { db, newRecordBase, nowIso } from '../db';

/** People whose costs are tracked, "Me" first. */
export async function listPeople(): Promise<Profile[]> {
  const all = (await db.profiles.toArray()).filter((p) => !p.deletedAt);
  return all.sort((a, b) => (a.id === DEFAULT_PROFILE_ID ? -1 : b.id === DEFAULT_PROFILE_ID ? 1 : a.createdAt.localeCompare(b.createdAt)));
}

export async function createPerson(name: string): Promise<Profile> {
  const person: Profile = { name: name.trim(), ...newRecordBase() };
  await db.profiles.add(person);
  return person;
}

export async function renamePerson(id: string, name: string): Promise<void> {
  await db.profiles.update(id, { name: name.trim(), updatedAt: nowIso() });
}

/**
 * Removes a person. Only allowed when nothing belongs to them any more, so receipts
 * can never be orphaned by accident. "Me" can't be removed.
 */
export async function deletePerson(id: string): Promise<{ ok: boolean; reason?: string }> {
  if (id === DEFAULT_PROFILE_ID) return { ok: false, reason: "You can't remove yourself." };
  const [vehicles, records, trips] = await Promise.all([
    db.vehicles.toArray(),
    db.maintenanceRecords.where('profileId').equals(id).toArray(),
    db.trips.where('profileId').equals(id).toArray(),
  ]);
  const inUse = vehicles.some((v) => !v.deletedAt && v.profileId === id) || records.some((r) => !r.deletedAt) || trips.some((t) => !t.deletedAt);
  if (inUse) return { ok: false, reason: 'Move or delete their vehicles, receipts and trips first.' };
  const now = nowIso();
  await db.profiles.update(id, { deletedAt: now, updatedAt: now });
  return { ok: true };
}
