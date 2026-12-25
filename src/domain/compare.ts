/*
  Side-by-side comparison of vehicles. Uses the same engine and rules as everywhere else:
  MPG only from confirmed full-to-full tanks, weighted by distance; missing data gives null.
*/
import { calculateTanks, sortEntries } from './mpg';
import { summarise } from './summary';
import type { FuelEntry, MaintenanceRecord, Vehicle } from './types';

export interface VehicleComparison {
  vehicleId: string;
  averageMpg: number | null;
  confirmedTanks: number;
  /** Fuel pence per mile, from confirmed tanks. */
  fuelPencePerMile: number | null;
  /** Fuel plus maintenance, divided by miles driven in the period. */
  runningPencePerMile: number | null;
  miles: number | null;
  fuelSpendPence: number;
  maintenancePence: number;
  fillUps: number;
  /** Litre-weighted average price paid. */
  averagePricePence: number | null;
}

/** from/to are 'YYYY-MM-DD' (inclusive). Leave both out for all time. */
export function compareVehicles(
  vehicles: Vehicle[],
  entries: FuelEntry[],
  records: MaintenanceRecord[],
  range: { from?: string; to?: string } = {},
): VehicleComparison[] {
  const inRange = (day: string) => (!range.from || day >= range.from) && (!range.to || day <= range.to);
  return vehicles.map((v) => {
    // Tanks are always built from the full history (a tank needs the fill before it), then picked by end date.
    const all = sortEntries(entries.filter((e) => e.vehicleId === v.id && !e.deletedAt));
    const tanks = calculateTanks(all, { tankCapacityLitres: v.tankCapacityLitres }).filter((t) => t.closing && inRange(t.endDateTime!.slice(0, 10)));
    const s = summarise([], tanks);
    const bought = all.filter((e) => inRange(e.dateTime.slice(0, 10)));
    const costs = records.filter((r) => r.vehicleId === v.id && !r.deletedAt && inRange(r.date));
    const maintenancePence = costs.reduce((a, r) => a + (r.costPence ?? 0), 0);
    const fuelSpendPence = bought.reduce((a, e) => a + e.totalPence, 0);
    const litres = bought.reduce((a, e) => a + e.litres, 0);

    // Miles in the period: odometer span of the fills in it (trip readings added up otherwise).
    const odo = bought.map((e) => e.odometerMiles).filter((m): m is number => m != null);
    let miles: number | null = null;
    if (odo.length >= 2) miles = Math.max(...odo) - Math.min(...odo);
    else {
      const trips = bought.slice(1).map((e) => e.tripMiles).filter((m): m is number => m != null);
      if (trips.length) miles = trips.reduce((a, b) => a + b, 0);
    }

    return {
      vehicleId: v.id,
      averageMpg: s.averageMpg,
      confirmedTanks: s.confirmedTankCount,
      fuelPencePerMile: s.costPerMilePence,
      runningPencePerMile: miles ? (fuelSpendPence + maintenancePence) / miles : null,
      miles,
      fuelSpendPence,
      maintenancePence,
      fillUps: bought.length,
      averagePricePence: litres > 0 ? bought.reduce((a, e) => a + e.litres * e.pricePerLitrePence, 0) / litres : null,
    };
  });
}

/** Which vehicle is best for a figure (higher or lower wins). null when fewer than two have a value. */
export function bestOf(rows: VehicleComparison[], pick: (r: VehicleComparison) => number | null, higherIsBetter: boolean): string | null {
  const withValue = rows.filter((r) => pick(r) != null);
  if (withValue.length < 2) return null;
  const sorted = withValue.slice().sort((a, b) => (higherIsBetter ? pick(b)! - pick(a)! : pick(a)! - pick(b)!));
  return pick(sorted[0]) === pick(sorted[1]) ? null : sorted[0].vehicleId;
}

