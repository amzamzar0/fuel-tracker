import type { Reminder } from '../../domain/types';
import { CATEGORIES } from '../../domain/categories';
import { nextDue } from '../../domain/reminders';
import { db, newRecordBase, nowIso } from '../db';
import type { MaintenanceInput } from './maintenance';

export type ReminderInput = Omit<Reminder, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** A vehicle's reminders that are still open (not completed or deleted). */
export async function listOpenReminders(vehicleId: string): Promise<Reminder[]> {
  const rows = await db.reminders.where('vehicleId').equals(vehicleId).toArray();
  return rows.filter((r) => !r.deletedAt && !r.completedAt);
}

/** Every vehicle's open reminders. Reminders of deleted vehicles are left out. */
export async function listAllOpenReminders(): Promise<Reminder[]> {
  const live = new Set((await db.vehicles.toArray()).filter((v) => !v.deletedAt).map((v) => v.id));
  return (await db.reminders.toArray()).filter((r) => !r.deletedAt && !r.completedAt && live.has(r.vehicleId));
}

export async function createReminder(input: ReminderInput): Promise<Reminder> {
  const reminder: Reminder = { ...input, ...newRecordBase() };
  await db.reminders.add(reminder);
  return reminder;
}

export async function updateReminder(id: string, input: ReminderInput): Promise<void> {
  const existing = await db.reminders.get(id);
  if (!existing) throw new Error('That reminder no longer exists.');
  await db.reminders.put({ ...input, id, createdAt: existing.createdAt, updatedAt: nowIso() });
}

export async function deleteReminder(id: string): Promise<void> {
  const now = nowIso();
  await db.reminders.update(id, { deletedAt: now, updatedAt: now });
}

/**
 * Marks a reminder as done. All in one transaction, so either everything is saved or nothing is:
 * 1. the reminder is closed,
 * 2. a maintenance record is added (if `record` is given), so the cost lands in your history,
 * 3. if it repeats, the next reminder is created.
 * Returns the next reminder, if one was created.
 */
export async function completeReminder(
  reminder: Reminder,
  done: { date: string; odometerMiles?: number },
  record?: Omit<MaintenanceInput, 'profileId' | 'vehicleId' | 'category' | 'date' | 'odometerMiles'>,
): Promise<Reminder | undefined> {
  return db.transaction('rw', db.reminders, db.maintenanceRecords, async () => {
    const now = nowIso();
    await db.reminders.update(reminder.id, { completedAt: done.date, updatedAt: now });
    if (record) {
      await db.maintenanceRecords.add({
        ...record,
        ...newRecordBase(),
        profileId: reminder.profileId,
        vehicleId: reminder.vehicleId,
        category: reminder.category,
        date: done.date,
        odometerMiles: done.odometerMiles,
      });
    }
    const next = nextDue(reminder, done.date, done.odometerMiles ?? null);
    if (!next) return undefined;
    const { id: _id, createdAt: _c, updatedAt: _u, completedAt: _done, ...rest } = reminder;
    const following: Reminder = {
      ...rest,
      ...newRecordBase(),
      title: reminder.title || CATEGORIES[reminder.category].reminderTitle,
      dueDate: next.dueDate,
      dueOdometerMiles: next.dueOdometerMiles,
    };
    await db.reminders.add(following);
    return following;
  });
}
