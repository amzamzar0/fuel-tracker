/*
  Finance exports: the Excel workbook and the accountant pack (a zip with the workbook and receipt photos).
  What's included comes from ExportOptions (domain/pack.ts), remembered on this device.
*/
import { db } from './db';
import { expenseRows, taxYearRange, type ExportFilter } from '../domain/csv';
import { incomeSummary, TAX_RATES_YEAR } from '../domain/income';
import { cleanExportOptions, packReadme, photoFileNames, type ExportOptions } from '../domain/pack';
import { taxSummary } from '../domain/tax';
import { vehicleName } from '../domain/vehicles';
import type { FuelEntry, Income, MaintenanceRecord, Profile, Station, Trip, Vehicle } from '../domain/types';
import { recordIdsWithPhotos } from './repositories/receipts';
import { shareOrDownload } from '../ui/shareFile';

const OPTIONS_KEY = 'ft-export-options';

export function loadExportOptions(): ExportOptions {
  try {
    return cleanExportOptions(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}'));
  } catch {
    return cleanExportOptions({});
  }
}

export function saveExportOptions(o: ExportOptions): void {
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(o));
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');

async function gather(filter: ExportFilter, options: ExportOptions) {
  const [entries, records, vehicles, stations, profiles, trips, incomes, photoRecordIds] = await Promise.all([
    db.fuelEntries.toArray() as Promise<FuelEntry[]>,
    db.maintenanceRecords.toArray() as Promise<MaintenanceRecord[]>,
    db.vehicles.toArray() as Promise<Vehicle[]>,
    db.stations.toArray() as Promise<Station[]>,
    db.profiles.toArray() as Promise<Profile[]>,
    db.trips.toArray() as Promise<Trip[]>,
    db.incomes.toArray() as Promise<Income[]>,
    recordIdsWithPhotos(),
  ]);
  const rows = expenseRows(options.fuel ? entries : [], options.costs ? records : [], { vehicles, stations, profiles, photoRecordIds }, filter);
  const person = filter.profileId ? profiles.find((p) => p.id === filter.profileId)?.name : undefined;
  const range = filter.taxYear ? taxYearRange(filter.taxYear) : undefined;
  const inRange = (d: string) => !range || (d >= range.from && d <= range.to);
  const mine = (pid: string) => !filter.profileId || pid === filter.profileId;
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const incomeRows = options.income
    ? incomes
        .filter((i) => !i.deletedAt && mine(i.profileId) && inRange(i.date))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((i) => ({ date: i.date, source: i.source, description: i.description ?? '', pence: i.amountPence, notes: i.notes ?? '' }))
    : undefined;
  const tripRows = options.trips
    ? trips
        .filter((t) => !t.deletedAt && mine(t.profileId) && inRange(t.date))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((t) => ({ date: t.date, purpose: t.purpose, from: t.from ?? '', to: t.to ?? '', vehicle: t.vehicleId && byId.get(t.vehicleId) ? vehicleName(byId.get(t.vehicleId)!) : '', miles: t.miles }))
    : undefined;
  // A tax estimate only makes sense for one person and one tax year.
  let tax: { incomeTaxPence: number; nationalInsurancePence: number; ratesYear: string } | undefined;
  if (incomeRows && filter.profileId && filter.taxYear) {
    const costs = taxSummary({ profileId: filter.profileId, taxYear: filter.taxYear, vehicles, records, entries, trips }).businessPence;
    const region = localStorage.getItem('ft-tax-region') === 'scotland' ? 'scotland' : 'uk';
    const s = incomeSummary({ incomes, profileId: filter.profileId, taxYear: filter.taxYear, businessCostsPence: options.costs || options.fuel ? costs : 0, region });
    tax = { incomeTaxPence: s.tax.incomeTaxPence, nationalInsurancePence: s.tax.nationalInsurancePence, ratesYear: TAX_RATES_YEAR.replace('-', '–') };
  }
  const period = filter.taxYear ? `Tax year ${filter.taxYear.replace('-', '–')} (6 April to 5 April)` : 'All time';
  return { rows, person, period, incomeRows, tripRows, tax, records };
}

async function buildWorkbook(g: Awaited<ReturnType<typeof gather>>, options: ExportOptions) {
  const [{ expensesWorkbook }, { writeXlsx, XLSX_MIME }] = await Promise.all([import('../domain/workbook'), import('../export/xlsx')]);
  const book = expensesWorkbook(g.rows, { person: g.person, period: g.period, createdOn: new Date().toLocaleDateString('en-GB') }, {
    expenses: options.fuel || options.costs,
    incomes: g.incomeRows,
    trips: g.tripRows,
    monthSheets: options.monthSheets,
    tax: g.tax,
  });
  return { bytes: writeXlsx(book), mime: XLSX_MIME };
}

const baseName = (filter: ExportFilter, person?: string) => ['fuel-tracker', person, filter.taxYear ?? 'all-time'].filter(Boolean).map((s) => slug(s!)).join('-');

/** The Excel workbook on its own. Returns how many rows (payments, income, trips) it holds. */
export async function exportXlsx(filter: ExportFilter, options = loadExportOptions()): Promise<number> {
  const g = await gather(filter, options);
  const { bytes, mime } = await buildWorkbook(g, options);
  await shareOrDownload(`${baseName(filter, g.person)}.xlsx`, bytes as Uint8Array<ArrayBuffer>, mime);
  return g.rows.length + (g.incomeRows?.length ?? 0) + (g.tripRows?.length ?? 0);
}

/** One zip for an accountant: workbook, receipt photos named by date, and a read-me. Returns the number of photos. */
export async function exportAccountantPack(filter: ExportFilter, options = loadExportOptions()): Promise<{ rows: number; photos: number }> {
  const g = await gather(filter, options);
  // Name each photo, and put that name in the workbook's "Receipt photo" column.
  const withPhoto = options.photos ? g.rows.filter((r) => r.recordId && r.photo === 'Yes') : [];
  const names = photoFileNames(withPhoto.map((r) => ({ recordId: r.recordId!, date: r.date, label: r.paidTo || r.description, pence: r.pence })));
  g.rows = g.rows.map((r) => (r.recordId && names.has(r.recordId) ? { ...r, photo: `receipts/${names.get(r.recordId)}` } : r));
  const { bytes } = await buildWorkbook(g, options);

  const { zipSync, strToU8 } = await import('fflate');
  const folder = `Fuel Tracker ${[g.person, filter.taxYear?.replace('-', '–') ?? 'all time'].filter(Boolean).join(' ')}`;
  const workbook = `Expenses ${filter.taxYear?.replace('-', '–') ?? 'all time'}.xlsx`;
  const files: Record<string, Uint8Array> = { [`${folder}/${workbook}`]: bytes };
  for (const [recordId, name] of names) {
    const photo = (await db.receiptPhotos.where('recordId').equals(recordId).toArray()).find((p) => !p.deletedAt && p.dataUrl);
    if (!photo) continue;
    const b64 = photo.dataUrl.slice(photo.dataUrl.indexOf(',') + 1);
    files[`${folder}/receipts/${name}`] = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  }
  const photos = Object.keys(files).length - 1;
  files[`${folder}/Read me.txt`] = strToU8(packReadme({ person: g.person, period: g.period, createdOn: new Date().toLocaleDateString('en-GB'), photos, workbook }));
  // Photos are already compressed JPEGs, so store them without re-compressing (much faster on a phone).
  const zip = zipSync(files, { level: 0 });
  await shareOrDownload(`${baseName(filter, g.person)}-accountant-pack.zip`, zip as Uint8Array<ArrayBuffer>, 'application/zip');
  return { rows: g.rows.length, photos };
}
