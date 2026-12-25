import { describe, expect, it } from 'vitest';
import type { FuelEntry, MaintenanceRecord, Trip, Vehicle } from '../src/domain/types';
import { taxSummary } from '../src/domain/tax';
import { recordBusinessPercent, vehiclePercent, businessShare } from '../src/domain/business';
import { costsCsv, taxSummaryCsv, tripsCsv, allExpensesCsv } from '../src/domain/csv';
import { validateBackup, RECORD_TABLES } from '../src/domain/backup';

const base = { createdAt: '2026-01-01', updatedAt: '2026-01-01' };
const van: Vehicle = { id: 'van', ...base, profileId: 'dad', make: 'Ford', model: 'Transit', fuelType: 'Diesel', distanceMode: 'odometer', businessPercent: 60 };
const myCar: Vehicle = { id: 'car', ...base, profileId: 'me', make: 'VW', model: 'Golf', fuelType: 'E10', distanceMode: 'odometer' };
const vehicles = [van, myCar];
const rec = (id: string, p: Partial<MaintenanceRecord>): MaintenanceRecord => ({ id, ...base, profileId: 'dad', category: 'parts', title: id, date: '2026-06-01', costPence: 10000, ...p });
const records: MaintenanceRecord[] = [
  rec('brakes', { vehicleId: 'van', category: 'brakes', costPence: 20000, odometerMiles: 40000 }), // van's 60%: £120
  rec('parking', { category: 'parking', costPence: 650 }), // no vehicle: 100%
  rec('tyre', { vehicleId: 'van', category: 'tyres', costPence: 9000, businessPercent: 100 }), // own override
  rec('old', { date: '2026-04-05', costPence: 99999 }), // previous tax year
  rec('mine', { profileId: 'me', vehicleId: 'car', costPence: 5000 }), // someone else's
  rec('deleted', { deletedAt: 'x', costPence: 77777 }),
];
const fill = (id: string, vehicleId: string, dateTime: string, totalPence: number, odometerMiles: number): FuelEntry => ({
  id, ...base, vehicleId, dateTime, totalPence, odometerMiles, litres: 40, pricePerLitrePence: 150, fuelType: 'Diesel', isFull: true, onReserve: false, missedPrevious: false,
});
const entries = [fill('f1', 'van', '2026-05-01T09:00', 6000, 40500), fill('f2', 'van', '2026-09-01T09:00', 7000, 42000), fill('f3', 'car', '2026-07-01T09:00', 5000, 1000)];
const trip = (id: string, miles: number, date = '2026-07-10'): Trip => ({ id, ...base, profileId: 'dad', vehicleId: 'van', date, miles, purpose: 'Job' });
const trips = [trip('t1', 600), trip('t2', 300), trip('old', 999, '2025-12-01')];

describe('business-use rules', () => {
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  it('uses the receipt %, then the vehicle %, then 100%', () => {
    expect(recordBusinessPercent({ vehicleId: 'van', businessPercent: 25 }, byId)).toBe(25);
    expect(recordBusinessPercent({ vehicleId: 'van' }, byId)).toBe(60);
    expect(recordBusinessPercent({}, byId)).toBe(100);
    expect(recordBusinessPercent({ businessPercent: 140 }, byId)).toBe(100); // clamped
    expect(vehiclePercent(myCar)).toBe(100);
    expect(businessShare(999, 50)).toBe(500); // whole pence
  });
});

describe('tax-year summary (actual costs)', () => {
  const s = taxSummary({ profileId: 'dad', taxYear: '2026-27', vehicles, records, entries, trips });

  it("only counts this person's costs in this tax year", () => {
    expect(s.receipts).toBe(3);
    expect(s.totalPence).toBe(20000 + 650 + 9000 + 6000 + 7000);
  });

  it('applies the business share to each cost', () => {
    expect(s.businessPence).toBe(12000 + 650 + 9000 + 3600 + 4200);
    const fuel = s.categories.find((c) => c.key === 'fuel-log')!;
    expect(fuel).toMatchObject({ totalPence: 13000, businessPence: 7800, count: 2 });
  });

  it('suggests a business % from the mileage log', () => {
    expect(s.businessMiles).toBe(900);
    const v = s.vehicles.find((x) => x.vehicleId === 'van')!;
    expect(v.miles).toBe(2000); // 40,000 to 42,000 from receipts and fill-ups
    expect(v.suggestedPercent).toBe(45);
    expect(v.currentPercent).toBe(60);
  });

  it('handles a person with nothing yet', () => {
    const empty = taxSummary({ profileId: 'nobody', taxYear: '2026-27', vehicles, records, entries, trips });
    expect(empty).toMatchObject({ totalPence: 0, businessPence: 0, receipts: 0, businessMiles: 0, vehicles: [] });
  });
});

describe('tax spreadsheets', () => {
  const lookups = { vehicles, stations: [], profiles: [{ id: 'dad', name: 'Dad', ...base }, { id: 'me', name: 'Me', ...base }], photoRecordIds: new Set(['brakes']) };
  it('adds business % and photo columns to receipts', () => {
    const { csv, rows } = costsCsv(records, lookups, { profileId: 'dad', taxYear: '2026-27' });
    expect(rows).toBe(3);
    const brakes = csv.split('\r\n').find((l) => l.startsWith('2026-06-01') && l.includes('Brakes'))!;
    expect(brakes).toContain(',200,60,120,40000,Yes,');
  });
  it('gives fill-ups the vehicle business %', () => {
    const { csv } = allExpensesCsv(entries, records, lookups, { profileId: 'dad', taxYear: '2026-27' });
    expect(csv).toContain('Fuel,40 L Diesel,,60,60,36,No');
  });
  it('exports the mileage log and the summary', () => {
    expect(tripsCsv(trips, lookups, { profileId: 'dad', taxYear: '2026-27' }).rows).toBe(2);
    const s = taxSummary({ profileId: 'dad', taxYear: '2026-27', vehicles, records, entries, trips });
    const { csv } = taxSummaryCsv(s, 'Dad');
    expect(csv).toContain('2026-27,Dad,Total,5,426.5,294.5');
    expect(csv).toContain('Business miles logged,900');
  });
});

describe('backups with receipts', () => {
  it('include trips and photos, and older backups without them still restore', () => {
    expect(RECORD_TABLES).toContain('trips');
    expect(RECORD_TABLES).toContain('receiptPhotos');
    const old = { format: 'fuel-tracker-backup', formatVersion: 1, schemaVersion: 2, appVersion: '0.6.0', exportedAt: '', data: { profiles: [], vehicles: [], stations: [], fuelEntries: [], maintenanceRecords: [], reminders: [], settings: [], meta: [] } };
    const r = validateBackup(JSON.stringify(old));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.backup.data.trips).toEqual([]);
    const newer = validateBackup(JSON.stringify({ ...old, schemaVersion: 4 }));
    expect(newer.ok).toBe(false);
  });
});
