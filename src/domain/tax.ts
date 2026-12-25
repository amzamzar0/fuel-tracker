/*
  Self-employed "actual costs" summary for one person and one UK tax year (6 April to 5 April).

  How it works:
  - Every cost counts at its business share: a receipt's own business %, otherwise its vehicle's
    business %, otherwise 100% (e.g. parking for a job with no vehicle chosen).
  - Fill-ups logged on the Fuel tab for that person's vehicles count as fuel, at the vehicle's %.
  - The mileage log is evidence: business miles divided by all miles driven in the year gives a
    suggested business % for each vehicle.
  This is a record-keeping aid, not tax advice. HMRC's rules decide what is allowable.
*/
import { CATEGORIES } from './categories';
import { taxYearRange } from './csv';
import type { CostCategory, FuelEntry, MaintenanceRecord, Trip, Vehicle } from './types';
import { businessShare as share, recordBusinessPercent, vehiclePercent } from './business';

export { recordBusinessPercent, vehiclePercent };

export interface CategoryTotal {
  key: string; // a cost category, or 'fuel-log' for Fuel tab fill-ups
  label: string;
  totalPence: number;
  businessPence: number;
  count: number;
}

export interface VehicleUse {
  vehicleId: string;
  /** Miles driven in the year, from odometer readings (null if there aren't two). */
  miles: number | null;
  businessMiles: number;
  /** Business miles / miles, rounded to a whole %. null when it can't be worked out. */
  suggestedPercent: number | null;
  /** The % currently set on the vehicle (100 if not set). */
  currentPercent: number;
}

export interface TaxSummary {
  taxYear: string;
  totalPence: number;
  businessPence: number;
  receipts: number;
  categories: CategoryTotal[];
  businessMiles: number;
  trips: number;
  vehicles: VehicleUse[];
}


export function taxSummary(input: {
  profileId: string;
  taxYear: string;
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  entries: FuelEntry[];
  trips: Trip[];
}): TaxSummary {
  const { from, to } = taxYearRange(input.taxYear);
  const inYear = (d: string) => d.slice(0, 10) >= from && d.slice(0, 10) <= to;
  const byId = new Map(input.vehicles.map((v) => [v.id, v]));
  const theirs = input.vehicles.filter((v) => !v.deletedAt && (v.profileId ?? 'me') === input.profileId);
  const theirIds = new Set(theirs.map((v) => v.id));
  const owner = (r: MaintenanceRecord) => r.profileId ?? (r.vehicleId ? byId.get(r.vehicleId)?.profileId : undefined) ?? 'me';

  const totals = new Map<string, CategoryTotal>();
  const add = (key: string, label: string, pence: number, percent: number) => {
    const t = totals.get(key) ?? { key, label, totalPence: 0, businessPence: 0, count: 0 };
    t.totalPence += pence;
    t.businessPence += share(pence, percent);
    t.count += 1;
    totals.set(key, t);
  };

  let receipts = 0;
  for (const r of input.records) {
    if (r.deletedAt || r.costPence == null || !inYear(r.date) || owner(r) !== input.profileId) continue;
    receipts += 1;
    add(r.category, CATEGORIES[r.category as CostCategory]?.label ?? r.category, r.costPence, recordBusinessPercent(r, byId));
  }
  for (const e of input.entries) {
    if (e.deletedAt || !theirIds.has(e.vehicleId) || !inYear(e.dateTime)) continue;
    add('fuel-log', 'Fuel (fill-ups)', e.totalPence, vehiclePercent(byId.get(e.vehicleId)));
  }

  const trips = input.trips.filter((t) => !t.deletedAt && t.profileId === input.profileId && inYear(t.date));
  const vehicles: VehicleUse[] = theirs.map((v) => {
    const readings = [
      ...input.entries.filter((e) => !e.deletedAt && e.vehicleId === v.id && inYear(e.dateTime)).map((e) => e.odometerMiles),
      ...input.records.filter((r) => !r.deletedAt && r.vehicleId === v.id && inYear(r.date)).map((r) => r.odometerMiles),
    ].filter((m): m is number => m != null);
    const miles = readings.length >= 2 ? Math.max(...readings) - Math.min(...readings) : null;
    const businessMiles = trips.filter((t) => t.vehicleId === v.id).reduce((a, t) => a + t.miles, 0);
    return {
      vehicleId: v.id,
      miles,
      businessMiles,
      suggestedPercent: miles && businessMiles > 0 ? Math.min(100, Math.round((businessMiles / miles) * 100)) : null,
      currentPercent: vehiclePercent(v),
    };
  });

  const categories = [...totals.values()].sort((a, b) => b.totalPence - a.totalPence);
  return {
    taxYear: input.taxYear,
    totalPence: categories.reduce((a, c) => a + c.totalPence, 0),
    businessPence: categories.reduce((a, c) => a + c.businessPence, 0),
    receipts,
    categories,
    businessMiles: trips.reduce((a, t) => a + t.miles, 0),
    trips: trips.length,
    vehicles,
  };
}
