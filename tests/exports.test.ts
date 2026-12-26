import { describe, expect, it } from 'vitest';
import { buildBackup, leftOut, RECORD_TABLES, tablesFor, validateBackup, type BackupFile } from '../src/domain/backup';
import { cleanExportOptions, photoFileNames, safeFileName } from '../src/domain/pack';
import { expensesWorkbook } from '../src/domain/workbook';
import type { ExpenseRow } from '../src/domain/csv';

const empty = () => Object.fromEntries([...RECORD_TABLES, 'settings', 'meta'].map((t) => [t, [] as unknown[]])) as unknown as BackupFile['data'];

describe('choosing what goes into a backup', () => {
  const data = empty();
  data.vehicles = [{ id: 'v1' }];
  data.fuelEntries = [{ id: 'f1', vehicleId: 'v1', dateTime: '2026-01-01T10:00', litres: 40, totalPence: 5600, isFull: true }];
  data.receiptPhotos = [{ id: 'p1', recordId: 'r1', dataUrl: 'data:image/jpeg;base64,AAAA' }];
  data.incomes = [{ id: 'i1', profileId: 'me', date: '2026-05-01', amountPence: 100000, source: 'A' }];
  data.meta = [{ key: 'backupParts', value: ['fuel'] }, { key: 'lastBackupAt', value: 'x' }, { key: 'something', value: 1 }];

  it('makes a full backup by default, with no "includes" list', () => {
    const b = buildBackup(data, { appVersion: '1', schemaVersion: 4 });
    expect(b.includes).toBeUndefined();
    expect(b.data.receiptPhotos).toHaveLength(1);
    expect(leftOut(b)).toEqual([]);
  });

  it('marks a partial backup and empties what it leaves out', () => {
    const b = buildBackup(data, { appVersion: '1', schemaVersion: 4, parts: ['fuel', 'income'] });
    expect(b.includes).toEqual(['profiles', 'vehicles', 'stations', 'fuelEntries', 'incomes']);
    expect(b.data.receiptPhotos).toEqual([]);
    expect(b.data.fuelEntries).toHaveLength(1);
    expect(b.data.vehicles).toHaveLength(1); // always included
    expect(leftOut(b)).toEqual(['Costs and receipts', 'Receipt photos', 'Reminders', 'Business mileage']);
    // Device-only choices never travel in the file.
    expect(b.data.meta.map((m) => m.key)).toEqual(['something']);
    const v = validateBackup(JSON.stringify(b));
    expect(v.ok && v.summary.leftOut).toHaveLength(4);
  });

  it('always keeps vehicles, people and stations', () => {
    expect(tablesFor([])).toEqual(['profiles', 'vehicles', 'stations']);
  });

  it('rejects a damaged list of included data', () => {
    const b = buildBackup(data, { appVersion: '1', schemaVersion: 4, parts: ['fuel'] });
    expect(validateBackup(JSON.stringify({ ...b, includes: ['aiSettings'] })).ok).toBe(false);
  });
});

describe('accountant pack', () => {
  it('names photos by date, place and amount, without clashes', () => {
    const names = photoFileNames([
      { recordId: 'b', date: '2026-04-06', label: 'Halfords', pence: 8499 },
      { recordId: 'a', date: '2026-04-06', label: 'Halfords', pence: 8499 },
      { recordId: 'c', date: '2026-04-01', label: 'NCP: Leeds/Station', pence: 650 },
    ]);
    expect(names.get('c')).toBe('2026-04-01 NCP Leeds Station £6.50.jpg');
    expect([names.get('a'), names.get('b')].sort()).toEqual(['2026-04-06 Halfords £84.99 (2).jpg', '2026-04-06 Halfords £84.99.jpg']);
    expect(safeFileName('   ')).toBe('receipt');
  });

  it('remembers export choices, filling in anything missing', () => {
    expect(cleanExportOptions({ photos: false, fuel: 'yes' })).toEqual({ fuel: true, costs: true, income: true, trips: true, monthSheets: true, photos: false });
  });
});

describe('workbook with income and mileage', () => {
  const row: ExpenseRow = { date: '2026-04-10', taxYear: '2026-27', person: 'Dad', vehicle: '', category: 'Parts', description: 'x', paidTo: 'Shop', pence: 10000, businessPercent: 100, businessPence: 10000, photo: 'receipts/a.jpg', notes: '' };
  const book = expensesWorkbook([row], { person: 'Dad', period: 'p', createdOn: 'c' }, {
    incomes: [{ date: '2026-04-20', source: 'Customer', description: '', pence: 50000, notes: '' }],
    trips: [{ date: '2026-04-11', purpose: 'Job', from: '', to: '', vehicle: '', miles: 42 }],
    monthSheets: false,
    tax: { incomeTaxPence: 0, nationalInsurancePence: 0, ratesYear: '2026–27' },
  });
  it('adds income, mileage and profit, and can leave out month sheets', () => {
    expect(book.sheets.map((s) => s.name)).toEqual(['Summary', 'All expenses', 'Income', 'Business mileage']);
    const text = book.sheets[0].rows.map((r) => r.map((c) => c.value ?? '').join('|'));
    expect(text).toContain('Profit||400');
    expect(text).toContain('Business miles logged|42');
    expect(book.sheets[1].rows[1][9].value).toBe('receipts/a.jpg');
  });
  it('can export income only', () => {
    const b = expensesWorkbook([], { period: 'p', createdOn: 'c' }, { expenses: false, incomes: [] });
    expect(b.sheets.map((s) => s.name)).toEqual(['Summary', 'Income']);
  });
});
