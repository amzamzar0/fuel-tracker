/*
  The backup file format, checking a file before restoring it, and merging two sets of records.
  Pure code with no database access, so it can be tested thoroughly.

  A backup is one JSON file holding every table. Deleted records are included (with their
  deletedAt date) so that merging a backup can't bring back something you deleted on purpose.
  AI settings are never included, so an API key can't leak through a backup file.
*/

export const BACKUP_FORMAT = 'fuel-tracker-backup';
export const BACKUP_FORMAT_VERSION = 1;
/** Highest database schema version this app understands (see data/db.ts). */
export const SUPPORTED_SCHEMA_VERSION = 3;

/** Tables included in backups, in restore order. Records in these tables have an `id`. */
export const RECORD_TABLES = ['profiles', 'vehicles', 'stations', 'fuelEntries', 'maintenanceRecords', 'reminders', 'trips', 'receiptPhotos'] as const;
/** Key/value tables included in backups. */
export const KEY_TABLES = ['settings', 'meta'] as const;
export type RecordTable = (typeof RECORD_TABLES)[number];
export type KeyTable = (typeof KEY_TABLES)[number];
export type BackupTable = RecordTable | KeyTable;

export interface StoredRecord {
  id: string;
  updatedAt?: string;
  deletedAt?: string;
  [field: string]: unknown;
}

export interface KeyValueRow {
  key: string;
  value: unknown;
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  data: Record<RecordTable, StoredRecord[]> & Record<KeyTable, KeyValueRow[]>;
}

/** Keys that are specific to one device and must not be copied to another. */
const DEVICE_ONLY_META = new Set(['deviceId', 'lastBackupAt']);

export function buildBackup(
  data: Record<RecordTable, StoredRecord[]> & Record<KeyTable, KeyValueRow[]>,
  opts: { appVersion: string; schemaVersion: number; now?: Date },
): BackupFile {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: opts.schemaVersion,
    appVersion: opts.appVersion,
    exportedAt: (opts.now ?? new Date()).toISOString(),
    data: { ...data, meta: data.meta.filter((m) => !DEVICE_ONLY_META.has(m.key)) },
  };
}

export function backupFileName(now = new Date()): string {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `fuel-tracker-backup-${d}.json`;
}

export interface BackupSummary {
  exportedAt: string;
  vehicles: number;
  fuelEntries: number;
  maintenanceRecords: number;
  reminders: number;
  stations: number;
  trips: number;
  receiptPhotos: number;
}

export type ValidationResult = { ok: true; backup: BackupFile; summary: BackupSummary } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const live = (rows: StoredRecord[]) => rows.filter((r) => !r.deletedAt).length;

/** Checks a file really is one of our backups, and that every record looks sane, before anything is changed. */
export function validateBackup(text: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file isn't a valid backup (it couldn't be read as JSON)." };
  }
  if (!isObject(parsed) || parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: "This file isn't a Fuel Tracker backup." };
  }
  if (typeof parsed.schemaVersion !== 'number' || parsed.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
    return { ok: false, error: 'This backup was made by a newer version of the app. Update the app, then try again.' };
  }
  if (!isObject(parsed.data)) return { ok: false, error: 'The backup has no data in it.' };
  const data = parsed.data as Record<string, unknown>;

  for (const table of RECORD_TABLES) {
    const rows = data[table] ?? [];
    if (!Array.isArray(rows)) return { ok: false, error: `The backup's ${table} section is damaged.` };
    for (const row of rows) {
      if (!isObject(row) || typeof row.id !== 'string' || !row.id) {
        return { ok: false, error: `A record in ${table} has no id, so the backup looks damaged.` };
      }
    }
    data[table] = rows;
  }
  for (const table of KEY_TABLES) {
    const rows = data[table] ?? [];
    if (!Array.isArray(rows) || rows.some((r) => !isObject(r) || typeof r.key !== 'string')) {
      return { ok: false, error: `The backup's ${table} section is damaged.` };
    }
    data[table] = rows;
  }

  // The fields the MPG engine relies on must be the right type.
  for (const e of data.fuelEntries as StoredRecord[]) {
    if (
      typeof e.vehicleId !== 'string' ||
      typeof e.dateTime !== 'string' ||
      typeof e.litres !== 'number' ||
      typeof e.totalPence !== 'number' ||
      typeof e.isFull !== 'boolean'
    ) {
      return { ok: false, error: `Fill-up ${e.id} is missing litres, price, date or full/partial.` };
    }
  }

  const backup = parsed as unknown as BackupFile;
  return {
    ok: true,
    backup,
    summary: {
      exportedAt: String(backup.exportedAt ?? ''),
      vehicles: live(backup.data.vehicles),
      fuelEntries: live(backup.data.fuelEntries),
      maintenanceRecords: live(backup.data.maintenanceRecords),
      reminders: live(backup.data.reminders.filter((r) => !r.completedAt)),
      stations: live(backup.data.stations),
      trips: live(backup.data.trips),
      receiptPhotos: live(backup.data.receiptPhotos),
    },
  };
}

export interface MergeResult<T> {
  rows: T[];
  added: number;
  updated: number;
  unchanged: number;
}

/**
 * Merges incoming records into existing ones, record by record:
 * new ids are added, and where both have the same id, the one changed most recently wins.
 * A deletion counts as a change, so a record deleted on either side stays deleted if that was the newer change.
 */
export function mergeRecords<T extends StoredRecord>(existing: T[], incoming: T[]): MergeResult<T> {
  const byId = new Map(existing.map((r) => [r.id, r]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const inc of incoming) {
    const cur = byId.get(inc.id);
    if (!cur) {
      byId.set(inc.id, inc);
      added++;
    } else if ((inc.updatedAt ?? '') > (cur.updatedAt ?? '')) {
      byId.set(inc.id, inc);
      updated++;
    } else {
      unchanged++;
    }
  }
  return { rows: [...byId.values()], added, updated, unchanged };
}

/** Whole days since the last backup, or null if there has never been one. */
export function daysSinceBackup(lastBackupAt: string | undefined, now = new Date()): number | null {
  if (!lastBackupAt) return null;
  return Math.floor((now.getTime() - new Date(lastBackupAt).getTime()) / 86400000);
}
