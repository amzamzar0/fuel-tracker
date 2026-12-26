/*
  Spreadsheet (CSV) export and UK tax years.

  CSV files open in Excel, Numbers and Google Sheets. Money is written in pounds with 2 decimals,
  dates as YYYY-MM-DD so spreadsheets sort them correctly.
*/
import { CATEGORIES } from './categories';
import type { FuelEntry, MaintenanceRecord, Profile, Station, Trip, Vehicle, Income } from './types';
import { businessShare, recordBusinessPercent, vehiclePercent } from './business';

/**
 * Makes one CSV cell safe:
 * - wraps it in quotes when it contains a comma, quote or line break;
 * - stops spreadsheets running text as a formula (a station named "=SUM(...)" stays text).
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Builds a CSV file. Starts with a byte-order mark so Excel reads £ and other characters correctly. */
export function toCsv(headers: string[], rows: unknown[][]): string {
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const pounds = (pence: number | undefined) => (pence == null ? null : Number((pence / 100).toFixed(2)));

// ---------- UK tax years (6 April to 5 April) ----------

/** The tax year a date falls in, e.g. '2026-12-21' -> '2026-27'; '2026-04-05' -> '2025-26'. */
export function taxYearOf(date: string): string {
  const y = Number(date.slice(0, 4));
  const startYear = date.slice(5, 10) >= '04-06' ? y : y - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** First and last day of a tax year label such as '2026-27'. */
export function taxYearRange(label: string): { from: string; to: string } {
  const start = Number(label.slice(0, 4));
  return { from: `${start}-04-06`, to: `${start + 1}-04-05` };
}

/** Tax years that contain at least one of the dates, newest first. */
export function taxYearsFor(dates: string[]): string[] {
  return [...new Set(dates.filter(Boolean).map(taxYearOf))].sort().reverse();
}

export interface ExportFilter {
  profileId?: string; // undefined = everyone
  taxYear?: string; // undefined = all time
}

function inYear(date: string, taxYear?: string): boolean {
  if (!taxYear) return true;
  const { from, to } = taxYearRange(taxYear);
  const day = date.slice(0, 10);
  return day >= from && day <= to;
}

export interface Lookups {
  vehicles: Vehicle[];
  stations: Station[];
  profiles: Profile[];
  /** Ids of cost records that have a receipt photo saved. */
  photoRecordIds?: Set<string>;
}

function makeLookups(l: Lookups) {
  const vehicle = new Map(l.vehicles.map((v) => [v.id, v]));
  const station = new Map(l.stations.map((s) => [s.id, s.name]));
  const profile = new Map(l.profiles.map((p) => [p.id, p.name]));
  const vehicleName = (id?: string) => {
    const v = id ? vehicle.get(id) : undefined;
    return v ? [v.make, v.model, v.registration && `(${v.registration})`].filter(Boolean).join(' ') : '';
  };
  const ownerOf = (vehicleId?: string, profileId?: string) => profileId ?? (vehicleId ? vehicle.get(vehicleId)?.profileId : undefined) ?? 'me';
  const recordPercent = (r: MaintenanceRecord) => recordBusinessPercent(r, vehicle);
  const fuelPercent = (vehicleId: string) => vehiclePercent(vehicle.get(vehicleId));
  const hasPhoto = (id: string) => (l.photoRecordIds?.has(id) ? 'Yes' : 'No');
  return { vehicleName, station, profile, ownerOf, recordPercent, fuelPercent, hasPhoto };
}

/** Every fill-up, one row each. */
export function fuelCsv(entries: FuelEntry[], lookups: Lookups, filter: ExportFilter = {}): { csv: string; rows: number } {
  const L = makeLookups(lookups);
  const rows = entries
    .filter((e) => !e.deletedAt && inYear(e.dateTime, filter.taxYear))
    .filter((e) => !filter.profileId || L.ownerOf(e.vehicleId) === filter.profileId)
    .sort((a, b) => a.dateTime.localeCompare(b.dateTime))
    .map((e) => [
      e.dateTime.slice(0, 10),
      e.dateTime.slice(11, 16),
      taxYearOf(e.dateTime),
      L.vehicleName(e.vehicleId),
      e.stationId ? L.station.get(e.stationId) ?? '' : '',
      e.fuelType,
      e.litres,
      e.pricePerLitrePence,
      pounds(e.totalPence),
      e.odometerMiles,
      e.tripMiles,
      e.isFull ? 'Full' : 'Partial',
      e.onReserve,
      e.missedPrevious,
      e.drivingCondition ?? '',
      e.notes ?? '',
    ]);
  const headers = [
    'Date', 'Time', 'Tax year', 'Vehicle', 'Station', 'Fuel type', 'Litres', 'Price per litre (p)', 'Total (£)',
    'Odometer (mi)', 'Trip (mi)', 'Fill', 'On reserve', 'Missed previous fill', 'Driving', 'Notes',
  ];
  return { csv: toCsv(headers, rows), rows: rows.length };
}

/** Maintenance and other cost records. */
export function costsCsv(records: MaintenanceRecord[], lookups: Lookups, filter: ExportFilter = {}): { csv: string; rows: number } {
  const L = makeLookups(lookups);
  const rows = records
    .filter((r) => !r.deletedAt && inYear(r.date, filter.taxYear))
    .filter((r) => !filter.profileId || L.ownerOf(r.vehicleId, r.profileId) === filter.profileId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => [
      r.date,
      taxYearOf(r.date),
      L.profile.get(L.ownerOf(r.vehicleId, r.profileId)) ?? '',
      L.vehicleName(r.vehicleId),
      CATEGORIES[r.category]?.label ?? r.category,
      r.title,
      r.provider ?? '',
      pounds(r.costPence),
      L.recordPercent(r),
      r.costPence == null ? null : pounds(businessShare(r.costPence, L.recordPercent(r))),
      r.odometerMiles,
      L.hasPhoto(r.id),
      r.notes ?? '',
    ]);
  const headers = [
    'Date', 'Tax year', 'Person', 'Vehicle', 'Category', 'Description', 'Paid to', 'Amount (£)', 'Business use (%)', 'Business amount (£)',
    'Odometer (mi)', 'Receipt photo', 'Notes',
  ];
  return { csv: toCsv(headers, rows), rows: rows.length };
}

/**
 * Fuel and other costs together, one row per payment: the shape an accountant or a
 * self-assessment spreadsheet usually wants. Totals are left for the spreadsheet to add up.
 */
/** One payment, ready for any spreadsheet layout (CSV or Excel). */
export interface ExpenseRow {
  date: string; // YYYY-MM-DD
  taxYear: string;
  person: string;
  vehicle: string;
  category: string;
  description: string;
  paidTo: string;
  pence: number;
  businessPercent: number;
  businessPence: number;
  /** 'Yes' / 'No', or in an accountant pack the photo's file name. */
  photo: string;
  notes: string;
  /** The cost record's id (for matching its photo). Fill-ups have none. */
  recordId?: string;
}

/** Fuel fill-ups and other costs as one list, oldest first. */
export function expenseRows(entries: FuelEntry[], records: MaintenanceRecord[], lookups: Lookups, filter: ExportFilter = {}): ExpenseRow[] {
  const L = makeLookups(lookups);
  const out: (ExpenseRow & { sortKey: string })[] = [];
  for (const e of entries) {
    if (e.deletedAt || !inYear(e.dateTime, filter.taxYear)) continue;
    const owner = L.ownerOf(e.vehicleId);
    if (filter.profileId && owner !== filter.profileId) continue;
    const pct = L.fuelPercent(e.vehicleId);
    out.push({
      sortKey: e.dateTime,
      date: e.dateTime.slice(0, 10),
      taxYear: taxYearOf(e.dateTime),
      person: L.profile.get(owner) ?? '',
      vehicle: L.vehicleName(e.vehicleId),
      category: 'Fuel',
      description: `${e.litres} L ${e.fuelType}`,
      paidTo: e.stationId ? L.station.get(e.stationId) ?? '' : '',
      pence: e.totalPence,
      businessPercent: pct,
      businessPence: businessShare(e.totalPence, pct),
      photo: 'No',
      notes: e.notes ?? '',
    });
  }
  for (const r of records) {
    if (r.deletedAt || r.costPence == null || !inYear(r.date, filter.taxYear)) continue;
    const owner = L.ownerOf(r.vehicleId, r.profileId);
    if (filter.profileId && owner !== filter.profileId) continue;
    const pct = L.recordPercent(r);
    out.push({
      sortKey: r.date,
      date: r.date,
      taxYear: taxYearOf(r.date),
      person: L.profile.get(owner) ?? '',
      vehicle: L.vehicleName(r.vehicleId),
      category: CATEGORIES[r.category]?.label ?? r.category,
      description: r.title,
      paidTo: r.provider ?? '',
      pence: r.costPence,
      businessPercent: pct,
      businessPence: businessShare(r.costPence, pct),
      photo: L.hasPhoto(r.id),
      notes: r.notes ?? '',
      recordId: r.id,
    });
  }
  out.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  return out.map(({ sortKey: _, ...row }) => row);
}

export function allExpensesCsv(
  entries: FuelEntry[],
  records: MaintenanceRecord[],
  lookups: Lookups,
  filter: ExportFilter = {},
): { csv: string; rows: number; totalPence: number } {
  const rows = expenseRows(entries, records, lookups, filter);
  const headers = [
    'Date', 'Tax year', 'Person', 'Vehicle', 'Category', 'Description', 'Paid to', 'Amount (£)', 'Business use (%)', 'Business amount (£)',
    'Receipt photo', 'Notes',
  ];
  const cells = rows.map((r) => [r.date, r.taxYear, r.person, r.vehicle, r.category, r.description, r.paidTo, pounds(r.pence),
    r.businessPercent, pounds(r.businessPence), r.photo, r.notes]);
  return { csv: toCsv(headers, cells), rows: rows.length, totalPence: rows.reduce((a, r) => a + r.pence, 0) };
}

/** The business mileage log. */
export function tripsCsv(trips: Trip[], lookups: Lookups, filter: ExportFilter = {}): { csv: string; rows: number } {
  const L = makeLookups(lookups);
  const rows = trips
    .filter((t) => !t.deletedAt && inYear(t.date, filter.taxYear) && (!filter.profileId || t.profileId === filter.profileId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [t.date, taxYearOf(t.date), L.profile.get(t.profileId) ?? '', L.vehicleName(t.vehicleId), t.purpose, t.from ?? '', t.to ?? '', t.miles]);
  return { csv: toCsv(['Date', 'Tax year', 'Person', 'Vehicle', 'Purpose', 'From', 'To', 'Miles'], rows), rows: rows.length };
}

/** Money received. */
export function incomeCsv(incomes: Income[], lookups: Lookups, filter: ExportFilter = {}): { csv: string; rows: number } {
  const L = makeLookups(lookups);
  const rows = incomes
    .filter((i) => !i.deletedAt && inYear(i.date, filter.taxYear) && (!filter.profileId || i.profileId === filter.profileId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((i) => [i.date, taxYearOf(i.date), L.profile.get(i.profileId) ?? '', i.source, i.description ?? '', pounds(i.amountPence), i.notes ?? '']);
  return { csv: toCsv(['Date paid', 'Tax year', 'Person', 'From', 'For', 'Amount (£)', 'Notes'], rows), rows: rows.length };
}

/** One row per category with totals and business amounts, plus a total row. */
export function taxSummaryCsv(summary: {
  taxYear: string;
  categories: { label: string; count: number; totalPence: number; businessPence: number }[];
  totalPence: number;
  businessPence: number;
  businessMiles: number;
}, personName: string): { csv: string; rows: number } {
  const rows: unknown[][] = summary.categories.map((c) => [summary.taxYear, personName, c.label, c.count, pounds(c.totalPence), pounds(c.businessPence)]);
  rows.push([summary.taxYear, personName, 'Total', summary.categories.reduce((a, c) => a + c.count, 0), pounds(summary.totalPence), pounds(summary.businessPence)]);
  rows.push([summary.taxYear, personName, 'Business miles logged', summary.businessMiles, '', '']);
  return { csv: toCsv(['Tax year', 'Person', 'Category', 'Items', 'Total paid (£)', 'Business amount (£)'], rows), rows: summary.categories.length };
}
