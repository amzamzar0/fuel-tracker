/*
  The IndexedDB database, set up with Dexie.

  Each table lists its "indexes": the fields we can search or sort by quickly.
  The first one (id) is the primary key. Other fields are still stored; they just aren't indexed.

  IMPORTANT for the future: never edit an existing version() once you have real data.
  To change the schema, add the next version (e.g. version(3)) with .stores({...}).upgrade(...) below the others.
  Dexie then upgrades existing data on the phone safely.
*/
import Dexie, { type Table } from 'dexie';
import { DEFAULT_PROFILE_ID, type FuelEntry, type MaintenanceRecord, type Profile, type ReceiptPhoto, type Reminder, type Station, type Trip, type Income, type Vehicle } from '../domain/types';

/** Simple key/value rows for settings and app metadata. */
export interface KeyValue {
  key: string;
  value: unknown;
}

export class FuelTrackerDB extends Dexie {
  vehicles!: Table<Vehicle, string>;
  fuelEntries!: Table<FuelEntry, string>;
  stations!: Table<Station, string>;
  maintenanceRecords!: Table<MaintenanceRecord, string>;
  reminders!: Table<Reminder, string>;
  profiles!: Table<Profile, string>;
  receiptPhotos!: Table<ReceiptPhoto, string>;
  trips!: Table<Trip, string>;
  incomes!: Table<Income, string>;
  settings!: Table<KeyValue, string>;
  aiSettings!: Table<KeyValue, string>;
  meta!: Table<KeyValue, string>;

  constructor() {
    super('fuel-tracker');
    this.version(1).stores({
      vehicles: 'id, updatedAt',
      fuelEntries: 'id, vehicleId, [vehicleId+dateTime], stationId, fuelType, updatedAt',
      stations: 'id, name, updatedAt',
      maintenanceRecords: 'id, vehicleId, [vehicleId+date], updatedAt',
      reminders: 'id, vehicleId, dueDate, updatedAt',
      settings: 'key',
      aiSettings: 'key',
      meta: 'key',
    });

    // Version 2 (Stage 5): adds people ("profiles") so costs can belong to someone other than you,
    // and indexes records by person. Existing data is given to the default person, "Me".
    this.version(2)
      .stores({
        profiles: 'id, updatedAt',
        maintenanceRecords: 'id, profileId, vehicleId, [vehicleId+date], date, category, updatedAt',
        reminders: 'id, profileId, vehicleId, dueDate, updatedAt',
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        await tx.table('profiles').put({ id: DEFAULT_PROFILE_ID, name: 'Me', createdAt: now, updatedAt: now });
        await tx.table('vehicles').toCollection().modify((v: Vehicle) => {
          v.profileId ??= DEFAULT_PROFILE_ID;
        });
        await tx.table('maintenanceRecords').toCollection().modify((r: MaintenanceRecord) => {
          r.profileId ??= DEFAULT_PROFILE_ID;
        });
        await tx.table('reminders').toCollection().modify((r: Reminder) => {
          r.profileId ??= DEFAULT_PROFILE_ID;
        });
      });

    // Version 3 (receipts and tax): receipt photos and a business mileage log. New tables only,
    // so existing data needs no changes.
    this.version(3).stores({
      receiptPhotos: 'id, recordId, updatedAt',
      trips: 'id, profileId, vehicleId, date, updatedAt',
    });

    // Version 4: money coming in (business income). New table only.
    this.version(4).stores({
      incomes: 'id, profileId, date, updatedAt',
    });

    // A brand-new install skips the upgrade above, so make sure "Me" exists either way.
    this.on('ready', async () => {
      if (!(await this.profiles.get(DEFAULT_PROFILE_ID))) {
        const now = new Date().toISOString();
        await this.profiles.put({ id: DEFAULT_PROFILE_ID, name: 'Me', createdAt: now, updatedAt: now });
      }
    });
  }
}

export const db = new FuelTrackerDB();

/**
 * A random unique id (UUID v4).
 * crypto.randomUUID() only exists on HTTPS pages, and while testing on your phone over Wi-Fi
 * (http://192.168...) it is missing, so we build one from getRandomValues, which works everywhere.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Fields every new record gets. */
export function newRecordBase() {
  const now = new Date().toISOString();
  return { id: newId(), createdAt: now, updatedAt: now };
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Asks the browser to keep our storage even when the device is low on space.
 * On iPhone, home-screen apps are already treated well, but asking does no harm.
 * Backups (Stage 6) remain the real safety net.
 */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    /* not supported: fine */
  }
}
