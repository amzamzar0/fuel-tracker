import { describe, expect, it } from 'vitest';
import { backupFileName, buildBackup, daysSinceBackup, mergeRecords, validateBackup, type BackupFile, type StoredRecord } from '../src/domain/backup';
import { allExpensesCsv, costsCsv, csvCell, fuelCsv, taxYearOf, taxYearRange, taxYearsFor, toCsv } from '../src/domain/csv';
import type { FuelEntry, MaintenanceRecord, Profile, Station, Vehicle } from '../src/domain/types';

const t = (s: string) => `2026-12-${s}T10:00:00.000Z`;
const emptyData = () => ({ profiles: [], vehicles: [], stations: [], fuelEntries: [], maintenanceRecords: [], reminders: [], settings: [], meta: [] }) as unknown as BackupFile['data'];

const fuel = (p: Partial<FuelEntry>): FuelEntry => ({
  id: 'f', createdAt: '', updatedAt: '', vehicleId: 'car', dateTime: '2026-12-10T08:30', fuelType: 'E10', litres: 36.16,
  pricePerLitrePence: 142.9, totalPence: 5167, isFull: true, onReserve: false, missedPrevious: false, odometerMiles: 10420, ...p,
});

describe('backup files', () => {
  it('round-trips through JSON and validates', () => {
    const data = emptyData();
    data.vehicles.push({ id: 'car', updatedAt: t('01'), make: 'Ford' });
    data.fuelEntries.push(fuel({}) as never);
    data.meta.push({ key: 'deviceId', value: 'abc' }, { key: 'note', value: 1 });
    const backup = buildBackup(data, { appVersion: '0.6.0', schemaVersion: 2, now: new Date('2026-12-21T12:00:00Z') });
    expect(backup.data.meta.map((m) => m.key)).toEqual(['note']); // device-only keys are left out
    const result = validateBackup(JSON.stringify(backup));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.summary).toMatchObject({ vehicles: 1, fuelEntries: 1 });
  });

  it('rejects files that are not backups', () => {
    expect(validateBackup('not json').ok).toBe(false);
    expect(validateBackup('{"hello":1}').ok).toBe(false);
    expect(validateBackup(JSON.stringify({ format: 'fuel-tracker-backup', schemaVersion: 2 })).ok).toBe(false);
  });

  it('rejects backups from a newer app', () => {
    const r = validateBackup(JSON.stringify({ format: 'fuel-tracker-backup', schemaVersion: 99, data: {} }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/newer version/);
  });

  it('rejects damaged records instead of half-restoring', () => {
    const data = emptyData();
    data.fuelEntries.push({ id: 'x', litres: '36' } as never);
    expect(validateBackup(JSON.stringify(buildBackup(data, { appVersion: '', schemaVersion: 2 }))).ok).toBe(false);
    const noId = emptyData();
    noId.vehicles.push({ make: 'Ford' } as never);
    expect(validateBackup(JSON.stringify(buildBackup(noId, { appVersion: '', schemaVersion: 2 }))).ok).toBe(false);
  });

  it('accepts a backup with tables missing (treated as empty)', () => {
    expect(validateBackup(JSON.stringify({ format: 'fuel-tracker-backup', schemaVersion: 2, data: {} })).ok).toBe(true);
  });

  it('names files by local date', () => {
    expect(backupFileName(new Date('2026-12-21T12:00:00'))).toBe('fuel-tracker-backup-2026-12-21.json');
  });

  it('counts days since the last backup', () => {
    expect(daysSinceBackup(undefined)).toBeNull();
    expect(daysSinceBackup('2026-12-01T10:00:00Z', new Date('2026-12-21T11:00:00Z'))).toBe(20);
  });
});

describe('merging', () => {
  const rec = (id: string, updatedAt: string, extra: Partial<StoredRecord> = {}): StoredRecord => ({ id, updatedAt, ...extra });

  it('adds new records and keeps the newer copy of shared ones', () => {
    const existing = [rec('a', t('01'), { v: 'old' }), rec('b', t('05'), { v: 'mine' })];
    const incoming = [rec('a', t('03'), { v: 'new' }), rec('b', t('02'), { v: 'older' }), rec('c', t('01'))];
    const m = mergeRecords(existing, incoming);
    expect(m).toMatchObject({ added: 1, updated: 1, unchanged: 1 });
    const byId = new Map(m.rows.map((r) => [r.id, r]));
    expect(byId.get('a')!.v).toBe('new');
    expect(byId.get('b')!.v).toBe('mine');
    expect(byId.has('c')).toBe(true);
  });

  it('keeps a newer deletion, so merging never brings back deleted records', () => {
    const m = mergeRecords([rec('a', t('05'), { deletedAt: t('05') })], [rec('a', t('01'))]);
    expect(m.rows[0].deletedAt).toBeDefined();
  });

  it('is safe to run twice', () => {
    const once = mergeRecords([rec('a', t('01'))], [rec('b', t('01'))]);
    const twice = mergeRecords(once.rows, [rec('b', t('01'))]);
    expect(twice).toMatchObject({ added: 0, updated: 0, unchanged: 1 });
    expect(twice.rows).toHaveLength(2);
  });
});

describe('CSV', () => {
  it('escapes commas, quotes and line breaks', () => {
    expect(csvCell('Shell, Bath Rd')).toBe('"Shell, Bath Rd"');
    expect(csvCell('He said "full"')).toBe('"He said ""full"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(true)).toBe('Yes');
    expect(csvCell(-3.5)).toBe('-3.5');
  });
  it('stops text being run as a spreadsheet formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+44')).toBe("'+44");
  });
  it('starts with a byte-order mark and uses CRLF', () => {
    const csv = toCsv(['A', 'B'], [[1, '£2']]);
    expect(csv.startsWith('\uFEFFA,B\r\n1,£2')).toBe(true);
  });
});

describe('UK tax years', () => {
  it('starts on 6 April', () => {
    expect(taxYearOf('2026-04-05')).toBe('2025-26');
    expect(taxYearOf('2026-04-06')).toBe('2026-27');
    expect(taxYearOf('2026-12-21T10:00')).toBe('2026-27');
    expect(taxYearOf('2099-05-01')).toBe('2099-00');
    expect(taxYearRange('2026-27')).toEqual({ from: '2026-04-06', to: '2027-04-05' });
    expect(taxYearsFor(['2026-01-01', '2026-05-01', '2026-06-01'])).toEqual(['2026-27', '2025-26']);
  });
});

describe('exports', () => {
  const lookups = {
    vehicles: [
      { id: 'car', make: 'Ford', model: 'Fiesta', registration: 'AB12 CDE', profileId: 'me' },
      { id: 'van', make: 'Ford', model: 'Transit', profileId: 'dad' },
    ] as Vehicle[],
    stations: [{ id: 'tx', name: 'Texaco, Bath Rd' }] as Station[],
    profiles: [{ id: 'me', name: 'Me' }, { id: 'dad', name: 'Dad' }] as Profile[],
  };
  const entries = [
    fuel({ id: '1', stationId: 'tx' }),
    fuel({ id: '2', vehicleId: 'van', dateTime: '2026-03-01T09:00', totalPence: 8000 }),
    fuel({ id: '3', deletedAt: 'x' }),
  ];
  const records = [
    { id: 'p', profileId: 'dad', category: 'parking', title: 'Client visit', date: '2026-12-02', costPence: 450 } as MaintenanceRecord,
    { id: 's', profileId: 'me', vehicleId: 'car', category: 'service', title: 'Service', date: '2026-11-02', costPence: 18900 } as MaintenanceRecord,
    { id: 'n', profileId: 'dad', vehicleId: 'van', category: 'tyres', title: 'Checked tyres', date: '2026-11-03' } as MaintenanceRecord,
  ];

  it('exports fill-ups without deleted ones, with station names escaped', () => {
    const { csv, rows } = fuelCsv(entries, lookups);
    expect(rows).toBe(2);
    expect(csv).toContain('"Texaco, Bath Rd"');
    expect(csv).toContain('Ford Fiesta (AB12 CDE)');
    expect(csv).toContain('51.67');
  });

  it('filters by person and tax year', () => {
    expect(fuelCsv(entries, lookups, { profileId: 'dad' }).rows).toBe(1);
    expect(fuelCsv(entries, lookups, { taxYear: '2026-27' }).rows).toBe(1);
    expect(costsCsv(records, lookups, { profileId: 'dad' }).rows).toBe(2);
  });

  it('combines fuel and costs for a tax return, skipping records with no cost', () => {
    const dad = allExpensesCsv(entries, records, lookups, { profileId: 'dad' });
    expect(dad.rows).toBe(2); // van fuel + parking (tyre check has no cost)
    expect(dad.totalPence).toBe(8000 + 450);
    const dadThisYear = allExpensesCsv(entries, records, lookups, { profileId: 'dad', taxYear: '2026-27' });
    expect(dadThisYear.rows).toBe(1);
    expect(dadThisYear.csv).toContain('Parking');
  });
});
