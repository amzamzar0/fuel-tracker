/*
  Backup, restore, export and delete: the parts that touch the database.
  The rules (file format, validation, merging, CSV layout) live in domain/backup.ts and domain/csv.ts.
*/
import { db } from './db';
import {
  ALL_BACKUP_PARTS,
  backupFileName,
  buildBackup,
  includedTables,
  tablesFor,
  type BackupPart,
  KEY_TABLES,
  mergeRecords,
  RECORD_TABLES,
  type BackupFile,
  type KeyValueRow,
  type StoredRecord,
} from '../domain/backup';
import { allExpensesCsv, incomeCsv, costsCsv, fuelCsv, taxSummaryCsv, taxYearOf, tripsCsv, type ExportFilter } from '../domain/csv';
import { taxSummary } from '../domain/tax';
import { todayIso } from '../domain/reminders';
import { recordIdsWithPhotos } from './repositories/receipts';
import { DEFAULT_PROFILE_ID, type FuelEntry, type MaintenanceRecord, type Profile, type Station, type Vehicle } from '../domain/types';
import { shareOrDownload } from '../ui/shareFile';

const LAST_BACKUP = 'lastBackupAt';
const BACKUP_PARTS_KEY = 'backupParts';
const BACKUP_INTERVAL = 'backupReminderDays';
export const DEFAULT_BACKUP_INTERVAL_DAYS = 14;

// Dexie tables addressed by name. Typed loosely because the backup code treats all tables alike.
const table = (name: string) => db.table<StoredRecord | KeyValueRow>(name);

/** Builds the backup object from everything in the database. */
export async function createBackup(parts?: readonly BackupPart[]): Promise<BackupFile> {
  const chosen = parts ?? (await getBackupParts());
  const wanted = new Set<string>([...tablesFor(chosen), ...KEY_TABLES]);
  const data = {} as BackupFile['data'];
  for (const name of [...RECORD_TABLES, ...KEY_TABLES]) {
    // Tables left out aren't even read, so a backup without photos is quick.
    (data as Record<string, unknown>)[name] = wanted.has(name) ? await table(name).toArray() : [];
  }
  return buildBackup(data, { appVersion: __APP_VERSION__, schemaVersion: db.verno, parts: chosen });
}

/** What to include in backups (file and cloud). Saved on this device. */
export async function getBackupParts(): Promise<BackupPart[]> {
  const v = (await db.meta.get(BACKUP_PARTS_KEY))?.value;
  return Array.isArray(v) ? ALL_BACKUP_PARTS.filter((p) => v.includes(p)) : ALL_BACKUP_PARTS;
}

export async function setBackupParts(parts: BackupPart[]): Promise<void> {
  await db.meta.put({ key: BACKUP_PARTS_KEY, value: parts });
}

/** Saves a backup file through the share sheet (or as a download) and remembers when. */
export async function backUpNow(): Promise<void> {
  const backup = await createBackup();
  await shareOrDownload(backupFileName(new Date(), !!backup.includes), JSON.stringify(backup, null, 1), 'application/json');
  await db.meta.put({ key: LAST_BACKUP, value: new Date().toISOString() });
}

export async function getLastBackupAt(): Promise<string | undefined> {
  return (await db.meta.get(LAST_BACKUP))?.value as string | undefined;
}

export async function getBackupIntervalDays(): Promise<number> {
  const v = (await db.settings.get(BACKUP_INTERVAL))?.value;
  return typeof v === 'number' ? v : DEFAULT_BACKUP_INTERVAL_DAYS;
}

export async function setBackupIntervalDays(days: number): Promise<void> {
  await db.settings.put({ key: BACKUP_INTERVAL, value: days });
}

/** Older or hand-edited backups may lack an owner; give those records to "Me". */
function withOwner<T extends StoredRecord>(rows: T[]): T[] {
  return rows.map((r) => (r.profileId ? r : { ...r, profileId: DEFAULT_PROFILE_ID }));
}

function ensureMe(profiles: StoredRecord[]): StoredRecord[] {
  if (profiles.some((p) => p.id === DEFAULT_PROFILE_ID)) return profiles;
  const now = new Date().toISOString();
  return [...profiles, { id: DEFAULT_PROFILE_ID, name: 'Me', createdAt: now, updatedAt: now }];
}

function prepare(name: string, rows: StoredRecord[]): StoredRecord[] {
  if (name === 'profiles') return ensureMe(rows);
  if (name === 'vehicles' || name === 'maintenanceRecords' || name === 'reminders') return withOwner(rows);
  return rows;
}

export interface RestoreReport {
  added: number;
  updated: number;
}

/**
 * Replace: wipes this device's data and loads the backup exactly as it was.
 * Runs in one transaction, so if anything fails, nothing on the device changes.
 */
export async function restoreReplace(backup: BackupFile): Promise<RestoreReport> {
  let added = 0;
  const names = [...RECORD_TABLES, ...KEY_TABLES];
  // A partial backup only replaces what it contains; everything else on this device stays.
  const tables = includedTables(backup);
  await db.transaction('rw', names.map((n) => table(n)), async () => {
    for (const name of tables) {
      const rows = prepare(name, backup.data[name] ?? []);
      await table(name).clear();
      await table(name).bulkPut(rows);
      added += rows.filter((r) => !r.deletedAt).length;
    }
    await db.settings.clear();
    await db.settings.bulkPut(backup.data.settings ?? []);
    // meta keeps this device's own entries (like when it was last backed up).
  });
  return { added, updated: 0 };
}

/**
 * Merge: keeps this device's data and adds what the backup has, record by record.
 * Where both have the same record, the most recently changed copy wins.
 * Your settings on this device are kept.
 */
export async function restoreMerge(backup: BackupFile): Promise<RestoreReport> {
  let added = 0;
  let updated = 0;
  await db.transaction('rw', [...RECORD_TABLES.map((n) => table(n)), db.settings], async () => {
    for (const name of includedTables(backup)) {
      const existing = (await table(name).toArray()) as StoredRecord[];
      const result = mergeRecords(existing, prepare(name, backup.data[name] ?? []));
      await table(name).bulkPut(result.rows);
      added += result.added;
      updated += result.updated;
    }
    // If this device had no vehicle selected yet, take the backup's choice.
    if (!(await db.settings.get('activeVehicleId'))) {
      const active = (backup.data.settings ?? []).find((s) => s.key === 'activeVehicleId');
      if (active) await db.settings.put(active);
    }
  });
  return { added, updated };
}

/** Removes every record from this device. Only the theme (a display preference) is kept. */
export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
    const now = new Date().toISOString();
    await db.profiles.put({ id: DEFAULT_PROFILE_ID, name: 'Me', createdAt: now, updatedAt: now });
  });
}

export type CsvKind = 'fuel' | 'costs' | 'all' | 'trips' | 'tax' | 'income';

/** Builds and shares a spreadsheet. Returns how many rows it holds. */
export async function exportCsv(kind: CsvKind, filter: ExportFilter): Promise<number> {
  const [entries, records, vehicles, stations, profiles, trips, photoRecordIds] = await Promise.all([
    db.fuelEntries.toArray() as Promise<FuelEntry[]>,
    db.maintenanceRecords.toArray() as Promise<MaintenanceRecord[]>,
    db.vehicles.toArray() as Promise<Vehicle[]>,
    db.stations.toArray() as Promise<Station[]>,
    db.profiles.toArray() as Promise<Profile[]>,
    db.trips.toArray(),
    recordIdsWithPhotos(),
  ]);
  const lookups = { vehicles, stations, profiles, photoRecordIds };
  const person = filter.profileId ? profiles.find((p) => p.id === filter.profileId)?.name : undefined;
  let result: { csv: string; rows: number };
  if (kind === 'fuel') result = fuelCsv(entries, lookups, filter);
  else if (kind === 'costs') result = costsCsv(records, lookups, filter);
  else if (kind === 'trips') result = tripsCsv(trips, lookups, filter);
  else if (kind === 'income') result = incomeCsv(await db.incomes.toArray(), lookups, filter);
  else if (kind === 'tax') {
    // A summary needs one person and one tax year.
    const taxYear = filter.taxYear ?? taxYearOf(todayIso());
    const profileId = filter.profileId ?? DEFAULT_PROFILE_ID;
    const summary = taxSummary({ profileId, taxYear, vehicles, records, entries, trips });
    result = taxSummaryCsv(summary, profiles.find((p) => p.id === profileId)?.name ?? '');
  } else result = allExpensesCsv(entries, records, lookups, filter);
  const label = { fuel: 'fill-ups', costs: 'costs-and-receipts', all: 'all-expenses', trips: 'business-mileage', tax: 'tax-summary', income: 'income' }[kind];
  const name = ['fuel-tracker', label, person, filter.taxYear ?? (kind === 'tax' ? taxYearOf(todayIso()) : 'all-time')]
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
  await shareOrDownload(`${name}.csv`, result.csv, 'text/csv');
  return result.rows;
}

/** How much space the app uses, and whether the browser has promised to keep it. */
export async function storageInfo(): Promise<{ usedBytes?: number; persisted?: boolean }> {
  try {
    const [estimate, persisted] = await Promise.all([navigator.storage?.estimate?.(), navigator.storage?.persisted?.()]);
    return { usedBytes: estimate?.usage, persisted };
  } catch {
    return {};
  }
}
